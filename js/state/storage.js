// localStorage persistence layer + tiny pub/sub so views can re-render after
// any mutation without a framework. All reads/writes to the app's data MUST
// go through loadState()/saveState() so schema shape stays consistent.

import { addDaysToKey, dateKeyFromDate, EDITABLE_WINDOW_DAYS, isValidDateKey, todayKey } from "../logic/dateUtils.js";
import { normalizeRules, normalizeTarget, TIME_OF_DAY } from "../logic/habitRules.js";
import { normalizePauses } from "../logic/schedule.js";
import { normalizeGoals } from "../logic/goals.js";
import { normalizeEvents } from "../logic/events.js";

// Every key this app ever writes starts with STORAGE_PREFIX. The original
// Habit Mountain app (same codebase, possibly served from the same origin,
// e.g. <user>.github.io/habit-mountain/ next to .../nutrition-tracker/)
// uses "habit-mountain:v1" — localStorage is shared per ORIGIN, not per
// path, so this app must never read, write or clear that key. Its data is
// deliberately NOT migrated over automatically; the only way to bring it in
// is the user's own explicit "Импорт данных" of an exported file.
const STORAGE_PREFIX = "nutrition-tracker:";
export const STORAGE_KEY = `${STORAGE_PREFIX}v1`;
// Raw copies of stored data kept before anything could overwrite it — see
// preserveRawCopy(). Same prefix, so a reset removes them too.
const BACKUP_KEY_PREFIX = `${STORAGE_PREFIX}backup:`;

// Version of the shape of the saved state. Bump it together with a new
// MIGRATIONS step whenever the shape changes.
export const SCHEMA_VERSION = 3;

/**
 * Ordered upgrade steps: MIGRATIONS[n] turns schema-n data into schema n+1.
 * upgradeSchema() runs them in sequence from the stored version up to
 * SCHEMA_VERSION, after which migrate() normalizes every field defensively.
 *
 * Version 1 is any save without a schemaVersion field (the earliest Habit
 * Mountain builds); v1 -> v2 needs no structural change because migrate()'s
 * field-by-field normalization already fills in everything v2 added.
 *
 * v2 -> v3 (stage 1: schedules, norms, pauses, time of day, goals, events)
 * only ADDS fields, and migrate() fills every one of them in defensively:
 * each habit gets a single "every day, no norm" rule from its creation
 * day — exactly how v2 judged it — so no past day, streak, point or
 * mountain changes. Nothing is removed or renamed. The untouched v2 text is
 * kept as a backup (preserveRawCopy) before the first v3 save.
 */
const MIGRATIONS = {
  1: (data) => data,
  2: (data) => data,
};

/** The schema version a raw (parsed, untrusted) save claims to be — 1 when absent or invalid. */
export function storedSchemaVersion(raw) {
  const v = raw && typeof raw === "object" ? raw.schemaVersion : undefined;
  return Number.isInteger(v) && v >= 1 ? v : 1;
}

/** True when `raw` was written by a newer version of the app than this one. */
export function isNewerSchema(raw) {
  return storedSchemaVersion(raw) > SCHEMA_VERSION;
}

function upgradeSchema(raw) {
  let data = raw;
  for (let v = storedSchemaVersion(raw); v < SCHEMA_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (typeof step !== "function") throw new Error(`No migration from schema v${v}`);
    data = step(data);
  }
  return data;
}

