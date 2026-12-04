import { getHabits, addHabit, updateHabit, archiveHabit, deleteHabit, setHabitRule, addHabitPause, endHabitPause } from "../state/habits.js";
import { getEntriesForHabit } from "../state/entries.js";
import { computeCurrentStreak } from "../logic/streaks.js";
import { openModal, closeModal, openConfirm } from "../components/modal.js";
import { UNITS, UNIT_ICONS } from "../logic/units.js";
import { loadState } from "../state/storage.js";
import { sproutIllustration, heroIllustrationForHabit, wirePhotoFallback, iconSearch, todayAvatarIcon, iconChevronRight } from "../illustrations.js";
import { icon, streakChip } from "../icons.js";
import { isDayComplete } from "../logic/completion.js";
import { todayKey } from "../logic/dateUtils.js";
import { currentRule, describeSchedule, TIME_OF_DAY } from "../logic/habitRules.js";
import { currentOrNextPause, createScheduler, pauseOn } from "../logic/schedule.js";
import { scheduleOptions } from "../state/derive.js";
import { scheduleFieldsHtml, wireScheduleFields } from "../components/scheduleFields.js";
import { openPauseModal, pauseText } from "../components/pauseModal.js";
import { showToast } from "../components/toast.js";
import { renderSectionSwitch } from "../components/sectionSwitch.js";

const TIME_OF_DAY_SHORT = { morning: "Утро", day: "День", evening: "Вечер", any: "Любое" };

const POPULAR_HABITS = [
  { name: "Пить воду", type: "boolean", icon: "💧", color: "#61b2e1" },
  { name: "Читать", type: "boolean", icon: "📚", color: "#9a8fe0" },
  { name: "Медитация", type: "boolean", icon: "🧘", color: "#5fb5a8" },
  { name: "Отжимания", type: "numeric", icon: "💪", color: "#c9707e", unit: "раз" },
  { name: "Сон 8 часов", type: "boolean", icon: "🛌", color: "#7fa83f" },
  { name: "Прогулка", type: "numeric", icon: "🏃", color: "#e0a85a", unit: "км" },
];

export function renderHabitsView(container) {
  const habits = getHabits();

  container.innerHTML = `
    <section class="view">
      <div class="view-header">
        <div class="habits-title">
          <h1>Привычки</h1>
        </div>
      </div>
      ${renderSectionSwitch("habits")}

      <div class="field habit-search-field">
        ${iconSearch()}
        <input type="search" id="habit-search" placeholder="Найти привычку" />
      </div>

      <div id="habits-list-section">${habits.length === 0 ? emptyStateHtml() : habitsListHtml(habits)}</div>

      <h3 class="section-heading">Популярные привычки</h3>
      <div class="popular-habits-row">${popularHabitsHtml()}</div>
    </section>
    <button type="button" class="fab" id="add-habit-fab" aria-label="Добавить привычку">${icon("plus")}</button>
  `;

  wireHabitsList(container, habits);
  wirePhotoFallback(container);

  container.querySelector("#habit-search").addEventListener("input", (e) => {
    const query = e.target.value.trim().toLowerCase();
    const filtered = query ? habits.filter((h) => h.name.toLowerCase().includes(query)) : habits;
    const listSection = container.querySelector("#habits-list-section");
    listSection.innerHTML =
      filtered.length === 0
        ? query
          ? `<div class="empty-state card"><p>Ничего не нашлось по запросу «${escapeHtml(e.target.value.trim())}».</p></div>`
          : emptyStateHtml()
        : habitsListHtml(filtered);
    wireHabitsList(container, filtered);
    wirePhotoFallback(listSection);
  });

  container.querySelectorAll(".popular-habit-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = POPULAR_HABITS[Number(btn.dataset.index)];
      addHabit(preset);
    });
  });

  container.querySelector("#add-habit-fab").addEventListener("click", () => openAddHabitModal());
}

function wireHabitsList(container, habits) {
  container.querySelectorAll(".habit-card").forEach((card) => {
    const open = () => {
      location.hash = `#/habits/${card.dataset.habitId}`;
    };
    card.addEventListener("click", (e) => {
      if (e.target.closest("[data-action='edit']")) return;
      open();
    });
    card.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && !e.target.closest("[data-action='edit']")) {
        e.preventDefault();
        open();
      }
    });
    const editBtn = card.querySelector("[data-action='edit']");
    if (editBtn) {
      editBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openEditHabitModal(card.dataset.habitId);
      });
    }
  });
}

