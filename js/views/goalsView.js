// "Цели" (stage 1): goals for a month or a year, independent of habits and
// of the mountain. Current goals can be ticked off or moved forward; goals
// of periods that already ended are read-only history (they can still be
// deleted or repeated in the current period).

import { getGoals, addGoal, updateGoal, deleteGoal, toggleGoalDone, addGoalProgress, setGoalProgress, repeatGoal } from "../state/goals.js";
import { goalFraction, periodKeyFor, periodLabel, periodStatus, formatAmount } from "../logic/goals.js";
import { openModal, openConfirm } from "../components/modal.js";
import { renderSectionSwitch } from "../components/sectionSwitch.js";
import { showToast } from "../components/toast.js";
import { icon, emptyArt } from "../icons.js";

let showHistory = false;

export function renderGoalsView(container) {
  const goals = getGoals();
  const now = new Date();
  const monthKeyNow = periodKeyFor("month", now);
  const yearKeyNow = periodKeyFor("year", now);
  const current = goals.filter((g) => periodStatus(g, now) === "current");
  const future = goals.filter((g) => periodStatus(g, now) === "future");
  const past = goals.filter((g) => periodStatus(g, now) === "past");
  const monthGoals = current.filter((g) => g.period === "month");
  const yearGoals = current.filter((g) => g.period === "year");

  container.innerHTML = `
    <section class="view goals-view">
      <div class="view-header"><div class="habits-title"><h1>Цели</h1></div></div>
      ${renderSectionSwitch("goals")}

      ${goals.length === 0 ? emptyHtml() : ""}

      ${groupHtml(`Цели на ${periodLabel("month", monthKeyNow).toLowerCase()}`, monthGoals, "month")}
      ${groupHtml(`Цели на ${yearKeyNow} год`, yearGoals, "year")}
      ${future.length ? groupHtml("Запланировано на будущее", sortByPeriod(future), null, true) : ""}

      ${
        past.length
          ? `<button type="button" class="btn btn-block goals-history-toggle" data-action="toggle-history">
               ${showHistory ? "Скрыть историю" : `История целей (${past.length})`}
             </button>
             ${showHistory ? historyHtml(past) : ""}`
          : ""
      }
    </section>
    <button type="button" class="fab" id="add-goal-fab" aria-label="Добавить цель">${icon("plus")}</button>
  `;

  container.querySelector("#add-goal-fab").addEventListener("click", () => openGoalModal(null));
  container.querySelector('[data-action="toggle-history"]')?.addEventListener("click", () => {
    showHistory = !showHistory;
    renderGoalsView(container);
  });
  container.querySelectorAll("[data-add-period]").forEach((btn) =>
    btn.addEventListener("click", () => openGoalModal(null, btn.dataset.addPeriod)),
  );
  wireGoalCards(container);
}

function sortByPeriod(list) {
  return [...list].sort((a, b) => (a.periodKey < b.periodKey ? -1 : a.periodKey > b.periodKey ? 1 : 0));
}

function emptyHtml() {
  return `
    <div class="empty-state card">
      ${emptyArt("target")}
      <p>Целей пока нет. Добавьте цель на месяц или на год — например, «Пройти плановый осмотр» или «Прочитать 3 книги».</p>
    </div>`;
}

function groupHtml(title, goals, period, showPeriod = false) {
  if (!goals.length && !period) return "";
  return `
    <h3 class="section-heading">${title}</h3>
    ${
      goals.length
        ? `<ul class="goal-list">${goals.map((g) => goalCardHtml(g, { showPeriod })).join("")}</ul>`
        : `<button type="button" class="btn btn-block goal-add-inline" data-add-period="${period}">+ Добавить цель на ${period === "year" ? "год" : "месяц"}</button>`
    }`;
}

