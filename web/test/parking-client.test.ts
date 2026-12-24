import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createParking,
  isParkingDoc,
  PARKING_LIVE_MS,
  PARKING_RULES_MS,
  reachesLotAt,
} from "../src/lib/client/parking";
import type { ParkingDoc } from "../src/lib/engine/parking";
import cases from "../../service/fixtures/parking/cases.json";

const docs = cases.text.cases.map((c) => c.doc as unknown as ParkingDoc);
const rules = docs.find((d) => d.live.status === "off")!;
const live = docs.find((d) => d.live.status === "live")!;

const usualDoc = (over: object) => {
  const d = docs.find((x) => x.usual?.profiles.length)!;
  return { ...d, usual: { ...d.usual!, profiles: [{ ...d.usual!.profiles[0]!, ...over }] } };
};

describe("asking for /parking", () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_000_000_000 }));
  afterEach(() => vi.useRealTimers());

  function setup(answer: () => ParkingDoc | "confirmed" | "gone" | null) {
    const state = {
      allowed: true,
      asked: 0,
      got: [] as unknown[],
      saved: null as { body: ParkingDoc; savedAt: number } | null,
    };
    const parking = createParking({
      fetch: () => {
        state.asked++;
        return Promise.resolve(answer());
      },
      allowed: () => state.allowed,
      saved: () => state.saved,
      changed: (a) => {
        state.got.push(a);
        if (a === "gone") state.saved = null;
        else if (a !== "confirmed") state.saved = { body: a, savedAt: Date.now() };
        else if (state.saved) state.saved.savedAt = Date.now();
      },
    });
    return { parking, state };
  }
  const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it("rules are asked for every six hours, however often the board is drawn", async () => {
    const { parking, state } = setup(() => rules);
    for (let i = 0; i < 5; i++) parking.refresh();
    await run(PARKING_RULES_MS - 1);
    expect(state.asked).toBe(1);
    await run(1);
    expect(state.asked).toBe(2);
  });

  it("a source of live counts is asked every two minutes", async () => {
    const { parking, state } = setup(() => live);
    parking.refresh();
    await run(PARKING_LIVE_MS);
    expect(state.asked).toBe(2);
  });

  it("a saved copy that is still new enough asks for nothing", async () => {
    const { parking, state } = setup(() => rules);
    state.saved = { body: rules, savedAt: Date.now() - PARKING_RULES_MS + 1_000 };
    parking.refresh();
    await run(999);
    expect(state.asked).toBe(0);
    await run(1);
    expect(state.asked).toBe(1);
  });

  it("a failed or refused request waits five minutes and keeps the saved copy", async () => {
    let answer: "gone" | null = null;
    const { parking, state } = setup(() => answer);
    state.saved = { body: rules, savedAt: 0 };
    parking.refresh();
    await run(5 * 60_000 - 1);
    expect(state).toMatchObject({ asked: 1, got: [] });
    expect(state.saved).not.toBeNull();
    answer = "gone";
    await run(1);
    expect(state).toMatchObject({ asked: 2, got: ["gone"], saved: null });
  });

  it("asks nothing while the board is off screen or the service has no parking", async () => {
    const { parking, state } = setup(() => rules);
    state.allowed = false;
    parking.refresh();
    await run(PARKING_RULES_MS);
    expect(state.asked).toBe(0);
    state.allowed = true;
    parking.refresh();
    parking.stop();
    await run(PARKING_RULES_MS * 2);
    // The one in flight ends, and its answer schedules the next.
    expect(state.asked).toBeLessThanOrEqual(3);
  });
});

describe("a /parking body", () => {
  it("every document in the shared cases is accepted", () => {
    for (const d of docs) expect(isParkingDoc(d)).toBe(true);
  });
  it.each([
    ["no lots", { ...rules, lots: undefined }],
    [
      "half a text to pay",
      { ...rules, lots: [{ ...rules.lots[0], pay: { machine: true, app: null, text: { word: "PAY" } } }] },
    ],
    ["no spaces", { ...rules, lots: [{ ...rules.lots[0], spaces: null }] }],
    ["a rule with no hours", { ...rules, lots: [{ ...rules.lots[0], rules: [{ from: "2026-12-01", until: null }] }] }],
    [
      "a script for a source",
      { ...rules, lots: [{ ...rules.lots[0], source: { ...rules.lots[0]!.source, url: "javascript:1" } }] },
    ],
    [
      "a reading with no time",
      { ...live, live: { ...live.live, readings: [{ ...live.live.readings[0], liveUntil: "soon" }] } },
    ],
    ...(
      [
        ["a step under 5 minutes", { stepMinutes: 4 }],
        ["a step that isn't whole", { stepMinutes: 7.5 }],
        ["a step over an hour", { stepMinutes: 61 }],
        ["a level over 100", { levels: [70, 101] }],
        ["a level that isn't whole", { levels: [70, 80.5] }],
        ["levels past midnight", { start: "23:30", stepMinutes: 30, levels: [70, 80] }],
      ] as const
    ).map(([name, over]) => [name, usualDoc(over)] as [string, unknown]),
    ["an error", { error: { code: "unavailable" } }],
  ])("refuses %s", (_, body) => {
    expect(isParkingDoc(body)).toBe(false);
  });
});

it("a rider reaches the lot before the boat by the margin and the walk, and never in the past", () => {
  const at = (hm: string) => Date.parse(`2026-12-08T${hm}:00-08:00`);
  expect(reachesLotAt(at("08:00"), 5, 3, at("07:00"))).toBe(at("07:52"));
  expect(reachesLotAt(at("08:00"), 5, 3, at("07:55"))).toBe(at("07:55"));
});
