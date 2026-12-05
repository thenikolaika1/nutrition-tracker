// V61 — the Natalia Guz illustration collection.
//
// Every picture is a small inline SVG on a 240×180 canvas, drawn from the
// same few ingredients so the set reads as one hand: a soft sky with the
// sun (light theme) or the moon (dark theme), layered hills, two-tone
// leaves, smooth tonal shading and a soft contact shadow. No outlines, no
// emoji, no photos. Colours never appear here — every shape carries an
// `a-*` class painted from the `--art-*` tokens in css/variables.css, so
// the dark theme relights the scene (moonlight rims, glowing windows,
// stars) instead of just darkening it.
//
// Gradient ids are made unique per call, so any number of pictures can sit
// on one page (and hidden copies never steal a visible one's gradient).

import { pickHabitIconTopic } from "./logic/habitIconTopics.js";

export const ART_W = 240;
export const ART_H = 180;

let uidCounter = 0;
const uid = () => `art${++uidCounter}`;

const f = (n) => Math.round(n * 10) / 10;

/** A pointed leaf from (x,y) along `angle` (deg), two-tone with a midrib. */
export function leaf(x, y, len, angle, { w = 0.36, tone = "" } = {}) {
  const b = w * len;
  const top = `M0 0 C${f(len * 0.28)} ${f(-b)} ${f(len * 0.74)} ${f(-b * 0.82)} ${f(len)} 0 Z`;
  const bottom = `M0 0 C${f(len * 0.28)} ${f(b)} ${f(len * 0.74)} ${f(b * 0.82)} ${f(len)} 0 Z`;
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(angle)})" class="a-leafset${tone ? " a-leafset--" + tone : ""}"><path class="a-leaf-b" d="${bottom}"/><path class="a-leaf-t" d="${top}"/><path class="a-rib" d="M${f(len * 0.06)} 0 L${f(len * 0.86)} 0"/></g>`;
}

/** A curved stem with alternating leaves. */
export function sprig(x, y, angle, length, { leaves = 6, size = 0.42, bend = 0.12, tone = "" } = {}) {
  const pts = [];
  const rad = (angle * Math.PI) / 180;
  const nx = -Math.sin(rad);
  const ny = Math.cos(rad);
  const at = (t) => {
    const bx = x + Math.cos(rad) * length * t;
    const by = y + Math.sin(rad) * length * t;
    const off = Math.sin(t * Math.PI) * length * bend;
    return [bx + nx * off, by + ny * off];
  };
  const steps = 12;
  for (let i = 0; i <= steps; i++) pts.push(at(i / steps).map(f).join(" "));
  let out = `<path class="a-stem" d="M${pts.join(" L")}"/>`;
  for (let i = 0; i < leaves; i++) {
    const t = 0.22 + (0.72 * i) / Math.max(1, leaves - 1);
    const [lx, ly] = at(t);
    const side = i % 2 ? 1 : -1;
    const l = length * size * (1 - t * 0.35);
    out += leaf(lx, ly, l, angle + side * 46, { tone });
  }
  const [tx, ty] = at(1);
  out += leaf(tx, ty, length * size * 0.6, angle, { tone });
  return `<g class="a-sprig">${out}</g>`;
}

const shadow = (cx, cy, rx, ry = rx * 0.16) => `<ellipse class="a-shadow" cx="${cx}" cy="${cy}" rx="${rx}" ry="${f(ry)}"/>`;

const stars = (list) =>
  `<g class="a-night">${list.map(([x, y, r]) => `<circle class="a-star" cx="${x}" cy="${y}" r="${r}"/>`).join("")}</g>`;
/** A crescent moon cut with a mask (no fake sky-coloured disc on top). */
function crescent(cx, cy, r, cls = "a-sun", dx = 0.42, dy = -0.3, k = 0.86) {
  const id = uid();
  return `<mask id="${id}m" maskUnits="userSpaceOnUse" x="${cx - r - 2}" y="${cy - r - 2}" width="${2 * r + 4}" height="${2 * r + 4}"><circle cx="${cx}" cy="${cy}" r="${r}" class="a-mask-on"/><circle cx="${f(cx + r * dx)}" cy="${f(cy + r * dy)}" r="${f(r * k)}" class="a-mask-off"/></mask><circle class="${cls}" cx="${cx}" cy="${cy}" r="${r}" mask="url(#${id}m)"/>`;
}

const DEFAULT_STARS = [[22, 20, 1.1], [48, 38, 0.8], [76, 14, 1], [104, 30, 0.7], [140, 12, 0.9], [214, 28, 0.8], [230, 58, 1], [16, 62, 0.7], [128, 46, 0.6]];

const cloud = (x, y, s = 1) =>
  `<g class="a-day" transform="translate(${x} ${y}) scale(${s})"><path class="a-cloud" d="M0 10 C0 4 6 1 11 3 C13 -2 22 -3 25 3 C30 1 36 4 35 10 Z"/></g>`;

/**
 * The shared backdrop: sky gradient, sun/moon with its glow, clouds by day
 * and stars by night, then far/middle/near hills. Options switch parts off
 * for close-up compositions.
 */
function scene(body, o = {}) {
  const id = uid();
  const {
    sun = [184, 46],
    sunR = 12,
    far = true,
    mid = true,
    near = true,
    clouds = [[40, 34, 0.9], [150, 22, 0.7]],
    starList = DEFAULT_STARS,
    dusk = false,
    farPath = "M0 112 C26 98 50 94 78 102 C104 110 126 88 158 86 C188 84 212 100 240 94 V180 H0 Z",
    midPath = "M0 128 C40 116 82 120 122 126 C162 132 202 114 240 118 V180 H0 Z",
    nearPath = "M0 146 C60 138 176 140 240 144 V180 H0 Z",
    zoom = 1,
    origin = [120, 152],
    back = "",
    bg = "meadow",
  } = o;
  const ground = TABLES[bg] ? BACKDROPS[bg]() : "";
  const zoomed = zoom === 1 ? body : `<g transform="translate(${origin[0]} ${origin[1]}) scale(${zoom}) translate(${-origin[0]} ${-origin[1]})">${body}</g>`;
  const skyCls = dusk ? "a-st-dusk" : "a-st-sky";
  return `
    <defs>
      <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop class="${skyCls}1" offset="0"/><stop class="${skyCls}2" offset=".62"/><stop class="${skyCls}3" offset="1"/></linearGradient>
      <radialGradient id="${id}g"><stop class="a-st-glow" offset="0"/><stop class="a-st-glow a-st-clear" offset="1"/></radialGradient>
    </defs>
    <rect class="a-sky" width="${ART_W}" height="${ART_H}" fill="url(#${id}s)"/>
    ${sun ? `<circle cx="${sun[0]}" cy="${sun[1]}" r="${sunR * 4}" fill="url(#${id}g)"/>` : ""}
    ${stars(starList)}
    ${sun ? `<circle class="a-sun a-day" cx="${sun[0]}" cy="${sun[1]}" r="${sunR}"/><g class="a-night">${crescent(sun[0], sun[1], sunR)}</g>` : ""}
    ${clouds.map(([x, y, s]) => cloud(x, y, s)).join("")}
    ${far ? `<path class="a-far" d="${farPath}"/>` : ""}
    ${back}
    ${mid ? `<path class="a-mid" d="${midPath}"/>` : ""}
    ${bg === "forest" ? BACKDROPS.forestLine() : ""}
    ${bg === "field" ? BACKDROPS.rows() : ""}
    ${bg === "lake" ? BACKDROPS.lake() : ""}
    ${near && !TABLES[bg] ? `<path class="a-near" d="${nearPath}"/>` : ""}
    ${ground}
    ${zoomed}`;
}

