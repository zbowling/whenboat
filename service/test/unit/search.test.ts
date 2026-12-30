// Address search (docs/domain/address-search.md): the words, the rows made of
// map features and lists, what the search finds in an index built from them,
// and the API's `/search` over that index.
import { describe, expect, it } from "vitest";
import { handle, type ApiDeps } from "../../src/api/app.ts";
import { buildIndex, directoryKey, readEntry, type Row } from "../../src/lib/search/index-format.ts";
import { readQuestion, search, type Index } from "../../src/lib/search/search.ts";
import { couldBe, oneSlip, words } from "../../src/lib/search/words.ts";
import { MemoryStore } from "../../src/lib/store/memory.ts";
import { Cities, Rows, titled, type Feature } from "../../tools/lib/search-rows.ts";
import { assertMatches, assertRequest, documentedStatuses } from "./contract.ts";

const square = (s: number, w: number, n: number, e: number): [number, number][] => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
  [w, s],
];
const city = (name: string, ring: [number, number][]): Feature => ({
  properties: { name, admin_level: "8", boundary: "administrative" },
  geometry: { type: "Polygon", coordinates: [ring] },
});
const point = (lat: number, lon: number, properties: Record<string, string>): Feature => ({
  properties,
  geometry: { type: "Point", coordinates: [lon, lat] },
});
const road = (lat: number, lon: number, name: string): Feature => ({
  properties: { name, highway: "residential" },
  geometry: {
    type: "LineString",
    coordinates: [
      [lon - 0.001, lat],
      [lon, lat],
      [lon + 0.001, lat],
    ],
  },
});

function sampleRows(): Row[] {
  const cities = new Cities();
  cities.add(city("Alameda", square(37.74, -122.3, 37.78, -122.22)));
  cities.add(city("Oakland", square(37.78, -122.3, 37.88, -122.2)));
  cities.add({ ...city("A county", square(37, -123, 39, -121)), properties: { name: "A county", admin_level: "6" } });
  const rows = new Rows(cities, { south: 37.2, west: -122.75, north: 38.5, east: -121.6 }, [
    { lat: 37.7955, lon: -122.3935 },
  ]);
  const features: Feature[] = [
    road(37.7665, -122.2432, "Santa Clara Avenue"),
    point(37.7665, -122.2432, {
      "addr:housenumber": "2263",
      "addr:street": "Santa Clara Avenue",
      name: "City Hall",
      amenity: "townhall",
    }),
    road(37.7756, -122.4163, "Market Street"),
    road(37.81, -122.27, "Market Street"),
    road(37.79, -122.23, "West Court"),
    road(37.79, -122.24, "Steiner Street"),
    road(37.8, -122.25, "First Street"),
    point(37.805, -122.273, { name: "Lake Merritt", railway: "station" }),
    {
      properties: { name: "Lake Merritt", natural: "water", wikidata: "Q1" },
      geometry: { type: "Polygon", coordinates: [square(37.8, -122.264, 37.81, -122.25)] },
    },
    point(37.8, -122.27, { name: "Bus stop", highway: "bus_stop", amenity: "x" }),
    {
      properties: {
        name: "San Francisco International Airport",
        aeroway: "aerodrome",
        iata: "SFO",
        short_name: "San Francisco Airport",
        wikidata: "Q2",
      },
      geometry: { type: "Polygon", coordinates: [square(37.605, -122.4, 37.63, -122.355)] },
    },
    point(37.617, -122.384, { aeroway: "terminal", name: "Terminal 1" }),
  ];
  for (const f of features) rows.feature(f);
  const listed = (number: string, street: string, c: string, lat: number, lon: number) => {
    rows.address({ number, street, city: c, lat, lon });
  };
  listed("2263", "SANTA CLARA AV", "ALAMEDA", 37.7, -122.24); // the map's point wins
  listed("2301", "SANTA CLARA AVE", "ALAMEDA", 37.7667, -122.2425);
  listed("1355", "MARKET ST", "SAN FRANCISCO", 37.7767, -122.4169);
  listed("1355", "MARKET ST", "SAN FRANCISCO", 37.7767, -122.4169);
  listed("1355", "MARKET ST UNIT 4", "OAKLAND", 37.8101, -122.2701);
  listed("10", "STEINER ST", "OAKLAND", 37.79, -122.24);
  listed("3636", "WEST CT", "OAKLAND", 37.79, -122.23);
  listed("9", "FAR AWAY RD", "RENO", 39.5, -119.8); // outside the box
  listed("LOT", "MARKET ST", "OAKLAND", 37.81, -122.27); // no number
  const place = (name: string, lat: number, lon: number, address: string | null = null) => {
    rows.place({ name, address, confidence: 0.9, lat, lon });
  };
  place("Lake Merritt", 37.86, -122.21, "9 Wrong St"); // the lake is known, and this isn't it
  place("Sea Star Café", 37.77, -122.25, "10 Park St");
  place("1 Ferry Building", 37.7955, -122.3937);
  return rows.rows();
}

