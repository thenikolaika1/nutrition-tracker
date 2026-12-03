// Storage layer risks: isolation from the original Habit Mountain app on a
// shared origin, a reset that only removes this app's keys, failed saves
// that must be reported, unreadable or differently-versioned data that must
// never be silently overwritten, and the manual import path.

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { installMemoryStorage } from "./helpers/memoryStorage.mjs";
import {
  STORAGE_KEY,
  SCHEMA_VERSION,
  invalidateStateCache,
  isNewerSchema,
  loadState,
  migrate,
  onSaveError,
  resetAppData,
  saveState,
  subscribe,
} from "../js/state/storage.js";
import { addHabit } from "../js/state/habits.js";

const HABIT_MOUNTAIN_KEY = "habit-mountain:v1";
const habitMountainSave = JSON.stringify({
  schemaVersion: 2,
  habits: [{ id: "hb_1", name: "Читать", type: "boolean", createdAt: "2026-01-05T10:00:00", icon: "📚" }],
  entries: { hb_1: { "2026-01-05": true } },
  meta: { firstAscentStart: "2026-01-05", onboardingCompleted: true },
});

beforeEach(() => invalidateStateCache());

test("uses its own key, never the original app's", () => {
  assert.equal(STORAGE_KEY, "nutrition-tracker:v1");
  assert.ok(!STORAGE_KEY.startsWith("habit-mountain"));
});

test("Habit Mountain data on the same origin is neither read nor modified", () => {
  const data = installMemoryStorage({ [HABIT_MOUNTAIN_KEY]: habitMountainSave, "other-app": "x" });
  const state = loadState();
  assert.deepEqual(state.habits, [], "a fresh install starts empty instead of picking up Habit Mountain's habits");
  assert.equal(state.meta.onboardingCompleted, false);

  addHabit({ name: "Вода", type: "boolean" });
  assert.equal(data.get(HABIT_MOUNTAIN_KEY), habitMountainSave);
  assert.equal(data.get("other-app"), "x");
  assert.equal(JSON.parse(data.get(STORAGE_KEY)).habits[0].name, "Вода");
  assert.deepEqual([...data.keys()].sort(), [HABIT_MOUNTAIN_KEY, STORAGE_KEY, "other-app"].sort());
});

test("reset removes this app's state and backups only", () => {
  const data = installMemoryStorage({
    [HABIT_MOUNTAIN_KEY]: habitMountainSave,
    "habit-mountain:something-else": "keep",
    "other-app": "keep",
    [STORAGE_KEY]: JSON.stringify({ schemaVersion: SCHEMA_VERSION, habits: [], entries: {} }),
    "nutrition-tracker:backup:v1": "{}",
  });
  loadState();
  resetAppData();
  assert.deepEqual([...data.keys()].sort(), [HABIT_MOUNTAIN_KEY, "habit-mountain:something-else", "other-app"].sort());
  assert.equal(data.get(HABIT_MOUNTAIN_KEY), habitMountainSave);
  assert.deepEqual(loadState().habits, [], "nothing is left in memory either");
});

test("a failed save is reported, the change stays on screen, nothing throws", () => {
  installMemoryStorage();
  const errors = [];
  const renders = [];
  const offError = onSaveError((err) => errors.push(err));
  const offRender = subscribe((state) => renders.push(state.habits.length));
  try {
    loadState();
    globalThis.localStorage.setItem = () => {
      throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
    };
    assert.doesNotThrow(() => addHabit({ name: "Сон", type: "boolean" }));
    assert.equal(errors.length, 1);
    assert.equal(errors[0].name, "QuotaExceededError");
    assert.deepEqual(renders, [1], "views still re-render with the in-memory change");
    assert.equal(loadState().habits.length, 1);
  } finally {
    offError();
    offRender();
  }
});

test("a successful save reports no error", () => {
  installMemoryStorage();
  const errors = [];
  const off = onSaveError((err) => errors.push(err));
  try {
    addHabit({ name: "Сон", type: "boolean" });
    assert.deepEqual(errors, []);
  } finally {
    off();
  }
});

test("unreadable stored data is kept aside, not overwritten by the next save", () => {
  const data = installMemoryStorage({ [STORAGE_KEY]: "{not json" });
  assert.deepEqual(loadState().habits, []);
  addHabit({ name: "Вода", type: "boolean" });
  assert.equal(data.get("nutrition-tracker:backup:unreadable"), "{not json");
});

test("current-version data loads without creating backups", () => {
  const raw = JSON.stringify({ schemaVersion: SCHEMA_VERSION, habits: [], entries: {}, meta: {} });
  const data = installMemoryStorage({ [STORAGE_KEY]: raw });
  loadState();
  assert.deepEqual([...data.keys()], [STORAGE_KEY]);
});

test("older data is copied aside before being upgraded and keeps its content", () => {
  const raw = JSON.stringify({
    habits: [{ id: "a", name: "Вода", type: "boolean", createdAt: "2026-01-05T10:00:00" }],
    entries: { a: { "2026-01-05": true } },
  });
  const data = installMemoryStorage({ [STORAGE_KEY]: raw });
  const state = loadState();
  assert.equal(state.schemaVersion, SCHEMA_VERSION);
  assert.equal(state.habits[0].name, "Вода");
  assert.deepEqual(state.entries, { a: { "2026-01-05": true } });
  assert.equal(data.get("nutrition-tracker:backup:v1"), raw);

  // The first copy is never overwritten by later loads.
  invalidateStateCache();
  data.set(STORAGE_KEY, JSON.stringify({ habits: [] }));
  loadState();
  assert.equal(data.get("nutrition-tracker:backup:v1"), raw);
});

test("data from a newer app version is copied aside before anything can drop its fields", () => {
  const raw = JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1, habits: [], entries: {}, futureField: { keep: true } });
  const data = installMemoryStorage({ [STORAGE_KEY]: raw });
  loadState();
  addHabit({ name: "Вода", type: "boolean" });
  assert.equal(data.get(`nutrition-tracker:backup:v${SCHEMA_VERSION + 1}`), raw);
});

test("manual import of a Habit Mountain export keeps its habits and history", () => {
  const imported = migrate(JSON.parse(habitMountainSave));
  assert.equal(imported.schemaVersion, SCHEMA_VERSION);
  assert.equal(imported.habits[0].name, "Читать");
  assert.deepEqual(imported.entries, { hb_1: { "2026-01-05": true } });
  assert.equal(imported.meta.firstAscentStart, "2026-01-05");
  assert.equal(isNewerSchema(JSON.parse(habitMountainSave)), false);
});

test("import refuses only files from a newer schema", () => {
  assert.equal(isNewerSchema({ schemaVersion: SCHEMA_VERSION + 1 }), true);
  assert.equal(isNewerSchema({ schemaVersion: SCHEMA_VERSION }), false);
  assert.equal(isNewerSchema({}), false);
  assert.equal(isNewerSchema(null), false);
  assert.equal(isNewerSchema({ schemaVersion: "9" }), false);
});
