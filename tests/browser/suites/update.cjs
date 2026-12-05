// Installed-PWA update V62 -> NEW on an origin shared with Habit Mountain;
// V52 -> NEW directly; offline; rollback NEW -> V62; an update whose new
// cache download is interrupted; and (V64) V63 -> NEW plus rollback NEW -> V63.
//
// Migrated into the repository in V64 from the V63 suite "update63". NEW is
// the tree under test (its cache name is read from its sw.js); the old
// releases are rebuilt from git history by tests/browser/lib/versions.mjs:
//   r62 = ec2a21b (V62), r63 = 873438f (V63), v52 = 13179c7 (V52),
//   site/habit-mountain = 53afbec (a LOCAL stand-in of Habit Mountain V49 from
//   this repository's first commit — the real Habit Mountain is never used).
// Every V63 check is kept; "V63"/"v63" became NEW / NEW_CACHE.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const S = process.env.UPD_WORK; // prepared by the runner
const BASE = process.env.UPD_BASE || "http://127.0.0.1:8771";
const NEW_CACHE = /CACHE_NAME = `\$\{CACHE_PREFIX\}(\d+)`/.exec(fs.readFileSync(path.join(S, "new/sw.js"), "utf8"));
if (!NEW_CACHE) throw new Error("cannot read the cache version of the tree under test");
const NEW = `V${NEW_CACHE[1]}`; const NEWC = `nutrition-tracker-v${NEW_CACHE[1]}`;
const KEY = "nutrition-tracker:v1";
const HM_KEY = "habit-mountain:v1";
const res = [];
const ok = (n, c, x = "") => { res.push(`${c ? "PASS" : "FAIL"}  ${n}${x ? " — " + x : ""}`); if (!c) process.exitCode = 1; };
const deploy = (dir) => { fs.rmSync(path.join(S, "site/nutrition-tracker"), { recursive: true }); fs.cpSync(path.join(S, dir), path.join(S, "site/nutrition-tracker"), { recursive: true }); };
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const water = {}; for (let i = -40; i <= 0; i++) if (i % 4) water[day(i)] = true;

