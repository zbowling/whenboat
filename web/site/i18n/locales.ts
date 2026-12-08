// whenboat.com's languages (docs/localization.md): English at the root, the
// others under their own prefix (/es, /zh-hant, …), each language named in
// itself in the language menu. No automatic redirect: a visitor picks.
import { LOCALIZED, type Localized } from "../worker/beta";

export type Lang = "en" | Localized;

/** Every language, in the menu's order (English first, Traditional before Simplified). */
export const LANGS: readonly Lang[] = ["en", ...LOCALIZED];

export interface Locale {
  /** BCP 47 tag for <html lang>, hreflang and each menu link's lang. */
  tag: string;
  /** The language's name in itself. */
  name: string;
}

export const LOCALES: Record<Lang, Locale> = {
  en: { tag: "en", name: "English" },
  es: { tag: "es", name: "Español" },
  "zh-hant": { tag: "zh-Hant", name: "繁體中文" },
  "zh-hans": { tag: "zh-Hans", name: "简体中文" },
  tl: { tag: "tl", name: "Tagalog" },
  vi: { tag: "vi", name: "Tiếng Việt" },
};

/**
 * A page's path in a language: "/" → "/es", "/beta/thanks" → "/es/beta/thanks".
 * The site has no trailing slashes (astro.site.config.mjs), so a language's
 * home is /es, which Static Assets serves from es.html.
 */
export function pathIn(lang: Lang, path: string): string {
  if (lang === "en") return path;
  return path === "/" ? `/${lang}` : `/${lang}${path}`;
}

/** getStaticPaths for a page that exists in every language but English (English stays at its own file). */
export const localizedPaths = () => LOCALIZED.map((lang) => ({ params: { lang } }));
