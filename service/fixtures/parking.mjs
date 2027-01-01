// parking/cases.json: terminal parking records (docs/domain/parking.md).
//
// Hand-written, like everything build.mjs emits. The lots and every count are
// invented: `demo-lot` holds 100 spaces and is no real place. The clients run
// `drives`, `text`, `textLangs`, `rows`, `reaches` and `nothing`; the service runs
// the rest.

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

// ---------- what a rider reads ----------

/** Paid Tue to Thu 6:00 to 16:00, free other days. */
const PAID = [{ days: [2, 3, 4], start: "06:00", end: "16:00", hourlyCents: 75, dailyCents: 300, mobileFeeCents: 35 }];
const rule = (over) => ({ from: "2026-12-01", until: null, paid: PAID, unknownOn: ["2026-12-24"], ...over });
const lot = (over) => ({
  id: "demo-lot",
  terminal: "n-dock",
  spaces: { cars: 100, ev: null, ada: null, motorcycles: null },
  rules: [rule()],
  source: { name: "Demo City", url: "https://example.com/parking", checked: "2026-12-01" },
  ...over,
});
const OFF = { status: "off", synthetic: false, checkedAt: null, readings: [] };
const doc = (over, live = OFF) => ({
  apiVersion: 1,
  region: "demo",
  timeZone: "America/Los_Angeles",
  lots: [
    lot({ id: "other-lot", terminal: "s-dock", spaces: { cars: 7, ev: null, ada: null, motorcycles: null } }),
    lot(over),
  ],
  live,
});
/** 32 of 100 open, true at 8:05, live until 8:15. */
const reading = (over) => ({
  id: "g1",
  lot: "demo-lot",
  spaceType: "general",
  countType: "openSpaces",
  value: 32,
  effectiveCapacity: 100,
  interval: { start: T("08:00"), end: T("08:05") },
  collectedAt: T("08:05"),
  ingestedAt: T("08:05"),
  source: { id: "demo", version: "1" },
  method: "sensor",
  coverage: 1,
  liveUntil: T("08:15"),
  ...over,
});
const liveDoc = (readings, over) => doc(over, { status: "live", synthetic: true, checkedAt: T("08:05"), readings });

const both = (h12, h24 = h12) => ({ h12, h24 });
const row = (title, detail, spoken) => ({ title, detail, spoken });
const RATE_12 = ["$0.75 an hour, up to $3 a day · Tue to Thu, 6:00 AM to 4:00 PM", "Paying by phone adds $0.35"];
const RATE_24 = ["$0.75 an hour, up to $3 a day · Tue to Thu, 06:00 to 16:00", "Paying by phone adds $0.35"];
const NO_PRICE = ["No current price. Check the signs at the lot."];
const NO_DATA = ["No current parking data"];
const CHECKED = ["Demo City, checked Tue Dec 1 2026"];
const facts = (price, spaces = ["100 spaces"], full = NO_DATA, source = CHECKED) => ({
  price,
  pay: [],
  spaces,
  full,
  source,
  validate: [],
});
const PAY = { machine: true, app: "ParkDemo", text: { word: "PARK", to: "00000", zone: "DEMO" } };
const WAYS = ["At a machine in the lot", "In the ParkDemo app", "Text PARK to 00000, zone ID DEMO"];

const MIXED_AGES = [
  "32 of 100 open",
  "Live · updated 4 min ago",
  "EV spaces: 1 open",
  "Live · updated 15 min ago",
  "Accessible spaces: 3 open",
  "Live · updated 4 min ago",
];

const PAID_TODAY = both(
  row(
    "Parking: $3 a day today",
    "100 spaces · paid Tue to Thu until 4:00 PM",
    "Parking: $3 a day today, 100 spaces, paid Tue to Thu until 4:00 PM",
  ),
  row(
    "Parking: $3 a day today",
    "100 spaces · paid Tue to Thu until 16:00",
    "Parking: $3 a day today, 100 spaces, paid Tue to Thu until 16:00",
  ),
);
const free = (when) =>
  both(
    row(`Parking: free ${when}`, "100 spaces · paid Tue to Thu", `Parking: free ${when}, 100 spaces, paid Tue to Thu`),
  );
const NO_CLAIM = both(row("Parking: 100 spaces", null, "Parking: 100 spaces"));
const live = (n, heard) => both(row("Parking: 32 spaces open", n, `Parking: 32 spaces open, ${heard}`));

const NOW = T("07:00");
/** `at`: when the rider reaches the lot. `now` and `fetchedAt` are 7:00 that Tuesday unless given. */
const text = (id, at, expect, over = {}) => {
  const { note, kind = "rules", demo = false, nextChange = null, fill = null, hours, facts: f, ...rest } = over;
  return {
    id,
    ...(note ? { note } : {}),
    doc: doc(),
    terminal: "n-dock",
    at,
    now: NOW,
    fetchedAt: rest.now ?? NOW,
    ...rest,
    expect: { kind, demo, nextChange, fill, row: expect, ...(f ? { facts: f } : {}), ...(hours ? { hours } : {}) },
  };
};
const day = (date, hm) => `${date}T${hm}:00-08:00`;
const livePlus = (id, now, expect, over = {}) =>
  text(id, T("08:30"), expect, {
    doc: liveDoc([reading()]),
    now,
    kind: "live",
    demo: true,
    // 68 of 100 taken.
    fill: over.kind === "rules" ? null : { percent: 68, band: "half", live: true },
    ...over,
  });

