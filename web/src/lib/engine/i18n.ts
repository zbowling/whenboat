// The engine's language input (docs/localization.md, "Engine strings"). Every
// rider-facing string the engine builds comes from one template in the
// catalog (service/fixtures/strings/<lang>.json, generated into catalog.ts),
// never from the platform's locale data. Swift and Kotlin read the same
// catalog and fill templates by the same rules.

import { CATALOG, LANGUAGE_NAMES, LANGUAGES } from "./catalog";

export type Lang = (typeof LANGUAGES)[number];
export { LANGUAGE_NAMES, LANGUAGES };

export const isLang = (x: unknown): x is Lang => typeof x === "string" && (LANGUAGES as readonly string[]).includes(x);

/**
 * The plural form a value takes: `one` when its first run of ASCII digits is
 * the whole number 1 (`1`, `1:20`, `01:20`, `下午1:20`), `other` otherwise
 * (`0`, `2`, `1.5`, `12:05`, no digits).
 */
export function formIndex(value: string): "one" | "other" {
  const m = /[0-9]+/.exec(value);
  if (!m) return "other";
  const after = value.slice(m.index + m[0].length);
  if (/^\.[0-9]/.test(after)) return "other";
  return Number(m[0]) === 1 ? "one" : "other";
}

const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)(?:\|([A-Za-z][A-Za-z0-9]*))?\}/g;

/**
 * The template `key` in `lang`, filled: `{name}` takes `params[name]`, and
 * `{name|form}` the language's form `form` for that value (`formIndex`).
 * A missing key, placeholder or form throws: the catalog's check makes that
 * a bug, never a rider's text.
 */
export function tr(
  lang: Lang,
  key: string,
  params: Readonly<Record<string, string | number | undefined>> = {},
): string {
  const template = CATALOG[lang][key];
  if (template === undefined) throw new Error(`no engine string ${key} in ${lang}`);
  return fill(lang, template, params, key);
}

/** Whether the catalog has `key`: for a key that comes from data. */
export const hasString = (lang: Lang, key: string): boolean => Object.hasOwn(CATALOG[lang], key);

/**
 * Fills a template by the catalog's rules, with `lang`'s forms: for UI copy
 * kept outside the engine catalog (the web board's own words) that needs the
 * same `{x|form}` words (Spanish `a {time|art} {time}`).
 */
export function fill(
  lang: Lang,
  template: string,
  params: Readonly<Record<string, string | number | undefined>> = {},
  key = template,
): string {
  const table = CATALOG[lang];
  return template.replace(PLACEHOLDER, (_, name: string, form: string | undefined) => {
    const v = params[name];
    if (v === undefined) throw new Error(`string ${key} needs {${name}}`);
    const s = String(v);
    if (!form) return s;
    const word = table[`@${form}.${formIndex(s)}`];
    if (word === undefined) throw new Error(`no form ${form} in ${lang}`);
    return word;
  });
}

/**
 * The first supported language among the rider's preferred ones
 * (docs/localization.md, "Matching"): `zh-TW`, `zh-HK`, `zh-MO` and any
 * `zh-Hant…` → `zh-Hant` (an explicit `Hans` script wins: `zh-Hans-HK` → `zh-Hans`); any other `zh…` → `zh-Hans`; `fil…`, `tl…` → `tl`;
 * `es…` → `es`; `vi…` → `vi`; `en…` → `en`. None: `en`.
 */
export function matchLanguage(preferred: readonly string[]): Lang {
  for (const raw of preferred) {
    const tag = raw.toLowerCase().replaceAll("_", "-");
    const [primary, ...rest] = tag.split("-");
    if (primary === "zh") {
      if (!rest.includes("hans") && (rest.includes("hant") || rest.some((r) => r === "tw" || r === "hk" || r === "mo")))
        return "zh-Hant";
      return "zh-Hans";
    }
    if (primary === "fil" || primary === "tl") return "tl";
    if (primary === "es") return "es";
    if (primary === "vi") return "vi";
    if (primary === "en") return "en";
  }
  return "en";
}

