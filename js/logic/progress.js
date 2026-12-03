import { computeHabitStats } from "./points.js";
import { computeCurrentStreak, computeOverallCurrentStreak } from "./streaks.js";
import { createScheduler } from "./schedule.js";
import { daysInMonth, formatDateKey, todayParts } from "./dateUtils.js";

/**
 * Walks every day of a calendar month once, returning per-day results:
 * how many habits were completed that day (out of how many had even been
 * created by then), and whether that's enough to count toward the
 * mountain (more than half of THAT day's habits — e.g. 4 habits -> need
 * at least 3). This is the single scan that both
 * computeMonthMountainProgress() and computeMonthStats() (used by the
 * monthly Challenges) build on, so the majority-rule loop and its
 * date-key math exist in exactly one place.
 *
 * A habit added mid-month (or mid-history) is excluded from every day
 * before earliestRelevantDateKey() (its createdAt, or an earlier
 * backfilled entry — see dateUtils.js) — otherwise a habit the user
 * could not possibly have logged yet would count as "not completed" on
 * every day before it even existed, unfairly dragging down the mountain,
 * the month's stats, and every challenge built on them.
 */
export function computeMonthDayResults(year, month, habits, entriesByHabit, options = {}) {
  const total = daysInMonth(year, month);
  // One scheduler per scan: it memoizes each habit's day filter (its
  // createdAt / backfill / deletion rules) and each periodic window's tally.
  const scheduler = options.scheduler || createScheduler(entriesByHabit, options);

  const days = [];
  for (let day = 1; day <= total; day++) {
    const dateKey = formatDateKey(year, month, day);
    let alive = 0;
    let due = 0;
    let pending = 0;
    let credit = 0;
    let fullyDone = 0;
    let marks = 0;
    for (const habit of habits) {
      const r = scheduler.day(habit, dateKey);
      if (r.status === "dead") continue;
      alive++;
      if (r.mark) marks++;
      if (r.status === "due") {
        due++;
        credit += r.credit;
        if (r.credit === 1) fullyDone++;
      } else if (r.status === "pending") {
        pending++;
      }
    }
    days.push({
      day,
      dateKey,
      // Marks made this day that count (a periodic habit's marks only up to
      // its norm) — the "отметки" challenges count.
      completedCount: marks,
      // Habits that existed (alive) this day, expected or not.
      habitsAlive: alive,
      // How many habits were expected THIS day — not habits.length: a habit
      // added mid-month, paused, or off its weekdays isn't expected. Callers
      // drawing a progress ring use `ratio`, never completedCount / total.
      habitsCount: due,
      ratio: due > 0 ? credit / due : 0,
      // Habits existed but none was expected (all paused / off-schedule):
      // the day neither helps nor hurts — it drops out of the climb.
      neutral: alive > 0 && due === 0 && pending === 0,
      counted: due > 0 && credit > due / 2,
      // Every expected habit fully done — the bar "Безупречный месяц"
      // (js/logic/challenges.js) needs. A day still waiting on a periodic
      // habit's window isn't perfect until that window is settled.
      perfect: due > 0 && pending === 0 && fullyDone === due,
    });
  }
  return days;
}

function getAscentDays(days, firstAscentStart) {
  const startIndex = days.findIndex((day) => day.dateKey === firstAscentStart);
  return startIndex > 0 ? days.slice(startIndex) : days;
}

// Neutral days (everything paused or off-schedule) are left out of the
// climb: the mountain is "earned days / days that could be earned". With no
// neutral days this is exactly the old earned / days-in-month.
function mountainTotals(days, ascentDays) {
  const climb = ascentDays.filter((day) => !day.neutral);
  const earned = climb.filter((day) => day.counted).length;
  return {
    progress: climb.length ? earned / climb.length : 0,
    remainingDays: climb.length - earned,
    shortened: ascentDays !== days,
    // Every day of the climb was a pause/off day: nothing to climb.
    restMonth: climb.length === 0 && ascentDays.some((day) => day.neutral),
  };
}

export function computeMonthMountainProgress(year, month, habits, entriesByHabit, firstAscentStart, options = {}) {
  const days = computeMonthDayResults(year, month, habits, entriesByHabit, options);
  return mountainTotals(days, getAscentDays(days, firstAscentStart)).progress;
}

/**
 * Month-scoped stats for the current month, used by the Challenges pool
 * (js/logic/challenges.js) — deliberately separate from computeAppStats'
 * lifetime totals (totalPoints, bestStreakOverall, ...), since challenges
 * are meant to be achievable within a single month, not by lifetime
 * accumulation.
 */
