// V62: the «Испытания» section shows fixed award pictures (V54 photos with
// their lavender-pistachio backdrop), the same files in both themes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AWARDS, AWARD_FILES, CHALLENGE_AWARD, awardFile, challengeAwardHtml } from "../js/challengeAwards.js";
import { CHALLENGE_POOL } from "../js/logic/challenges.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const sw = readFileSync(join(root, "sw.js"), "utf8");
const shell = [...sw.match(/const APP_SHELL = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

test("every challenge in the pool has a fixed award", () => {
  for (const { id } of CHALLENGE_POOL) assert.ok(AWARDS[CHALLENGE_AWARD[id]], `no award for ${id}`);
  assert.deepEqual(Object.keys(CHALLENGE_AWARD).sort(), CHALLENGE_POOL.map((c) => c.id).sort());
});

test("awards follow the meaning of the challenge", () => {
  assert.equal(CHALLENGE_AWARD.perfect_discipline, "trophy");
  assert.equal(CHALLENGE_AWARD.climb_summit, "crown");
  assert.equal(CHALLENGE_AWARD.stable_start, "lightning");
  assert.equal(CHALLENGE_AWARD.climb_third, "star");
  assert.equal(CHALLENGE_AWARD.all_by_plan, "shield");
  // the trophy is the main prize: only the hardest challenge gets it
  assert.deepEqual(Object.keys(CHALLENGE_AWARD).filter((id) => CHALLENGE_AWARD[id] === "trophy"), ["perfect_discipline"]);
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
  assert.match(card, /^<img class="challenge-award" src="\.\/assets\/challenges\/award-trophy-card\.jpg" width="360" height="360" alt=""/);
  assert.match(challengeAwardHtml("climb_summit", "banner"), /award-crown-banner\.jpg/);
  assert.doesNotMatch(card, /theme|dark|light/);
  assert.equal(awardFile("star", "card"), "./assets/challenges/award-star-card.jpg");
});

test("an unknown challenge falls back to a drawn scene, not a broken image", () => {
  assert.match(challengeAwardHtml("no_such_challenge", "card"), /^<svg class="art"/);
});
