# a11y-gate

An accessibility check for CI. It opens each page in a real Chromium with Playwright, runs axe-core against WCAG 2.2 A/AA, and then tabs through the page with the keyboard to catch problems axe cannot see from the DOM alone. Issues already listed in a baseline file are reported but do not fail the build, so a team can turn the gate on for an existing app and only block new regressions.

## What it checks

**axe-core** (tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`): missing alt text, low contrast, unnamed buttons and form fields, missing page language, label/name mismatches and the rest of the axe WCAG rule set.

**Keyboard pass** (my own code in `src/scan.ts`). Automated rule engines catch only part of WCAG failures, and keyboard problems are a common gap, so the tool presses Tab through the page and records where focus lands:

| Rule | WCAG | How it is detected |
|---|---|---|
| `focus-not-visible` | 2.4.7 | The focused element's outline, box-shadow, border and background are compared with its unfocused state. No difference means a keyboard user cannot see where they are. |
| `focus-trap` | 2.1.2 | Tab is pressed and focus stays on the same element. |
| `unreachable-control` | 2.1.1 | After a full Tab cycle, any visible link, button, input or `onclick` element that never received focus is reported (for example a `<div onclick>` styled as a button). |

## Baseline

The first run on an existing site usually finds dozens of issues. Failing every build on them gets the check switched off, so:

```sh
npm run baseline   # record today's issues in a11y-baseline.json
npm run scan       # fails only on NEW issues at failOn ("serious") or above
```

Each finding gets a stable id from the rule, page and element selector. Digits in generated class names (`.card-3f9a2`) are masked, so a rebuild does not make old issues look new. When a baseline issue disappears, the report lists it under "Fixed since baseline".

## Output

- `a11y-report/index.html`: every finding with impact, WCAG criterion, the element's HTML and how to fix it
- `a11y-report/findings.json`: machine-readable results
- `a11y-report/summary.md`: Markdown table, also written to the GitHub Actions job summary

## Run it

```sh
npm ci
npx playwright install chromium
npm test           # unit tests for the baseline logic + end-to-end tests on the demo pages
npm run scan       # uses a11y.config.json
npx tsx src/cli.ts --config examples/mathloop.config.json
```

`a11y.config.json`:

```json
{
  "pages": [{ "name": "home", "url": "https://example.com/" }],
  "failOn": "serious",
  "baselineFile": "a11y-baseline.json",
  "reportDir": "a11y-report"
}
```

`url` can be an http(s) address, a bare domain such as `example.com` (https is assumed), or a path to a local HTML file.

## Demo pages

`demo/broken.html` is a small order form with deliberate problems that produce ten findings: an image without alt text, a contrast ratio of 2:1, an icon button with no name, a `<select>` with no label, no `lang` attribute, focus outlines removed on links and buttons, and a `<div>` used as a button. `demo/fixed.html` is the same form with each one fixed, and the scan finds nothing on it. `demo/trap.html` has an input whose key handler cancels Tab.

## Real run: mathloop.net

I ran it on [MathLoop](https://mathloop.net), a maths practice site I build with another developer. It found two issues on the demo page:

- **Label in Name (2.5.3)**: the maths keyboard buttons show `x²`, `eˣ`, `|x|`, `+C`, but their `aria-label`s ("squared", "e to the power", ...) do not contain that text, so a voice control user who says "click x squared" gets nothing.
- **Contrast (1.4.3)**: the answer field's placeholder is `#bdbdbd` on `#efede8`, a ratio of 1.6:1 against the required 4.5:1.

The first version of the keyboard check also flagged 20 links inside closed `<details>` sections as unreachable. Those links are hidden on purpose, so the check now skips content inside closed `<details>` and only judges reachability after a full Tab cycle.

## CI

`.github/workflows/a11y.yml` runs typecheck, tests and the scan on every push and pull request, and uploads the HTML report as an artifact.

## Stack

TypeScript, Playwright, @axe-core/playwright, Node's built-in test runner, GitHub Actions.
