// live-map/berths.json: where a boat lies at each dock on the 3D Bay
// (docs/design/studies/bay/README.md).
//
// Hand-written, like everything build.mjs emits. A table millimetre is 36 m.
// On the table a degree north is 3,090 mm and a degree east 2,440 mm.

// Measured on the models (docs/design/studies/bay/models.py). Sides with a
// ramp, a pier or the shore in the way are left out, and so is the one at the
// Ferry Building that the south wall hides.
const FLOATS = [
  { at: "alameda-bohol-circle", lat: 37.79231, lon: -122.27866, way: 99, half: 0.18, length: 2.29, sides: [-1], end: false, reach: 0.4 },
  { at: "alameda-seaplane", lat: 37.77723, lon: -122.29951, way: 273, half: 0.31, length: 1.54, sides: [-1, 1], end: true, reach: 0.7 },
  { at: "angel-island", lat: 37.8687, lon: -122.43551, way: 337, half: 0.16, length: 1.16, sides: [-1], end: false, reach: 0.4 },
  { at: "angel-island", lat: 37.86821, lon: -122.43521, way: 182, half: 0.19, length: 1.08, sides: [1], end: false, reach: 0.4 },
  { at: "harbor-bay", lat: 37.73616, lon: -122.25754, way: 229, half: 0.28, length: 1.32, sides: [-1, 1], end: true, reach: 0.4 },
  { at: "jack-london-water-shuttle", lat: 37.79377, lon: -122.27797, way: 207, half: 0.19, length: 1.32, sides: [-1, 1], end: true, reach: 0.4 },
  { at: "larkspur", lat: 37.94425, lon: -122.50829, way: 133, half: 0.27, length: 1.22, sides: [-1], end: false, reach: 0.4 },
  { at: "main-street-alameda", lat: 37.79144, lon: -122.29473, way: 260, half: 0.28, length: 1.38, sides: [1], end: false, reach: 0.7 },
  { at: "mare-island", lat: 38.10114, lon: -122.26881, way: 142, half: 0.28, length: 1.38, sides: [-1], end: false, reach: 0.4 },
  { at: "oakland", lat: 37.79422, lon: -122.28026, way: 207, half: 0.35, length: 1.35, sides: [-1, 1], end: true, reach: 0.4 },
  { at: "richmond", lat: 37.90888, lon: -122.35943, way: 270, half: 0.28, length: 1.43, sides: [-1], end: false, reach: 0 },
  { at: "sausalito", lat: 37.85617, lon: -122.47752, way: 100, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 0.7 },
  { at: "sf-ferry-building", lat: 37.79691, lon: -122.39311, way: 54, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 1.1 },
  { at: "sf-ferry-building", lat: 37.79524, lon: -122.39137, way: 54, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 1.1 },
  { at: "sf-ferry-building", lat: 37.79487, lon: -122.39104, way: 54, half: 0.3, length: 1.54, sides: [-1, 1], end: true, reach: 1.1 },
  { at: "sf-ferry-building", lat: 37.79451, lon: -122.3907, way: 54, half: 0.3, length: 1.54, sides: [-1], end: true, reach: 1.1 },
  { at: "sf-ferry-building", lat: 37.79604, lon: -122.39269, way: 47, half: 0.2, length: 1.08, sides: [-1], end: false, reach: 0.7 },
  { at: "sf-ferry-building", lat: 37.79631, lon: -122.39194, way: 101, half: 0.2, length: 1.08, sides: [-1], end: false, reach: 0.7 },
  { at: "south-san-francisco", lat: 37.66379, lon: -122.37729, way: 0, half: 0.31, length: 1.54, sides: [-1, 1], end: true, reach: 0 },
  { at: "tiburon", lat: 37.87244, lon: -122.45567, way: 127, half: 0.24, length: 1.46, sides: [1], end: false, reach: 0 },
  { at: "tiburon", lat: 37.8726, lon: -122.4553, way: 187, half: 0.2, length: 0.97, sides: [-1], end: false, reach: 0 },
  { at: "vallejo", lat: 38.09986, lon: -122.26314, way: 236, half: 0.34, length: 1.43, sides: [-1, 1], end: true, reach: 0.7 },
  { at: "weta-alameda", lat: 37.77034, lon: -122.3002, way: 273, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
  { at: "weta-alameda", lat: 37.7703, lon: -122.29947, way: 93, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
  { at: "weta-alameda", lat: 37.77078, lon: -122.30017, way: 273, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
  { at: "weta-alameda", lat: 37.77074, lon: -122.29944, way: 93, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
  { at: "weta-alameda", lat: 37.77121, lon: -122.30014, way: 273, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
  { at: "weta-alameda", lat: 37.77118, lon: -122.2994, way: 93, half: 0.14, length: 1.53, sides: [-1, 1], end: true, reach: 0 },
];

// A float whose ramp comes in from the south, one with a ramp along its west side.
const PIER = { at: "pier", lat: 37.9, lon: -122.4, way: 0, half: 0.3, length: 1.5, sides: [-1, 1], end: true, reach: 0 };
const QUAY = { at: "quay", lat: 37.95, lon: -122.45, way: 90, half: 0.2, length: 1.5, sides: [1], end: false, reach: 0.5 };

const docked = (name, at, lat, lon) => ({ name, state: "docked", at, lat, lon, speedKnots: 0 });
const moving = (name, speedKnots, lat, lon) => ({ name, state: "underway", at: null, lat, lon, speedKnots });

export function liveBerthFixtures() {
  return {
    description:
      "The 3D Bay's docks are drawn larger than scale, so a boat at one lies beside its float, not at its reported place. `floats`: `way` is the float's long side in degrees from north, pointing off shore when `end` is true (the ramp comes in at the other end). `half` (half its width) and `length` are in table millimetres. `sides` are the free ones: 1 is right of `way`, -1 left. `reach` is how far the boat's middle lies along `way` from the float's, at least, so that roofs and pilings hide less of it. place(float, side, row, length): the middle of a boat drawn `length` mm long. Its beam is 0.3 of that. From afar boats are drawn far longer than any dock, so a length past 3.2 mm counts as 3.2 and the boat stays by its float. It lies 0.15 mm off the float, or off the boat inside it (row 1, 2), and at an `end` float a boat longer than the float reaches off shore, not ashore. moor(boats, held): each boat's berth, or null for its reported place. A docked boat takes a berth of its terminal at most 150 m from its report. One under way at 8 knots or less, or with no speed, takes any berth at most 40 m away: the shuttle crosses a 250 m channel slowly. A stopped one takes any at most 90 m away. Distances are to a 1.14 mm (41 m) boat's place there. A boat keeps the berth it holds while that is in reach. The rest choose in order of name: the nearest free berth beside a float, then in row 1, then row 2. `float` is an index into the floats given.",
    floats: FLOATS,
    place: {
      floats: [PIER, QUAY],
      cases: [
        // 0.3 + 0.15 + 0.15 = 0.6 mm east.
        { id: "beside", float: 0, side: 1, row: 0, length: 1, expect: { lat: 37.9, lon: -122.399754 } },
        { id: "other-side", float: 0, side: -1, row: 0, length: 1, expect: { lat: 37.9, lon: -122.400246 } },
        // 0.3 + 0.15 + 0.45 = 0.9 mm east, and (3 - 1.5) / 2 = 0.75 mm north.
        { id: "a-long-boat-reaches-off-shore", float: 0, side: 1, row: 0, length: 3, expect: { lat: 37.900243, lon: -122.399631 } },
        // 0.3 + 0.15 + 0.48 = 0.93 mm east, and (3.2 - 1.5) / 2 = 0.85 mm north.
        { id: "from-afar", float: 0, side: 1, row: 0, length: 88, expect: { lat: 37.900275, lon: -122.399619 } },
        // 0.6 + 0.3 + 0.15 = 1.05 mm east.
        { id: "outside-another", float: 0, side: 1, row: 1, length: 1, expect: { lat: 37.9, lon: -122.39957 } },
        // Right of east is south: 0.2 + 0.15 + 0.45 = 0.8 mm. The quay's reach is 0.5 mm east.
        { id: "along-a-quay", float: 1, side: 1, row: 0, length: 3, expect: { lat: 37.949741, lon: -122.449795 } },
      ],
    },
    moor: {
      floats: [PIER, QUAY],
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
        // 33 m north of the berth and 18 m east of it.
        {
          id: "coming-alongside",
          boats: [moving("Argo", 5, 37.9003, -122.40005)],
          expect: { Argo: { float: 0, side: -1, row: 0 } },
        },
        // 67 m north of the berth and 18 m east of it.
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
