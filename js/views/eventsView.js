// "События" (stage 1): planned events and procedures the user schedules for
// themselves — one-off or repeating. Mark done, skip, move one occurrence,
// undo the last action, see the history. The app adds no medical advice:
// it only keeps the dates the user chose.

import { getEvents, addEvent, updateEvent, completeEvent, skipEvent, moveEvent, undoLastEventAction, deleteEvent } from "../state/events.js";
import { describeRepeat, eventStatus, relativeDayText, REPEAT_UNITS } from "../logic/events.js";
import { formatDayMonth, todayKey, addDaysToKey, editableDateRange } from "../logic/dateUtils.js";
import { openModal, openConfirm } from "../components/modal.js";
import { renderSectionSwitch } from "../components/sectionSwitch.js";
import { showToast } from "../components/toast.js";
import { icon, emptyArt } from "../icons.js";

let showDone = false;

function byDate(a, b) {
  return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
}

export function renderEventsView(container) {
  const today = todayKey();
  const events = getEvents();
  const open = events.filter((e) => !e.completedAt).sort(byDate);
  const overdue = open.filter((e) => e.date < today);
  const todayList = open.filter((e) => e.date === today);
  const soon = open.filter((e) => e.date > today && e.date <= addDaysToKey(today, 30));
  const later = open.filter((e) => e.date > addDaysToKey(today, 30));
  const closed = events.filter((e) => e.completedAt);
  const historyCount = events.reduce((n, e) => n + e.history.length, 0);

  container.innerHTML = `
    <section class="view events-view">
      <div class="view-header"><div class="habits-title"><h1>События</h1></div></div>
      ${renderSectionSwitch("events")}
      ${events.length === 0 ? emptyHtml() : ""}
      ${listHtml("Просрочено", overdue)}
      ${listHtml("Сегодня", todayList)}
      ${listHtml("Ближайшие 30 дней", soon)}
      ${listHtml("Позже", later)}
      ${
        closed.length || historyCount
          ? `<button type="button" class="btn btn-block goals-history-toggle" data-action="toggle-history">${showDone ? "Скрыть историю" : "История событий"}</button>
             ${showDone ? historyHtml(events) : ""}`
          : ""
      }
    </section>
    <button type="button" class="fab" id="add-event-fab" aria-label="Добавить событие">${icon("plus")}</button>
  `;

  container.querySelector("#add-event-fab").addEventListener("click", () => openEventModal(null));
  container.querySelector('[data-action="toggle-history"]')?.addEventListener("click", () => {
    showDone = !showDone;
    renderEventsView(container);
  });
  wireEventCards(container);
}

function emptyHtml() {
  return `
    <div class="empty-state card">
      ${emptyArt("calendar")}
      <p>Добавьте то, что важно не забыть: визит к врачу, анализы, процедуру. Можно один раз или с повтором — например, раз в полгода.</p>
    </div>`;
}

function listHtml(title, list) {
  if (!list.length) return "";
  return `
    <h3 class="section-heading">${title}</h3>
    <ul class="goal-list">${list.map((e) => eventCardHtml(e)).join("")}</ul>`;
}

export function eventCardHtml(event, { compact = false } = {}) {
  const status = eventStatus(event);
  const when = `${formatDayMonth(event.date, event.date.slice(0, 4) !== todayKey().slice(0, 4))} · ${relativeDayText(event.date)}`;
  return `
    <li class="card goal-card event-card is-${status}" data-event-id="${event.id}">
      <div class="goal-card-main">
        <button type="button" class="today-check goal-check" data-action="done" aria-label="Отметить выполненным"></button>
        <div class="goal-card-body">
          <div class="goal-title">${escapeHtml(event.title)}</div>
          <div class="goal-meta event-when">${when}</div>
          ${compact ? "" : `<div class="goal-meta">${describeRepeat(event.repeat)}${event.note ? ` · ${escapeHtml(event.note)}` : ""}</div>`}
        </div>
        ${compact ? "" : `<button type="button" class="goal-more" data-action="menu" aria-label="Действия с событием">⋯</button>`}
      </div>
    </li>`;
}

