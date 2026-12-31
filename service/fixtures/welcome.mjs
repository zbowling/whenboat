// welcome/cases.json: the screens after a new rider's first answer, the sheet
// after an update, and the pinned routes (docs/flows/welcome.md), by hand.

const offer = (over = {}) => ({ oneRoute: false, alerts: true, sharing: true, clips: true, ...over });
const WOODSTOCK = offer({ oneRoute: true, clips: false });
const state = (over = {}) => ({ step: null, news: 1, shown: 0, ...over });
const at = (step) => state({ step });

const move = (id, note, from, by, offered, step) => ({ id, note, state: at(from), by, offer: offered, step });
const news = (id, note, saved, over, ask) => ({
  id,
  note,
  state: saved,
  setUp: true,
  ordinary: true,
  onTrip: false,
  asked: false,
  nothingNew: false,
  ...over,
  ask,
});

const P = (a, b) => [a, b].sort();
const SF = "sf";
const HOME = "alameda";
const OAK = "oakland";
const VAL = "vallejo";
const LARK = "larkspur";

export function welcomeFixtures() {
  return {
    description:
      "The first launch after the trip is set up, the sheet after an update, and Your ferries (docs/flows/welcome.md). steps(offer) → the screens in order. offer: oneRoute (Woodstock), alerts and sharing (this build, device and age group have them), clips. at(state, offer) → the screen to show: the saved one, or the first offered after it when it isn't offered; null with none left. move(state, by, offer) → the step saved after `next` or `back`; back from the first stays. news(state, setUp, ordinary, onTrip, asked, nothingNew) → whether the sheet shows. asked: another question shows this launch; nothingNew: the rider already has what it offers. left(state) → the state after the sheet went away unanswered; done(state) after an answer. pins.absorb(pins, picks) → pins with every route that has alerts. pins.groups(choices, order, from, to) → near: the routes at FROM, the one on screen first; more: the rest; both in `order`, the catalog's. pins.offer(served, pins, shown, memory) → what the sheet lists: the route on screen, then remembered trips, latest first, without pinned ones, at most 3. pins.way(pair, located, from) → the way a tapped route opens: from the terminal the rider is at, else from the FROM on screen, else null (the next boat decides).",
    config: { news: 1, newsShowsAtMost: 2, offerAtMost: 3 },
    steps: [
      { id: "everything", offer: offer(), steps: ["ferries", "sharing", "clips"] },
      { id: "no-alerts-still-pins", offer: offer({ alerts: false }), steps: ["ferries", "sharing", "clips"] },
      { id: "under-18", offer: offer({ sharing: false }), steps: ["ferries", "clips"] },
      { id: "woodstock", offer: WOODSTOCK, steps: ["alerts", "sharing"] },
      { id: "woodstock-no-alerts", offer: { ...WOODSTOCK, alerts: false }, steps: ["sharing"] },
      { id: "woodstock-child", offer: { ...WOODSTOCK, alerts: false, sharing: false }, steps: [] },
    ],
    at: [
      { id: "not-in-setup", state: state(), offer: offer(), step: null },
      { id: "the-first", state: at("ferries"), offer: offer(), step: "ferries" },
      { id: "closed-half-way", state: at("sharing"), offer: offer(), step: "sharing" },
      { id: "woodstock-starts-at-alerts", state: at("ferries"), offer: WOODSTOCK, step: "alerts" },
      { id: "sharing-is-no-longer-offered", state: at("sharing"), offer: offer({ sharing: false }), step: "clips" },
      { id: "nothing-left", state: at("sharing"), offer: { ...WOODSTOCK, sharing: false }, step: null },
      { id: "a-step-this-build-does-not-know", state: at("songs"), offer: offer(), step: null },
    ],
    move: [
      move("next", "", "ferries", "next", offer(), "sharing"),
      move("next-skips-what-is-not-offered", "", "ferries", "next", offer({ sharing: false }), "clips"),
      move("next-from-the-last", "", "clips", "next", offer(), null),
      move("next-woodstock", "", "ferries", "next", WOODSTOCK, "sharing"),
      move("next-woodstock-last", "", "sharing", "next", WOODSTOCK, null),
      move("back", "", "clips", "back", offer(), "sharing"),
      move("back-skips-what-is-not-offered", "", "clips", "back", offer({ sharing: false }), "ferries"),
      move("back-from-the-first", "", "ferries", "back", offer(), "ferries"),
    ],
    news: [
      news("after-an-update", "", state({ news: 0 }), {}, true),
      news("a-new-rider", "Setup covered it.", state(), {}, false),
      news("in-setup", "", state({ news: 0, step: "sharing" }), {}, false),
      news("before-the-trip-is-set-up", "", state({ news: 0 }), { setUp: false }, false),
      news("opened-from-a-widget", "", state({ news: 0 }), { ordinary: false }, false),
      news("on-my-way", "", state({ news: 0 }), { onTrip: true }, false),
      news("one-question-a-launch", "", state({ news: 0 }), { asked: true }, false),
      news("already-has-it", "", state({ news: 0 }), { nothingNew: true }, false),
      news("left-once", "", state({ news: 0, shown: 1 }), {}, true),
    ],
    left: [
      { id: "once", state: state({ news: 0 }), after: state({ news: 0, shown: 1 }) },
      { id: "twice-is-the-end", state: state({ news: 0, shown: 1 }), after: state() },
    ],
    done: [{ id: "answered", state: state({ news: 0, shown: 1 }), after: state() }],
    start: { id: "the-first-answer", after: at("ferries") },
    pins: {
      absorb: [
        { id: "alerts-pin", pins: [P(SF, HOME)], picks: [P(SF, OAK)], after: [P(SF, HOME), P(SF, OAK)] },
        { id: "already-pinned", pins: [P(SF, HOME)], picks: [P(HOME, SF)], after: [P(SF, HOME)] },
        { id: "alerts-off-keeps-pins", pins: [P(SF, HOME)], picks: [], after: [P(SF, HOME)] },
      ],
      groups: [
        {
          id: "from-the-city",
          choices: [P(HOME, OAK), P(SF, HOME), P(SF, LARK), P(SF, OAK), P(SF, VAL)],
          order: [HOME, LARK, OAK, SF, VAL],
          from: SF,
          to: OAK,
          near: [P(SF, OAK), P(SF, HOME), P(SF, LARK), P(SF, VAL)],
          more: [P(HOME, OAK)],
        },
        {
          id: "one-route-here",
          choices: [P(SF, LARK), P(SF, VAL), P(HOME, SF)],
          order: [HOME, LARK, OAK, SF, VAL],
          from: LARK,
          to: SF,
          near: [P(SF, LARK)],
          more: [P(HOME, SF), P(SF, VAL)],
        },
      ],
      offer: [
        {
          id: "the-route-on-screen-first",
          served: [P(SF, HOME), P(SF, OAK), P(SF, VAL), P(SF, LARK)],
          pins: [],
          shown: P(SF, OAK),
          memory: [
            { from: SF, to: VAL, date: "2026-12-01" },
            { from: HOME, to: SF, date: "2026-12-09" },
            { from: SF, to: HOME, date: "2026-12-08" },
            { from: SF, to: LARK, date: "2026-11-01" },
          ],
          pairs: [P(SF, OAK), P(SF, HOME), P(SF, VAL)],
        },
        {
          id: "not-the-pinned-ones",
          served: [P(SF, HOME), P(SF, OAK)],
          pins: [P(SF, OAK)],
          shown: P(SF, OAK),
          memory: [{ from: SF, to: HOME, date: "2026-12-08" }],
          pairs: [P(SF, HOME)],
        },
        {
          id: "no-longer-served",
          served: [P(SF, HOME)],
          pins: [],
          shown: P(SF, HOME),
          memory: [{ from: SF, to: "closed", date: "2026-12-08" }],
          pairs: [P(SF, HOME)],
        },
      ],
      way: [
        { id: "from-where-the-rider-is", pair: P(SF, HOME), located: HOME, from: SF, way: [HOME, SF] },
        { id: "from-the-terminal-on-screen", pair: P(SF, HOME), located: null, from: SF, way: [SF, HOME] },
        { id: "located-elsewhere", pair: P(SF, HOME), located: OAK, from: SF, way: [SF, HOME] },
        { id: "neither", pair: P(SF, HOME), located: null, from: OAK, way: null },
      ],
    },
  };
}
