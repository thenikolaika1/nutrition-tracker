import { getAppStats } from "../state/derive.js";
import { setEntry, getEntriesForHabit } from "../state/entries.js";
import { loadState } from "../state/storage.js";
import { POINTS_PER_DAY } from "../logic/points.js";
import { todayKey, todayParts, monthLabel, weekdayHeader, buildMonthGrid, prevMonth, nextMonth } from "../logic/dateUtils.js";
import { isDayComplete, getNumericTotal, targetForDay } from "../logic/completion.js";
import { currentRule, describeSchedule, windowLabel } from "../logic/habitRules.js";
import { pauseOn } from "../logic/schedule.js";
import { pauseText } from "../components/pauseModal.js";
import { getEvents } from "../state/events.js";
import { getGoals } from "../state/goals.js";
import { upcomingEventsHtml, wireEventCards } from "./eventsView.js";
import { goalsSummaryHtml } from "./goalsView.js";
import { buildMountainSvg, buildProgressTrailPaths, MILESTONES } from "../mountainSvg.js";
import { stageForProgress, computeMonthStats } from "../logic/progress.js";
import { CHALLENGE_POOL } from "../logic/challenges.js";
import { showToast } from "../components/toast.js";
import { openDaySummary } from "./daySummaryView.js";
import { renderAllHabitsMonthSummary } from "../components/monthSummary.js";
import { todayAvatarIcon, dayProgressRing, iconChevronLeft, iconChevronRight } from "../illustrations.js";
import { icon, emptyArt, streakChip as chipHtml } from "../icons.js";

// The mountain screen is re-rendered on every state change (subscribe in
// app.js), which is most of the time just a habit being ticked while the
// user is still looking at this same screen. Rebuilding the whole <section>
// from scratch every time would also throw away the gold trail's <path>
// node, which is the one place a real CSS `transition` (see mountain.css)
// can animate smoothly — a transition needs the *same* node to persist
// across the update. So: build fresh only the first time the screen is
// mounted, then patch attributes/text in place on every update after that.

// Which month's mountain/calendar/header stats are currently being
// browsed — {year, month}, month 0-11. Plain module-level state, not
// threaded through render() or persisted (mirrors selectedDateKey further
// down): purely a UI browsing position, unrelated to the store, so it
// survives an unrelated store-triggered re-render (e.g. ticking today's
// habit while looking at a past month) instead of snapping back to the
// current month every time. It's also NOT reset when leaving and
// returning to this screen — same precedent as selectedDateKey — so
// browsing a specific month survives a quick trip to another tab. Lazily
// initialized to the current month on first render rather than at module
// load, so a fresh page load always starts on "now" regardless of when
// this module happened to be imported.
let viewedMonth = null;

function isCurrentMonth(vm) {
  const t = todayParts();
  return vm.year === t.year && vm.month === t.month;
}

// Defensive clamp — the nav button itself is disabled at the current
// month (see wireMonthNav()), but this keeps renderMountainView() itself
// honest even if something else ever mutates viewedMonth directly.
function clampToNotFuture(vm) {
  const t = todayParts();
  return vm.year * 12 + vm.month > t.year * 12 + t.month ? { year: t.year, month: t.month } : vm;
}

/**
 * Everything the header stats + mountain + calendar need for whichever
 * month is being browsed — a small local computation on top of the
 * already-generic, already-month-parameterized progress.js functions
 * (computeMonthMountainProgress/computeMonthStats take (year, month, ...)
 * for any month, not just "now"), so no changes were needed there. Kept
 * entirely separate from getAppStats()'s own monthStats/overallProgress
 * (both hardcoded to the *current* month, used elsewhere for achievement/
 * challenge evaluation) — this is purely a display-time computation, never
 * persisted or fed back into anything.
 */
