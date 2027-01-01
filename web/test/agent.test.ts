// The agent surfaces (web/agent: the `whenboat` CLI and the MCP server):
// every golden scenario they can express answers word for word as the
// fixtures say, terminal names resolve without guessing, and the MCP
// server speaks the protocol and declares what the directories require.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addDays, localDate, parseInstant } from "../src/lib/engine/time";
import type { DepartureBoard } from "../src/lib/engine/types";
import {
  dayTrip,
  isCalendarDate,
  planOf,
  readInstant,
  whenToLeave,
  timetable,
  terminals,
  UsageError,
} from "../agent/src/core";
import { handle, PROTOCOL_VERSIONS, TOOLS } from "../agent/src/mcp";
import { renderDayTrip, renderLeave, renderTimetable } from "../agent/src/render";
import type { Source, TerminalEntry } from "../agent/src/source";
import { liveSource, only, withFallback, SourceError } from "../agent/src/source";
import { matchTerminals, resolveTerminal } from "../agent/src/terminals";
import { UI_HTML, UI_MIME, UI_URI, UI_URI_FIRST } from "../agent/src/ui";
import { VERSION } from "../agent/src/version";
import { parseArgs, timeFlag } from "../agent/src/cli";
import worker, { readCapped } from "../agent/src/worker";
import { type Json, loadJSON, scenarioIds, scenarioPlan } from "./fixtures";

/** A Source that answers with one board, as GET /departures would. */
function boardSource(board: DepartureBoard, alerts: readonly unknown[] = []): Source {
  const terms: TerminalEntry[] = [
    { ...board.from, destinations: [board.to.id] },
    { ...board.to, destinations: [] },
  ];
  return {
    kind: "live",
    terminals: () => Promise.resolve(terms),
    retired: () => Promise.resolve([]),
    board: () => Promise.resolve(board),
    alerts: () => Promise.resolve({ alerts, fetchedAt: 0 }),
    parking: () => Promise.resolve(null),
  };
}

/** Scenarios whose whole input is a board, a time and the typed minutes: what an agent can ask. */
const askable = (sc: Json) => sc.here == null && sc.tooFar == null;

describe("agent answers match the golden scenarios", () => {
  const ids = scenarioIds().filter((id) => askable(loadJSON(`scenarios/${id}.json`)));
  it("covers most scenarios", () => expect(ids.length).toBeGreaterThan(40));
  for (const id of ids) {
    const sc = loadJSON(`scenarios/${id}.json`);
    for (const [clock, key] of [
      ["h12", "h12"],
      ["h24", "h24"],
    ] as const) {
      it(`${id} [${key}]`, async () => {
        const r = await whenToLeave({
          source: boardSource(sc.board),
          from: sc.board.from.id,
          to: sc.board.to.id,
          now: parseInstant(sc.now),
          plan: scenarioPlan(sc),
          deviceTimeZone: sc.deviceTimeZone,
          clock,
        });
        const e = sc.expect;
        expect(r.state).toBe(e.state);
        expect({ headline: r.headline, detail: r.detail, next: r.next, notes: r.notes, zoneNote: r.zoneNote }).toEqual(
          e.text[key],
        );
        expect(r.spoken).toBe(e.spoken[key]);
        expect(r.leaveBy && Date.parse(r.leaveBy)).toBe(e.primary ? parseInstant(e.primary.leaveBy) : null);
        if (e.rows) {
          const words = new Map((e.rows[key] as Json[]).map((w) => [w.sailingId, w]));
          for (const row of r.rows.filter((x) => x.kind !== "departed")) {
            const w = [...words.values()].find((x) => x.status === row.status);
            expect(w, `row ${row.departs} ${row.status}`).toBeTruthy();
          }
        }
        // The text the CLI and the MCP result print carries the engine's words unchanged.
        const text = renderLeave(r);
        for (const line of [r.headline, r.detail, ...(r.next ? [r.next] : []), ...r.notes])
          expect(text).toContain(line);
        expect(r.link).toBe(`https://whenboat.app/?from=${sc.board.from.id}&to=${sc.board.to.id}`);
      });
    }
  }
});

describe("arriving by a time matches the golden cases", () => {
  const cases = (loadJSON("arrive/cases.json").cases as Json[]).filter(
    (c) =>
      c.scenario &&
      c.arriveBy &&
      c.expect &&
      // A question carries no memory: its time is set the moment it is asked.
      parseInstant(c.arriveBy.setAt) === parseInstant(c.now ?? loadJSON(`scenarios/${c.scenario}.json`).now) &&
      ["sailings", "drop", "dates", "atFrom", "picked", "here", "plan"].every((k) => c[k] === undefined) &&
      askable(loadJSON(`scenarios/${c.scenario}.json`)),
  );
  it("covers several cases", () => expect(cases.length).toBeGreaterThan(5));
  for (const c of cases)
    for (const clock of ["h12", "h24"] as const)
      it(`${c.id} [${clock}]`, async () => {
        const sc = loadJSON(`scenarios/${c.scenario}.json`);
        const r = await whenToLeave({
          source: boardSource(sc.board),
          from: sc.board.from.id,
          to: sc.board.to.id,
          now: parseInstant(c.now ?? sc.now),
          plan: scenarioPlan(sc),
          deviceTimeZone: sc.deviceTimeZone,
          clock,
          lang: c.lang ?? "en",
          by: { at: parseInstant(c.arriveBy.at), afterMinutes: c.arriveBy.afterMinutes },
        });
        expect(r.arrive?.by).toBe(c.expect.by[clock].text);
        // As on the board: a time no boat makes says so, in place of the arrival.
        const p = c.expect.problem;
        const said = p ? [p.title, p.aboard, p.soonest].flatMap((x: Json) => (x ? [x[clock].text] : [])) : [];
        expect(r.arrive?.problem).toEqual(said);
        expect(r.arrive?.there ?? null).toBe(p ? null : (c.expect.there?.[clock].text ?? null));
        const text = renderLeave(r);
        for (const line of [r.arrive?.by, r.arrive?.there, ...said]) if (line) expect(text).toContain(line);
      });
});

