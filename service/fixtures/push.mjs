// push/cases.json: route alert pushes (docs/domain/route-alerts.md).
//
// Hand-written, like everything build.mjs emits: which alerts are pushed, to
// which routes, with or without a sound, and until when. Route ids and
// terminals are made up, small enough to check by eye.

// Route R1 calls at sf and oak, R2 at sf and val, R3 at oak and jls.
const INDEX = { R1: ["oak", "sf"], R2: ["sf", "val"], R3: ["jls", "oak"] };
const NOW = "2027-01-11T08:00:00-08:00";
/** Four hours after NOW: the longest a push stays deliverable. */
const LATEST = "2027-01-11T12:00:00-08:00";

const alert = (over = {}) => ({
  id: "SB_1",
  source: "operator",
  header: "a",
  description: null,
  url: null,
  effect: "NO_SERVICE",
  activePeriods: [{ start: "2027-01-11T07:55:00-08:00", end: "2027-01-11T20:00:00-08:00" }],
  routes: ["R1"],
  terminals: [],
  ...over,
});
// fnv1a32("a") is the published vector e40c292c (advisories/cases.json).
const HASH_A = "e40c292c";
const HASH_FOOBAR = "bf9cf968";
const known = (over = {}) => ({ source: "operator", id: "SB_1", hash: HASH_A, routes: ["R1"], sounded: true, ...over });
const push = (over = {}) => ({
  source: "operator",
  id: "SB_1",
  header: "a",
  routes: ["R1"],
  except: [],
  sound: true,
  expiresAt: LATEST,
  ...over,
});
const nothing = { pushes: [], remember: [], held: 0 };
const plan = (id, note, over, expect) => ({
  id,
  note,
  now: NOW,
  recordOnly: false,
  sent: [],
  alerts: [alert()],
  ...over,
  expect: { held: 0, ...expect },
});
const many = (n) => Array.from({ length: n }, (_, i) => alert({ id: `SB_${i + 1}` }));

