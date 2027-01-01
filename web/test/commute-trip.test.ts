// trip/cases.json: which trip is on screen (docs/domain/commute-model.md
// sections 1 and 2). Table-driven: every case of every group runs.
import { describe, expect, it } from "vitest";
import { parseInstant } from "../src/lib/engine/time";
import {
  type ChooseTripInput,
  chooseTrip,
  defaultDestination,
  lastDeparture,
  type Look,
  pickStop,
  pickTrip,
  recordLook,
  settlePick,
  setupState,
  TRIP,
  type TripBoard,
  tripAnnouncement,
  tripCaption,
  type TripChoice,
  type TripPick,
} from "../src/lib/engine/trip";
import { type Json, loadJSON } from "./fixtures";

const doc = loadJSON("trip/cases.json");
const inst = (s: string | null) => (s === null ? null : parseInstant(s));
const each = (group: string): [string, Json][] => doc[group].cases.map((c: Json) => [c.id, c]);

const boardsIn = (name: string): TripBoard[] =>
  doc.boards[name].map((b: Json) => ({
    ...b,
    days: b.days.map((d: Json) => ({ ...d, lastDeparture: inst(d.lastDeparture) })),
  }));
const pickIn = (p: Json): TripPick | null =>
  p === null ? null : { ...p, setAt: parseInstant(p.setAt), lastShownAt: parseInstant(p.lastShownAt) };
const inputIn = (i: Json): ChooseTripInput => ({
  ...i,
  catalog: doc.catalogs[i.catalog],
  boards: boardsIn(i.boards),
  now: parseInstant(i.now),
  pick: pickIn(i.pick),
  fix: i.fix ? { ...i.fix, observedAt: parseInstant(i.fix.observedAt) } : null,
});
const choiceIn = (c: Json): TripChoice | null => (c === null ? null : { ...c, nextChange: inst(c.nextChange) });

describe("trip fixtures: the pinned tuning", () => {
  it("matches the engine's constants", () => {
    const constants = { ...doc.constants };
    delete constants.note;
    expect(TRIP).toEqual(constants);
  });
});

describe("trip fixtures: captions", () => {
  it.each(each("captions"))("%s", (_id, c: Json) => {
    expect(tripCaption({ source: c.source, located: c.located })).toEqual(c.expect);
  });
});

describe("trip fixtures: chooseTrip", () => {
  it.each(each("chooseTrip"))("%s", (_id, c: Json) => {
    expect(chooseTrip(inputIn(c.input))).toEqual(choiceIn(c.expect));
  });
});

describe("trip fixtures: settlePick", () => {
  it.each(each("settlePick"))("%s", (_id, c: Json) => {
    expect(settlePick(pickIn(c.pick), c.located, parseInstant(c.now))).toEqual(pickIn(c.expect));
  });
});

describe("trip fixtures: pickTrip", () => {
  it.each(each("pickTrip"))("%s", (_id, c: Json) => {
    expect(pickTrip(inputIn(c.input), c.choice)).toEqual({ pick: pickIn(c.expect.pick), look: c.expect.look });
  });
});

describe("trip fixtures: recordLook", () => {
  it.each(each("recordLook"))("%s", (_id, c: Json) => {
    const look: Look = { ...c.look, boatAt: inst(c.look.boatAt) };
    const before = JSON.stringify(c.memory);
    expect(recordLook(c.memory, look, parseInstant(c.now), c.timeZone)).toEqual(c.expect);
    expect(JSON.stringify(c.memory), "the memory passed in is not changed").toBe(before);
  });
});

describe("trip fixtures: defaultDestination", () => {
  it.each(each("defaultDestination"))("%s", (_id, c: Json) => {
    const got = defaultDestination(
      doc.catalogs[c.catalog],
      boardsIn(c.boards),
      c.terminal,
      parseInstant(c.now),
      c.timeZone,
    );
    expect(got).toBe(c.expect);
  });
});

describe("trip fixtures: pickStop", () => {
  it.each(each("pickStop"))("%s", (_id, c: Json) => {
    const got = pickStop(
      doc.catalogs[c.catalog],
      boardsIn(c.boards),
      c.shown,
      c.stop,
      c.terminal,
      parseInstant(c.now),
      c.timeZone,
    );
    expect(got).toEqual(c.expect);
  });
});

describe("trip fixtures: lastDeparture", () => {
  it.each(each("lastDeparture"))("%s", (_id, c: Json) => {
    expect(lastDeparture(c.board, c.serviceDate)).toEqual({ kind: c.expect.kind, at: inst(c.expect.at) });
  });
});

describe("trip fixtures: tripAnnouncement", () => {
  it.each(each("tripAnnouncement"))("%s", (_id, c: Json) => {
    const next = choiceIn(c.next);
    if (!next) throw new Error("announcement cases have a next trip");
    expect(tripAnnouncement(choiceIn(c.previous), next, doc.catalogs[c.catalog])).toBe(c.expect);
  });
});

describe("trip fixtures: setup", () => {
  it.each(each("setup"))("%s", (_id, c: Json) => {
    const got = setupState({
      useLocation: c.useLocation,
      askedAt: inst(c.askedAt),
      granted: c.granted,
      known: c.known,
    });
    expect(got).toEqual(c.expect);
  });
});

describe("trip fixtures: every case ran", () => {
  it("has the counts the fixtures were written with", () => {
    // `decision` isn't here: it is what the apps' widgets and watch follow, and the web board has neither.
    const groups = [
      "captions",
      "chooseTrip",
      "settlePick",
      "pickTrip",
      "recordLook",
      "defaultDestination",
      "pickStop",
      "lastDeparture",
      "tripAnnouncement",
      "setup",
    ];
    expect(groups.map((g) => doc[g].cases.length)).toEqual([13, 158, 17, 10, 29, 12, 18, 15, 10, 8]);
  });
});
