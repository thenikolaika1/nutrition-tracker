// A once-per-month check: if the app is opened for the first time in a new
// calendar month, show a recap of how far up last month's mountain the
// user got before the mountain visually resets to 0% for the new month.
// This is a one-way ratchet (same pattern as achievements.js's unlock
// tracking) driven by meta.lastSeenMonth, so it fires exactly once per
// month transition, not on every render.

import { loadState, saveState } from "../state/storage.js";
import { getHistoryHabits } from "../state/habits.js";
import { getEntriesByHabit, scheduleOptions } from "../state/derive.js";
import { computeMonthMountainProgress, computeMonthStats, stageForProgress } from "../logic/progress.js";
import { archiveEndedMonthChallenges } from "../logic/challenges.js";
import { todayParts, prevMonth, monthKey, monthLabel } from "../logic/dateUtils.js";
import { openModal } from "./modal.js";

export function maybeShowMonthRecap() {
  const state = loadState();
  const today = todayParts();
  const currentKey = monthKey(today.year, today.month);
  const lastSeenKey = state.meta.lastSeenMonth;

  if (lastSeenKey && lastSeenKey !== currentKey) {
    const ended = prevMonth(today);
    archiveEndedMonthChallengesFor(ended);
    showRecap(ended);
  }

  if (lastSeenKey !== currentKey) {
    state.meta.lastSeenMonth = currentKey;
    saveState(state);
  }
}

/**
 * Recomputes the ended month's own challenge stats independently (not
 * whatever the app last happened to have cached) and hands them to
 * archiveEndedMonthChallenges() — completes anything that actually
 * cleared the bar but was never caught live, and records the rest as
 * unfinished attempts (see js/logic/challenges.js). Runs regardless of
 * whether there's anything to recap-show below, since a habit-free month
 * still needs its (trivially all-zero) challenge state settled — cheap
 * either way, and keeps this the one place month-end bookkeeping happens.
 */
function archiveEndedMonthChallengesFor({ year, month }) {
  const habits = getHistoryHabits();
  if (habits.length === 0) return;
  const entriesByHabit = getEntriesByHabit(habits);
  const endedMonthStats = computeMonthStats(year, month, habits, entriesByHabit, loadState().meta.firstAscentStart, scheduleOptions());
  archiveEndedMonthChallenges(endedMonthStats, monthKey(year, month));
}

function showRecap({ year, month }) {
  const habits = getHistoryHabits();
  if (habits.length === 0) return; // nothing was tracked last month, nothing to recap

  const entriesByHabit = getEntriesByHabit(habits);
  const progress = computeMonthMountainProgress(year, month, habits, entriesByHabit, loadState().meta.firstAscentStart, scheduleOptions());
  const pct = Math.round(progress * 100);
  const stage = stageForProgress(progress);
  const reachedSummit = progress >= 1;

  const resultLine = reachedSummit
    ? "🚩 Вершина покорена! Отличная стабильность весь месяц."
    : `Вы поднялись до этапа «${stage.label}». В этот раз до вершины не хватило — но гора уже ждёт нового восхождения.`;

  openModal({
    title: `Итоги месяца: ${monthLabel(year, month)}`,
    bodyHtml: `
      <p class="month-recap-pct">${pct}%</p>
      <p class="modal-message">${resultLine}</p>
      <p class="modal-message">Новый месяц — новая гора: прогресс обнулился, восхождение начинается заново.</p>
      <div class="modal-actions">
        <button type="button" class="btn btn-primary btn-block" id="recap-ok">Начать новый месяц</button>
      </div>
    `,
    onMount: (sheet, close) => {
      sheet.querySelector("#recap-ok").addEventListener("click", close);
    },
  });
}
