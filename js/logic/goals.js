// Goals for a month or a year (stage 1) — independent of habits and of the
// mountain. Pure helpers only; mutations live in js/state/goals.js.
//
// goal = {
//   id, title, note,
//   period: "month" | "year",
//   periodKey: "2026-12" (month) | "2026" (year),
//   kind: "simple" | "quantity",       // a single tick, or "N units"
//   target: number | null,             // quantity goals only
//   unit: string,                      // quantity goals only
//   progress: number,                  // quantity goals: amount so far
//   completedAt: ISO string | null,
//   createdAt: ISO string,
// }

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const YEAR_KEY = /^\d{4}$/;

function text(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function normalizeGoal(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id) return null;
  const period = raw.period === "year" ? "year" : "month";
  const periodKey = typeof raw.periodKey === "string" && (period === "year" ? YEAR_KEY : MONTH_KEY).test(raw.periodKey) ? raw.periodKey : null;
  const title = text(raw.title, 120);
  if (!periodKey || !title) return null;
  const kind = raw.kind === "quantity" ? "quantity" : "simple";
  const target = Number(raw.target);
  const progress = Number(raw.progress);
  return {
    id: raw.id,
    title,
    note: text(raw.note, 300),
    period,
    periodKey,
    kind,
    target: kind === "quantity" && Number.isFinite(target) && target > 0 ? target : null,
    unit: kind === "quantity" ? text(raw.unit, 20) : "",
    progress: kind === "quantity" && Number.isFinite(progress) && progress > 0 ? progress : 0,
    completedAt: typeof raw.completedAt === "string" ? raw.completedAt : null,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date(0).toISOString(),
  };
}

export function normalizeGoals(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  return raw.map(normalizeGoal).filter((g) => g && !seen.has(g.id) && seen.add(g.id));
}

/** 0..1 — a simple goal is 0 or 1; a quantity goal is progress / target. */
export function goalFraction(goal) {
  if (goal.completedAt) return 1;
  if (goal.kind !== "quantity" || !goal.target) return 0;
  return Math.max(0, Math.min(1, goal.progress / goal.target));
}

export function periodKeyFor(period, date = new Date()) {
  const y = date.getFullYear();
  return period === "year" ? String(y) : `${y}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** "current" | "past" | "future" relative to `now`. */
export function periodStatus(goal, now = new Date()) {
  const current = periodKeyFor(goal.period, now);
  if (goal.periodKey === current) return "current";
  return goal.periodKey < current ? "past" : "future";
}

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

export function periodLabel(period, periodKey) {
  if (period === "year") return `${periodKey} год`;
  const [y, m] = periodKey.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** The same kind of period right after `periodKey` ("2026-12" -> "2027-01", "2026" -> "2027"). */
export function nextPeriodKey(period, periodKey) {
  if (period === "year") return String(Number(periodKey) + 1);
  const [y, m] = periodKey.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function formatAmount(n) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace(".", ",");
}
