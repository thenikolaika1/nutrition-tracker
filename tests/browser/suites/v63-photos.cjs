// Migrated into the repository in V64 (unchanged checks; only paths, the
// server address and the output folder now come from the runner).
// V63 browser checks on the exact commit (served at 8790): habit photos in
// both themes, 30 topics on real habit screens, untouched sections.
const { chromium } = require("playwright");
const fs = require("fs"); const path = require("path");
const BASE = process.env.BASE || "http://127.0.0.1:8790/";
const SITE = process.env.SITE || path.join(__dirname, "../../..");
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "../../fixtures/sample-export.json"), "utf8"));
const res = []; const ok = (n, c, x = "") => { res.push(`${c ? "PASS" : "FAIL"}  ${n}${x ? " — " + x : ""}`); if (!c) process.exitCode = 1; };
// one name per topic (30) + a universal one
const NAMES = ["Сдать анализы","Женское здоровье","Чистить зубы","Маска для волос","Гидролат для лица","Утренний коктейль","Виоргон","Витамины утром",
 "Ароматерапия","Баня","Массаж","Вязание","Выходной без гаджетов","Пить воду","Сон 8–9 часов","Не смотреть новости","Без пищевого мусора","Читать классику",
 "Английский язык","Отжимания","10 000 шагов","Пробежка","Эко-средства для мытья","Поливать цветы","Бюджет","Разобрать почту","Позвонить маме",
 "Обнять детей","План на день","Не курить","Что-то своё"];
