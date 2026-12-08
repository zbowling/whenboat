// whenboat.com in every language (docs/localization.md): each page exists
// under its prefix with the right <html lang>, title, canonical and hreflang
// alternates; the language menu links to the same page in each language and
// works from the keyboard; the store lines, the FAQ's apps answer and the
// beta section in each language, in the build's SHOW_PLAY state; the Smart
// App Banner on every page; the beta form round-trips to its own language's
// pages through the real Worker; unknown paths get that language's 404; axe
// and no horizontal scroll on each home page.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { STRINGS } from "../i18n";
import { LANGS, LOCALES, engineLang, pathIn } from "../i18n/locales";
import { BOARD_URL, DEFAULT_STATE, pinLabel } from "../lib/clock";
import { APP_STORE, GOOGLE_PLAY, SMART_BANNER, STORE_NAME, storeLines, type App } from "../lib/stores";
import { tr } from "../../src/lib/engine/i18n";
import { uiIn } from "../../src/lib/client/i18n";
import { LOCALIZED } from "../worker/beta";
import { FIXED, PACIFIC, SHOW_PLAY, expectView, expected, openSite, pinOf, tt } from "./support";

const SITE = "https://whenboat.com";
const unique = () => `e2e-${Math.random().toString(36).slice(2, 10)}@example.com`;