export function wireEventCards(container) {
  container.querySelectorAll(".event-card").forEach((card) => {
    const id = card.dataset.eventId;
    card.querySelector('[data-action="done"]').addEventListener("click", () => openDoneModal(id));
    card.querySelector('[data-action="menu"]')?.addEventListener("click", () => openEventMenu(id));
  });
}

function findEvent(id) {
  return getEvents().find((e) => e.id === id);
}

// Done "today" by default; the date can be set to an earlier day (e.g. it
// was done yesterday and only marked now) — but not to the future.
function openDoneModal(id) {
  const event = findEvent(id);
  if (!event) return;
  const today = todayKey();
  openModal({
    title: "Отметить выполненным",
    bodyHtml: `
      <p class="modal-message">${escapeHtml(event.title)} — запланировано на ${formatDayMonth(event.date)}.</p>
      <div class="field">
        <label for="event-done-date">Когда выполнено</label>
        <input type="date" id="event-done-date" max="${today}" value="${today}" />
      </div>
      ${event.repeat ? `<p class="form-hint">Следующая дата будет рассчитана по графику: ${describeRepeat(event.repeat).toLowerCase()}.</p>` : ""}
      <div class="modal-actions"><button type="button" class="btn btn-primary btn-block" id="event-done-save">Выполнено</button></div>`,
    onMount: (sheet, close) => {
      sheet.querySelector("#event-done-save").addEventListener("click", () => {
        const date = sheet.querySelector("#event-done-date").value || today;
        const saved = completeEvent(id, date > today ? today : date);
        close();
        if (saved) showToast(saved.completedAt ? "✓ Выполнено" : `✓ Выполнено. Следующий раз — ${formatDayMonth(saved.date, true)}`);
      });
    },
  });
}

function openEventMenu(id) {
  const event = findEvent(id);
  if (!event) return;
  const last = event.history.at(-1);
  openModal({
    title: escapeHtml(event.title),
    bodyHtml: `
      <p class="modal-message">${formatDayMonth(event.date, true)} · ${describeRepeat(event.repeat)}</p>
      <div class="modal-actions">
        <button type="button" class="btn btn-block" data-act="move">Перенести</button>
        <button type="button" class="btn btn-block" data-act="skip">${event.repeat ? "Пропустить этот раз" : "Отменить (пропустить)"}</button>
        <button type="button" class="btn btn-block" data-act="edit">Изменить</button>
        ${last ? `<button type="button" class="btn btn-block" data-act="undo">Отменить последнее действие</button>` : ""}
        <button type="button" class="btn btn-danger btn-block" data-act="delete">Удалить</button>
      </div>
      ${event.history.length ? `<h4 class="today-group-title">История</h4><ul class="event-history">${historyItemsHtml(event)}</ul>` : ""}`,
    onMount: (sheet, close) => {
      sheet.querySelector('[data-act="move"]').addEventListener("click", () => {
        close();
        openMoveModal(id);
      });
      sheet.querySelector('[data-act="skip"]').addEventListener("click", () => {
        close();
        const saved = skipEvent(id);
        if (saved && !saved.completedAt) showToast(`Пропущено. Следующий раз — ${formatDayMonth(saved.date, true)}`);
      });
      sheet.querySelector('[data-act="edit"]').addEventListener("click", () => {
        close();
        openEventModal(findEvent(id));
      });
      sheet.querySelector('[data-act="undo"]')?.addEventListener("click", () => {
        close();
        undoLastEventAction(id);
        showToast("Последнее действие отменено");
      });
      sheet.querySelector('[data-act="delete"]').addEventListener("click", () => {
        openConfirm({
          title: "Удалить событие?",
          message: `«${escapeHtml(event.title)}» и его история будут удалены.`,
          confirmLabel: "Удалить",
          danger: true,
          onConfirm: () => deleteEvent(id),
        });
      });
    },
  });
}

