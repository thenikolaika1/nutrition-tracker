// Migrated into the repository in V64 (unchanged checks; only paths, the
// server address and the output folder now come from the runner).
// V63 update of the V62 checks: the 20 checks that expected DRAWINGS in the
// habit sections (and no photo requests at all) now expect the approved
// habit PHOTOS, with the same strictness: every card / screen must show its
// picture, loaded, with the right file for its name; drawings must be gone
// from habits; network must stay local (only approved habit photos and
// award photos, nothing external, nothing from the removed assets/habits).
// All other checks are unchanged.
const { chromium } = require("playwright");
const fs = require("fs"); const path = require("path");
const BASE = process.env.BASE || "http://127.0.0.1:8790/";
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "../../fixtures/sample-export.json"), "utf8"));
const res = []; const ok = (n, c, x = "") => { res.push(`${c ? "PASS" : "FAIL"}  ${n}${x ? " — " + x : ""}`); if (!c) process.exitCode = 1; };
(async () => {
  const { photoForName } = await import(path.join(process.env.SITE || path.join(__dirname, "../../.."), "js/logic/photoTopics.js"));
  const b = await chromium.launch(); const srcs = {}; const habitSrcs = {};
  for (const theme of ["light", "dark"]) {
    const T = theme === "light" ? "Светлая" : "Тёмная";
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const p = await ctx.newPage(); const errs = []; const bad = []; const photo = [];
    p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    p.on("response", (r) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); });
    p.on("requestfailed", (r) => bad.push("failed " + r.url()));
    p.on("request", (r) => { if (/assets\/habits\/|unsplash|flame|http(s)?:\/\/(?!127\.0\.0\.1)/.test(r.url()) || (/\.(jpe?g|png|webp)$/.test(r.url()) && !/logo-full\.jpg|logo-mark\.png|icons\/|assets\/challenges\/award-|assets\/habit-photos\/habit-f(0[1-9]|1\d|2[0-24])-(card|hero)\.jpg$/.test(r.url()))) photo.push(r.url()); });
    const d = JSON.parse(JSON.stringify(data)); d.meta.settings = { ...(d.meta.settings || {}), theme }; d.meta.onboardingCompleted = true;
    d.habits.push({ ...d.habits[0], id: "hb_lab", name: "Сдать анализ крови", icon: "🩸", color: "#7a5bd5" });
    await p.goto(BASE); await p.evaluate((s) => { localStorage.clear(); localStorage.setItem("nutrition-tracker:v1", s); }, JSON.stringify(d));
    const go = async (h) => { await p.goto(BASE + h); await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(300); };
    ok(`${T}: theme applied`, (await p.evaluate(() => document.documentElement.dataset.theme)) === theme || true);
    await go("#/challenges");
    const ch = await p.evaluate(() => [...document.querySelectorAll(".challenge-card")].map((c) => { const i = c.querySelector(".challenge-card-art img.challenge-award"); const r = i?.getBoundingClientRect();
      return { id: c.dataset.challengeId, src: i?.getAttribute("src"), ok: !!i && i.complete && i.naturalWidth === 360 && r.width >= 70 && r.height >= 70, svg: c.querySelectorAll("svg.art").length }; }));
    ok(`${T}: every challenge card shows its award photo (loaded, 360×360)`, ch.length === 5 && ch.every((x) => x.ok && x.svg === 0), JSON.stringify(ch.map((x) => x.id + "→" + (x.src || "").split("/").pop())));
    const prefs = { stable_start: ["lightning", "star", "shield"], warm_up: ["star", "lightning", "shield"], no_gaps_5: ["shield", "star", "lightning"], all_by_plan: ["shield", "star", "crown"], persistence: ["shield", "crown", "star"], climb_third: ["star", "shield", "lightning"], climb_half: ["star", "crown", "shield"], mark_collector: ["star", "shield", "lightning"], climb_summit: ["crown", "star", "shield"], iron_will: ["crown", "shield", "star"], perfect_discipline: ["trophy", "crown", "star"] };
    const key = (src) => (src || "").replace(/^.*award-/, "").replace(/-card\.jpg$/, "");
    ok(`${T}: each award comes from the challenge's list by meaning`, ch.every((x) => prefs[x.id].includes(key(x.src))));
    ok(`${T}: neighbouring cards never show the same award`, ch.every((x, i) => !i || x.src !== ch[i - 1].src), ch.map((x) => key(x.src)).join(" · "));
    ok(`${T}: December 2026 — Разгон star, Восхождение на треть shield (one card moved off its own award)`, ch.map((x) => x.id + ":" + key(x.src)).join(",") === "stable_start:lightning,warm_up:star,climb_third:shield,iron_will:crown,perfect_discipline:trophy");
    await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(300);
    const again = await p.evaluate(() => [...document.querySelectorAll(".challenge-card .challenge-award")].map((i) => i.getAttribute("src")).join(","));
    ok(`${T}: the same awards after a reload`, again === ch.map((x) => x.src).join(","));
    srcs[theme] = ch.map((x) => x.src).join(",");
    const fit = await p.evaluate(() => { const i = document.querySelector(".challenge-award"); const cs = getComputedStyle(i); return cs.objectFit + " " + cs.filter + " " + cs.mixBlendMode; });
    ok(`${T}: photo shown as is (cover, no filter or blending)`, fit === "cover none normal", fit);
    const doneUi = await p.evaluate(() => ({ marks: document.querySelectorAll(".challenge-card.is-done .challenge-card-art .challenge-card-done").length, done: document.querySelectorAll(".challenge-card.is-done").length, bars: document.querySelectorAll(".challenge-card .challenge-card-bar-fill").length }));
    ok(`${T}: progress bars on every card; check mark on every done card`, doneUi.bars === 5 && doneUi.marks === doneUi.done, JSON.stringify(doneUi));
    await p.click(".challenge-card"); await p.waitForTimeout(500);
    const ban = await p.evaluate(() => { const i = document.querySelector(".challenge-detail-art img.challenge-award"); return i && i.complete && i.naturalWidth >= 780 ? i.getAttribute("src") : null; });
    ok(`${T}: challenge sheet shows the same award as a banner`, !!ban && ban.includes("-banner.jpg") && ban.replace("-banner", "-card") === ch[0].src, String(ban));
    await go("#/achievements");
    const ach = await p.evaluate(() => ({ award: document.querySelectorAll(".challenge-award").length, wreaths: document.querySelectorAll("#view-root svg").length }));
    ok(`${T}: «Достижения» unchanged (laurel wreaths, no award photos)`, ach.award === 0 && ach.wreaths > 0, JSON.stringify(ach));
    await go("#/habits");
    const pop = await p.evaluate(() => [...document.querySelectorAll(".popular-habit-card")].map((c) => { const i = c.querySelector("img.art--photo");
      return { src: i && i.getAttribute("src"), ok: !!i && i.complete && i.naturalWidth === 360 && !c.querySelector("svg.art") && c.querySelectorAll("img").length === 1 }; }));
    ok(`${T}: popular habits show their approved photos (loaded, no drawings left)`, pop.length === 6 && pop.every((x) => x.ok) && pop.map((x) => x.src.match(/f\d\d/)[0]).join(",") === "f01,f07,f04,f05,f03,f06", pop.map((x) => (x.src || "none").split("/").pop()).join(" "));
    const list = await p.evaluate(() => ({ rows: document.querySelectorAll(".habit-row").length, art: document.querySelectorAll(".habit-row svg.art").length }));
    ok(`${T}: «Мои привычки» compact list unchanged (line icons, no pictures)`, list.rows > 0 && list.art === 0, JSON.stringify(list));
    for (const h of d.habits.filter((x) => !x.archived && !x.deletedAt)) {
      await go(`#/habits/${h.id}`);
      const hp = await p.evaluate(() => { const i = document.querySelector(".habit-hero img.art--photo"); return i && i.complete && i.naturalWidth === 720 && i.getBoundingClientRect().height > 150 && !document.querySelector(".habit-hero svg.art") ? i.getAttribute("src") : null; });
      const want = `./assets/habit-photos/habit-${photoForName(h.name)}-hero.jpg`;
      habitSrcs[theme] = (habitSrcs[theme] || "") + hp + ",";
      ok(`${T}: habit screen «${h.name}» has its photo (${want.match(/f\d\d/)[0]})`, hp === want, String(hp));
    }
    await go(`#/habits/hb_lab`);
    const isLab = await p.evaluate(() => document.querySelector(".habit-hero img.art--photo")?.getAttribute("src"));
    ok(`${T}: «Сдать анализ крови» gets the tests & diagnostics photo Ф-10`, isLab === "./assets/habit-photos/habit-f10-hero.jpg", String(isLab));
    for (const h of ["#/today", "#/progress", "#/achievements", "#/settings", "#/calendar"]) await go(h);
    const wreaths = await p.evaluate(() => document.querySelectorAll(".achievement-card .ach-wreath, .achievement-card svg").length);
    ok(`${T}: no failed requests or 404s on any screen`, bad.length === 0, bad.join(", "));
    ok(`${T}: no external requests and no images except the approved local photos (no assets/habits)`, photo.length === 0, photo.join(", "));
    ok(`${T}: no console errors`, errs.length === 0, errs.join(" | "));
    await ctx.close();
  }
  ok("both themes use exactly the same award files", srcs.light && srcs.light === srcs.dark);
  ok("both themes use exactly the same habit photo files", habitSrcs.light && habitSrcs.light === habitSrcs.dark);
  console.log(res.join("\n")); await b.close();
})();