// ---------- Backdrops: the same landscape language, different places ----------
const treeRound = (x, y, s, cls = "a-forest") =>
  `<g transform="translate(${x} ${y}) scale(${s})"><ellipse class="${cls}" cx="0" cy="-9" rx="7" ry="10"/><path class="${cls}-d" d="M0 -19 C5 -16 7 -12 7 -9 C7 -3 4 1 0 1 C3 -4 3 -14 0 -19 Z"/></g>`;
const TABLES = { wood: true, linen: true };
const BACKDROPS = {
  // A row of soft round trees along the middle hills.
  forestLine: () =>
    [[8, 128, 1], [22, 125, 1.25], [38, 127, 0.9], [176, 122, 1.1], [192, 121, 1.35], [210, 123, 1], [226, 120, 1.2]]
      .map(([x, y, s]) => treeRound(x, y, s))
      .join(""),
  // Gently curved crop rows on the middle field.
  rows: () =>
    [0, 1, 2, 3].map((i) => `<path class="a-row" d="M0 ${136 + i * 6} C70 ${128 + i * 6} 170 ${130 + i * 6} 240 ${124 + i * 7}"/>`).join(""),
  // A calm lake between the far and near hills.
  lake: () =>
    `<path class="a-lake" d="M0 128 C60 122 180 122 240 126 V146 C180 140 60 140 0 146 Z"/><path class="a-reflect" d="M150 132 h26 M40 136 h18 M196 138 h14"/>`,
  // An outdoor wooden table in front of the landscape.
  wood: () =>
    `<path class="a-table" d="M0 140 H240 V180 H0 Z"/><path class="a-table-edge" d="M0 140 H240 V143 H0 Z"/>${[0, 1, 2].map((i) => `<path class="a-table-line" d="M0 ${152 + i * 10} C80 ${150 + i * 10} 160 ${154 + i * 10} 240 ${151 + i * 10}"/>`).join("")}`,
  // A linen tablecloth with a quiet stripe.
  linen: () =>
    `<path class="a-linen" d="M0 140 H240 V180 H0 Z"/><path class="a-table-edge" d="M0 140 H240 V143 H0 Z"/><path class="a-linen-stripe" d="M0 170 H240 M0 174 H240"/>`,
};

const tuft = (x, y, s = 1) =>
  `<path class="a-grass" transform="translate(${x} ${y}) scale(${s})" d="M0 0 C1 -6 2 -9 4 -12 C4 -8 4 -4 5 0 C6 -5 8 -8 11 -10 C9 -6 8 -3 8 0 Z"/>`;

const stone = (cx, cy, rx, ry) =>
  `<g class="a-stone-g"><ellipse class="a-stone" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/><path class="a-stone-d" d="M${cx - rx} ${cy} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy} A${rx} ${ry * 0.45} 0 0 1 ${cx - rx} ${cy} Z"/><ellipse class="a-rim" cx="${f(cx - rx * 0.3)}" cy="${f(cy - ry * 0.45)}" rx="${f(rx * 0.35)}" ry="${f(ry * 0.22)}"/></g>`;

/** Mountain with snow and a trail; used by the three climbing challenges. */
const ROUTE = [[66, 140], [86, 132], [80, 120], [100, 110], [94, 98], [110, 86], [104, 74], [116, 60], [113, 50], [120, 38]];
function mountain({ trailTo = 0, flagAt = null, tent = false, peak = [120, 32] }) {
  const [px, py] = peak;
  const body = `M18 150 C48 128 76 82 ${px - 7} ${py + 6} Q${px} ${py - 3} ${px + 7} ${py + 6} C162 80 194 126 224 150 Z`;
  const shade = `M${px} ${py} Q${px + 4} ${py + 1} ${px + 7} ${py + 6} C162 80 194 126 224 150 L134 150 C140 112 128 70 ${px} ${py} Z`;
  const snow = `M${px - 17} ${py + 24} Q${px - 8} ${py + 4} ${px} ${py} Q${px + 9} ${py + 5} ${px + 18} ${py + 24} Q${px + 10} ${py + 18} ${px + 5} ${py + 25} Q${px - 2} ${py + 17} ${px - 8} ${py + 26} Q${px - 12} ${py + 20} ${px - 17} ${py + 24} Z`;
  const pts = ROUTE.map((q) => q.join(","));
  const n = Math.round(trailTo * (pts.length - 1));
  let out = `<path class="a-mount" d="${body}"/><path class="a-mount-d" d="${shade}"/><path class="a-snow" d="${snow}"/>`;
  out += `<polyline class="a-trail" points="${pts.join(" ")}"/>`;
  if (n > 0) out += `<polyline class="a-trail-walked" points="${pts.slice(0, n + 1).join(" ")}"/>`;
  if (flagAt != null) {
    const [fx, fy] = ROUTE[flagAt];
    if (tent) out += `<g transform="translate(${fx + 5} ${fy + 1})"><path class="a-tent" d="M0 0 L10 -13 L20 0 Z"/><path class="a-tent-d" d="M10 -13 L20 0 L12 0 Z"/><path class="a-tent-door" d="M8 0 L10 -6 L12 0 Z"/></g>`;
    out += `<g transform="translate(${fx} ${fy})"><path class="a-pole" d="M0 0 V-18"/><path class="a-flag" d="M0 -18 L12 -14.5 L0 -11 Z"/></g>`;
    out += `<circle class="a-me" cx="${fx}" cy="${fy}" r="2.6"/>`;
  }
  return out;
}
const CLIMB_HILLS = {
  far: false,
  midPath: "M0 140 C40 130 82 134 122 138 C162 142 202 130 240 134 V180 H0 Z",
  nearPath: "M0 154 C60 148 176 150 240 152 V180 H0 Z",
};

// The label is often a user-typed habit name: escape it for the attribute.
const escAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function svg(content, label) {
  const a11y = label ? `role="img" aria-label="${escAttr(label)}"` : `aria-hidden="true"`;
  return `<svg class="art" viewBox="0 0 ${ART_W} ${ART_H}" preserveAspectRatio="xMidYMid slice" ${a11y} focusable="false">${content}</svg>`;
}

