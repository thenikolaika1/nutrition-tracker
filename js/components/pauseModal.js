// "Поставить на паузу" — for one habit or for all of them (stage 1). The
// user picks the period; the pause ends by itself after the last day and
// can be ended early. Paused days don't count for or against anything.

import { openModal } from "./modal.js";
import { addDaysToKey, editableDateRange, formatDayMonth, todayKey } from "../logic/dateUtils.js";

const QUICK = [
  [3, "3 дня"],
  [7, "Неделя"],
  [14, "2 недели"],
  [30, "Месяц"],
];

/**
 * onSave(from, to) must return { ok } or { ok: false, error } (see
 * pauseError() in js/state/habits.js); the modal stays open on an error.
 */
export function openPauseModal({ title, intro, onSave }) {
  const today = todayKey();
  const { minKey } = editableDateRange();
  openModal({
    title,
    bodyHtml: `
      <p class="modal-message">${intro}</p>
      <div class="unit-picker pause-quick">
        ${QUICK.map(([d, l]) => `<button type="button" class="unit-picker-item" data-days="${d}">${l}</button>`).join("")}
      </div>
      <div class="date-range">
        <div class="field">
          <label for="pause-from">С</label>
          <input type="date" id="pause-from" min="${minKey}" value="${today}" />
        </div>
        <div class="field">
          <label for="pause-to">По (включительно)</label>
          <input type="date" id="pause-to" min="${minKey}" value="${addDaysToKey(today, 6)}" />
        </div>
      </div>
      <p class="form-hint" data-role="pause-summary"></p>
      <div class="modal-actions">
        <button type="button" class="btn btn-primary btn-block" id="pause-save">Поставить на паузу</button>
      </div>`,
    onMount: (sheet, close) => {
      const from = sheet.querySelector("#pause-from");
      const to = sheet.querySelector("#pause-to");
      const summary = sheet.querySelector('[data-role="pause-summary"]');
      const update = () => {
        summary.classList.remove("is-error");
        summary.textContent =
          from.value && to.value && from.value <= to.value
            ? `Пауза: ${formatDayMonth(from.value)} — ${formatDayMonth(to.value)}. С ${formatDayMonth(addDaysToKey(to.value, 1))} всё продолжится автоматически.`
            : "";
      };
      sheet.querySelectorAll("[data-days]").forEach((btn) =>
        btn.addEventListener("click", () => {
          if (!from.value) from.value = today;
          to.value = addDaysToKey(from.value, Number(btn.dataset.days) - 1);
          update();
        }),
      );
      from.addEventListener("change", update);
      to.addEventListener("change", update);
      sheet.querySelector("#pause-save").addEventListener("click", () => {
        const result = onSave(from.value, to.value);
        if (result?.ok) {
          close();
          return;
        }
        summary.textContent = result?.error || "Не удалось сохранить паузу";
        summary.classList.add("is-error");
      });
      update();
    },
  });
}

/** "На паузе до 12 декабря" / "Пауза с 15 по 20 декабря" for a pause, relative to today. */
export function pauseText(pause, today = todayKey()) {
  if (!pause) return "";
  if (pause.from <= today) return `На паузе до ${formatDayMonth(pause.to)} включительно`;
  return `Пауза с ${formatDayMonth(pause.from)} по ${formatDayMonth(pause.to)}`;
}
