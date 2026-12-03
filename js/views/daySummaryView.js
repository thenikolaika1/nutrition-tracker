import { isDayComplete, getNumericTotal } from "../logic/completion.js";
import { habitDayFilter } from "../logic/dateUtils.js";
import { openModal } from "../components/modal.js";
import { todayAvatarIcon } from "../illustrations.js";

const MONTH_GENITIVE = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];

function formatDateLong(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return `${d} ${MONTH_GENITIVE[m - 1]} ${y}`;
}

/**
 * Cross-habit day summary — unlike dayDetailView's openDayDetail (one
 * habit, editable), this is a read-only rollup of every active habit's
 * status on a given day, opened from the Progress screen's month
 * calendar (mountainView.js). Kept as its own small view rather than
 * folded into dayDetailView.js since the two serve different questions
 * ("what did I do on this habit's calendar" vs "what did I do overall").
 *
 * `perHabit` can also include soft-deleted habits (habit.deletedAt set —
 * see state/habits.js's deleteHabit()), passed in by the caller alongside
 * the active ones specifically so a day that has real history for a
 * since-deleted habit doesn't just lose that record — see mountainView.js's
 * wireProgressCalendar(). Eligibility follows the same dates as the mountain.
 */
export function openDaySummary(dateKey, perHabit) {
  // Skip any habit that didn't exist yet on this date (earliestRelevantDateKey()
  // — its createdAt, or an earlier backfilled entry, see dateUtils.js) —
  // otherwise a habit added mid-month would show as "not done" on every
  // day before it was even created.
  const rows = perHabit
    .filter(({ habit, entries }) => habitDayFilter(habit, entries)(dateKey))
    .map(({ habit, entries }) => {
      const value = entries[dateKey];
      const done = isDayComplete(habit, value);
      const valueLabel =
        habit.type === "numeric" && done ? `${getNumericTotal(value)}${habit.unit ? ` ${escapeHtml(habit.unit)}` : ""}` : "";
      const nameLabel = habit.deletedAt
        ? `${escapeHtml(habit.name)} <span class="today-item-deleted-tag">(удалена)</span>`
        : escapeHtml(habit.name);
      return `
        <li class="today-item ${done ? "is-done" : ""}">
          ${todayAvatarIcon(habit)}
          <div class="today-item-body">
            <div class="today-item-name">${nameLabel}</div>
          </div>
          ${valueLabel ? `<span class="summary-value">${valueLabel}</span>` : ""}
          <span class="today-check" aria-hidden="true">${done ? "✓" : ""}</span>
        </li>`;
    })
    .join("");

  openModal({
    title: "Итоги дня",
    bodyHtml: `
      <p class="day-detail-date">${formatDateLong(dateKey)}</p>
      <ul class="today-list">${rows || `<li class="empty-state"><p>Нет активных привычек.</p></li>`}</ul>
    `,
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
