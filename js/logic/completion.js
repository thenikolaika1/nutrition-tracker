import { ruleForDay, currentRule } from "./habitRules.js";

// A numeric habit's stored value is either a plain number (single entry)
// or an array of per-set numbers ("подходы") — the day's total is always
// derived, never stored separately, so it can't drift from the sets.
export function getNumericTotal(value) {
  if (typeof value === "number") return value;
  if (Array.isArray(value)) {
    return value.reduce((sum, n) => sum + (typeof n === "number" ? n : 0), 0);
  }
  return 0;
}

/**
 * The daily norm of a numeric habit on `dateKey` (the rule in force that
 * day — see habitRules.js), or null for "any value above zero". Without a
 * dateKey: the norm in force today.
 */
export function targetForDay(habit, dateKey) {
  if (habit.type !== "numeric") return null;
  return (dateKey ? ruleForDay(habit, dateKey).rule : currentRule(habit)).target ?? null;
}

// Whether a stored entry value counts as "done" for a given habit type.
// A numeric habit with a norm needs the day's total to reach it; without
// one (every habit created before norms existed) any value above zero
// counts — unchanged from before.
export function isDayComplete(habit, value, dateKey) {
  if (value === undefined || value === null) return false;
  if (habit.type === "boolean") return value === true;
  if (habit.type === "numeric") {
    const total = getNumericTotal(value);
    const target = targetForDay(habit, dateKey);
    return target ? total >= target : total > 0;
  }
  return false;
}
