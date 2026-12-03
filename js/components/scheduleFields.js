// Schedule picker for the habit form (stage 1): a preset list covering the
// common cases plus a fully custom "N раз в M дней/недель/месяцев". Every
// preset maps onto the single stored shape normalizeSchedule() accepts
// (js/logic/habitRules.js), so the form has no rules of its own.

import { describeSchedule, maxTimesFor, normalizeSchedule } from "../logic/habitRules.js";

const PRESETS = [
  { id: "daily", label: "Каждый день" },
  { id: "weekdays", label: "По дням недели" },
  { id: "week-n", label: "N раз в неделю" },
  { id: "month-n", label: "N раз в месяц" },
  { id: "every-days", label: "Раз в несколько дней" },
  { id: "every-months", label: "Раз в несколько месяцев" },
  { id: "half-year", label: "Раз в полгода" },
  { id: "year", label: "Раз в год" },
  { id: "custom", label: "Своя периодичность" },
];

const WEEKDAYS = [
  [1, "Пн"],
  [2, "Вт"],
  [3, "Ср"],
  [4, "Чт"],
  [5, "Пт"],
  [6, "Сб"],
  [7, "Вс"],
];

/** Which preset (and its numbers) a stored schedule is shown as. */
export function presetForSchedule(schedule) {
  const s = normalizeSchedule(schedule);
  if (s.kind === "daily") return { id: "daily" };
  if (s.kind === "weekdays") return { id: "weekdays", days: s.days };
  const { times, every, unit } = s;
  if (unit === "week" && every === 1) return { id: "week-n", times };
  if (unit === "month" && every === 1) return { id: "month-n", times };
  if (times === 1 && unit === "day") return { id: "every-days", every };
  if (times === 1 && unit === "month" && every === 6) return { id: "half-year" };
  if (times === 1 && unit === "month" && every === 12) return { id: "year" };
  if (times === 1 && unit === "month") return { id: "every-months", every };
  return { id: "custom", times, every, unit };
}

export function scheduleFieldsHtml(schedule) {
  const p = presetForSchedule(schedule || { kind: "daily" });
  const days = p.days || [1, 3, 5];
  const unit = p.unit || "week";
  return `
    <div class="field" id="schedule-field">
      <label>Периодичность</label>
      <div class="unit-picker schedule-presets">
        ${PRESETS.map((x) => `<button type="button" class="unit-picker-item ${x.id === p.id ? "is-active" : ""}" data-preset="${x.id}">${x.label}</button>`).join("")}
      </div>
      <div class="schedule-detail" data-for="weekdays">
        <div class="weekday-picker">
          ${WEEKDAYS.map(([d, l]) => `<button type="button" class="weekday-toggle ${days.includes(d) ? "is-active" : ""}" data-day="${d}" aria-pressed="${days.includes(d)}">${l}</button>`).join("")}
        </div>
      </div>
      <div class="schedule-detail" data-for="week-n">
        <div class="inline-number"><input type="number" min="1" max="7" step="1" inputmode="numeric" data-input="week-times" value="${p.id === "week-n" ? p.times : 3}" /><span>раз в неделю</span></div>
      </div>
      <div class="schedule-detail" data-for="month-n">
        <div class="inline-number"><input type="number" min="1" max="28" step="1" inputmode="numeric" data-input="month-times" value="${p.id === "month-n" ? p.times : 4}" /><span>раз в месяц</span></div>
      </div>
      <div class="schedule-detail" data-for="every-days">
        <div class="inline-number"><span>Раз в</span><input type="number" min="2" max="365" step="1" inputmode="numeric" data-input="every-days" value="${p.id === "every-days" ? p.every : 2}" /><span>дн.</span></div>
      </div>
      <div class="schedule-detail" data-for="every-months">
        <div class="inline-number"><span>Раз в</span><input type="number" min="2" max="24" step="1" inputmode="numeric" data-input="every-months" value="${p.id === "every-months" ? p.every : 3}" /><span>мес.</span></div>
      </div>
      <div class="schedule-detail" data-for="custom">
        <div class="inline-number">
          <input type="number" min="1" step="1" inputmode="numeric" data-input="custom-times" value="${p.id === "custom" ? p.times : 2}" />
          <span>раз за</span>
          <input type="number" min="1" step="1" inputmode="numeric" data-input="custom-every" value="${p.id === "custom" ? p.every : 2}" />
        </div>
        <div class="segmented schedule-unit">
          ${[["day", "дней"], ["week", "недель"], ["month", "месяцев"]].map(([u, l]) => `<button type="button" data-unit="${u}" class="${u === unit ? "is-active" : ""}">${l}</button>`).join("")}
        </div>
      </div>
      <p class="form-hint" data-role="schedule-summary"></p>
    </div>`;
}