const DEFAULT_ICONS = ["⭐", "🌱", "💧", "📚", "🏃", "🧘", "🎯", "☀️"];
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function emptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    habits: [],
    entries: {},
    // Stage 1: month/year goals and planned events (js/logic/goals.js,
    // js/logic/events.js) — independent of habits.
    goals: [],
    events: [],
    meta: {
      firstAscentStart: null,
      // Pauses for all habits at once: [{ id, from, to }] (inclusive days).
      pauses: [],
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
  raw = upgradeSchema(raw);
  const state = emptyState();
  if (Array.isArray(raw.habits)) {
    state.habits = raw.habits.map((h, i) => normalizeHabit(h, i));
  }
  if (raw.entries && typeof raw.entries === "object") state.entries = raw.entries;
  state.goals = normalizeGoals(raw.goals);
  state.events = normalizeEvents(raw.events);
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
    state.meta.pauses = normalizePauses(raw.meta.pauses, isValidDateKey);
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

const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * One stored habit, with every stage-1 field validated or filled in. Unknown
 * fields are kept as they are. A habit that isn't even an object makes the
 * whole save unreadable (as before): guessing would risk losing data.
 */
/** name / unit / description as strings; only fields that are present and not strings are touched. */
function textFields(h) {
  const out = {};
  for (const key of ["name", "unit", "description"]) {
    if (key in h && typeof h[key] !== "string") out[key] = h[key] === null || typeof h[key] === "object" ? "" : String(h[key]);
  }
  return out;
}

function normalizeHabit(h, i) {
  if (!h || typeof h !== "object" || Array.isArray(h)) throw new Error("Habit is not an object");
  return {
    ...h,
    // V64: text fields must be text. A file (or an old save) with a number or
    // an object here would crash the screens; ordinary saves already hold
    // strings and pass through unchanged.
    ...textFields(h),
    icon: typeof h.icon === "string" && h.icon ? h.icon : DEFAULT_ICONS[i % DEFAULT_ICONS.length],
    // Schedule + daily norm history; see js/logic/habitRules.js.
    rules: normalizeRules(h.rules, h),
    timeOfDay: TIME_OF_DAY.includes(h.timeOfDay) ? h.timeOfDay : "any",
    time: typeof h.time === "string" && CLOCK_TIME.test(h.time) ? h.time : "",
    // Step of the "+" quick button for numeric habits.
    quickStep: normalizeTarget(h.quickStep) ?? 1,
    pauses: normalizePauses(h.pauses, isValidDateKey),
    // When the habit was archived by stage 1+ (its history ends that day);
    // null for active habits and for ones archived by older versions.
    archivedAt: h.archived && typeof h.archivedAt === "string" ? h.archivedAt : null,
  };
}

let cachedState = null;
const subscribers = new Set();
const saveErrorListeners = new Set();

// Set when the stored save can't be used safely by this version — see
// detectStorageProblem(). While set, NOTHING is written to storage, so the
// original save stays byte-for-byte intact until the user decides (update
// the app, download it, or explicitly start over).
//   { reason: "newer", version, rawText } — written by a newer app version
//   { reason: "unreadable", rawText }     — not valid JSON / not a save
let storageProblem = null;
// Set when localStorage could not even be READ (blocked, unavailable). The
// app then runs on an empty in-memory state, and writes are refused too:
// whatever is stored there may well be the user's real data.
let storageUnreadable = false;
// V64, several tabs / windows: the exact text this tab last read from or
// wrote to storage. A save first checks that storage still holds exactly
// this; if another tab has saved in between, this tab's (stale) state is
// dropped and reloaded instead of overwriting the other tab's changes.
// `undefined` = nothing read yet.
let knownRaw;
const externalChangeListeners = new Set();

export function loadState() {
  if (cachedState) return cachedState;
  let rawText;
  try {
    rawText = localStorage.getItem(STORAGE_KEY);
    knownRaw = rawText;
  } catch (err) {
    console.warn("Habit Mountain: storage could not be read; saving is disabled for this session.", err);
    storageUnreadable = true;
    cachedState = emptyState();
    return cachedState;
  }
  if (!rawText) {
    cachedState = emptyState();
    return cachedState;
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Not a saved state object");
    if (isNewerSchema(parsed)) {
      storageProblem = { reason: "newer", version: storedSchemaVersion(parsed), rawText };
      cachedState = emptyState();
      return cachedState;
    }
    cachedState = migrate(parsed);
  } catch (err) {
    console.warn("Habit Mountain: stored data is unreadable; nothing will be written until the user decides.", err);
    storageProblem = { reason: "unreadable", rawText };
    cachedState = emptyState();
    return cachedState;
  }

  // An older save about to be upgraded: keep its original text aside first.
  if (parsed.schemaVersion !== SCHEMA_VERSION) {
    preserveRawCopy(`v${storedSchemaVersion(parsed)}`, rawText);
  }
  const start = cachedState.meta.firstAscentStart;
  if (typeof start === "string" && start !== parsed.meta?.firstAscentStart) {
    persistState(cachedState);
  }
  return cachedState;
}

/**
 * Why the stored save can't be opened, or null if it's fine:
 * { reason: "newer", version } or { reason: "unreadable" }. Loads state
 * first if that hasn't happened yet.
 */
export function getStorageProblem() {
  loadState();
  if (!storageProblem) return null;
  const { reason, version } = storageProblem;
  return reason === "newer" ? { reason, version } : { reason };
}

/** The stored save exactly as found (unparsed, unmodified) while there is a storage problem; otherwise null. */
export function getOriginalSaveText() {
  loadState();
  return storageProblem ? storageProblem.rawText : null;
}

// Set once the user has started downloading the original save in this
// session (see markOriginalDownloadStarted()). A reset WITHOUT a backup is
// only allowed after that: when no copy can be kept on the device, the
// download is the only remaining copy. The browser can't confirm the file
// was actually saved — this only records that the user initiated it.
let originalDownloadStarted = false;

/** Records that the user initiated "Скачать исходные данные" (not that the file was saved). */
export function markOriginalDownloadStarted() {
  originalDownloadStarted = true;
}

/**
 * "Начать заново" for an unreadable save. First copies the original text
 * to a NEW backup key (never one that already exists) and reads it back to
 * verify; only then removes the unusable save. Returns:
 *   { ok: true, backupKey }                   — backed up and cleared
 *   { ok: false, reason: "backup-failed" }    — nothing changed; the caller
 *     must offer a download and may retry with { withoutBackup: true }
 *   { ok: false, reason: "download-required" } — withoutBackup was asked
 *     for before the user initiated a download; nothing changed
 *   { ok: true, backupKey: null }             — cleared without a backup
 * Refuses (throws) for anything but an unreadable save: a newer-version
 * save is never discarded from here.
 */
export function startOverFromUnreadableSave({ withoutBackup = false } = {}) {
  loadState();
  if (!storageProblem || storageProblem.reason !== "unreadable") {
    throw new Error("startOverFromUnreadableSave() is only for an unreadable save");
  }
  const { rawText } = storageProblem;
  let backupKey = null;
  if (withoutBackup) {
    if (!originalDownloadStarted) return { ok: false, reason: "download-required" };
  } else {
    let created = false;
    try {
      backupKey = unusedKey(`${BACKUP_KEY_PREFIX}unreadable-${Date.now()}`);
      localStorage.setItem(backupKey, rawText);
      created = true;
      if (localStorage.getItem(backupKey) !== rawText) throw new Error("Backup read-back mismatch");
    } catch (err) {
      console.warn("Habit Mountain: could not back up the unreadable save.", err);
      // Only ever remove a key this call created itself.
      if (created) {
        try {
          localStorage.removeItem(backupKey);
        } catch {
          // Nothing more to clean up.
        }
      }
      return { ok: false, reason: "backup-failed" };
    }
  }
  localStorage.removeItem(STORAGE_KEY);
  storageProblem = null;
  cachedState = null;
  knownRaw = undefined;
  return { ok: true, backupKey };
}

/**
 * "Импорт данных": replaces the whole state with an already-migrated
 * import — but first keeps the CURRENT save, byte for byte, under a new
 * backup key (never overwriting an existing one) and verifies it. If that
 * copy can't be stored, nothing is replaced. Returns
 *   { ok: true, backupKey }            (backupKey null when there was no save yet)
 *   { ok: false, reason: "backup-failed" | "protected" | "save-failed" }
 */
export function replaceStateFromImport(imported) {
  loadState();
  if (storageProblem || storageUnreadable) return { ok: false, reason: "protected" };
  let backupKey = null;
  let current = null;
  try {
    current = localStorage.getItem(STORAGE_KEY);
  } catch {
    return { ok: false, reason: "backup-failed" };
  }
  if (current) {
    let created = false;
    try {
      backupKey = unusedKey(`${BACKUP_KEY_PREFIX}before-import-${Date.now()}`);
      localStorage.setItem(backupKey, current);
      created = true;
      if (localStorage.getItem(backupKey) !== current) throw new Error("Backup read-back mismatch");
    } catch (err) {
      console.warn("Habit Mountain: could not back up the current data before import.", err);
      if (created) {
        try {
          localStorage.removeItem(backupKey);
        } catch {
          // Nothing more to clean up.
        }
      }
      return { ok: false, reason: "backup-failed" };
    }
  }
  // The copy just made is of exactly `current`; the import replaces that.
  knownRaw = current;
  const error = persistState(imported);
  if (error) return { ok: false, reason: error.conflict ? "conflict" : "save-failed", backupKey };
  cachedState = imported;
  notifySubscribers();
  return { ok: true, backupKey };
}

/** `base`, or `base-2`, `base-3`, ... — the first key not present in storage. */
function unusedKey(base) {
  if (localStorage.getItem(base) === null) return base;
  for (let i = 2; i < 1000; i++) {
    const key = `${base}-${i}`;
    if (localStorage.getItem(key) === null) return key;
  }
  throw new Error("No free backup key");
}

export function saveState(state) {
  cachedState = state;
  const error = persistState(state);
  if (error && error.conflict) {
    // Another tab saved since this tab last read storage: never overwrite
    // it. Drop this tab's stale copy (and the change just made on it),
    // reload what is stored, and tell the user to repeat the action.
    reloadFromStorage();
    notifySubscribers();
    notifyExternalChange({ conflict: true });
    return;
  }
  notifySubscribers();
  if (error) notifySaveError(error);
}

function reloadFromStorage() {
  cachedState = null;
  storageProblem = null;
  storageUnreadable = false;
  loadState();
}

/**
 * Keeps this tab in step with saves made by other tabs / windows of the app
 * (the browser fires "storage" only in the OTHER tabs). Call once at start.
 * Listeners get { conflict?, removed?, problem? }.
 */
export function startCrossTabSync() {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
  window.addEventListener("storage", (e) => {
    if (e.key !== null && e.key !== STORAGE_KEY) return;
    if (e.key === STORAGE_KEY && e.newValue === knownRaw) return;
    const hadProblem = !!storageProblem || storageUnreadable;
    reloadFromStorage();
    notifySubscribers();
    notifyExternalChange({ removed: e.key === null || e.newValue === null, problem: hadProblem || !!storageProblem });
  });
}

export function onExternalChange(fn) {
  externalChangeListeners.add(fn);
  return () => externalChangeListeners.delete(fn);
}

function notifyExternalChange(info) {
  for (const fn of externalChangeListeners) {
    try {
      fn(info);
    } catch (err) {
      console.error("Nutrition Tracker: external-change listener failed", err);
    }
  }
}

/** Writes the state; returns null on success or the error it failed with. */
function persistState(state) {
  if (storageProblem) {
    // The UI blocks the app in this case; this is the last line of defence.
    console.warn("Habit Mountain: refusing to overwrite a save this version can't open.");
    return new Error("Stored data is protected until the storage problem is resolved");
  }
  if (storageUnreadable) {
    return new Error("Storage could not be read, so saving is disabled to protect existing data");
  }
  try {
    const text = JSON.stringify(state);
    if (knownRaw !== undefined && localStorage.getItem(STORAGE_KEY) !== knownRaw) {
      const conflict = new Error("Stored data was changed by another tab");
      conflict.conflict = true;
      return conflict;
    }
    localStorage.setItem(STORAGE_KEY, text);
    knownRaw = text;
    return null;
  } catch (err) {
    console.warn("Habit Mountain: failed to save state (quota exceeded?).", err);
    return err;
  }
}

/**
 * Stores `rawText` under a backup key — once per label, so repeated loads
 * never overwrite the first (oldest, most valuable) copy and backups can't
 * pile up. Best effort: a failure here must not stop the app from loading.
 */
function preserveRawCopy(label, rawText) {
  const key = BACKUP_KEY_PREFIX + label;
  try {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, rawText);
  } catch (err) {
    console.warn("Habit Mountain: failed to keep a backup copy of stored data.", err);
  }
}

