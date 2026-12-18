import { readFileSync, writeFileSync, mkdirSync, appendFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { scan } from "./scan.ts";
import { loadBaseline, saveBaseline, diff } from "./baseline.ts";
import { htmlReport, markdownSummary } from "./report.ts";
import type { Config } from "./types.ts";

const { values } = parseArgs({
  options: {
    config: { type: "string", default: "a11y.config.json" },
    "update-baseline": { type: "boolean", default: false },
  },
});

const configPath = resolve(values.config!);
const root = dirname(configPath);
const config: Config = {
  tags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
  failOn: "serious",
  maxTabs: 100,
  baselineFile: "a11y-baseline.json",
  reportDir: "a11y-report",
  ...JSON.parse(readFileSync(configPath, "utf8")),
};

// "https://site/" is used as is, an existing local file is opened as file://,
// and a bare domain such as "example.com" gets https:// in front.
const resolveUrl = (p: { url: string }) => {
  if (/^https?:\/\//.test(p.url)) return p.url;
  const local = resolve(root, p.url);
  if (existsSync(local)) return pathToFileURL(local).href;
  if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(p.url)) return `https://${p.url}`;
  throw new Error(`Page "${p.url}" is neither a URL nor an existing file`);
};

const findings = await scan(config, resolveUrl);
const baselineFile = resolve(root, config.baselineFile);

if (values["update-baseline"]) {
  saveBaseline(baselineFile, findings);
  console.log(`Baseline updated: ${findings.length} known finding(s) -> ${baselineFile}`);
  process.exit(0);
}

const d = diff(findings, loadBaseline(baselineFile), config.failOn, config.pages.map((p) => p.name));
const reportDir = resolve(root, config.reportDir);
mkdirSync(reportDir, { recursive: true });
writeFileSync(resolve(reportDir, "index.html"), htmlReport(d, config.failOn));
writeFileSync(resolve(reportDir, "findings.json"), JSON.stringify({ ...d, all: findings }, null, 2));
const md = markdownSummary(d, config.failOn);
writeFileSync(resolve(reportDir, "summary.md"), md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);

console.log(md);
console.log(`Report: ${resolve(reportDir, "index.html")}`);
process.exit(d.blocking.length ? 1 : 0);
