// When `/busy` is asked for, and which copies are used (docs/flows/how-full.md).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUSY_POLL_MS, createBusy, isBusyDoc } from "../src/lib/client/busy";
import type { BusyDoc } from "../src/lib/engine/busy";
import cases from "../../service/fixtures/busy/cases.json";

const doc = cases.cases[0]!.doc as unknown as BusyDoc;
interface Copy {
  body: BusyDoc;
  etag: string | null;
  savedAt: number;
}

describe("isBusyDoc", () => {
  it("takes a document the engine can read", () => {
    expect(isBusyDoc(doc)).toBe(true);
  });
  it("refuses a time zone the browser doesn't know", () => {
    expect(isBusyDoc({ ...doc, timeZone: "invalid" })).toBe(false);
    expect(isBusyDoc({ ...doc, timeZone: null })).toBe(false);
  });
});

describe("asking for /busy", () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_000_000_000 }));
  afterEach(() => vi.useRealTimers());

  function setup(
    saved: Copy | null,
    answer: () => { body: BusyDoc; etag: string | null } | "confirmed" | "gone" | null,
  ) {
    const state = { saved, etags: [] as (string | null)[], changed: 0 };
    const busy = createBusy({
      fetch: (etag) => {
        state.etags.push(etag);
        return Promise.resolve(answer());
      },
      allowed: () => true,
      store: {
        get: () => state.saved,
        set: (body, etag, savedAt) => (state.saved = { body, etag, savedAt }),
        drop: () => (state.saved = null),
      },
      changed: () => state.changed++,
    });
    return { state, busy };
  }

  it("asks again after six hours, or five minutes after a failure", async () => {
    let answer: { body: BusyDoc; etag: string } | null = null;
    const { state, busy } = setup(null, () => answer);
    busy.refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.etags).toEqual([null]);
    answer = { body: doc, etag: "a" };
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(state.etags).toEqual([null, null]);
    expect(busy.doc()).toBe(doc);
    await vi.advanceTimersByTimeAsync(BUSY_POLL_MS);
    expect(state.etags).toEqual([null, null, "a"]);
    busy.stop();
  });

  it("asks about the copy it shows when another tab has stored a newer one", async () => {
    const { state, busy } = setup({ body: doc, etag: "a", savedAt: 0 }, () => "confirmed");
    state.saved = { body: { ...doc, source: "newer" }, etag: "b", savedAt: 0 };
    busy.refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.etags).toEqual(["a"]);
    expect(busy.doc()).toBe(doc);
    expect(state.saved).toEqual({ body: doc, etag: "a", savedAt: Date.now() });
    busy.stop();
  });

  it("drops the copy where the service no longer has it", async () => {
    const { state, busy } = setup({ body: doc, etag: "a", savedAt: 0 }, () => "gone");
    busy.refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(busy.doc()).toBeNull();
    expect(state).toMatchObject({ saved: null, changed: 1 });
    busy.stop();
  });
});
