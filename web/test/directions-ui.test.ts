// The board's directions link (docs/design/directions.md, "Web board"): the
// markup's href, target, rel, label and hint for each way of getting there
// and each browser, worked out by hand from the spec's tables (the engine
// functions underneath are pinned by test/directions.test.ts). The drawn
// link itself is checked in e2e/directions.spec.ts.
import { describe, expect, it } from "vitest";
import {
  automaticDirectionsApp,
  DIRECTIONS_REL,
  directionsLayers,
  directionsTarget,
} from "../src/lib/client/directions-ui";
import { defaultPrefs, loadPrefs, migratePrefs, PREFS_KEY, resetPrefs, savePrefs } from "../src/lib/client/prefs";
import { MemoryKV } from "../src/lib/client/storage";
import type { TravelTable } from "../src/lib/engine/travel";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1";
/** iPadOS Safari asks for the desktop site: it says Macintosh. */
const IPAD =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

const layer = (pointsE6: [number, number][]) => ({ pointsE6 });
/** Only what the link reads: each layer's access points. Oakland's gates first, then its drop-off, then a bike rack. */
const TABLE = {
  terminals: {
    oakland: {
      walk: layer([
        [37795090, -122279760],
        [37795000, -122279000],
      ]),
      drive: layer([[37794000, -122278000]]),
      bike: layer([[37796000, -122280000]]),
    },
    // A second operator's gates at the same terminal: never read for `oakland`.
    "oakland@other": { walk: layer([[1, 1]]), drive: layer([[1, 1]]) },
    // A table built before bike: no bike layer.
    "alameda-seaplane": { walk: layer([[37776543, -122298765]]), drive: layer([[37777000, -122299000]]) },
  },
} as unknown as TravelTable;

const NAME = "Oakland Ferry Terminal";
const target = (o: { gettingThere?: string; ua?: string; saved?: "appleMaps" | "googleMaps"; from?: string }) =>
  directionsTarget({
    table: TABLE,
    from: o.from ?? "oakland",
    name: NAME,
    gettingThere: o.gettingThere ?? "walk",
    saved: o.saved,
    userAgent: o.ua ?? IPHONE,
    lang: "en",
  });