function computeViewedMonthData(vm, activeHabits, entriesByHabit, firstAscentStart, scheduler) {
  const monthStats = computeMonthStats(vm.year, vm.month, activeHabits, entriesByHabit, firstAscentStart, { scheduler });
  // "Идеальные дни" — a plain COUNT of days within the browsed month where
  // every eligible habit was done (monthStats.days[].perfect, the same
  // per-day flag challenges.js's "Безупречный месяц" checks), NOT a
  // consecutive streak — one missed day used to zero this whole stat out
  // even if the other 20+ days that month were perfect, which read as data
  // loss rather than what it actually was (a strict streak reset). A
  // simple total doesn't have that cliff: a miss just stops counting that
  // one day, every other perfect day earned still shows.
  const perfectDaysCount = monthStats.days.filter((d) => d.perfect).length;
  // "Очки" for the browsed month specifically (activity within that month
  // only), not the lifetime bonus-crossing total computeHabitStats() tracks
  // — see points.js's own comment on why that one isn't month-bucketable.
  const monthPoints = monthStats.totalMarks * POINTS_PER_DAY;
  return { overallProgress: monthStats.progress, monthStats, perfectDaysCount, monthPoints };
}

const dayForms = new Intl.PluralRules("ru");
const dayWords = { one: "день", few: "дня", many: "дней" };

function monthSubtitle(current, monthStats) {
  if (monthStats.restMonth) return "Месяц на паузе — без штрафов";
  if (!current) return "Архив — только просмотр";
  if (!monthStats.shortened) return "1-го числа обновляется";
  const remaining = monthStats.remainingDays;
  if (remaining === 0) return "Вершина покорена!";
  return `До вершины — ${remaining} ${dayWords[dayForms.select(remaining)]}`;
}

export function renderMountainView(container) {
  // newlyUnlocked (permanent achievements) is still computed and persisted
  // by getAppStats() — see js/logic/achievements.js — but no longer shown
  // anywhere (Достижения only lists challenges now), so it's intentionally
  // not toasted here: a celebration for something invisible would just be
  // confusing.
  const { stats, firstAscentStart, newlyCompletedChallenges, entriesByHabit } = getAppStats();
  const tKey = todayKey();

  if (newlyCompletedChallenges.length > 0) {
    const first = CHALLENGE_POOL.find((c) => c.id === newlyCompletedChallenges[0]);
    showToast(`🏅 Испытание пройдено: ${first ? first.title : ""}`);
  }

  if (viewedMonth === null) viewedMonth = todayParts();
  const vm = clampToNotFuture(viewedMonth);
  viewedMonth = vm;
  const viewedData = computeViewedMonthData(vm, stats.historyHabits, entriesByHabit, firstAscentStart, stats.scheduler);

  if (container.querySelector(".mountain-wrap svg")) {
    patchMountainView(container, stats, tKey, vm, viewedData);
  } else {
    renderFreshMountainView(container, stats, tKey, vm, viewedData);
  }
}

// V59: whether the mountain is shown large (tapped open) or as the compact
// hero next to the month's figures. UI-only, like viewedMonth above.
let heroExpanded = false;

const dateFormatter = new Intl.DateTimeFormat("ru", { weekday: "long", day: "numeric", month: "long" });

function todayDateLine() {
  const text = dateFormatter.format(new Date());
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Доброй ночи";
  if (h < 12) return "Доброе утро";
  if (h < 18) return "Добрый день";
  return "Добрый вечер";
}

/** How many of today's scheduled (not paused, not off-schedule) habits are done. */
function todayTally(stats, tKey) {
  let total = 0;
  let done = 0;
  for (const { habit, entries } of stats.perHabit) {
    const r = stats.scheduler.day(habit, tKey);
    if (r.paused || r.offDay) continue;
    total++;
    if (isDayComplete(habit, entries[tKey], tKey)) done++;
  }
  return { total, done };
}

function heroToggleLabel() {
  return heroExpanded ? "Показать гору компактно" : "Показать гору крупно";
}