// ===================================================================
// Испытания
// ===================================================================
const CHALLENGES = {
  stable_start: () =>
    scene(
      `${shadow(120, 151, 46, 7)}
      <path class="a-earth" d="M74 152 C88 138 152 138 166 152 Z"/>
      <path class="a-earth-d" d="M120 140 C140 140 158 144 166 152 L120 152 Z"/>
      <path class="a-stem" d="M120 146 C119 132 122 122 120 104"/>
      ${leaf(120, 108, 34, -152, { w: 0.42 })}
      ${leaf(120, 104, 38, -28, { w: 0.42 })}
      ${leaf(120, 104, 12, -92, { w: 0.5, tone: "light" })}
      ${tuft(80, 150, 0.8)}${tuft(154, 151, 0.9)}
      ${stone(98, 150, 5, 3)}${stone(146, 151, 4, 2.4)}`,
      { sun: [120, 118], sunR: 16, zoom: 1.32, origin: [120, 156], clouds: [[26, 30, 0.8], [180, 24, 0.7]] }
    ),


  warm_up: () =>
    scene(
      `<path class="a-path" d="M60 180 C86 160 108 150 118 138 C126 128 142 124 156 120 L168 120 C152 126 138 132 132 142 C122 156 110 168 104 180 Z"/>
      ${stone(78, 170, 15, 5.5)}${stone(102, 156, 11, 4.2)}${stone(120, 144, 8.5, 3.3)}${stone(136, 134, 6.5, 2.6)}${stone(150, 126, 5, 2)}${stone(161, 121, 3.6, 1.5)}
      ${sprig(196, 168, -104, 46, { leaves: 6, size: 0.36 })}
      ${sprig(36, 172, -76, 34, { leaves: 5, size: 0.38, tone: "light" })}
      <path class="a-wind" d="M176 70 C190 64 204 68 214 62"/><path class="a-wind" d="M186 84 C198 80 208 84 220 78"/>
      ${leaf(204, 64, 9, -20, { tone: "light" })}${leaf(222, 76, 8, 12)}`,
      { bg: "field", sun: [64, 48], sunR: 11 }
    ),

  no_gaps_5: () => {
    const at = (t) => [24 + t * 192, 96 - Math.sin(t * Math.PI) * 18 + t * 6];
    let leaves = "";
    for (let i = 0; i < 5; i++) {
      const t = 0.14 + i * 0.18;
      const [x, y] = at(t);
      const up = i % 2 === 0;
      leaves += leaf(x, y, 34, up ? -62 : 62, { w: 0.42, tone: i === 4 ? "light" : "" });
    }
    const pts = Array.from({ length: 13 }, (_, i) => at(i / 12).map(f).join(" ")).join(" L");
    return scene(
      `<path class="a-branch" d="M${pts}"/>${leaves}${leaf(...at(1), 16, -10, { tone: "light" })}
      ${[0, 1, 2, 3, 4].map((i) => { const [x, y] = at(0.14 + i * 0.18); return `<circle class="a-bud" cx="${f(x)}" cy="${f(y)}" r="2.4"/>`; }).join("")}`,
      { bg: "forest", sun: [196, 34], clouds: [[24, 26, 0.8], [120, 18, 0.6]] }
    );
  },


  climb_third: () =>
    scene(`${tuft(36, 156, 1)}${sprig(212, 178, -100, 30, { leaves: 4, size: 0.4 })}`, {
      ...CLIMB_HILLS,
      sun: [52, 44],
      back: mountain({ trailTo: 3 / 9, flagAt: 3 }),
    }),

  climb_half: () =>
    scene(`${tuft(200, 157, 1)}${sprig(28, 178, -80, 32, { leaves: 4, size: 0.4 })}`, {
      ...CLIMB_HILLS,
      sun: [196, 46],
      back: mountain({ trailTo: 5 / 9, flagAt: 5, tent: true }),
    }),

  climb_summit: () => {
    const rays = Array.from({ length: 11 }, (_, i) => {
      const a = ((-200 + i * 22) * Math.PI) / 180;
      return `<path class="a-ray" d="M${f(120 + Math.cos(a) * 24)} ${f(30 + Math.sin(a) * 24)} L${f(120 + Math.cos(a) * 40)} ${f(30 + Math.sin(a) * 40)}"/>`;
    }).join("");
    return scene(`${tuft(34, 157, 1)}${tuft(206, 158, 1)}`, {
      ...CLIMB_HILLS,
      sun: [120, 28],
      sunR: 15,
      clouds: [[20, 56, 0.8], [192, 64, 0.7]],
      back: `<g class="a-day">${rays}</g>` + mountain({ trailTo: 1, flagAt: 9 }),
    });
  },

  mark_collector: () =>
    scene(
      `${shadow(120, 156, 62, 7)}
      <g transform="rotate(-5 120 104)">
        <rect class="a-paper-d" x="64" y="52" width="114" height="104" rx="4"/>
        <rect class="a-paper" x="60" y="48" width="114" height="104" rx="4"/>
        <rect class="a-tape" x="78" y="44" width="18" height="8" rx="1"/><rect class="a-tape" x="140" y="44" width="18" height="8" rx="1"/>
        ${sprig(84, 136, -96, 66, { leaves: 7, size: 0.3, bend: 0.05 })}
        <path class="a-stem" d="M118 138 C118 120 119 100 118 74"/>
        ${[78, 84, 90, 96, 102].map((y, i) => `<ellipse class="a-lav" cx="${118 + (i % 2 ? 2.5 : -2.5)}" cy="${y}" rx="3.2" ry="4.4"/>`).join("")}
        ${leaf(150, 134, 30, -70, { w: 0.62, tone: "light" })}
        <path class="a-stem" d="M150 140 L150 132"/>
        <rect class="a-label" x="132" y="140" width="30" height="5" rx="1.5"/>
      </g>`,
      { bg: "wood", zoom: 1.1, origin: [120, 156], sun: [204, 30], sunR: 10, mid: false, clouds: [[16, 22, 0.7]] }
    ),

  all_by_plan: () => {
    const xs = [46, 70, 94, 118, 142, 166, 190];
    return scene(
      `<path class="a-earth" d="M24 156 C40 140 200 138 220 150 L226 160 C200 166 40 168 18 162 Z"/>
      <path class="a-earth-d" d="M18 162 C40 168 200 166 226 160 L220 150 C200 156 40 158 24 156 Z"/>
      ${xs
        .map((x, i) => {
          const h = 10 + i * 2.4;
          const y = 150 - i * 0.6;
          return `<path class="a-stem" d="M${x} ${y} L${x} ${f(y - h)}"/>${leaf(x, y - h, 9 + i, -150, { w: 0.45 })}${leaf(x, y - h, 10 + i, -30, { w: 0.45, tone: i === 6 ? "light" : "" })}`;
        })
        .join("")}
      <g transform="translate(206 150)"><path class="a-wood-d" d="M-1.5 0 V-30 H1.5 V0 Z"/><rect class="a-label-wood" x="-12" y="-34" width="24" height="12" rx="2"/><path class="a-label-mark" d="M-6 -28 L-2 -24.5 L6 -31"/></g>`,
      { bg: "field", sun: [176, 40], nearPath: "M0 140 C60 132 176 134 240 138 V180 H0 Z" }
    );
  },

  persistence: () =>
    scene(
      `<path class="a-rock" d="M84 180 L100 140 C108 118 126 104 146 100 C170 96 190 110 204 126 L240 146 V180 Z"/>
      <path class="a-rock-d" d="M160 180 L170 136 C176 118 192 116 204 126 L240 146 V180 Z"/>
      <path class="a-rock-d" d="M118 128 L130 134 L122 150 Z"/><ellipse class="a-rim" cx="132" cy="108" rx="14" ry="3" transform="rotate(-14 132 108)"/>
      <path class="a-trunk" d="M140 104 C138 86 130 66 116 48 L120 46 C134 62 144 84 145 104 Z"/>
      ${[[112, 40, 40], [120, 56, 52], [130, 74, 62]]
        .map(([x, y, w]) => `<path class="a-pine" d="M${x - w / 2} ${y + 9} L${x - 2} ${y - 12} L${x + w / 2} ${y + 6} C${x + 8} ${y + 2} ${x - 8} ${y + 5} ${x - w / 2} ${y + 9} Z"/><path class="a-pine-d" d="M${x - 2} ${y - 12} L${x + w / 2} ${y + 6} C${x + 8} ${y + 2} ${x + 2} ${y + 3} ${x - 1} ${y + 4} Z"/>`)
        .join("")}
      <path class="a-wind" d="M24 64 C44 56 60 64 80 56"/><path class="a-wind" d="M34 84 C50 78 64 84 82 78"/>
      ${tuft(186, 120, 0.9)}${tuft(104, 140, 0.8)}`,
      { sun: [52, 40], sunR: 11, near: false, midPath: "M0 134 C30 124 60 128 92 134 L92 180 H0 Z", farPath: "M0 116 C26 102 50 98 78 106 C104 114 126 96 158 94 C188 92 212 104 240 98 V180 H0 Z" }
    ),


  iron_will: () =>
    scene(
      `${shadow(120, 154, 40, 6)}
      ${stone(120, 146, 34, 9)}${stone(118, 130, 26, 7.5)}${stone(122, 116, 20, 6.5)}${stone(119, 103, 14, 5.2)}${stone(121, 93, 9, 4)}
      ${sprig(84, 156, -122, 40, { leaves: 5, size: 0.4 })}
      ${sprig(158, 156, -62, 30, { leaves: 4, size: 0.42, tone: "light" })}`,
      { sun: [64, 44], zoom: 1.22, origin: [120, 156], clouds: [[150, 26, 0.8]], farPath: "M0 116 L36 96 L60 106 L96 80 L132 104 L164 86 L204 108 L240 100 V180 H0 Z" }
    ),


  perfect_discipline: () => {
    const id = uid();
    const cx = 120, cy = 90, R = 54;
    const branch = (side) => {
      let out = "";
      const a0 = side < 0 ? 112 : 68;
      const a1 = side < 0 ? 228 : -48;
      const steps = 9;
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const a = ((a0 + ((a1 - a0) * i) / 24) * Math.PI) / 180;
        pts.push(`${f(cx + Math.cos(a) * R)} ${f(cy + Math.sin(a) * R)}`);
      }
      out += `<path class="a-stem a-stem--wreath" d="M${pts.join(" L")}"/>`;
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps;
        const deg = a0 + (a1 - a0) * t;
        const a = (deg * Math.PI) / 180;
        const x = cx + Math.cos(a) * R;
        const y = cy + Math.sin(a) * R;
        const dir = deg + (side < 0 ? 90 : -90);
        const len = 20 - t * 7;
        out += leaf(x, y, len, dir - 40, { w: 0.42, tone: i % 2 ? "light" : "" });
        out += leaf(x, y, len * 0.9, dir + 40, { w: 0.42, tone: i % 2 ? "" : "light" });
      }
      return out;
    };
    return scene(
      `<defs><clipPath id="${id}c"><circle cx="${cx}" cy="${cy}" r="40"/></clipPath></defs>
      <circle class="a-medal-sky" cx="${cx}" cy="${cy}" r="40"/>
      <g clip-path="url(#${id}c)">
        <circle class="a-sun a-day" cx="${cx}" cy="${cy - 12}" r="13"/><g class="a-night">${crescent(cx, cy - 12, 13)}</g>
        <path class="a-mount" d="M74 124 L106 92 L114 98 L126 82 L170 124 Z"/><path class="a-mount-d" d="M126 82 L170 124 L132 124 C134 108 130 94 126 82 Z"/>
        <path class="a-snow" d="M120 90 L126 82 L133 91 L128 89 L125 93 L123 89 Z"/>
        <path class="a-mid" d="M74 116 C96 108 140 108 170 114 V140 H74 Z"/>
      </g>
      ${branch(-1)}${branch(1)}`,
      { sun: null, far: false, mid: false, nearPath: "M0 164 C60 158 176 158 240 162 V180 H0 Z", clouds: [[18, 30, 0.8], [196, 34, 0.7]] }
    );
  },
};

