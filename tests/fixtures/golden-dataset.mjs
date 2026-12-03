// Fixed, hand-shaped dataset for the golden (characterization) tests in
// tests/golden.test.mjs. It deliberately exercises every input shape the
// progress logic distinguishes: boolean and numeric habits (single numbers
// and per-set arrays), a habit created mid-month, an entry backfilled
// before createdAt, a soft-deleted habit, a restored habit with a deletion
// gap (plus one entry logged inside that gap), streaks long enough to earn
// both the 7- and 30-day bonuses, and a shortened first ascent.
//
// "Today" for all golden tests is TODAY below. Changing anything in this
// file invalidates tests/fixtures/golden-expected.json.

export const TODAY = new Date(2026, 2, 20, 12); // 2026-03-20, local noon
export const FIRST_ASCENT_START = "2026-01-10";

const pad = (n) => String(n).padStart(2, "0");
const key = (m, d) => `2026-${pad(m)}-${pad(d)}`;

function range(m, from, to) {
  const out = [];
  for (let d = from; d <= to; d++) out.push(key(m, d));
  return out;
}

export function buildHabits() {
  return [
    { id: "water", name: "Вода", type: "boolean", unit: "", target: null, createdAt: "2026-01-10T09:00:00", archived: false, deletedAt: null, icon: "💧", color: "#3a7bd5", description: "" },
    { id: "steps", name: "Шаги", type: "numeric", unit: "шагов", target: null, createdAt: "2026-01-10T09:05:00", archived: false, deletedAt: null, icon: "👣", color: "#2f9e6e", description: "" },
    { id: "push", name: "Отжимания", type: "numeric", unit: "раз", target: null, createdAt: "2026-02-05T18:00:00", archived: false, deletedAt: null, icon: "💪", color: "#c94f4f", description: "" },
    {
      id: "read", name: "Чтение", type: "boolean", unit: "", target: null, createdAt: "2026-01-10T21:00:00", archived: false,
      deletedAt: null, deletionGaps: [{ after: "2026-02-15", before: "2026-02-20" }], icon: "📚", color: "#7a5cd6", description: "",
    },
    { id: "old", name: "Старая", type: "boolean", unit: "", target: null, createdAt: "2026-01-10T10:00:00", archived: false, deletedAt: "2026-02-10T08:00:00", icon: "⭐", color: "#d9822b", description: "" },
  ];
}

export function buildEntries() {
  const water = {};
  // 42-day run (Jan 10 – Feb 20) earns both streak bonuses, then a gap.
  for (const k of [...range(1, 10, 31), ...range(2, 1, 20)]) water[k] = true;
  for (const k of range(3, 1, 20)) if (k !== "2026-03-08") water[k] = true;

  const steps = {};
  [...range(1, 10, 31), ...range(2, 1, 28), ...range(3, 1, 20)].forEach((k, i) => {
    if (i % 4 !== 3) steps[k] = 4000 + i * 50; // every 4th day missed
  });
  steps["2026-02-11"] = 0; // logged zero is not "done"

  const push = { "2026-02-03": [10, 12] }; // backfilled before createdAt
  range(2, 5, 28).forEach((k, i) => {
    if (i % 3 === 0) push[k] = [10, 15];
    else if (i % 3 === 1) push[k] = 20;
  });
  for (const k of range(3, 1, 19)) push[k] = [5, 5, 5];

  const read = {};
  for (const k of range(1, 10, 25)) read[k] = true;
  for (const k of range(2, 1, 15)) read[k] = true;
  read["2026-02-17"] = true; // inside the deletion gap: still counts
  for (const k of range(3, 10, 20)) read[k] = true;

  const old = {};
  for (const k of range(1, 10, 20)) old[k] = true;
  old["2026-02-09"] = true;

  return { water, steps, push, read, old };
}