function historyHtml(past) {
  const byPeriod = new Map();
  for (const g of sortByPeriod(past).reverse()) {
    const key = `${g.period}:${g.periodKey}`;
    if (!byPeriod.has(key)) byPeriod.set(key, []);
    byPeriod.get(key).push(g);
  }
  return [...byPeriod.values()]
    .map((list) => {
      const done = list.filter((g) => g.completedAt).length;
      return `
        <h4 class="today-group-title">${periodLabel(list[0].period, list[0].periodKey)} · выполнено ${done} из ${list.length}</h4>
        <ul class="goal-list is-history">${list.map((g) => goalCardHtml(g, { readOnly: true })).join("")}</ul>`;
    })
    .join("");
}

function goalCardHtml(goal, { readOnly = false, showPeriod = false } = {}) {
  const fraction = goalFraction(goal);
  const done = !!goal.completedAt;
  const qty = goal.kind === "quantity";
  const amount = qty ? `${formatAmount(goal.progress)} из ${formatAmount(goal.target || 0)}${goal.unit ? ` ${escapeHtml(goal.unit)}` : ""}` : "";
  return `
    <li class="card goal-card ${done ? "is-done" : ""}" data-goal-id="${goal.id}">
      <div class="goal-card-main">
        ${
          readOnly || qty
            ? `<span class="goal-status" aria-hidden="true">${done ? icon("check") : qty ? `${Math.round(fraction * 100)}%` : "—"}</span>`
            : `<button type="button" class="today-check goal-check" data-action="toggle" aria-label="${done ? "Снять отметку" : "Отметить выполненной"}">${icon("check", "today-check-icon")}</button>`
        }
        <div class="goal-card-body">
          <div class="goal-title">${escapeHtml(goal.title)}</div>
          ${showPeriod ? `<div class="goal-meta">${periodLabel(goal.period, goal.periodKey)}</div>` : ""}
          ${goal.note ? `<div class="goal-meta">${escapeHtml(goal.note)}</div>` : ""}
          ${qty ? `<div class="goal-meta">${amount}</div><div class="goal-bar"><span style="width:${Math.round(fraction * 100)}%"></span></div>` : ""}
        </div>
        <button type="button" class="goal-more" data-action="menu" aria-label="Действия с целью">⋯</button>
      </div>
      ${
        qty && !readOnly
          ? `<div class="goal-actions">
               <button type="button" class="quick-btn" data-action="minus" ${goal.progress > 0 ? "" : "disabled"} aria-label="Уменьшить">−1</button>
               <button type="button" class="quick-btn quick-btn-plus" data-action="plus" aria-label="Добавить">+1</button>
               <button type="button" class="btn goal-set-btn" data-action="set">Указать…</button>
             </div>`
          : ""
      }
    </li>`;
}

function wireGoalCards(container) {
  container.querySelectorAll(".goal-card").forEach((card) => {
    const id = card.dataset.goalId;
    card.querySelector('[data-action="toggle"]')?.addEventListener("click", () => {
      const goal = toggleGoalDone(id);
      if (goal?.completedAt) showToast("🎯 Цель выполнена!");
    });
    card.querySelector('[data-action="plus"]')?.addEventListener("click", () => {
      const before = getGoals().find((g) => g.id === id);
      const goal = addGoalProgress(id, 1);
      if (goal?.completedAt && !before?.completedAt) showToast("🎯 Цель выполнена!");
    });
    card.querySelector('[data-action="minus"]')?.addEventListener("click", () => addGoalProgress(id, -1));
    card.querySelector('[data-action="set"]')?.addEventListener("click", () => openProgressModal(id));
    card.querySelector('[data-action="menu"]').addEventListener("click", () => openGoalMenu(id));
  });
}

