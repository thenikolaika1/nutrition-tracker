// V60 — the panoramic mountain of «Утренний сад» / «Ночная вершина».
//
// A wide, layered landscape: sky glow, a far lavender range, the month's
// mountain with a snow cap and a soft shadow side, rounded hills with
// cypress-like trees, a meadow, and the route from the foot to the flag.
// The walked part of the route is exactly `overallProgress` of its length —
// the same number the old illustration showed; only the drawing changed.
//
// Every colour is a CSS token (css/variables.css → --pano-*), applied via
// classes in css/garden.css, so the same markup is a sunny morning in the
// light theme and a starry night (moon, glowing route) in the dark one.
// Morning-only details (clouds, birds, sprigs) and night-only details
// (stars, moon) are both present and switched by the theme's tokens.

const VIEW_W = 390;
const VIEW_H = 300;

const MAIN = [[-10, 262], [60, 246], [120, 226], [170, 204], [205, 176], [232, 140], [256, 108], [278, 80], [296, 58], [306, 50],
  [320, 62], [338, 84], [360, 104], [400, 126]];
const FAR = [[-10, 196], [40, 184], [90, 190], [140, 172], [190, 178], [236, 152], [290, 122], [336, 98], [372, 112], [400, 106]];
const HILLS = [[-10, 236], [40, 222], [96, 232], [150, 214], [206, 226], [262, 208], [318, 220], [400, 206]];
const MEADOW = [[-10, 262], [60, 252], [130, 260], [200, 248], [280, 258], [340, 250], [400, 256]];
const SHADE = [[306, 50], [320, 62], [338, 84], [360, 104], [400, 126], [400, 240], [330, 232], [296, 200], [288, 150], [298, 90]];
const SNOW = [[272, 86], [284, 72], [296, 58], [306, 50], [320, 62], [334, 78], [324, 76], [316, 84], [306, 76], [296, 86], [286, 80], [278, 90]];
const ROUTE = [[34, 268], [70, 262], [112, 256], [150, 250], [186, 238], [176, 220], [204, 204], [230, 186], [222, 164],
  [246, 142], [266, 118], [282, 94], [296, 70], [306, 52]];
// Stage boundaries (progress.js STAGES: Лес 25%, Скалы 55%, Вершина 85%).
const STAGE_MARKS = [0.25, 0.55, 0.85];

const f1 = (n) => (Math.round(n * 10) / 10).toString();

/** Path through the points with every inner corner softened (organic line). */
function rounded(pts, closeTo = null, close = false) {
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += ` Q${f1(px)} ${f1(py)} ${f1((px + nx) / 2)} ${f1((py + ny) / 2)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L${f1(last[0])} ${f1(last[1])}`;
  if (closeTo !== null) d += ` L${f1(last[0])} ${closeTo} L${f1(pts[0][0])} ${closeTo}Z`;
  else if (close) d += "Z";
  return d;
}

const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Splits the route at fraction t of its length: [walked points, rest points]. */
function splitRoute(t) {
  const clamped = Math.max(0, Math.min(1, t));
  let total = 0;
  for (let i = 1; i < ROUTE.length; i++) total += dist(ROUTE[i - 1], ROUTE[i]);
  const goal = clamped * total;
  let acc = 0;
  const walked = [ROUTE[0]];
  for (let i = 1; i < ROUTE.length; i++) {
    const a = ROUTE[i - 1];
    const b = ROUTE[i];
    const d = dist(a, b);
    if (acc + d >= goal) {
      const k = d ? (goal - acc) / d : 0;
      const p = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      walked.push(p);
      return [walked, [p, ...ROUTE.slice(i)]];
    }
    walked.push(b);
    acc += d;
  }
  return [walked, [ROUTE[ROUTE.length - 1]]];
}

