// review/cases.json: when the apps ask for a store rating (docs/flows/store-review.md).
//
// Hand-written, like everything build.mjs emits. `opened` pins how the app
// counts the days it is used, `due` whether a good moment may ask.

export function reviewAskFixtures({ at, MON }) {
  const NOW = at(MON, "17:25");
  const VERSION = "1.3.0";
  // A rider who has used the app on 9 days since Nov 9, set 6 leave alerts, and was never asked.
  const log = (over = {}) => ({
    since: at("2026-11-09", "08:00"),
    days: 9,
    lastDay: MON,
    alerts: 6,
    askedAt: null,
    askedVersion: null,
    ...over,
  });
  const alertSet = (leaveBy) => ({ kind: "alertSet", leaveBy });
  const caught = (departure) => ({ kind: "caughtBoat", departure });
  const SET = alertSet(at(MON, "18:10"));

  const opened = (id, note, before, day, expect, setUpAt = null) => ({
    id,
    note,
    log: before,
    now: NOW,
    day,
    setUpAt,
    expect,
  });
  const due = (id, note, expect, over = {}) => ({
    id,
    note,
    log: log(),
    moment: SET,
    now: NOW,
    version: VERSION,
    expect,
    ...over,
  });

  return {
    description:
      "When the apps may ask for a store rating (docs/flows/store-review.md). log: { since: the first use, days: how many days the app was opened, lastDay, alerts: leave alerts set, askedAt, askedVersion }. opened(log, now, day, setUpAt) → log: since is set once, to setUpAt (when the rider answered the first run) if that is earlier than now, and a day counts once. due(log, moment, now, version) → boolean: true only when now − since ≥ minAgeDays (of 24 h), days ≥ minDays, askedVersion isn't version, askedAt is null or now − askedAt ≥ gapDays (of 24 h), and the moment is a good one. alertSet: alerts ≥ minAlerts (the one just set counts) and leaveBy − now ≥ calmMinutes. caughtBoat: departure ≤ now < departure + aboardMinutes. settleSeconds is how long the answer must have been on screen with nothing over it.",
    config: {
      minAgeDays: 14,
      minDays: 5,
      minAlerts: 3,
      calmMinutes: 15,
      aboardMinutes: 60,
      gapDays: 120,
      settleSeconds: 4,
    },
    opened: [
      opened(
        "first-open",
        "Nothing stored: the first use starts the log.",
        { since: null, days: 0, lastDay: null, alerts: 0, askedAt: null, askedVersion: null },
        MON,
        { since: NOW, days: 1, lastDay: MON, alerts: 0, askedAt: null, askedVersion: null },
      ),
      opened(
        "first-open-after-an-update",
        "Nothing stored, but the rider set the app up in November: the wait counts from then.",
        { since: null, days: 0, lastDay: null, alerts: 0, askedAt: null, askedVersion: null },
        MON,
        { since: at("2026-11-09", "08:00"), days: 1, lastDay: MON, alerts: 0, askedAt: null, askedVersion: null },
        at("2026-11-09", "08:00"),
      ),
      opened("same-day", "Opened again on a day already counted: nothing changes.", log(), MON, log()),
      opened("another-day", "A new day counts once.", log({ lastDay: "2026-12-04" }), MON, log({ days: 10 })),
      opened(
        "after-an-ask",
        "What was asked, and when, stays.",
        log({ lastDay: "2026-12-04", askedAt: at("2026-12-04", "17:25"), askedVersion: VERSION }),
        MON,
        log({ days: 10, askedAt: at("2026-12-04", "17:25"), askedVersion: VERSION }),
      ),
    ],
    due: [
      due("alert-set", "A regular rider sets an alert with 45 min to spare.", true),
      due("never-opened", "An empty log never asks.", false, {
        log: { since: null, days: 0, lastDay: null, alerts: 3, askedAt: null, askedVersion: null },
      }),
      due("fourteen-days", "First used exactly 14 days ago.", true, { log: log({ since: at("2026-11-23", "17:25") }) }),
      due("a-second-short-of-fourteen-days", "One second less.", false, {
        log: log({ since: at("2026-11-23", "17:25:01") }),
      }),
      due("five-days-used", "", true, { log: log({ days: 5 }) }),
      due("four-days-used", "Installed long ago, hardly used.", false, { log: log({ days: 4 }) }),
      due("third-alert", "", true, { log: log({ alerts: 3 }) }),
      due("second-alert", "Still learning what an alert does.", false, { log: log({ alerts: 2 }) }),
      due("fifteen-minutes-to-spare", "", true, { moment: alertSet(at(MON, "17:40")) }),
      due("a-second-short-of-fifteen-minutes", "The rider is about to go.", false, {
        moment: alertSet(at(MON, "17:39:59")),
      }),
      due("aboard", "On my way said the rider was at the terminal, and the boat left 5 min ago.", true, {
        moment: caught(at(MON, "17:20")),
      }),
      due("aboard-without-alerts", "Alerts don't count towards a caught boat.", true, {
        moment: caught(at(MON, "17:20")),
        log: log({ alerts: 0 }),
      }),
      due("as-it-leaves", "", true, { moment: caught(NOW) }),
      due("still-at-the-dock", "The boat leaves in a second.", false, { moment: caught(at(MON, "17:25:01")) }),
      due("a-second-short-of-an-hour-aboard", "", true, { moment: caught(at(MON, "16:25:01")) }),
      due("an-hour-later", "The trip is over.", false, { moment: caught(at(MON, "16:25")) }),
      due("aboard-but-new-to-the-app", "The same patience for both moments.", false, {
        moment: caught(at(MON, "17:20")),
        log: log({ days: 4 }),
      }),
      due("asked-in-this-version", "Once per version, however long ago.", false, {
        log: log({ since: at("2026-05-01", "08:00"), askedAt: at("2026-06-01", "17:25"), askedVersion: VERSION }),
      }),
      due("asked-120-days-ago", "Exactly 120 days of 24 h, across the end of daylight time.", true, {
        log: log({ since: at("2026-05-01", "08:00"), askedAt: "2026-08-10T01:25:00Z", askedVersion: "1.2.0" }),
      }),
      due("a-second-short-of-120-days", "", false, {
        log: log({ since: at("2026-05-01", "08:00"), askedAt: "2026-08-10T01:25:01Z", askedVersion: "1.2.0" }),
      }),
      due("the-clock-moved-back", "Asked after now: never asks.", false, {
        log: log({ askedAt: at("2026-12-08", "09:00"), askedVersion: "1.2.0" }),
      }),
    ],
  };
}
