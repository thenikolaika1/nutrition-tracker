import { loadState, saveState, generateId } from "./storage.js";

import { addDaysToKey, dateKeyFromDate, editableDateRange, isValidDateKey, todayKey } from "../logic/dateUtils.js";
import { isHistoryHabit } from "../logic/progress.js";
import { normalizeSchedule, normalizeTarget, TIME_OF_DAY, withRuleFrom, habitRules } from "../logic/habitRules.js";

export function getHabits({ includeArchived = false, includeDeleted = false } = {}) {
  const state = loadState();
  return state.habits.filter((h) => (includeArchived || !h.archived) && (includeDeleted || !h.deletedAt));
}

/**
 * Every habit whose past counts in history totals (mountain, month
 * summaries, challenges): active, deleted (up to its deletion day) and
 * archived-by-stage-1 (up to its archiving day) — see isHistoryHabit().
 */
export function getHistoryHabits() {
  return loadState().habits.filter(isHistoryHabit);
}

export function getHabit(id) {
  const state = loadState();
  return state.habits.find((h) => h.id === id) || null;
}

// Round-robin fallback for habit.icon when nothing else supplies one — the
// habit form no longer lets users pick an icon manually (photo selection is
// automatic, see logic/categories.js), so this is now the *only* source of
// habit.icon for new habits. Deliberately excludes 💧📚🏃🧘 (PHOTO_BY_EMOJI's
// keys in illustrations.js) — landing on one of those by pure round-robin
// chance would hijack an unrelated habit onto pit_vodu.png/chtenie.png/
// progulka.png/meditaciya.png regardless of what the habit is actually about.
const DEFAULT_ICONS = ["⭐", "🌱", "🎯", "☀️", "🔥", "🎨", "🌍", "🧠"];

export function addHabit({
  name,
  type,
  unit = "",
  target = null,
  color = null,
  icon = null,
  description = "",
  schedule = { kind: "daily" },
  dailyTarget = null,
  timeOfDay = "any",
  time = "",
  quickStep = 1,
}) {
  const state = loadState();
  const createdAt = new Date().toISOString();
  const habit = {
    id: generateId("hb"),
    name: name.trim(),
    type, // 'boolean' | 'numeric'
    unit: type === "numeric" ? unit.trim() : "",
    target: type === "numeric" && target ? Number(target) : null,
    color: color || pickColor(state.habits.length),
    icon: icon || DEFAULT_ICONS[state.habits.length % DEFAULT_ICONS.length],
    createdAt,
    archived: false,
    archivedAt: null,
    // Free-text note the user can optionally add ("why this habit
    // matters", extra detail) — shown on the habit's own detail screen
    // (calendarView.js) when non-empty. Always a string, never omitted
    // entirely, so callers can check `habit.description` without an
    // `|| ""` fallback everywhere.
    description: description.trim(),
    // null while active; an ISO timestamp once soft-deleted (deleteHabit()
    // below) — see getHabits()'s includeDeleted option. Deliberately
    // separate from `archived`: both hide a habit from every active view,
    // but only a soft delete is meant to be surfaced elsewhere (Настройки's
    // "Удалённые привычки", the day-summary popup) with a "(удалена)" tag.
    deletedAt: null,
    // Stage 1 (see js/logic/habitRules.js and js/state/storage.js).
    rules: [
      {
        from: dateKeyFromDate(new Date(createdAt)),
        schedule: normalizeSchedule(schedule),
        target: type === "numeric" ? normalizeTarget(dailyTarget) : null,
      },
    ],
    timeOfDay: TIME_OF_DAY.includes(timeOfDay) ? timeOfDay : "any",
    time: typeof time === "string" ? time : "",
    quickStep: normalizeTarget(quickStep) ?? 1,
    pauses: [],
  };
  if (state.meta.firstAscentStart === null && state.habits.length === 0) {
    state.meta.firstAscentStart = dateKeyFromDate(new Date(habit.createdAt));
  }
  state.habits.push(habit);
  saveState(state);
  return habit;
}

export function updateHabit(id, patch) {
  const state = loadState();
  const habit = state.habits.find((h) => h.id === id);
  if (!habit) return null;
  Object.assign(habit, patch);
  saveState(state);
  return habit;
}

/**
 * Changes a habit's schedule and/or daily norm from today on. Days already
 * lived through keep the rule they had (see withRuleFrom()), so past days,
 * streaks and the mountain don't change retroactively.
 */
export function setHabitRule(id, { schedule, target }) {
  const state = loadState();
  const habit = state.habits.find((h) => h.id === id);
  if (!habit) return null;
  const next = withRuleFrom(habitRules(habit), todayKey(), schedule, habit.type === "numeric" ? target : null);
  if (next === habit.rules) return habit;
  habit.rules = next;
  saveState(state);
  return habit;
}

/**
 * Archives a habit: it leaves every active list, its history up to today
 * stays in the past months, and it can be brought back from Настройки →
 * «Архив привычек».
 */
export function archiveHabit(id) {
  return updateHabit(id, { archived: true, archivedAt: new Date().toISOString() });
}

/** Brings an archived habit back. The days it spent in the archive are a gap that doesn't count against it. */
export function unarchiveHabit(id) {
  const habit = getHabit(id);
  if (!habit?.archived) return habit;
  const deletionGaps = Array.isArray(habit.deletionGaps) ? [...habit.deletionGaps] : [];
  if (habit.archivedAt) {
    const after = dateKeyFromDate(new Date(habit.archivedAt));
    const before = todayKey();
    if (after < before) deletionGaps.push({ after, before });
  }
  return updateHabit(id, { archived: false, archivedAt: null, deletionGaps });
}

// ---------- Pauses ----------

