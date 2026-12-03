// Stage 1 goals (month/year) and planned events: CRUD, progress, repeat
// rhythm (month ends, leap years), move/skip/undo, persistence across a
// reload, and pauses/archive stored through the real state layer.

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { installMemoryStorage } from "./helpers/memoryStorage.mjs";
import { STORAGE_KEY, invalidateStateCache, loadState } from "../js/state/storage.js";
import { addGoal, addGoalProgress, deleteGoal, repeatGoal, toggleGoalDone, updateGoal, setGoalProgress } from "../js/state/goals.js";
import { addEvent, completeEvent, deleteEvent, moveEvent, skipEvent, undoLastEventAction, updateEvent } from "../js/state/events.js";
import { goalFraction, periodStatus } from "../js/logic/goals.js";
import { eventStatus, relativeDayText, rhythmDateAfter } from "../js/logic/events.js";
import {
  addGlobalPause,
  addHabit,
  addHabitPause,
  archiveHabit,
  endGlobalPause,
  endHabitPause,
  getHabit,
  getHabits,
  getHistoryHabits,
  setHabitRule,
  unarchiveHabit,
} from "../js/state/habits.js";

beforeEach(() => invalidateStateCache());

function reload() {
  invalidateStateCache();
  return loadState();
}

test("goals: create, progress, complete, edit, delete — and it all survives a reload", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 3, 12) });
  installMemoryStorage();
  const simple = addGoal({ title: "Пройти обследование", period: "year", periodKey: "2026", kind: "simple" });
  const qty = addGoal({ title: "Прочитать книги", period: "month", periodKey: "2026-12", kind: "quantity", target: 4, unit: "книги" });
  assert.equal(goalFraction(qty), 0);
  addGoalProgress(qty.id, 3);
  assert.equal(goalFraction(reload().goals.find((g) => g.id === qty.id)), 0.75);
  addGoalProgress(qty.id, 1);
  assert.ok(reload().goals.find((g) => g.id === qty.id).completedAt, "reaching the target completes it");
  addGoalProgress(qty.id, -1);
  assert.equal(reload().goals.find((g) => g.id === qty.id).completedAt, null, "going back below reopens it");
  setGoalProgress(qty.id, 10);
  assert.equal(goalFraction(reload().goals.find((g) => g.id === qty.id)), 1);

  toggleGoalDone(simple.id);
  assert.ok(reload().goals.find((g) => g.id === simple.id).completedAt);
  updateGoal(simple.id, { title: "Обследование" });
  assert.equal(reload().goals.find((g) => g.id === simple.id).title, "Обследование");

  deleteGoal(simple.id);
  assert.deepEqual(reload().goals.map((g) => g.id), [qty.id]);
  assert.equal(periodStatus(qty), "current");
});

test("goals: repeating a past goal starts it again in the current period, unfinished", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2027, 0, 10, 12) });
  installMemoryStorage();
  const old = addGoal({ title: "10 тренировок", period: "month", periodKey: "2026-12", kind: "quantity", target: 10, unit: "раз" });
  addGoalProgress(old.id, 10);
  const again = repeatGoal(old.id);
  assert.equal(again.periodKey, "2027-01");
  assert.equal(again.progress, 0);
  assert.equal(again.completedAt, null);
  assert.equal(periodStatus(reload().goals.find((g) => g.id === old.id)), "past");
  assert.ok(reload().goals.find((g) => g.id === old.id).completedAt, "the finished goal stays in history");
});

test("goals: invalid input is refused", () => {
  installMemoryStorage();
  assert.equal(addGoal({ title: "  ", period: "month", periodKey: "2026-12" }), null);
  assert.equal(addGoal({ title: "x", period: "month", periodKey: "2026-13" }), null);
  assert.deepEqual(loadState().goals, []);
});

test("event rhythm: month ends, leap day, weekly", () => {
  const monthly = { every: 1, unit: "month" };
  assert.equal(rhythmDateAfter("2026-01-31", monthly, "2026-01-31"), "2026-02-28");
  assert.equal(rhythmDateAfter("2026-01-31", monthly, "2026-02-28"), "2026-03-31", "back to the 31st, no drift");
  assert.equal(rhythmDateAfter("2028-01-31", monthly, "2028-01-31"), "2028-02-29");
  assert.equal(rhythmDateAfter("2028-02-29", { every: 1, unit: "year" }, "2028-02-29"), "2029-02-28");
  assert.equal(rhythmDateAfter("2026-08-31", { every: 6, unit: "month" }, "2026-08-31"), "2027-02-28");
  assert.equal(rhythmDateAfter("2026-12-07", { every: 2, unit: "week" }, "2026-12-10"), "2026-12-21");
  assert.equal(rhythmDateAfter("2026-12-07", { every: 3, unit: "day" }, "2026-12-07"), "2026-12-10");
});

