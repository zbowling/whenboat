// live-map/berths.json: where a boat lies at each dock on the 3D Bay
// (docs/design/studies/bay/README.md).
//
// Hand-written, like everything build.mjs emits. A table millimetre is 36 m.
// On the table a degree north is 3,090 mm and a degree east 2,440 mm.

// A float whose ramp comes in from the south, one with a ramp along its west side.
const PIER = { at: "pier", lat: 37.9, lon: -122.4, way: 0, half: 0.3, length: 1.5, sides: [-1, 1], end: true, reach: 0 };
const QUAY = { at: "quay", lat: 37.95, lon: -122.45, way: 90, half: 0.2, length: 1.5, sides: [1], end: false, reach: 0.5 };

// A pier with room for one boat to the west and two to the east.
const SLIP = { ...PIER, at: "slip", lat: 37.85, rows: [1, 2] };

// A pier 1 mm east of the first: their boats' water overlaps.
const NEXT = { ...PIER, at: "next", lon: -122.39959 };

const docked = (name, at, lat, lon) => ({ name, state: "docked", at, lat, lon, speedKnots: 0 });
const moving = (name, speedKnots, lat, lon) => ({ name, state: "underway", at: null, lat, lon, speedKnots });

export function liveBerthFixtures() {
  return {
    description:
      "The 3D Bay's docks and boats are drawn 1.35 times larger than the map, so a boat at a dock lies beside its float, not at its reported place. A float's `way` is its long side in degrees from north, pointing off shore when `end` is true (the ramp comes in at the other end). `half` (half its width) and `length` are in table millimetres. `sides` are the free ones: 1 is right of `way`, -1 left. `rows` is how many boats deep each of them can hold; without it, 3. `reach` is how far the boat's middle lies along `way` from the float's, at least, so that roofs and pilings hide less of it. place(float, side, row, length, beam): the middle of a boat `length` mm long whose beam is `beam` of that. It lies 0.17 mm off the float, clear of its pilings. Each row further out (1, 2) is 0.46 mm, the widest hull, and 0.17 mm more. At an `end` float a boat longer than the float reaches off shore, not ashore. moor(boats, held): each boat's berth, or null for its reported place. A docked boat takes a berth of its terminal at most 150 m from its report. One under way at 8 knots or less, or with no speed, takes any berth at most 40 m away: the shuttle crosses a 250 m channel slowly. A stopped one takes any at most 90 m away. Distances are to the place there of a boat 1.54 mm (41 m, at 1.35 times the map) long with a beam of 0.3. A boat keeps the berth it holds while that is in reach. The rest choose in order of name: the nearest free berth beside a float, then in row 1, then row 2. `float` is an index into the floats given. clear(at, bearing, length, beam): where a boat with no berth is drawn. Its middle keeps out of a zone around each float, along and across its `way`: 0.17 mm more than the float on every side, and half of what the boat takes up in that direction when it points along `bearing`. The zone goes 1 mm further where the ramp is: behind an `end` float, and on the closed side of one that isn't. A boat in a zone goes to the nearest place outside every zone, over a side where boats can lie or an end without a ramp. pilot(from, to, fraction, bearing, length, beam): where a boat is drawn part of the way through a glide, by distance, when it has turned to `bearing`. It goes straight, or around the corners of a zone in the way: those at the open end of an `end` float, or along the open side of another. Then it moves aside as clear does, but at most 0.5 mm. A float whose zone holds the start or the end does neither: a berth can lie that close to the next float.",
    place: {
      floats: [PIER, QUAY],
      cases: [
        // 0.3 + 0.17 + 0.15 = 0.62 mm east.
        { id: "beside", float: 0, side: 1, row: 0, length: 1, beam: 0.3, expect: { lat: 37.9, lon: -122.399746 } },
        { id: "other-side", float: 0, side: -1, row: 0, length: 1, beam: 0.3, expect: { lat: 37.9, lon: -122.400254 } },
        // 0.3 + 0.17 + 0.1 = 0.57 mm east.
        { id: "a-slim-hull-lies-closer", float: 0, side: 1, row: 0, length: 1, beam: 0.2, expect: { lat: 37.9, lon: -122.399766 } },
        // 0.3 + 0.17 + 0.45 = 0.92 mm east, and (3 - 1.5) / 2 = 0.75 mm north.
        { id: "a-long-boat-reaches-off-shore", float: 0, side: 1, row: 0, length: 3, beam: 0.3, expect: { lat: 37.900243, lon: -122.399623 } },
        // 0.62 + 0.46 + 0.17 = 1.25 mm east.
        { id: "outside-another", float: 0, side: 1, row: 1, length: 1, beam: 0.3, expect: { lat: 37.9, lon: -122.399488 } },
        // Right of east is south: 0.2 + 0.17 + 0.45 = 0.82 mm. The quay's reach is 0.5 mm east.
        { id: "along-a-quay", float: 1, side: 1, row: 0, length: 3, beam: 0.3, expect: { lat: 37.949735, lon: -122.449795 } },
      ],
    },
    // The boats here are 1 mm long and 0.3 mm wide. Along the pier a zone is 0.3 + 0.17 + 0.15 = 0.62 mm to each side
    // and 0.75 + 0.17 + 0.5 = 1.42 mm to the front.
    clear: {
      floats: [PIER, QUAY],
      cases: [
        { id: "open-water", lat: 37.92, lon: -122.42, bearing: 0, length: 1, beam: 0.3, expect: { lat: 37.92, lon: -122.42 } },
        // 0.2 mm east of the middle.
        { id: "on-the-float", lat: 37.9, lon: -122.399918, bearing: 0, length: 1, beam: 0.3, expect: { lat: 37.9, lon: -122.399746 } },
        // Across the pier it takes up 1 mm: 0.3 + 0.17 + 0.5 = 0.97 mm east.
        { id: "a-boat-lying-across", lat: 37.9, lon: -122.399918, bearing: 90, length: 1, beam: 0.3, expect: { lat: 37.9, lon: -122.399602 } },
        // 1.3 mm north goes to 1.42.
        { id: "past-the-open-end", lat: 37.900421, lon: -122.39998, bearing: 0, length: 1, beam: 0.3, expect: { lat: 37.90046, lon: -122.39998 } },
        // 2 mm south of the middle and 0.2 mm west: the ramp's water ends 2.42 mm south.
        { id: "on-the-ramp", lat: 37.899353, lon: -122.400082, bearing: 0, length: 1, beam: 0.3, expect: { lat: 37.899353, lon: -122.400254 } },
        // 2.5 mm south.
        { id: "behind-the-ramp", lat: 37.899191, lon: -122.400082, bearing: 0, length: 1, beam: 0.3, expect: { lat: 37.899191, lon: -122.400082 } },
        // 0.8 mm north of the quay, on its closed side. South is 0.2 + 0.17 + 0.15 = 0.52 mm from the middle, 1.32 mm away; an end is 1.42.
        { id: "behind-a-quay", lat: 37.950259, lon: -122.45, bearing: 90, length: 1, beam: 0.3, expect: { lat: 37.949832, lon: -122.45 } },
        // 1.2 mm east: the end is 0.22 mm away.
        { id: "behind-a-quay-near-its-end", lat: 37.950259, lon: -122.449508, bearing: 90, length: 1, beam: 0.3, expect: { lat: 37.950259, lon: -122.449418 } },
        // 0.5 mm east of the pier, 0.5 mm west of the next. East of the pier is the next one's water. West of it is 1.12 mm away, north 1.42.
        { id: "no-room-between-two", floats: [PIER, NEXT], lat: 37.9, lon: -122.399795, bearing: 0, length: 1, beam: 0.3, expect: { lat: 37.9, lon: -122.400254 } },
      ],
    },
    pilot: {
      floats: [PIER, QUAY],
      cases: [
        {
          id: "straight-over-open-water",
          from: { lat: 37.92, lon: -122.42, bearing: 0 },
          to: { lat: 37.922, lon: -122.424, bearing: 0 },
          fraction: 0.25, bearing: 0, length: 1, beam: 0.3,
          expect: { lat: 37.9205, lon: -122.421 },
        },
        // From 0.732 mm west to 0.732 mm east by the corners 0.62 mm to each side and 1.42 mm north: 1.424 + 1.24 + 1.424 mm.
        // Halfway is the middle of the open end.
        {
          id: "around-the-open-end",
          from: { lat: 37.9, lon: -122.4003, bearing: 0 },
          to: { lat: 37.9, lon: -122.3997, bearing: 0 },
          fraction: 0.5, bearing: 0, length: 1, beam: 0.3,
          expect: { lat: 37.90046, lon: -122.4 },
        },
        // A quarter is 1.022 mm, 0.718 of the first leg: 0.652 mm west and 1.019 mm north.
        {
          id: "up-to-the-corner",
          from: { lat: 37.9, lon: -122.4003, bearing: 0 },
          to: { lat: 37.9, lon: -122.3997, bearing: 0 },
          fraction: 0.25, bearing: 0, length: 1, beam: 0.3,
          expect: { lat: 37.90033, lon: -122.400267 },
        },
        // From 2 mm west to the open side, 0.6 mm south and 0.5 mm east, by the corner 0.52 mm south and 1.42 mm west:
        // 0.779 + 1.922 mm. A fifth is 0.693 of the first leg: 0.361 mm south and 1.598 mm west.
        {
          id: "around-the-end-of-a-quay",
          from: { lat: 37.95, lon: -122.45082, bearing: 90 },
          to: { lat: 37.949806, lon: -122.449795, bearing: 90 },
          fraction: 0.2, bearing: 90, length: 1, beam: 0.3,
          expect: { lat: 37.949883, lon: -122.450655 },
        },
        // Halfway around, the boat takes up (0.707 + 0.212) / 2 = 0.46 mm: 0.3 + 0.17 + 0.46 = 0.93 mm east, not 0.77.
        {
          id: "swinging-out-of-a-berth",
          from: { lat: 37.9, lon: -122.39974, bearing: 0 },
          to: { lat: 37.9, lon: -122.39918, bearing: 90 },
          fraction: 0.1, bearing: 45, length: 1, beam: 0.3,
          expect: { lat: 37.9, lon: -122.399619 },
        },
        // The end is in both piers' water.
        {
          id: "into-a-narrow-slip",
          floats: [PIER, NEXT],
          from: { lat: 37.900809, lon: -122.399795, bearing: 0 },
          to: { lat: 37.9, lon: -122.399795, bearing: 0 },
          fraction: 0.5, bearing: 0, length: 1, beam: 0.3,
          expect: { lat: 37.900405, lon: -122.399795 },
        },
      ],
    },
    moor: {
      floats: [PIER, QUAY, SLIP],
      cases: [
        {
          id: "the-nearer-side",
          boats: [docked("Argo", "pier", 37.9, -122.3999)],
          expect: { Argo: { float: 0, side: 1, row: 0 } },
        },
        {
          id: "two-boats-take-a-side-each",
          boats: [docked("Argo", "pier", 37.9, -122.3999), docked("Lyra", "pier", 37.9, -122.3998)],
          expect: { Argo: { float: 0, side: 1, row: 0 }, Lyra: { float: 0, side: -1, row: 0 } },
        },
        {
          id: "a-third-lies-outside",
          boats: [
            docked("Argo", "pier", 37.9, -122.3999),
            docked("Lyra", "pier", 37.9, -122.4001),
            docked("Vela", "pier", 37.9, -122.3999),
          ],
          expect: {
            Argo: { float: 0, side: 1, row: 0 },
            Lyra: { float: 0, side: -1, row: 0 },
            Vela: { float: 0, side: 1, row: 1 },
          },
        },
        {
          id: "no-deeper-than-there-is-room",
          boats: ["Argo", "Lyra", "Pyxis", "Vela"].map((name) => docked(name, "slip", 37.85, -122.4001)),
          expect: {
            Argo: { float: 2, side: -1, row: 0 },
            Lyra: { float: 2, side: 1, row: 0 },
            Pyxis: { float: 2, side: 1, row: 1 },
            Vela: null,
          },
        },
        {
          id: "a-boat-keeps-its-side",
          boats: [docked("Argo", "pier", 37.9, -122.3999)],
          held: { Argo: { float: 0, side: -1, row: 0 } },
          expect: { Argo: { float: 0, side: -1, row: 0 } },
        },
        {
          id: "a-held-berth-is-not-free",
          boats: [docked("Argo", "pier", 37.9, -122.3999), docked("Vela", "pier", 37.9, -122.3999)],
          held: { Vela: { float: 0, side: 1, row: 0 } },
          expect: { Argo: { float: 0, side: -1, row: 0 }, Vela: { float: 0, side: 1, row: 0 } },
        },
        // 0.002 degrees north is 222 m.
        {
          id: "docked-too-far-from-the-float",
          boats: [docked("Argo", "pier", 37.902, -122.4)],
          expect: { Argo: null },
        },
        // The boat is at the pier, but reports the quay.
        { id: "only-its-own-terminal", boats: [docked("Argo", "quay", 37.9, -122.4)], expect: { Argo: null } },
        // 33 m north of the berth and 21 m east of it.
        {
          id: "coming-alongside",
          boats: [moving("Argo", 5, 37.9003, -122.40005)],
          expect: { Argo: { float: 0, side: -1, row: 0 } },
        },
        // 66 m north of the berth and 21 m east of it.
        { id: "crossing-slowly", boats: [moving("Argo", 5, 37.9006, -122.40005)], expect: { Argo: null } },
        {
          id: "stopped-off-the-dock",
          boats: [{ ...moving("Argo", 0, 37.9006, -122.40005), state: "stopped" }],
          expect: { Argo: { float: 0, side: -1, row: 0 } },
        },
        { id: "passing-at-speed", boats: [moving("Argo", 9, 37.9003, -122.4)], expect: { Argo: null } },
        // 0.001 degrees north is 111 m.
        { id: "slow-but-not-near", boats: [moving("Argo", 5, 37.901, -122.4)], expect: { Argo: null } },
      ],
    },
  };
}
