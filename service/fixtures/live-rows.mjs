// live-map/rows.json: the Live boats list and its status line
// (docs/flows/live-boats.md), and what of a boat can be shared
// (docs/flows/share-a-boat.md).
//
// Hand-written, like everything build.mjs emits. The words are each client's
// own strings, so a line is its id and arguments. Boats and times are invented.

const NAMES = {
  alameda: "Alameda",
  oakland: "Oakland",
  richmond: "Richmond",
  sf: "San Francisco",
  vallejo: "Vallejo",
};

const T = (time) => `2026-12-07T${time}-08:00`; // a Monday

/** A boat as `/vessels` reports it, under way with nothing else known. */
const boat = (id, over) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  lat: 37.8,
  lon: -122.35,
  bearing: null,
  speedKnots: null,
  state: "underway",
  at: null,
  observedAt: T("10:15:00"),
  nextSailing: null,
  trip: null,
  ...over,
});

/** Richmond 10:00 to San Francisco 10:35, at Gate F. */
const trip = (over) => ({
  routeId: "r1",
  routeName: "Richmond – San Francisco",
  routeColor: "#1F77B4",
  from: "richmond",
  to: "sf",
  scheduledDeparture: T("10:00:00"),
  nextStop: "sf",
  nextStopScheduled: T("10:35:00"),
  nextStopGate: "F",
  ...over,
});

/** The dock's next sailing: Alameda 10:40 to San Francisco. */
const next = (over) => ({
  routeId: "r2",
  routeName: "Alameda – San Francisco",
  routeColor: "#2CA02C",
  to: "sf",
  scheduledDeparture: T("10:40:00"),
  ...over,
});

const pier = (docked) => ({ dock: "pier-48", name: "Pier 48", docked });
const line = (id, args = {}, gate = null) => ({ line: id, args, gate });

const LINES = [
  {
    id: "docked-before-it-leaves",
    note: "The arrival gate waits until the boat has left.",
    vessel: boat("argo", { state: "docked", at: "richmond", trip: trip() }),
    expect: line("dockedLeaves", { at: "Richmond", time: T("10:00:00"), to: "San Francisco" }),
  },
  {
    id: "docked-with-no-departure-time",
    vessel: boat("argo", { state: "docked", at: "richmond", trip: trip({ scheduledDeparture: null }) }),
    expect: line("dockedTo", { at: "Richmond", to: "San Francisco" }),
  },
  {
    id: "docked-on-the-way",
    note: "The scheduled departure is the first stop's, so it isn't said at another.",
    vessel: boat("argo", { state: "docked", at: "oakland", trip: trip({ from: "alameda" }) }),
    expect: line("dockedTo", { at: "Oakland", to: "San Francisco" }),
  },
  {
    id: "arrived",
    vessel: boat("argo", { state: "docked", at: "sf", trip: trip() }),
    expect: line("arrived", { at: "San Francisco" }, "F"),
  },
  {
    id: "arrived-and-the-gate-is-another-stops",
    vessel: boat("argo", { state: "docked", at: "sf", trip: trip({ nextStop: "alameda" }) }),
    expect: line("arrived", { at: "San Francisco" }),
  },
  {
    id: "under-way",
    vessel: boat("argo", { trip: trip() }),
    expect: line("toDue", { to: "San Francisco", time: T("10:35:00") }, "F"),
  },
  {
    id: "stopped-on-the-water",
    vessel: boat("argo", { state: "stopped", trip: trip() }),
    expect: line("toDue", { to: "San Francisco", time: T("10:35:00") }, "F"),
  },
  {
    id: "under-way-to-a-terminal-with-no-gates",
    vessel: boat("argo", { trip: trip({ nextStopGate: undefined }) }),
    expect: line("toDue", { to: "San Francisco", time: T("10:35:00") }),
  },
  {
    id: "under-way-with-a-stop-before",
    vessel: boat("argo", { trip: trip({ to: "vallejo" }) }),
    expect: line("toVia", { to: "Vallejo", next: "San Francisco", time: T("10:35:00") }, "F"),
  },
  {
    id: "under-way-with-no-time",
    vessel: boat("argo", { trip: trip({ nextStopScheduled: null }) }),
    expect: line("to", { to: "San Francisco" }),
  },
  {
    id: "waiting-at-its-dock",
    note: "The dock's next sailing, never this boat's.",
    vessel: boat("argo", { state: "docked", at: "alameda", nextSailing: next() }),
    expect: line("waiting", { at: "Alameda", time: T("10:40:00"), to: "San Francisco" }),
  },
  {
    id: "docked-and-nothing-more",
    vessel: boat("argo", { state: "docked", at: "alameda" }),
    expect: line("idleAt", { at: "Alameda" }),
  },
  {
    id: "at-an-event-dock",
    vessel: boat("argo", { state: "stopped", event: pier(true) }),
    expect: line("eventAt", { at: "Pier 48" }),
  },
  {
    id: "from-an-event-dock",
    vessel: boat("argo", { event: pier(false) }),
    expect: line("eventFrom", { from: "Pier 48" }),
  },
  {
    id: "back-at-a-terminal-from-an-event",
    vessel: boat("argo", { state: "docked", at: "alameda", event: pier(false) }),
    expect: line("idleAt", { at: "Alameda" }),
  },
  { id: "on-no-sailing", vessel: boat("argo"), expect: line("idle") },
];

