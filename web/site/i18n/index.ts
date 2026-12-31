// The site's words by language (./strings/*.ts) and the helpers the pages
// use to put them on the page.
// Rules: docs/localization.md.
import { BOARD_URL } from "../lib/clock";
import { STORE_SLOTS } from "../lib/stores";
import type { Lang } from "./locales";
import en, { type Strings } from "./strings/en";
import es from "./strings/es";
import tl from "./strings/tl";
import vi from "./strings/vi";
import zhHans from "./strings/zh-hans";
import zhHant from "./strings/zh-hant";

export type { Strings };

export const STRINGS: Record<Lang, Strings> = { en, es, "zh-hant": zhHant, "zh-hans": zhHans, tl, vi };

/**
 * A `…Html` string ready for set:html: `{board}` becomes the web board's
 * address, `{home}` the given home page, and `{appStore}` and `{googlePlay}`
 * WhenBoat's store listings (lib/stores.ts). The strings are this repo's own
 * constants, never visitor input.
 */
export const rich = (html: string, home = "/") =>
  html
    .replaceAll("{board}", BOARD_URL)
    .replaceAll("{home}", home)
    .replaceAll("{appStore}", STORE_SLOTS.appStore)
    .replaceAll("{googlePlay}", STORE_SLOTS.googlePlay);
