// Accessibility on whenboat.com: axe (WCAG 2.2 AA + best practice) in light
// and dark at phone and desktop widths, headings, keyboard reach, and no
// horizontal scroll from 320 to 1440.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openSite } from "./support";

async function seriousViolations(page: Page) {
  // Let the 200 ms answer fade finish: axe would measure it mid-fade.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

for (const scheme of ["light", "dark"] as const)
  for (const width of [390, 1440])
    test(`axe: home page, ${scheme}, ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await openSite(page);
      expect(await seriousViolations(page)).toEqual([]);
      // The page loads on the real time (switch off: its track is the control
      // token); clicking it checks the weekday example's state too.
      await page.getByRole("switch").click();
      expect(await seriousViolations(page)).toEqual([]);
    });

for (const path of ["/privacy", "/terms", "/licenses", "/support", "/assistants", "/no-such-page"])
  test(`axe: ${path}`, async ({ page }) => {
    await openSite(page, path);
    expect(await seriousViolations(page)).toEqual([]);
  });

test("headings run h1 → h2 → h3 without skipping", async ({ page }) => {
  await openSite(page);
  const levels = await page.locator("h1, h2, h3, h4").evaluateAll((els) => els.map((e) => Number(e.tagName[1])));
  expect(levels[0]).toBe(1);
  for (let i = 1; i < levels.length; i++) expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
});

test("keyboard: skip link first, then every clock control in order, with a visible focus ring", async ({ page }) => {
  await openSite(page);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  const order: string[] = [];
  for (let i = 0; i < 24; i++) {
    await page.keyboard.press("Tab");
    const label = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el?.closest(".clock")) return null;
      return [el.id, el.getAttribute("aria-label") ?? "", el.textContent.trim(), el.tagName].find(Boolean) ?? null;
    });
    if (label && !order.includes(label)) order.push(label);
    if (label) {
      const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
      const parentOutline = await page.evaluate(
        () => getComputedStyle(document.activeElement!.closest(".stop") ?? document.body).outlineStyle,
      );
      expect([outline, parentOutline]).toContain("solid");
    }
  }
  expect(order).toEqual([
    "wb-from",
    "wb-to",
    "Switch direction",
    "Full timetable",
    "One minute less",
    "One minute more",
    "wb-pin",
  ]);
});

for (const width of [320, 390, 768, 1024, 1440])
  test(`no horizontal scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openSite(page);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    ).toBe(true);
  });
