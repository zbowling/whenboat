// content/bay.json, content/region.json and content/app.json: the packs' indexes (docs/domain/content-packs.md), by hand.

const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const D = "d".repeat(64);

const DOCK = {
  at: "pier",
  lat: 37.9,
  lon: -122.4,
  way: 90,
  half: 0.3,
  length: 1.5,
  sides: [-1, 1],
  end: true,
  reach: 0.4,
};
/** How the map is lit with the sun this many degrees up. */
const STEP = {
  sun: -6,
  key: "9db8ff",
  keyPower: 0.3,
  sky: "34508c",
  skyPower: 0.8,
  ground: "1a2b52",
  groundPower: 0.7,
  mist: "0b172c",
  thin: "1b3050",
  high: "070f22",
  lamps: 1,
};
const PACK = {
  format: 2,
  revision: 7,
  land: "bay",
  files: {
    bay: { sha256: A, bytes: 9000 },
    ferry: { sha256: B, bytes: 700 },
    selection: { sha256: C, bytes: 80 },
    gemini: { sha256: D, bytes: 900 },
  },
  layers: { trees: 8 },
  boats: { pisces: "gemini" },
  hulls: { gemini: { metres: 36, beam: 0.25 } },
  docks: [DOCK],
  headings: { pier: 90 },
  places: [{ id: "oracle-park", name: "Oracle Park", lat: 37.7785, lon: -122.3866 }],
  light: [STEP, { ...STEP, sun: 9, lamps: 0 }],
  glow: [{ paint: "19394e", kind: 1 }],
  lamps: { deck: { color: "ffc27a", size: 1.5, power: 0.75 } },
  lit: { bay: { deck: [1, 2, 3, 4, 5, 6] }, gemini: { deck: [0, 0.2, 0.1] } },
};
const TILE = { at: [0.01, 0.03], far: 1, tall: 0.002, triangles: [300] };
const CITY = {
  land: [{ layer: "bay" }, { layer: "bay", under: 0 }],
  bridge: [0, 0.5],
  blocks: [
    { file: "west", triangles: 90, tiles: [TILE, { ...TILE, at: [0.03, 0.03], near: 3, triangles: [300, 900] }] },
  ],
};
/** The first tile's finer models are in files of their own, which the pack doesn't list. */
const DETAIL = [
  { sha256: A, bytes: 5000 },
  { sha256: B, bytes: 90000 },
];
const NEAR = { file: 0, part: 0, error: 5, triangles: 900 };
const CLOSE = { file: 1, part: 0, error: 0.5, triangles: 20000 };
const finer = (more, detail = DETAIL) =>
  city({ blocks: [{ ...CITY.blocks[0], detail, tiles: [{ ...TILE, more }, CITY.blocks[0].tiles[1]] }] });
const city = (change, files = {}) =>
  pack({
    files: { ...PACK.files, bridge: { sha256: C, bytes: 80 }, west: { sha256: D, bytes: 900 }, ...files },
    city: { ...CITY, ...change },
  });
const tile = (change) => city({ blocks: [{ ...CITY.blocks[0], tiles: [{ ...TILE, ...change }] }] });
const step = (change) => pack({ light: [STEP, { ...STEP, sun: 9, ...change }] });
/** PACK with some fields changed; `undefined` takes one out. */
const pack = (change) => JSON.parse(JSON.stringify({ ...PACK, ...change }));
const file = (name, change) => pack({ files: { ...PACK.files, [name]: change && { ...PACK.files.ferry, ...change } } });
const dock = (change) => pack({ docks: [{ ...DOCK, ...change }] });

