// A save this version can't open safely — written by a newer app version,
// or unreadable — must stay byte-for-byte intact: no write path may touch
// it, the original text must be downloadable unchanged, and "start over"
// must keep a verified copy first (or refuse and change nothing).
// Also: storage that can't even be read must not be written to either.

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { installMemoryStorage } from "./helpers/memoryStorage.mjs";
import {
  STORAGE_KEY,
  SCHEMA_VERSION,
  getOriginalSaveText,
  getStorageProblem,
  invalidateStateCache,
  loadState,
  markOriginalDownloadStarted,
  onSaveError,
  saveState,
  startOverFromUnreadableSave,
} from "../js/state/storage.js";
import { addHabit, updateHabit } from "../js/state/habits.js";
import { getAppStats } from "../js/state/derive.js";
import { buildOriginalDataDownload } from "../js/components/storageProblem.js";

const HM_KEY = "habit-mountain:v1";
// Odd whitespace and non-ASCII on purpose: any re-serialization would change it.
const newerSave = `{"schemaVersion": ${SCHEMA_VERSION + 1},\n  "habits": [{"id":"a","name":"Вода 💧","type":"boolean","createdAt":"2026-01-05T10:00:00"}],\n  "entries": {}, "plans": {"futureField": true}}`;
const UNREADABLE = ["{not json", "null", "[]", "42", '"text"', '{"habits":[null]}'];

beforeEach(() => invalidateStateCache());

/** Attempts every kind of write the app can do while booted. */
function tryEveryWrite() {
  const state = loadState();
  saveState(state);
  addHabit({ name: "Сон", type: "boolean" });
  updateHabit("a", { name: "changed" });
  getAppStats(); // unlocks achievements/challenges -> saveState
}

test("newer-version save: detected, never modified, no backup keys written", () => {
  const data = installMemoryStorage({ [STORAGE_KEY]: newerSave, [HM_KEY]: "hm" });
  assert.deepEqual(getStorageProblem(), { reason: "newer", version: SCHEMA_VERSION + 1 });
  const errors = [];
  const off = onSaveError((e) => errors.push(e));
  try {
    tryEveryWrite();
  } finally {
    off();
  }
  assert.equal(data.get(STORAGE_KEY), newerSave);
  assert.deepEqual([...data.keys()].sort(), [HM_KEY, STORAGE_KEY].sort());
  assert.ok(errors.length > 0, "refused writes are reported, not silently dropped");
});

test("newer-version save: the original text is available unchanged and downloads as-is", () => {
  installMemoryStorage({ [STORAGE_KEY]: newerSave });
  assert.equal(getOriginalSaveText(), newerSave);
  const file = buildOriginalDataDownload("newer", getOriginalSaveText(), new Date(2026, 11, 3));
  assert.equal(file.text, newerSave);
  assert.equal(file.fileName, "nutrition-tracker-original-data-2026-12-03.json");
  assert.equal(file.mimeType, "application/json");
});

test("newer-version save can't be discarded through start over", () => {
  const data = installMemoryStorage({ [STORAGE_KEY]: newerSave });
  assert.throws(() => startOverFromUnreadableSave());
  assert.throws(() => startOverFromUnreadableSave({ withoutBackup: true }));
  assert.equal(data.get(STORAGE_KEY), newerSave);
  assert.equal(data.size, 1);
});

for (const raw of UNREADABLE) {
  test(`unreadable save ${JSON.stringify(raw)}: detected and never modified`, () => {
    const data = installMemoryStorage({ [STORAGE_KEY]: raw });
    assert.deepEqual(getStorageProblem(), { reason: "unreadable" });
    tryEveryWrite();
    assert.equal(data.get(STORAGE_KEY), raw);
    assert.equal(data.size, 1, "no automatic backup or other writes");
    assert.equal(getOriginalSaveText(), raw);
  });
}

test("unreadable save downloads byte-for-byte as text", () => {
  installMemoryStorage({ [STORAGE_KEY]: "{broken ✓" });
  const file = buildOriginalDataDownload("unreadable", getOriginalSaveText(), new Date(2026, 0, 9));
  assert.equal(file.text, "{broken ✓");
  assert.equal(file.fileName, "nutrition-tracker-original-data-2026-01-09.txt");
});

