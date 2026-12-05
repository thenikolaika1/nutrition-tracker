// Migrated into the repository in V64 (unchanged checks; only paths, the
// server address and the output folder now come from the runner).
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const BASE = process.env.BASE || "http://127.0.0.1:8790/"; const OUT = process.env.OUT || process.argv[2];
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "../../fixtures/sample-export.json"), "utf8"));
const res = []; const ok = (n, c, x = "") => { res.push(`${c ? "PASS" : "FAIL"}  ${n}${x ? " — " + x : ""}`); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  for (const theme of ["light", "dark"]) for (const w of [320, 360, 375, 390, 414, 430, 480, 1024]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 760 }, deviceScaleFactor: 2, serviceWorkers: "block" });
    const p = await ctx.newPage();
    const d = JSON.parse(JSON.stringify(data)); d.meta.settings = { ...(d.meta.settings || {}), theme }; d.meta.onboardingCompleted = true;
    d.habits.push({ ...d.habits[0], id: "hb_long", name: "Самомассаж живота и аромарасчёсывание перед сном", pauses: [] });
    await p.goto(BASE); await p.evaluate((s) => { localStorage.clear(); localStorage.setItem("nutrition-tracker:v1", s); }, JSON.stringify(d));
    await p.goto(BASE + "#/habits"); await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(400);
    await p.evaluate(() => { const r = document.querySelector(".popular-habits-row"); const c = document.getElementById("view-container"); c.scrollTo({ top: r.getBoundingClientRect().top + c.scrollTop - 300, behavior: "instant" }); });
    await p.waitForTimeout(250);
    const pop = await p.evaluate(() => { const cards = [...document.querySelectorAll(".popular-habit-card")]; return { n: cards.length, ratio: cards.map((c) => { const r = c.querySelector("img").getBoundingClientRect(); return +(r.width / r.height).toFixed(2); }),
      over: document.documentElement.scrollWidth > innerWidth + 1 || document.getElementById("view-container").scrollWidth > document.getElementById("view-container").clientWidth + 1, names: cards.every((c) => { const t = c.querySelector(".popular-habit-card-name"); return t.scrollWidth <= t.clientWidth + 1; }) }; });
    ok(`${theme} ${w}px: popular cards — photos 6:5, names fit, no sideways scroll of the page`, pop.n === 6 && pop.ratio.every((r) => Math.abs(r - 1.2) < 0.03) && !pop.over && pop.names, JSON.stringify(pop));
    if ([320, 430].includes(w)) await p.screenshot({ path: `${OUT}/${theme}-${w}-popular.png` });
    for (const id of ["hb_long", "hb_water"]) {
      await p.goto(BASE + "#/habits/" + id); await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(400);
      await p.evaluate(() => document.getElementById("view-container").scrollTo({ top: 0, behavior: "instant" }));
      const h = await p.evaluate(() => { const i = document.querySelector(".habit-hero img"); const r = i.getBoundingClientRect(); const t = document.querySelector(".habit-hero-title").getBoundingClientRect(); const back = document.querySelector(".habit-hero-back").getBoundingClientRect();
        return { ratio: +(r.width / r.height).toFixed(2), w: Math.round(r.width), titleBelow: t.top >= r.bottom - 1, backOnPhoto: back.top >= r.top && back.bottom <= r.bottom, over: document.documentElement.scrollWidth > innerWidth + 1, loaded: i.complete && i.naturalWidth === 720 }; });
      ok(`${theme} ${w}px: habit screen «${id}» — photo 16:10 fills the card, title below, back button on the photo`, Math.abs(h.ratio - 1.6) < 0.03 && h.titleBelow && h.backOnPhoto && !h.over && h.loaded && h.w <= 480, JSON.stringify(h));
      if ([320, 430].includes(w) && id === "hb_long") await p.screenshot({ path: `${OUT}/${theme}-${w}-habit.png` });
    }
    await ctx.close();
  }
  console.log(res.join("\n")); await b.close();
})();