function openMoveModal(id) {
  const event = findEvent(id);
  if (!event) return;
  openModal({
    title: "Перенести",
    bodyHtml: `
      <p class="modal-message">${escapeHtml(event.title)} — сейчас ${formatDayMonth(event.date, true)}.${event.repeat ? " Переносится только этот раз, график повторов не меняется." : ""}</p>
      <div class="field">
        <label for="event-move-date">Новая дата</label>
        <input type="date" id="event-move-date" value="${addDaysToKey(event.date < todayKey() ? todayKey() : event.date, 1)}" />
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-primary btn-block" id="event-move-save">Перенести</button></div>`,
    onMount: (sheet, close) => {
      sheet.querySelector("#event-move-save").addEventListener("click", () => {
        const date = sheet.querySelector("#event-move-date").value;
        if (!date) return;
        moveEvent(id, date);
        close();
        showToast(`Перенесено на ${formatDayMonth(date, true)}`);
      });
    },
  });
}

function historyItemsHtml(event) {
  return [...event.history]
    .reverse()
    .map((h) => {
      const text =
        h.status === "done"
          ? `✓ Выполнено ${formatDayMonth(h.doneDate, true)}${h.doneDate !== h.plannedDate ? ` (план: ${formatDayMonth(h.plannedDate)})` : ""}`
          : h.status === "skipped"
            ? `⤼ Пропущено (план: ${formatDayMonth(h.plannedDate, true)})`
            : `→ Перенесено с ${formatDayMonth(h.plannedDate)} на ${formatDayMonth(h.movedTo, true)}`;
      return `<li>${text}</li>`;
    })
    .join("");
}

function historyHtml(events) {
  const items = events
    .flatMap((e) => e.history.filter((h) => h.status !== "moved").map((h) => ({ e, h })))
    .sort((a, b) => ((a.h.doneDate || a.h.plannedDate) < (b.h.doneDate || b.h.plannedDate) ? 1 : -1));
  if (!items.length) return `<p class="form-hint">Пока нет выполненных или пропущенных событий.</p>`;
  return `
    <ul class="event-history card">
      ${items
        .map(({ e, h }) =>
          h.status === "done"
            ? `<li>✓ ${escapeHtml(e.title)} — ${formatDayMonth(h.doneDate, true)}</li>`
            : `<li>⤼ ${escapeHtml(e.title)} — пропущено (${formatDayMonth(h.plannedDate, true)})</li>`,
        )
        .join("")}
    </ul>`;
}

const REPEAT_LABELS = { day: "дней", week: "недель", month: "месяцев", year: "лет" };
const REPEAT_PRESETS = [
  ["none", "Однократно", null],
  ["week", "Каждую неделю", { every: 1, unit: "week" }],
  ["month", "Каждый месяц", { every: 1, unit: "month" }],
  ["quarter", "Раз в 3 месяца", { every: 3, unit: "month" }],
  ["half", "Раз в полгода", { every: 6, unit: "month" }],
  ["year", "Раз в год", { every: 1, unit: "year" }],
  ["custom", "Свой интервал", null],
];

function presetFor(repeat) {
  if (!repeat) return "none";
  const found = REPEAT_PRESETS.find(([, , r]) => r && r.every === repeat.every && r.unit === repeat.unit);
  return found ? found[0] : "custom";
}

