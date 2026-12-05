// V64 regression (audit П-04): "today" must follow the real date while the
// app stays open — past midnight, after the phone slept for hours, and after
// a time-zone change. Runs with its own fake clock (PIN_CLOCK=0).
const { chromium } = require("playwright");
const { BASE, KEY, sample, checker } = require("../lib/helpers.cjs");

const ok = checker();
const header = (p) => p.evaluate(() => (document.getElementById("view-root")?.innerText || "").split("\n")[0].trim());
const marks = async (p) => {
  const s = JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY));
  return Object.fromEntries(s.habits.map((h) => [h.name, Object.keys(s.entries[h.id] || {}).filter((d) => d >= "2026-12-05").sort()]));
};
const wake = (p) => p.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
const mark = (name) => `[data-action="toggle"][aria-label$=": ${name}"]`;

(async () => {
  const browser = await chromium.launch();
  // The time zone is set through CDP (not newContext's timezoneId) so it can
  // be changed later while the page stays open.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setTimezoneOverride", { timezoneId: "Europe/Moscow" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install({ time: new Date("2026-12-05T20:50:00Z") }); // Sat 5 Dec, 23:50 Moscow
  const s = sample();
  s.habits.forEach((h) => (h.pauses = []));
  s.meta.pauses = [];
  for (const id of Object.keys(s.entries)) for (const d of Object.keys(s.entries[id])) if (d >= "2026-12-05") delete s.entries[id][d];
  await page.goto(BASE + "#/progress");
  await page.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, v); }, [KEY, JSON.stringify(s)]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  ok("23:50 on Saturday: the screen shows Saturday", (await header(page)) === "Суббота, 5 декабря", await header(page));

  // 1. Midnight passes with the app open and visible.
  await page.clock.runFor(15 * 60 * 1000);
  await page.waitForTimeout(200);
  ok("00:05 — the open app switches to Sunday by itself", (await header(page)) === "Воскресенье, 6 декабря", await header(page));
  await page.click(mark("Пить воду")); await page.waitForTimeout(200);
  ok("a mark made after midnight is saved on Sunday", JSON.stringify((await marks(page))["Пить воду"]) === JSON.stringify(["2026-12-06"]), await marks(page));

  // 2. The phone sleeps for hours (no timers run), then the app comes back.
  await page.clock.setSystemTime(new Date("2026-12-07T05:30:00Z")); // Mon 08:30 Moscow
  await wake(page); await page.waitForTimeout(200);
  ok("after a night asleep, coming back to the app shows Monday", (await header(page)) === "Понедельник, 7 декабря", await header(page));

  // 3. Asleep again; the very first tap comes before any other event.
  await page.clock.setSystemTime(new Date("2026-12-08T05:30:00Z")); // Tue 08:30 Moscow
  await page.click(mark("Бег")); await page.waitForTimeout(200);
  const m = await marks(page);
  ok("the first tap after waking is NEVER saved on the stale day (Monday)", !m["Бег"].includes("2026-12-07"), m["Бег"]);
  ok("…and the screen moves to Tuesday", (await header(page)) === "Вторник, 8 декабря", await header(page));

  // 4. Time zone changes while the app is open (flight Moscow → New York).
  await page.clock.setSystemTime(new Date("2026-12-09T03:00:00Z")); // Wed 06:00 Moscow = Tue 22:00 New York
  await wake(page); await page.waitForTimeout(200);
  const beforeTz = JSON.stringify(await marks(page));
  await cdp.send("Emulation.setTimezoneOverride", { timezoneId: "America/New_York" });
  await wake(page); await page.waitForTimeout(200);
  ok("after switching to New York time the app shows the local day (Tuesday 22:00)", (await header(page)) === "Вторник, 8 декабря", await header(page));
  ok("changing the time zone did not move or delete any saved mark", JSON.stringify(await marks(page)) === beforeTz, await marks(page));
  ok("no page errors", errors.length === 0, errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