/** Tue to Thu: fills from 5:30, 95% at 8:13, empties from 15:00. The last level is at 17:00. */
const USUAL = {
  lot: "demo-lot",
  days: [2, 3, 4],
  from: "2026-10-06",
  to: "2026-11-19",
  daysCounted: 12,
  notOn: ["2026-12-24"],
  start: "05:30",
  stepMinutes: 30,
  levels: [10, 20, 35, 55, 80, 90, 100, ...Array(12).fill(100), 95, 80, 60, 40, 25],
};
const withUsual = (d = doc(), over = {}) => ({ ...d, usual: { synthetic: true, profiles: [{ ...USUAL, ...over }] } });
const COUNTED = "Counted on 12 days, Tue to Thu, Tue Oct 6 to Thu Nov 19 2026";
const heard = (title, detail) => row(title, detail, `${title}, ${detail.replaceAll(" · ", ", ")}`);
const usually = (id, at, title, d12, d24, fill, over = {}) =>
  text(id, at, both(heard(title, d12), heard(title, d24)), {
    doc: withUsual(),
    kind: "usual",
    demo: true,
    fill: { live: false, ...fill },
    ...over,
  });
const FROM_12 = "Usually full from 8:10 AM";
const FROM_24 = "Usually full from 08:10";
const hour = (h12, h24, percent, band, words, labelled = false, here = false) => ({
  h12: { label: labelled ? h12.replace(/ .*/, "") : null, percent, band, here, spoken: `${h12}, ${words}` },
  h24: { label: labelled ? h24 : null, percent, band, here, spoken: `${h24}, ${words}` },
});
/** By the fullest minute of each hour: 5:59 is 20, 6:59 is 55, 7:59 is 90. */
const DAY_HOURS = [
  hour("5:00 AM", "05:00", 20, "room", "has room"),
  hour("6:00 AM", "06:00", 55, "half", "over half full", true),
  hour("7:00 AM", "07:00", 90, "almost", "almost full", false, true),
  hour("8:00 AM", "08:00", 100, "full", "full"),
  hour("9:00 AM", "09:00", 100, "full", "full", true),
  hour("10:00 AM", "10:00", 100, "full", "full"),
  hour("11:00 AM", "11:00", 100, "full", "full"),
  hour("12:00 PM", "12:00", 100, "full", "full", true),
  hour("1:00 PM", "13:00", 100, "full", "full"),
  hour("2:00 PM", "14:00", 100, "full", "full"),
  hour("3:00 PM", "15:00", 95, "full", "full", true),
  hour("4:00 PM", "16:00", 60, "half", "over half full"),
  hour("5:00 PM", "17:00", 25, "room", "has room"),
];
const HOURS = { h12: DAY_HOURS.map((h) => h.h12), h24: DAY_HOURS.map((h) => h.h24) };
const LIVE_LINES = ["32 of 100 open", "Live · updated 4 min ago"];
const NO_ROW = null;
const cell = (percent, band, words) => ({ percent, band, label: `Parking: usually ${words}` });

/** A garage at `g-dock` that validates a rider's ticket. */
const withGarage = (overnight = false) => ({
  ...doc(),
  garages: [
    {
      id: "demo-garage",
      terminal: "g-dock",
      address: "1 Demo St",
      freeHours: 10,
      overnight,
      source: { name: "Demo Ferry", url: "https://example.com/parking", checked: "2026-12-01" },
    },
  ],
});
const GARAGE_ROW = both(heard("Park at 1 Demo St", "Validate at the dock or on the boat"));
const GARAGE_FACTS = {
  ...facts(
    ["Free for up to 10 hours with validation", "No overnight parking"],
    [],
    [],
    ["Demo Ferry, checked Tue Dec 1 2026"],
  ),
  validate: ["Take your parking ticket with you, and validate it before you go back to the garage"],
};