describe("a day with no boats, asked about from another day", () => {
  // Monday evening. The board has today's boats and tomorrow's.
  const sc = loadJSON("scenarios/evening-12-min.json");
  const now = parseInstant(sc.now);
  const tz: string = sc.board.timeZone;
  const today = localDate(now, tz);
  const tomorrow = addDays(today, 1);
  const closed = (status: string, date = tomorrow): DepartureBoard => ({
    ...sc.board,
    dates: [...sc.board.dates.filter((d: Json) => d.date !== date), { date, status }],
    sailings: sc.board.sailings.filter((s: Json) => localDate(parseInstant(s.scheduledDeparture), tz) !== date),
  });
  const at = (date: string, time: string) => parseInstant(`${date}T${time}:00-08:00`);
  const ask = (board: DepartureBoard) => ({ source: boardSource(board), from: board.from.id, to: board.to.id, now });
  const wayBack = (board: DepartureBoard): Source => ({
    ...boardSource(board),
    terminals: () =>
      Promise.resolve([
        { ...board.from, destinations: [board.to.id] },
        { ...board.to, destinations: [board.from.id] },
      ]),
    board: (from) => Promise.resolve(from.id === board.from.id ? board : { ...board, from: board.to, to: board.from }),
  });

  it("says so, and offers none of today's boats", async () => {
    const r = await whenToLeave({ ...ask(closed("noService")), by: { at: at(tomorrow, "08:00") } });
    expect(r).toMatchObject({
      state: "noServiceToday",
      headline: "No boats tomorrow",
      spoken: "No boat gets there by 8:00 AM. No boats tomorrow",
      detail: "",
      next: null,
      notes: [],
      leaveBy: null,
      rows: [],
    });
    expect(renderLeave(r)).toContain(
      "Arrive by 8:00 AM tomorrow\nNo boat gets there by 8:00 AM\n\nNo boats tomorrow\n",
    );
    expect(renderLeave(r)).not.toMatch(/Leave (here|by|at|now)/);
  });
  it("doesn't take a missing timetable for no service", async () => {
    const r = await whenToLeave({ ...ask(closed("notCovered")), by: { at: at(tomorrow, "08:00") } });
    expect(r).toMatchObject({ state: "unverified", headline: "No verified timetable for tomorrow yet", rows: [] });
  });
  it("gives the reason once when the day has boats but none to offer", async () => {
    const r = await whenToLeave({ ...ask(closed("service")), by: { at: at(tomorrow, "08:00") } });
    expect(r).toMatchObject({ state: "noMoreToday", headline: "No boat gets there by 8:00 AM", leaveBy: null });
    expect(renderLeave(r).split("No boat gets there").length).toBe(2);
  });
  it("still answers with the next boat when the time is tonight", async () => {
    const r = await whenToLeave({ ...ask(sc.board), by: { at: now + 5 * 60_000 } });
    expect(r.arrive?.problem.length).toBeGreaterThan(0);
    expect(r.headline).toMatch(/^Leave /);
  });
  it("names the day of the trip, not the day after, for the way back", async () => {
    const board = closed("noService");
    const later = addDays(tomorrow, 1);
    const shift = (t: string) => new Date(parseInstant(t) + 2 * 86_400_000).toISOString();
    const withLater: DepartureBoard = {
      ...board,
      dates: [...board.dates.filter((d) => d.date !== later), { date: later, status: "service" }],
      sailings: [
        ...board.sailings,
        ...board.sailings.map((s) => ({
          ...s,
          id: s.id.replace(today, later),
          serviceDate: later,
          scheduledDeparture: shift(s.scheduledDeparture),
          scheduledArrival: s.scheduledArrival && shift(s.scheduledArrival),
          realtime: null,
        })),
      ] as DepartureBoard["sailings"],
    };
    const r = await dayTrip({
      ...ask(withLater),
      source: wayBack(withLater),
      by: { at: at(tomorrow, "08:00") },
      backAfter: at(tomorrow, "16:00"),
    });
    expect(r.back).toMatchObject({ headline: "No boats tomorrow", detail: "", rows: [], leaveBy: null });
    expect(r.lastBoatBack).toBeNull();
    expect(renderDayTrip(r)).not.toMatch(/Leave (here|by|at|now)|Next:/);

    // Back after that day's last boat: its time, on its own day.
    const late = await dayTrip({
      ...ask(withLater),
      source: wayBack(withLater),
      by: { at: at(later, "20:00") },
      backAfter: at(later, "23:55"),
    });
    expect(late.back.headline).toMatch(/^\d+:\d\d PM · Wed · Last boat of the day$/);
    expect(late.back.rows).toEqual([]);
  });
});

