// whenboat.com's store links (site/lib/stores.ts): the listings, both states
// of SHOW_PLAY in every language, the FAQ's apps answer in each, and the old
// "private beta" words gone. The built pages are checked in
// site/e2e/pages.spec.ts (English) and site/e2e/languages.spec.ts (every
// language), in the build's SHOW_PLAY state.
import { readFileSync } from "node:fs";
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
  fill,
  storeLines,
  type App,
} from "../lib/stores";

const ROOT = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), "utf8");
const APPS: App[] = ["whenboat", "woodstock"];
const BOARD = "https://whenboat.app";
const text = (l: ReturnType<typeof storeLines>[number]) => `${l.before}${l.link?.text ?? ""}${l.after}`;
const en = STRINGS.en.stores;
/** The FAQ's apps answer: the one item with a second form for SHOW_PLAY. */
const faqApps = (lang: (typeof LANGS)[number]) => {
  const items = STRINGS[lang].home.faq.filter((f) => f.playHtml !== undefined);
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

  it("the Smart App Banner offers WhenBoat", () => {
    expect(SMART_BANNER).toBe("app-id=6843750387");
  });

  it("agree with the board's /apps page (web/src/data/store-links.json)", () => {
    const board = JSON.parse(read("web/src/data/store-links.json")) as Record<string, { url: string | null }>;
    expect(board.appStore?.url).toBe(APP_STORE.whenboat);
    // The board has no SHOW_PLAY: its Play link stays null until the listing is live.
    expect([null, GOOGLE_PLAY.whenboat]).toContain(board.googlePlay?.url);
  });
});

describe("storeLines in English", () => {
  it("SHOW_PLAY off: the App Store linked, Android a plain line with no link", () => {
    for (const app of APPS) {
      const [apple, play] = storeLines(app, false, en);
      expect(apple?.store).toBe("app-store");
      expect(apple?.link?.href).toBe(APP_STORE[app]);
      expect(apple?.link?.text).toBe("App Store");
      expect(play?.store).toBe("google-play");
      expect(play?.link).toBeNull();
      expect(text(play!)).toBe("Android: coming soon to Google Play");
    }
  });

  it("WhenBoat names its watch; Woodstock has no watch app; Mac stays out until it's confirmed in the store", () => {
    expect(text(storeLines("whenboat", false, en)[0]!)).toBe("iPhone, iPad and Apple Watch: App Store");
    expect(text(storeLines("woodstock", false, en)[0]!)).toBe("iPhone and iPad: App Store");
  });

  it("SHOW_PLAY on: Google Play linked too", () => {
    for (const app of APPS) {
      const [apple, play] = storeLines(app, true, en);
      expect(apple?.link?.href).toBe(APP_STORE[app]);
      expect(play?.link?.href).toBe(GOOGLE_PLAY[app]);
      expect(text(play!)).toBe("Android: Google Play");
    }
  });

  it("each link says which app it is for a screen reader, starting from what's shown", () => {
    const heard = APPS.flatMap((app) => storeLines(app, true, en).map((l) => l.link?.heard));
    expect(heard).toEqual([
      "WhenBoat on the App Store",
      "WhenBoat on Google Play",
      "Woodstock by WhenBoat on the App Store",
      "Woodstock by WhenBoat on Google Play",
    ]);
  });
});

describe.each(LANGS)("store lines in %s", (lang) => {
  const w = STRINGS[lang].stores;

  it("one {link} in each linked line and none in the coming-soon line; {app} in each spoken name", () => {
    for (const key of ["whenboatApple", "woodstockApple", "androidPlay"] as const)
      expect(w[key].match(/\{link\}/g), key).toHaveLength(1);
    expect(w.androidSoon).not.toMatch(/\{\w+\}/);
    expect(w.androidSoon).toContain(STORE_NAME.googlePlay);
    for (const key of ["heardAppStore", "heardGooglePlay"] as const)
      expect(w[key].match(/\{app\}/g), key).toHaveLength(1);
  });

  it("both flag states: the store names as written, the right links, a spoken name with the store's name in it", () => {
    for (const showPlay of [false, true])
      for (const app of APPS) {
        const [apple, play] = storeLines(app, showPlay, w);
        expect(apple?.link).toMatchObject({ text: STORE_NAME.appStore, href: APP_STORE[app] });
        expect(apple?.link?.heard).toContain(STORE_NAME.appStore);
        if (showPlay) {
          expect(play?.link).toMatchObject({ text: STORE_NAME.googlePlay, href: GOOGLE_PLAY[app] });
          expect(play?.link?.heard).toContain(STORE_NAME.googlePlay);
        } else {
          expect(play?.link).toBeNull();
          expect(text(play!)).toBe(w.androidSoon);
        }
        for (const l of [apple!, play!]) expect(text(l)).not.toMatch(/\{\w+\}/);
      }
  });

  it("WhenBoat's line names Apple Watch, Woodstock's doesn't, and neither names Mac", () => {
    expect(w.whenboatApple).toContain("Apple Watch");
    expect(w.woodstockApple).not.toContain("Apple Watch");
    for (const v of [w.whenboatApple, w.woodstockApple]) expect(v).not.toMatch(/\bMac\b/);
  });

  it("the FAQ's apps answer, filled in: SHOW_PLAY off has the beta list and no Play link; on has both stores", () => {
    const f = faqApps(lang);
    const off = rich(f.html);
    expect(off).toContain(`<a href="${APP_STORE.whenboat}" class="link">App Store</a>`);
    expect(off).toContain(`<a href="${BOARD}" class="link">whenboat.app</a>`);
    expect(off.match(/<a href="#beta" class="link">/g)).toHaveLength(1);
    expect(off).not.toContain("play.google.com");
    expect(off).toContain(STORE_NAME.googlePlay);
    expect(off).not.toMatch(/\{\w+\}/);
    const on = rich(f.playHtml);
    expect(on).toContain(`<a href="${GOOGLE_PLAY.whenboat}" class="link">Google Play</a>`);
    expect(on).toContain(`<a href="${APP_STORE.whenboat}" class="link">App Store</a>`);
    expect(on).not.toContain('href="#beta"');
    expect(on).not.toMatch(/\{\w+\}/);
  });
});

describe("the FAQ's apps answer in English", () => {
  it("tells readers the beta list is how to hear when the Android app is ready, as the privacy policy says", () => {
    const off = faqApps("en").html;
    expect(off).toContain("Android is coming soon to Google Play.");
    expect(off).toContain('To hear when the Android app is ready, <a href="#beta" class="link">join the beta list</a>');
    expect(read("web/src/pages/privacy.md")).toContain("such as when the Android app is ready");
  });
});

describe("fill", () => {
  it("fills the named slots and leaves an unknown one as it is", () => {
    expect(fill("{a} {b}", { a: "x" })).toBe("x {b}");
  });
});

describe("the words", () => {
  it("no longer call the apps a private beta or promise early access, and the old keys are gone", () => {
    expect(JSON.stringify(STRINGS.en)).not.toMatch(/private beta|early access/i);
    for (const lang of LANGS) {
      expect(STRINGS[lang].home).not.toHaveProperty("betaTeaser");
      expect(STRINGS[lang].home).not.toHaveProperty("getEarlyAccess");
    }
  });
});