describe("directions link: the markup", () => {
  it("Walk on an iPhone: Apple Maps to the first gate, walking, in a new tab with no opener or Referer", () => {
    expect(target({})).toEqual({
      app: "appleMapsWeb",
      href: "https://maps.apple.com/directions?destination=37.795090%2C-122.279760&mode=walking",
      target: "_blank",
      rel: "noopener noreferrer",
      label: "Directions to Oakland Ferry Terminal",
      hint: "Opens Apple Maps in a new tab",
    });
    expect(DIRECTIONS_REL).toBe("noopener noreferrer");
  });

  it("Drive on Android: Google Maps to the drop-off point, driving", () => {
    expect(target({ gettingThere: "drive", ua: ANDROID })).toMatchObject({
      app: "googleMaps",
      href: "https://www.google.com/maps/dir/?api=1&destination=37.794000%2C-122.278000&travelmode=driving",
      hint: "Opens Google Maps in a new tab",
    });
  });

  it("Bike: the bike point, bicycling on Google and cycling on Apple", () => {
    expect(target({ gettingThere: "bike", ua: WINDOWS })?.href).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=37.796000%2C-122.280000&travelmode=bicycling",
    );
    expect(target({ gettingThere: "bike", ua: IPAD })?.href).toBe(
      "https://maps.apple.com/directions?destination=37.796000%2C-122.280000&mode=cycling",
    );
  });

  it("Bike with no bike layer: the first gate", () => {
    expect(target({ gettingThere: "bike", ua: ANDROID, from: "alameda-seaplane" })?.href).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=37.776543%2C-122.298765&travelmode=bicycling",
    );
  });

  it("Bus or another way: the first gate, by transit", () => {
    expect(target({ gettingThere: "other", ua: WINDOWS })?.href).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=37.795090%2C-122.279760&travelmode=transit",
    );
  });

  it("a leftover Walk or drive (`auto`), or an unknown way, walks", () => {
    for (const gettingThere of ["auto", "scooter", ""])
      expect(target({ gettingThere, ua: ANDROID })?.href).toBe(
        "https://www.google.com/maps/dir/?api=1&destination=37.795090%2C-122.279760&travelmode=walking",
      );
  });

  it("the rider's pick beats the user agent, both ways", () => {
    expect(target({ ua: IPHONE, saved: "googleMaps" })?.app).toBe("googleMaps");
    expect(target({ ua: ANDROID, saved: "appleMaps" })).toMatchObject({
      app: "appleMapsWeb",
      href: "https://maps.apple.com/directions?destination=37.795090%2C-122.279760&mode=walking",
      hint: "Opens Apple Maps in a new tab",
    });
  });

  it("no table, or a terminal the table doesn't hold: no link", () => {
    expect(
      directionsTarget({
        table: null,
        from: "oakland",
        name: NAME,
        gettingThere: "walk",
        saved: null,
        userAgent: IPHONE,
        lang: "en",
      }),
    ).toBeNull();
    expect(
      directionsTarget({
        table: undefined,
        from: "oakland",
        name: NAME,
        gettingThere: "walk",
        saved: null,
        userAgent: IPHONE,
        lang: "en",
      }),
    ).toBeNull();
    expect(target({ from: "treasure-island" })).toBeNull();
    // `oakland@other` is never `oakland`, and an object's own keys only.
    expect(target({ from: "oakland@" })).toBeNull();
    expect(target({ from: "constructor" })).toBeNull();
    expect(directionsLayers(TABLE, "oakland")?.walk?.[0]).toEqual([37795090, -122279760]);
  });

  it("the words in the page's language", () => {
    const at = (lang: "es" | "zh-Hant" | "zh-Hans" | "tl" | "vi", ua: string) =>
      directionsTarget({
        table: TABLE,
        from: "oakland",
        name: NAME,
        gettingThere: "walk",
        saved: null,
        userAgent: ua,
        lang,
      });
    expect(at("es", ANDROID)).toMatchObject({
      label: "Cómo llegar a Oakland Ferry Terminal",
      hint: "Abre Google Maps en una pestaña nueva",
    });
    expect(at("zh-Hant", IPHONE)).toMatchObject({
      label: "前往 Oakland Ferry Terminal 的路線",
      hint: "在新分頁開啟 Apple 地圖",
    });
    expect(at("zh-Hans", ANDROID)?.hint).toBe("在新标签页打开 Google 地图");
    expect(at("tl", ANDROID)?.hint).toBe("Bubuksan ang Google Maps sa bagong tab");
    expect(at("vi", IPHONE)?.label).toBe("Chỉ đường đến Oakland Ferry Terminal");
  });
});

describe("Directions open in: Automatic", () => {
  it("names the app this browser opens", () => {
    expect(automaticDirectionsApp(IPHONE, "en")).toBe("Apple Maps");
    expect(automaticDirectionsApp(IPAD, "en")).toBe("Apple Maps");
    expect(automaticDirectionsApp(ANDROID, "en")).toBe("Google Maps");
    expect(automaticDirectionsApp(WINDOWS, "zh-Hans")).toBe("Google 地图");
  });
});

describe("Directions open in: stored in wb:prefs only once picked", () => {
  it("a new rider has nothing stored for it", () => {
    expect("directionsApp" in defaultPrefs()).toBe(false);
  });

  it("a pick is kept; Automatic (no value) and anything else read as nothing", () => {
    const base = migratePrefs(defaultPrefs());
    expect(migratePrefs({ ...base, directionsApp: "googleMaps" }).directionsApp).toBe("googleMaps");
    expect(migratePrefs({ ...base, directionsApp: "appleMaps" }).directionsApp).toBe("appleMaps");
    for (const x of ["waze", "geo", "appleMapsWeb", 1, null, {}])
      expect("directionsApp" in migratePrefs({ ...base, directionsApp: x })).toBe(false);
  });

  it("saving Automatic removes the key; Reset clears a pick", () => {
    const kv = new MemoryKV();
    savePrefs(kv, { ...defaultPrefs(), directionsApp: "appleMaps" });
    expect(JSON.parse(kv.getItem(PREFS_KEY) ?? "{}").directionsApp).toBe("appleMaps");
    expect(loadPrefs(kv).directionsApp).toBe("appleMaps");
    savePrefs(kv, { ...loadPrefs(kv), directionsApp: undefined });
    expect(kv.getItem(PREFS_KEY)).not.toContain("directionsApp");
    savePrefs(kv, { ...defaultPrefs(), directionsApp: "googleMaps" });
    expect(resetPrefs(kv).directionsApp).toBeUndefined();
    expect(kv.getItem(PREFS_KEY)).toBeNull();
  });
});
