import type { Diff } from "./baseline.ts";
import { IMPACT_ORDER, type Finding } from "./types.ts";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const byImpact = (a: Finding, b: Finding) =>
  IMPACT_ORDER.indexOf(b.impact) - IMPACT_ORDER.indexOf(a.impact) || a.page.localeCompare(b.page) || a.rule.localeCompare(b.rule);

function rows(list: Finding[], status: string): string {
  return list
    .sort(byImpact)
    .map(
      (f) => `<tr class="${f.impact}">
  <td><span class="pill ${f.impact}">${f.impact}</span></td>
  <td>${esc(status)}</td>
  <td>${esc(f.page)}</td>
  <td><b>${f.helpUrl ? `<a href="${esc(f.helpUrl)}">${esc(f.rule)}</a>` : esc(f.rule)}</b><br>${esc(f.summary)}</td>
  <td>${f.wcag.map(esc).join(", ") || "best practice"}</td>
  <td><code>${esc(f.target)}</code>${f.html ? `<pre>${esc(f.html)}</pre>` : ""}</td>
  <td>${esc(f.help)}</td>
</tr>`,
    )
    .join("\n");
}

export function htmlReport(d: Diff, failOn: string): string {
  const status = d.blocking.length ? `FAIL: ${d.blocking.length} new issue(s) at ${failOn} or above` : "PASS: no new blocking issues";
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>a11y-gate report</title>
<style>
  body { font: 15px/1.45 system-ui, sans-serif; margin: 2rem; color: #1a1a1a; }
  h1 { font-size: 1.5rem; margin: 0 0 .25rem; }
  .status { font-weight: 700; padding: .5rem .75rem; border-radius: 6px; display: inline-block; }
  .status.fail { background: #fde8e8; color: #8a1111; }
  .status.pass { background: #e6f4ea; color: #12512a; }
  table { border-collapse: collapse; width: 100%; margin-top: 1rem; }
  th, td { border-bottom: 1px solid #ddd; padding: .5rem; text-align: left; vertical-align: top; }
  th { background: #f4f4f4; position: sticky; top: 0; }
  pre { white-space: pre-wrap; font-size: 12px; background: #f7f7f7; padding: .25rem; margin: .25rem 0 0; }
  .pill { padding: 1px 8px; border-radius: 10px; font-size: 12px; font-weight: 700; }
  .critical { background: #8a1111; color: #fff; } .serious { background: #c2410c; color: #fff; }
  .moderate { background: #f2c94c; color: #1a1a1a; } .minor { background: #ddd; color: #1a1a1a; }
  tr.critical, tr.serious, tr.moderate, tr.minor { background: none; color: inherit; }
  a { color: #0b57d0; }
</style>
<h1>Accessibility report</h1>
<p class="status ${d.blocking.length ? "fail" : "pass"}">${esc(status)}</p>
<p>New: ${d.added.length} · Known (baseline): ${d.known.length} · Fixed since baseline: ${d.fixed.length}</p>
<table>
  <thead><tr><th>Impact</th><th>Status</th><th>Page</th><th>Rule</th><th>WCAG</th><th>Element</th><th>How to fix</th></tr></thead>
  <tbody>
${rows([...d.added], "new")}
${rows([...d.known], "known")}
  </tbody>
</table>
${d.fixed.length ? `<h2>Fixed since baseline</h2><ul>${d.fixed.map((id) => `<li><code>${esc(id)}</code></li>`).join("")}</ul>` : ""}
</html>
`;
}

/** Markdown for the GitHub job summary / PR comment. */
export function markdownSummary(d: Diff, failOn: string): string {
  const head = d.blocking.length
    ? `### ❌ a11y-gate: ${d.blocking.length} new issue(s) at \`${failOn}\` or above`
    : `### ✅ a11y-gate: no new blocking issues`;
  const lines = [head, "", `New: **${d.added.length}** · Known: ${d.known.length} · Fixed: ${d.fixed.length}`, ""];
  if (d.added.length) {
    lines.push("| Impact | Page | Rule | WCAG | Element |", "|---|---|---|---|---|");
    for (const f of [...d.added].sort(byImpact)) {
      lines.push(`| ${f.impact} | ${f.page} | ${f.rule} | ${f.wcag.join(", ") || "-"} | \`${f.target.replace(/\|/g, "\\|")}\` |`);
    }
  }
  return lines.join("\n") + "\n";
}
