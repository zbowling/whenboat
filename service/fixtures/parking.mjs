// parking/cases.json: terminal parking records (docs/domain/parking.md).
//
// Hand-written, like everything build.mjs emits. The lots and every count are
// invented: `demo-lot` holds 100 spaces and is no real place. The clients run
// `text`, `textLangs` and `nothing`; the service runs the rest.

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
  const { note, kind = "rules", demo = false, nextChange = null, facts: f, ...rest } = over;
  return {
    id,
    ...(note ? { note } : {}),
    doc: doc(),
    terminal: "n-dock",
    at,
    now: NOW,
    fetchedAt: rest.now ?? NOW,
    ...rest,
    expect: { kind, demo, nextChange, row: expect, ...(f ? { facts: f } : {}) },
  };
};
const day = (date, hm) => `${date}T${hm}:00-08:00`;
const livePlus = (id, now, expect, over = {}) =>
  text(id, T("08:30"), expect, { doc: liveDoc([reading()]), now, kind: "live", demo: true, ...over });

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
];

export function parkingFixtures() {
  return {
    description:
      "Terminal parking records in the service (docs/domain/parking.md). Everything here is invented. `records`: one record is refused with a reason, or accepted with a quality. `corrections`: the ids left once `supersedes` applies, the same in any order of arrival. `live`: the readings served as live at `now` from a source that updates every `refreshSeconds`, by id, each with its `liveUntil`; `status` as in /parking. `sessions`: paid sessions rebuilt from transactions, what was left out, and how many are active at an instant.",
    synthetic: true,
    text: {
      description:
        "What a rider reads: parkingText(doc, terminal, { at, now, fetchedAt, clock, lang }), in 12 h and 24 h. `at`: when the rider reaches the lot. `fetchedAt`: when the device got `doc`. `row`: the line on the main screen (`detail` null: none). `facts`, where listed: the details' lines by heading. `demo`: an invented reading is shown. `nextChange`: when the words of a live count in the line or the details next change.",
      cases: TEXT,
    },
    textLangs: {
      description:
        "The same `text` case (`case`) in another language. `price`, `pay` and `full`, where listed: the lines under Price, How to pay and How full.",
      cases: TEXT_LANGS,
    },
    nothing: {
      description: "parkingText is null: a terminal with no lot in the document.",
      cases: [{ id: "no-lot", doc: doc(), terminal: "far-dock", at: T("07:40"), now: NOW, fetchedAt: NOW }],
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
