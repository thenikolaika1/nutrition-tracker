// V60 — medallions for challenges and achievements.
//
// Every challenge and long-term achievement gets a line icon from the one
// interface icon set (js/icons.js); earned ones sit inside the brand laurel
// wreath (two leafy branches, as in the approved «Утренний сад» mockups).
// Colours come from tokens via css/garden.css.

import { icon } from "./icons.js";
import { laurelMarkup } from "./panorama.js";

const CHALLENGE_ICONS = {
  stable_start: "flag",
  warm_up: "sparkle",
  no_gaps_5: "calendar",
  climb_third: "mountain",
  climb_half: "mountain",
  climb_summit: "star",
  mark_collector: "sparkle",
  all_by_plan: "clock",
  persistence: "target",
  iron_will: "flame",
  perfect_discipline: "shield",
};

const ACHIEVEMENT_ICONS = {
  first_step: "steps",
  streak_7: "flame",
  streak_30: "calendar",
  combo_day: "sun",
  combo_week: "star",
  fifty_marks: "#50",
  hundred_club: "#100",
  streak_100: "flame",
  summit: "flag",
};

export function challengeIconName(id) {
  return CHALLENGE_ICONS[id] || "star";
}

function glyph(name) {
  if (name.startsWith("#")) return `<span class="medal-number">${name.slice(1)}</span>`;
  return icon(name);
}

/**
 * A medallion: an icon on a disc inside the laurel wreath. `earned` colours
 * the wreath and disc; otherwise the wreath is a quiet outline. `size` is
 * "md" (tiles) or "lg" (detail popups).
 */
export function medalBadge(name, { earned = true, size = "md" } = {}) {
  return `<span class="medal-badge medal-badge--${size}${earned ? " is-earned" : ""}" aria-hidden="true"><svg class="medal-laurel" viewBox="0 0 88 88">${laurelMarkup(44, 45, 33)}</svg><span class="medal-disc">${glyph(name)}</span></span>`;
}

export function achievementBadge(id, opts) {
  return medalBadge(ACHIEVEMENT_ICONS[id] || "star", opts);
}

export function challengeBadge(id, opts) {
  return medalBadge(challengeIconName(id), opts);
}

/** The month's challenge ring: done of total. */
export function challengeRing(done, total) {
  const r = 36;
  const c = 2 * Math.PI * r;
  const frac = total ? done / total : 0;
  return `<span class="challenge-ring" aria-hidden="true"><svg viewBox="0 0 86 86"><circle class="challenge-ring-track" cx="43" cy="43" r="${r}"/><circle class="challenge-ring-fill" cx="43" cy="43" r="${r}" stroke-dasharray="${(c * frac).toFixed(1)} ${c.toFixed(1)}"/></svg><span class="challenge-ring-text"><b>${done}</b>/${total}</span></span>`;
}
