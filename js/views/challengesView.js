import { assignAwards, challengeAwardHtml } from "../challengeAwards.js";
import { getAppStats } from "../state/derive.js";
import { CHALLENGE_POOL, DIFFICULTY_META, DIFFICULTY_RANK, pickMonthlyChallenges, isChallengeDoneThisMonth, getChallengeProgress } from "../logic/challenges.js";
import { todayParts, monthKey, monthLabel } from "../logic/dateUtils.js";
import { openModal } from "../components/modal.js";
import { showToast } from "../components/toast.js";
import { icon } from "../icons.js";
import { challengeRing } from "../badges.js";
import { escapeHtml } from "../logic/escape.js";

export function renderChallengesView(container) {
  const { newlyCompletedChallenges, monthStats } = getAppStats();

  if (newlyCompletedChallenges.length > 0) {
    const first = CHALLENGE_POOL.find((c) => c.id === newlyCompletedChallenges[0]);
    showToast(`🏅 Испытание пройдено: ${first ? first.title : ""}`);
  }

  const t = todayParts();
  const currentMonthKey = monthKey(t.year, t.month);
  // Sorted easy -> medium -> hard (stable, so same-tier challenges keep
  // pickMonthlyChallenges()'s own order) — the pool's picked-per-month
  // order has no relation to difficulty on its own.
  const active = pickMonthlyChallenges(currentMonthKey)
    .map((challenge) => challenge.descriptionForMonth
      ? { ...challenge, description: challenge.descriptionForMonth(monthStats) }
      : challenge)
    .sort((a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty]);

  // One award per card, by meaning, never the same picture on two
  // neighbouring cards; depends only on this month's list (stable on reload).
  const awards = assignAwards(active.map((c) => c.id));

  const doneCount = active.filter((c) => isChallengeDoneThisMonth(c.id, currentMonthKey)).length;

  container.innerHTML = `
    <section class="view view--challenges">
      <div class="view-header">
        <div class="challenges-title">
          <h1>Испытай себя!</h1>
          <p class="mountain-month-subtitle">Испытания за ${monthLabel(t.year, t.month)} · обновляются 1-го числа</p>
        </div>
      </div>

      <div class="card challenge-summary">
        ${challengeRing(doneCount, active.length)}
        <div class="challenge-summary-body">
          <p class="challenge-summary-title">${summaryTitle(doneCount, active.length)}</p>
          <p class="challenge-summary-text">Выполняйте привычки — испытание засчитается автоматически, как только условие выполнится.</p>
        </div>
      </div>

      <div class="challenge-list">
        ${active.map((c) => challengeCardHtml(c, isChallengeDoneThisMonth(c.id, currentMonthKey), monthStats, awards[c.id])).join("")}
      </div>
    </section>
  `;

  container.querySelectorAll(".challenge-card").forEach((card) => {
    card.addEventListener("click", () => {
      const challenge = active.find((c) => c.id === card.dataset.challengeId);
      if (challenge) openChallengeDetail(challenge, isChallengeDoneThisMonth(challenge.id, currentMonthKey), monthStats, awards[challenge.id]);
    });
  });
}

function summaryTitle(done, total) {
  if (!total) return "Испытаний пока нет";
  if (done === total) return "Все испытания месяца пройдены";
  if (done === 0) return `Пройдено 0 из ${total}`;
  return `Пройдено ${done} из ${total}`;
}

function challengeCardHtml(challenge, done, monthStats, award) {
  // V61 compact card — since V62 the picture on the left is the
  // challenge's award (cup, crown, star, shield, lightning; see
  // challengeAwards.js), with a check once it is done; title + difficulty,
  // the full description and the progress line on the right.
  const pct = done ? 1 : getChallengeProgress(challenge, monthStats);
  const diff = DIFFICULTY_META[challenge.difficulty];
  const pctText = done ? "Выполнено" : `${Math.round(pct * 100)}%`;
  return `
    <div class="card challenge-card ${done ? "is-done" : ""}" data-challenge-id="${escapeHtml(challenge.id)}" role="button" tabindex="0">
      <span class="challenge-card-art" aria-hidden="true">${challengeAwardHtml(challenge.id, "card", award)}${done ? `<span class="challenge-card-done">${icon("check")}</span>` : ""}</span>
      <div class="challenge-card-main">
        <div class="challenge-card-head">
          <div class="challenge-card-title">${challenge.title}</div>
          <span class="challenge-difficulty-badge ${diff.className}"><span class="challenge-difficulty-dot"></span>${diff.label}</span>
        </div>
        <div class="challenge-card-desc">${challenge.description}</div>
        <div class="challenge-card-progress">
          <span class="challenge-card-bar" aria-hidden="true"><span class="challenge-card-bar-fill" style="width: ${Math.round(pct * 100)}%"></span></span>
          <span class="challenge-card-pct">${pctText}</span>
        </div>
      </div>
    </div>`;
}

function openChallengeDetail(challenge, done, monthStats, award) {
  const pct = Math.round((done ? 1 : getChallengeProgress(challenge, monthStats)) * 100);
  openModal({
    title: challenge.title,
    bodyHtml: `
      <div class="challenge-detail-art" aria-hidden="true">${challengeAwardHtml(challenge.id, "banner", award)}</div>
      <div class="challenge-detail-progress${done ? " is-done" : ""}" aria-hidden="true">
        <div class="challenge-detail-progress-track"><span class="challenge-detail-progress-fill" style="width: ${pct}%"></span></div>
        <span class="challenge-detail-progress-pct">${pct}%</span>
      </div>
      <p class="modal-message">${challenge.description}</p>
      <p class="modal-message">${
        done
          ? "🏅 Это испытание уже пройдено в этом месяце — оно сохранено в разделе «Достижения»."
          : `Выполняйте привычки в течение месяца — испытание засчитается автоматически, как только условие выполнится. Текущий прогресс: ${pct}%.`
      }</p>
    `,
    onMount: () => {},
  });
}
