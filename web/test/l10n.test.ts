// service/fixtures/l10n/cases.json: the engine's text in each language, plus
// the catalog's own rules (docs/localization.md).
import { describe, expect, it } from "vitest";
import { ADVISORY_LABELS, advisoryLabels } from "../src/lib/engine/advisory";
import { computeAnswer } from "../src/lib/engine/answer";
import { CONNECTIONS_NOTE, connectionsNote } from "../src/lib/engine/connections";
import { fill, formIndex, LANGUAGES, matchLanguage, tr } from "../src/lib/engine/i18n";
import { alternativeLabel, dateLine } from "../src/lib/engine/labels";
import { liveContent } from "../src/lib/engine/live";
import { GETTING_THERE, gettingThereChoices, paceEffect, PACES, paceSteps } from "../src/lib/engine/pace";
import { planReminder, reminderLine } from "../src/lib/engine/reminder";
import { absoluteDate, dayLabel, fullTime, parseInstant } from "../src/lib/engine/time";
import { WAVE_MOTION_FOOTER, WAVE_MOTION_LABEL, waveMotionWords } from "../src/lib/engine/track";
import {
  DEMO_SENTENCE,
  NO_ALERT,
  SAILING_GONE,
  TERMINAL_GONE,
  voiceSentences,
  WHICH_WAY,
} from "../src/lib/engine/voice";
import { loadJSON, scenarioPlan } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("l10n/cases.json");
const PT = "America/Los_Angeles";

describe("l10n/cases.json", () => {
  it("lists the catalog's languages", () => expect(doc.languages).toEqual([...LANGUAGES]));

  describe("answers", () => {
    for (const c of doc.answers.cases as Json[]) {
      it(c.id, () => {
        const sc = loadJSON(`scenarios/${c.scenario}.json`);
        const here = sc.here
          ? {
              ...sc.here,
              band: sc.here.band && { ...sc.here.band, observedAt: parseInstant(sc.here.band.observedAt) },
              other: sc.here.other && { ...sc.here.other, observedAt: parseInstant(sc.here.other.observedAt) },
              held: sc.here.held && {
                ...sc.here.held,
                band: { ...sc.here.held.band, observedAt: parseInstant(sc.here.held.band.observedAt) },
              },
            }
          : null;
        const a = computeAnswer({
          board: sc.board,
          now: parseInstant(sc.now),
          plan: scenarioPlan(sc),
          deviceTimeZone: sc.deviceTimeZone,
          clock: c.clock,
          here,
          lang: c.lang,
        });
        expect(a.state).toBe(sc.expect.state);
        expect(a.text).toEqual(c.expect.text);
        if (c.expect.spoken) expect(a.spoken).toBe(c.expect.spoken);
        if (c.expect.footnote)
          expect({ text: a.footnote.map((s) => s.text), spoken: a.footnote.map((s) => s.spoken) }).toEqual(
            c.expect.footnote,
          );
        if (c.expect.row) {
          const { status, spoken, arrival, arrivalSpoken } = a.rows[0]!;
          expect({ status, spoken, arrival, arrivalSpoken }).toEqual(c.expect.row);
        }
      });
    }
  });

  describe("labels", () => {
    const L = doc.labels;
    for (const c of L.fullTime as Json[])
      for (const clock of ["h12", "h24"] as const)
        it(`fullTime ${c.at} ${c.lang} [${clock}]`, () =>
          expect(fullTime(parseInstant(c.at), PT, clock, c.lang)).toBe(c.expect[clock]));
    for (const c of L.absoluteDate as Json[])
      it(`absoluteDate ${c.date} ${c.lang}`, () => expect(absoluteDate(c.date, c.lang)).toBe(c.expect));
    for (const c of L.dayLabel as Json[])
      it(`dayLabel ${c.date} ${c.lang}`, () => expect(dayLabel(c.date, c.today, c.lang)).toBe(c.expect));
    for (const c of L.dateLines as Json[])
      it(`dateLine ${c.date} ${c.status} ${c.lang}`, () =>
        expect(dateLine(c.date, c.status, c.today, c.lang)).toBe(c.expect));
    for (const c of L.alternatives as Json[])
      for (const clock of ["h12", "h24"] as const)
        it(`alternativeLabel ${c.departure} ${c.lang} [${clock}]`, () =>
          expect(alternativeLabel(parseInstant(c.departure), parseInstant(c.now), c.timeZone, clock, c.lang)).toBe(
            c.expect[clock],
          ));
    for (const c of L.reminderLines as Json[])
      for (const clock of ["h12", "h24"] as const)
        it(`reminderLine ${c.departure} ${c.lang} [${clock}]`, () =>
          expect(
            reminderLine({
              from: c.from,
              to: c.to,
              departure: parseInstant(c.departure),
              fireAt: parseInstant(c.fireAt),
              timeZone: PT,
              clock,
              lang: c.lang,
            }),
          ).toBe(c.expect[clock]));
    for (const c of L.fill as Json[])
      it(`fill ${c.lang} ${c.template}`, () => expect(fill(c.lang, c.template, c.params)).toBe(c.expect));
  });

  describe("reminders", () => {
    const cases = loadJSON("reminders/cases.json").cases as Json[];
    for (const c of doc.reminders.cases as Json[]) {
      it(`${c.case} ${c.lang} [${c.clock}]`, () => {
        const r = cases.find((x) => x.id === c.case);
        const out = planReminder({
          board: r.board,
          sailingId: r.sailingId,
          now: parseInstant(r.now),
          plan: r.plan,
          sound: r.sound,
          clock: c.clock,
          lang: c.lang,
        });
        expect(out.text).toEqual(c.expect);
      });
    }
  });

  describe("live", () => {
    const live = loadJSON("live/cases.json");
    const project = (v: Json, clock: string): Json => {
      if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}T/.test(v) ? parseInstant(v) : v;
      if (Array.isArray(v)) return v.map((x) => project(x, clock));
      if (v && typeof v === "object") {
        const keys = Object.keys(v);
        if (keys.length === 2 && "h12" in v && "h24" in v) return v[clock];
        return Object.fromEntries(keys.map((k) => [k, project(v[k], clock)]));
      }
      return v;
    };
    for (const c of doc.live.cases as Json[]) {
      it(`${c.case} ${c.lang} [${c.clock}]`, () => {
        const src = (live[c.group].cases as Json[]).find((x) => x.id === c.case);
        const i = project(src.input, c.clock);
        const board = src.input.board === null ? null : live.boards[src.input.board];
        const out = liveContent(
          board,
          i.follow,
          i.now,
          { ...i.settings, clock: c.clock, lang: c.lang },
          i.alert,
          i.here,
          i.memory,
        );
        const k = out.content!;
        expect({
          ferry: k.ferry,
          route: k.route,
          lead: "lead" in k.big ? k.big.lead : null,
          arrival: k.arrival?.line,
          // A line's words only: its timer and plain form are the English case's own.
          lines: k.lines.map((l) => (l ? { text: l.text, spoken: l.spoken } : l)),
          ...("spoken" in c.expect && { spoken: k.spoken }),
        }).toEqual(c.expect);
      });
    }
  });

  describe("pace", () => {
    for (const c of doc.pace.cases as Json[])
      it(`${c.pace} ${c.lang} ${c.band.hiMinutes}`, () => expect(paceEffect(c.band, c.pace, c.lang)).toEqual(c.expect));
  });
});

