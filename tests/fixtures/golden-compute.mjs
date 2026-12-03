// Turns the golden dataset into a plain JSON-able snapshot of everything
// the game mechanics derive from it: per-day mountain results, month stats,
// points/streaks per habit, lifetime stats, achievements, the monthly
// challenge rotation, medals and challenge progress. tests/golden.test.mjs
// compares this against tests/fixtures/golden-expected.json.
//
// Must be called with Date already pinned to the dataset's TODAY.

import { computeAppStats, computeMonthStats, stageForProgress } from "../../js/logic/progress.js";
import { computeOverallCurrentStreak, computeBestStreak } from "../../js/logic/streaks.js";
import { ACHIEVEMENTS } from "../../js/logic/achievements.js";
import { CHALLENGE_POOL, pickMonthlyChallenges, getMedalForChallenge, getChallengeProgress } from "../../js/logic/challenges.js";
import { editableDateRange } from "../../js/logic/dateUtils.js";

const round = (n) => Math.round(n * 1e6) / 1e6;

// One compact token per day: completed/eligible, then C (counted) and/or P (perfect).
function encodeDays(days) {
  return days.map((d) => `${d.completedCount}/${d.habitsCount}${d.counted ? "C" : ""}${d.perfect ? "P" : ""}`).join(" ");
}

function monthSnapshot(year, month, habits, entriesByHabit, firstAscentStart) {
  const m = computeMonthStats(year, month, habits, entriesByHabit, firstAscentStart);
  return {
    days: encodeDays(m.days),
    countedDays: m.countedDays,
    totalMarks: m.totalMarks,
    bestCountedStreak: m.bestCountedStreak,
    bestAnyStreak: m.bestAnyStreak,
    startDays: m.startDays.map((d) => d.dateKey),
    progress: round(m.progress),
    remainingDays: m.remainingDays,
    shortened: m.shortened,
    stage: stageForProgress(m.progress).key,
    challengeProgress: Object.fromEntries(CHALLENGE_POOL.map((c) => [c.id, round(getChallengeProgress(c, m))])),
    challengePassed: CHALLENGE_POOL.filter((c) => c.check(m)).map((c) => c.id),
  };
}

export function computeGolden(habits, entriesByHabit, firstAscentStart) {
  const stats = computeAppStats(habits, entriesByHabit, firstAscentStart);
  const months = {};
  for (const month of [0, 1, 2]) {
    months[`2026-0${month + 1}`] = monthSnapshot(2026, month, stats.historyHabits, entriesByHabit, firstAscentStart);
  }
  // Same month without a shortened first ascent.
  months["2026-01:noFirstAscent"] = monthSnapshot(2026, 0, stats.historyHabits, entriesByHabit, false);

  const rotation = {};
  for (let year = 2026; year <= 2027; year++) {
    for (let m = 1; m <= 12; m++) {
      const mk = `${year}-${String(m).padStart(2, "0")}`;
      rotation[mk] = pickMonthlyChallenges(mk).map((c) => `${c.id}:${getMedalForChallenge(c.id, mk)}`);
    }
  }

  return {
    editableRange: editableDateRange(),
    activeHabits: stats.activeHabits.map((h) => h.id),
    historyHabits: stats.historyHabits.map((h) => h.id),
    perHabit: Object.fromEntries(
      stats.historyPerHabit.map((p) => [
        p.habit.id,
        {
          completedDays: p.completedDays,
          bestStreak: p.bestStreak,
          bestStreakStandalone: computeBestStreak(p.habit, p.entries),
          basePoints: p.basePoints,
          bonusPoints: p.bonusPoints,
          totalPoints: p.totalPoints,
          currentStreak: p.currentStreak,
        },
      ]),
    ),
    totalPoints: stats.totalPoints,
    totalCompletedDays: stats.totalCompletedDays,
    bestStreakOverall: stats.bestStreakOverall,
    overallCurrentStreak: stats.overallCurrentStreak,
    overallStreakAsOfFebEnd: computeOverallCurrentStreak(stats.historyHabits, entriesByHabit, "2026-02-28"),
    overallProgress: round(stats.overallProgress),
    achievementsPassed: ACHIEVEMENTS.filter((a) => a.check(stats)).map((a) => a.id),
    months,
    rotation,
  };
}
