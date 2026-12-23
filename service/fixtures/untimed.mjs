// The rider's time to the terminal isn't known (docs/domain/leave-time.md "No
// time to the terminal"): location is off and they haven't set one. The answer
// counts down to the boat and never says when to leave.
//
// Hand-written, like everything build.mjs emits: board B0 (baseBoard), every
// boat arriving 25 minutes after it leaves.

/** The plan answer.ts `untimedPlan` makes: no minutes, `untimed`, and the terminal's boarding line when it has one. */
export const untimedPlan = (accessTo = "terminal", line = null) => ({
  accessMinutes: 0,
  marginMinutes: 0,
  placeLabel: null,
  mode: null,
  parkingMinutes: null,
  ownMinutes: false,
  accessTo,
  untimed: true,
  ...(line && { line }),
});

export const UNTIMED_RULE =
  "plan.untimed (absent: false) is true when nobody knows the rider's time to the terminal (pace/cases.json `untimed`); accessMinutes and marginMinutes are then 0, so every leaveBy is the effective departure. Where the state would be leave or leaveNow it is `untimed`. Headline: the countdown to the boat, rounded down (`Departs in 22 min`, `Departs in 1 hr 7 min`, `Departs at 7:10` from 3 hours, `Departing now` under 60 s). Detail: `5:20 ferry · arrives 5:45`; `5:20 ferry · est. 5:28` when a fresh estimate moved it; `5:20 ferry` with no timetable arrival; a picked sailing of another day as without `untimed`. Next: `Then 6:05 ferry · arrives 6:30` (the sailing after it on the same service date), else `Last boat of the day`. The day's last boat, kept in port by a fresh later estimate, stays the answer (secondsRemaining below 0, `Departing now`) until it leaves. Of several, it is the last of them to leave by the timetable, as in \"A boat still in port\", so `Last boat of the day` is true. Notes: cancellations and skipped stops before the boat, and unknown coverage; never a leave time that passed. Another day's boat: `Next: tomorrow 7:10 AM ferry`. Rows: every usable sailing, on any day, has its arrival words as its status and no leave time. Footnote: `Your time to the terminal isn't set` (`to the dock` with accessTo dock), the `line` note when the boat is in a boarding-line window, then the operator. The track rests. nextChange counts down to the departure as it does to a leave-by.";

