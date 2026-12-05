// V62: the «Испытания» section shows the award pictures (V54 photos with
// their lavender-pistachio backdrop), the same files in both themes; awards
// are chosen by meaning, never the same picture on neighbouring cards.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AWARDS, AWARD_FILES, CHALLENGE_AWARD, CHALLENGE_AWARD_PREFS, assignAwards, awardFile, challengeAwardHtml } from "../js/challengeAwards.js";
import { CHALLENGE_POOL, DIFFICULTY_RANK, pickMonthlyChallenges } from "../js/logic/challenges.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const sw = readFileSync(join(root, "sw.js"), "utf8");
const shell = [...sw.match(/const APP_SHELL = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

test("every challenge in the pool has its own award", () => {
  for (const { id } of CHALLENGE_POOL) assert.ok(AWARDS[CHALLENGE_AWARD[id]], `no award for ${id}`);
  assert.deepEqual(Object.keys(CHALLENGE_AWARD).sort(), CHALLENGE_POOL.map((c) => c.id).sort());
});

test("awards follow the meaning of the challenge", () => {
  assert.equal(CHALLENGE_AWARD.perfect_discipline, "trophy");
  assert.equal(CHALLENGE_AWARD.climb_summit, "crown");
  assert.equal(CHALLENGE_AWARD.stable_start, "lightning");
  assert.equal(CHALLENGE_AWARD.climb_third, "star");
  assert.equal(CHALLENGE_AWARD.all_by_plan, "shield");
  assert.equal(CHALLENGE_AWARD.warm_up, "star");
  // the trophy is the main prize: only the hardest challenge can get it
  assert.deepEqual(Object.keys(CHALLENGE_AWARD_PREFS).filter((id) => CHALLENGE_AWARD_PREFS[id].includes("trophy")), ["perfect_discipline"]);
  for (const [id, prefs] of Object.entries(CHALLENGE_AWARD_PREFS)) {
    assert.equal(prefs.length, 3, id);
    assert.equal(new Set(prefs).size, 3, `${id}: fallbacks must differ`);
    for (const k of prefs) assert.ok(AWARDS[k], `${id}: unknown award ${k}`);
  }
});

// The same order as the «Испытания» screen: easy -> medium -> hard, stable.
const screenOrder = (mk) => pickMonthlyChallenges(mk).slice().sort((a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty]).map((c) => c.id);
const months = [];
for (let y = 2026; y <= 2030; y++) for (let m = 1; m <= 12; m++) months.push(`${y}-${String(m).padStart(2, "0")}`);

test("2026–2030: neighbouring challenges never share an award, and the choice is stable", () => {
  assert.equal(months.length, 60);
  let own = 0;
  for (const mk of months) {
    const ids = screenOrder(mk);
    const a = assignAwards(ids);
    assert.deepEqual(assignAwards(ids), a, `${mk}: not deterministic`);
    assert.deepEqual(Object.keys(a).sort(), ids.slice().sort(), `${mk}: a card without an award`);
    ids.forEach((id, i) => {
      assert.ok(CHALLENGE_AWARD_PREFS[id].includes(a[id]), `${mk}: ${id} got an award outside its list`);
      if (i) assert.notEqual(a[id], a[ids[i - 1]], `${mk}: ${ids[i - 1]} and ${id} show the same award`);
      if (a[id] === CHALLENGE_AWARD[id]) own++;
    });
  }
  // meaning first: the vast majority of cards keep their own award
  assert.ok(own / (months.length * 5) >= 0.85, `only ${own} of ${months.length * 5} cards keep their own award`);
});

test("own awards are kept whenever neighbours already differ; a clash changes one card only", () => {
  assert.deepEqual(assignAwards(["stable_start", "climb_third", "iron_will"]), { stable_start: "lightning", climb_third: "star", iron_will: "crown" });
  // December 2026: Разгон and Восхождение на треть are neighbours, both «star»
  assert.deepEqual(assignAwards(screenOrder("2026-12")), {
    stable_start: "lightning", warm_up: "star", climb_third: "shield", iron_will: "crown", perfect_discipline: "trophy",
  });
  assert.deepEqual(assignAwards(["no_such", "warm_up"]), { warm_up: "star" });
});

test("award files exist, are small and are cached for offline use", () => {
  assert.equal(AWARD_FILES.length, 10);
  for (const f of AWARD_FILES) {
    assert.ok(existsSync(join(root, f)), f);
    assert.ok(statSync(join(root, f)).size < 120 * 1024, `${f} is too large`);
    assert.ok(shell.includes(f), `${f} is missing from APP_SHELL`);
  }
  assert.ok(shell.includes("./js/challengeAwards.js"));
});

test("the watermarked flame picture is not used", () => {
  assert.equal(Object.keys(AWARDS).includes("flame"), false);
  assert.doesNotMatch(JSON.stringify(AWARD_FILES), /flame/);
});

test("card and banner markup: same file for both themes, decorative image", () => {
  const card = challengeAwardHtml("perfect_discipline", "card");
  assert.match(challengeAwardHtml("climb_third", "card", "shield"), /award-shield-card\.jpg/);
  assert.match(card, /^<img class="challenge-award" src="\.\/assets\/challenges\/award-trophy-card\.jpg" width="360" height="360" alt=""/);
  assert.match(challengeAwardHtml("climb_summit", "banner"), /award-crown-banner\.jpg/);
  assert.doesNotMatch(card, /theme|dark|light/);
  assert.equal(awardFile("star", "card"), "./assets/challenges/award-star-card.jpg");
});

test("an unknown challenge falls back to a drawn scene, not a broken image", () => {
  assert.match(challengeAwardHtml("no_such_challenge", "card"), /^<svg class="art"/);
});
