// Month/year goals — mutations (pure helpers: js/logic/goals.js).

import { loadState, saveState, generateId } from "./storage.js";
import { normalizeGoal, nextPeriodKey, periodStatus } from "../logic/goals.js";

export function getGoals() {
  return loadState().goals;
}

export function addGoal(fields) {
  const state = loadState();
  const goal = normalizeGoal({ ...fields, id: generateId("goal"), progress: 0, completedAt: null, createdAt: new Date().toISOString() });
  if (!goal) return null;
  state.goals.push(goal);
  saveState(state);
  return goal;
}

function mutate(id, fn) {
  const state = loadState();
  const index = state.goals.findIndex((g) => g.id === id);
  if (index === -1) return null;
  const next = normalizeGoal(fn({ ...state.goals[index] }));
  if (!next) return null;
  state.goals[index] = next;
  saveState(state);
  return next;
}

/** Edits title/note/kind/target/unit (and the period, for a goal that hasn't ended). */
export function updateGoal(id, patch) {
  return mutate(id, (goal) => {
    const merged = { ...goal, ...patch };
    // Reaching (or no longer reaching) a quantity target completes / reopens it.
    if (merged.kind === "quantity" && merged.target) {
      merged.completedAt = merged.progress >= merged.target ? goal.completedAt || new Date().toISOString() : null;
    }
    return merged;
  });
}

/** Adds `delta` (may be negative) to a quantity goal; completes it when the target is reached. */
export function addGoalProgress(id, delta) {
  return mutate(id, (goal) => {
    const progress = Math.max(0, Math.round((goal.progress + delta) * 1000) / 1000);
    const done = goal.target && progress >= goal.target;
    return { ...goal, progress, completedAt: done ? goal.completedAt || new Date().toISOString() : null };
  });
}

export function setGoalProgress(id, value) {
  return mutate(id, (goal) => {
    const progress = Math.max(0, Number(value) || 0);
    const done = goal.target && progress >= goal.target;
    return { ...goal, progress, completedAt: done ? goal.completedAt || new Date().toISOString() : null };
  });
}

export function toggleGoalDone(id) {
  return mutate(id, (goal) => ({ ...goal, completedAt: goal.completedAt ? null : new Date().toISOString() }));
}

export function deleteGoal(id) {
  const state = loadState();
  state.goals = state.goals.filter((g) => g.id !== id);
  saveState(state);
}

/** Copies a goal into the next period of the same kind (or the current one, if it already ended), unfinished. */
export function repeatGoal(id) {
  const goal = loadState().goals.find((g) => g.id === id);
  if (!goal) return null;
  const status = periodStatus(goal);
  let periodKey = nextPeriodKey(goal.period, goal.periodKey);
  if (status === "past") {
    // Into the current period rather than one that is already over.
    const now = new Date();
    periodKey = goal.period === "year" ? String(now.getFullYear()) : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }
  return addGoal({ title: goal.title, note: goal.note, period: goal.period, periodKey, kind: goal.kind, target: goal.target, unit: goal.unit });
}