const TEXT = [
  text("tuesday-morning", T("07:40"), PAID_TODAY, { facts: both(facts(RATE_12), facts(RATE_24)) }),
  text("before-paid-hours", T("05:59"), PAID_TODAY, {
    note: "A car left at 5:59 is still there at 6:00.",
    now: T("05:30"),
  }),
  text("some-spaces-are-exempt", T("07:40"), PAID_TODAY, {
    note: "Free for accessible EV spaces only, so the line still gives the price.",
    doc: doc({ rules: [rule({ exempt: ["adaEv"] })] }),
    facts: both(
      facts([...RATE_12, "Accessible EV spaces are free"]),
      facts([...RATE_24, "Accessible EV spaces are free"]),
    ),
  }),
  text("ways-to-pay", T("07:40"), PAID_TODAY, {
    doc: doc({ pay: PAY }),
    facts: both({ ...facts(RATE_12), pay: WAYS }, { ...facts(RATE_24), pay: WAYS }),
  }),
  text("one-way-to-pay", T("07:40"), PAID_TODAY, {
    note: "Only the ways that are known.",
    doc: doc({ pay: { machine: true, app: null, text: null } }),
    facts: both({ ...facts(RATE_12), pay: WAYS.slice(0, 1) }, { ...facts(RATE_24), pay: WAYS.slice(0, 1) }),
  }),
  text("no-price-no-ways-to-pay", day("2026-12-24", "07:40"), NO_CLAIM, {
    now: day("2026-12-24", "07:00"),
    doc: doc({ pay: PAY }),
    facts: both(facts(NO_PRICE)),
  }),
  text("last-paid-minute", T("15:59"), PAID_TODAY),
  text(
    "paid-hours-over",
    T("16:00"),
    both(
      row(
        "Parking: free after 4:00 PM",
        "100 spaces · paid Tue to Thu",
        "Parking: free after 4:00 PM, 100 spaces, paid Tue to Thu",
      ),
      row(
        "Parking: free after 16:00",
        "100 spaces · paid Tue to Thu",
        "Parking: free after 16:00, 100 spaces, paid Tue to Thu",
      ),
    ),
    { note: "The end of paid hours isn't one of them." },
  ),
  text("monday-is-free", day("2026-12-07", "07:40"), free("today"), { now: day("2026-12-07", "07:00") }),
  text("friday-is-free", day("2026-12-11", "07:40"), free("today"), { now: day("2026-12-11", "07:00") }),
  text("saturday-is-free", day("2026-12-12", "09:00"), free("today"), { now: day("2026-12-12", "08:00") }),
  text(
    "paid-tomorrow",
    day("2026-12-09", "07:40"),
    both(
      row(
        "Parking: $3 a day tomorrow",
        "100 spaces · paid Tue to Thu until 4:00 PM",
        "Parking: $3 a day tomorrow, 100 spaces, paid Tue to Thu until 4:00 PM",
      ),
      row(
        "Parking: $3 a day tomorrow",
        "100 spaces · paid Tue to Thu until 16:00",
        "Parking: $3 a day tomorrow, 100 spaces, paid Tue to Thu until 16:00",
      ),
    ),
  ),
  text("free-tomorrow", day("2026-12-11", "07:40"), free("tomorrow"), { now: day("2026-12-10", "20:00") }),
  text("free-on-friday", day("2026-12-11", "07:40"), free("on Fri")),
  text("holiday", day("2026-12-24", "07:40"), NO_CLAIM, {
    note: "The source says nothing about this Thursday, so neither do we.",
    now: day("2026-12-24", "07:00"),
    facts: both(facts(NO_PRICE)),
  }),
  text("no-rule-is-not-free", T("07:40"), NO_CLAIM, { doc: doc({ rules: [rule({ from: "2026-12-09" })] }) }),
  text("rule-over", T("07:40"), NO_CLAIM, {
    note: "`until` is the first date it no longer holds.",
    doc: doc({ rules: [rule({ until: "2026-12-08" })] }),
  }),
  text(
    "new-price",
    T("07:40"),
    both(
      row(
        "Parking: $3.50 a day today",
        "100 spaces · paid Mon to Wed and Fri until 5:00 PM",
        "Parking: $3.50 a day today, 100 spaces, paid Mon to Wed and Fri until 5:00 PM",
      ),
      row(
        "Parking: $3.50 a day today",
        "100 spaces · paid Mon to Wed and Fri until 17:00",
        "Parking: $3.50 a day today, 100 spaces, paid Mon to Wed and Fri until 17:00",
      ),
    ),
    {
      doc: doc({
        rules: [
          rule({ until: "2026-12-08" }),
          rule({
            from: "2026-12-08",
            paid: [
              {
                days: [1, 2, 3, 5],
                start: "06:00",
                end: "17:00",
                hourlyCents: 100,
                dailyCents: 350,
                mobileFeeCents: 0,
              },
            ],
          }),
        ],
      }),
      facts: both(
        facts(["$1 an hour, up to $3.50 a day · Mon to Wed and Fri, 6:00 AM to 5:00 PM"]),
        facts(["$1 an hour, up to $3.50 a day · Mon to Wed and Fri, 06:00 to 17:00"]),
      ),
    },
  ),
  text(
    "always-free",
    T("07:40"),
    both(
      row(
        "Parking: free today",
        "100 spaces · 10 of them for EVs",
        "Parking: free today, 100 spaces, 10 of them for EVs",
      ),
    ),
    {
      note: "With nothing to say about paid days, the kinds of space get the room.",
      doc: doc({ rules: [rule({ paid: [] })], spaces: { cars: 100, ev: 10, ada: null, motorcycles: 2 } }),
      facts: both(facts(["Free"], ["100 spaces", "10 of them for EVs", "plus 2 for motorcycles"])),
    },
  ),
  text("copy-14-days-old", day("2026-12-22", "07:40"), PAID_TODAY, { now: day("2026-12-22", "07:00"), fetchedAt: NOW }),
  text("copy-older-than-14-days", day("2026-12-22", "07:40"), NO_CLAIM, {
    now: "2026-12-22T07:00:01-08:00",
    fetchedAt: NOW,
    facts: both(facts(NO_PRICE)),
  }),
  text("checked-90-days-ago", day("2027-03-01", "07:40"), free("today"), { now: day("2027-03-01", "07:00") }),
  text("checked-91-days-ago", day("2027-03-02", "07:40"), NO_CLAIM, { now: day("2027-03-02", "07:00") }),

  livePlus("live", T("08:09"), live("Live · updated 4 min ago", "Live, updated 4 minutes ago"), {
    nextChange: T("08:10"),
    facts: both(
      facts(RATE_12, undefined, ["32 of 100 open", "Live · updated 4 min ago"]),
      facts(RATE_24, undefined, ["32 of 100 open", "Live · updated 4 min ago"]),
    ),
  }),
  livePlus("live-just-updated", "2026-12-08T08:05:59-08:00", live("Live · just updated", "Live, just updated"), {
    nextChange: T("08:06"),
  }),
  livePlus("live-one-minute", T("08:06"), live("Live · updated 1 min ago", "Live, updated 1 minute ago"), {
    nextChange: T("08:07"),
  }),
  livePlus(
    "live-last-second",
    "2026-12-08T08:14:59-08:00",
    live("Live · updated 9 min ago", "Live, updated 9 minutes ago"),
    {
      nextChange: T("08:15"),
    },
  ),
  livePlus("live-at-its-limit", T("08:15"), PAID_TODAY, {
    note: "From its limit on, the rules speak.",
    kind: "rules",
    demo: false,
    facts: both(facts(RATE_12), facts(RATE_24)),
  }),
  livePlus("live-limit-too-long", T("08:25"), PAID_TODAY, {
    note: "The device allows 20 minutes at most, whatever the reading says.",
    doc: liveDoc([reading({ liveUntil: T("09:00") })]),
    kind: "rules",
    demo: false,
  }),
  livePlus("live-from-the-future", T("08:03"), PAID_TODAY, {
    note: "The device's clock is two minutes behind the reading, so its age can't be told.",
    kind: "rules",
    demo: false,
  }),
  livePlus("live-an-hour-ahead", T("08:09"), live("Live · updated 4 min ago", "Live, updated 4 minutes ago"), {
    at: T("09:09"),
    nextChange: T("08:10"),
  }),
  livePlus("live-too-early-to-help", T("08:09"), PAID_TODAY, {
    note: "It says little about a lot reached more than an hour from now. The details keep it.",
    at: T("09:10"),
    kind: "rules",
    nextChange: T("08:10"),
    facts: both(
      facts(RATE_12, undefined, ["32 of 100 open", "Live · updated 4 min ago"]),
      facts(RATE_24, undefined, ["32 of 100 open", "Live · updated 4 min ago"]),
    ),
  }),
  livePlus("live-from-occupied", T("08:09"), live("Live · updated 4 min ago", "Live, updated 4 minutes ago"), {
    doc: liveDoc([reading({ countType: "occupiedSpaces", value: 28, effectiveCapacity: 60 })]),
    note: "40 spaces are closed today: 28 of the 60 in use are taken.",
    fill: { percent: 46, band: "room", live: true },
    nextChange: T("08:10"),
    facts: both(
      facts(RATE_12, undefined, ["32 of 60 open", "Live · updated 4 min ago"]),
      facts(RATE_24, undefined, ["32 of 60 open", "Live · updated 4 min ago"]),
    ),
  }),
  livePlus("live-occupied-without-capacity", T("08:09"), PAID_TODAY, {
    note: "Taken spaces of an unknown number say nothing about open ones.",
    doc: liveDoc([reading({ countType: "occupiedSpaces", value: 28, effectiveCapacity: null })]),
    kind: "rules",
    demo: false,
    facts: both(facts(RATE_12), facts(RATE_24)),
  }),
  livePlus(
    "live-full",
    T("08:09"),
    both(
      row(
        "Parking: no spaces open",
        "Live · updated 4 min ago",
        "Parking: no spaces open, Live, updated 4 minutes ago",
      ),
    ),
    {
      note: "ADA and EV spaces are counted apart, and never fill in for the rest.",
      doc: liveDoc([
        reading({ value: 0 }),
        reading({ id: "e1", spaceType: "ev", value: 1, effectiveCapacity: 10 }),
        reading({ id: "a1", spaceType: "ada", value: 3, effectiveCapacity: null }),
      ]),
      fill: { percent: 100, band: "full", live: true },
      nextChange: T("08:10"),
      facts: both(
        facts(RATE_12, undefined, [
          "0 of 100 open",
          "EV spaces: 1 open",
          "Accessible spaces: 3 open",
          "Live · updated 4 min ago",
        ]),
        facts(RATE_24, undefined, [
          "0 of 100 open",
          "EV spaces: 1 open",
          "Accessible spaces: 3 open",
          "Live · updated 4 min ago",
        ]),
      ),
    },
  ),
  livePlus(
    "live-kinds-of-different-ages",
    T("08:09"),
    live("Live · updated 4 min ago", "Live, updated 4 minutes ago"),
    {
      note: "Each count shows its own age. The next change is the first for any count listed: the EV count's limit.",
      doc: liveDoc([
        reading(),
        reading({
          id: "e1",
          spaceType: "ev",
          value: 1,
          effectiveCapacity: 10,
          interval: { start: T("07:49"), end: T("07:54") },
          liveUntil: "2026-12-08T08:09:10-08:00",
        }),
        reading({ id: "a1", spaceType: "ada", value: 3, effectiveCapacity: null }),
      ]),
      nextChange: "2026-12-08T08:09:10-08:00",
      facts: both(facts(RATE_12, undefined, MIXED_AGES), facts(RATE_24, undefined, MIXED_AGES)),
    },
  ),
  livePlus(
    "live-one-space",
    T("08:09"),
    both(
      row("Parking: 1 space open", "Live · updated 4 min ago", "Parking: 1 space open, Live, updated 4 minutes ago"),
    ),
    {
      doc: liveDoc([reading({ value: 1, effectiveCapacity: null })]),
      fill: null,
      nextChange: T("08:10"),
      facts: both(
        facts(RATE_12, undefined, ["1 space open", "Live · updated 4 min ago"]),
        facts(RATE_24, undefined, ["1 space open", "Live · updated 4 min ago"]),
      ),
    },
  ),
  livePlus("live-of-another-lot", T("08:09"), PAID_TODAY, {
    doc: liveDoc([reading({ lot: "other-lot" })]),
    kind: "rules",
    demo: false,
  }),

  usually(
    "usual-almost-full",
    T("07:40"),
    "Parking: usually almost full",
    `${FROM_12} · $3 a day`,
    `${FROM_24} · $3 a day`,
    { percent: 84, band: "almost" },
    {
      note: "Ten minutes past 7:30 (80) toward 8:00 (90): 83.3, rounded up toward full.",
      hours: HOURS,
      facts: both(
        facts(RATE_12, undefined, ["You get there about 7:40 AM", FROM_12, COUNTED]),
        facts(RATE_24, undefined, ["You get there about 07:40", FROM_24, COUNTED]),
      ),
    },
  ),
  usually(
    "usual-has-room",
    T("06:00"),
    "Parking: usually has room",
    `${FROM_12} · $3 a day`,
    `${FROM_24} · $3 a day`,
    { percent: 20, band: "room" },
    { now: T("05:30") },
  ),
  usually(
    "usual-minute-before-full",
    T("08:09"),
    "Parking: usually almost full",
    `${FROM_12} · $3 a day`,
    `${FROM_24} · $3 a day`,
    { percent: 93, band: "almost" },
  ),
  usually(
    "usual-full",
    T("08:10"),
    "Parking: usually full",
    `${FROM_12} · $3 a day`,
    `${FROM_24} · $3 a day`,
    { percent: 95, band: "full" },
    { note: "It passes 95 at 8:13, which rounds down to 8:10, and from then on it is full." },
  ),
  usually(
    "usual-last-full-minute",
    T("15:01"),
    "Parking: usually full",
    `${FROM_12} · $3 a day`,
    `${FROM_24} · $3 a day`,
    { percent: 95, band: "full" },
  ),
  usually(
    "usual-emptying",
    T("16:30"),
    "Parking: usually has room",
    "100 spaces · free after 4:00 PM",
    "100 spaces · free after 16:00",
    { percent: 40, band: "room" },
    { note: "Once it empties, when it filled no longer helps." },
  ),
  usually(
    "usual-never-full",
    T("08:30"),
    "Parking: usually over half full",
    "100 spaces · $3 a day",
    "100 spaces · $3 a day",
    { percent: 60, band: "half" },
    { doc: withUsual(doc(), { start: "08:00", stepMinutes: 60, levels: [50, 70, 60] }) },
  ),
  usually(
    "usual-full-a-second-time",
    T("07:00"),
    "Parking: usually has room",
    "Usually full from 7:50 AM · $3 a day",
    "Usually full from 07:50 · $3 a day",
    { percent: 0, band: "room" },
    {
      note: "It was full at 6:00 too: only the next stretch matters.",
      now: T("06:30"),
      doc: withUsual(doc(), { start: "06:00", stepMinutes: 60, levels: [100, 0, 100] }),
    },
  ),
  usually(
    "usual-first-level",
    T("05:30"),
    "Parking: usually has room",
    `${FROM_12} · $3 a day`,
    `${FROM_24} · $3 a day`,
    { percent: 10, band: "room" },
    { now: T("05:00") },
  ),
  text("usual-before-the-first-level", T("05:29"), PAID_TODAY, {
    note: "No level for this minute, so no bar and no chart.",
    doc: withUsual(),
    now: T("05:00"),
    hours: both([]),
    facts: both(facts(RATE_12), facts(RATE_24)),
  }),
  text("usual-not-for-a-day-nobody-counted", day("2026-12-11", "07:40"), free("today"), {
    note: "A Friday: Tuesday to Thursday say nothing about it.",
    doc: withUsual(),
    now: day("2026-12-11", "07:00"),
    hours: both([]),
  }),
  text("usual-not-for-a-holiday", day("2026-12-24", "07:40"), NO_CLAIM, {
    doc: withUsual(),
    now: day("2026-12-24", "07:00"),
  }),
  text("usual-of-another-lot", T("07:40"), PAID_TODAY, { doc: withUsual(doc(), { lot: "other-lot" }) }),
  usually(
    "usual-180-days-old",
    T("07:40"),
    "Parking: usually almost full",
    `${FROM_12} · $3 a day`,
    `${FROM_24} · $3 a day`,
    { percent: 84, band: "almost" },
    { doc: withUsual(doc(), { from: "2026-05-05", to: "2026-06-11" }) },
  ),
  text("usual-181-days-old", T("07:40"), PAID_TODAY, {
    doc: withUsual(doc(), { from: "2026-05-05", to: "2026-06-10" }),
  }),
  text(
    "usual-arrival-181-days-after",
    day("2026-12-09", "07:40"),
    both(
      row(
        "Parking: $3 a day tomorrow",
        "100 spaces · paid Tue to Thu until 4:00 PM",
        "Parking: $3 a day tomorrow, 100 spaces, paid Tue to Thu until 4:00 PM",
      ),
      row(
        "Parking: $3 a day tomorrow",
        "100 spaces · paid Tue to Thu until 16:00",
        "Parking: $3 a day tomorrow, 100 spaces, paid Tue to Thu until 16:00",
      ),
    ),
    {
      note: "180 days old today, but the holidays are listed only to today: the arrival's date counts.",
      doc: withUsual(doc(), { from: "2026-05-05", to: "2026-06-11" }),
    },
  ),
  usually(
    "usual-tomorrow",
    day("2026-12-09", "07:40"),
    "Parking: usually almost full",
    `${FROM_12} · $3 a day`,
    `${FROM_24} · $3 a day`,
    { percent: 84, band: "almost" },
  ),
  usually(
    "usual-without-a-price",
    T("07:40"),
    "Parking: usually almost full",
    FROM_12,
    FROM_24,
    { percent: 84, band: "almost" },
    { doc: withUsual(doc({ rules: [rule({ from: "2026-12-09" })] })) },
  ),
  usually(
    "usual-due-now",
    T("07:40"),
    "Parking: usually almost full",
    `${FROM_12} · $3 a day`,
    `${FROM_24} · $3 a day`,
    { percent: 84, band: "almost" },
    {
      note: "Late already, so the minute they get there moves with the clock.",
      now: T("07:40"),
      nextChange: T("07:41"),
    },
  ),
  text("usual-gives-way-to-live", T("08:30"), live("Live · updated 4 min ago", "Live, updated 4 minutes ago"), {
    doc: withUsual(liveDoc([reading()])),
    now: T("08:09"),
    kind: "live",
    demo: true,
    fill: { percent: 68, band: "half", live: true },
    nextChange: T("08:10"),
    facts: both(
      facts(RATE_12, undefined, [...LIVE_LINES, "You get there about 8:30 AM", FROM_12, COUNTED]),
      facts(RATE_24, undefined, [...LIVE_LINES, "You get there about 08:30", FROM_24, COUNTED]),
    ),
  }),
  usually(
    "usual-for-a-boat-over-an-hour-away",
    T("09:10"),
    "Parking: usually full",
    `${FROM_12} · $3 a day`,
    `${FROM_24} · $3 a day`,
    { percent: 100, band: "full" },
    { doc: withUsual(liveDoc([reading()])), now: T("08:09"), nextChange: T("08:10") },
  ),
  text("garage", T("07:40"), GARAGE_ROW, {
    note: "No size or level is known, so none is said.",
    doc: withGarage(),
    terminal: "g-dock",
    facts: both(GARAGE_FACTS),
  }),
  text("garage-open-overnight", T("07:40"), GARAGE_ROW, {
    doc: withGarage(true),
    terminal: "g-dock",
    facts: both({ ...GARAGE_FACTS, price: ["Free for up to 10 hours with validation"] }),
  }),
  text("garage-checked-90-days-ago", day("2027-03-01", "07:40"), GARAGE_ROW, {
    doc: withGarage(),
    terminal: "g-dock",
    now: day("2027-03-01", "07:00"),
  }),
  text("garage-saved-14-days-ago", day("2026-12-22", "07:00"), GARAGE_ROW, {
    doc: withGarage(),
    terminal: "g-dock",
    now: day("2026-12-22", "07:00"),
    fetchedAt: NOW,
  }),
];

