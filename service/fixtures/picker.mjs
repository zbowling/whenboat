// The terminal picker's sheet, hand-written (docs/flows/terminal-picker.md).
//
// The list's sections, each row's second line, the part of the Bay the map
// opens on, which dots join into one, and where each name goes beside its dot.

const SF = "sf-ferry-building";
const TI = "treasure-island";
const SSF = "south-san-francisco";
const SEA = "alameda-seaplane";
const MAIN = "main-street-alameda";
const BOHOL = "alameda-bohol-circle";
const HARBOR = "harbor-bay";
const OAK = "oakland";
const JACK = "jack-london-water-shuttle";
const SAUS = "sausalito";
const VAL = "vallejo";

const areas = {
  sf: [SF, TI, SSF, "pier-41", "pier-48"],
  east: [SEA, MAIN, HARBOR, BOHOL, OAK, JACK],
  marin: [SAUS, "tiburon", "tiburon-21-main", "angel-island", "larkspur"],
  north: ["richmond", VAL, "mare-island"],
};

// Bends over the water, as [latitude, longitude], from a terminal toward the city.
const lanes = {
  larkspur: [
    [37.938, -122.47],
    [37.9, -122.43],
    [37.83, -122.405],
  ],
  vallejo: [
    [38.068, -122.245],
    [38.055, -122.29],
    [37.97, -122.4],
    [37.93, -122.428],
    [37.86, -122.395],
    [37.81, -122.387],
  ],
  "mare-island": [
    [38.085, -122.262],
    [38.068, -122.245],
    [38.055, -122.29],
    [37.97, -122.4],
    [37.93, -122.428],
    [37.86, -122.395],
    [37.81, -122.387],
  ],
  richmond: [
    [37.895, -122.372],
    [37.84, -122.387],
  ],
  tiburon: [
    [37.862, -122.455],
    [37.83, -122.42],
  ],
  "angel-island": [
    [37.872, -122.438],
    [37.862, -122.452],
    [37.83, -122.42],
  ],
  sausalito: [
    [37.85, -122.46],
    [37.82, -122.42],
  ],
  oakland: [
    [37.795, -122.3],
    [37.797, -122.335],
  ],
  "main-street-alameda": [
    [37.795, -122.3],
    [37.797, -122.335],
  ],
  "alameda-seaplane": [
    [37.77, -122.305],
    [37.768, -122.325],
  ],
  "harbor-bay": [
    [37.735, -122.28],
    [37.755, -122.34],
    [37.785, -122.378],
  ],
};
const south = [
  [37.795, -122.3],
  [37.797, -122.335],
  [37.77, -122.36],
  [37.69, -122.355],
];

const box = (x, y, w = 60, h = 16) => ({ x, y, w, h });

// A terminal at a point on screen; `gray` has no ferry from FROM.
const dot = (id, short, x, y, gray = false) => ({ id, short, x, y, reached: !gray });
const drawn = (ids, name, side, { many = false, open = true } = {}) => ({ ids, many, open, name, side });