export function untimedFixtures(h) {
  const { at, MON, TUE, id, baseBoard, shuttle, textBoth, sp, seg, footnote, OPERATOR_SEG } = h;
  const { arrivalOnlyRow, unusableRow, rowList, departedRow, NO_DEPARTED } = h;
  const T = (trip, date = MON) => id(date, trip);
  const row = (trip, date = MON) => arrivalOnlyRow(T(trip, date));
  const TUE_ROWS = [row("T0710", TUE), row("T0840", TUE)];
  const EVENING_ROWS = [row("T1805"), row("T1900"), row("T2010"), ...TUE_ROWS];
  const notSet = (place) => seg("plan", `Your time to the ${place} isn't set`, `Your time to the ${place} isn't set`);
  const NOT_SET = footnote(notSet("terminal"), OPERATOR_SEG);
  const LINE_NOTE = seg("line", "boarding line may be long at this time", "The boarding line may be long at this time");
  const EVENING_LINE = {
    timeZone: "America/Los_Angeles",
    windows: [{ minutes: 8, days: [1, 2, 3, 4, 5], from: "16:30", to: "18:30" }],
  };
  const live = (observed) => ({ realtime: { status: "fresh", observedAt: observed, fetchedAt: observed } });
  const PLAN = untimedPlan();
  const T1720 = { sailingId: T("T1720"), leaveBy: at(MON, "17:20") };
  const T1805 = { sailingId: T("T1805"), leaveBy: at(MON, "18:05") };
  const T1900 = { sailingId: T("T1900"), leaveBy: at(MON, "19:00") };

  const UNTIMED_22 = {
    state: "untimed",
    primary: { ...T1720, secondsRemaining: 1320 },
    next: T1805,
    missed: null,
    estimate: "none",
    text: textBoth(
      {
        headline: "Departs in 22 min",
        detail: "5:20 ferry · arrives 5:45",
        next: "Then 6:05 ferry · arrives 6:30",
      },
      {
        headline: "Departs in 22 min",
        detail: "17:20 ferry · arrives 17:45",
        next: "Then 18:05 ferry · arrives 18:30",
      },
    ),
    spoken: sp(
      "Departs in 22 minutes. For the 5:20 PM ferry, arriving at 5:45 PM. Then the 6:05 PM ferry arrives at 6:30 PM.",
      "Departs in 22 minutes. For the 17:20 ferry, arriving at 17:45. Then the 18:05 ferry arrives at 18:30.",
    ),
    ...NOT_SET,
    rows: rowList(row("T1720"), ...EVENING_ROWS),
  };

  const cases = [
    {
      id: "untimed-22-min",
      title: "Location off and no time set, 4:58 PM: the countdown is to the 5:20 itself, with no leave time",
      now: at(MON, "16:58"),
      board: baseBoard(),
      plan: PLAN,
      expect: UNTIMED_22,
      departed: departedRow(T("T1635")),
      nextChange: at(MON, "16:58:00.001"),
    },
    {
      id: "untimed-departing-now",
      title: "25 seconds before the 5:20 leaves",
      now: at(MON, "17:19:35"),
      board: baseBoard(),
      plan: PLAN,
      expect: {
        state: "untimed",
        primary: { ...T1720, secondsRemaining: 25 },
        next: T1805,
        missed: null,
        estimate: "none",
        text: textBoth(
          { headline: "Departing now", detail: "5:20 ferry · arrives 5:45", next: "Then 6:05 ferry · arrives 6:30" },
          {
            headline: "Departing now",
            detail: "17:20 ferry · arrives 17:45",
            next: "Then 18:05 ferry · arrives 18:30",
          },
        ),
        spoken: sp(
          "Departing now. For the 5:20 PM ferry, arriving at 5:45 PM. Then the 6:05 PM ferry arrives at 6:30 PM.",
          "Departing now. For the 17:20 ferry, arriving at 17:45. Then the 18:05 ferry arrives at 18:30.",
        ),
        ...NOT_SET,
        rows: rowList(row("T1720"), ...EVENING_ROWS),
      },
      departed: NO_DEPARTED,
      nextChange: at(MON, "17:20:00.001"),
    },
    {
      id: "untimed-delayed",
      title: "A fresh estimate of 5:28 shows beside the boat and never lengthens the countdown",
      now: at(MON, "16:58"),
      board: baseBoard({ T1720: { predicted: at(MON, "17:28"), observed: at(MON, "16:56") } }, live(at(MON, "16:56"))),
      plan: PLAN,
      expect: {
        state: "untimed",
        primary: { ...T1720, secondsRemaining: 1320 },
        next: T1805,
        missed: null,
        estimate: "fresh",
        text: textBoth(
          { headline: "Departs in 22 min", detail: "5:20 ferry · est. 5:28", next: "Then 6:05 ferry · arrives 6:30" },
          {
            headline: "Departs in 22 min",
            detail: "17:20 ferry · est. 17:28",
            next: "Then 18:05 ferry · arrives 18:30",
          },
        ),
        spoken: sp(
          "Departs in 22 minutes. For the 5:20 PM ferry, estimated at 5:28 PM. Then the 6:05 PM ferry arrives at 6:30 PM.",
          "Departs in 22 minutes. For the 17:20 ferry, estimated at 17:28. Then the 18:05 ferry arrives at 18:30.",
        ),
        ...NOT_SET,
        rows: rowList(row("T1720"), ...EVENING_ROWS),
      },
      departed: departedRow(T("T1635")),
      nextChange: at(MON, "16:58:00.001"),
    },
    {
      id: "untimed-cancelled-selects-next",
      title: "The 5:20 is cancelled: the countdown is to the 6:05, and the note says why",
      now: at(MON, "16:58"),
      board: baseBoard({ T1720: { status: "cancelled" } }),
      plan: PLAN,
      expect: {
        state: "untimed",
        primary: { ...T1805, secondsRemaining: 4020 },
        next: T1900,
        missed: null,
        estimate: "none",
        text: textBoth(
          {
            headline: "Departs in 1 hr 7 min",
            detail: "6:05 ferry · arrives 6:30",
            next: "Then 7:00 ferry · arrives 7:25",
            notes: ["5:20 ferry cancelled"],
          },
          {
            headline: "Departs in 1 hr 7 min",
            detail: "18:05 ferry · arrives 18:30",
            next: "Then 19:00 ferry · arrives 19:25",
            notes: ["17:20 ferry cancelled"],
          },
        ),
        spoken: sp(
          "Departs in 1 hour 7 minutes. For the 6:05 PM ferry, arriving at 6:30 PM. Then the 7:00 PM ferry arrives at 7:25 PM. 5:20 PM ferry cancelled.",
          "Departs in 1 hour 7 minutes. For the 18:05 ferry, arriving at 18:30. Then the 19:00 ferry arrives at 19:25. 17:20 ferry cancelled.",
        ),
        ...NOT_SET,
        rows: rowList(unusableRow(T("T1720"), "cancelled"), ...EVENING_ROWS),
      },
      departed: departedRow(T("T1635")),
      nextChange: at(MON, "16:58:00.001"),
    },
    {
      id: "untimed-last-boat-still-in-port",
      title:
        "8:12 PM: the day's last boat, due out at 8:10, is estimated at 8:18, so it is still the answer until it leaves",
      now: at(MON, "20:12"),
      board: baseBoard({ T2010: { predicted: at(MON, "20:18"), observed: at(MON, "20:11") } }, live(at(MON, "20:11"))),
      plan: PLAN,
      expect: {
        state: "untimed",
        primary: { sailingId: T("T2010"), leaveBy: at(MON, "20:10"), secondsRemaining: -120 },
        next: null,
        missed: null,
        estimate: "fresh",
        text: textBoth(
          { headline: "Departing now", detail: "8:10 ferry · est. 8:18", next: "Last boat of the day" },
          { headline: "Departing now", detail: "20:10 ferry · est. 20:18", next: "Last boat of the day" },
        ),
        spoken: sp(
          "Departing now. For the 8:10 PM ferry, estimated at 8:18 PM. Last boat of the day.",
          "Departing now. For the 20:10 ferry, estimated at 20:18. Last boat of the day.",
        ),
        ...NOT_SET,
        rows: rowList(row("T2010"), ...TUE_ROWS),
      },
      departed: NO_DEPARTED,
      nextChange: at(MON, "20:18:00.000"),
    },
    {
      id: "untimed-two-boats-still-in-port",
      title:
        "8:12 PM: the 7:00 is estimated at 8:14 and the 8:10 at 8:18. The answer is the 8:10, the day's last boat, so the next line is true",
      now: at(MON, "20:12"),
      board: baseBoard(
        {
          T1900: { predicted: at(MON, "20:14"), observed: at(MON, "20:11") },
          T2010: { predicted: at(MON, "20:18"), observed: at(MON, "20:11") },
        },
        live(at(MON, "20:11")),
      ),
      plan: PLAN,
      expect: {
        state: "untimed",
        primary: { sailingId: T("T2010"), leaveBy: at(MON, "20:10"), secondsRemaining: -120 },
        next: null,
        missed: null,
        estimate: "fresh",
        text: textBoth(
          { headline: "Departing now", detail: "8:10 ferry · est. 8:18", next: "Last boat of the day" },
          { headline: "Departing now", detail: "20:10 ferry · est. 20:18", next: "Last boat of the day" },
        ),
        spoken: sp(
          "Departing now. For the 8:10 PM ferry, estimated at 8:18 PM. Last boat of the day.",
          "Departing now. For the 20:10 ferry, estimated at 20:18. Last boat of the day.",
        ),
        ...NOT_SET,
        rows: rowList(row("T1900"), row("T2010"), ...TUE_ROWS),
      },
      departed: NO_DEPARTED,
      nextChange: at(MON, "20:18:00.000"),
    },
    {
      id: "untimed-boarding-line",
      title: "The 5:20 is in the terminal's boarding-line window: the footnote says so, and the countdown is the same",
      now: at(MON, "16:58"),
      board: baseBoard(),
      plan: untimedPlan("terminal", EVENING_LINE),
      expect: {
        ...UNTIMED_22,
        ...footnote(notSet("terminal"), LINE_NOTE, OPERATOR_SEG),
      },
      departed: departedRow(T("T1635")),
      nextChange: at(MON, "16:58:00.001"),
    },
    {
      id: "untimed-no-more-today",
      title: "After the last boat: tomorrow's first, with no leave time",
      now: at(MON, "20:40"),
      board: baseBoard(),
      plan: PLAN,
      expect: {
        state: "noMoreToday",
        primary: { sailingId: T("T0710", TUE), leaveBy: at(TUE, "07:10"), secondsRemaining: 37800 },
        next: { sailingId: T("T0840", TUE), leaveBy: at(TUE, "08:40") },
        missed: null,
        estimate: "none",
        text: textBoth(
          { headline: "No more boats today", detail: "Next: tomorrow 7:10 AM ferry", next: "Last boat today was 8:10" },
          { headline: "No more boats today", detail: "Next: tomorrow 07:10 ferry", next: "Last boat today was 20:10" },
        ),
        spoken: sp(
          "No more boats today. Next: tomorrow 7:10 AM ferry. Last boat today was 8:10 PM.",
          "No more boats today. Next: tomorrow 07:10 ferry. Last boat today was 20:10.",
        ),
        ...NOT_SET,
        rows: rowList(...TUE_ROWS),
      },
      departed: NO_DEPARTED,
      nextChange: at(TUE, "00:00:00.000"),
    },
    {
      id: "untimed-dock",
      title: "Woodstock, 5:10 PM: the same countdown, and the dock's footnote",
      now: at(TUE, "17:10"),
      board: shuttle.board,
      plan: untimedPlan("dock"),
      expect: {
        state: "untimed",
        primary: { sailingId: shuttle.id("O1726"), leaveBy: at(TUE, "17:26"), secondsRemaining: 960 },
        next: { sailingId: shuttle.id("O1748"), leaveBy: at(TUE, "17:48") },
        missed: null,
        estimate: "none",
        ...shuttle.words,
        ...footnote(notSet("dock"), OPERATOR_SEG),
        rows: rowList(...["O1726", "O1748", "O1810"].map((t) => arrivalOnlyRow(shuttle.id(t)))),
      },
      departed: NO_DEPARTED,
      nextChange: at(TUE, "17:10:00.001"),
    },
  ];
  return cases;
}
