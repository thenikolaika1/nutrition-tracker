// Rebuilds earlier releases from git history for the update / rollback suite.
// Needs the full history (CI: actions/checkout with fetch-depth: 0).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const RELEASES = {
  r62: "ec2a21bb106b286bed07a42ba480e23107027c82", // V62
  r63: "873438fed800acf223ee830a08ae7b92a9cfe8f3", // V63
  v52: "13179c7a8733b0a1474abd63cfebf355cb0f47a7", // V52 (schema 2)
  // A LOCAL stand-in of Habit Mountain V49: this repository's first commit.
  // Served under /habit-mountain/ on the test origin only; the real Habit
  // Mountain is never contacted or modified.
  hm49: "53afbec95e3a79835b461d619146786c838215e9",
};

export function extract(repo, commit, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const tar = execFileSync("git", ["-C", repo, "archive", "--format=tar", commit], { maxBuffer: 1 << 30 });
  execFileSync("tar", ["-x", "-C", dest], { input: tar, maxBuffer: 1 << 30 });
}

/** Copies the tree under test (without .git, node_modules, test-results). */
export function copyTree(src, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  const skip = new Set([".git", "node_modules", "test-results"]);
  const walk = (from, to) => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      if (skip.has(e.name)) continue;
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) walk(a, b);
      else if (e.isFile()) fs.copyFileSync(a, b);
    }
  };
  walk(src, dest);
}

export function prepareUpdateWork(repo, site, work) {
  fs.mkdirSync(work, { recursive: true });
  for (const name of ["r62", "r63", "v52"]) extract(repo, RELEASES[name], path.join(work, name));
  copyTree(site, path.join(work, "new"));
  extract(repo, RELEASES.hm49, path.join(work, "site/habit-mountain"));
  fs.cpSync(path.join(work, "r62"), path.join(work, "site/nutrition-tracker"), { recursive: true });
}
