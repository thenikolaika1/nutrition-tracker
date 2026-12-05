// V64 regression (audit П-01, П-10): no foreign code may run through an
// imported file, through data already stored on the device, or through text
// typed into the forms. Artificial payloads only; served from 127.0.0.1.
//
// Two detectors on every screen and every form:
//  - window.__x — filled only if an injected handler (onerror / onload /
//    onfocus) actually RUNS;
//  - [data-xss] — any element that carries an injected attribute or tag,
//    even if no handler fired (catches breaking out of an attribute).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { BASE, OUT, KEY, ROUTES, sample, checker, seed, go, stored, today, daysAgo } = require("../lib/helpers.cjs");

const ok = checker();
// Tag payload: breaks out of an attribute AND opens new elements.
const P = (t) => `x"'><img data-xss="${t}" src=x onerror="(window.__x=window.__x||[]).push('${t}')"><svg data-xss="${t}s" onload="(window.__x=window.__x||[]).push('${t}s')">`;
// Attribute-only payload: no < or > at all, only a quote and a handler.
const A = (t) => `Вода" data-xss="${t}" onfocus="(window.__x=window.__x||[]).push('${t}')" tabindex="0" x="`;

function evilState() {
  const s = sample();
  const entries = {};
  for (let i = 0; i < 20; i++) entries[daysAgo(i)] = i % 3 ? 5 : P("entryval");
  const rules = (target) => [{ from: daysAgo(30), schedule: { kind: "daily" }, target }];
  const base = { color: "#3a7bd5", icon: "💧", createdAt: daysAgo(30) + "T08:00:00.000Z", archived: false, deletedAt: null, pauses: [] };
  s.habits = [
    { ...base, id: P("hid1"), name: P("hname1"), type: "boolean", unit: "", target: null, color: `red;background:url(https://evil.example/c)" data-xss="hcolor`, icon: P("hicon1"), description: P("hdesc1"), rules: rules(null) },
    { ...base, id: "hb_num", name: A("hname2"), type: "numeric", unit: P("hunit2"), target: 8, description: A("hdesc2"), rules: rules(8) },
    { ...base, id: A("hid3"), name: P("hname3"), type: "numeric", unit: A("hunit3"), target: 8, description: "", rules: rules(8), archived: true, archivedAt: daysAgo(2) + "T08:00:00.000Z" },
    { ...base, id: "hb_del", name: P("hname4"), type: "boolean", unit: "", target: null, description: "", rules: rules(null), deletedAt: daysAgo(1) + "T08:00:00.000Z" },
  ];
  s.entries = { [s.habits[0].id]: Object.fromEntries(Object.keys(entries).map((k) => [k, true])), hb_num: entries, [s.habits[2].id]: entries, hb_del: {} };
  s.goals = [
    { id: P("gid"), title: P("gtitle"), note: P("gnote"), period: "month", periodKey: today().slice(0, 7), kind: "quantity", target: 10, unit: P("gunit"), progress: 3, completedAt: null, createdAt: daysAgo(1) + "T00:00:00Z" },
    { id: "g_attr", title: A("gtitle2"), note: "", period: "month", periodKey: today().slice(0, 7), kind: "quantity", target: 5, unit: A("gunit2"), progress: 1, completedAt: null, createdAt: daysAgo(1) + "T00:00:00Z" },
  ];
  s.events = [
    { id: P("eid"), title: P("etitle"), note: P("enote"), date: today(), repeat: { every: 1, unit: "week" }, history: [], completedAt: null, createdAt: daysAgo(1) + "T00:00:00Z" },
    { id: "e_attr", title: A("etitle2"), note: A("enote2"), date: today(), repeat: null, history: [], completedAt: null, createdAt: daysAgo(1) + "T00:00:00Z" },
  ];
  s.meta.unlockedAchievements = { [P("ach")]: { unlockedAt: P("achat") }, first_step: { unlockedAt: P("achat2") } };
  s.meta.completedChallenges = { [P("ch")]: { completedAt: P("chat") } };
  s.meta.settings = { theme: P("theme"), notificationsEnabled: false, defaultUnit: P("defunit") };
  return s;
}

