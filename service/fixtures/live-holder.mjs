// live/holder.json: which leave alert's countdown is on the Lock Screen when
// several are set (docs/domain/live-activity.md "One countdown at a time").
// One engine function, countdownAlert, on every platform.
//
// Hand-written, like everything build.mjs emits: each answer was worked out
// from the rule, with the reason in the case's description.

const MON = "2026-12-07";
const TUE = "2026-12-08";
const at = (hhmm, date = MON) => `${date}T${hhmm.length === 5 ? hhmm + ":00" : hhmm}-08:00`;

/** An alert: its key, its boat's leave-by, when it sounds, and when its boat departs. */
const alert = (key, leaveBy, fireAt, departure) => ({ key, leaveBy, fireAt, departure });

// Monday evening, San Francisco. Each alert sounds 5 minutes before its leave-by.
const A = alert("a-1720", at("17:00"), at("16:55"), at("17:20"));
const D = alert("d-1735", at("17:15"), at("17:10"), at("17:35"));
const B = alert("b-1900", at("18:40"), at("18:35"), at("19:00"));
// Tuesday morning's 7:10.
const C = alert("c-0710", at("06:50", TUE), at("06:45", TUE), at("07:10", TUE));
// A long way from the terminal: an earlier leave-by for a later boat than A's.
const FAR = alert("e-1745", at("16:50"), at("16:45"), at("17:45"));

const holds = (id, description, now, alerts, expect, { showing = null, busyUntil = null } = {}) => ({
  id,
  description,
  now,
  showing: showing?.key ?? null,
  busyUntil,
  alerts,
  expect: expect?.key ?? null,
});

