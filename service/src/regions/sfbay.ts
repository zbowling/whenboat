import { ANGEL_ISLAND_FERRY_PAGE, ANGEL_ISLAND_TIBURON_FERRY } from "./transcribed/angel-island-tiburon-ferry.ts";
import { TREASURE_ISLAND_FERRY, TREASURE_ISLAND_FERRY_PAGE } from "./transcribed/treasure-island-ferry.ts";
import type { EnableSignOff, RegionConfig } from "./types.ts";

// The sign-off for Golden Gate Ferry in staging and production. It was typed
// by an agent session on 2026-12-07 (`recordedBy: "agent"`), from the owner's
// decision of 2026-12-06 as passed to it. `note` holds that decision and what
// is built; `unconfirmed` holds everything the entry assumes that the owner
// has not said in their own words. The owner empties or rewords that list
// before publishing the source (`import --add-sources`, which prints it).
const GOLDEN_GATE_SIGN_OFF: EnableSignOff = {
  date: "2026-12-06",
  by: "owner",
  recordedBy: "agent",
  note:
    'Owner decision 2026-12-06: go, no permission needed; a set schedule; attribution "Timetable data from Golden Gate Ferry."; ' +
    "no logos; never 511 data. Built (docs/data-pipeline.md, Before production): 1 the clients, 2026-12-06; " +
    "2 a feed that starts tomorrow and 3 one source failing, 2026-12-07.",
  unconfirmed: [
    "Before production 1: TestFlight betas 1 and 2 misread a two-operator timetable (no /v2). No wrong sailing time, but from " +
      'Golden Gate\'s last date its pairs read "No boats today" instead of "Timetable expired", and with the location estimate ' +
      "on, Leave here by for a Golden Gate boat can be late. Accept this, or ship a beta 3 and expire beta 2 first.",
    "A newer Golden Gate feed, or a checked standingSchedule.through, is published before 2027-01-11.",
    "Before production 4: /health is degraded from a week before a standing schedule's through date; no alert is wired to it.",
    "Before production 5: no reader of the union besides the clients in 1 is known.",
    'The standing-schedule rule and the footnote words "usual schedule" are proposed and built, not confirmed.',
  ],
};

// The sign-off for the two transcribed operators in staging and production,
// typed by an agent session on 2026-12-08 (`recordedBy: "agent"`) from the
// owner's request, passed to it, to add both operators everywhere the others
// are. `unconfirmed` lists what the transcription assumes that the operator's
// page doesn't say. The turn-on is one commit, which can be reverted alone
// (docs/data-pipeline.md "Transcribed timetables").
const TRANSCRIBED_SIGN_OFF = (operator: string, extra: string[]): EnableSignOff => ({
  date: "2026-12-08",
  by: "owner",
  recordedBy: "agent",
  note:
    `Owner request 2026-12-08 (through the session that started this work): add ${operator} everywhere the existing ` +
    "operators show. Transcribed by hand from the operator's page, never 511; attribution, no logos. Clients: the " +
    "several-operator rules built 2026-12-06 apply unchanged.",
  unconfirmed: [
    ...extra,
    "Nothing watches the operator's page: someone edits the transcription before its through date.",
  ],
});

const AI_OPEN = [
  "The crossing time (15 min, a placeholder; the page prints none).",
  "The 3 pm Tiburon departure is left out as campers only.",
  'The terminal name "Tiburon, 21 Main Street" beside Golden Gate Ferry\'s "Tiburon".',
];
const TI_OPEN = [
  "The holidays (Christmas Day closed, New Year's Day on the weekend table) follow 2025 alerts seen only as search snippets.",
];

