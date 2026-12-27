// boat-share/cases.json: what a rider shares from Live boats (docs/flows/share-a-boat.md).
import { describe, expect, it } from "vitest";
import { bestStand, boatShot } from "../src/lib/client/share-shot";
import { boatSlug, parseBoatLink, shareCard, sharedTrip, shareMessage } from "../src/lib/engine/boat-share";
import { loadJSON } from "./fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
const doc = loadJSON("boat-share/cases.json");

describe("sharing a boat", () => {
  for (const c of doc.slugs as Json[])
    it(`slug ${c.name}`, () => {
      expect(boatSlug(c.name)).toBe(c.expect);
    });
  for (const c of doc.cards as Json[])
    it(`card ${c.id}`, () => {
      const card = shareCard(c.boat, c.kind, c.timeZone, c.clock, c.origin, c.lang);
      expect(card).toEqual(c.expect);
      expect(parseBoatLink(card.url, doc.origins)?.boat).toBe(boatSlug(c.boat.name));
    });
  for (const c of doc.messages as Json[])
    it(`message ${c.id}`, () => {
      expect(shareMessage(c.caption, c.url)).toBe(c.expect);
    });
  for (const c of doc.links as Json[])
    it(`link ${c.url}`, () => {
      expect(parseBoatLink(c.url, doc.origins)).toEqual(c.expect);
    });
  for (const c of doc.trips as Json[])
    it(`trip ${c.id}`, () => {
      expect(sharedTrip(c.due, c.place, Date.parse(c.now), c.timeZone, c.clock)).toBe(c.expect);
    });
});

describe("the camera for a shared card", () => {
  const { stands } = boatShot({ lat: 37.8066, lon: -122.3874, heading: 155, shore: 0.03, fit: 0.002 });
  const clear = { hidden: 0, covered: 0 };

  it("stands low, facing the skyline, when nothing is in the way", () => {
    const best = bestStand(stands, () => clear);
    expect(best.tilt).toBe(19);
    expect(best.cost).toBe(Math.min(...stands.map((s) => s.cost)));
  });
  it("moves when a dock hides the boat or lies under the words", () => {
    const first = bestStand(stands, () => clear);
    for (const bad of [
      { hidden: 1, covered: 0 },
      { hidden: 0, covered: 1 },
    ])
      expect(bestStand(stands, (s) => (s.look === first.look ? bad : clear)).look).not.toBe(first.look);
  });
  it("still finds a place when every one is poor", () => {
    expect(stands).toContain(bestStand(stands, () => ({ hidden: 1, covered: 1 })));
  });
});
