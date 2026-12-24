// gates/cases.json: the gate a boat leaves from, at the end of the lines that
// name the boat (docs/domain/leave-time.md "The gate").
//
// Hand-written, like everything build.mjs emits. The boards are other
// fixtures' own, with a gate put on the sailings each case names.

export function gateFixtures({ at, MON, TUE, id }) {
  const both = (h12, h24) => ({ h12, h24 });
  const G = { T1720: "G", T1805: "G", T1900: "G" };

  return {
    description:
      "A sailing's `gate` (the letter alone) is the gate it boards at, absent where the terminal has none. labels: gateLabel(gate, language). answers: computeAnswer on the scenario's board, plan, here and clock with `gates` (trip → gate, on every sailing of that trip; `*` is every other one) and `picked`; expect is text.detail and spoken. The gate ends the line about the boat the answer is for: every leave and leaveNow detail, `Might make the 10:35 ferry` for a boat still in port, and the at-the-terminal detail; with `plan.untimed` it follows the ferry (`5:20 ferry · Gate G · arrives 5:45`), before the arrival or estimate; spoken, `, Gate G` ends the same sentence. Lines about another boat (`Next option`, `Next: tomorrow …`, notes) never carry one, and nothing else in the answer changes. atTerminal: atTerminalText with `gate`. live: liveContent on live/cases.json's case (`group`, `case`) with `gates` on its board; expect is the shown text of each of its lines and the whole spoken text.",
    labels: [
      { lang: "en", gate: "G", expect: "Gate G" },
      { lang: "es", gate: "G", expect: "Puerta G" },
      { lang: "zh-Hant", gate: "G", expect: "G 號登船口" },
      { lang: "zh-Hans", gate: "G", expect: "G 号登船口" },
      { lang: "tl", gate: "G", expect: "Gate G" },
      { lang: "vi", gate: "G", expect: "Cổng G" },
    ],
    answers: {
      cases: [
        {
          id: "the-next-boat",
          note: "The 5:20 leaves from Gate G. The next option, the 6:05, has a gate too and doesn't say it.",
          scenario: "evening-12-min",
          gates: G,
          expect: {
            detail: both("Leave work by 5:00 · 5:20 ferry · Gate G", "Leave work by 17:00 · 17:20 ferry · Gate G"),
            spoken: both(
              "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry, Gate G. Next option: leave at 5:45 PM.",
              "Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry, Gate G. Next option: leave at 17:45.",
            ),
          },
        },
        {
          id: "a-boat-with-no-gate",
          note: "Only the boat after it has one: nothing changes.",
          scenario: "evening-12-min",
          gates: { T1805: "E" },
          expect: {
            detail: both("Leave work by 5:00 · 5:20 ferry", "Leave work by 17:00 · 17:20 ferry"),
            spoken: both(
              "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.",
              "Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45.",
            ),
          },
        },
        {
          id: "a-picked-boat-at-another-gate",
          note: "The 6:05 tapped in the rows: its own gate, not the next boat's.",
          scenario: "evening-12-min",
          gates: { T1720: "G", T1805: "E" },
          picked: id(MON, "T1805"),
          expect: {
            detail: both("Leave work by 5:45 · 6:05 ferry · Gate E", "Leave work by 17:45 · 18:05 ferry · Gate E"),
            spoken: both(
              "Leave here in 57 minutes. Leave work by 5:45 PM for the 6:05 PM ferry, Gate E. Next option: leave at 6:40 PM.",
              "Leave here in 57 minutes. Leave work by 17:45 for the 18:05 ferry, Gate E. Next option: leave at 18:40.",
            ),
          },
        },
        {
          id: "a-picked-boat-tomorrow",
          note: "The detail that names the day ends with the gate too.",
          scenario: "evening-12-min",
          gates: { T0710: "F" },
          picked: id(TUE, "T0710"),
          expect: {
            detail: both("For the 7:10 AM ferry tomorrow · Gate F", "For the 07:10 ferry tomorrow · Gate F"),
            spoken: both(
              "Leave at 6:50 AM. For the 7:10 AM ferry tomorrow, Gate F. Next option: leave at 8:20 AM.",
              "Leave at 06:50. For the 07:10 ferry tomorrow, Gate F. Next option: leave at 08:20.",
            ),
          },
        },
        {
          id: "no-time-to-the-terminal",
          note: "Location off and no time set. The gate follows the ferry, so it isn't taken for the arrival's.",
          scenario: "untimed-22-min",
          gates: G,
          picked: null,
          expect: {
            detail: both("5:20 ferry · Gate G · arrives 5:45", "17:20 ferry · Gate G · arrives 17:45"),
            spoken: both(
              "Departs in 22 minutes. For the 5:20 PM ferry, Gate G, arriving at 5:45 PM. Then the 6:05 PM ferry arrives at 6:30 PM.",
              "Departs in 22 minutes. For the 17:20 ferry, Gate G, arriving at 17:45. Then the 18:05 ferry arrives at 18:30.",
            ),
          },
        },
        {
          id: "no-time-to-the-terminal-delayed",
          scenario: "untimed-delayed",
          gates: G,
          picked: null,
          expect: {
            detail: both("5:20 ferry · Gate G · est. 5:28", "17:20 ferry · Gate G · est. 17:28"),
            spoken: both(
              "Departs in 22 minutes. For the 5:20 PM ferry, Gate G, estimated at 5:28 PM. Then the 6:05 PM ferry arrives at 6:30 PM.",
              "Departs in 22 minutes. For the 17:20 ferry, Gate G, estimated at 17:28. Then the 18:05 ferry arrives at 18:30.",
            ),
          },
        },
        {
          id: "a-delayed-boat-you-might-make",
          note: "After the estimate.",
          scenario: "here-cannot-delay-reopens",
          gates: G,
          picked: id(MON, "T1720"),
          expect: {
            detail: both(
              "Might make the 5:20 ferry · est. 5:28 · Gate G",
              "Might make the 17:20 ferry · est. 17:28 · Gate G",
            ),
            spoken: both(
              "Leave now. Might make the 5:20 PM ferry, est. 5:28 PM, Gate G. Next option: leave at 5:39 PM.",
              "Leave now. Might make the 17:20 ferry, est. 17:28, Gate G. Next option: leave at 17:39.",
            ),
          },
        },
        {
          id: "the-last-boat-still-in-port",
          note: "The boat the answer says might still be made; the next line is tomorrow's boat, with no gate.",
          scenario: "still-in-port-tight-other-way",
          gates: { T2235: "E", T0710: "G" },
          expect: {
            detail: both(
              "Might make the 10:35 ferry · last boat today · Gate E",
              "Might make the 22:35 ferry · last boat today · Gate E",
            ),
            spoken: both(
              "Leave now. Might make the 10:35 PM ferry, last boat today, Gate E. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Biking could make the 10:35 PM ferry.",
              "Leave now. Might make the 22:35 ferry, last boat today, Gate E. Next: tomorrow 07:10 ferry, leave by 06:55. Biking could make the 22:35 ferry.",
            ),
          },
        },
        {
          id: "no-more-boats-today",
          note: "Tomorrow's boat is named for when to leave, not where to stand: no gate.",
          scenario: "no-more-boats-today",
          gates: { T2010: "G", T0710: "G" },
          expect: {
            detail: both(
              "Next: tomorrow 7:10 AM ferry · leave by 6:50 AM",
              "Next: tomorrow 07:10 ferry · leave by 06:50",
            ),
            spoken: both(
              "No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today was 8:10 PM.",
              "No more boats today. Next: tomorrow 07:10 ferry, leave by 06:50. Last boat today was 20:10.",
            ),
          },
        },
      ],
    },
    atTerminal: {
      cases: [
        {
          id: "at-the-terminal",
          note: "Where it helps most: 5:12, inside the building, for the 5:20.",
          timeZone: "America/Los_Angeles",
          accessTo: "terminal",
          now: at(MON, "17:12"),
          departure: at(MON, "17:20"),
          ferry: at(MON, "17:20"),
          gate: "G",
          next: { ferry: at(MON, "18:05"), arrival: at(MON, "18:30") },
          expect: {
            detail: both(
              "You're at the terminal · 5:20 ferry · Gate G",
              "You're at the terminal · 17:20 ferry · Gate G",
            ),
            next: both("Then 6:05 ferry · arrives 6:30", "Then 18:05 ferry · arrives 18:30"),
            spoken: both(
              "Departs in 8 minutes. You're at the terminal for the 5:20 PM ferry, Gate G. Then the 6:05 PM ferry arrives at 6:30 PM.",
              "Departs in 8 minutes. You're at the terminal for the 17:20 ferry, Gate G. Then the 18:05 ferry arrives at 18:30.",
            ),
          },
        },
      ],
    },
    live: {
      cases: [
        {
          id: "countdown",
          group: "countdown",
          case: "countdown",
          gates: G,
          expect: {
            lines: [
              both("Leave by 5:00 · 5:20 ferry · Gate G", "Leave by 17:00 · 17:20 ferry · Gate G"),
              both("Then 6:05 ferry · leave by 5:45", "Then 18:05 ferry · leave by 17:45"),
            ],
            spoken: both(
              "Leave by 5:00 PM for the 5:20 PM ferry, Gate G. Arrives at 5:45 PM. Then the 6:05 PM ferry, leave by 5:45 PM. Demo timetable.",
              "Leave by 17:00 for the 17:20 ferry, Gate G. Arrives at 17:45. Then the 18:05 ferry, leave by 17:45. Demo timetable.",
            ),
          },
        },
        {
          id: "on-the-way",
          group: "trip",
          case: "trip-no-location",
          gates: G,
          expect: {
            lines: [
              both("Be there by 5:15 · 5:20 ferry · Gate G", "Be there by 17:15 · 17:20 ferry · Gate G"),
              both("If you miss it: 6:05 ferry · arrives 6:30", "If you miss it: 18:05 ferry · arrives 18:30"),
            ],
            spoken: both(
              "Be there by 5:15 PM for the 5:20 PM ferry, Gate G. Arrives at 5:45 PM. If you miss it, the 6:05 PM ferry arrives at 6:30 PM. Demo timetable.",
              "Be there by 17:15 for the 17:20 ferry, Gate G. Arrives at 17:45. If you miss it, the 18:05 ferry arrives at 18:30. Demo timetable.",
            ),
          },
        },
        {
          id: "on-track",
          group: "trip",
          case: "trip-on-track",
          gates: G,
          expect: {
            lines: [
              both("On track for the 5:20 ferry · Gate G", "On track for the 17:20 ferry · Gate G"),
              both("Be there by 5:15", "Be there by 17:15"),
            ],
            spoken: both(
              "On track for the 5:20 PM ferry, Gate G. Arrives at 5:45 PM. Be there by 5:15 PM. Demo timetable.",
              "On track for the 17:20 ferry, Gate G. Arrives at 17:45. Be there by 17:15. Demo timetable.",
            ),
          },
        },
        {
          id: "just-behind",
          group: "trip",
          case: "trip-just-behind",
          gates: G,
          expect: {
            lines: [
              both("Might make the 5:20 ferry · Gate G", "Might make the 17:20 ferry · Gate G"),
              both("If you miss it: 6:05 ferry · arrives 6:30", "If you miss it: 18:05 ferry · arrives 18:30"),
            ],
            spoken: both(
              "Might make the 5:20 PM ferry, Gate G. Arrives at 5:45 PM. If you miss it, the 6:05 PM ferry arrives at 6:30 PM. Demo timetable.",
              "Might make the 17:20 ferry, Gate G. Arrives at 17:45. If you miss it, the 18:05 ferry arrives at 18:30. Demo timetable.",
            ),
          },
        },
        {
          id: "arrived",
          group: "trip",
          case: "trip-arrived",
          gates: G,
          expect: {
            lines: [
              both("You're at the terminal · Gate G", "You're at the terminal · Gate G"),
              both("If you miss it: 6:05 ferry · arrives 6:30", "If you miss it: 18:05 ferry · arrives 18:30"),
            ],
            spoken: both(
              "You're at the terminal for the 5:20 PM ferry, Gate G. Arrives at 5:45 PM. If you miss it, the 6:05 PM ferry arrives at 6:30 PM. The 5:20 PM ferry is likely boarding. Demo timetable.",
              "You're at the terminal for the 17:20 ferry, Gate G. Arrives at 17:45. If you miss it, the 18:05 ferry arrives at 18:30. The 17:20 ferry is likely boarding. Demo timetable.",
            ),
          },
        },
        {
          id: "arrived-with-no-fresh-fix",
          group: "trip",
          case: "trip-arrived-then-stale",
          gates: G,
          expect: {
            lines: [
              both("5:20 ferry · Gate G", "17:20 ferry · Gate G"),
              both("If you miss it: 6:05 ferry · arrives 6:30", "If you miss it: 18:05 ferry · arrives 18:30"),
            ],
            spoken: both(
              "The 5:20 PM ferry, Gate G. Arrives at 5:45 PM. If you miss it, the 6:05 PM ferry arrives at 6:30 PM. The 5:20 PM ferry is likely boarding. Demo timetable.",
              "The 17:20 ferry, Gate G. Arrives at 17:45. If you miss it, the 18:05 ferry arrives at 18:30. The 17:20 ferry is likely boarding. Demo timetable.",
            ),
          },
        },
        {
          id: "no-buffer",
          group: "trip",
          case: "trip-buffer-0",
          gates: G,
          expect: {
            lines: [
              both("For the 5:20 ferry · Gate G", "For the 17:20 ferry · Gate G"),
              both("If you miss it: 6:05 ferry · arrives 6:30", "If you miss it: 18:05 ferry · arrives 18:30"),
            ],
            spoken: both(
              "For the 5:20 PM ferry, Gate G. Arrives at 5:45 PM. If you miss it, the 6:05 PM ferry arrives at 6:30 PM. Demo timetable.",
              "For the 17:20 ferry, Gate G. Arrives at 17:45. If you miss it, the 18:05 ferry arrives at 18:30. Demo timetable.",
            ),
          },
        },
        {
          id: "cannot-make-it",
          group: "trip",
          case: "trip-cannot-next-boat",
          gates: G,
          expect: {
            lines: [
              both("Can't walk to the 5:20 ferry in time", "Can't walk to the 17:20 ferry in time"),
              both("Next: 6:05 ferry · arrives 6:30", "Next: 18:05 ferry · arrives 18:30"),
            ],
            spoken: both(
              "Can't walk to the 5:20 PM ferry in time. Next: the 6:05 PM ferry, arrives at 6:30 PM. Demo timetable.",
              "Can't walk to the 17:20 ferry in time. Next: the 18:05 ferry, arrives at 18:30. Demo timetable.",
            ),
          },
        },
        {
          id: "cannot-make-it-then-stale",
          note: "The 5:20 is named again by its timer, heard as `Be there by 5:15 PM for the 5:20 PM ferry`: the rider can't make it, so no gate.",
          group: "trip",
          case: "trip-cannot-band-expired",
          gates: G,
          expect: {
            lines: [
              both("Be there by 6:00 · 6:05 ferry · Gate G", "Be there by 18:00 · 18:05 ferry · Gate G"),
              both("5:20 ferry departs in", "17:20 ferry departs in"),
            ],
            spoken: both(
              "Be there by 6:00 PM for the 6:05 PM ferry, Gate G. Arrives at 6:30 PM. Be there by 5:15 PM for the 5:20 PM ferry. Demo timetable.",
              "Be there by 18:00 for the 18:05 ferry, Gate G. Arrives at 18:30. Be there by 17:15 for the 17:20 ferry. Demo timetable.",
            ),
          },
        },
        {
          id: "leave-now-heard",
          group: "woodstock",
          case: "woodstock-leave-now",
          gates: { "*": "G" },
          expect: {
            lines: [
              both("Leave by 5:16 · 5:26 ferry · Gate G", "Leave by 17:16 · 17:26 ferry · Gate G"),
              both("Then 5:48 ferry · leave by 5:38", "Then 17:48 ferry · leave by 17:38"),
            ],
            spoken: both(
              "Leave now for the 5:26 PM ferry, Gate G. Arrives at 5:33 PM. Then the 5:48 PM ferry, leave by 5:38 PM. Demo timetable.",
              "Leave now for the 17:26 ferry, Gate G. Arrives at 17:33. Then the 17:48 ferry, leave by 17:38. Demo timetable.",
            ),
          },
        },
      ],
    },
  };
}
