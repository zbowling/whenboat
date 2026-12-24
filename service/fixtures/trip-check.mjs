// After an On my way trip (docs/flows/trip-check.md), by hand. The lot is
// invented: paid Tuesday to Thursday, 6 AM to 4 PM, unknown on one holiday.

const TZ = "America/Los_Angeles";
const TUE = "2026-12-08";
const at = (hm, date = TUE) => `${date}T${hm}:00-08:00`;

const doc = {
  timeZone: TZ,
  lots: [
    {
      id: "demo-lot",
      terminal: "demo-dock",
      spaces: { cars: 100, ev: null, ada: null, motorcycles: null },
      rules: [
        {
          from: "2026-12-01",
          until: null,
          paid: [
            { days: [2, 3, 4], start: "06:00", end: "16:00", hourlyCents: 75, dailyCents: 300, mobileFeeCents: 35 },
          ],
          unknownOn: ["2026-12-24"],
        },
      ],
      source: { name: "Demo City", url: "https://example.com/parking", checked: "2026-12-01" },
    },
  ],
  live: { status: "off", synthetic: false, checkedAt: null, readings: [] },
};

const EN = { made: "Made it", missed: "Missed it" };
const PAY = "Remember to pay for parking";
const says = (when, title, body = null, answers = EN) => ({ at: when, title, body, ...answers });
/** A trip to the 7:30 ferry on `date`; `lot`: when a rider who drives gets to the lot. */
const trip = (id, note, over, expect) => {
  const {
    date = TUE,
    lot = null,
    terminal = "demo-dock",
    now = at("07:00", date),
    fetchedAt = now,
    clock = "h12",
    lang = "en",
    ...rest
  } = over;
  return {
    id,
    note,
    lang,
    clock,
    now,
    trip: {
      scheduled: at("07:30", date),
      departure: at("07:30", date),
      cancelled: false,
      stopped: null,
      timeZone: TZ,
      parking: lot && { terminal, at: at(lot, date), fetchedAt },
      ...rest,
    },
    expect,
  };
};
const ASK = "Did you make the 7:30 ferry?";
const asks = (date = TUE, body = null) => says(at("07:35", date), ASK, body);

const CASES = [
  trip("walks", "Nobody who walks, bikes or rides is told about parking, on a paid day too.", {}, asks()),
  trip("drives-on-a-paid-day", "Tuesday.", { lot: "07:22" }, asks(TUE, PAY)),
  trip("before-paid-hours", "The car is still there when they begin.", { lot: "05:40" }, asks(TUE, PAY)),
  trip("last-paid-minute", "", { lot: "15:59" }, asks(TUE, PAY)),
  trip("paid-hours-over", "The end isn't included.", { lot: "16:00" }, asks()),
  trip("free-monday", "", { date: "2026-12-07", lot: "07:22" }, asks("2026-12-07")),
  trip("free-friday", "", { date: "2026-12-11", lot: "07:22" }, asks("2026-12-11")),
  trip("free-saturday", "", { date: "2026-12-12", lot: "07:22" }, asks("2026-12-12")),
  trip(
    "price-unknown",
    "A Thursday the source says nothing about: no reminder on a guess.",
    { date: "2026-12-24", lot: "07:22" },
    asks("2026-12-24"),
  ),
  trip(
    "copy-too-old",
    "Saved 15 days ago, so the price isn't known.",
    { date: "2026-12-16", lot: "07:22", fetchedAt: at("07:00", "2026-12-01") },
    asks("2026-12-16"),
  ),
  trip("no-lot-listed", "", { lot: "07:22", terminal: "far-dock" }, asks()),
  trip("at-the-terminal", "Arriving stops location, not the question.", { stopped: "arrived" }, asks()),
  trip("after-the-cap", "", { stopped: "cap" }, asks()),
  trip(
    "leaves-early",
    "The trip plans for 7:28. The boat keeps its timetable name.",
    { departure: at("07:28") },
    says(at("07:33"), ASK),
  ),
  trip("cancelled", "", { cancelled: true, lot: "07:22" }, null),
  trip("cannot-make-the-last-boat", "The trip already said so.", { stopped: "lastBoat", lot: "07:22" }, null),
  trip(
    "evening-h12",
    "",
    { scheduled: at("17:20"), departure: at("17:20") },
    says(at("17:25"), "Did you make the 5:20 ferry?"),
  ),
  trip(
    "evening-h24",
    "",
    { scheduled: at("17:20"), departure: at("17:20"), clock: "h24" },
    says(at("17:25"), "Did you make the 17:20 ferry?"),
  ),
  trip(
    "es",
    "",
    { lot: "07:22", lang: "es" },
    says(at("07:35"), "¿Alcanzaste el ferry de las 7:30?", "Recuerda pagar el estacionamiento", {
      made: "Lo alcancé",
      missed: "Lo perdí",
    }),
  ),
  trip(
    "tl",
    "",
    { lot: "07:22", lang: "tl" },
    says(at("07:35"), "Umabot ka ba sa 7:30 na ferry?", "Huwag kalimutang magbayad ng paradahan", {
      made: "Umabot ako",
      missed: "Hindi umabot",
    }),
  ),
  trip(
    "vi",
    "",
    { lot: "07:22", lang: "vi" },
    says(at("07:35"), "Bạn có kịp chuyến phà 7:30 không?", "Nhớ trả tiền đỗ xe", {
      made: "Tôi đã kịp",
      missed: "Tôi bị lỡ",
    }),
  ),
  trip(
    "zh-Hans",
    "",
    { lot: "07:22", lang: "zh-Hans" },
    says(at("07:35"), "你赶上7:30 的渡轮了吗？", "记得付停车费", { made: "赶上了", missed: "没赶上" }),
  ),
  trip(
    "zh-Hant",
    "",
    { lot: "07:22", lang: "zh-Hant" },
    says(at("07:35"), "你趕上7:30 的渡輪了嗎？", "記得付停車費", { made: "趕上了", missed: "沒趕上" }),
  ),
];

export function tripCheckFixtures() {
  return {
    description:
      "The notification after a trip started with On my way: tripCheck(trip, { now, clock, lang }). `scheduled` names the boat, `departure` is the one the trip plans for, `stopped` is why it stopped reading location. `parking` is null unless the rider drives; else its `at` is when they reach the lot and `fetchedAt` when the device got `doc`. `expect` null: no notification. `body` null: the question alone.",
    synthetic: true,
    doc,
    cases: CASES,
  };
}