async function scenario(browser, from, saveText, label) {
  deploy(from);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const swReady = () => page.evaluate(async () => (await navigator.serviceWorker.ready).active.scriptURL);
  const caches = () => page.evaluate(async () => (await self.caches.keys()).sort());
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim());
  const hm = JSON.stringify({ schemaVersion: 2, habits: [{ id: "h", name: "ЧтениеHM", type: "boolean", createdAt: "2026-11-20T10:00:00" }], entries: { h: { "2026-11-20": true } }, meta: { onboardingCompleted: true } });
  await page.goto(BASE + "/habit-mountain/"); await swReady();
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [HM_KEY, hm]);
  await page.goto(BASE + "/nutrition-tracker/"); await swReady();
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, saveText]);
  await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(500);
  const pctOld = await page.textContent("#stat-progress-pct");
  ok(`${label}: old version runs with its old accent`, (await accent()) === (label.startsWith("V52") ? "#2f9e6e" : "#3f6a26"), await accent());
  const storedOld = await page.evaluate((k) => localStorage.getItem(k), KEY);

  deploy("new");
  // Robust auto-reload check (V58): listen for loads BEFORE reloading, so an
  // auto-reload that happens early is not missed; separately record whether
  // the browser asked the server for the new sw.js at all.
  let loads = 0; const onLoad = () => loads++; page.on("load", onLoad);
  const habitPhotoReqs = []; page.on("request", (r) => { if (r.url().includes("/assets/habits/")) habitPhotoReqs.push(r.url()); });
  let swChecked = false; const onReq = (r) => { if (r.url().endsWith("/nutrition-tracker/sw.js")) swChecked = true; }; ctx.on("request", onReq);
  await page.reload({ waitUntil: "load" });
  const t0 = Date.now();
  while (loads < 2 && Date.now() - t0 < 20000) await page.waitForTimeout(100);
  page.off("load", onLoad); ctx.off("request", onReq);
  await page.waitForLoadState("networkidle"); await page.waitForTimeout(600);
  ok(`${label}: app reloaded itself onto ${NEW}`, loads >= 2, `page loads after deploy: ${loads}; browser checked sw.js: ${swChecked}`);
  ok(`${label}: V60 design kept in ${NEW} (brand bar + panorama + garden-green accent)`, (await page.locator(".brand-bar .brand-plaque img").count()) === 1 && (await page.locator("#home-hero .pano-svg").count()) === 1 && (await accent()) === "#3f6a26", await accent());
  ok(`${label}: theme-color meta follows the new background`, (await page.getAttribute('meta[name="theme-color"]', "content")) === "#f6f1e7");
  const cs = await caches();
  ok(`${label}: old cache removed, ${NEWC} present, Habit Mountain cache kept`, cs.includes(NEWC) && !cs.some((c) => c.startsWith("nutrition-tracker-v") && c !== NEWC) && cs.includes("habit-mountain-v49"), cs.join(","));
  ok(`${label}: mountain % identical after update`, (await page.textContent("#stat-progress-pct")) === pctOld, pctOld);
  const storedNew = await page.evaluate((k) => localStorage.getItem(k), KEY);
  const parsed = JSON.parse(storedNew);
  ok(`${label}: user data intact (full history, colours untouched)`, [2, 3].includes(parsed.schemaVersion) && Object.keys(parsed.entries.w).length === Object.keys(water).length && parsed.habits[0].color === "#3a7bd5");
  if (label.startsWith("V62") || label.startsWith("V63")) ok(`${label}: design update did not rewrite the save at all`, storedNew === storedOld);
  ok(`${label}: Habit Mountain data untouched`, (await page.evaluate((k) => localStorage.getItem(k), HM_KEY)) === hm);
  // functional smoke after update: toggle works
  await page.click('.today-item[data-habit-id="w"] [data-action="toggle"]'); await page.waitForTimeout(300);
  const afterWrite = await page.evaluate((k) => localStorage.getItem(k), KEY);
  ok(`${label}: ticking a habit still saves, as schema 3 with history`, afterWrite !== storedNew && JSON.parse(afterWrite).schemaVersion === 3 && Object.keys(JSON.parse(afterWrite).entries.w).length >= Object.keys(water).length - 1);
  await ctx.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForTimeout(600);
  const offSvgs = await page.locator(".mountain-wrap svg.pano-svg").count();
  const offLogo = await page.evaluate(() => { const i = document.querySelector(".brand-plaque img"); return i && i.complete && i.naturalWidth > 0; });
  const offIcons = await page.locator(".ui-icon").count();
  const offAccent = await accent();
  ok(`${label}: ${NEW} starts offline with the V60 design (panorama, logo, icons)`, offSvgs === 1 && offLogo && offIcons > 0 && offAccent === "#3f6a26", `panorama svgs: ${offSvgs}, logo loaded: ${offLogo}, icons: ${offIcons}, accent: ${offAccent}`);
  const sec = await page.evaluate(async () => { const r = await fetch("./assets/fonts/inter-cyrillic.woff2").catch(() => null); return r ? r.status : 0; });
  const featureTok = await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check("16px Inter", "Привет") && [...document.fonts].some((f) => f.family.includes("Inter") && f.status === "loaded") ? "Inter loaded" : "Inter NOT loaded"; });
  const serif = await page.evaluate(async () => { await document.fonts.ready; const loaded = [...document.fonts].filter((f) => f.family.includes("Cormorant") && f.status === "loaded").map((f) => f.weight + f.style); return loaded.join(","); });
  const fullLogo = await page.evaluate(async () => { const r = await fetch("./assets/brand/logo-full.jpg").catch(() => null); return r ? r.status : 0; });
  await page.goto(BASE + "/nutrition-tracker/#/challenges", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(700);
  await page.waitForFunction(() => [...document.querySelectorAll(".challenge-award")].every((i) => i.complete), null, { timeout: 5000 }).catch(() => {});
  const offChal = await page.evaluate(() => ({ cards: document.querySelectorAll(".challenge-card").length, awards: document.querySelectorAll(".challenge-card .challenge-card-art img.challenge-award").length,
    loaded: [...document.querySelectorAll(".challenge-card-art img.challenge-award")].every((i) => i.complete && i.naturalWidth === 360) }));
  ok(`${label}: offline — every challenge card shows its award photo from the cache`, offChal.cards > 0 && offChal.cards === offChal.awards && offChal.loaded, JSON.stringify(offChal));
  await page.click(".challenge-card"); await page.waitForTimeout(500);
  const offBanner = await page.evaluate(() => { const i = document.querySelector(".challenge-detail-art img.challenge-award"); return !!i && i.complete && i.naturalWidth >= 780; });
  ok(`${label}: offline — challenge sheet banner loads from the cache`, offBanner);
  await page.goto(BASE + "/nutrition-tracker/#/habits/w", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(700);
  await page.waitForFunction(() => { const i = document.querySelector(".habit-hero img"); return i && i.complete; }, null, { timeout: 5000 }).catch(() => {});
  const offHero = await page.evaluate(() => { const i = document.querySelector(".habit-hero img.art--photo"); return i && i.complete && i.naturalWidth === 720 ? i.getAttribute("src") : null; });
  ok(`${label}: offline — habit screen «Вода» shows its photo Ф-01 from the cache`, offHero === "./assets/habit-photos/habit-f01-hero.jpg", String(offHero));
  await page.goto(BASE + "/nutrition-tracker/#/habits", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(700);
  await page.waitForFunction(() => [...document.querySelectorAll(".popular-habit-card img")].every((i) => i.complete), null, { timeout: 5000 }).catch(() => {});
  const offPop = await page.evaluate(() => [...document.querySelectorAll(".popular-habit-card img.art--photo")].filter((i) => i.complete && i.naturalWidth === 360).length);
  ok(`${label}: offline — all 6 popular habit photos load from the cache`, offPop === 6, String(offPop));
  const offAll = await page.evaluate(async () => { const ids = ["01","02","03","04","05","06","07","08","09","10","11","12","13","14","15","16","17","18","19","20","21","22","24"]; let n = 0;
    for (const id of ids) for (const k of ["card", "hero"]) { const r = await fetch(`./assets/habit-photos/habit-f${id}-${k}.jpg`).catch(() => null); if (r && r.status === 200 && (await r.blob()).size > 5000) n++; } return n; });
  ok(`${label}: offline — every one of the 46 photo files is served from the cache`, offAll === 46, String(offAll));
  await ctx.setOffline(false);
  ok(`${label}: no requests for the removed photos (assets/habits)`, habitPhotoReqs.length === 0, habitPhotoReqs.join(","));
  ok(`${label}: Cormorant headings font loaded offline; full logo cached`, serif.length > 0 && fullLogo === 200, `${serif} logo-full ${fullLogo}`);
  ok(`${label}: Inter font served offline from cache and rendering`, sec === 200 && featureTok === "Inter loaded", `${sec} ${featureTok}`);
  ok(`${label}: no console errors`, errors.length === 0, errors.join(" | "));
  return { ctx, page };
}

const accent = (p) => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim());
(async () => {
  const browser = await chromium.launch();
  const v3 = JSON.stringify({ schemaVersion: 3, habits: [{ id: "w", name: "Вода", type: "boolean", createdAt: new Date(Date.now() - 41 * 864e5).toISOString(), icon: "💧", color: "#3a7bd5", archived: false, deletedAt: null, description: "", rules: [{ from: day(-41), schedule: { kind: "daily" }, target: null }], pauses: [] }], entries: { w: water }, goals: [{ id: "g1", title: "Цель", period: "month", periodKey: day(0).slice(0, 7), kind: "check", done: false, createdAt: new Date().toISOString() }], events: [], meta: { firstAscentStart: day(-41), onboardingCompleted: true, lastSeenMonth: day(0).slice(0, 7), pauses: [] } });
  const a = await scenario(browser, "r62", v3, `V62→${NEW}`);
  // rollback to V62: same schema, opens the data normally, drawings back
  const before = await a.page.evaluate((k) => localStorage.getItem(k), KEY);
  deploy("r62");
  await a.page.goto(BASE + "/nutrition-tracker/"); await a.page.waitForTimeout(500);
  await a.page.reload({ waitUntil: "networkidle" }).catch(() => {}); await a.page.waitForTimeout(2500);
  await a.page.goto(BASE + "/nutrition-tracker/#/habits/w", { waitUntil: "networkidle" }); await a.page.waitForTimeout(800);
  const rb = await a.page.evaluate(() => ({ prob: document.querySelectorAll(".storage-problem").length, svg: document.querySelector(".habit-hero svg.art")?.getAttribute("aria-label"), photos: document.querySelectorAll(".art--photo").length, brand: document.querySelectorAll(".brand-bar").length }));
  ok(`rollback ${NEW}→V62: opens the same data (no protection screen), V61 drawings back on habit screens`, rb.prob === 0 && rb.svg === "Вода" && rb.photos === 0 && rb.brand === 1 && (await accent(a.page)) === "#3f6a26", JSON.stringify(rb));
  await a.page.goto(BASE + "/nutrition-tracker/#/challenges", { waitUntil: "networkidle" }); await a.page.waitForTimeout(600);
  const rbc = await a.page.evaluate(() => document.querySelectorAll(".challenge-card .challenge-award").length);
  ok(`rollback ${NEW}→V62: V62 award photos still shown`, rbc === 5, String(rbc));
  const rcs = await a.page.evaluate(async () => (await caches.keys()).sort().join(","));
  ok(`rollback ${NEW}→V62: v62 cache rebuilt, ${NEWC} removed, Habit Mountain kept`, rcs.includes("nutrition-tracker-v62") && !rcs.includes(NEWC) && rcs.includes("habit-mountain-v49"), rcs);
  ok(`rollback ${NEW}→V62: data byte-for-byte intact`, (await a.page.evaluate((k) => localStorage.getItem(k), KEY)) === before);
  ok(`rollback ${NEW}→V62: Habit Mountain data untouched`, JSON.parse(await a.page.evaluate((k) => localStorage.getItem(k), HM_KEY)).habits[0].name === "ЧтениеHM");
  await a.ctx.close();
  const v2 = JSON.stringify({ schemaVersion: 2, habits: [{ id: "w", name: "Вода", type: "boolean", createdAt: new Date(Date.now() - 41 * 864e5).toISOString(), icon: "💧", color: "#3a7bd5", archived: false, deletedAt: null, description: "" }], entries: { w: water }, meta: { firstAscentStart: day(-41), onboardingCompleted: true, lastSeenMonth: day(0).slice(0, 7) } });
  const b = await scenario(browser, "v52", v2, `V52→${NEW}`);
  ok(`V52→${NEW}: V52's save kept as backup:v2`, JSON.parse(await b.page.evaluate(() => localStorage.getItem("nutrition-tracker:backup:v2"))).schemaVersion === 2);
  await b.ctx.close();

  // V64: the previous release V63 -> NEW, and rollback NEW -> V63 (only when
  // the tree under test is a newer release than V63).
  if (NEWC !== "nutrition-tracker-v63") {
    const c = await scenario(browser, "r63", v3, `V63→${NEW}`);
    const before63 = await c.page.evaluate((k) => localStorage.getItem(k), KEY);
    deploy("r63");
    await c.page.goto(BASE + "/nutrition-tracker/"); await c.page.waitForTimeout(500);
    await c.page.reload({ waitUntil: "networkidle" }).catch(() => {}); await c.page.waitForTimeout(2500);
    await c.page.goto(BASE + "/nutrition-tracker/#/habits/w", { waitUntil: "networkidle" }); await c.page.waitForTimeout(800);
    const r3 = await c.page.evaluate(() => ({ prob: document.querySelectorAll(".storage-problem").length, hero: document.querySelector(".habit-hero img.art--photo")?.getAttribute("src"), brand: document.querySelectorAll(".brand-bar").length }));
    ok(`rollback ${NEW}→V63: opens the same data (no protection screen), V63 habit photo shown`, r3.prob === 0 && r3.hero === "./assets/habit-photos/habit-f01-hero.jpg" && r3.brand === 1, JSON.stringify(r3));
    const c3 = await c.page.evaluate(async () => (await caches.keys()).sort().join(","));
    ok(`rollback ${NEW}→V63: v63 cache rebuilt, ${NEWC} removed, Habit Mountain kept`, c3.includes("nutrition-tracker-v63") && !c3.includes(NEWC) && c3.includes("habit-mountain-v49"), c3);
    ok(`rollback ${NEW}→V63: data byte-for-byte intact`, (await c.page.evaluate((k) => localStorage.getItem(k), KEY)) === before63);
    ok(`rollback ${NEW}→V63: Habit Mountain data untouched`, JSON.parse(await c.page.evaluate((k) => localStorage.getItem(k), HM_KEY)).habits[0].name === "ЧтениеHM");
    await c.ctx.close();
  }

  // Interrupted update: V62 is installed; V63 is published, but one photo of
  // the new cache can't be downloaded (mode "missing": the server answers
  // 404; mode "abort": the connection drops mid-download).
  for (const mode of ["missing", "abort"]) {
    const L = `interrupted update (${mode})`;
    deploy("r62");
    const ctx = await browser.newContext(); const page = await ctx.newPage(); const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(BASE + "/nutrition-tracker/"); await page.evaluate(async () => (await navigator.serviceWorker.ready).active.scriptURL);
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, v3]);
    await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(500);
    const saved = await page.evaluate((k) => localStorage.getItem(k), KEY);
    deploy("new");
    const victim = path.join(S, "site/nutrition-tracker/assets/habit-photos/habit-f20-hero.jpg");
    let hits = 0;
    if (mode === "missing") fs.rmSync(victim);
    else await ctx.route("**/habit-f20-hero.jpg", (r) => { hits++; return r.abort("connectionreset"); });
    await page.reload({ waitUntil: "load" }); await page.waitForTimeout(5000);
    await page.reload({ waitUntil: "networkidle" }).catch(() => {}); await page.waitForTimeout(1500);
    const st = await page.evaluate(async (NEWC) => { const r = await navigator.serviceWorker.getRegistration(); const keys = (await caches.keys()).sort();
      const v63 = keys.includes(NEWC) ? (await (await caches.open(NEWC)).keys()).length : -1;
      return { active: !!r.active, waiting: !!r.waiting, keys: keys.join(","), v63 }; }, NEWC);
    if (mode === "abort") ok(`${L}: the photo download really was cut off`, hits > 0, `aborted requests: ${hits}`);
    ok(`${L}: ${NEW} is NOT activated, V62 keeps running from its complete cache`, st.active && !st.waiting && st.keys.includes("nutrition-tracker-v62") && st.v63 <= 0, JSON.stringify(st));
    await page.goto(BASE + "/nutrition-tracker/#/habits/w", { waitUntil: "networkidle" }); await page.waitForTimeout(600);
    const v = await page.evaluate(() => ({ svg: document.querySelector(".habit-hero svg.art")?.getAttribute("aria-label"), photos: document.querySelectorAll(".art--photo").length, prob: document.querySelectorAll(".storage-problem").length }));
    ok(`${L}: the app is whole V62 (drawings, no half-new screens)`, v.svg === "Вода" && v.photos === 0 && v.prob === 0, JSON.stringify(v));
    ok(`${L}: user data byte-for-byte intact`, (await page.evaluate((k) => localStorage.getItem(k), KEY)) === saved);
    await ctx.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForTimeout(700);
    const off = await page.evaluate(() => ({ svg: document.querySelector(".habit-hero svg.art")?.getAttribute("aria-label"), tab: document.querySelectorAll(".tab-bar, nav").length }));
    ok(`${L}: offline the installed V62 still works`, off.svg === "Вода" && off.tab > 0, JSON.stringify(off));
    await ctx.setOffline(false);
    // connection back / file available again: the update completes by itself
    if (mode === "missing") fs.copyFileSync(path.join(S, "new/assets/habit-photos/habit-f20-hero.jpg"), victim);
    else await ctx.unroute("**/habit-f20-hero.jpg");
    let loads = 0; page.on("load", () => loads++);
    await page.goto(BASE + "/nutrition-tracker/#/habits/w", { waitUntil: "load" });
    const t0 = Date.now(); while (loads < 2 && Date.now() - t0 < 20000) await page.waitForTimeout(100);
    await page.waitForLoadState("networkidle"); await page.waitForTimeout(800);
    await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(800);
    const fin = await page.evaluate(async (NEWC) => { const keys = (await caches.keys()).sort(); const i = document.querySelector(".habit-hero img.art--photo");
      return { keys: keys.join(","), n: keys.includes(NEWC) ? (await (await caches.open(NEWC)).keys()).length : 0, hero: i && i.complete && i.naturalWidth === 720 ? i.getAttribute("src") : null }; }, NEWC);
    ok(`${L}: once the download works, ${NEW} installs completely (v62 cache removed)`, fin.keys.includes(NEWC) && !fin.keys.includes("nutrition-tracker-v62") && fin.n > 140 && fin.hero === "./assets/habit-photos/habit-f01-hero.jpg", JSON.stringify(fin));
    await ctx.setOffline(true);
    const offPh = await page.evaluate(async () => { const r = await fetch("./assets/habit-photos/habit-f20-hero.jpg").catch(() => null); return r ? r.status : 0; });
    await ctx.setOffline(false);
    ok(`${L}: the photo that failed before is now available offline`, offPh === 200, String(offPh));
    ok(`${L}: data still byte-for-byte intact`, (await page.evaluate((k) => localStorage.getItem(k), KEY)) === saved);
    ok(`${L}: no page errors`, errs.length === 0, errs.join(" | "));
    await ctx.close();
  }
  console.log(res.join("\n"));
  await browser.close();
})().catch((e) => { console.error(e); console.log(res.join("\n")); process.exit(1); });
