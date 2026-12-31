// siri/cases.json: what Siri, Shortcuts and Spotlight say (docs/domain/siri.md).
//
// Hand-written, like everything build.mjs emits. Every sentence below was
// written from the page's rules; the scenario-based groups copy the
// scenario's own hand-written spoken answer and rows (scenarios/*.json) and
// add the route, the day words and the joins by hand. Nothing here is
// computed by a WhenBoat implementation.

const PT = "America/Los_Angeles";
const MON = "2026-12-07";
const TUE = "2026-12-08";
const at = (date, hhmm) => `${date}T${hhmm.length === 5 ? hhmm + ":00" : hhmm}-08:00`;

const SF = { id: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" };
const SEA = { id: "alameda-seaplane", name: "Alameda Seaplane Lagoon Ferry Terminal", shortName: "Alameda Seaplane" };
const HB = { id: "harbor-bay", name: "Harbor Bay Ferry Terminal", shortName: "Harbor Bay" };
const OAK = { id: "oakland", name: "Oakland Ferry Terminal", shortName: "Oakland" };
const MSA = { id: "main-street-alameda", name: "Main Street Alameda Ferry Terminal", shortName: "Main Street Alameda" };
const VAL = { id: "vallejo", name: "Vallejo Ferry Terminal", shortName: "Vallejo" };
const LARK = { id: "larkspur", name: "Larkspur Ferry Terminal", shortName: "Larkspur" };
const BOHOL = { id: "alameda-bohol-circle", name: "Alameda Bohol Circle Dock", shortName: "Alameda Bohol Circle" };
const JLWS = {
  id: "jack-london-water-shuttle",
  name: "Jack London Square Water Shuttle Dock",
  shortName: "Jack London Water Shuttle",
};

const SF_SEA = "San Francisco to Alameda Seaplane";
const DOCKS_OAK = "Alameda Bohol Circle to Jack London Water Shuttle";
const DOCKS_ALA = "Jack London Water Shuttle to Alameda Bohol Circle";
const dialog = (full, supporting) => ({ full, supporting });
const both = (d) => ({ h12: d, h24: d });

export function siriFixtures({ board, sailing }) {
  // ---- The route ----------------------------------------------------------
  const routes = {
    description:
      "routeLine(from, to): `{from.shortName} → {to.shortName}` shown and `{from.shortName} to {to.shortName}` heard; the Live Activity's route line, the same in 12 h and 24 h.",
    cases: [
      { id: "sf-to-seaplane", from: SF, to: SEA, expect: { text: "San Francisco → Alameda Seaplane", spoken: SF_SEA } },
      {
        id: "woodstock-short-names",
        from: BOHOL,
        to: JLWS,
        expect: { text: "Alameda Bohol Circle → Jack London Water Shuttle", spoken: DOCKS_OAK },
      },
    ],
  };

  // ---- The answer dialog (WhenToLeaveIntent, the terminal phrase, Switch direction)
  const ALSO = "Boats from San Francisco also go to Oakland and Vallejo.";
  const answers = {
    description:
      "answerDialog(answer, from, to, demo, also) for IntentDialog(full:supporting:). The answer is the scenario's (board, now, plan, deviceTimeZone; never location). full = `{route heard}. {answer.spoken}`, then ` {also}` when also is given, then ` Demo timetable.` when demo. supporting = `{route heard}. {the spoken answer's first sentence}.` (the text before its first `. `), then ` {also}` when also is given (with the snippet on screen the rider still hears the other destinations), then ` Demo timetable.` when demo. from and to are the board's.",
    cases: [
      {
        id: "leave-in-12",
        scenario: "evening-12-min",
        demo: false,
        also: null,
        expect: {
          h12: dialog(
            `${SF_SEA}. Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.`,
            `${SF_SEA}. Leave here in 12 minutes.`,
          ),
          h24: dialog(
            `${SF_SEA}. Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45.`,
            `${SF_SEA}. Leave here in 12 minutes.`,
          ),
        },
      },
      {
        id: "leave-now",
        scenario: "leave-now-25-seconds",
        demo: false,
        also: null,
        expect: {
          h12: dialog(
            `${SF_SEA}. Leave now. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.`,
            `${SF_SEA}. Leave now.`,
          ),
          h24: dialog(
            `${SF_SEA}. Leave now. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45.`,
            `${SF_SEA}. Leave now.`,
          ),
        },
      },
      {
        id: "leave-at-far-away",
        scenario: "far-away-absolute",
        demo: false,
        also: null,
        expect: {
          h12: dialog(
            `${SF_SEA}. Leave at 6:50 AM. Leave by 6:50 AM for the 7:10 AM ferry. Next option: leave at 8:20 AM.`,
            `${SF_SEA}. Leave at 6:50 AM.`,
          ),
          h24: dialog(
            `${SF_SEA}. Leave at 06:50. Leave by 06:50 for the 07:10 ferry. Next option: leave at 08:20.`,
            `${SF_SEA}. Leave at 06:50.`,
          ),
        },
      },
      {
        id: "cancellation-note",
        scenario: "evening-cancelled-selects-next",
        demo: false,
        also: null,
        expect: {
          h12: dialog(
            `${SF_SEA}. Leave here in 57 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. 5:20 PM ferry cancelled.`,
            `${SF_SEA}. Leave here in 57 minutes.`,
          ),
          h24: dialog(
            `${SF_SEA}. Leave here in 57 minutes. Leave work by 17:45 for the 18:05 ferry. Next option: leave at 18:40. 17:20 ferry cancelled.`,
            `${SF_SEA}. Leave here in 57 minutes.`,
          ),
        },
      },
      {
        id: "no-more-boats-today",
        scenario: "no-more-boats-today",
        demo: false,
        also: null,
        expect: {
          h12: dialog(
            `${SF_SEA}. No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:50 AM. Last boat today was 8:10 PM.`,
            `${SF_SEA}. No more boats today.`,
          ),
          h24: dialog(
            `${SF_SEA}. No more boats today. Next: tomorrow 07:10 ferry, leave by 06:50. Last boat today was 20:10.`,
            `${SF_SEA}. No more boats today.`,
          ),
        },
      },
      {
        id: "expired-is-never-no-service",
        scenario: "expired-coverage",
        demo: false,
        also: null,
        expect: both(
          dialog(
            `${SF_SEA}. Timetable expired. Verified timetable ended Sun Dec 6. Check the operator for current times.`,
            `${SF_SEA}. Timetable expired.`,
          ),
        ),
      },
      {
        id: "zone-note-is-heard",
        scenario: "device-in-another-time-zone",
        demo: false,
        also: null,
        expect: {
          h12: dialog(
            `${SF_SEA}. Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. Times in Pacific Time.`,
            `${SF_SEA}. Leave here in 12 minutes.`,
          ),
          h24: dialog(
            `${SF_SEA}. Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45. Times in Pacific Time.`,
            `${SF_SEA}. Leave here in 12 minutes.`,
          ),
        },
      },
      {
        id: "woodstock-short-names",
        note: "Woodstock's answer keeps the data's short names and the noun ferry (woodstock.md, pending decisions).",
        scenario: "shuttle-monday-no-boats-today",
        demo: false,
        also: null,
        expect: {
          h12: dialog(
            `${DOCKS_OAK}. No boats today. Next: tomorrow 7:20 AM ferry, leave by 7:05 AM.`,
            `${DOCKS_OAK}. No boats today.`,
          ),
          h24: dialog(
            `${DOCKS_OAK}. No boats today. Next: tomorrow 07:20 ferry, leave by 07:05.`,
            `${DOCKS_OAK}. No boats today.`,
          ),
        },
      },
      {
        id: "terminal-phrase-adds-also",
        note: "Next ferry from San Francisco: the pair's answer, then terminalChoice's also sentence, with or without a screen.",
        scenario: "evening-12-min",
        demo: false,
        also: ALSO,
        expect: {
          h12: dialog(
            `${SF_SEA}. Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. ${ALSO}`,
            `${SF_SEA}. Leave here in 12 minutes. ${ALSO}`,
          ),
          h24: dialog(
            `${SF_SEA}. Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45. ${ALSO}`,
            `${SF_SEA}. Leave here in 12 minutes. ${ALSO}`,
          ),
        },
      },
      {
        id: "demo-is-said-last",
        note: "Synthetic data (invariant 6): Demo timetable after everything else, in both.",
        scenario: "evening-12-min",
        demo: true,
        also: ALSO,
        expect: {
          h12: dialog(
            `${SF_SEA}. Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. ${ALSO} Demo timetable.`,
            `${SF_SEA}. Leave here in 12 minutes. ${ALSO} Demo timetable.`,
          ),
          h24: dialog(
            `${SF_SEA}. Leave here in 12 minutes. Leave work by 17:00 for the 17:20 ferry. Next option: leave at 17:45. ${ALSO} Demo timetable.`,
            `${SF_SEA}. Leave here in 12 minutes. ${ALSO} Demo timetable.`,
          ),
        },
      },
    ],
  };

  // ---- Next ferries -------------------------------------------------------
  const nextFerries = {
    description:
      "nextFerriesDialog(answer, rows, from, to, now, demo). rows are the scenario's main-screen rows (every sailing still in port, in board order; no location). A row heard: rowSentence = `{scheduled departure with day period} ferry{day}, {row spoken}`, day = labels rowDay as ` tomorrow`, ` on Mon`, ` on Mon Dec 14`, or nothing today (terminal zone). full = `{route heard}. {the first three row sentences joined with `. `}.`; supporting = `{route heard}. {the first row sentence}.`. With no rows, both are the answer dialog's (no also). ` Demo timetable.` ends both when demo.",
    cases: [
      {
        id: "three-rows",
        scenario: "evening-12-min",
        demo: false,
        expect: {
          h12: dialog(
            `${SF_SEA}. 5:20 PM ferry, leave by 5:00 PM. 6:05 PM ferry, leave by 5:45 PM. 7:00 PM ferry, leave by 6:40 PM.`,
            `${SF_SEA}. 5:20 PM ferry, leave by 5:00 PM.`,
          ),
          h24: dialog(
            `${SF_SEA}. 17:20 ferry, leave by 17:00. 18:05 ferry, leave by 17:45. 19:00 ferry, leave by 18:40.`,
            `${SF_SEA}. 17:20 ferry, leave by 17:00.`,
          ),
        },
      },
      {
        id: "a-cancelled-row-says-so",
        scenario: "evening-cancelled-selects-next",
        demo: false,
        expect: {
          h12: dialog(
            `${SF_SEA}. 5:20 PM ferry, cancelled. 6:05 PM ferry, leave by 5:45 PM. 7:00 PM ferry, leave by 6:40 PM.`,
            `${SF_SEA}. 5:20 PM ferry, cancelled.`,
          ),
          h24: dialog(
            `${SF_SEA}. 17:20 ferry, cancelled. 18:05 ferry, leave by 17:45. 19:00 ferry, leave by 18:40.`,
            `${SF_SEA}. 17:20 ferry, cancelled.`,
          ),
        },
      },
      {
        id: "tomorrows-rows-say-tomorrow",
        scenario: "no-more-boats-today",
        demo: false,
        expect: {
          h12: dialog(
            `${SF_SEA}. 7:10 AM ferry tomorrow, leave by 6:50 AM. 8:40 AM ferry tomorrow, leave by 8:20 AM.`,
            `${SF_SEA}. 7:10 AM ferry tomorrow, leave by 6:50 AM.`,
          ),
          h24: dialog(
            `${SF_SEA}. 07:10 ferry tomorrow, leave by 06:50. 08:40 ferry tomorrow, leave by 08:20.`,
            `${SF_SEA}. 07:10 ferry tomorrow, leave by 06:50.`,
          ),
        },
      },
      {
        id: "after-midnight-is-today",
        note: "At 12:05 AM Tuesday the GTFS 24:30 trip of Monday's service departs today at 12:30 AM.",
        scenario: "after-midnight-gtfs-over-24h",
        demo: false,
        expect: {
          h12: dialog(
            `${SF_SEA}. 12:30 AM ferry, leave by 12:10 AM. 7:10 AM ferry, leave by 6:50 AM.`,
            `${SF_SEA}. 12:30 AM ferry, leave by 12:10 AM.`,
          ),
          h24: dialog(
            `${SF_SEA}. 00:30 ferry, leave by 00:10. 07:10 ferry, leave by 06:50.`,
            `${SF_SEA}. 00:30 ferry, leave by 00:10.`,
          ),
        },
      },
      {
        id: "weekday-two-days-ahead",
        note: "Saturday 10:00 AM: Monday's two boats (no service Sat and Sun), each leave-by its departure − 15 − 5.",
        scenario: "weekend-no-service",
        demo: false,
        expect: {
          h12: dialog(
            "San Francisco to Harbor Bay. 7:00 AM ferry on Mon, leave by 6:40 AM. 8:00 AM ferry on Mon, leave by 7:40 AM.",
            "San Francisco to Harbor Bay. 7:00 AM ferry on Mon, leave by 6:40 AM.",
          ),
          h24: dialog(
            "San Francisco to Harbor Bay. 07:00 ferry on Mon, leave by 06:40. 08:00 ferry on Mon, leave by 07:40.",
            "San Francisco to Harbor Bay. 07:00 ferry on Mon, leave by 06:40.",
          ),
        },
      },
      {
        id: "no-rows-says-the-answer",
        scenario: "expired-coverage",
        demo: false,
        expect: both(
          dialog(
            `${SF_SEA}. Timetable expired. Verified timetable ended Sun Dec 6. Check the operator for current times.`,
            `${SF_SEA}. Timetable expired.`,
          ),
        ),
      },
      {
        id: "demo",
        scenario: "evening-12-min",
        demo: true,
        expect: {
          h12: dialog(
            `${SF_SEA}. 5:20 PM ferry, leave by 5:00 PM. 6:05 PM ferry, leave by 5:45 PM. 7:00 PM ferry, leave by 6:40 PM. Demo timetable.`,
            `${SF_SEA}. 5:20 PM ferry, leave by 5:00 PM. Demo timetable.`,
          ),
          h24: dialog(
            `${SF_SEA}. 17:20 ferry, leave by 17:00. 18:05 ferry, leave by 17:45. 19:00 ferry, leave by 18:40. Demo timetable.`,
            `${SF_SEA}. 17:20 ferry, leave by 17:00. Demo timetable.`,
          ),
        },
      },
    ],
  };

  // ---- One terminal named -------------------------------------------------
  const opt = (terminal, sailings) => ({ terminal, sailings });
  const SF_OPTIONS = [opt(HB, 10), opt(SEA, 30), opt(VAL, 20), opt(OAK, 60), opt(MSA, 30)];
  const terminals = {
    description:
      "terminalChoice(fixed, end, options, remembered): a phrase or Shortcut that names one terminal. end = from (fixed is where the boat leaves; options are its destinations) or to (fixed is where it goes; options are origins). options = [{ terminal, sailings }]: sailings = the sailings the device's timetable lists for that pair departing on today's and the next six terminal-local dates (counted by the caller). pick: remembered (the rider's usual other end for fixed, as the caller reads it: on Apple the trip decision's legs, then the setup's pair; never the trip memory) when it is one of the options, even with 0 sailings; else the most sailings, ties by terminal name in code-unit order; null only with no options. others: the remaining options with sailings > 0, most first, ties by name. also: null with no others; from: `Boats from {fixed} also go to {A}.`, `… to {A} and {B}.`, `… to {A}, {B} and {n} more.` (n = others − 2); to: `Boats to {fixed} also come from …` the same way; short names. message: only with no options, `There's no timetable for boats {from|to} {fixed} on this device.` Expect pick and others as terminal ids. Identical in 12 h and 24 h.",
    cases: [
      {
        id: "only-one-destination",
        fixed: LARK,
        end: "from",
        options: [opt(SF, 40)],
        remembered: null,
        expect: { pick: SF.id, others: [], also: null, message: null },
      },
      {
        id: "the-riders-usual-destination-wins",
        fixed: SF,
        end: "from",
        options: SF_OPTIONS,
        remembered: SEA.id,
        expect: {
          pick: SEA.id,
          others: [OAK.id, MSA.id, VAL.id, HB.id],
          also: "Boats from San Francisco also go to Oakland, Main Street Alameda and 2 more.",
          message: null,
        },
      },
      {
        id: "else-the-most-served",
        note: "Alameda Seaplane and Main Street Alameda both have 30: by name, Alameda Seaplane Lagoon Ferry Terminal first.",
        fixed: SF,
        end: "from",
        options: SF_OPTIONS,
        remembered: null,
        expect: {
          pick: OAK.id,
          others: [SEA.id, MSA.id, VAL.id, HB.id],
          also: "Boats from San Francisco also go to Alameda Seaplane, Main Street Alameda and 2 more.",
          message: null,
        },
      },
      {
        id: "a-remembered-terminal-not-served-from-here-is-ignored",
        fixed: SF,
        end: "from",
        options: SF_OPTIONS,
        remembered: LARK.id,
        expect: {
          pick: OAK.id,
          others: [SEA.id, MSA.id, VAL.id, HB.id],
          also: "Boats from San Francisco also go to Alameda Seaplane, Main Street Alameda and 2 more.",
          message: null,
        },
      },
      {
        id: "the-usual-destination-wins-even-without-sailings",
        note: "Its own answer then says what the timetable says (expired, or no boats); missing data is never a reason to switch.",
        fixed: SF,
        end: "from",
        options: [opt(SEA, 0), opt(OAK, 12)],
        remembered: SEA.id,
        expect: { pick: SEA.id, others: [OAK.id], also: "Boats from San Francisco also go to Oakland.", message: null },
      },
      {
        id: "two-others-by-name-on-a-tie",
        fixed: OAK,
        end: "from",
        options: [opt(MSA, 10), opt(SEA, 10), opt(SF, 30)],
        remembered: null,
        expect: {
          pick: SF.id,
          others: [SEA.id, MSA.id],
          also: "Boats from Oakland also go to Alameda Seaplane and Main Street Alameda.",
          message: null,
        },
      },
      {
        id: "no-sailings-anywhere-picks-the-first-by-name",
        fixed: SF,
        end: "from",
        options: [opt(VAL, 0), opt(HB, 0)],
        remembered: null,
        expect: { pick: HB.id, others: [], also: null, message: null },
      },
      {
        id: "others-without-sailings-are-not-named",
        fixed: SF,
        end: "from",
        options: [opt(VAL, 0), opt(OAK, 20)],
        remembered: null,
        expect: { pick: OAK.id, others: [], also: null, message: null },
      },
      {
        id: "no-destinations-is-missing-data",
        fixed: LARK,
        end: "from",
        options: [],
        remembered: null,
        expect: {
          pick: null,
          others: [],
          also: null,
          message: "There's no timetable for boats from Larkspur on this device.",
        },
      },
      {
        id: "to-the-riders-usual-origin",
        fixed: SF,
        end: "to",
        options: [opt(SEA, 30), opt(OAK, 60)],
        remembered: SEA.id,
        expect: {
          pick: SEA.id,
          others: [OAK.id],
          also: "Boats to San Francisco also come from Oakland.",
          message: null,
        },
      },
      {
        id: "to-the-most-served-origin",
        fixed: SF,
        end: "to",
        options: [opt(HB, 10), opt(VAL, 20), opt(SEA, 30), opt(OAK, 60)],
        remembered: null,
        expect: {
          pick: OAK.id,
          others: [SEA.id, VAL.id, HB.id],
          also: "Boats to San Francisco also come from Alameda Seaplane, Vallejo and 1 more.",
          message: null,
        },
      },
      {
        id: "to-with-no-origins",
        fixed: LARK,
        end: "to",
        options: [],
        remembered: null,
        expect: {
          pick: null,
          others: [],
          also: null,
          message: "There's no timetable for boats to Larkspur on this device.",
        },
      },
    ],
  };

  // ---- Reminders ----------------------------------------------------------
  const reminded = {
    description:
      "reminded(from, to, text): `{route heard}. {text}`, with `.` added unless text already ends with `.`. text is the planner's or scheduler's own sentence (confirmation, cancelled or too-late message), said only after the OS accepted the alert.",
    cases: [
      {
        id: "horn",
        from: SF,
        to: SEA,
        text: "Boat horn set for 5:00 PM",
        expect: `${SF_SEA}. Boat horn set for 5:00 PM.`,
      },
      {
        id: "quiet-24h",
        from: SF,
        to: SEA,
        text: "Quiet alert set for 17:00",
        expect: `${SF_SEA}. Quiet alert set for 17:00.`,
      },
      {
        id: "a-sentence-keeps-its-own-period",
        from: SF,
        to: SEA,
        text: "The 5:20 PM ferry was cancelled, so its reminder was removed.",
        expect: `${SF_SEA}. The 5:20 PM ferry was cancelled, so its reminder was removed.`,
      },
      {
        id: "woodstock",
        from: BOHOL,
        to: JLWS,
        text: "Boat horn set for 5:16 PM",
        expect: `${DOCKS_OAK}. Boat horn set for 5:16 PM.`,
      },
    ],
  };

  // ---- Cancelling an alert ------------------------------------------------
  const alert = (serviceDate, tripId, departure, from = SF, to = SEA) => ({
    key: `sfbay|${serviceDate}|${tripId}|${from.id}`,
    scheduledDeparture: departure,
    timeZone: PT,
    from,
    to,
  });
  const A1635 = alert(MON, "T1635", at(MON, "16:35"));
  const A1720 = alert(MON, "T1720", at(MON, "17:20"));
  const A1805 = alert(MON, "T1805", at(MON, "18:05"));
  const A0710 = alert(TUE, "T0710", at(TUE, "07:10"));
  const NONE = both({ key: null, ask: null, text: "No leave alert is set." });
  const removed = (key, [h12ask, h12], [h24ask, h24]) => ({
    h12: { key, ask: h12ask, text: h12 },
    h24: { key, ask: h24ask, text: h24 },
  });
  const cancel = {
    description:
      "cancelChoice(alerts, now): alerts = the armed reminders { key, scheduledDeparture, timeZone, from, to }. Eligible: scheduledDeparture after now. Removed: the eligible one with the earliest departure, ties by key in code-unit order. text: `Leave alert removed for the {departure with day period} ferry{day} from {from.shortName} to {to.shortName}.`, day as alternatives have it (` tomorrow`, ` on Mon`, ` on Mon Dec 14`, by the departure's date in the alert's zone against now's), then ` 1 more leave alert is still set.` or ` {n} more leave alerts are still set.` when other eligible alerts remain. ask: the question Siri asks before it removes anything (a misheard request must not drop an alert): `Remove the leave alert for the {departure with day period} ferry{day} from {from.shortName} to {to.shortName}?`, the same day words, never the count of others. None eligible: key null, ask null, `No leave alert is set.`",
    cases: [
      { id: "none-set", now: at(MON, "16:30"), alerts: [], expect: NONE },
      {
        id: "one-today",
        now: at(MON, "16:30"),
        alerts: [A1720],
        expect: removed(
          A1720.key,
          [
            `Remove the leave alert for the 5:20 PM ferry from ${SF_SEA}?`,
            `Leave alert removed for the 5:20 PM ferry from ${SF_SEA}.`,
          ],
          [
            `Remove the leave alert for the 17:20 ferry from ${SF_SEA}?`,
            `Leave alert removed for the 17:20 ferry from ${SF_SEA}.`,
          ],
        ),
      },
      {
        id: "the-earliest-of-two",
        now: at(MON, "16:30"),
        alerts: [A0710, A1720],
        expect: removed(
          A1720.key,
          [
            `Remove the leave alert for the 5:20 PM ferry from ${SF_SEA}?`,
            `Leave alert removed for the 5:20 PM ferry from ${SF_SEA}. 1 more leave alert is still set.`,
          ],
          [
            `Remove the leave alert for the 17:20 ferry from ${SF_SEA}?`,
            `Leave alert removed for the 17:20 ferry from ${SF_SEA}. 1 more leave alert is still set.`,
          ],
        ),
      },
      {
        id: "a-departed-boat-is-not-counted",
        note: "At 4:48 PM the 4:35 has left (reconcile ends it); of the other three the 5:20 goes and two remain.",
        now: at(MON, "16:48"),
        alerts: [A1805, A1635, A0710, A1720],
        expect: removed(
          A1720.key,
          [
            `Remove the leave alert for the 5:20 PM ferry from ${SF_SEA}?`,
            `Leave alert removed for the 5:20 PM ferry from ${SF_SEA}. 2 more leave alerts are still set.`,
          ],
          [
            `Remove the leave alert for the 17:20 ferry from ${SF_SEA}?`,
            `Leave alert removed for the 17:20 ferry from ${SF_SEA}. 2 more leave alerts are still set.`,
          ],
        ),
      },
      {
        id: "tomorrow",
        now: at(MON, "20:30"),
        alerts: [A0710],
        expect: removed(
          A0710.key,
          [
            `Remove the leave alert for the 7:10 AM ferry tomorrow from ${SF_SEA}?`,
            `Leave alert removed for the 7:10 AM ferry tomorrow from ${SF_SEA}.`,
          ],
          [
            `Remove the leave alert for the 07:10 ferry tomorrow from ${SF_SEA}?`,
            `Leave alert removed for the 07:10 ferry tomorrow from ${SF_SEA}.`,
          ],
        ),
      },
      {
        id: "after-midnight-trip-is-tomorrow",
        note: "Monday's GTFS 24:30 trip departs 12:30 AM Tuesday: labelled by the day it departs.",
        now: at(MON, "23:50"),
        alerts: [alert(MON, "T2430", at(TUE, "00:30"))],
        expect: removed(
          `sfbay|${MON}|T2430|${SF.id}`,
          [
            `Remove the leave alert for the 12:30 AM ferry tomorrow from ${SF_SEA}?`,
            `Leave alert removed for the 12:30 AM ferry tomorrow from ${SF_SEA}.`,
          ],
          [
            `Remove the leave alert for the 00:30 ferry tomorrow from ${SF_SEA}?`,
            `Leave alert removed for the 00:30 ferry tomorrow from ${SF_SEA}.`,
          ],
        ),
      },
      {
        id: "later-this-week",
        now: at(MON, "10:00"),
        alerts: [alert("2026-12-12", "S0900", at("2026-12-12", "09:00"))],
        expect: removed(
          `sfbay|2026-12-12|S0900|${SF.id}`,
          [
            `Remove the leave alert for the 9:00 AM ferry on Sat from ${SF_SEA}?`,
            `Leave alert removed for the 9:00 AM ferry on Sat from ${SF_SEA}.`,
          ],
          [
            `Remove the leave alert for the 09:00 ferry on Sat from ${SF_SEA}?`,
            `Leave alert removed for the 09:00 ferry on Sat from ${SF_SEA}.`,
          ],
        ),
      },
      {
        id: "a-week-ahead-names-the-date",
        now: at(MON, "10:00"),
        alerts: [alert("2026-12-14", "H0700", at("2026-12-14", "07:00"), SF, HB)],
        expect: removed(
          `sfbay|2026-12-14|H0700|${SF.id}`,
          [
            "Remove the leave alert for the 7:00 AM ferry on Mon Dec 14 from San Francisco to Harbor Bay?",
            "Leave alert removed for the 7:00 AM ferry on Mon Dec 14 from San Francisco to Harbor Bay.",
          ],
          [
            "Remove the leave alert for the 07:00 ferry on Mon Dec 14 from San Francisco to Harbor Bay?",
            "Leave alert removed for the 07:00 ferry on Mon Dec 14 from San Francisco to Harbor Bay.",
          ],
        ),
      },
      {
        id: "same-departure-ties-by-key",
        note: "`sfbay|2026-12-07|O1720|oakland` sorts before `sfbay|2026-12-07|T1720|sf-ferry-building`.",
        now: at(MON, "16:30"),
        alerts: [A1720, alert(MON, "O1720", at(MON, "17:20"), OAK, SF)],
        expect: removed(
          `sfbay|${MON}|O1720|${OAK.id}`,
          [
            "Remove the leave alert for the 5:20 PM ferry from Oakland to San Francisco?",
            "Leave alert removed for the 5:20 PM ferry from Oakland to San Francisco. 1 more leave alert is still set.",
          ],
          [
            "Remove the leave alert for the 17:20 ferry from Oakland to San Francisco?",
            "Leave alert removed for the 17:20 ferry from Oakland to San Francisco. 1 more leave alert is still set.",
          ],
        ),
      },
      { id: "only-departed-boats", now: at(MON, "16:48"), alerts: [A1635], expect: NONE },
      { id: "departing-this-instant-has-departed", now: at(MON, "17:20"), alerts: [A1720], expect: NONE },
      {
        id: "woodstock-short-names",
        now: at(TUE, "17:10"),
        alerts: [alert(TUE, "O1726", at(TUE, "17:26"), BOHOL, JLWS)],
        expect: removed(
          `sfbay|${TUE}|O1726|${BOHOL.id}`,
          [
            `Remove the leave alert for the 5:26 PM ferry from ${DOCKS_OAK}?`,
            `Leave alert removed for the 5:26 PM ferry from ${DOCKS_OAK}.`,
          ],
          [
            `Remove the leave alert for the 17:26 ferry from ${DOCKS_OAK}?`,
            `Leave alert removed for the 17:26 ferry from ${DOCKS_OAK}.`,
          ],
        ),
      },
    ],
  };

  // ---- The sailing entity -------------------------------------------------
  const sub = (day, route, leave) => `${day} · ${route} · leave by ${leave}`;
  const R = "San Francisco → Alameda Seaplane";
  const entity = (h12, h24) => ({ h12: { title: h12[0], subtitle: h12[1] }, h24: { title: h24[0], subtitle: h24[1] } });
  const sailingEntities = {
    description:
      "sailingEntity(departure, leaveBy, now, timeZone, from, to): SailingEntity's display in Shortcuts. title `{scheduled departure with day period} ferry`. subtitle `{day} · {from.shortName} → {to.shortName} · leave by {leave-by with day period}`; day is the engine's day label of the departure's terminal-local date against now's (today, tomorrow, Sat, Mon Dec 14); when the leave-by's date differs from the departure's, `leave by {its day label} {time}`. leaveBy is null when the plan has no time to the terminal: the subtitle is then `{day} · {from.shortName} → {to.shortName}`, and no arrival takes the leave-by's place.",
    cases: [
      {
        id: "today",
        now: at(MON, "16:48"),
        timeZone: PT,
        departure: at(MON, "17:20"),
        leaveBy: at(MON, "17:00"),
        from: SF,
        to: SEA,
        expect: entity(["5:20 PM ferry", sub("today", R, "5:00 PM")], ["17:20 ferry", sub("today", R, "17:00")]),
      },
      {
        id: "tomorrow-morning",
        now: at(MON, "20:30"),
        timeZone: PT,
        departure: at(TUE, "07:10"),
        leaveBy: at(TUE, "06:50"),
        from: SF,
        to: SEA,
        expect: entity(["7:10 AM ferry", sub("tomorrow", R, "6:50 AM")], ["07:10 ferry", sub("tomorrow", R, "06:50")]),
      },
      {
        id: "leave-the-evening-before",
        note: "A 45-minute plan for the 12:30 AM: leave by 11:45 PM the day before, which is today.",
        now: at(MON, "22:00"),
        timeZone: PT,
        departure: at(TUE, "00:30"),
        leaveBy: at(MON, "23:45"),
        from: SF,
        to: SEA,
        expect: entity(
          ["12:30 AM ferry", sub("tomorrow", R, "today 11:45 PM")],
          ["00:30 ferry", sub("tomorrow", R, "today 23:45")],
        ),
      },
      {
        id: "later-this-week",
        now: at(MON, "10:00"),
        timeZone: PT,
        departure: at("2026-12-12", "09:00"),
        leaveBy: at("2026-12-12", "08:40"),
        from: SF,
        to: SEA,
        expect: entity(["9:00 AM ferry", sub("Sat", R, "8:40 AM")], ["09:00 ferry", sub("Sat", R, "08:40")]),
      },
      {
        id: "a-week-ahead-names-the-date",
        now: at(MON, "10:00"),
        timeZone: PT,
        departure: at("2026-12-14", "07:00"),
        leaveBy: at("2026-12-14", "06:40"),
        from: SF,
        to: SEA,
        expect: entity(
          ["7:00 AM ferry", sub("Mon Dec 14", R, "6:40 AM")],
          ["07:00 ferry", sub("Mon Dec 14", R, "06:40")],
        ),
      },
      {
        id: "no-leave-time",
        note: "No time to the terminal: the day and the route.",
        now: at(MON, "16:48"),
        timeZone: PT,
        departure: at(MON, "17:20"),
        leaveBy: null,
        from: SF,
        to: SEA,
        expect: entity(["5:20 PM ferry", `today · ${R}`], ["17:20 ferry", `today · ${R}`]),
      },
      {
        id: "no-leave-time-tomorrow",
        now: at(MON, "20:30"),
        timeZone: PT,
        departure: at(TUE, "07:10"),
        leaveBy: null,
        from: SF,
        to: SEA,
        expect: entity(["7:10 AM ferry", `tomorrow · ${R}`], ["07:10 ferry", `tomorrow · ${R}`]),
      },
      {
        id: "days-come-from-the-terminal-zone",
        note: "1:30 AM Tuesday in New York is 10:30 PM Monday at the terminal, so Tuesday's 7:10 is tomorrow.",
        now: "2026-12-08T01:30:00-05:00",
        timeZone: PT,
        departure: at(TUE, "07:10"),
        leaveBy: at(TUE, "06:50"),
        from: SF,
        to: SEA,
        expect: entity(["7:10 AM ferry", sub("tomorrow", R, "6:50 AM")], ["07:10 ferry", sub("tomorrow", R, "06:50")]),
      },
      {
        id: "woodstock-short-names",
        now: at(TUE, "17:10"),
        timeZone: PT,
        departure: at(TUE, "17:26"),
        leaveBy: at(TUE, "17:16"),
        from: BOHOL,
        to: JLWS,
        expect: entity(
          ["5:26 PM ferry", sub("today", "Alameda Bohol Circle → Jack London Water Shuttle", "5:16 PM")],
          ["17:26 ferry", sub("today", "Alameda Bohol Circle → Jack London Water Shuttle", "17:16")],
        ),
      },
    ],
  };

  // ---- Failure and other fixed messages ----------------------------------
  // ---- A chosen boat the board doesn't list (RemindMeToLeaveIntent with a SailingEntity)
  const GONE = "That sailing is no longer in the timetable.";
  const WED = "2026-12-09";
  const dated = (...dates) => board({ dates: dates.map(([date, status]) => ({ date, status })), sailings: [] });
  const missingSailings = {
    description:
      "missingSailing(board, serviceDate, now): what `Remind me to leave` says for a chosen boat its pair's board doesn't list. serviceDate is the one in the sailing's id. The rule is reminders/cases.json `sheetSailing`'s, as a sentence: the boat is gone only on a date the board verifies (`service` or `noService`). On any other date, or one that isn't on the board, it may still run, and the sentence is that date's dateLine for `notCovered` with punct.sentenceEnd. A boat dated before yesterday is gone whatever the board says, since every boat of that date has left: a Shortcut can keep a boat for weeks. Dates are the board's timeZone. The same in 12 h and 24 h.",
    cases: [
      {
        id: "gone",
        note: "Monday is verified and the boat isn't on it.",
        now: at(MON, "16:10"),
        serviceDate: MON,
        board: dated([MON, "service"], [TUE, "service"]),
        expect: GONE,
      },
      {
        id: "gone-no-boats-that-day",
        note: "`noService` is verified too.",
        now: at(MON, "16:10"),
        serviceDate: MON,
        board: dated([MON, "noService"], [TUE, "service"]),
        expect: GONE,
      },
      {
        id: "today-not-verified",
        now: at(MON, "16:10"),
        serviceDate: MON,
        board: dated([MON, "unknown"], [TUE, "service"]),
        expect: "No verified timetable for today yet.",
      },
      {
        id: "tomorrow-not-covered",
        note: "Tuesday's file is missing, between two verified days: Tuesday's boat may still run.",
        now: at(MON, "21:00"),
        serviceDate: TUE,
        board: dated([MON, "service"], [TUE, "notCovered"], [WED, "service"]),
        expect: "No verified timetable for tomorrow yet.",
      },
      {
        id: "date-not-on-the-board",
        note: "The board ends on Tuesday. Dec 11 is four days ahead, so it is named by its weekday.",
        now: at(MON, "16:10"),
        serviceDate: "2026-12-11",
        board: dated([MON, "service"], [TUE, "service"]),
        expect: "No verified timetable for Fri yet.",
      },
      {
        id: "yesterday-not-covered",
        note: "12:10 AM on Tuesday: a boat dated Monday can still leave after midnight.",
        now: at(TUE, "00:10"),
        serviceDate: MON,
        board: dated([MON, "notCovered"], [TUE, "service"]),
        expect: "No verified timetable for Mon Dec 7 yet.",
      },
      {
        id: "before-yesterday",
        note: "12:10 AM on Wednesday: Monday's last boats left by Tuesday. The board starts at yesterday, so it doesn't list Monday.",
        now: at(WED, "00:10"),
        serviceDate: MON,
        board: dated([TUE, "service"], [WED, "service"]),
        expect: GONE,
      },
    ],
  };
  const messages = {
    description:
      "Fixed sentences: needsTimetable(appName), pickTerminal(appName) (a timetable is there, but no trip is known: never an answer for a pair nobody chose; Woodstock always has its own), notificationsOff(appName), minutesNeeded(appName) (Remind me to leave has no leave time to work from, and can't open the app), sameTerminal(terminal), noRoute(from, to), and the constants sailingGone, terminalGone (a terminal a phrase, Shortcut or Spotlight result names that the device's timetable no longer lists: never `Open WhenBoat once…` when a timetable is there), whichWay (Woodstock's remind intent asks it, with both directions to choose from, when the side the rider is on is unknown), noAlert and demo. appName is the app's display name (WhenBoat or Woodstock); terminals by short name.",
    needsTimetable: [
      { appName: "WhenBoat", expect: "Open WhenBoat once to download the timetable." },
      { appName: "Woodstock", expect: "Open Woodstock once to download the timetable." },
    ],
    pickTerminal: [{ appName: "WhenBoat", expect: "Open WhenBoat and pick your terminal." }],
    notificationsOff: [
      { appName: "WhenBoat", expect: "Notifications are off for WhenBoat, so no alert was set." },
      { appName: "Woodstock", expect: "Notifications are off for Woodstock, so no alert was set." },
    ],
    minutesNeeded: [
      { appName: "WhenBoat", expect: "No alert was set. Open WhenBoat and pick your minutes." },
      { appName: "Woodstock", expect: "No alert was set. Open Woodstock and pick your minutes." },
    ],
    sameTerminal: [{ terminal: SF, expect: "From and To are both San Francisco. Choose two different terminals." }],
    noRoute: [{ from: LARK, to: VAL, expect: "The timetable on this device has no boats from Larkspur to Vallejo." }],
    sailingGone: GONE,
    terminalGone: "That terminal is no longer in the timetable.",
    whichWay: "Which way are you going?",
    noAlert: "No leave alert is set.",
    demo: "Demo timetable.",
  };

  // ---- Woodstock: the next shuttle ----------------------------------------
  const WPLAN = {
    accessMinutes: 8,
    marginMinutes: 2,
    placeLabel: null,
    mode: null,
    parkingMinutes: null,
    ownMinutes: true,
    accessTo: "dock",
  };
  const shuttles = (from, to, list) =>
    board({
      from,
      to,
      dates: [{ date: TUE, status: "service" }],
      sailings: list.map(([trip, dep, arr]) => ({
        ...sailing(from, to, TUE, trip, at(TUE, dep), { arrival: at(TUE, arr) }),
        routeId: "77075",
      })),
    });
  const boards = {
    towardsOakland: shuttles(BOHOL, JLWS, [
      ["O1726", "17:26", "17:33"],
      ["O1748", "17:48", "17:55"],
      ["O1810", "18:10", "18:17"],
    ]),
    towardsAlameda: shuttles(JLWS, BOHOL, [
      ["A1737", "17:37", "17:44"],
      ["A1759", "17:59", "18:06"],
      ["A1821", "18:21", "18:28"],
    ]),
  };
  // 5:10 PM, dock time 8 + 2: Towards Oakland the 5:26 (leave by 5:16, 6 min), then the 5:48 (5:38);
  // Towards Alameda the 5:37 (leave by 5:27, 17 min), then the 5:59 (5:49).
  const OAK_510 = {
    h12: dialog(
      `${DOCKS_OAK}. Leave here in 6 minutes. Leave by 5:16 PM for the 5:26 PM ferry. Next option: leave at 5:38 PM.`,
      `${DOCKS_OAK}. Leave here in 6 minutes.`,
    ),
    h24: dialog(
      `${DOCKS_OAK}. Leave here in 6 minutes. Leave by 17:16 for the 17:26 ferry. Next option: leave at 17:38.`,
      `${DOCKS_OAK}. Leave here in 6 minutes.`,
    ),
  };
  const ALA_510 = {
    h12: dialog(
      `${DOCKS_ALA}. Leave here in 17 minutes. Leave by 5:27 PM for the 5:37 PM ferry. Next option: leave at 5:49 PM.`,
      `${DOCKS_ALA}. Leave here in 17 minutes.`,
    ),
    h24: dialog(
      `${DOCKS_ALA}. Leave here in 17 minutes. Leave by 17:27 for the 17:37 ferry. Next option: leave at 17:49.`,
      `${DOCKS_ALA}. Leave here in 17 minutes.`,
    ),
  };
  const join = (a, b, tail = "") => {
    const one = (k) => dialog(`${a[k].full} ${b[k].full}${tail}`, `${a[k].supporting} ${b[k].supporting}${tail}`);
    return { h12: one("h12"), h24: one("h24") };
  };
  const shuttle = {
    description:
      "shuttleDialog(directions, at, demo): Woodstock's \"When's the next shuttle?\". directions = both directions' answers (each computed from its board, now, plan and deviceTimeZone, no location), in the order the app shows them (`order`: the remembered direction first). at = the dock the rider is at, or null (Siri passes null: intents read no location). When at is one of the two docks: the answer dialog (no also) of the direction from it. Otherwise both in order: full = the two answer dialogs' full joined with a space, supporting likewise. ` Demo timetable.` once at the end of both when demo. Short names and the noun ferry, as every engine string in Woodstock.",
    plan: WPLAN,
    deviceTimeZone: PT,
    boards,
    cases: [
      {
        id: "both-ways-oakland-first",
        now: at(TUE, "17:10"),
        order: ["towardsOakland", "towardsAlameda"],
        at: null,
        demo: false,
        expect: join(OAK_510, ALA_510),
      },
      {
        id: "both-ways-in-the-shown-order",
        now: at(TUE, "17:10"),
        order: ["towardsAlameda", "towardsOakland"],
        at: null,
        demo: false,
        expect: join(ALA_510, OAK_510),
      },
      {
        id: "at-jack-london-goes-towards-alameda",
        now: at(TUE, "17:10"),
        order: ["towardsOakland", "towardsAlameda"],
        at: JLWS.id,
        demo: false,
        expect: ALA_510,
      },
      {
        id: "at-alameda-goes-towards-oakland",
        now: at(TUE, "17:10"),
        order: ["towardsAlameda", "towardsOakland"],
        at: BOHOL.id,
        demo: false,
        expect: OAK_510,
      },
      {
        id: "a-terminal-that-is-neither-dock-is-unknown",
        now: at(TUE, "17:10"),
        order: ["towardsOakland", "towardsAlameda"],
        at: SF.id,
        demo: false,
        expect: join(OAK_510, ALA_510),
      },
      {
        id: "demo-once-at-the-end",
        now: at(TUE, "17:10"),
        order: ["towardsOakland", "towardsAlameda"],
        at: null,
        demo: true,
        expect: join(OAK_510, ALA_510, " Demo timetable."),
      },
      {
        id: "the-last-shuttles",
        note: "5:59:30 PM: Towards Oakland the 6:10 (leave by 6:00, 30 s: Leave now), the last; Towards Alameda the 6:21 (leave by 6:11, 11 min 30 s), the last. The 5:48 and 5:59 have left, so no note.",
        now: at(TUE, "17:59:30"),
        order: ["towardsOakland", "towardsAlameda"],
        at: null,
        demo: false,
        expect: {
          h12: dialog(
            `${DOCKS_OAK}. Leave now. Leave by 6:00 PM for the 6:10 PM ferry. Last boat of the day. ${DOCKS_ALA}. Leave here in 11 minutes. Leave by 6:11 PM for the 6:21 PM ferry. Last boat of the day.`,
            `${DOCKS_OAK}. Leave now. ${DOCKS_ALA}. Leave here in 11 minutes.`,
          ),
          h24: dialog(
            `${DOCKS_OAK}. Leave now. Leave by 18:00 for the 18:10 ferry. Last boat of the day. ${DOCKS_ALA}. Leave here in 11 minutes. Leave by 18:11 for the 18:21 ferry. Last boat of the day.`,
            `${DOCKS_OAK}. Leave now. ${DOCKS_ALA}. Leave here in 11 minutes.`,
          ),
        },
      },
    ],
  };

  return {
    description:
      "What Siri, Shortcuts and Spotlight say (docs/domain/siri.md). Clients: Apple (the intents), Android and web (engine functions only). Every string comes from the engine; nothing reads location or the network. Run every case with a clock in h12 and in h24 where expect has both.",
    routes,
    answers,
    nextFerries,
    terminals,
    reminded,
    cancel,
    sailingEntities,
    missingSailings,
    messages,
    shuttle,
  };
}
