import { addDaysToKey, todayKey } from "./dateUtils.js";
import { createScheduler, habitUnits, currentStreakFromUnits } from "./schedule.js";

/**
 * Current streak for a single habit: consecutive completed units ending
 * now. If today isn't logged yet, a real streak that ended yesterday still
 * counts (so it doesn't flicker to 0 before the user logs today). Units are
 * days for daily/weekday habits and windows for periodic ones; paused and
 * non-scheduled days are skipped, never breaking the streak (see
 * habitUnits() in schedule.js).
 */
export function computeCurrentStreak(habit, entries, scheduler = createScheduler({ [habit.id]: entries })) {
  return currentStreakFromUnits(habitUnits(habit, entries, scheduler));
}

/**
 * Best (longest ever) streak for a single habit, scanning from the habit's
 * creation date through today.
 */
export function computeBestStreak(habit, entries, scheduler = createScheduler({ [habit.id]: entries })) {
  let running = 0;
  let best = 0;
  for (const unit of habitUnits(habit, entries, scheduler)) {
    if (unit.done) {
      running++;
      if (running > best) best = running;
    } else if (unit.finished) {
      running = 0;
    }
  }
  return best;
}

/**
 * Combined streak across ALL habits: a day counts only if every habit
 * expected that day was completed. Used for "perfect day/week"
 * achievements.
 *
 * `asOfKey` defaults to today but lets mountainView.js's month-history
 * browsing ask "what did this streak stand at by the end of month X".
 *
 * A day on which no habit existed yet ends the walk (nothing to
 * complete — same as before). A day on which habits existed but none was
 * expected (everything paused or off-schedule, or only periodic habits
 * still inside their window) is passed over without breaking the streak.
 */
export function computeOverallCurrentStreak(habits, entriesByHabit, asOfKey = todayKey(), options = {}) {
  if (habits.length === 0) return 0;
  const scheduler = options.scheduler || createScheduler(entriesByHabit, options);

  // "perfect" | "missed" | "neutral" | "none"
  const dayState = (dateKey) => {
    let alive = 0;
    let due = 0;
    let done = 0;
    for (const habit of habits) {
      const r = scheduler.day(habit, dateKey);
      if (r.status === "dead") continue;
      alive++;
      if (r.status === "due") {
        due++;
        if (r.credit === 1) done++;
      }
    }
    if (alive === 0) return "none";
    if (due === 0) return "neutral";
    return done === due ? "perfect" : "missed";
  };

  let cursor = asOfKey;
  const first = dayState(cursor);
  if (first !== "perfect") cursor = addDaysToKey(cursor, -1);
  let streak = 0;
  for (let guard = 0; guard < 40000; guard++) {
    const state = dayState(cursor);
    if (state === "perfect") streak++;
    else if (state !== "neutral") break;
    cursor = addDaysToKey(cursor, -1);
  }
  return streak;
}
