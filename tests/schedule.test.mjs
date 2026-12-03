// Stage 1 schedules, norms and pauses: how they feed the mountain, streaks
// and points — and, above all, that an everyday habit (and every migrated
// v2 save) is judged exactly as before.

import assert from "node:assert/strict";
import { test } from "node:test";
import { TODAY, FIRST_ASCENT_START, buildHabits, buildEntries } from "./fixtures/golden-dataset.mjs";
import { computeGolden } from "./fixtures/golden-compute.mjs";
import { readFileSync } from "node:fs";
import { migrate } from "../js/state/storage.js";
import { computeMonthStats, computeAppStats, computeMonthDayResults } from "../js/logic/progress.js";
import { computeHabitStats } from "../js/logic/points.js";
import { computeCurrentStreak, computeOverallCurrentStreak } from "../js/logic/streaks.js";
import { createScheduler, windowBounds } from "../js/logic/schedule.js";
import { isDayComplete } from "../js/logic/completion.js";
import { describeSchedule, normalizeSchedule, withRuleFrom, ruleForDay } from "../js/logic/habitRules.js";
import { addMonthsToKey, daysBetween, isoWeekday, mondayOfKey, isValidDateKey } from "../js/logic/dateUtils.js";
import { CHALLENGE_POOL } from "../js/logic/challenges.js";

const expected = JSON.parse(readFileSync(new URL("./fixtures/golden-expected.json", import.meta.url), "utf8"));
const pad = (n) => String(n).padStart(2, "0");
const k = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

function habit(id, extra = {}) {
  return { id, name: id, type: "boolean", createdAt: "2026-03-01T09:00:00", archived: false, deletedAt: null, ...extra };
}

function rules(schedule, from = "2026-03-01", target = null) {
  return [{ from, schedule, target }];
}

function days(from, to) {
  const out = [];
  for (let d = from; d <= to; d = nextDay(d)) out.push(d);
  return out;
}
function nextDay(key) {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d + 1);
  return k(date.getFullYear(), date.getMonth() + 1, date.getDate());
}
function marks(list) {
  return Object.fromEntries(list.map((d) => [d, true]));
}

// ---------- Migration: nothing in the past moves ----------

test("v2 save migrated to v3: every golden number is unchanged", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: TODAY });
  const v2 = JSON.parse(JSON.stringify({ schemaVersion: 2, habits: buildHabits(), entries: buildEntries(), meta: { firstAscentStart: FIRST_ASCENT_START } }));
  const state = migrate(v2);
  assert.equal(state.schemaVersion, 3);
  for (const h of state.habits) {
    assert.equal(h.rules.length, 1);
    assert.deepEqual(h.rules[0].schedule, { kind: "daily" });
    assert.equal(h.rules[0].target, null, "no norm: any value above zero still counts");
    assert.equal(h.timeOfDay, "any");
    assert.deepEqual(h.pauses, []);
    assert.equal(h.quickStep, 1);
  }
  assert.deepEqual(state.goals, []);
  assert.deepEqual(state.events, []);
  assert.deepEqual(state.meta.pauses, []);
  assert.deepEqual(state.entries, buildEntries(), "entries are untouched");

  const actual = computeGolden(state.habits, state.entries, state.meta.firstAscentStart);
  assert.deepEqual(actual.perHabit, expected.perHabit);
  assert.deepEqual(actual.months, expected.months);
  assert.equal(actual.totalPoints, expected.totalPoints);
  assert.equal(actual.overallProgress, expected.overallProgress);
  assert.deepEqual(actual.achievementsPassed, expected.achievementsPassed);
});

test("migration is idempotent and keeps unknown fields and existing stage-1 data", () => {
  const once = migrate({ schemaVersion: 2, habits: [{ ...buildHabits()[0], custom: 7 }], entries: {} });
  const twice = migrate(JSON.parse(JSON.stringify(once)));
  assert.deepEqual(twice, once);
  assert.equal(once.habits[0].custom, 7);
});

