// Year overview numbers (stage 1): one result per month of `year`, built on
// the same computeMonthStats() the monthly mountain uses — so a month's
// small mountain always shows exactly what its full mountain shows.
//   state: "future"  — hasn't started yet: drawn faded, never "failed";
//          "empty"   — no habit existed that month ("—");
//          "rest"    — every expected day was paused;
//          "current" / "past".
// The year totals only count months that have actually been lived.

import { computeMonthStats } from "./progress.js";
import { todayParts } from "./dateUtils.js";

/** Per-month results for `year`: { months: [{ month, state, progress, counted }], summits, averageProgress, countedDays, livedMonths }. */
export function computeYearOverview(year, stats, entriesByHabit, firstAscentStart) {
  const t = todayParts();
  const months = [];
  for (let month = 0; month < 12; month++) {
    if (year > t.year || (year === t.year && month > t.month)) {
      months.push({ month, state: "future", progress: 0, counted: 0 });
      continue;
    }
    const m = computeMonthStats(year, month, stats.historyHabits, entriesByHabit, firstAscentStart, { scheduler: stats.scheduler });
    const hadHabits = m.days.some((d) => d.habitsAlive > 0);
    const current = year === t.year && month === t.month;
    months.push({
      month,
      state: !hadHabits ? "empty" : m.restMonth ? "rest" : current ? "current" : "past",
      progress: hadHabits ? m.progress : 0,
      counted: m.countedDays,
    });
  }
  const lived = months.filter((m) => m.state === "past" || m.state === "current");
  return {
    months,
    summits: lived.filter((m) => m.progress >= 1).length,
    averageProgress: lived.length ? lived.reduce((s, m) => s + m.progress, 0) / lived.length : 0,
    countedDays: lived.reduce((s, m) => s + m.counted, 0),
    livedMonths: lived.length,
  };
}

