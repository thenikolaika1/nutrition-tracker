// Shown INSTEAD of the app when the stored save can't be opened safely by
// this version (see getStorageProblem() in js/state/storage.js): data from a
// newer app version, or an unreadable/corrupt save. The app itself never
// boots in that case, so nothing can write over the original save; this
// screen only explains the problem and offers the user's own choices.
// Built from existing classes only (view, card, empty-state, modal-message,
// modal-actions, btn) — no new styles.

import { getOriginalSaveText, markOriginalDownloadStarted, startOverFromUnreadableSave } from "../state/storage.js";
import { openConfirm, openModal } from "./modal.js";
import { showToast } from "./toast.js";
import { dateKeyFromDate } from "../logic/dateUtils.js";
import { emptyArt } from "../icons.js";

const TEXT = {
  newer: {
    title: "Нужно обновить приложение",
    messages: [
      "Ваши данные сохранены более новой версией приложения. Эта версия не может открыть их без риска потерь.",
      "Ничего не изменено: данные остаются на устройстве в исходном виде. Обновите приложение или скачайте исходные данные, чтобы сохранить их копию.",
    ],
  },
  unreadable: {
    title: "Не удалось прочитать данные",
    messages: [
      "Сохранённые данные повреждены, и приложение не может их открыть.",
      "Ничего не изменено и не удалено. Скачайте исходные данные — они могут пригодиться для восстановления. Или начните заново: перед этим копия данных будет сохранена на устройстве.",
    ],
  },
};

/**
 * The download for "Скачать исходные данные": the stored text exactly as
 * found, never re-serialized. Pure, so tests can check it byte for byte.
 */
export function buildOriginalDataDownload(reason, rawText, date = new Date()) {
  const ext = reason === "newer" ? "json" : "txt";
  return {
    fileName: `nutrition-tracker-original-data-${dateKeyFromDate(date)}.${ext}`,
    mimeType: reason === "newer" ? "application/json" : "text/plain;charset=utf-8",
    text: rawText,
  };
}

export function renderStorageProblem(container, problem) {
  const text = TEXT[problem.reason];
  const actions =
    problem.reason === "newer"
      ? `<button type="button" class="btn btn-primary btn-block" data-action="update">Обновить приложение</button>
         <button type="button" class="btn btn-block" data-action="download">Скачать исходные данные</button>`
      : `<button type="button" class="btn btn-block" data-action="download">Скачать исходные данные</button>
         <button type="button" class="btn btn-danger btn-block" data-action="start-over">Начать заново</button>`;

  container.innerHTML = `
    <section class="view storage-problem" data-reason="${problem.reason}">
      <div class="view-header"><h1>${text.title}</h1></div>
      <div class="card empty-state">
        ${emptyArt("shield")}
        ${text.messages.map((m) => `<p class="modal-message">${m}</p>`).join("")}
        <div class="modal-actions">${actions}</div>
        <p class="modal-message" data-role="status" aria-live="polite"></p>
      </div>
    </section>
  `;

  const status = container.querySelector('[data-role="status"]');
  container.querySelector('[data-action="download"]').addEventListener("click", () => downloadOriginal(problem.reason));
  container.querySelector('[data-action="update"]')?.addEventListener("click", () => updateApp(status));
  container.querySelector('[data-action="start-over"]')?.addEventListener("click", confirmStartOver);
}

// Browsers don't report whether a download actually reached the disk (it
// can be cancelled, blocked or saved elsewhere), so this only ever claims
// the download was STARTED — never that the file is safely saved.
function downloadOriginal(reason) {
  const rawText = getOriginalSaveText();
  if (rawText === null) return;
  markOriginalDownloadStarted();
  const { fileName, mimeType, text } = buildOriginalDataDownload(reason, rawText);
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Скачивание запущено — проверьте, что файл появился в загрузках");
}

async function updateApp(status) {
  status.textContent = "Проверяем обновление…";
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.update();
      const worker = registration.installing || registration.waiting;
      if (worker) {
        await waitUntilActivated(worker);
        location.reload();
        return;
      }
    }
  } catch {
    // Offline or no service worker — fall through to the message below.
  }
  status.textContent =
    "Новая версия пока недоступна. Проверьте подключение к интернету и попробуйте позже — данные остаются в сохранности.";
}

function waitUntilActivated(worker) {
  return new Promise((resolve) => {
    if (worker.state === "activated") return resolve();
    const timer = setTimeout(resolve, 15000);
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated" || worker.state === "redundant") {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

// Two separate confirmations before anything is changed.
function confirmStartOver() {
  openConfirm({
    title: "Начать заново?",
    message:
      "Приложение откроется с чистого листа. Повреждённые данные перед этим будут сохранены отдельной копией на этом устройстве.",
    confirmLabel: "Продолжить",
    danger: true,
    onConfirm: () =>
      openConfirm({
        title: "Точно начать заново?",
        message: "Подтвердите ещё раз: привычки и история из повреждённого сохранения в приложении показаны не будут.",
        confirmLabel: "Да, начать заново",
        danger: true,
        onConfirm: () => startOver(),
      }),
  });
}

function startOver({ withoutBackup = false } = {}) {
  let result;
  try {
    result = startOverFromUnreadableSave({ withoutBackup });
  } catch (err) {
    console.warn("Habit Mountain: start over failed.", err);
    showToast("Не удалось начать заново — данные не изменены");
    return;
  }
  if (result.ok) {
    location.reload();
    return;
  }
  if (result.reason === "download-required") {
    showToast("Сначала скачайте исходные данные");
    return;
  }
  offerDownloadBeforeReset();
}

// The backup copy could not be stored on the device (full or blocked
// storage): the only remaining copy is a download, so "Сбросить без копии"
// isn't even offered until the user has started one (storage.js enforces
// the same rule). Whether the file really got saved can't be verified, so
// the texts say exactly that.
function offerDownloadBeforeReset() {
  openModal({
    title: "Копия не сохранилась",
    bodyHtml: `
      <p class="modal-message">Сохранить резервную копию на устройстве не удалось: не хватает места или хранилище недоступно. Скачайте исходные данные перед сбросом — иначе они будут потеряны.</p>
      <p class="modal-message" data-role="download-note">Сброс без копии станет доступен после того, как вы скачаете исходные данные.</p>
      <div class="modal-actions">
        <button type="button" class="btn btn-primary btn-block" data-action="download">Скачать исходные данные</button>
      </div>
    `,
    onMount: (sheet, close) => {
      const actions = sheet.querySelector(".modal-actions");
      sheet.querySelector('[data-action="download"]').addEventListener("click", () => {
        downloadOriginal("unreadable");
        sheet.querySelector('[data-role="download-note"]').textContent =
          "Скачивание запущено. Браузер не всегда сообщает, сохранился ли файл, — прежде чем сбрасывать, убедитесь, что он появился в загрузках и открывается.";
        if (actions.querySelector('[data-action="reset-anyway"]')) return;
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "btn btn-danger btn-block";
        resetBtn.dataset.action = "reset-anyway";
        resetBtn.textContent = "Сбросить без копии";
        resetBtn.addEventListener("click", () => {
          close();
          openConfirm({
            title: "Сбросить без копии?",
            message:
              "Повреждённые данные будут удалены с устройства безвозвратно. Мы не можем проверить, сохранился ли скачанный файл: продолжайте, только если нашли его в загрузках.",
            confirmLabel: "Сбросить без копии",
            danger: true,
            onConfirm: () => startOver({ withoutBackup: true }),
          });
        });
        actions.appendChild(resetBtn);
      });
    },
  });
}