test("broken stage-1 fields are repaired, not trusted", () => {
  const state = migrate({
    schemaVersion: 3,
    habits: [
      {
        ...buildHabits()[0],
        rules: [{ from: "2026-02-30", schedule: { kind: "daily" } }, { from: "2026-03-05", schedule: { kind: "period", times: -1, every: 1, unit: "week" } }, null],
        timeOfDay: "night",
        time: "25:00",
        quickStep: "abc",
        pauses: [{ from: "2026-03-10", to: "2026-03-01" }, { id: "p", from: "2026-03-02", to: "2026-03-03" }],
      },
    ],
    entries: {},
    goals: [{ id: "g", title: "", period: "month", periodKey: "2026-03" }, { id: "g2", title: "Цель", period: "year", periodKey: "2026" }, "x"],
    events: [{ id: "e", title: "Анализы", date: "2026-13-01" }, { id: "e2", title: "Анализы", date: "2026-04-01", repeat: { every: 0, unit: "month" } }],
    meta: { pauses: "nope" },
  });
  const h = state.habits[0];
  assert.deepEqual(h.rules, [{ from: "2026-03-05", schedule: { kind: "daily" }, target: null }]);
  assert.equal(h.timeOfDay, "any");
  assert.equal(h.time, "");
  assert.equal(h.quickStep, 1);
  assert.deepEqual(h.pauses, [{ id: "p", from: "2026-03-02", to: "2026-03-03" }]);
  assert.deepEqual(state.goals.map((g) => g.id), ["g2"]);
  assert.deepEqual(state.events.map((e) => [e.id, e.repeat]), [["e2", null]]);
  assert.deepEqual(state.meta.pauses, []);
});

// ---------- Calendar arithmetic ----------

test("date helpers: leap years, month ends, ISO weeks", () => {
  assert.equal(addMonthsToKey("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonthsToKey("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonthsToKey("2026-12-15", 1), "2027-01-15");
  assert.equal(addMonthsToKey("2026-03-31", -1), "2026-02-28");
  assert.equal(daysBetween("2028-02-28", "2028-03-01"), 2);
  assert.equal(daysBetween("2026-02-28", "2026-03-01"), 1);
  assert.equal(isoWeekday("2026-03-01"), 7); // Sunday
  assert.equal(mondayOfKey("2026-03-01"), "2026-02-23");
  assert.equal(isValidDateKey("2028-02-29"), true);
  assert.equal(isValidDateKey("2026-02-29"), false);
});

test("period windows: weeks from Monday, months aligned to the calendar year", () => {
  const week = normalizeSchedule({ kind: "period", times: 3, every: 1, unit: "week" });
  assert.deepEqual(windowBounds(week, "2026-03-04", "2026-03-04"), { start: "2026-03-02", end: "2026-03-08", length: 7 });
  const half = normalizeSchedule({ kind: "period", times: 1, every: 6, unit: "month" });
  assert.deepEqual(windowBounds(half, "2026-03-04", "2026-08-10"), { start: "2026-07-01", end: "2026-12-31", length: 184 });
  const year = normalizeSchedule({ kind: "period", times: 1, every: 12, unit: "month" });
  assert.deepEqual(windowBounds(year, "2028-05-01", "2028-02-01"), { start: "2028-01-01", end: "2028-12-31", length: 366 });
  const fiveMonths = normalizeSchedule({ kind: "period", times: 1, every: 5, unit: "month" });
  assert.deepEqual(windowBounds(fiveMonths, "2026-03-04", "2026-09-01"), { start: "2026-08-01", end: "2026-12-31", length: 153 });
  const threeDays = normalizeSchedule({ kind: "period", times: 1, every: 3, unit: "day" });
  assert.deepEqual(windowBounds(threeDays, "2026-02-27", "2026-03-02"), { start: "2026-03-02", end: "2026-03-04", length: 3 });
  const feb = normalizeSchedule({ kind: "period", times: 4, every: 1, unit: "month" });
  assert.equal(windowBounds(feb, "2028-01-01", "2028-02-10").length, 29);
  assert.equal(windowBounds(feb, "2026-01-01", "2026-02-10").length, 28);
});

test("schedule texts and normalization", () => {
  assert.equal(describeSchedule({ kind: "daily" }), "Каждый день");
  assert.equal(describeSchedule(normalizeSchedule({ kind: "weekdays", days: [5, 1, 3, 3] })), "Пн, Ср, Пт");
  assert.equal(describeSchedule(normalizeSchedule({ kind: "period", times: 3, every: 1, unit: "week" })), "3 раза в неделю");
  assert.equal(describeSchedule(normalizeSchedule({ kind: "period", times: 1, every: 6, unit: "month" })), "Раз в полгода");
  assert.equal(describeSchedule(normalizeSchedule({ kind: "period", times: 1, every: 12, unit: "month" })), "Раз в год");
  assert.equal(describeSchedule(normalizeSchedule({ kind: "period", times: 2, every: 3, unit: "day" })), "2 раза в 3 дня");
  assert.deepEqual(normalizeSchedule({ kind: "period", times: 1, every: 1, unit: "day" }), { kind: "daily" });
  assert.deepEqual(normalizeSchedule({ kind: "weekdays", days: [1, 2, 3, 4, 5, 6, 7] }), { kind: "daily" });
  assert.equal(normalizeSchedule({ kind: "period", times: 50, every: 1, unit: "week" }).times, 7, "one mark a day at most");
});

// ---------- Norms ----------

test("a daily norm needs the total to reach it; changing it never rewrites past days", () => {
  const h = habit("steps", { type: "numeric", rules: [{ from: "2026-03-01", schedule: { kind: "daily" }, target: null }] });
  assert.equal(isDayComplete(h, 10, "2026-03-03"), true);
  h.rules = withRuleFrom(h.rules, "2026-03-10", { kind: "daily" }, 8000);
  assert.equal(isDayComplete(h, 10, "2026-03-03"), true, "the old rule still judges the old day");
  assert.equal(isDayComplete(h, 7999, "2026-03-10"), false);
  assert.equal(isDayComplete(h, [5000, 3000], "2026-03-11"), true, "sets add up");
  assert.equal(h.rules.length, 2);
  assert.equal(withRuleFrom(h.rules, "2026-03-12", { kind: "daily" }, 8000), h.rules, "no change -> no new rule");
  const sameDay = withRuleFrom(h.rules, "2026-03-10", { kind: "daily" }, 9000);
  assert.deepEqual(sameDay.map((r) => [r.from, r.target]), [["2026-03-01", null], ["2026-03-10", 9000]], "same-day edit replaces");
  assert.equal(ruleForDay(h, "2026-02-01").index, 0, "earlier (backfilled) days use the first rule");
});

// ---------- Weekday schedules ----------

test("weekday habit: off days are neutral for the mountain and never break a streak", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 2, 31, 12) });
  // Mon/Wed/Fri, created Sun 1 March 2026; every scheduled day done.
  const h = habit("gym", { rules: rules({ kind: "weekdays", days: [1, 3, 5] }) });
  const done = days("2026-03-01", "2026-03-31").filter((d) => [1, 3, 5].includes(isoWeekday(d)));
  const entries = { gym: marks(done) };
  const m = computeMonthStats(2026, 2, [h], entries, false);
  assert.equal(m.progress, 1, "100%: only scheduled days are climbed");
  assert.equal(m.remainingDays, 0);
  assert.equal(m.days.filter((d) => d.neutral).length, 31 - done.length);
  assert.equal(computeCurrentStreak(h, entries.gym), done.length);
  assert.equal(computeHabitStats(h, entries.gym).completedDays, done.length);
  assert.equal(computeOverallCurrentStreak([h], entries), done.length);
  const perfect = CHALLENGE_POOL.find((c) => c.id === "perfect_discipline");
  assert.equal(perfect.check(m), true);
});

