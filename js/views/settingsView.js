import { loadState, saveState, migrate, isNewerSchema, resetAppData, replaceStateFromImport } from "../state/storage.js";
import { getHabits, restoreHabit, deleteHabitPermanently, unarchiveHabit, addGlobalPause, endGlobalPause, getGlobalPauses } from "../state/habits.js";
import { currentOrNextPause } from "../logic/schedule.js";
import { openPauseModal, pauseText } from "../components/pauseModal.js";
import { todayKey } from "../logic/dateUtils.js";
import { openConfirm } from "../components/modal.js";
import { showToast } from "../components/toast.js";
import { startOnboarding } from "../components/onboarding.js";
import { UNITS, UNIT_ICONS } from "../logic/units.js";
import { icon } from "../icons.js";
import { iconTheme, iconUnit, iconBell, iconDownload, iconUpload, iconTrash, iconInfo, iconChevronDown, iconHelp, todayAvatarIcon } from "../illustrations.js";

const APP_VERSION = "2.0";

function updateSettings(patch) {
  const state = loadState();
  Object.assign(state.meta.settings, patch);
  saveState(state);
}

export function renderSettingsView(container) {
  const { settings } = loadState().meta;
  // Most recently deleted first — deleteHabit() (state/habits.js) only
  // sets deletedAt, the entries/habit object itself are untouched, so
  // there's always a real record to show here for as long as the habit
  // isn't permanently removed via deleteHabitPermanently() below.
  const deletedHabits = getHabits({ includeDeleted: true })
    .filter((h) => h.deletedAt)
    .sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : -1));
  const archivedHabits = getHabits({ includeArchived: true }).filter((h) => h.archived);
  const globalPause = currentOrNextPause(getGlobalPauses());

  container.innerHTML = `
    <section class="view view--settings">
      <div class="view-header">
        <h1>Настройки</h1>
      </div>

      <div class="card brand-card">
        <img class="brand-card-logo" src="./assets/brand/logo-full.jpg" alt="Логотип Natalia Guz, нутрициолог" width="88" height="86" decoding="async" />
        <div class="brand-card-body">
          <p class="brand-card-kicker">Ваша программа</p>
          <p class="brand-card-name">Natalia Guz</p>
          <p class="brand-card-text">${icon("shield")}<span>Данные хранятся только на этом устройстве и работают без интернета</span></p>
        </div>
      </div>

      <h3 class="section-heading">Оформление</h3>
      <div class="card settings-row">
        <span class="settings-row-icon">${iconTheme()}</span>
        <div class="settings-row-label">
          <div class="settings-row-title">Тема</div>
          <div class="settings-row-desc">Светлая, тёмная или как в системе</div>
        </div>
        <div class="segmented settings-theme-picker" id="theme-picker">
          <button type="button" data-value="light" class="${settings.theme === "light" ? "is-active" : ""}">Светлая</button>
          <button type="button" data-value="system" class="${settings.theme === "system" ? "is-active" : ""}">Авто</button>
          <button type="button" data-value="dark" class="${settings.theme === "dark" ? "is-active" : ""}">Тёмная</button>
        </div>
      </div>

      <h3 class="section-heading">Привычки</h3>
      <div class="card settings-row">
        <span class="settings-row-icon">${iconUnit()}</span>
        <div class="settings-row-label">
          <div class="settings-row-title">Единица измерения по умолчанию</div>
          <div class="settings-row-desc">Подставляется в форму новой числовой привычки</div>
        </div>
        <div class="settings-dropdown" id="default-unit-dropdown">
          <button type="button" class="settings-dropdown-trigger" id="default-unit-trigger" aria-haspopup="listbox" aria-expanded="false">
            <span class="settings-dropdown-trigger-icon">${UNIT_ICONS[settings.defaultUnit] || ""}</span>
            <span class="settings-dropdown-trigger-label">${settings.defaultUnit}</span>
            <span class="settings-dropdown-chevron">${iconChevronDown()}</span>
          </button>
          <div class="settings-dropdown-menu" id="default-unit-menu" role="listbox" hidden>
            ${UNITS.map(
              (u) => `
              <button type="button" role="option" class="settings-dropdown-option${u === settings.defaultUnit ? " is-selected" : ""}" data-value="${u}" aria-selected="${u === settings.defaultUnit}">
                <span class="settings-dropdown-option-icon">${UNIT_ICONS[u] || ""}</span>
                <span class="settings-dropdown-option-label">${u}</span>
              </button>`
            ).join("")}
          </div>
        </div>
      </div>

      <div class="card settings-row">
        <span class="settings-row-icon" aria-hidden="true"><svg class="settings-row-icon-svg" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/></svg></span>
        <div class="settings-row-label">
          <div class="settings-row-title">Пауза для всех привычек</div>
          <div class="settings-row-desc">${globalPause ? pauseText(globalPause) : "Отпуск или болезнь: дни паузы не учитываются в горе, сериях и испытаниях"}</div>
        </div>
        ${
          globalPause
            ? `<button type="button" class="btn" id="global-pause-end" data-pause-id="${globalPause.id}">${globalPause.from <= todayKey() ? "Завершить" : "Отменить"}</button>`
            : `<button type="button" class="btn" id="global-pause-btn">Пауза</button>`
        }
      </div>

      ${archivedHabits.length > 0 ? archivedHabitsSectionHtml(archivedHabits) : ""}

      ${deletedHabits.length > 0 ? deletedHabitsSectionHtml(deletedHabits) : ""}

      <h3 class="section-heading">Уведомления</h3>
      <div class="card settings-row">
        <span class="settings-row-icon">${iconBell()}</span>
        <div class="settings-row-label">
          <div class="settings-row-title">Напоминания</div>
          <div class="settings-row-desc">Приложение без сервера — фоновые пуш-напоминания недоступны, но можно включить локальное уведомление-подтверждение</div>
        </div>
        <button type="button" class="settings-toggle ${settings.notificationsEnabled ? "is-on" : ""}" id="notifications-toggle" aria-pressed="${settings.notificationsEnabled}">
          <span class="settings-toggle-knob"></span>
        </button>
      </div>

      <h3 class="section-heading">Данные</h3>
      <div class="card settings-row">
        <span class="settings-row-icon">${iconDownload()}</span>
        <div class="settings-row-label">
          <div class="settings-row-title">Экспорт данных</div>
          <div class="settings-row-desc">Скачать привычки, отметки, цели, события и паузы в файле .json</div>
        </div>
        <button type="button" class="btn" id="export-data-btn">Скачать</button>
      </div>

      <div class="card settings-row">
        <span class="settings-row-icon">${iconUpload()}</span>
        <div class="settings-row-label">
          <div class="settings-row-title">Импорт данных</div>
          <div class="settings-row-desc">Загрузить ранее экспортированный .json — заменит текущие данные; перед заменой они сохраняются копией на устройстве</div>
        </div>
        <button type="button" class="btn" id="import-data-btn">Загрузить</button>
        <input type="file" id="import-file-input" accept="application/json,.json" hidden />
      </div>

      <div class="card settings-row settings-row-danger">
        <span class="settings-row-icon settings-row-icon--danger">${iconTrash()}</span>
        <div class="settings-row-label">
          <div class="settings-row-title">Сбросить аккаунт</div>
          <div class="settings-row-desc">Удаляет все привычки, отметки, ачивки и испытания без возможности восстановления</div>
        </div>
        <button type="button" class="btn btn-danger" id="reset-account-btn">Сбросить</button>
      </div>

      <h3 class="section-heading">Обучение</h3>
      <div class="card settings-row">
        <span class="settings-row-icon">${iconHelp()}</span>
        <div class="settings-row-label">
          <div class="settings-row-title">Показать обучение заново</div>
          <div class="settings-row-desc">Пройти интерактивный тур по приложению ещё раз</div>
        </div>
        <button type="button" class="btn" id="replay-onboarding-btn">Показать</button>
      </div>

      <h3 class="section-heading">О приложении</h3>
      <div class="card settings-row">
        <span class="settings-row-icon">${iconInfo()}</span>
        <div class="settings-about-text">
          <p class="modal-message">Habit Mountain ${APP_VERSION} — трекер привычек с горой прогресса, испытаниями и достижениями. Данные хранятся только на этом устройстве (localStorage), приложение работает офлайн и устанавливается как обычное приложение.</p>
          <p class="settings-about-credit">Приложение разработано Капустиным Николаем</p>
        </div>
      </div>
    </section>
  `;

  wireSettings(container);
}