/** Wires the picker inside `root`; returns { read() -> {schedule} | {error} }. */
export function wireScheduleFields(root) {
  const field = root.querySelector("#schedule-field");
  let preset = field.querySelector(".schedule-presets .is-active")?.dataset.preset || "daily";
  let customUnit = field.querySelector(".schedule-unit .is-active")?.dataset.unit || "week";
  const summary = field.querySelector('[data-role="schedule-summary"]');

  const show = () => {
    field.querySelectorAll(".schedule-detail").forEach((el) => {
      el.hidden = el.dataset.for !== preset;
    });
    const result = read();
    summary.textContent = result.error ? result.error : `${describeSchedule(result.schedule)}${periodicNote(result.schedule)}`;
    summary.classList.toggle("is-error", !!result.error);
  };

  field.querySelectorAll("[data-preset]").forEach((btn) =>
    btn.addEventListener("click", () => {
      preset = btn.dataset.preset;
      field.querySelectorAll("[data-preset]").forEach((b) => b.classList.toggle("is-active", b === btn));
      show();
    }),
  );
  field.querySelectorAll(".weekday-toggle").forEach((btn) =>
    btn.addEventListener("click", () => {
      const on = !btn.classList.contains("is-active");
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
      show();
    }),
  );
  field.querySelectorAll(".schedule-unit [data-unit]").forEach((btn) =>
    btn.addEventListener("click", () => {
      customUnit = btn.dataset.unit;
      field.querySelectorAll(".schedule-unit [data-unit]").forEach((b) => b.classList.toggle("is-active", b === btn));
      show();
    }),
  );
  field.querySelectorAll("input").forEach((input) => input.addEventListener("input", show));

  const num = (name) => Number(field.querySelector(`[data-input="${name}"]`).value);

  function read() {
    const period = (times, every, unit) => {
      if (!Number.isInteger(times) || times < 1) return { error: "Укажите, сколько раз — целое число от 1" };
      if (!Number.isInteger(every) || every < 1) return { error: "Укажите период — целое число от 1" };
      const max = maxTimesFor(every, unit);
      if (times > max) return { error: `Не больше ${max} раз за такой период — одна отметка в день` };
      return { schedule: normalizeSchedule({ kind: "period", times, every, unit }) };
    };
    switch (preset) {
      case "weekdays": {
        const days = [...field.querySelectorAll(".weekday-toggle.is-active")].map((b) => Number(b.dataset.day));
        if (days.length === 0) return { error: "Выберите хотя бы один день недели" };
        return { schedule: normalizeSchedule({ kind: "weekdays", days }) };
      }
      case "week-n":
        return period(num("week-times"), 1, "week");
      case "month-n":
        return period(num("month-times"), 1, "month");
      case "every-days":
        return period(1, num("every-days"), "day");
      case "every-months":
        return period(1, num("every-months"), "month");
      case "half-year":
        return period(1, 6, "month");
      case "year":
        return period(1, 12, "month");
      case "custom":
        return period(num("custom-times"), num("custom-every"), customUnit);
      default:
        return { schedule: { kind: "daily" } };
    }
  }

  show();
  return { read };
}

function periodicNote(schedule) {
  if (schedule.kind === "weekdays") return " — в остальные дни привычка не ждёт отметки";
  if (schedule.kind === "period") return " — отмечайте в любые дни периода";
  return "";
}