test("weekday habit: a missed scheduled day breaks the streak; marking an off day is a bonus", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 2, 13, 12) }); // Fri 13 March
  const h = habit("gym", { rules: rules({ kind: "weekdays", days: [1, 3, 5] }) });
  const entries = marks(["2026-03-02", "2026-03-04", /* Fri 6 missed */ "2026-03-07" /* Sat: bonus */, "2026-03-09", "2026-03-11"]);
  assert.equal(computeCurrentStreak(h, entries), 3, "Sat bonus + Mon + Wed; today (Fri) still open");
  const stats = computeHabitStats(h, entries);
  assert.equal(stats.completedDays, 5);
  assert.equal(stats.bestStreak, 3);
});

// ---------- Periodic schedules ----------

test("3 times a week: an open week is pending (no penalty), a met week counts every day", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 2, 11, 12) }); // Wed 11 March
  const h = habit("run", { createdAt: "2026-03-02T08:00:00", rules: rules({ kind: "period", times: 3, every: 1, unit: "week" }, "2026-03-02") });
  const entries = { run: marks(["2026-03-02", "2026-03-04", "2026-03-06", "2026-03-10"]) };
  const sched = createScheduler(entries);
  assert.equal(sched.day(h, "2026-03-03").status, "due");
  assert.equal(sched.day(h, "2026-03-03").credit, 1, "met week: every day of it counts");
  assert.equal(sched.day(h, "2026-03-09").status, "pending", "this week isn't over and not met yet");
  assert.equal(sched.day(h, "2026-03-12").status, "pending");

  const m = computeMonthStats(2026, 2, [h], entries, false);
  assert.equal(m.countedDays, 7);
  assert.equal(m.days.find((d) => d.dateKey === "2026-03-09").counted, false);
  assert.equal(m.days.find((d) => d.dateKey === "2026-03-09").neutral, false, "still part of the climb");
  assert.equal(m.days.find((d) => d.dateKey === "2026-03-01").neutral, false);
  assert.equal(m.totalMarks, 4);

  // Streak counts weeks; the open week doesn't break it.
  assert.equal(computeCurrentStreak(h, entries.run), 1);
  // Two more runs this week meet the norm (Mon 9 was backfilled within the 3-day window).
  entries.run["2026-03-09"] = true;
  entries.run["2026-03-11"] = true;
  const m2 = computeMonthStats(2026, 2, [h], entries, false);
  assert.equal(m2.days.find((d) => d.dateKey === "2026-03-09").counted, true);
  assert.equal(m2.days.find((d) => d.dateKey === "2026-03-13").counted, false, "future days are never counted early");
  assert.equal(computeCurrentStreak(h, entries.run), 2);
});

