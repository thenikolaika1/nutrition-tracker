// V64: data-safety and backup regression checks from the V64 audit (all of
// these already held in V63 — they guard them from now on).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { BASE, OUT, KEY, HM_KEY, ROUTES, sample, checker, seed, go, stored } = require("../lib/helpers.cjs");

const ok = checker();
const fresh = async (browser, opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  return { ctx, page };
};
const keys = (page) => page.evaluate(() => Object.keys(localStorage).sort());
async function importFile(page, file) {
  await go(page, "#/settings");
  await page.setInputFiles("#import-file-input", file);
  await page.waitForTimeout(600);
  const toast = await page.locator("#app-toast").innerText().catch(() => "");
  const confirm = page.locator("#confirm-ok");
  if (await confirm.count()) { await confirm.click(); await page.waitForTimeout(900); return { confirmed: true, toast }; }
  return { confirmed: false, toast };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const base = sample();
  base.habits.forEach((h) => (h.pauses = []));
  base.meta.pauses = [];

  // Export / import round trip.
  {
    const { ctx, page } = await fresh(browser);
    await seed(page, base, { [HM_KEY]: '{"hm":1}' });
    const before = await stored(page);
    await go(page, "#/settings");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export-data-btn")]);
    const file = path.join(OUT, "export.json");
    await dl.saveAs(file);
    ok("export contains exactly the stored data (habits with full history, goals, events, achievements, challenges, settings)", JSON.stringify(JSON.parse(fs.readFileSync(file, "utf8"))) === JSON.stringify(JSON.parse(before)));
    const r = await importFile(page, file);
    ok("importing the same file again changes nothing", r.confirmed && (await stored(page)) === before);
    ok("import keeps a copy of the replaced data on the device", (await keys(page)).some((k) => k.startsWith("nutrition-tracker:backup:before-import")));
    ok("import does not touch Habit Mountain's data", (await page.evaluate((k) => localStorage.getItem(k), HM_KEY)) === '{"hm":1}');
    // Rejected files
    const cases = { "not-json.json": "hello", "array.json": "[]", "newer.json": JSON.stringify({ ...base, schemaVersion: 99 }), "empty.json": "{}", "truncated.json": JSON.stringify(base).slice(0, 2000) };
    for (const [f, c] of Object.entries(cases)) {
      fs.writeFileSync(path.join(OUT, f), c);
      const x = await importFile(page, path.join(OUT, f));
      ok(`import of ${f} is refused with a message, data unchanged`, !x.confirmed && x.toast.length > 0 && (await stored(page)) === before, x.toast);
    }
    const v1 = { habits: [{ id: "hb_old", name: "Старая привычка", type: "boolean", createdAt: "2025-01-05T10:00:00Z" }], entries: { hb_old: { "2025-01-06": true, "2025-01-07": true } }, meta: { unlockedAchievements: {} } };
    fs.writeFileSync(path.join(OUT, "v1.json"), JSON.stringify(v1));
    const r1 = await importFile(page, path.join(OUT, "v1.json"));
    const st = JSON.parse(await stored(page));
    ok("an old schema-1 file imports with its history, upgraded to schema 3", r1.confirmed && st.schemaVersion === 3 && Object.keys(st.entries.hb_old || {}).length === 2);
    await ctx.close();
  }
  // A file far over the storage quota.
  {
    const { ctx, page } = await fresh(browser);
    await seed(page, base);
    const before = await stored(page);
    const huge = JSON.parse(JSON.stringify(base));
    huge.habits[0].description = "y".repeat(25 * 1024 * 1024);
    const file = path.join(OUT, "huge.json");
    fs.writeFileSync(file, JSON.stringify(huge));
    await importFile(page, file);
    ok("a 25 MB file that does not fit: current data stays byte-for-byte", (await stored(page)) === before);
    fs.unlinkSync(file);
    await ctx.close();
  }
  // Protected saves.
  {
    const { ctx, page } = await fresh(browser);
    const bad = '{"schemaVersion":3,"habits":[{"id":"hb_1","name":"Вода"';
    await seed(page, bad);
    ok("an unreadable save gets the protection screen and is never overwritten", (await stored(page)) === bad && (await page.locator(".storage-problem").count()) > 0);
    const newer = JSON.stringify({ ...base, schemaVersion: 99 });
    await seed(page, newer);
    ok("a save from a newer version is never overwritten", (await stored(page)) === newer && (await page.locator(".storage-problem").count()) > 0);
    await ctx.close();
  }
  // Storage full (another app on the same origin used the quota).
  {
    const { ctx, page } = await fresh(browser);
    await seed(page, base);
    const before = await stored(page);
    await page.evaluate(() => { const fill = (p, size, n) => { try { for (let i = 0; i < n; i++) localStorage.setItem(p + i, "z".repeat(size)); } catch {} }; fill("other-app:a", 262144, 100); fill("other-app:b", 4096, 2000); fill("other-app:c", 64, 5000); fill("other-app:d", 1, 5000); });
    await page.click('[data-action="toggle"][aria-label$=": Пить воду"]'); await page.waitForTimeout(300);
    ok("storage full: the mark still shows on screen", (await page.getAttribute('[data-action="toggle"][aria-label$=": Пить воду"]', "aria-pressed")) === "true");
    ok("storage full: the user is told it was not saved", /не удалось сохранить/i.test(await page.locator("#app-toast").innerText().catch(() => "")));
    ok("storage full: the previous save is intact", (await stored(page)) === before);
    await ctx.close();
  }
  // Reset touches only this app's keys.
  {
    const { ctx, page } = await fresh(browser);
    await seed(page, base, { [HM_KEY]: '{"hm":1}', "nutrition-tracker:backup:v2": "{}" });
    await go(page, "#/settings");
    await page.click("#reset-account-btn"); await page.waitForTimeout(300);
    await page.click("#confirm-ok"); await page.waitForTimeout(900);
    const k = await keys(page);
    ok("«Сбросить» removes only Nutrition Tracker data; Habit Mountain stays", k.includes(HM_KEY) && !k.some((x) => x.startsWith("nutrition-tracker:backup")));
    await ctx.close();
  }
  // Storage blocked by the browser.
  {
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    await ctx.addInitScript(() => { Storage.prototype.getItem = function () { throw new DOMException("blocked", "SecurityError"); }; });
    const page = await ctx.newPage(); const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(BASE + "#/progress"); await page.waitForTimeout(700);
    ok("storage blocked: the app opens without crashing", errs.length === 0 && (await page.locator("#view-root").innerText()).length > 20, errs);
    await ctx.close();
  }
  // Unusual but valid data must not blank any screen.
  const weird = [
    ["name null", (s) => { s.habits[0].name = null; }],
    ["numeric id", (s) => { s.habits[0].id = 7; }],
    ["duplicate ids", (s) => { s.habits = [s.habits[0], { ...s.habits[1], id: s.habits[0].id }]; }],
    ["entries is an array", (s) => { s.entries = []; }],
    ["entries value is a string", (s) => { s.entries = { [s.habits[0].id]: "oops" }; }],
    ["rules is a string", (s) => { s.habits[0].rules = "x"; s.habits[0].type = "numeric"; }],
    ["createdAt is garbage", (s) => { s.habits[0].createdAt = "not a date"; }],
    ["settings is null", (s) => { s.meta.settings = null; }],
    ["achievement value null", (s) => { s.meta.unlockedAchievements = { first_step: null }; }],
  ];
  for (const [label, mutate] of weird) {
    const { ctx, page } = await fresh(browser);
    const s = JSON.parse(JSON.stringify(base));
    mutate(s);
    await seed(page, s);
    const empty = [];
    for (const r of ROUTES) {
      await go(page, r);
      const len = await page.evaluate(() => (document.getElementById("view-root")?.innerText || "").trim().length);
      if (len < 10) empty.push(r);
    }
    ok(`unusual data «${label}»: every screen still renders`, empty.length === 0 && page.errors.length === 0, { empty, errors: page.errors.slice(0, 2) });
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
