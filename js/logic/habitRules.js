// Per-habit schedule rules (stage 1, schema v3).
//
// A habit carries `rules`: an ordered list of
//   { from: "YYYY-MM-DD", schedule, target }
// Each rule applies from its `from` day until the next rule's `from`. The
// first rule also covers any earlier (backfilled) day. Changing a habit's
// schedule or daily norm never rewrites an old rule — it appends a new one
// starting today — so days already lived through keep being judged by the
// rule that was in force back then.
//
// schedule is one of
//   { kind: "daily" }
//   { kind: "weekdays", days: [1..7] }                 ISO: 1 = Monday
//   { kind: "period", times, every, unit }             unit: day | week | month
//     "3 раза в неделю"      = { times: 3, every: 1, unit: "week" }
//     "раз в 3 дня"          = { times: 1, every: 3, unit: "day" }
//     "раз в полгода"        = { times: 1, every: 6, unit: "month" }
//     "раз в год"            = { times: 1, every: 12, unit: "month" }
//
// target: a positive number (numeric habits only: "норма за день") or null,
// meaning "any value above zero counts" — exactly the pre-stage-1 rule, so
// every migrated habit keeps its history unchanged.

import { dateKeyFromDate, isValidDateKey, todayKey } from "./dateUtils.js";

export const TIME_OF_DAY = ["morning", "day", "evening", "any"];
export const TIME_OF_DAY_LABELS = { morning: "Утро", day: "День", evening: "Вечер", any: "В любое время" };
export const PERIOD_UNITS = ["day", "week", "month"];

const MAX_EVERY = { day: 365, week: 52, month: 24 };

function positiveInt(value, max) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
}

/** Most completions one window can hold — one mark per day is the only hard limit. */
export function maxTimesFor(every, unit) {
  if (unit === "day") return every;
  if (unit === "week") return every * 7;
  return every * 28; // the shortest possible month window; longer ones simply allow fewer misses
}

