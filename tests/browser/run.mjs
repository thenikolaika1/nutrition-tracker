#!/usr/bin/env node
// Runs every browser suite (Playwright + Chromium) against a tree of the app
// and checks that each suite reported EXACTLY the expected number of checks,
// all PASS. A suite that loses checks, crashes or reports a FAIL fails the run.
//
//   npm run test:browser                       # all suites, this checkout
//   node tests/browser/run.mjs --only xss,tabs # some suites
//   node tests/browser/run.mjs --site /path/to/other/tree --only xss
//                                              # e.g. prove a regression test
//                                              # catches the bug in an old tree
//
// Results: test-results/<suite>/ (screenshots, logs) and
// test-results/summary.{json,md}. In GitHub Actions the summary is also added
// to the job summary.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "./lib/serve.mjs";
import { prepareUpdateWork } from "./lib/versions.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const SITE = path.resolve(opt("--site") || REPO);
const ONLY = opt("--only") ? opt("--only").split(",") : null;
const RESULTS = path.resolve(opt("--out") || path.join(REPO, "test-results"));
const PORT = Number(process.env.TEST_PORT || 8790);
const UPD_PORT = Number(process.env.TEST_UPDATE_PORT || 8771);
// The fixture data is built around this day (see lib/pin-clock.cjs).
const TEST_NOW = process.env.TEST_NOW || "2026-12-05T10:00:00Z";

const siteCache = Number((/CACHE_NAME = `\$\{CACHE_PREFIX\}(\d+)`/.exec(fs.readFileSync(path.join(SITE, "sw.js"), "utf8")) || [])[1]);

// name, file, expected number of checks, kind ("site" | "update"), clock pinning.
// Counts of the suites migrated from V63 must never go down.
const SUITES = [
  { name: "stage1-screens", file: "stage1-screens.cjs", expected: 48 },
  { name: "v59-checks", file: "v59-checks.cjs", expected: 38 },
  { name: "v60-layout", file: "v60-layout.cjs", expected: 50 },
  { name: "v61-small", file: "v61-small.cjs", expected: 8 },
  { name: "v63-ill-checks", file: "v63-ill-checks.cjs", expected: 48 },
  { name: "v63-photos", file: "v63-photos.cjs", expected: 102 },
  { name: "v63-mobile", file: "v63-mobile.cjs", expected: 48 },
  // 62 checks of V63's update suite + 24 new: the full 20-check upgrade
  // V63 -> NEW and 4 checks of the rollback NEW -> V63.
  { name: "update", file: "update.cjs", expected: siteCache > 63 ? 86 : 62, kind: "update" },
  // V64 regression suites for the audit's P0 / P1 findings and data safety.
  { name: "xss", file: "xss.cjs", expected: 38 },
  { name: "quotes", file: "quotes.cjs", expected: 12 },
  { name: "tabs", file: "tabs.cjs", expected: 9 },
  { name: "day-change", file: "day-change.cjs", expected: 9, pin: false },
  { name: "data-safety", file: "data-safety.cjs", expected: 27 },
];

const selected = SUITES.filter((s) => !ONLY || ONLY.includes(s.name));
if (ONLY && selected.length !== ONLY.length) {
  console.error(`Unknown suite in --only. Known: ${SUITES.map((s) => s.name).join(", ")}`);
  process.exit(2);
}

