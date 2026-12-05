// V59 — one icon system for the whole interface.
//
// Every interface glyph (check marks, close buttons, the streak flame,
// time-of-day headings, empty states, ...) is drawn from this single set:
// a 24×24 grid, 1.8px round-capped strokes in currentColor, optional soft
// fill at 15% opacity. Emoji are kept only where they are the user's own
// content (habit units, achievement and challenge badges, toasts), never as
// interface controls — they render differently on every phone and break the
// visual rhythm.

const PATHS = {
  check: `<path d="M5.5 12.5 10 17 18.5 7.5" stroke-width="2.4"/>`,
  close: `<path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5" stroke-width="2"/>`,
  edit: `<path d="M5 19 5.8 15.4 15.6 5.6C16.4 4.8 17.6 4.8 18.4 5.6C19.2 6.4 19.2 7.6 18.4 8.4L8.6 18.2Z" fill="currentColor" fill-opacity="0.15"/><path d="M14 7.2 16.8 10"/>`,
  flame: `<path d="M12 21C8.4 21 6 18.6 6 15.3C6 12 8.5 10.4 9.4 7.6C9.7 6.6 9.7 5.1 9.4 3.5C12.6 4.8 14.6 7.6 14.4 10.6C15.2 10 15.7 9.1 15.9 8.2C17.3 9.7 18 11.8 18 14.6C18 18.4 15.6 21 12 21Z" fill="currentColor" fill-opacity="0.18"/><path d="M12 21C10.5 21 9.6 19.9 9.6 18.6C9.6 16.8 11.2 16.1 11.6 14.4C13.3 15.4 14.4 16.9 14.4 18.6C14.4 19.9 13.5 21 12 21Z" fill="currentColor"/>`,
  sunrise: `<path d="M7.5 16.5A4.5 4.5 0 0 1 16.5 16.5" fill="currentColor" fill-opacity="0.18"/><path d="M3.5 16.5H20.5M6 20H18M12 4.5V8M5.3 9.8 6.9 11.4M18.7 9.8 17.1 11.4"/>`,
  sun: `<circle cx="12" cy="12" r="4" fill="currentColor" fill-opacity="0.18"/><path d="M12 3.5V5.5M12 18.5V20.5M3.5 12H5.5M18.5 12H20.5M6 6 7.4 7.4M16.6 16.6 18 18M18 6 16.6 7.4M7.4 16.6 6 18"/>`,
  moon: `<path d="M19 14.6A7.5 7.5 0 0 1 9.4 5 7.5 7.5 0 1 0 19 14.6Z" fill="currentColor" fill-opacity="0.18"/>`,
  clock: `<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity="0.12"/><path d="M12 7.5V12L15 14"/>`,
  calendar: `<rect x="4" y="5.5" width="16" height="14.5" rx="3" fill="currentColor" fill-opacity="0.12"/><path d="M4 10H20M8.5 3.5V7M15.5 3.5V7"/>`,
  target: `<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity="0.12"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>`,
  shield: `<path d="M12 3.5 19 6.2V11.5C19 15.8 16.1 19.1 12 20.5C7.9 19.1 5 15.8 5 11.5V6.2Z" fill="currentColor" fill-opacity="0.15"/><path d="M9 12 11.2 14.2 15.2 9.8"/>`,
  mountain: `<path d="M2.5 19.5 9 8.5 12.5 14 15.5 10 21.5 19.5Z" fill="currentColor" fill-opacity="0.18"/><path d="M15.5 10V4.5L19 6 15.5 7.5"/>`,
  plus: `<path d="M12 5.5V18.5M5.5 12H18.5" stroke-width="2.2"/>`,
  pause: `<path d="M9 6.5V17.5M15 6.5V17.5" stroke-width="2.4"/>`,
  expand: `<path d="M14 4.5H19.5V10M10 19.5H4.5V14M19.5 4.5 13.5 10.5M4.5 19.5 10.5 13.5"/>`,
  collapse: `<path d="M19.5 10H14V4.5M4.5 14H10V19.5M14 10 20 4M10 14 4 20"/>`,
  star: `<path d="M12 4.5 14.2 9.2 19.3 9.8 15.5 13.3 16.5 18.4 12 15.9 7.5 18.4 8.5 13.3 4.7 9.8 9.8 9.2Z" fill="currentColor" fill-opacity="0.15"/>`,
  flag: `<path d="M6 20.5V4"/><path d="M6 4.5C9 3 12 6 15 5S18 4 18.5 4.5V12C18 11.5 17 11.5 15 12.5S9 11 6 12.5" fill="currentColor" fill-opacity="0.15"/>`,
  steps: `<path d="M8.5 4C10 4 10.8 5.8 10.6 8C10.4 10 9.4 11 8.3 11C7 11 6.3 9.7 6.4 7.8C6.6 5.6 7.3 4 8.5 4Z" fill="currentColor" fill-opacity="0.15"/><path d="M7 13.5H10M15.5 9C17 9 17.8 10.8 17.6 13C17.4 15 16.4 16 15.3 16C14 16 13.3 14.7 13.4 12.8C13.6 10.6 14.3 9 15.5 9Z" fill="currentColor" fill-opacity="0.15"/><path d="M14 18.5H17"/>`,
  leaf: `<path d="M5 19C5 11 10 5.5 19 5C19 13 14 19 6.5 19Z" fill="currentColor" fill-opacity="0.15"/><path d="M5 19 13 11"/>`,
  sparkle: `<path d="M12 3.5C12.6 8.2 14.3 10.4 19.5 12C14.3 13.6 12.6 15.8 12 20.5C11.4 15.8 9.7 13.6 4.5 12C9.7 10.4 11.4 8.2 12 3.5Z" fill="currentColor" fill-opacity="0.2"/>`,
};

/**
 * Inline SVG for one interface icon. `cls` adds classes next to the base
 * `ui-icon`; `label` makes the icon announced (otherwise aria-hidden).
 */
export function icon(name, cls = "", label = "") {
  const body = PATHS[name] || "";
  const a11y = label ? `role="img" aria-label="${label}"` : `aria-hidden="true"`;
  return `<svg class="ui-icon ui-icon--${name}${cls ? ` ${cls}` : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${body}</svg>`;
}

/** A small rounded tile holding a large icon — the shared empty-state art. */
export function emptyArt(name) {
  return `<span class="empty-art" aria-hidden="true">${icon(name)}</span>`;
}

/** The streak chip: a flame and the number of days (or periods) in a row. */
export function streakChip(streak, suffix = "") {
  if (!(streak > 0)) return "";
  return `<span class="streak-chip">${icon("flame", "streak-chip-icon")}${streak}${suffix ? ` ${suffix}` : ""}</span>`;
}
