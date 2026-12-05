// Shared helpers for the V64 regression suites. All data is artificial.
const fs = require("fs");
const path = require("path");

const BASE = process.env.BASE || "http://127.0.0.1:8790/";
const OUT = process.env.OUT || path.join(__dirname, "../../../test-results/tmp");
const KEY = "nutrition-tracker:v1";
const HM_KEY = "habit-mountain:v1";
const ROUTES = ["#/progress", "#/habits", "#/goals", "#/events", "#/challenges", "#/achievements", "#/settings", "#/year"];

function sample() {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, "../../fixtures/sample-export.json"), "utf8"));
  d.meta.onboardingCompleted = true;
  return d;
}

function checker() {
  let pass = 0;
  let fail = 0;
  const ok = (name, cond, extra = "") => {
    if (cond) pass++;
    else fail++;
    console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${typeof extra === "string" ? extra : JSON.stringify(extra)}` : ""}`);
    if (!cond) process.exitCode = 1;
  };
  ok.counts = () => ({ pass, fail });
  return ok;
}

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dayKey(new Date());
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };

/** Opens the app once, puts `state` (object or raw string) in storage, reloads. */
async function seed(page, state, extra = {}) {
  await page.goto(BASE + "#/progress");
  await page.evaluate(([k, s, extra]) => {
    localStorage.clear();
    localStorage.setItem(k, s);
    for (const [a, b] of Object.entries(extra)) localStorage.setItem(a, b);
  }, [KEY, typeof state === "string" ? state : JSON.stringify(state), extra]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(300);
}

/** Navigates to a route with a fresh document (so no modal or stale state survives). */
async function go(page, route) {
  await page.goto(BASE + route);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(300);
}

const stored = (page) => page.evaluate((k) => localStorage.getItem(k), KEY);

module.exports = { BASE, OUT, KEY, HM_KEY, ROUTES, sample, checker, seed, go, stored, today, daysAgo, dayKey };
