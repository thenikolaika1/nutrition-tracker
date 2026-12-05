// V63: the habit photos (Natalia Guz collection, assets/habit-photos/) in
// «Популярные привычки» and on the habit's own screen. The photo is picked
// by the habit's name (logic/photoTopics.js) every time it is shown —
// nothing is stored, so the data format is unchanged and renaming a habit
// changes its photo at once. The same files in both themes, shown as they
// are (no filters). Every file is in the service-worker app shell, so the
// photos work offline.
//
// Two crops of each photo:
//   habit-<id>-card.jpg  360×300 (6:5)   — «Популярные привычки» card
//   habit-<id>-hero.jpg  720×450 (16:10) — the habit screen
import { HABIT_PHOTO_IDS, photoForName } from "./logic/photoTopics.js";

export const HABIT_PHOTO_SIZES = { card: [360, 300], hero: [720, 450] };

export function habitPhotoFile(photo, kind) {
  return `./assets/habit-photos/habit-${photo}-${kind}.jpg`;
}

/** Every photo file the app can request (for the service-worker cache). */
export const HABIT_PHOTO_FILES = HABIT_PHOTO_IDS.flatMap((id) => [habitPhotoFile(id, "card"), habitPhotoFile(id, "hero")]);

/**
 * The photo for a habit called `name`, as an <img>. Decorative (alt=""):
 * the habit's name is always shown as text right next to it.
 */
export function habitPhotoHtml(name, kind = "hero") {
  const size = kind === "card" ? "card" : "hero";
  const [w, h] = HABIT_PHOTO_SIZES[size];
  return `<img class="art art--photo" src="${habitPhotoFile(photoForName(name), size)}" width="${w}" height="${h}" alt="" decoding="async" draggable="false" />`;
}