export function contentFixtures() {
  return {
    description:
      "The Bay pack's index (docs/domain/content-packs.md). read(index) → the pack, or null when any of it is wrong: `expect` lists what a reader must hold. Fields a reader doesn't know are ignored, and a table that isn't there is empty. `suns` are the heights of the light's steps, `glows` how many paints shine, `lit` how many lamps each model has, and `blocks` the files of the scanned city. model(boat name) → the model that draws it, and hull(boat name) the size it is drawn, 1.35 times the map's scale as the docks are: `length` in the table's millimetres (36 m each) and `beam` as a share of that; 1.54 mm (41 m) long and 0.3 wide when the pack doesn't say. use(bundled, saved) → which copy is drawn. download(current, offered) → whether to fetch the offered pack. need(files, held) → the files to fetch, by hash.",
    read: [
      {
        id: "whole",
        note: "",
        pack: PACK,
        expect: {
          revision: 7,
          land: "bay",
          models: ["bay", "ferry", "gemini", "selection"],
          layers: { trees: 8 },
          hulls: ["gemini"],
          docks: 1,
          headings: { pier: 90 },
          places: ["oracle-park"],
          suns: [-6, 9],
          glows: 1,
          lit: { bay: 2, gemini: 1 },
          blocks: [],
        },
      },
      {
        id: "newer-fields",
        note: "A later index says more than this reader knows.",
        pack: pack({ mood: "calm", docks: [{ ...DOCK, depth: 4 }], places: [{ ...PACK.places[0], kind: "dock" }] }),
        expect: {
          revision: 7,
          land: "bay",
          models: ["bay", "ferry", "gemini", "selection"],
          layers: { trees: 8 },
          hulls: ["gemini"],
          docks: 1,
          headings: { pier: 90 },
          places: ["oracle-park"],
          suns: [-6, 9],
          glows: 1,
          lit: { bay: 2, gemini: 1 },
          blocks: [],
        },
      },
      {
        id: "no-tables",
        note: "Models alone are enough.",
        pack: pack({
          ...{ layers: undefined, boats: undefined, hulls: undefined, docks: undefined, headings: undefined },
          ...{ places: undefined, light: undefined, glow: undefined, lamps: undefined, lit: undefined },
        }),
        expect: {
          revision: 7,
          land: "bay",
          models: ["bay", "ferry", "gemini", "selection"],
          layers: {},
          hulls: [],
          docks: 0,
          headings: {},
          places: [],
          suns: [],
          glows: 0,
          lit: {},
          blocks: [],
        },
      },
      {
        id: "dock-one-boat-deep",
        note: "One boat fits on its left, and two abreast on its right.",
        pack: dock({ rows: [1, 2] }),
        expect: {
          revision: 7,
          land: "bay",
          models: ["bay", "ferry", "gemini", "selection"],
          layers: { trees: 8 },
          hulls: ["gemini"],
          docks: 1,
          headings: { pier: 90 },
          places: ["oracle-park"],
          suns: [-6, 9],
          glows: 1,
          lit: { bay: 2, gemini: 1 },
          blocks: [],
        },
      },
      {
        id: "city",
        note: "Blocks of tiles, some with a near model, over the land they take the place of.",
        pack: city({}),
        expect: {
          revision: 7,
          land: "bay",
          models: ["bay", "bridge", "ferry", "gemini", "selection", "west"],
          layers: { trees: 8 },
          hulls: ["gemini"],
          docks: 1,
          headings: { pier: 90 },
          places: ["oracle-park"],
          suns: [-6, 9],
          glows: 1,
          lit: { bay: 2, gemini: 1 },
          blocks: ["west"],
        },
      },
      {
        id: "city-with-more-to-download",
        note: "Finer models that the app downloads when the map comes close. Their files aren't among the pack's.",
        pack: finer([NEAR, CLOSE]),
        expect: {
          revision: 7,
          land: "bay",
          models: ["bay", "bridge", "ferry", "gemini", "selection", "west"],
          layers: { trees: 8 },
          hulls: ["gemini"],
          docks: 1,
          headings: { pier: 90 },
          places: ["oracle-park"],
          suns: [-6, 9],
          glows: 1,
          lit: { bay: 2, gemini: 1 },
          blocks: ["west"],
        },
      },
      ...[
        ["another-format", "A breaking change has a new format number.", pack({ format: 1 })],
        ["no-format", "", pack({ format: undefined })],
        ["no-revision", "", pack({ revision: undefined })],
        ["revision-zero", "", pack({ revision: 0 })],
        ["revision-text", "", pack({ revision: "7" })],
        ["no-files", "", pack({ files: undefined })],
        ["no-land", "The land's file is not listed.", pack({ land: "marin" })],
        ["no-ferry", "Every unknown boat is drawn with it.", file("ferry", undefined)],
        ["no-selection", "", file("selection", undefined)],
        ["short-hash", "", file("gemini", { sha256: "abc" })],
        ["capital-hash", "", file("gemini", { sha256: "D".repeat(64) })],
        ["empty-file", "", file("gemini", { bytes: 0 })],
        ["huge-file", "Over 32 MB.", file("gemini", { bytes: 33554433 })],
        ["file-name", "A name is lowercase letters, digits and dashes.", file("../gemini", { bytes: 900 })],
        ["land-that-is-a-boat", "", pack({ land: "ferry" })],
        ["land-that-is-the-ring", "", pack({ land: "selection" })],
        ["color-that-is-no-color", "", step({ key: "blue" })],
        ["light-out-of-order", "Each step has a higher sun than the last.", step({ sun: -6 })],
        ["lamp-without-a-size", "", pack({ lamps: { deck: { color: "ffc27a", size: 0, power: 1 } } })],
        ["lamp-short-of-a-number", "Each lamp is an x, a y and a z.", pack({ lit: { bay: { deck: [1, 2] } } })],
        ["boat-that-is-the-land", "", pack({ boats: { pisces: "bay" } })],
        ["boat-that-is-the-ring", "", pack({ boats: { pisces: "selection" } })],
        ["city-without-a-file", "Each block has a file of its own.", city({}, { west: undefined })],
        ["city-without-its-bridge", "", city({}, { bridge: undefined })],
        ["city-without-land", "", city({ land: [] })],
        ["land-under-no-block", "", city({ land: [{ layer: "bay", under: 1 }] })],
        ["block-without-tiles", "", city({ blocks: [{ ...CITY.blocks[0], tiles: [] }] })],
        ["tile-without-a-far-model", "", tile({ far: undefined })],
        ["tile-in-the-block-models-place", "The first model in a file is the block's.", tile({ far: 0 })],
        ["near-model-of-no-size", "Each model says how many triangles it has.", tile({ near: 2 })],
        ["more-without-files", "Its block lists the files.", tile({ more: [NEAR] })],
        ["more-in-a-file-without-a-hash", "", finer([NEAR], [{ sha256: "abc", bytes: 5000 }])],
        ["more-in-no-file", "", finer([{ ...NEAR, file: 2 }])],
        ["more-in-no-place", "", finer([{ ...NEAR, part: -1 }])],
        ["more-of-no-size", "", finer([{ ...NEAR, triangles: undefined }])],
        ["more-that-gets-no-finer", "Each is finer than the one before.", finer([CLOSE, NEAR])],
        [
          "more-no-finer-than-near",
          "",
          city({
            blocks: [{ ...CITY.blocks[0], detail: DETAIL, tiles: [{ ...CITY.blocks[0].tiles[1], more: [NEAR] }] }],
          }),
        ],
        ["tile-that-is-nowhere", "", tile({ at: [0.01] })],
        ["dock-with-a-far-side", "", dock({ sides: [-9223372036854775808] })],
        ["layer-text", "", pack({ layers: { trees: "far" } })],
        ["boats-list", "", pack({ boats: ["pisces"] })],
        ["dock-without-a-place", "", dock({ lat: undefined })],
        ["dock-off-the-globe", "", dock({ lat: 97 })],
        ["dock-without-sides", "", dock({ sides: [] })],
        ["dock-with-a-third-side", "", dock({ sides: [-1, 2] })],
        ["dock-with-no-width", "", dock({ half: 0 })],
        ["dock-with-no-length", "", dock({ length: 0 })],
        ["dock-with-rows-for-one-side", "", dock({ rows: [2] })],
        ["dock-with-no-rows", "", dock({ rows: [0, 1] })],
        ["dock-four-deep", "", dock({ rows: [1, 4] })],
        ["dock-with-half-a-row", "", dock({ rows: [1, 1.5] })],
        ["hull-without-a-beam", "", pack({ hulls: { gemini: { metres: 36 } } })],
        ["hull-with-no-length", "", pack({ hulls: { gemini: { metres: 0, beam: 0.25 } } })],
        ["hull-text", "", pack({ hulls: { gemini: "36 m" } })],
        ["heading-text", "", pack({ headings: { pier: "north" } })],
        ["place-without-a-name", "", pack({ places: [{ id: "pier-48", lat: 37.7, lon: -122.3 }] })],
      ].map(([id, note, pack]) => ({ id, note, pack, expect: null })),
    ],
    model: {
      pack: pack({ boats: { pisces: "gemini", vela: "pyxis" } }),
      cases: [
        { name: "Pisces", model: "gemini", length: 1.35, beam: 0.25, note: "36 m long, drawn 1.35 times that." },
        { name: "  mv PISCES ", model: "gemini", length: 1.35, beam: 0.25, note: "" },
        { name: "Vela", model: "ferry", length: 1.54, beam: 0.3, note: "Its model isn't in the pack." },
        { name: "Unknown", model: "ferry", length: 1.54, beam: 0.3, note: "" },
        { name: "", model: "ferry", length: 1.54, beam: 0.3, note: "" },
      ],
    },
    use: [
      { bundled: 7, saved: null, expect: "bundled", note: "" },
      { bundled: 7, saved: 8, expect: "saved", note: "" },
      { bundled: 7, saved: 7, expect: "bundled", note: "" },
      { bundled: 9, saved: 8, expect: "bundled", note: "An app update brought a newer one." },
    ],
    download: [
      { current: 7, offered: 8, expect: true, note: "" },
      { current: 7, offered: 7, expect: false, note: "" },
      { current: 8, offered: 7, expect: false, note: "An older pack never replaces a newer one." },
    ],
    need: [
      { files: { bay: A, ferry: B, selection: C }, held: [], expect: [A, B, C], note: "" },
      { files: { bay: D, ferry: B, selection: C }, held: [A, B, C], expect: [D], note: "Only the land changed." },
      {
        files: { bay: A, ferry: B, selection: C, gemini: B },
        held: [A, C],
        expect: [B],
        note: "Two models with the same bytes are one file.",
      },
      { files: { bay: A, ferry: B, selection: C }, held: [A, B, C], expect: [], note: "Only the tables changed." },
    ],
  };
}

