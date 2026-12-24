// whenboat.com's pages: the shared legal/support Markdown (one source with the
// board), the page's promises (Apple's and Google's badges linking both apps'
// listings, Woodstock on the first screen, the web board link, the
// open-source block linking the public repository, the author's note), and
// the hosting rules.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readSnapshot } from "../lib/snapshot-node";
import { APP_STORE, GOOGLE_PLAY } from "../lib/stores";
import { openSite } from "./support";

const REPO = "https://github.com/zbowling/whenboat";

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
    // Published, final pages: no draft note, no bracketed placeholders, the date from the front matter.
    await expect(page.getByRole("note")).toHaveCount(0);
    await expect(page.locator(".page")).not.toContainText(/draft|\[[A-Z]+:|UNVERIFIED:/i);
    const date = /^lastUpdated:\s*"(.+)"$/m.exec(src)?.[1] ?? "";
    await expect(page.locator(".meta")).toHaveText(`Last updated: ${date}`);
    // prose.css is written against browser defaults; preflight must not strip list markers.
    const bullets = page.locator(".prose ul > li").first();
    if (await bullets.count())
      expect(await bullets.evaluate((li) => getComputedStyle(li.parentElement!).listStyleType)).toBe("disc");
  });
}

// Woodstock's Settings link to these pages
// (Privacy, Terms, Licenses & data sources), so each must say it covers Woodstock.
for (const name of ["privacy", "terms", "licenses"]) {
  test(`/${name} covers Woodstock by WhenBoat, which links to it`, async ({ page }) => {
    await openSite(page, `/${name}`);
    await expect(page.locator(".prose")).toContainText("Woodstock by WhenBoat");
  });
}

test("/privacy and /terms say how they cover Woodstock, and /privacy gives the full postal address", async ({
  page,
}) => {
  await openSite(page, "/privacy");
  const privacy = page.locator(".prose");
  // The first paragraph names every product the policy covers.
  await expect(privacy.locator("p").first()).toContainText(
    "Woodstock by WhenBoat, the Oakland Alameda Water Shuttle app for iPhone, iPad and Android",
  );
  await expect(privacy.getByRole("heading", { name: "Woodstock by WhenBoat" })).toHaveCount(1);
  // What Woodstock doesn't have is said, not left to the WhenBoat wording.
  await expect(privacy).toContainText("It has no Live Activity and no live countdown notification");
  await expect(privacy).toContainText("PO Box 994, 1415 Webster St, Alameda, CA 94501");
  await openSite(page, "/terms");
  const terms = page.locator(".prose");
  await expect(terms.locator("p").first()).toContainText("Woodstock by WhenBoat");
  await expect(terms).toContainText("the WhenBoat and Woodstock by WhenBoat apps for Android");
  await expect(terms).toContainText("Woodstock by WhenBoat for iPhone and iPad");
  // /licenses: the apps' section covers it, not only the travel table's list of copies.
  await openSite(page, "/licenses");
  await expect(page.locator(".prose")).toContainText(
    "Woodstock by WhenBoat (the Oakland Alameda Water Shuttle app for iPhone, iPad and Android) is built from the same code",
  );
  // And it says plainly what the travel table's provenance file records as not done.
  await expect(page.locator(".prose")).toContainText("This table is a beta");
});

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

test("the marketing page: one h1, the store badges, the web board link, the open-source block", async ({ page }) => {
  await openSite(page);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText("Not when the boat leaves.When you do.");
  await expect(page.getByText(/private beta|early access|coming soon/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open the web board" }).first()).toHaveAttribute(
    "href",
    "https://whenboat.app",
  );
  await expect(page.getByRole("link", { name: "Open WhenBoat on the web" })).toHaveAttribute(
    "href",
    "https://whenboat.app",
  );
  await expect(page.getByRole("heading", { name: "Meet Woodstock by WhenBoat." })).toBeVisible();
  await expect(page.getByTestId("platforms-whenboat")).toHaveText("For iPhone, iPad, Mac, Apple Watch and Android.");
  await expect(page.getByTestId("platforms-woodstock")).toHaveText("For iPhone, iPad and Android.");
  await expect(page.getByTestId("oss")).toBeVisible();
  await expect(page.getByTestId("oss").getByRole("link", { name: "See the code" })).toHaveAttribute("href", REPO);
  await expect(page.getByRole("link", { name: "Source code" })).toHaveAttribute("href", REPO);
});

test("the author's note says why, signed and linked to the author's site and the code", async ({ page }) => {
  await openSite(page);
  const why = page.getByTestId("why");
  await expect(why.getByRole("heading", { name: "Why I built WhenBoat." })).toBeVisible();
  await expect(why.getByRole("link", { name: "the code is open source" })).toHaveAttribute("href", REPO);
  const maker = why.getByTestId("maker");
  await expect(maker).toContainText(
    "Built with love in Alameda, CA by Zac Bowling. Support my work by buying me a coffee.",
  );
  for (const [name, href] of [
    ["Zac Bowling", "https://zacbowling.com"],
    ["zacbowling.com", "https://zacbowling.com"],
    ["buying me a coffee", "https://buymeacoffee.com/zbowling"],
  ])
    await expect(maker.getByRole("link", { name })).toHaveAttribute("href", href!);
  const photo = maker.locator("img");
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  await expect(page.locator("footer").getByRole("link", { name: "Zac Bowling" })).toHaveAttribute(
    "href",
    "https://zacbowling.com",
  );
});

test("the home page describes itself to search engines and link previews", async ({ page }) => {
  await openSite(page);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/og-card\.png$/);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}") as {
    "@graph": { "@type": string; name?: string }[];
  };
  expect(ld["@graph"].map((n) => n["@type"])).toEqual(
    expect.arrayContaining(["WebSite", "Person", "MobileApplication", "WebApplication"]),
  );
  for (const path of ["/sitemap.xml", "/robots.txt", "/favicon.ico", "/og-card.png", "/manifest.webmanifest"]) {
    expect((await page.request.get(path)).status(), path).toBe(200);
  }
});

