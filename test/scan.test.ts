import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { scan } from "../src/scan.ts";
import type { Config } from "../src/types.ts";

const config: Config = {
  pages: [
    { name: "broken", url: "demo/broken.html" },
    { name: "fixed", url: "demo/fixed.html" },
    { name: "trap", url: "demo/trap.html" },
  ],
  tags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
  failOn: "serious",
  maxTabs: 50,
  baselineFile: "unused.json",
  reportDir: "unused",
};
const findings = await scan(config, (p) => pathToFileURL(resolve(p.url)).href);
const rules = (page: string) => new Set(findings.filter((f) => f.page === page).map((f) => f.rule));

test("fixed page is clean", () => {
  assert.deepEqual([...rules("fixed")], []);
});

test("broken page: axe finds the static problems", () => {
  for (const r of ["image-alt", "button-name", "select-name", "color-contrast", "html-has-lang"]) {
    assert.ok(rules("broken").has(r), `expected ${r}`);
  }
});

test("broken page: keyboard check finds hidden focus and a div used as a button", () => {
  assert.ok(rules("broken").has("focus-not-visible"));
  const unreachable = findings.filter((f) => f.rule === "unreachable-control");
  assert.equal(unreachable.length, 1);
  assert.match(unreachable[0]!.html ?? "", /fake-btn/);
});

test("trap page: focus trap is detected", () => {
  const trap = findings.find((f) => f.page === "trap" && f.rule === "focus-trap");
  assert.equal(trap?.target, "#email");
  assert.equal(trap?.impact, "critical");
});
