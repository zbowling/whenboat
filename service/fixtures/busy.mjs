// busy/cases.json: how full a boat usually is (docs/flows/how-full.md).
//
// Hand-written, like everything build.mjs emits. Every count is invented, and
// `n-dock`, `s-dock` and `e-dock` are no real terminals.

/** Eight Wednesdays, without the holiday on Nov 11. */
const ON = [
  "2026-10-14",
  "2026-10-21",
  "2026-10-28",
  "2026-11-04",
  "2026-11-18",
  "2026-12-02",
  "2026-12-09",
  "2026-12-16",
];

/** The 8:30 on Wednesdays: 1,400 people over 8 trips, an average of 175. */
const trip = (over = {}) => ({
  from: "n-dock",
  to: ["s-dock"],
  departs: "08:30",
  day: 3,
  on: ON,
  people: [193, 178, 215, 31, 130, 246, 202, 205],
  bikes: [46, 32, 40, 5, 18, 25, 54, 46],
  usualBoat: { people: 400, bikes: 50 },
  ...over,
});
const doc = (over = {}) => ({
  apiVersion: 1,
  region: "demo",
  timeZone: "America/Los_Angeles",
  synthetic: false,
  source: "Demo Ferry",
  from: "2023-01-02",
  to: "2026-12-20",
  notOn: ["2027-01-01"],
  trips: [trip()],
  ...over,
});
/** Eight trips with the same count. */
const flat = (n) => Array(8).fill(n);
const people = (n, over = {}) => doc({ trips: [trip({ people: flat(n), bikes: flat(0), ...over })] });

const SMALL = { people: 320, bikes: 25 };
const BIG = { people: 400, bikes: 50 };
const HUNDRED = { people: 100, bikes: 10 };
const WED = "2026-12-30T08:30:00-08:00";

const c = (id, note, over, expect) => ({
  id,
  note,
  doc: doc(),
  from: "n-dock",
  to: "s-dock",
  departure: WED,
  boat: SMALL,
  expect,
  ...over,
});

