import assert from "node:assert/strict";
import { test } from "node:test";
import { computeMonthStats } from "../js/logic/progress.js";
import { CHALLENGE_POOL, getChallengeProgress } from "../js/logic/challenges.js";
import { addHabit, deleteHabitPermanently } from "../js/state/habits.js";
import { loadState, migrate, saveState } from "../js/state/storage.js";
import { todayKey } from "../js/logic/dateUtils.js";

test("the first ascent counts only days from creation through month end", () => {
  const start = "2026-11-18";
  const habits = [{ id: "read", createdAt: start + "T12:00:00", type: "boolean" }];
  const entries = { read: { "2026-11-17": true } };
  const month = (m, date) => computeMonthStats(2026, m, habits, entries, date);
  assert.equal(month(10, start).remainingDays, 13);
  for (let day = 18; day <= 30; day++) {
    entries.read["2026-11-" + day] = true;
    const stats = month(10, start);
    assert.equal(stats.progress, (day - 17) / 13);
    assert.equal(stats.remainingDays, 30 - day);
  }
  assert.equal(month(11, start).remainingDays, 31);
  assert.equal(month(11, start).shortened, false);
  assert.equal(month(10, "2026-11-01").shortened, false);
  assert.equal(month(10, false).progress, 14 / 30);
});

test("legacy saves recover the first climb after its month has ended", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 1, 12) });
  const habits = [
    { id: "read", createdAt: "2026-11-18T12:00:00", type: "boolean" },
    { id: "sport", createdAt: "2026-11-09T12:00:00", type: "boolean" },
  ];
  const entries = { read: {}, sport: {} };
  for (let day = 9; day <= 22; day++) {
    const key = "2026-11-" + String(day).padStart(2, "0");
    entries.sport[key] = true;
    if (day >= 18) entries.read[key] = true;
  }
  const raw = { habits, entries, meta: { firstAscentStart: false } };
  let saved = JSON.stringify(raw);
  globalThis.localStorage = {
    getItem: () => saved,
    setItem: (_, value) => { saved = value; },
  };
  const state = loadState();
  assert.equal(state.meta.firstAscentStart, "2026-11-09");
  assert.deepEqual(state.entries, entries);
  assert.equal(JSON.parse(saved).meta.firstAscentStart, "2026-11-09");
  const stats = computeMonthStats(2026, 10, state.habits, state.entries, state.meta.firstAscentStart);
  assert.equal(stats.shortened, true);
  assert.equal(stats.progress, 14 / 22);
  assert.equal(stats.remainingDays, 8);
  assert.equal(migrate({ habits, entries }).meta.firstAscentStart, "2026-11-09");
  assert.equal(migrate({
    habits, entries: { ...entries, prior: { "2026-10-30": true } },
  }).meta.firstAscentStart, false);
  assert.equal(migrate({
    habits: [{ ...habits[0], createdAt: "2026-11-02T12:00:00" }],
    entries: { read: { "2026-10-31": true } },
  }).meta.firstAscentStart, "2026-11-02");
  const secondMonth = computeMonthStats(2026, 11, state.habits, state.entries, state.meta.firstAscentStart);
  assert.equal(secondMonth.shortened, false);
  assert.equal(secondMonth.remainingDays, 31);
  assert.equal(migrate(JSON.parse(saved)).meta.firstAscentStart, "2026-11-09");
});

test("stable start uses the first three available ascent days", () => {
  const challenge = CHALLENGE_POOL.find((item) => item.id === "stable_start");
  const habit = { id: "read", createdAt: "2026-11-09T12:00:00", type: "boolean" };
  const entries = { read: {
    "2026-11-09": true, "2026-11-11": true, "2026-11-30": true,
    "2026-12-01": true, "2026-12-02": true, "2026-12-03": true,
  } };
  const stats = (month, start) => computeMonthStats(2026, month, [habit], entries, start);
  const first = stats(10, "2026-11-09");
  assert.deepEqual(first.startDays.map((day) => day.day), [9, 10, 11]);
  assert.equal(challenge.check(first), false);
  assert.equal(getChallengeProgress(challenge, first), 2 / 3);
  assert.match(challenge.descriptionForMonth(first), /с 9-го по 11-е/);
  entries.read["2026-11-10"] = true;
  assert.equal(challenge.check(stats(10, "2026-11-09")), true);
  const lastDay = stats(10, "2026-11-30");
  assert.equal(getChallengeProgress(challenge, lastDay), 1);
  assert.match(challenge.descriptionForMonth(lastDay), /30-го числа/);
  const next = stats(11, "2026-11-09");
  assert.deepEqual(next.startDays.map((day) => day.day), [1, 2, 3]);
  assert.equal(challenge.check(next), true);
  assert.match(challenge.descriptionForMonth(next), /Первые 3 дня месяца/);
});

test("old saves retain their scale and new starts survive deletion and reload", () => {
  globalThis.localStorage = { setItem() {} };
  const entries = { old: { "2026-11-18": true } };
  const legacy = migrate({ habits: [{ id: "old", archived: true }], entries });
  assert.equal(legacy.meta.firstAscentStart, false);
  assert.deepEqual(legacy.entries, entries);
  saveState(legacy);
  addHabit({ name: "Read", type: "boolean" });
  assert.equal(loadState().meta.firstAscentStart, false);
  saveState(migrate(null));
  const first = addHabit({ name: "Read", type: "boolean" });
  assert.equal(loadState().meta.firstAscentStart, todayKey());
  deleteHabitPermanently(first.id);
  const restored = migrate(JSON.parse(JSON.stringify(loadState())));
  assert.equal(restored.meta.firstAscentStart, todayKey());
});