test("periodic: a finished week with 2 of 3 gets partial credit; extra marks earn no extra points", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 2, 20, 12) });
  const h = habit("run", { createdAt: "2026-03-02T08:00:00", rules: rules({ kind: "period", times: 3, every: 1, unit: "week" }, "2026-03-02") });
  const entries = marks(["2026-03-02", "2026-03-03", /* week 2 */ "2026-03-09", "2026-03-10", "2026-03-11", "2026-03-12", "2026-03-13"]);
  const sched = createScheduler({ run: entries });
  assert.equal(sched.day(h, "2026-03-05").credit, 2 / 3);
  const stats = computeHabitStats(h, entries);
  assert.equal(stats.completedDays, 2 + 3, "week 2: only 3 of 5 marks count");
  assert.equal(stats.bestStreak, 1);
  // One habit alone: 2/3 > half, so the first week's days still count.
  const m = computeMonthStats(2026, 2, [h], { run: entries }, false);
  assert.equal(m.days.find((d) => d.dateKey === "2026-03-05").counted, true);
});

test("periodic habit created mid-week: the norm shrinks with the days available", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 2, 20, 12) });
  // Created Saturday 7 March: only 2 days of that week are available.
  const h = habit("run", { createdAt: "2026-03-07T08:00:00", rules: rules({ kind: "period", times: 3, every: 1, unit: "week" }, "2026-03-07") });
  const sched = createScheduler({ run: marks(["2026-03-07"]) });
  const w = sched.window(h, "2026-03-07");
  assert.equal(w.required, 1, "ceil(3 * 2/7) = 1");
  assert.equal(w.met, true);
});

test("once every 6 months / once a year: one mark settles the whole window", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 9, 1, 12) });
  const h = habit("checkup", { createdAt: "2026-01-01T08:00:00", rules: rules({ kind: "period", times: 1, every: 6, unit: "month" }, "2026-01-01") });
  const entries = { checkup: marks(["2026-04-15"]) };
  const sched = createScheduler(entries);
  assert.equal(sched.day(h, "2026-02-01").credit, 1);
  assert.equal(sched.day(h, "2026-08-01").status, "pending");
  assert.equal(computeCurrentStreak(h, entries.checkup), 1);
  // Mixed with a daily habit, an unmet half-year never blocks the daily days.
  const daily = habit("water", { createdAt: "2026-01-01T08:00:00" });
  const allDays = days("2026-09-01", "2026-09-30");
  const all = { ...entries, water: marks(allDays) };
  const m = computeMonthStats(2026, 8, [daily, h], all, false);
  assert.equal(m.progress, 1);
});

test("a schedule change mid-week splits the week: no double counting, nothing retroactive", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 2, 20, 12) });
  const h = habit("run", {
    createdAt: "2026-03-02T08:00:00",
    rules: [
      { from: "2026-03-02", schedule: { kind: "daily" }, target: null },
      { from: "2026-03-05", schedule: { kind: "period", times: 2, every: 1, unit: "week" }, target: null },
    ],
  });
  const entries = marks(["2026-03-02", "2026-03-03", "2026-03-04", "2026-03-06"]);
  const sched = createScheduler({ run: entries });
  assert.equal(sched.day(h, "2026-03-04").status, "due", "daily days before the change");
  const w = sched.window(h, "2026-03-06");
  assert.equal(w.start, "2026-03-05");
  assert.equal(w.end, "2026-03-08");
  assert.equal(w.required, 2, "min(2, 4 days, ceil(2*4/7)=2)");
  assert.equal(w.done, 1);
  assert.equal(computeHabitStats(h, entries).completedDays, 4);
});

