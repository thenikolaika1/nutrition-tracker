// V62: the «Испытания» section shows the award pictures (cup, crown, star,
// shield, lightning coin) with their lavender-pistachio V54 backdrop, as
// they looked before the V60 redesign. Same files in both themes — no
// recolouring, no cut-outs.
//
// Each challenge has one FIXED award chosen by meaning (the old monthly
// rotation, getMedalForChallenge() in logic/challenges.js, is no longer used
// for display). The flame picture is deliberately not used: its source file
// carries a visible watermark.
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

export const CHALLENGE_AWARD = {
  stable_start: "lightning", // энергия старта
  warm_up: "lightning", // разгон, скорость
  no_gaps_5: "shield", // надёжность: ни одного пропуска
  all_by_plan: "shield", // всё выполнено, как задумано
  persistence: "shield", // стойкость
  climb_third: "star", // первая веха подъёма
  climb_half: "star", // веха на середине пути
  mark_collector: "star", // собранные отметки
  climb_summit: "crown", // вершина покорена
  iron_will: "crown", // высшая выдержка
  perfect_discipline: "trophy", // главный приз за самое трудное испытание
};

export function awardFile(key, kind) {
  return `./assets/challenges/award-${key}-${kind}.jpg`;
}

/** Every award file the app can request (for the service-worker cache). */
export const AWARD_FILES = Object.keys(AWARDS).flatMap((k) => [awardFile(k, "card"), awardFile(k, "banner")]);

/**
 * The picture for challenge `id`: "card" (square) or "banner" (wide).
 * A challenge without an award (none today) keeps its drawn V61 scene.
 */
export function challengeAwardHtml(id, kind) {
  const key = CHALLENGE_AWARD[id];
  if (!key) return challengeArt(id);
  const [w, h] = kind === "card" ? [360, 360] : [1280, 720];
  return `<img class="challenge-award" src="${awardFile(key, kind)}" width="${w}" height="${h}" alt="" decoding="async" draggable="false" />`;
}
