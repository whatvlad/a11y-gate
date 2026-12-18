import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { IMPACT_ORDER, type Finding, type Impact } from "./types.ts";

export interface BaselineEntry {
  id: string;
  rule: string;
  page: string;
  target: string;
}

export function makeId(source: string, rule: string, page: string, target: string): string {
  // Normalise volatile parts of selectors (generated ids/classes with digits),
  // so a rebuild that renames `.btn-3f9a2` does not look like a new problem.
  const stable = target.replace(/[-_][a-z0-9]*\d[a-z0-9]*/gi, "-*");
  return `${source}:${rule}@${page}::${stable}`;
}

export function loadBaseline(file: string): Set<string> {
  if (!existsSync(file)) return new Set();
  const data = JSON.parse(readFileSync(file, "utf8")) as { findings: BaselineEntry[] };
  return new Set(data.findings.map((f) => f.id));
}

export function saveBaseline(file: string, findings: Finding[]): void {
  const entries: BaselineEntry[] = findings
    .map(({ id, rule, page, target }) => ({ id, rule, page, target }))
    .sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(file, JSON.stringify({ findings: entries }, null, 2) + "\n");
}

export function atLeast(impact: Impact, threshold: Impact): boolean {
  return IMPACT_ORDER.indexOf(impact) >= IMPACT_ORDER.indexOf(threshold);
}

export interface Diff {
  /** Not in the baseline. */
  added: Finding[];
  /** Added and at or above failOn: these fail the build. */
  blocking: Finding[];
  /** Already known (in the baseline). */
  known: Finding[];
  /** In the baseline but no longer found: fixed. */
  fixed: string[];
}

/** Page name stored in an id built by makeId(). */
export const pageOf = (id: string): string => /@(.*?)::/.exec(id)?.[1] ?? "";

/**
 * @param scannedPages pages in this run. Baseline entries for other pages are
 *   ignored: a page that was not scanned is not "fixed".
 */
export function diff(findings: Finding[], baseline: Set<string>, failOn: Impact, scannedPages?: string[]): Diff {
  const seen = new Set(findings.map((f) => f.id));
  const inScope = (id: string) => !scannedPages || scannedPages.includes(pageOf(id));
  const added = findings.filter((f) => !baseline.has(f.id));
  return {
    added,
    blocking: added.filter((f) => atLeast(f.impact, failOn)),
    known: findings.filter((f) => baseline.has(f.id)),
    fixed: [...baseline].filter((id) => inScope(id) && !seen.has(id)).sort(),
  };
}