// ===================================================================
// Привычки — one picture per topic of logic/habitIconTopics.js, plus a
// universal one for anything that matches no topic.
// ===================================================================
const glass = (x, y, w, h, fill = 0.62) => {
  const top = y - h;
  const inset = w * 0.12;
  const wl = y - h * fill;
  const insetAt = (yy) => inset * ((y - yy) / h);
  return `<path class="a-glass" d="M${x - w / 2} ${top} L${x + w / 2} ${top} L${f(x + w / 2 - inset)} ${y} L${f(x - w / 2 + inset)} ${y} Z"/>
    <path class="a-water" d="M${f(x - w / 2 + inset - insetAt(wl))} ${f(wl)} L${f(x + w / 2 - inset + insetAt(wl))} ${f(wl)} L${f(x + w / 2 - inset)} ${y} L${f(x - w / 2 + inset)} ${y} Z"/>
    <ellipse class="a-water-top" cx="${x}" cy="${f(wl)}" rx="${f(w / 2 - inset + insetAt(wl))}" ry="2.2"/>
    <path class="a-glass-hl" d="M${f(x - w / 2 + 5)} ${top + 6} L${f(x - w / 2 + inset + 4)} ${y - 6}"/>
    <ellipse class="a-glass-rim" cx="${x}" cy="${top}" rx="${w / 2}" ry="3"/>`;
};

const book = (x, y, w, h, cls) =>
  `<rect class="a-${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/><rect class="a-pages" x="${x + 3}" y="${y + 2}" width="${w - 3}" height="${h - 4}" rx="1"/><rect class="a-${cls}" x="${x}" y="${y}" width="${w}" height="${f(h * 0.32)}" rx="2"/><path class="a-${cls}-d" d="M${x} ${y + h - 3} h${w} v1.5 a2 2 0 0 1 -2 2 h${-w + 4} a2 2 0 0 1 -2 -2 Z"/>`;