function emptyStateHtml() {
  return `
    <div class="empty-state card">
      ${sproutIllustration()}
      <p>Привычек пока нет. Нажмите «+», чтобы добавить первую — простую (галочка) или числовую.</p>
    </div>`;
}

function popularHabitsHtml() {
  return POPULAR_HABITS.map(
    (p, i) => `
      <button type="button" class="popular-habit-card" data-index="${i}">
        ${heroIllustrationForHabit(p)}
        <span class="popular-habit-card-plus" aria-hidden="true">${icon("plus")}</span>
        <span class="popular-habit-card-scrim">
          <span class="popular-habit-card-name">${escapeHtml(p.name)}</span>
        </span>
      </button>`
  ).join("");
}

// V59: a calm, scannable list in the app's tile language (the same habit
// pictogram as on «Сегодня»), instead of full-bleed photo banners — the
// photos stay where they inspire: «Популярные привычки» and the habit's own
// screen.
function habitsListHtml(habits) {
  const tKey = todayKey();
  const options = scheduleOptions();
  const globalPause = pauseOn(options.globalPauses, tKey);
  const items = habits
    .map((habit) => {
      const entries = getEntriesForHabit(habit.id);
      const scheduler = createScheduler({ [habit.id]: entries }, options);
      const streak = computeCurrentStreak(habit, entries, scheduler);
      const rule = currentRule(habit);
      const parts = [describeSchedule(rule.schedule)];
      if (habit.type === "numeric") parts.push(rule.target ? `норма ${rule.target}${habit.unit ? ` ${escapeHtml(habit.unit)}` : ""}` : escapeHtml(habit.unit || "число"));
      const pause = pauseOn(habit.pauses, tKey) || globalPause;
      const doneToday = isDayComplete(habit, entries[tKey], tKey);
      return `
        <li>
          <div class="habit-card habit-row ${doneToday ? "is-done" : ""} ${pause ? "is-paused" : ""}" role="button" tabindex="0" data-habit-id="${habit.id}" aria-label="${escapeHtml(habit.name)} — открыть календарь">
            ${todayAvatarIcon(habit)}
            <div class="habit-row-body">
              <div class="habit-row-title">${escapeHtml(habit.name)}</div>
              <div class="habit-row-meta">${streakChip(streak)}${pause ? `<span class="habit-row-tag">${icon("pause")}На паузе</span>` : ""}<span>${parts.join(" · ")}</span></div>
            </div>
            <span class="habit-row-status" ${doneToday ? 'role="img" aria-label="Сегодня выполнено"' : 'aria-hidden="true"'}>${icon("check")}</span>
            <button type="button" class="habit-row-edit" data-action="edit" aria-label="Изменить привычку «${escapeHtml(habit.name)}»">${icon("edit")}</button>
            <span class="habit-row-chevron" aria-hidden="true">${iconChevronRight()}</span>
          </div>
        </li>`;
    })
    .join("");
  return `<ul class="habit-list habit-list--rows">${items}</ul>`;
}

