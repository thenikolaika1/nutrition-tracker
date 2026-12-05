import { subscribe, loadState, onSaveError, requestPersistentStorage, getStorageProblem, startCrossTabSync, onExternalChange } from "./state/storage.js";
import { todayKey } from "./logic/dateUtils.js";
import { renderTabBar } from "./components/tabBar.js";
import { renderMountainView } from "./views/mountainView.js";
import { renderHabitsView } from "./views/habitsView.js";
import { renderCalendarView } from "./views/calendarView.js";
import { renderAchievementsView } from "./views/achievementsView.js";
import { renderChallengesView } from "./views/challengesView.js";
import { renderSettingsView } from "./views/settingsView.js";
import { renderGoalsView } from "./views/goalsView.js";
import { renderEventsView } from "./views/eventsView.js";
import { renderYearView } from "./views/yearView.js";
import { maybeShowMonthRecap } from "./components/monthRecap.js";
import { startOnboarding, onOnboardingTick } from "./components/onboarding.js";
import { checkSummitCelebration } from "./components/summitCelebration.js";
import { applyTheme } from "./logic/theme.js";
import { showToast } from "./components/toast.js";
import { renderStorageProblem } from "./components/storageProblem.js";
import { brandShellHtml } from "./components/brand.js";

const viewContainer = document.getElementById("view-container");
// V60: the brand lockup and its decorative header band sit above every view
// inside the scrolling container (so they scroll away with the content);
// each view renders into #view-root below them.
viewContainer.innerHTML = brandShellHtml();
const viewRoot = viewContainer.querySelector("#view-root");
const tabbarContainer = document.getElementById("tabbar-container");

