// The question about a pin (docs/domain/travel-router.md): what it holds, and when it isn't asked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRouter } from "../src/lib/client/router";

const url = "https://api.test/v1/regions/sfbay/travel";
const home = { latE6: 37_789_612, lonE6: -122_396_431, terminal: "sf-ferry-building", leg: "to" } as const;
const path = { quickest: { seconds: 60, meters: 80 }, slowest: { seconds: 90, meters: 120 } };
const body = { apiVersion: 1, terminal: "sf-ferry-building", walk: path, bike: null, drive: path };
const routes = { walk: path, bike: null, drive: path };

describe("asking the router", () => {
  const fetched = vi.fn<typeof fetch>();
  let now = 0;
  const router = () => createRouter({ url, now: () => now });
  const says = (status: number, headers: Record<string, string> = {}) => {
    fetched.mockImplementation(() => Promise.resolve(Response.json(body, { status, headers })));
  };
  beforeEach(() => {
    now = 0;
    vi.stubGlobal("fetch", fetched);
    vi.stubGlobal("navigator", { onLine: true });
    says(200);
  });
  afterEach(() => {
    fetched.mockReset();
    vi.unstubAllGlobals();
  });

  it("sends the rounded point, the terminal and the direction, never in the address", async () => {
    expect(await router().ask(home)).toEqual(routes);
    const [to, init] = fetched.mock.calls[0]!;
    expect(to).toBe(url);
    expect(init).toMatchObject({ method: "POST", credentials: "omit", referrerPolicy: "no-referrer" });
    expect(JSON.parse(init!.body as string)).toEqual({
      terminal: "sf-ferry-building",
      direction: "to",
      point: "37.7895,-122.3965",
    });
  });

  it("asks from the terminal after the ferry", async () => {
    await router().ask({ ...home, leg: "after" });
    expect(JSON.parse(fetched.mock.calls[0]![1]!.body as string)).toMatchObject({ direction: "from" });
  });

  it("is one request while the answer is on its way", async () => {
    const r = router();
    expect(await Promise.all([r.ask(home), r.ask(home)])).toEqual([routes, routes]);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("asks one question at a time, and drops the next when the service wants quiet", async () => {
    says(503, { "retry-after": "300" });
    const r = router();
    expect(await Promise.all([r.ask(home), r.ask({ ...home, leg: "after" })])).toEqual([null, null]);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("never sends a question the rider takes back while it waits its turn", async () => {
    const r = router();
    let still = true;
    const first = r.ask(home);
    const next = r.ask({ ...home, leg: "after" }, () => still);
    still = false;
    expect(await Promise.all([first, next])).toEqual([routes, null]);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(await r.ask({ ...home, leg: "after" })).toEqual(routes);
  });

  it.each([
    [429, "60", 60],
    [503, "7200", 7200],
    [503, "9999999", 86_400],
    [500, "", 60],
  ])("waits after a %i with Retry-After %s", async (status, after, seconds) => {
    says(status, after ? { "retry-after": after } : {});
    const r = router();
    expect(await r.ask(home)).toBeNull();
    now = seconds * 1000 - 1;
    await r.ask({ ...home, leg: "after" });
    expect(fetched).toHaveBeenCalledTimes(1);
    says(200);
    now += 1;
    expect(await r.ask(home)).toEqual(routes);
  });

  it("waits a minute after no connection or an answer it can't read", async () => {
    for (const fail of [() => Promise.reject(new TypeError("offline")), () => Promise.resolve(Response.json({}))]) {
      fetched.mockReset().mockImplementation(fail);
      const r = router();
      expect(await r.ask(home)).toBeNull();
      expect(await r.ask(home)).toBeNull();
      expect(fetched).toHaveBeenCalledTimes(1);
    }
  });

  it("never asks again about a place it doesn't cover, and still asks about others", async () => {
    says(404);
    const r = router();
    await r.ask(home);
    await r.ask(home);
    expect(fetched).toHaveBeenCalledTimes(1);
    says(200);
    expect(await r.ask({ ...home, leg: "after" })).toEqual(routes);
  });

  it("doesn't ask offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(await router().ask(home)).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  });
});
