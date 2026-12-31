// The board's own words in each language (src/lib/client/ui-strings.ts) and
// the view model's language input (docs/localization.md, "App and page chrome").
import { afterEach, describe, expect, it } from "vitest";
import { CATALOG } from "../src/lib/engine/catalog";
import { LANGUAGES, matchLanguage } from "../src/lib/engine/i18n";
import { parseInstant } from "../src/lib/engine/time";
import { readLangChoice, resolveLang, saveLangChoice, setUiLang, ui, uiIn } from "../src/lib/client/i18n";
import { headlineLayout, keepTimes, sailingName, timetableAbout } from "../src/lib/client/model";
import { MemoryKV } from "../src/lib/client/storage";
import { UI_STRINGS } from "../src/lib/client/ui-strings";
import { dayHeading } from "../src/lib/client/trips";

const names = (s: string) => [...new Set([...s.matchAll(/\{([A-Za-z]+)(?:\|[A-Za-z]+)?\}/g)].map((m) => m[1]))].sort();
const PT = "America/Los_Angeles";

afterEach(() => setUiLang("en"));

describe("the board's string table", () => {
  it("has every key in every language, with the same placeholders", () => {
    const keys = Object.keys(UI_STRINGS.en).sort();
    for (const lang of LANGUAGES) {
      expect(Object.keys(UI_STRINGS[lang]).sort(), lang).toEqual(keys);
      for (const k of keys) {
        const en = UI_STRINGS.en[k as keyof typeof UI_STRINGS.en];
        const other = UI_STRINGS[lang][k as keyof typeof UI_STRINGS.en];
        expect(names(other), `${lang} ${k}`).toEqual(names(en));
        expect(other.trim(), `${lang} ${k}`).not.toBe("");
      }
    }
  });

  it("never translates WhenBoat", () => {
    for (const lang of LANGUAGES)
      for (const [k, v] of Object.entries(UI_STRINGS[lang]))
        if (/WhenBoat/.test(UI_STRINGS.en[k as keyof typeof UI_STRINGS.en]))
          expect(v, `${lang} ${k}`).toMatch(/WhenBoat/);
  });

  it("ends the promise about location with the one exception, so it covers all of it", () => {
    for (const lang of LANGUAGES) {
      const name = CATALOG[lang]["exact.switch"]!;
      expect(UI_STRINGS[lang]["settings.locationAbout"], lang).toMatch(new RegExp(`${name}[」”]?[.。]`));
    }
  });

  it("writes a row's estimate as the engine's notes do", () => {
    for (const lang of LANGUAGES)
      expect(` · ${UI_STRINGS[lang]["row.estimate"]}`, lang).toBe(
        CATALOG[lang]["note.estimated"]?.replace("{note}", ""),
      );
  });

  it("fills Spanish times with the hour's article from the engine catalog", () => {
    expect(uiIn("es", "remind.elsewhere", { time: "1:20 p. m.", sailing: "x" })).toBe("Alerta a la 1:20 p. m. para x.");
    expect(uiIn("es", "remind.elsewhere", { time: "5:00 p. m.", sailing: "x" })).toBe(
      "Alerta a las 5:00 p. m. para x.",
    );
  });

  it("never hard-codes a Spanish time's article, and asks for a form only where the language has one", () => {
    // `a las {time}` is wrong at 1 o'clock (`a la 1:00`): the article is the engine's `{time|art}`.
    for (const [k, v] of Object.entries(UI_STRINGS.es)) expect(v, `es ${k}`).not.toMatch(/\b(?:la|las) \{/i);
    // Only a language whose engine catalog has `@form.one` and `@form.other` can fill `{x|form}`.
    for (const lang of LANGUAGES)
      for (const [k, v] of Object.entries(UI_STRINGS[lang]))
        for (const [, , form] of v.matchAll(/\{([A-Za-z]+)\|([A-Za-z]+)\}/g))
          for (const n of ["one", "other"])
            expect(CATALOG[lang][`@${form}.${n}`], `${lang} ${k} @${form}.${n}`).toBeDefined();
  });

  it("follows the current language", () => {
    expect(ui("foot.copied")).toBe("Link copied.");
    setUiLang("zh-Hans");
    expect(ui("foot.copied")).toBe("已复制链接。");
  });
});

describe("the language choice", () => {
  it("is auto until the rider picks, and kept only under wb:lang", () => {
    const kv = new MemoryKV();
    expect(readLangChoice(kv)).toBe("auto");
    saveLangChoice(kv, "tl");
    expect(kv.getItem("wb:lang")).toBe("tl");
    expect(readLangChoice(kv)).toBe("tl");
    saveLangChoice(kv, "auto");
    expect(kv.length).toBe(0);
    kv.setItem("wb:lang", "fr");
    expect(readLangChoice(kv)).toBe("auto");
  });

  it("resolves Automatic from the browser's languages", () => {
    expect(resolveLang("auto", ["vi-VN", "en"])).toBe("vi");
    expect(resolveLang("auto", ["de-DE"])).toBe("en");
    expect(resolveLang("es", ["zh-TW"])).toBe("es");
    expect(resolveLang("auto", ["zh-HK"])).toBe(matchLanguage(["zh-Hant"]));
  });
});

describe("the view model in another language", () => {
  it("lays out each language's headline as lead and figure, or one line", () => {
    expect(headlineLayout("Sal de aquí en 12 min", "es")).toEqual({
      lead: "Sal de aquí en",
      figure: "12 min",
      line: null,
    });
    expect(headlineLayout("Sal a las 6:50", "es")).toEqual({ lead: "Sal a las", figure: "6:50", line: null });
    expect(headlineLayout("Umalis dito sa loob ng 1 oras 15 min", "tl")).toEqual({
      lead: "Umalis dito sa loob ng",
      figure: "1 oras 15 min",
      line: null,
    });
    expect(headlineLayout("12 分鐘後從這裡出發", "zh-Hant")).toEqual({
      lead: null,
      figure: null,
      line: "12 分鐘後從這裡出發",
    });
    expect(headlineLayout("Sal ahora", "es")).toEqual({ lead: null, figure: null, line: "Sal ahora" });
    // English is unchanged.
    expect(headlineLayout("Leave here in 12 min")).toEqual({ lead: "Leave here in", figure: "12 min", line: null });
  });

  it("names an armed alert's sailing by its day", () => {
    const now = parseInstant("2026-12-07T16:48:00-08:00");
    expect(sailingName(parseInstant("2026-12-08T13:20:00-08:00"), now, PT, "h12", "es")).toBe(
      "el ferry de mañana a la 1:20 p. m.",
    );
    expect(sailingName(parseInstant("2026-12-07T17:20:00-08:00"), now, PT, "h12", "vi")).toBe("chuyến phà 5:20 CH");
    expect(sailingName(parseInstant("2026-12-09T17:20:00-08:00"), now, PT, "h24", "zh-Hant")).toBe("週三17:20 的渡輪");
    expect(sailingName(parseInstant("2026-12-08T17:20:00-08:00"), now, PT, "h12")).toBe("the 5:20 PM ferry tomorrow");
  });

  it("keeps a day period with its time", () => {
    expect(keepTimes("alerta a las 5:00 p. m.")).toBe("alerta a las 5:00 p. m.");
    expect(keepTimes("nhắc lúc 5:00 CH")).toBe("nhắc lúc 5:00 CH");
  });

  it("words Settings → About and the trips list's days", () => {
    expect(timetableAbout(null, "tl")).toBe("Iskedyul: wala pang naka-save sa browser na ito.");
    expect(dayHeading("2026-12-07", "2026-12-07", PT, "es")).toBe("Hoy");
    expect(dayHeading("2026-12-04", "2026-12-07", PT, "zh-Hans")).toBe("12月4日 周五");
  });
});