describe("the rows beside the answer", () => {
  const sc = loadJSON("scenarios/evening-12-min.json");
  const c = loadJSON("suspensions/cases.json").answers.find((x: Json) => x.id === "another-route-still-runs");
  const board: DepartureBoard = {
    ...sc.board,
    sailings: sc.board.sailings.map((s: Json) => ({ ...s, routeId: c.routes[s.tripId] ?? s.routeId })),
  };
  const source: Source = {
    ...boardSource(board),
    alerts: () => Promise.resolve({ alerts: [], suspensions: c.suspensions, fetchedAt: 0 }),
  };
  const ask = { source, from: board.from.id, to: board.to.id, now: parseInstant(sc.now), plan: scenarioPlan(sc) };

  it("keep a suspended boat before the headline's", async () => {
    const r = await whenToLeave(ask);
    expect(r.rows.map((x) => [x.departs, x.kind, x.isAnswer])).toEqual([
      ["5:20", "suspended", false],
      ["6:05", "catchable", true],
      ["7:00", "suspended", false],
      ["8:10", "suspended", false],
    ]);
  });
  it("always hold the headline's boat, however many are before it", async () => {
    const boat = sc.board.sailings.find((s: Json) => s.tripId === "T2010").id;
    const r = await whenToLeave({ ...ask, source: boardSource(sc.board), boat }, 3);
    expect(r.rows.map((x) => [x.departs, x.isAnswer])).toEqual([
      ["7:00", false],
      ["8:10", true],
      ["7:10", false],
    ]);
  });
  it("are heard in the board's order, with the language's own punctuation", async () => {
    const plain = { ...ask, source: boardSource(loadJSON("scenarios/evening-delay-keeps-leave-time.json").board) };
    expect((await whenToLeave(plain)).rows[0]?.spoken).toBe(
      "5:20 PM, leave by 5:00 PM, estimated 5:28 PM, arrives at 5:45 PM",
    );
    expect((await whenToLeave({ ...plain, lang: "zh-Hant" })).rows[0]?.spoken).toMatch(/^[^,]+，[^,]+，[^,]+，[^,]+$/);
  });
});

describe("the footnote's operator words", () => {
  const lines = loadJSON("operators/cases.json").operatorLine.cases as Json[];
  const boardOf = (id: string): DepartureBoard => lines.find((c) => c.id === id).board;
  // Monday's boats to Larkspur are from the feed; Sunday the 13th repeats them.
  const monday = boardOf("from-the-feed");
  const board: DepartureBoard = {
    ...monday,
    dates: [
      { date: "2026-12-07", status: "service" },
      { date: "2026-12-13", status: "service", carriedForward: true },
    ],
    sailings: [
      ...monday.sailings,
      ...(JSON.parse(
        JSON.stringify(monday.sailings).replaceAll("2026-12-07", "2026-12-13"),
      ) as DepartureBoard["sailings"]),
    ],
  };
  const ask = (now: string, b = board) => ({
    source: boardSource(b),
    from: b.from.id,
    to: b.to.id,
    now: parseInstant(now),
  });
  const FEED = "Golden Gate Ferry timetable";
  const REPEATED = "Golden Gate Ferry usual schedule";

  it("a listed day that repeats the usual schedule says so, whatever day the next boat is on", async () => {
    const r = await timetable({ ...ask("2026-12-07T16:51:00-08:00"), date: "2026-12-13" });
    expect(r.rows).toHaveLength(3);
    expect(r.footnote).toContain(REPEATED);
    expect(r.footnote).not.toContain(FEED);
    expect(renderTimetable(r)).toContain(REPEATED);
  });
  it("today's list and the answer name today's timetable", async () => {
    expect((await timetable(ask("2026-12-07T16:51:00-08:00"))).footnote).toContain(FEED);
    expect((await whenToLeave(ask("2026-12-07T16:51:00-08:00"))).footnote).toContain(FEED);
  });
  it("after today's last boat, today's list is still from the feed; the answer is about the next boat", async () => {
    const r = await timetable(ask("2026-12-07T19:00:00-08:00"));
    expect(r.date).toBe("2026-12-07");
    expect(r.footnote).toContain(FEED);
    expect(r.footnote).not.toContain(REPEATED);
    expect((await whenToLeave(ask("2026-12-07T19:00:00-08:00"))).footnote).toContain(REPEATED);
  });
  it("a repeated day with no boats still says usual schedule", async () => {
    const r = await timetable({
      ...ask("2026-12-23T12:00:00-08:00", boardOf("carried-forward-holiday")),
      date: "2026-12-25",
    });
    expect(r.rows).toEqual([]);
    expect(r.dateNote).toBe("No boats on Fri");
    expect(r.footnote).toContain(REPEATED);
  });
});