const ROWS = sampleRows();

function indexOf(rows: Row[]): { index: Index; file: Uint8Array; reads: () => number } {
  const { chunks, parts, bytes } = buildIndex(rows);
  const file = new Uint8Array(Buffer.concat(chunks));
  expect(file.length).toBe(bytes);
  let reads = 0;
  const read = ([offset, length]: readonly [number, number]) => {
    reads++;
    return Promise.resolve(Buffer.from(file.subarray(offset, offset + length)).toString());
  };
  return { index: { parts, read }, file, reads: () => reads };
}
const { index, file } = indexOf(ROWS);
const names = async (text: string) => (await search(index, text)).map((f) => `${f.kind}: ${f.name}, ${f.detail}`);
const first = async (text: string) => (await names(text))[0];

describe("the words", () => {
  it("are the same however a street is written", () => {
    for (const text of ["Santa Clara Avenue", "SANTA CLARA AV", "santa clara ave."])
      expect(words(text), text).toEqual(["santa", "clara", "ave"]);
    expect(words("O’Brien Café")).toEqual(["obrien", "cafe"]);
    expect(words("First Street")).toEqual(["1st", "st"]);
    expect(words("North Point Street")).toEqual(["n", "point", "st"]);
  });

  it("keep a direction or a suffix that is the street's own name", () => {
    expect(words("West Court")).toEqual(["west", "ct"]);
    expect(words("Terrace Ave")).toEqual(["terrace", "ave"]);
    expect(words("E Street")).toEqual(["e", "st"]);
  });

  it("know a word on its way, and one slip", () => {
    expect(couldBe("stre", "st")).toBe(true);
    expect(couldBe("sta", "st")).toBe(false);
    for (const [a, b] of [
      ["market", "marekt"],
      ["market", "maket"],
      ["market", "markett"],
      ["market", "narket"],
    ] as const)
      // prettier-ignore
      expect(oneSlip(a, b), b).toBe(true);
    expect(oneSlip("market", "marble")).toBe(false);
  });
});

describe("a question", () => {
  it("is a number and the words of a name, without a unit, a ZIP code or the state", () => {
    const words = ["market", "st", "san", "francisco"];
    for (const text of [
      "1355 Market St, San Francisco",
      "1355 Market St #400, San Francisco, CA 94103",
      "1355 Market St Suite 400, San Francisco, California",
      "1355 Market St ste400, San Francisco, CA 94103, USA",
      "1355 Market St, 4th floor, San Francisco",
    ])
      expect(readQuestion(text), text).toMatchObject({ number: "1355", words });
    expect(readQuestion("10b Main ")).toEqual({ number: "10B", words: ["main"], open: false });
  });

  it("doesn't take a street for a unit", () => {
    expect(readQuestion("340 Steiner St").words).toEqual(["steiner", "st"]);
    expect(readQuestion("365 Florence Ave").words).toEqual(["florence", "ave"]);
  });

  it("starts with a number only when a name follows it", () => {
    expect(readQuestion("1355")).toMatchObject({ number: null, words: ["1355"] });
    expect(readQuestion("4th st")).toMatchObject({ number: null, words: ["4th", "st"] });
  });
});

describe("the rows", () => {
  const street = (name: string, c: string) => ROWS.find((r) => r.kind === "s" && r.name === name && r.city === c);

  it("join a street's houses from the map and the lists under the map's name", () => {
    expect(street("Santa Clara Avenue", "Alameda")?.numbers).toEqual([
      ["2263", 3776650, -12224320],
      ["2301", 3776670, -12224250],
    ]);
    expect(ROWS.filter((r) => r.name.startsWith("Santa Clara"))).toHaveLength(1);
  });

  it("keep one street per city, and drop units, rows with no number and addresses outside the box", () => {
    expect(street("Market Street", "San Francisco")?.numbers).toHaveLength(1);
    expect(street("Market Street", "Oakland")?.numbers).toEqual([["1355", 3781010, -12227010]]);
    expect(ROWS.some((r) => r.name.includes("Far"))).toBe(false);
  });

  it("hold a place once, tell a station from what it is named after, and put an airport at its terminals", () => {
    expect(ROWS.filter((r) => r.name.startsWith("Lake Merritt")).map((r) => r.name)).toEqual([
      "Lake Merritt station",
      "Lake Merritt",
    ]);
    expect(ROWS.find((r) => r.also.includes("SFO"))).toMatchObject({ lat: 3761700, lon: -12238400 });
    expect(ROWS.some((r) => r.name === "Bus stop")).toBe(false);
  });

  it("write a list's capitals as a name", () => {
    expect(titled("MARTIN LUTHER KING  JR WAY")).toBe("Martin Luther King Jr Way");
    expect(titled("12TH ST")).toBe("12th St");
  });
});

