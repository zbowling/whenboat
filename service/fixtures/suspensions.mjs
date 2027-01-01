// suspensions/cases.json: boats an operator's alert calls suspended
// (docs/domain/suspensions.md), by hand: which headers count, what the service
// remembers from one alerts feed to the next, which sailings a client marks,
// and the answer, rows and reminder that follow.

export function suspensionFixtures({ at, MON, TUE, id }) {
  const T = (hm) => at(MON, hm);
  const SHUTTLE = "The Oakland Alameda Water Shuttle has been suspended until further notice";
  const BACK = "The Oakland Alameda Water Shuttle has resumed service";
  const alert = (alertId, header, start, end, routes = ["77075"]) => ({
    id: alertId,
    header,
    description: null,
    url: null,
    effect: "OTHER_EFFECT",
    activePeriods: start === null && end === null ? [] : [{ start, end }],
    routes,
    terminals: [],
  });
  const off = (start, until, state = "suspended") => ({ route: "77075", service: "shuttle", start, until, state });
  const fx = (until, state = "suspended", start = T("07:50"), service = "ferry") => [
    { route: "FX", service, start, until, state },
  ];
  const both = (h12, h24) => ({
    h12: { notes: [], zoneNote: null, ...h12 },
    h24: { notes: [], zoneNote: null, ...h24 },
  });
  const boat = (trip) => id(MON, trip);
  const MAY_NOT = "These boats may not run";
  const NO_WORD = "The alert is gone, but no word yet that service is back";
  const suspendedText = both(
    { lead: "Ferry service", headline: "Suspended", detail: "Timetable: 5:20, then 6:05", next: MAY_NOT },
    { lead: "Ferry service", headline: "Suspended", detail: "Timetable: 17:20, then 18:05", next: MAY_NOT },
  );
  const suspendedSpoken = {
    h12: "Ferry service: Suspended. Timetable: 5:20 PM, then 6:05 PM. These boats may not run.",
    h24: "Ferry service: Suspended. Timetable: 17:20, then 18:05. These boats may not run.",
  };
  /** The answer while only the 5:20 is suspended and could still be caught. */
  const only520 = {
    state: "suspended",
    primary: null,
    next: null,
    text: both(
      { lead: "Ferry service", headline: "Suspended", detail: "Timetable: 5:20", next: "This boat may not run" },
      { lead: "Ferry service", headline: "Suspended", detail: "Timetable: 17:20", next: "This boat may not run" },
    ),
    spoken: {
      h12: "Ferry service: Suspended. Timetable: 5:20 PM. This boat may not run.",
      h24: "Ferry service: Suspended. Timetable: 17:20. This boat may not run.",
    },
  };
  /** A walk of 4 minutes from here, seen a minute before 4:48. */
  const WALK_4 = {
    mode: "walk",
    pace: "usual",
    minutes: 4,
    band: {
      loMinutes: 1,
      hiMinutes: 4,
      reachMinutes: 1,
      floorMinutes: 2,
      precise: true,
      agrees: true,
      observedAt: T("16:47"),
    },
  };
  /** The same words in both clocks: the travel minutes, the operator's place and, for an estimate, the map credit. */
  const footnote = (text, spoken, credit) => {
    const segments = [
      { kind: "plan", text, url: null },
      { kind: "operator", text: null, url: null },
      ...(credit
        ? [
            {
              kind: "attribution",
              text: "© OpenStreetMap contributors",
              url: "https://www.openstreetmap.org/copyright",
            },
          ]
        : []),
    ];
    const heard = [spoken, null, ...(credit ? ["Copyright OpenStreetMap contributors"] : [])];
    return { footnoteSegments: { h12: segments, h24: segments }, footnoteSpoken: { h12: heard, h24: heard } };
  };
  const c = (header, says) => ({ header, says });

  return {
    description:
      "Boats an operator's alert calls suspended (docs/domain/suspensions.md). `headers`: what the service reads in an operator alert's header: `suspended` (a whole service, now), `resumed`, or null. `feeds`: the service, one alerts feed after another; each step's `expect` is the stored list after it, given the list before (`timeZone` America/Los_Angeles). `answers`: the client. The scenario's board, plan, here and tooFar at `now` (the scenario's own when absent), with `routes` ({ trip: routeId }) replacing some sailings' route, marked with `suspensions` as GET /alerts serves them, then computeAnswer with `picked`. `text.lead` is the small line over the headline: the service the alert names. `marked`: the sailing ids that carry a mark, by state, in board order. A marked sailing is unusable like a cancelled one, but keeps its row (`rows`: shown status by sailing id, 12 h) and its arrival. `picked` (false when absent) is whether the answer is the rider's pick. State `suspended`, with no primary and no next, when the first marked boat today that could still be caught comes before the next boat of its route; another route's boat keeps the countdown. `atFrom` and `heldEstimate` give the commute model's plan, as in track/continuum.json, and `footnoteSegments` and `footnoteSpoken` then pin the footnote as it does. `nextChange` is nextTextChange (absent with an estimate, whose own age can come first). `reminders`: deliver() for a reminder armed on `sailing`, with the board marked: the alert still shows, and its body says the boat may not run.",
    headers: [
      c(SHUTTLE, "suspended"),
      c(`12:15 PM ${SHUTTLE}`, "suspended"),
      c("Harbor Bay ferry service is suspended due to high winds.", "suspended"),
      c("Oakland & Alameda ferry service is temporarily suspended", "suspended"),
      c("Richmond ferry service suspended today", "suspended"),
      c(BACK, "resumed"),
      c("Harbor Bay ferry service has now resumed", "resumed"),
      c("Harbor Bay ferry service is suspended on New Year's Day", null),
      c("Weekend ferry service will be suspended from January 9", null),
      c("The 5:20 PM ferry has been suspended", null),
      c("5:20 PM ferry has been suspended", null),
      c("The last ferry has been suspended", null),
      c("The Vallejo ferry bar service has been suspended until further notice", null),
      c("Ferry parking fares are suspended", null),
      c("Free rides on New Year's Eve", null),
      c("The Oakland Alameda Water Shuttle is delayed", null),
    ],
    feeds: [
      {
        id: "goes-early-then-resumes",
        note: "The alert leaves the feed at 8:20 with its stated end still ahead; `resumed` clears it at 8:25.",
        steps: [
          {
            now: T("07:51"),
            alerts: [alert("1", SHUTTLE, T("07:50"), T("09:15"))],
            expect: [off(T("07:50"), T("09:15"))],
          },
          { now: T("08:21"), alerts: [], expect: [off(T("07:50"), T("09:15"), "unconfirmed")] },
          { now: T("08:27"), alerts: [alert("2", BACK, T("08:25"), T("10:25"))], expect: [] },
        ],
      },
      {
        id: "goes-early-and-nobody-says",
        note: "Unconfirmed until the end it last stated, and not a moment longer.",
        steps: [
          {
            now: T("12:06"),
            alerts: [alert("1", SHUTTLE, T("12:05"), T("13:56"))],
            expect: [off(T("12:05"), T("13:56"))],
          },
          {
            now: T("12:18"),
            alerts: [alert("1", SHUTTLE, T("12:05"), T("14:07"))],
            expect: [off(T("12:05"), T("14:07"))],
          },
          { now: T("14:06"), alerts: [], expect: [off(T("12:05"), T("14:07"), "unconfirmed")] },
          { now: T("14:07"), alerts: [], expect: [] },
        ],
      },
      {
        id: "suspended-again-beside-an-old-resumed",
        note: "The morning's `resumed` is still listed when the shuttle stops again: the newer notice is true, and the old one doesn't clear it when it goes.",
        steps: [
          { now: T("08:27"), alerts: [alert("2", BACK, T("08:25"), T("23:00"))], expect: [] },
          {
            now: T("12:06"),
            alerts: [alert("2", BACK, T("08:25"), T("23:00")), alert("3", SHUTTLE, T("12:05"), T("14:40"))],
            expect: [off(T("12:05"), T("14:40"))],
          },
          {
            now: T("13:15"),
            alerts: [alert("2", BACK, T("08:25"), T("23:00"))],
            expect: [off(T("12:05"), T("14:40"), "unconfirmed")],
          },
          {
            now: T("14:06"),
            alerts: [alert("3", SHUTTLE, T("12:05"), T("14:40")), alert("4", BACK, T("14:05"), T("16:05"))],
            expect: [],
          },
        ],
      },
      {
        id: "no-end",
        note: "An alert without an end reaches 3 AM, the end of the service day.",
        steps: [
          {
            now: T("12:06"),
            alerts: [alert("1", SHUTTLE, T("12:05"), null)],
            expect: [off(T("12:05"), at(TUE, "03:00"))],
          },
          { now: T("12:09"), alerts: [alert("1", SHUTTLE, null, null)], expect: [off(null, at(TUE, "03:00"))] },
        ],
      },
      {
        id: "other-notices",
        note: "A notice that says nothing about a suspension, or names no route, marks nothing.",
        steps: [
          {
            now: T("12:06"),
            alerts: [
              alert("1", "The Oakland Alameda Water Shuttle is delayed", T("12:05"), T("14:00")),
              alert("2", SHUTTLE, T("12:05"), T("14:00"), []),
            ],
            expect: [],
          },
        ],
      },
    ],
    answers: [
      {
        id: "the-next-boats-are-suspended",
        note: "No countdown to the 5:20. The 8:10 is after the stated end, so it is an ordinary boat.",
        scenario: "evening-12-min",
        suspensions: fx(T("19:10")),
        marked: { suspended: ["T1635", "T1720", "T1805", "T1900"].map(boat), unconfirmed: [] },
        expect: {
          state: "suspended",
          primary: null,
          next: null,
          text: suspendedText,
          spoken: suspendedSpoken,
          rows: { [boat("T1720")]: "suspended", [boat("T1900")]: "suspended", [boat("T2010")]: "leave 7:50" },
          nextChange: at(MON, "17:00:00.001"),
        },
      },
      {
        id: "one-boat",
        note: "Only the 5:20 is before the end. The next boat of the same route doesn't take the answer while the 5:20 could still be caught.",
        scenario: "evening-12-min",
        suspensions: fx(T("17:30")),
        marked: { suspended: ["T1635", "T1720"].map(boat), unconfirmed: [] },
        expect: {
          ...only520,
          rows: { [boat("T1720")]: "suspended", [boat("T1805")]: "leave 5:45" },
          nextChange: at(MON, "17:00:00.001"),
        },
      },
      {
        id: "the-rows-use-an-estimate-from-here",
        note: "4:48 with 4 minutes' walk held over the usual 15, seen at 4:47. The answer has no boat of its own, so the footnote names the minutes the rows use: 6:05 less 4 + 5. The 7:00 is more than 90 minutes away: 15 + 5.",
        scenario: "browsing-without-commute",
        heldEstimate: WALK_4,
        suspensions: fx(T("17:30")),
        marked: { suspended: ["T1635", "T1720"].map(boat), unconfirmed: [] },
        expect: {
          ...only520,
          rows: { [boat("T1720")]: "suspended", [boat("T1805")]: "leave 5:56", [boat("T1900")]: "leave 6:40" },
          ...footnote("4 min walk from here + 5 min early", "4 minutes' walk from here, plus 5 minutes early", true),
        },
      },
      {
        id: "at-the-terminal-with-an-estimate-held",
        note: "The same rider at the terminal: no leave time uses the estimate there, so the footnote names the usual 15, as in any answer that isn't about a boat to board. A boat of today says when it arrives.",
        scenario: "browsing-without-commute",
        heldEstimate: WALK_4,
        atFrom: true,
        suspensions: fx(T("17:30")),
        marked: { suspended: ["T1635", "T1720"].map(boat), unconfirmed: [] },
        expect: {
          ...only520,
          rows: { [boat("T1720")]: "suspended", [boat("T1805")]: "arrives 6:30" },
          ...footnote(
            "15 min to the terminal + 5 min early",
            "15 minutes to the terminal, plus 5 minutes early",
            false,
          ),
        },
      },
      {
        id: "past-the-last-suspended-boat",
        note: "The 5:20's leave time has passed: the countdown is back, with no note about the 5:20.",
        scenario: "evening-12-min",
        now: T("17:05"),
        suspensions: fx(T("17:30")),
        marked: { suspended: ["T1635", "T1720"].map(boat), unconfirmed: [] },
        expect: {
          state: "leave",
          primary: { sailingId: boat("T1805"), leaveBy: T("17:45"), secondsRemaining: 2400 },
          next: { sailingId: boat("T1900"), leaveBy: T("18:40") },
          text: both(
            {
              headline: "Leave here in 40 min",
              detail: "Leave work by 5:45 · 6:05 ferry",
              next: "Next option: leave 6:40",
            },
            {
              headline: "Leave here in 40 min",
              detail: "Leave work by 17:45 · 18:05 ferry",
              next: "Next option: leave 18:40",
            },
          ),
          spoken: {
            h12: "Leave here in 40 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
            h24: "Leave here in 40 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40.",
          },
          rows: { [boat("T1720")]: "suspended" },
          nextChange: at(MON, "17:05:00.001"),
        },
      },
      {
        id: "the-alert-is-gone",
        note: "Unconfirmed until the end it stated.",
        scenario: "evening-12-min",
        suspensions: fx(T("19:10"), "unconfirmed"),
        marked: { suspended: [], unconfirmed: ["T1635", "T1720", "T1805", "T1900"].map(boat) },
        expect: {
          state: "suspended",
          primary: null,
          next: null,
          text: both(
            { lead: "Ferry service", headline: "Unconfirmed", detail: "Timetable: 5:20, then 6:05", next: NO_WORD },
            { lead: "Ferry service", headline: "Unconfirmed", detail: "Timetable: 17:20, then 18:05", next: NO_WORD },
          ),
          spoken: {
            h12: `Ferry service: Unconfirmed. Timetable: 5:20 PM, then 6:05 PM. ${NO_WORD}.`,
            h24: `Ferry service: Unconfirmed. Timetable: 17:20, then 18:05. ${NO_WORD}.`,
          },
          rows: { [boat("T1720")]: "unconfirmed" },
          nextChange: at(MON, "17:00:00.001"),
        },
      },
      {
        id: "starts-later",
        note: "The 5:20 leaves before the suspension starts. The next option skips the marked 6:05.",
        scenario: "evening-12-min",
        suspensions: fx(T("18:30"), "suspended", T("17:30")),
        marked: { suspended: [boat("T1805")], unconfirmed: [] },
        expect: {
          state: "leave",
          primary: { sailingId: boat("T1720"), leaveBy: T("17:00"), secondsRemaining: 720 },
          next: { sailingId: boat("T1900"), leaveBy: T("18:40") },
          text: both(
            {
              headline: "Leave here in 12 min",
              detail: "Leave work by 5:00 · 5:20 ferry",
              next: "Next option: leave 6:40",
            },
            {
              headline: "Leave here in 12 min",
              detail: "Leave work by 17:00 · 17:20 ferry",
              next: "Next option: leave 18:40",
            },
          ),
          spoken: {
            h12: "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 6:40 PM.",
            h24: "Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 18:40.",
          },
          rows: { [boat("T1805")]: "suspended" },
          nextChange: at(MON, "16:48:00.001"),
        },
      },
      {
        id: "another-route-still-runs",
        note: "The 6:05 is another route's boat between the same terminals, so the rider still has one to leave for.",
        scenario: "evening-12-min",
        routes: { T1805: "FY" },
        suspensions: fx(T("21:00")),
        marked: { suspended: ["T1635", "T1720", "T1900", "T2010"].map(boat), unconfirmed: [] },
        expect: {
          state: "leave",
          primary: { sailingId: boat("T1805"), leaveBy: T("17:45"), secondsRemaining: 3420 },
          next: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50") },
          text: both(
            {
              headline: "Leave here in 57 min",
              detail: "Leave work by 5:45 · 6:05 ferry",
              next: "Last boat of the day",
            },
            {
              headline: "Leave here in 57 min",
              detail: "Leave work by 17:45 · 18:05 ferry",
              next: "Last boat of the day",
            },
          ),
          spoken: {
            h12: "Leave here in 57 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Last boat of the day.",
            h24: "Leave here in 57 minutes. Leave work by 17:45 for the 18:05 ferry. Last boat of the day.",
          },
          rows: { [boat("T1720")]: "suspended", [boat("T1805")]: "leave 5:45" },
          nextChange: at(MON, "16:48:00.001"),
        },
      },
      {
        id: "a-marked-boat-cannot-be-picked",
        note: "Like a cancelled one, a pick of the 6:05 changes nothing.",
        scenario: "evening-12-min",
        suspensions: fx(T("19:10")),
        picked: boat("T1805"),
        marked: { suspended: ["T1635", "T1720", "T1805", "T1900"].map(boat), unconfirmed: [] },
        expect: {
          state: "suspended",
          primary: null,
          next: null,
          text: suspendedText,
          spoken: suspendedSpoken,
          rows: {},
          nextChange: at(MON, "17:00:00.001"),
        },
      },
      {
        id: "a-later-boat-picked",
        note: "The 8:10, after the end, can be picked while the answer says suspended.",
        scenario: "evening-12-min",
        suspensions: fx(T("19:10")),
        picked: boat("T2010"),
        marked: { suspended: ["T1635", "T1720", "T1805", "T1900"].map(boat), unconfirmed: [] },
        expect: {
          state: "leave",
          picked: true,
          primary: { sailingId: boat("T2010"), leaveBy: T("19:50"), secondsRemaining: 10_920 },
          next: { sailingId: id(TUE, "T0710"), leaveBy: at(TUE, "06:50") },
          text: both(
            { headline: "Leave at 7:50", detail: "Leave work by 7:50 · 8:10 ferry", next: "Last boat of the day" },
            { headline: "Leave at 19:50", detail: "Leave work by 19:50 · 20:10 ferry", next: "Last boat of the day" },
          ),
          spoken: {
            h12: "Leave at 7:50 PM. Leave work by 7:50 PM for the 8:10 PM ferry. Last boat of the day.",
            h24: "Leave at 19:50. Leave work by 19:50 for the 20:10 ferry. Last boat of the day.",
          },
          rows: {},
          nextChange: at(MON, "16:50:00.001"),
        },
      },
      {
        id: "no-time-to-the-terminal",
        note: "The answer that counts to the departure stops too.",
        scenario: "untimed-22-min",
        suspensions: fx(T("19:10")),
        marked: { suspended: ["T1635", "T1720", "T1805", "T1900"].map(boat), unconfirmed: [] },
        expect: {
          state: "suspended",
          primary: null,
          next: null,
          text: suspendedText,
          spoken: suspendedSpoken,
          rows: { [boat("T1720")]: "suspended", [boat("T2010")]: "arrives 8:35" },
          nextChange: at(MON, "17:20:00.001"),
        },
      },
      {
        id: "the-shuttle",
        note: "The alert's own word for the service leads the answer.",
        scenario: "evening-12-min",
        suspensions: fx(T("17:30"), "suspended", null, "shuttle"),
        marked: { suspended: ["T1635", "T1720"].map(boat), unconfirmed: [] },
        expect: {
          state: "suspended",
          primary: null,
          next: null,
          text: both(
            {
              lead: "Shuttle service",
              headline: "Suspended",
              detail: "Timetable: 5:20",
              next: "This boat may not run",
            },
            {
              lead: "Shuttle service",
              headline: "Suspended",
              detail: "Timetable: 17:20",
              next: "This boat may not run",
            },
          ),
          spoken: {
            h12: "Shuttle service: Suspended. Timetable: 5:20 PM. This boat may not run.",
            h24: "Shuttle service: Suspended. Timetable: 17:20. This boat may not run.",
          },
          rows: {},
          nextChange: at(MON, "17:00:00.001"),
        },
      },
      {
        id: "over",
        note: "A list whose suspension has ended, or is another route's, marks nothing.",
        scenario: "evening-12-min",
        like: true,
        suspensions: [...fx(T("16:30")), off(null, T("23:00"))],
        marked: { suspended: [], unconfirmed: [] },
      },
    ],
    reminders: [
      {
        id: "a-reminder-on-a-suspended-boat",
        note: "It still sounds.",
        now: T("17:00"),
        sailing: boat("T1720"),
        suspensions: fx(T("19:10")),
        body: {
          h12: "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane. This boat may not run.",
          h24: "Leave now for the 17:20 ferry from San Francisco to Alameda Seaplane. This boat may not run.",
        },
      },
      {
        id: "a-reminder-on-an-unconfirmed-boat",
        note: "The same words.",
        now: T("17:00"),
        sailing: boat("T1720"),
        suspensions: fx(T("19:10"), "unconfirmed"),
        body: {
          h12: "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane. This boat may not run.",
          h24: "Leave now for the 17:20 ferry from San Francisco to Alameda Seaplane. This boat may not run.",
        },
      },
    ],
  };
}
