// sharing/cases.json: what a rider's choice to help improve WhenBoat lets the
// app send, and when it asks (docs/flows/sharing.md), by hand.

const SETS = [["crashes", "features", "distance"]];
// A later build that adds one kind to the recommended set.
const LATER = [["crashes", "features", "distance"], ["surveys"]];

const state = (choice, over = {}) => ({ choice, version: 0, kinds: [], closed: 0, offered: 0, ...over });
const NOT_SET = state("notSet");
const RECOMMENDED = state("recommended", { version: 1, offered: 1 });
const NOTHING = state("nothing");
const custom = (...kinds) => state("custom", { kinds });

const send = (id, note, saved, group, sets, kinds) => ({ id, note, state: saved, group, sets, kinds });
const ask = (id, note, saved, over, expect) => ({
  id,
  note,
  state: saved,
  group: "adult",
  sets: SETS,
  setUp: true,
  ordinary: true,
  onTrip: false,
  ...over,
  ask: expect,
});
const step = (id, note, saved, action, after, sets = SETS) => ({ id, note, state: saved, action, sets, after });

const FEATURES = [
  "on-my-way",
  "reminders",
  "route-alerts",
  "widget",
  "live-boats",
  "timetable",
  "directions",
  "location",
  "open",
  "open-month",
];
// Whole meters in a straight line, on both sides of each edge.
const MILES = [
  [0, "0-1"],
  [805, "0-1"],
  [1609, "0-1"],
  [1610, "1-2"],
  [3218, "1-2"],
  [3219, "2-5"],
  [8046, "2-5"],
  [8047, "5-10"],
  [16093, "5-10"],
  [16094, "10-20"],
  [32186, "10-20"],
  [32187, "20+"],
  [500000, "20+"],
];