function renderFreshMountainView(container, stats, tKey, vm, viewedData) {
  const stage = stageForProgress(viewedData.overallProgress);
  const progressPct = Math.round(viewedData.overallProgress * 100);
  const atCurrent = isCurrentMonth(vm);
  const tally = todayTally(stats, tKey);
  const hasHabits = stats.activeHabits.length > 0;

  container.innerHTML = `
    <section class="view view--home">
      <header class="home-header">
        <p class="home-date" id="home-date">${todayDateLine()}</p>
        <h1 id="home-greeting">${greeting()}</h1>
      </header>

      <div class="home-hero ${heroExpanded ? "is-expanded" : ""}" id="home-hero">
        <div class="progress-month-nav">
          <button type="button" class="progress-month-nav-btn" data-dir="prev" aria-label="Предыдущий месяц">${iconChevronLeft()}</button>
          <span class="progress-month-nav-label" id="progress-month-label">Гора за ${monthLabel(vm.year, vm.month)}</span>
          <button type="button" class="progress-month-nav-btn" data-dir="next" id="progress-month-next-btn" aria-label="Следующий месяц" ${atCurrent ? "disabled" : ""}>${iconChevronRight()}</button>
          <a class="year-link" href="#/year/${vm.year}" id="progress-year-link" aria-label="Обзор года">Год</a>
        </div>

        <div class="home-hero-body">
          <div class="home-hero-figures">
            <div class="home-hero-pct"><span id="stat-progress-pct">${progressPct}%</span></div>
            <div class="home-hero-stage" id="stat-progress-stage">${stage.label}</div>
            <p class="mountain-month-subtitle" id="progress-month-subtitle">${monthSubtitle(atCurrent, viewedData.monthStats)}</p>
            <div class="home-hero-stats">
              <div class="home-hero-stat">
                <span class="home-hero-stat-value" id="stat-points">${viewedData.monthPoints}</span>
                <span class="home-hero-stat-label">Очки</span>
              </div>
              <div class="home-hero-stat">
                <span class="home-hero-stat-value" id="stat-streak">${viewedData.perfectDaysCount}</span>
                <span class="home-hero-stat-label">Идеальные дни</span>
              </div>
            </div>
          </div>

          <div class="mountain-wrap">
            <span class="mountain-progress-caption" id="mountain-caption">${progressPct}% · ${stage.label}</span>
            ${buildMountainSvg(viewedData.overallProgress)}
            <button type="button" class="mountain-expand-btn" id="mountain-expand-btn" aria-label="${heroToggleLabel()}" aria-expanded="${heroExpanded}">
              ${icon("expand", "mountain-expand-icon mountain-expand-icon--open")}${icon("collapse", "mountain-expand-icon mountain-expand-icon--close")}
            </button>
          </div>
        </div>
      </div>

      <div class="today-head" id="today-head" ${hasHabits ? "" : "hidden"}>
        <h3 class="section-heading">Сегодня</h3>
        <span class="today-count" id="today-count" ${tally.total ? "" : "hidden"}>${tally.done} из ${tally.total}</span>
      </div>
      <div class="today-meter" id="today-meter-track" ${hasHabits && tally.total ? "" : "hidden"}>
        <span class="today-meter-fill" id="today-meter" style="width:${tally.total ? Math.round((tally.done / tally.total) * 100) : 0}%"></span>
      </div>
      <div id="today-section">
        ${hasHabits ? todayListHtml(stats, tKey, tally) : emptyTodayHtml()}
      </div>

      <div id="progress-calendar-section">${progressCalendarHtml(viewedData.monthStats, vm.year, vm.month)}</div>

      <div id="progress-habits-summary-section">${renderAllHabitsMonthSummary(stats.historyPerHabit, vm.year, vm.month)}</div>

      <div id="progress-events-section">${upcomingEventsHtml(getEvents(), tKey)}</div>
      <div id="progress-goals-section">${goalsSummaryHtml(getGoals())}</div>
    </section>
  `;
  wireEventCards(container.querySelector("#progress-events-section"));

  wireTodayList(container, stats, tKey);
  wireProgressCalendar(container, stats);
  // Only wired here, on the screen's first mount (or a remount after
  // leaving and coming back) — unlike wireProgressCalendar/wireTodayList,
  // the header these buttons live in is never rebuilt by patchMountainView,
  // so the listeners attached here simply persist across every later patch.
  wireMonthNav(container);
  wireHeroToggle(container);
}

