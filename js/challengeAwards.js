// V62: the «Испытания» section shows the award pictures (cup, crown, star,
// shield, lightning coin) with their lavender-pistachio V54 backdrop, as
// they looked before the V60 redesign. Same files in both themes — no
// recolouring, no cut-outs.
//
// Each challenge has a list of awards by meaning: its own award first,
// then two fallbacks. For a month's list (in on-screen order) the awards
// are chosen so that two neighbouring cards NEVER show the same picture,
// with as little departure from the challenge's own award as possible
// (see assignAwards). The choice depends only on which challenges the month
// has and their order — no randomness, nothing stored — so it is the same
// after every reload and in both themes. The flame picture is deliberately
// not used: its source file carries a visible watermark.
//
// Files (assets/challenges/, cropped from the V54 PNGs):
//   award-<key>-card.jpg    360×360 — the compact card, 92×92 on screen
//   award-<key>-banner.jpg  ≈16:9   — the challenge sheet banner
import { challengeArt } from "./artwork.js";

export const AWARDS = {
  trophy: "Кубок",
  crown: "Корона",
  star: "Звезда",
  shield: "Щит с галочкой",
  lightning: "Молния",
};

/** Awards by meaning: [own award, first fallback, second fallback]. */
export const CHALLENGE_AWARD_PREFS = {
  stable_start: ["lightning", "star", "shield"], // энергия старта
  warm_up: ["star", "lightning", "shield"], // разгон
  no_gaps_5: ["shield", "star", "lightning"], // надёжность: ни одного пропуска
  all_by_plan: ["shield", "star", "crown"], // всё выполнено, как задумано
  persistence: ["shield", "crown", "star"], // стойкость
  climb_third: ["star", "shield", "lightning"], // первая веха подъёма
  climb_half: ["star", "crown", "shield"], // веха на середине пути
  mark_collector: ["star", "shield", "lightning"], // собранные отметки
  climb_summit: ["crown", "star", "shield"], // вершина покорена
  iron_will: ["crown", "shield", "star"], // высшая выдержка
  perfect_discipline: ["trophy", "crown", "star"], // главный приз — только здесь
};

/** Each challenge's own award (the first entry of its list). */
export const CHALLENGE_AWARD = Object.fromEntries(Object.entries(CHALLENGE_AWARD_PREFS).map(([id, prefs]) => [id, prefs[0]]));

/**
 * Awards for one month's challenges, `ids` in on-screen order.
 * Returns { id: awardKey } (ids without an award list are left out).
 * Rules, in order:
 *   1. neighbours never share an award;
 *   2. as few challenges as possible get a fallback instead of their own award;
 *   3. fallbacks as close to the top of their list as possible;
 *   4. on a remaining tie the harder challenge (later in the list) keeps
 *      its better-fitting award.
 * Exhaustive search over at most 3 choices per card (5 cards a month).
 */
export function assignAwards(ids) {
  const known = ids.filter((id) => CHALLENGE_AWARD_PREFS[id]);
  const n = known.length;
  let best = null;
  const pick = new Array(n);

  // [fallback count, rank sum, ranks from the last card backwards]
  const better = (a, b) => {
    if (!b) return true;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  };

  const walk = (i, prev) => {
    if (i === n) {
      const ranks = pick.slice();
      const score = [ranks.filter((r) => r > 0).length, ranks.reduce((s, r) => s + r, 0), ...ranks.slice().reverse()];
      if (better(score, best && best.score)) best = { score, ranks };
      return;
    }
    const prefs = CHALLENGE_AWARD_PREFS[known[i]];
    for (let r = 0; r < prefs.length; r++) {
      if (prefs[r] === prev) continue;
      pick[i] = r;
      walk(i + 1, prefs[r]);
    }
  };
  walk(0, null);

  const out = {};
  // Unreachable with 3 choices per card and only a neighbour rule, but never
  // leave a card without its award.
  known.forEach((id, i) => { out[id] = CHALLENGE_AWARD_PREFS[id][best ? best.ranks[i] : 0]; });
  return out;
}

export function awardFile(key, kind) {
  return `./assets/challenges/award-${key}-${kind}.jpg`;
}

/** Every award file the app can request (for the service-worker cache). */
export const AWARD_FILES = Object.keys(AWARDS).flatMap((k) => [awardFile(k, "card"), awardFile(k, "banner")]);

/**
 * The picture for challenge `id`: "card" (square) or "banner" (wide).
 * `key` is the award chosen for this month by assignAwards(); without it the
 * challenge's own award is used. A challenge without an award (none today)
 * keeps its drawn V61 scene.
 */
export function challengeAwardHtml(id, kind, key = CHALLENGE_AWARD[id]) {
  if (!key || !AWARDS[key]) return challengeArt(id);
  const [w, h] = kind === "card" ? [360, 360] : [1280, 720];
  return `<img class="challenge-award" src="${awardFile(key, kind)}" width="${w}" height="${h}" alt="" decoding="async" draggable="false" />`;
}