/**
 * "Удалённые привычки" — only rendered when there's at least one (see the
 * ternary in renderSettingsView() above). Each row is a soft-deleted habit
 * (state/habits.js's deleteHabit()): its entries were never touched, so
 * "Восстановить" just clears deletedAt and it's back in every active view
 * exactly as it was; "Удалить навсегда" is the one place left that still
 * does a real, irreversible wipe (deleteHabitPermanently()).
 */
function deletedHabitsSectionHtml(deletedHabits) {
  const rows = deletedHabits
    .map(
      (habit) => `
      <div class="card settings-deleted-habit-row" data-habit-id="${habit.id}">
        <div class="settings-row" style="margin-bottom: var(--space-3)">
          ${todayAvatarIcon(habit)}
          <div class="settings-row-label">
            <div class="settings-row-title">${escapeHtml(habit.name)}</div>
            <div class="settings-row-desc">Удалена ${new Date(habit.deletedAt).toLocaleDateString("ru-RU")} — история сохранена</div>
          </div>
        </div>
        <div class="settings-deleted-habit-actions">
          <button type="button" class="btn" data-action="restore">Восстановить</button>
          <button type="button" class="btn btn-danger" data-action="delete-forever">Удалить навсегда</button>
        </div>
      </div>`
    )
    .join("");
  return `
    <h3 class="section-heading">Удалённые привычки</h3>
    ${rows}`;
}