/** Sets a figure's text and, if it changed, plays the soft "bump". */
function setFigure(el, text) {
  const next = String(text);
  if (el.textContent === next) return;
  el.textContent = next;
  el.classList.remove("is-bumped");
  void el.offsetWidth;
  el.classList.add("is-bumped");
}

function patchMountainView(container, stats, tKey, vm, viewedData) {
  const stage = stageForProgress(viewedData.overallProgress);
  const progressPct = Math.round(viewedData.overallProgress * 100);
  const atCurrent = isCurrentMonth(vm);
  const tally = todayTally(stats, tKey);
  const hasHabits = stats.activeHabits.length > 0;

  container.querySelector("#home-date").textContent = todayDateLine();
  container.querySelector("#home-greeting").textContent = greeting();
  container.querySelector("#progress-month-label").textContent = `Гора за ${monthLabel(vm.year, vm.month)}`;
  container.querySelector("#progress-month-subtitle").textContent = monthSubtitle(atCurrent, viewedData.monthStats);
  container.querySelector("#progress-month-next-btn").disabled = atCurrent;

  setFigure(container.querySelector("#stat-points"), viewedData.monthPoints);
  setFigure(container.querySelector("#stat-streak"), viewedData.perfectDaysCount);
  setFigure(container.querySelector("#stat-progress-pct"), `${progressPct}%`);
  container.querySelector("#stat-progress-stage").textContent = stage.label;
  container.querySelector("#mountain-caption").textContent = `${progressPct}% · ${stage.label}`;

  const { walkedD, remainingD } = buildProgressTrailPaths(viewedData.overallProgress);
  container.querySelector(".mountain-trail-walked").setAttribute("d", walkedD);
  const remainingEl = container.querySelector(".mountain-trail");
  if (remainingD) {
    remainingEl.setAttribute("d", remainingD);
    remainingEl.style.display = "";
  } else {
    remainingEl.style.display = "none";
  }

  MILESTONES.forEach((m, i) => {
    const reached = viewedData.overallProgress >= m.p - 0.0001;
    const el = container.querySelector(`[data-milestone-index="${i}"]`);
    if (el) el.classList.toggle("milestone--reached", reached);
  });

  // The day meter lives outside #today-section, so its node persists and
  // the width change animates (see .today-meter-fill).
  container.querySelector("#today-head").hidden = !hasHabits;
  container.querySelector("#today-meter-track").hidden = !(hasHabits && tally.total);
  const countEl = container.querySelector("#today-count");
  countEl.hidden = !tally.total;
  setFigure(countEl, `${tally.done} из ${tally.total}`);
  container.querySelector("#today-meter").style.width = `${tally.total ? Math.round((tally.done / tally.total) * 100) : 0}%`;

  const todaySection = container.querySelector("#today-section");
  todaySection.innerHTML = hasHabits ? todayListHtml(stats, tKey, tally) : emptyTodayHtml();
  wireTodayList(container, stats, tKey);

  const calendarSection = container.querySelector("#progress-calendar-section");
  calendarSection.innerHTML = progressCalendarHtml(viewedData.monthStats, vm.year, vm.month);
  wireProgressCalendar(container, stats);

  container.querySelector("#progress-habits-summary-section").innerHTML = renderAllHabitsMonthSummary(stats.historyPerHabit, vm.year, vm.month);

  const eventsSection = container.querySelector("#progress-events-section");
  eventsSection.innerHTML = upcomingEventsHtml(getEvents(), tKey);
  wireEventCards(eventsSection);
  container.querySelector("#progress-goals-section").innerHTML = goalsSummaryHtml(getGoals());
  container.querySelector("#progress-year-link").setAttribute("href", `#/year/${vm.year}`);
}