async function seriousViolations(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

for (const lang of LANGS)
  test(`home page in ${lang}: lang, words, canonical, hreflang, the menu`, async ({ page }) => {
    const t = STRINGS[lang];
    const home = pathIn(lang, "/");
    const res = await page.goto(home);
    expect(res?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", LOCALES[lang].tag);
    await expect(page).toHaveTitle(t.home.title);
    await expect(page.locator("meta[name=description]")).toHaveAttribute("content", t.home.description);
    await expect(page.locator("meta[property='og:title']")).toHaveAttribute("content", t.home.title);
    await expect(page.locator("h1")).toHaveText(t.home.hero.join(""));
    await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", new URL(home, SITE).toString());
    // Every language, and x-default to the English home.
    const alternates = page.locator("link[rel=alternate][hreflang]");
    await expect(alternates).toHaveCount(LANGS.length + 1);
    for (const l of LANGS)
      await expect(page.locator(`link[rel=alternate][hreflang="${LOCALES[l].tag}"]`)).toHaveAttribute(
        "href",
        new URL(pathIn(l, "/"), SITE).toString(),
      );
    await expect(page.locator("link[rel=alternate][hreflang=x-default]")).toHaveAttribute("href", `${SITE}/`);
    // The menu: each language in its own name, its own lang, the current one marked.
    await expect(page.locator(".lang-menu summary")).toContainText(`${t.site.language}: ${LOCALES[lang].name}`);
    await page.locator(".lang-menu summary").click();
    const menu = page.getByRole("navigation", { name: t.site.language });
    for (const l of LANGS) {
      const link = menu.getByRole("link", { name: LOCALES[l].name, exact: true });
      await expect(link).toHaveAttribute("href", pathIn(l, "/"));
      await expect(link).toHaveAttribute("lang", LOCALES[l].tag);
      if (l === lang) await expect(link).toHaveAttribute("aria-current", "true");
      else await expect(link).not.toHaveAttribute("aria-current");
    }
    // The form carries its language in its action, and nothing else.
    await expect(page.locator("#beta-form")).toHaveAttribute(
      "action",
      lang === "en" ? "/api/beta" : `/api/beta?lang=${lang}`,
    );
    await expect(page.locator("#beta-form input[name=lang]")).toHaveCount(0);
    // The clock speaks the page's language: no island of its own.
    await expect(page.locator("#leave-clock")).not.toHaveAttribute("lang");
  });

/** What the home page said before the App Store release, in each language: none of it may come back. */
const OLD_BETA_WORDS: Record<(typeof LANGS)[number], RegExp> = {
  en: /private beta|early access/i,
  es: /beta privada|acceso anticipado/i,
  "zh-hant": /私人測試|搶先體驗/,
  "zh-hans": /私人测试|抢先体验/,
  tl: /private beta|maagang access/i,
  vi: /thử nghiệm riêng|dùng thử sớm/i,
};

const STORE_PLACES: [App, string][] = [
  ["whenboat", "#hero"],
  ["woodstock", "aside[aria-labelledby=wood-h]"],
];

for (const lang of LANGS)
  test(`store lines in ${lang}: the App Store, Google Play ${SHOW_PLAY ? "linked" : "coming soon"}, the FAQ and the beta`, async ({
    page,
  }) => {
    const t = STRINGS[lang];
    await openSite(page, pathIn(lang, "/"));
    for (const [app, where] of STORE_PLACES) {
      const list = page.locator(where).getByTestId(`stores-${app}`);
      await expect(list).toBeVisible();
      // The server's build is in the state this run expects (support.ts, SHOW_PLAY).
      await expect(list).toHaveAttribute("data-play", SHOW_PLAY ? "on" : "off");
      const lines = storeLines(app, SHOW_PLAY, t.stores);
      await expect(list.locator("li")).toHaveText(lines.map((l) => `${l.before}${l.link?.text ?? ""}${l.after}`));
      for (const l of lines.filter((x) => x.link)) {
        const link = list.getByRole("link", { name: l.link!.heard, exact: true });
        await expect(link).toHaveAttribute("href", l.link!.href);
        await expect(link).toHaveText(l.link!.text);
      }
      await expect(list.getByRole("link")).toHaveCount(SHOW_PLAY ? 2 : 1);
      await expect(list.getByRole("link").first()).toHaveAttribute("href", APP_STORE[app]);
      if (SHOW_PLAY) await expect(list.getByRole("link").last()).toHaveAttribute("href", GOOGLE_PLAY[app]);
      else await expect(list.locator("li").last()).toHaveText(t.stores.androidSoon);
    }
    // Woodstock has no watch app, and Mac stays out of both lines.
    await expect(page.getByTestId("stores-whenboat").locator("li").first()).toContainText("Apple Watch");
    await expect(page.getByTestId("stores-woodstock").locator("li").first()).not.toContainText("Apple Watch");
    for (const [app] of STORE_PLACES) await expect(page.getByTestId(`stores-${app}`)).not.toContainText("Mac");

    // The FAQ's apps answer: the form for this build.
    const faq = t.home.faq.find((f) => f.playHtml !== undefined)!;
    await page.getByText(faq.q, { exact: true }).click();
    const answer = page.getByTestId("faq-apps");
    await expect(answer).toBeVisible();
    await expect(answer.getByRole("link", { name: STORE_NAME.appStore })).toHaveAttribute("href", APP_STORE.whenboat);
    await expect(answer.getByRole("link", { name: "whenboat.app" })).toHaveAttribute("href", BOARD_URL);
    if (SHOW_PLAY) {
      await expect(answer.getByRole("link", { name: STORE_NAME.googlePlay })).toHaveAttribute(
        "href",
        GOOGLE_PLAY.whenboat,
      );
      await expect(answer.locator("a[href='#beta']")).toHaveCount(0);
    } else {
      await expect(answer.locator("a[href='#beta']")).toHaveCount(1);
      await expect(page.locator("a[href*='play.google.com']")).toHaveCount(0);
    }

    // The beta section's new words, and none of the old ones anywhere on the page.
    await expect(page.locator("#beta-h")).toHaveText(t.beta.h);
    await expect(page.locator("#beta")).toContainText(t.beta.intro);
    await expect(page.locator("aside[aria-labelledby=wood-h]")).toContainText(t.home.wood);
    await expect(page.locator("body")).not.toContainText(OLD_BETA_WORDS[lang]);
    // No badge artwork.
    await expect(page.locator("img[alt*='App Store' i], img[alt*='Google Play' i]")).toHaveCount(0);
  });

test("every page in every language carries the Smart App Banner for WhenBoat", async ({ page }) => {
  for (const lang of LANGS)
    for (const path of ["/", "/beta/thanks", "/beta/try-again", "/beta/unsubscribed", "/no-such-page"]) {
      await page.goto(pathIn(lang, path));
      await expect(page.locator('meta[name="apple-itunes-app"]'), pathIn(lang, path)).toHaveAttribute(
        "content",
        SMART_BANNER,
      );
    }
  await page.goto("/privacy");
  await expect(page.locator('meta[name="apple-itunes-app"]')).toHaveAttribute("content", SMART_BANNER);
});

// The hero clock in each language: the engine's words in the page's language
// (computed here in Node by the same engine), the demo's labels from the
// page's strings or the board's, the same before and after hydration.
for (const lang of LANGS)
  test(`hero clock in ${lang}: the engine's words, first paint and running`, async ({ page, browser }) => {
    const w = STRINGS[lang].clock;
    const el = engineLang(lang);
    const home = pathIn(lang, "/");
    const ctx = await browser.newContext({ javaScriptEnabled: false, timezoneId: PACIFIC });
    const still = await ctx.newPage();
    await still.goto(home);
    const pin = await pinOf(still);
    const pinned = expected(DEFAULT_STATE, pin, PACIFIC, el);
    await expectView(still, pinned);
    await expect(still.locator("#wb-try")).toHaveText(w.tryIt);
    await expect(still.getByTestId("clock-when")).toHaveText(w.example.replace("{time}", pinned.clock));
    await expect(still.locator("#wb-pin-label")).toHaveText(pinLabel(tt, pin, el, w.pinLabel));
    await expect(still.locator("label[for=wb-to]")).toHaveText(uiIn(el, "board.to"));
    await ctx.close();

    await openSite(page, home);
    await expect(page.locator(".clock")).toHaveAttribute("data-ready", "true");
    const v = expected(DEFAULT_STATE, FIXED, PACIFIC, el);
    await expectView(page, v);
    await expect(page.getByTestId("clock-when")).toHaveText(w.now.replace("{time}", v.clock));
    await page
      .getByTestId("step-access")
      .getByRole("button", { name: uiIn(el, "settings.moreMinute") })
      .click();
    await expect(page.getByTestId("announce")).toHaveText(
      `${tr(el, "footnote.toTerminal", { n: 16 })}${tr(el, "punct.sentenceJoin")}${expected({ ...DEFAULT_STATE, access: 16 }, FIXED, PACIFIC, el).spoken}`,
    );
  });

test("the language menu opens from the keyboard, goes to the same page, and Escape closes it", async ({ page }) => {
  await openSite(page, "/beta/thanks");
  const summary = page.locator(".lang-menu summary");
  await expect(summary).toContainText("English");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".lang-menu")).toHaveAttribute("open", "");
  await page.keyboard.press("Escape");
  await expect(page.locator(".lang-menu")).not.toHaveAttribute("open");
  await expect(summary).toBeFocused();
  await page.keyboard.press("Enter");
  await page.locator(".lang-list").getByRole("link", { name: "Tiếng Việt" }).click();
  await expect(page).toHaveURL(/\/vi\/beta\/thanks$/);
  await expect(page.locator("h1")).toHaveText(STRINGS.vi.beta.thanks);
  // A click outside closes it.
  await page.locator(".lang-menu summary").click();
  await expect(page.locator(".lang-menu")).toHaveAttribute("open", "");
  await page.mouse.click(10, 600);
  await expect(page.locator(".lang-menu")).not.toHaveAttribute("open");
});

