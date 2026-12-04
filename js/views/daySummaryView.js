import { isDayComplete, getNumericTotal } from "../logic/completion.js";
import { habitDayFilter } from "../logic/dateUtils.js";
import { openModal } from "../components/modal.js";
import { todayAvatarIcon } from "../illustrations.js";
import { getEvents } from "../state/events.js";
import { eventsOnDay } from "./eventsView.js";
import { icon } from "../icons.js";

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
export function openDaySummary(dateKey, perHabit, scheduler = null) {
  // Skip any habit that didn't exist yet on this date (earliestRelevantDateKey()
  // — its createdAt, or an earlier backfilled entry, see dateUtils.js) —
  // otherwise a habit added mid-month would show as "not done" on every
  // day before it was even created.
  const rows = perHabit
    .filter(({ habit, entries }) => habitDayFilter(habit, entries)(dateKey))
    .map(({ habit, entries }) => {
      const value = entries[dateKey];
      const done = isDayComplete(habit, value, dateKey);
      const valueLabel =
        habit.type === "numeric" && done ? `${getNumericTotal(value)}${habit.unit ? ` ${escapeHtml(habit.unit)}` : ""}` : "";
      const info = scheduler ? scheduler.day(habit, dateKey) : null;
      const note = info?.paused ? "пауза" : info?.offDay ? "не по плану" : info?.status === "pending" || info?.window ? "по периоду" : "";
      const nameLabel = habit.deletedAt
        ? `${escapeHtml(habit.name)} <span class="today-item-deleted-tag">(удалена)</span>`
        : `${escapeHtml(habit.name)}${note ? ` <span class="today-item-deleted-tag">(${note})</span>` : ""}`;
      return `
        <li class="today-item ${done ? "is-done" : ""}">
          ${todayAvatarIcon(habit)}
          <div class="today-item-body">
            <div class="today-item-name">${nameLabel}</div>
          </div>
          ${valueLabel ? `<span class="summary-value">${valueLabel}</span>` : ""}
          <span class="today-check" aria-hidden="true">${icon("check", "today-check-icon")}</span>
        </li>`;
    })
    .join("");

  openModal({
    title: "Итоги дня",
    bodyHtml: `
      <p class="day-detail-date">${formatDateLong(dateKey)}</p>
      <ul class="today-list">${rows || `<li class="empty-state"><p>Нет активных привычек.</p></li>`}</ul>
      ${eventsHtml(dateKey)}
    `,
  });
}

// Planned events of that day, and ones actually done that day.
function eventsHtml(dateKey) {
  const list = eventsOnDay(getEvents(), dateKey);
  if (!list.length) return "";
  return `
    <h4 class="today-group-title">События</h4>
    <ul class="event-history">
      ${list
        .map((e) => {
          const done = e.history.some((h) => h.status === "done" && h.doneDate === dateKey);
          return `<li>${done ? "✓" : "📅"} ${escapeHtml(e.title)}</li>`;
        })
        .join("")}
    </ul>`;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
