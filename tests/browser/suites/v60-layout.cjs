// Migrated into the repository in V64 (unchanged checks; only paths, the
// server address and the output folder now come from the runner).
// V60 layout checks: floating nav never hides the end of any screen, tap
// targets, horizontal overflow, text contrast — phones and desktop, both themes.
const { chromium, devices } = require("playwright");
const fs = require("fs");
const data = JSON.parse(fs.readFileSync(require("path").join(__dirname, "../../fixtures/sample-export.json"), "utf8"));
const BASE = process.env.BASE || "http://127.0.0.1:8790/";
const res = []; const ok = (n, c, x = "") => { res.push(`${c ? "PASS" : "FAIL"}  ${n}${x ? " — " + x : ""}`); if (!c) process.exitCode = 1; };
const routes = ["#/progress", "#/habits", "#/challenges", "#/achievements", "#/settings", "#/goals", "#/events", "#/year"];
const vps = [["iPhone 15 Pro", devices["iPhone 15 Pro"]], ["iPhone SE", devices["iPhone SE"]], ["Pixel 7", devices["Pixel 7"]], ["Galaxy S9+ 320", { viewport: { width: 320, height: 658 }, isMobile: true, hasTouch: true }], ["Desktop", { viewport: { width: 1280, height: 800 } }]];
(async () => {
  const b = await chromium.launch();
  for (const [vn, dev] of vps) for (const theme of ["light", "dark"]) {
    const ctx = await b.newContext({ ...dev, serviceWorkers: "block" });
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(BASE);
    const d = JSON.parse(JSON.stringify(data)); d.meta.settings = { ...(d.meta.settings || {}), theme }; d.meta.onboardingCompleted = true;
    await p.evaluate((s) => { localStorage.clear(); localStorage.setItem("nutrition-tracker:v1", s); }, JSON.stringify(d));
    const fails = { cover: [], overflow: [], tap: [], contrast: [] };
    for (const r of routes) {
      await p.goto(BASE + r); await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(300);
      const m = await p.evaluate(() => {
        const vc = document.getElementById("view-container");
        vc.scrollTop = vc.scrollHeight;
        const tab = document.querySelector(".tabbar").getBoundingClientRect();
        // last interactive / content element of the view must end above the nav
        const view = document.querySelector("#view-root .view");
        const items = [...view.querySelectorAll("button, a, .card, .today-item, input, .calendar-day, h2, p")].filter((e) => e.getClientRects().length && getComputedStyle(e).position !== "fixed" && !e.closest(".fab") );
        const last = items.reduce((a, e) => (e.getBoundingClientRect().bottom > (a ? a.getBoundingClientRect().bottom : -1) ? e : a), null);
        const lb = last ? last.getBoundingClientRect().bottom : 0;
        const fab = document.querySelector(".fab"); const fb = fab ? fab.getBoundingClientRect() : null;
        const overflowX = document.documentElement.scrollWidth > innerWidth + 1 || vc.scrollWidth > vc.clientWidth + 1;
        const tabs = [...document.querySelectorAll(".tabbar .tab")].map((t) => t.getBoundingClientRect()).filter((x) => x.height < 44 || x.width < 44).length;
        // contrast of visible text vs the nearest opaque-ish background
        const parse = (c) => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : null; };
        const lum = ([r, g, b2]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b2); };
        const bodyBg = parse(getComputedStyle(document.body).backgroundColor);
        const blend = (top, bot) => { const a = top[3] ?? 1; return [0, 1, 2].map((i) => top[i] * a + bot[i] * (1 - a)); };
        const bgOf = (el) => { const stack = []; for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && (c[3] ?? 1) > 0) stack.push(c); if (c && (c[3] ?? 1) >= 0.99) break; } let col = bodyBg.slice(0, 3); for (let i = stack.length - 1; i >= 0; i--) col = blend(stack[i], col); return col; };
        const low = [];
        for (const el of document.querySelectorAll("#view-root .view *, .tabbar *")) {
          if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
          const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.opacity === "0" || !el.getClientRects().length) continue;
          if (el.closest(".habit-hero, .mountain-wrap, .home-sky, .popular-habit-card, .year-tile-art, [disabled], .is-disabled, .is-future, .calendar-day")) continue; // photo/scene text checked visually
          const fg = parse(cs.color); const bg = bgOf(el); const f2 = blend(fg, bg);
          const L1 = lum(f2), L2 = lum(bg); const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
          const big = parseFloat(cs.fontSize) >= 18.6 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700);
          if (cr < (big ? 3 : 4.5)) low.push(`${el.className || el.tagName}:"${el.textContent.trim().slice(0, 18)}" ${cr.toFixed(2)}`);
        }
        return { lb, tabTop: tab.top, fabBottom: fb ? fb.bottom : null, overflowX, tabs, low: [...new Set(low)].slice(0, 6), lastName: last ? last.className || last.tagName : "" };
      });
      if (m.lb > m.tabTop + 0.5) fails.cover.push(`${r} ${m.lastName} ${Math.round(m.lb)}>${Math.round(m.tabTop)}`);
      if (m.fabBottom && m.fabBottom > m.tabTop + 0.5) fails.cover.push(`${r} FAB`);
      if (m.overflowX) fails.overflow.push(r);
      if (m.tabs) fails.tap.push(r);
      if (m.low.length) fails.contrast.push(`${r}: ${m.low.join("; ")}`);
    }
    const tag = `${vn} ${theme}`;
    ok(`${tag}: floating nav covers no screen's last content when scrolled to the end`, !fails.cover.length, fails.cover.join(" | "));
    ok(`${tag}: no horizontal overflow`, !fails.overflow.length, fails.overflow.join(","));
    ok(`${tag}: tab targets ≥ 44×44`, !fails.tap.length, fails.tap.join(","));
    ok(`${tag}: text contrast ≥ WCAG AA`, !fails.contrast.length, fails.contrast.join(" | "));
    ok(`${tag}: no page errors`, !errs.length, errs.join("|"));
    await ctx.close();
  }
  console.log(res.join("\n")); await b.close();
})();