function pointAt(t) {
  const [walked] = splitRoute(t);
  return walked[walked.length - 1];
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hillY(x) {
  for (let i = 0; i < HILLS.length - 1; i++) {
    const [ax, ay] = HILLS[i];
    const [bx, by] = HILLS[i + 1];
    if (x >= ax && x <= bx) return ay + ((by - ay) * (x - ax)) / (bx - ax);
  }
  return HILLS[HILLS.length - 1][1];
}

function treesMarkup() {
  const rnd = seeded(11);
  let out = "";
  for (let i = 0; i < 34; i++) {
    const x = -4 + rnd() * 398;
    const y = hillY(x) + 4 + rnd() * 18;
    const rx = 3.2 + rnd() * 2;
    const ry = 8 + rnd() * 5;
    const top = y - 2 * ry;
    out += `<path class="pano-tree pano-tree--${(i % 3) + 1}" d="M${f1(x)} ${f1(top)}C${f1(x + rx * 0.9)} ${f1(top + ry * 0.7)} ${f1(x + rx * 1.05)} ${f1(y - ry * 0.35)} ${f1(x)} ${f1(y)}C${f1(x - rx * 1.05)} ${f1(y - ry * 0.35)} ${f1(x - rx * 0.9)} ${f1(top + ry * 0.7)} ${f1(x)} ${f1(top)}Z"/>`;
  }
  return out;
}

function starsMarkup() {
  const rnd = seeded(5);
  let out = "";
  for (let i = 0; i < 70; i++) {
    const x = rnd() * VIEW_W;
    const y = -60 + rnd() * 180;
    const r = 0.4 + rnd() * 0.9;
    const o = 0.25 + rnd() * 0.65;
    out += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" opacity="${f1(o * 100) / 100}"/>`;
  }
  for (const [x, y] of [[60, 10], [182, 30], [348, 80]]) {
    out += `<path d="M${x} ${y - 5}L${x + 1.2} ${y - 1.2}L${x + 5} ${y}L${x + 1.2} ${y + 1.2}L${x} ${y + 5}L${x - 1.2} ${y + 1.2}L${x - 5} ${y}L${x - 1.2} ${y - 1.2}Z" opacity="0.85"/>`;
  }
  return out;
}

const LEAF = "M0 0C3.5-4.8 10-6.4 16-1.6C10 2.6 3.6 2.4 0 0Z";

/** A botanical branch: a curved stem with alternating leaves. */
export function sprigMarkup(x, y, s, rot, cls, n = 6, length = 64, bend = 14) {
  let leaves = "";
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / (n + 1);
    const px = bend * t ** 1.4;
    const py = -length * t;
    const side = i % 2 ? 1 : -1;
    const ang = -90 + side * 48 + bend * 0.6;
    const sc = 1.15 - t * 0.45;
    leaves += `<path d="${LEAF}" transform="translate(${f1(px)} ${f1(py)}) rotate(${Math.round(ang)}) scale(${sc.toFixed(2)})"/>`;
  }
  leaves += `<path d="${LEAF}" transform="translate(${f1(bend)} ${f1(-length)}) rotate(-80) scale(.8)"/>`;
  const stem = `M0 0C${f1(bend * 0.4)} ${f1(-length * 0.35)} ${f1(bend * 0.9)} ${f1(-length * 0.7)} ${f1(bend)} ${f1(-length)}`;
  return `<g class="${cls}" transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path class="sprig-stem" d="${stem}"/>${leaves}</g>`;
}

/** Laurel wreath (two leafy branches around a circle) — achievements. */
export function laurelMarkup(cx, cy, r, n = 7, size = 0.78) {
  let out = "";
  const rad = (deg) => (deg * Math.PI) / 180;
  for (const side of [-1, 1]) {
    for (let k = 0; k < n; k++) {
      const th = side < 0 ? rad(115 + k * 21) : rad(65 - k * 21);
      const x = cx + r * Math.cos(th);
      const y = cy + r * Math.sin(th);
      const [tx, ty] = side < 0 ? [-Math.sin(th), Math.cos(th)] : [Math.sin(th), -Math.cos(th)];
      const ang = (Math.atan2(ty, tx) * 180) / Math.PI;
      const tilt = k % 2 ? 28 : -28;
      out += `<path d="${LEAF}" transform="translate(${f1(x)} ${f1(y)}) rotate(${Math.round(ang + tilt * side)}) scale(${(size * (1 - k * 0.04)).toFixed(2)})"/>`;
    }
  }
  const a0 = rad(115);
  const a1 = rad(115 + (n - 1) * 21);
  const b0 = rad(65);
  const b1 = rad(65 - (n - 1) * 21);
  const p = (a) => `${f1(cx + r * Math.cos(a))} ${f1(cy + r * Math.sin(a))}`;
  const arc = `<path class="laurel-stem" d="M${p(a0)}A${r} ${r} 0 0 1 ${p(a1)}M${p(b0)}A${r} ${r} 0 0 0 ${p(b1)}"/>`;
  return `<g class="laurel">${arc}${out}</g>`;
}