const BAY = { id: "bay", name: "San Francisco Bay Ferry" };
const GATE = { id: "gate", name: "Golden Gate Ferry" };
const route = (id, name, color, operator, boats) => ({ id, name, color, operator, boats });
const RICHMOND = (operator, boats) => route("r1", "Richmond – San Francisco", "#1F77B4", operator, boats);

const GROUPS = [
  {
    id: "routes-then-events-then-the-rest",
    vessels: [
      boat("zalophus", { trip: trip() }),
      boat("argo"),
      boat("carina", { state: "stopped", event: pier(true) }),
      boat("pisces", { state: "docked", at: "alameda", nextSailing: next() }),
    ],
    expect: {
      routes: [route("r2", "Alameda – San Francisco", "#2CA02C", null, ["pisces"]), RICHMOND(null, ["zalophus"])],
      events: [{ operator: null, boats: ["carina"] }],
      idle: [{ operator: null, boats: ["argo"] }],
    },
  },
  {
    id: "a-route-is-its-id",
    note: "One boat is on the route and one waits for it at the dock: one group, under the first one's name and color.",
    vessels: [
      boat("lyra", { trip: trip() }),
      boat("gemini", {
        state: "docked",
        at: "richmond",
        nextSailing: next({ routeId: "r1", routeName: "Richmond – San Francisco", routeColor: null }),
      }),
    ],
    expect: { routes: [RICHMOND(null, ["lyra", "gemini"])], events: [], idle: [] },
  },
  {
    id: "names-compare-by-character-code",
    note: "`&` comes before the dash in every language of the device.",
    vessels: [
      boat("argo", { trip: trip({ routeId: "a", routeName: "Oakland – San Francisco" }) }),
      boat("cetus", { trip: trip({ routeId: "b", routeName: "Oakland & Alameda – San Francisco" }) }),
    ],
    expect: {
      routes: [
        route("b", "Oakland & Alameda – San Francisco", "#1F77B4", null, ["cetus"]),
        route("a", "Oakland – San Francisco", "#1F77B4", null, ["argo"]),
      ],
      events: [],
      idle: [],
    },
  },
  {
    id: "several-operators",
    note: "Each group names its operator, in the report's order of operators. One the report doesn't list comes last, unnamed.",
    operators: [BAY, GATE],
    vessels: [
      boat("unknown", { operator: "other" }),
      boat("sonoma", { operator: "gate" }),
      boat("lyra", { operator: "bay", trip: trip() }),
      boat("argo", { operator: "bay" }),
      boat("napa", { operator: "gate", event: pier(false) }),
    ],
    expect: {
      routes: [RICHMOND(BAY.name, ["lyra"])],
      events: [{ operator: GATE.name, boats: ["napa"] }],
      idle: [
        { operator: BAY.name, boats: ["argo"] },
        { operator: GATE.name, boats: ["sonoma"] },
        { operator: null, boats: ["unknown"] },
      ],
    },
  },
  {
    id: "one-operator-is-not-named",
    operators: [BAY],
    vessels: [boat("lyra", { operator: "bay", trip: trip() }), boat("argo", { operator: "bay" })],
    expect: {
      routes: [RICHMOND(null, ["lyra"])],
      events: [],
      idle: [{ operator: null, boats: ["argo"] }],
    },
  },
];

const SF_1035 = { id: "sf", place: "San Francisco", due: T("10:35:00") };