/** "Архив привычек": archived habits can be brought back at any time. */
function archivedHabitsSectionHtml(habits) {
  const rows = habits
    .map(
      (habit) => `
      <div class="card settings-archived-habit-row" data-habit-id="${habit.id}">
        <div class="settings-row" style="margin-bottom: 0">
          ${todayAvatarIcon(habit)}
          <div class="settings-row-label">
            <div class="settings-row-title">${escapeHtml(habit.name)}</div>
            <div class="settings-row-desc">${habit.archivedAt ? `В архиве с ${new Date(habit.archivedAt).toLocaleDateString("ru-RU")} — история сохранена` : "В архиве"}</div>
          </div>
          <button type="button" class="btn" data-action="unarchive">Вернуть</button>
        </div>
      </div>`,
    )
    .join("");
  return `
    <h3 class="section-heading">Архив привычек</h3>
    ${rows}`;
}

function wireSettings(container) {
  container.querySelector("#global-pause-btn")?.addEventListener("click", () => {
    openPauseModal({
      title: "Пауза для всех привычек",
      intro: "На время паузы ни одна привычка не ждёт отметки: гора, серии и испытания не учитывают эти дни. Отметки, если захотите, сохранятся. После последнего дня всё продолжится само.",
      onSave: (from, to) => addGlobalPause(from, to),
    });
  });
  container.querySelector("#global-pause-end")?.addEventListener("click", (e) => {
    endGlobalPause(e.currentTarget.dataset.pauseId);
    showToast("Пауза завершена");
  });
  container.querySelectorAll(".settings-archived-habit-row").forEach((row) => {
    row.querySelector('[data-action="unarchive"]').addEventListener("click", () => {
      unarchiveHabit(row.dataset.habitId);
      showToast("Привычка возвращена из архива");
    });
  });

  container.querySelectorAll("#theme-picker button").forEach((btn) => {
    btn.addEventListener("click", () => updateSettings({ theme: btn.dataset.value }));
  });

  wireUnitDropdown(container);

  container.querySelector("#notifications-toggle").addEventListener("click", async () => {
    const state = loadState();
    const turningOn = !state.meta.settings.notificationsEnabled;
    if (turningOn && "Notification" in window) {
      const permission = await Notification.requestPermission().catch(() => "denied");
      if (permission === "granted") {
        new Notification("Habit Mountain", { body: "Напоминания включены — так будет выглядеть уведомление." });
      } else {
        showToast("Уведомления заблокированы в браузере");
        return;
      }
    }
    updateSettings({ notificationsEnabled: turningOn });
  });

  container.querySelector("#export-data-btn").addEventListener("click", () => {
    const state = loadState();
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `habit-mountain-export-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Данные экспортированы");
  });

  container.querySelector("#import-data-btn").addEventListener("click", () => {
    container.querySelector("#import-file-input").click();
  });

  container.querySelector("#import-file-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = ""; // lets picking the exact same file again re-fire "change"
    if (!file) return;

    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (err) {
      showToast("Не удалось прочитать файл — это не похоже на экспорт Habit Mountain");
      return;
    }
    // A file exported by a newer version would lose whatever that version
    // added once squeezed through this version's migrate() — refuse it
    // rather than import it half-way.
    if (isNewerSchema(parsed)) {
      showToast("Файл создан более новой версией приложения — обновите приложение и повторите импорт");
      return;
    }
    // Run the untrusted file through the SAME defensive shape-check
    // loadState() applies to raw localStorage content (missing/malformed
    // fields fall back to safe defaults instead of crashing or silently
    // wiping something) — an uploaded file is no more trustworthy than
    // whatever was already on disk.
    let imported;
    try {
      imported = migrate(parsed);
    } catch {
      showToast("Файл повреждён — импорт отменён, текущие данные не изменены");
      return;
    }
    if (imported.habits.length === 0 && Object.keys(imported.entries).length === 0 && imported.goals.length === 0 && imported.events.length === 0) {
      showToast("В файле не нашлось ни привычек, ни целей, ни событий — импорт отменён");
      return;
    }

    openConfirm({
      title: "Заменить текущие данные?",
      message: `Импорт заменит всё, что сейчас есть в приложении на этом устройстве, содержимым файла (привычек: ${imported.habits.length}, целей: ${imported.goals.length}, событий: ${imported.events.length}). Текущие данные перед заменой будут сохранены отдельной копией на этом устройстве.`,
      confirmLabel: "Заменить",
      danger: true,
      onConfirm: () => {
        const result = replaceStateFromImport(imported);
        if (!result.ok) {
          showToast(
            result.reason === "backup-failed"
              ? "Не удалось сохранить копию текущих данных — импорт отменён. Сначала экспортируйте их"
              : "Импорт не выполнен — текущие данные не изменены",
          );
          return;
        }
        showToast("Данные импортированы");
        location.reload();
      },
    });
  });

  container.querySelectorAll(".settings-deleted-habit-row").forEach((row) => {
    const habitId = row.dataset.habitId;
    const name = row.querySelector(".settings-row-title").textContent;

    row.querySelector('[data-action="restore"]').addEventListener("click", () => {
      restoreHabit(habitId);
      showToast(`«${name}» восстановлена`);
    });

    row.querySelector('[data-action="delete-forever"]').addEventListener("click", () => {
      openConfirm({
        title: "Удалить навсегда?",
        message: `Привычка «${name}» и вся её история будут удалены безвозвратно. Это нельзя отменить.`,
        confirmLabel: "Удалить навсегда",
        danger: true,
        onConfirm: () => {
          deleteHabitPermanently(habitId);
        },
      });
    });
  });

  container.querySelector("#reset-account-btn").addEventListener("click", () => {
    openConfirm({
      title: "Сбросить аккаунт?",
      message: "Все привычки, отметки, ачивки и испытания будут удалены безвозвратно. Это нельзя отменить.",
      confirmLabel: "Сбросить",
      danger: true,
      onConfirm: () => {
        resetAppData();
        location.reload();
      },
    });
  });

  // force: true — runs regardless of meta.onboardingCompleted, since this
  // is an explicit on-demand replay, not the first-run auto-trigger.
  container.querySelector("#replay-onboarding-btn").addEventListener("click", () => {
    startOnboarding({ force: true });
  });
}

// Custom listbox replacing a native <select> — a native select's own popup
// is drawn by the browser/OS (its highlight color, corner radius, etc. are
// entirely outside CSS's reach), so matching the app's rounded/soft-shadow/
// green-accent style requires a real custom widget instead.
function wireUnitDropdown(container) {
  const dropdown = container.querySelector("#default-unit-dropdown");
  const trigger = container.querySelector("#default-unit-trigger");
  const menu = container.querySelector("#default-unit-menu");

  // Attached to `document` only while the menu is open, and always removed
  // the instant it closes (whichever of the paths below does the closing).
  // renderSettingsView() rebuilds this whole subtree from scratch on every
  // state change (subscribe(render) in app.js), so a listener left
  // dangling on `document` across a render would never get cleaned up —
  // one more piling up on every single unit selection.
  let outsideClickHandler = null;

  const close = () => {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    dropdown.classList.remove("is-open");
    if (outsideClickHandler) {
      document.removeEventListener("click", outsideClickHandler);
      outsideClickHandler = null;
    }
  };

  const open = () => {
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    dropdown.classList.add("is-open");
    outsideClickHandler = (e) => {
      if (!dropdown.contains(e.target)) close();
    };
    document.addEventListener("click", outsideClickHandler);
  };

  // stopPropagation keeps this same click from immediately reaching the
  // outsideClickHandler just registered above and closing the menu it was
  // meant to open.
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    if (menu.hidden) open();
    else close();
  });

  trigger.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });

  menu.querySelectorAll(".settings-dropdown-option").forEach((opt) => {
    opt.addEventListener("click", () => {
      updateSettings({ defaultUnit: opt.dataset.value });
      close();
    });
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
