import { chromium, type Page } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { makeId } from "./baseline.ts";
import type { Config, Finding, Impact, PageConfig } from "./types.ts";

const WCAG_TAG = /^wcag(\d)(\d)(\d+)$/; // wcag143 -> 1.4.3

function wcagRefs(tags: string[]): string[] {
  return tags.flatMap((t) => {
    const m = WCAG_TAG.exec(t);
    return m ? [`${m[1]}.${m[2]}.${m[3]}`] : [];
  });
}

async function axeFindings(page: Page, pageName: string, tags: string[]): Promise<Finding[]> {
  const result = await new AxeBuilder({ page }).withTags(tags).analyze();
  const out: Finding[] = [];
  for (const v of result.violations) {
    for (const node of v.nodes) {
      const target = node.target.map(String).join(" ");
      out.push({
        id: makeId("axe", v.id, pageName, target),
        source: "axe",
        rule: v.id,
        impact: (node.impact ?? v.impact ?? "minor") as Impact,
        page: pageName,
        target,
        summary: v.help,
        help: node.failureSummary ?? v.description,
        helpUrl: v.helpUrl,
        wcag: wcagRefs(v.tags),
        html: node.html,
      });
    }
  }
  return out;
}

interface FocusStop {
  selector: string;
  html: string;
  visible: boolean;
}

/**
 * Keyboard check that axe cannot do statically: press Tab through the page and
 * look at what actually receives focus.
 *  - focus-not-visible (WCAG 2.4.7): focused element has no outline, box-shadow
 *    or border change compared with its unfocused state.
 *  - focus-trap (WCAG 2.1.2): focus stops moving (Tab keeps landing on the same
 *    element) before the page has been cycled through.
 *  - unreachable-control (WCAG 2.1.1): a visible button/link/input never gets focus.
 */
async function keyboardFindings(page: Page, pageName: string, maxTabs: number): Promise<Finding[]> {
  const stops: FocusStop[] = [];
  let trappedAt: FocusStop | undefined;
  let cycled = false;

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const css = (e: Element) => {
        const s = getComputedStyle(e);
        return [s.outlineStyle, s.outlineWidth, s.boxShadow, s.borderColor, s.backgroundColor, s.textDecorationLine].join("|");
      };
      const focused = css(el);
      // Compare with the same element when not focused.
      el.blur();
      const unfocused = css(el);
      el.focus();
      const s = getComputedStyle(el);
      const hasOutline = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
      const path = (e: Element): string => {
        if (e.id) return `#${CSS.escape(e.id)}`;
        if (e === document.body) return "body";
        const parent = e.parentElement;
        if (!parent) return e.tagName.toLowerCase();
        const idx = [...parent.children].filter((c) => c.tagName === e.tagName).indexOf(e) + 1;
        return `${path(parent)} > ${e.tagName.toLowerCase()}:nth-of-type(${idx})`;
      };
      return { selector: path(el), html: el.outerHTML.slice(0, 200), visible: hasOutline || focused !== unfocused };
    });
    if (!stop) { cycled = true; break; } // focus left the page content: full cycle done
    const last = stops.at(-1);
    if (last && last.selector === stop.selector) {
      trappedAt = stop;
      break;
    }
    if (stops.some((s) => s.selector === stop.selector)) { cycled = true; break; } // wrapped around
    stops.push(stop);
  }

  const out: Finding[] = [];
  for (const s of stops.filter((s) => !s.visible)) {
    out.push({
      id: makeId("keyboard", "focus-not-visible", pageName, s.selector),
      source: "keyboard",
      rule: "focus-not-visible",
      impact: "serious",
      page: pageName,
      target: s.selector,
      summary: "Keyboard focus is not visible",
      help: "The element gets focus but looks the same as when it is not focused. Add a :focus-visible style (outline or box-shadow).",
      wcag: ["2.4.7"],
      html: s.html,
    });
  }
  if (trappedAt) {
    out.push({
      id: makeId("keyboard", "focus-trap", pageName, trappedAt.selector),
      source: "keyboard",
      rule: "focus-trap",
      impact: "critical",
      page: pageName,
      target: trappedAt.selector,
      summary: "Keyboard focus is trapped",
      help: "Pressing Tab keeps focus on the same element, so keyboard users cannot move on. Remove the handler that cancels Tab or re-focuses this element.",
      wcag: ["2.1.2"],
      html: trappedAt.html,
    });
  } else if (cycled) {
    // Only judge reachability after a full Tab cycle; otherwise maxTabs was too low.
    const reached = new Set(stops.map((s) => s.selector));
    const controls = await page.evaluate(() => {
      const path = (e: Element): string => {
        if (e.id) return `#${CSS.escape(e.id)}`;
        if (e === document.body) return "body";
        const parent = e.parentElement;
        if (!parent) return e.tagName.toLowerCase();
        const idx = [...parent.children].filter((c) => c.tagName === e.tagName).indexOf(e) + 1;
        return `${path(parent)} > ${e.tagName.toLowerCase()}:nth-of-type(${idx})`;
      };
      // Things that look clickable to a mouse user.
      const els = [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [onclick], [role=button], [role=link]")];
      return els
        .filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !(e as HTMLButtonElement).disabled && !e.closest("details:not([open])"))
        .map((e) => ({ selector: path(e), html: e.outerHTML.slice(0, 200) }));
    });
    for (const c of controls.filter((c) => !reached.has(c.selector))) {
      out.push({
        id: makeId("keyboard", "unreachable-control", pageName, c.selector),
        source: "keyboard",
        rule: "unreachable-control",
        impact: "serious",
        page: pageName,
        target: c.selector,
        summary: "Control cannot be reached with the keyboard",
        help: "A mouse user can click this, but Tab never lands on it. Use a real <button>/<a href>, or add tabindex=\"0\" and key handlers.",
        wcag: ["2.1.1"],
        html: c.html,
      });
    }
  }
  return out;
}

export async function scan(config: Config, resolveUrl: (p: PageConfig) => string): Promise<Finding[]> {
  const browser = await chromium.launch();
  const findings: Finding[] = [];
  try {
    const context = await browser.newContext();
    // tsx/esbuild wraps named inner functions in __name(); the functions passed to
    // page.evaluate run in the browser, where that helper does not exist.
    await context.addInitScript("globalThis.__name = (fn) => fn;");
    for (const p of config.pages) {
      const page = await context.newPage();
      await page.goto(resolveUrl(p), { waitUntil: "load" });
      // Single-page apps render after "load": give them time to fetch and paint.
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
      findings.push(...(await axeFindings(page, p.name, config.tags)));
      findings.push(...(await keyboardFindings(page, p.name, config.maxTabs)));
      await page.close();
    }
  } finally {
    await browser.close();
  }
  // One element can match the same rule twice (e.g. nested frames); keep one.
  return [...new Map(findings.map((f) => [f.id, f])).values()];
}
