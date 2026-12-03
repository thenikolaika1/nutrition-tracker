// Pure date helpers. Dates are always represented either as {year, month, day}
// plain numbers (month is 0-11) or as "YYYY-MM-DD" string keys built manually
// (never via toISOString(), which shifts to UTC and can roll the day over).

const WEEKDAYS_MON_FIRST = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const MONTH_NAMES = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];

export function pad2(n) {
  return String(n).padStart(2, "0");
}

export function formatDateKey(year, month, day) {
  // month is 0-11
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

export function todayParts() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

export function todayKey() {
  const t = todayParts();
  return formatDateKey(t.year, t.month, t.day);
}

/** "YYYY-MM" key for a given month — used to detect a month boundary was crossed. */
export function monthKey(year, month) {
  return `${year}-${pad2(month + 1)}`;
}

export function dateKeyFromDate(date) {
  return formatDateKey(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDaysToKey(dateKey, delta) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + delta);
  return dateKeyFromDate(date);
}

// Only the last 3 days — today, yesterday, and the day before — can be
// checked off or edited. Everything older is locked, same as future dates.
export const EDITABLE_WINDOW_DAYS = 3;

/** {minKey, maxKey} inclusive bounds of the currently editable date range. */
export function editableDateRange() {
  const tKey = todayKey();
  return { minKey: addDaysToKey(tKey, -(EDITABLE_WINDOW_DAYS - 1)), maxKey: tKey };
}

export function isDateEditable(dateKey) {
  const { minKey, maxKey } = editableDateRange();
  return dateKey >= minKey && dateKey <= maxKey;
}

export function weekdayHeader() {
  return WEEKDAYS_MON_FIRST.slice();
}

export function monthLabel(year, month) {
  return `${MONTH_NAMES[month]} ${year}`;
}

export function daysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

export function prevMonth({ year, month }) {
  return month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 };
}

export function nextMonth({ year, month }) {
  return month === 11 ? { year: year + 1, month: 0 } : { year, month: month + 1 };
}

/**
 * Build a flat array of cells for a month grid, Monday-first, padded to full
 * weeks. Each cell is either null (blank filler) or
 * { day, dateKey, isFuture, isToday, isTooOld }.
 */
export function buildMonthGrid(year, month) {
  const first = new Date(year, month, 1);
  const mondayIndex = (first.getDay() + 6) % 7;
  const total = daysInMonth(year, month);
  const tKey = todayKey();
  const { minKey } = editableDateRange();

  const cells = [];
  for (let i = 0; i < mondayIndex; i++) cells.push(null);
  for (let day = 1; day <= total; day++) {
    const dateKey = formatDateKey(year, month, day);
    cells.push({
      day,
      dateKey,
      isFuture: dateKey > tKey,
      isToday: dateKey === tKey,
      isTooOld: dateKey < minKey,
    });
  }
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const trailing = 7 - remainder;
    for (let i = 0; i < trailing; i++) cells.push(null);
  }
  return cells;
}

/**
 * The earliest date that should count toward a habit's history: the older
 * of its creation date and the earliest logged entry (a user is allowed to
 * backfill past days for a habit right after creating it, so an entry can
 * legitimately predate `createdAt`).
 */
export function earliestRelevantDateKey(habit, entries) {
  const createdKey = dateKeyFromDate(new Date(habit.createdAt));
  const entryKeys = Object.keys(entries);
  if (entryKeys.length === 0) return createdKey;
  const earliestEntryKey = entryKeys.reduce((min, key) => (key < min ? key : min), entryKeys[0]);
  return earliestEntryKey < createdKey ? earliestEntryKey : createdKey;
}

/** Calendar dates during which the habit contributes to the daily goal. */
export function habitDayFilter(habit, entries) {
  const first = earliestRelevantDateKey(habit, entries);
  // History ends on the deletion day — or, for a habit archived by stage 1
  // or later (archivedAt set), on the archiving day; whichever came first.
  const ends = [habit.deletedAt, habit.archived ? habit.archivedAt : null]
    .filter((iso) => typeof iso === "string")
    .map((iso) => dateKeyFromDate(new Date(iso)));
  const last = ends.length ? ends.reduce((a, b) => (a < b ? a : b)) : null;
  const pauses = Array.isArray(habit.deletionGaps) ? habit.deletionGaps : [];
  return (key) => key >= first && (!last || key <= last) &&
    (entries[key] !== undefined || !pauses.some((gap) => gap && gap.after < key && key < gap.before));
}

/** All dateKeys within a given month, in order. */
export function allKeysInMonth(year, month) {
  const total = daysInMonth(year, month);
  const keys = [];
  for (let day = 1; day <= total; day++) keys.push(formatDateKey(year, month, day));
  return keys;
}

// ---------- Calendar arithmetic on "YYYY-MM-DD" keys (stage 1) ----------
// All built from y/m/d numbers via Date.UTC — never local Date math across
// days — so DST transitions can't shift a result by an hour into the wrong day.

function keyToUtc(key) {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function utcToKey(ms) {
  const date = new Date(ms);
  return formatDateKey(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** Whole days from `fromKey` to `toKey` (negative if toKey is earlier). */
export function daysBetween(fromKey, toKey) {
  return Math.round((keyToUtc(toKey) - keyToUtc(fromKey)) / 86400000);
}

/** ISO weekday of a date key: 1 = Monday … 7 = Sunday. */
export function isoWeekday(key) {
  const day = new Date(keyToUtc(key)).getUTCDay();
  return day === 0 ? 7 : day;
}

/** The Monday of the (Monday-first) week containing `key`. */
export function mondayOfKey(key) {
  return utcToKey(keyToUtc(key) - (isoWeekday(key) - 1) * 86400000);
}

/**
 * `key` moved by `delta` calendar months, clamped to the target month's
 * last day: Jan 31 + 1 month = Feb 28 (Feb 29 in a leap year).
 */
export function addMonthsToKey(key, delta) {
  const [y, m, d] = key.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  const year = Math.floor(index / 12);
  const month = index - year * 12;
  return formatDateKey(year, month, Math.min(d, daysInMonth(year, month)));
}

/** First / last day keys of the month `key` falls in. */
export function monthStartKey(key) {
  return key.slice(0, 8) + "01";
}

export function monthEndKey(key) {
  const [y, m] = key.split("-").map(Number);
  return formatDateKey(y, m - 1, daysInMonth(y, m - 1));
}

/** True for a well-formed, real calendar date key (rejects 2026-02-30). */
export function isValidDateKey(key) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m - 1);
}

const MONTH_GENITIVE = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

/** "3 декабря" (or "3 декабря 2027" when `withYear`). */
export function formatDayMonth(key, withYear = false) {
  const [y, m, d] = key.split("-").map(Number);
  return `${d} ${MONTH_GENITIVE[m - 1]}${withYear ? ` ${y}` : ""}`;
}
