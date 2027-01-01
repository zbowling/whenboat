// picked/cases.json: a sailing the rider picked from the rows
// (docs/domain/leave-time.md "A picked sailing").
//
// Hand-written, like everything build.mjs emits. Each case takes a scenario's
// board, plan, here and tooFar, and adds the pick (and its own instant).

export function pickedFixtures({ at, MON, TUE, id }) {
  const sail = (trip, leaveBy, date = MON) => ({ sailingId: id(date, trip), leaveBy });
  const both = (h12, h24) => ({
    h12: { notes: [], zoneNote: null, ...h12 },
    h24: { notes: [], zoneNote: null, ...h24 },
  });
  /** The answer without the pick, exactly the scenario's own. */
  const ignored = (caseId, note, scenario, trip) => ({
    id: caseId,
    note,
    scenario,
    picked: id(MON, trip),
    like: true,
    back: null,
  });
  /** The panel's link to the boat the answer has without the pick (`wayBack`). */
  const show = (trip, h12, h24, period = "PM", today = "") => ({
    sailingId: id(MON, trip),
    h12: { text: `Show ${today}${h12} ferry`, spoken: `Show ${today}${h12} ${period} ferry` },
    h24: { text: `Show ${today}${h24} ferry`, spoken: `Show ${today}${h24} ferry` },
  });
  const show520 = show("T1720", "5:20", "17:20");
  const show605 = show("T1805", "6:05", "18:05");
  /** At the from-terminal, a tapped boat held past its own time by a later estimate: the answer is as without the tap. */
  const atTheTerminal = (caseId, note, trip, now, predictedDeparture, answer) => ({
    id: caseId,
    note,
    scenario: "evening-12-min",
    atFrom: true,
    now,
    sailings: { [id(MON, trip)]: { predictedDeparture, predictionObservedAt: now } },
    picked: id(MON, trip),
    back: null,
    answer,
  });
  const T0840 = sail("T0840", at(TUE, "08:20"), TUE);
  /** A walk of 4 minutes from here, held since a minute ago, on a plan whose usual time is longer. */
  const heldWalk4 = {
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
      observedAt: at(MON, "16:47"),
    },
  };

  return {
    description:
      "computeAnswer({ …, picked }): picked is the id of a sailing the rider tapped in the rows, or null. Each case is the scenario's board, plan, here and tooFar with `picked`, at `now` (the scenario's own when absent). A picked sailing that is catchable (usable, leaveBy ≥ now on the minutes the answer uses for it) is the answer's primary, whatever its day: state leave or leaveNow, next the catchable sailing after it (text.next says `Last boat of the day` only when no usable boat on the same service date that hasn't left departs after it; one past its own leave time is named with its arrival, `Then 8:10 ferry · arrives 8:35`), missed null, and none of notes rules 1 and 2 (a cancelled sailing before it, the boat still in port); its own estimate and the coverage note stay. A picked sailing that neither departs today nor is on today's service has the detail `For the 7:10 AM ferry tomorrow` (`… on Mon`, the day as `Next: …` names it), since the headline already says when to leave; when its leave-by is on another date than its departure, `Mon 12:15 AM ferry · leave by tomorrow 11:55 PM`. The spoken answer says the same. expect.picked is true when the answer without the pick would be another one. A picked boat whose leave time has passed is the primary too while it is still in port, unless its reach is `cannot` or the rider is at the terminal: state leaveNow, detail `Might make the 5:20 ferry` when its reach is `tight`, else `Past your usual leave time for the 5:20 ferry` (a fresh estimate adds ` · est. 5:28`), next the first catchable sailing, and only the other-way and coverage notes. A pick that has left, is cancelled, can't be made or isn't on the board changes nothing (`like`: the scenario's own expectations, picked false). With no time to the terminal, or too far away, a pick still in port counts to its departure (state untimed). rail: continuum() under that answer: `lit` the primary's id (null when it isn't today's, or when its leave time has passed: it keeps its past-leave look), `next` the boat marked the next option, always one that leaves after the lit one; a lit boat at or beyond W takes the one place there. back: wayBack(answer, the answer without the pick), the panel's link: `Show 5:20 ferry` for the boat that answer has, its spoken form with the day period, `Show today's 5:20 ferry` when the panel's own boat leaves on another day; null when that answer has no boat to leave for today or is about the same boat. backIn: the same in 12 h in other languages. `atFrom` true puts the rider at the from-terminal (the commute plan's own `atFrom`, with the plan's minutes as the usual time) `heldEstimate` the estimate the commute plan holds, as in track/continuum.json (the detail is `Leave here by` only for a boat whose own minutes came from it: one that departs today within 90 minutes, when it is shorter than the usual time), and `sailings` patches sailings by id, as in arrive/cases.json; `answer` then pins the state, primary and headline in place of `expect`, picked is false, and the text is the one without the pick.",
    cases: [
      {
        id: "a-later-boat-today",
        note: "The 6:05 while the 5:20 can still be caught. The 5:20 stays on the rail, an outline before the lit boat, and is not the next option.",
        scenario: "evening-12-min",
        picked: id(MON, "T1805"),
        back: show520,
        backIn: {
          es: { text: "Ver el ferry de las 5:20", spoken: "Ver el ferry de las 5:20 p. m." },
          "zh-Hant": { text: "顯示5:20 的渡輪", spoken: "顯示下午5:20 的渡輪" },
          "zh-Hans": { text: "显示5:20 的渡轮", spoken: "显示下午5:20 的渡轮" },
          tl: { text: "Ipakita ang 5:20 na ferry", spoken: "Ipakita ang 5:20 PM na ferry" },
          vi: { text: "Xem chuyến phà 5:20", spoken: "Xem chuyến phà 5:20 CH" },
        },
        expect: {
          picked: true,
          state: "leave",
          primary: { ...sail("T1805", at(MON, "17:45")), secondsRemaining: 3420 },
          next: sail("T1900", at(MON, "18:40")),
          text: both(
            {
              headline: "Leave here in 57 min",
              detail: "Leave work by 5:45 · 6:05 ferry",
              next: "Next option: leave 6:40",
            },
            {
              headline: "Leave here in 57 min",
              detail: "Leave work by 17:45 · 18:05 ferry",
              next: "Next option: leave 18:40",
            },
          ),
          spoken: {
            h12: "Leave here in 57 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
            h24: "Leave here in 57 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40.",
          },
        },
        rail: {
          lit: id(MON, "T1805"),
          next: id(MON, "T1900"),
          listed: ["T1720", "T1805", "T1900"].map((t) => id(MON, t)),
        },
      },
      {
        id: "the-last-boat-hours-away",
        note: "8:10, leave by 7:50, 3 h 2 min away: `Leave at`. It is beyond W (120) and takes the one place there, so the 7:00, also beyond, isn't listed.",
        scenario: "evening-12-min",
        picked: id(MON, "T2010"),
        back: show520,
        expect: {
          picked: true,
          state: "leave",
          primary: { ...sail("T2010", at(MON, "19:50")), secondsRemaining: 10_920 },
          next: sail("T0710", at(TUE, "06:50"), TUE),
          text: both(
            { headline: "Leave at 7:50", detail: "Leave work by 7:50 · 8:10 ferry", next: "Last boat of the day" },
            { headline: "Leave at 19:50", detail: "Leave work by 19:50 · 20:10 ferry", next: "Last boat of the day" },
          ),
          spoken: {
            h12: "Leave at 7:50 PM. Leave work by 7:50 PM for the 8:10 PM ferry. Last boat of the day.",
            h24: "Leave at 19:50. Leave work by 19:50 for the 20:10 ferry. Last boat of the day.",
          },
        },
        rail: { lit: id(MON, "T2010"), next: null, listed: ["T1720", "T1805", "T2010"].map((t) => id(MON, t)) },
      },
      {
        id: "tomorrows-boat",
        note: "Another day's boat names its day in the detail. It isn't on today's rail, so nothing is lit.",
        scenario: "evening-12-min",
        picked: id(TUE, "T0710"),
        back: show("T1720", "5:20", "17:20", "PM", "today's "),
        backIn: {
          es: { text: "Ver el ferry de hoy a las 5:20", spoken: "Ver el ferry de hoy a las 5:20 p. m." },
          "zh-Hant": { text: "顯示今天5:20 的渡輪", spoken: "顯示今天下午5:20 的渡輪" },
          "zh-Hans": { text: "显示今天5:20 的渡轮", spoken: "显示今天下午5:20 的渡轮" },
          tl: {
            text: "Ipakita ang 5:20 na ferry ngayong araw",
            spoken: "Ipakita ang 5:20 PM na ferry ngayong araw",
          },
          vi: { text: "Xem chuyến phà 5:20 hôm nay", spoken: "Xem chuyến phà 5:20 CH hôm nay" },
        },
        expect: {
          picked: true,
          state: "leave",
          primary: { ...sail("T0710", at(TUE, "06:50"), TUE), secondsRemaining: 50_520 },
          next: T0840,
          text: both(
            {
              headline: "Leave at 6:50",
              detail: "For the 7:10 AM ferry tomorrow",
              next: "Next option: leave 8:20",
            },
            {
              headline: "Leave at 06:50",
              detail: "For the 07:10 ferry tomorrow",
              next: "Next option: leave 08:20",
            },
          ),
          spoken: {
            h12: "Leave at 6:50 AM. For the 7:10 AM ferry tomorrow. Next option: leave at 8:20 AM.",
            h24: "Leave at 06:50. For the 07:10 ferry tomorrow. Next option: leave at 08:20.",
          },
        },
        rail: { lit: null, next: null },
      },
      {
        id: "a-boat-whose-leave-day-differs",
        note: "Saturday 10:00: Sunday's 24:15 departs 12:15 AM Monday, and its leave time is 11:55 PM Sunday. The detail says both days.",
        scenario: "next-ferry-after-midnight",
        picked: id("2026-12-13", "N2415"),
        back: null,
        expect: {
          picked: true,
          state: "leave",
          primary: { ...sail("N2415", at("2026-12-13", "23:55"), "2026-12-13"), secondsRemaining: 136_500 },
          next: null,
          text: both(
            {
              headline: "Leave at 11:55",
              detail: "Mon 12:15 AM ferry · leave by tomorrow 11:55 PM",
              next: "Last boat of the day",
            },
            {
              headline: "Leave at 23:55",
              detail: "Mon 00:15 ferry · leave by tomorrow 23:55",
              next: "Last boat of the day",
            },
          ),
          spoken: {
            h12: "Leave at 11:55 PM. Mon 12:15 AM ferry, leave by tomorrow 11:55 PM. Last boat of the day.",
            h24: "Leave at 23:55. Mon 00:15 ferry, leave by tomorrow 23:55. Last boat of the day.",
          },
        },
        rail: { lit: null, next: null },
      },
      {
        id: "past-a-cancelled-boat",
        note: "The 5:20 is cancelled and the 6:05 is next; the 7:00 is picked. The cancelled boat's row says so, not a note.",
        scenario: "evening-cancelled-selects-next",
        picked: id(MON, "T1900"),
        back: show605,
        expect: {
          picked: true,
          state: "leave",
          primary: { ...sail("T1900", at(MON, "18:40")), secondsRemaining: 6720 },
          next: sail("T2010", at(MON, "19:50")),
          text: both(
            {
              headline: "Leave here in 1 hr 52 min",
              detail: "Leave work by 6:40 · 7:00 ferry",
              next: "Next option: leave 7:50",
            },
            {
              headline: "Leave here in 1 hr 52 min",
              detail: "Leave work by 18:40 · 19:00 ferry",
              next: "Next option: leave 19:50",
            },
          ),
          spoken: {
            h12: "Leave here in 1 hour 52 minutes. Leave work by 6:40 PM for the 7:00 PM ferry. Next option: leave at 7:50 PM.",
            h24: "Leave here in 1 hour 52 minutes. Leave work by 18:40 for the 19:00 ferry. Next option: leave at 19:50.",
          },
        },
      },
      {
        id: "with-a-boat-still-in-port",
        note: "5:10: the 5:20 is past its leave time and in port. Without a pick that is a note; about the 7:00 it isn't said.",
        scenario: "evening-12-min",
        now: at(MON, "17:10"),
        picked: id(MON, "T1900"),
        back: show605,
        expect: {
          picked: true,
          state: "leave",
          primary: { ...sail("T1900", at(MON, "18:40")), secondsRemaining: 5400 },
          next: sail("T2010", at(MON, "19:50")),
          text: both(
            {
              headline: "Leave here in 1 hr 30 min",
              detail: "Leave work by 6:40 · 7:00 ferry",
              next: "Next option: leave 7:50",
            },
            {
              headline: "Leave here in 1 hr 30 min",
              detail: "Leave work by 18:40 · 19:00 ferry",
              next: "Next option: leave 19:50",
            },
          ),
          spoken: {
            h12: "Leave here in 1 hour 30 minutes. Leave work by 6:40 PM for the 7:00 PM ferry. Next option: leave at 7:50 PM.",
            h24: "Leave here in 1 hour 30 minutes. Leave work by 18:40 for the 19:00 ferry. Next option: leave at 19:50.",
          },
        },
      },
      {
        id: "from-here",
        note: "The from-here basis (21 + 5) applies to the picked boat as it does to its row.",
        scenario: "here-browse-farther",
        picked: id(MON, "T1805"),
        back: show520,
        expect: {
          picked: true,
          state: "leave",
          primary: { ...sail("T1805", at(MON, "17:39")), secondsRemaining: 3540 },
          next: sail("T1900", at(MON, "18:34")),
          text: both(
            {
              headline: "Leave here in 59 min",
              detail: "Leave here by 5:39 · 6:05 ferry",
              next: "Next option: leave 6:34",
            },
            {
              headline: "Leave here in 59 min",
              detail: "Leave here by 17:39 · 18:05 ferry",
              next: "Next option: leave 18:34",
            },
          ),
          spoken: {
            h12: "Leave here in 59 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM.",
            h24: "Leave here in 59 minutes. Leave here by 17:39 for the 18:05 ferry. Next option: leave at 18:34.",
          },
        },
      },
      {
        id: "its-leave-time-passes",
        note: "5:46: the picked 6:05's leave time (5:45) has passed, but it hasn't left: the answer stays about it.",
        scenario: "evening-12-min",
        now: at(MON, "17:46"),
        picked: id(MON, "T1805"),
        back: show("T1900", "7:00", "19:00"),
        expect: {
          picked: true,
          state: "leaveNow",
          primary: { ...sail("T1805", at(MON, "17:45")), secondsRemaining: -60 },
          next: sail("T1900", at(MON, "18:40")),
          text: both(
            {
              headline: "Leave now",
              detail: "Past your usual leave time for the 6:05 ferry",
              next: "Next option: leave 6:40",
            },
            {
              headline: "Leave now",
              detail: "Past your usual leave time for the 18:05 ferry",
              next: "Next option: leave 18:40",
            },
          ),
          spoken: {
            h12: "Leave now. Past your usual leave time for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
            h24: "Leave now. Past your usual leave time for the 18:05 ferry. Next option: leave at 18:40.",
          },
        },
        rail: { lit: null, next: id(MON, "T1900") },
      },
      {
        id: "a-boat-you-might-make",
        note: "From here the 5:20's leave time (4:54) has passed; a brisk walk still makes it.",
        scenario: "here-tight",
        picked: id(MON, "T1720"),
        back: show605,
        expect: {
          picked: true,
          state: "leaveNow",
          primary: { ...sail("T1720", at(MON, "16:54")), secondsRemaining: -240 },
          next: sail("T1805", at(MON, "17:39")),
          text: both(
            { headline: "Leave now", detail: "Might make the 5:20 ferry", next: "Next option: leave 5:39" },
            { headline: "Leave now", detail: "Might make the 17:20 ferry", next: "Next option: leave 17:39" },
          ),
          spoken: {
            h12: "Leave now. Might make the 5:20 PM ferry. Next option: leave at 5:39 PM.",
            h24: "Leave now. Might make the 17:20 ferry. Next option: leave at 17:39.",
          },
        },
        rail: { lit: null, next: id(MON, "T1805") },
      },
      {
        id: "a-boat-you-might-make-another-way-could",
        note: "The other way's note stays.",
        scenario: "here-tight-other-way",
        picked: id(MON, "T1720"),
        back: show605,
        expect: {
          picked: true,
          state: "leaveNow",
          primary: { ...sail("T1720", at(MON, "16:54")), secondsRemaining: -240 },
          next: sail("T1805", at(MON, "17:39")),
          text: both(
            {
              headline: "Leave now",
              detail: "Might make the 5:20 ferry",
              next: "Next option: leave 5:39",
              notes: ["Driving could make the 5:20 ferry"],
            },
            {
              headline: "Leave now",
              detail: "Might make the 17:20 ferry",
              next: "Next option: leave 17:39",
              notes: ["Driving could make the 17:20 ferry"],
            },
          ),
          spoken: {
            h12: "Leave now. Might make the 5:20 PM ferry. Next option: leave at 5:39 PM. Driving could make the 5:20 PM ferry.",
            h24: "Leave now. Might make the 17:20 ferry. Next option: leave at 17:39. Driving could make the 17:20 ferry.",
          },
        },
      },
      {
        id: "a-delayed-boat-you-might-make",
        note: "The estimate goes after the detail, not in a note.",
        scenario: "here-cannot-delay-reopens",
        picked: id(MON, "T1720"),
        back: show605,
        expect: {
          picked: true,
          state: "leaveNow",
          primary: { ...sail("T1720", at(MON, "16:54")), secondsRemaining: -1320 },
          next: sail("T1805", at(MON, "17:39")),
          text: both(
            { headline: "Leave now", detail: "Might make the 5:20 ferry · est. 5:28", next: "Next option: leave 5:39" },
            {
              headline: "Leave now",
              detail: "Might make the 17:20 ferry · est. 17:28",
              next: "Next option: leave 17:39",
            },
          ),
          spoken: {
            h12: "Leave now. Might make the 5:20 PM ferry, est. 5:28 PM. Next option: leave at 5:39 PM.",
            h24: "Leave now. Might make the 17:20 ferry, est. 17:28. Next option: leave at 17:39.",
          },
        },
      },
      {
        id: "the-last-boat-past-its-leave-time",
        note: "7:55, the 8:10's leave time was 7:50. No later boat today.",
        scenario: "last-boat-of-the-day",
        now: at(MON, "19:55"),
        picked: id(MON, "T2010"),
        back: null,
        expect: {
          picked: true,
          state: "leaveNow",
          primary: { ...sail("T2010", at(MON, "19:50")), secondsRemaining: -300 },
          next: sail("T0710", at(TUE, "06:50"), TUE),
          text: both(
            {
              headline: "Leave now",
              detail: "Past your usual leave time for the 8:10 ferry",
              next: "Last boat of the day",
            },
            {
              headline: "Leave now",
              detail: "Past your usual leave time for the 20:10 ferry",
              next: "Last boat of the day",
            },
          ),
          spoken: {
            h12: "Leave now. Past your usual leave time for the 8:10 PM ferry. Last boat of the day.",
            h24: "Leave now. Past your usual leave time for the 20:10 ferry. Last boat of the day.",
          },
        },
      },
      {
        id: "the-last-boat-you-might-make",
        note: "Without the pick the answer is about the same 10:35, so there is no other boat to show.",
        scenario: "here-last-boat-slack",
        picked: id(MON, "T2235"),
        back: null,
        expect: {
          picked: true,
          state: "leaveNow",
          primary: { ...sail("T2235", at(MON, "21:42")), secondsRemaining: -2280 },
          next: sail("T0710", at(TUE, "06:55"), TUE),
          text: both(
            { headline: "Leave now", detail: "Might make the 10:35 ferry", next: "Last boat of the day" },
            { headline: "Leave now", detail: "Might make the 22:35 ferry", next: "Last boat of the day" },
          ),
          spoken: {
            h12: "Leave now. Might make the 10:35 PM ferry. Last boat of the day.",
            h24: "Leave now. Might make the 22:35 ferry. Last boat of the day.",
          },
        },
      },
      {
        id: "a-late-pick-with-a-later-boat-past-its-leave-time",
        note: "7:52 with boats at 8:00 and 8:10, whose leave times were 7:40 and 7:50 (20 minutes before). The rider picked the 8:00. The 8:10 departs after it on the same service date, so the 8:00 isn't the last boat of the day. The 8:10 has no leave time to give, so the line has its arrival.",
        scenario: "browsing-without-commute",
        now: at(MON, "19:52"),
        sailings: {
          [id(MON, "T1900")]: { scheduledDeparture: at(MON, "20:00"), scheduledArrival: at(MON, "20:25") },
        },
        picked: id(MON, "T1900"),
        back: null,
        expect: {
          picked: true,
          state: "leaveNow",
          primary: { ...sail("T1900", at(MON, "19:40")), secondsRemaining: -720 },
          next: sail("T0710", at(TUE, "06:50"), TUE),
          text: both(
            {
              headline: "Leave now",
              detail: "Past your usual leave time for the 8:00 ferry",
              next: "Then 8:10 ferry · arrives 8:35",
            },
            {
              headline: "Leave now",
              detail: "Past your usual leave time for the 20:00 ferry",
              next: "Then 20:10 ferry · arrives 20:35",
            },
          ),
          spoken: {
            h12: "Leave now. Past your usual leave time for the 8:00 PM ferry. Then the 8:10 PM ferry arrives at 8:35 PM.",
            h24: "Leave now. Past your usual leave time for the 20:00 ferry. Then the 20:10 ferry arrives at 20:35.",
          },
        },
      },
      {
        id: "a-late-pick-after-the-later-boat-left",
        note: "The same boats at 8:12, with the 8:00 still in port on an estimate of 8:20 and the 8:10 gone. No boat is left to depart after the 8:00, so it is the last boat of the day.",
        scenario: "browsing-without-commute",
        now: at(MON, "20:12"),
        sailings: {
          [id(MON, "T1900")]: {
            scheduledDeparture: at(MON, "20:00"),
            scheduledArrival: at(MON, "20:25"),
            predictedDeparture: at(MON, "20:20"),
            predictionObservedAt: at(MON, "20:11"),
          },
        },
        picked: id(MON, "T1900"),
        back: null,
        expect: {
          picked: true,
          state: "leaveNow",
          primary: { ...sail("T1900", at(MON, "19:40")), secondsRemaining: -1920 },
          next: sail("T0710", at(TUE, "06:50"), TUE),
          text: both(
            {
              headline: "Leave now",
              detail: "Past your usual leave time for the 8:00 ferry · est. 8:20",
              next: "Last boat of the day",
            },
            {
              headline: "Leave now",
              detail: "Past your usual leave time for the 20:00 ferry · est. 20:20",
              next: "Last boat of the day",
            },
          ),
          spoken: {
            h12: "Leave now. Past your usual leave time for the 8:00 PM ferry, est. 8:20 PM. Last boat of the day.",
            h24: "Leave now. Past your usual leave time for the 20:00 ferry, est. 20:20. Last boat of the day.",
          },
        },
      },
      {
        id: "the-last-boat-after-a-late-one",
        note: "7:46, and the 8:05 (leave time 7:45) is estimated for 8:20. The 8:10 is the answer, picked or not, and the last boat of the day: departures are in timetable order here, so a delay never puts the 8:05 after it. The note says the 8:05 is still in port.",
        scenario: "browsing-without-commute",
        now: at(MON, "19:46"),
        sailings: {
          [id(MON, "T1900")]: {
            scheduledDeparture: at(MON, "20:05"),
            scheduledArrival: at(MON, "20:30"),
            predictedDeparture: at(MON, "20:20"),
            predictionObservedAt: at(MON, "19:44"),
          },
        },
        picked: id(MON, "T2010"),
        back: null,
        expect: {
          picked: false,
          state: "leave",
          primary: { ...sail("T2010", at(MON, "19:50")), secondsRemaining: 240 },
          next: sail("T0710", at(TUE, "06:50"), TUE),
          text: both(
            {
              headline: "Leave here in 4 min",
              detail: "Leave by 7:50 · 8:10 ferry",
              next: "Last boat of the day",
              notes: ["Past your usual leave time for the 8:05 ferry · est. 8:20"],
            },
            {
              headline: "Leave here in 4 min",
              detail: "Leave by 19:50 · 20:10 ferry",
              next: "Last boat of the day",
              notes: ["Past your usual leave time for the 20:05 ferry · est. 20:20"],
            },
          ),
          spoken: {
            h12: "Leave here in 4 minutes. Leave by 7:50 PM for the 8:10 PM ferry. Last boat of the day. Past your usual leave time for the 8:05 PM ferry, est. 8:20 PM.",
            h24: "Leave here in 4 minutes. Leave by 19:50 for the 20:10 ferry. Last boat of the day. Past your usual leave time for the 20:05 ferry, est. 20:20.",
          },
        },
      },
      {
        id: "a-later-boat-on-the-estimate",
        note: "4:48 with 4 minutes' walk held over the usual 15. The 6:05 departs in 77 minutes, inside the 90 the estimate counts for, so its leave time is 4 + 5 before it and is from here. The 7:00 departs in 132 minutes: 15 + 5.",
        scenario: "browsing-without-commute",
        heldEstimate: heldWalk4,
        picked: id(MON, "T1805"),
        back: show520,
        expect: {
          picked: true,
          state: "leave",
          primary: { ...sail("T1805", at(MON, "17:56")), secondsRemaining: 4080 },
          next: sail("T1900", at(MON, "18:40")),
          text: both(
            {
              headline: "Leave here in 1 hr 8 min",
              detail: "Leave here by 5:56 · 6:05 ferry",
              next: "Next option: leave 6:40",
            },
            {
              headline: "Leave here in 1 hr 8 min",
              detail: "Leave here by 17:56 · 18:05 ferry",
              next: "Next option: leave 18:40",
            },
          ),
          spoken: {
            h12: "Leave here in 1 hour 8 minutes. Leave here by 5:56 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM.",
            h24: "Leave here in 1 hour 8 minutes. Leave here by 17:56 for the 18:05 ferry. Next option: leave at 18:40.",
          },
        },
      },
      {
        id: "a-later-boat-beyond-the-estimate",
        note: "The same with the 7:00 picked: its leave time is the usual 15 + 5 before it, so the detail doesn't say it is from here.",
        scenario: "browsing-without-commute",
        heldEstimate: heldWalk4,
        picked: id(MON, "T1900"),
        back: show520,
        expect: {
          picked: true,
          state: "leave",
          primary: { ...sail("T1900", at(MON, "18:40")), secondsRemaining: 6720 },
          next: sail("T2010", at(MON, "19:50")),
          text: both(
            {
              headline: "Leave here in 1 hr 52 min",
              detail: "Leave by 6:40 · 7:00 ferry",
              next: "Next option: leave 7:50",
            },
            {
              headline: "Leave here in 1 hr 52 min",
              detail: "Leave by 18:40 · 19:00 ferry",
              next: "Next option: leave 19:50",
            },
          ),
          spoken: {
            h12: "Leave here in 1 hour 52 minutes. Leave by 6:40 PM for the 7:00 PM ferry. Next option: leave at 7:50 PM.",
            h24: "Leave here in 1 hour 52 minutes. Leave by 18:40 for the 19:00 ferry. Next option: leave at 19:50.",
          },
        },
      },
      ignored(
        "a-boat-you-cannot-make",
        "Can't walk there in time: the row does nothing, and a pick of it is dropped.",
        "here-cannot",
        "T1720",
      ),
      ignored("the-next-boat-itself", "The answer is about it already.", "evening-12-min", "T1720"),
      ignored("a-boat-that-has-left", "The 4:35 left at 4:35.", "evening-12-min", "T1635"),
      ignored("a-cancelled-boat", "", "evening-cancelled-selects-next", "T1720"),
      atTheTerminal(
        "at-the-terminal-a-delayed-boat-past-its-time",
        "5:25, at the terminal. The 5:20 is estimated for 5:40 and still in port. The answer already counts to the 6:05's departure, so a tap on the 5:20 changes nothing.",
        "T1720",
        at(MON, "17:25"),
        at(MON, "17:40"),
        { state: "leave", primary: id(MON, "T1805"), headline: { h12: "Departs in 40 min", h24: "Departs in 40 min" } },
      ),
      atTheTerminal(
        "at-the-terminal-the-last-boat-past-its-time",
        "8:15, at the terminal. The 8:10, the day's last boat, is estimated for 8:25. A tap on it changes nothing: the answer names it as today's last boat without one.",
        "T2010",
        at(MON, "20:15"),
        at(MON, "20:25"),
        {
          state: "noMoreToday",
          primary: id(TUE, "T0710"),
          headline: { h12: "Past your leave time", h24: "Past your leave time" },
        },
      ),
      ignored("a-boat-not-on-the-board", "A new timetable renamed or dropped it.", "evening-12-min", "GONE"),
      {
        id: "untimed-later-boat",
        note: "No time to the terminal: a picked boat gets the same countdown to its departure.",
        scenario: "untimed-22-min",
        picked: id(MON, "T1805"),
        back: show520,
        expect: {
          picked: true,
          state: "untimed",
          primary: { ...sail("T1805", at(MON, "18:05")), secondsRemaining: 4020 },
          next: sail("T1900", at(MON, "19:00")),
          text: both(
            {
              headline: "Departs in 1 hr 7 min",
              detail: "6:05 ferry · arrives 6:30",
              next: "Then 7:00 ferry · arrives 7:25",
            },
            {
              headline: "Departs in 1 hr 7 min",
              detail: "18:05 ferry · arrives 18:30",
              next: "Then 19:00 ferry · arrives 19:25",
            },
          ),
          spoken: {
            h12: "Departs in 1 hour 7 minutes. For the 6:05 PM ferry, arriving at 6:30 PM. Then the 7:00 PM ferry arrives at 7:25 PM.",
            h24: "Departs in 1 hour 7 minutes. For the 18:05 ferry, arriving at 18:30. Then the 19:00 ferry arrives at 19:25.",
          },
        },
      },
      {
        id: "untimed-tomorrows-boat",
        note: "Another day's boat names its day, as with a leave time.",
        scenario: "untimed-22-min",
        picked: id(TUE, "T0710"),
        back: show("T1720", "5:20", "17:20", "PM", "today's "),
        expect: {
          picked: true,
          state: "untimed",
          primary: { ...sail("T0710", at(TUE, "07:10"), TUE), secondsRemaining: 51_120 },
          next: sail("T0840", at(TUE, "08:40"), TUE),
          text: both(
            {
              headline: "Departs at 7:10",
              detail: "For the 7:10 AM ferry tomorrow",
              next: "Then 8:40 ferry · arrives 9:05",
            },
            {
              headline: "Departs at 07:10",
              detail: "For the 07:10 ferry tomorrow",
              next: "Then 08:40 ferry · arrives 09:05",
            },
          ),
          spoken: {
            h12: "Departs at 7:10 AM. For the 7:10 AM ferry tomorrow. Then the 8:40 AM ferry arrives at 9:05 AM.",
            h24: "Departs at 07:10. For the 07:10 ferry tomorrow. Then the 08:40 ferry arrives at 09:05.",
          },
        },
      },
      {
        id: "too-far-later-boat",
        note: "Too far from here: a picked boat counts down to its departure, as with no time to the terminal.",
        scenario: "too-far-walk",
        picked: id(MON, "R2235"),
        back: show("R2105", "9:05", "21:05"),
        expect: {
          picked: true,
          state: "untimed",
          primary: { ...sail("R2235", at(MON, "22:35")), secondsRemaining: 7980 },
          next: sail("T0710", at(TUE, "07:10"), TUE),
          text: both(
            { headline: "Departs in 2 hr 13 min", detail: "10:35 ferry · arrives 11:00", next: "Last boat of the day" },
            { headline: "Departs in 2 hr 13 min", detail: "22:35 ferry · arrives 23:00", next: "Last boat of the day" },
          ),
          spoken: {
            h12: "Departs in 2 hours 13 minutes. For the 10:35 PM ferry, arriving at 11:00 PM. Last boat of the day.",
            h24: "Departs in 2 hours 13 minutes. For the 22:35 ferry, arriving at 23:00. Last boat of the day.",
          },
        },
      },
    ],
  };
}
