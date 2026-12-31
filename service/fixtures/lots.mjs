// lots/cases.json: how busy the ferry lots look on the 3D Bay (docs/flows/parked-cars.md).
//
// Hand-written, like everything build.mjs emits. Every count is invented, and
// `n-dock`, `s-dock` and `e-dock` are no real terminals.

const flat = (n) => Array(8).fill(n);
const trip = (from, to, departs, people, over = {}) => ({
  from,
  to,
  departs,
  day: 3,
  on: ["2026-10-14", "2026-10-21", "2026-10-28", "2026-11-04", "2026-11-18", "2026-12-02", "2026-12-09", "2026-12-16"],
  people: flat(people),
  bikes: flat(0),
  usualBoat: { people: 400, bikes: 50 },
  ...over,
});
/** Wednesdays: 100 people leave at 8:30, and 100 come back on the 5:30 PM. */
const WEDNESDAY = [trip("n-dock", ["s-dock"], "08:30", 100), trip("s-dock", ["n-dock"], "17:30", 100)];
/** Thursdays: half as many. */
const THURSDAY = WEDNESDAY.map((t) => ({ ...t, day: 4, people: flat(50) }));
const doc = (over = {}) => ({
  apiVersion: 1,
  region: "demo",
  timeZone: "America/Los_Angeles",
  synthetic: false,
  source: "Demo Ferry",
  from: "2023-01-02",
  to: "2026-12-20",
  notOn: ["2027-01-01"],
  trips: [...WEDNESDAY, ...THURSDAY],
  ...over,
});

const c = (id, note, at, share, over = {}) => ({ id, note, doc: doc(), at, share, ...over });
const none = { doc: null };

export function lotsFixtures() {
  return {
    description:
      "How busy a ferry lot looks (docs/flows/parked-cars.md). lotShare(rule, doc, timeZone, at) → 0 to 1, here to 3 decimals. smooth(a, b, x) = t²(3 − 2t) with t = (x − a) ÷ (b − a) held to 0…1. With counts: a day's boats from `at` to one of `away`, and back, each departure once with its fullest stop. A boat's riders are parked 8 minutes before it leaves, spread over 14 minutes on each side of that and drive off `back` minutes after theirs leaves the other side, spread the same. Away = (share of the day's riders out − share of them home) × riders out, against the most of any hour of the week. A day without boats both ways has none. Without counts (null, invented, on a date in `notOn`, or a date not after `to` or over 90 days after it): weekdays fill from 6:00 to 9:20 and empty from 3:45 to 7:30 PM; weekends and dates in `notOn` reach 0.45, filling from 9:00 to 12:30 and emptying from 3:00 to 8:30 PM. places(rows, most, share) = spaces × most × (0.03 + 0.97 × share), rounded.",
    timeZone: "America/Los_Angeles",
    rule: { at: "n-dock", away: ["s-dock"], back: 20 },
    cases: [
      c("noon", "Everyone who left is away.", "2026-12-30T12:00:00-08:00", 1),
      c("night", "Nobody has left yet.", "2026-12-30T05:00:00-08:00", 0),
      c(
        "filling",
        "At 8:08 half of the 8:30's riders have parked: 8:30 less 8 minutes and 14.",
        "2026-12-30T08:08:00-08:00",
        0.5,
      ),
      c("home", "The 5:30 PM's riders are back at 5:50, and half have driven off.", "2026-12-30T17:50:00-08:00", 0.5),
      c("evening", "All of them are gone 14 minutes later.", "2026-12-30T18:04:00-08:00", 0),
      c("quieter-day", "Thursday's 50 against Wednesday's 100.", "2027-01-07T12:00:00-08:00", 0.5),
      c("no-boats", "No boats on Sundays.", "2027-01-03T12:00:00-08:00", 0),
      c("two-boats", "100 of 160 have left by 9:30.", "2026-12-30T09:30:00-08:00", 0.625, {
        doc: doc({
          trips: [
            trip("n-dock", ["s-dock"], "08:30", 100),
            trip("n-dock", ["s-dock"], "11:00", 60),
            trip("s-dock", ["n-dock"], "17:30", 160),
          ],
        }),
      }),
      c(
        "two-stops",
        "One boat to two stops counts once, with its fuller one: 100 of 200, not 140 of 240.",
        "2026-12-30T09:30:00-08:00",
        0.5,
        {
          rule: { at: "n-dock", away: ["s-dock", "e-dock"], back: 20 },
          doc: doc({
            trips: [
              trip("n-dock", ["s-dock"], "08:30", 100),
              trip("n-dock", ["e-dock"], "08:30", 40),
              trip("n-dock", ["s-dock"], "11:00", 100),
              trip("s-dock", ["n-dock"], "17:30", 90),
            ],
          }),
        },
      ),
      c("too-few-trips", "Three trips say nothing, so Thursday has no boats out.", "2027-01-07T12:00:00-08:00", 0, {
        doc: doc({
          trips: [
            ...WEDNESDAY,
            { ...THURSDAY[0], on: THURSDAY[0].on.slice(0, 3), people: [50, 50, 50], bikes: [0, 0, 0] },
            THURSDAY[1],
          ],
        }),
      }),
      c("no-counts-noon", "An ordinary weekday.", "2026-12-30T12:00:00-08:00", 1, none),
      c("no-counts-filling", "7:40 is halfway from 6:00 to 9:20.", "2026-12-30T07:40:00-08:00", 0.5, none),
      c(
        "no-counts-emptying",
        "5:15 PM is 0.4 of the way from 3:45 to 7:30: 1 − 0.16 × 2.2.",
        "2026-12-30T17:15:00-08:00",
        0.648,
        none,
      ),
      c("no-counts-weekend", "Saturday at 1:00 PM.", "2027-01-02T13:00:00-08:00", 0.45, none),
      c("holiday", "New Year's Day, a Friday, looks like a weekend.", "2027-01-01T13:00:00-08:00", 0.45),
      c("invented", "Invented counts are no counts.", "2027-01-07T12:00:00-08:00", 1, {
        doc: doc({ synthetic: true }),
      }),
      c("day-90", "The last day the counts say something: a Saturday without boats.", "2027-03-20T13:00:00-07:00", 0),
      c("day-91", "The day after it, an ordinary Sunday.", "2027-03-21T13:00:00-07:00", 0.45),
      c("before-the-last-count", "The last count's own day, a Sunday.", "2026-12-20T13:00:00-08:00", 0.45),
    ],
    places: [
      { id: "empty", note: "3% of 80 is 2.4.", counts: [60, 40], most: 0.8, share: 0, expect: 2 },
      { id: "half", note: "80 × 0.515 is 41.2.", counts: [60, 40], most: 0.8, share: 0.5, expect: 41 },
      { id: "full", note: "Never all 100.", counts: [60, 40], most: 0.8, share: 1, expect: 80 },
    ],
  };
}