const RULE = {
  kind: "toFerry",
  shown: { from: "creek", to: "square" },
  hub: "oakland",
  ferryTerminals: ["city", "south-city"],
  transferMinutes: 7,
  maxWaitMinutes: 25,
};
const REGION = {
  format: 1,
  revision: 3,
  region: "sfbay",
  files: { travel: { sha256: A, bytes: 300000 } },
  connections: [RULE],
};
const region = (change) => JSON.parse(JSON.stringify({ ...REGION, ...change }));
const rule = (change) => region({ connections: [RULE, { ...RULE, ...change }] });

export function regionFixtures() {
  return {
    description:
      "The region pack's index (docs/domain/content-packs.md). read(index, \"sfbay\") → the pack, or null when any of it is wrong: `expect` lists what a reader must hold. Fields a reader doesn't know are ignored, a table that isn't there is empty, and a connection of a kind it doesn't know is left out. Which copy is used and which files are fetched follow content/bay.json.",
    read: [
      { id: "whole", note: "", pack: REGION, expect: { revision: 3, files: ["travel"], connections: [RULE] } },
      {
        id: "newer-fields",
        note: "A later index says more than this reader knows.",
        pack: region({
          tides: {},
          files: { ...REGION.files, currents: { sha256: B, bytes: 5 } },
          connections: [{ ...RULE, note: "stairs" }],
        }),
        expect: { revision: 3, files: ["currents", "travel"], connections: [RULE] },
      },
      {
        id: "no-connections",
        note: "",
        pack: region({ connections: undefined }),
        expect: { revision: 3, files: ["travel"], connections: [] },
      },
      {
        id: "unknown-kind",
        note: "",
        pack: rule({ kind: "toBus" }),
        expect: { revision: 3, files: ["travel"], connections: [RULE] },
      },
      {
        id: "from-the-ferry",
        note: "",
        pack: region({ connections: [{ ...RULE, kind: "fromFerry" }] }),
        expect: { revision: 3, files: ["travel"], connections: [{ ...RULE, kind: "fromFerry" }] },
      },
      ...[
        ["another-format", "", region({ format: 2 })],
        ["another-region", "", region({ region: "puget" })],
        ["no-region", "", region({ region: undefined })],
        ["no-revision", "", region({ revision: undefined })],
        ["revision-zero", "", region({ revision: 0 })],
        ["no-files", "", region({ files: undefined })],
        ["no-travel", "", region({ files: { currents: { sha256: A, bytes: 5 } } })],
        ["short-hash", "", region({ files: { travel: { sha256: "abc", bytes: 5 } } })],
        ["connections-object", "", region({ connections: { toFerry: RULE } })],
        ["no-kind", "", rule({ kind: undefined })],
        ["no-pair", "", rule({ shown: { from: "creek" } })],
        ["no-hub", "", rule({ hub: "" })],
        ["no-ferries", "", rule({ ferryTerminals: [] })],
        ["no-transfer-time", "", rule({ transferMinutes: 0 })],
        ["part-minutes", "", rule({ transferMinutes: 7.5 })],
        ["wait-shorter-than-the-transfer", "", rule({ maxWaitMinutes: 6 })],
        ["three-hour-wait-is-the-most", "", rule({ maxWaitMinutes: 181 })],
      ].map(([id, note, pack]) => ({ id, note, pack, expect: null })),
    ],
  };
}