describe("the catalog", () => {
  it("picks one only for exactly 1", () => {
    expect(formIndex("1")).toBe("one");
    expect(formIndex("1:20")).toBe("one");
    expect(formIndex("01:20")).toBe("one");
    expect(formIndex("11")).toBe("other");
    expect(formIndex("1.5")).toBe("other");
    expect(formIndex("13:20")).toBe("other");
    expect(formIndex("0")).toBe("other");
  });

  it("refuses an unknown key or a missing placeholder", () => {
    expect(() => tr("es", "no.such.key")).toThrow();
    expect(() => tr("es", "answer.leaveInMin")).toThrow();
  });

  it("matches the rider's preferred languages", () => {
    expect(matchLanguage(["es-MX", "en-US"])).toBe("es");
    expect(matchLanguage(["zh-TW"])).toBe("zh-Hant");
    expect(matchLanguage(["zh-HK"])).toBe("zh-Hant");
    expect(matchLanguage(["zh-Hant-US"])).toBe("zh-Hant");
    expect(matchLanguage(["zh-CN"])).toBe("zh-Hans");
    expect(matchLanguage(["zh"])).toBe("zh-Hans");
    expect(matchLanguage(["fil-PH"])).toBe("tl");
    expect(matchLanguage(["tl"])).toBe("tl");
    expect(matchLanguage(["vi-VN"])).toBe("vi");
    expect(matchLanguage(["fr-FR", "vi"])).toBe("vi");
    expect(matchLanguage(["fr-FR"])).toBe("en");
    expect(matchLanguage([])).toBe("en");
  });

  it("keeps the English constants equal to the en catalog", () => {
    expect(advisoryLabels("en")).toEqual(ADVISORY_LABELS);
    expect(connectionsNote("en")).toBe(CONNECTIONS_NOTE);
    expect(waveMotionWords("en")).toEqual({ label: WAVE_MOTION_LABEL, footer: WAVE_MOTION_FOOTER });
    expect(voiceSentences("en")).toEqual({
      demo: DEMO_SENTENCE,
      sailingGone: SAILING_GONE,
      noAlert: NO_ALERT,
      terminalGone: TERMINAL_GONE,
      whichWay: WHICH_WAY,
    });
    expect(paceSteps("en")).toEqual(PACES);
    expect(gettingThereChoices("en")).toEqual(GETTING_THERE);
  });

  it("translates every pace step and getting-there choice", () => {
    for (const lang of LANGUAGES) {
      expect(paceSteps(lang)).toHaveLength(PACES.length);
      expect(gettingThereChoices(lang)).toHaveLength(GETTING_THERE.length);
    }
  });
});