const probe = (page) => page.evaluate(() => ({ x: [...new Set(window.__x || [])], inj: [...new Set([...document.querySelectorAll("[data-xss]")].map((e) => `${e.tagName}:${e.getAttribute("data-xss")}`))] }));
const clean = (r) => r.x.length === 0 && r.inj.length === 0;

async function openAndProbe(page, route, opener) {
  await go(page, route);
  if (opener) await opener(page);
  await page.waitForTimeout(250);
  return probe(page);
}

async function screensAndForms(page, label, habitScreens) {
  for (const r of [...ROUTES, ...habitScreens.map((id) => "#/habits/" + encodeURIComponent(id))]) {
    const res = await openAndProbe(page, r);
    ok(`${label}: ${r.startsWith("#/habits/") ? "habit screen" : r} — no code ran, nothing injected`, clean(res), res);
  }
  // Every habit's edit form (names, units, descriptions go into input values).
  let agg = { x: [], inj: [] };
  await go(page, "#/habits");
  const n = await page.locator('[data-action="edit"]').count();
  for (let i = 0; i < n; i++) {
    await go(page, "#/habits");
    await page.locator('[data-action="edit"]').nth(i).click();
    await page.waitForTimeout(250);
    const r = await probe(page);
    agg = { x: agg.x.concat(r.x), inj: agg.inj.concat(r.inj) };
  }
  ok(`${label}: all ${n} habit edit forms — no code ran, nothing injected`, n > 0 && clean(agg), { n, ...agg });
  // Goal and event edit forms (via the ⋯ menu), and the day details of a numeric habit.
  agg = { x: [], inj: [] };
  for (const [route, count] of [["#/goals", 2], ["#/events", 2]]) {
    for (let i = 0; i < count; i++) {
      await go(page, route);
      const menu = page.locator('[data-action="menu"]').nth(i);
      if (!(await menu.count())) { agg.inj.push(`${route}: menu ${i} missing`); continue; }
      await menu.click(); await page.waitForTimeout(200);
      await page.locator('[data-act="edit"]').first().click(); await page.waitForTimeout(250);
      const r = await probe(page);
      agg = { x: agg.x.concat(r.x), inj: agg.inj.concat(r.inj) };
    }
  }
  ok(`${label}: goal and event edit forms — no code ran, nothing injected`, clean(agg), agg);
  await go(page, "#/habits/hb_num");
  const day = page.locator(`[data-date-key="${today()}"]`).first();
  if (await day.count()) { await day.click(); await page.waitForTimeout(300); }
  const dd = await probe(page);
  ok(`${label}: day details of a habit with a hostile unit — no code ran, nothing injected`, (await day.count()) > 0 && clean(dd), dd);
  // Keyboard users: tab through every focusable element of the main screens.
  agg = { x: [], inj: [] };
  for (const r of ["#/progress", "#/habits", "#/goals", "#/events"]) {
    await go(page, r);
    for (let i = 0; i < 40; i++) await page.keyboard.press("Tab");
    const res = await probe(page);
    agg = { x: agg.x.concat(res.x), inj: agg.inj.concat(res.inj) };
  }
  ok(`${label}: tabbing through Прогресс, Привычки, Цели, События — no focus handler ran`, clean(agg), agg);
}

