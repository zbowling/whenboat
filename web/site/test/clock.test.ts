// whenboat.com's hero clock (site/lib/clock.ts) against the engine and the
// real bundled timetable: the island must show exactly what computeAnswer and
// the board's view model say, and its pinned weekday must really read
// "Leave here in 12 min".
import { describe, expect, it } from "vitest";
import { computeAnswer } from "../../src/lib/engine/answer";
import { addDays, fullTime, isoWeekday, localDate, localParts } from "../../src/lib/engine/time";
import { headlineLayout, headlineParts } from "../../src/lib/client/model";
import { tr } from "../../src/lib/engine/i18n";
import {
  DEFAULT_STATE,
  EN_WORDS,
  LIMITS,
  boardAt,
  boardHref,
  canFlip,
  clockView,
  coverageEnd,
  pickPin,
  pinLabel,
  routes,
  serverProps,
  step,
  timetable,
  withOrigin,
} from "../lib/clock";
import { readSnapshot } from "../lib/snapshot-node";
import es from "../i18n/strings/es";

const tt = timetable(readSnapshot());
const tz = tt.timeZone;
const dates = [...new Set([...tt.cache.versions.values()].flat())].sort();
const firstDay = dates[0]!;

describe("pinned weekday", () => {
  const pin = pickPin(tt, firstDay)!;

  it("is a weekday evening that reads Leave here in 12 min with no row mid-miss", () => {
    expect(pin).not.toBeNull();
    expect(isoWeekday(localDate(pin, tz))).toBeLessThanOrEqual(5);
    expect(localParts(pin, tz).hour).toBeGreaterThanOrEqual(16);
    const board = boardAt(tt, DEFAULT_STATE, pin);
    const answer = computeAnswer({
      board,
      now: pin,
      plan: { accessMinutes: 15, marginMinutes: 5, placeLabel: null },
      deviceTimeZone: tz,
      clock: "h12",
    });
    expect(answer.text.headline).toBe("Leave here in 12 min");
    expect(clockView(tt, DEFAULT_STATE, pin, tz).rows.every((r) => r.tone !== "off")).toBe(true);
  });

  it("is on or after today when today is in the timetable", () => {
    const later = dates.find((d) => isoWeekday(d) === 6)!; // a Saturday: the pin moves to Monday or later
    const p = pickPin(tt, later)!;
    expect(localDate(p, tz) > later).toBe(true);
    expect(isoWeekday(localDate(p, tz))).toBeLessThanOrEqual(5);
  });

  // The page is built on whatever day it is deployed. Every build day must
  // give a pin, or `npm run build` fails: inside the timetable (including a
  // trailing weekend with no weekday after it), before it and after it.
  /** The engine's headline at `p` (spoken is "<headline>. <detail>. <next>."). */
  const readsTwelve = (t: typeof tt, p: number) => clockView(t, DEFAULT_STATE, p, t.timeZone).spoken.split(". ")[0];
  const buildDays = (ds: string[]) => [addDays(ds[0]!, -3), ...ds, addDays(ds.at(-1)!, 1), addDays(ds.at(-1)!, 40)];

  it("exists for every build day, in and around the bundled timetable", () => {
    const missing = buildDays(dates).filter((d) => pickPin(tt, d) === null);
    expect(missing).toEqual([]);
    for (const d of buildDays(dates)) {
      const p = pickPin(tt, d)!;
      expect(isoWeekday(localDate(p, tz)), d).toBeLessThanOrEqual(5);
      expect(readsTwelve(tt, p), d).toBe("Leave here in 12 min");
    }
    // Every day of the timetable: over the default 5 s on a slow CI runner.
  }, 20_000);

  it("falls back to the nearest earlier weekday when the timetable ends on a weekend", () => {
    // Cut the real snapshot so it ends on its second Sunday, whatever its coverage.
    const snapshot = readSnapshot();
    const sunday = dates.filter((d) => isoWeekday(d) === 7)[1]!;
    const days = Object.fromEntries(Object.entries(snapshot.days).filter(([d]) => d <= sunday));
    const cut = timetable({ ...snapshot, days });
    for (const today of [addDays(sunday, -1), sunday]) {
      const p = pickPin(cut, today);
      expect(p, today).not.toBeNull();
      const day = localDate(p!, tz);
      expect(day < addDays(sunday, -1) && day >= addDays(sunday, -6), `${today} → ${day}`).toBe(true);
      expect(readsTwelve(cut, p!)).toBe("Leave here in 12 min");
    }
  });

  it("labels the pin with its own time", () => {
    const props = serverProps(tt, firstDay);
    expect(props.pin).toBe(pin);
    expect(props.pinLabel).toBe(`Show a weekday at ${fullTime(pin, tz, "h12")}`);
    expect(props.view.clock).toMatch(/^(Mon|Tue|Wed|Thu|Fri) \d{1,2}:\d{2} PM$/);
  });
  it("gives a Spanish pin the time's own article (a la 1:05, a las 5:53)", () => {
    const at = (iso: string) => Date.parse(iso);
    expect(pinLabel(tt, at("2026-12-07T13:05:00-08:00"), "es", es.clock.pinLabel)).toBe(
      "Mostrar un día entre semana a la 1:05 p. m.",
    );
    expect(pinLabel(tt, at("2026-12-07T17:53:00-08:00"), "es", es.clock.pinLabel)).toBe(
      "Mostrar un día entre semana a las 5:53 p. m.",
    );
  });
  it("speaks the page's language: the same pin, the engine's words in it", () => {
    const words = { ...EN_WORDS, pinLabel: "顯示平日 {time}" };
    const props = serverProps(tt, firstDay, "zh-Hant", words);
    expect(props.pin).toBe(pin);
    expect(props.lang).toBe("zh-Hant");
    expect(props.words).toBe(words);
    expect(props.pinLabel).toBe(`顯示平日 ${fullTime(pin, tz, "h12", "zh-Hant")}`);
    const twelve = tr("zh-Hant", "answer.leaveInMin", { n: 12 });
    // A headline that starts with its number is one line (headlineLayout).
    expect(props.view.headline).toEqual({ kind: "line", text: twelve });
    expect(props.view.clock).toMatch(/^週[一二三四五] 下午\d{1,2}:\d{2}$/);
    expect(props.view.time).toMatch(/^\d{1,2}:\d{2}$/);
    expect(props.view.spoken.startsWith(`${twelve}。`)).toBe(true);
    expect(props.view.spoken.endsWith("。")).toBe(true);
    const es = clockView(tt, DEFAULT_STATE, pin, tz, "es");
    expect(es.headline).toMatchObject({ kind: "figure", lead: "Sal de aquí en" });
    expect(es.foot).toContain(tr("es", "footnote.toTerminal", { n: DEFAULT_STATE.access }));
  });
});

