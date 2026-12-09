// whenboat.com's languages (docs/localization.md): every language has every
// key English has, keeps the links, the apps' quoted words and the names
// that are never translated, and the URLs follow the one list.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STRINGS, rich } from "../i18n";
import { LANGS, LOCALES, pathIn } from "../i18n/locales";
import { LOCALIZED } from "../worker/beta";
import { EN_WORDS } from "../lib/clock";
import { CATALOG } from "../../src/lib/engine/catalog";

type Leaf = [path: string, value: string];
const leaves = (v: unknown, path = ""): Leaf[] =>
  typeof v === "string"
    ? [[path, v]]
    : Array.isArray(v)
      ? v.flatMap((x, i) => leaves(x, `${path}[${i}]`))
      : Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => leaves(x, path ? `${path}.${k}` : k));

const en = new Map(leaves(STRINGS.en));
/** Said only on a translated page; empty in English. */
const ONLY_TRANSLATED = new Set(["site.legalNote", "beta.emailLangNote"]);
const count = (s: string, re: RegExp) => s.match(re)?.length ?? 0;

describe("site languages", () => {
  it("are English first, then the worker's list, each named in itself", () => {
    expect(LANGS).toEqual(["en", ...LOCALIZED]);
    expect(LANGS.map((l) => LOCALES[l].name)).toEqual([
      "English",
      "Español",
      "繁體中文",
      "简体中文",
      "Tagalog",
      "Tiếng Việt",
    ]);
    expect(LANGS.map((l) => LOCALES[l].tag)).toEqual(["en", "es", "zh-Hant", "zh-Hans", "tl", "vi"]);
  });

  it("put English at the root and the others under their prefix, with no trailing slash", () => {
    expect(pathIn("en", "/")).toBe("/");
    expect(pathIn("es", "/")).toBe("/es");
    expect(pathIn("zh-hant", "/beta/thanks")).toBe("/zh-hant/beta/thanks");
  });

  for (const lang of LOCALIZED)
    describe(lang, () => {
      const t = new Map(leaves(STRINGS[lang]));

      it("has exactly English's keys, every one filled in", () => {
        expect([...t.keys()]).toEqual([...en.keys()]);
        for (const [path, value] of t)
          if (en.get(path) !== "" || ONLY_TRANSLATED.has(path)) expect(value.trim(), path).not.toBe("");
          else expect(value, path).toBe("");
        for (const path of ONLY_TRANSLATED) expect(en.get(path)).toBe("");
      });

      it("keeps English's links, placeholders, bold and quoted app words", () => {
        for (const [path, source] of en) {
          const value = t.get(path)!;
          for (const re of [
            /\{board\}/g,
            /\{home\}/g,
            /\{appStore\}/g,
            /\{googlePlay\}/g,
            /\{link\}/g,
            /\{app\}/g,
            /<a /g,
            /class="str"/g,
            /<b>/g,
            /href="[^"]*"/g,
          ])
            expect(count(value, re), `${path} ${String(re)}`).toBe(count(source, re));
          for (const href of source.match(/href="[^"]*"/g) ?? []) expect(value, path).toContain(href);
        }
      });

      it("never translates WhenBoat, Woodstock, a store's or a terminal's name, and uses ASCII digits", () => {
        const names = [
          "WhenBoat",
          "Woodstock",
          "Alameda Seaplane",
          "Jack London Square",
          "TestFlight",
          "Golden Gate Ferry",
          "App Store",
          "Google Play",
        ];
        for (const [path, source] of en) {
          const value = t.get(path)!;
          for (const name of names)
            expect(count(value, new RegExp(name, "g")), `${path} ${name}`).toBeGreaterThanOrEqual(
              Math.min(1, count(source, new RegExp(name, "g"))),
            );
          expect(value, path).not.toMatch(/[０-９]/);
        }
      });
    });

  it("the hero clock's English words are the island's defaults, and every language keeps {time}", () => {
    expect(STRINGS.en.clock).toEqual(EN_WORDS);
    for (const lang of LANGS)
      for (const [key, value] of Object.entries(STRINGS[lang].clock))
        expect(count(value, /\{time\}/g), `${lang} clock.${key}`).toBe(
          count(EN_WORDS[key as keyof typeof EN_WORDS], /\{time\}/g),
        );
  });

  it("never hard-codes a Spanish time's article, and asks for a form only where the language has one", () => {
    // `a las {time}` is wrong at 1 o'clock (`a la 1:05`): the article is the engine's `{time|art}`.
    for (const [path, value] of leaves(STRINGS.es)) expect(value, `es ${path}`).not.toMatch(/\b(?:la|las) \{/i);
    for (const lang of LANGS)
      for (const [path, value] of leaves(STRINGS[lang]))
        for (const [, , form] of value.matchAll(/\{([A-Za-z]+)\|([A-Za-z]+)\}/g))
          for (const n of ["one", "other"])
            expect(
              (CATALOG as Record<string, Record<string, string>>)[LOCALES[lang].tag]?.[`@${form}.${n}`],
              `${lang} ${path} @${form}.${n}`,
            ).toBeDefined();
  });

  it("rich() fills in the board and the home page", () => {
    expect(rich('<a href="{board}">x</a> <a href="{home}">y</a>', "/vi")).toBe(
      '<a href="https://whenboat.app">x</a> <a href="/vi">y</a>',
    );
  });

  it("the status table in docs/localization.md lists whenboat.com", () => {
    const doc = readFileSync(new URL("../../../docs/localization.md", import.meta.url), "utf8");
    expect(doc).toMatch(/\| whenboat\.com /);
  });
});