describe("the index", () => {
  it("cuts a crowded part to its best names, and holds the rest under longer ones", async () => {
    const many = Array.from({ length: 1500 }, (_, i): Row => {
      const name = `San ${String.fromCharCode(97 + (i % 26), 97 + (Math.floor(i / 26) % 26), 97 + Math.floor(i / 676))}`;
      return { kind: "p", name, city: "", lat: 0, lon: 0, weight: i, address: "", also: "", numbers: [] };
    });
    const { index: crowded, file: bytes, reads } = indexOf(many);
    const { s, "=san": whole } = crowded.parts;
    expect(s?.[2]).toBe(-1500);
    expect(whole?.[2]).toBe(1500);
    const [best = ""] = Buffer.from(bytes).toString("utf8", s?.[0]).split("\n");
    expect(readEntry(best)).toMatchObject({ weight: 1499, houses: null });
    // The least known of them all is still found by its whole name.
    expect((await search(crowded, "san aaa"))[0]?.name).toBe("San aaa");
    expect(reads()).toBeLessThanOrEqual(3);
  });
});

describe("the search", () => {
  it("finds a house however the address is written", async () => {
    const want = { kind: "address", name: "2263 Santa Clara Avenue", detail: "Alameda", lat: 37.7665, lon: -122.2432 };
    for (const text of [
      "2263 Santa Clara Ave, Alameda, CA 94501",
      "2263 santa clara",
      "2263 sant",
      "2263 snata clara av",
    ])
      expect((await search(index, text))[0], text).toEqual(want);
  });

  it("gives the city that was typed", async () => {
    expect(await first("1355 market st oakland")).toBe("address: 1355 Market Street, Oakland");
    expect(await first("1355 market st san fr")).toBe("address: 1355 Market Street, San Francisco");
    expect(await names("1355 market")).toHaveLength(2);
  });

  it("gives the nearest number, and says so, or else the street", async () => {
    expect(await first("2299 santa clara ave")).toBe("near: 2301 Santa Clara Avenue, Alameda");
    // Another letter after the number is another house.
    expect(await first("2263b santa clara ave")).toBe("near: 2263 Santa Clara Avenue, Alameda");
    expect(await first("9000 santa clara ave")).toBe("street: Santa Clara Avenue, Alameda");
    expect(await first("20 first st oakland")).toBe("street: First Street, Oakland");
  });

  it("finds streets that look like something else", async () => {
    expect(await first("10 steiner st")).toBe("address: 10 Steiner Street, Oakland");
    expect(await first("3636 west ct oakland")).toBe("address: 3636 West Court, Oakland");
    expect(await first("1st st")).toBe("street: First Street, Oakland");
  });

  it("finds places by any of their names, and by a name with a number", async () => {
    expect(await first("sfo")).toBe("place: San Francisco International Airport, ");
    expect(await first("san francisco airp")).toBe("place: San Francisco International Airport, ");
    expect(await first("sea star cafe")).toBe("place: Sea Star Café, 10 Park St, Alameda");
    expect(await first("1 ferry building")).toBe("place: 1 Ferry Building, San Francisco");
    expect(await names("lake merritt")).toEqual([
      "place: Lake Merritt station, Oakland",
      "place: Lake Merritt, Oakland",
    ]);
  });

  it("ignores what it can't place after the name", async () => {
    expect(await first("2263 santa clara ave springfield")).toBe("address: 2263 Santa Clara Avenue, Alameda");
  });

  it("has nothing for one letter, or for a name it doesn't hold", async () => {
    for (const text of ["m", " ", "...", "10 m", "zzyzx", "5 zzyzx road"]) expect(await names(text), text).toEqual([]);
  });
});

const SEARCH = "/v1/regions/sfbay/search";
const TEMPLATE = "/v1/regions/{region}/search";