export function busyFixtures() {
  const bikes = (n, spots, whose = "This boat") => ({
    title: "Bike parking often runs out",
    detail: `${n} of the last 8 trips had ${spots} bikes or more. ${whose} has ${spots} spots.`,
  });
  return {
    description:
      "How full a boat usually is, from past counts (docs/flows/how-full.md). busyText(doc, from, to, departure, boat, lang) → text or null; `departure` is the scheduled time, `boat` the likely boat's { people, bikes } or null when it isn't known. The trip is the one listed with the same `from`, `to` among its `to`, and the departure's local weekday and time. Average people = sum ÷ trips; percent = average ÷ the boat's people, rounded half up, at most 100. A boat that isn't known, or without both numbers, counts as the trip's `usualBoat`. Levels: under 15 empty, under 50 room, under 80 busier, else almost full. `icons` of 10 and `row.icons` of 5: percent of them, rounded half up, at least 1. The people in `detail` are the average to the nearest 5, at least 5. `bikes` when at least half of the trips carried as many bikes as the boat has spots, and it has any. A departure has 4 to 8 trips. Null: fewer than 4 trips, a date in `notOn`, a date not after `to`, or one more than 90 days after it.",
    cases: [
      c(
        "busier-with-bikes",
        "1,400 people over 8 trips: 175 on a boat for 320 is 54.7, so 55. Six trips had 25 bikes or more.",
        {},
        {
          percent: 55,
          level: "busier",
          icons: 6,
          eyebrow: "On past Wednesdays",
          title: "Usually busier",
          detail: "About 175 people. Today’s likely boat holds 320.",
          bikes: bikes(6, 25),
          row: {
            icons: 3,
            label: "Busier",
            bikes: "Bike spots often full",
            spoken: "Usually busier. Bike spots often full",
          },
        },
      ),
      c(
        "bigger-boat",
        "The same people on a boat for 400: 43.75, so 44. One trip had 50 bikes or more, so no warning.",
        { boat: BIG },
        {
          percent: 44,
          level: "room",
          icons: 4,
          eyebrow: "On past Wednesdays",
          title: "Usually has room",
          detail: "About 175 people. Today’s likely boat holds 400.",
          bikes: null,
          row: { icons: 2, label: null, bikes: null, spoken: "Usually has room" },
        },
      ),
      c(
        "boat-not-known",
        "Compared with the boat that ran most often.",
        { boat: null },
        {
          percent: 44,
          level: "room",
          icons: 4,
          eyebrow: "On past Wednesdays",
          title: "Usually has room",
          detail: "About 175 people. The usual boat holds 400.",
          bikes: null,
          row: { icons: 2, label: null, bikes: null, spoken: "Usually has room" },
        },
      ),
      c(
        "boat-without-numbers",
        "A likely boat with no published size counts as not known.",
        { boat: { people: null, bikes: null } },
        {
          percent: 44,
          level: "room",
          icons: 4,
          eyebrow: "On past Wednesdays",
          title: "Usually has room",
          detail: "About 175 people. The usual boat holds 400.",
          bikes: null,
          row: { icons: 2, label: null, bikes: null, spoken: "Usually has room" },
        },
      ),
      c(
        "half-the-trips",
        "Four of 8 trips at the boat's 10 spots is enough for the warning.",
        {
          doc: people(20, { bikes: [10, 10, 10, 11, 9, 9, 0, 0] }),
          boat: HUNDRED,
        },
        {
          percent: 20,
          level: "room",
          icons: 2,
          eyebrow: "On past Wednesdays",
          title: "Usually has room",
          detail: "About 20 people. Today’s likely boat holds 100.",
          bikes: bikes(4, 10),
          row: {
            icons: 1,
            label: null,
            bikes: "Bike spots often full",
            spoken: "Usually has room. Bike spots often full",
          },
        },
      ),
      c(
        "three-trips",
        "Three of 8 is not.",
        { doc: people(20, { bikes: [10, 10, 10, 9, 9, 9, 0, 0] }), boat: HUNDRED },
        {
          percent: 20,
          level: "room",
          icons: 2,
          eyebrow: "On past Wednesdays",
          title: "Usually has room",
          detail: "About 20 people. Today’s likely boat holds 100.",
          bikes: null,
          row: { icons: 1, label: null, bikes: null, spoken: "Usually has room" },
        },
      ),
      c(
        "no-bike-spots",
        "A boat with no bike spots has none to run out of.",
        { doc: people(20), boat: { people: 100, bikes: 0 } },
        {
          percent: 20,
          level: "room",
          icons: 2,
          eyebrow: "On past Wednesdays",
          title: "Usually has room",
          detail: "About 20 people. Today’s likely boat holds 100.",
          bikes: null,
          row: { icons: 1, label: null, bikes: null, spoken: "Usually has room" },
        },
      ),
      c(
        "one-person",
        "Never no icon, and never `About 0 people`.",
        { doc: people(1), boat: HUNDRED },
        {
          percent: 1,
          level: "empty",
          icons: 1,
          eyebrow: "On past Wednesdays",
          title: "Usually empty",
          detail: "About 5 people. Today’s likely boat holds 100.",
          bikes: null,
          row: { icons: 1, label: null, bikes: null, spoken: "Usually empty" },
        },
      ),
      c(
        "over-the-boat",
        "More people than today's boat holds is full, not more.",
        { doc: people(130), boat: HUNDRED },
        {
          percent: 100,
          level: "almost",
          icons: 10,
          eyebrow: "On past Wednesdays",
          title: "Usually almost full",
          detail: "About 130 people. Today’s likely boat holds 100.",
          bikes: null,
          row: { icons: 5, label: "Busier", bikes: null, spoken: "Usually almost full" },
        },
      ),
      ...[
        [14, "empty", 1, 1, null, "Usually empty", 15],
        [15, "room", 2, 1, null, "Usually has room", 15],
        [49, "room", 5, 2, null, "Usually has room", 50],
        [50, "busier", 5, 3, "Busier", "Usually busier", 50],
        [79, "busier", 8, 4, "Busier", "Usually busier", 80],
        [80, "almost", 8, 4, "Busier", "Usually almost full", 80],
      ].map(([n, level, icons, rowIcons, label, title, about]) =>
        c(
          `level-${n}`,
          "Each side of a level's edge.",
          { doc: people(n), boat: HUNDRED },
          {
            percent: n,
            level,
            icons,
            eyebrow: "On past Wednesdays",
            title,
            detail: `About ${about} people. Today’s likely boat holds 100.`,
            bikes: null,
            row: { icons: rowIcons, label, bikes: null, spoken: title },
          },
        ),
      ),
      c(
        "later-stop",
        "A stop further along the same trip.",
        {
          doc: people(60, { to: ["e-dock", "s-dock"] }),
          boat: HUNDRED,
        },
        {
          percent: 60,
          level: "busier",
          icons: 6,
          eyebrow: "On past Wednesdays",
          title: "Usually busier",
          detail: "About 60 people. Today’s likely boat holds 100.",
          bikes: null,
          row: { icons: 3, label: "Busier", bikes: null, spoken: "Usually busier" },
        },
      ),
      c(
        "last-day",
        "Ninety days after the last count, a Saturday.",
        {
          doc: people(60, { day: 6 }),
          departure: "2027-03-20T08:30:00-07:00",
          boat: null,
        },
        {
          percent: 15,
          level: "room",
          icons: 2,
          eyebrow: "On past Saturdays",
          title: "Usually has room",
          detail: "About 60 people. The usual boat holds 400.",
          bikes: null,
          row: { icons: 1, label: null, bikes: null, spoken: "Usually has room" },
        },
      ),
      c(
        "too-old",
        "Ninety-one days after it.",
        { doc: people(60, { day: 7 }), departure: "2027-03-21T08:30:00-07:00" },
        null,
      ),
      c(
        "too-few-trips",
        "Three trips say nothing.",
        {
          doc: doc({ trips: [trip({ on: ON.slice(5), people: Array(3).fill(200), bikes: Array(3).fill(30) })] }),
        },
        null,
      ),
      c(
        "new-timetable",
        "Four trips are enough: 200 people on a boat for 320 is 62.5, so 63. Two of the four had 25 bikes or more.",
        {
          doc: doc({ trips: [trip({ on: ON.slice(4), people: Array(4).fill(200), bikes: [30, 30, 10, 10] })] }),
        },
        {
          percent: 63,
          level: "busier",
          icons: 6,
          eyebrow: "On past Wednesdays",
          title: "Usually busier",
          detail: "About 200 people. Today’s likely boat holds 320.",
          bikes: {
            title: "Bike parking often runs out",
            detail: "2 of the last 4 trips had 25 bikes or more. This boat has 25 spots.",
          },
          row: {
            icons: 3,
            label: "Busier",
            bikes: "Bike spots often full",
            spoken: "Usually busier. Bike spots often full",
          },
        },
      ),
      c("another-weekday", "Thursday's 8:30 isn't Wednesday's.", { departure: "2026-12-31T08:30:00-08:00" }, null),
      c("another-time", "Nor is the 8:35.", { departure: "2026-12-30T08:35:00-08:00" }, null),
      c("another-way", "Nor the boat to somewhere else.", { to: "e-dock" }, null),
      c(
        "holiday",
        "New Year's Day, a Friday.",
        { doc: people(60, { day: 5 }), departure: "2027-01-01T08:30:00-08:00" },
        null,
      ),
    ],
    details: {
      note: "The details under `busier-with-bikes`, newest trip last. `over` marks a trip at or over the boat's size or spots.",
      expect: {
        people: { title: "People on board", limit: "Boat holds 320", of: 320 },
        bikes: { title: "Bikes on board", limit: "25 bike spots", of: 25 },
        trips: [
          { day: "Oct 14", people: 193, bikes: 46, spoken: "Wed Oct 14: people on board 193, bikes 46" },
          { day: "Oct 21", people: 178, bikes: 32, spoken: "Wed Oct 21: people on board 178, bikes 32" },
          { day: "Oct 28", people: 215, bikes: 40, spoken: "Wed Oct 28: people on board 215, bikes 40" },
          { day: "Nov 4", people: 31, bikes: 5, spoken: "Wed Nov 4: people on board 31, bikes 5" },
          { day: "Nov 18", people: 130, bikes: 18, spoken: "Wed Nov 18: people on board 130, bikes 18" },
          { day: "Dec 2", people: 246, bikes: 25, spoken: "Wed Dec 2: people on board 246, bikes 25" },
          { day: "Dec 9", people: 202, bikes: 54, spoken: "Wed Dec 9: people on board 202, bikes 54" },
          { day: "Dec 16", people: 205, bikes: 46, spoken: "Wed Dec 16: people on board 205, bikes 46" },
        ],
        how: "The boat can change from week to week, so these counts are compared with the boat size shown here.",
        source: "Demo Ferry’s passenger counts through Sun Dec 20, 2026. Not a live count.",
      },
    },
    notes: {
      note: "busyNote(date, lang): the line under a timetable day with at least one level.",
      cases: [
        { lang: "en", date: "2026-12-30", expect: "How full: from past Wednesdays, not live" },
        { lang: "en", date: "2027-01-02", expect: "How full: from past Saturdays, not live" },
        { lang: "es", date: "2026-12-30", expect: "Ocupación: de miércoles anteriores, no en vivo" },
        { lang: "zh-Hant", date: "2026-12-30", expect: "載客程度：根據過去的週三，非即時" },
      ],
    },
    langs: {
      note: "`busier-with-bikes` in other languages.",
      cases: [
        {
          lang: "es",
          title: "Suele ir más lleno",
          eyebrow: "En miércoles anteriores",
          spoken: "Suele ir más lleno. Bicicletas: a menudo lleno",
        },
        { lang: "zh-Hans", title: "通常较多人", eyebrow: "过去的周三", spoken: "通常较多人。自行车位常满" },
      ],
    },
  };
}