const langCase = (lang, id, clock, expectRow, price, pay, full) => ({
  lang,
  case: id,
  clock,
  expect: { row: expectRow, price, pay, full },
});
const TEXT_LANGS = [
  langCase(
    "es",
    "tuesday-morning",
    "h12",
    row(
      "Estacionamiento: $3 al día hoy",
      "100 lugares · de pago de mar a jue hasta las 4:00 p. m.",
      "Estacionamiento: $3 al día hoy, 100 lugares, de pago de mar a jue hasta las 4:00 p. m.",
    ),
    ["$0.75 por hora, máximo $3 al día · de mar a jue, 6:00 a. m. a 4:00 p. m.", "Pagar por teléfono agrega $0.35"],
  ),
  langCase(
    "es",
    "live-one-space",
    "h12",
    row(
      "Estacionamiento: 1 lugar libre",
      "En vivo · actualizado hace 4 min",
      "Estacionamiento: 1 lugar libre, En vivo, actualizado hace 4 minutos",
    ),
  ),
  langCase(
    "es",
    "live-kinds-of-different-ages",
    "h12",
    row(
      "Estacionamiento: 32 lugares libres",
      "En vivo · actualizado hace 4 min",
      "Estacionamiento: 32 lugares libres, En vivo, actualizado hace 4 minutos",
    ),
    undefined,
    undefined,
    [
      "32 de 100 libres",
      "En vivo · actualizado hace 4 min",
      "Lugares para autos eléctricos: 1 libre",
      "En vivo · actualizado hace 15 min",
      "Lugares accesibles: 3 libres",
      "En vivo · actualizado hace 4 min",
    ],
  ),
  langCase(
    "zh-Hant",
    "tuesday-morning",
    "h12",
    row(
      "停車：今天每日 $3",
      "100 個車位 · 週二至週四收費至 下午4:00",
      "停車：今天每日 $3，100 個車位，週二至週四收費至 下午4:00",
    ),
    ["每小時 $0.75，每日最多 $3 · 週二至週四，上午6:00 至 下午4:00", "用手機付款另加 $0.35"],
  ),
  langCase(
    "zh-Hans",
    "live",
    "h24",
    row("停车：剩 32 个车位", "实时 · 4 分钟前更新", "停车：剩 32 个车位，实时，4 分钟前更新"),
  ),
  langCase(
    "tl",
    "free-on-friday",
    "h12",
    row(
      "Paradahan: libre sa Biy",
      "100 puwesto · may bayad Mar hanggang Huw",
      "Paradahan: libre sa Biy, 100 puwesto, may bayad Mar hanggang Huw",
    ),
  ),
  langCase(
    "vi",
    "tuesday-morning",
    "h24",
    row(
      "Đỗ xe: hôm nay $3 một ngày",
      "100 chỗ · thu phí T3 đến T5, đến 16:00",
      "Đỗ xe: hôm nay $3 một ngày, 100 chỗ, thu phí T3 đến T5, đến 16:00",
    ),
  ),
  langCase(
    "es",
    "ways-to-pay",
    "h12",
    row(
      "Estacionamiento: $3 al día hoy",
      "100 lugares · de pago de mar a jue hasta las 4:00 p. m.",
      "Estacionamiento: $3 al día hoy, 100 lugares, de pago de mar a jue hasta las 4:00 p. m.",
    ),
    undefined,
    ["En una máquina del estacionamiento", "En la app ParkDemo", "Envía PARK por mensaje de texto al 00000, zona DEMO"],
  ),
  langCase(
    "zh-Hant",
    "ways-to-pay",
    "h12",
    row(
      "停車：今天每日 $3",
      "100 個車位 · 週二至週四收費至 下午4:00",
      "停車：今天每日 $3，100 個車位，週二至週四收費至 下午4:00",
    ),
    undefined,
    ["停車場內的繳費機", "ParkDemo App", "傳簡訊 PARK 到 00000，區域代碼 DEMO"],
  ),
  langCase(
    "vi",
    "ways-to-pay",
    "h24",
    row(
      "Đỗ xe: hôm nay $3 một ngày",
      "100 chỗ · thu phí T3 đến T5, đến 16:00",
      "Đỗ xe: hôm nay $3 một ngày, 100 chỗ, thu phí T3 đến T5, đến 16:00",
    ),
    undefined,
    ["Tại máy trong bãi đỗ", "Trong ứng dụng ParkDemo", "Nhắn tin PARK đến 00000, mã khu vực DEMO"],
  ),
  langCase(
    "es",
    "usual-almost-full",
    "h12",
    row(
      "Estacionamiento: suele estar casi lleno",
      "Suele llenarse a partir de las 8:10 a. m. · $3 al día",
      "Estacionamiento: suele estar casi lleno, Suele llenarse a partir de las 8:10 a. m., $3 al día",
    ),
    undefined,
    undefined,
    [
      "Llegas alrededor de las 7:40 a. m.",
      "Suele llenarse a partir de las 8:10 a. m.",
      "Contado en 12 días, de mar a jue, del mar 6 oct al jue 19 nov de 2026",
    ],
  ),
  langCase(
    "zh-Hant",
    "usual-almost-full",
    "h12",
    row("停車：通常快滿", "通常從 上午8:10 起停滿 · 每日 $3", "停車：通常快滿，通常從 上午8:10 起停滿，每日 $3"),
  ),
  langCase(
    "vi",
    "usual-emptying",
    "h24",
    row("Đỗ xe: thường còn chỗ", "100 chỗ · miễn phí sau 16:00", "Đỗ xe: thường còn chỗ, 100 chỗ, miễn phí sau 16:00"),
  ),
  ...[
    ["es", "Estaciónate en 1 Demo St", "Valida en el muelle o a bordo", ", "],
    ["zh-Hant", "停車地點：1 Demo St", "請在碼頭或船上驗證停車票", "，"],
    ["zh-Hans", "停车地点：1 Demo St", "请在码头或船上验证停车票", "，"],
    ["tl", "Pumarada sa 1 Demo St", "Ipa-validate ang ticket sa pantalan o sa ferry", ", "],
    ["vi", "Đỗ xe tại 1 Demo St", "Xác nhận vé đỗ xe tại bến hoặc trên phà", ", "],
  ].map(([lang, title, detail, pause]) =>
    langCase(lang, "garage", "h12", row(title, detail, `${title}${pause}${detail}`)),
  ),
];

