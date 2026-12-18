import { test } from "node:test";
import assert from "node:assert/strict";
import { diff, makeId, atLeast } from "../src/baseline.ts";
import type { Finding } from "../src/types.ts";

const f = (rule: string, impact: Finding["impact"], target = "img"): Finding => ({
  id: makeId("axe", rule, "home", target),
  source: "axe",
  rule,
  impact,
  page: "home",
  target,
  summary: "",
  help: "",
  wcag: [],
});

test("ids ignore generated parts of selectors", () => {
  assert.equal(makeId("axe", "image-alt", "home", ".card-3f9a2 > img"), makeId("axe", "image-alt", "home", ".card-a81c0 > img"));
  assert.notEqual(makeId("axe", "image-alt", "home", ".card > img"), makeId("axe", "image-alt", "home", ".hero > img"));
});

test("impact threshold", () => {
  assert.ok(atLeast("critical", "serious"));
  assert.ok(atLeast("serious", "serious"));
  assert.ok(!atLeast("moderate", "serious"));
});

test("known issues do not block, new ones at or above failOn do", () => {
  const known = f("image-alt", "critical");
  const newSerious = f("color-contrast", "serious", ".hint");
  const newMinor = f("region", "moderate", "div");
  const d = diff([known, newSerious, newMinor], new Set([known.id]), "serious");
  assert.deepEqual(d.known.map((x) => x.rule), ["image-alt"]);
  assert.deepEqual(d.added.map((x) => x.rule), ["color-contrast", "region"]);
  assert.deepEqual(d.blocking.map((x) => x.rule), ["color-contrast"]);
});

test("baseline entries that disappeared are reported as fixed", () => {
  const d = diff([], new Set(["axe:image-alt@home::img"]), "serious");
  assert.deepEqual(d.fixed, ["axe:image-alt@home::img"]);
  assert.equal(d.blocking.length, 0);
});

test("baseline entries for pages that were not scanned are not reported as fixed", () => {
  const baseline = new Set(["axe:image-alt@home::img", "axe:image-alt@demo::img"]);
  const d = diff([], baseline, "serious", ["home"]);
  assert.deepEqual(d.fixed, ["axe:image-alt@home::img"]);
});