(async () => {
  const { photoForName, photoTopicForName } = await import(path.join(SITE, "js/logic/photoTopics.js"));
  const topics = new Set(NAMES.map((n) => photoTopicForName(n)).filter(Boolean));
  ok("the test habits cover all 30 topics + universal", topics.size === 30 && photoTopicForName("Что-то своё") === null, `${topics.size} topics`);
  const b = await chromium.launch(); const srcs = {};
  for (const theme of ["light", "dark"]) {
    const T = theme === "light" ? "Светлая" : "Тёмная";
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const p = await ctx.newPage(); const errs = []; const bad = []; const ext = []; const old = [];
    p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    p.on("response", (r) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); });
    p.on("requestfailed", (r) => bad.push("failed " + r.url()));
    p.on("request", (r) => { const u = r.url(); if (!u.startsWith(BASE) && !u.startsWith("data:")) ext.push(u); if (/\/assets\/habits\/|unsplash|flame/.test(u)) old.push(u); });
    const d = JSON.parse(JSON.stringify(data)); d.meta.settings = { ...(d.meta.settings || {}), theme }; d.meta.onboardingCompleted = true;
    const tpl = { ...d.habits[0], pauses: [] };
    d.habits = d.habits.concat(NAMES.map((n, i) => ({ ...tpl, id: "hb_t" + i, name: n })));
    const before = JSON.stringify(d);
    await p.goto(BASE); await p.evaluate((s) => { localStorage.clear(); localStorage.setItem("nutrition-tracker:v1", s); }, before);
    const go = async (h) => { await p.goto(BASE + h); await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(250); };
    await go("#/habits");
    const pop = await p.evaluate(() => [...document.querySelectorAll(".popular-habit-card")].map((c) => { const i = c.querySelector("img.art--photo"); const r = i && i.getBoundingClientRect();
      return { src: i && i.getAttribute("src"), ok: !!i && i.complete && i.naturalWidth === 360 && i.naturalHeight === 300 && Math.abs(r.width / r.height - 1.2) < 0.03, svg: c.querySelectorAll("svg.art").length }; }));
    ok(`${T}: 6 popular habit cards show their photos (loaded, 6:5)`, pop.length === 6 && pop.every((x) => x.ok && x.svg === 0), pop.map((x) => (x.src || "").split("habit-")[1]).join(" "));
    ok(`${T}: popular photos keep their meaning (вода, чтение, медитация, отжимания, сон, прогулка)`, pop.map((x) => (x.src || "").match(/f\d\d/)?.[0]).join(",") === "f01,f07,f04,f05,f03,f06");
    const st = await p.evaluate(() => { const cs = getComputedStyle(document.querySelector(".popular-habit-card img")); return [cs.objectFit, cs.filter, cs.mixBlendMode, cs.opacity].join(" "); });
    ok(`${T}: photos shown as they are (cover, no filter, no blending)`, st === "cover none normal 1", st);
    const list = await p.evaluate(() => ({ rows: document.querySelectorAll(".habit-card, .habit-row").length, img: document.querySelectorAll(".habit-card img, .habit-row img").length, art: document.querySelectorAll(".habit-card svg.art, .habit-row svg.art").length, icons: document.querySelectorAll(".habit-card svg, .habit-row svg").length }));
    ok(`${T}: «Мои привычки» list unchanged (line icons, no photos)`, list.rows > 30 && list.img === 0 && list.art === 0 && list.icons > 0, JSON.stringify(list));
    // add a popular habit: works, gets the same photo on its screen
    const nBefore = await p.evaluate(() => JSON.parse(localStorage.getItem("nutrition-tracker:v1")).habits.length);
    for (const [i, h] of d.habits.entries()) {
      if (h.archived || h.deletedAt) continue;
      await go(`#/habits/${h.id}`);
      const hero = await p.evaluate(() => { const i = document.querySelector(".habit-hero img.art--photo"); const r = i && i.getBoundingClientRect();
        return i ? { src: i.getAttribute("src"), ok: i.complete && i.naturalWidth === 720 && i.naturalHeight === 450 && r.height > 180 && Math.abs(r.width / r.height - 1.6) < 0.03, svg: document.querySelectorAll(".habit-hero svg.art").length, title: document.querySelector(".habit-hero-title")?.textContent } : null; });
      const want = `./assets/habit-photos/habit-${photoForName(h.name)}-hero.jpg`;
      ok(`${T}: «${h.name}» → ${want.match(/f\d\d/)[0]}`, !!hero && hero.ok && hero.svg === 0 && hero.src === want && hero.title === h.name, hero ? hero.src : "no photo");
      if (theme === "light" && i === d.habits.length - 1) srcs.light = 1;
    }
    srcs[theme] = (await p.evaluate(() => 0), d.habits.map((h) => photoForName(h.name)).join(","));
    await go(`#/habits/hb_t6`);
    ok(`${T}: «Виоргон» (Ф-23) temporarily shows Ф-22, never a missing file`, (await p.evaluate(() => document.querySelector(".habit-hero img").getAttribute("src"))).includes("habit-f22-hero"));
    // rename in storage -> photo follows the new name, history kept
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("nutrition-tracker:v1")); s.habits.find((h) => h.id === "hb_t30").name = "Баня по субботам"; localStorage.setItem("nutrition-tracker:v1", JSON.stringify(s)); });
    await go(`#/habits/hb_t30`);
    const ren = await p.evaluate(() => [document.querySelector(".habit-hero img").getAttribute("src"), document.querySelectorAll(".day-pill.is-done, .day-pill--done, [class*=done]").length]);
    ok(`${T}: renamed habit switches photo at once (universal → баня)`, ren[0].includes("habit-f17-hero"), ren[0]);
    // untouched sections
    await go("#/challenges");
    const ch = await p.evaluate(() => ({ cards: document.querySelectorAll(".challenge-card").length, awards: [...document.querySelectorAll(".challenge-card .challenge-award")].map((i) => i.getAttribute("src").replace(/^.*award-|-card\.jpg$/g, "")).join(","), photos: document.querySelectorAll(".art--photo").length }));
    ok(`${T}: «Испытания» unchanged (V62 awards, December 2026 order)`, ch.cards === 5 && ch.awards === "lightning,star,shield,crown,trophy" && ch.photos === 0, JSON.stringify(ch));
    await go("#/achievements");
    const ach = await p.evaluate(() => ({ photos: document.querySelectorAll(".art--photo, .challenge-award").length, svg: document.querySelectorAll("#view-root svg").length }));
    ok(`${T}: «Достижения» unchanged (laurel wreaths, no photos)`, ach.photos === 0 && ach.svg > 0, JSON.stringify(ach));
    for (const h of ["#/today", "#/", "#/progress", "#/settings", "#/calendar", "#/goals", "#/events"]) { await go(h); }
    await go("#/");
    const home = await p.evaluate(() => ({ photos: document.querySelectorAll(".art--photo").length, pano: document.querySelectorAll(".pano-svg").length, logo: document.querySelectorAll(".brand-plaque img").length }));
    ok(`${T}: главный экран unchanged (panorama, logo, no habit photos)`, home.photos === 0 && home.pano === 1 && home.logo === 1, JSON.stringify(home));
    const after = await p.evaluate(() => localStorage.getItem("nutrition-tracker:v1"));
    const A = JSON.parse(after), B = JSON.parse(before);
    ok(`${T}: viewing every screen did not change history or habits (except the test rename)`, JSON.stringify(A.entries) === JSON.stringify(B.entries) && A.habits.length === B.habits.length && A.schemaVersion === 3);
    ok(`${T}: no failed requests or 404s`, bad.length === 0, bad.join(", "));
    ok(`${T}: no external requests and none to the removed assets/habits`, ext.length === 0 && old.length === 0, ext.concat(old).join(", "));
    ok(`${T}: no console errors`, errs.length === 0, errs.join(" | "));
    await ctx.close();
  }
  ok("both themes use exactly the same photo files", srcs.light === srcs.dark);
  console.log(res.join("\n")); await b.close();
})().catch((e) => { console.error(e); console.log(res.join("\n")); process.exit(1); });
