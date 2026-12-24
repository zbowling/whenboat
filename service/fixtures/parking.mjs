// parking/cases.json: terminal parking records (docs/domain/parking.md).
//
// Hand-written, like everything build.mjs emits. The lots and every count are
// invented: `demo-lot` holds 100 spaces and is no real place.

const T = (hm) => `2026-12-08T${hm}:00-08:00`; // a Tuesday

/** An occupied-spaces count from a sensor, true from 8:00 to 8:05 and received at 8:06. */
const base = {
  id: "r1",
  synthetic: true,
  lot: "demo-lot",
  spaceType: "general",
  countType: "occupiedSpaces",
  value: 61,
  effectiveCapacity: 100,
  interval: { start: T("08:00"), end: T("08:05") },
  collectedAt: T("08:05"),
  ingestedAt: T("08:06"),
  source: { id: "demo", version: "1" },
  method: "sensor",
  quality: "ok",
  coverage: 1,
  supersedes: null,
};
const r = (over) => ({ ...base, ...over });

export function parkingFixtures() {
  return {
    description:
      "Terminal parking records in the service (docs/domain/parking.md). Everything here is invented. `records`: one record is refused with a reason, or accepted with a quality. `corrections`: the ids left once `supersedes` applies, the same in any order of arrival. `live`: the readings served as live at `now` from a source that updates every `refreshSeconds`, by id, each with its `liveUntil`; `status` as in /parking. `sessions`: paid sessions rebuilt from transactions, what was left out, and how many are active at an instant.",
    synthetic: true,
    lots: ["demo-lot", "demo-lot-2"],
    records: [
      { id: "sensor-count", record: base, expect: { quality: "ok" } },
      { id: "manual-count", record: r({ method: "manualCount" }), expect: { quality: "ok" } },
      {
        id: "paid-sessions",
        record: r({ method: "payments", countType: "activePaidSessions", value: 70 }),
        expect: { quality: "ok" },
      },
      {
        id: "more-sessions-than-spaces",
        note: "Paid sessions can outnumber spaces: a car that leaves early keeps its session, and another takes the space.",
        record: r({ method: "payments", countType: "activePaidSessions", value: 130 }),
        expect: { quality: "ok" },
      },
      {
        id: "payments-never-count-spaces",
        note: "A payment feed can't know how many spaces are open.",
        record: r({ method: "payments", countType: "openSpaces" }),
        expect: { refused: "method" },
      },
      {
        id: "a-sensor-never-counts-sessions",
        record: r({ countType: "activePaidSessions" }),
        expect: { refused: "method" },
      },
      {
        id: "over-capacity",
        note: "Kept for the report, never served.",
        record: r({ value: 104 }),
        expect: { quality: "suspect" },
      },
      { id: "exactly-full", record: r({ value: 100 }), expect: { quality: "ok" } },
      {
        id: "part-of-the-lot-closed",
        note: "40 spaces closed that day: 61 cars can't fit in the 60 left.",
        record: r({ effectiveCapacity: 60 }),
        expect: { quality: "suspect" },
      },
      { id: "capacity-unknown", record: r({ effectiveCapacity: null }), expect: { quality: "ok" } },
      { id: "zero-is-a-count", record: r({ value: 0 }), expect: { quality: "ok" } },
      {
        id: "no-count-is-not-zero",
        record: r({ value: null }),
        expect: { refused: "value" },
      },
      { id: "half-a-car", record: r({ value: 61.5 }), expect: { refused: "value" } },
      { id: "negative", record: r({ value: -1 }), expect: { refused: "value" } },
      { id: "unknown-lot", record: r({ lot: "elsewhere" }), expect: { refused: "lot" } },
      { id: "unknown-space-type", record: r({ spaceType: "compact" }), expect: { refused: "shape" } },
      {
        id: "unmarked",
        note: "Every record says whether it is invented.",
        record: r({ synthetic: undefined }),
        expect: { refused: "shape" },
      },
      {
        id: "ends-before-it-starts",
        record: r({ interval: { start: T("08:05"), end: T("08:00") } }),
        expect: { refused: "interval" },
      },
      {
        id: "time-without-a-zone",
        record: r({ interval: { start: "2026-12-08T08:00:00", end: "2026-12-08T08:05:00" } }),
        expect: { refused: "interval" },
      },
      {
        id: "from-the-future",
        record: r({ interval: { start: T("08:00"), end: T("08:07") } }),
        expect: { refused: "clock" },
      },
      {
        id: "two-minutes-ahead-in-two-steps",
        note: "Each clock is a minute ahead of the next: the count is still two minutes in the future.",
        record: r({ interval: { start: T("08:00"), end: T("08:08") }, collectedAt: T("08:07") }),
        expect: { refused: "clock" },
      },
      {
        id: "february-30",
        note: "A lenient parser reads it as March 2.",
        record: r({ interval: { start: "2026-02-30T08:00:00-08:00", end: T("08:05") } }),
        expect: { refused: "interval" },
      },
      {
        id: "a-minute-of-clock-difference",
        note: "The source's clock is exactly a minute ahead of ours.",
        record: r({ collectedAt: T("08:07") }),
        expect: { quality: "ok" },
      },
      { id: "coverage-over-one", record: r({ coverage: 1.2 }), expect: { refused: "coverage" } },
      {
        id: "withdrawal",
        record: r({ id: "r2", value: null, quality: "withdrawn", supersedes: "r1" }),
        expect: { quality: "withdrawn" },
      },
      {
        id: "withdrawal-of-nothing",
        record: r({ value: null, quality: "withdrawn" }),
        expect: { refused: "shape" },
      },
      { id: "corrects-itself", record: r({ supersedes: "r1" }), expect: { refused: "shape" } },
    ],
    corrections: [
      { id: "nothing-corrected", records: [r({ id: "a" }), r({ id: "b" })], expect: ["a", "b"] },
      {
        id: "the-correction-wins",
        records: [r({ id: "a" }), r({ id: "b", value: 59, supersedes: "a" })],
        expect: ["b"],
      },
      {
        id: "a-correction-of-a-correction",
        records: [r({ id: "a" }), r({ id: "b", supersedes: "a" }), r({ id: "c", supersedes: "b" })],
        expect: ["c"],
      },
      {
        id: "a-withdrawal-of-a-correction",
        note: "Taking back the correction doesn't bring back the count it replaced.",
        records: [
          r({ id: "a" }),
          r({ id: "b", supersedes: "a" }),
          r({ id: "c", value: null, quality: "withdrawn", supersedes: "b" }),
        ],
        expect: ["c"],
      },
      {
        id: "another-source-cannot-correct",
        records: [r({ id: "a" }), r({ id: "b", supersedes: "a", source: { id: "other", version: "1" } })],
        expect: ["a", "b"],
      },
      {
        id: "one-id-twice",
        note: "A source must send a new id to change a count: the one received first stays.",
        records: [r({ id: "a", value: 10 }), r({ id: "a", value: 90, ingestedAt: T("08:09") })],
        expect: ["a"],
        value: 10,
      },
    ],
    live: [
      {
        id: "fresh",
        now: T("08:07"),
        refreshSeconds: 300,
        records: [base],
        expect: { status: "live", readings: [{ id: "r1", liveUntil: T("08:15") }] },
      },
      {
        id: "a-second-before-the-limit",
        note: "Two 5-minute updates after 8:05 is 8:15.",
        now: "2026-12-08T08:14:59-08:00",
        refreshSeconds: 300,
        records: [base],
        expect: { status: "live", readings: [{ id: "r1", liveUntil: T("08:15") }] },
      },
      {
        id: "at-the-limit",
        now: T("08:15"),
        refreshSeconds: 300,
        records: [base],
        expect: { status: "unavailable", readings: [] },
      },
      {
        id: "a-slow-source-stops-at-20-minutes",
        note: "Twice its 15 minutes would be 30.",
        now: T("08:24"),
        refreshSeconds: 900,
        records: [base],
        expect: { status: "live", readings: [{ id: "r1", liveUntil: T("08:25") }] },
      },
      {
        id: "received-late",
        note: "The limit runs from when the count was true, not from when it arrived.",
        now: T("08:20"),
        refreshSeconds: 300,
        records: [r({ collectedAt: T("08:19"), ingestedAt: T("08:19") })],
        expect: { status: "unavailable", readings: [] },
      },
      {
        id: "the-newest-reading",
        now: T("08:12"),
        refreshSeconds: 300,
        records: [
          r({
            id: "new",
            interval: { start: T("08:05"), end: T("08:10") },
            collectedAt: T("08:10"),
            ingestedAt: T("08:11"),
          }),
          base,
        ],
        expect: { status: "live", readings: [{ id: "new", liveUntil: T("08:20") }] },
      },
      {
        id: "two-corrections-of-one-count",
        note: "The one collected later is served.",
        now: T("08:07"),
        refreshSeconds: 300,
        records: [
          base,
          r({ id: "z", value: 59, supersedes: "r1" }),
          r({ id: "b", value: 58, supersedes: "r1", collectedAt: T("08:06") }),
        ],
        expect: { status: "live", readings: [{ id: "b", liveUntil: T("08:15") }] },
      },
      {
        id: "two-corrections-at-one-moment",
        note: "Nothing says which is right, so the greater id is served every time.",
        now: T("08:07"),
        refreshSeconds: 300,
        records: [base, r({ id: "b", value: 58, supersedes: "r1" }), r({ id: "z", value: 59, supersedes: "r1" })],
        expect: { status: "live", readings: [{ id: "z", liveUntil: T("08:15") }] },
      },
      {
        id: "a-withdrawn-reading-goes",
        now: T("08:07"),
        refreshSeconds: 300,
        records: [base, r({ id: "r2", value: null, quality: "withdrawn", supersedes: "r1" })],
        expect: { status: "unavailable", readings: [] },
      },
      {
        id: "kinds-of-space-stay-apart",
        note: "Full for EVs says nothing about the other spaces.",
        now: T("08:07"),
        refreshSeconds: 300,
        records: [
          base,
          r({ id: "ev", spaceType: "ev", value: 5, effectiveCapacity: 5 }),
          r({ id: "ada", spaceType: "ada", value: 0, effectiveCapacity: 4 }),
        ],
        expect: {
          status: "live",
          readings: [
            { id: "ada", liveUntil: T("08:15") },
            { id: "ev", liveUntil: T("08:15") },
            { id: "r1", liveUntil: T("08:15") },
          ],
        },
      },
      {
        id: "payments-are-never-live",
        now: T("08:07"),
        refreshSeconds: 300,
        records: [r({ method: "payments", countType: "activePaidSessions" })],
        expect: { status: "unavailable", readings: [] },
      },
      {
        id: "a-count-by-hand-is-never-live",
        now: T("08:07"),
        refreshSeconds: 300,
        records: [r({ method: "manualCount" })],
        expect: { status: "unavailable", readings: [] },
      },
      {
        id: "arrivals-are-not-spaces",
        now: T("08:07"),
        refreshSeconds: 300,
        records: [r({ method: "gateCount", countType: "arrivals" })],
        expect: { status: "unavailable", readings: [] },
      },
      {
        id: "suspect-is-never-served",
        now: T("08:07"),
        refreshSeconds: 300,
        records: [r({ value: 104, quality: "suspect" })],
        expect: { status: "unavailable", readings: [] },
      },
      {
        id: "half-the-lot-seen",
        now: T("08:07"),
        refreshSeconds: 300,
        records: [r({ coverage: 0.5 })],
        expect: { status: "unavailable", readings: [] },
      },
    ],
    sessions: [
      {
        id: "payment-then-extension",
        transactions: [
          { ref: "p1", kind: "payment", lot: "demo-lot", start: T("07:10"), end: T("10:10") },
          { ref: "x1", kind: "extension", of: "p1", end: T("12:10") },
        ],
        expect: {
          sessions: [{ ref: "p1", lot: "demo-lot", start: T("07:10"), end: T("12:10") }],
          unmatched: [],
          conflicting: [],
          invalid: [],
        },
        active: [
          { at: T("07:09"), count: 0 },
          { at: T("07:10"), count: 1 },
          { at: T("11:00"), count: 1 },
          { at: T("12:10"), count: 0 },
        ],
      },
      {
        id: "extension-of-an-extension",
        transactions: [
          { ref: "x2", kind: "extension", of: "x1", end: T("13:00") },
          { ref: "x1", kind: "extension", of: "p1", end: T("12:00") },
          { ref: "p1", kind: "payment", lot: "demo-lot", start: T("07:00"), end: T("10:00") },
        ],
        expect: {
          sessions: [{ ref: "p1", lot: "demo-lot", start: T("07:00"), end: T("13:00") }],
          unmatched: [],
          conflicting: [],
          invalid: [],
        },
        active: [{ at: T("12:30"), count: 1 }],
      },
      {
        id: "extension-refunded",
        note: "The session goes back to the end first paid for.",
        transactions: [
          { ref: "p1", kind: "payment", lot: "demo-lot", start: T("07:00"), end: T("10:00") },
          { ref: "x1", kind: "extension", of: "p1", end: T("12:00") },
          { ref: "f1", kind: "refund", of: "x1" },
        ],
        expect: {
          sessions: [{ ref: "p1", lot: "demo-lot", start: T("07:00"), end: T("10:00") }],
          unmatched: [],
          conflicting: [],
          invalid: [],
        },
        active: [{ at: T("11:00"), count: 0 }],
      },
      {
        id: "payment-refunded",
        note: "Its extension goes with it.",
        transactions: [
          { ref: "p1", kind: "payment", lot: "demo-lot", start: T("07:00"), end: T("10:00") },
          { ref: "x1", kind: "extension", of: "p1", end: T("12:00") },
          { ref: "f1", kind: "refund", of: "p1" },
        ],
        expect: { sessions: [], unmatched: [], conflicting: [], invalid: [] },
        active: [{ at: T("08:00"), count: 0 }],
      },
      {
        id: "payment-voided",
        transactions: [
          { ref: "p1", kind: "payment", lot: "demo-lot", start: T("07:00"), end: T("10:00") },
          { ref: "v1", kind: "void", of: "p1" },
          { ref: "p2", kind: "payment", lot: "demo-lot", start: T("07:01"), end: T("10:01") },
        ],
        expect: {
          sessions: [{ ref: "p2", lot: "demo-lot", start: T("07:01"), end: T("10:01") }],
          unmatched: [],
          conflicting: [],
          invalid: [],
        },
        active: [{ at: T("08:00"), count: 1 }],
      },
      {
        id: "the-same-row-twice",
        transactions: [
          { ref: "p1", kind: "payment", lot: "demo-lot", start: T("07:00"), end: T("10:00") },
          { ref: "p1", kind: "payment", lot: "demo-lot", start: T("07:00"), end: T("10:00") },
        ],
        expect: {
          sessions: [{ ref: "p1", lot: "demo-lot", start: T("07:00"), end: T("10:00") }],
          unmatched: [],
          conflicting: [],
          invalid: [],
        },
        active: [{ at: T("08:00"), count: 1 }],
      },
      {
        id: "left-out-and-reported",
        note: "An extension with no payment, one ref for two payments, and a payment that ends before it starts, extended or not.",
        transactions: [
          { ref: "x9", kind: "extension", of: "gone", end: T("12:00") },
          { ref: "p1", kind: "payment", lot: "demo-lot", start: T("07:00"), end: T("10:00") },
          { ref: "p1", kind: "payment", lot: "demo-lot", start: T("08:00"), end: T("11:00") },
          { ref: "p2", kind: "payment", lot: "demo-lot", start: T("09:00"), end: T("08:00") },
          { ref: "x2", kind: "extension", of: "p2", end: T("11:00") },
        ],
        expect: { sessions: [], unmatched: ["x9"], conflicting: ["p1"], invalid: ["p2"] },
        active: [{ at: T("09:00"), count: 0 }],
      },
      {
        id: "lots-are-counted-apart",
        transactions: [
          { ref: "p1", kind: "payment", lot: "demo-lot", start: T("07:00"), end: T("10:00") },
          { ref: "p2", kind: "payment", lot: "demo-lot-2", start: T("07:00"), end: T("10:00") },
        ],
        expect: {
          sessions: [
            { ref: "p1", lot: "demo-lot", start: T("07:00"), end: T("10:00") },
            { ref: "p2", lot: "demo-lot-2", start: T("07:00"), end: T("10:00") },
          ],
          unmatched: [],
          conflicting: [],
          invalid: [],
        },
        active: [{ at: T("08:00"), count: 1 }],
      },
    ],
  };
}