// The apps' side: which routes a rider can pick, and which one a tap opens.
// R1 runs both ways between oak and sf, R2 goes sf, val, mare and back, R3
// only oak to jls. Stops and times are the least a day file needs.
const HOUR = (h) => `2027-01-11T${String(h).padStart(2, "0")}:00:00-08:00`;
const trip = (tripId, routeId, terminals) => ({
  tripId,
  routeId,
  stops: terminals.map((terminal, i) => ({
    terminal,
    stopId: `s-${terminal}`,
    arrival: HOUR(8 + i),
    departure: HOUR(8 + i),
    pickup: "normal",
    dropOff: "normal",
  })),
});
const DAY = {
  apiVersion: 1,
  region: "sfbay",
  date: "2027-01-11",
  status: "service",
  timeZone: "America/Los_Angeles",
  schedule: {
    version: "sb-fx-0001",
    synthetic: true,
    source: {
      id: "fixture",
      name: "WhenBoat golden fixture (synthetic, not a real timetable)",
      feedVersion: "fixture-1",
      url: null,
    },
    coverage: { start: "2027-01-01", end: "2027-03-01" },
  },
  trips: [
    trip("T1", "R1", ["oak", "sf"]),
    trip("T2", "R1", ["sf", "oak"]),
    trip("T3", "R2", ["sf", "val", "mare"]),
    trip("T4", "R2B", ["val", "sf"]),
    trip("T5", "R3", ["oak", "jls"]),
  ],
};
const ride = (date, lastAt, from, to) => ({ date, lastAt, from, to });
/** A boat on `date` at `time`, one way of the pair oak, sf. */
const boat = (from, to, time, over = {}, date = "2027-01-11") => ({
  id: `sfbay:${date}:B${time.replace(":", "")}:${from}:${to}`,
  serviceDate: date,
  tripId: `B${time.replace(":", "")}`,
  routeId: "R1",
  scheduledDeparture: `${date}T${time}:00-08:00`,
  scheduledArrival: null,
  predictedDeparture: null,
  predictionObservedAt: null,
  status: "scheduled",
  boarding: "normal",
  alighting: "normal",
  alertIds: [],
  ...over,
});
const there = (time, over, date) => boat("oak", "sf", time, over, date);
const back = (time, over, date) => boat("sf", "oak", time, over, date);
const way = (id, note, boats, expect) => ({
  id,
  note,
  now: "2027-01-11T16:48:00-08:00",
  pair: ["oak", "sf"],
  there: [],
  back: [],
  ...boats,
  expect,
});
const app = {
  day: DAY,
  choices: [
    ["jls", "oak"],
    ["mare", "sf"],
    ["mare", "val"],
    ["oak", "sf"],
    ["sf", "val"],
  ],
  routes: [
    { id: "both-ways", picked: [["sf", "val"]], expect: ["R2", "R2B"] },
    { id: "one-way", picked: [["jls", "oak"]], expect: ["R3"] },
    {
      id: "two-picks",
      picked: [
        ["sf", "val"],
        ["oak", "sf"],
      ],
      expect: ["R1", "R2", "R2B"],
    },
    { id: "no-longer-served", picked: [["gone", "sf"]], expect: [] },
    { id: "none", picked: [], expect: [] },
  ],
  suggested: [
    {
      id: "latest-first",
      note: "There and back is one route.",
      memory: [
        ride("2027-01-04", 480, "oak", "sf"),
        ride("2027-01-08", 1020, "sf", "val"),
        ride("2027-01-07", 1020, "sf", "oak"),
      ],
      expect: [
        ["sf", "val"],
        ["oak", "sf"],
      ],
    },
    {
      id: "same-day",
      note: "The later look of a day comes first.",
      memory: [ride("2027-01-08", 480, "sf", "val"), ride("2027-01-08", 1020, "oak", "sf")],
      expect: [
        ["oak", "sf"],
        ["sf", "val"],
      ],
    },
    { id: "no-longer-served", memory: [ride("2027-01-08", 480, "gone", "sf")], expect: [] },
    { id: "nothing-remembered", memory: [], expect: [] },
    {
      id: "only-the-route-on-screen",
      note: "A new install remembers no trip yet: the switch would be on with nothing to hear about.",
      memory: [],
      shown: ["sf", "val"],
      expect: [["sf", "val"]],
    },
    {
      id: "memory-before-the-screen",
      memory: [ride("2027-01-08", 480, "oak", "sf")],
      shown: ["sf", "val"],
      expect: [["oak", "sf"]],
    },
    { id: "shown-but-not-served", memory: [], shown: ["gone", "sf"], expect: [] },
  ],
  opens: [
    {
      id: "the-route-named",
      picked: [
        ["oak", "sf"],
        ["sf", "val"],
      ],
      routes: ["R2"],
      expect: ["sf", "val"],
    },
    {
      id: "first-of-two",
      picked: [
        ["oak", "sf"],
        ["sf", "val"],
      ],
      routes: ["R1", "R2"],
      expect: ["oak", "sf"],
    },
    {
      id: "not-theirs",
      note: "A route removed since: not shown.",
      picked: [["oak", "sf"]],
      routes: ["R2"],
      expect: null,
    },
    {
      id: "cut-list",
      note: "20 ids is the most a push carries, so theirs may be among those left out.",
      picked: [["oak", "sf"]],
      routes: Array.from({ length: 20 }, (_, i) => `X${i}`),
      expect: ["oak", "sf"],
    },
    { id: "nothing-picked", picked: [], routes: ["R1"], expect: null },
  ],
  bell: [
    {
      id: "first-route",
      on: false,
      picked: [],
      follow: [["oak", "sf"]],
      expect: { on: true, picked: [["oak", "sf"]] },
    },
    {
      id: "off-with-old-picks",
      note: "Only the route tapped: the ones picked before alerts went off stay off.",
      on: false,
      picked: [["sf", "val"]],
      follow: [["oak", "sf"]],
      expect: { on: true, picked: [["oak", "sf"]] },
    },
    {
      id: "another-route",
      on: true,
      picked: [["sf", "val"]],
      follow: [["oak", "sf"]],
      expect: {
        on: true,
        picked: [
          ["sf", "val"],
          ["oak", "sf"],
        ],
      },
    },
    {
      id: "already-followed",
      on: true,
      picked: [["oak", "sf"]],
      follow: [["oak", "sf"]],
      expect: { on: true, picked: [["oak", "sf"]] },
    },
    {
      id: "several",
      note: "Each once, in the order given.",
      on: false,
      picked: [],
      follow: [
        ["sf", "val"],
        ["oak", "sf"],
        ["sf", "val"],
      ],
      expect: {
        on: true,
        picked: [
          ["sf", "val"],
          ["oak", "sf"],
        ],
      },
    },
    {
      id: "none-chosen",
      note: "Choosing no route turns nothing on.",
      on: false,
      picked: [["sf", "val"]],
      follow: [],
      expect: { on: false, picked: [["sf", "val"]] },
    },
    {
      id: "one-of-two",
      on: true,
      picked: [
        ["sf", "val"],
        ["oak", "sf"],
      ],
      unfollow: ["sf", "val"],
      expect: { on: true, picked: [["oak", "sf"]] },
    },
    {
      id: "the-last-one",
      note: "With no route left, alerts are off.",
      on: true,
      picked: [["oak", "sf"]],
      unfollow: ["oak", "sf"],
      expect: { on: false, picked: [] },
    },
    {
      id: "saved-twice",
      note: "Two picks that a renamed terminal made the same go together.",
      on: true,
      picked: [
        ["oak", "sf"],
        ["oak", "sf"],
      ],
      unfollow: ["oak", "sf"],
      expect: { on: false, picked: [] },
    },
    {
      id: "not-followed",
      on: true,
      picked: [["oak", "sf"]],
      unfollow: ["sf", "val"],
      expect: { on: true, picked: [["oak", "sf"]] },
    },
  ],
  way: [
    way("there-first", "The boat that leaves next decides.", { there: [there("17:00")], back: [back("17:20")] }, [
      "oak",
      "sf",
    ]),
    way("back-first", "The same the other way.", { there: [there("17:20")], back: [back("17:00")] }, ["sf", "oak"]),
    way(
      "last-boat-gone",
      "One way has no boat until tomorrow; the other still runs.",
      { there: [there("16:30"), there("06:30", {}, "2027-01-12")], back: [back("17:20")] },
      ["sf", "oak"],
    ),
    way("leaving-now", "A boat leaving this minute still counts.", { there: [there("17:00")], back: [back("16:48")] }, [
      "sf",
      "oak",
    ]),
    way(
      "cancelled",
      "A cancelled boat doesn't leave.",
      { there: [there("17:00", { status: "cancelled" }), there("18:00")], back: [back("17:20")] },
      ["sf", "oak"],
    ),
    way(
      "no-boarding",
      "Neither does one nobody may board.",
      { there: [there("17:00", { boarding: "none" }), there("18:00")], back: [back("17:20")] },
      ["sf", "oak"],
    ),
    way("same-minute", "A tie keeps the pair's order.", { there: [there("17:00")], back: [back("17:00")] }, [
      "oak",
      "sf",
    ]),
    way("one-way", "No boat runs there.", { back: [back("17:20")] }, ["sf", "oak"]),
    way("no-boats", "No boat either way: the pair's order.", { there: [there("16:30")], back: [back("16:40")] }, [
      "oak",
      "sf",
    ]),
  ],
};