test("events: done late keeps the rhythm; move/skip/undo; one-off closes; persistence", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 3, 12) });
  installMemoryStorage();
  const ev = addEvent({ title: "Анализы", date: "2026-12-01", repeat: { every: 1, unit: "month" } });
  assert.equal(eventStatus(ev), "overdue");
  assert.equal(relativeDayText(ev.date), "Просрочено на 2 дня");

  completeEvent(ev.id); // done on 3 Dec
  let saved = reload().events[0];
  assert.equal(saved.date, "2027-01-01", "next occurrence stays on the 1st");
  assert.deepEqual(saved.history.map((h) => [h.status, h.plannedDate, h.doneDate]), [["done", "2026-12-01", "2026-12-03"]]);

  moveEvent(ev.id, "2027-01-05");
  saved = reload().events[0];
  assert.equal(saved.date, "2027-01-05");
  completeEvent(ev.id, "2027-01-05");
  assert.equal(reload().events[0].date, "2027-02-01", "a moved occurrence doesn't shift the rhythm");

  undoLastEventAction(ev.id);
  assert.equal(reload().events[0].date, "2027-01-05", "undo restores the moved date");
  undoLastEventAction(ev.id);
  assert.equal(reload().events[0].date, "2027-01-01");

  skipEvent(ev.id);
  saved = reload().events[0];
  assert.equal(saved.date, "2027-02-01");
  assert.equal(saved.history.at(-1).status, "skipped");

  const once = addEvent({ title: "Стоматолог", date: "2026-12-10" });
  assert.equal(eventStatus(once), "upcoming");
  completeEvent(once.id, "2026-12-03");
  assert.equal(eventStatus(reload().events.find((e) => e.id === once.id)), "done");
  completeEvent(once.id); // no-op on a closed event
  assert.equal(reload().events.find((e) => e.id === once.id).history.length, 1);
  undoLastEventAction(once.id);
  assert.equal(eventStatus(reload().events.find((e) => e.id === once.id)), "upcoming");

  updateEvent(ev.id, { title: "Анализы крови", note: "натощак", date: "2027-03-15", repeat: { every: 3, unit: "month" } });
  saved = reload().events.find((e) => e.id === ev.id);
  assert.equal(saved.title, "Анализы крови");
  assert.equal(saved.anchor, "2027-03-15");
  assert.equal(saved.history.length, 2, "history kept on edit (done + skipped; the undone ones are gone)");

  deleteEvent(once.id);
  assert.deepEqual(reload().events.map((e) => e.id), [ev.id]);
});

test("habit schedule edits, pauses and archive persist and behave", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 3, 12) });
  const data = installMemoryStorage();
  const h = addHabit({ name: "Бег", type: "numeric", unit: "км", schedule: { kind: "period", times: 3, every: 1, unit: "week" }, dailyTarget: 5, timeOfDay: "morning", quickStep: 2.5 });
  let saved = reload().habits[0];
  assert.deepEqual(saved.rules, [{ from: "2026-12-03", schedule: { kind: "period", times: 3, every: 1, unit: "week" }, target: 5 }]);
  assert.equal(saved.timeOfDay, "morning");
  assert.equal(saved.quickStep, 2.5);
  assert.equal(JSON.parse(data.get(STORAGE_KEY)).schemaVersion, 3);

  t.mock.timers.setTime(new Date(2026, 11, 10, 12).getTime());
  setHabitRule(h.id, { schedule: { kind: "daily" }, target: 3 });
  saved = reload().habits[0];
  assert.deepEqual(saved.rules.map((r) => r.from), ["2026-12-03", "2026-12-10"]);

  // Pauses: not before the editable window; ending early keeps past paused days.
  assert.equal(addHabitPause(h.id, "2026-12-01", "2026-12-20").ok, false);
  assert.equal(addHabitPause(h.id, "2026-12-08", "2026-12-20").ok, true);
  const pauseId = reload().habits[0].pauses[0].id;
  endHabitPause(h.id, pauseId);
  assert.deepEqual(reload().habits[0].pauses.map((p) => [p.from, p.to]), [["2026-12-08", "2026-12-09"]]);
  assert.equal(addHabitPause(h.id, "2026-12-15", "2026-12-20").ok, true);
  endHabitPause(h.id, reload().habits[0].pauses[1].id);
  assert.equal(reload().habits[0].pauses.length, 1, "a pause that hadn't started is removed");

  assert.equal(addGlobalPause("2026-12-10", "2026-12-24").ok, true);
  assert.equal(reload().meta.pauses.length, 1);
  endGlobalPause(reload().meta.pauses[0].id);
  assert.equal(reload().meta.pauses.length, 0, "started today: ending it removes it");

  archiveHabit(h.id);
  assert.deepEqual(getHabits(), []);
  assert.equal(getHistoryHabits().length, 1, "archived history still counts");
  t.mock.timers.setTime(new Date(2026, 11, 15, 12).getTime());
  unarchiveHabit(h.id);
  const back = getHabit(h.id);
  assert.equal(back.archived, false);
  assert.deepEqual(back.deletionGaps, [{ after: "2026-12-10", before: "2026-12-15" }]);
});

