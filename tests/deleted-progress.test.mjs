import assert from "node:assert/strict";
import { test } from "node:test";
import { getAppStats } from "../js/state/derive.js";
import { deleteHabit, restoreHabit, deleteHabitPermanently } from "../js/state/habits.js";
import { migrate, saveState, STORAGE_KEY } from "../js/state/storage.js";
import { todayKey, addDaysToKey } from "../js/logic/dateUtils.js";
import { computeMonthDayResults } from "../js/logic/progress.js";

test("soft deletion preserves earned days and restores old saves with the same history", () => {
  const saved = new Map();
  globalThis.localStorage = {
    setItem: (key, value) => saved.set(key, value),
    getItem: (key) => saved.get(key) ?? null,
  };
  const today = todayKey();
  const earlier = addDaysToKey(today, -4);
  const afterDeletion = addDaysToKey(earlier, 1);
  const createdAt = earlier + "T08:00:00";
  const habits = ["sport", "read", "sleep"].map((id) => ({
    id, name: id, createdAt, type: id === "sport" ? "numeric" : "boolean",
  }));
  const entries = { sport: { [earlier]: [3, 4], [today]: 2 }, read: { [earlier]: true, [today]: true } };
  saveState(migrate({ habits, entries }));
  const before = getAppStats();
  deleteHabit("sport");
  const removed = getAppStats();
  const throughToday = (s) => s.monthStats.days.filter((day) => day.dateKey <= today);
  assert.deepEqual(throughToday(removed), throughToday(before));
  assert.equal(removed.monthStats.progress, before.monthStats.progress);
  assert.equal(removed.stats.totalPoints, before.stats.totalPoints);
  assert.deepEqual(removed.stats.activeHabits.map(h => h.id), ["read", "sleep"]);
  assert.deepEqual(removed.entriesByHabit.sport, entries.sport);
  restoreHabit("sport");
  assert.deepEqual(getAppStats().monthStats, before.monthStats);

  // Legacy save: only deletedAt was recorded. No migration of entries required.
  const legacyEntries = { sport: { [earlier]: [3, 4] }, read: { [earlier]: true } };
  habits[0].deletedAt = earlier + "T22:00:00";
  saveState(migrate({ habits, entries: legacyEntries }));
  function resultOn(key) {
    const { stats, entriesByHabit } = getAppStats();
    const [year, month, day] = key.split("-").map(Number);
    return computeMonthDayResults(year, month - 1, stats.historyHabits, entriesByHabit)[day - 1];
  }
  assert.equal(resultOn(earlier).counted, true);
  assert.equal(resultOn(afterDeletion).habitsCount, 2);
  restoreHabit("sport");
  assert.equal(resultOn(afterDeletion).habitsCount, 2);
  assert.equal(resultOn(today).habitsCount, 3);
  saveState(migrate(JSON.parse(saved.get(STORAGE_KEY))));
  assert.equal(resultOn(afterDeletion).habitsCount, 2);
  assert.deepEqual(getAppStats().entriesByHabit.sport, legacyEntries.sport);
  deleteHabitPermanently("sport");
  assert.equal(resultOn(earlier).counted, false);
});
