// content/bay.json and content/region.json: the packs' indexes (docs/domain/content-packs.md), by hand.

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
const PACK = {
  format: 1,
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
  docks: [DOCK],
  headings: { pier: 90 },
  places: [{ id: "oracle-park", name: "Oracle Park", lat: 37.7785, lon: -122.3866 }],
};
/** PACK with some fields changed; `undefined` takes one out. */
const pack = (change) => JSON.parse(JSON.stringify({ ...PACK, ...change }));
const file = (name, change) => pack({ files: { ...PACK.files, [name]: change && { ...PACK.files.ferry, ...change } } });
const dock = (change) => pack({ docks: [{ ...DOCK, ...change }] });

export function contentFixtures() {
  return {
    description:
      "The Bay pack's index (docs/domain/content-packs.md). read(index) → the pack, or null when any of it is wrong: `expect` lists what a reader must hold. Fields a reader doesn't know are ignored, and a table that isn't there is empty. model(boat name) → the model that draws it. use(bundled, saved) → which copy is drawn. download(current, offered) → whether to fetch the offered pack. need(files, held) → the files to fetch, by hash.",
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
          docks: 1,
          headings: { pier: 90 },
          places: ["oracle-park"],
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
          docks: 1,
          headings: { pier: 90 },
          places: ["oracle-park"],
        },
      },
      {
        id: "no-tables",
        note: "Models alone are enough.",
        pack: pack({ layers: undefined, boats: undefined, docks: undefined, headings: undefined, places: undefined }),
        expect: {
          revision: 7,
          land: "bay",
          models: ["bay", "ferry", "gemini", "selection"],
          layers: {},
          docks: 0,
          headings: {},
          places: [],
        },
      },
      ...[
        ["another-format", "A breaking change has a new format number.", pack({ format: 2 })],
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
        ["boat-that-is-the-land", "", pack({ boats: { pisces: "bay" } })],
        ["boat-that-is-the-ring", "", pack({ boats: { pisces: "selection" } })],
        ["dock-with-a-far-side", "", dock({ sides: [-9223372036854775808] })],
        ["layer-text", "", pack({ layers: { trees: "far" } })],
        ["boats-list", "", pack({ boats: ["pisces"] })],
        ["dock-without-a-place", "", dock({ lat: undefined })],
        ["dock-off-the-globe", "", dock({ lat: 97 })],
        ["dock-without-sides", "", dock({ sides: [] })],
        ["dock-with-a-third-side", "", dock({ sides: [-1, 2] })],
        ["dock-with-no-width", "", dock({ half: 0 })],
        ["dock-with-no-length", "", dock({ length: 0 })],
        ["heading-text", "", pack({ headings: { pier: "north" } })],
        ["place-without-a-name", "", pack({ places: [{ id: "pier-48", lat: 37.7, lon: -122.3 }] })],
      ].map(([id, note, pack]) => ({ id, note, pack, expect: null })),
    ],
    model: {
      pack: pack({ boats: { pisces: "gemini", vela: "pyxis" } }),
      cases: [
        { name: "Pisces", model: "gemini", note: "" },
        { name: "  mv PISCES ", model: "gemini", note: "" },
        { name: "Vela", model: "ferry", note: "Its model isn't in the pack." },
        { name: "Unknown", model: "ferry", note: "" },
        { name: "", model: "ferry", note: "" },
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
