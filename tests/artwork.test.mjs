// V61: the drawn illustration collection (js/artwork.js).
// Every monthly challenge and every habit topic must have its own picture,
// pictures must be self-contained SVG (no network, no literal colours), and
// the topic picker must not disturb the «Мои привычки» line icons.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGE_ART_IDS,
  HABIT_ART_IDS,
  artTopicForName,
  challengeArt,
  habitArt,
} from "../js/artwork.js";
import { CHALLENGE_POOL } from "../js/logic/challenges.js";
import { HABIT_ICON_TOPICS, pickHabitIconTopic } from "../js/logic/habitIconTopics.js";

const isArt = (markup) => /^<svg class="art" viewBox="0 0 240 180"/.test(markup) && markup.endsWith("</svg>");

test("every challenge in the pool has its own illustration", () => {
  for (const { id } of CHALLENGE_POOL) {
    assert.ok(CHALLENGE_ART_IDS.includes(id), `no picture for challenge ${id}`);
    assert.ok(isArt(challengeArt(id, "x")), id);
  }
  const bodies = new Set(CHALLENGE_POOL.map(({ id }) => challengeArt(id).replace(/(id|url\(#|href="#|mask="url\(#)[^"')]*/g, "")));
  assert.equal(bodies.size, CHALLENGE_POOL.length, "two challenges share the same picture");
});

test("every habit topic, plus the checkup picture, has its own illustration", () => {
  for (const { id } of HABIT_ICON_TOPICS) assert.ok(HABIT_ART_IDS.includes(id), `no picture for topic ${id}`);
  assert.ok(HABIT_ART_IDS.includes("checkup"));
  for (const id of HABIT_ART_IDS) assert.ok(isArt(habitArt(id, id)), id);
  assert.ok(isArt(habitArt(null, "Своя привычка")), "universal picture");
  assert.ok(isArt(habitArt("no-such-topic")), "unknown topic falls back to universal");
});

test("illustrations are offline, token-coloured and accessible", () => {
  const all = [...CHALLENGE_ART_IDS.map((id) => challengeArt(id, id)), ...HABIT_ART_IDS.map((id) => habitArt(id, id)), habitArt(null, "u")];
  for (const svg of all) {
    assert.doesNotMatch(svg, /https?:|<image|\.png|\.jpe?g|assets\/habits/, "no external or raster resources");
    assert.doesNotMatch(svg, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, "colours come from --art-* tokens only");
    assert.match(svg, /role="img" aria-label="[^"]+"/);
  }
});

test("habit names are escaped in the label; unlabeled pictures are hidden from screen readers", () => {
  const s = habitArt(null, 'Вода "8" <b>&');
  assert.match(s, /aria-label="Вода &quot;8&quot; &lt;b&gt;&amp;"/);
  assert.doesNotMatch(s, /<b>/);
  assert.match(challengeArt("warm_up"), /^<svg class="art"[^>]* aria-hidden="true"/);
});

test("gradient and mask ids are unique per render (many pictures on one page)", () => {
  const ids = (s) => [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const a = ids(habitArt("sleep")), b = ids(habitArt("sleep"));
  assert.ok(a.length > 0);
  assert.equal(a.filter((x) => b.includes(x)).length, 0);
});

test("medical tests and check-ups get the checkup picture", () => {
  for (const name of ["Сдать анализы", "Анализ крови", "Плановый осмотр", "Чек-ап", "Измерить давление", "Записаться к врачу", "УЗИ", "Диагностика"])
    assert.equal(artTopicForName(name), "checkup", name);
  for (const [name, topic] of [["Просмотр фильма без телефона", pickHabitIconTopic("Просмотр фильма без телефона")], ["Стаканы воды", "water"], ["Сон до 23:00", "sleep"], ["Моя привычка", null]])
    assert.equal(artTopicForName(name), topic, name);
});

test("«Мои привычки» line icons are untouched: no checkup topic among them", () => {
  assert.equal(HABIT_ICON_TOPICS.some((t) => t.id === "checkup"), false);
});
