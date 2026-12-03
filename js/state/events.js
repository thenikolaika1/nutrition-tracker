// Planned events and procedures — mutations (pure helpers: js/logic/events.js).
// Every action is recorded in the event's history, and the latest one can be
// undone, so a mis-tap never loses a date.

import { loadState, saveState, generateId } from "./storage.js";
import { normalizeEvent, rhythmDateAfter } from "../logic/events.js";
import { isValidDateKey, todayKey } from "../logic/dateUtils.js";

export function getEvents() {
  return loadState().events;
}

export function addEvent({ title, note = "", date, repeat = null }) {
  const state = loadState();
  const event = normalizeEvent({ id: generateId("ev"), title, note, date, anchor: date, slot: date, repeat, history: [], createdAt: new Date().toISOString() });
  if (!event) return null;
  state.events.push(event);
  saveState(state);
  return event;
}

function mutate(id, fn) {
  const state = loadState();
  const index = state.events.findIndex((e) => e.id === id);
  if (index === -1) return null;
  const next = normalizeEvent(fn(structuredClone(state.events[index])));
  if (!next) return null;
  state.events[index] = next;
  saveState(state);
  return next;
}

/** Edits title/note; a new date or repeat restarts the rhythm from that date. History is kept. */
export function updateEvent(id, { title, note, date, repeat }) {
  return mutate(id, (event) => {
    const rhythmChanged = date !== event.date || JSON.stringify(repeat || null) !== JSON.stringify(event.repeat);
    const next = { ...event, title, note, date, repeat };
    if (rhythmChanged) {
      next.anchor = date;
      next.slot = date;
      next.completedAt = null;
    }
    return next;
  });
}

/**
 * Moves the current occurrence to the next one in the rhythm (or closes a
 * one-off event), recording `item` in the history.
 */
function advance(event, item, handledOn) {
  const at = new Date().toISOString();
  event.history.push({ ...item, at, prevDate: event.date, prevSlot: event.slot, prevCompletedAt: event.completedAt });
  if (event.repeat) {
    const after = handledOn > event.slot ? handledOn : event.slot;
    event.slot = rhythmDateAfter(event.anchor, event.repeat, after);
    event.date = event.slot;
  } else {
    event.completedAt = at;
  }
  return event;
}

/** Marks the current occurrence done on `doneDate` (default today). */
export function completeEvent(id, doneDate = todayKey()) {
  return mutate(id, (event) => {
    if (event.completedAt) return event;
    return advance(event, { plannedDate: event.date, status: "done", doneDate }, doneDate);
  });
}

/** Skips the current occurrence (a one-off event is closed as skipped). */
export function skipEvent(id) {
  return mutate(id, (event) => {
    if (event.completedAt) return event;
    return advance(event, { plannedDate: event.date, status: "skipped" }, event.date);
  });
}

/** Moves only the current occurrence to `newDate`; the repeat rhythm is unchanged. */
export function moveEvent(id, newDate) {
  if (!isValidDateKey(newDate)) return null;
  return mutate(id, (event) => {
    if (event.completedAt || newDate === event.date) return event;
    event.history.push({
      plannedDate: event.date,
      status: "moved",
      movedTo: newDate,
      at: new Date().toISOString(),
      prevDate: event.date,
      prevSlot: event.slot,
      prevCompletedAt: event.completedAt,
    });
    event.date = newDate;
    return event;
  });
}

/** Undoes the latest history action (done / skipped / moved). */
export function undoLastEventAction(id) {
  return mutate(id, (event) => {
    const last = event.history.pop();
    if (!last) return event;
    event.date = isValidDateKey(last.prevDate) ? last.prevDate : last.plannedDate;
    event.slot = isValidDateKey(last.prevSlot) ? last.prevSlot : event.date;
    event.completedAt = typeof last.prevCompletedAt === "string" ? last.prevCompletedAt : null;
    return event;
  });
}

export function deleteEvent(id) {
  const state = loadState();
  state.events = state.events.filter((e) => e.id !== id);
  saveState(state);
}