function wireHeroToggle(container) {
  const hero = container.querySelector("#home-hero");
  const btn = container.querySelector("#mountain-expand-btn");
  const toggle = () => {
    heroExpanded = !heroExpanded;
    hero.classList.toggle("is-expanded", heroExpanded);
    btn.setAttribute("aria-expanded", String(heroExpanded));
    btn.setAttribute("aria-label", heroToggleLabel());
  };
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggle();
  });
  // The compact mountain itself is also a big, obvious tap target.
  container.querySelector(".mountain-wrap").addEventListener("click", () => {
    if (!heroExpanded) toggle();
  });
}

/** Opens the Прогресс screen on a given month (from the year overview). */
export function showMonthOnProgress(year, month) {
  viewedMonth = clampToNotFuture({ year, month });
  location.hash = "#/progress";
}

function wireMonthNav(container) {
  container.querySelector('.progress-month-nav-btn[data-dir="prev"]').addEventListener("click", () => {
    viewedMonth = prevMonth(viewedMonth);
    renderMountainView(container);
  });
  const nextBtn = container.querySelector('.progress-month-nav-btn[data-dir="next"]');
  nextBtn.addEventListener("click", () => {
    if (nextBtn.disabled) return; // native disabled already blocks this -- just extra-defensive
    viewedMonth = nextMonth(viewedMonth);
    renderMountainView(container);
  });
}

// Which day was last tapped in the calendar grid — plain module-level
// state, not threaded through render(), mirroring the bounce-animation
// diffing state further down this file (previouslyDoneToday etc.): it's
// UI-only and unrelated to the store, so it survives an unrelated
// store-triggered re-render (e.g. ticking a habit elsewhere) instead of
// resetting the selection highlight every time.
let selectedDateKey = null;

function progressCalendarHtml(monthStats, year, month) {
  const grid = buildMonthGrid(year, month);
  const weekdays = weekdayHeader();
  const dayResultByKey = new Map(monthStats.days.map((d) => [d.dateKey, d]));

  return `
    <h3 class="section-heading">Календарь месяца</h3>
    <div class="calendar-weekdays">${weekdays.map((w, i) => `<span class="${i >= 5 ? "is-weekend" : ""}">${w}</span>`).join("")}</div>
    <div class="calendar-grid" id="progress-cal-grid">
      ${grid.map((cell) => progressCellHtml(cell, dayResultByKey)).join("")}
    </div>
    <p class="calendar-swipe-hint">Нажмите на день — сводка по всем привычкам</p>
  `;
}

function progressCellHtml(cell, dayResultByKey) {
  if (!cell) return `<div class="calendar-cell"></div>`;
  const result = dayResultByKey.get(cell.dateKey);
  const classes = ["calendar-day"];
  if (cell.isToday) classes.push("is-today");
  if (result && result.counted) classes.push("is-done");
  // Nothing was expected that day (pause / off-schedule): not a miss.
  if (result && result.neutral) classes.push("is-rest");
  if (cell.isFuture) classes.push("is-future");
  if (cell.dateKey === selectedDateKey) classes.push("is-selected");

  // Mini progress ring: only for a past-or-current day with something
  // completed — a future day never has data, and a day with 0 completed
  // habits gets no ring at all (dayProgressRing() is simply not called).
  // Divides by result.habitsCount (how many habits existed THAT day, see
  // computeMonthDayResults in progress.js), not the current total active
  // habit count — otherwise a day fully completed before a later habit
  // was even added would render as a partial ring instead of a full one.
  const pct = !cell.isFuture && result ? result.ratio : 0;
  const ring = pct > 0 ? dayProgressRing(pct) : "";

  return `
    <div class="calendar-cell">
      <button type="button" class="${classes.join(" ")}" data-date-key="${cell.dateKey}">
        ${ring}
        <span class="calendar-day-value">${cell.day}</span>
      </button>
    </div>`;
}

