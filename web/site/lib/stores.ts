// Where to get the apps: the store listings whenboat.com links to and the
// store badges that link to them (components/StoreBadges.astro, in the hero,
// the Woodstock card under it and the Woodstock section of views/Home.astro).
// The words are each language's `stores` section
// (site/i18n/strings/<lang>.ts); the store names stay as written in every
// language.
//
// The badges are Apple's and Google's own artwork, in the page's language,
// served from this origin (site/public/badges/; where each file comes from:
// docs/marketing/site.md, "Store badges"). Never redrawn, recolored or
// cropped into: the Google Play files only lose the transparent margin
// around the badge, so the page sets the clear space itself.

import type { Lang } from "../i18n/locales";

export type App = "whenboat" | "woodstock";

/** App Store app ids: the store links and each page's Smart App Banner. */
export const APP_STORE_ID = { whenboat: "6843750387", woodstock: "6843750368" } as const;

/** Country-neutral App Store links: Apple sends each visitor to their own storefront. */
export const APP_STORE = {
  whenboat: `https://apps.apple.com/app/whenboat/id${APP_STORE_ID.whenboat}`,
  woodstock: `https://apps.apple.com/app/woodstock-by-whenboat/id${APP_STORE_ID.woodstock}`,
} as const;

/** The Android application ids (android/gradle.properties). */
export const PLAY_PACKAGE = { whenboat: "com.whenboat.app", woodstock: "com.whenboat.woodstock" } as const;

export const GOOGLE_PLAY = {
  whenboat: `https://play.google.com/store/apps/details?id=${PLAY_PACKAGE.whenboat}`,
  woodstock: `https://play.google.com/store/apps/details?id=${PLAY_PACKAGE.woodstock}`,
} as const;

/**
 * The Smart App Banner's content (`<meta name="apple-itunes-app">`, in
 * layouts/Site.astro): Safari on iPhone and iPad offers this app. Every page
 * offers WhenBoat; a page about Woodstock alone would pass `woodstock`.
 */
export const smartBanner = (app: App = "whenboat") => `app-id=${APP_STORE_ID[app]}`;
export const SMART_BANNER = smartBanner("whenboat");

/** The store names, never translated (docs/localization.md). */
export const STORE_NAME = { appStore: "App Store", googlePlay: "Google Play" } as const;

/** The product names, never translated. */
export const APP_NAME: Record<App, string> = { whenboat: "WhenBoat", woodstock: "Woodstock by WhenBoat" };

/** A language's store words: `stores` in site/i18n/strings/<lang>.ts. */
export interface StoreWords {
  /** Where WhenBoat runs, under its badges. */
  whenboatOn: string;
  /** Where Woodstock runs (no Mac or watch app), under its badges. */
  woodstockOn: string;
  /** Each badge's alt text, which names the link; `{app}` is the product's name. */
  heardAppStore: string;
  heardGooglePlay: string;
}

/** Fills `{name}` slots; an unknown slot stays as it is. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => vars[name] ?? slot);
}

/**
 * The badge artwork for each language: which of Apple's and Google's
 * localized badges the page uses (the store's own locale code), and each
 * file's size. Apple's badges are SVG, black on the light page and white on
 * the dark one; Google's are PNG, one badge for both.
 */
export const BADGE_LOCALE: Record<Lang, { apple: string; google: string }> = {
  en: { apple: "en-us", google: "en" },
  es: { apple: "es-es", google: "es" },
  "zh-hant": { apple: "zh-tw", google: "zh-tw" },
  "zh-hans": { apple: "zh-cn", google: "zh-cn" },
  tl: { apple: "tl-ph", google: "fil" },
  vi: { apple: "vi-vn", google: "vi" },
};

/** The App Store badge's viewBox: Chinese badges are narrower. */
const APPLE_SIZE = (lang: Lang) => (lang === "zh-hant" || lang === "zh-hans" ? [108.85157, 40] : [119.66407, 40]);
/** The Google Play badge's pixels, after its transparent margin is cut off. */
const GOOGLE_SIZE = (lang: Lang) => (lang === "en" ? [564, 168] : [646, 192]);

/** The badge heights the page draws (StoreBadges.astro has a CSS class for each). 40 is Apple's smallest on screen. */
export type BadgeHeight = 40 | 44;

export interface Badge {
  store: "app-store" | "google-play";
  href: string;
  /** The image in light mode, and in dark mode where the store has a dark-page version. */
  src: string;
  srcDark: string | null;
  alt: string;
  /** Drawn size in CSS px: every badge on a line is the same height (Google asks for at least the App Store's). */
  width: number;
  height: BadgeHeight;
}

/** An app's two badges, App Store first, `height` px tall. */
export function badges(app: App, lang: Lang, height: BadgeHeight, w: StoreWords): Badge[] {
  const [aw, ah] = APPLE_SIZE(lang) as [number, number];
  const [gw, gh] = GOOGLE_SIZE(lang) as [number, number];
  const name = { app: APP_NAME[app] };
  return [
    {
      store: "app-store",
      href: APP_STORE[app],
      src: `/badges/app-store-${lang}-black.svg`,
      srcDark: `/badges/app-store-${lang}-white.svg`,
      alt: fill(w.heardAppStore, name),
      width: Math.round((aw / ah) * height),
      height,
    },
    {
      store: "google-play",
      href: GOOGLE_PLAY[app],
      src: `/badges/google-play-${lang}.png`,
      srcDark: null,
      alt: fill(w.heardGooglePlay, name),
      width: Math.round((gw / gh) * height),
      height,
    },
  ];
}

/** The `{appStore}` and `{googlePlay}` slots of a `…Html` string (i18n/index.ts `rich`): WhenBoat's listings. */
export const STORE_SLOTS = { appStore: APP_STORE.whenboat, googlePlay: GOOGLE_PLAY.whenboat } as const;
