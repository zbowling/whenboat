// rows/cases.json: the rows under the answer and the days of the full
// timetable (docs/domain/leave-time.md "A picked sailing",
// docs/design/components.md "Rows" and "Timetable").
//
// Hand-written, like everything build.mjs emits. `cases` takes a scenario's
// board, plan, here and tooFar, with the patches arrive/cases.json and
// suspensions/cases.json use.

export function rowsFixtures({ at, MON, TUE, id, board, sailing, SF, SEA }) {
  const mon = (...trips) => trips.map((t) => id(MON, t));
  const tue = (...trips) => trips.map((t) => id(TUE, t));
  const [T1720, T1805, T1900, T2010] = mon("T1720", "T1805", "T1900", "T2010");
  const [T0710, T0840] = tue("T0710", "T0840");
  const [R2105, R2235] = mon("R2105", "R2235");
  const evening = [T1720, T1805, T1900];
  const suspended = (until) => [
    { route: "FX", service: "ferry", start: at(MON, "07:50"), until: at(MON, until), state: "suspended" },
  ];

  // The full timetable's board: every day from Sun Dec 6 to Tue Dec 22 but
  // Sat Dec 12, which has no boats. Each day has a 7:10 AM, an 8:10 PM and a
  // 12:15 AM on the next calendar day, which arrives at 12:40 AM.
  const DAYS = Array.from({ length: 17 }, (_, i) => `2026-12-${String(6 + i).padStart(2, "0")}`);
  const NO_BOATS = "2026-12-12";
  const day = (n) => `2026-12-${String(n).padStart(2, "0")}`;
  const days = (first, last) => DAYS.filter((d) => d >= day(first) && d <= day(last));
  /** Dec 6 to 22, with Sunday Dec 13's 12:15 AM boat changed by `late`. */
  const seventeenDays = (late = {}) =>
    board({
      dates: DAYS.map((date) => ({ date, status: date === NO_BOATS ? "noService" : "service" })),
      sailings: DAYS.filter((d) => d !== NO_BOATS).flatMap((d) => [
        sailing(SF, SEA, d, "T0710", at(d, "07:10")),
        sailing(SF, SEA, d, "T2010", at(d, "20:10")),
        sailing(SF, SEA, d, "N2415", at(day(Number(d.slice(8)) + 1), "00:15"), d === "2026-12-13" ? late : {}),
      ]),
    });

  /** The 5:20 with an estimate for `predicted`, seen at `observed` (Monday, HH:MM). */
  const estimated = (predicted, observed, more = {}) => ({
    [T1720]: { predictedDeparture: at(MON, predicted), predictionObservedAt: at(MON, observed), ...more },
  });

  return {
    description:
      "The rows under the answer, their estimates, and the days of the full timetable. `cases`: the scenario's board, plan, here and tooFar at `now` (the scenario's own when absent), computeAnswer with `picked`, no time set (arrive/cases.json has the rows with one). The patches are the ones other families use: `sailings`, `atFrom` as in arrive/cases.json, `routes` and `suspensions` as in suspensions/cases.json. `listed`: the main screen's rows, the first three sailings still in port in timetable order, whatever their status (a cancelled or suspended boat, one past its leave time, another day's); the boat you're on is a separate row and isn't counted. `selected`: the highlighted row, the boat the panel says when to leave for: the primary while the state is leave, leaveNow or untimed, else null, so the first boat of another day is never highlighted under `No more boats today`. A picked boat is highlighted in place of the next one, and picking never changes `listed`. `shows`: every sailing in port, the full timetable's rows too, whose row a tap shows in the panel, in timetable order: any boat the rider can still catch, the one already there included, and one past its leave time, unless it can't be reached. A cancelled or suspended boat's row does nothing. `timetableDates`: the service dates the full timetable lists for `board` at `now`: today and the next 7 days, with yesterday first while one of its boats is still in port (a fresh later estimate and a cancelled boat count) or is the boat you're on (departedRow). A date with no boats is listed. In every case today has a boat still to leave.",
    cases: [
      {
        id: "the-next-three",
        note: "The canonical evening: the 8:10 is a tap target in the full timetable, and so are tomorrow's boats.",
        scenario: "evening-12-min",
        expect: { listed: evening, selected: T1720, shows: [...evening, T2010, T0710, T0840] },
      },
      {
        id: "a-cancelled-boat-first",
        note: "The 5:20 is cancelled and still in port: it keeps the first row, and its row does nothing.",
        scenario: "evening-cancelled-selects-next",
        expect: { listed: evening, selected: T1805, shows: [T1805, T1900, T2010, T0710, T0840] },
      },
      {
        id: "suspended-boats-around-the-next-one",
        note: "Only the 6:05's route still runs until 9 PM. The suspended 5:20 is before the next boat and keeps its row.",
        scenario: "evening-12-min",
        routes: { T1805: "FY" },
        suspensions: suspended("21:00"),
        expect: { listed: evening, selected: T1805, shows: [T1805, T0710, T0840] },
      },
      {
        id: "a-suspended-boat-past-its-leave-time",
        note: "5:05: the answer is about the 6:05 again, and the 5:20 is listed until it was due to leave.",
        scenario: "evening-12-min",
        now: at(MON, "17:05"),
        suspensions: suspended("17:30"),
        expect: { listed: evening, selected: T1805, shows: [T1805, T1900, T2010, T0710, T0840] },
      },
      {
        id: "the-next-boats-suspended",
        note: "The answer is `Suspended`: nothing is highlighted.",
        scenario: "evening-12-min",
        suspensions: suspended("19:10"),
        expect: { listed: evening, selected: null, shows: [T2010, T0710, T0840] },
      },
      {
        id: "a-boat-past-its-leave-time",
        note: "5:10, no location: the 5:20 is still in port, so its row stays and shows it.",
        scenario: "evening-12-min",
        now: at(MON, "17:10"),
        expect: { listed: evening, selected: T1805, shows: [...evening, T2010, T0710, T0840] },
      },
      {
        id: "a-boat-you-might-make",
        note: "From here the 5:20 takes a brisk walk.",
        scenario: "here-tight",
        expect: { listed: evening, selected: T1805, shows: [...evening, T2010, T0710, T0840] },
      },
      {
        id: "a-boat-you-cannot-make",
        note: "`can't walk there in time`: listed, and its row does nothing.",
        scenario: "here-cannot",
        expect: { listed: evening, selected: T1805, shows: [T1805, T1900, T2010, T0710, T0840] },
      },
      {
        id: "no-time-to-the-terminal",
        note: "The answer counts to the 5:20's departure: it is highlighted, and every row shows its boat.",
        scenario: "untimed-22-min",
        expect: { listed: evening, selected: T1720, shows: [...evening, T2010, T0710, T0840] },
      },
      {
        id: "too-far",
        note: "As with no time to the terminal. Today has two boats left, so the third row is tomorrow's.",
        scenario: "too-far-walk",
        expect: { listed: [R2105, R2235, T0710], selected: R2105, shows: [R2105, R2235, T0710] },
      },
      {
        id: "at-the-terminal",
        note: "Counting to the 5:20's departure from the terminal.",
        scenario: "evening-12-min",
        atFrom: true,
        expect: { listed: evening, selected: T1720, shows: [...evening, T2010, T0710, T0840] },
      },
      {
        id: "no-more-boats-today",
        note: "8:30 PM: tomorrow's 7:10 is the answer's boat, but the panel says `No more boats today`, so nothing is highlighted. A tap shows it.",
        scenario: "no-more-boats-today",
        expect: { listed: [T0710, T0840], selected: null, shows: [T0710, T0840] },
      },
      {
        id: "the-last-boat-in-port-and-nothing-after",
        note: "7:55: the 8:10's leave time (7:50) has passed and tomorrow has no verified timetable. The answer has no boat, and the 8:10 is still listed.",
        scenario: "no-verified-timetable-tomorrow",
        now: at(MON, "19:55"),
        expect: { listed: [T2010], selected: null, shows: [T2010] },
      },
      {
        id: "a-picked-boat",
        note: "The 7:00: the highlight moves to it and the rows stay.",
        scenario: "evening-12-min",
        picked: T1900,
        expect: { listed: evening, selected: T1900, shows: [...evening, T2010, T0710, T0840] },
      },
      {
        id: "a-picked-boat-of-another-day",
        note: "Tomorrow's 7:10, picked: the panel says when to leave for it, so its row in the full timetable is highlighted.",
        scenario: "evening-12-min",
        picked: T0710,
        expect: { listed: evening, selected: T0710, shows: [...evening, T2010, T0710, T0840] },
      },
      {
        id: "after-midnight",
        note: "Tue 12:05 AM: Monday's 12:30 AM boat comes first.",
        scenario: "after-midnight-gtfs-over-24h",
        expect: {
          listed: [id(MON, "T2430"), T0710],
          selected: id(MON, "T2430"),
          shows: [id(MON, "T2430"), T0710],
        },
      },
    ],
    estimates: {
      description:
        "A row's estimate and the whole row as a screen reader hears it, on the main screen and in the full timetable, in English and both clocks. The inputs are those of `cases`, `picked` included. Each case names only the rows it is about. `estimate`: `est. 5:30` (note.estimated without its note and dot), or null. It shows on a boat that runs, while the estimate is fresh (600 s, inclusive) and differs from the timetable: one the rider can catch, one past its leave time, one with no leave time and the boat you're on. Never on one the rider can't take: a cancelled or suspended boat, one that skips the stop, or one with no boarding or no drop-off here. `heard`: the ferry, the row's status, `estimated 5:30 PM` and the arrival, joined by punct.spokenSeparator, before anything about the boat, the parking, a connection, a reminder or what a tap does. At the terminal, for every boat that departs today whatever is picked, and with no leave time, the row's status is its arrival, so the estimate comes before it; a boat with no arrival in the timetable then has no status at all. The estimate never changes the arrival, and only an earlier one changes the leave time.",
      cases: [
        {
          id: "a-late-boat",
          note: "The 5:20 is expected at 5:30, seen 2 minutes ago. A delay adds no time: 5:20 − 15 − 5 is still 5:00. The 6:05 has no estimate.",
          scenario: "evening-12-min",
          sailings: estimated("17:30", "16:46"),
          expect: [
            {
              sailingId: T1720,
              estimate: { h12: "est. 5:30", h24: "est. 17:30" },
              heard: {
                h12: "5:20 PM ferry, leave by 5:00 PM, estimated 5:30 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, leave by 17:00, estimated 17:30, arrives at 17:45",
              },
            },
            {
              sailingId: T1805,
              estimate: null,
              heard: {
                h12: "6:05 PM ferry, leave by 5:45 PM, arrives at 6:30 PM",
                h24: "18:05 ferry, leave by 17:45, arrives at 18:30",
              },
            },
          ],
        },
        {
          id: "an-early-boat",
          note: "Expected at 5:15: 5:15 − 15 − 5 = 4:55.",
          scenario: "evening-12-min",
          sailings: estimated("17:15", "16:46"),
          expect: [
            {
              sailingId: T1720,
              estimate: { h12: "est. 5:15", h24: "est. 17:15" },
              heard: {
                h12: "5:20 PM ferry, leave by 4:55 PM, estimated 5:15 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, leave by 16:55, estimated 17:15, arrives at 17:45",
              },
            },
          ],
        },
        {
          id: "past-its-leave-time",
          note: "5:10, and the 5:20's leave time was 5:00. The estimate is a minute old.",
          scenario: "evening-12-min",
          now: at(MON, "17:10"),
          sailings: estimated("17:30", "17:09"),
          expect: [
            {
              sailingId: T1720,
              estimate: { h12: "est. 5:30", h24: "est. 17:30" },
              heard: {
                h12: "5:20 PM ferry, past leave time, estimated 5:30 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, past leave time, estimated 17:30, arrives at 17:45",
              },
            },
          ],
        },
        {
          id: "no-leave-time",
          note: "4:58 with no time to the terminal: the status is `arrives at 5:45 PM`, once, after the estimate.",
          scenario: "untimed-22-min",
          sailings: estimated("17:30", "16:56"),
          expect: [
            {
              sailingId: T1720,
              estimate: { h12: "est. 5:30", h24: "est. 17:30" },
              heard: {
                h12: "5:20 PM ferry, estimated 5:30 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, estimated 17:30, arrives at 17:45",
              },
            },
          ],
        },
        {
          id: "at-the-terminal",
          note: "4:48 at San Francisco: the rows give the arrival and no leave time, so it is heard once, after the estimate. The 6:05 has no estimate.",
          scenario: "evening-12-min",
          atFrom: true,
          sailings: estimated("17:30", "16:46"),
          expect: [
            {
              sailingId: T1720,
              estimate: { h12: "est. 5:30", h24: "est. 17:30" },
              heard: {
                h12: "5:20 PM ferry, estimated 5:30 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, estimated 17:30, arrives at 17:45",
              },
            },
            {
              sailingId: T1805,
              estimate: null,
              heard: {
                h12: "6:05 PM ferry, arrives at 6:30 PM",
                h24: "18:05 ferry, arrives at 18:30",
              },
            },
          ],
        },
        {
          id: "at-the-terminal-a-late-boat-past-its-time",
          note: "5:22: the 5:20's time has passed and it is still in port on an estimate of 5:30, seen 5 minutes ago. Nobody at the terminal is past a leave time, so its row gives its arrival like the others.",
          scenario: "evening-12-min",
          now: at(MON, "17:22"),
          atFrom: true,
          sailings: estimated("17:30", "17:17"),
          expect: [
            {
              sailingId: T1720,
              estimate: { h12: "est. 5:30", h24: "est. 17:30" },
              heard: {
                h12: "5:20 PM ferry, estimated 5:30 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, estimated 17:30, arrives at 17:45",
              },
            },
            {
              sailingId: T1805,
              estimate: null,
              heard: {
                h12: "6:05 PM ferry, arrives at 6:30 PM",
                h24: "18:05 ferry, arrives at 18:30",
              },
            },
          ],
        },
        {
          id: "at-the-terminal-the-last-boat-past-its-time",
          note: "8:15: the 8:10 is the day's last boat, still in port on an estimate of 8:25 seen a minute ago. No boat is left to count to, and its row gives its arrival all the same: what a row says follows where the rider is, not what the panel says.",
          scenario: "evening-12-min",
          now: at(MON, "20:15"),
          atFrom: true,
          sailings: {
            [T2010]: { predictedDeparture: at(MON, "20:25"), predictionObservedAt: at(MON, "20:14") },
          },
          expect: [
            {
              sailingId: T2010,
              estimate: { h12: "est. 8:25", h24: "est. 20:25" },
              heard: {
                h12: "8:10 PM ferry, estimated 8:25 PM, arrives at 8:35 PM",
                h24: "20:10 ferry, estimated 20:25, arrives at 20:35",
              },
            },
          ],
        },
        {
          id: "at-the-terminal-no-arrival",
          note: "4:48, and the timetable gives the 5:20 and the 6:05 no arrival. A rider at the terminal is never told when to leave for a boat of today, so these rows have no status words: the ferry is heard alone, or with its estimate.",
          scenario: "evening-12-min",
          atFrom: true,
          sailings: {
            ...estimated("17:30", "16:46", { scheduledArrival: null }),
            [T1805]: { scheduledArrival: null },
          },
          expect: [
            {
              sailingId: T1720,
              estimate: { h12: "est. 5:30", h24: "est. 17:30" },
              heard: { h12: "5:20 PM ferry, estimated 5:30 PM", h24: "17:20 ferry, estimated 17:30" },
            },
            {
              sailingId: T1805,
              estimate: null,
              heard: { h12: "6:05 PM ferry", h24: "18:05 ferry" },
            },
          ],
        },
        {
          id: "at-the-terminal-tomorrows-boat-picked",
          note: "5:10 with tomorrow's 7:10 picked: the panel says when to leave for that boat, and today's rows still give their arrivals. The usual 15 + 5 minutes would have put the 5:20's leave time at 5:00.",
          scenario: "evening-12-min",
          now: at(MON, "17:10"),
          atFrom: true,
          picked: T0710,
          sailings: estimated("17:30", "17:09"),
          expect: [
            {
              sailingId: T1720,
              estimate: { h12: "est. 5:30", h24: "est. 17:30" },
              heard: {
                h12: "5:20 PM ferry, estimated 5:30 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, estimated 17:30, arrives at 17:45",
              },
            },
            {
              sailingId: T1805,
              estimate: null,
              heard: {
                h12: "6:05 PM ferry, arrives at 6:30 PM",
                h24: "18:05 ferry, arrives at 18:30",
              },
            },
          ],
        },
        {
          id: "the-boat-youre-on",
          note: "5:32: the 5:20 left at 5:30 by an estimate seen at 5:25, 7 minutes ago, and arrives at 5:45.",
          scenario: "evening-12-min",
          now: at(MON, "17:32"),
          sailings: estimated("17:30", "17:25"),
          expect: [
            {
              sailingId: T1720,
              estimate: { h12: "est. 5:30", h24: "est. 17:30" },
              heard: {
                h12: "5:20 PM ferry, departed, estimated 5:30 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, departed, estimated 17:30, arrives at 17:45",
              },
            },
          ],
        },
        {
          id: "on-time",
          note: "Expected at 5:20, as the timetable says.",
          scenario: "evening-12-min",
          sailings: estimated("17:20", "16:46"),
          expect: [
            {
              sailingId: T1720,
              estimate: null,
              heard: {
                h12: "5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, leave by 17:00, arrives at 17:45",
              },
            },
          ],
        },
        {
          id: "ten-minutes-old",
          note: "Seen at 4:38, exactly 600 s ago: still fresh.",
          scenario: "evening-12-min",
          sailings: estimated("17:30", "16:38"),
          expect: [
            {
              sailingId: T1720,
              estimate: { h12: "est. 5:30", h24: "est. 17:30" },
              heard: {
                h12: "5:20 PM ferry, leave by 5:00 PM, estimated 5:30 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, leave by 17:00, estimated 17:30, arrives at 17:45",
              },
            },
          ],
        },
        {
          id: "too-old",
          note: "Seen at 4:37, 11 minutes ago.",
          scenario: "evening-12-min",
          sailings: estimated("17:30", "16:37"),
          expect: [
            {
              sailingId: T1720,
              estimate: null,
              heard: {
                h12: "5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM",
                h24: "17:20 ferry, leave by 17:00, arrives at 17:45",
              },
            },
          ],
        },
        {
          id: "cancelled",
          note: "It doesn't run, so it has neither an estimate nor an arrival.",
          scenario: "evening-12-min",
          sailings: estimated("17:30", "16:46", { status: "cancelled" }),
          expect: [
            {
              sailingId: T1720,
              estimate: null,
              heard: { h12: "5:20 PM ferry, cancelled", h24: "17:20 ferry, cancelled" },
            },
          ],
        },
        {
          id: "no-boarding",
          note: "It runs, but nobody can get on at San Francisco: neither an estimate nor an arrival.",
          scenario: "evening-12-min",
          sailings: estimated("17:30", "16:46", { boarding: "none" }),
          expect: [
            {
              sailingId: T1720,
              estimate: null,
              heard: { h12: "5:20 PM ferry, no boarding here", h24: "17:20 ferry, no boarding here" },
            },
          ],
        },
        {
          id: "no-drop-off",
          note: "It runs, but nobody can get off at Alameda Seaplane.",
          scenario: "evening-12-min",
          sailings: estimated("17:30", "16:46", { alighting: "none" }),
          expect: [
            {
              sailingId: T1720,
              estimate: null,
              heard: {
                h12: "5:20 PM ferry, no drop-off at Alameda Seaplane",
                h24: "17:20 ferry, no drop-off at Alameda Seaplane",
              },
            },
          ],
        },
        {
          id: "suspended",
          note: "It has no estimate, and keeps its arrival (docs/domain/suspensions.md).",
          scenario: "evening-12-min",
          sailings: estimated("17:30", "16:46"),
          suspensions: suspended("17:30"),
          expect: [
            {
              sailingId: T1720,
              estimate: null,
              heard: {
                h12: "5:20 PM ferry, suspended, arrives at 5:45 PM",
                h24: "17:20 ferry, suspended, arrives at 17:45",
              },
            },
          ],
        },
      ],
    },
    timetableDates: {
      cases: [
        {
          id: "a-week-ahead",
          note: "Mon 4:48 PM: today and the next 7 days, Saturday's `No boats` among them. Sunday's 12:15 AM boat arrived this morning.",
          board: seventeenDays(),
          now: at(MON, "16:48"),
          expect: days(7, 14),
        },
        {
          id: "last-nights-boat-in-port",
          note: "Mon Dec 14, 12:05 AM: Sunday's 12:15 AM boat hasn't left, so Sunday comes first, on top of the 8 days.",
          board: seventeenDays(),
          now: at("2026-12-14", "00:05"),
          expect: days(13, 21),
        },
        {
          id: "last-nights-boat-cancelled",
          note: "Its row says `cancelled` until 12:15.",
          board: seventeenDays({ status: "cancelled" }),
          now: at("2026-12-14", "00:05"),
          expect: days(13, 21),
        },
        {
          id: "on-last-nights-boat",
          note: "12:20 AM: it left at 12:15 and arrives at 12:40. It is the boat you're on.",
          board: seventeenDays(),
          now: at("2026-12-14", "00:20"),
          expect: days(13, 21),
        },
        {
          id: "last-nights-boat-held-by-an-estimate",
          note: "12:20 AM, estimated for 12:30: still in port.",
          board: seventeenDays({ predicted: at("2026-12-14", "00:30"), observed: at("2026-12-14", "00:19") }),
          now: at("2026-12-14", "00:20"),
          expect: days(13, 21),
        },
        {
          id: "last-nights-boat-arrived",
          note: "12:41 AM: Sunday is over.",
          board: seventeenDays(),
          now: at("2026-12-14", "00:41"),
          expect: days(14, 21),
        },
      ],
    },
  };
}