/** The vehicle word a phrase is built on: the ferry, or Woodstock's shuttle. */
export type Noun = "ferry" | "shuttle";
export const nounOf = (n: string): Noun => (n === "shuttle" ? "shuttle" : "ferry");

/**
 * The shown or heard name of a boat, in one of its forms:
 * - `time`: `5:20 ferry`, the label inside a line (Spanish `inicio de viaje a las 5:20`);
 * - `timeStart`: the label when it starts a line (Spanish `Inicio de viaje a las 5:20`);
 * - `timeSubject`: the shown name as the subject that starts a note
 *   (`5:20 ferry skips this stop`; Spanish `El ferry de las 5:20 no para aquí`);
 * - `theTime`: `the 5:20 ferry`; `theTimeStart`: `The 5:20 ferry` (heard sentences).
 */
export type VehicleForm = "time" | "timeStart" | "timeSubject" | "theTime" | "theTimeStart";
export const vehicle = (lang: Lang, noun: Noun, form: VehicleForm, time: string) =>
  tr(lang, `${noun}.${form}`, { time });

/** The spoken form of a ` · `-joined line: `, ` (`，` in Chinese). */
export const said = (lang: Lang, s: string) => s.replaceAll(" · ", tr(lang, "punct.spokenSeparator"));

/** `Gate G`, shown and heard. Pinned by service/fixtures/gates/cases.json `labels`. */
export const gateLabel = (gate: string, lang: Lang = "en") => tr(lang, "boardingGate", { gate });

/**
 * A line about one boat, ending with the gate it boards at: `Leave here by
 * 5:00 · 5:20 ferry · Gate G`. The line as it is where the terminal has no gates.
 * Flow: docs/flows/answer.md#name-the-gate
 */
export const afterGate = (text: string, gate: string | undefined, lang: Lang) =>
  gate === undefined ? text : tr(lang, "boardingGate.after", { text, gate: gateLabel(gate, lang) });

/**
 * Sentences joined and ended as the language does (`. ` and `.`; `。` in
 * Chinese). A sentence that already ends with the mark (Spanish `5:20 p. m.`)
 * takes no second one.
 */
export function sentences(lang: Lang, parts: readonly string[]): string {
  const join = tr(lang, "punct.sentenceJoin");
  const end = tr(lang, "punct.sentenceEnd");
  const rest = join.startsWith(end) ? join.slice(end.length) : join;
  return parts
    .map((p, i) => p + (i === parts.length - 1 ? (p.endsWith(end) ? "" : end) : p.endsWith(end) ? rest : join))
    .join("");
}

/**
 * The first sentence of spoken text, without its own mark: everything before
 * the first sentence join whose mark isn't inside the language's day period
 * (`a. m.`). A join right after a whole day period ends the sentence there,
 * and the period keeps its mark (`Sal a las 6:50 a. m.`); a first sentence
 * never has a day period in its middle (it is a headline).
 */
export function firstSentence(lang: Lang, spoken: string): string {
  const join = tr(lang, "punct.sentenceJoin");
  const end = tr(lang, "punct.sentenceEnd");
  const periods = [tr(lang, "time.am"), tr(lang, "time.pm")].filter((p) => p.includes(end));
  for (let i = spoken.indexOf(join); i >= 0; i = spoken.indexOf(join, i + 1)) {
    const head = spoken.slice(0, i + end.length);
    if (periods.some((p) => head.endsWith(p))) return head;
    const inside = periods.some((p) => {
      for (let k = 0; k < p.length; k++) if (p.startsWith(end, k) && spoken.startsWith(p, i - k)) return true;
      return false;
    });
    if (!inside) return spoken.slice(0, i);
  }
  return spoken.endsWith(end) && !periods.some((p) => spoken.endsWith(p)) ? spoken.slice(0, -end.length) : spoken;
}

/** `A`, `A and B`, `A, B and C`. */
export function listOf(lang: Lang, items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return tr(lang, "list.and", {
    list: items.slice(0, -1).join(tr(lang, "list.separator")),
    last: items[items.length - 1]!,
  });
}
