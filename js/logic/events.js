// Planned events and procedures (stage 1): one-off or repeating things the
// user schedules for themselves — "сдать анализы", "стоматолог раз в
// полгода". The app gives no recommendations of its own: it only keeps the
// dates the user set. Pure helpers; mutations live in js/state/events.js.
//
// event = {
//   id, title, note,
//   date: "YYYY-MM-DD",            // the next planned date
//   anchor, slot                   // repeat rhythm start / current rhythm date
//   repeat: null | { every, unit }, // unit: day | week | month | year
//   history: [{ plannedDate, status: "done"|"skipped"|"moved", doneDate?, movedTo?, at }],
//   completedAt: ISO | null,       // one-off events once done/skipped
//   createdAt,
// }

import { addDaysToKey, addMonthsToKey, isValidDateKey, todayKey, daysBetween } from "./dateUtils.js";
import { pluralRu } from "./habitRules.js";

export const REPEAT_UNITS = ["day", "week", "month", "year"];
const MAX_EVERY = { day: 365, week: 104, month: 60, year: 10 };

function text(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function normalizeRepeat(raw) {
  if (!raw || typeof raw !== "object" || !REPEAT_UNITS.includes(raw.unit)) return null;
  const every = Number(raw.every);
  return Number.isInteger(every) && every >= 1 && every <= MAX_EVERY[raw.unit] ? { every, unit: raw.unit } : null;
}

function normalizeHistoryItem(raw) {
  if (!raw || typeof raw !== "object" || !isValidDateKey(raw.plannedDate)) return null;
  if (!["done", "skipped", "moved"].includes(raw.status)) return null;
  const item = { plannedDate: raw.plannedDate, status: raw.status, at: typeof raw.at === "string" ? raw.at : "" };
  if (raw.status === "done") item.doneDate = isValidDateKey(raw.doneDate) ? raw.doneDate : raw.plannedDate;
  if (raw.status === "moved") {
    if (!isValidDateKey(raw.movedTo)) return null;
    item.movedTo = raw.movedTo;
  }
  // What the event looked like before this action — lets it be undone.
  if (isValidDateKey(raw.prevDate)) item.prevDate = raw.prevDate;
  if (isValidDateKey(raw.prevSlot)) item.prevSlot = raw.prevSlot;
  if (typeof raw.prevCompletedAt === "string") item.prevCompletedAt = raw.prevCompletedAt;
  return item;
}

export function normalizeEvent(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id) return null;
  const title = text(raw.title, 120);
  if (!title || !isValidDateKey(raw.date)) return null;
  return {
    id: raw.id,
    title,
    note: text(raw.note, 300),
    date: raw.date,
    // Start of the repeat rhythm, and the rhythm date the current
    // occurrence belongs to (it may have been moved to `date`).
    anchor: isValidDateKey(raw.anchor) ? raw.anchor : raw.date,
    slot: isValidDateKey(raw.slot) ? raw.slot : raw.date,
    repeat: normalizeRepeat(raw.repeat),
    history: Array.isArray(raw.history) ? raw.history.map(normalizeHistoryItem).filter(Boolean) : [],
    completedAt: typeof raw.completedAt === "string" ? raw.completedAt : null,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date(0).toISOString(),
  };
}

export function normalizeEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  return raw.map(normalizeEvent).filter((e) => e && !seen.has(e.id) && seen.add(e.id));
}

/**
 * The first date of the event's rhythm strictly after `after`. The rhythm is
 * anchor, anchor + interval, anchor + 2 intervals, … — always counted from
 * the anchor, so a monthly event on the 31st goes 31 Jan → 28 Feb → 31 Mar
 * instead of drifting to the 28th for good, and a weekly event stays on its
 * weekday however late an occurrence was done or wherever it was moved.
 */
export function rhythmDateAfter(anchor, repeat, after) {
  if (anchor > after) return anchor;
  if (repeat.unit === "day" || repeat.unit === "week") {
    const step = repeat.unit === "day" ? repeat.every : repeat.every * 7;
    return addDaysToKey(anchor, (Math.floor(daysBetween(anchor, after) / step) + 1) * step);
  }
  const months = repeat.unit === "month" ? repeat.every : repeat.every * 12;
  let k = Math.floor(monthsBetween(anchor, after) / months);
  let candidate = addMonthsToKey(anchor, k * months);
  while (candidate <= after && k < 10000) {
    k++;
    candidate = addMonthsToKey(anchor, k * months);
  }
  return candidate;
}

function monthsBetween(a, b) {
  const [ya, ma] = a.split("-").map(Number);
  const [yb, mb] = b.split("-").map(Number);
  return (yb - ya) * 12 + (mb - ma);
}

/** "upcoming" | "today" | "overdue" | "done" for an event, relative to `today`. */
export function eventStatus(event, today = todayKey()) {
  if (event.completedAt) return "done";
  if (event.date === today) return "today";
  return event.date < today ? "overdue" : "upcoming";
}

/** "Каждые 2 недели", "Раз в полгода", "Раз в год", … — or "Однократно". */
export function describeRepeat(repeat) {
  if (!repeat) return "Однократно";
  const { every, unit } = repeat;
  if (unit === "month" && every === 6) return "Раз в полгода";
  if (every === 1) return { day: "Каждый день", week: "Каждую неделю", month: "Каждый месяц", year: "Каждый год" }[unit];
  const words = {
    day: ["день", "дня", "дней"],
    week: ["неделю", "недели", "недель"],
    month: ["месяц", "месяца", "месяцев"],
    year: ["год", "года", "лет"],
  }[unit];
  return `Раз в ${every} ${pluralRu(every, words[0], words[1], words[2])}`;
}

/** "Сегодня", "Завтра", "Через 5 дней", "Просрочено на 2 дня". */
export function relativeDayText(date, today = todayKey()) {
  const diff = daysBetween(today, date);
  if (diff === 0) return "Сегодня";
  if (diff === 1) return "Завтра";
  if (diff === -1) return "Вчера";
  if (diff > 0) return `Через ${diff} ${pluralRu(diff, "день", "дня", "дней")}`;
  return `Просрочено на ${-diff} ${pluralRu(-diff, "день", "дня", "дней")}`;
}