export function sharingFixtures() {
  return {
    description:
      "Helping improve WhenBoat (docs/flows/sharing.md). state: what is saved. choice: notSet | recommended | nothing | custom; version: the recommended set the rider said yes to (0: none); kinds: the switches turned on by hand, read only for custom; closed: how often the full screen was left without a choice; offered: the newest set the rider has been asked about. sets: the kinds each version of the recommended set adds, oldest first, so version 1 is sets[0]. send(state, group, sets) → kinds that may be sent, in the sets' order: none unless the age group allows sharing (age/cases.json `allows`). ask(state, group, sets, setUp, ordinary, onTrip) → full (the screen with the three choices) | more (the one question about a newer set) | none. setUp: the rider has a trip; ordinary: opened by its icon, not from a widget, a reminder, an alert or a link; onTrip: On my way is running. apply(state, action, sets) → the state after it. Actions: recommended, nothing, custom with its kinds, close (the full screen left without a choice), add and decline (the one question), minor (the store says the rider is under 18). miles(meters) → the only distance that is ever sent: a range in miles, from its first number up to its second. features: what a feature count can name.",
    config: { sets: SETS, screenShowsAtMost: 2, features: FEATURES },
    miles: MILES.map(([meters, range]) => ({ meters, range })),
    send: [
      send("not-set-sends-nothing", "", NOT_SET, "adult", SETS, []),
      send("nothing-sends-nothing", "", NOTHING, "adult", SETS, []),
      send("recommended-sends-the-set", "", RECOMMENDED, "adult", SETS, ["crashes", "features", "distance"]),
      send("recommended-with-no-age", "The store has no age to give.", RECOMMENDED, "unknown", SETS, [
        "crashes",
        "features",
        "distance",
      ]),
      send("recommended-before-the-store-answers", "", RECOMMENDED, "unanswered", SETS, []),
      send("recommended-teen", "", RECOMMENDED, "teen", SETS, []),
      send("recommended-child", "", RECOMMENDED, "child", SETS, []),
      send("an-earlier-yes-does-not-cover-a-new-kind", "", RECOMMENDED, "adult", LATER, [
        "crashes",
        "features",
        "distance",
      ]),
      send("a-yes-to-the-newer-set", "", state("recommended", { version: 2, offered: 2 }), "adult", LATER, [
        "crashes",
        "features",
        "distance",
        "surveys",
      ]),
      send("custom-sends-its-switches", "", custom("distance", "crashes"), "adult", SETS, ["crashes", "distance"]),
      send("custom-with-none-on", "", custom(), "adult", SETS, []),
      send("custom-teen", "", custom("crashes"), "teen", SETS, []),
      send("switches-left-over-count-only-for-custom", "", state("nothing", { kinds: ["crashes"] }), "adult", SETS, []),
      send("a-kind-this-build-does-not-know", "Saved by a newer build.", custom("crashes", "surveys"), "adult", SETS, [
        "crashes",
      ]),
    ],
    ask: [
      ask("first-ordinary-launch", "", NOT_SET, {}, "full"),
      ask("no-age-is-asked", "", NOT_SET, { group: "unknown" }, "full"),
      ask("waits-for-the-store", "", NOT_SET, { group: "unanswered" }, "none"),
      ask("never-a-teen", "", NOT_SET, { group: "teen" }, "none"),
      ask("never-a-child", "", NOT_SET, { group: "child" }, "none"),
      ask("not-before-the-trip-is-set-up", "", NOT_SET, { setUp: false }, "none"),
      ask("not-when-opened-from-a-widget", "", NOT_SET, { ordinary: false }, "none"),
      ask("not-on-my-way", "", NOT_SET, { onTrip: true }, "none"),
      ask("closed-once-shows-once-more", "", state("notSet", { closed: 1 }), {}, "full"),
      ask("closed-twice-never-again", "", state("notSet", { closed: 2 }), {}, "none"),
      ask("answered-nothing", "", NOTHING, { sets: LATER }, "none"),
      ask("answered-custom", "", custom("crashes"), { sets: LATER }, "none"),
      ask("answered-recommended", "", RECOMMENDED, {}, "none"),
      ask("a-newer-set", "", RECOMMENDED, { sets: LATER }, "more"),
      ask(
        "a-newer-set-already-declined",
        "",
        state("recommended", { version: 1, offered: 2 }),
        { sets: LATER },
        "none",
      ),
      ask("a-newer-set-from-a-reminder", "", RECOMMENDED, { sets: LATER, ordinary: false }, "none"),
      ask("a-newer-set-teen", "", RECOMMENDED, { sets: LATER, group: "teen" }, "none"),
    ],
    apply: [
      step("share-recommended", "", NOT_SET, { kind: "recommended" }, RECOMMENDED),
      step(
        "share-recommended-in-a-later-build",
        "",
        NOT_SET,
        { kind: "recommended" },
        state("recommended", { version: 2, offered: 2 }),
        LATER,
      ),
      step("share-nothing", "The switches are forgotten too.", custom("crashes"), { kind: "nothing" }, NOTHING),
      step("nothing-after-recommended", "", RECOMMENDED, { kind: "nothing" }, NOTHING),
      step("choose-by-hand", "", NOT_SET, { kind: "custom", kinds: ["features"] }, custom("features")),
      step(
        "recommended-then-by-hand",
        "",
        RECOMMENDED,
        { kind: "custom", kinds: ["crashes", "features"] },
        custom("crashes", "features"),
      ),
      step("close-the-screen", "", NOT_SET, { kind: "close" }, state("notSet", { closed: 1 })),
      step("choosing-forgets-the-closes", "", state("notSet", { closed: 1 }), { kind: "recommended" }, RECOMMENDED),
      step(
        "add-the-new-kind",
        "",
        RECOMMENDED,
        { kind: "add" },
        state("recommended", { version: 2, offered: 2 }),
        LATER,
      ),
      step(
        "decline-the-new-kind",
        "",
        RECOMMENDED,
        { kind: "decline" },
        state("recommended", { version: 1, offered: 2 }),
        LATER,
      ),
      step("under-18-turns-sharing-off", "", RECOMMENDED, { kind: "minor" }, NOTHING),
      step("under-18-turns-switches-off", "", custom("crashes"), { kind: "minor" }, NOTHING),
      step("under-18-with-no-choice", "", NOT_SET, { kind: "minor" }, NOT_SET),
    ],
  };
}
