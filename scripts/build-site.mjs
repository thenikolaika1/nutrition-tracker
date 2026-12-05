#!/usr/bin/env node
// Copies only the files the site needs into a folder for GitHub Pages
// (no tests, node_modules or tooling), then checks that every file the
// service worker precaches is present — a missing one would break install.
//   node scripts/build-site.mjs _site
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.argv[2] || "_site");
const ENTRIES = [".nojekyll", "index.html", "manifest.json", "sw.js", "assets", "css", "icons", "js"];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const e of ENTRIES) fs.cpSync(path.join(REPO, e), path.join(OUT, e), { recursive: true });

const sw = fs.readFileSync(path.join(OUT, "sw.js"), "utf8");
const shell = [...sw.slice(sw.indexOf("APP_SHELL")).split("];")[0].matchAll(/"\.\/([^"]*)"/g)].map((m) => m[1]).filter(Boolean);
const missing = shell.filter((f) => !fs.existsSync(path.join(OUT, f)));
if (missing.length) {
  console.error("Files precached by sw.js but missing from the site:\n  " + missing.join("\n  "));
  process.exit(1);
}
console.log(`Site ready in ${OUT}: ${ENTRIES.length} entries, ${shell.length} precached files present.`);
