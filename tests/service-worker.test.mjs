// Static checks on sw.js: the offline app shell must list every app file
// (a module missing from it breaks the app offline only — easy to miss when
// adding files), and caches must use this app's own name prefix.

import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const sw = readFileSync(join(root, "sw.js"), "utf8");
const shell = [...sw.match(/const APP_SHELL = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

function filesUnder(dir, ext) {
  return readdirSync(join(root, dir), { recursive: true })
    .filter((f) => f.endsWith(ext))
    .map((f) => "./" + relative(root, join(root, dir, f)).split("\\").join("/"));
}

test("every app-shell entry exists", () => {
  for (const path of shell) {
    if (path === "./") continue;
    assert.ok(existsSync(join(root, path)), `${path} is listed in sw.js but missing`);
  }
});

test("every JS module, stylesheet and PWA icon is in the app shell", () => {
  const required = [...filesUnder("js", ".js"), ...filesUnder("css", ".css"), ...filesUnder("icons", ".png"), "./index.html", "./manifest.json"];
  const missing = required.filter((p) => !shell.includes(p));
  assert.deepEqual(missing, [], "add these to APP_SHELL in sw.js");
});

test("caches are named with this app's own prefix", () => {
  const prefix = sw.match(/const CACHE_PREFIX = "([^"]+)"/)[1];
  assert.equal(prefix, "nutrition-tracker-v");
  assert.match(sw, /const CACHE_NAME = `\$\{CACHE_PREFIX\}\d+`;/);
  assert.doesNotMatch(sw, /caches\.match\([^)]/, "look up only this app's own cache, not every cache on the origin");
});