// SF Bay Ferry (WETA). Facts verified against the operator feed on 2026-12-05
// unless marked UNVERIFIED. Terminal names are WhenBoat's curated display names.
export const sfbay: RegionConfig = {
  id: "sfbay",
  name: "San Francisco Bay",
  timeZone: "America/Los_Angeles",
  realtime: {
    pollSeconds: 180,
    serviceHours: { start: 5 * 60, end: 24 * 60 + 30 },
  },
  sources: [
    {
      id: "sfbayferry",
      versionPrefix: "sb",
      name: "San Francisco Bay Ferry",
      url: "https://sanfranciscobayferry.com",
      attribution: "Timetable data from San Francisco Bay Ferry.",
      // Not published while `verified` is false: the manifest says `license: null` (api/app.ts).
      license: { name: "ODC-By-1.0", url: "https://opendatacommons.org/licenses/by/1-0/", verified: false },
      feed: { url: "https://gtfs.sanfranciscobayferry.com/gtfs.zip", maxBytes: 5 * 1024 * 1024 },
      // UNVERIFIED: Transitland reports 511 operator id "SB" for SF Bay Ferry.
      realtime: { provider: "511", operatorId: "SB", verified: false },
      terminals: {
        "7201": { slug: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" },
        "7205": {
          slug: "south-san-francisco",
          name: "South San Francisco Ferry Terminal",
          shortName: "South San Francisco",
        },
        "7206": { slug: "harbor-bay", name: "Harbor Bay Ferry Terminal", shortName: "Harbor Bay" },
        "7207": {
          slug: "alameda-seaplane",
          name: "Alameda Seaplane Lagoon Ferry Terminal",
          shortName: "Alameda Seaplane",
        },
        "7208": {
          slug: "main-street-alameda",
          name: "Main Street Alameda Ferry Terminal",
          shortName: "Main Street Alameda",
        },
        "7209": { slug: "oakland", name: "Oakland Ferry Terminal", shortName: "Oakland" },
        "7210": { slug: "pier-41", name: "Pier 41 Ferry Terminal", shortName: "Pier 41" },
        "7211": { slug: "richmond", name: "Richmond Ferry Terminal", shortName: "Richmond" },
        "7212": { slug: "vallejo", name: "Vallejo Ferry Terminal", shortName: "Vallejo" },
        "7213": { slug: "mare-island", name: "Mare Island Ferry Terminal", shortName: "Mare Island" },
        "7214": { slug: "pier-48", name: "Pier 48 Ferry Landing", shortName: "Pier 48" },
        "7215": {
          slug: "jack-london-water-shuttle",
          name: "Jack London Square Water Shuttle Dock",
          shortName: "Jack London Water Shuttle",
        },
        "7216": { slug: "alameda-bohol-circle", name: "Alameda Bohol Circle Dock", shortName: "Alameda Bohol Circle" },
      },
      // Pinned exactly by fixtures/stay-aboard/cases.json `config`. Add a junction
      // only with a published table that shows the run as one boat.
      stayAboard: {
        maxLayoverMinutes: 15,
        junctions: [
          {
            routeId: "11114",
            terminal: "main-street-alameda",
            checked: "2026-12-06",
            evidence:
              "sfbayferry.com Oakland & Alameda weekend eastbound table: SF 9:20 → Main Street Alameda 9:40 → Oakland 9:55 is one boat",
          },
        ],
      },
    },
    // Golden Gate Ferry (Golden Gate Bridge, Highway and Transportation
    // District). Owner decision 2026-12-06: go. Its timetables are public, and
    // the name is used only to say whose times these are. Data comes from the
    // District's own feed, never 511. No logos. Facts below were read from that
    // feed (sha256 3bf02b79…, fetched 2026-12-06) and the printed 2026 ferry
    // card (goldengate.org/assets/1/6/2026_ferry_card_final.pdf, "Effective
    // April 13, 2026", read 2026-12-06) unless marked UNVERIFIED.
    {
      id: "goldengateferry",
      versionPrefix: "gg",
      // SF Bay Ferry keeps "" above, so none of its ids change.
      idPrefix: "gg:",
      name: "Golden Gate Ferry",
      url: "https://www.goldengate.org/ferry/",
      attribution: "Timetable data from Golden Gate Ferry.",
      // None published (goldengate.org checked 2026-12-06).
      license: null,
      feed: { url: "https://realtime.goldengate.org/gtfsstatic/GTFSTransitData.zip", maxBytes: 5 * 1024 * 1024 },
      // The ZIP is the District's whole network; only ferries (route_type 4) are imported.
      routeTypes: [4],
      // 511 is never a source for Golden Gate.
      realtime: null,
      // On in the config everywhere since 2026-12-07; published to a bucket
      // only by a run with --add-sources. Each deployment other than local
      // development needs its name here AND a sign-off entry saying what was
      // checked ("Before production" in docs/data-pipeline.md);
      // test/unit/operators.test.ts fails on one without the other. To turn
      // Golden Gate off again, revert the commit that added these lines.
      enabledIn: ["development", "staging", "production"],
      enabledSignOff: { staging: GOLDEN_GATE_SIGN_OFF, production: GOLDEN_GATE_SIGN_OFF },
      terminals: {
        // Shared with SF Bay Ferry's 7201: one terminal, both operators' gates
        // (Golden Gate boards at Gates B and C, stops 43008 and 43000).
        SFFT: { slug: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" },
        LFT: { slug: "larkspur", name: "Larkspur Ferry Terminal", shortName: "Larkspur" },
        SFT: { slug: "sausalito", name: "Sausalito Ferry Landing", shortName: "Sausalito" },
        TFT: { slug: "tiburon", name: "Tiburon Ferry Landing", shortName: "Tiburon" },
        AIFT: { slug: "angel-island", name: "Angel Island Ferry Landing", shortName: "Angel Island" },
      },
      // The feed's pickup and drop-off flags allow these rides on the
      // multi-stop (TRIA) trips; the operator's own stop names say otherwise.
      restrictedPairs: [
        {
          from: "tiburon",
          to: "angel-island",
          checked: "2026-12-06",
          evidence: 'stops.txt 43007 stop_name "Tiburon-No Service to Angel Island"',
        },
        {
          from: "angel-island",
          to: "tiburon",
          checked: "2026-12-06",
          evidence: 'stops.txt 43002 stop_name "Angel Island-No Service to Tiburon"',
        },
        // Unconfirmed as sold (plan owner question 6): the card's tables are all
        // to or from San Francisco and list no ride between two Marin terminals.
        {
          from: "angel-island",
          to: "sausalito",
          checked: "2026-12-06",
          evidence: "2026 ferry card: no Angel Island to Sausalito table; UNVERIFIED whether it is sold",
        },
        {
          from: "sausalito",
          to: "tiburon",
          checked: "2026-12-06",
          evidence: "2026 ferry card: no Sausalito to Tiburon table; UNVERIFIED whether it is sold",
        },
        {
          from: "tiburon",
          to: "larkspur",
          checked: "2026-12-06",
          evidence: "2026 ferry card: no Tiburon to Larkspur table; UNVERIFIED whether it is sold",
        },
      ],
      // A set schedule: when the feed's calendar ends and no newer feed is out,
      // its last weekly pattern is carried forward, marked as such in the data.
      // `through` stops the day before the schedule change the District has
      // announced for Monday 2027-01-11 (two departures move earlier; notice
      // read 2026-12-06 by the research for docs/design, UNVERIFIED here).
      // Extend it, and the holidays, only after checking the then-current card.
      standingSchedule: {
        through: "2027-01-10",
        checked: "2026-12-06",
        evidence:
          'Printed 2026 ferry card, "HOLIDAY SERVICE" and "NO SERVICE" lists (goldengate.org/assets/1/6/2026_ferry_card_final.pdf)',
        holidays: [
          { date: "2026-12-25", name: "Christmas Day", runs: "none" },
          { date: "2027-01-01", name: "New Year's Day", runs: "none" },
        ],
      },
      coverageCaps: [],
      // No stayAboard: the multi-stop runs are single trips in this feed.
    },
    // Angel Island Tiburon Ferry (Tiburon, 21 Main Street ↔ Angel Island).
    // Added 2026-12-08. The operator publishes no GTFS, so its timetable is
    // transcribed from its schedule page (regions/transcribed/, docs/data-pipeline.md
    // "Transcribed timetables"). Never 511. Turned on for staging and
    // production in a commit of its own, with the sign-off above.
    {
      id: "angelislandferry",
      versionPrefix: "ai",
      idPrefix: "ai:",
      name: "Angel Island Tiburon Ferry",
      url: "https://angelislandferry.com",
      attribution: "Timetable data from Angel Island Tiburon Ferry.",
      license: null,
      feed: { url: ANGEL_ISLAND_FERRY_PAGE, maxBytes: 64 * 1024, transcription: ANGEL_ISLAND_TIBURON_FERRY },
      realtime: null,
      enabledIn: ["development", "staging", "production"],
      enabledSignOff: {
        staging: TRANSCRIBED_SIGN_OFF("Angel Island Tiburon Ferry", AI_OPEN),
        production: TRANSCRIBED_SIGN_OFF("Angel Island Tiburon Ferry", AI_OPEN),
      },
      terminals: {
        // Its own pier at 21 Main Street, about 25 m from Golden Gate Ferry's
        // "Tiburon Ferry Landing" but a separate dock and a separate ride: one
        // terminal for both would make Tiburon ↔ Angel Island a pair two
        // operators serve, with Golden Gate's unsold loop boat on it and its
        // coverage cut to the shorter of the two timetables.
        tiburon: { slug: "tiburon-21-main", name: "Tiburon, 21 Main Street", shortName: "Tiburon, 21 Main St" },
        // The same landing in Ayala Cove as Golden Gate Ferry's: one terminal.
        "angel-island": { slug: "angel-island", name: "Angel Island Ferry Landing", shortName: "Angel Island" },
      },
    },
    // Treasure Island Ferry (San Francisco Ferry Building, Gate B ↔ Treasure
    // Island). Added 2026-12-08, transcribed from https://www.tisf.com/ferry as
    // above. Never 511. Turned on in the same commit as the Angel Island ferry.
    {
      id: "treasureislandferry",
      versionPrefix: "ti",
      idPrefix: "ti:",
      name: "Treasure Island Ferry",
      url: "https://www.tisf.com/ferry",
      attribution: "Timetable data from Treasure Island Ferry.",
      license: null,
      feed: { url: TREASURE_ISLAND_FERRY_PAGE, maxBytes: 64 * 1024, transcription: TREASURE_ISLAND_FERRY },
      realtime: null,
      enabledIn: ["development", "staging", "production"],
      enabledSignOff: {
        staging: TRANSCRIBED_SIGN_OFF("Treasure Island Ferry", TI_OPEN),
        production: TRANSCRIBED_SIGN_OFF("Treasure Island Ferry", TI_OPEN),
      },
      terminals: {
        // Gate B of the one Ferry Building terminal, shared with both operators above.
        sf: { slug: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" },
        ti: { slug: "treasure-island", name: "Treasure Island Ferry Landing", shortName: "Treasure Island" },
      },
    },
  ],
  replacements: {},
  // Travel-time table destinations (docs/domain/travel-time.md "Access points").
  // Gates are the operator's GTFS stops (the stop itself where a terminal has
  // no parent station; San Francisco's gate entrances below), from gtfs.zip sha256
  // 43f105a8…, stops.txt dated 2026-10-28. Drive points are where the local
  // GraphHopper `car` profile snaps that stop onto OpenStreetMap (Geofabrik
  // norcal, data date 2026-12-05). No point comes from commercial imagery. Every
  // minute is an UNVERIFIED placeholder from the spec's table until the owner
  // sets it (owner decision 5). pier-41 and pier-48 have no entry until
  // something serves them.
  //
  // Golden Gate Ferry's terminals (the last five entries) come the same way
  // from the District's GTFSTransitData.zip (sha256 3bf02b79…, stops.txt dated
  // 2026-09-04, fetched 2026-12-06), marked `feed: "goldengateferry"`, and from
  // the same OpenStreetMap graph. Never 511. Their minutes are placeholders by
  // analogy with the spec's table, UNVERIFIED and owner-pending like the rest.
  //
  // Bike (docs/domain/travel-time.md "Bike", B1): the bike comes aboard, and
  // no entry names bike points yet, so bikes route to the walk gates. Every
  // `bikeBoardingMinutes` is 1, PROVISIONAL: the Ferry Building's gates and
  // Larkspur's long pier may need 2 once the owner times a boarding (B1a).
  access: {
    "sf-ferry-building": {
      // Riders board at the gates' platform stops (72011, 72013, 72012), but
      // those sit on gangways OSM tags private, so `foot` can't route to them
      // (it snaps them 31–57 m away). The walk routes to the feed's entrance
      // nodes for the same gates (location_type 2, public side, snap ≤ 2 m),
      // and `board` adds the 64–69 m entrance-to-platform walk (measured with
      // foot_lo over the gangway) to each gate's hi, never to lo or the reach.
      walk: [
        {
          e6: [37794760, -122392200],
          name: "Gate E",
          source: "gtfs",
          ref: "entrance gatee (parent 7201)",
          board: { e6: [37795106, -122391612], source: "gtfs", ref: "platform stop 72011 (Gate E)" },
        },
        {
          e6: [37794380, -122391860],
          name: "Gate F",
          source: "gtfs",
          ref: "entrance gatef (parent 7201)",
          board: { e6: [37794760, -122391250], source: "gtfs", ref: "platform stop 72013 (Gate F)" },
        },
        {
          e6: [37794020, -122391540],
          name: "Gate G",
          source: "gtfs",
          ref: "entrance gateg (parent 7201)",
          board: { e6: [37794390, -122390930], source: "gtfs", ref: "platform stop 72012 (Gate G)" },
        },
      ],
      drive: { e6: [37794535, -122392109], source: "osm", ref: "car snap of GTFS parent station 7201 (26 m)" },
      dropOffMinutes: 2,
      parkAndWalkMinutes: 15,
      // UNVERIFIED: owner to time the signal-dense Embarcadero approach.
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    oakland: {
      walk: [{ e6: [37795090, -122279760], source: "gtfs", ref: "stop 7209" }],
      drive: { e6: [37795631, -122279426], source: "osm", ref: "car snap of GTFS stop 7209 onto Water Street (67 m)" },
      dropOffMinutes: 2,
      parkAndWalkMinutes: 10,
      approachDelayMinutes: 0,
      // UNVERIFIED: owner to check how long trains on Embarcadero West block the crossings (spec's format example: 2).
      crossingDelayMinutes: 2,
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    "jack-london-water-shuttle": {
      walk: [{ e6: [37794170, -122277730], source: "gtfs", ref: "stop 7215" }],
      drive: { e6: [37794795, -122277327], source: "osm", ref: "car snap of GTFS stop 7215 onto Water Street (78 m)" },
      dropOffMinutes: 2,
      parkAndWalkMinutes: 10,
      approachDelayMinutes: 0,
      // UNVERIFIED: the same Embarcadero West tracks as oakland; owner to check.
      crossingDelayMinutes: 2,
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    vallejo: {
      walk: [{ e6: [38100120, -122262630], source: "gtfs", ref: "stop 7212" }],
      drive: {
        e6: [38100252, -122262359],
        source: "osm",
        ref: "car snap of GTFS stop 7212 onto Mare Island Way (28 m)",
      },
      dropOffMinutes: 2,
      parkAndWalkMinutes: 10,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    "harbor-bay": {
      walk: [{ e6: [37736600, -122256920], source: "gtfs", ref: "stop 7206" }],
      drive: { e6: [37736716, -122256758], source: "osm", ref: "car snap of GTFS stop 7206 (19 m, unnamed way)" },
      dropOffMinutes: 1,
      parkAndWalkMinutes: 8,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    "main-street-alameda": {
      walk: [{ e6: [37790760, -122293980], source: "gtfs", ref: "stop 7208" }],
      drive: { e6: [37790558, -122293983], source: "osm", ref: "car snap of GTFS stop 7208 (23 m, unnamed way)" },
      dropOffMinutes: 1,
      parkAndWalkMinutes: 6,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    "alameda-seaplane": {
      walk: [{ e6: [37777170, -122298320], source: "gtfs", ref: "stop 7207" }],
      drive: { e6: [37777165, -122298224], source: "osm", ref: "car snap of GTFS stop 7207 onto Ferry Point (9 m)" },
      dropOffMinutes: 1,
      // PROVISIONAL (owner decision 2026-12-07, travel-time.md "Driver defaults"): was 6. One real
      // weekday-morning drive said the plan was far too late: finding a space, the walk from the lot.
      parkAndWalkMinutes: 12,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      // PROVISIONAL (the same decision): the boarding line on weekday commute-hour boats.
      line: [{ minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30" }],
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    "alameda-bohol-circle": {
      walk: [{ e6: [37791950, -122278450], source: "gtfs", ref: "stop 7216" }],
      drive: { e6: [37791312, -122278672], source: "osm", ref: "car snap of GTFS stop 7216, Alameda side (74 m)" },
      dropOffMinutes: 1,
      parkAndWalkMinutes: 6,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    richmond: {
      walk: [{ e6: [37909510, -122359250], source: "gtfs", ref: "stop 7211" }],
      drive: {
        e6: [37909644, -122359253],
        source: "osm",
        ref: "car snap of GTFS stop 7211 onto Harbour Way South (15 m)",
      },
      dropOffMinutes: 1,
      parkAndWalkMinutes: 6,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    "south-san-francisco": {
      walk: [{ e6: [37662676, -122377245], source: "gtfs", ref: "stop 7205" }],
      drive: { e6: [37662458, -122377282], source: "osm", ref: "car snap of GTFS stop 7205 (25 m, unnamed way)" },
      dropOffMinutes: 1,
      parkAndWalkMinutes: 5,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    "mare-island": {
      walk: [{ e6: [38101270, -122269490], source: "gtfs", ref: "stop 7213" }],
      drive: { e6: [38100973, -122269549], source: "osm", ref: "car snap of GTFS stop 7213, Mare Island side (33 m)" },
      dropOffMinutes: 1,
      parkAndWalkMinutes: 4,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-06",
    },
    // Golden Gate Ferry's gates at the Ferry Building: Gates B and C, north of
    // the building, 116–345 m in a straight line from San Francisco Bay
    // Ferry's E, F and G above. A second entry (`slug@source`,
    // `operatorAccessKey`) so each operator's riders get the walk to their
    // own gates and neither band is widened by the other's. The feed has no
    // entrance nodes, so the walk routes to the platform stops themselves and
    // the precompute adds what `foot` can't walk (Gate C's snap is 17 m off,
    // 110 m by the private gangway) to `hi`. No estimate reads this key yet
    // (docs/domain/leave-time.md "Several operators", rule 9); where-you-are
    // folds it into the slug's gates (docs/domain/commute-model.md).
    "sf-ferry-building@goldengateferry": {
      walk: [
        {
          e6: [37796533, -122393763],
          name: "Gate B",
          source: "gtfs",
          feed: "goldengateferry",
          ref: "stop 43008 (San Francisco-Gate B, parent SFFT)",
        },
        {
          e6: [37795921, -122392427],
          name: "Gate C",
          source: "gtfs",
          feed: "goldengateferry",
          ref: "stop 43000 (San Francisco-Gate C, parent SFFT)",
        },
      ],
      drive: {
        e6: [37796032, -122394642],
        source: "osm",
        ref: "car snap of GTFS parent station SFFT onto The Embarcadero (95 m)",
      },
      // The same placeholders as San Francisco Bay Ferry's side of the building.
      dropOffMinutes: 2,
      parkAndWalkMinutes: 15,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-07",
    },
    larkspur: {
      // The stop sits on the terminal's pier, which OSM tags private past the
      // fare gates: `foot` snaps it 32 m away, over the 25 m limit. So the walk
      // routes to that snap, and `board` adds the 40 m on to the stop to hi.
      walk: [
        {
          e6: [37944804, -122508702],
          source: "osm",
          ref: "foot snap of GTFS stop 43004 (32 m, public side of the terminal)",
          board: { e6: [37944712, -122508355], source: "gtfs", feed: "goldengateferry", ref: "stop 43004 (Larkspur)" },
        },
      ],
      drive: { e6: [37944789, -122508912], source: "osm", ref: "car snap of GTFS stop 43004 (50 m, unnamed way)" },
      dropOffMinutes: 2,
      // UNVERIFIED: a large car park; owner to time the walk from its far end.
      parkAndWalkMinutes: 10,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-07",
    },
    sausalito: {
      // As Larkspur: the stop is out on the landing's pier (customers only in
      // OSM), 70 m from where `foot` snaps it; `board` adds the 75 m to hi.
      walk: [
        {
          e6: [37856370, -122478298],
          source: "osm",
          ref: "foot snap of GTFS stop 43003 (70 m, shore end of the landing)",
          board: { e6: [37856166, -122477546], source: "gtfs", feed: "goldengateferry", ref: "stop 43003 (Sausalito)" },
        },
      ],
      drive: { e6: [37856523, -122478462], source: "osm", ref: "car snap of GTFS stop 43003 (90 m, unnamed way)" },
      dropOffMinutes: 1,
      parkAndWalkMinutes: 8,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-07",
    },
    tiburon: {
      walk: [
        {
          e6: [37872732, -122455917],
          source: "gtfs",
          feed: "goldengateferry",
          ref: "stop 43007 (Tiburon)",
        },
      ],
      drive: { e6: [37873297, -122456225], source: "osm", ref: "car snap of GTFS stop 43007 (68 m)" },
      dropOffMinutes: 1,
      parkAndWalkMinutes: 6,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-07",
    },
    // Walk-only. No road reaches Angel Island and riders can't bring a car:
    // `car` snaps the stop 1.2 km away, on the Tiburon shore, so there is no
    // drive point to route to. The walk covers the whole island (it is under
    // 3 km across, inside the ±4 km grid), where the rider's typed minutes for
    // another terminal mean least and the last boat matters most. The drive
    // layer is "no estimate" in every cell, so Drive there reads as it does at
    // a terminal with no table. The graph has no elevation: the island's
    // trails climb to 240 m, and hi assumes 4 km/h on the flat (UNVERIFIED).
    // Bike: none. Neither bike profile can snap anywhere on the island in the
    // local graph (both snap the dock 1.2 km away, on the Tiburon shore; why,
    // the island's OSM bike tags or a bike network under GraphHopper's
    // 200-edge minimum, is UNVERIFIED), so its bike layer is "no estimate" in
    // every cell and Bike there reads as it does at a terminal with no table.
    "angel-island": {
      walk: [
        {
          e6: [37868518, -122434917],
          source: "gtfs",
          feed: "goldengateferry",
          ref: "stop 43002 (Angel Island, Ayala Cove)",
        },
      ],
      drive: null,
      dropOffMinutes: 0,
      parkAndWalkMinutes: 0,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bike: [],
      bikeBoardingMinutes: 1,
      checked: "2026-12-07",
    },
    // The two transcribed operators' terminals (added 2026-12-08). Points are
    // OpenStreetMap's (norcal extract, data date 2026-12-05, the same graph) and
    // Golden Gate Ferry's GTFS; neither operator publishes stop coordinates, and
    // none comes from commercial imagery or 511.
    // Every minute is an UNVERIFIED placeholder by analogy, owner-pending like
    // the rest.
    //
    // Treasure Island Ferry boards at the Ferry Building's Gate B, which is
    // also Golden Gate Ferry's: the same gate point, as a third entry keyed
    // `slug@source`. No estimate reads it yet (rule 9), so San Francisco →
    // Treasure Island reads `no estimate from here` near departure, as San
    // Francisco → Larkspur does.
    "sf-ferry-building@treasureislandferry": {
      walk: [
        {
          e6: [37796533, -122393763],
          name: "Gate B",
          source: "gtfs",
          feed: "goldengateferry",
          ref: 'stop 43008 (San Francisco-Gate B, parent SFFT); tisf.com/ferry: "San Francisco Ferry Building at Gate B"',
        },
      ],
      drive: {
        e6: [37796032, -122394642],
        source: "osm",
        ref: "car snap of GTFS parent station SFFT onto The Embarcadero (95 m), as Golden Gate Ferry's entry",
      },
      dropOffMinutes: 2,
      parkAndWalkMinutes: 15,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-08",
    },
    // The island's landing. A drive to it from San Francisco or Oakland crosses
    // the Bay Bridge and is 254 (no estimate in v1); a drive on the island
    // isn't. Walking or biking over the bridge's west span isn't possible, so
    // only the island and Yerba Buena have walk and bike data.
    "treasure-island": {
      walk: [
        {
          e6: [37816160, -122373201],
          source: "osm",
          ref: "OSM node 9335172179 (Treasure Island Ferry Terminal; foot snap 0 m)",
        },
      ],
      drive: {
        e6: [37816747, -122371910],
        source: "osm",
        ref: "car snap of OSM node 9335172179 onto Treasure Island Road (131 m)",
      },
      dropOffMinutes: 1,
      // UNVERIFIED: the landing's car park; owner to time it.
      parkAndWalkMinutes: 5,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-08",
    },
    // Angel Island Tiburon Ferry's own pier at 21 Main Street, about 25 m from
    // Golden Gate Ferry's. OSM tags the pier access=permit, so `foot` snaps
    // the stop 40 m away, on the public end of Main Street, over the 25 m limit:
    // the walk routes to that snap and `board` adds the walk on to the stop to
    // hi, as at Larkspur.
    "tiburon-21-main": {
      walk: [
        {
          e6: [37872734, -122455883],
          source: "osm",
          ref: "foot snap of OSM node 1396367828 (40 m, the public end of Main Street)",
          board: {
            e6: [37872518, -122455520],
            source: "osm",
            ref: "OSM node 1396367828 (Tiburon Ferry Terminal, network AITF)",
          },
        },
      ],
      drive: {
        e6: [37873174, -122455074],
        source: "osm",
        ref: "car snap of OSM node 1396367828 (83 m)",
      },
      dropOffMinutes: 1,
      // UNVERIFIED: the operator sends riders to public lots and street parking (its parking page); owner to time it.
      parkAndWalkMinutes: 6,
      approachDelayMinutes: 0,
      crossingDelayMinutes: 0,
      bikeBoardingMinutes: 1,
      checked: "2026-12-08",
    },
    // Angel Island: the same landing in Ayala Cove as Golden Gate Ferry's
    // (`angel-island` above), so no second entry. Angel Island → Tiburon, 21
    // Main St gets no estimate (rule 9: the entry is the terminal's first
    // operator's), the same gap as San Francisco → Larkspur.
  },
  // One box per toll bridge, read from the OSM bridge=* ways a local `car`
  // route across it follows (both directions): along the span, the middle 70%
  // of the over-water stretch; across it, the stretch's full width plus 30 m.
  // `/spt` gives only tower nodes, so a tree edge over a bridge is a straight
  // chord; any chord from one side of a box to the other stays inside the
  // stretch's convex hull and so crosses the box. A drive path whose edge
  // touches a box makes the cell "no estimate" in v1 (owner decision 7). The
  // Bay Bridge west span is cut at the SF shoreline (-122.3875) so the I-80
  // viaduct over SoMa stays out.
  bridges: [
    {
      name: "San Francisco–Oakland Bay Bridge (west span)",
      box: [
        [37791994, -122387841],
        [37805877, -122366159],
      ],
      source: "osm",
      ref: "I-80 bridge ways, SF anchorage to Yerba Buena Island",
    },
    {
      name: "San Francisco–Oakland Bay Bridge (east span)",
      box: [
        [37810901, -122359961],
        [37822459, -122333590],
      ],
      source: "osm",
      ref: "I-80 bridge ways, Yerba Buena Island to Oakland",
    },
    {
      name: "Richmond–San Rafael Bridge",
      box: [
        [37932002, -122467068],
        [37942871, -122416359],
      ],
      source: "osm",
      ref: "I-580 bridge ways",
    },
    {
      name: "Carquinez Bridge",
      box: [
        [38054168, -122229776],
        [38063874, -122224376],
      ],
      source: "osm",
      ref: "I-80 bridge ways (both spans)",
    },
    {
      name: "Benicia–Martinez Bridge",
      box: [
        [38035382, -122129735],
        [38050277, -122116371],
      ],
      source: "osm",
      ref: "I-680 bridge ways (both spans)",
    },
    {
      name: "San Mateo–Hayward Bridge",
      box: [
        [37572631, -122251081],
        [37617139, -122173039],
      ],
      source: "osm",
      ref: "SR 92 bridge ways",
    },
    {
      name: "Dumbarton Bridge",
      box: [
        [37497666, -122126802],
        [37514402, -122111024],
      ],
      source: "osm",
      ref: "SR 84 bridge ways",
    },
    {
      name: "Golden Gate Bridge",
      box: [
        [37810998, -122479990],
        [37825465, -122476129],
      ],
      source: "osm",
      ref: "US 101 bridge ways",
    },
  ],
};
