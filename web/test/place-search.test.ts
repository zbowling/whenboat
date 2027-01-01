// The question about a typed address (docs/domain/address-search.md): what it holds, and what is made of the answer.
import { afterEach, describe, expect, it, vi } from "vitest";
import { findPlaces, foundName, type FoundPlace } from "../src/lib/client/place-search";

const url = "https://api.test/v1/regions/sfbay/search";
const place = {
  kind: "address" as const,
  name: "1355 Market Street",
  detail: "San Francisco",
  lat: 37.777,
  lon: -122.4166,
};
const ask = (answer: () => Promise<Response>, text = "1355 market", signal = new AbortController().signal) => {
  const fetched = vi.fn<typeof fetch>(answer);
  vi.stubGlobal("fetch", fetched);
  return { fetched, found: findPlaces(url, text, signal) };
};
const json =
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe("a found place's name", () => {
  const named = (name: string, kind: FoundPlace["kind"] = "address") => foundName({ ...place, kind, name }, 24);

  it("is as many whole words as fit, and none for another number", () => {
    expect(named("2263 Santa Clara Avenue")).toBe("2263 Santa Clara Avenue");
    expect(named("2020 Martin Luther King Jr Way")).toBe("2020 Martin Luther King");
    expect(named("a".repeat(30))).toBe("a".repeat(24));
    // A character of two units stays whole.
    expect(named("界".repeat(23) + "𠮷崎")).toBe("界".repeat(23) + "𠮷");
    expect(named("1323 Market Street", "near")).toBe("");
  });
});

describe("asking for an address", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the text in the body, with nothing else", async () => {
    const { fetched, found } = ask(json({ results: [place], attribution: "© them" }));
    expect(await found).toEqual({ places: [place], attribution: "© them" });
    const [to, init] = fetched.mock.calls[0]!;
    expect(to).toBe(url);
    expect(init).toMatchObject({
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
    expect(JSON.parse(init!.body as string)).toEqual({ text: "1355 market" });
  });

  it("cuts a long text to what the service reads", async () => {
    const { fetched, found } = ask(json({ results: [] }), "a".repeat(500));
    await found;
    expect((JSON.parse(fetched.mock.calls[0]![1]!.body as string) as { text: string }).text).toHaveLength(120);
    const wide = ask(json({ results: [] }), "a".repeat(119) + "𠮷崎");
    await wide.found;
    expect(JSON.parse(wide.fetched.mock.calls[0]![1]!.body as string)).toEqual({ text: "a".repeat(119) + "𠮷" });
  });

  it("leaves out what it can't read", async () => {
    const odd = [null, 5, { ...place, kind: "planet" }, { ...place, lat: "37" }, { ...place, lon: 900 }, { ...place, name: "" }]; // prettier-ignore
    expect(await ask(json({ results: [...odd, place] })).found).toEqual({ places: [place], attribution: "" });
  });

  it("tells no search here from not now", async () => {
    expect(await ask(json({}, 404)).found).toBe("none");
    for (const status of [400, 429, 503]) expect(await ask(json({}, status)).found, String(status)).toBe("down");
    expect(await ask(json({})).found).toBe("down");
    expect(await ask(() => Promise.reject(new TypeError("offline"))).found).toBe("down");
  });
});
