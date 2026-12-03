// Golden (characterization) tests: pin down what the existing game
// mechanics — mountain, points, streaks, achievements, monthly challenges,
// medals — produce for a fixed dataset, so later stages can change the
// code around them and prove the existing behavior did not move.
//
// tests/fixtures/golden-expected.json was captured from the unmodified
// Habit Mountain V49 logic. Never regenerate it to make a failing test
// pass: a diff here means a game rule changed, and that has to be a
// deliberate, reviewed decision.

import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { TODAY, FIRST_ASCENT_START, buildHabits, buildEntries } from "./fixtures/golden-dataset.mjs";
import { computeGolden } from "./fixtures/golden-compute.mjs";

const expected = JSON.parse(readFileSync(new URL("./fixtures/golden-expected.json", import.meta.url), "utf8"));

function snapshot(t) {
  t.mock.timers.enable({ apis: ["Date"], now: TODAY });
  return computeGolden(buildHabits(), buildEntries(), FIRST_ASCENT_START);
}

test("golden: per-habit points and streaks are unchanged", (t) => {
  const actual = snapshot(t);
  assert.deepEqual(actual.perHabit, expected.perHabit);
  assert.equal(actual.totalPoints, expected.totalPoints);
  assert.equal(actual.totalCompletedDays, expected.totalCompletedDays);
  assert.equal(actual.bestStreakOverall, expected.bestStreakOverall);
  assert.equal(actual.overallCurrentStreak, expected.overallCurrentStreak);
  assert.equal(actual.overallStreakAsOfFebEnd, expected.overallStreakAsOfFebEnd);
});

test("golden: mountain day results and month stats are unchanged", (t) => {
  const actual = snapshot(t);
  for (const month of Object.keys(expected.months)) {
    assert.deepEqual(actual.months[month], expected.months[month], `month ${month}`);
  }
  assert.equal(actual.overallProgress, expected.overallProgress);
  assert.deepEqual(actual.activeHabits, expected.activeHabits);
  assert.deepEqual(actual.historyHabits, expected.historyHabits);
  assert.deepEqual(actual.editableRange, expected.editableRange);
});

test("golden: achievements, challenge rotation and medals are unchanged", (t) => {
  const actual = snapshot(t);
  assert.deepEqual(actual.achievementsPassed, expected.achievementsPassed);
  assert.deepEqual(actual.rotation, expected.rotation);
});

// A few values re-derived by hand, so the snapshot itself is anchored to
// the documented rules and not only to "whatever the code printed".
test("golden: hand-checked anchors agree with the documented rules", (t) => {
  const actual = snapshot(t);
  const water = actual.perHabit.water;
  // Jan 10–31 (22) + Feb 1–20 (20) + Mar 1–20 without Mar 8 (19).
  assert.equal(water.completedDays, 61);
  // 10 points per day; one 7-day + one 30-day bonus for the 42-day run,
  // one more 7-day bonus each for Mar 1–7 and Mar 9–20.
  assert.equal(water.basePoints, 610);
  assert.equal(water.bonusPoints, 50 + 200 + 50 + 50);
  assert.equal(water.bestStreak, 42);
  assert.equal(water.currentStreak, 12);
  // January's ascent is shortened to Jan 10–31: 14 of 22 days counted.
  const jan = actual.months["2026-01"];
  assert.equal(jan.shortened, true);
  assert.equal(jan.countedDays, 14);
  assert.equal(jan.progress, Math.round((14 / 22) * 1e6) / 1e6);
  // Feb 16 sits inside "read"'s deletion gap and after "old" was deleted:
  // only 3 habits are eligible. Feb 17 has an entry inside the gap, so
  // "read" counts again that day.
  const feb = actual.months["2026-02"].days.split(" ");
  assert.equal(feb[15], "2/3C");
  assert.equal(feb[16], "4/4CP");
  // Every month draws exactly 2 easy + 2 medium + 1 hard, with 5 distinct medals.
  for (const picks of Object.values(actual.rotation)) {
    assert.equal(picks.length, 5);
    assert.equal(new Set(picks.map((p) => p.split(":")[1])).size, 5);
  }
});
