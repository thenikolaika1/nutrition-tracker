// V64 regression (audit П-02): names, units and titles with quotes must
// survive "open the form → Сохранить" unchanged, and be shown in full.
const { chromium } = require("playwright");
const { sample, checker, seed, go, stored, today, daysAgo } = require("../lib/helpers.cjs");

const ok = checker();
const NAME = 'Чай "Иван-чай" утром';
const UNIT = 'чашка "большая"';
const DESC = 'Заваривать "по-домашнему" & без сахара';
const GOAL = 'Цель "Здоровое утро" & <важно>';
const GUNIT = 'раз "в день"';
const EVENT = "Врач «терапевт» \"плановый\" — 'годовой'";

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const s = sample();
  s.habits = [{ id: "hb_q", name: NAME, type: "numeric", unit: UNIT, target: 2, color: "#3a7bd5", icon: "🍵", createdAt: daysAgo(10) + "T08:00:00.000Z", archived: false, description: DESC, deletedAt: null, rules: [{ from: daysAgo(10), schedule: { kind: "daily" }, target: 2 }], timeOfDay: "any", time: "", quickStep: 1, pauses: [], archivedAt: null }];
  s.entries = { hb_q: { [daysAgo(1)]: 2, [daysAgo(2)]: 1 } };
  s.goals = [{ id: "g_q", title: GOAL, note: "", period: "month", periodKey: today().slice(0, 7), kind: "quantity", target: 10, unit: GUNIT, progress: 2, completedAt: null, createdAt: daysAgo(1) + "T00:00:00.000Z" }];
  s.events = [{ id: "e_q", title: EVENT, note: "", date: today(), anchor: today(), slot: today(), repeat: null, history: [], completedAt: null, createdAt: daysAgo(1) + "T00:00:00.000Z" }];
  s.meta.pauses = [];
  await seed(page, s);
  const before = JSON.parse(await stored(page));

  // Habit
  await go(page, "#/habits");
  const labels = await page.evaluate(() => [...document.querySelectorAll(".habit-card[aria-label], .habit-row-edit[aria-label]")].map((e) => e.getAttribute("aria-label")));
  await go(page, "#/progress");
  const toggleLabel = await page.locator('[data-action="toggle"][aria-label*="Чай"]').first().getAttribute("aria-label").catch(() => null);
  ok("screen-reader labels carry the full habit name with its quotes", labels.length >= 2 && labels.every((l) => l.includes(NAME)) && (toggleLabel === null || toggleLabel.includes(NAME)), { labels, toggleLabel });
  await go(page, "#/habits");
  await page.click('[data-action="edit"]'); await page.waitForTimeout(300);
  ok("habit edit form shows the full name", (await page.inputValue("#habit-name")) === NAME, await page.inputValue("#habit-name"));
  ok("habit edit form shows the full custom unit", (await page.inputValue("#habit-unit-custom")) === UNIT, await page.inputValue("#habit-unit-custom"));
  await page.click('#habit-form button[type="submit"]'); await page.waitForTimeout(400);
  const afterHabit = JSON.parse(await stored(page));
  ok("habit: «Сохранить» without changes keeps name, unit, description and history byte-for-byte", JSON.stringify(afterHabit.habits[0]) === JSON.stringify(before.habits[0]) && JSON.stringify(afterHabit.entries) === JSON.stringify(before.entries), { name: afterHabit.habits[0].name, unit: afterHabit.habits[0].unit });

  // Goal
  await go(page, "#/goals");
  await page.click('[data-action="menu"]'); await page.waitForTimeout(200);
  await page.click('[data-act="edit"]'); await page.waitForTimeout(300);
  ok("goal edit form shows the full title", (await page.inputValue("#goal-title")) === GOAL, await page.inputValue("#goal-title"));
  ok("goal edit form shows the full unit", (await page.inputValue("#goal-unit")) === GUNIT, await page.inputValue("#goal-unit"));
  await page.click('#goal-form button[type="submit"]'); await page.waitForTimeout(400);
  const afterGoal = JSON.parse(await stored(page));
  ok("goal: «Сохранить» without changes keeps title and unit", afterGoal.goals[0].title === GOAL && afterGoal.goals[0].unit === GUNIT && afterGoal.goals[0].progress === 2, afterGoal.goals[0]);

  // Event
  await go(page, "#/events");
  await page.click('[data-action="menu"]'); await page.waitForTimeout(200);
  await page.click('[data-act="edit"]'); await page.waitForTimeout(300);
  ok("event edit form shows the full title", (await page.inputValue("#event-title")) === EVENT, await page.inputValue("#event-title"));
  await page.click('#event-form button[type="submit"]'); await page.waitForTimeout(400);
  const afterEvent = JSON.parse(await stored(page));
  ok("event: «Сохранить» without changes keeps the title", afterEvent.events[0].title === EVENT && afterEvent.events[0].date === before.events[0].date, afterEvent.events[0]);

  // New habit typed with quotes, & and < >
  const typed = `Вода "с лимоном" & мёд <утром> 'тёплая'`;
  await go(page, "#/habits");
  await page.click("#add-habit-fab"); await page.waitForTimeout(300);
  await page.fill("#habit-name", typed);
  await page.click('#habit-form button[type="submit"]'); await page.waitForTimeout(400);
  const st = JSON.parse(await stored(page));
  ok("a new habit typed with \" ' & < > is saved exactly as typed", st.habits.some((h) => h.name === typed), st.habits.map((h) => h.name));
  await go(page, "#/habits");
  const view = await page.locator("#view-root").innerText();
  ok("names are shown exactly — no &amp; / &quot; leftovers, nothing cut off", view.includes(typed) && view.includes(NAME) && !/&amp;|&quot;|&#39;|&lt;|&gt;/.test(view), view.slice(0, 300));
  ok("no page errors", errors.length === 0, errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
