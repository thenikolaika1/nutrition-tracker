// Migrated into the repository in V64 (unchanged checks; only paths, the
// server address and the output folder now come from the runner).
// V59 behaviour checks: home hero, whole-card tap, day tally, banner,
// habits rows, icon system, reduced motion. Uses the repo server on 8790.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const BASE = process.env.BASE || "http://127.0.0.1:8790/";
const KEY = "nutrition-tracker:v1";
const data = fs.readFileSync(path.join(__dirname, "../../fixtures/sample-export.json"), "utf8");
const pad = (n) => String(n).padStart(2, "0");
const dk = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = "") => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
};

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(BASE);
  await p.evaluate(([k, d]) => { localStorage.clear(); localStorage.setItem(k, d); }, [KEY, data]);
  await p.goto(BASE + "#/progress");
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(400);
  const state = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const today = dk(new Date());

  // Layout: «Сегодня» comes right after the hero, before the calendar.
  const order = await p.$$eval(".view--home > *", (els) => els.map((e) => e.id || e.className));
  const iHero = order.indexOf("home-hero");
  const iToday = order.indexOf("today-section");
  const iCal = order.indexOf("progress-calendar-section");
  ok("hero, then «Сегодня», then the calendar", iHero >= 0 && iHero < iToday && iToday < iCal, order.join(" | "));
  const todayTop = await p.$eval("#today-head", (e) => e.getBoundingClientRect().top);
  ok("«Сегодня» starts within the first screen", todayTop < 844 - 64 - 80, `top=${Math.round(todayTop)}`);
  ok("ids kept for stats", (await p.$$("#stat-points, #stat-streak, #stat-progress-pct, #stat-progress-stage, #mountain-caption")).length === 5);

  // Whole-card tap on a boolean habit.
  const s0 = await state();
  const run = s0.habits.find((h) => h.name === "Бег").id;
  const before = s0.entries[run]?.[today] === true;
  const countBefore = await p.textContent("#today-count");
  await p.click(`.today-item[data-habit-id="${run}"] .today-item-name`);
  await p.waitForTimeout(250);
  let s1 = await state();
  ok("tapping the card (not the check) toggles the habit", (s1.entries[run]?.[today] === true) !== before);
  const countAfter = await p.textContent("#today-count");
  ok("day tally updates", countBefore !== countAfter, `${countBefore} → ${countAfter}`);
  const meterW = await p.$eval("#today-meter", (e) => e.style.width);
  ok("day meter follows the tally", meterW !== "0%", meterW);
  ok("just-completed animation class on the card", await p.$eval(`.today-item[data-habit-id="${run}"]`, (e) => e.classList.contains("just-completed") || e.classList.contains("is-done")));
  // Tap the check button itself: toggles back exactly once.
  await p.click(`.today-item[data-habit-id="${run}"] [data-action="toggle"]`);
  await p.waitForTimeout(250);
  s1 = await state();
  ok("check button toggles exactly once (no double toggle)", (s1.entries[run]?.[today] === true) === before);
  // Keyboard: the check is a real button.
  await p.focus(`.today-item[data-habit-id="${run}"] [data-action="toggle"]`);
  await p.keyboard.press("Enter");
  await p.waitForTimeout(250);
  s1 = await state();
  ok("check works from the keyboard", (s1.entries[run]?.[today] === true) !== before);
  ok("check has aria-pressed", (await p.getAttribute(`.today-item[data-habit-id="${run}"] [data-action="toggle"]`, "aria-pressed")) !== null);

  // Numeric: plus does not toggle the card.
  const glasses = s0.habits.find((h) => h.name === "Стаканы воды").id;
  const g0 = s1.entries[glasses]?.[today] || 0;
  await p.click(`.today-item[data-habit-id="${glasses}"] [data-action="plus"]`);
  await p.waitForTimeout(250);
  const g1 = (await state()).entries[glasses]?.[today];
  ok("numeric +step adds exactly one step", g1 === g0 + 2, `${g0} → ${g1}`);
  ok("numeric meter shows progress", (await p.$eval(`.today-item[data-habit-id="${glasses}"] .today-item-meter-fill`, (e) => e.style.width)) !== "0%");
  await p.click(`.today-item[data-habit-id="${glasses}"] .today-item-name`);
  await p.waitForTimeout(250);
  ok("tapping a numeric card does not change its value", (await state()).entries[glasses]?.[today] === g1);

  // All done → banner; undo → banner gone.
  for (let round = 0; round < 20; round++) {
    const pending = await p.$$('#today-section .today-group:not([data-group="off"]):not([data-group="paused"]) .today-item:not(.is-done)');
    if (!pending.length) break;
    const type = await pending[0].getAttribute("data-type");
    if (type === "boolean") await pending[0].click();
    else await (await pending[0].$('[data-action="plus"]')).click();
    await p.waitForTimeout(120);
  }
  await p.waitForTimeout(250);
  const tally = await p.textContent("#today-count");
  const [d, t] = tally.split(" из ").map(Number);
  ok("all scheduled habits done", d === t && t > 0, tally);
  ok("«День выполнен» banner shown", !!(await p.$(".today-done-banner")));
  await p.click(`.today-item[data-habit-id="${run}"] [data-action="toggle"]`);
  await p.waitForTimeout(250);
  ok("banner disappears when a habit is un-ticked", !(await p.$(".today-done-banner")));

  // Hero expand / collapse.
  ok("hero starts compact", !(await p.$eval("#home-hero", (e) => e.classList.contains("is-expanded"))));
  await p.click(".home-hero .mountain-wrap");
  await p.waitForTimeout(200);
  ok("tapping the mountain expands it", await p.$eval("#home-hero", (e) => e.classList.contains("is-expanded")));
  ok("expand button reflects state", (await p.getAttribute("#mountain-expand-btn", "aria-expanded")) === "true");
  await p.click(`.today-item[data-habit-id="${run}"] [data-action="toggle"]`);
  await p.waitForTimeout(250);
  ok("expanded state survives a data re-render", await p.$eval("#home-hero", (e) => e.classList.contains("is-expanded")));
  await p.click("#mountain-expand-btn");
  await p.waitForTimeout(200);
  ok("expand button collapses it again", !(await p.$eval("#home-hero", (e) => e.classList.contains("is-expanded"))));
  const wide = await p.$eval(".home-hero .mountain-wrap", (e) => e.getBoundingClientRect().width);
  ok("compact mountain keeps its proportions", wide > 150, `width=${Math.round(wide)}`);

  // Month navigation still works in the hero.
  await p.click('.progress-month-nav-btn[data-dir="prev"]');
  await p.waitForTimeout(250);
  const label = await p.textContent("#progress-month-label");
  ok("month switcher works in the hero", label.startsWith("Гора за"), label);
  await p.click("#progress-month-next-btn");
  await p.waitForTimeout(250);

  // Habits: compact rows open the calendar; edit opens the form.
  await p.goto(BASE + "#/habits");
  await p.waitForTimeout(400);
  ok("habits are compact rows", (await p.$$(".habit-row")).length === s0.habits.filter((h) => !h.archived && !h.deletedAt).length);
  const rowH = await p.$eval(".habit-row", (e) => e.getBoundingClientRect().height);
  ok("rows are compact (< 100px)", rowH < 100, `${Math.round(rowH)}px`);
  await p.click(`.habit-row[data-habit-id="${run}"] [data-action="edit"]`);
  await p.waitForTimeout(300);
  ok("edit button opens the form", !!(await p.$("#habit-form")));
  ok("modal close is an SVG icon", !!(await p.$(".modal-close svg.ui-icon")));
  await p.click(".modal-close");
  await p.waitForTimeout(300);
  await p.click(`.habit-row[data-habit-id="${run}"] .habit-row-title`);
  await p.waitForTimeout(300);
  ok("row opens the habit's calendar", p.url().endsWith(`#/habits/${run}`));
  await p.goto(BASE + "#/habits");
  await p.waitForTimeout(300);
  await p.focus(`.habit-row[data-habit-id="${run}"]`);
  await p.keyboard.press("Enter");
  await p.waitForTimeout(300);
  ok("row opens from the keyboard", p.url().endsWith(`#/habits/${run}`));
  await p.goto(BASE + "#/habits");
  await p.waitForTimeout(300);
  ok("popular habits keep their photos", (await p.$$(".popular-habit-card")).length >= 6);

  // No emoji left in interface controls on the main screens.
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const hash of ["#/progress", "#/habits", "#/goals", "#/events"]) {
    await p.goto(BASE + hash);
    await p.waitForTimeout(300);
    const txt = await p.$$eval("button, .today-group-title, .today-item-streak, .habit-row-meta, .empty-state", (els) => els.map((e) => e.textContent).join(" "));
    ok(`no emoji in controls on ${hash}`, !emojiRe.test(txt), (txt.match(emojiRe) || [""])[0]);
  }

  // Empty home: a clear call to action.
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.habits = []; s.meta.onboardingCompleted = true; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await p.goto(BASE + "#/progress");
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(300);
  ok("empty home offers «Добавить привычку»", !!(await p.$('.empty-state a[href="#/habits"]')));
  ok("no «0 из 0» without habits", await p.$eval("#today-head", (e) => e.hidden));

  // Reduced motion: no animations on ticks.
  const rctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const rp = await rctx.newPage();
  await rp.goto(BASE);
  await rp.evaluate(([k, d]) => { localStorage.clear(); localStorage.setItem(k, d); }, [KEY, data]);
  await rp.goto(BASE + "#/progress");
  await rp.reload({ waitUntil: "networkidle" });
  await rp.click(`.today-item[data-habit-id="${run}"] .today-item-name`);
  await rp.waitForTimeout(100);
  const anim = await rp.$eval(`.today-item[data-habit-id="${run}"] .today-check`, (e) => getComputedStyle(e).animationName);
  ok("reduced motion: no check animation", anim === "none", anim);
  await rctx.close();

  ok("no console errors", errs.length === 0, errs.join("; "));
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