function habitFormHtml(habit) {
  const type = habit?.type || "boolean";
  const defaultUnit = loadState().meta.settings.defaultUnit;
  const unit = habit?.unit || defaultUnit;
  const customUnit = !UNITS.includes(unit);
  const rule = habit ? currentRule(habit) : { schedule: { kind: "daily" }, target: null };
  const timeOfDay = habit?.timeOfDay || "any";
  const pause = habit ? currentOrNextPause(habit.pauses) : null;

  return `
    <form id="habit-form" novalidate>
      <div class="field">
        <label for="habit-name">Название</label>
        <input type="text" id="habit-name" required maxlength="60" value="${habit ? escapeHtml(habit.name) : ""}" placeholder="Например, Отжимания" />
      </div>

      <div class="field">
        <label>Тип привычки</label>
        <div class="segmented" id="habit-type">
          <button type="button" data-value="boolean" class="${type === "boolean" ? "is-active" : ""}">Простая ✓</button>
          <button type="button" data-value="numeric" class="${type === "numeric" ? "is-active" : ""}">Числовая #</button>
        </div>
      </div>
      <div id="habit-numeric-fields" style="display:${type === "numeric" ? "block" : "none"}">
        <div class="field" id="habit-unit-field">
          <label>Единица измерения</label>
          <div class="unit-picker" id="habit-unit-picker">
            ${UNITS.map((u) => `<button type="button" class="unit-picker-item ${!customUnit && u === unit ? "is-active" : ""}" data-value="${u}"><span class="unit-picker-item-icon">${UNIT_ICONS[u] || ""}</span>${u}</button>`).join("")}
            <button type="button" class="unit-picker-item ${customUnit ? "is-active" : ""}" data-value="__custom">✎ своя</button>
          </div>
          <input type="text" id="habit-unit-custom" class="habit-unit-custom" maxlength="20" placeholder="Например, стаканов" value="${customUnit ? escapeHtml(unit) : ""}" ${customUnit ? "" : "hidden"} />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="habit-target">Норма за день</label>
            <input type="number" id="habit-target" min="0" step="any" inputmode="decimal" placeholder="Не задана" value="${rule.target ?? ""}" />
          </div>
          <div class="field">
            <label for="habit-step">Шаг кнопки «+»</label>
            <input type="number" id="habit-step" min="0" step="any" inputmode="decimal" value="${habit?.quickStep ?? 1}" />
          </div>
        </div>
        <p class="form-hint">Без нормы день засчитывается при любом значении больше нуля.</p>
      </div>

      ${scheduleFieldsHtml(rule.schedule)}

      <div class="field">
        <label>Время суток</label>
        <div class="segmented" id="habit-time-of-day">
          ${TIME_OF_DAY.map((t) => `<button type="button" data-value="${t}" class="${t === timeOfDay ? "is-active" : ""}">${TIME_OF_DAY_SHORT[t]}</button>`).join("")}
        </div>
      </div>
      <div class="field">
        <label for="habit-time">Точное время (необязательно)</label>
        <input type="time" id="habit-time" value="${habit?.time || ""}" />
      </div>

      <div class="field">
        <label for="habit-description">Описание</label>
        <textarea id="habit-description" maxlength="300" placeholder="Добавьте описание (необязательно)">${habit?.description ? escapeHtml(habit.description) : ""}</textarea>
      </div>
      ${habit ? `<p class="form-hint">Новая периодичность и норма действуют с сегодняшнего дня — прошлые дни и заработанный прогресс не пересчитываются.</p>` : ""}
      <p class="form-hint is-error" data-role="form-error" hidden></p>
      <div class="modal-actions">
        <button type="submit" class="btn btn-primary btn-block">${habit ? "Сохранить" : "Добавить привычку"}</button>
      </div>
      ${
        habit
          ? `<div class="card habit-pause-card">
              <div class="settings-row-title">Пауза</div>
              <p class="settings-row-desc" data-role="pause-status">${pause ? pauseText(pause) : "Отпуск, болезнь, перерыв — дни паузы не учитываются и серия не прерывается."}</p>
              <div class="modal-actions">
                ${
                  pause
                    ? `<button type="button" id="habit-pause-end" class="btn btn-block" data-pause-id="${pause.id}">${pause.from <= todayKey() ? "Завершить паузу сейчас" : "Отменить паузу"}</button>`
                    : `<button type="button" id="habit-pause" class="btn btn-block">Поставить на паузу</button>`
                }
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" id="habit-archive" class="btn btn-block">Архивировать</button>
              <button type="button" id="habit-delete" class="btn btn-danger btn-block">Удалить</button>
            </div>`
          : ""
      }
    </form>`;
}

