// whenboat.com's pages: the shared legal/support Markdown (one source with the
// board), the page's promises (no store badges, the web board link, the
// open-source block off by default), and the hosting rules.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readSnapshot } from "../lib/snapshot-node";
import { openSite } from "./support";

const md = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../src/pages/${name}.md`, import.meta.url)), "utf8");
const titleOf = (src: string) => /^title:\s*(.+)$/m.exec(src)?.[1]?.trim() ?? "";
const straight = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
/** The first prose paragraph after the front matter, Markdown stripped. */
const firstParagraph = (src: string) =>
  (src.split(/^---$/m)[2] ?? "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith("#") && !p.startsWith("-"))
    ?.replace(/\*\*|`/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") ?? "";

for (const name of ["privacy", "terms", "licenses", "support"]) {
  test(`/${name} renders the board's own ${name}.md`, async ({ page }) => {
    const src = md(name);
    await openSite(page, `/${name}`);
    await expect(page.locator("h1")).toHaveText(titleOf(src));
    await expect(page).toHaveTitle(`${titleOf(src)} · WhenBoat`);
    // Same Markdown pipeline as the board, so quotes come out curly (smartypants).
    const prose = (await page.locator(".prose").textContent()) ?? "";
    expect(straight(prose)).toContain(firstParagraph(src));
    // Published, final pages: no draft note, no owner placeholders, the date from the front matter.
    await expect(page.getByRole("note")).toHaveCount(0);
    await expect(page.locator(".page")).not.toContainText(/draft|\[OWNER|UNVERIFIED:/i);
    const date = /^lastUpdated:\s*"(.+)"$/m.exec(src)?.[1] ?? "";
    await expect(page.locator(".meta")).toHaveText(`Last updated: ${date}`);
    // prose.css is written against browser defaults; preflight must not strip list markers.
    const bullets = page.locator(".prose ul > li").first();
    if (await bullets.count())
      expect(await bullets.evaluate((li) => getComputedStyle(li.parentElement!).listStyleType)).toBe("disc");
  });
}

test("/licenses lists what whenboat.com ships, and the board's promise stays", async ({ page }) => {
  await openSite(page, "/licenses");
  const prose = page.locator(".prose");
  for (const name of [
    "React",
    "React DOM",
    "Tailwind CSS",
    "shadcn/ui",
    "Radix UI",
    "class-variance-authority",
    "clsx",
  ])
    await expect(prose).toContainText(name);
  await expect(prose).toContainText("contains no third-party code");
});

test("the marketing page: one h1, no store badges, the web board link, no open-source block", async ({ page }) => {
  await openSite(page);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText("Not when the boat leaves.When you do.");
  await expect(page.getByText("iPhone and Android: coming soon")).toBeVisible();
  await expect(page.locator("img[alt*='App Store' i], img[alt*='Google Play' i]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open the web board" }).first()).toHaveAttribute(
    "href",
    "https://whenboat.app",
  );
  await expect(page.getByRole("link", { name: "Open WhenBoat on the web" })).toHaveAttribute(
    "href",
    "https://whenboat.app",
  );
  await expect(page.getByRole("heading", { name: "Meet Woodstock by WhenBoat." })).toBeVisible();
  await expect(page.getByTestId("oss")).toHaveCount(0);
  await expect(page.getByText(/open source/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Source code" })).toHaveCount(0);
});

test("the footer credits the operator in the board's words, linked like the board's", async ({ page }) => {
  // The words the service manifest publishes (and the board's footer and terms.md use).
  const operator = readSnapshot().manifest.operators[0]!;
  const credit = operator.attribution.replace(/\.$/, "");
  for (const path of ["/", "/privacy"]) {
    await openSite(page, path);
    const footer = page.locator("footer");
    await expect(footer).toContainText(`${credit}. Check operator notices before you travel.`);
    await expect(footer).not.toContainText("Schedule data");
    await expect(footer.getByRole("link", { name: credit })).toHaveAttribute("href", operator.url);
  }
});

test("the horn button plays the real recording, from this origin", async ({ page }) => {
  await openSite(page);
  const horn = page.locator("#horn");
  await expect(horn).toBeVisible();
  await expect(page.locator("#horn-audio source").first()).toHaveAttribute("src", "/sounds/horn.m4a");
  const res = await page.request.get("/sounds/horn.m4a");
  expect(res.status()).toBe(200);
});

test("/apps goes to the board, unknown paths get the site's 404", async ({ request, page }) => {
  const apps = await request.get("/apps", { maxRedirects: 0 });
  expect(apps.status()).toBe(302);
  expect(apps.headers().location).toBe("https://whenboat.app/apps");
  const res = await page.goto("/no-such-page");
  expect(res?.status()).toBe(404);
  await expect(page.locator("h1")).toHaveText("This page doesn't exist.");
  // A 404 has no canonical address, and asks not to be indexed.
  await expect(page.locator("link[rel=canonical]")).toHaveCount(0);
  await expect(page.locator("meta[property='og:url']")).toHaveCount(0);
  await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", "noindex");
});

test("real pages carry their canonical whenboat.com address", async ({ page }) => {
  for (const [path, canonical] of [
    ["/", "https://whenboat.com/"],
    ["/privacy", "https://whenboat.com/privacy"],
  ] as const) {
    await openSite(page, path);
    await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", canonical);
    await expect(page.locator("meta[name=robots]")).toHaveCount(0);
  }
});
