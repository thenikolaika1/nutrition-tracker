// Golden test for the persisted side of the game mechanics: archiving the
// ended month's challenges at the month transition, then unlocking
// achievements and completing the current month's challenges live — in the
// same order the app runs them, through the real storage layer, on the
// fixed dataset from tests/golden.test.mjs. Values captured from the
// unmodified Habit Mountain V49 logic.

import assert from "node:assert/strict";
import { test } from "node:test";
import { TODAY, FIRST_ASCENT_START, buildHabits, buildEntries } from "./fixtures/golden-dataset.mjs";
import { installMemoryStorage } from "./helpers/memoryStorage.mjs";
import { getAppStats } from "../js/state/derive.js";
import { loadState, migrate, saveState } from "../js/state/storage.js";
import { archiveEndedMonthChallenges, pickMonthlyChallenges } from "../js/logic/challenges.js";
import { computeMonthStats } from "../js/logic/progress.js";

test("golden: challenges are archived and achievements/challenges unlocked exactly as before", (t) => {
  installMemoryStorage();
  t.mock.timers.enable({ apis: ["Date"], now: TODAY });
  saveState(migrate({ habits: buildHabits(), entries: buildEntries(), meta: { firstAscentStart: FIRST_ASCENT_START } }));
  const at = TODAY.toISOString();

  // 1) Month transition: February's challenges are settled first.
  assert.deepEqual(
    pickMonthlyChallenges("2026-02").map((c) => c.id),
    ["all_by_plan", "warm_up", "no_gaps_5", "iron_will", "climb_summit"],
  );
  const { habits, entries } = loadState();
  archiveEndedMonthChallenges(computeMonthStats(2026, 1, habits, entries, FIRST_ASCENT_START), "2026-02");

  // 2) First render of March.
  assert.deepEqual(
    pickMonthlyChallenges("2026-03").map((c) => c.id),
    ["stable_start", "all_by_plan", "no_gaps_5", "climb_third", "climb_summit"],
  );
  const first = getAppStats();
  assert.deepEqual(first.newlyUnlocked, ["first_step", "streak_7", "streak_30", "combo_day", "fifty_marks", "hundred_club"]);
  assert.deepEqual(first.newlyCompletedChallenges, ["all_by_plan", "no_gaps_5", "climb_third"]);

  // 3) A ratchet: nothing is announced twice.
  const second = getAppStats();
  assert.deepEqual(second.newlyUnlocked, []);
  assert.deepEqual(second.newlyCompletedChallenges, []);

  const meta = loadState().meta;
  assert.deepEqual(meta.completedChallenges, {
    all_by_plan: { unlockedAt: at, monthKey: "2026-03" },
    warm_up: { unlockedAt: at, monthKey: "2026-02" },
    no_gaps_5: { unlockedAt: at, monthKey: "2026-03" },
    iron_will: { unlockedAt: at, monthKey: "2026-02" },
    climb_third: { unlockedAt: at, monthKey: "2026-03" },
  });
  // February's summit attempt fell short at 18 of 28 counted days.
  assert.deepEqual(meta.incompleteChallenges, {
    climb_summit: { monthKey: "2026-02", progress: 18 / 28, endedAt: at },
  });
  assert.deepEqual(Object.keys(meta.unlockedAchievements), first.newlyUnlocked);
});