describe("the agent's plan", () => {
  it("is the board's browsing plan when no minutes are given", () => {
    const browsing = loadJSON("scenarios/browsing-without-commute.json").plan;
    const p = planOf({ source: null as unknown as Source, from: "", to: "", now: 0, minutesToTerminal: undefined });
    expect({ ...p, accessMinutes: browsing.accessMinutes }).toEqual(browsing);
  });
  it("counts given minutes as the rider's own", () => {
    expect(
      planOf({ source: null as unknown as Source, from: "", to: "", now: 0, minutesToTerminal: 20 }).ownMinutes,
    ).toBe(true);
  });
});

describe("demo data", () => {
  it("keeps the engine's Demo marker in the footnote", async () => {
    const id = scenarioIds().find((x) => loadJSON(`scenarios/${x}.json`).board.schedule.synthetic === true)!;
    const sc = loadJSON(`scenarios/${id}.json`);
    const r = await whenToLeave({
      source: boardSource(sc.board),
      from: sc.board.from.id,
      to: sc.board.to.id,
      now: parseInstant(sc.now),
    });
    expect(r.synthetic).toBe(true);
    expect(r.footnote.some((s) => /demo/i.test(s))).toBe(true);
  });
});

const CATALOG: TerminalEntry[] = [
  { id: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" },
  { id: "south-san-francisco", name: "South San Francisco Ferry Terminal", shortName: "South San Francisco" },
  { id: "main-street-alameda", name: "Main Street Alameda Ferry Terminal", shortName: "Main Street Alameda" },
  { id: "alameda-seaplane", name: "Alameda Seaplane Lagoon Ferry Terminal", shortName: "Alameda Seaplane" },
  { id: "oakland", name: "Oakland Ferry Terminal", shortName: "Oakland" },
  {
    id: "jack-london-water-shuttle",
    name: "Jack London Square Water Shuttle Dock",
    shortName: "Jack London Water Shuttle",
  },
];

describe("terminal names", () => {
  const one = (q: string) => resolveTerminal(CATALOG, q).id;
  it("takes ids, whole names and words", () => {
    expect(one("oakland")).toBe("oakland");
    expect(one("Oakland Ferry Terminal")).toBe("oakland");
    expect(one("San Francisco")).toBe("sf-ferry-building");
    expect(one("sf")).toBe("sf-ferry-building");
    expect(one("SF Ferry Building")).toBe("sf-ferry-building");
    expect(one("S.F.")).toBe("sf-ferry-building");
    expect(one("S.F. Ferry Building")).toBe("sf-ferry-building");
    expect(one("ssf")).toBe("south-san-francisco");
    expect(one("main st")).toBe("main-street-alameda");
    expect(one("seaplane")).toBe("alameda-seaplane");
    expect(one("jls")).toBe("jack-london-water-shuttle");
  });
  it("never guesses between several", () => {
    expect(() => one("alameda")).toThrow(UsageError);
    expect(matchTerminals(CATALOG, "alameda").map((t) => t.id)).toEqual(["main-street-alameda", "alameda-seaplane"]);
    expect(() => one("vallejo")).toThrow(/no terminal matches/);
  });
  it("reads a retired id as its replacement", () => {
    expect(
      resolveTerminal(CATALOG, "alameda-main-street", {
        retired: [{ id: "alameda-main-street", replacedBy: "main-street-alameda" }],
      }).id,
    ).toBe("main-street-alameda");
  });
});

describe("pairs and ranges", () => {
  const sc = loadJSON(`scenarios/${scenarioIds()[0]}.json`);
  const src = boardSource(sc.board);
  const now = parseInstant(sc.now);
  it("refuses a pair with no direct boat and offers the destinations", async () => {
    await expect(whenToLeave({ source: src, from: sc.board.to.id, to: sc.board.from.id, now })).rejects.toThrow(
      /no direct boat/,
    );
  });
  it("refuses minutes outside the board's own bounds", async () => {
    await expect(
      whenToLeave({ source: src, from: sc.board.from.id, to: sc.board.to.id, now, minutesToTerminal: 500 }),
    ).rejects.toThrow(UsageError);
  });
  it("refuses a timetable date outside yesterday to six days ahead, the window one live request covers", async () => {
    const ask = (date: string) => timetable({ source: src, from: sc.board.from.id, to: sc.board.to.id, now, date });
    const today = localDate(now, sc.board.timeZone);
    await expect(ask("2001-01-01")).rejects.toThrow(UsageError);
    await expect(ask(addDays(today, 7))).rejects.toThrow(UsageError);
    await expect(ask(addDays(today, 6))).resolves.toMatchObject({ date: addDays(today, 6) });
  });
  it("shows a notice active at a planned time days ahead", async () => {
    const asked = now + 3 * 86_400_000;
    const at = (ms: number) => new Date(ms).toISOString();
    const alert = {
      source: "whenboat",
      id: "wb-ahead",
      header: "Boats run a holiday schedule.",
      description: null,
      url: null,
      effect: "OTHER_EFFECT",
      routes: [],
      terminals: [],
      activePeriods: [{ start: at(asked - 3_600_000), end: at(asked + 3_600_000) }],
      updatedAt: at(now - 60_000),
    };
    const s: Source = { ...src, alerts: () => Promise.resolve({ alerts: [alert], fetchedAt: now }) };
    const r = await whenToLeave({ source: s, from: sc.board.from.id, to: sc.board.to.id, now: asked });
    expect(r.notices.map((n) => n.header)).toEqual(["Boats run a holiday schedule."]);
  });
  it("doesn't count down to a boat an operator's alert calls suspended", async () => {
    const suspensions = [
      { route: "FX", service: "shuttle", start: null, until: "2026-12-07T17:30:00-08:00", state: "suspended" },
    ];
    const s: Source = { ...src, alerts: () => Promise.resolve({ alerts: [], suspensions, fetchedAt: now }) };
    const r = await whenToLeave({ source: s, from: sc.board.from.id, to: sc.board.to.id, now });
    expect(r.state).toBe("suspended");
    expect(r.headline).toBe("Shuttle service: Suspended");
    expect(r.leaveBy).toBeNull();
    expect(r.rows.map((x) => x.status).slice(0, 2)).toEqual(["suspended", "leave 5:50"]);
  });
  it("accepts only real calendar dates", () => {
    expect(isCalendarDate("2028-02-29")).toBe(true);
    expect(isCalendarDate("2027-02-29")).toBe(false);
    expect(isCalendarDate("2027-02-31")).toBe(false);
    expect(isCalendarDate("2027-2-3")).toBe(false);
  });
  it("reads only a whole, real instant", () => {
    const morning = Date.parse("2027-01-15T17:00:00.000Z");
    for (const same of [
      "2027-01-15T09:00-08:00",
      "2027-01-15T09:00:00-0800",
      "2027-01-15 09:00:00-08:00",
      "2027-01-15t17:00:00z",
      "2027-01-15T17:00:00.000Z",
    ])
      expect(readInstant(same), same).toBe(morning);
    for (const bad of [
      "2027-02-31T08:00:00-08:00",
      "2027-02-28T24:00:00-08:00",
      "2027-01-15T09:00:00+99:00",
      "2027-01-15T09:00",
      "2027-01-15",
      "Jan 15 2027 09:00 -0800",
    ])
      expect(readInstant(bad), bad).toBeNull();
  });
  it("lists terminals with their destinations", async () => {
    const { source, terminals: list } = await terminals(src);
    expect(source).toBe("live");
    expect(list.find((t) => t.id === sc.board.from.id)?.destinations).toEqual([
      { id: sc.board.to.id, name: sc.board.to.name },
    ]);
  });
});

describe("live source", () => {
  it("asks only for the pair, from yesterday, and sends no credentials", async () => {
    const urls: string[] = [];
    const fake = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ apiVersion: 1, region: "sfbay", terminals: [], retired: [] }));
    }) as unknown as typeof fetch;
    const s = liveSource({ region: "sfbay", apiBase: "https://api.example/", fetch: fake, now: () => 0 });
    await s.board(
      { id: "oakland", name: "", shortName: "" },
      { id: "sf-ferry-building", name: "", shortName: "" },
      Date.parse("2026-12-21T16:00:00Z"),
    );
    expect(urls).toEqual([
      "https://api.example/v1/regions/sfbay/departures?from=oakland&to=sf-ferry-building&days=8&date=2026-12-20",
    ]);
  });
  it("tries the terminal list again after a failed load", async () => {
    let calls = 0;
    const flaky = (async () => {
      calls++;
      if (calls === 1) throw new TypeError("offline");
      return new Response(JSON.stringify({ apiVersion: 1, region: "sfbay", terminals: [], retired: [] }));
    }) as unknown as typeof fetch;
    const s = liveSource({ region: "sfbay", fetch: flaky, now: () => 0 });
    await expect(s.terminals()).rejects.toMatchObject({ unreachable: true });
    await expect(s.terminals()).resolves.toEqual([]);
  });
  it("counts a body that never arrives as unreachable, and a body that isn't JSON as not", async () => {
    const cut = (async () =>
      new Response(
        new ReadableStream({
          pull: (c) => c.error(new TypeError("reset")),
        }),
      )) as unknown as typeof fetch;
    const junk = (async () => new Response("<html>")) as unknown as typeof fetch;
    await expect(liveSource({ region: "sfbay", fetch: cut, now: () => 0 }).terminals()).rejects.toMatchObject({
      unreachable: true,
    });
    await expect(liveSource({ region: "sfbay", fetch: junk, now: () => 0 }).terminals()).rejects.toMatchObject({
      unreachable: false,
    });
  });
  it("falls back only when the API can't be reached", async () => {
    const down: Source = {
      ...boardSource(loadJSON(`scenarios/${scenarioIds()[0]}.json`).board),
      terminals: () => Promise.reject(new SourceError("down", true)),
    };
    const notFound: Source = { ...down, terminals: () => Promise.reject(new SourceError("unknown terminal", false)) };
    const bundled = { ...down, kind: "bundled" as const, terminals: () => Promise.resolve([]) };
    expect(await withFallback(down, () => bundled)((s) => s.terminals())).toEqual([]);
    await expect(withFallback(notFound, () => bundled)((s) => s.terminals())).rejects.toThrow(/unknown terminal/);
  });
});