/** Rough width of the caption pill for a given text (Inter 11px semibold). */
function labelWidth(text) {
  return Math.round(text.length * 6.3 + 22);
}

/**
 * Everything that changes with progress — used both to build the SVG and to
 * patch it in place (mountainView.js) without rebuilding the drawing.
 */
export function panoramaGeometry(progress) {
  const [walked, rest] = splitRoute(progress);
  const me = walked[walked.length - 1];
  return {
    walkedD: rounded(walked),
    restD: progress >= 1 ? "" : rounded(rest),
    x: me[0],
    y: me[1],
    reached: STAGE_MARKS.map((m) => progress >= m - 0.0001),
  };
}

/** Positions the caption pill next to the "you are here" marker. */
function labelTransform(x, y, width) {
  const lx = Math.min(x + 14, VIEW_W - width - 6);
  const ly = Math.max(y - 30, 4);
  return `translate(${f1(lx)} ${f1(ly)})`;
}

/** Applies a new progress value to an already-rendered panorama. */
export function patchPanorama(root, progress, captionText) {
  const svg = root.querySelector(".pano-svg");
  if (!svg) return;
  const g = panoramaGeometry(progress);
  svg.querySelectorAll(".mountain-trail-walked, .pano-walked-under").forEach((el) => el.setAttribute("d", g.walkedD));
  const rest = svg.querySelector(".mountain-trail");
  if (g.restD) {
    rest.setAttribute("d", g.restD);
    rest.style.display = "";
  } else {
    rest.style.display = "none";
  }
  svg.querySelector(".pano-me").setAttribute("transform", `translate(${f1(g.x)} ${f1(g.y)})`);
  svg.querySelectorAll(".pano-stage").forEach((el, i) => el.classList.toggle("is-reached", g.reached[i]));
  const label = svg.querySelector(".pano-label");
  if (label && captionText !== undefined) {
    const w = labelWidth(captionText);
    label.setAttribute("transform", labelTransform(g.x, g.y, w));
    label.querySelector("rect").setAttribute("width", w);
    const text = label.querySelector("text");
    text.setAttribute("x", w / 2);
    text.textContent = captionText;
  }
}

/**
 * The panorama SVG. `captionText` (e.g. "46% · Лес") is shown in a pill by
 * the "you are here" marker; pass `trail: false` for a purely decorative
 * landscape (onboarding).
 */
