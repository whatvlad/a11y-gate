export type Impact = "minor" | "moderate" | "serious" | "critical";

export const IMPACT_ORDER: Impact[] = ["minor", "moderate", "serious", "critical"];

export interface PageConfig {
  name: string;
  /** http(s) URL, or a path relative to the config file (opened as file://). */
  url: string;
}

export interface Config {
  pages: PageConfig[];
  /** axe-core tags to run, e.g. wcag2a, wcag2aa, wcag22aa. */
  tags: string[];
  /** Build fails on new findings at or above this impact. */
  failOn: Impact;
  /** Max Tab presses per page for the keyboard check. */
  maxTabs: number;
  baselineFile: string;
  reportDir: string;
}

export interface Finding {
  /** Stable id: source + rule + page + element. Used for the baseline. */
  id: string;
  source: "axe" | "keyboard";
  rule: string;
  impact: Impact;
  page: string;
  target: string;
  summary: string;
  help: string;
  helpUrl?: string;
  wcag: string[];
  html?: string;
}