function wireProgressCalendar(container, stats) {
  container.querySelectorAll("#progress-cal-grid .calendar-day").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedDateKey = btn.dataset.dateKey;
      container.querySelectorAll("#progress-cal-grid .calendar-day.is-selected").forEach((el) => {
        if (el !== btn) el.classList.remove("is-selected");
      });
      btn.classList.add("is-selected");
      openDaySummary(btn.dataset.dateKey, stats.historyPerHabit, stats.scheduler);
    });
  });
}

function emptyTodayHtml() {
  return `
    <div class="empty-state card">
      ${emptyArt("mountain")}
      <p>Пока нет привычек. Добавьте первую — и начнётся восхождение.</p>
      <a class="btn btn-primary empty-state-cta" href="#/habits">${icon("plus")} Добавить привычку</a>
    </div>`;
}

// Diffing state for the "just marked done" bounce animation (see
// check-pop in components.css). Rebuilt as a plain module-level variable
// rather than something threaded through render() — the today list is
// always keyed by the current day (tKey), so a change of day is itself
// the signal to drop any stale history and not bounce anything on the
// first render of a new day.
let previouslyDoneToday = null;
let previouslyDoneForKey = null;
// A single user action (e.g. tapping a checkbox) can trigger more than one
// subscribe(render) pass in the very same tick — e.g. marking a habit done
// can also unlock an achievement, which persists state again and fires a
// second notification. If the baseline were updated synchronously inside
// this function, that second pass would see the first pass's own freshly-
// applied change as "already old" and render without the bounce class,
// clobbering the DOM the first pass just produced. So the baseline is only
// committed once the current synchronous batch of renders has fully
// drained (queueMicrotask), and every call within that batch diffs against
// the same pre-batch snapshot.
let pendingDoneIds = null;
let baselineUpdateQueued = false;

// "День выполнен" banner: animates only on the render where the day turns
// complete (same idea as previouslyDoneToday), not on every later re-render.
let allDoneShownForKey = null;

function todayListHtml(stats, tKey, tally) {
  if (previouslyDoneForKey !== tKey) {
    previouslyDoneToday = new Set();
    previouslyDoneForKey = tKey;
  }

  const currentDoneIds = new Set();
  stats.perHabit.forEach(({ habit, entries }) => {
    if (isDayComplete(habit, entries[tKey], tKey)) currentDoneIds.add(habit.id);
  });
  const justCompleted = new Set([...currentDoneIds].filter((id) => !previouslyDoneToday.has(id)));

  pendingDoneIds = currentDoneIds;
  const keyAtSchedule = tKey;
  if (!baselineUpdateQueued) {
    baselineUpdateQueued = true;
    queueMicrotask(() => {
      baselineUpdateQueued = false;
      if (previouslyDoneForKey === keyAtSchedule) previouslyDoneToday = pendingDoneIds;
    });
  }

  const scheduler = stats.scheduler;
  const groups = { morning: [], day: [], evening: [], any: [], off: [], paused: [] };
  for (const p of stats.perHabit) {
    const r = scheduler.day(p.habit, tKey);
    const info = { ...p, day: r, window: scheduler.window(p.habit, tKey) };
    if (r.paused) groups.paused.push(info);
    else if (r.offDay) groups.off.push(info);
    else groups[p.habit.timeOfDay in groups ? p.habit.timeOfDay : "any"].push(info);
  }
  const byTime = (a, b) => (a.habit.time || "99:99").localeCompare(b.habit.time || "99:99");
  const renderItems = (list) => list.sort(byTime).map((info) => todayItemHtml(info, tKey, justCompleted)).join("");

  const banner = allDoneBannerHtml(tally, tKey);

  // Everyone on "в любое время" and nothing paused/off today: the plain
  // list exactly as before, no headings.
  const onlyAny = groups.any.length === stats.perHabit.length;
  if (onlyAny) return `${banner}<ul class="today-list">${renderItems(groups.any)}</ul>`;

  const sections = [
    ["morning", "sunrise", "Утро"],
    ["day", "sun", "День"],
    ["evening", "moon", "Вечер"],
    ["any", "clock", "В любое время"],
    ["off", "calendar", "Сегодня не по расписанию"],
    ["paused", "pause", "На паузе"],
  ];
  return (
    banner +
    sections
      .filter(([key]) => groups[key].length)
      .map(
        ([key, iconName, title]) => `
        <div class="today-group" data-group="${key}">
          <h4 class="today-group-title">${icon(iconName, "today-group-icon")}<span>${title}</span></h4>
          <ul class="today-list ${key === "off" || key === "paused" ? "is-muted" : ""}">${renderItems(groups[key])}</ul>
        </div>`,
      )
      .join("")
  );
}

