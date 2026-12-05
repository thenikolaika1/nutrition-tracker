// V60 — the brand lockup of Natalia Guz, shown at the top of every screen.
//
// The logo mark is the nutritionist's own logo (assets/brand/logo-mark.png,
// cut from the original file without recolouring) on a white plaque, next to
// the name in Cormorant Garamond and the role in small capitals. The header
// band behind it (a morning sky with a ridge and sprigs, or a starry night)
// is purely decorative and is hidden on «Прогресс», whose own sky and
// panorama take its place.

import { bandRidgeSvg, bandSprigsSvg, bandStarsSvg } from "../panorama.js";

export function brandShellHtml() {
  return `
    <div class="brand-band" aria-hidden="true">${bandStarsSvg()}${bandRidgeSvg()}${bandSprigsSvg()}</div>
    <header class="brand-bar">
      <span class="brand-plaque"><img src="./assets/brand/logo-mark.png" alt="" width="44" height="44" decoding="async" /></span>
      <span class="brand-wordmark"><span class="brand-name">Natalia Guz</span><span class="brand-role">Нутрициолог</span></span>
    </header>
    <div id="view-root"></div>`;
}
