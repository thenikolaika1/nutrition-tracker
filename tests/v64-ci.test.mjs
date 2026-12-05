// Guards for the CI / publishing setup (V64 stage 3).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const tests = read(".github/workflows/tests.yml");
const deploy = read(".github/workflows/deploy-pages.yml");

test("every third-party action is pinned to a full commit SHA", () => {
  for (const [name, src] of [["tests.yml", tests], ["deploy-pages.yml", deploy]]) {
    for (const m of src.matchAll(/uses:\s*(\S+)/g)) {
      if (m[1].startsWith("./")) continue;
      assert.match(m[1], /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, `${name}: ${m[1]}`);
    }
  }
});

test("tests workflow runs the unit AND the browser tests, with full history for the update suite", () => {
  assert.match(tests, /run: npm test\b/);
  assert.match(tests, /run: npm run test:browser\b/);
  assert.match(tests, /fetch-depth: 0/);
  assert.match(tests, /workflow_call:/);
  assert.doesNotMatch(tests, /continue-on-error/);
});

test("deploy runs only after the tests job and only when explicitly switched on", () => {
  assert.match(deploy, /uses: \.\/\.github\/workflows\/tests\.yml/);
  assert.match(deploy, /needs: tests/);
  assert.match(deploy, /if: vars\.PAGES_DEPLOY_MODE == 'actions' && github\.ref == 'refs\/heads\/main'/);
  assert.match(deploy, /branches: \[main\]/);
  assert.doesNotMatch(deploy, /continue-on-error/);
});

test("the published site never contains tests or tooling", () => {
  const build = read("scripts/build-site.mjs");
  const entries = JSON.parse(/const ENTRIES = (\[[^\]]*\])/.exec(build)[1]);
  for (const bad of ["tests", "node_modules", "test-results", "package.json", ".github", "scripts"]) assert.ok(!entries.includes(bad), bad);
  for (const need of ["index.html", "sw.js", "manifest.json", "js", "css", "icons", "assets"]) assert.ok(entries.includes(need), need);
});
