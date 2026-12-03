// localStorage persistence layer + tiny pub/sub so views can re-render after
// any mutation without a framework. All reads/writes to the app's data MUST
// go through loadState()/saveState() so schema shape stays consistent.

import { addDaysToKey, dateKeyFromDate, EDITABLE_WINDOW_DAYS, todayKey } from "../logic/dateUtils.js";

const STORAGE_KEY = "habit-mountain:v1";
const SCHEMA_VERSION = 2;

const DEFAULT_ICONS = ["⭐", "🌱", "💧", "📚", "🏃", "🧘", "🎯", "☀️"];
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function emptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    habits: [],
    entries: {},
    meta: {
      firstAscentStart: null,
      unlockedAchievements: {},
      completedChallenges: {},
      incompleteChallenges: {},
      lastSeenMonth: null,
      // "YYYY-MM" of the month the summit-celebration confetti (js/
      // components/summitCelebration.js) was last shown for, or null —
      // same nullable-monthKey shape as lastSeenMonth above, just a
      // separate flag since the two fire on unrelated conditions (a new
      // month starting vs. reaching 100% within the current one).
      summitCelebrationShownMonth: null,
      // False only here (emptyState() — a genuinely first-ever visit, or a
      // raw save so old/malformed it has no meta object at all, see the
      // migrate() comment below) — this is the one flag whose "unset"
      // default must mean "show the onboarding tour", not "already seen".
      onboardingCompleted: false,
      settings: { theme: "system", notificationsEnabled: false, defaultUnit: "раз" },
    },
  };
}

function recoverFirstAscentStart(habits, entries) {
  const today = todayKey();
  const createdDays = habits.map(({ createdAt }) => dateKeyFromDate(new Date(createdAt)));
  if (!createdDays.length || createdDays.some((day) => !DATE_KEY.test(day) || day > today)) {
    return false;
  }
  const firstDay = createdDays.reduce((first, day) => (day < first ? day : first));
  const monthStart = firstDay.slice(0, 7) + "-01";
  // An older entry can be the only remaining evidence of a previous month.
  const earliestBackfill = new Map(habits.map((habit, index) => [
    habit.id,
    addDaysToKey(createdDays[index], 1 - EDITABLE_WINDOW_DAYS),
  ]));
  const hasOlderEntries = Object.entries(entries).some(([id, days]) => {
    const earliest = earliestBackfill.get(id) ?? monthStart;
    return Object.keys(days || {}).some((day) => DATE_KEY.test(day) && day < monthStart && day < earliest);
  });
  if (hasOlderEntries) return false;
  return firstDay;
}

// Exported so settingsView.js's "Импорт данных" can run an uploaded export
// file through the exact same defensive validation loadState() applies to
// whatever's already in localStorage — an imported file is just as
// untrusted as raw localStorage content (hand-edited, from an older
// version, or genuinely corrupt), so it must never be trusted verbatim.
export function migrate(raw) {
  // Manual, defensive migration — every field is individually type-checked
  // so older data (missing fields this version added) still loads cleanly
  // instead of throwing or silently losing everything.
  if (!raw || typeof raw !== "object") return emptyState();
  const state = emptyState();
  if (Array.isArray(raw.habits)) {
    state.habits = raw.habits.map((h, i) => ({
      ...h,
      icon: typeof h.icon === "string" && h.icon ? h.icon : DEFAULT_ICONS[i % DEFAULT_ICONS.length],
    }));
  }
  if (raw.entries && typeof raw.entries === "object") state.entries = raw.entries;
  if (raw.meta && typeof raw.meta === "object") {
    state.meta.unlockedAchievements =
      raw.meta.unlockedAchievements && typeof raw.meta.unlockedAchievements === "object"
        ? raw.meta.unlockedAchievements
        : {};
    state.meta.completedChallenges =
      raw.meta.completedChallenges && typeof raw.meta.completedChallenges === "object"
        ? raw.meta.completedChallenges
        : {};
    state.meta.incompleteChallenges =
      raw.meta.incompleteChallenges && typeof raw.meta.incompleteChallenges === "object"
        ? raw.meta.incompleteChallenges
        : {};
    state.meta.lastSeenMonth = typeof raw.meta.lastSeenMonth === "string" ? raw.meta.lastSeenMonth : null;
    state.meta.summitCelebrationShownMonth =
      typeof raw.meta.summitCelebrationShownMonth === "string" ? raw.meta.summitCelebrationShownMonth : null;
    // Unlike every other field above (which fall back to a fresh default
    // when missing), this one inverts: a *missing* onboardingCompleted
    // means "this save predates the onboarding feature" — an existing
    // user, who must NOT suddenly see a first-run tour after an update —
    // so it defaults to true (already seen), not false. The only way this
    // legitimately comes out false is an explicit stored `false`, meaning
    // a genuinely new install that reloaded before finishing/skipping the
    // tour — that one real case must keep showing it.
    state.meta.onboardingCompleted = raw.meta.onboardingCompleted !== false;
    const rawSettings = raw.meta.settings && typeof raw.meta.settings === "object" ? raw.meta.settings : {};
    state.meta.settings = {
      theme: ["system", "light", "dark"].includes(rawSettings.theme) ? rawSettings.theme : "system",
      notificationsEnabled: rawSettings.notificationsEnabled === true,
      defaultUnit: typeof rawSettings.defaultUnit === "string" && rawSettings.defaultUnit ? rawSettings.defaultUnit : "раз",
    };
  }
  // Recover the first climb even if its month ended before the app updated.
  const start = raw.meta?.firstAscentStart;
  if (typeof start === "string" && DATE_KEY.test(start)) {
    state.meta.firstAscentStart = start;
  } else if (start === false || state.habits.length || Object.keys(state.entries).length) {
    state.meta.firstAscentStart = recoverFirstAscentStart(state.habits, state.entries);
  }
  return state;
}

let cachedState = null;
const subscribers = new Set();

export function loadState() {
  if (cachedState) return cachedState;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedState = emptyState();
      return cachedState;
    }
    const parsed = JSON.parse(raw);
    cachedState = migrate(parsed);
    const start = cachedState.meta.firstAscentStart;
    if (typeof start === "string" && start !== parsed?.meta?.firstAscentStart) {
      persistState(cachedState);
    }
  } catch (err) {
    console.warn("Habit Mountain: failed to load state, starting fresh.", err);
    cachedState = emptyState();
  }
  return cachedState;
}

export function saveState(state) {
  cachedState = state;
  persistState(state);
  notifySubscribers();
}

function persistState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn("Habit Mountain: failed to save state (quota exceeded?).", err);
  }
}

export function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

function notifySubscribers() {
  for (const fn of subscribers) {
    try {
      fn(cachedState);
    } catch (err) {
      console.error("Habit Mountain: subscriber failed", err);
    }
  }
}

export function generateId(prefix) {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}_${time}${rand}`;
}
