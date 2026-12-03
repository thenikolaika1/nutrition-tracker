// V54 colour system: every colour lives in css/variables.css. These static
// checks keep it that way (no stray literal colours in other stylesheets or
// in the app's scripts/markup) and keep the two dark-theme blocks in sync.

import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(join(root, p), "utf8");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const COLOR = /#[0-9a-f]{3,8}\b|rgba?\(\s*\d|hsla?\(\s*\d/i;

test("no literal colours in stylesheets other than variables.css", () => {
  for (const f of readdirSync(join(root, "css")).filter((n) => n.endsWith(".css") && n !== "variables.css")) {
    const lines = stripComments(read(`css/${f}`)).split("\n");
    lines.forEach((line, i) => assert.ok(!COLOR.test(line), `css/${f}:${i + 1} hard-codes a colour: ${line.trim()}`));
  }
});

test("app scripts use tokens, not literal colours (except new-habit default colours)", () => {
  const walk = (dir) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : d.name.endsWith(".js") ? [`${dir}/${d.name}`] : []));
  for (const f of walk("js")) {
    stripComments(read(f)).split("\n").forEach((line, i) => {
      // Stored per-habit colours (PALETTE / popular presets) are user data, not UI chrome.
      if (/PALETTE|color: "#[0-9a-f]{6}"/i.test(line)) return;
      // "#id" selectors are not colours.
      const cleaned = line.replace(/["'`]#[a-z][\w-]*/gi, "");
      assert.ok(!/#[0-9a-f]{6}\b|rgba?\(\s*\d/i.test(cleaned), `${f}:${i + 1} hard-codes a colour: ${line.trim()}`);
    });
  }
});

test("both dark-theme blocks define exactly the same tokens and values", () => {
  const css = read("css/variables.css");
  const block = (opener) => {
    const body = css.slice(css.indexOf(opener) + opener.length);
    return body.slice(0, body.indexOf("}")).split("\n").map((l) => l.trim()).filter((l) => l.startsWith("--")).sort();
  };
  const media = block(':root:not([data-theme="light"]) {');
  const attr = block(':root[data-theme="dark"] {');
  assert.ok(media.length > 20);
  assert.deepEqual(media, attr);
});

test("logo colours are the brand tokens; PWA colours match the light background", () => {
  const css = read("css/variables.css");
  for (const [token, hex] of [["--brand-pistachio", "#c8df98"], ["--brand-lavender", "#cdc6ee"], ["--brand-sky", "#61b2e1"]]) {
    assert.match(css, new RegExp(`${token}: ${hex};`));
  }
  const bg = css.match(/:root \{[\s\S]*?--color-bg: (#[0-9a-f]{6});/)[1];
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.theme_color, bg);
  assert.equal(manifest.background_color, bg);
  assert.match(read("index.html"), new RegExp(`name="theme-color" content="${bg}"`));
});