export function computeMonthStats(year, month, habits, entriesByHabit, firstAscentStart, options = {}) {
  const days = computeMonthDayResults(year, month, habits, entriesByHabit, options);
  const countedDays = days.filter((d) => d.counted).length;
  const totalMarks = days.reduce((sum, d) => sum + d.completedCount, 0);

  // Longest run of consecutive qualifying ("counted") days within the
  // month, and separately the longest run of consecutive days with at
  // least one habit done (a much easier bar) — two different challenge
  // difficulty tiers read off the same scan.
  let bestCountedStreak = 0;
  let runCounted = 0;
  let bestAnyStreak = 0;
  let runAny = 0;
  for (const d of days) {
    // A neutral day (pause, off-schedule) is passed over: no gain, no reset.
    if (d.neutral) continue;
    if (d.counted) {
      runCounted++;
      bestCountedStreak = Math.max(bestCountedStreak, runCounted);
    } else {
      runCounted = 0;
    }
    if (d.completedCount > 0) {
      runAny++;
      bestAnyStreak = Math.max(bestAnyStreak, runAny);
    } else {
      runAny = 0;
    }
  }

  const ascentDays = getAscentDays(days, firstAscentStart);
  // "Стабильный старт": the first 3 days of the climb that actually had
  // something expected (paused days don't use up the start).
  const climbDays = ascentDays.filter((d) => !d.neutral);
  const startDays = (climbDays.length ? climbDays : ascentDays).slice(0, 3);
  const mountain = mountainTotals(days, ascentDays);

  return { days, countedDays, totalMarks, bestCountedStreak, bestAnyStreak, startDays, ...mountain };
}

/**
 * One-stop aggregator: derives every number the UI needs (points, streaks,
 * mountain progress, achievement-eligible stats) from raw habits + entries.
 * Nothing here is persisted — it's recomputed on every render so it can
 * never drift from the source-of-truth data.
 */
export function computeAppStats(habits, entriesByHabit, firstAscentStart, options = {}) {
  // Active lists hide deleted and archived habits; historical totals include
  // their saved work (see isHistoryHabit()).
  const activeHabits = habits.filter((h) => !h.archived && !h.deletedAt);
  const scheduler = options.scheduler || createScheduler(entriesByHabit, options);

  const historyHabits = habits.filter(isHistoryHabit);
  const historyPerHabit = historyHabits.map((habit) => {
    const entries = entriesByHabit[habit.id] || {};
    const stats = computeHabitStats(habit, entries, scheduler);
    return {
      habit,
      entries,
      ...stats,
      currentStreak: computeCurrentStreak(habit, entries, scheduler),
    };
  });

  const perHabit = historyPerHabit.filter(({ habit }) => !habit.deletedAt && !habit.archived);
  const totalPoints = historyPerHabit.reduce((sum, p) => sum + p.totalPoints, 0);
  const totalCompletedDays = historyPerHabit.reduce((sum, p) => sum + p.completedDays, 0);
  const bestStreakOverall = historyPerHabit.reduce((max, p) => Math.max(max, p.bestStreak), 0);
  const overallCurrentStreak = computeOverallCurrentStreak(historyHabits, entriesByHabit, undefined, { scheduler });
  const today = todayParts();
  const overallProgress = computeMonthMountainProgress(today.year, today.month, historyHabits, entriesByHabit, firstAscentStart, { scheduler });

  return {
    activeHabits,
    historyHabits,
    historyPerHabit,
    perHabit,
    totalPoints,
    totalCompletedDays,
    bestStreakOverall,
    overallCurrentStreak,
    overallProgress,
    scheduler,
  };
}

/**
 * Whether a habit's past belongs in history totals (mountain, points,
 * month summaries). Deleted habits keep their history up to the deletion
 * day. An archived habit does too when it was archived by this version
 * (archivedAt set): its history simply ends that day. Habits archived
 * before archivedAt existed stay out of history, exactly as they always
 * were — so no past month changes after the update.
 */
export function isHistoryHabit(habit) {
  return !habit.archived || typeof habit.archivedAt === "string";
}

const STAGES = [
  { key: "base", threshold: 0, label: "Подножие" },
  { key: "forest", threshold: 0.25, label: "Лес" },
  { key: "rocks", threshold: 0.55, label: "Скалы" },
  { key: "summit", threshold: 0.85, label: "Вершина" },
];

export function stageForProgress(progress) {
  let current = STAGES[0];
  for (const stage of STAGES) {
    if (progress >= stage.threshold) current = stage;
  }
  return current;
}
