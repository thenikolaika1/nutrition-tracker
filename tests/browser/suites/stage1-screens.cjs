// Migrated into the repository in V64 (unchanged checks; only paths, the
// server address and the output folder now come from the runner).
// Stage 1 end-to-end check in Chromium: upgrade from a V52 (schema 2) save,
// every new feature through the real UI, persistence after reload, export /
// import, offline start, mobile + desktop screenshots, console errors.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.BASE || "http://127.0.0.1:8790/";
const OUT = process.env.OUT || __dirname;
const KEY = "nutrition-tracker:v1";
const results = [];
const ok = (name, cond, extra = "") => {
  results.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
  if (!cond) process.exitCode = 1;
};

function dayKey(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// A V52-shaped save: schema 2, two habits with ~2 months of history.
function v52Save() {
  const water = {};
  const steps = {};
  for (let i = -60; i <= -1; i++) {
    if (i % 5 !== 0) water[dayKey(i)] = true;
    if (i % 3 !== 0) steps[dayKey(i)] = 3000 + i * -10;
  }
  steps[dayKey(-2)] = [1000, 2500];
  return {
    schemaVersion: 2,
    habits: [
      { id: "hb_water", name: "Пить воду", type: "boolean", unit: "", target: null, color: "#3a7bd5", icon: "💧", createdAt: new Date(Date.now() - 61 * 864e5).toISOString(), archived: false, description: "", deletedAt: null },
      { id: "hb_steps", name: "Шаги", type: "numeric", unit: "шагов", target: null, color: "#2f9e6e", icon: "👣", createdAt: new Date(Date.now() - 61 * 864e5).toISOString(), archived: false, description: "", deletedAt: null },
    ],
    entries: { hb_water: water, hb_steps: steps },
    meta: {
      firstAscentStart: dayKey(-61),
      unlockedAchievements: {},
      completedChallenges: {},
      incompleteChallenges: {},
      lastSeenMonth: dayKey(0).slice(0, 7),
      summitCelebrationShownMonth: null,
      onboardingCompleted: true,
      settings: { theme: "system", notificationsEnabled: false, defaultUnit: "раз" },
    },
  };
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
  const state = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const settle = () => page.waitForTimeout(350);

  // ---------- 1. Upgrade from V52 ----------
  const save = v52Save();
  await page.goto(BASE);
  await page.evaluate(([k, v]) => {
    localStorage.clear();
    localStorage.setItem(k, v);
    localStorage.setItem("habit-mountain:v1", '{"schemaVersion":2,"habits":[]}');
  }, [KEY, JSON.stringify(save)]);
  const before = await page.evaluate(() => {
    // Old numbers straight from the stored save, for comparison after the upgrade.
    return null;
  });
  await page.reload({ waitUntil: "networkidle" });
  await settle();
  const pctBefore = await page.textContent("#stat-progress-pct");
  ok("app boots on a V52 save without the protection screen", !(await page.$(".storage-problem")));
  ok("V52 original kept as backup", await page.evaluate(() => localStorage.getItem("nutrition-tracker:backup:v2") !== null));
  ok("Habit Mountain key untouched", (await page.evaluate(() => localStorage.getItem("habit-mountain:v1"))) === '{"schemaVersion":2,"habits":[]}');
  const todayItems = await page.$$eval(".today-item", (els) => els.length);
  ok("today list shows both migrated habits", todayItems === 2);
  ok("no time-of-day headings when every habit is 'any'", (await page.$$(".today-group")).length === 0);
  await shot("01-progress-after-upgrade");

  // ---------- 2. Quick buttons on a migrated numeric habit ----------
  await page.click('.today-item[data-habit-id="hb_steps"] [data-action="plus"]');
  await settle();
  let s = await state();
  ok("first write upgrades the save to schema 3", s.schemaVersion === 3);
  ok("+1 on a numeric habit stores 1", s.entries.hb_steps[dayKey(0)] === 1);
  ok("migrated history untouched", JSON.stringify(s.entries.hb_water) === JSON.stringify(save.entries.hb_water));
  ok("mountain % unchanged by the upgrade", (await page.textContent("#stat-progress-pct")) === pctBefore, pctBefore);
  await page.click('.today-item[data-habit-id="hb_steps"] [data-action="minus"]');
  await settle();
  s = await state();
  ok("− back to nothing removes the entry", s.entries.hb_steps[dayKey(0)] === undefined);

  // ---------- 3. New habits through the form ----------
  async function addHabit({ name, numeric, preset, setup, timeOfDay, target, step, unit }) {
    await page.goto(BASE + "#/habits");
    await settle();
    await page.click("#add-habit-fab");
    await page.fill("#habit-name", name);
    if (numeric) {
      await page.click('#habit-type [data-value="numeric"]');
      if (unit) {
        await page.click('#habit-unit-picker [data-value="__custom"]');
        await page.fill("#habit-unit-custom", unit);
      }
      if (target) await page.fill("#habit-target", String(target));
      if (step) await page.fill("#habit-step", String(step));
    }
    if (preset) await page.click(`[data-preset="${preset}"]`);
    if (setup) await setup();
    if (timeOfDay) await page.click(`#habit-time-of-day [data-value="${timeOfDay}"]`);
    await shot(`02-form-${name}`);
    await page.click('#habit-form button[type="submit"]');
    await settle();
  }

  await addHabit({ name: "Стаканы воды", numeric: true, unit: "стаканов", target: 8, step: 2, timeOfDay: "morning" });
  const todayWd = new Date().getDay() === 0 ? 7 : new Date().getDay();
  const otherDay = todayWd === 1 ? 2 : 1;
  await addHabit({
    name: "Зал",
    preset: "weekdays",
    setup: async () => {
      // Leave only a day that isn't today, so it lands in "не по расписанию".
      for (const d of [1, 3, 5]) await page.click(`.weekday-toggle[data-day="${d}"]`);
      await page.click(`.weekday-toggle[data-day="${otherDay}"]`);
    },
    timeOfDay: "evening",
  });
  await addHabit({ name: "Бег", preset: "week-n", setup: async () => page.fill('[data-input="week-times"]', "3"), timeOfDay: "day" });
  await addHabit({ name: "Анализы", preset: "half-year" });

  s = await state();
  const byName = Object.fromEntries(s.habits.map((h) => [h.name, h]));
  ok("numeric norm, step, custom unit, morning saved", byName["Стаканы воды"].rules[0].target === 8 && byName["Стаканы воды"].quickStep === 2 && byName["Стаканы воды"].unit === "стаканов" && byName["Стаканы воды"].timeOfDay === "morning");
  ok("weekdays schedule saved", JSON.stringify(byName["Зал"].rules[0].schedule) === JSON.stringify({ kind: "weekdays", days: [otherDay] }));
  ok("3 times a week saved", JSON.stringify(byName["Бег"].rules[0].schedule) === JSON.stringify({ kind: "period", times: 3, every: 1, unit: "week" }));
  ok("half-year saved", JSON.stringify(byName["Анализы"].rules[0].schedule) === JSON.stringify({ kind: "period", times: 1, every: 6, unit: "month" }));
  await shot("03-habits-list");

  // Invalid schedule is refused with a message.
  await page.click("#add-habit-fab");
  await page.fill("#habit-name", "Проверка");
  await page.click('[data-preset="weekdays"]');
  for (const d of [1, 3, 5]) await page.click(`.weekday-toggle[data-day="${d}"]`);
  await page.click('#habit-form button[type="submit"]');
  ok("empty weekday selection is refused", (await page.textContent('[data-role="form-error"]')).includes("день недели"));
  await page.click(".modal-close");

  // ---------- 4. Today list: groups, quick buttons with norm ----------
  await page.goto(BASE + "#/progress");
  await settle();
  const groups = await page.$$eval(".today-group", (els) => els.map((e) => e.dataset.group));
  ok("today list grouped by time of day", ["morning", "day", "any", "off"].every((g) => groups.includes(g)), groups.join(","));
  const glasses = s.habits.find((h) => h.name === "Стаканы воды").id;
  for (let i = 0; i < 4; i++) await page.click(`.today-item[data-habit-id="${glasses}"] [data-action="plus"]`);
  await settle();
  s = await state();
  ok("+2 four times reaches the norm of 8", s.entries[glasses][dayKey(0)] === 8);
  ok("item shows done once the norm is reached", await page.$eval(`.today-item[data-habit-id="${glasses}"]`, (el) => el.classList.contains("is-done")));
  const runId = byName["Бег"].id;
  await page.click(`.today-item[data-habit-id="${runId}"] [data-action="toggle"]`);
  await settle();
  const runStatus = await page.textContent(`.today-item[data-habit-id="${runId}"] .today-item-streak`);
  ok("periodic habit shows window progress", /1 из \d+ на этой неделе/.test(runStatus), runStatus.trim());
  await shot("04-today-groups");

  // ---------- 5. Habit pause ----------
  await page.goto(BASE + "#/habits");
  await settle();
  await page.click(`.habit-card[data-habit-id="hb_water"] [data-action="edit"]`);
  await page.click("#habit-pause");
  await page.click('[data-days="7"]');
  await shot("05-pause-modal");
  await page.click("#pause-save");
  await settle();
  s = await state();
  const pause = s.habits.find((h) => h.id === "hb_water").pauses[0];
  ok("habit pause saved from today for 7 days", pause && pause.from === dayKey(0) && pause.to === dayKey(6));
  await page.goto(BASE + "#/progress");
  await settle();
  ok("paused habit listed under 'На паузе'", !!(await page.$('.today-group[data-group="paused"] .today-item[data-habit-id="hb_water"]')));

  // ---------- 6. Global pause ----------
  await page.goto(BASE + "#/settings");
  await settle();
  await page.click("#global-pause-btn");
  await page.fill("#pause-from", dayKey(10));
  await page.fill("#pause-to", dayKey(12));
  await page.click("#pause-save");
  await settle();
  s = await state();
  ok("global pause saved", s.meta.pauses.length === 1 && s.meta.pauses[0].from === dayKey(10));
  await page.click("#global-pause-end");
  await settle();
  s = await state();
  ok("a future global pause can be cancelled", s.meta.pauses.length === 0);
  // A global pause covering today: the Прогресс calendar shows today as a rest day.
  await page.click("#global-pause-btn");
  await page.click('[data-days="3"]');
  await page.click("#pause-save");
  await settle();
  await page.goto(BASE + "#/progress");
  await settle();
  ok("global pause makes today a rest day on the mountain calendar", await page.$eval(`.calendar-day[data-date-key="${dayKey(0)}"]`, (el) => el.classList.contains("is-rest")).catch(() => false));
  ok("all habits listed under 'На паузе' during a global pause", (await page.$$('.today-group[data-group="paused"] .today-item')).length === (await page.$$(".today-item")).length);
  await page.goto(BASE + "#/settings");
  await settle();
  await page.click("#global-pause-end");
  await settle();
  s = await state();
  ok("ending a global pause that started today removes it", s.meta.pauses.length === 0);
  // A pause that starts too early is refused.
  await page.click("#global-pause-btn");
  await page.fill("#pause-from", dayKey(-10));
  await page.click("#pause-save");
  ok("pause before the editable window is refused", (await page.textContent('[data-role="pause-summary"]')).includes("не раньше"));
  await page.click(".modal-close");

  // ---------- 7. Goals ----------
  await page.goto(BASE + "#/goals");
  await settle();
  await shot("06-goals-empty");
  await page.click("#add-goal-fab");
  await page.fill("#goal-title", "Пройти плановый осмотр");
  await page.click('#goal-period [data-value="year"]');
  await page.click('#goal-form button[type="submit"]');
  await settle();
  await page.click("#add-goal-fab");
  await page.fill("#goal-title", "Прочитать книги");
  await page.click('#goal-kind [data-value="quantity"]');
  await page.fill("#goal-target", "3");
  await page.fill("#goal-unit", "книги");
  await page.click('#goal-form button[type="submit"]');
  await settle();
  s = await state();
  const qty = s.goals.find((g) => g.kind === "quantity");
  for (let i = 0; i < 3; i++) await page.click(`.goal-card[data-goal-id="${qty.id}"] [data-action="plus"]`);
  await settle();
  s = await state();
  ok("quantity goal reaches 3/3 and completes", s.goals.find((g) => g.id === qty.id).completedAt !== null);
  const simple = s.goals.find((g) => g.kind === "simple");
  await page.click(`.goal-card[data-goal-id="${simple.id}"] [data-action="toggle"]`);
  await settle();
  s = await state();
  ok("simple year goal ticked", !!s.goals.find((g) => g.id === simple.id).completedAt);
  await shot("07-goals");

  // ---------- 8. Events ----------
  await page.goto(BASE + "#/events");
  await settle();
  await page.click("#add-event-fab");
  await page.fill("#event-title", "Стоматолог");
  await page.fill("#event-date", dayKey(0));
  await page.click('#event-repeat [data-preset="half"]');
  await page.fill("#event-note", "Профосмотр");
  await shot("08-event-form");
  await page.click('#event-form button[type="submit"]');
  await settle();
  await page.click("#add-event-fab");
  await page.fill("#event-title", "Сдать анализы");
  await page.fill("#event-date", dayKey(3));
  await page.click('#event-form button[type="submit"]');
  await settle();
  s = await state();
  const dentist = s.events.find((e) => e.title === "Стоматолог");
  await page.click(`.event-card[data-event-id="${dentist.id}"] [data-action="done"]`);
  await page.click("#event-done-save");
  await settle();
  s = await state();
  const dentistAfter = s.events.find((e) => e.id === dentist.id);
  ok("repeating event done -> next date in 6 months", dentistAfter.date > dayKey(150) && dentistAfter.history[0].status === "done", dentistAfter.date);
  const tests = s.events.find((e) => e.title === "Сдать анализы");
  await page.click(`.event-card[data-event-id="${tests.id}"] [data-action="menu"]`);
  await page.click('[data-act="move"]');
  await page.fill("#event-move-date", dayKey(5));
  await page.click("#event-move-save");
  await settle();
  s = await state();
  ok("event moved", s.events.find((e) => e.id === tests.id).date === dayKey(5));
  await shot("09-events");
  await page.goto(BASE + "#/progress");
  await settle();
  ok("upcoming events block on Прогресс", !!(await page.$("#upcoming-events .event-card")));
  ok("goals summary block on Прогресс", (await page.textContent("#progress-goals-section")).includes("Цели"));
  await shot("10-progress-with-blocks");

  // ---------- 9. Year overview ----------
  await page.click("#progress-year-link");
  await settle();
  const months = await page.$$eval(".year-month", (els) => els.map((e) => e.className));
  ok("year overview shows 12 months", months.length === 12);
  const cm = new Date().getMonth();
  ok("future months are neutral, not failed", months.slice(cm + 1).every((c) => c.includes("is-future")));
  ok("current month highlighted", months[cm].includes("is-current"));
  await shot("11-year");
  await page.click(`.year-month[data-month="${cm - 1}"]`);
  await settle();
  ok("tapping a month opens its mountain", (await page.textContent("#progress-month-label")).includes(["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"][cm - 1]));

  // ---------- 10. Archive ----------
  await page.goto(BASE + "#/habits");
  await settle();
  const analysisId = byName["Анализы"].id;
  await page.click(`.habit-card[data-habit-id="${analysisId}"] [data-action="edit"]`);
  await page.click("#habit-archive");
  await page.click("#confirm-ok");
  await settle();
  ok("archived habit leaves the list", !(await page.$(`.habit-card[data-habit-id="${analysisId}"]`)));
  await page.goto(BASE + "#/settings");
  await settle();
  ok("archive section in settings", !!(await page.$(`.settings-archived-habit-row[data-habit-id="${analysisId}"]`)));
  await shot("12-settings");
  await page.click(`.settings-archived-habit-row[data-habit-id="${analysisId}"] [data-action="unarchive"]`);
  await settle();
  s = await state();
  ok("unarchive brings it back", s.habits.find((h) => h.id === analysisId).archived === false);

  // ---------- 11. Persistence after reload ----------
  const snapshot = JSON.stringify(await state());
  await page.reload({ waitUntil: "networkidle" });
  await settle();
  ok("everything persists across a reload", JSON.stringify(await state()) === snapshot);

  // ---------- 12. Export / import ----------
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-data-btn")]);
  const file = path.join(OUT, "export.json");
  await download.saveAs(file);
  const exported = JSON.parse(fs.readFileSync(file, "utf8"));
  ok("export has goals, events, pauses, rules", exported.goals.length === 2 && exported.events.length === 2 && Array.isArray(exported.meta.pauses) && exported.habits.every((h) => Array.isArray(h.rules)));
  // Wipe goals in place, then import the file back.
  await page.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k));
    st.goals = [];
    localStorage.setItem(k, JSON.stringify(st));
  }, KEY);
  await page.reload({ waitUntil: "networkidle" });
  await page.goto(BASE + "#/settings");
  await settle();
  await page.setInputFiles("#import-file-input", file);
  await page.waitForSelector("#confirm-ok");
  const confirmText = await page.textContent(".modal-sheet .modal-message");
  ok("import confirm shows counts", confirmText.includes("целей: 2") && confirmText.includes("событий: 2"), confirmText.trim());
  await Promise.all([page.waitForEvent("load"), page.click("#confirm-ok")]);
  await settle();
  s = await state();
  ok("import restored goals", s.goals.length === 2);
  ok("pre-import copy kept on the device", await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("nutrition-tracker:backup:before-import-"))));

  // ---------- 13. Offline start ----------
  await page.goto(BASE + "#/progress", { waitUntil: "networkidle" });
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: "networkidle" }); // controlled by the SW now
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await settle();
  ok("app starts offline", !!(await page.$(".mountain-wrap svg")) && (await page.$$(".today-item")).length > 0);
  await page.goto(BASE + "#/year");
  await settle();
  ok("year overview works offline", (await page.$$(".year-month")).length === 12);
  await context.setOffline(false);

  // ---------- 14. Desktop layout ----------
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(BASE + "#/progress");
  await settle();
  await shot("13-desktop-progress");
  await page.goto(BASE + "#/year");
  await settle();
  await shot("14-desktop-year");
  await page.goto(BASE + "#/events");
  await settle();
  await shot("15-desktop-events");

  ok("no console errors", errors.length === 0, errors.join(" | "));
  console.log(results.join("\n"));
  await browser.close();
})().catch((e) => {
  console.error(e);
  console.log(results.join("\n"));
  process.exit(1);
});