test("English-only pages: the menu goes to each language's home, the legal links say they're English", async ({
  page,
}) => {
  await openSite(page, "/privacy");
  await expect(page.locator(".lang-list a[lang=es]")).toHaveAttribute("href", "/es");
  await expect(page.locator("link[rel=alternate][hreflang]")).toHaveCount(0);
  await openSite(page, "/es");
  const footer = page.locator("footer");
  await expect(footer).toContainText(STRINGS.es.site.legalNote);
  await expect(footer.getByRole("link", { name: STRINGS.es.site.privacy })).toHaveAttribute("hreflang", "en");
  await expect(footer.getByRole("link", { name: STRINGS.es.site.privacy })).toHaveAttribute("href", "/privacy");
});

for (const lang of LOCALIZED)
  for (const path of ["/beta/thanks", "/beta/try-again", "/beta/unsubscribed"])
    test(`${pathIn(lang, path)}: translated, not indexed, accessible`, async ({ page }) => {
      const res = await page.goto(pathIn(lang, path));
      expect(res?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", LOCALES[lang].tag);
      await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", "noindex");
      await expect(page.locator("link[rel=canonical]")).toHaveCount(0);
      expect(await seriousViolations(page)).toEqual([]);
    });

for (const lang of LOCALIZED)
  test(`unknown paths under /${lang} get its 404`, async ({ page }) => {
    const res = await page.goto(`/${lang}/no-such-page`);
    expect(res?.status()).toBe(404);
    await expect(page.locator("h1")).toHaveText(STRINGS[lang].notFound.h);
    await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", "noindex");
    await expect(page.getByRole("main").getByRole("link").first()).toHaveAttribute("href", `/${lang}`);
  });

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the real Worker sends a Spanish sign-up to the Spanish thanks page, and a bad one to try-again", async ({
    page,
  }) => {
    const es = STRINGS.es.beta;
    await page.goto("/es");
    const form = page.locator("#beta-form");
    await form.getByLabel(es.email, { exact: true }).fill(unique());
    await form.getByLabel(es.iphone).check();
    await form.getByRole("button", { name: es.submit }).click();
    await expect(page).toHaveURL(/\/es\/beta\/thanks$/);
    await expect(page.locator("h1")).toHaveText(es.thanks);
    await expect(page.getByRole("link", { name: es.joinWhenboat })).toHaveAttribute(
      "href",
      /^https:\/\/testflight\.apple\.com\/join\//,
    );
    // An address the browser accepts but the Worker doesn't.
    await page.goto("/zh-hant");
    await page.locator("#beta-email").fill("rider@localhost");
    await page.locator("#beta-form button[type=submit]").click();
    await expect(page).toHaveURL(/\/zh-hant\/beta\/try-again$/);
    await expect(page.locator("h1")).toHaveText(STRINGS["zh-hant"].beta.problemH);
  });

  test("the unsubscribe link's ?lang= gives the translated confirm page, whose button lands in that language", async ({
    page,
  }) => {
    await page.goto("/api/beta/unsubscribe?token=0123456789abcdef0123456789abcdef&lang=tl");
    await expect(page.locator("html")).toHaveAttribute("lang", "tl");
    await expect(page.locator("h1")).toHaveText(STRINGS.tl.beta.unsubscribeH);
    await page.getByRole("button", { name: STRINGS.tl.beta.unsubscribeButton }).click();
    await expect(page).toHaveURL(/\/tl\/beta\/unsubscribed$/);
    await expect(page.locator("h1")).toHaveText(STRINGS.tl.beta.unsubscribedH);
  });
});

test("with JavaScript, the thanks in place is in the page's language", async ({ page }) => {
  await openSite(page, "/vi");
  const vi = STRINGS.vi.beta;
  await page.locator("#beta-email").fill(unique());
  await page.getByRole("button", { name: vi.submit }).click();
  await expect(page.locator("#beta-status")).toHaveText(vi.thanks);
  await expect(page.locator("#beta-done").getByRole("link", { name: vi.joinWoodstock })).toBeVisible();
});

for (const lang of LOCALIZED)
  test(`axe and no horizontal scroll: ${lang} home page at 320 and 1440 px`, async ({ page }) => {
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await openSite(page, pathIn(lang, "/"));
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
      ).toBe(true);
    }
    await page.locator(".lang-menu summary").click();
    expect(await seriousViolations(page)).toEqual([]);
  });