/**
 * Registers a callback for failed saves (storage full, blocked, ...). The
 * change still applies in memory and on screen, so the UI must tell the
 * user it was NOT stored on the device. Returns an unsubscribe function.
 */
export function onSaveError(fn) {
  saveErrorListeners.add(fn);
  return () => saveErrorListeners.delete(fn);
}

function notifySaveError(error) {
  for (const fn of saveErrorListeners) {
    try {
      fn(error);
    } catch (err) {
      console.error("Habit Mountain: save-error listener failed", err);
    }
  }
}

/**
 * "Сбросить аккаунт": removes every key this app owns (its state and its
 * backups) and nothing else — never localStorage.clear(), which would also
 * wipe other apps on the same origin (see STORAGE_PREFIX).
 */
export function resetAppData() {
  const ownKeys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(STORAGE_PREFIX)) ownKeys.push(key);
  }
  ownKeys.forEach((key) => localStorage.removeItem(key));
  cachedState = null;
  knownRaw = undefined;
}

/** Drops the in-memory copy so the next loadState() re-reads storage (used by tests). */
export function invalidateStateCache() {
  cachedState = null;
  knownRaw = undefined;
  storageProblem = null;
  storageUnreadable = false;
  originalDownloadStarted = false;
}

/**
 * Asks the browser not to evict this app's storage under pressure. Only for
 * an installed app (standalone display): browsers grant it silently there,
 * while some (Firefox) would show a permission prompt to a plain tab, which
 * this stage must not introduce. Best effort, no UI either way.
 */
export function requestPersistentStorage() {
  try {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (!standalone || !navigator.storage?.persist) return;
    navigator.storage
      .persisted()
      .then((already) => already || navigator.storage.persist())
      .catch(() => {});
  } catch {
    // Unsupported environment — nothing to do.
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