const rowsCase = (id, ats, rows, divider, over = {}) => ({
  id,
  doc: withUsual(),
  terminal: "n-dock",
  ats,
  ...over,
  expect: { demo: rows.some((x) => x !== null), rows, divider },
});
const LOT_FULL = both("Lot usually full from 8:10 AM", "Lot usually full from 08:10");
const ROWS = [
  rowsCase(
    "a-morning",
    [T("06:20"), T("06:50"), T("07:40"), T("08:10"), T("08:40")],
    [
      cell(30, "room", "has room"),
      cell(49, "room", "has room"),
      cell(84, "almost", "almost full"),
      cell(95, "full", "full"),
      cell(100, "full", "full"),
    ],
    { index: 3, label: LOT_FULL },
  ),
  {
    ...rowsCase(
      "a-boat-the-rider-cannot-take",
      [null, T("07:40"), null, T("08:40")],
      [NO_ROW, cell(84, "almost", "almost full"), NO_ROW, cell(100, "full", "full")],
      { index: 3, label: LOT_FULL },
    ),
  },
  {
    note: "No boat before it finds room, so there is nothing to divide.",
    ...rowsCase(
      "full-all-along",
      [T("08:40"), T("09:40")],
      [cell(100, "full", "full"), cell(100, "full", "full")],
      null,
    ),
  },
  {
    note: "14:40 is a third of the way from 100 to 95: 98.3, rounded up. After the last level nothing is known.",
    ...rowsCase(
      "an-afternoon",
      [T("14:40"), T("16:30"), T("17:01")],
      [cell(99, "full", "full"), cell(40, "room", "has room"), NO_ROW],
      null,
    ),
  },
  {
    note: "Full at 6:00, empty at 7:00, 95 again at 7:57: the time is of the stretch that boat is in.",
    ...rowsCase(
      "full-a-second-time",
      [T("06:00"), T("07:00"), T("08:00")],
      [cell(100, "full", "full"), cell(0, "room", "has room"), cell(100, "full", "full")],
      { index: 2, label: both("Lot usually full from 7:50 AM", "Lot usually full from 07:50") },
      { doc: withUsual(doc(), { start: "06:00", stepMinutes: 60, levels: [100, 0, 100] }) },
    ),
  },
  rowsCase("181-days-after-the-last-count", [day("2026-12-09", "07:40")], [NO_ROW], null, {
    doc: withUsual(doc(), { from: "2026-05-05", to: "2026-06-11" }),
  }),
  rowsCase("a-day-nobody-counted", [day("2026-12-11", "07:40")], [NO_ROW], null),
  rowsCase("no-lot", [T("07:40")], [NO_ROW], null, { terminal: "far-dock" }),
  rowsCase("no-levels", [T("07:40")], [NO_ROW], null, { doc: doc() }),
];