function allDoneBannerHtml(tally, tKey) {
  if (!tally || !tally.total || tally.done < tally.total) {
    if (allDoneShownForKey === tKey) allDoneShownForKey = null;
    return "";
  }
  const fresh = allDoneShownForKey !== tKey;
  allDoneShownForKey = tKey;
  return `
    <div class="today-done-banner ${fresh ? "is-fresh" : ""}" role="status">
      <span class="today-done-art">${icon("mountain")}</span>
      <div class="today-done-body">
        <p class="today-done-title">День выполнен</p>
        <p class="today-done-text">Все привычки на сегодня отмечены — ещё один шаг к вершине.</p>
      </div>
    </div>`;
}

function streakChip(streak, long) {
  return chipHtml(streak, long ? "дн. подряд" : "");
}

/** Status under a habit's name: plain text plus an optional streak chip. */
function todayStatus(info, tKey) {
  const { habit, currentStreak, day, window: w } = info;
  if (day.paused) return { text: pauseText(pauseOn(habit.pauses, tKey) || pauseOn(loadState().meta.pauses, tKey)), chip: "" };
  if (day.offDay) return { text: `${describeSchedule(currentRule(habit).schedule)} — отметка по желанию`, chip: "" };
  const parts = [];
  let chip = "";
  if (habit.time) parts.push(habit.time);
  if (w) {
    const left = Math.max(0, w.required - w.done);
    parts.push(
      w.required === 0
        ? describeSchedule(w.schedule)
        : left === 0
          ? `Норма выполнена: ${w.done} из ${w.required} ${windowLabel(w.schedule)}`
          : `${w.done} из ${w.required} ${windowLabel(w.schedule)} · осталось ${left}`,
    );
    chip = streakChip(currentStreak, false);
  } else if (currentStreak > 0) {
    chip = streakChip(currentStreak, true);
  } else if (habit.type === "numeric") {
    parts.push(habit.unit || "Введите число");
  } else {
    parts.push("Нажмите, чтобы отметить");
  }
  return { text: parts.join(" · "), chip };
}