test("start over: verified backup first, then a working fresh start; other apps untouched", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 3, 12) });
  const raw = "{broken";
  const data = installMemoryStorage({ [STORAGE_KEY]: raw, [HM_KEY]: "hm" });
  loadState();
  const result = startOverFromUnreadableSave();
  assert.deepEqual(result, { ok: true, backupKey: `nutrition-tracker:backup:unreadable-${Date.now()}` });
  assert.equal(data.get(result.backupKey), raw);
  assert.equal(data.has(STORAGE_KEY), false);
  assert.equal(data.get(HM_KEY), "hm");

  // The app now starts fresh and saves normally.
  assert.equal(getStorageProblem(), null);
  addHabit({ name: "Вода", type: "boolean" });
  assert.equal(JSON.parse(data.get(STORAGE_KEY)).habits[0].name, "Вода");
  assert.equal(data.get(result.backupKey), raw, "the backup survives later saves");
});

test("start over never overwrites an existing backup, even with the same timestamp", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 3, 12) });
  const base = `nutrition-tracker:backup:unreadable-${Date.now()}`;
  const data = installMemoryStorage({ [STORAGE_KEY]: "{third", [base]: "{first", [`${base}-2`]: "{second" });
  loadState();
  const { ok, backupKey } = startOverFromUnreadableSave(); // same Date.now() as both existing keys
  assert.equal(ok, true);
  assert.equal(backupKey, `${base}-3`);
  assert.equal(data.get(base), "{first");
  assert.equal(data.get(`${base}-2`), "{second");
  assert.equal(data.get(backupKey), "{third");
});

test("a failed backup never removes an existing backup with the same timestamp", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 3, 12) });
  const base = `nutrition-tracker:backup:unreadable-${Date.now()}`;
  const data = installMemoryStorage({ [STORAGE_KEY]: "{broken", [base]: "{earlier backup" });
  loadState();
  globalThis.localStorage.setItem = () => {
    throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
  };
  assert.deepEqual(startOverFromUnreadableSave(), { ok: false, reason: "backup-failed" });
  assert.equal(data.get(base), "{earlier backup");
  assert.equal(data.get(STORAGE_KEY), "{broken");
  assert.equal(data.size, 2);
});
test("start over refuses and changes nothing when the backup can't be stored", () => {
  const data = installMemoryStorage({ [STORAGE_KEY]: "{broken" });
  loadState();
  globalThis.localStorage.setItem = () => {
    throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
  };
  assert.deepEqual(startOverFromUnreadableSave(), { ok: false, reason: "backup-failed" });
  assert.equal(data.get(STORAGE_KEY), "{broken");
  assert.equal(data.size, 1);
  assert.deepEqual(getStorageProblem(), { reason: "unreadable" }, "still protected");
});

test("start over refuses when the stored backup doesn't read back identically", () => {
  const data = installMemoryStorage({ [STORAGE_KEY]: "{broken data" });
  loadState();
  const realSet = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = (k, v) => realSet(k, String(v).slice(0, 3)); // silently truncating storage
  assert.deepEqual(startOverFromUnreadableSave(), { ok: false, reason: "backup-failed" });
  assert.equal(data.get(STORAGE_KEY), "{broken data");
  assert.equal(data.size, 1, "the partial backup is removed again");
});

test("start over without a backup is refused until a download of the original was initiated", () => {
  const data = installMemoryStorage({ [STORAGE_KEY]: "{broken", [HM_KEY]: "hm" });
  loadState();
  assert.deepEqual(startOverFromUnreadableSave({ withoutBackup: true }), { ok: false, reason: "download-required" });
  assert.equal(data.get(STORAGE_KEY), "{broken");
  assert.deepEqual(getStorageProblem(), { reason: "unreadable" });

  markOriginalDownloadStarted();
  assert.deepEqual(startOverFromUnreadableSave({ withoutBackup: true }), { ok: true, backupKey: null });
  assert.deepEqual([...data.keys()], [HM_KEY]);
  assert.equal(getStorageProblem(), null);
});
test("storage that can't be read: app runs empty but never writes over what may be there", () => {
  const data = installMemoryStorage({ [STORAGE_KEY]: '{"schemaVersion":2,"habits":[]}' });
  globalThis.localStorage.getItem = () => {
    throw new Error("SecurityError");
  };
  let writes = 0;
  const realSet = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = (...args) => {
    writes++;
    realSet(...args);
  };
  const errors = [];
  const off = onSaveError((e) => errors.push(e));
  try {
    assert.equal(getStorageProblem(), null, "no blocking screen: there is nothing to show or download");
    assert.deepEqual(loadState().habits, []);
    addHabit({ name: "Вода", type: "boolean" });
  } finally {
    off();
  }
  assert.equal(writes, 0);
  assert.equal(errors.length, 1, "the user is told the change was not saved");
  assert.equal(data.get(STORAGE_KEY), '{"schemaVersion":2,"habits":[]}');
});
