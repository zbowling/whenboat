// The board's language (docs/localization.md, "App and page chrome"): the first
// supported one among the browser's preferred languages, or the rider's
// pick in Settings → Display → Language, kept in localStorage only
// (`wb:lang`) and never in a URL or a request. Engine text takes the same
// language (`uiLang()` is passed to every engine call); the board's own
// words come from ui-strings.ts. Nothing here reads the browser at import
// time: whenboat.com's hero clock (server-rendered) calls `uiIn` with its
// page's language instead.

import { fill, isLang, type Lang, LANGUAGE_NAMES, LANGUAGES, matchLanguage, tr } from "../engine/i18n";
import type { KV } from "./storage";
import { UI_STRINGS, type UiKey } from "./ui-strings";

export type { Lang, UiKey };
export { LANGUAGE_NAMES, LANGUAGES };

/** `auto` follows the browser; a language tag is the rider's pick. */
export type LangChoice = "auto" | Lang;

export const LANG_KEY = "wb:lang";

let current: Lang = "en";

/** The language the board is drawn in now. */
export const uiLang = (): Lang => current;

export function setUiLang(lang: Lang): void {
  current = lang;
}

/** The rider's stored choice; anything unreadable is `auto`. */
export function readLangChoice(kv: KV): LangChoice {
  try {
    const v = kv.getItem(LANG_KEY);
    return v !== null && isLang(v) ? v : "auto";
  } catch {
    return "auto";
  }
}

/** Saves the choice (`auto` removes the key: nothing is stored until the rider picks). */
export function saveLangChoice(kv: KV, choice: LangChoice): void {
  try {
    if (choice === "auto") kv.removeItem(LANG_KEY);
    else kv.setItem(LANG_KEY, choice);
  } catch {
    // Storage full or off: the pick holds for this page only.
  }
}

/** The browser's preferred languages, most preferred first. */
export const browserLanguages = (): readonly string[] =>
  typeof navigator === "undefined" ? [] : navigator.languages.length ? navigator.languages : [navigator.language];

export const resolveLang = (choice: LangChoice, preferred: readonly string[]): Lang =>
  choice === "auto" ? matchLanguage(preferred) : choice;

/**
 * The board's own words in the current language, filled like the engine's
 * templates. A key starting `engine:` is the engine catalog's own string
 * (`engine:advisory.listTitle`), so a static label the engine owns is never
 * copied here.
 */
export function ui(key: UiKey, params: Readonly<Record<string, string | number>> = {}): string {
  return uiIn(current, key, params);
}

/** `ui` in a given language (the view model's pure functions take the language as an argument). */
export function uiIn(lang: Lang, key: UiKey, params: Readonly<Record<string, string | number>> = {}): string {
  return fill(lang, UI_STRINGS[lang][key], params, key);
}

function lookup(key: string): string | null {
  if (key.startsWith("engine:")) return tr(current, key.slice(7), { app: "WhenBoat" });
  return key in UI_STRINGS.en ? ui(key as UiKey) : null;
}

/** Attribute names a static element can name a key for: `data-i18n-aria-label="…"`. */
const ATTRS = ["aria-label", "aria-description", "label", "content", "title", "placeholder"] as const;

/**
 * Applies the current language to the page's static words: `<html lang>`,
 * every `[data-i18n]` element's text, and each `data-i18n-{attr}`. Runs at
 * boot and again on every change of language, without a reload.
 */
export function applyStatic(root: Document = document): void {
  root.documentElement.lang = current;
  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n]")) {
    const text = lookup(el.dataset.i18n ?? "");
    if (text !== null && el.textContent !== text) el.textContent = text;
  }
  for (const attr of ATTRS) {
    for (const el of root.querySelectorAll<HTMLElement>(`[data-i18n-${attr}]`)) {
      const text = lookup(el.getAttribute(`data-i18n-${attr}`) ?? "");
      if (text !== null) el.setAttribute(attr, text);
    }
  }
}

/** Language for a page without the board (404, Get the apps): the stored choice or the browser's. */
export function startPage(kv: KV): Lang {
  setUiLang(resolveLang(readLangChoice(kv), browserLanguages()));
  applyStatic();
  return current;
}

export const isLangChoice = (x: string): x is LangChoice =>
  x === "auto" || (LANGUAGES as readonly string[]).includes(x);