function openGoalMenu(id) {
  const goal = getGoals().find((g) => g.id === id);
  if (!goal) return;
  const past = periodStatus(goal) === "past";
  openModal({
    title: escapeHtml(goal.title),
    bodyHtml: `
      <p class="modal-message">${periodLabel(goal.period, goal.periodKey)}${goal.completedAt ? " · выполнена" : past ? " · не выполнена" : ""}</p>
      <div class="modal-actions">
        ${past ? "" : `<button type="button" class="btn btn-block" data-act="edit">Изменить</button>`}
        <button type="button" class="btn btn-block" data-act="repeat">${past ? "Повторить в текущем периоде" : "Повторить в следующем периоде"}</button>
        <button type="button" class="btn btn-danger btn-block" data-act="delete">Удалить</button>
      </div>`,
    onMount: (sheet, close) => {
      sheet.querySelector('[data-act="edit"]')?.addEventListener("click", () => {
        close();
        openGoalModal(goal);
      });
      sheet.querySelector('[data-act="repeat"]').addEventListener("click", () => {
        close();
        const copy = repeatGoal(id);
        if (copy) showToast(`Цель добавлена: ${periodLabel(copy.period, copy.periodKey)}`);
      });
      sheet.querySelector('[data-act="delete"]').addEventListener("click", () => {
        openConfirm({
          title: "Удалить цель?",
          message: `Цель «${escapeHtml(goal.title)}» будет удалена вместе с её прогрессом.`,
          confirmLabel: "Удалить",
          danger: true,
          onConfirm: () => deleteGoal(id),
        });
      });
    },
  });
}

function openProgressModal(id) {
  const goal = getGoals().find((g) => g.id === id);
  if (!goal) return;
  openModal({
    title: "Прогресс цели",
    bodyHtml: `
      <div class="field">
        <label for="goal-progress-input">${escapeHtml(goal.title)} — сколько уже${goal.unit ? ` (${escapeHtml(goal.unit)})` : ""}</label>
        <input type="number" id="goal-progress-input" min="0" step="any" inputmode="decimal" value="${goal.progress}" />
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-primary btn-block" id="goal-progress-save">Сохранить</button></div>`,
    onMount: (sheet, close) => {
      const input = sheet.querySelector("#goal-progress-input");
      input.focus();
      sheet.querySelector("#goal-progress-save").addEventListener("click", () => {
        const value = Number(input.value);
        if (!Number.isFinite(value) || value < 0) return;
        setGoalProgress(id, value);
        close();
      });
    },
  });
}

function periodOptions(period) {
  const now = new Date();
  if (period === "year") {
    const y = now.getFullYear();
    return [y, y + 1, y + 2].map((v) => [String(v), `${v} год`]);
  }
  const out = [];
  for (let i = 0; i < 13; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const key = periodKeyFor("month", d);
    out.push([key, periodLabel("month", key)]);
  }
  return out;
}

