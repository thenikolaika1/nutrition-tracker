// Migrated into the repository in V64 (unchanged checks; only paths, the
// server address and the output folder now come from the runner).
// node small.cjs <base> <outDir>
const { chromium } = require("playwright");
const fs = require("fs"); const path = require("path");
const BASE = process.env.BASE || process.argv[2]; const OUT = process.env.OUT || process.argv[3]; fs.mkdirSync(OUT, { recursive: true });
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "../../fixtures/sample-export.json"), "utf8"));
const days = ["2026-12-01","2026-12-02","2026-12-03","2026-12-04","2026-12-05"];
for (const h of data.habits) { if (h.archived || h.deletedAt) continue; data.entries[h.id] = data.entries[h.id] || {};
  for (const d of days) data.entries[h.id][d] = h.type === "boolean" ? true : (h.target || 1); }
(async () => {
  const b = await chromium.launch(); const errs = []; const res = [];
  for (const theme of ["light", "dark"]) for (const w of [320, 360, 375, 390]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 740 }, deviceScaleFactor: 2, serviceWorkers: "block" });
    const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    const d = JSON.parse(JSON.stringify(data)); d.meta.settings = { ...(d.meta.settings || {}), theme }; d.meta.onboardingCompleted = true;
    await p.goto(BASE); await p.evaluate((s) => { localStorage.clear(); localStorage.setItem("nutrition-tracker:v1", s); }, JSON.stringify(d));
    await p.goto(BASE + "#/challenges"); await p.reload({ waitUntil: "networkidle" }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const cards = [...document.querySelectorAll(".challenge-card")];
      const bad = [];
      for (const c of cards) {
        const cr = c.getBoundingClientRect();
        for (const el of c.querySelectorAll(".challenge-card-title,.challenge-card-desc,.challenge-difficulty-badge,.challenge-card-progress")) {
          const r = el.getBoundingClientRect();
          if (r.right > cr.right + 0.5 || r.left < cr.left - 0.5 || el.scrollWidth > el.clientWidth + 1) bad.push(c.querySelector(".challenge-card-title")?.textContent + ":" + el.className);
        }
        const t = c.querySelector(".challenge-card-title"), bd = c.querySelector(".challenge-difficulty-badge");
        if (t && bd) { const a = t.getBoundingClientRect(), z = bd.getBoundingClientRect(); if (a.right > z.left + 0.5 && a.top < z.bottom && z.top < a.bottom) bad.push("overlap title/badge " + t.textContent); }
      }
      const fs = getComputedStyle(document.querySelector(".challenge-card-desc")).fontSize;
      return { n: cards.length, done: document.querySelectorAll(".challenge-card.is-done").length, doneMarks: document.querySelectorAll(".challenge-card-done").length,
        hMin: Math.min(...cards.map((c) => c.offsetHeight)), hMax: Math.max(...cards.map((c) => c.offsetHeight)), descFont: fs,
        hscroll: document.documentElement.scrollWidth > innerWidth, bad };
    });
    res.push({ theme, w, ...r });
    // V64: the verdict that used to be read off the JSON by eye is now explicit.
    const cfgErrs = errs.splice(0);
    const good = r.n > 0 && r.bad.length === 0 && !r.hscroll && cfgErrs.length === 0;
    console.log(`${good ? "PASS" : "FAIL"}  ${theme} ${w}px: challenge cards — nothing sticks out, title and badge do not overlap, no sideways scroll, no console errors — ${JSON.stringify({ n: r.n, bad: r.bad, hscroll: r.hscroll, errors: cfgErrs })}`);
    if (!good) process.exitCode = 1;
    await p.screenshot({ path: `${OUT}/${theme[0].toUpperCase()}-${w}-top.png` });
    await p.evaluate(() => { const vc = document.getElementById("view-container"); vc.scrollTop = vc.scrollHeight / 2 - 200; }); await p.waitForTimeout(150);
    await p.screenshot({ path: `${OUT}/${theme[0].toUpperCase()}-${w}-mid.png` });
    if (w === 320) { await p.evaluate(() => { document.getElementById("view-container").scrollTop = 0; }); await p.click(".challenge-card.is-done"); await p.waitForTimeout(500);
      await p.screenshot({ path: `${OUT}/${theme[0].toUpperCase()}-320-done-modal.png` }); }
    await ctx.close();
  }
  console.log(JSON.stringify(res, null, 0).replace(/\},\{/g, "},\n{")); console.log(errs.length ? "ERRORS:\n" + errs.join("\n") : "no console errors"); await b.close();
})();