export function normalizeSchedule(raw) {
  if (!raw || typeof raw !== "object") return { kind: "daily" };
  if (raw.kind === "weekdays" && Array.isArray(raw.days)) {
    const days = [...new Set(raw.days.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort();
    if (days.length === 0 || days.length === 7) return { kind: "daily" };
    return { kind: "weekdays", days };
  }
  if (raw.kind === "period" && PERIOD_UNITS.includes(raw.unit)) {
    const every = positiveInt(raw.every, MAX_EVERY[raw.unit]);
    const times = positiveInt(raw.times, 10000);
    if (!every || !times) return { kind: "daily" };
    const capped = Math.min(times, maxTimesFor(every, raw.unit));
    // "Every day, once" is just daily — store it the simple way.
    if (raw.unit === "day" && capped === every) return { kind: "daily" };
    return { kind: "period", times: capped, every, unit: raw.unit };
  }
  return { kind: "daily" };
}

export function normalizeTarget(raw) {
  const n = Number(raw);
  return raw !== null && raw !== "" && Number.isFinite(n) && n > 0 ? n : null;
}

/** The day a habit's history starts by its createdAt — or null when createdAt is unusable. */
function createdDayOf(habit) {
  const key = dateKeyFromDate(new Date(habit?.createdAt));
  return isValidDateKey(key) ? key : null;
}

/**
 * Validated, sorted rule list for a stored habit. Missing or broken rules
 * become the single legacy rule: daily, no norm, from the creation day.
 */
export function normalizeRules(rawRules, habit) {
  const fallbackFrom = createdDayOf(habit) || todayKey();
  const list = Array.isArray(rawRules)
    ? rawRules
        .filter((r) => r && typeof r === "object" && isValidDateKey(r.from))
        .map((r) => ({ from: r.from, schedule: normalizeSchedule(r.schedule), target: normalizeTarget(r.target) }))
    : [];
  if (list.length === 0) return [{ from: fallbackFrom, schedule: { kind: "daily" }, target: null }];
  list.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  // One rule per day: a later entry for the same day replaces the earlier one.
  const byDay = [];
  for (const rule of list) {
    if (byDay.length && byDay.at(-1).from === rule.from) byDay[byDay.length - 1] = rule;
    else byDay.push(rule);
  }
  return byDay;
}

/** The habit's rules, tolerating a habit object that hasn't been through migrate(). */
export function habitRules(habit) {
  return Array.isArray(habit.rules) && habit.rules.length ? habit.rules : normalizeRules(null, habit);
}

/** { rule, index, rules } in force on `dateKey` (the first rule for days before it). */
export function ruleForDay(habit, dateKey) {
  const rules = habitRules(habit);
  let index = 0;
  for (let i = 1; i < rules.length; i++) {
    if (rules[i].from <= dateKey) index = i;
    else break;
  }
  return { rule: rules[index], index, rules };
}

/** The rule in force now (used where no particular day is in question). */
export function currentRule(habit) {
  return ruleForDay(habit, todayKey()).rule;
}

/**
 * A copy of `rules` with `{schedule, target}` in force from `fromKey` on —
 * earlier rules are never touched. Returns the same array when nothing
 * actually changes, so an unchanged edit adds no history.
 */
export function withRuleFrom(rules, fromKey, schedule, target) {
  const next = { from: fromKey, schedule: normalizeSchedule(schedule), target: normalizeTarget(target) };
  const inForce = [...rules].reverse().find((r) => r.from <= fromKey) || rules[0];
  if (inForce && sameRule(inForce, next)) return rules;
  const kept = rules.filter((r) => r.from < fromKey);
  if (kept.length === 0) {
    // The habit's very first rule is being replaced (e.g. edited on its
    // creation day): keep the original start so backfilled days stay covered.
    return [{ ...next, from: rules[0]?.from && rules[0].from < fromKey ? rules[0].from : fromKey }];
  }
  return [...kept, next];
}

function sameRule(a, b) {
  return JSON.stringify(a.schedule) === JSON.stringify(b.schedule) && a.target === b.target;
}

export function isPeriodic(schedule) {
  return schedule.kind === "period";
}

// ---------- Human-readable texts ----------

const WEEKDAY_SHORT = ["", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const plural = new Intl.PluralRules("ru");
export function pluralRu(n, one, few, many) {
  const form = plural.select(n);
  return form === "one" ? one : form === "few" ? few : many;
}

/** "Каждый день", "Пн, Ср, Пт", "3 раза в неделю", "Раз в 2 месяца", "Раз в полгода" … */
export function describeSchedule(schedule) {
  if (schedule.kind === "weekdays") return schedule.days.map((d) => WEEKDAY_SHORT[d]).join(", ");
  if (schedule.kind !== "period") return "Каждый день";
  const { times, every, unit } = schedule;
  const timesText = times === 1 ? "Раз" : `${times} ${pluralRu(times, "раз", "раза", "раз")}`;
  if (unit === "month" && every === 6) return `${timesText} в полгода`;
  if (unit === "month" && every === 12) return `${timesText} в год`;
  const unitWords = {
    day: ["день", "дня", "дней"],
    week: ["неделю", "недели", "недель"],
    month: ["месяц", "месяца", "месяцев"],
  }[unit];
  if (every === 1) return `${timesText} в ${unitWords[0]}`;
  return `${timesText} в ${every} ${pluralRu(every, unitWords[0], unitWords[1], unitWords[2])}`;
}

/** Short name of a period window for status lines: "на этой неделе", "за 3 дня", … */
export function windowLabel(schedule) {
  const { every, unit } = schedule;
  if (unit === "week") return every === 1 ? "на этой неделе" : `за ${every} ${pluralRu(every, "неделю", "недели", "недель")}`;
  if (unit === "month") {
    if (every === 1) return "в этом месяце";
    if (every === 6) return "в этом полугодии";
    if (every === 12) return "в этом году";
    return `за ${every} ${pluralRu(every, "месяц", "месяца", "месяцев")}`;
  }
  return `за ${every} ${pluralRu(every, "день", "дня", "дней")}`;
}
