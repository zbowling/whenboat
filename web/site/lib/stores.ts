// Where to get the apps: the store listings whenboat.com links to, and the
// store lines under each app (components/StoreLinks.astro, in the hero and
// the Woodstock aside of views/Home.astro). The words are each language's
// `stores` section (site/i18n/strings/<lang>.ts); the store names stay as
// written in every language.
//
// Pure and flag-free: the pages pass SHOW_PLAY (lib/flags.ts) in, so the unit
// tests (site/test/stores.test.ts) cover both states without a build.
//
// The App Store listings went live on 2026-12-08. The Google Play listings
// are in review and answer 404 until Google approves them, so they are linked
// only with SHOW_PLAY=true (docs/marketing/site.md, "Flags and hosting").

export type App = "whenboat" | "woodstock";

/** App Store app ids. WhenBoat's also drives the Smart App Banner (layouts/Site.astro). */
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

/** The Smart App Banner's content (`<meta name="apple-itunes-app">`): WhenBoat only. */
export const SMART_BANNER = `app-id=${APP_STORE_ID.whenboat}`;

/** The store names: each link's visible words, never translated (docs/localization.md). */
export const STORE_NAME = { appStore: "App Store", googlePlay: "Google Play" } as const;

/** The product names, never translated. */
export const APP_NAME: Record<App, string> = { whenboat: "WhenBoat", woodstock: "Woodstock by WhenBoat" };

/** A language's store words: `stores` in site/i18n/strings/<lang>.ts. */
export interface StoreWords {
  /** WhenBoat's App Store line; `{link}` is the store's name as a link. */
  whenboatApple: string;
  /** Woodstock's App Store line (no watch app). */
  woodstockApple: string;
  /** Android with SHOW_PLAY on. */
  androidPlay: string;
  /** Android with SHOW_PLAY off: plain words, no link. */
  androidSoon: string;
  /** What each link is called for a screen reader; `{app}` is the product's name. */
  heardAppStore: string;
  heardGooglePlay: string;
}

/** One store line: words, then (for a live listing) the store's name as a link, then words. */
export interface StoreLine {
  store: "app-store" | "google-play";
  before: string;
  link: { text: string; heard: string; href: string } | null;
  after: string;
}

/** Fills `{name}` slots; an unknown slot stays as it is. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => vars[name] ?? slot);
}

function line(store: StoreLine["store"], template: string, app: App, href: string | null, w: StoreWords): StoreLine {
  const [name, heardAs] =
    store === "app-store" ? [STORE_NAME.appStore, w.heardAppStore] : [STORE_NAME.googlePlay, w.heardGooglePlay];
  if (!href || !template.includes("{link}")) return { store, before: template, link: null, after: "" };
  const [before = "", after = ""] = template.split("{link}");
  return { store, before, link: { text: name, heard: fill(heardAs, { app: APP_NAME[app] }), href }, after };
}

/** The lines under an app: the App Store, then Google Play (a link only with SHOW_PLAY on). */
export function storeLines(app: App, showPlay: boolean, w: StoreWords): StoreLine[] {
  return [
    line("app-store", app === "whenboat" ? w.whenboatApple : w.woodstockApple, app, APP_STORE[app], w),
    showPlay
      ? line("google-play", w.androidPlay, app, GOOGLE_PLAY[app], w)
      : line("google-play", w.androidSoon, app, null, w),
  ];
}

/** The `{appStore}` and `{googlePlay}` slots of a `…Html` string (i18n/index.ts `rich`): WhenBoat's listings. */
export const STORE_SLOTS = { appStore: APP_STORE.whenboat, googlePlay: GOOGLE_PLAY.whenboat } as const;