function wireHabitForm(sheet, close, { habit } = {}) {
  let currentType = habit?.type || "boolean";
  const defaultUnit = loadState().meta.settings.defaultUnit;
  let currentUnit = habit?.unit || defaultUnit;
  let currentTimeOfDay = habit?.timeOfDay || "any";
  const typeGroup = sheet.querySelector("#habit-type");
  const numericFields = sheet.querySelector("#habit-numeric-fields");
  const unitPicker = sheet.querySelector("#habit-unit-picker");
  const customUnitInput = sheet.querySelector("#habit-unit-custom");
  const errorEl = sheet.querySelector('[data-role="form-error"]');
  const schedule = wireScheduleFields(sheet);

  typeGroup.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentType = btn.dataset.value;
      typeGroup.querySelectorAll("button").forEach((b) => b.classList.toggle("is-active", b === btn));
      numericFields.style.display = currentType === "numeric" ? "block" : "none";
    });
  });

  unitPicker.querySelectorAll(".unit-picker-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const custom = btn.dataset.value === "__custom";
      if (!custom) currentUnit = btn.dataset.value;
      customUnitInput.hidden = !custom;
      if (custom) customUnitInput.focus();
      unitPicker.querySelectorAll(".unit-picker-item").forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  const todGroup = sheet.querySelector("#habit-time-of-day");
  todGroup.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentTimeOfDay = btn.dataset.value;
      todGroup.querySelectorAll("button").forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  const showError = (text) => {
    errorEl.textContent = text;
    errorEl.hidden = !text;
  };

  sheet.querySelector("#habit-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = sheet.querySelector("#habit-name").value.trim();
    if (!name) return showError("Введите название привычки");
    const description = sheet.querySelector("#habit-description").value.trim();
    const scheduleResult = schedule.read();
    if (scheduleResult.error) return showError(scheduleResult.error);
    const unit = customUnitInput.hidden ? currentUnit : customUnitInput.value.trim();
    if (currentType === "numeric" && !customUnitInput.hidden && !unit) return showError("Введите свою единицу измерения");
    const targetRaw = sheet.querySelector("#habit-target").value.trim();
    const stepRaw = sheet.querySelector("#habit-step").value.trim();
    const target = targetRaw === "" ? null : Number(targetRaw);
    const step = stepRaw === "" ? 1 : Number(stepRaw);
    if (currentType === "numeric" && target !== null && !(target > 0)) return showError("Норма — число больше нуля (или оставьте поле пустым)");
    if (currentType === "numeric" && !(step > 0)) return showError("Шаг кнопки «+» — число больше нуля");
    const time = sheet.querySelector("#habit-time").value;

    if (habit) {
      updateHabit(habit.id, {
        name,
        type: currentType,
        unit: currentType === "numeric" ? unit : "",
        description,
        timeOfDay: currentTimeOfDay,
        time,
        quickStep: currentType === "numeric" ? step : habit.quickStep,
      });
      setHabitRule(habit.id, { schedule: scheduleResult.schedule, target: currentType === "numeric" ? target : null });
    } else {
      addHabit({
        name,
        type: currentType,
        unit,
        description,
        schedule: scheduleResult.schedule,
        dailyTarget: target,
        timeOfDay: currentTimeOfDay,
        time,
        quickStep: step,
      });
    }
    close();
  });

  if (habit) {
    sheet.querySelector("#habit-pause")?.addEventListener("click", () => {
      openPauseModal({
        title: `Пауза: ${escapeHtml(habit.name)}`,
        intro: "Выберите период. Дни паузы не учитываются в горе, сериях и испытаниях, отметки за эти дни сохраняются. После последнего дня привычка продолжится сама.",
        onSave: (from, to) => addHabitPause(habit.id, from, to),
      });
    });
    sheet.querySelector("#habit-pause-end")?.addEventListener("click", (e) => {
      endHabitPause(habit.id, e.currentTarget.dataset.pauseId);
      close();
      showToast("Пауза завершена");
    });
    sheet.querySelector("#habit-archive").addEventListener("click", () => {
      openConfirm({
        title: "Архивировать привычку?",
        message: `«${escapeHtml(habit.name)}» уйдёт из списков, но её история за прошлые дни останется в статистике. Вернуть привычку можно в Настройках → «Архив привычек».`,
        confirmLabel: "Архивировать",
        onConfirm: () => archiveHabit(habit.id),
      });
    });
    sheet.querySelector("#habit-delete").addEventListener("click", () => {
      openConfirm({
        title: "Удалить привычку?",
        message: `Привычка «${escapeHtml(habit.name)}» пропадёт из активных списков, но её история за прошлые дни сохранится — её можно будет найти в Настройках → «Удалённые привычки» и восстановить оттуда в любой момент.`,
        confirmLabel: "Удалить",
        danger: true,
        onConfirm: () => {
          deleteHabit(habit.id);
        },
      });
    });
  }
}

export function openAddHabitModal() {
  openModal({
    title: "Новая привычка",
    bodyHtml: habitFormHtml(null),
    onMount: (sheet, close) => wireHabitForm(sheet, close, {}),
  });
}

function openEditHabitModal(habitId) {
  const habits = getHabits({ includeArchived: true });
  const habit = habits.find((h) => h.id === habitId);
  if (!habit) return;
  openModal({
    title: "Изменить привычку",
    bodyHtml: habitFormHtml(habit),
    onMount: (sheet, close) => wireHabitForm(sheet, close, { habit }),
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
