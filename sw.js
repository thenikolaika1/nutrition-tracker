// Cache Storage is shared per ORIGIN, like localStorage — the original
// Habit Mountain app may live on the same origin under another path. This
// app therefore only ever creates, reads and deletes caches named with its
// own prefix (plus removing its own entries from a legacy cache, below).
const CACHE_PREFIX = "nutrition-tracker-v";
const CACHE_NAME = `${CACHE_PREFIX}64`;
// The name this codebase used before it got its own prefix. Such a cache can
// belong to Habit Mountain — or hold both apps' files at once, since both
// builds were "habit-mountain-v49" — so it is never deleted as a whole.
const LEGACY_CACHE_PREFIX = "habit-mountain-v";

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/variables.css",
  "./css/base.css",
  "./css/components.css",
  "./css/mountain.css",
  "./css/calendar.css",
  "./css/illustrations.css",
  "./css/onboarding.css",
  "./css/celebration.css",
  "./css/stage1.css",
  "./css/sections.css",
  "./css/experience.css",
  "./css/garden.css",
  "./css/artwork.css",
  "./assets/fonts/inter-cyrillic.woff2",
  "./assets/fonts/inter-latin.woff2",
  "./assets/fonts/cormorant-garamond-cyrillic-500-normal.woff2",
  "./assets/fonts/cormorant-garamond-latin-500-normal.woff2",
  "./assets/fonts/cormorant-garamond-cyrillic-600-normal.woff2",
  "./assets/fonts/cormorant-garamond-latin-600-normal.woff2",
  "./assets/fonts/cormorant-garamond-cyrillic-500-italic.woff2",
  "./assets/fonts/cormorant-garamond-latin-500-italic.woff2",
  "./assets/brand/logo-mark.png",
  "./assets/brand/logo-full.jpg",
  "./js/app.js",
  "./js/illustrations.js",
  "./js/icons.js",
  "./js/mountainSvg.js",
  "./js/panorama.js",
  "./js/artwork.js",
  "./js/challengeAwards.js",
  "./assets/challenges/award-trophy-card.jpg",
  "./assets/challenges/award-trophy-banner.jpg",
  "./assets/challenges/award-crown-card.jpg",
  "./assets/challenges/award-crown-banner.jpg",
  "./assets/challenges/award-star-card.jpg",
  "./assets/challenges/award-star-banner.jpg",
  "./assets/challenges/award-shield-card.jpg",
  "./assets/challenges/award-shield-banner.jpg",
  "./assets/challenges/award-lightning-card.jpg",
  "./assets/challenges/award-lightning-banner.jpg",
  "./js/habitPhotos.js",
  "./js/logic/photoTopics.js",
  "./js/logic/escape.js",
  "./assets/habit-photos/habit-f01-card.jpg",
  "./assets/habit-photos/habit-f01-hero.jpg",
  "./assets/habit-photos/habit-f02-card.jpg",
  "./assets/habit-photos/habit-f02-hero.jpg",
  "./assets/habit-photos/habit-f03-card.jpg",
  "./assets/habit-photos/habit-f03-hero.jpg",
  "./assets/habit-photos/habit-f04-card.jpg",
  "./assets/habit-photos/habit-f04-hero.jpg",
  "./assets/habit-photos/habit-f05-card.jpg",
  "./assets/habit-photos/habit-f05-hero.jpg",
  "./assets/habit-photos/habit-f06-card.jpg",
  "./assets/habit-photos/habit-f06-hero.jpg",
  "./assets/habit-photos/habit-f07-card.jpg",
  "./assets/habit-photos/habit-f07-hero.jpg",
  "./assets/habit-photos/habit-f08-card.jpg",
  "./assets/habit-photos/habit-f08-hero.jpg",
  "./assets/habit-photos/habit-f09-card.jpg",
  "./assets/habit-photos/habit-f09-hero.jpg",
  "./assets/habit-photos/habit-f10-card.jpg",
  "./assets/habit-photos/habit-f10-hero.jpg",
  "./assets/habit-photos/habit-f11-card.jpg",
  "./assets/habit-photos/habit-f11-hero.jpg",
  "./assets/habit-photos/habit-f12-card.jpg",
  "./assets/habit-photos/habit-f12-hero.jpg",
  "./assets/habit-photos/habit-f13-card.jpg",
  "./assets/habit-photos/habit-f13-hero.jpg",
  "./assets/habit-photos/habit-f14-card.jpg",
  "./assets/habit-photos/habit-f14-hero.jpg",
  "./assets/habit-photos/habit-f15-card.jpg",
  "./assets/habit-photos/habit-f15-hero.jpg",
  "./assets/habit-photos/habit-f16-card.jpg",
  "./assets/habit-photos/habit-f16-hero.jpg",
  "./assets/habit-photos/habit-f17-card.jpg",
  "./assets/habit-photos/habit-f17-hero.jpg",
  "./assets/habit-photos/habit-f18-card.jpg",
  "./assets/habit-photos/habit-f18-hero.jpg",
  "./assets/habit-photos/habit-f19-card.jpg",
  "./assets/habit-photos/habit-f19-hero.jpg",
  "./assets/habit-photos/habit-f20-card.jpg",
  "./assets/habit-photos/habit-f20-hero.jpg",
  "./assets/habit-photos/habit-f21-card.jpg",
  "./assets/habit-photos/habit-f21-hero.jpg",
  "./assets/habit-photos/habit-f22-card.jpg",
  "./assets/habit-photos/habit-f22-hero.jpg",
  "./assets/habit-photos/habit-f24-card.jpg",
  "./assets/habit-photos/habit-f24-hero.jpg",
  "./js/badges.js",
  "./js/components/brand.js",
  "./js/state/storage.js",
  "./js/state/habits.js",
  "./js/state/entries.js",
  "./js/state/derive.js",
  "./js/logic/dateUtils.js",
  "./js/logic/categories.js",
  "./js/logic/habitIconTopics.js",
  "./js/logic/completion.js",
  "./js/logic/habitRules.js",
  "./js/logic/schedule.js",
  "./js/logic/goals.js",
  "./js/logic/events.js",
  "./js/logic/yearOverview.js",
  "./js/state/goals.js",
  "./js/state/events.js",
  "./js/logic/streaks.js",
  "./js/logic/points.js",
  "./js/logic/achievements.js",
  "./js/logic/challenges.js",
  "./js/logic/progress.js",
  "./js/logic/units.js",
  "./js/logic/theme.js",
  "./js/views/mountainView.js",
  "./js/views/habitsView.js",
  "./js/views/calendarView.js",
  "./js/views/dayDetailView.js",
  "./js/views/daySummaryView.js",
  "./js/views/achievementsView.js",
  "./js/views/challengesView.js",
  "./js/views/settingsView.js",
  "./js/components/tabBar.js",
  "./js/components/modal.js",
  "./js/components/monthSummary.js",
  "./js/components/monthRecap.js",
  "./js/components/onboarding.js",
  "./js/components/summitCelebration.js",
  "./js/components/toast.js",
  "./js/components/storageProblem.js",
  "./js/components/scheduleFields.js",
  "./js/components/pauseModal.js",
  "./js/components/sectionSwitch.js",
  "./js/views/goalsView.js",
  "./js/views/eventsView.js",
  "./js/views/yearView.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
  "./icons/apple-touch-icon-180.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key.startsWith(CACHE_PREFIX)) return key === CACHE_NAME ? null : caches.delete(key);
            if (key.startsWith(LEGACY_CACHE_PREFIX)) return removeOwnEntries(key);
            return null;
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

/** Deletes only the entries under this app's own scope from a legacy, possibly shared cache. */
function removeOwnEntries(cacheName) {
  const scope = self.registration.scope;
  return caches.open(cacheName).then((cache) =>
    cache.keys().then((requests) => Promise.all(requests.filter((req) => req.url.startsWith(scope)).map((req) => cache.delete(req))))
  );
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  // Same cache-first strategy as before, but looked up in this app's own
  // cache only (caches.match() would search every cache on the origin).
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((cached) => {
        if (cached) return cached;

        return fetch(event.request)
          .then((response) => {
            cache.put(event.request, response.clone()).catch(() => {});
            return response;
          })
          .catch(() => cache.match("./index.html"));
      })
    )
  );
});