export function pickerFixtures() {
  return {
    description:
      "The terminal picker (docs/flows/terminal-picker.md). sections(ids, near) → the list: `near` first in its own order, then each area with the terminals of `ids` it holds, in the order of `ids`, without the near ones; a terminal in no area is under `more`; an empty section is left out. goes(lang, names) → a row's second line, or an empty string with nowhere to go. opening(near, from, destinations, all) → the terminals the map opens on: to choose TO (`from` set), FROM and its destinations; to choose FROM, the near ones, else every one. groups(points, apart) → the dots, in screen points: each point starts as its own group, at the mean of its points; while two groups are closer than `apart`, the first such pair in order joins, the later into the earlier. labels(marks, dot, gap, width, height) → for each mark, in order, the first of below, right, left, above whose name box stays on the map and touches no dot and no name already placed, else null. lane(from, to) → the bends between two terminals, over the water (`config.lanes` runs toward the city's terminals, `config.south` toward South San Francisco); none when the way is straight. dots(lang, dots, from, selected, you) → the dots as drawn: terminals at the same spot are one place; `open` ones (`reached`, FROM, or the selected one) join by `groups`; the others join among themselves, and one closer than `apart` to an open dot is left out. `many` means more than one place. One place is named by its first terminal, two by both, more by the area of the first; a joined dot whose name has no room takes its first terminal's, and every name is placed again. `you` is a mark with no name, after the dots. A name is `charWidth` points per character wide, `textHeight` high. A name box is w × h, `gap` from the edge of a dot of radius `dot`.",
    config: { areas, lanes, south, city: [SF, "pier-41", "pier-48"], namesAtMost: 4, apart: 24 },
    sections: [
      {
        id: "location-off",
        ids: [SEA, HARBOR, SF, SAUS, VAL],
        near: [],
        sections: [
          ["sf", [SF]],
          ["east", [SEA, HARBOR]],
          ["marin", [SAUS]],
          ["north", [VAL]],
        ],
      },
      {
        id: "near-once",
        name: "A near terminal isn't listed again under its area.",
        ids: [BOHOL, SEA, HARBOR, MAIN, OAK, SF],
        near: [BOHOL, SEA, MAIN, HARBOR],
        sections: [
          ["near", [BOHOL, SEA, MAIN, HARBOR]],
          ["sf", [SF]],
          ["east", [OAK]],
        ],
      },
      {
        id: "a-terminal-no-area-knows",
        ids: [SF, "berkeley"],
        near: [],
        sections: [
          ["sf", [SF]],
          ["more", ["berkeley"]],
        ],
      },
      { id: "near-but-not-listed", ids: [SF], near: [OAK], sections: [["sf", [SF]]] },
      { id: "no-terminals", ids: [], near: [], sections: [] },
    ],
    goes: [
      { id: "one", lang: "en", names: ["San Francisco"], text: "Ferries to San Francisco" },
      {
        id: "three",
        lang: "en",
        names: ["Alameda Seaplane", "Oakland", "Vallejo"],
        text: "Ferries to Alameda Seaplane, Oakland and Vallejo",
      },
      { id: "four", lang: "en", names: ["A", "B", "C", "D"], text: "Ferries to A, B, C and D" },
      { id: "five-are-counted", lang: "en", names: ["A", "B", "C", "D", "E"], text: "Ferries to 5 terminals" },
      { id: "nowhere", lang: "en", names: [], text: "" },
      { id: "es", lang: "es", names: ["San Francisco", "Oakland"], text: "Ferries a San Francisco y Oakland" },
      { id: "zh-Hant", lang: "zh-Hant", names: ["San Francisco", "Oakland"], text: "渡輪開往San Francisco和Oakland" },
    ],
    opening: [
      {
        id: "near-the-rider",
        near: [BOHOL, SEA],
        from: null,
        destinations: [],
        all: [SF, BOHOL, SEA, VAL],
        ids: [BOHOL, SEA],
      },
      { id: "not-placed", near: [], from: null, destinations: [], all: [SF, VAL], ids: [SF, VAL] },
      {
        id: "going-to",
        near: [BOHOL, SEA],
        from: SF,
        destinations: [OAK, VAL],
        all: [SF, OAK, VAL, BOHOL, SEA],
        ids: [SF, OAK, VAL],
      },
      { id: "going-to-nowhere-known", near: [], from: SF, destinations: [], all: [SF, VAL], ids: [SF, VAL] },
    ],
    lane: [
      {
        id: "to-the-city",
        from: "sausalito",
        to: SF,
        bends: [
          [37.85, -122.46],
          [37.82, -122.42],
        ],
      },
      {
        id: "from-the-city",
        from: SF,
        to: "sausalito",
        bends: [
          [37.82, -122.42],
          [37.85, -122.46],
        ],
      },
      {
        id: "to-another-city-pier",
        from: OAK,
        to: "pier-41",
        bends: [
          [37.795, -122.3],
          [37.797, -122.335],
        ],
      },
      {
        id: "south",
        from: OAK,
        to: SSF,
        bends: [
          [37.795, -122.3],
          [37.797, -122.335],
          [37.77, -122.36],
          [37.69, -122.355],
        ],
      },
      {
        id: "from-the-south",
        from: SSF,
        to: OAK,
        bends: [
          [37.69, -122.355],
          [37.77, -122.36],
          [37.797, -122.335],
          [37.795, -122.3],
        ],
      },
      { id: "straight", from: TI, to: SF, bends: [] },
      { id: "neither-in-the-city", from: OAK, to: MAIN, bends: [] },
      { id: "the-city-to-the-south", from: SF, to: SSF, bends: [] },
    ],
    groups: [
      {
        id: "apart",
        points: [
          [OAK, 10, 10],
          [JACK, 34, 10],
        ],
        groups: [
          { ids: [OAK], x: 10, y: 10 },
          { ids: [JACK], x: 34, y: 10 },
        ],
      },
      {
        id: "two-join",
        points: [
          [OAK, 10, 10],
          [JACK, 30, 20],
        ],
        groups: [{ ids: [OAK, JACK], x: 20, y: 15 }],
      },
      {
        id: "measured-from-the-middle",
        name: "The third is near the second, not the two joined: it stays its own.",
        points: [
          [OAK, 0, 0],
          [JACK, 20, 0],
          [MAIN, 40, 0],
        ],
        groups: [
          { ids: [OAK, JACK], x: 10, y: 0 },
          { ids: [MAIN], x: 40, y: 0 },
        ],
      },
      {
        id: "a-joined-dot-joins-again",
        name: "The third is far from the first, but near the two joined.",
        points: [
          [OAK, 0, 0],
          [JACK, 20, 0],
          [MAIN, 28, 0],
        ],
        groups: [{ ids: [OAK, JACK, MAIN], x: 16, y: 0 }],
      },
      {
        id: "two-joined-dots-join",
        points: [
          [OAK, 0, 0],
          [JACK, 22, 0],
          [MAIN, 22, 20],
          [SEA, 0, 20],
        ],
        groups: [{ ids: [OAK, JACK, MAIN, SEA], x: 11, y: 10 }],
      },
      {
        id: "one-place",
        points: [
          ["tiburon", 5, 5],
          ["tiburon-21-main", 5, 5],
        ],
        groups: [{ ids: ["tiburon", "tiburon-21-main"], x: 5, y: 5 }],
      },
    ],
    dots: {
      dot: 10,
      gap: 3,
      width: 300,
      height: 200,
      charWidth: 6,
      textHeight: 16,
      cases: [
        {
          id: "gray-never-joins",
          name: "One too close to a dot with a ferry is left out; one on its own is drawn.",
          from: SF,
          selected: null,
          you: null,
          dots: [
            dot(OAK, "Oakland", 100, 50),
            dot(JACK, "Jack London", 110, 50, true),
            dot(VAL, "Vallejo", 200, 50, true),
          ],
          drawn: [drawn([OAK], "Oakland", "below"), drawn([VAL], "Vallejo", "below", { open: false })],
        },
        {
          id: "gray-joins-gray",
          from: SF,
          selected: null,
          you: null,
          dots: [dot(OAK, "Oakland", 100, 50, true), dot(JACK, "Jack London", 110, 50, true)],
          drawn: [drawn([OAK, JACK], "Oakland and Jack London", "below", { many: true, open: false })],
        },
        {
          id: "from-joins-its-ferries",
          from: SF,
          selected: null,
          you: null,
          dots: [dot(SF, "San Francisco", 100, 50, true), dot(OAK, "Oakland", 120, 50)],
          drawn: [drawn([SF, OAK], "San Francisco and Oakland", "below", { many: true })],
        },
        {
          id: "the-selected-one-is-never-gray",
          from: SF,
          selected: VAL,
          you: null,
          dots: [dot(VAL, "Vallejo", 100, 50, true)],
          drawn: [drawn([VAL], "Vallejo", "below")],
        },
        {
          id: "three-take-the-area",
          from: null,
          selected: null,
          you: null,
          dots: [dot(OAK, "Oakland", 100, 50), dot(JACK, "Jack London", 110, 50), dot(MAIN, "Main Street", 105, 60)],
          drawn: [drawn([OAK, JACK, MAIN], "Alameda and Oakland", "below", { many: true })],
        },
        {
          id: "no-room-for-both-names",
          from: null,
          selected: null,
          you: null,
          dots: [dot(SF, "San Francisco", 30, 50), dot(TI, "Treasure Island", 50, 50), dot(VAL, "Vallejo", 150, 50)],
          drawn: [drawn([SF, TI], "San Francisco", "below", { many: true }), drawn([VAL], "Vallejo", "below")],
        },
        {
          id: "two-docks-at-one-spot",
          from: null,
          selected: null,
          you: null,
          dots: [dot("tiburon", "Tiburon", 100, 50), dot("tiburon-21-main", "Tiburon 21 Main", 100, 50)],
          drawn: [drawn(["tiburon", "tiburon-21-main"], "Tiburon", "below")],
        },
        {
          id: "off-the-rider",
          from: null,
          selected: null,
          you: [100, 75],
          dots: [dot(VAL, "Vallejo", 100, 50)],
          drawn: [drawn([VAL], "Vallejo", "right")],
        },
      ],
    },
    labels: {
      dot: 8,
      gap: 4,
      width: 300,
      height: 200,
      cases: [
        { id: "below", marks: [box(150, 100)], sides: ["below"] },
        { id: "right-at-the-bottom", marks: [box(150, 190)], sides: ["right"] },
        { id: "left-in-the-corner", marks: [box(290, 190)], sides: ["left"] },
        { id: "right-of-a-dot-below-it", marks: [box(150, 100), box(150, 120)], sides: ["right", "below"] },
        { id: "no-room", marks: [box(20, 190, 300)], sides: [null] },
        { id: "above-when-the-sides-are-taken", marks: [box(150, 184, 200)], sides: ["above"] },
        { id: "touching-is-not-over", marks: [box(100, 100), box(160, 100)], sides: ["below", "below"] },
        { id: "a-name-gives-way-to-the-one-before", marks: [box(100, 100), box(140, 100)], sides: ["below", "right"] },
      ],
    },
  };
}
