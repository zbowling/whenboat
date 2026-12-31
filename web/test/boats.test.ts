import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Boat, type BoatsBody, BOATS_MAX_AGE_MS, BOATS_POLL_MS, createBoats } from "../src/lib/client/boats";
import { rowsFor } from "../src/lib/client/model";
import { parseInstant } from "../src/lib/engine/time";
import type { BoatSuspension } from "../src/lib/engine/types";
import { loadJSON, scenarioPlan } from "./fixtures";

const ARGO: Boat = { serviceDate: "2026-12-07", tripId: "T1720", name: "Argo", people: 400, bikes: 50 };

describe("the likely boats list", () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_000_000_000 }));
  afterEach(() => vi.useRealTimers());

  function setup(answer: () => BoatsBody | null = () => ({ sailings: [ARGO] })) {
    const state = { allowed: true, asked: 0, changed: 0 };
    const boats = createBoats({
      fetch: () => {
        state.asked++;
        return Promise.resolve(answer());
      },
      allowed: () => state.allowed,
      changed: () => state.changed++,
    });
    return { boats, state };
  }
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it("asks once a minute, however often the board is drawn, and says when the names change", async () => {
    const { boats, state } = setup();
    for (let i = 0; i < 5; i++) boats.refresh();
    await settle();
    expect(state).toMatchObject({ asked: 1, changed: 1 });
    expect(boats.of(ARGO)).toEqual(ARGO);
    expect(boats.of({ ...ARGO, serviceDate: "2026-12-08" })).toBeNull();
    boats.refresh();
    await vi.advanceTimersByTimeAsync(BOATS_POLL_MS + 1_000);
    expect(state).toMatchObject({ asked: 2, changed: 1 });
  });

  it("never asks while the timetable is off screen or demo data", async () => {
    const { boats, state } = setup();
    state.allowed = false;
    boats.refresh();
    await vi.advanceTimersByTimeAsync(10 * BOATS_POLL_MS);
    expect(state.asked).toBe(0);
  });

  it("keeps the names through failures, then drops them when they are too old", async () => {
    let up = true;
    const { boats, state } = setup(() => (up ? { sailings: [ARGO] } : null));
    boats.refresh();
    await settle();
    up = false;
    await vi.advanceTimersByTimeAsync(BOATS_MAX_AGE_MS - 1_000);
    expect(boats.of(ARGO)).toEqual(ARGO);
    await vi.advanceTimersByTimeAsync(BOATS_POLL_MS + 2_000);
    expect(boats.of(ARGO)).toBeNull();
    expect(state.changed).toBe(2);
  });

  it("ignores a body it can't read", async () => {
    const { boats } = setup(() => ({ sailings: [{ ...ARGO, name: "" }, null as unknown as Boat] }));
    boats.refresh();
    await settle();
    expect(boats.of(ARGO)).toBeNull();
  });
});

describe("the rows", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
  const sc = loadJSON<any>("scenarios/evening-cancelled-selects-next.json");
  const named = (board: typeof sc.board) =>
    rowsFor(board, parseInstant(sc.now), scenarioPlan(sc), "h12", null, null, "en", () => ARGO);

  it("name no likely boat on a cancelled or suspended sailing", () => {
    const rows = named(sc.board);
    const [runs, cancelled] = ["catchable", "cancelled"].map((kind) => rows.find((r) => r.kind === kind));
    expect(runs?.boat?.name).toBe("Argo");
    expect(cancelled).toBeDefined();
    expect(cancelled?.boat).toBeNull();
    const suspension: BoatSuspension = { state: "suspended", service: "ferry" };
    const suspended = named({
      ...sc.board,
      sailings: sc.board.sailings.map((s: object) => ({ ...s, suspension })),
    });
    expect(suspended.length).toBeGreaterThan(0);
    expect(suspended.every((r) => r.boat === null)).toBe(true);
  });
});
