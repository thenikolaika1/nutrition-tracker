import { loadState, saveState, generateId } from "./storage.js";

import { dateKeyFromDate, todayKey } from "../logic/dateUtils.js";

export function getHabits({ includeArchived = false, includeDeleted = false } = {}) {
  const state = loadState();
  return state.habits.filter((h) => (includeArchived || !h.archived) && (includeDeleted || !h.deletedAt));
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

export function addHabit({ name, type, unit = "", target = null, color = null, icon = null, description = "" }) {
  const state = loadState();
  const habit = {
    id: generateId("hb"),
    name: name.trim(),
    type, // 'boolean' | 'numeric'
    unit: type === "numeric" ? unit.trim() : "",
    target: type === "numeric" && target ? Number(target) : null,
    color: color || pickColor(state.habits.length),
    icon: icon || DEFAULT_ICONS[state.habits.length % DEFAULT_ICONS.length],
    createdAt: new Date().toISOString(),
    archived: false,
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

export function archiveHabit(id) {
  return updateHabit(id, { archived: true });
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

export const PALETTE = ["#2f9e6e", "#3a7bd5", "#d9822b", "#c1447e", "#7a5cd6", "#2aa7a0", "#c94f4f"];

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