/**
 * Validates a pause period: both real dates, from <= to, and not starting
 * before the editable window (a pause can't rewrite older history — the
 * same 3-day rule as marks). Returns an error text, or null if fine.
 */
export function pauseError(from, to) {
  if (!isValidDateKey(from) || !isValidDateKey(to)) return "Укажите даты начала и окончания";
  if (from > to) return "Дата окончания раньше даты начала";
  if (from < editableDateRange().minKey) return "Паузу можно начать не раньше чем позавчера";
  return null;
}

function addPauseTo(list, from, to) {
  return [...(list || []), { id: generateId("pause"), from, to }];
}

/**
 * Ends a pause early: if it already started, it now ends yesterday (the
 * days already paused stay paused — no retroactive change); a pause that
 * hasn't started yet is simply removed.
 */
function endPauseIn(list, pauseId) {
  const today = todayKey();
  return (list || [])
    .map((p) => {
      if (p.id !== pauseId) return p;
      if (p.from >= today) return null;
      return { ...p, to: p.to < today ? p.to : addDaysToKey(today, -1) };
    })
    .filter(Boolean);
}

export function addHabitPause(id, from, to) {
  const error = pauseError(from, to);
  if (error) return { ok: false, error };
  const state = loadState();
  const habit = state.habits.find((h) => h.id === id);
  if (!habit) return { ok: false, error: "Привычка не найдена" };
  habit.pauses = addPauseTo(habit.pauses, from, to);
  saveState(state);
  return { ok: true };
}

export function endHabitPause(id, pauseId) {
  const state = loadState();
  const habit = state.habits.find((h) => h.id === id);
  if (!habit) return;
  habit.pauses = endPauseIn(habit.pauses, pauseId);
  saveState(state);
}

export function addGlobalPause(from, to) {
  const error = pauseError(from, to);
  if (error) return { ok: false, error };
  const state = loadState();
  state.meta.pauses = addPauseTo(state.meta.pauses, from, to);
  saveState(state);
  return { ok: true };
}

export function endGlobalPause(pauseId) {
  const state = loadState();
  state.meta.pauses = endPauseIn(state.meta.pauses, pauseId);
  saveState(state);
}

export function getGlobalPauses() {
  return loadState().meta.pauses || [];
}

/**
 * "Удалить" from the habit edit form — a SOFT delete: the habit
 * disappears from every active view (getHabits()'s default excludes it,
 * same as archived habits), but its entries are left completely alone in
 * storage, so its history stays visible wherever something goes looking
 * for it directly (a day-summary popup for a date it has an entry on, its
 * own calendar page at #/habits/<id>, or the "Удалённые привычки" list in
 * Настройки). Use deleteHabitPermanently() below instead for an actual,
 * irreversible wipe.
 */
export function deleteHabit(id) {
  return updateHabit(id, { deletedAt: new Date().toISOString() });
}

/** Undoes deleteHabit() — brings a soft-deleted habit back to the active lists. */
export function restoreHabit(id) {
  const habit = getHabit(id);
  if (!habit?.deletedAt) return habit;
  const after = dateKeyFromDate(new Date(habit.deletedAt));
  const before = todayKey();
  const deletionGaps = Array.isArray(habit.deletionGaps) ? [...habit.deletionGaps] : [];
  if (after < before) deletionGaps.push({ after, before });
  return updateHabit(id, { deletedAt: null, deletionGaps });
}

/**
 * Permanent, unrecoverable removal — the habit AND every one of its
 * entries are gone for good. Used for the "Сбросить/Удалить навсегда"
 * escape hatch on an already soft-deleted habit (Настройки), not for the
 * everyday "Удалить" button any more (see deleteHabit() above).
 */
export function deleteHabitPermanently(id) {
  const state = loadState();
  state.habits = state.habits.filter((h) => h.id !== id);
  delete state.entries[id];
  saveState(state);
}

// Default colours for NEW habits — tones of the logo (pistachio, sky blue,
// lavender) plus soft companions. Colours already saved on existing habits
// are user data and are never rewritten.
export const PALETTE = ["#7fa83f", "#61b2e1", "#9a8fe0", "#d98ca8", "#e0a85a", "#5fb5a8", "#c9707e"];

function pickColor(index) {
  return PALETTE[index % PALETTE.length];
}

/**
 * Darkens a "#rrggbb" hex color by lowering its HSL lightness — used to
 * build a two-stop gradient (habit.color → darkenColor(habit.color)) for
 * the icon-chip backgrounds (habit avatar, popular-habit card) instead of
 * a flat fill, echoing the same accent-gradient treatment already used on
 * .fab/.btn-primary/.stat-value.
 */
export function darkenColor(hex, amount = 0.16) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const num = parseInt(m[1], 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  const d = max - min;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r / 255) h = ((g / 255 - b / 255) / d) % 6;
    else if (max === g / 255) h = (b / 255 - r / 255) / d + 2;
    else h = (r / 255 - g / 255) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const newL = Math.max(0, l - amount);
  const c = (1 - Math.abs(2 * newL - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const mm = newL - c / 2;
  let [r2, g2, b2] = [0, 0, 0];
  if (h < 60) [r2, g2, b2] = [c, x, 0];
  else if (h < 120) [r2, g2, b2] = [x, c, 0];
  else if (h < 180) [r2, g2, b2] = [0, c, x];
  else if (h < 240) [r2, g2, b2] = [0, x, c];
  else if (h < 300) [r2, g2, b2] = [x, 0, c];
  else [r2, g2, b2] = [c, 0, x];
  const toHex = (v) =>
    Math.round((v + mm) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r2)}${toHex(g2)}${toHex(b2)}`;
}