function runSuite(suite, env) {
  return new Promise((resolve) => {
    const out = path.join(RESULTS, suite.name);
    fs.mkdirSync(out, { recursive: true });
    const started = Date.now();
    const child = spawn(process.execPath, ["-r", path.join(HERE, "lib/pin-clock.cjs"), path.join(HERE, "suites", suite.file)], {
      cwd: REPO,
      env: { ...process.env, ...env, OUT: out, SITE, TEST_NOW, PIN_CLOCK: suite.pin === false ? "0" : "1" },
    });
    let log = "";
    child.stdout.on("data", (d) => { log += d; });
    child.stderr.on("data", (d) => { log += d; });
    const limit = setTimeout(() => { log += "\nTIMEOUT: suite killed after 25 minutes\n"; child.kill("SIGKILL"); }, 25 * 60 * 1000);
    child.on("close", (code) => {
      clearTimeout(limit);
      fs.writeFileSync(path.join(out, "output.log"), log);
      const lines = log.split("\n");
      const pass = lines.filter((l) => /^PASS\s/.test(l));
      const fail = lines.filter((l) => /^FAIL\s/.test(l));
      const total = pass.length + fail.length;
      const ok = code === 0 && fail.length === 0 && total === suite.expected;
      resolve({ name: suite.name, expected: suite.expected, pass: pass.length, fail: fail.length, exitCode: code, ok, seconds: Math.round((Date.now() - started) / 1000), failures: fail, tail: ok ? [] : lines.slice(-15) });
    });
  });
}

const servers = [];
const results = [];
try {
  fs.mkdirSync(RESULTS, { recursive: true });
  servers.push(await serve(SITE, PORT));
  const work = path.join(RESULTS, ".work", "upd");
  if (selected.some((s) => s.kind === "update")) {
    prepareUpdateWork(REPO, SITE, work);
    servers.push(await serve(path.join(work, "site"), UPD_PORT));
  }
  console.log(`Site under test: ${SITE} (service worker cache v${siteCache}); date pinned to ${TEST_NOW}`);
  for (const suite of selected) {
    process.stdout.write(`▶ ${suite.name} … `);
    const r = await runSuite(suite, { BASE: `http://127.0.0.1:${PORT}/`, UPD_BASE: `http://127.0.0.1:${UPD_PORT}`, UPD_WORK: work });
    results.push(r);
    console.log(`${r.ok ? "OK" : "FAILED"}  ${r.pass}/${r.expected} passed${r.fail ? `, ${r.fail} failed` : ""}${r.pass + r.fail !== r.expected ? `, reported ${r.pass + r.fail} checks instead of ${r.expected}` : ""}${r.exitCode ? `, exit code ${r.exitCode}` : ""} (${r.seconds} s)`);
    for (const f of r.failures) console.log("   " + f.slice(0, 400));
    if (!r.ok && !r.failures.length) for (const l of r.tail) console.log("   | " + l.slice(0, 300));
  }
} finally {
  for (const s of servers) s.close();
}

const total = results.reduce((a, r) => a + r.pass + r.fail, 0);
const passed = results.reduce((a, r) => a + r.pass, 0);
const allOk = results.every((r) => r.ok);
const md = [
  `## Browser tests — ${allOk ? "all passed" : "FAILED"}`,
  "",
  `Site: \`${path.relative(REPO, SITE) || "."}\` · service worker v${siteCache} · ${passed} / ${total} checks passed`,
  "",
  "| Suite | Passed | Expected | Result |",
  "|---|---|---|---|",
  ...results.map((r) => `| ${r.name} | ${r.pass} | ${r.expected} | ${r.ok ? "✅" : "❌"} |`),
  "",
  ...results.filter((r) => r.failures.length).flatMap((r) => [`### ${r.name}`, "", ...r.failures.map((f) => `- ${f.replace(/\|/g, "\\|").slice(0, 500)}`), ""]),
].join("\n");
fs.writeFileSync(path.join(RESULTS, "summary.json"), JSON.stringify({ site: SITE, cache: siteCache, testNow: TEST_NOW, passed, total, ok: allOk, results }, null, 1));
fs.writeFileSync(path.join(RESULTS, "summary.md"), md + "\n");
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
console.log(`\n${allOk ? "ALL BROWSER SUITES PASSED" : "BROWSER SUITES FAILED"}: ${passed} / ${total} checks`);
process.exit(allOk ? 0 : 1);