function todayItemHtml(info, tKey, justCompleted) {
  const { habit, entries } = info;
  const value = entries[tKey];
  const done = isDayComplete(habit, value, tKey);
  const checkClass = `today-check${justCompleted.has(habit.id) ? " just-completed" : ""}`;
  const itemFresh = justCompleted.has(habit.id) ? " just-completed" : "";
  const avatar = todayAvatarIcon(habit);
  const st = todayStatus(info, tKey);
  const status = `<div class="today-item-streak">${st.chip}${st.text ? `<span>${escapeHtml(st.text)}</span>` : ""}</div>`;
  const checkIcon = icon("check", "today-check-icon");
  if (habit.type === "boolean") {
    return `
      <li class="today-item is-tappable ${done ? "is-done" : ""}${itemFresh}" data-habit-id="${habit.id}" data-type="boolean">
        ${avatar}
        <div class="today-item-body">
          <div class="today-item-name">${escapeHtml(habit.name)}</div>
          ${status}
        </div>
        <button type="button" class="${checkClass}" data-action="toggle" aria-pressed="${done}" aria-label="${done ? "Снять отметку" : "Отметить выполненной"}: ${escapeHtml(habit.name)}">${checkIcon}</button>
      </li>`;
  }
  const total = getNumericTotal(value);
  const target = targetForDay(habit, tKey);
  const shown = value === undefined ? "" : formatNumber(total);
  const step = habit.quickStep || 1;
  const pct = target ? Math.min(100, Math.round((total / target) * 100)) : 0;
  const normLine = target
    ? `<div class="today-item-norm"><span>${formatNumber(total)} / ${formatNumber(target)}${habit.unit ? ` ${escapeHtml(habit.unit)}` : ""}</span><span class="today-item-meter" aria-hidden="true"><span class="today-item-meter-fill" style="width:${pct}%"></span></span></div>`
    : "";
  return `
    <li class="today-item ${done ? "is-done" : ""}${itemFresh}" data-habit-id="${habit.id}" data-type="numeric" data-step="${step}">
      ${avatar}
      <div class="today-item-body">
        <div class="today-item-name">${escapeHtml(habit.name)}</div>
        ${status}
        ${normLine}
      </div>
      <div class="quick-stepper">
        <button type="button" class="quick-btn" data-action="minus" aria-label="Уменьшить на ${formatNumber(step)}" ${total > 0 ? "" : "disabled"}>−</button>
        <input class="today-item-input" type="number" min="0" step="any" inputmode="decimal" data-action="number" value="${shown}" data-initial="${shown}" placeholder="0" aria-label="Значение за сегодня"${Array.isArray(value) ? ` title="Подходы: ${value.join(" + ")}"` : ""} />
        <button type="button" class="quick-btn quick-btn-plus" data-action="plus" aria-label="Добавить ${formatNumber(step)}">+${formatNumber(step)}</button>
      </div>
      <button type="button" class="${checkClass}" data-action="toggle" aria-hidden="true" tabindex="-1">${checkIcon}</button>
    </li>`;
}

function formatNumber(n) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/**
 * New value after a quick-button tap: per-set entries ("подходы") get a new
 * set (+) or lose their last one (−); a single number moves by the step,
 * never below zero.
 */
export function quickStepValue(value, step, direction) {
  if (Array.isArray(value)) {
    if (direction > 0) return [...value, step];
    return value.slice(0, -1);
  }
  const current = typeof value === "number" ? value : 0;
  const next = Math.round((current + direction * step) * 1000) / 1000;
  return next > 0 ? next : null;
}

function wireTodayList(container, stats, tKey) {
  container.querySelectorAll(".today-item").forEach((item) => {
    const habitId = item.dataset.habitId;
    const type = item.dataset.type;

    if (type === "boolean") {
      const toggle = () => setEntry(habitId, tKey, !item.classList.contains("is-done"));
      item.querySelector('[data-action="toggle"]').addEventListener("click", (e) => {
        e.stopPropagation();
        toggle();
      });
      // V59: the whole card is the tap target — the round check stays the
      // keyboard / screen-reader control.
      item.addEventListener("click", (e) => {
        if (e.target.closest("button, input, a")) return;
        toggle();
      });
    } else {
      const input = item.querySelector('[data-action="number"]');
      const step = Number(item.dataset.step) || 1;
      const current = () => getEntriesForHabit(habitId)[tKey];
      item.querySelector('[data-action="plus"]').addEventListener("click", () => setEntry(habitId, tKey, quickStepValue(current(), step, 1)));
      item.querySelector('[data-action="minus"]').addEventListener("click", () => setEntry(habitId, tKey, quickStepValue(current(), step, -1)));
      // Only an actual edit is saved: focusing and leaving the field must
      // never touch the stored value (it may be a list of sets shown as
      // their total).
      const commit = () => {
        const raw = input.value.trim();
        if (raw === input.dataset.initial) return;
        input.dataset.initial = raw;
        if (raw === "") {
          setEntry(habitId, tKey, null);
          return;
        }
        const num = Number(raw);
        if (!Number.isNaN(num) && num >= 0) setEntry(habitId, tKey, num);
      };
      input.addEventListener("change", commit);
      input.addEventListener("blur", commit);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          input.blur();
        }
      });
    }
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