for (const [app, where, name] of [
  ["whenboat", "#hero .hero-text > div", "WhenBoat"],
  ["woodstock", "[data-testid=wood-card]", "Woodstock by WhenBoat"],
  ["woodstock", "#woodstock", "Woodstock by WhenBoat"],
] as const)
  test(`${name}'s badges in ${where}: the App Store and Google Play, Apple's and Google's own artwork`, async ({
    page,
  }) => {
    await openSite(page);
    const list = page.locator(where).getByTestId(`stores-${app}`);
    await expect(list).toBeVisible();
    await expect(list.locator("li")).toHaveCount(2);
    const apple = list.getByRole("link", { name: `${name} on the App Store`, exact: true });
    await expect(apple).toHaveAttribute("href", APP_STORE[app]);
    await expect(apple.locator("img")).toHaveAttribute("src", "/badges/app-store-en-black.svg");
    await expect(apple.locator("source")).toHaveAttribute("srcset", "/badges/app-store-en-white.svg");
    const play = list.getByRole("link", { name: `${name} on Google Play`, exact: true });
    await expect(play).toHaveAttribute("href", GOOGLE_PLAY[app]);
    await expect(play.locator("img")).toHaveAttribute("src", "/badges/google-play-en.png");
    // Both drawn, the same height, at least 40 px; Google's no smaller than Apple's.
    const [a, g] = await Promise.all([apple.locator("img").boundingBox(), play.locator("img").boundingBox()]);
    if (!a || !g) throw new Error("badges not drawn");
    expect(a.height).toBeGreaterThanOrEqual(40);
    expect(Math.abs(g.height - a.height)).toBeLessThan(0.5);
    expect(g.width).toBeGreaterThanOrEqual(a.width);
    for (const img of [apple.locator("img"), play.locator("img")])
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  });

test("a dark-mode visitor gets Apple's white badge; light gets black", async ({ page }) => {
  for (const scheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await openSite(page);
    const img = page.locator("#hero [data-store=app-store] img").first();
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.currentSrc))
      .toMatch(scheme === "dark" ? /app-store-en-white\.svg$/ : /app-store-en-black\.svg$/);
  }
});

test("the FAQ says where to get the apps", async ({ page }) => {
  await openSite(page);
  await page.getByText("Is there an Android app? Can I use it on the web?").click();
  const answer = page.getByTestId("faq-apps");
  await expect(answer).toBeVisible();
  await expect(answer.getByRole("link", { name: "App Store" })).toHaveAttribute("href", APP_STORE.whenboat);
  await expect(answer.getByRole("link", { name: "Google Play" })).toHaveAttribute("href", GOOGLE_PLAY.whenboat);
  await expect(answer.getByRole("link", { name: "whenboat.app" })).toHaveAttribute("href", "https://whenboat.app");
  await expect(answer).toContainText("iPhone, iPad, Mac and Apple Watch");
  await expect(answer.locator("a[href='#beta']")).toHaveCount(0);
});

test("the FAQ says who makes WhenBoat and links the code and the coffee page", async ({ page }) => {
  await openSite(page);
  const item = page.locator(".faq details", { hasText: "Who makes WhenBoat?" });
  await item.locator("summary").click();
  await expect(item).toContainText(
    "Built with love in Alameda, CA by Zac Bowling. Support my work by buying me a coffee.",
  );
  for (const [name, href] of [
    ["Zac Bowling", "https://zacbowling.com"],
    ["open source", REPO],
    ["buying me a coffee", "https://buymeacoffee.com/zbowling"],
  ])
    await expect(item.getByRole("link", { name })).toHaveAttribute("href", href!);
});

test("the Woodstock card links to Woodstock's section", async ({ page }) => {
  await openSite(page);
  const card = page.getByTestId("wood-card");
  await expect(card).toContainText("Ride the Water Shuttle?");
  await card.getByRole("link", { name: "Meet Woodstock" }).click();
  await expect(page).toHaveURL(/#woodstock$/);
  await expect(page.locator("#wood-h")).toBeInViewport();
});

test("every page offers WhenBoat in Safari's Smart App Banner", async ({ page }) => {
  for (const path of ["/", "/privacy", "/beta/thanks", "/beta/try-again", "/beta/unsubscribed", "/no-such-page"]) {
    await openSite(page, path);
    await expect(page.locator('meta[name="apple-itunes-app"]')).toHaveAttribute("content", "app-id=6843750387");
  }
});

test("the footer credits every operator in the board's words, linked like the board's", async ({ page }) => {
  // The words the service manifest publishes (and the board's footer and terms.md use),
  // for every operator whose times the built-in timetable holds.
  const operators = readSnapshot().manifest.operators;
  expect(operators.length).toBeGreaterThan(0);
  const credits = operators.map((o) => o.attribution.replace(/\.$/, ""));
  for (const path of ["/", "/privacy"]) {
    await openSite(page, path);
    const footer = page.locator("footer");
    await expect(footer).toContainText(`${credits.join(". ")}. Check operator notices before you travel.`);
    await expect(footer).not.toContainText("Schedule data");
    for (const [i, operator] of operators.entries())
      await expect(footer.getByRole("link", { name: credits[i]! })).toHaveAttribute("href", operator.url);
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