const APP = {
  format: 1,
  revision: 4,
  files: {},
  text: { en: { "boat.name.nova": "A new star" }, es: { "boat.name.nova": "Una estrella nueva" } },
  settings: { parking: false, ratingDays: 9 },
};
const app = (change) => JSON.parse(JSON.stringify({ ...APP, ...change }));

/** The settings as they are built in. */
const SETTINGS = {
  bay3d: true,
  likelyBoat: true,
  parking: true,
  tripCheck: true,
  rating: true,
  ratingDays: 5,
  ratingAlerts: 3,
};

export function appFixtures() {
  const words = ["en boat.name.nova", "es boat.name.nova"];
  return {
    description:
      "The app pack's index (docs/domain/content-packs.md). read(index) → the pack, or null when any of it is wrong: `expect` lists the text a reader must hold. words(catalog, text) → the catalog with the pack's text laid over it: a template must have the placeholder names of the one it replaces and use only the language's own forms; one with a new key must have no placeholder; any other is left out, and so are forms and languages the catalog doesn't have. settings(values) → the built-in settings with the pack's laid over them: a name that isn't known, a value of another type and a number outside its limits are left out. Which copy is used follows content/bay.json.",
    read: [
      { id: "whole", note: "", pack: APP, expect: { revision: 4, text: words } },
      {
        id: "newer-fields",
        note: "A later index says more than this reader knows.",
        pack: app({ mood: "calm", files: { rules: { sha256: A, bytes: 5 } } }),
        expect: { revision: 4, text: words },
      },
      {
        id: "nothing-to-change",
        note: "",
        pack: app({ files: undefined, text: undefined, settings: undefined }),
        expect: { revision: 4, text: [] },
      },
      {
        id: "setting-of-a-new-type",
        note: "A later app may know what it means.",
        pack: app({ settings: { colors: ["red"], tide: { high: 6 } } }),
        expect: { revision: 4, text: words },
      },
      ...[
        ["another-format", "", app({ format: 2 })],
        ["no-revision", "", app({ revision: undefined })],
        ["revision-zero", "", app({ revision: 0 })],
        ["short-hash", "", app({ files: { rules: { sha256: "abc", bytes: 5 } } })],
        ["text-list", "", app({ text: ["boat.name.nova"] })],
        ["words-text", "", app({ text: { en: "A new star" } })],
        ["empty-template", "", app({ text: { en: { "boat.name.nova": "" } } })],
        ["template-number", "", app({ text: { en: { "boat.name.nova": 5 } } })],
        ["settings-list", "", app({ settings: ["parking"] })],
      ].map(([id, note, pack]) => ({ id, note, pack, expect: null })),
    ],
    words: {
      catalog: {
        en: {
          "leave.in": "Leave in {m} {m|minute}",
          "leave.now": "Leave now",
          "@minute.one": "min",
          "@minute.other": "mins",
        },
        es: { "leave.in": "Sal en {m} min", "leave.now": "Sal ya" },
      },
      cases: [
        { lang: "en", key: "leave.now", template: "Go now", used: true, note: "" },
        { lang: "en", key: "leave.in", template: "{m|minute}: {m}. Go", used: true, note: "" },
        { lang: "en", key: "leave.in", template: "Go in {m}", used: true, note: "A form isn't needed." },
        { lang: "en", key: "leave.in", template: "Go soon", used: false, note: "The minutes are gone." },
        { lang: "en", key: "leave.in", template: "Go in {m} for {boat}", used: false, note: "The app gives no boat." },
        { lang: "en", key: "leave.in", template: "Go in {m} {m|hour}", used: false, note: "No such form." },
        { lang: "es", key: "leave.in", template: "Sal en {m} {m|minute}", used: false, note: "The form is English." },
        { lang: "en", key: "leave.now", template: "Go {now", used: false, note: "A stray brace." },
        { lang: "en", key: "boat.name.nova", template: "A new star", used: true, note: "A new key." },
        { lang: "en", key: "boat.name.nova", template: "{m} stars", used: false, note: "" },
        { lang: "en", key: "@minute.one", template: "minute", used: false, note: "Forms stay as they are." },
        { lang: "fr", key: "leave.now", template: "Partez", used: false, note: "" },
      ],
    },
    settings: [
      { id: "none", values: {}, expect: SETTINGS, note: "" },
      {
        id: "all",
        values: {
          bay3d: false,
          likelyBoat: false,
          parking: false,
          tripCheck: false,
          rating: false,
          ratingDays: 60,
          ratingAlerts: 1,
        },
        expect: {
          bay3d: false,
          likelyBoat: false,
          parking: false,
          tripCheck: false,
          rating: false,
          ratingDays: 60,
          ratingAlerts: 1,
        },
        note: "",
      },
      { id: "unknown", values: { tides: true, parking: false }, expect: { ...SETTINGS, parking: false }, note: "" },
      {
        id: "another-type",
        values: { parking: 0, rating: "false", bay3d: null, ratingDays: true, ratingAlerts: "9" },
        expect: SETTINGS,
        note: "",
      },
      { id: "too-low", values: { ratingDays: 0, ratingAlerts: 0 }, expect: SETTINGS, note: "" },
      { id: "too-high", values: { ratingDays: 61, ratingAlerts: 51 }, expect: SETTINGS, note: "" },
      { id: "part-days", values: { ratingDays: 7.5 }, expect: SETTINGS, note: "" },
    ],
  };
}