const SHAREABLE = [
  {
    id: "on-its-way",
    vessel: boat("argo", { trip: trip() }),
    now: T("10:15:05"),
    expect: { dock: null, arrival: SF_1035 },
  },
  {
    id: "stopped-on-the-water",
    vessel: boat("argo", { state: "stopped", trip: trip() }),
    now: T("10:15:05"),
    expect: { dock: null, arrival: SF_1035 },
  },
  {
    id: "to-its-next-stop",
    note: "The time is the next stop's, not the last one's.",
    vessel: boat("argo", { trip: trip({ to: "vallejo" }) }),
    now: T("10:15:05"),
    expect: { dock: null, arrival: SF_1035 },
  },
  {
    id: "a-second-before-its-time",
    vessel: boat("argo", { trip: trip() }),
    now: T("10:34:59"),
    expect: { dock: null, arrival: SF_1035 },
  },
  {
    id: "at-its-time",
    vessel: boat("argo", { trip: trip() }),
    now: T("10:35:00"),
    expect: { dock: null, arrival: null },
  },
  {
    id: "with-no-time",
    vessel: boat("argo", { trip: trip({ nextStopScheduled: null }) }),
    now: T("10:15:05"),
    expect: { dock: null, arrival: null },
  },
  {
    id: "docked-before-it-leaves",
    vessel: boat("argo", { state: "docked", at: "richmond", trip: trip() }),
    now: T("09:58:00"),
    expect: { dock: "Richmond", arrival: null },
  },
  {
    id: "at-an-event-dock",
    note: "An event dock isn't one of the report's terminals, so it brings its own name.",
    vessel: boat("argo", { state: "stopped", event: pier(true) }),
    now: T("10:15:05"),
    expect: { dock: "Pier 48", arrival: null },
  },
  {
    id: "from-an-event-dock",
    vessel: boat("argo", { event: pier(false) }),
    now: T("10:15:05"),
    expect: { dock: null, arrival: null },
  },
];

export function liveRowsFixtures() {
  return {
    description:
      "The Live boats list. A boat is as `/vessels` reports it. `names`: the report's terminals, by id; an id outside it has no name.",
    names: NAMES,
    lines: {
      description:
        "vesselLine(vessel, name, time): the line under a boat's name, as the string's id (`live.<line>` on the web), its arguments and the gate it ends with. Pass `time` through: an expected time is the instant as the report gives it.",
      cases: LINES,
    },
    seen: {
      description:
        "`minutes`: what `seen {n} min ago` says at the end of a boat's line `seconds` after its `observedAt`; null where the line doesn't say.",
      cases: [
        { seconds: -5, minutes: null },
        { seconds: 119, minutes: null },
        { seconds: 120, minutes: 2 },
        { seconds: 179, minutes: 2 },
        { seconds: 180, minutes: 3 },
        { seconds: 299, minutes: 4 },
      ],
    },
    ages: {
      description:
        "reportAge(observedAt, now): the whole seconds of `updated {n} s ago`, `milliseconds` after the newest report. From 60 the status line gives the clock time instead.",
      cases: [
        { milliseconds: -3000, seconds: 0 },
        { milliseconds: 0, seconds: 0 },
        { milliseconds: 11900, seconds: 11 },
        { milliseconds: 59600, seconds: 59 },
        { milliseconds: 60000, seconds: 60 },
      ],
    },
    keeps: {
      description:
        "keepsReport(fetchedAt, observedAt, now): whether the last report may still be shown when no newer one has come. `fetchedAt`: when it came. `observedAt`: its newest position, null when it gives none.",
      cases: [
        { id: "just-came", fetchedAt: T("10:15:05"), observedAt: T("10:15:00"), now: T("10:15:20"), expect: true },
        { id: "two-minutes", fetchedAt: T("10:15:00"), observedAt: T("10:15:00"), now: T("10:17:00"), expect: true },
        {
          id: "over-two-minutes",
          fetchedAt: T("10:15:00"),
          observedAt: T("10:15:00"),
          now: T("10:17:01"),
          expect: false,
        },
        {
          id: "five-minutes-old",
          note: "The newest position was 4:50 old when it came.",
          fetchedAt: T("10:15:00"),
          observedAt: T("10:10:10"),
          now: T("10:15:10"),
          expect: true,
        },
        {
          id: "over-five-minutes-old",
          fetchedAt: T("10:15:00"),
          observedAt: T("10:10:10"),
          now: T("10:15:11"),
          expect: false,
        },
        { id: "no-position-time", fetchedAt: T("10:15:00"), observedAt: null, now: T("10:17:00"), expect: true },
        {
          id: "no-position-time-over-two-minutes",
          fetchedAt: T("10:15:00"),
          observedAt: null,
          now: T("10:17:01"),
          expect: false,
        },
      ],
    },
    groups: {
      description:
        "byRoute(vessels, operators): the list's groups in order, their boats by id. `operators` is the report's, empty where a case has none.",
      cases: GROUPS,
    },
    shareable: {
      description:
        "shareable(vessel, name, now): the dock the boat is at, and the arrival that can be shared, or null when only the boat can be.",
      cases: SHAREABLE,
    },
  };
}