describe("clock view is the engine's answer", () => {
  const pin = pickPin(tt, firstDay)!;
  const states = [
    DEFAULT_STATE,
    { ...DEFAULT_STATE, access: 30 },
    { ...DEFAULT_STATE, margin: 0 },
    { from: "oakland", to: "sf-ferry-building", access: 10, margin: 5 },
    { from: "alameda-bohol-circle", to: "jack-london-water-shuttle", access: 5, margin: 2 },
  ];
  for (const s of states)
    it(`${s.from} → ${s.to}, ${s.access}+${s.margin} min`, () => {
      const v = clockView(tt, s, pin, "America/New_York");
      const answer = computeAnswer({
        board: boardAt(tt, s, pin),
        now: pin,
        plan: { accessMinutes: s.access, marginMinutes: s.margin, placeLabel: null },
        deviceTimeZone: "America/New_York",
        clock: "h12",
      });
      const layout = headlineLayout(answer.text.headline);
      expect(v.headline).toEqual(
        layout.lead && layout.figure
          ? { kind: "figure", lead: layout.lead, parts: headlineParts(layout.figure) }
          : { kind: "line", text: answer.text.headline },
      );
      expect(v.spoken.startsWith(`${answer.text.headline}.`)).toBe(true);
      expect(v.detail.join(" · ")).toBe(answer.text.detail);
      expect(v.next).toBe(answer.text.next);
      expect(v.notes).toEqual(answer.text.notes);
      expect(v.zoneNote).toBe(answer.text.zoneNote);
      expect(v.foot).toBe(
        `${s.access} min to the terminal + ${s.margin} min margin · San Francisco Bay Ferry timetable`,
      );
      // No caption: the board names a trip only when it picked it (`NEAR YOU`, `YOUR WAY BACK`, `ON YOUR WAY`).
      expect(v.caption).toBe("");
      // The visitor is in New York: the label above the phone names the terminal's zone.
      expect(v.zone).toBe("PT");
    });

  it("names the zone only when the visitor's differs from the terminal's", () => {
    expect(clockView(tt, DEFAULT_STATE, pin, tz).zone).toBeNull();
    expect(clockView(tt, DEFAULT_STATE, pin, tz).zoneNote).toBeNull();
    expect(clockView(tt, DEFAULT_STATE, pin, "Europe/London").zone).toBe("PT");
  });
});

describe("coverage", () => {
  // The hero runs on the visitor's real time: after this day everyone reads
  // "Timetable expired" until the snapshot is rebuilt and the site redeployed
  // (docs/marketing/site.md, "Honesty"; the build warns six weeks ahead).
  it("is the bundled timetable's last service day, and the engine says so after it", () => {
    const end = coverageEnd(tt)!;
    expect(end).toBe(dates.at(-1));
    const after = Date.parse(`${addDays(end, 7)}T12:00:00-08:00`);
    expect(clockView(tt, DEFAULT_STATE, after, tz).spoken).toMatch(/^Timetable expired\./);
  });
});

describe("controls", () => {
  const r = routes(tt);

  it("offers only terminals with a direct ferry, and only their destinations", () => {
    expect(r.origins.length).toBeGreaterThan(0);
    for (const o of r.origins) {
      const dests = tt.terminals.get(o.id)!.destinations;
      expect(r.destinations[o.id]!.map((d) => d.id).sort()).toEqual([...dests].sort());
    }
  });

  it("keeps a served destination when the origin changes, else takes the first", () => {
    expect(withOrigin(r, DEFAULT_STATE, "harbor-bay").to).toBe("sf-ferry-building");
    const s = withOrigin(r, { ...DEFAULT_STATE, from: "oakland", to: "sf-ferry-building" }, "main-street-alameda");
    expect(s.to).toBe("sf-ferry-building");
  });

  it("flips only when the reverse has a direct ferry", () => {
    expect(canFlip(r, DEFAULT_STATE)).toBe(true);
    expect(canFlip(r, { ...DEFAULT_STATE, from: "sf-ferry-building", to: "nowhere" })).toBe(false);
  });

  it("clamps the steppers to the board's bounds", () => {
    expect(step({ ...DEFAULT_STATE, access: LIMITS.access.max }, "access", 1).access).toBe(LIMITS.access.max);
    expect(step({ ...DEFAULT_STATE, margin: 0 }, "margin", -1).margin).toBe(0);
    expect(step(DEFAULT_STATE, "access", 1).access).toBe(16);
  });

  it("links to the board with from/to only", () => {
    expect(boardHref(DEFAULT_STATE)).toBe("https://whenboat.app/?from=sf-ferry-building&to=alameda-seaplane");
  });
});