(async () => {
  const browser = await chromium.launch();
  const external = [];
  const errors = [];
  const watch = (page) => {
    page.on("request", (r) => { const u = r.url(); if (!u.startsWith(BASE) && !u.startsWith("data:") && !u.startsWith("blob:")) external.push(u); });
    page.on("pageerror", (e) => errors.push(e.message));
  };
  const state = evilState();
  const text = JSON.stringify(state);
  const visibleIds = [state.habits[0].id, "hb_num", state.habits[2].id];

  // 1. The real import path: Настройки → Импорт → Заменить.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const page = await ctx.newPage(); watch(page);
    await seed(page, sample());
    fs.mkdirSync(OUT, { recursive: true });
    const file = path.join(OUT, "hostile-import.json");
    fs.writeFileSync(file, text);
    await go(page, "#/settings");
    await page.setInputFiles("#import-file-input", file);
    await page.waitForTimeout(500);
    const confirm = page.locator("#confirm-ok");
    const confirmed = (await confirm.count()) > 0;
    if (confirmed) { await confirm.click(); await page.waitForTimeout(800); }
    const after = JSON.parse((await stored(page)) || "{}");
    ok("import: the hostile file is imported (as data) and its text is kept, nothing deleted", confirmed && after.habits?.length === 4 && after.habits[0].name === state.habits[0].name && after.goals?.length === 2 && after.events?.length === 2, { confirmed, habits: after.habits?.length });
    await screensAndForms(page, "imported file", visibleIds);
    await ctx.close();
  }
  // 2. The same data already stored on the device (e.g. imported by V63).
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const page = await ctx.newPage(); watch(page);
    await seed(page, text);
    await screensAndForms(page, "stored data", visibleIds);
    const kept = JSON.parse(await stored(page));
    ok("stored data: visiting every screen and form deleted nothing (4 habits, history, 2 goals, 2 events)", kept.habits.length === 4 && Object.keys(kept.entries.hb_num).length === 20 && kept.goals.length === 2 && kept.events.length === 2);
    await ctx.close();
  }
  // 3. Typed into the forms by hand.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const page = await ctx.newPage(); watch(page);
    await seed(page, sample());
    await go(page, "#/habits");
    await page.click("#add-habit-fab"); await page.waitForTimeout(300);
    await page.fill("#habit-name", P("typedname").slice(0, 60));
    await page.click('#habit-type [data-value="numeric"]');
    await page.click('#habit-unit-picker [data-value="__custom"]');
    await page.fill("#habit-unit-custom", A("tu").slice(0, 20));
    await page.click('#habit-form button[type="submit"]'); await page.waitForTimeout(400);
    await go(page, "#/goals");
    await page.click("#add-goal-fab"); await page.waitForTimeout(300);
    await page.fill("#goal-title", P("typedgoal"));
    await page.click('#goal-form button[type="submit"]'); await page.waitForTimeout(400);
    await go(page, "#/events");
    await page.click("#add-event-fab"); await page.waitForTimeout(300);
    await page.fill("#event-title", A("typedevent"));
    await page.click('#event-form button[type="submit"], .modal-sheet button[type="submit"]'); await page.waitForTimeout(400);
    const st = JSON.parse(await stored(page));
    const typed = st.habits.find((h) => h.name.startsWith("x\"'><img"));
    ok("typed input: the habit, goal and event with hostile text were saved as plain text", !!typed && st.goals.some((g) => g.title.includes("typedgoal")) && st.events.some((e) => e.title.includes("typedevent")), { habit: typed?.name });
    let agg = { x: [], inj: [] };
    for (const r of [...ROUTES, "#/habits/" + encodeURIComponent(typed?.id || "")]) {
      const res = await openAndProbe(page, r);
      agg = { x: agg.x.concat(res.x), inj: agg.inj.concat(res.inj) };
    }
    await go(page, "#/habits");
    const edits = await page.locator('[data-action="edit"]').count();
    await page.locator('[data-action="edit"]').nth(edits - 1).click(); await page.waitForTimeout(300);
    const f = await probe(page);
    agg = { x: agg.x.concat(f.x), inj: agg.inj.concat(f.inj) };
    ok("typed input: no code ran and nothing was injected on any screen or in the edit form", clean(agg), agg);
    await go(page, "#/habits");
    const shown = await page.locator("#view-root").innerText();
    ok("typed input: the hostile text is shown literally, as typed", shown.includes(P("typedname").slice(0, 60).split("\n")[0].slice(0, 30)));
    await ctx.close();
  }
  // 4. Non-text values from a file must not blank the screens (П-10).
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const page = await ctx.newPage(); watch(page);
    const s = sample();
    s.habits[0].name = 12345; s.habits[1].unit = 7; s.habits[2].description = { a: 1 };
    await seed(page, s);
    const empty = [];
    for (const r of ROUTES) {
      await go(page, r);
      const len = await page.evaluate(() => (document.getElementById("view-root")?.innerText || "").trim().length);
      if (len < 10) empty.push(r);
    }
    ok("a habit name stored as a number (and a numeric unit) does not blank any screen", empty.length === 0, empty);
    await ctx.close();
  }
  ok("no request left 127.0.0.1 during the whole suite (hostile colours / urls are inert)", external.length === 0, [...new Set(external)]);
  ok("no uncaught page errors during the whole suite", errors.length === 0, [...new Set(errors)].slice(0, 5));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
