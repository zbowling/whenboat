// directions/cases.json: directions to the terminal (docs/design/directions.md).
//
// Hand-written, like everything build.mjs emits. Every URL below was typed
// from the spec's table (and checked against each map maker's documented
// form), never pasted from a WhenBoat implementation. Coordinates are the
// travel table's integer microdegrees (E6), so a coordinate is always
// exactly six decimals with an ASCII point, whatever the device's locale.

// Real access points from the shipped travel table (tt-261205-3fe2c72e).
const OAK = { walk: [[37795090, -122279760]], drive: [[37795631, -122279426]], bike: [[37795090, -122279760]] };
const SF = {
  walk: [
    [37794760, -122392200],
    [37794380, -122391860],
    [37794020, -122391540],
  ],
  drive: [[37794535, -122392109]],
  bike: [
    [37794760, -122392200],
    [37794380, -122391860],
    [37794020, -122391540],
  ],
};
// Synthetic: a bike point that differs from the first gate, so the cases can
// tell the layers apart.
const SYN = { walk: [[37800000, -122300000]], drive: [[37810000, -122310000]], bike: [[37820000, -122320000]] };

const OAK_NAME = "Oakland Ferry Terminal";
const OAK_GATE = [37795090, -122279760];

export function directionsFixtures() {
  // ---- Which point: the FROM terminal's access point for the way you get there.
  const points = {
    description:
      "directionsPoint(layers, gettingThere): the destination for directions, as [latE6, lonE6], from the FROM terminal's travel-table entry (`terminals[slug]`, never a `slug@source` entry). `layers` holds each layer's `pointsE6` (`walk`, `drive`, `bike`; any may be missing or empty) or is null when the table has no entry for the terminal (or no table loaded). The way you get there is the stored `gettingThere` id as a plain string. Drive reads drive, then walk, then bike; Bike reads bike, then walk, then drive; every other id (walk, other, a leftover auto, anything unknown) reads walk, then bike, then drive. The first point of the first non-empty layer wins. Null when there is none: then there is no directions button.",
    cases: [
      { id: "walk-first-gate", layers: SF, gettingThere: "walk", expect: [37794760, -122392200] },
      { id: "drive-uses-the-drive-point", layers: SF, gettingThere: "drive", expect: [37794535, -122392109] },
      { id: "bike-uses-the-bike-point", layers: SYN, gettingThere: "bike", expect: [37820000, -122320000] },
      {
        id: "bus-or-another-way-walks-from-the-stop",
        layers: SYN,
        gettingThere: "other",
        expect: [37800000, -122300000],
      },
      { id: "leftover-auto-is-walk", layers: SYN, gettingThere: "auto", expect: [37800000, -122300000] },
      { id: "unknown-id-is-walk", layers: SYN, gettingThere: "scooter", expect: [37800000, -122300000] },
      { id: "oakland-walk", layers: OAK, gettingThere: "walk", expect: [37795090, -122279760] },
      { id: "oakland-drive", layers: OAK, gettingThere: "drive", expect: [37795631, -122279426] },
      {
        id: "bike-without-a-bike-layer",
        layers: { walk: SYN.walk, drive: SYN.drive },
        gettingThere: "bike",
        expect: [37800000, -122300000],
      },
      {
        id: "drive-with-an-empty-drive-layer",
        layers: { walk: SYN.walk, drive: [], bike: SYN.bike },
        gettingThere: "drive",
        expect: [37800000, -122300000],
      },
      {
        id: "walk-with-only-a-drive-point",
        layers: { drive: SYN.drive },
        gettingThere: "walk",
        expect: [37810000, -122310000],
      },
      {
        id: "walk-without-a-walk-layer-reads-bike",
        layers: { drive: SYN.drive, bike: SYN.bike },
        gettingThere: "walk",
        expect: [37820000, -122320000],
      },
      { id: "no-entry", layers: null, gettingThere: "walk", expect: null },
      { id: "empty-entry", layers: { walk: [], drive: [], bike: [] }, gettingThere: "drive", expect: null },
    ],
  };

  // ---- The coordinate text: exact, locale-free, six decimals.
  const coordinates = {
    description:
      "directionsCoordinate(latE6, lonE6): `{lat},{lon}`, each `-` when negative, the whole degrees, an ASCII `.`, then exactly six digits (integer arithmetic on the microdegrees, never a number formatter). `locale`, when given, is set as the process default before the call where the platform allows it (Kotlin: Locale.setDefault); the text must not change.",
    cases: [
      { id: "oakland", latE6: 37795090, lonE6: -122279760, expect: "37.795090,-122.279760" },
      { id: "german-locale", locale: "de-DE", latE6: 37795631, lonE6: -122279426, expect: "37.795631,-122.279426" },
      {
        id: "arabic-locale-digits",
        locale: "ar-EG",
        latE6: 38100120,
        lonE6: -122262630,
        expect: "38.100120,-122.262630",
      },
      { id: "padding", latE6: 5, lonE6: -5, expect: "0.000005,-0.000005" },
      { id: "zero", latE6: 0, lonE6: 0, expect: "0.000000,0.000000" },
      { id: "whole-degrees", latE6: -37000000, lonE6: 122000000, expect: "-37.000000,122.000000" },
      { id: "under-one-degree-negative", latE6: -999999, lonE6: 180000000, expect: "-0.999999,180.000000" },
    ],
  };

  // ---- The link: one app, one way of getting there.
  const C = "37.795090,-122.279760";
  const CE = "37.795090%2C-122.279760";
  const apple = (mode) => ({ app: "appleMaps", mode, coordinate: C, url: null, name: OAK_NAME });
  const appleWeb = (mode) => ({
    app: "appleMapsWeb",
    mode,
    coordinate: C,
    url: `https://maps.apple.com/directions?destination=${CE}&mode=${mode}`,
    name: null,
  });
  const google = (mode, travelmode) => ({
    app: "googleMaps",
    mode,
    coordinate: C,
    url: `https://www.google.com/maps/dir/?api=1&destination=${CE}&travelmode=${travelmode}`,
    name: null,
  });
  const waze = {
    app: "waze",
    mode: "driving",
    coordinate: C,
    url: `https://waze.com/ul?ll=${CE}&navigate=yes`,
    name: null,
  };
  const geo = { app: "geo", mode: null, coordinate: C, url: `geo:0,0?q=${C}(Oakland%20Ferry%20Terminal)`, name: null };
  const link = (id, app, gettingThere, expect, extra = {}) => ({
    id,
    app,
    gettingThere,
    point: OAK_GATE,
    name: OAK_NAME,
    ...extra,
    expect,
  });

  const links = {
    description:
      "directionsLink(app, gettingThere, point, name): what a tap opens, or null when the app can't route that way (Waze is drive-only). `point` is [latE6, lonE6]; `name` the FROM terminal's full name. The way maps to a mode: drive → driving, bike → cycling, other → transit, everything else (walk, a leftover auto, unknown) → walking. `mode` is that neutral mode (null for `geo`, a pin has none); `coordinate` is directionsCoordinate; `url` is null only for `appleMaps` (the apps open it with MKMapItem.openInMaps, MKLaunchOptionsDirectionsModeKey = the mode's constant, the item's name = `name`); `name` is the Apple Maps item's name and null for every other app. URLs: appleMapsWeb `https://maps.apple.com/directions?destination={lat}%2C{lon}&mode={walking|cycling|driving|transit}`; googleMaps `https://www.google.com/maps/dir/?api=1&destination={lat}%2C{lon}&travelmode={walking|bicycling|driving|transit}` (no origin, no dir_action: a route preview from where the map app finds you); waze `https://waze.com/ul?ll={lat}%2C{lon}&navigate=yes` (no utm_source); geo `geo:0,0?q={lat},{lon}({name})`, the name percent-encoded as UTF-8 with only A–Z a–z 0–9 - . _ ~ left as they are (uppercase hex; a space is %20, never +). `locale`, when given, is set as the process default first where the platform allows it.",
    cases: [
      link("apple-walk", "appleMaps", "walk", apple("walking")),
      link("apple-bike", "appleMaps", "bike", apple("cycling")),
      link("apple-drive", "appleMaps", "drive", apple("driving")),
      link("apple-other", "appleMaps", "other", apple("transit")),
      link("apple-auto", "appleMaps", "auto", apple("walking")),
      link("apple-web-walk", "appleMapsWeb", "walk", appleWeb("walking")),
      link("apple-web-bike", "appleMapsWeb", "bike", appleWeb("cycling")),
      link("apple-web-drive", "appleMapsWeb", "drive", appleWeb("driving")),
      link("apple-web-other", "appleMapsWeb", "other", appleWeb("transit")),
      link("apple-web-auto", "appleMapsWeb", "auto", appleWeb("walking")),
      link("google-walk", "googleMaps", "walk", google("walking", "walking")),
      link("google-bike", "googleMaps", "bike", google("cycling", "bicycling")),
      link("google-drive", "googleMaps", "drive", google("driving", "driving")),
      link("google-other", "googleMaps", "other", google("transit", "transit")),
      link("google-auto", "googleMaps", "auto", google("walking", "walking")),
      link("google-unknown-is-walking", "googleMaps", "scooter", google("walking", "walking")),
      link("waze-walk", "waze", "walk", null),
      link("waze-bike", "waze", "bike", null),
      link("waze-drive", "waze", "drive", waze),
      link("waze-other", "waze", "other", null),
      link("waze-auto", "waze", "auto", null),
      link("geo-walk", "geo", "walk", geo),
      link("geo-bike", "geo", "bike", geo),
      link("geo-drive", "geo", "drive", geo),
      link("geo-other", "geo", "other", geo),
      link("geo-auto", "geo", "auto", geo),
      link(
        "google-german-locale",
        "googleMaps",
        "drive",
        {
          app: "googleMaps",
          mode: "driving",
          coordinate: "37.795631,-122.279426",
          url: "https://www.google.com/maps/dir/?api=1&destination=37.795631%2C-122.279426&travelmode=driving",
          name: null,
        },
        { locale: "de-DE", point: [37795631, -122279426] },
      ),
      link(
        "apple-german-locale",
        "appleMaps",
        "walk",
        {
          app: "appleMaps",
          mode: "walking",
          coordinate: "37.794760,-122.392200",
          url: null,
          name: "San Francisco Ferry Building",
        },
        { locale: "de-DE", point: [37794760, -122392200], name: "San Francisco Ferry Building" },
      ),
      link(
        "geo-special-characters",
        "geo",
        "walk",
        {
          app: "geo",
          mode: null,
          coordinate: C,
          url: "geo:0,0?q=37.795090,-122.279760(Jack%20London%20Square%20%28Oakland%29%20%26%20Dock%20%C2%B7%20%C3%91and%C3%BA%20%E6%B8%A1%E8%BC%AA)",
          name: null,
        },
        { name: "Jack London Square (Oakland) & Dock · Ñandú 渡輪" },
      ),
      link(
        "geo-slash-apostrophe-plus",
        "geo",
        "walk",
        {
          app: "geo",
          mode: null,
          coordinate: C,
          url: "geo:0,0?q=37.795090,-122.279760(Pier%201%2F2%20Captain%27s%20Dock%2B)",
          name: null,
        },
        { name: "Pier 1/2 Captain's Dock+" },
      ),
      link(
        "apple-special-characters-kept-as-is",
        "appleMaps",
        "walk",
        {
          app: "appleMaps",
          mode: "walking",
          coordinate: C,
          url: null,
          name: "Jack London Square (Oakland) & Dock · Ñandú 渡輪",
        },
        { name: "Jack London Square (Oakland) & Dock · Ñandú 渡輪" },
      ),
      link("google-ignores-the-name", "googleMaps", "walk", google("walking", "walking"), {
        name: "Jack London Square (Oakland) & Dock · Ñandú 渡輪",
      }),
    ],
  };

  // ---- iPhone and iPad: which app a tap opens, and when it asks (Apple only).
  const choices = {
    description:
      "Apple only (iPhone and iPad; the Mac always opens Apple Maps). directionsChoices(gettingThere, googleMaps, waze): the apps the `Open directions in` sheet lists, in this order: appleMaps always; googleMaps when installed; waze when installed and the way is drive. directionsTap(saved, gettingThere, googleMaps, waze): `{open}` (open that app, save nothing) or `{ask}` (show the sheet with those apps; the pick is saved). In order: (1) one choice → open it; (2) saved is one of the choices → open it; (3) saved is waze and Waze is installed but the way isn't drive → open googleMaps when installed, else appleMaps; (4) otherwise (nothing saved, or the saved app is gone) → ask. `saved` is null, `appleMaps`, `googleMaps` or `waze`; anything else reads as null. settingsChoices(googleMaps, waze): the Settings row's apps (appleMaps, googleMaps when installed, waze when installed) after `Ask next time`; null hides the row (only Apple Maps).",
    tap: [
      {
        id: "only-apple-maps",
        saved: null,
        gettingThere: "walk",
        googleMaps: false,
        waze: false,
        expect: { choices: ["appleMaps"], tap: { open: "appleMaps" } },
      },
      {
        id: "first-tap-asks",
        saved: null,
        gettingThere: "walk",
        googleMaps: true,
        waze: false,
        expect: { choices: ["appleMaps", "googleMaps"], tap: { ask: ["appleMaps", "googleMaps"] } },
      },
      {
        id: "saved-google",
        saved: "googleMaps",
        gettingThere: "walk",
        googleMaps: true,
        waze: false,
        expect: { choices: ["appleMaps", "googleMaps"], tap: { open: "googleMaps" } },
      },
      {
        id: "saved-apple",
        saved: "appleMaps",
        gettingThere: "bike",
        googleMaps: true,
        waze: true,
        expect: { choices: ["appleMaps", "googleMaps"], tap: { open: "appleMaps" } },
      },
      {
        id: "waze-only-when-driving",
        saved: null,
        gettingThere: "drive",
        googleMaps: true,
        waze: true,
        expect: { choices: ["appleMaps", "googleMaps", "waze"], tap: { ask: ["appleMaps", "googleMaps", "waze"] } },
      },
      {
        id: "waze-not-offered-for-walking",
        saved: null,
        gettingThere: "walk",
        googleMaps: false,
        waze: true,
        expect: { choices: ["appleMaps"], tap: { open: "appleMaps" } },
      },
      {
        id: "waze-drive-without-google",
        saved: null,
        gettingThere: "drive",
        googleMaps: false,
        waze: true,
        expect: { choices: ["appleMaps", "waze"], tap: { ask: ["appleMaps", "waze"] } },
      },
      {
        id: "saved-waze-driving",
        saved: "waze",
        gettingThere: "drive",
        googleMaps: true,
        waze: true,
        expect: { choices: ["appleMaps", "googleMaps", "waze"], tap: { open: "waze" } },
      },
      {
        id: "saved-waze-walking-opens-google",
        saved: "waze",
        gettingThere: "walk",
        googleMaps: true,
        waze: true,
        expect: { choices: ["appleMaps", "googleMaps"], tap: { open: "googleMaps" } },
      },
      {
        id: "saved-waze-by-bus-without-google",
        saved: "waze",
        gettingThere: "other",
        googleMaps: false,
        waze: true,
        expect: { choices: ["appleMaps"], tap: { open: "appleMaps" } },
      },
      {
        id: "saved-waze-bike-without-google-opens-apple",
        saved: "waze",
        gettingThere: "bike",
        googleMaps: false,
        waze: true,
        expect: { choices: ["appleMaps"], tap: { open: "appleMaps" } },
      },
      {
        id: "saved-google-removed-asks",
        saved: "googleMaps",
        gettingThere: "drive",
        googleMaps: false,
        waze: true,
        expect: { choices: ["appleMaps", "waze"], tap: { ask: ["appleMaps", "waze"] } },
      },
      {
        id: "saved-google-removed-only-apple-left",
        saved: "googleMaps",
        gettingThere: "walk",
        googleMaps: false,
        waze: false,
        expect: { choices: ["appleMaps"], tap: { open: "appleMaps" } },
      },
      {
        id: "saved-waze-removed-asks",
        saved: "waze",
        gettingThere: "drive",
        googleMaps: true,
        waze: false,
        expect: { choices: ["appleMaps", "googleMaps"], tap: { ask: ["appleMaps", "googleMaps"] } },
      },
      {
        id: "leftover-auto-is-not-drive",
        saved: null,
        gettingThere: "auto",
        googleMaps: false,
        waze: true,
        expect: { choices: ["appleMaps"], tap: { open: "appleMaps" } },
      },
      {
        id: "unknown-saved-reads-as-none",
        saved: "mapquest",
        gettingThere: "walk",
        googleMaps: true,
        waze: false,
        expect: { choices: ["appleMaps", "googleMaps"], tap: { ask: ["appleMaps", "googleMaps"] } },
      },
    ],
    settings: [
      { id: "only-apple-hides-the-row", googleMaps: false, waze: false, expect: null },
      { id: "google", googleMaps: true, waze: false, expect: ["appleMaps", "googleMaps"] },
      { id: "waze", googleMaps: false, waze: true, expect: ["appleMaps", "waze"] },
      { id: "both", googleMaps: true, waze: true, expect: ["appleMaps", "googleMaps", "waze"] },
    ],
  };

  // ---- The web board: one link, from the browser (TypeScript only).
  const UA = {
    iPhone:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1",
    iPadDesktop:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15",
    macChrome:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    android:
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    windows:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    iPod: "Mozilla/5.0 (iPod touch; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1",
  };
  const web = {
    description:
      "Web board only. webDirectionsApp(saved, userAgent): the app the board's directions link opens. `saved` is the rider's pick in `wb:prefs` (`appleMaps` or `googleMaps`), else Automatic: appleMapsWeb when the user agent contains iPhone, iPad, iPod or Macintosh (iPadOS Safari reports Macintosh), else googleMaps. A saved `appleMaps` means appleMapsWeb. Any other saved value reads as Automatic. The user agent is read in the page and never sent or stored.",
    cases: [
      { id: "iphone", saved: null, userAgent: UA.iPhone, expect: "appleMapsWeb" },
      { id: "ipad-reports-macintosh", saved: null, userAgent: UA.iPadDesktop, expect: "appleMapsWeb" },
      { id: "mac-chrome", saved: null, userAgent: UA.macChrome, expect: "appleMapsWeb" },
      { id: "ipod", saved: null, userAgent: UA.iPod, expect: "appleMapsWeb" },
      { id: "android", saved: null, userAgent: UA.android, expect: "googleMaps" },
      { id: "windows", saved: null, userAgent: UA.windows, expect: "googleMaps" },
      { id: "empty-user-agent", saved: null, userAgent: "", expect: "googleMaps" },
      { id: "saved-google-on-iphone", saved: "googleMaps", userAgent: UA.iPhone, expect: "googleMaps" },
      { id: "saved-apple-on-android", saved: "appleMaps", userAgent: UA.android, expect: "appleMapsWeb" },
      { id: "saved-junk-is-automatic", saved: "waze", userAgent: UA.android, expect: "googleMaps" },
    ],
  };

  // ---- The words (engine catalog `directions.*`).
  const words = {
    description:
      "directionsWords(terminalName, app, lang): `label` = `directions.label` with {terminal} (the button's accessibility label, the web's aria-label, the Mac's help tag); `hint` = `directions.hint.opens` with {app} = directionsAppName(app) when an app is known, else `directions.hint.choose`. directionsAppName: appleMaps and appleMapsWeb → `directions.app.appleMaps`, googleMaps → `directions.app.googleMaps`, waze → `directions.app.waze`; geo has no name (null), so its hint is the choose text. Android's TalkBack hint is `directions.hint.mapApp` and the web adds `directions.hint.opensNewTab`; both are plain catalog lookups.",
    cases: [
      {
        id: "en-choose",
        lang: "en",
        terminal: OAK_NAME,
        app: null,
        expect: { label: "Directions to Oakland Ferry Terminal", hint: "Choose a map app" },
      },
      {
        id: "en-google",
        lang: "en",
        terminal: OAK_NAME,
        app: "googleMaps",
        expect: { label: "Directions to Oakland Ferry Terminal", hint: "Opens Google Maps" },
      },
      {
        id: "en-apple-web",
        lang: "en",
        terminal: OAK_NAME,
        app: "appleMapsWeb",
        expect: { label: "Directions to Oakland Ferry Terminal", hint: "Opens Apple Maps" },
      },
      {
        id: "en-waze",
        lang: "en",
        terminal: OAK_NAME,
        app: "waze",
        expect: { label: "Directions to Oakland Ferry Terminal", hint: "Opens Waze" },
      },
      {
        id: "en-geo",
        lang: "en",
        terminal: OAK_NAME,
        app: "geo",
        expect: { label: "Directions to Oakland Ferry Terminal", hint: "Choose a map app" },
      },
      {
        id: "es-apple",
        lang: "es",
        terminal: OAK_NAME,
        app: "appleMaps",
        expect: { label: "Cómo llegar a Oakland Ferry Terminal", hint: "Abre Apple Maps" },
      },
      {
        id: "zh-Hant-google",
        lang: "zh-Hant",
        terminal: OAK_NAME,
        app: "googleMaps",
        expect: { label: "前往 Oakland Ferry Terminal 的路線", hint: "開啟 Google 地圖" },
      },
      {
        id: "zh-Hans-apple",
        lang: "zh-Hans",
        terminal: OAK_NAME,
        app: "appleMaps",
        expect: { label: "前往 Oakland Ferry Terminal 的路线", hint: "打开 Apple 地图" },
      },
      {
        id: "tl-choose",
        lang: "tl",
        terminal: OAK_NAME,
        app: null,
        expect: { label: "Direksyon papunta sa Oakland Ferry Terminal", hint: "Pumili ng map app" },
      },
      {
        id: "vi-waze",
        lang: "vi",
        terminal: OAK_NAME,
        app: "waze",
        expect: { label: "Chỉ đường đến Oakland Ferry Terminal", hint: "Mở Waze" },
      },
    ],
  };

  // ---- When the button hides: a fresh fix with no estimate in the rider's way (directions.md "When there's no button").
  const hide = (id, note, gettingThere, location, hereBand, expect) => ({
    id,
    note,
    gettingThere,
    location,
    hereBand,
    expect,
  });
  const hidden = {
    description:
      "directionsHidden(gettingThere, location, hereBand) → boolean: whether the main screen leaves out the directions button although the table has FROM. location is the journey line's (journey.ts `youLocation`: off, approximate, old or fresh), hereBand whether that fix gave a band to FROM in the way the answer uses (journey/cases.json `legLabel`'s hereBand). True exactly when location is fresh, hereBand is false and the way (gettingThereFor's value, read as walk when unknown) is walk, bike or drive: the rider is located and nothing says they can get to FROM that way from here (too far, across the water, a toll bridge). Bus or another way keeps the button: it never has an estimate, and the map app plans the trip. With location off, approximate or old the button shows, as before.",
    cases: [
      hide(
        "too-far-walk",
        "Littlejohn Park to the Ferry Building on foot: no walk band from a fresh fix.",
        "walk",
        "fresh",
        false,
        true,
      ),
      hide("too-far-bike", "The same by bike.", "bike", "fresh", false, true),
      hide("drive-no-estimate", "A drive the table doesn't estimate (a toll bridge).", "drive", "fresh", false, true),
      hide("walk-with-an-estimate", "A walk estimate from here: the button stays.", "walk", "fresh", true, false),
      hide("drive-with-an-estimate", "A drive estimate: stays.", "drive", "fresh", true, false),
      hide(
        "bus-or-another-way",
        "Bus or another way: stays, though it has no estimate.",
        "other",
        "fresh",
        false,
        false,
      ),
      hide("location-off", "Location off: stays, next to FROM.", "walk", "off", false, false),
      hide("approximate", "An approximate grant: stays.", "walk", "approximate", false, false),
      hide("old-fix", "A fix too old to count: stays.", "walk", "old", false, false),
      hide("unknown-way-is-walk", "A way this build doesn't know reads as walk.", "scooter", "fresh", false, true),
    ],
  };

  return {
    description:
      "Directions to the terminal (docs/design/directions.md). points, coordinates, links, words and hidden run in Swift, Kotlin and TypeScript; choices in Swift only; web in TypeScript only.",
    points,
    hidden,
    coordinates,
    links,
    choices,
    web,
    words,
  };
}
