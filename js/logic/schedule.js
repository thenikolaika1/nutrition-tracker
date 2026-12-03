// Day-by-day evaluation of habits under their schedules and pauses
// (stage 1). Everything the mountain, streaks and points need to know about
// "was this habit expected on this day, and how well was it done" lives
// here, isolated from the older calculations it feeds.
//
// For one habit on one day, scheduler.day(habit, key) returns a status:
//   "dead"    — outside the habit's life (before it existed, after it was
//               deleted/archived, inside a deletion gap). Exactly the old
//               habitDayFilter() rule, so old histories read the same.
//   "skip"    — alive but not expected: on pause, or not one of its
//               weekdays. Never counts for or against anything.
//   "due"     — expected and judged: `credit` 0..1 says how well.
//   "pending" — a periodic habit ("3 раза в неделю") whose window isn't
//               over yet and whose norm isn't met yet: not judged yet, but
//               the day still belongs to the climb.
//
// Daily habits ("каждый день") are "due" every live, unpaused day with
// credit 1 or 0 — which is precisely the pre-stage-1 behaviour.
//
// Periodic habits are judged per window (a week, a month, N days, half a
// year…): every day of the window carries the same credit
// min(done, required) / required once the window is over, or 1 as soon as
// the norm is reached. `required` shrinks proportionally when part of the
// window is unavailable (paused, before the habit existed, after a rule
// change), so a pause or a late start is never held against the user.

import { addDaysToKey, daysBetween, formatDateKey, daysInMonth, habitDayFilter, mondayOfKey, todayKey, earliestRelevantDateKey } from "./dateUtils.js";
import { isDayComplete } from "./completion.js";
import { ruleForDay } from "./habitRules.js";

// ---------- Pauses ----------

/** Validated pause list: [{ id, from, to }] with from <= to (both inclusive day keys). */
export function normalizePauses(raw, isValidKey) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p) => p && typeof p === "object" && isValidKey(p.from) && isValidKey(p.to) && p.from <= p.to)
    .map((p) => ({ id: typeof p.id === "string" && p.id ? p.id : `pause_${p.from}_${p.to}`, from: p.from, to: p.to }));
}

export function pauseOn(pauses, key) {
  return Array.isArray(pauses) ? pauses.find((p) => p.from <= key && key <= p.to) || null : null;
}

/** The pause covering today or starting later (the nearest one), or null. */
export function currentOrNextPause(pauses, today = todayKey()) {
  if (!Array.isArray(pauses)) return null;
  return [...pauses].filter((p) => p.to >= today).sort((a, b) => (a.from < b.from ? -1 : 1))[0] || null;
}

// ---------- Windows ----------

function monthIndex(key) {
  const [y, m] = key.split("-").map(Number);
  return y * 12 + (m - 1);
}

function keyOfMonthIndex(index, lastDay = false) {
  const year = Math.floor(index / 12);
  const month = index - year * 12;
  return formatDateKey(year, month, lastDay ? daysInMonth(year, month) : 1);
}

/**
 * The full (unclipped) window of a periodic schedule containing `key`:
 *   day   — blocks of `every` days counted from the rule's start;
 *   week  — blocks of `every` Monday-first weeks from the start's week;
 *   month — blocks of `every` calendar months; when `every` divides 12
 *           (1, 2, 3, 4, 6, 12) they line up with the calendar year, so
 *           "раз в полгода" means January–June / July–December and
 *           "раз в год" the calendar year; otherwise they count from the
 *           rule's starting month.
 */
export function windowBounds(schedule, from, key) {
  const { every, unit } = schedule;
  if (unit === "day") {
    const index = Math.floor(daysBetween(from, key) / every);
    const start = addDaysToKey(from, index * every);
    return { start, end: addDaysToKey(start, every - 1), length: every };
  }
  if (unit === "week") {
    const anchor = mondayOfKey(from);
    const span = every * 7;
    const index = Math.floor(daysBetween(anchor, key) / span);
    const start = addDaysToKey(anchor, index * span);
    return { start, end: addDaysToKey(start, span - 1), length: span };
  }
  const anchor = 12 % every === 0 ? 0 : monthIndex(from);
  const startIndex = anchor + Math.floor((monthIndex(key) - anchor) / every) * every;
  const start = keyOfMonthIndex(startIndex);
  const end = keyOfMonthIndex(startIndex + every - 1, true);
  return { start, end, length: daysBetween(start, end) + 1 };
}

// ---------- Scheduler ----------

/**
 * Builds an evaluator over `habits` (with their entries) that memoizes
 * per-habit filters and per-window results, so scanning a month or walking
 * a streak back stays cheap. options.globalPauses: pauses for all habits
 * (meta.pauses); options.today: the day considered "today".
 */
