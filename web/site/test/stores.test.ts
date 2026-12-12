// whenboat.com's store links and badges (site/lib/stores.ts): the listings,
// each language's badge artwork and words, the FAQ's apps answer in each,
// and the old "private beta" words gone. The built pages are checked in
// site/e2e/pages.spec.ts (English) and site/e2e/languages.spec.ts (every
// language).
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STRINGS, rich } from "../i18n";
import { LANGS } from "../i18n/locales";
import {
  APP_STORE,
  APP_STORE_ID,
  GOOGLE_PLAY,
  PLAY_PACKAGE,
  SMART_BANNER,
  STORE_NAME,
  badges,
  fill,
  smartBanner,
  type App,
} from "../lib/stores";

const ROOT = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), "utf8");
const APPS: App[] = ["whenboat", "woodstock"];
const BOARD = "https://whenboat.app";
/** The FAQ's apps answer: the one item that links Google Play. */
const faqApps = (lang: (typeof LANGS)[number]) => {
  const items = STRINGS[lang].home.faq.filter((f) => f.html.includes("{googlePlay}"));
  expect(items, lang).toHaveLength(1);
  return items[0]!;
};

describe("the listings", () => {
  it("are the live App Store records, country-neutral, so every visitor lands in their own storefront", () => {
    expect(APP_STORE.whenboat).toBe("https://apps.apple.com/app/whenboat/id6843750387");
    expect(APP_STORE.woodstock).toBe("https://apps.apple.com/app/woodstock-by-whenboat/id6843750368");
    for (const app of APPS) {
      expect(APP_STORE[app]).not.toMatch(/apps\.apple\.com\/[a-z]{2}\//);
      expect(APP_STORE[app].endsWith(`/id${APP_STORE_ID[app]}`)).toBe(true);
    }
  });

  it("are the Android apps' own ids on Google Play", () => {
    const props = read("android/gradle.properties");
    expect(props).toContain(`whenboat.applicationId=${PLAY_PACKAGE.whenboat}`);
    expect(props).toContain(`woodstock.applicationId=${PLAY_PACKAGE.woodstock}`);
    for (const app of APPS)
      expect(GOOGLE_PLAY[app]).toBe(`https://play.google.com/store/apps/details?id=${PLAY_PACKAGE[app]}`);
  });

  it("the Smart App Banner offers WhenBoat, or Woodstock where a page asks for it", () => {
    expect(SMART_BANNER).toBe("app-id=6843750387");
    expect(smartBanner("woodstock")).toBe("app-id=6843750368");
  });

  it("agree with the board's /apps page (web/src/data/store-links.json)", () => {
    const board = JSON.parse(read("web/src/data/store-links.json")) as Record<
      string,
      { url: string | null; platforms: string }
    >;
    expect(board.appStore?.url).toBe(APP_STORE.whenboat);
    expect(board.appStore?.platforms).toContain("Mac");
    expect(board.googlePlay?.url).toBe(GOOGLE_PLAY.whenboat);
  });
});

describe.each(LANGS)("badges in %s", (lang) => {
  const w = STRINGS[lang].stores;

  it("both apps: the App Store, then Google Play, each linked to its listing, one height, the store's name in the alt text", () => {
    for (const app of APPS) {
      const [apple, play] = badges(app, lang, 44, w);
      expect(apple).toMatchObject({ store: "app-store", href: APP_STORE[app], height: 44 });
      expect(play).toMatchObject({ store: "google-play", href: GOOGLE_PLAY[app], height: 44, srcDark: null });
      expect(apple?.alt).toContain(STORE_NAME.appStore);
      expect(play?.alt).toContain(STORE_NAME.googlePlay);
      for (const b of [apple!, play!]) {
        expect(b.alt).toContain(app === "whenboat" ? "WhenBoat" : "Woodstock by WhenBoat");
        expect(b.alt).not.toMatch(/\{\w+\}/);
      }
      // Google asks for its badge to be at least as big as the others beside it.
      expect(play!.width).toBeGreaterThanOrEqual(apple!.width);
    }
  });

  it("are files the site serves, in this language, black and white for the App Store", () => {
    for (const b of badges("whenboat", lang, 44, w))
      for (const src of [b.src, b.srcDark].filter((x) => x !== null)) {
        expect(src).toContain(`-${lang}`);
        expect(existsSync(new URL(`web/site/public${src}`, ROOT)), src).toBe(true);
      }
  });

  it("the App Store files are Apple's own SVG, untouched: no script, no link, its own title", () => {
    for (const color of ["black", "white"]) {
      const svg = read(`web/site/public/badges/app-store-${lang}-${color}.svg`);
      expect(svg).toMatch(/^<svg /);
      expect(svg).toMatch(/<title>Download_on_the_App_Store_Badge_/);
      expect(svg).not.toMatch(/<script|href=|on\w+=/i);
    }
  });

  it("the words: where each app runs, and {app} once in each alt text", () => {
    expect(w.whenboatOn).toMatch(/Mac/);
    expect(w.whenboatOn).toMatch(/Apple Watch/);
    expect(w.whenboatOn).toMatch(/Android/);
    expect(w.woodstockOn).not.toMatch(/Mac|Apple Watch/);
    expect(w.woodstockOn).toMatch(/Android/);
    for (const key of ["heardAppStore", "heardGooglePlay"] as const)
      expect(w[key].match(/\{app\}/g), key).toHaveLength(1);
  });

  it("the FAQ's apps answer, filled in: both stores linked, Mac named, no beta list", () => {
    const html = rich(faqApps(lang).html);
    expect(html).toContain(`<a href="${GOOGLE_PLAY.whenboat}" class="link">Google Play</a>`);
    expect(html).toContain(`<a href="${APP_STORE.whenboat}" class="link">App Store</a>`);
    expect(html).toContain(`<a href="${BOARD}" class="link">whenboat.app</a>`);
    expect(html).toContain("Mac");
    expect(html).toContain("Woodstock by WhenBoat");
    expect(html).not.toContain('href="#beta"');
    expect(html).not.toMatch(/\{\w+\}/);
  });
});

describe("fill", () => {
  it("fills the named slots and leaves an unknown one as it is", () => {
    expect(fill("{a} {b}", { a: "x" })).toBe("x {b}");
  });
});

describe("the words", () => {
  it("no longer call the apps a private beta or promise early access, and the old keys are gone", () => {
    expect(JSON.stringify(STRINGS.en)).not.toMatch(/private beta|early access|coming soon/i);
    for (const lang of LANGS) {
      expect(STRINGS[lang].home).not.toHaveProperty("betaTeaser");
      expect(STRINGS[lang].home).not.toHaveProperty("getEarlyAccess");
      expect(STRINGS[lang].stores).not.toHaveProperty("androidSoon");
    }
  });
});