export function liveHolderFixtures() {
  // The same leave-by as A's, for a boat 10 minutes earlier (a longer drive).
  const SOONER_BOAT = alert("z-1710", at("17:00"), at("16:55"), at("17:10"));
  // The same leave-by and departure as A's, on another route.
  const SAME_TIMES = alert("a-1720-other-route", at("17:00"), at("16:55"), at("17:20"));
  // An alert for a boat that leaves the same minute as A's, set after A's has sounded.
  const SET_LATE = alert("f-1720", at("16:59"), at("16:58"), at("17:20"));
  // A's own times, written in UTC: 5:00 PM Pacific is 01:00 on Tuesday there.
  const A_UTC = alert("a-1720", "2026-12-08T01:00:00Z", "2026-12-08T00:55:00Z", "2026-12-08T01:20:00Z");

  const cases = [
    holds("no-alerts", "Nothing is set.", at("09:00"), [], null),
    holds("one-alert", "", at("09:00"), [A], A),
    holds("tomorrows-alert", "The evening before. The rule has no lead: each platform decides how early the countdown may start.", at("20:00"), [C], C),
    holds("two-out-of-order", "The soonest leave-by, whatever the order they come in.", at("09:00"), [B, A], A),
    holds("leave-by-before-departure", "Leave by 4:50 for the 5:45 comes before leave by 5:00 for the 5:20: the leave-by decides, not the departure.", at("09:00"), [A, FAR], FAR),
    holds("same-leave-by", "Both leave by 5:00: the boat that departs first, though its key sorts last.", at("09:00"), [A, SOONER_BOAT], SOONER_BOAT),
    holds("same-times", "The same leave-by and departure: the key that sorts first.", at("09:00"), [SAME_TIMES, A], A),
    holds("same-times-showing", "Showing doesn't break a tie: the order is the same however the two were set.", at("16:00"), [SAME_TIMES, A], A, { showing: SAME_TIMES }),
    holds("instants-not-text", "A's times in UTC are Tuesday's by their text, and still 15 minutes before D's.", at("09:00"), [D, A_UTC], A),

    holds("first-shows-second-waits", "", at("16:00"), [A, B], A, { showing: A }),
    holds("sooner-alert-set-later", "B's countdown is up when the 5:20's alert is set: A takes its place.", at("14:30"), [B, A], A, { showing: B }),

    holds("just-before-it-sounds", "A's alert is still ahead by a millisecond.", at("16:54:59.999"), [A, B], A),
    holds("sounds-never-shown", "The instant A's alert sounds with no countdown up: A has lost its place.", at("16:55"), [A, B], B),
    holds("sounds-while-showing", "The same instant with A's countdown up: it stays.", at("16:55"), [A, B], A, { showing: A }),
    holds("sounded-never-shown-alone", "", at("16:56"), [A], null),
    holds("sounded-past-the-leave-by", "5:10: A's leave-by has passed too, and its boat is still ahead.", at("17:10"), [A, B], A, { showing: A }),
    holds("sooner-alert-after-it-sounded", "A has sounded and is showing. An alert set at 4:57 to leave by 4:59 is sooner than A's 5:00.", at("16:57"), [A, SET_LATE], SET_LATE, { showing: A }),

    holds("last-instant-before-its-boat-leaves", "", at("17:19:59.999"), [A, B], A, { showing: A }),
    holds("its-boat-leaves", "5:20:00 exactly: A's boat has left, and the place is B's.", at("17:20"), [A, B], B, { showing: A }),
    holds("its-boat-leaves-alone", "", at("17:20"), [A], null, { showing: A }),
    holds("sounded-while-waiting", "D sounded at 5:10 behind A's countdown and never showed. At 5:20 the place goes to B, though D's boat leaves at 5:35.", at("17:20"), [A, D, B], B, { showing: A }),
    holds("replaced-one-comes-back", "B gave its place to A at 2:30. A's boat has left and B's alert is still ahead: B again.", at("17:21"), [B], B),

    holds("first-alert-removed", "The countdown that is up belongs to an alert that no longer exists: it counts for nothing.", at("16:00"), [B], B, { showing: A }),
    holds("only-alert-removed", "", at("16:00"), [], null, { showing: A }),

    holds("riders-own-countdown", "The rider's own countdown follows the 4:35: no alert's countdown until it leaves.", at("14:30"), [A, B], null, { busyUntil: at("16:35") }),
    holds("riders-own-over-an-alerts", "On my way for the 5:20 while A's countdown is up: the rider's own has the place.", at("16:50"), [A, B], null, { showing: A, busyUntil: at("17:20") }),
    holds("riders-own-last-instant", "", at("16:34:59.999"), [A, B], null, { busyUntil: at("16:35") }),
    holds("riders-own-boat-leaves", "4:35:00 exactly.", at("16:35"), [A, B], A, { busyUntil: at("16:35") }),
    holds("sounded-behind-the-riders-own", "A sounded at 4:55 while the rider's own countdown was up, so it never showed: at 5:05 the place goes to B.", at("17:05"), [A, B], B, { busyUntil: at("17:05") }),
  ];
  const ids = new Set(cases.map((c) => c.id));
  if (ids.size !== cases.length) throw new Error("live holder case id used twice");

  return {
    description:
      "Which leave alert's countdown is on the Lock Screen (docs/domain/live-activity.md \"One countdown at a time\"). countdownAlert(alerts, showing, busyUntil, now) → key | null. alerts are the armed leave alerts, in any order: { key, leaveBy, fireAt (when it sounds), departure }. showing is the key of the alert whose countdown is up, or null; it may name an alert that no longer exists. busyUntil is the departure of the boat the rider's own countdown is for (an On my way trip, or Show on Lock Screen), or null. busyUntil after now → null. Else the candidates are the alerts whose fireAt is after now, and the alert that is showing while its departure is after now; the answer is the candidate with the soonest leaveBy, then the soonest departure, then the key that sorts first (code units). No candidate → null. Every time is compared as an instant, and `after` is strict. How early the countdown may start, and whether the rider removed it, are the platform's.",
    cases,
  };
}
