// "Привычки | Цели | События" switch at the top of the Привычки tab
// (stage 1) — goals and planned events live next to habits instead of
// adding tabs, so the app's five-tab structure stays as it was.

const SECTIONS = [
  ["habits", "Привычки", "#/habits"],
  ["goals", "Цели", "#/goals"],
  ["events", "События", "#/events"],
];

export function renderSectionSwitch(active) {
  return `
    <nav class="segmented section-switch" aria-label="Разделы">
      ${SECTIONS.map(([id, label, href]) => `<a href="${href}" class="${id === active ? "is-active" : ""}" ${id === active ? 'aria-current="page"' : ""}>${label}</a>`).join("")}
    </nav>`;
}