const ASK = { ask: true, afterMinutes: 5, title: "tripCheck.title", body: "tripCheck.payParking" };

/** What the apps take from a script's answers (docs/domain/content-packs.md, "The rules"). */
export function rulesFixtures() {
  const taken = (id, answer, note = "", expect = answer) => ({ id, note, answer, expect });
  const refused = (id, change, note = "") => ({ id, note, answer: change && { ...ASK, ...change }, expect: null });
  return {
    description:
      "The answers a downloaded rule may give (docs/domain/content-packs.md#the-rules). tripCheck: `answer` is what the script gave; `expect` is the decision used, or null: the built-in rule decides. A string key is one of the catalog's, and its template takes no more than the app gives it: `ferry` in a title, nothing in a body. The scripts' decisions themselves are pinned by trip-check/cases.json.",
    tripCheck: [
      taken("asks", ASK),
      taken("without-a-reminder", { ...ASK, body: null }),
      taken("at-the-departure", { ...ASK, afterMinutes: 0 }),
      taken("an-hour-later", { ...ASK, afterMinutes: 60 }),
      taken(
        "other-words",
        { ...ASK, title: "tripCheck.payParking", body: "tripCheck.made" },
        "Any string the app can fill.",
      ),
      taken("asks-nothing", { ask: false }),
      taken("newer-fields", { ...ASK, mood: "calm" }, "Left out.", ASK),
      refused("nothing", null),
      refused("no-ask", { ask: undefined }),
      refused("ask-text", { ask: "true" }),
      refused("before-the-boat", { afterMinutes: -1 }),
      refused("too-late", { afterMinutes: 61 }),
      refused("part-minutes", { afterMinutes: 2.5 }),
      refused("minutes-text", { afterMinutes: "5" }),
      refused("no-minutes", { afterMinutes: undefined }),
      refused("no-title", { title: null }),
      refused("words-for-a-title", { title: "Did you make it?" }, "Words come from the catalog."),
      refused("title-needs-more", { title: "boardingGate" }, "The app gives no gate."),
      refused("body-needs-more", { body: "tripCheck.title" }, "The app gives a body nothing."),
      refused("unknown-body", { body: "tripCheck.nova" }),
      refused("number-for-a-body", { body: 42 }),
    ],
  };
}