// ---------- Pauses ----------

test("habit pause: paused days are neutral, never break streaks, marks still saved", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 2, 31, 12) });
  const h = habit("water", { pauses: [{ id: "p", from: "2026-03-10", to: "2026-03-19" }] });
  const done = days("2026-03-01", "2026-03-31").filter((d) => d < "2026-03-10" || d > "2026-03-19");
  const entries = { water: marks([...done, "2026-03-12"]) };
  const m = computeMonthStats(2026, 2, [h], entries, false);
  assert.equal(m.progress, 1);
  assert.equal(m.days.filter((d) => d.neutral).length, 10);
  assert.equal(m.bestCountedStreak, 21, "the streak runs across the pause");
  assert.equal(computeCurrentStreak(h, entries.water), 22, "21 days + the bonus mark on a paused day");
});

test("global pause covers every habit; a month that is entirely paused is a rest month", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 3, 15, 12) });
  const a = habit("a");
  const b = habit("b", { type: "numeric" });
  const globalPauses = [{ id: "g", from: "2026-03-01", to: "2026-03-31" }];
  const m = computeMonthStats(2026, 2, [a, b], {}, false, { globalPauses });
  assert.equal(m.progress, 0);
  assert.equal(m.restMonth, true);
  assert.equal(m.days.every((d) => d.neutral), true);
  const perfect = CHALLENGE_POOL.find((c) => c.id === "perfect_discipline");
  assert.equal(perfect.check(m), false, "a fully paused month isn't 'perfect'");
  const start = CHALLENGE_POOL.find((c) => c.id === "stable_start");
  assert.equal(start.check(m), false);
  // Points and streaks: nothing lost, nothing gained.
  const stats = computeAppStats([a, b], { a: marks(["2026-04-01"]) }, false, { globalPauses });
  assert.equal(stats.perHabit.find((p) => p.habit.id === "a").completedDays, 1);
});

test("a pause inside a periodic window lowers its norm proportionally", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 2, 20, 12) });
  const h = habit("run", {
    createdAt: "2026-03-01T08:00:00",
    rules: rules({ kind: "period", times: 4, every: 1, unit: "week" }, "2026-03-01"),
    pauses: [{ id: "p", from: "2026-03-09", to: "2026-03-12" }],
  });
  const sched = createScheduler({ run: marks(["2026-03-13", "2026-03-14"]) });
  const w = sched.window(h, "2026-03-13");
  assert.equal(w.required, 2, "3 of 7 days available: ceil(4*3/7) = 2");
  assert.equal(w.met, true);
});

// ---------- Archive ----------

test("archived by stage 1: history stays until the archive day; old archived habits stay out", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 2, 31, 12) });
  const kept = habit("kept", { archived: true, archivedAt: "2026-03-15T10:00:00" });
  const legacy = habit("legacy", { archived: true });
  const entries = { kept: marks(days("2026-03-01", "2026-03-15")), legacy: marks(days("2026-03-01", "2026-03-31")) };
  const stats = computeAppStats([kept, legacy], entries, false);
  assert.deepEqual(stats.historyHabits.map((h) => h.id), ["kept"]);
  assert.deepEqual(stats.activeHabits, []);
  const dayResults = computeMonthDayResults(2026, 2, stats.historyHabits, entries);
  assert.equal(dayResults.filter((d) => d.counted).length, 15);
  assert.equal(dayResults[20].habitsCount, 0, "after archiving the habit isn't expected");
});

// ---------- Year and month edges ----------

test("month and year edges: February, leap day, year change", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2029, 0, 5, 12) });
  const h = habit("water", { createdAt: "2028-02-01T08:00:00" });
  const entries = { water: marks(days("2028-02-01", "2029-01-05")) };
  const feb = computeMonthStats(2028, 1, [h], entries, false);
  assert.equal(feb.days.length, 29);
  assert.equal(feb.progress, 1);
  const weekly = habit("w", { createdAt: "2028-12-25T08:00:00", rules: rules({ kind: "period", times: 1, every: 1, unit: "week" }, "2028-12-25") });
  const sched = createScheduler({ w: marks(["2029-01-01"]) });
  const w = sched.window(weekly, "2028-12-31");
  assert.equal(w.start, "2028-12-25");
  assert.equal(w.end, "2028-12-31", "a week ending on Sunday 31 December");
  assert.equal(w.finished, true);
  assert.equal(sched.window(weekly, "2029-01-01").met, true, "the new year's first week");
});