export function buildPanoramaSvg(progress, { captionText = "", captionId = "", trail = true, idPrefix = "pano" } = {}) {
  const g = panoramaGeometry(progress);
  const id = (s) => `${idPrefix}-${s}`;
  const stages = STAGE_MARKS.map((m, i) => {
    const [x, y] = pointAt(m);
    return `<circle class="pano-stage${g.reached[i] ? " is-reached" : ""}" cx="${f1(x)}" cy="${f1(y)}" r="2.6"/>`;
  }).join("");
  const w = labelWidth(captionText);
  const label = captionText
    ? `<g class="pano-label" transform="${labelTransform(g.x, g.y, w)}"><rect width="${w}" height="22" rx="11"/><text x="${w / 2}" y="15" text-anchor="middle"${captionId ? ` id="${captionId}"` : ""}>${captionText}</text></g>`
    : "";
  const route = trail
    ? `<path class="mountain-trail" d="${g.restD}"${g.restD ? "" : ' style="display:none"'}/>
       <path class="pano-walked-under" d="${g.walkedD}"/>
       <path class="mountain-trail-walked" d="${g.walkedD}"/>
       ${stages}
       <g class="pano-me" transform="translate(${f1(g.x)} ${f1(g.y)})"><circle class="pano-me-halo" r="13"/><circle class="pano-me-dot" r="6.5"/></g>
       ${label}`
    : "";
  return `
<svg class="pano-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
  <defs>
    ${idPrefix === "pano" ? '<filter id="pano-glow-filter" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' : ""}
    <radialGradient id="${id("glow")}" cx=".74" cy=".5" r=".42"><stop class="pano-s-glow" offset="0"/><stop class="pano-s-glow pano-s-clear" offset="1"/></radialGradient>
    <radialGradient id="${id("moon")}"><stop class="pano-s-moon" offset="0"/><stop class="pano-s-moon pano-s-clear" offset="1"/></radialGradient>
    <linearGradient id="${id("far")}" x1="0" y1="0" x2="0" y2="1"><stop class="pano-s-far-top" offset="0"/><stop class="pano-s-far-bottom" offset="1"/></linearGradient>
    <linearGradient id="${id("main")}" x1="0" y1="0" x2="0" y2="1"><stop class="pano-s-top" offset="0"/><stop class="pano-s-lavender" offset=".22"/><stop class="pano-s-pistachio" offset=".55"/><stop class="pano-s-green" offset="1"/></linearGradient>
    <linearGradient id="${id("shade")}" x1="0" y1="0" x2="0" y2="1"><stop class="pano-s-shade" offset="0"/><stop class="pano-s-shade pano-s-clear" offset="1"/></linearGradient>
    <linearGradient id="${id("hill")}" x1="0" y1="0" x2="0" y2="1"><stop class="pano-s-hill-top" offset="0"/><stop class="pano-s-hill-bottom" offset="1"/></linearGradient>
  </defs>
  <rect class="pano-glow" x="0" y="-80" width="${VIEW_W}" height="380" fill="url(#${id("glow")})"/>
  <g class="pano-night"><g class="pano-stars">${starsMarkup()}</g><circle cx="236" cy="8" r="40" fill="url(#${id("moon")})"/><circle class="pano-moon" cx="236" cy="8" r="11"/></g>
  <g class="pano-day">
    <g class="pano-clouds"><ellipse cx="236" cy="34" rx="26" ry="6"/><ellipse cx="250" cy="29" rx="14" ry="8"/><ellipse cx="366" cy="66" rx="20" ry="5"/></g>
    <g class="pano-birds"><path d="M196 70q4-4 8 0q4-4 8 0"/><path d="M216 84q3-3 6 0q3-3 6 0"/></g>
  </g>
  <path d="${rounded(FAR, 300)}" fill="url(#${id("far")})"/>
  <path d="${rounded(MAIN, 300)}" fill="url(#${id("main")})"/>
  <path d="${rounded(SHADE, null, true)}" fill="url(#${id("shade")})"/>
  <path class="pano-snow" d="${rounded(SNOW, null, true)}"/>
  <path d="${rounded(HILLS, 300)}" fill="url(#${id("hill")})"/>
  ${treesMarkup()}
  <path class="pano-meadow" d="${rounded(MEADOW, 300)}"/>
  <line class="pano-pole" x1="306" y1="51" x2="306" y2="31"/>
  <path class="pano-flag" d="M306.8 31.5C312 30 316 34.5 321 33L321 41C316 42.5 312 38 306.8 39.5Z"/>
  ${route}
  <g class="pano-day pano-sprigs">${sprigMarkup(372, 300, 1.15, -18, "sprig", 7, 70, 16)}${sprigMarkup(392, 296, 0.9, -48, "sprig sprig--light", 6, 60, 10)}${sprigMarkup(14, 300, 0.9, 22, "sprig sprig--light", 6, 54, -8)}</g>
  <path class="pano-ground" d="M-10 300 L-10 284 C60 272 120 290 200 280 C270 271 330 286 400 276 L400 300Z"/>
</svg>`;
}

/** Small decorative ridge for inner-screen header bands. */
export function bandRidgeSvg() {
  const a = [[0, 70], [40, 52], [70, 58], [110, 30], [130, 18], [150, 30], [180, 44], [200, 40]];
  const b = [[60, 70], [100, 50], [130, 18], [160, 44], [200, 58]];
  return `<svg class="band-ridge" viewBox="0 0 200 70" aria-hidden="true" focusable="false"><path d="${rounded(a, 70)}"/><path d="${rounded(b, 70)}"/></svg>`;
}

/** Two sprigs for the corner of inner-screen header bands (morning theme). */
export function bandSprigsSvg() {
  return `<svg class="band-sprigs" viewBox="0 0 120 150" aria-hidden="true" focusable="false">${sprigMarkup(96, 150, 1.25, -22, "sprig", 7, 80, 14)}${sprigMarkup(120, 150, 0.9, -50, "sprig sprig--light", 6, 64, 10)}</svg>`;
}

/** Stars for the night band. */
export function bandStarsSvg() {
  const rnd = seeded(4);
  let dots = "";
  for (let i = 0; i < 46; i++) {
    dots += `<circle cx="${f1(rnd() * 390)}" cy="${f1(rnd() * 170)}" r="${f1(0.4 + rnd() * 0.8)}" opacity="${f1((0.2 + rnd() * 0.65) * 100) / 100}"/>`;
  }
  return `<svg class="band-stars" viewBox="0 0 390 200" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">${dots}</svg>`;
}