async function api(over: Partial<ApiDeps> = {}, format = 1) {
  const store = new MemoryStore();
  const { parts } = index;
  const directory = { format, file: "search/a.bin", bytes: file.length, mapDate: "", addressRelease: "", parts };
  await store.put("search/a.bin", file);
  await store.put(directoryKey("sfbay"), JSON.stringify(directory));
  const logged: string[] = [];
  const deps: ApiDeps = {
    store,
    cache: {
      match: () => Promise.reject(new Error("the cache was asked")),
      put: () => Promise.reject(new Error("the cache was written")),
    },
    telemetry: null,
    env: { ENVIRONMENT: "development", REGIONS: "sfbay" },
    now: () => 0,
    waitUntil: () => undefined,
    geo: null,
    log: (m) => void logged.push(m),
    ...over,
  };
  const ask = async (body: unknown, init: RequestInit = {}, path = SEARCH) => {
    const request = new Request(`https://api.test${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
      ...init,
    });
    const res = await handle(request, deps);
    const text = await res.text();
    return { res, status: res.status, text, body: text ? (JSON.parse(text) as unknown) : null };
  };
  return { ask, store, logged };
}

describe("/search", () => {
  it("answers the contract's body, for the client alone to keep", async () => {
    const { ask, logged } = await api();
    assertRequest(TEMPLATE, { text: "2263 santa" });
    const r = await ask({ text: "2263 santa" });
    expect(r.status).toBe(200);
    assertMatches(TEMPLATE, "post", 200, r.body);
    expect(r.body).toMatchObject({
      region: "sfbay",
      results: [{ kind: "address", name: "2263 Santa Clara Avenue" }],
      attribution: "© OpenStreetMap contributors, Overture Maps Foundation",
    });
    expect(r.res.headers.get("Cache-Control")).toBe("no-store");
    expect(r.res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(r.res.headers.get("ETag")).toBeNull();
    expect(logged).toEqual([]);
    const none = await ask({ text: "zzyzx" });
    assertMatches(TEMPLATE, "post", 200, none.body);
    expect(none.body).toMatchObject({ results: [] });
  });

  it("refuses anything else, and never repeats it", async () => {
    const { ask, logged } = await api();
    const secret = "2263 santa";
    for (const body of [
      "",
      `{"text":"${secret}`,
      [secret],
      {},
      { text: 5 },
      { text: "" },
      { text: secret, [secret]: 1 },
      { text: secret.repeat(13) },
    ]) {
      const r = await ask(body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      assertMatches(TEMPLATE, "post", 400, r.body);
      expect(r.text).not.toContain("santa");
    }
    expect((await ask({ text: secret }, { headers: { "Content-Type": "text/plain" } })).status).toBe(400);
    expect((await ask({ text: secret.repeat(200) })).status).toBe(413);
    expect((await ask({ text: secret }, {}, `${SEARCH}?q=1`)).status).toBe(400);
    const get = await ask(undefined, { method: "GET", body: null });
    expect([get.status, get.res.headers.get("Allow")]).toEqual([405, "POST, OPTIONS"]);
    expect(logged).toEqual([]);
  });

  it("takes the longest text in any script", async () => {
    const { ask } = await api();
    expect((await ask({ text: "\u6e2f".repeat(120) })).status).toBe(200);
    // Two code units each, and twelve bytes once escaped.
    const rare = "\ud842\udfb7";
    const escaped = `{"text":"${"\\ud842\\udfb7".repeat(120)}"}`;
    expect((await ask(undefined, { body: escaped })).status).toBe(200);
    expect((await ask({ text: rare.repeat(121) })).status).toBe(400);
  });

  it("answers 404 where there is no index, or one it can't read", async () => {
    for (const { ask } of [await api({ store: new MemoryStore() }), await api({}, 2)]) {
      const r = await ask({ text: "market" });
      expect(r.status).toBe(404);
      assertMatches(TEMPLATE, "post", 404, r.body);
    }
    const { ask } = await api();
    expect((await ask({ text: "market" }, {}, "/v1/regions/atlantis/search")).status).toBe(404);
  });

  it("answers 503 when the index file is gone, with nothing of the text in the log", async () => {
    const { ask, store, logged } = await api();
    await store.delete(["search/a.bin"]);
    const r = await ask({ text: "market" });
    expect(r.status).toBe(503);
    expect(r.text + logged.join()).not.toContain("market");
  });

  it("counts against the client's allowance", async () => {
    const { ask } = await api({ admit: () => Promise.resolve(false) });
    const r = await ask({ text: "market" });
    expect([r.status, r.res.headers.get("Retry-After")]).toEqual([429, "60"]);
    expect(documentedStatuses(TEMPLATE, "post").sort()).toEqual(["200", "400", "404", "413", "429", "503"]);
  });

  it("keeps the directory for ten minutes, then takes a newer one", async () => {
    let now = 0;
    const { ask, store } = await api({ now: () => now, searchMemory: new Map() });
    const market = { text: "1355 market" };
    expect((await ask(market)).status).toBe(200);
    await store.put(directoryKey("sfbay"), JSON.stringify({ format: 1, file: "search/b.bin", parts: {} }));
    now = 10 * 60_000 - 1;
    expect((await ask(market)).body).toMatchObject({ results: [{ kind: "address" }, { kind: "address" }] });
    now = 10 * 60_000;
    expect((await ask(market)).body).toMatchObject({ results: [] });
  });
});
