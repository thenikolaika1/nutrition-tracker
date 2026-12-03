import { allKeysInMonth, habitDayFilter } from "../logic/dateUtils.js";
import { isDayComplete, getNumericTotal } from "../logic/completion.js";
import { ruleForDay, pluralRu } from "../logic/habitRules.js";
import { todayAvatarIcon } from "../illustrations.js";

/**
 * "29 из 31 дней" (boolean) or "5000 раз" (numeric) for one habit over one
 * calendar month — the single source of truth both render functions below
 * build on, so the per-habit card and the all-habits list can never drift
 * apart on how a month total is computed.
 *
 * Days before the habit's earliestRelevantDateKey() (its createdAt, or an
 * earlier backfilled entry — see dateUtils.js) are excluded entirely, from
 * both the "done" count and the total: a habit created on the 6th reads
 * "X из 26 дней" (the 6th through the 31st), never "X из 31" with the
 * first 5 days — which it couldn't possibly have been logged on — held
 * against it. Returns null when the habit didn't exist at all during this
 * month (e.g. browsing Прогресс back to a month before it was created) —
 * callers should skip the row rather than show a meaningless "0 из 0".
 */
function monthSummaryValueText(habit, entries, year, month) {
  const keys = allKeysInMonth(year, month).filter(habitDayFilter(habit, entries));
  if (keys.length === 0) return null;

  if (habit.type === "numeric") {
    const sum = keys.reduce((acc, key) => acc + getNumericTotal(entries[key]), 0);
    const unit = habit.unit ? ` ${habit.unit}` : "";
    return `${sum}${unit}`;
  }
  const done = keys.filter((key) => isDayComplete(habit, entries[key], key)).length;
  // A habit that isn't expected every day (weekdays / N times a period):
  // just the number of marks — "X из 31" would read as misses.
  const { schedule } = ruleForDay(habit, keys.at(-1)).rule;
  if (schedule.kind !== "daily") return `${done} ${pluralRu(done, "раз", "раза", "раз")}`;
  return `${done} из ${keys.length} дней`;
}

/** Renders the end-of-month summary card for a single habit + viewed month. */
export function renderMonthSummary(habit, entries, year, month) {
  const valueText = monthSummaryValueText(habit, entries, year, month);
  return `
    <div class="month-summary">
      <h3>Итог месяца</h3>
      <div class="summary-row">
        <span>${escapeHtml(habit.name)}</span>
        <span class="summary-value">${valueText ?? "—"}</span>
      </div>
    </div>`;
}

/**
 * Renders a single card listing EVERY active habit's total for one
 * calendar month at once — "Итоги месяца" on the Прогресс screen, right
 * under the month calendar grid. `perHabit` is stats.perHabit from
 * getAppStats() (js/state/derive.js): [{habit, entries}, ...]. Reuses
 * monthSummaryValueText() above for the value text (same "X из Y дней" /
 * "sum unit" logic as the single-habit card) and todayAvatarIcon() for the
 * icon, so both the numbers and the icon match every other place in the
 * app that shows a habit. Returns "" when there are no active habits, or
 * when none of them existed yet during the viewed month (each such habit
 * is silently skipped — see monthSummaryValueText()'s null case) — same
 * as mountainView.js's own emptyTodayHtml() convention, the caller just
 * drops the empty string into the DOM.
 */
export function renderAllHabitsMonthSummary(perHabit, year, month) {
  const rows = perHabit
    .map(({ habit, entries }) => {
      const valueText = monthSummaryValueText(habit, entries, year, month);
      // Skip entirely rather than show "0 из 0" -- see
      // monthSummaryValueText()'s own doc comment.
      if (valueText === null) return "";
      return `
        <li class="month-habits-summary-row">
          ${todayAvatarIcon(habit)}
          <span class="month-habits-summary-name">${escapeHtml(habit.name)}${habit.deletedAt ? " (удалена)" : ""}</span>
          <span class="month-habits-summary-value">${valueText}</span>
        </li>`;
    })
    .filter(Boolean)
    .join("");
  if (rows === "") return "";
  return `
    <h3 class="section-heading">Итоги месяца</h3>
    <div class="card month-habits-summary">
      <ul class="month-habits-summary-list">${rows}</ul>
    </div>`;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