export function createScheduler(entriesByHabit, { globalPauses = [], today = todayKey() } = {}) {
  const filters = new Map();
  const windows = new Map();

  const entriesOf = (habit) => entriesByHabit[habit.id] || {};

  function alive(habit, key) {
    let filter = filters.get(habit.id);
    if (!filter) {
      filter = habitDayFilter(habit, entriesOf(habit));
      filters.set(habit.id, filter);
    }
    return filter(key);
  }

  function paused(habit, key) {
    return !!(pauseOn(habit.pauses, key) || pauseOn(globalPauses, key));
  }

  /** Whether the habit can be expected on `key` at all (alive and not paused). */
  function available(habit, key) {
    return alive(habit, key) && !paused(habit, key);
  }

  /** Clipped window of the periodic rule `index` containing `key`, with its tally. */
  function windowOf(habit, key, rules, index) {
    const rule = rules[index];
    const full = windowBounds(rule.schedule, rule.from, key);
    const lo = index > 0 ? rule.from : full.start;
    const hi = index < rules.length - 1 ? addDaysToKey(rules[index + 1].from, -1) : full.end;
    const start = full.start > lo ? full.start : lo;
    const end = full.end < hi ? full.end : hi;
    const cacheKey = `${habit.id}|${index}|${start}`;
    const cached = windows.get(cacheKey);
    if (cached) return cached;

    const entries = entriesOf(habit);
    let availableDays = 0;
    const doneKeys = [];
    for (let d = start, guard = 0; d <= end && guard < 4000; d = addDaysToKey(d, 1), guard++) {
      if (!available(habit, d)) continue;
      availableDays++;
      if (isDayComplete(habit, entries[d], d)) doneKeys.push(d);
    }
    const { times } = rule.schedule;
    const required =
      availableDays === 0 ? 0 : Math.min(times, availableDays, Math.ceil((times * availableDays) / full.length));
    const result = {
      start,
      end,
      required,
      done: doneKeys.length,
      // Only marks up to the norm earn points / count as marks.
      countedKeys: new Set(doneKeys.slice(0, required)),
      finished: end < today,
      met: required > 0 && doneKeys.length >= required,
      schedule: rule.schedule,
    };
    windows.set(cacheKey, result);
    return result;
  }

  /** The periodic window containing `key` for this habit, or null when the rule that day isn't periodic. */
  function window(habit, key) {
    const { rule, index, rules } = ruleForDay(habit, key);
    return rule.schedule.kind === "period" ? windowOf(habit, key, rules, index) : null;
  }

  function day(habit, key) {
    if (!alive(habit, key)) return { status: "dead", credit: 0, mark: false };
    if (paused(habit, key)) return { status: "skip", credit: 0, mark: false, paused: true };
    const { rule, index, rules } = ruleForDay(habit, key);
    const { schedule } = rule;
    const entries = entriesOf(habit);
    if (schedule.kind === "period") {
      const w = windowOf(habit, key, rules, index);
      if (w.required === 0) return { status: "skip", credit: 0, mark: false };
      const mark = w.countedKeys.has(key);
      // A day that hasn't come yet is never credited early, even in a week
      // whose norm is already met.
      if (key > today) return { status: "pending", credit: 0, mark: false, window: w };
      if (w.met) return { status: "due", credit: 1, mark, window: w };
      if (w.finished) return { status: "due", credit: Math.min(w.done, w.required) / w.required, mark, window: w };
      return { status: "pending", credit: 0, mark, window: w };
    }
    const complete = isDayComplete(habit, entries[key], key);
    if (schedule.kind === "weekdays" && !schedule.days.includes(isoWeekdayOf(key))) {
      return { status: "skip", credit: 0, mark: false, offDay: true, complete };
    }
    return { status: "due", credit: complete ? 1 : 0, mark: complete };
  }

  return { day, window, alive, paused, available, today };
}

function isoWeekdayOf(key) {
  const [y, m, d] = key.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

// ---------- Streak units ----------

/**
 * The habit's history as a sequence of "units" for streaks and points,
 * oldest first, through `endKey`:
 *   daily / weekdays — one unit per expected day; a skipped day (pause,
 *     non-scheduled weekday) is no unit at all, so it neither breaks nor
 *     extends a streak — unless the habit was done anyway, which counts.
 *   periodic — one unit per window: done when its norm was met.
 * Each unit: { key, done, finished, points } — `finished` false only for
 * the still-running day/window that hasn't been completed yet (it must not
 * break a streak before it's over); `points` = marks worth POINTS_PER_DAY.
 */
export function habitUnits(habit, entries, scheduler, endKey = scheduler.today) {
  const units = [];
  let cursor = earliestRelevantDateKey(habit, entries);
  let guard = 0;
  while (cursor <= endKey && guard < 40000) {
    guard++;
    const { rule } = ruleForDay(habit, cursor);
    if (rule.schedule.kind === "period") {
      const w = scheduler.window(habit, cursor);
      if (w.required > 0 || w.done > 0) {
        const points = Math.min(w.done, w.required);
        units.push({ key: w.start, done: w.met, finished: w.finished || w.met, points });
      }
      cursor = addDaysToKey(w.end, 1);
      continue;
    }
    const complete = isDayComplete(habit, entries[cursor], cursor);
    const expected = scheduler.alive(habit, cursor)
      ? !scheduler.paused(habit, cursor) && (rule.schedule.kind !== "weekdays" || rule.schedule.days.includes(isoWeekdayOf(cursor)))
      : true; // outside the habit's life: breaks a streak, as it always did
    if (complete) units.push({ key: cursor, done: true, finished: true, points: 1 });
    else if (expected) units.push({ key: cursor, done: false, finished: cursor < scheduler.today, points: 0 });
    cursor = addDaysToKey(cursor, 1);
  }
  return units;
}

/** Consecutive done units ending with the latest one (a still-open, not-yet-done unit is passed over). */
export function currentStreakFromUnits(units) {
  let i = units.length - 1;
  if (i >= 0 && !units[i].done && !units[i].finished) i--;
  let streak = 0;
  for (; i >= 0 && units[i].done; i--) streak++;
  return streak;
}