test("year overview: future months neutral, empty months before the first habit, totals over lived months", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 2, 20, 12) });
  const { computeYearOverview } = await import("../js/logic/yearOverview.js");
  const { computeAppStats } = await import("../js/logic/progress.js");
  const { TODAY, FIRST_ASCENT_START, buildHabits, buildEntries } = await import("./fixtures/golden-dataset.mjs");
  t.mock.timers.setTime(TODAY.getTime());
  const entries = buildEntries();
  const stats = computeAppStats(buildHabits(), entries, FIRST_ASCENT_START);
  const year = computeYearOverview(2026, stats, entries, FIRST_ASCENT_START);
  assert.deepEqual(year.months.map((m) => m.state), ["past", "past", "current", ...Array(9).fill("future")]);
  assert.equal(year.livedMonths, 3);
  assert.equal(year.months[2].progress, stats.overallProgress, "same number as the month's own mountain");
  const before = computeYearOverview(2025, stats, entries, FIRST_ASCENT_START);
  assert.ok(before.months.every((m) => m.state === "empty"));
  assert.equal(before.averageProgress, 0);
});

test("import keeps a verified copy of the current data first; refuses when it can't", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 3, 12) });
  const { replaceStateFromImport, migrate } = await import("../js/state/storage.js");
  const data = installMemoryStorage();
  addHabit({ name: "Вода", type: "boolean" });
  const current = data.get(STORAGE_KEY);
  const imported = migrate({ schemaVersion: 2, habits: [{ id: "x", name: "Импорт", type: "boolean", createdAt: "2026-01-01T10:00:00" }], entries: {} });
  const result = replaceStateFromImport(imported);
  assert.equal(result.ok, true);
  assert.equal(data.get(result.backupKey), current, "the previous save is kept byte for byte");
  assert.equal(JSON.parse(data.get(STORAGE_KEY)).habits[0].name, "Импорт");

  // A second import in the same millisecond never overwrites the first copy.
  const second = replaceStateFromImport(migrate({ schemaVersion: 3, habits: [], entries: {}, goals: [{ id: "g", title: "Цель", period: "year", periodKey: "2026" }] }));
  assert.notEqual(second.backupKey, result.backupKey);
  assert.equal(data.get(result.backupKey), current);

  // Storage full: nothing is replaced.
  const before = data.get(STORAGE_KEY);
  globalThis.localStorage.setItem = () => {
    throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
  };
  assert.deepEqual(replaceStateFromImport(imported), { ok: false, reason: "backup-failed" });
  assert.equal(data.get(STORAGE_KEY), before);
});

test("loading a v2 save keeps its original text as a backup before the first v3 write", () => {
  const v2 = JSON.stringify({ schemaVersion: 2, habits: [{ id: "a", name: "Вода", type: "boolean", createdAt: "2026-01-05T10:00:00", icon: "💧" }], entries: { a: { "2026-01-05": true } }, meta: { firstAscentStart: "2026-01-05" } });
  const data = installMemoryStorage({ [STORAGE_KEY]: v2 });
  const state = loadState();
  assert.equal(data.get("nutrition-tracker:backup:v2"), v2);
  assert.equal(state.schemaVersion, 3);
  addHabit({ name: "Сон", type: "boolean" });
  const saved = JSON.parse(data.get(STORAGE_KEY));
  assert.equal(saved.schemaVersion, 3);
  assert.deepEqual(saved.entries.a, { "2026-01-05": true });
  assert.equal(data.get("nutrition-tracker:backup:v2"), v2, "the backup is never overwritten");
});