export function openGoalModal(goal, presetPeriod = "month") {
  let period = goal?.period || presetPeriod;
  let kind = goal?.kind || "simple";
  const periodSelectHtml = (p, selected) =>
    periodOptions(p)
      .map(([key, label]) => `<option value="${key}" ${key === selected ? "selected" : ""}>${label}</option>`)
      .join("");

  openModal({
    title: goal ? "Изменить цель" : "Новая цель",
    bodyHtml: `
      <form id="goal-form" novalidate>
        <div class="field">
          <label for="goal-title">Цель</label>
          <input type="text" id="goal-title" maxlength="120" placeholder="Например, Пройти плановый осмотр" value="${goal ? escapeHtml(goal.title) : ""}" />
        </div>
        <div class="field">
          <label>Срок</label>
          <div class="segmented" id="goal-period">
            <button type="button" data-value="month" class="${period === "month" ? "is-active" : ""}">Месяц</button>
            <button type="button" data-value="year" class="${period === "year" ? "is-active" : ""}">Год</button>
          </div>
        </div>
        <div class="field">
          <label for="goal-period-key">Период</label>
          <select id="goal-period-key" class="field-select">${periodSelectHtml(period, goal?.periodKey || periodKeyFor(period))}</select>
        </div>
        <div class="field">
          <label>Тип</label>
          <div class="segmented" id="goal-kind">
            <button type="button" data-value="simple" class="${kind === "simple" ? "is-active" : ""}">Выполнить ✓</button>
            <button type="button" data-value="quantity" class="${kind === "quantity" ? "is-active" : ""}">Количество #</button>
          </div>
        </div>
        <div class="field-row" id="goal-quantity-fields" ${kind === "quantity" ? "" : "hidden"}>
          <div class="field">
            <label for="goal-target">Сколько</label>
            <input type="number" id="goal-target" min="0" step="any" inputmode="decimal" value="${goal?.target ?? ""}" placeholder="10" />
          </div>
          <div class="field">
            <label for="goal-unit">Единица</label>
            <input type="text" id="goal-unit" maxlength="20" value="${goal?.unit ? escapeHtml(goal.unit) : ""}" placeholder="раз, книг, км" />
          </div>
        </div>
        <div class="field">
          <label for="goal-note">Заметка</label>
          <textarea id="goal-note" maxlength="300" placeholder="Необязательно">${goal?.note ? escapeHtml(goal.note) : ""}</textarea>
        </div>
        <p class="form-hint is-error" data-role="form-error" hidden></p>
        <div class="modal-actions"><button type="submit" class="btn btn-primary btn-block">${goal ? "Сохранить" : "Добавить цель"}</button></div>
      </form>`,
    onMount: (sheet, close) => {
      const periodKeySelect = sheet.querySelector("#goal-period-key");
      const qtyFields = sheet.querySelector("#goal-quantity-fields");
      const error = sheet.querySelector('[data-role="form-error"]');
      sheet.querySelectorAll("#goal-period button").forEach((btn) =>
        btn.addEventListener("click", () => {
          period = btn.dataset.value;
          sheet.querySelectorAll("#goal-period button").forEach((b) => b.classList.toggle("is-active", b === btn));
          periodKeySelect.innerHTML = periodSelectHtml(period, periodKeyFor(period));
        }),
      );
      sheet.querySelectorAll("#goal-kind button").forEach((btn) =>
        btn.addEventListener("click", () => {
          kind = btn.dataset.value;
          sheet.querySelectorAll("#goal-kind button").forEach((b) => b.classList.toggle("is-active", b === btn));
          qtyFields.hidden = kind !== "quantity";
        }),
      );
      sheet.querySelector("#goal-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const title = sheet.querySelector("#goal-title").value.trim();
        const target = Number(sheet.querySelector("#goal-target").value);
        const fail = (text) => {
          error.textContent = text;
          error.hidden = false;
        };
        if (!title) return fail("Введите цель");
        if (kind === "quantity" && !(target > 0)) return fail("Укажите количество — число больше нуля");
        const fields = {
          title,
          note: sheet.querySelector("#goal-note").value,
          period,
          periodKey: periodKeySelect.value,
          kind,
          target: kind === "quantity" ? target : null,
          unit: kind === "quantity" ? sheet.querySelector("#goal-unit").value : "",
        };
        if (goal) updateGoal(goal.id, fields);
        else addGoal(fields);
        close();
      });
    },
  });
}

/** Compact block for the Прогресс screen: this month's and year's goals at a glance. */
export function goalsSummaryHtml(goals, now = new Date()) {
  const current = goals.filter((g) => periodStatus(g, now) === "current");
  if (!current.length) return "";
  const done = current.filter((g) => g.completedAt).length;
  const rows = current
    .slice(0, 4)
    .map(
      (g) => `
        <li class="month-habits-summary-row">
          <span class="goal-mini-status" aria-hidden="true">${g.completedAt ? "✓" : g.kind === "quantity" ? `${Math.round(goalFraction(g) * 100)}%` : "○"}</span>
          <span class="month-habits-summary-name">${escapeHtml(g.title)}</span>
          <span class="month-habits-summary-value">${g.period === "year" ? "год" : "месяц"}</span>
        </li>`,
    )
    .join("");
  return `
    <h3 class="section-heading">Цели · выполнено ${done} из ${current.length}</h3>
    <a class="card month-habits-summary summary-link" href="#/goals">
      <ul class="month-habits-summary-list">${rows}</ul>
      ${current.length > 4 ? `<p class="goal-meta">и ещё ${current.length - 4}…</p>` : ""}
    </a>`;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