describe("MCP server", () => {
  const sc = loadJSON(`scenarios/${scenarioIds()[0]}.json`);
  const ctx = { ask: only(boardSource(sc.board)), now: () => parseInstant(sc.now) };
  const call = (method: string, params?: object) =>
    handle({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }, ctx);

  it("negotiates the handshake and the stateless discovery", async () => {
    const init = (await call("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "t", version: "1" },
    })) as Json;
    expect(init.result.protocolVersion).toBe("2025-06-18");
    expect(init.result.capabilities.extensions["io.modelcontextprotocol/ui"].mimeTypes).toEqual([UI_MIME]);
    const older = (await call("initialize", { protocolVersion: "1999-01-01" })) as Json;
    expect(older.result.protocolVersion).toBe("2025-11-25");
    const d = (await call("server/discover")) as Json;
    expect(d.result.supportedVersions).toContain("2026-07-28");
    expect(d.result.resultType).toBe("complete");
    expect(await handle({ jsonrpc: "2.0", method: "notifications/initialized" }, ctx)).toBeNull();
    expect(((await call("nope")) as Json).error.code).toBe(-32601);
  });
  it("declares every tool read-only with a title, as the connector directories require", async () => {
    const list = ((await call("tools/list")) as Json).result.tools;
    expect(list.map((t: Json) => t.name)).toEqual([
      "find_terminals",
      "when_to_leave",
      "arrive_by",
      "plan_day_trip",
      "ferry_timetable",
      "service_notices",
      "terminal_info",
    ]);
    for (const t of list) {
      expect(t.annotations).toMatchObject({
        title: t.title,
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      });
      expect(t.inputSchema.type).toBe("object");
    }
    expect(TOOLS.find((t) => t.name === "when_to_leave")?._meta?.ui.resourceUri).toBe(UI_URI);
  });
  it("answers a tool call with the engine's text and the structured result", async () => {
    const r = (
      (await call("tools/call", {
        name: "when_to_leave",
        arguments: { from: sc.board.from.id, to: sc.board.to.id },
      })) as Json
    ).result;
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent.headline).toBe(r.content[0].text.split("\n")[2]);
  });
  const tool = async (name: string, args: object, source?: Source) =>
    (
      (await handle(
        { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
        source ? { ...ctx, ask: only(source) } : ctx,
      )) as Json
    ).result;
  const pair = { from: sc.board.from.id, to: sc.board.to.id };

  it("leads back to the route on whenboat.app from every answer about a pair", async () => {
    const at = new Date(parseInstant(sc.now) + 3 * 3_600_000).toISOString();
    for (const [name, args] of [
      ["when_to_leave", pair],
      ["arrive_by", { ...pair, there_by: at }],
      ["ferry_timetable", pair],
    ] as const) {
      const r = await tool(name, args);
      expect(r.isError, name).toBeUndefined();
      const board = `https://whenboat.app/?from=${pair.from}&to=${pair.to}`;
      expect(r.structuredContent.link).toBe(board);
      expect(r.content[0].text).toContain(board);
      expect(r.content[0].text).toContain(`${board}#live-boats`);
    }
  });
  it("answers about the boat the rider tapped", async () => {
    const all = (await tool("when_to_leave", pair)).structuredContent;
    const other = all.rows.filter((x: Json) => x.kind !== "departed")[1];
    const r = (await tool("when_to_leave", { ...pair, boat: other.id })).structuredContent;
    expect(r.rows.find((x: Json) => x.isAnswer)?.id).toBe(other.id);
  });
  it("plans a day out and back, and refuses going back before getting there", async () => {
    const back = { ...sc.board, from: sc.board.to, to: sc.board.from };
    const both: Source = {
      ...boardSource(sc.board),
      terminals: () =>
        Promise.resolve([
          { ...sc.board.from, destinations: [sc.board.to.id] },
          { ...sc.board.to, destinations: [sc.board.from.id] },
        ]),
      board: (from) => Promise.resolve(from.id === sc.board.from.id ? sc.board : back),
    };
    const t = (h: number) => new Date(parseInstant(sc.now) + h * 3_600_000).toISOString();
    const r = await tool("plan_day_trip", { ...pair, there_by: t(2), back_after: t(4) }, both);
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent.out.arrive.by).toMatch(/^Arrive by /);
    for (const row of r.structuredContent.back.rows)
      expect(Date.parse(row.departsAt)).toBeGreaterThanOrEqual(parseInstant(sc.now) + 4 * 3_600_000);
    expect((await tool("plan_day_trip", { ...pair, there_by: t(4), back_after: t(2) }, both)).isError).toBe(true);
  });
  it("passes on notices for one terminal, and says when they can't be read", async () => {
    const now = parseInstant(sc.now);
    const alert = (id: string, header: string, terminals: string[]) => ({
      source: "whenboat",
      id,
      header,
      description: null,
      url: null,
      effect: "OTHER_EFFECT",
      routes: [],
      terminals,
      activePeriods: [{ start: new Date(now - 60_000).toISOString(), end: new Date(now + 60_000).toISOString() }],
      updatedAt: new Date(now - 60_000).toISOString(),
    });
    const src = boardSource(sc.board, [
      alert("a", "Everywhere.", []),
      alert("b", "Only the far side.", [sc.board.to.id]),
    ]);
    const heads = async (args: object) =>
      (await tool("service_notices", args, src)).structuredContent.notices.map((n: Json) => n.header);
    expect(await heads({})).toEqual(["Everywhere.", "Only the far side."]);
    expect(await heads({ terminal: sc.board.from.id })).toEqual(["Everywhere."]);
    const unread = await tool("service_notices", {}, { ...src, alerts: () => Promise.resolve(null) });
    expect(unread.structuredContent.known).toBe(false);
    expect(unread.content[0].text).toContain("could not be read");
  });
  it("never reads missing parking data as no parking", async () => {
    const r = await tool("terminal_info", { terminal: sc.board.from.id });
    expect(r.structuredContent.parking).toBeNull();
    expect(r.content[0].text).toContain("WhenBoat has nothing listed here");
  });
  it("turns a bad question into a tool error the model can act on", async () => {
    const r = (
      (await call("tools/call", { name: "when_to_leave", arguments: { from: "atlantis", to: sc.board.to.id } })) as Json
    ).result;
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/no terminal matches "atlantis"\. Terminals: /);
    const bad = (
      (await call("tools/call", { name: "when_to_leave", arguments: { from: "a", to: "b", at: "tomorrow" } })) as Json
    ).result;
    expect(bad.isError).toBe(true);
    const named = (
      (await call("tools/call", {
        name: "when_to_leave",
        arguments: { from: "a", to: "b", at: "Dec 21 2026 08:00 (Arizona)" },
      })) as Json
    ).result;
    expect(named.content[0].text).toMatch(/at must be an RFC 3339 instant/);
    // Within the days ahead a question may ask about, so only the date gives it away.
    const now = () => Date.parse("2027-02-26T08:00:00-08:00");
    const params = { name: "when_to_leave", arguments: { ...pair, at: "2027-02-29T08:00:00-08:00" } };
    const leap = (await handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params }, { ...ctx, now })) as Json;
    expect(leap.result.content[0].text).toMatch(/at must be an RFC 3339 instant/);
  });
  it("refuses an argument the tool doesn't take, and names the ones it does", async () => {
    const r = await tool("when_to_leave", { ...pair, minutes: 20 });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/^when_to_leave doesn't take minutes\. It takes from, to, minutes_to_terminal, /);
    const at = new Date(parseInstant(sc.now) + 3 * 3_600_000).toISOString();
    expect((await tool("when_to_leave", { ...pair, there_by: at })).isError).toBe(true);
    expect((await tool("arrive_by", { ...pair, there_by: at, at })).isError).toBe(true);
    // A null is an argument left out.
    expect((await tool("when_to_leave", { ...pair, there_by: null })).isError).toBeUndefined();
  });
  it("refuses a request in a protocol version it doesn't speak, and lists the ones it does", async () => {
    const meta = (v: string) => ({ _meta: { "io.modelcontextprotocol/protocolVersion": v } });
    for (const method of ["tools/list", "server/discover"])
      expect(await call(method, meta("1900-01-01"))).toEqual({
        jsonrpc: "2.0",
        id: 1,
        error: {
          code: -32022,
          message: "Unsupported protocol version",
          data: { supported: [...PROTOCOL_VERSIONS], requested: "1900-01-01" },
        },
      });
    expect(((await call("tools/list", meta("2026-07-28"))) as Json).result.tools).toHaveLength(TOOLS.length);
    expect(((await call("tools/list", { _meta: {} })) as Json).result.tools).toHaveLength(TOOLS.length);
  });
  it("answers each call whole from one source, and says which", async () => {
    const bundled: Source = { ...boardSource(sc.board), kind: "bundled", alerts: () => Promise.resolve(null) };
    const down: Source = { ...boardSource(sc.board), board: () => Promise.reject(new SourceError("down", true)) };
    const seen: string[] = [];
    const ask = withFallback(down, () => bundled);
    const traced = { ask: <T>(f: (s: Source) => Promise<T>) => ask((s) => (seen.push(s.kind), f(s))), now: ctx.now };
    const r = (
      (await handle(
        {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "when_to_leave", arguments: { from: sc.board.from.id, to: sc.board.to.id } },
        },
        traced,
      )) as Json
    ).result;
    expect(seen).toEqual(["live", "bundled"]);
    expect(r.structuredContent.source).toBe("bundled");
    expect(r.content[0].text).toContain("Offline: the timetable bundled with whenboat");
    const t = (
      (await handle(
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "find_terminals", arguments: {} } },
        { ask: only(bundled), now: ctx.now },
      )) as Json
    ).result;
    expect(t.structuredContent.source).toBe("bundled");
    expect(t.content[0].text).toContain("Offline:");
  });
  it("serves the answer card as a self-contained MCP App", async () => {
    const r = ((await call("resources/read", { uri: UI_URI })) as Json).result;
    expect(r.contents[0].mimeType).toBe(UI_MIME);
    expect(r.contents[0].text).toBe(UI_HTML);
    // A host that remembers the card's first address still gets the card.
    const first = ((await call("resources/read", { uri: UI_URI_FIRST })) as Json).result;
    expect(first.contents[0]).toMatchObject({ uri: UI_URI_FIRST, text: UI_HTML });
    // No network, no inline handlers, text only through textContent.
    expect(UI_HTML).not.toMatch(/https?:\/\/(?!whenboat\.app\/|www\.w3\.org\/2000\/svg)/);
    expect(UI_HTML).not.toMatch(/\son[a-z]+=|innerHTML|fetch\(/);
    // The script parses.
    const script = UI_HTML.split("<script>")[1]?.split("</script>")[0] ?? "";
    expect(() => new Function(script)).not.toThrow();
    // Only the host's own frame can draw on it.
    expect(UI_HTML).toContain("if(e.source!==window.parent) return;");
    expect(((await call("resources/read", { uri: "ui://other" })) as Json).error.code).toBe(-32602);
  });
});