export function pushFixtures() {
  return {
    description:
      "Route alert pushes (docs/domain/route-alerts.md). plans: one check of the /alerts list. Inputs: now, alerts (as /alerts serves them), sent (what is remembered: the header's FNV-1a hash, the routes it went to, whether it has sounded), index (published route → terminals it calls at) and recordOnly (the first run, or sending off). Rules: an alert counts only while active (the banner's rule 6); its routes are the published ones it names plus every route calling at a terminal it names, or all of them when it names nothing; one never seen is pushed to them all; a changed header is pushed again to them all; a wider scope is pushed only to the added routes, except to riders of the old ones; anything else pushes nothing. An operator alert whose active period has no start or end, or lasts more than 24 h, is news unless its effect is one that sounds: neither pushed nor remembered, so one that turns serious goes to all its routes. sound: only for NO_SERVICE, REDUCED_SERVICE, SIGNIFICANT_DELAYS, DETOUR, MODIFIED_SERVICE and STOP_MOVED, and never a second time for an edit. expiresAt: the alert's end or now + 4 h, whichever is sooner. When none of the routes an alert went to is published any more, the ids were renamed: remember the new ones, push nothing. More than 10 pushes in one check: push and remember nothing (held). topics: the FCM topic for a route, which Android builds too. app: what the apps do with it (the web has no pushes). A rider picks routes as pairs of terminals, not route ids, because ids change with the timetable. A pair is unordered, written with its ids in code-unit order. choices: every pair some trip visits in either order. routes: the sorted ids of the trips visiting any picked pair in either order. suggested: the remembered trips' served pairs, latest first, each once; with none, the pair on screen (shown), when it is served. opens: the first picked pair one of the push's routes serves; the first picked when the push carries 20 ids, its limit; else none, and the push is not shown. bell: what the bell beside a route does to the switch (on) and the picks. follow: turns alerts on for those routes, added to the picks when alerts are on and replacing them when they were off; no route changes nothing. unfollow: takes one route out, and with none left alerts go off. The bell is filled when alerts are on and its route is picked. way: the direction a tap opens that pair in: the one whose next boat leaves first (there: the boats from the pair's first terminal, back: from its second; a boat counts when the answer could name it, whatever the travel time); the pair's order on a tie or with no boat either way.",
    index: INDEX,
    plans: [
      plan("new-alert", "Never seen: pushed and remembered.", {}, { pushes: [push()], remember: [known()] }),
      plan("same-again", "A minute later nothing has changed.", { sent: [known()] }, nothing),
      plan(
        "first-run-records",
        "The first check pushes no backlog, but remembers it.",
        { recordOnly: true },
        { pushes: [], remember: [known({ sounded: false })] },
      ),
      plan(
        "quiet-effect",
        "The feed labels news and closures alike OTHER_EFFECT, so it makes no sound.",
        { alerts: [alert({ effect: "OTHER_EFFECT" })] },
        { pushes: [push({ sound: false })], remember: [known({ sounded: false })] },
      ),
      plan(
        "no-effect",
        "A null effect makes no sound.",
        { alerts: [alert({ effect: null })] },
        { pushes: [push({ sound: false })], remember: [known({ sounded: false })] },
      ),
      plan(
        "news",
        "Active for more than a day, with no effect that says a boat may not run: the banner has it, nothing is pushed.",
        {
          alerts: [
            alert({
              effect: "OTHER_EFFECT",
              activePeriods: [{ start: "2027-01-11T07:55:00-08:00", end: "2027-01-12T07:55:01-08:00" }],
            }),
          ],
        },
        nothing,
      ),
      plan(
        "one-day",
        "A day exactly is not news.",
        {
          alerts: [
            alert({
              effect: "OTHER_EFFECT",
              activePeriods: [{ start: "2027-01-11T07:55:00-08:00", end: "2027-01-12T07:55:00-08:00" }],
            }),
          ],
        },
        { pushes: [push({ sound: false })], remember: [known({ sounded: false })] },
      ),
      plan(
        "news-open-ended",
        "No end, and no effect: news.",
        { alerts: [alert({ effect: null, activePeriods: [{ start: "2027-01-11T07:55:00-08:00", end: null }] })] },
        nothing,
      ),
      plan(
        "long-closure",
        "The effect says no boat runs, so it is pushed however long it lasts.",
        { alerts: [alert({ activePeriods: [{ start: "2027-01-11T07:55:00-08:00", end: null }] })] },
        { pushes: [push()], remember: [known()] },
      ),
      plan(
        "news-edited",
        "New words on an alert that by now has no end and no serious effect: still news.",
        {
          alerts: [
            alert({
              header: "foobar",
              effect: "OTHER_EFFECT",
              activePeriods: [{ start: "2027-01-11T07:55:00-08:00", end: null }],
            }),
          ],
          sent: [known({ sounded: false })],
        },
        nothing,
      ),
      plan(
        "long-advisory",
        "WhenBoat's own advisory is pushed whatever its length.",
        {
          alerts: [
            alert({
              source: "whenboat",
              effect: "OTHER_EFFECT",
              activePeriods: [{ start: "2027-01-11T07:55:00-08:00", end: null }],
            }),
          ],
        },
        {
          pushes: [push({ source: "whenboat", sound: false })],
          remember: [known({ source: "whenboat", sounded: false })],
        },
      ),
      plan(
        "edited",
        "New words replace the notification without a second sound.",
        { alerts: [alert({ header: "foobar" })], sent: [known()] },
        { pushes: [push({ header: "foobar", sound: false })], remember: [known({ hash: HASH_FOOBAR })] },
      ),
      plan(
        "edited-to-serious",
        "It arrived silently as news, then became a closure: its first sound.",
        { alerts: [alert({ header: "foobar" })], sent: [known({ sounded: false })] },
        { pushes: [push({ header: "foobar" })], remember: [known({ hash: HASH_FOOBAR })] },
      ),
      plan(
        "description-only",
        "The notification shows the header alone, so a new description pushes nothing.",
        { alerts: [alert({ description: "More." })], sent: [known()] },
        nothing,
      ),
      plan(
        "route-added",
        "R2's riders hear of it; R1's already have.",
        { alerts: [alert({ routes: ["R1", "R2"] })], sent: [known()] },
        { pushes: [push({ routes: ["R2"], except: ["R1"] })], remember: [known({ routes: ["R1", "R2"] })] },
      ),
      plan(
        "route-removed",
        "Narrower: nobody needs a push.",
        { alerts: [alert()], sent: [known({ routes: ["R1", "R2"] })] },
        nothing,
      ),
      plan(
        "terminal",
        "Every route that calls at the terminal.",
        { alerts: [alert({ routes: [], terminals: ["oak"] })] },
        { pushes: [push({ routes: ["R1", "R3"] })], remember: [known({ routes: ["R1", "R3"] })] },
      ),
      plan(
        "route-and-terminal",
        "Both scopes together, each route once.",
        { alerts: [alert({ routes: ["R1"], terminals: ["val"] })] },
        { pushes: [push({ routes: ["R1", "R2"] })], remember: [known({ routes: ["R1", "R2"] })] },
      ),
      plan(
        "region-wide",
        "It names nothing: every route.",
        { alerts: [alert({ routes: [], terminals: [] })] },
        { pushes: [push({ routes: ["R1", "R2", "R3"] })], remember: [known({ routes: ["R1", "R2", "R3"] })] },
      ),
      plan(
        "unpublished-route",
        "A route nobody can ride is not region-wide.",
        { alerts: [alert({ routes: ["R9"] })] },
        nothing,
      ),
      plan(
        "not-yet",
        "It starts in an hour. It is pushed then, when a tap can show its banner.",
        { alerts: [alert({ activePeriods: [{ start: "2027-01-11T09:00:00-08:00", end: null }] })] },
        nothing,
      ),
      plan(
        "starts-now",
        "The start counts as active.",
        { alerts: [alert({ activePeriods: [{ start: NOW, end: null }] })] },
        { pushes: [push()], remember: [known()] },
      ),
      plan(
        "over",
        "The end does not: an alert that ended overnight is never pushed.",
        { alerts: [alert({ activePeriods: [{ start: null, end: NOW }] })] },
        nothing,
      ),
      plan(
        "ends-soon",
        "Delivery stops when the alert does.",
        { alerts: [alert({ activePeriods: [{ start: null, end: "2027-01-11T09:30:00-08:00" }] })] },
        { pushes: [push({ expiresAt: "2027-01-11T09:30:00-08:00" })], remember: [known()] },
      ),
      plan(
        "no-periods",
        "Always active, as in GTFS-Realtime.",
        { alerts: [alert({ activePeriods: [] })] },
        { pushes: [push()], remember: [known()] },
      ),
      plan(
        "gone-and-back",
        "It left the feed in an outage and returned: still remembered.",
        { alerts: [alert({ activePeriods: [] })], sent: [known()] },
        nothing,
      ),
      plan(
        "same-id-two-sources",
        "An advisory and an operator alert are two alerts.",
        { alerts: [alert(), alert({ source: "whenboat" })], sent: [known()] },
        { pushes: [push({ source: "whenboat" })], remember: [known({ source: "whenboat" })] },
      ),
      plan(
        "repeated-id",
        "The first of a repeated id wins.",
        { alerts: [alert(), alert({ header: "foobar" })] },
        { pushes: [push()], remember: [known()] },
      ),
      plan(
        "routes-renamed",
        "A new timetable renamed every route: nothing new for riders.",
        { sent: [known({ routes: ["OLD"] })] },
        { pushes: [], remember: [known()] },
      ),
      plan(
        "ten-at-once",
        "Ten is still news.",
        { alerts: many(10) },
        { pushes: many(10).map((a) => push({ id: a.id })), remember: many(10).map((a) => known({ id: a.id })) },
      ),
      plan(
        "eleven-at-once",
        "Eleven looks like a feed fault: held, and looked at again next time.",
        { alerts: many(11) },
        { pushes: [], remember: [], held: 11 },
      ),
    ],
    topics: [
      { environment: "production", region: "sfbay", route: "11110", topic: "route-sfbay-11110" },
      { environment: "staging", region: "sfbay", route: "11110", topic: "staging-route-sfbay-11110" },
      { environment: "development", region: "sfbay", route: "11110", topic: "staging-route-sfbay-11110" },
      {
        note: "bytes outside a topic's alphabet are percent-encoded",
        environment: "production",
        region: "sfbay",
        route: "gg:SF é",
        topic: "route-sfbay-gg%3ASF%20%C3%A9",
      },
    ],
    app,
  };
}
