// Year overview (stage 1): twelve small mountains, one per month, with each
// month's climb. A month that hasn't started yet is drawn faded and is never
// counted as failed; a month before the first habit shows "—". Tapping a
// month opens its full mountain, calendar and stats on the Прогресс screen.

import { getAppStats } from "../state/derive.js";
import { computeMonthStats, stageForProgress } from "../logic/progress.js";
import { todayParts, monthLabel } from "../logic/dateUtils.js";
import { buildMiniMountainSvg } from "../mountainSvg.js";
import { iconChevronLeft, iconChevronRight } from "../illustrations.js";
import { showMonthOnProgress } from "./mountainView.js";

const SHORT_MONTHS = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"];

/** Per-month results for `year`: [{ month, state, progress, counted, stats }]. Exported for tests. */
export function computeYearOverview(year, stats, entriesByHabit, firstAscentStart) {
  const t = todayParts();
  const months = [];
  for (let month = 0; month < 12; month++) {
    if (year > t.year || (year === t.year && month > t.month)) {
      months.push({ month, state: "future", progress: 0, counted: 0 });
      continue;
    }
    const m = computeMonthStats(year, month, stats.historyHabits, entriesByHabit, firstAscentStart, { scheduler: stats.scheduler });
    const hadHabits = m.days.some((d) => d.habitsAlive > 0);
    const current = year === t.year && month === t.month;
    months.push({
      month,
      state: !hadHabits ? "empty" : m.restMonth ? "rest" : current ? "current" : "past",
      progress: hadHabits ? m.progress : 0,
      counted: m.countedDays,
    });
  }
  const lived = months.filter((m) => m.state === "past" || m.state === "current");
  return {
    months,
    summits: lived.filter((m) => m.progress >= 1).length,
    averageProgress: lived.length ? lived.reduce((s, m) => s + m.progress, 0) / lived.length : 0,
    countedDays: lived.reduce((s, m) => s + m.counted, 0),
    livedMonths: lived.length,
  };
}

let viewedYear = null;

export function renderYearView(container, yearParam) {
  const t = todayParts();
  if (yearParam) viewedYear = Math.min(Number(yearParam), t.year);
  if (!viewedYear) viewedYear = t.year;
  const year = viewedYear;
  const { stats, entriesByHabit, firstAscentStart } = getAppStats();
  const overview = computeYearOverview(year, stats, entriesByHabit, firstAscentStart);
  const avgPct = Math.round(overview.averageProgress * 100);

  container.innerHTML = `
    <section class="view year-view">
      <div class="view-header">
        <div>
          <h1>Год</h1>
          <div class="progress-month-nav">
            <button type="button" class="progress-month-nav-btn" data-dir="prev" aria-label="Предыдущий год">${iconChevronLeft()}</button>
            <span class="progress-month-nav-label">${year} год</span>
            <button type="button" class="progress-month-nav-btn" data-dir="next" aria-label="Следующий год" ${year >= t.year ? "disabled" : ""}>${iconChevronRight()}</button>
          </div>
          <p class="mountain-month-subtitle"><a href="#/progress" class="summary-more">← К горе месяца</a></p>
        </div>
      </div>

      <div class="stats-row">
        <div class="stat-pill"><div class="stat-value">${overview.summits}</div><div class="stat-label">Вершины</div></div>
        <div class="stat-pill"><div class="stat-value">${avgPct}%</div><div class="stat-label">Средний подъём</div></div>
        <div class="stat-pill"><div class="stat-value">${overview.countedDays}</div><div class="stat-label">Дни в зачёт</div></div>
      </div>

      <div class="year-grid">
        ${overview.months.map((m) => monthCardHtml(year, m)).join("")}
      </div>
      <p class="calendar-swipe-hint">Нажмите на месяц — подробная гора, календарь и итоги</p>
    </section>`;

  container.querySelector('[data-dir="prev"]').addEventListener("click", () => {
    viewedYear = year - 1;
    location.hash = `#/year/${viewedYear}`;
  });
  container.querySelector('[data-dir="next"]').addEventListener("click", (e) => {
    if (e.currentTarget.disabled) return;
    viewedYear = year + 1;
    location.hash = `#/year/${viewedYear}`;
  });
  container.querySelectorAll(".year-month[data-month]").forEach((btn) =>
    btn.addEventListener("click", () => showMonthOnProgress(year, Number(btn.dataset.month))),
  );
}

function monthCardHtml(year, m) {
  const pct = Math.round(m.progress * 100);
  const caption =
    m.state === "future"
      ? "впереди"
      : m.state === "empty"
        ? "—"
        : m.state === "rest"
          ? "пауза"
          : `${pct}% · ${stageForProgress(m.progress).label}`;
  const clickable = m.state !== "future";
  const tag = clickable ? "button" : "div";
  return `
    <${tag} ${clickable ? `type="button" data-month="${m.month}"` : ""} class="year-month is-${m.state}${m.progress >= 1 ? " is-summit" : ""}" aria-label="${monthLabel(year, m.month)}: ${caption}">
      ${buildMiniMountainSvg(m.progress, m.state === "future" ? "future" : m.state === "empty" || m.state === "rest" ? "empty" : "normal")}
      <span class="year-month-name">${SHORT_MONTHS[m.month]}</span>
      <span class="year-month-caption">${caption}</span>
    </${tag}>`;
}