export function openEventModal(event, presetDate = null) {
  let preset = presetFor(event?.repeat);
  let customUnit = event?.repeat?.unit || "month";
  const { minKey } = editableDateRange();
  openModal({
    title: event ? "Изменить событие" : "Новое событие",
    bodyHtml: `
      <form id="event-form" novalidate>
        <div class="field">
          <label for="event-title">Название</label>
          <input type="text" id="event-title" maxlength="120" placeholder="Например, Сдать анализы" value="${event ? escapeHtml(event.title) : ""}" />
        </div>
        <div class="field">
          <label for="event-date">${event ? "Ближайшая дата" : "Дата"}</label>
          <input type="date" id="event-date" min="${event ? "" : minKey}" value="${event?.date || presetDate || todayKey()}" />
        </div>
        <div class="field">
          <label>Повтор</label>
          <div class="unit-picker" id="event-repeat">
            ${REPEAT_PRESETS.map(([id, label]) => `<button type="button" class="unit-picker-item ${id === preset ? "is-active" : ""}" data-preset="${id}">${label}</button>`).join("")}
          </div>
        </div>
        <div class="field" id="event-custom" ${preset === "custom" ? "" : "hidden"}>
          <div class="inline-number">
            <span>Раз в</span>
            <input type="number" id="event-every" min="1" step="1" inputmode="numeric" value="${event?.repeat?.every || 2}" />
          </div>
          <div class="segmented" id="event-unit">
            ${REPEAT_UNITS.map((u) => `<button type="button" data-unit="${u}" class="${u === customUnit ? "is-active" : ""}">${REPEAT_LABELS[u]}</button>`).join("")}
          </div>
        </div>
        <div class="field">
          <label for="event-note">Заметка</label>
          <textarea id="event-note" maxlength="300" placeholder="Например, натощак, взять направление">${event?.note ? escapeHtml(event.note) : ""}</textarea>
        </div>
        ${event ? `<p class="form-hint">Новая дата или повтор начинают график заново с этой даты. История сохраняется.</p>` : ""}
        <p class="form-hint is-error" data-role="form-error" hidden></p>
        <div class="modal-actions"><button type="submit" class="btn btn-primary btn-block">${event ? "Сохранить" : "Добавить событие"}</button></div>
      </form>`,
    onMount: (sheet, close) => {
      const custom = sheet.querySelector("#event-custom");
      const error = sheet.querySelector('[data-role="form-error"]');
      sheet.querySelectorAll("#event-repeat [data-preset]").forEach((btn) =>
        btn.addEventListener("click", () => {
          preset = btn.dataset.preset;
          sheet.querySelectorAll("#event-repeat [data-preset]").forEach((b) => b.classList.toggle("is-active", b === btn));
          custom.hidden = preset !== "custom";
        }),
      );
      sheet.querySelectorAll("#event-unit [data-unit]").forEach((btn) =>
        btn.addEventListener("click", () => {
          customUnit = btn.dataset.unit;
          sheet.querySelectorAll("#event-unit [data-unit]").forEach((b) => b.classList.toggle("is-active", b === btn));
        }),
      );
      sheet.querySelector("#event-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const fail = (text) => {
          error.textContent = text;
          error.hidden = false;
        };
        const title = sheet.querySelector("#event-title").value.trim();
        const date = sheet.querySelector("#event-date").value;
        if (!title) return fail("Введите название");
        if (!date) return fail("Укажите дату");
        let repeat = REPEAT_PRESETS.find(([id]) => id === preset)?.[2] || null;
        if (preset === "custom") {
          const every = Number(sheet.querySelector("#event-every").value);
          if (!Number.isInteger(every) || every < 1) return fail("Интервал — целое число от 1");
          repeat = { every, unit: customUnit };
        }
        const note = sheet.querySelector("#event-note").value;
        const saved = event ? updateEvent(event.id, { title, note, date, repeat }) : addEvent({ title, note, date, repeat });
        if (!saved) return fail("Проверьте дату и интервал повтора");
        close();
      });
    },
  });
}

/** "Скоро" block for the Прогресс screen: overdue, today's and the next 7 days' events. */
export function upcomingEventsHtml(events, today = todayKey()) {
  const horizon = addDaysToKey(today, 7);
  const list = events.filter((e) => !e.completedAt && e.date <= horizon).sort(byDate);
  if (!list.length) return "";
  return `
    <h3 class="section-heading">События · ближайшие 7 дней</h3>
    <ul class="goal-list" id="upcoming-events">${list.slice(0, 5).map((e) => eventCardHtml(e, { compact: true })).join("")}</ul>
    ${list.length > 5 ? `<a class="summary-more" href="#/events">Все события (${list.length})</a>` : ""}`;
}

/** Events planned on `dateKey` (for the day summary). */
export function eventsOnDay(events, dateKey) {
  return events.filter((e) => (!e.completedAt && e.date === dateKey) || e.history.some((h) => h.status === "done" && h.doneDate === dateKey));
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