const HABITS = {
  water: () =>
    scene(
      `${shadow(120, 150, 30, 5)}
      ${glass(120, 150, 46, 74, 0.66)}
      ${sprig(118, 100, -70, 44, { leaves: 5, size: 0.34 })}
      <g transform="translate(140 76) rotate(18)"><circle class="a-citrus-peel" r="13"/><circle class="a-citrus" r="11"/>${[0, 60, 120, 180, 240, 300].map((a) => `<path class="a-citrus-seg" transform="rotate(${a})" d="M0 0 L0 -9.5"/>`).join("")}</g>
      <path class="a-drop" d="M64 102 C60 108 60 112 64 113 C68 112 68 108 64 102 Z"/><path class="a-drop" d="M176 116 C173 120 173 123 176 124 C179 123 179 120 176 116 Z"/>`,
      { bg: "linen", sun: [64, 40], near: false, zoom: 1.22, origin: [120, 152] }
    ),

  sleep: () =>
    scene(
      `<path class="a-lake" d="M0 140 C60 134 180 134 240 140 V180 H0 Z"/>
      <path class="a-reflect" d="M168 148 h22 M172 154 h14 M176 160 h8"/>
      ${crescent(178, 54, 22, "a-moon-big", 0.55, -0.36, 0.86)}
      ${stars([[40, 30, 1.4], [70, 54, 1], [98, 22, 1.2], [128, 44, 0.9], [216, 96, 1], [24, 80, 0.8], [150, 18, 0.8]]).replace('class="a-night"', 'class="a-always"')}
      <path class="a-pine-far" d="M18 140 L26 112 L34 140 Z M30 140 L40 104 L50 140 Z M206 140 L214 118 L222 140 Z"/>`,
      { sun: null, dusk: true, clouds: [], starList: [], nearPath: "M0 140 C60 134 180 134 240 140 V140 H0 Z", midPath: "M0 132 C40 122 82 126 122 130 C162 134 202 120 240 124 V140 H0 Z" }
    ),

  meditation: () =>
    scene(
      `<path class="a-lake" d="M0 132 C60 126 180 126 240 132 V180 H0 Z"/>
      ${[64, 46, 30].map((rx, i) => `<ellipse class="a-ripple" cx="120" cy="${150}" rx="${rx}" ry="${f(rx * 0.2)}" opacity="${0.5 + i * 0.2}"/>`).join("")}
      <ellipse class="a-pad" cx="84" cy="156" rx="16" ry="4.5"/><ellipse class="a-pad" cx="162" cy="160" rx="13" ry="3.8"/>
      <g transform="translate(120 146)">
        <path class="a-petal-d" d="M0 0 C-22 -2 -30 -12 -30 -14 C-18 -14 -8 -8 0 0 Z M0 0 C22 -2 30 -12 30 -14 C18 -14 8 -8 0 0 Z"/>
        <path class="a-petal" d="M0 0 C-16 -6 -20 -22 -18 -30 C-8 -24 -2 -12 0 0 Z M0 0 C16 -6 20 -22 18 -30 C8 -24 2 -12 0 0 Z"/>
        <path class="a-petal-l" d="M0 0 C-8 -10 -8 -28 0 -40 C8 -28 8 -10 0 0 Z"/>
      </g>`,
      { zoom: 1.4, origin: [120, 150], sun: [120, 70], sunR: 14, mid: true, near: false, clouds: [[24, 30, 0.8], [186, 26, 0.7]], midPath: "M0 126 C40 116 82 118 122 122 C162 126 202 112 240 118 V132 H0 Z" }
    ),

  vitamins: () =>
    scene(
      `${shadow(120, 150, 58, 7)}
      <g transform="translate(96 132)"><circle class="a-citrus-peel" r="22"/><circle class="a-citrus" r="19"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path class="a-citrus-seg" transform="rotate(${a})" d="M0 0 L0 -17"/>`).join("")}<circle class="a-citrus-core" r="3"/></g>
      ${[[140, 138, 7], [154, 142, 6], [146, 128, 6.5], [160, 131, 5]].map(([x, y, r]) => `<circle class="a-berry" cx="${x}" cy="${y}" r="${r}"/><circle class="a-berry-hl" cx="${x - r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.28}"/>`).join("")}
      ${leaf(150, 124, 30, -50, { w: 0.42 })}${leaf(150, 124, 24, -112, { w: 0.42, tone: "light" })}`,
      { bg: "wood", zoom: 1.3, origin: [124, 152], sun: [190, 40], nearPath: "M0 142 C60 136 176 136 240 140 V180 H0 Z" }
    ),

  reading: () =>
    scene(
      `${shadow(120, 150, 70, 8)}
      <path class="a-cover" d="M44 146 L120 152 L196 146 L196 150 L120 157 L44 150 Z"/>
      <path class="a-page" d="M48 144 C66 128 98 124 120 132 L120 150 C98 142 66 144 48 150 Z"/>
      <path class="a-page-d" d="M192 144 C174 128 142 124 120 132 L120 150 C142 142 174 144 192 150 Z"/>
      ${[0, 1, 2, 3].map((i) => `<path class="a-text" d="M${60 + i * 2} ${f(138 - i * 3.2)} C${78} ${f(132 - i * 3)} ${96} ${f(130 - i * 2.6)} ${114} ${f(134 - i * 2.4)}"/><path class="a-text" d="M${126} ${f(134 - i * 2.4)} C${144} ${f(130 - i * 2.6)} ${162} ${f(132 - i * 3)} ${f(180 - i * 2)} ${f(138 - i * 3.2)}"/>`).join("")}
      <path class="a-spine" d="M120 132 L120 151"/>
      ${sprig(128, 148, -58, 54, { leaves: 6, size: 0.34 })}`,
      { bg: "wood", zoom: 1.3, origin: [120, 152], sun: [62, 44], nearPath: "M0 140 C60 134 176 134 240 138 V180 H0 Z" }
    ),

  learning: () =>
    scene(
      `${shadow(118, 152, 52, 6)}
      ${book(76, 136, 84, 15, "cover-g")}${book(82, 121, 74, 15, "cover-l")}${book(78, 106, 80, 15, "cover-b")}
      <path class="a-stem" d="M120 106 C120 96 122 88 120 78"/>
      ${leaf(120, 82, 22, -150, { w: 0.44 })}${leaf(120, 78, 26, -32, { w: 0.44, tone: "light" })}
      <g transform="translate(172 150) rotate(-62)"><rect class="a-pencil" x="0" y="-3.5" width="46" height="7" rx="1"/><path class="a-pencil-tip" d="M46 -3.5 L56 0 L46 3.5 Z"/><path class="a-ink-dot" d="M53 -1 L56 0 L53 1 Z"/><rect class="a-pencil-end" x="-6" y="-3.5" width="7" height="7" rx="1.5"/></g>`,
      { bg: "wood", sun: [56, 40], zoom: 1.16, origin: [120, 154] }
    ),

  strength: () =>
    scene(
      `${shadow(120, 153, 40, 7)}
      <path class="a-kb-handle" d="M101 92 C99 66 141 66 139 92"/>
      <path class="a-kb" d="M120 84 C146 84 158 104 156 124 C154 144 140 153 120 153 C100 153 86 144 84 124 C82 104 94 84 120 84 Z"/>
      <path class="a-kb-d" d="M120 84 C146 84 158 104 156 124 C154 144 140 153 120 153 C134 141 141 126 139 110 C137 96 131 88 120 84 Z"/>
      <path class="a-kb-band" d="M86 116 C100 122 140 122 154 116 L155 124 C140 130 100 130 85 124 Z"/>
      <ellipse class="a-rim" cx="102" cy="104" rx="6" ry="11" transform="rotate(22 102 104)"/>
      ${sprig(176, 158, -96, 44, { leaves: 6, size: 0.36 })}${sprig(62, 158, -84, 30, { leaves: 4, size: 0.4, tone: "light" })}`,
      { sun: [60, 40], zoom: 1.2, origin: [120, 156], farPath: "M0 116 L36 96 L60 106 L96 80 L132 104 L164 86 L204 108 L240 100 V180 H0 Z" }
    ),


  walking: () =>
    scene(
      `<path class="a-path" d="M70 180 C96 162 128 150 122 138 C118 130 132 124 150 120 L158 120 C146 126 138 132 142 140 C148 154 132 168 128 180 Z"/>
      ${[[44, 130, 1], [190, 128, 1.1], [214, 134, 0.8], [26, 138, 0.8]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="a-trunk" d="M-1.2 0 V-12 H1.2 V0 Z"/><ellipse class="a-tree" cx="0" cy="-20" rx="9" ry="12"/><path class="a-tree-d" d="M0 -32 C6 -28 9 -24 9 -20 C9 -12 4 -8 0 -8 C4 -14 4 -26 0 -32 Z"/></g>`).join("")}
      ${tuft(96, 170, 1)}${tuft(150, 166, 0.9)}${tuft(176, 174, 1.1)}`,
      { bg: "forest", sun: [154, 66], sunR: 11 }
    ),

  sport: () =>
    scene(
      `${shadow(122, 151, 58, 6)}
      <path class="a-wind" d="M22 108 h30 M14 120 h36 M26 132 h22"/>
      <g transform="translate(62 84)">
        <path class="a-sole" d="M2 56 C0 50 4 48 10 48 L108 50 C118 50 124 54 122 60 C120 64 114 64 106 64 L12 64 C6 64 2 62 2 56 Z"/>
        <path class="a-tread" d="M14 64 h90"/>
        <path class="a-shoe" d="M8 50 C6 32 10 14 22 6 C30 4 36 8 40 14 C48 22 60 26 70 28 C86 32 104 38 114 44 C120 48 120 52 114 52 L10 52 Z"/>
        <path class="a-shoe-d" d="M70 28 C86 32 104 38 114 44 C120 48 120 52 114 52 L78 52 C82 44 80 34 70 28 Z"/>
        <path class="a-shoe-heel" d="M8 50 C6 34 10 18 20 8 C24 22 24 38 30 50 Z"/>
        <path class="a-collar" d="M22 6 C30 4 36 8 40 14"/>
        ${[0, 1, 2, 3].map((i) => `<path class="a-lace" d="M${43 + i * 7} ${15 + i * 3.2} l-3 7"/>`).join("")}
        <path class="a-stripe" d="M38 44 C52 34 74 34 92 44"/>
      </g>
      ${sprig(200, 158, -110, 30, { leaves: 4, size: 0.4 })}`,
      { bg: "field", sun: [196, 40], zoom: 1.08, origin: [120, 152] }
    ),


  nutrition: () =>
    scene(
      `${shadow(120, 156, 64, 7)}
      ${leaf(80, 116, 34, -150, { w: 0.42 })}${leaf(96, 110, 36, -116, { w: 0.42, tone: "light" })}${leaf(150, 110, 34, -62, { w: 0.42 })}${leaf(160, 116, 32, -24, { w: 0.42, tone: "light" })}
      <g transform="translate(140 112) rotate(-24)"><ellipse class="a-avo-skin" rx="13" ry="18"/><ellipse class="a-avo" rx="10.5" ry="15.5"/><circle class="a-avo-pit" cy="3" r="6"/></g>
      ${[[98, 112, 5], [108, 106, 4.5], [104, 116, 4]].map(([x, y, r]) => `<circle class="a-berry" cx="${x}" cy="${y}" r="${r}"/><circle class="a-berry-hl" cx="${x - r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.28}"/>`).join("")}
      <g transform="translate(122 108) rotate(30)"><path class="a-citrus-peel" d="M-12 0 A12 12 0 0 1 12 0 Z"/><path class="a-citrus" d="M-10 0 A10 10 0 0 1 10 0 Z"/></g>
      <path class="a-bowl" d="M58 118 L182 118 C180 144 156 158 120 158 C84 158 60 144 58 118 Z"/>
      <path class="a-bowl-d" d="M120 118 L182 118 C180 144 156 158 120 158 C146 150 160 136 162 118 Z"/>
      <ellipse class="a-bowl-rim" cx="120" cy="118" rx="62" ry="5"/>`,
      { bg: "linen", zoom: 1.14, origin: [120, 158], sun: [56, 36], nearPath: "M0 144 C60 138 176 138 240 142 V180 H0 Z" }
    ),

  cleaning: () =>
    scene(
      `${shadow(118, 152, 34, 6)}
      <path class="a-glass" d="M92 76 h52 v4 c4 2 6 6 6 10 v54 c0 5 -4 8 -9 8 h-46 c-5 0 -9 -3 -9 -8 v-54 c0 -4 2 -8 6 -10 Z"/>
      <path class="a-water" d="M86 118 h64 v26 c0 5 -4 8 -9 8 h-46 c-5 0 -9 -3 -9 -8 Z"/>
      <path class="a-glass-hl" d="M94 92 V140"/>
      ${[[106, 106, 4], [128, 98, 3], [116, 88, 2.4], [136, 110, 2.2], [102, 124, 3]].map(([x, y, r]) => `<circle class="a-bubble" cx="${x}" cy="${y}" r="${r}"/>`).join("")}
      <path class="a-stem" d="M122 116 C122 96 128 76 136 56"/><path class="a-stem" d="M114 116 C112 96 106 80 98 62"/>
      ${[0, 1, 2, 3, 4].map((i) => `<ellipse class="a-lav" cx="${f(134 - i * 1.6 + (i % 2 ? 2 : -2))}" cy="${60 + i * 6}" rx="2.6" ry="3.6"/>`).join("")}
      ${[0, 1, 2, 3].map((i) => `<ellipse class="a-lav" cx="${f(100 + i * 1.4 + (i % 2 ? 2 : -2))}" cy="${66 + i * 6}" rx="2.4" ry="3.4"/>`).join("")}
      <ellipse class="a-glass-rim" cx="118" cy="76" rx="26" ry="2.6"/>
      ${sprig(176, 154, -98, 30, { leaves: 4, size: 0.4 })}`,
      { sun: [190, 38], zoom: 1.14, origin: [120, 154] }
    ),

  home: () =>
    scene(
      `${shadow(118, 150, 52, 6)}
      <path class="a-wall" d="M82 150 V104 L118 76 L154 104 V150 Z"/>
      <path class="a-wall-d" d="M118 76 L154 104 V150 H138 V108 Z"/>
      <path class="a-roof" d="M74 108 L118 70 L162 108 L156 110 L118 78 L80 110 Z"/>
      <rect class="a-chimney" x="138" y="76" width="8" height="16"/>
      <path class="a-smoke" d="M142 72 C136 64 148 60 142 52 C138 46 146 42 144 36"/>
      <rect class="a-window" x="94" y="112" width="16" height="14" rx="2"/><path class="a-frame" d="M102 112 V126 M94 119 H110"/>
      <path class="a-door" d="M124 150 V124 C124 118 136 118 136 124 V150 Z"/>
      <ellipse class="a-glow-win a-night" cx="102" cy="119" rx="16" ry="14"/>
      ${[[60, 132, 1.1], [184, 134, 1]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="a-trunk" d="M-1.2 0 V-12 H1.2 V0 Z"/><ellipse class="a-tree" cx="0" cy="-20" rx="9" ry="12"/><path class="a-tree-d" d="M0 -32 C6 -28 9 -24 9 -20 C9 -12 4 -8 0 -8 C4 -14 4 -26 0 -32 Z"/></g>`).join("")}
      <path class="a-fence" d="M40 150 h50 M146 150 h54 M44 142 v10 M54 142 v10 M64 142 v10 M74 142 v10 M84 142 v10 M152 142 v10 M162 142 v10 M172 142 v10 M182 142 v10 M192 142 v10 M40 146 h50 M146 146 h54"/>`,
      { bg: "forest", sun: [196, 36], zoom: 1.08, origin: [120, 152] }
    ),

  finance: () =>
    scene(
      `${shadow(120, 152, 34, 6)}
      <path class="a-glass" d="M94 82 h52 v6 c6 4 8 10 8 16 v40 c0 5 -4 8 -9 8 h-50 c-5 0 -9 -3 -9 -8 v-40 c0 -6 2 -12 8 -16 Z"/>
      ${[[106, 144], [122, 144], [138, 144], [114, 136], [130, 136], [146, 138], [100, 136], [122, 128], [138, 128], [108, 128]].map(([x, y]) => `<ellipse class="a-coin" cx="${x}" cy="${y}" rx="8" ry="3.4"/><ellipse class="a-coin-top" cx="${x}" cy="${y - 1}" rx="6.4" ry="2.4"/>`).join("")}
      <path class="a-glass-hl" d="M96 100 V140"/>
      <rect class="a-lid" x="90" y="76" width="60" height="8" rx="3"/>
      <path class="a-stem" d="M120 76 C120 66 118 58 120 48"/>
      ${leaf(120, 54, 26, -150, { w: 0.44 })}${leaf(120, 48, 30, -30, { w: 0.44, tone: "light" })}
      <g transform="translate(176 146)"><ellipse class="a-coin" rx="9" ry="3.8"/><ellipse class="a-coin-top" cy="-1" rx="7" ry="2.6"/></g>`,
      { bg: "wood", sun: [58, 40], zoom: 1.14, origin: [120, 154] }
    ),

  mail: () =>
    scene(
      `${shadow(120, 150, 62, 6)}
      <g transform="rotate(-6 120 118)">
        <rect class="a-env" x="66" y="84" width="108" height="66" rx="4"/>
        <path class="a-env-d" d="M66 150 L120 112 L174 150 Z"/>
        <path class="a-env-flap" d="M66 86 L120 124 L174 86 Z"/>
        ${sprig(144, 96, -150, 50, { leaves: 5, size: 0.34, bend: 0.06 })}
        <circle class="a-seal" cx="120" cy="122" r="9"/><circle class="a-seal-d" cx="120" cy="122" r="5.5"/>
        ${leaf(116, 122, 8, -40, { tone: "light" })}
      </g>`,
      { bg: "lake", sun: [192, 36], zoom: 1.12, origin: [120, 152] }
    ),

  phone: () =>
    scene(
      `${shadow(120, 154, 30, 5)}
      <rect class="a-device" x="98" y="62" width="44" height="90" rx="8"/>
      <rect class="a-screen" x="102" y="68" width="36" height="76" rx="5"/>
      ${leaf(120, 118, 26, -90, { w: 0.44, tone: "light" })}
      <path class="a-stem" d="M120 128 L120 116"/>
      <rect class="a-device-d" x="114" y="146" width="12" height="2.4" rx="1.2"/>
      ${[16, 26, 36].map((r) => `<path class="a-signal" d="M${f(142 + r * 0.5)} ${f(70 - r * 0.86)} A${r} ${r} 0 0 1 ${f(142 + r)} ${70}"/>`).join("")}
      ${sprig(70, 156, -76, 34, { leaves: 5, size: 0.38 })}`,
      { bg: "lake", sun: [56, 38], zoom: 1.12, origin: [120, 156] }
    ),

  relationships: () =>
    scene(
      `${shadow(120, 153, 66, 6)}
      ${[[92, 0], [148, 1]].map(([x, i]) => `<g transform="translate(${x} 152)"><path class="a-handle a-handle--${i ? "l" : "w"}" d="M${i ? -20 : 20} -28 C${i ? -34 : 34} -28 ${i ? -34 : 34} -10 ${i ? -16 : 16} -10"/><path class="a-cup${i ? "-l" : ""}" d="M-22 -34 H22 C22 -12 14 0 0 0 C-14 0 -22 -12 -22 -34 Z"/><path class="a-cup${i ? "-l" : ""}-d" d="M6 -34 H22 C22 -12 14 0 0 0 C10 -6 8 -20 6 -34 Z"/><ellipse class="a-tea" cx="0" cy="-34" rx="20.5" ry="3.4"/><ellipse class="a-glass-rim" cx="0" cy="-34" rx="22" ry="4"/></g>`).join("")}
      <path class="a-steam" d="M94 110 C86 100 102 94 94 84 C90 76 102 70 110 74"/>
      <path class="a-steam" d="M146 110 C154 100 138 94 146 84 C150 76 138 70 130 74"/>
      ${leaf(120, 76, 15, -128, { w: 0.48, tone: "light" })}${leaf(120, 76, 15, -52, { w: 0.48 })}`,
      { bg: "linen", sun: [56, 38], zoom: 1.22, origin: [120, 156] }
    ),


  productivity: () =>
    scene(
      `${shadow(118, 154, 58, 6)}
      <g transform="rotate(-4 118 110)">
        <rect class="a-paper-d" x="78" y="62" width="84" height="94" rx="5"/>
        <rect class="a-paper" x="74" y="58" width="84" height="94" rx="5"/>
        ${[0, 1, 2, 3, 4, 5].map((i) => `<circle class="a-ring" cx="${84 + i * 13}" cy="58" r="3"/>`).join("")}
        ${[0, 1, 2].map((i) => `<rect class="a-box${i < 2 ? " is-done" : ""}" x="84" y="${76 + i * 22}" width="12" height="12" rx="3"/>${i < 2 ? `<path class="a-tick" d="M87 ${83 + i * 22} l3 3 l6 -7"/>` : ""}<path class="a-text" d="M104 ${82 + i * 22} h${i === 1 ? 32 : 42}"/>`).join("")}
      </g>
      <g transform="translate(186 150) rotate(-70)"><rect class="a-pencil" x="0" y="-3.5" width="50" height="7" rx="1"/><path class="a-pencil-tip" d="M50 -3.5 L60 0 L50 3.5 Z"/><path class="a-ink-dot" d="M57 -1 L60 0 L57 1 Z"/><rect class="a-pencil-end" x="-6" y="-3.5" width="7" height="7" rx="1.5"/></g>
      ${sprig(60, 156, -70, 36, { leaves: 5, size: 0.38 })}`,
      { bg: "wood", sun: [52, 34], sunR: 10, zoom: 1.1, origin: [120, 156] }
    ),

  health: () =>
    scene(
      `${shadow(120, 152, 36, 6)}
      <path class="a-apple" d="M120 84 C134 74 160 80 160 110 C160 136 142 152 128 152 C124 152 122 150 120 150 C118 150 116 152 112 152 C98 152 80 136 80 110 C80 80 106 74 120 84 Z"/>
      <path class="a-apple-d" d="M120 84 C134 74 160 80 160 110 C160 136 142 152 128 152 C138 140 146 124 144 106 C142 92 132 84 120 84 Z"/>
      <ellipse class="a-rim" cx="96" cy="104" rx="6" ry="11" transform="rotate(18 96 104)"/>
      <path class="a-trunk" d="M120 86 C120 78 122 72 126 66 L128 68 C124 74 123 80 123 86 Z"/>
      ${leaf(126, 70, 26, -28, { w: 0.46, tone: "light" })}
      ${sprig(54, 158, -78, 30, { leaves: 4, size: 0.4 })}${sprig(188, 158, -102, 26, { leaves: 4, size: 0.4 })}`,
      { bg: "forest", sun: [192, 36], zoom: 1.14, origin: [120, 154] }
    ),

  checkup: () => {
    const tube = (x, cls, level) =>
      `<rect class="a-tube" x="${x - 5}" y="92" width="10" height="50" rx="5"/><path class="a-${cls}" d="M${x - 4} ${level} H${x + 4} V137 a4 4 0 0 1 -8 0 Z"/><rect class="a-tube-cap a-${cls}-cap" x="${x - 6}" y="88" width="12" height="7" rx="2"/><path class="a-glass-hl" d="M${x - 2} 100 V${level - 3}"/>`;
    return scene(
      `${shadow(118, 154, 70, 6)}
      <g transform="rotate(-5 96 112)">
        <rect class="a-board" x="62" y="66" width="70" height="88" rx="6"/>
        <rect class="a-paper" x="67" y="76" width="60" height="73" rx="3"/>
        <rect class="a-clip" x="84" y="61" width="26" height="11" rx="3"/>
        <path class="a-pulse" d="M72 104 H86 L91 92 L97 116 L102 100 L106 104 H122"/>
        <path class="a-text" d="M74 124 h38 M74 132 h28 M74 140 h34"/>
      </g>
      ${tube(146, "liquid-b", 112)}${tube(160, "liquid-l", 104)}${tube(174, "liquid-g", 116)}
      <rect class="a-rack" x="136" y="126" width="48" height="8" rx="2"/><rect class="a-rack" x="138" y="146" width="44" height="6" rx="2"/>
      <path class="a-rack-d" d="M140 134 V146 M180 134 V146"/>
      ${sprig(200, 158, -104, 34, { leaves: 5, size: 0.38 })}`,
      { bg: "linen", sun: [56, 38], zoom: 1.1, origin: [120, 156] }
    );
  },

  universal: () =>
    scene(
      `${shadow(120, 152, 32, 5.5)}
      <path class="a-pot" d="M98 120 H142 L136 152 H104 Z"/><path class="a-pot-d" d="M124 120 H142 L136 152 H124 Z"/><rect class="a-pot-rim" x="94" y="114" width="52" height="9" rx="3"/>
      <path class="a-stem" d="M120 114 C119 100 122 90 120 72"/>
      ${leaf(120, 104, 28, -150, { w: 0.44 })}${leaf(120, 94, 30, -30, { w: 0.44 })}${leaf(120, 76, 30, -132, { w: 0.44, tone: "light" })}${leaf(120, 72, 24, -56, { w: 0.44, tone: "light" })}`,
      { sun: [176, 46], farPath: "M0 116 L40 96 L66 106 L104 74 L140 102 L170 88 L208 108 L240 100 V180 H0 Z" }
    ),
};

// Medical tests and check-ups get their own picture. Resolved here, before
// the general topics, so the compact «Мои привычки» list (which uses
// logic/habitIconTopics.js for its line icons) stays exactly as it is.
const CHECKUP_KEYWORDS = [
  "анализ", "диагност", "обследов", "чекап", "чек-ап", "осмотр", "скрининг",
  "врач", "доктор", "терапевт", "узи", "мрт", "флюорограф", "крови", "кровь",
  "давлени", "глюкоз", "холестерин", "гемоглобин", "кардиограм", "экг",
];

/** Which picture of the collection suits a habit name (null → universal). */
export function artTopicForName(name) {
  if (!name) return null;
  // Checkup keywords match from the START of a word only: "осмотр" must not
  // fire inside "просмотр", "узи" inside "грузим", etc.
  const words = name.toLowerCase().split(/[^a-zа-яё0-9-]+/);
  if (words.some((w) => CHECKUP_KEYWORDS.some((k) => w.startsWith(k)))) return "checkup";
  return pickHabitIconTopic(name);
}

/** Every habit picture id except the universal one. */
export const HABIT_ART_IDS = Object.keys(HABITS).filter((k) => k !== "universal");
export const CHALLENGE_ART_IDS = Object.keys(CHALLENGES);

export function challengeArt(id, label = "") {
  const build = CHALLENGES[id];
  return build ? svg(build(), label) : habitArt(null, label);
}

export function habitArt(topicId, label = "") {
  const build = HABITS[topicId] || HABITS.universal;
  return svg(build(), label);
}