describe("answer card", () => {
  const tokens = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
  /** `--name: value` pairs, in order, from every token rule of the shared stylesheet. */
  const palette = (css: string) =>
    [...css.matchAll(/--(bg|panel|ink|ink2|blue|rule):\s*(#[0-9a-fA-F]{6})/g)].map(
      (m) => `${m[1]}=${m[2]!.toLowerCase()}`,
    );
  it("uses the shared color tokens, increased contrast included", () => {
    const card = palette(UI_HTML);
    for (const t of new Set(palette(tokens))) expect(card).toContain(t);
    expect(UI_HTML).toContain("prefers-contrast:more");
  });
});

describe("hosted Worker", () => {
  const env = { API_BASE: "https://api.example" };
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    worker.fetch(
      new Request("https://mcp.example/mcp", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json", ...headers },
      }),
      env,
    );
  it("answers JSON-RPC over POST and accepts notifications", async () => {
    const r = await post({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    expect(((await r.json()) as Json).result.tools).toHaveLength(TOOLS.length);
    expect((await post({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
  });
  it("refuses an unknown protocol version, a GET stream and bad JSON", async () => {
    const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const params = { _meta: { "io.modelcontextprotocol/protocolVersion": "1999-01-01" } };
    // Named in the header, or in the request itself.
    for (const r of [await post(list, { "mcp-protocol-version": "1999-01-01" }), await post({ ...list, params })]) {
      expect(r.status).toBe(400);
      expect(((await r.json()) as Json).error).toMatchObject({
        code: -32022,
        data: { supported: [...PROTOCOL_VERSIONS], requested: "1999-01-01" },
      });
    }
    expect((await worker.fetch(new Request("https://mcp.example/mcp"), env)).status).toBe(405);
    expect(
      (await worker.fetch(new Request("https://mcp.example/mcp", { method: "POST", body: "{" }), env)).status,
    ).toBe(400);
  });
  it("stops reading a body past 64 KiB, Content-Length or not", async () => {
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled++;
        c.enqueue(new Uint8Array(16 * 1024).fill(0x20));
      },
    });
    const req = new Request("https://mcp.example/mcp", {
      method: "POST",
      body: endless,
      duplex: "half",
    } as RequestInit);
    expect((await worker.fetch(req, env)).status).toBe(413);
    expect(pulled).toBeLessThan(10);
    // Bytes, not characters.
    const wide = new Request("https://x/", { method: "POST", body: "é".repeat(40 * 1024) });
    expect(await readCapped(wide, 64 * 1024)).toBeNull();
  });
});

describe("CLI", () => {
  it("parses commands and options", () => {
    const a = parseArgs(["oakland", "sf", "-m", "20", "--margin=3", "--json", "--24h"]);
    expect(a.positional).toEqual(["oakland", "sf"]);
    expect(Object.fromEntries(a.flags)).toEqual({ minutes: "20", margin: "3", json: true, "24h": true });
    expect(() => parseArgs(["--bogus"])).toThrow(UsageError);
    expect(() => parseArgs(["--at"])).toThrow(/needs a value/);
  });
  it("reads a typed time on the ferry's clock, the next one to come", () => {
    const from = Date.parse("2026-12-21T16:00:00-08:00");
    const at = (v: string) => timeFlag(new Map([["by", v]]), "by", from);
    expect(at("18:30")).toBe(Date.parse("2026-12-21T18:30:00-08:00"));
    expect(at("9:00")).toBe(Date.parse("2026-12-22T09:00:00-08:00"));
    expect(at("2026-12-23T08:00-08:00")).toBe(Date.parse("2026-12-23T08:00:00-08:00"));
    expect(() => at("25:00")).toThrow(UsageError);
    // A date alone, or a time with no offset, would be read in some other zone.
    expect(() => at("2027-01-15")).toThrow(/--by must be HH:MM or an instant/);
    expect(() => at("2027-01-15T09:00")).toThrow(UsageError);
    expect(() => at("2027-02-31T08:00:00-08:00")).toThrow(UsageError);
    expect(timeFlag(new Map(), "by", from)).toBeUndefined();
  });
  it("keeps the package version in step", () => {
    const pkg = JSON.parse(readFileSync(new URL("../agent/package.json", import.meta.url), "utf8")) as {
      version: string;
    };
    expect(pkg.version).toBe(VERSION);
  });
});