const usualIs = (id, over, expect) => ({ id, profiles: [{ ...USUAL, notOn: undefined, ...over }], expect });
const USUALS = [
  {
    ...usualIs("counted", {}, { notOn: ["2026-10-12", "2026-11-11"] }),
    note: "Holidays from the first count to 180 days after the last.",
  },
  usualIs("two-days-are-no-pattern", { daysCounted: 2 }, { refused: "tooFewDays" }),
  usualIs("unknown-lot", { lot: "elsewhere" }, { refused: "lot" }),
  usualIs("no-days", { days: [] }, { refused: "days" }),
  usualIs("no-such-day", { days: [8] }, { refused: "days" }),
  usualIs("ends-before-it-starts", { from: "2026-11-20" }, { refused: "dates" }),
  usualIs("over-full", { levels: [10, 101] }, { refused: "levels" }),
  usualIs("one-level", { levels: [10] }, { refused: "levels" }),
  usualIs("past-midnight", { start: "23:30", levels: [10, 10] }, { refused: "levels" }),
  {
    id: "two-for-one-weekday",
    profiles: [USUAL, { ...USUAL, days: [4, 5] }],
    expect: { refused: "overlap" },
  },
];

export function parkingFixtures() {
  return {
    description:
      "Terminal parking records in the service (docs/domain/parking.md). Everything here is invented. `records`: one record is refused with a reason, or accepted with a quality. `corrections`: the ids left once `supersedes` applies, the same in any order of arrival. `live`: the readings served as live at `now` from a source that updates every `refreshSeconds`, by id, each with its `liveUntil`; `status` as in /parking. `sessions`: paid sessions rebuilt from transactions, what was left out, and how many are active at an instant.",
    synthetic: true,
    text: {
      description:
        "What a rider reads: parkingText(doc, terminal, { at, now, fetchedAt, clock, lang }), in 12 h and 24 h. `at`: when the rider reaches the lot. `fetchedAt`: when the device got `doc`. `row`: the line on the main screen (`detail` null: none). `facts`, where listed: the details' lines by heading. `fill`: the bar, null where how full the lot is isn't known. `hours`, where listed: the chart. `demo`: an invented reading or level is shown. `nextChange`: when the words next change by themselves.",
      cases: TEXT,
    },
    textLangs: {
      description:
        "The same `text` case (`case`) in another language. `price`, `pay` and `full`, where listed: the lines under Price, How to pay and How full.",
      cases: TEXT_LANGS,
    },
    rows: {
      description:
        "How full the lot usually is for each boat of one day of the timetable: parkingRows(doc, terminal, ats, { clock, lang }). `ats`: when the rider reaches the lot for each boat, null for one they can't take. `divider`: the line above the row at `index`.",
      cases: ROWS,
    },
    drives: {
      description:
        "Whether the rider drives to the terminal, so parking shows: the line, the timetable's bars and the reminder after an On my way trip. `place` is the way set for the saved place the trip starts from (`other`: the rider's own minutes), or null when it doesn't start from one. `terminal` is the FROM terminal's own record, or null: `gettingThere` its own way or null, `ownTime` whether the rider typed their minutes, `drove` whether typed minutes were carried over from a drive. `gettingThere` is the way for every other terminal. In order: from a saved place, only the place's way counts. The terminal's own Walk or Bike is never a drive. Minutes carried over from a drive are a drive's. Other typed minutes name no way. Then the terminal's own way, else the default, must be Drive.",
      cases: [
        { id: "drive", place: null, terminal: null, gettingThere: "drive", expect: true },
        { id: "walk", place: null, terminal: null, gettingThere: "walk", expect: false },
        {
          id: "drive-to-this-terminal",
          place: null,
          terminal: { gettingThere: "drive", ownTime: false, drove: false },
          gettingThere: "walk",
          expect: true,
        },
        {
          id: "walk-to-this-terminal",
          place: null,
          terminal: { gettingThere: "walk", ownTime: false, drove: false },
          gettingThere: "drive",
          expect: false,
        },
        {
          id: "own-minutes",
          note: "Typed minutes don't say how the rider gets there.",
          place: null,
          terminal: { gettingThere: null, ownTime: true, drove: false },
          gettingThere: "drive",
          expect: false,
        },
        {
          id: "own-minutes-from-a-drive",
          note: "The minutes were typed for a drive.",
          place: null,
          terminal: { gettingThere: null, ownTime: true, drove: true },
          gettingThere: "walk",
          expect: true,
        },
        {
          id: "walk-chosen-after-a-drive",
          note: "The rider's own Walk wins over the minutes carried over.",
          place: null,
          terminal: { gettingThere: "walk", ownTime: false, drove: true },
          gettingThere: "drive",
          expect: false,
        },
        {
          id: "bike-chosen-after-a-drive",
          place: null,
          terminal: { gettingThere: "bike", ownTime: false, drove: true },
          gettingThere: "drive",
          expect: false,
        },
        {
          id: "walk-from-a-place",
          note: "The terminal's drive says nothing about the way from Home.",
          place: "walk",
          terminal: { gettingThere: "drive", ownTime: true, drove: true },
          gettingThere: "drive",
          expect: false,
        },
        {
          id: "bike-from-a-place",
          place: "bike",
          terminal: { gettingThere: null, ownTime: true, drove: true },
          gettingThere: "drive",
          expect: false,
        },
        {
          id: "drive-from-a-place",
          place: "drive",
          terminal: { gettingThere: "walk", ownTime: false, drove: false },
          gettingThere: "walk",
          expect: true,
        },
        {
          id: "own-minutes-from-a-place",
          note: "A place with typed minutes has no way.",
          place: "other",
          terminal: { gettingThere: "drive", ownTime: true, drove: true },
          gettingThere: "drive",
          expect: false,
        },
      ],
    },
    reaches: {
      description:
        "reachesLotAt(scheduledDeparture, marginMinutes, parkAndWalkMinutes, now): when a rider who drives reaches the lot, before the boat by the margin and the terminal's park-and-walk minutes (null: none known) and never before `now`. The line, the details and the timetable's bars use it. Only the scheduled departure counts, never an estimate. The parking question after a trip has no `now` (null), so nothing holds its time back.",
      cases: [
        {
          id: "before-the-boat",
          scheduledDeparture: T("08:00"),
          marginMinutes: 5,
          parkAndWalkMinutes: 3,
          now: T("07:00"),
          expect: T("07:52"),
        },
        {
          id: "never-in-the-past",
          scheduledDeparture: T("08:00"),
          marginMinutes: 5,
          parkAndWalkMinutes: 3,
          now: T("07:55"),
          expect: T("07:55"),
        },
        {
          id: "no-walk-known",
          scheduledDeparture: T("08:00"),
          marginMinutes: 5,
          parkAndWalkMinutes: null,
          now: T("07:00"),
          expect: T("07:55"),
        },
        {
          id: "no-margin",
          scheduledDeparture: T("08:00"),
          marginMinutes: 0,
          parkAndWalkMinutes: 3,
          now: T("07:00"),
          expect: T("07:57"),
        },
        {
          id: "the-question-after-a-trip",
          scheduledDeparture: T("08:00"),
          marginMinutes: 5,
          parkAndWalkMinutes: 3,
          now: null,
          expect: T("07:52"),
        },
      ],
    },
    usuals: {
      description:
        "Profiles of usual levels in the service, accepted (with the holidays that apply first, `notOn`, as a prefix) or refused with a reason.",
      cases: USUALS,
    },
    nothing: {
      description:
        "parkingText is null: a terminal with no lot or garage in the document, or a garage from a copy or a source too old to send a car to.",
      cases: [
        { id: "no-lot", doc: doc(), terminal: "far-dock", at: T("07:40"), now: NOW, fetchedAt: NOW },
        { id: "no-garage", doc: withGarage(), terminal: "far-dock", at: T("07:40"), now: NOW, fetchedAt: NOW },
        {
          id: "garage-checked-91-days-ago",
          doc: withGarage(),
          terminal: "g-dock",
          at: day("2027-03-02", "07:40"),
          now: day("2027-03-02", "07:00"),
          fetchedAt: day("2027-03-02", "07:00"),
        },
        {
          id: "garage-saved-over-14-days-ago",
          doc: withGarage(),
          terminal: "g-dock",
          at: day("2026-12-22", "07:40"),
          now: day("2026-12-22", "07:01"),
          fetchedAt: NOW,
        },
      ],
    },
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