function parseRoute(hash) {
  const clean = (hash || "#/progress").replace(/^#/, "") || "/progress";
  const parts = clean.split("/").filter(Boolean); // e.g. ['habits', 'hb_123']

  if (parts[0] === "habits" && parts[1]) {
    // Habit ids are written into the address with encodeURIComponent (V64),
    // so ids with any characters round-trip; a malformed address falls back
    // to the raw text (which then simply matches no habit).
    let habitId = parts.slice(1).join("/");
    try {
      habitId = decodeURIComponent(habitId);
    } catch {
      // keep the raw text
    }
    return { name: "habit-detail", habitId };
  }
  if (parts[0] === "habits") return { name: "habits" };
  if (parts[0] === "challenges") return { name: "challenges" };
  if (parts[0] === "achievements") return { name: "achievements" };
  if (parts[0] === "settings") return { name: "settings" };
  if (parts[0] === "goals") return { name: "goals" };
  if (parts[0] === "events") return { name: "events" };
  if (parts[0] === "year") return { name: "year", year: /^\d{4}$/.test(parts[1] || "") ? parts[1] : null };
  return { name: "progress" };
}

// Tracks which screen was showing last, so the fade-in transition only
// plays on an actual tab/screen switch — not on every data-driven
// re-render of the screen you're already looking at (subscribe(render)
// fires on every state change, most of which don't change the route).
let lastRouteKey = null;
let viewTransitionTimer = null;

// The day the screen was last drawn for (V64): see watchTheDate() below.
let renderedDay = null;

function render() {
  renderedDay = todayKey();
  applyTheme(loadState());

  const hash = location.hash || "#/progress";
  const route = parseRoute(hash);
  const routeKey = route.name + (route.habitId || "") + (route.year || "");
  viewContainer.dataset.route = route.name;

  tabbarContainer.innerHTML = renderTabBar(hash.startsWith("#") ? hash : `#${hash}`);

  switch (route.name) {
    case "challenges":
      renderChallengesView(viewRoot);
      break;
    case "habits":
      renderHabitsView(viewRoot);
      break;
    case "habit-detail":
      renderCalendarView(viewRoot, { habitId: route.habitId });
      break;
    case "achievements":
      renderAchievementsView(viewRoot);
      break;
    case "settings":
      renderSettingsView(viewRoot);
      break;
    case "goals":
      renderGoalsView(viewRoot);
      break;
    case "events":
      renderEventsView(viewRoot);
      break;
    case "year":
      renderYearView(viewRoot, route.year);
      break;
    default:
      renderMountainView(viewRoot);
  }

  if (routeKey !== lastRouteKey) {
    lastRouteKey = routeKey;
    // Restart the CSS keyframe animation (remove -> reflow -> re-add) so it
    // reliably replays even if the class was already present from before.
    viewContainer.classList.remove("view-transition");
    void viewContainer.offsetWidth;
    viewContainer.classList.add("view-transition");
    // Every view's own render function replaces .view wholesale on every
    // re-render, not just on navigation (subscribe(render) fires on any
    // state change). If view-transition stayed on #view-container, each of
    // those unrelated re-renders would create a brand-new .view element
    // while the ancestor class still matches, replaying the fade every
    // time data changes rather than only on an actual screen switch. So
    // the class is only kept around for the duration of the animation
    // itself, then removed — leaving it absent in the (much more common)
    // steady state between navigations. A fixed timeout (not the first
    // "animationend") because the entrance is now a per-child stagger
    // (see view-fade-in in base.css) — many elements animate, each firing
    // its own animationend at a different time, and removing the class on
    // the first one to finish would abruptly cut off the ones still
    // mid-stagger. 500ms comfortably covers the worst case (160ms max
    // delay + 320ms duration = 480ms).
    clearTimeout(viewTransitionTimer);
    viewTransitionTimer = setTimeout(() => viewContainer.classList.remove("view-transition"), 500);
  }

  // Unconditional, every render pass — a no-op whenever no tour is
  // running. Must run last: by this point the tab bar and the current
  // view have both already been fully rebuilt above, so onboarding always
  // sees the current DOM/route, never a stale pre-render snapshot.
  onOnboardingTick();

  // Same "every render pass, unconditional" slot — fires the confetti
  // overlay the moment ANY state mutation (a habit ticked on Привычки, a
  // day-detail save, anything) brings the current month's mountain to
  // 100%, regardless of which screen is showing. A no-op almost every
  // call (already shown this month, or not yet at 100%).
  checkSummitCelebration();
}

// A stored save this version can't open safely (written by a newer app
// version, or unreadable) must not be touched: the app does not boot at
// all — no render, no month recap, no onboarding, nothing that could save —
// and an explanation screen with the user's options is shown instead (see
// js/components/storageProblem.js). The service worker below is still
// registered: "Обновить приложение" depends on it.
// V64: several tabs / windows of the app stay in step (js/state/storage.js).
// A save from another tab re-renders this one through subscribe(render). If
// the other tab reset the app, left a save this version can't open, or fixed
// one this tab could not open, this tab restarts so the right screen
// (onboarding, protection screen, the app) is shown.
startCrossTabSync();
onExternalChange(({ conflict, removed, problem }) => {
  if (removed || problem) {
    location.reload();
    return;
  }
  if (conflict) showToast("Данные изменились в другой вкладке. Последнее действие не сохранено — повторите его");
});

const storageProblem = getStorageProblem();
if (storageProblem) {
  applyTheme(loadState());
  tabbarContainer.innerHTML = "";
  viewContainer.dataset.route = "problem";
  renderStorageProblem(viewRoot, storageProblem);
} else {
  startApp();
}

function startApp() {
  window.addEventListener("hashchange", render);
  subscribe(render);

  // A failed save (storage full or blocked) still shows the change on screen —
  // it's applied in memory — so the user has to be told it was NOT stored on
  // the device. Throttled: every tap would otherwise re-fire the same toast.
  let lastSaveErrorToastAt = 0;
  onSaveError(() => {
    const now = Date.now();
    if (now - lastSaveErrorToastAt < 5000) return;
    lastSaveErrorToastAt = now;
    showToast("Не удалось сохранить данные на устройстве. Сделайте экспорт в Настройках");
  });
  requestPersistentStorage();

  if (!location.hash) location.hash = "#/progress";
  render();
  watchTheDate();

  // Runs once per app boot (not on every re-render) — shows a one-time recap
  // of last month's mountain the first time the app is opened in a new
  // calendar month, then marks that month as seen so it won't show again.
  maybeShowMonthRecap();

  // Same "once per boot, after the first render()" slot as the recap above —
  // no-ops immediately if the tour was already completed (js/state/
  // storage.js's meta.onboardingCompleted). Placed after the initial
  // render() call so the tab bar (step 1's target) already exists in the DOM.
  startOnboarding();
}

/**
 * V64: "today" must follow the real date while the app stays open — past
 * midnight, after the phone slept for hours (timers do not run then), and
 * after a time-zone change. Whenever the date may have moved on, the screen
 * is redrawn for the new day. The capture-phase pointerdown / keydown check
 * runs BEFORE a tap or key press reaches the screen, so the first tap after
 * waking up can never mark the stale day.
 */
function watchTheDate() {
  let lastMonth = todayKey().slice(0, 7);
  const check = () => {
    const day = todayKey();
    if (day === renderedDay) return;
    render();
    if (day.slice(0, 7) !== lastMonth) {
      lastMonth = day.slice(0, 7);
      maybeShowMonthRecap();
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
  window.addEventListener("focus", check);
  window.addEventListener("pageshow", check);
  document.addEventListener("pointerdown", check, true);
  document.addEventListener("keydown", check, true);
  setInterval(check, 30 * 1000);
}

// Registered right away rather than gated on window.load: `register()` is
// async and doesn't compete with rendering, and waiting for `load` ties SW
// registration to every subresource on the page finishing (fonts, images),
// which would delay this offline-critical step for purely cosmetic ones.
if ("serviceWorker" in navigator) {
  // Auto-picks-up-updates: sw.js's install/activate handlers already call
  // self.skipWaiting()/self.clients.claim(), so a newly-pushed version
  // activates and takes over as soon as the browser notices sw.js changed
  // (checked on every registration, i.e. every app boot) — but that alone
  // only changes which SW *controls future fetches*, not what's already
  // sitting loaded in this page's memory (still running on the OLD cached
  // HTML/JS/CSS the cache-first fetch handler served it). Without this,
  // the update only becomes visible the NEXT time the app happens to be
  // relaunched (sometimes needing two relaunches — the first merely lets
  // the new SW finish installing in the background). "controllerchange"
  // fires exactly once when the new SW takes over, so reloading there
  // picks up the fresh version on this very launch instead of waiting for
  // a future one.
  //
  // Only wire this up if the page ALREADY had a controller the moment this
  // script started running — i.e. this is a returning visit, not this
  // browser's very first-ever load of the app. clients.claim() also fires
  // "controllerchange" the first time a brand new install activates (going
  // from no controller to one), which would otherwise trigger a pointless
  // reload for a page that has nothing stale to replace. `refreshing`
  // guards against a duplicate reload if the event somehow fired twice.
  if (navigator.serviceWorker.controller) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      location.reload();
    });
  }

  const registration = navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
  registration.catch((err) => {
    console.warn("Habit Mountain: service worker registration failed.", err);
  });

  function checkForUpdate() {
    if (document.visibilityState !== "visible" || !navigator.onLine || !navigator.serviceWorker.controller) return;
    registration.then((worker) => worker.update()).catch(() => {
      // The installed version remains available when the update request fails.
    });
  }

  document.addEventListener("visibilitychange", checkForUpdate);
  window.addEventListener("online", checkForUpdate);
}
