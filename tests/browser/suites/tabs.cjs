// V64 regression (audit П-03): two tabs / windows of the app must not wipe
// each other's changes, and each must show what the other saved.
const { chromium } = require("playwright");
const { BASE, KEY, HM_KEY, sample, checker, seed, stored, today } = require("../lib/helpers.cjs");

const ok = checker();
const mark = (name) => `[data-action="toggle"][aria-label$=": ${name}"]`;
const marksToday = (raw) => {
  const s = JSON.parse(raw);
  return s.habits.filter((h) => s.entries[h.id]?.[today()] !== undefined).map((h) => h.name).sort();
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const s = sample();
  s.habits.forEach((h) => (h.pauses = []));
  s.meta.pauses = [];
  for (const h of s.habits) if (s.entries[h.id]) delete s.entries[h.id][today()];

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const a = await ctx.newPage(); a.on("pageerror", (e) => errors.push(e.message));
  await seed(a, s, { [HM_KEY]: '{"hm":"untouched"}' });
  const b = await ctx.newPage(); b.on("pageerror", (e) => errors.push(e.message));
  await b.goto(BASE + "#/progress"); await b.waitForTimeout(500);
  await a.goto(BASE + "#/progress"); await a.waitForTimeout(300);

  await a.click(mark("Пить воду")); await a.waitForTimeout(300);
  await b.click(mark("Бег")); await b.waitForTimeout(500);
  ok("tab 1 marks «Пить воду», tab 2 marks «Бег» — BOTH marks are saved", JSON.stringify(marksToday(await stored(a))) === JSON.stringify(["Бег", "Пить воду"]), marksToday(await stored(a)));
  await a.waitForTimeout(300);
  ok("tab 1 shows tab 2's mark without reloading", (await a.getAttribute(mark("Бег"), "aria-pressed")) === "true" && (await a.getAttribute(mark("Пить воду"), "aria-pressed")) === "true");
  ok("tab 2 shows tab 1's mark without reloading", (await b.getAttribute(mark("Пить воду"), "aria-pressed")) === "true");

  // A habit added in tab 2 appears in tab 1's list.
  await b.goto(BASE + "#/habits"); await b.waitForTimeout(300);
  await b.click("#add-habit-fab"); await b.waitForTimeout(300);
  await b.fill("#habit-name", "Привычка из второй вкладки");
  await b.click('#habit-form button[type="submit"]'); await b.waitForTimeout(400);
  await a.goto(BASE + "#/habits"); await a.waitForTimeout(500);
  ok("a habit added in tab 2 is listed in tab 1 without reloading, and tab 1's marks are still there", (await a.locator("#view-root").innerText()).includes("Привычка из второй вкладки") && marksToday(await stored(a)).length === 2);

  // Race: another tab wrote, but this tab has not heard about it yet (the
  // storage event is asynchronous). Simulated by writing from this page's own
  // context, which never fires a storage event here.
  await a.goto(BASE + "#/progress"); await a.waitForTimeout(400);
  await a.evaluate(([k, t]) => { const s = JSON.parse(localStorage.getItem(k)); const h = s.habits.find((x) => x.name === "Анализы"); s.entries[h.id] = { ...(s.entries[h.id] || {}), [t]: true }; localStorage.setItem(k, JSON.stringify(s)); }, [KEY, today()]);
  await a.click(mark("Пить воду")); await a.waitForTimeout(400);
  const race = marksToday(await stored(a));
  ok("unseen change from another tab is NOT overwritten by this tab's next save", race.includes("Анализы"), race);
  const toast = await a.locator("#app-toast").innerText().catch(() => "");
  ok("the user is told the data changed in another tab and the action must be repeated", /другой вкладк|другом окне/i.test(toast), toast);

  // Another tab resets the app: this tab must not bring the old data back.
  await b.goto(BASE + "#/progress"); await b.waitForTimeout(300);
  await b.evaluate((k) => localStorage.removeItem(k), KEY);
  await a.waitForTimeout(500);
  await a.goto(BASE + "#/habits"); await a.waitForTimeout(400);
  const fab = a.locator("#add-habit-fab");
  // (After a reset the app may start its first-run tour; adding a habit is best effort.)
  try {
    await fab.click({ timeout: 3000 }); await a.waitForTimeout(300);
    await a.fill("#habit-name", "После сброса", { timeout: 3000 }); await a.click('#habit-form button[type="submit"]', { timeout: 3000 }); await a.waitForTimeout(400);
  } catch {}
  const afterReset = JSON.parse((await stored(a)) || '{"habits":[]}');
  ok("after another tab reset the app, this tab does not resurrect the deleted data", !afterReset.habits.some((h) => h.name === "Пить воду"), afterReset.habits.map((h) => h.name));

  // Another tab leaves an unreadable save: this tab shows the protection screen and writes nothing.
  await b.evaluate((k) => localStorage.setItem(k, '{"schemaVersion":3,"habits":[{"id":"x"'), KEY);
  await a.waitForTimeout(600);
  await a.goto(BASE + "#/progress"); await a.waitForTimeout(400);
  const t = a.locator(mark("После сброса"));
  if (await t.count()) await t.click().catch(() => {});
  await a.waitForTimeout(300);
  ok("an unreadable save written by another tab is never overwritten; Habit Mountain untouched", (await stored(a)) === '{"schemaVersion":3,"habits":[{"id":"x"' && (await a.evaluate((k) => localStorage.getItem(k), HM_KEY)) === '{"hm":"untouched"}');
  ok("no page errors", errors.length === 0, errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
