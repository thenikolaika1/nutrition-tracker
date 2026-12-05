// V64 unit tests: one escaping helper for all HTML, a source guard against
// unescaped stored values in templates, text fields from files, and saves
// that never overwrite another tab's changes.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { installMemoryStorage } from "./helpers/memoryStorage.mjs";
import { escapeHtml } from "../js/logic/escape.js";
import * as storage from "../js/state/storage.js";

const { STORAGE_KEY, invalidateStateCache, loadState, migrate, saveState } = storage;
import { addHabit } from "../js/state/habits.js";

beforeEach(() => invalidateStateCache());

test("escapeHtml escapes & < > \" ' and accepts any value", () => {
  assert.equal(escapeHtml(`a&b<c>d"e'f`), "a&amp;b&lt;c&gt;d&quot;e&#39;f");
  assert.equal(escapeHtml('x" onfocus="alert(1)'), "x&quot; onfocus=&quot;alert(1)");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(42), "42");
  assert.equal(escapeHtml("Чай «Иван-чай» 🍵"), "Чай «Иван-чай» 🍵");
});

const JS_FILES = (() => {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith(".js")) out.push(p);
    }
  };
  walk("js");
  return out;
})();

test("there is exactly one escapeHtml in the app (js/logic/escape.js)", () => {
  const defs = JS_FILES.filter((f) => /function escapeHtml\b|const escapeHtml\s*=/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(defs, [path.join("js", "logic", "escape.js")]);
  for (const f of JS_FILES) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /div\.textContent = str;\s*return div\.innerHTML/, f);
});

test("templates never insert stored text or ids without escapeHtml (source guard)", () => {
  // Stored / imported objects whose text fields reach the screen.
  const RAW = /\$\{\s*(?:habit|goal|event|h|g|e|item|pause|globalPause|settings|a|challenge|achievement)\??\.(?:id|name|title|note|unit|description|defaultUnit)\s*\}/g;
  const ATTR_ID = /data-[a-z-]+-id="\$\{(?!escapeHtml\()/g;
  const bad = [];
  // js/logic and js/state build no HTML (checked below); every other module may.
  for (const f of JS_FILES.filter((x) => !/^js\/(logic|state)\//.test(x))) {
    const src = fs.readFileSync(f, "utf8");
    // Static, built-in catalogues (titles written in the code, not by the user).
    const allowed = /achievementsView|challengesView|challengeAwards|badges/.test(f) ? /\.(id|title|description)\b/ : null;
    for (const m of src.matchAll(RAW)) if (!(allowed && allowed.test(m[0]))) bad.push(`${f}: ${m[0]}`);
    for (const m of src.matchAll(ATTR_ID)) bad.push(`${f}: ${src.slice(m.index, m.index + 40)}`);
    for (const m of src.matchAll(/\btitle:\s*(?:habit|goal|event)\.(?:name|title)\b/g)) bad.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(bad, []);
  for (const f of JS_FILES.filter((x) => /^js\/(logic|state)\//.test(x))) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /innerHTML|insertAdjacentHTML/, `${f} must not build HTML`);
});

test("migrate(): non-text name / unit / description from a file become text; ordinary text is untouched", () => {
  const s = migrate({ schemaVersion: 3, habits: [{ id: "a", name: 12345, unit: 7, description: { x: 1 }, type: "numeric", createdAt: "2026-12-01T00:00:00Z" }, { id: "b", name: 'Чай "Иван-чай"', unit: "чашка", description: "", type: "boolean", createdAt: "2026-12-01T00:00:00Z" }], entries: {} });
  assert.equal(s.habits[0].name, "12345");
  assert.equal(s.habits[0].unit, "7");
  assert.equal(s.habits[0].description, "");
  assert.equal(s.habits[1].name, 'Чай "Иван-чай"');
  assert.equal(s.habits[1].unit, "чашка");
  assert.equal(s.habits[1].description, "");
  const noUnit = migrate({ schemaVersion: 3, habits: [{ id: "c", name: "Сон", type: "boolean", createdAt: "2026-12-01T00:00:00Z" }], entries: {} });
  assert.equal("unit" in noUnit.habits[0], false, "absent fields are not added");
});

test("a save never overwrites what another tab stored meanwhile; this tab reloads and is told", () => {
  const data = installMemoryStorage();
  addHabit({ name: "Вода", type: "boolean" });
  // Another tab adds a habit (this tab has not heard about it yet).
  const other = JSON.parse(data.get(STORAGE_KEY));
  other.habits.push({ ...other.habits[0], id: "hb_other", name: "Из другой вкладки" });
  data.set(STORAGE_KEY, JSON.stringify(other));
  const seen = [];
  const off = storage.onExternalChange ? storage.onExternalChange((info) => seen.push(info)) : () => {};
  addHabit({ name: "Сон", type: "boolean" }); // this tab's stale save
  off();
  const stored = JSON.parse(data.get(STORAGE_KEY));
  assert.deepEqual(stored.habits.map((h) => h.name), ["Вода", "Из другой вкладки"], "the other tab's habit survives");
  assert.deepEqual(seen, [{ conflict: true }]);
  assert.deepEqual(loadState().habits.map((h) => h.name), ["Вода", "Из другой вкладки"], "this tab now shows the stored data");
  addHabit({ name: "Сон", type: "boolean" }); // repeated after the reload: saved normally
  assert.deepEqual(JSON.parse(data.get(STORAGE_KEY)).habits.map((h) => h.name), ["Вода", "Из другой вкладки", "Сон"]);
});

test("an ordinary save of unchanged data keeps the stored text byte-for-byte", () => {
  const data = installMemoryStorage();
  addHabit({ name: 'Чай "Иван-чай" & мёд', type: "boolean" });
  const before = data.get(STORAGE_KEY);
  invalidateStateCache();
  saveState(loadState());
  assert.equal(data.get(STORAGE_KEY), before);
});
