# Travel time from where you are

> **Approved 2026-12-06: build as recommended.** The owner accepted every
> "(recommended)" choice under [Open owner decisions](#open-owner-decisions),
> including the v1 surfaces (iPhone, iPad and Android phones), Android
> precise location, publishing the table under ODbL 1.0 on
> whenboat.com, and "location only moves leave-by earlier".
> They also approved downloading the operator GTFS ZIP for stop coordinates.
> Tuning numbers stay UNVERIFIED until real data replaces them.
>
> **Built: fixtures, engines, the precompute, the table (shipped as a
> beta on 2026-12-06), and the location UI in the apps and on the web
> board, which read the beta table.** Revision 2, built in this order
> (build order steps 2–6, then step 7 below):
> - the `travel` fixtures (synthetic table, decode, lookups, labels, hold),
>   the `here` answer scenarios and the `reminders` additions, which the
>   TypeScript, Kotlin and Swift engines pass;
> - the region config (`access`, `bridges` in `service/src/regions/sfbay.ts`)
>   and the precompute, `npm run travel` (details and the full run in
>   [data-pipeline.md](../data-pipeline.md) "Travel-time table");
> - the table, version `tt-261205-b30d9b2a`, shipped with
>   `npm run travel -- ship --field-checks-open` to
>   `apple/WhenBoat/Resources/Travel/`, `android/app/src/main/assets/travel/`
>   and `web/public/data/` (whenboat.com `/data/` through `SHARED`), with
>   `/licenses#travel` and `THIRD_PARTY_NOTICES.md`.
>
> **Rebuilt 2026-12-07 with Golden Gate Ferry's terminals**, shipped the
> same way: version `tt-261205-2e3f0133`, 16 entries, 123,444 B deflated.
> It adds Larkspur, Sausalito, Tiburon, Angel Island (walk-only) and
> Golden Gate Ferry's Gates B and C at the Ferry Building (a second entry
> that no estimate reads yet); the 11 earlier terminals are byte-identical.
> See [Golden Gate Ferry's terminals](#golden-gate-ferrys-terminals).
>
> **2026-12-07, provisional:** the driver defaults were raised (Alameda
> Seaplane's parking 12, an 8-minute boarding-line allowance on its weekday
> commute-hour boats). The engines, the table format and all three
> platforms' wiring are built, and the table was **rebuilt and re-shipped
> the same day with both** (`ship --field-checks-open`): version
> `tt-261205-3fe2c72e`, the same 16 entries, 123,511 B deflated. Every
> routing cell is byte-identical to `tt-261205-2e3f0133`; only Seaplane's
> two numbers, the version and the sidecar moved. See
> [Driver defaults](#driver-defaults-owner-decision-2026-12-07-provisional).
>
> **2026-12-07, built: bike.** Bike is an estimated way of getting there,
> like walk and drive, from an optional bike layer in the same table. See
> [Bike](#bike): the decisions B1 to B6 are built as defaults and listed as
> owner questions (B1 to B15). Built: the fixtures, the three engines, the
> pipeline (`TRAVEL_VERSION` 6, the `bike` and `bike_lo` profiles in the
> fresh graph `graph-travel-v5`), the table (**`tt-261205-c541f28d`**, 174,462 B
> deflated, shipped with `ship --field-checks-open`), and `Getting there` and
> On my way on Apple, Android and the web board, in WhenBoat and
> Woodstock. After the review of the first bike table
> (`tt-261205-50579de0`, not released) a bike's band never says "at the
> terminal" or "arrived", a bike cell that holds both shores of the water
> is 254, and the upper bound is tuned down (hill factor 1.2, 75 s cell
> pad): [Review 2026-12-07](#review-2026-12-07-the-first-bike-table).
>
> It is a **beta**: every automated check passed (format, size, checksums,
> ferry, snaps, gate walks, graph consistency at every terminal and mode
> that has estimates), but the owner's ground truth (30 walks, 10 drives)
> and seven landmarks (five unplaced, two placeholder ranges) are still open. The
> sidecar's `fieldChecksOpen` names them, and CI accepts exactly that.
> Step 7 is built on that beta table: the Apple and Android providers and
> the `From where you are` Settings section in WhenBoat and Woodstock on
> iPhone, iPad and Android phones, and the web board's section
> (whenboat.app, owner decision 2026-12-06). Details and acceptance runs:
> [apple.md](../platforms/apple.md#from-where-you-are-location-iphone-and-ipad),
> [android.md](../platforms/android.md#from-where-you-are-location),
> [web.md](../platforms/web.md#from-where-you-are-location) and
> [testing.md](../testing.md). Every number marked UNVERIFIED is a
> placeholder until real data or an owner decision replaces it.

Revision 2 answers two reviews (invariants and accuracy). Every blocker and
major point is fixed below. Where a fix was changed or narrowed, a
**Review:** note in that section says why.

- Location only moves a leave-by **earlier** than the typed one. The old
  "first estimate may be later" exception is gone.
- A from-here basis applies only near departure (a 90 min horizon). The
  reminder sheet's default can only move an alert earlier
  (`sheetAccessMinutes`, pinned).
- "Can't make it" now:
  - uses a running bound counted from the fix time;
  - needs a confident fix;
  - gets 5 min of slack on the last boat;
  - names the mode.
- Fix age: a shorter `maxAge`, an age pad in the upper bound and a walking
  speed cutoff.
- The table:
  - `254` (no estimate) is now separate from `255` (no network);
  - edges are interpolated, and lower bounds come from their own profiles;
  - ferries are removed, and each terminal has a list of gates;
  - snaps are checked, and drives across toll bridges are excluded;
  - car routing uses turn costs;
  - validation is two-sided, with owner ground truth.
- Privacy:
  - the one stored, location-derived value (the minutes of an alert) is now
    stated;
  - the types are redacted, and state restoration is forbidden;
  - logs are checked.
- ODbL: the offer now reaches riders through `/licenses#travel`, and both
  websites serve a plain copy. The Mac app carries the file and says so.
- Spoken strings are added, and every scenario has exact strings.
- The real local GraphHopper build, on a local macOS arm64 machine, is recorded.

## Goal

- Answer "when do I leave **from here**?" using the phone's current
  position, with no network request and no map.
- Give two bounds for walking, biking or driving from here to the terminal
  (bike: [Bike](#bike), specced 2026-12-07):
  - the **upper bound** sets the leave-by (conservative);
  - a **running lower bound**, counted from the moment of the fix, is the
    only thing that can say a boat **can't be made**.
- Without a usable position, everything falls back to the rider's own
  minutes, exactly as today.
- Location **never makes a leave-by later than the typed one**, for any
  sailing, on any surface, including the reminder sheet's default. A
  closer position only ever means "your own minutes still apply".
- v1 is calm: no map, no address, no pin, no new panel line. The estimate
  **replaces** words that are already on screen. The one distance shown is
  the journey line's rounded straight line to FROM on the main screen
  (`You · 0.6 mi away`, owner decision 2026-12-07,
  [commute-model.md](commute-model.md#the-journey-line-owner-decision-2026-12-07)).

## What stays on the device

- **In memory only**, inside the app process:
  - the fix (position, accuracy, speed, time);
  - the previous band;
  - the current band;
  - the hold;
  - the straight-line distance from the fix to FROM on the main screen's
    journey line (`You · 0.6 mi away`, owner decision 2026-12-07,
    [commute-model.md](commute-model.md#the-journey-line-owner-decision-2026-12-07)),
    computed from the fix the leave time used and rounded for display.

  None of it is ever stored, backed up, restored, logged, sent, or put into
  a URL, share link, widget, notification, Live Activity or telemetry. How
  this is enforced: [In memory only](#in-memory-only-how-it-is-enforced).
  **Owner decision 2026-12-06, an active trip only (WhenBoat on iPhone and
  Android):** during a trip the rider started with On my way, the engine's
  claim (an enum and its sentences), the roll reasons and whether location
  ended at the terminal or on the last boat go into the Live Activity's
  content and the Android trip notification; the fix, the bands, the hold,
  the pending "can't", positions and fix times still never do
  ([live-activity.md](live-activity.md#privacy-and-the-travel-timemd-changes)).
- **One location-derived number can be stored.** Suppose the rider arms a
  leave alert while the sheet's default came from an estimate, and keeps
  it. The alert then saves those **minutes**, never the position, band or
  fix time. They are stored like any alert:
  - Apple:
    - App Group `whenboat.reminders`, in iCloud and device backups with
      the settings;
    - the Live Activity's attributes (`CatchActivityAttributes.accessMinutes`);
    - read back by widgets and intents (`ArmedReminder.load`).
  - Android:
    - `datastore/reminders.json`, excluded from backup and device
      transfer;
    - the live countdown notification, whose leave-by shows on the lock
      screen (`VISIBILITY_PUBLIC`).
  - With the sailing and the alert time, those minutes say roughly how far
    from the terminal the rider was when they set the alert. A typed number
    says the same.
- The travel table is **bundled** with the app. It is one region-wide file,
  the same bytes for everyone.
  - Location adds **no network call**, and no request is ever made or
    chosen because of where the rider is.
  - Fetching the table per tile or per nearby terminal would reveal the
    rider's area, so it is never allowed.
- No reverse geocoding, maps SDK, MapKit, Geocoder, map tiles or routing
  API, on the device or off it, for an estimate. The one exception is not
  an estimate: the directions button
  ([directions.md](../design/directions.md)) uses MapKit's
  `MKMapItem.openInMaps` on a tap to hand Apple Maps the terminal's public
  point, never the rider's position.
- Settings store only the switch, the browsing mode and the parking
  minutes.
- **The operating system.** When WhenBoat asks for a fix, the OS location
  service may use Wi-Fi and cell observations. It may contact Apple's or
  Google's servers under their own terms, depending on device settings
  (Location Services, Google Location Accuracy, fused or network provider;
  details UNVERIFIED). WhenBoat sends nothing itself and can't see or
  control that. The purpose strings and the privacy page say so.

## Data path (recommended)

**Self-hosted GraphHopper 11.1 over the Geofabrik Northern California
OpenStreetMap extract, precomputed by hand into a per-terminal grid of
lower and upper bounds, bundled as its own ODbL-licensed file.**

| Option | Verdict | Why |
|---|---|---|
| **GraphHopper 11.1** (Apache-2.0), one jar on the JDK 21 already installed with mise | **Recommended; already running locally** | One import serves foot and car. The open-source `/spt` endpoint with `reverse_flow=true` gives time and distance from every reachable node to one point in one call: about 52 localhost calls in all (gates × 2 walk profiles, terminals × 2 drive profiles). No Docker, no Homebrew, no Python. |
| Valhalla 3.9.3 (MIT) | Runner-up | Not in homebrew-core; the `pyvalhalla` wheel works but adds Python packaging and its own tile config. |
| OSRM 26.11.0 (BSD-2) | Works, heavier | Brew pulls boost, tbb, lua and libarchive (sizes UNVERIFIED); one dataset and server per profile. |
| Google Routes / Distance Matrix | **Not used** | The table is built from OpenStreetMap only. Runtime use would also send rider coordinates to Google. |
| OSRM / FOSSGIS / `valhalla1.openstreetmap.de` demo servers | **Not used** | Shared public demo servers; WhenBoat runs its own router instead. |
| openrouteservice (HeiGIT) | Fallback only | Needs an account and key only the owner can create. |
| Apple MapKit ETA or any runtime API | **Not allowed** | It sends the rider's position off the device (invariant 5). |

## The travel table

### Source

- **Road and path network:** OpenStreetMap, from Geofabrik's Northern
  California extract.
  - **Already on a local macOS arm64 machine** in `service/.data/routing/osm/` (git-ignored):
    - `norcal-latest.osm.pbf`, 658,210,209 bytes;
    - PBF data date **2026-12-05T21:22:02Z** (GraphHopper's
      `datareader.data.date`);
    - Geofabrik's `.md5` beside it,
      `58117c9c4177fa42c51a2bb075293945` (not re-hashed for this
      revision).
  - Provenance comes from the PBF header date and the md5 of the file
    actually used, **never from the filename**.
  - A rebuild either pins this file's md5, or uses the dated monthly
    `norcal-261201.osm.pbf` (657,735,223 bytes, not downloaded) so that the
    name matches too. That's owner decision 2.
- **Router:** `graphhopper-web-11.1.jar`.
  - 47,331,301 bytes, Apache-2.0, already in
    `service/.data/routing/graphhopper/`.
  - It's a build tool and never ships.
- **Destinations:** owner-curated **access points**, from allowed sources
  only (below).

What the local build already shows (recorded so the pipeline can be sized;
nothing here was re-run for this revision):

- A graph built on 2026-12-06 with CH for `car` and `foot`:
  - 3,730,189 nodes and 4,856,489 edges;
  - reading took 44 s and CH about 63 s, about 100 s in all;
  - the heap peaked at about 5.3 GB under `-Xmx8g` on a 128 GB Mac.
- `service/.data/routing/config.yml` already:
  - adds `no_ferry.json` to both profiles;
  - sets `routing.snap_preventions_default: tunnel, bridge, ferry`.

  This spec moves both into committed files under `service/travel/`.
- A server on `localhost:8989`. It was not probed for this spec, and no
  routing API was called.
- `/spt` disables CH and LM (SPTResource, per the accuracy review), so CH
  only speeds up `/route` and the validation.

### Access points (region config)

`service/src/regions/sfbay.ts` gains `access` (keyed by terminal slug) and
`bridges`, in the same style as the stay-aboard junctions:

```ts
access: {
  "sf-ferry-building": {
    // Every boarding gate. The table takes lo = min and hi = max over gates.
    walk: [
      { e6: [37795500, -122393700], name: "Gate E", source: "gtfs", ref: "platform stop (id UNVERIFIED)" },
      { e6: [37795900, -122393400], name: "Gate F", source: "gtfs", ref: "…" },
      { e6: [37796300, -122393100], name: "Gate G", source: "gtfs", ref: "…" },
    ],
    drive: { e6: [37795500, -122393700], source: "survey", ref: "owner GPS, YYYY-MM-DD" },
    dropOffMinutes: 2,          // added to the drive label's lower bound
    parkAndWalkMinutes: 15,     // added to the drive upper bound unless the rider gives a number
    approachDelayMinutes: 0,    // drive upper bound: signal-dense approach (owner-timed)
    crossingDelayMinutes: 0,    // walk upper bound: crossings blocked for minutes at a time
    checked: "YYYY-MM-DD",
  },
  …
},
bridges: [
  // Small boxes around each toll bridge's span. A drive path through one
  // makes the cell "no estimate" in v1.
  { name: "San Francisco–Oakland Bay Bridge", box: [[latE6, lonE6], [latE6, lonE6]] },
  // Richmond–San Rafael, Carquinez, Benicia–Martinez, San Mateo, Dumbarton, Golden Gate
],
```

All coordinates above are placeholders.

- **Allowed sources** for every point (recorded per point in `source` and
  `ref`):
  - `osm`: OpenStreetMap itself;
  - `survey`: the owner's on-site GPS;
  - `gtfs`: the operator's `stops.txt`. Gates are seeded from the platform
    stops (`location_type` 0) under each terminal's parent station.
- **Never** digitise points from Google, Apple, Bing or any other
  commercial map imagery: points come only from the three sources above.
- If any point comes from GTFS, add the operator's credit to the table's
  attribution and sidecar ("Terminal locations: San Francisco Bay Ferry"). **Built:** the table's
  `attribution` stays one string, because every reader decodes it as one:
  the credits joined with "; " (`© OpenStreetMap contributors; Terminal
  locations: San Francisco Bay Ferry; Terminal locations: Golden Gate
  Ferry` since 2026-12-07). The sidecar lists the same credits as an
  array, and CI checks that the two agree and that every operator whose
  feed gave a point is credited.
- Walking routes to each **gate**, so no separate gate walk is added.
  **Built 2026-12-06 (owner to confirm):** where routing can't end at the
  boat, the gap is added to the upper bound only. San Francisco's platform
  stops (72011, 72013, 72012) sit on gangways OSM tags private, which the
  `foot` profile never uses, so the walk routes to the feed's gate
  entrances (`gatee`, `gatef`, `gateg`, `location_type` 2), and each gate's
  `board` names its platform. For every gate, the precompute measures the
  walk from where its `foot` tree starts to where riders board (the
  platform, or the stop itself): the larger of the straight line and the
  `foot_lo` route over the gangway plus both snap offsets, rounded up. That
  walk is added to the gate's `hi`, never to `lo` or the reach:
  `hi = ceil((max d_foot + board + 180 m) / 50)`. Built values: San
  Francisco 65, 69 and 69 m; Bohol Circle 131 m (its `foot` snap is 22 m
  from the stop, but the dock path runs about 130 m); Jack London 26 m;
  Mare Island 3 m; the rest 1–2 m. The sidecar lists each as `checks.gateWalks`, and
  validation checks `hi` against the route plus this walk.
- Driving routes to one point. The drop-off and park-and-walk buffers
  cover the difference between a drop-off and parking.
- Placeholders (minutes, all UNVERIFIED, owner to set):

| Terminal | Drop-off | Park and walk | Approach delay (drive) | Crossing delay (walk) |
|---|---|---|---|---|
| sf-ferry-building | 2 | 15 | owner-timed (signal-dense Embarcadero) | 0 |
| oakland | 2 | 10 | 0 | owner to check (trains on Embarcadero West) |
| jack-london-water-shuttle | 2 | 10 | 0 | owner to check (trains on Embarcadero West) |
| vallejo | 2 | 10 | 0 | 0 |
| harbor-bay | 1 | 8 | 0 | 0 |
| main-street-alameda | 1 | 6 | 0 | 0 |
| alameda-seaplane | 1 | 12 (was 6; [driver defaults](#driver-defaults-owner-decision-2026-12-07-provisional), provisional) | 0 | 0 |
| alameda-bohol-circle | 1 | 6 | 0 | 0 |
| richmond | 1 | 6 | 0 | 0 |
| south-san-francisco | 1 | 5 | 0 | 0 |
| mare-island | 1 | 4 | 0 | 0 |

`pier-41` and `pier-48` get no entry until something serves them. A
terminal without an entry has no table and no estimate.

A terminal may also list `line`, its boarding-line windows (only
alameda-seaplane does): see
[Driver defaults](#driver-defaults-owner-decision-2026-12-07-provisional).

### Golden Gate Ferry's terminals

**Built 2026-12-07** (owner decision 2026-12-06: Golden Gate Ferry is a go).
Everything here is UNVERIFIED and field-checks-open like the rest of the table.

- **Sources.** Gates are the stop coordinates in the District's own feed
  (`GTFSTransitData.zip`, sha256 `3bf02b79…`, `stops.txt` dated 2026-09-04,
  fetched 2026-12-06), never 511's copy. Everything else is the same
  OpenStreetMap graph. Each point read from that feed carries
  `feed: "goldengateferry"` in the region config, and the table's
  attribution gains "Terminal locations: Golden Gate Ferry" (a name, no
  logo).
- **Larkspur and Sausalito** board out on a pier that OSM tags private or
  customers-only past the fare gates. `foot` snaps the stop 32 m and 70 m
  away, over the 25 m limit, so the walk routes to that snap (an `osm`
  point on the public side) and `board` names the stop: the walk on to the
  boat (43 m and 77 m) is added to `hi` only, as at San
  Francisco's gates.
- **Tiburon** routes to the stop itself.
- **Angel Island is walk-only.** No road reaches the island, and `car`
  snaps its stop 1.2 km away on the Tiburon shore, so there is no drive
  point: `drive: null` in the region config. The walk layer is built as
  usual and covers the whole island (under 3 km across, inside the ±4 km
  grid). The drive layer keeps the format's shape (one point, the usual
  80 × 80 grid around the gate) with **254 in every cell**, so Drive there
  is `off(noRoute)` and reads `no estimate from here`, the same words as a
  terminal with no table. No `car` request is made for it, validation has
  no drive estimate to compare, and CI accepts the empty layer only
  because the sidecar records `drive: null` for that terminal.
  - Why not "no table": on the island the minutes a rider typed for
    another terminal mean least, and the last boat matters most, so a walk
    estimate is worth more there than anywhere.
  - What it can't know: the graph has **no elevation**. The island's
    trails climb to about 240 m and `hi` assumes 4 km/h on the flat.
    Owner to time a walk down from the summit before this leaves beta.
  - The Tiburon shore falls inside the island's walk grid and is 254
    there (network, but no route across Raccoon Strait): a landmark pins it.
- **The Ferry Building has a second entry**, keyed
  `sf-ferry-building@goldengateferry` (`operatorAccessKey`: slug, "@",
  source id). Golden Gate Ferry boards at Gates B and C (stops 43008 and
  43000), north of the building and 116–345 m in a straight line from San
  Francisco Bay Ferry's E, F and G platforms. One band over all five gates
  would be honest for both operators but would push every San Francisco
  Bay Ferry walker's `hi` out by up to 345 m (about 5 min) for boats they
  aren't catching, so each operator gets its own entry and the plain slug
  stays the terminal's first operator's gates, with the same layers as
  before. The feed has no entrance nodes, so both gates route to the
  platform stops; Gate C's `foot` snap is 17 m off, and its gate walk
  (51 m, by the private gangway) is added to `hi`. Its drive
  point is where `car` snaps the parent station `SFFT`, on The Embarcadero.
  - **No estimate reads the key yet.** `travelBand` finds a terminal by
    its slug, so the entry changes no answer. Until the engines choose the
    entry by the pair's operator (fixtures first:
    [leave-time.md](leave-time.md#several-operators) rule 9,
    `locationApplies`), San Francisco → Larkspur, Sausalito, Tiburon and
    Angel Island still read `no estimate from here` near departure.
  - **Where you are folds it into its slug.** `atTerminal`,
    `nearerEnd` and `nearestTerminal` list the table's terminals, so they
    read a `slug@source` key as more gates of `slug`, never as a terminal of
    its own: a rider at Gate B is at `sf-ferry-building`, and no result
    names `sf-ferry-building@goldengateferry`
    ([commute-model.md](commute-model.md#closest-terminal-nearestterminal),
    pinned by near/cases.json `tables.shared`). Before 2026-12-08 they
    listed the keys, so near Golden Gate Ferry's gates they could name the
    key (not a catalog terminal) or split the Ferry Building into two
    candidates.
- **Toll bridges** need no new box: a drive to a Marin terminal over the
  Golden Gate or the Richmond–San Rafael Bridge is 254, like every other
  toll-bridge drive in v1.

Placeholders (minutes, all UNVERIFIED, owner to set; by analogy with the
table above):

| Entry | Drop-off | Park and walk | Approach delay (drive) | Crossing delay (walk) |
|---|---|---|---|---|
| sf-ferry-building@goldengateferry | 2 | 15 | owner-timed (the same Embarcadero) | 0 |
| larkspur | 2 | 10 (a large car park; owner to time its far end) | 0 | 0 |
| sausalito | 1 | 8 | 0 | 0 |
| tiburon | 1 | 6 | 0 | 0 |
| angel-island | none (walk-only) | none | none | 0 |

### The transcribed operators' terminals

**Built 2026-12-08** for the Angel Island Tiburon Ferry and the Treasure
Island Ferry ([data-pipeline.md](../data-pipeline.md), "Transcribed
timetables"), and shipped in `tt-261205-d59d4878` with the other 16 entries
unchanged ([data-pipeline.md](../data-pipeline.md), "Travel-time table"). Neither operator publishes stop coordinates
or GTFS (and 511's copy is never used), so the points are
**OpenStreetMap's**, read from the same norcal extract the graph is built
from (data date 2026-12-05), plus Golden Gate Ferry's own GTFS gate at the
Ferry Building. All of it is UNVERIFIED and field-checks-open like the rest.

- **`treasure-island`**: OSM node 9335172179, "Treasure Island Ferry
  Terminal" (`foot` snaps it at 0 m). The drive point is `car`'s snap onto
  Treasure Island Road, 131 m away. A drive from San Francisco or Oakland
  crosses the Bay Bridge and is 254 (toll bridge, v1). There's no walk or
  bike route over the west span (the existing landmarks pin that), so only
  the island and Yerba Buena have walk and bike data.
- **`tiburon-21-main`**: the Angel Island ferry's own pier, OSM node
  1396367828 (network AITF), about 25 m from Golden Gate Ferry's. OSM tags
  the pier `access=permit`, so `foot` snaps the stop 40 m away, on the
  public end of Main Street. The walk routes there and `board` adds the
  walk on to the stop to `hi`, as at Larkspur.
- **`sf-ferry-building@treasureislandferry`**: Gate B, the same point as
  Golden Gate Ferry's (its stop 43008), because the operator says "San
  Francisco Ferry Building at Gate B". It's a third entry for the shared
  terminal. No estimate reads `slug@source` keys yet (rule 9), so San
  Francisco → Treasure Island reads `no estimate from here`.
- **Angel Island** needs no new entry: the Angel Island ferry lands at the
  same Ayala Cove landing as Golden Gate Ferry. But the plain entry is the
  terminal's first operator's, so Angel Island → Tiburon, 21 Main St has
  no estimate either (rule 9).
- **Credits.** OSM points need no operator credit. Treasure Island
  Ferry's Gate B is Golden Gate Ferry's GTFS point, which the table
  already credits.

| Entry | Drop-off | Park and walk | Approach delay (drive) | Crossing delay (walk) |
|---|---|---|---|---|
| sf-ferry-building@treasureislandferry | 2 | 15 | 0 | 0 |
| treasure-island | 1 | 5 (owner to time the landing's car park) | 0 | 0 |
| tiburon-21-main | 1 | 6 (the operator points riders to public lots and street parking) | 0 | 0 |

### Format

Three files, two of them like the timetable snapshot:

- `sfbay-travel.deflate`: raw DEFLATE (RFC 1951, no zlib or gzip header) of
  UTF-8 JSON. Every platform already inflates the snapshot this way. The
  apps and both websites carry it.
- `sfbay-travel.json`: the sidecar with:
  - version, checksum and sizes;
  - provenance, license and attribution;
  - how to decode the `.deflate` file (raw DEFLATE, then UTF-8 JSON);
  - the validation results.
- `sfbay-travel-table.json`: the same JSON, **inflated**. Websites only.
  It's the plain copy anyone can open with ordinary tools.

Inside the deflate:

```json
{
  "apiVersion": 1,
  "region": "sfbay",
  "version": "tt-261205-1a2b3c4d",
  "synthetic": false,
  "license": { "name": "ODbL-1.0", "url": "https://opendatacommons.org/licenses/odbl/1-0/" },
  "attribution": "© OpenStreetMap contributors",
  "attributionUrl": "https://www.openstreetmap.org/copyright",
  "notice": "Contains information from OpenStreetMap, which is made available here under the Open Database License (ODbL).",
  "terminals": {
    "oakland": {
      "e6PerKm": [8994, 11381],
      "dropOffMinutes": 2,
      "parkAndWalkMinutes": 10,
      "approachDelayMinutes": 0,
      "crossingDelayMinutes": 2,
      "walk":  { "pointsE6": [[lat, lon], …], "originE6": [lat, lon], "stepE6": [1125, 1423], "rows": 64, "cols": 64, "unit": 50, "lo": "<base64>", "hi": "<base64>" },
      "drive": { "pointsE6": [[lat, lon]],    "originE6": [lat, lon], "stepE6": [4497, 5691], "rows": 80, "cols": 80, "unit": 1,  "lo": "<base64>", "hi": "<base64>" }
    }
  }
}
```

- All coordinates are **integer microdegrees** (E6).
- `pointsE6` lists the layer's access points (walk: every gate; drive: one
  point). They are used only for the straight-line floor, taking the
  nearest one.
- `e6PerKm` is microdegrees per kilometre `[lat, lon]` at the terminal,
  rounded **up** by the pipeline (a slightly larger disk).
- A layer is a grid of `rows × cols` cells:
  - cell `(row, col)` covers `[origin + row·step, origin + (row+1)·step)` in
    latitude, and the same in longitude;
  - cells are half-open, so a point on an edge belongs to the cell to its
    north or east;
  - row 0 is the southernmost and col 0 the westernmost;
  - index = `row × cols + col`.
- `lo` and `hi` are separate byte arrays (planar), base64-encoded, one byte
  per cell:
  - walk: path **metres** in units of 50 m. `lo` comes from the
    lower-bound profile and `hi` from the realistic one.
  - drive: **minutes**. `lo` is already the running (reach) bound with no
    drop-off. `hi` already has the pipeline's traffic factors.
  - `0–253`: data.
  - `254`: **no estimate**. The cell has a network in some profile but no
    trustworthy value in this layer: unreachable in this mode, near the
    routing limit, over 253, or (drive) a path across a listed bridge.
    Lookup turns the estimate **off** when one of these is in the disk.
  - `255`: **no network**. Nothing of the graph is in the cell: water or
    unmapped land. Lookup ignores these cells.
- A terminal may carry an optional `line` (its boarding-line windows,
  [Driver defaults](#driver-defaults-owner-decision-2026-12-07-provisional)),
  after `crossingDelayMinutes`. Absent means none, so it needed no new
  `apiVersion`.
- Readers refuse an unknown `apiVersion` (no estimate). Changing the format
  bumps `apiVersion` and updates every reader.
- Two things were added on 2026-12-07 without a format change, because
  every reader already reads them correctly:
  - a key in `terminals` may be `slug@source`: another operator's gates at
    a shared terminal. `travelBand` and the driver defaults look terminals
    up by slug, so neither reads the entry (the driver defaults copy every
    key, this one included, but are only ever asked for a slug). The
    where-you-are rules are the one reader that names terminals from the
    keys: they merge each `slug@source` entry into its slug's terminal (its
    walk points, layers and discs), so they only ever name catalog slugs;
  - a walk-only terminal's `drive` layer is 254 in every cell.
- **Built 2026-12-07: bike.** A terminal may carry an optional `bike`
  layer (minutes) with its `bikeBoardingMinutes`, inside `apiVersion` 1 for
  the same reason: [Format (bike)](#format-bike).

**Review:** the two reviews proposed opposite meanings for 254 and 255.
This spec follows the accuracy review: 255 keeps its old "nothing here"
meaning, so the first draft's ignore rule still holds for water.

### Coverage and size

| Layer | Cell | Extent | Cells per terminal |
|---|---|---|---|
| walk | about 125 m | 8 km square centred on the terminal (±4 km) | 4,096 |
| drive | about 500 m | 40 km square centred on the drive point (±20 km) | 6,400 |
| bike (specced, [Bike](#bike)) | about 250 m | 16 km square centred on the terminal (±8 km) | 4,096 |

- Size: about **85–150 KB deflated** for all 11 terminals (UNVERIFIED):
  - 85 KB came from a smooth synthetic field;
  - the accuracy review's noisy per-cell simulation gave 108–132 KB.

  The bundled timetable is 310 KB.
- **Built:** 96,754 B for the 11 terminals (2026-12-06), 123,444 B for
  the 16 entries with Golden Gate Ferry's (2026-12-07) and 123,511 B with
  Seaplane's driver defaults (the same day). The budget below is
  unchanged.
- Budget: **200 KB deflated**. A CI test fails above it.
- Optional encodings, decided only after the first real build:
  - store `hi − lo` (the spread), which also makes the barrier test a byte
    read;
  - use a binary layout instead of base64 in JSON.

### Versioning and provenance

- `version` = `tt-<PBF data date YYMMDD>-<first 8 hex of SHA-256>`.
- The hash covers:
  - the md5 of the extract actually used, and its PBF data date;
  - the GraphHopper version and the jar's sha1;
  - every config and custom model file (`foot`, `foot_lo`, `car`,
    `car_lo`, `no_ferry`; with bike, `bike_lo` and `no_private_bike`);
  - the access points, buffers, delays and bridge boxes;
  - every pipeline constant;
  - `TRAVEL_VERSION`.
- The same inputs give the same version and the same bytes (sorted keys,
  fixed key order).
- The sidecar records:
  - the extract's file name, URL, md5, size and PBF data date;
  - `graphhopper-web-11.1` and its sha1;
  - the sha256 of each config file and of the script;
  - each access point's source, its snapped position and its snap distance;
  - the `checked` dates;
  - the constants;
  - the validation results, with **every failure listed**;
  - the ground-truth results;
  - the sha256 and sizes of all three files;
  - the license, attribution, notice and decoding note.
- No expiry in the engine: an old network is still a fair estimate. A
  rebuild is an operational decision (cadence is an owner decision).

### Where it ships

| Copy | Used by |
|---|---|
| `apple/WhenBoat/Resources/Travel/` (`.deflate` + `.json`) | WhenBoat on iPhone and iPad. The WhenBoat target builds for iOS **and macOS** (`apple/project.yml`), so the **Mac app carries the file too**. It reads only the terminals' facts from it (the driver defaults, `refreshDriverDefaults`, and the directions points, docs/design/directions.md), never with a position, and the notices and inventory say so. Excluding it from the macOS slice is optional later (UNVERIFIED that XcodeGen can filter resources by destination). The Woodstock target (iOS only) bundles the same folder, as it does `Timetable/`. Never the watch or the widget extensions. |
| `android/app/src/main/assets/travel/` | Both flavors (WhenBoat and Woodstock) |
| `web/public/data/` (`.deflate`, `.json` and `sfbay-travel-table.json`) | Served by whenboat.app. Copied to **whenboat.com `/data/`** by three new entries in `SHARED` (`web/astro.site.config.mjs`); without them nothing is copied. These are the plain, unrestricted public copies. **Owner decision 2026-12-06:** the board reads its own `/data/sfbay-travel.deflate` (same origin, the same bytes for everyone), and only while `Estimate from my location` is on; the home page never does. |

Every `.deflate` copy is byte-identical, and `sfbay-travel-table.json`
equals its inflated content. Apps load the table lazily, only when the
switch is on, and keep it in memory.

### License and attribution

- **The table is published under ODbL 1.0**, as data derived from
  OpenStreetMap (owner decision 2026-12-06).
  - License the file under ODbL 1.0, with the license, attribution and
    notice inside it and in the sidecar.
  - Keep it a **separate file**, never merged into `sfbay-snapshot`.
  - **Offer it to the people who see the estimates**, where they see
    them, not only at a URL:
    - `/licenses#travel` (`web/src/pages/licenses.md`) gets an
      "OpenStreetMap travel-time table" paragraph. It names ODbL 1.0 and
      `© OpenStreetMap contributors`, and states the offer with the three
      URLs (`whenboat.com/data/sfbay-travel-table.json`, `.deflate`,
      `.json`). It also links the method, names Woodstock, and says which
      app copies carry the file, the Mac included.
    - The new Settings section's footer links to `/licenses#travel`.
    - The apps' existing "Licenses & data sources" (Apple) and
      "Open-source licenses" (Android) rows open `/licenses`, which now
      contains the paragraph.
    - `THIRD_PARTY_NOTICES.md` gets the same paragraph.
  - Publish the method: the script, GraphHopper config, custom models and
    provenance.
  - An unrestricted copy is served alongside the app-store builds.
- **Attribution text:** `© OpenStreetMap contributors`, linked to
  `https://www.openstreetmap.org/copyright` (the URL is pinned in
  fixtures). It is shown:
  - as a footnote segment wherever a band-derived string is on screen
    (engine rule, below);
  - in the reminder sheet's caption, when the default came from a band;
  - on `/licenses#travel` and in `THIRD_PARTY_NOTICES.md`;
  - in the Settings footer of the new section.
- `service/test/unit/notices.test.ts` is extended. `THIRD_PARTY_NOTICES.md`
  and `licenses.md` must:
  - name `sfbay-travel`, ODbL 1.0 and the offer URLs;
  - name every destination: the Apple Travel folder (WhenBoat on iPhone,
    iPad **and Mac**, Woodstock), Android assets (both flavors), and
    whenboat.app and whenboat.com `/data/`.

## Precompute pipeline

Run **by hand** on a local macOS arm64 machine, never in CI or a Worker. Its output is
committed, like the bundled timetable. That extends the "no derived data in
git" exception, which is an owner decision.

### Files

- `service/travel/graphhopper.yml`: the committed config (sketch below).
- `service/travel/foot.json`: GraphHopper 11.1's built-in foot model, plus
  `{"if": "foot_road_access == PRIVATE", "multiply_by": "0"}`. The upper
  bound never routes through private ways.
- `service/travel/foot_lo.json`, the lower bound:
  - priority 0 only where `!foot_access`;
  - a constant speed, so least weight means shortest distance;
  - private ways allowed.
- `service/travel/car.json`: the built-in car model, plus private ways
  blocked.
- `service/travel/car_lo.json`, the lower bound:
  - `distance_influence: 0`;
  - priority 0 only where `!car_access`;
  - private ways allowed.
- `service/travel/no_ferry.json`: the local file, committed unchanged:
  `{"priority":[{"if":"road_environment == FERRY","multiply_by":"0"}]}`.
  It is added to **every** profile.
- `service/travel/ground-truth.json`: the owner's timed trips (validation).
- `service/src/lib/travel/`: pure aggregation (edge interpolation, binning,
  cell rules, gate combining). It is unit-tested with a synthetic SPT CSV.
- `service/tools/travel-table.ts`: the CLI. `npm run travel -- build` and
  `npm run travel -- validate`, plus `make travel-table`.
- Jar, extract and graph cache stay under `service/.data/routing/`
  (git-ignored, never committed).
- **Built 2026-12-06:** GraphHopper 11.1 refuses a custom model file named
  like a built-in. So the realistic profiles are the built-in `foot.json`
  and `car.json` plus the committed `no_private_foot.json` and
  `no_private_car.json` (the private rules above) and `no_ferry.json`. Other
  build notes and the full run are in
  [data-pipeline.md](../data-pipeline.md) "Travel-time table".
- **Built 2026-12-06, after the first full run** (owner to confirm; each is
  listed in data-pipeline.md). Graph consistency missed the targets at 10
  of 11 terminals with steps 7–10 as written. Four additions bring every
  terminal and mode to 100%:
  - a `/nearest` hit counts as presence only where some profile can snap,
    so ferry lines no longer turn open water into 254;
  - each cell's values also cover samples within 40 m of it (the snap limit);
  - cells with tree samples also get a `/route` lattice (25 m walk, 125 m
    drive, UNVERIFIED), which sees curving streets and edges outside the
    tree;
  - a point that snaps onto network it can't route from (a cut-off
    component) makes its cell 254.

Config sketch. The option syntax for `block_private` and `turn_costs` in
11.1 is UNVERIFIED; the rest matches the local config that already runs.

```yaml
graphhopper:
  datareader.file: osm/norcal-latest.osm.pbf          # or the dated extract (owner decision 2)
  graph.location: graph-cache
  custom_models.directory: ../../travel                # service/travel/
  import.osm.ignored_highways: ""                      # keep footway, path, steps, cycleway
  graph.encoded_values: car_access|block_private=false, foot_access|block_private=false, car_average_speed, road_access, foot_road_access, road_class, road_environment, max_speed, foot_average_speed, foot_priority, hike_rating, mtb_rating, country
  profiles:
    - { name: foot,    custom_model_files: [foot.json, no_ferry.json] }
    - { name: foot_lo, custom_model_files: [foot_lo.json, no_ferry.json] }
    - { name: car,     turn_costs: { vehicle_types: [motorcar, motor_vehicle] }, custom_model_files: [car.json, no_ferry.json] }
    - { name: car_lo,  custom_model_files: [car_lo.json, no_ferry.json] }
  profiles_ch: [ { profile: foot }, { profile: foot_lo }, { profile: car }, { profile: car_lo } ]
  prepare.min_network_size: 200
  routing.snap_preventions_default: tunnel, bridge, ferry
server:  # both connectors bind_host: localhost, as now
```

- **Ferries:** GraphHopper's foot and car access parsers accept ferry ways
  that carry no foot or motor tags (per the accuracy review's reading of
  the 11.1 source). Without `no_ferry.json`, two things go wrong:
  - the walk tree from the Jack London dock crosses the estuary on the
    shuttle's own line;
  - the SF tree reaches Treasure Island on the TI ferry.

  With priority 0, the ferry edge is also not snappable by profile (snap
  filter behaviour UNVERIFIED). The snap check and the ferry check below
  catch it either way.
- **Lower-bound profiles:** `/spt` grows the tree by the profile's
  **weight**, not by distance. So with the realistic models, `min d` and
  `min t` overestimate the shortest walk and the fastest drive wherever
  priorities, private paths or `distance_influence` change the route.
  Lower bounds therefore come from `foot_lo` and `car_lo`. A preferred
  path is never shorter, so upper bounds stay conservative with the
  realistic profiles.
- **Turn costs** for car cost one re-import. Whether `/spt` honours them is
  UNVERIFIED; the sidecar records what was used.

### Steps

1. **Inputs.**
   - Hash the extract actually used (md5) and compare it with the `.md5`
     beside it.
   - Check the jar's sha1.
   - After import, read `datareader.data.date` from
     `graph-cache/properties.txt` for the version.
2. **Start.** The owner starts GraphHopper on localhost
   (`java -Xmx8g -jar graphhopper-web-11.1.jar server graphhopper.yml`).
   Import plus CH for four profiles takes UNVERIFIED time; two took about
   100 s.
3. **Snap check.** For each access point and each profile it uses:
   - request localhost `/route` from the point to a point 30 m away, and
     read `snapped_waypoints`. That should be the same profile-aware snap
     filter as `/spt` (UNVERIFIED);
   - fail the build if the snap moves more than **25 m**;
   - store the snapped coordinates and the distance in the sidecar.

   This catches a dock whose pier ways were dropped by
   `prepare.min_network_size` and snapped to the far shore. Otherwise the
   whole terminal's table would be mirrored across the estuary.

   **Review:** the accuracy review suggested `/nearest`. Its snap may not
   check the profile (UNVERIFIED), so the check reads the profile's own
   snap from `/route`. `/nearest` is still logged beside it in the sidecar.
4. **Trees.** Run one call per gate for walk (profiles `foot` and
   `foot_lo`), and one per drive point (`car` and `car_lo`):
   `/spt?point={lat},{lon}&profile={p}&reverse_flow=true&columns=longitude,latitude,time,distance,prev_longitude,prev_latitude,prev_time,prev_distance,node_id,prev_node_id,road_environment`
   - Limits:
     - walk: `distance_limit=12000` (metres);
     - drive: `time_limit=2700` (**seconds**: 45 min of free flow is well
       beyond ±20 km).
   - The units come from SPTResource 11.1 as read by the accuracy review:
     `time_limit` is in seconds, defaults to 600, and is ignored when
     `distance_limit` is set.
   - The `prev_*` columns were confirmed by the same reading. `node_id`,
     `prev_node_id` and the encoded-value column are UNVERIFIED until the
     first run.
   - In all, about 30 walk trees (11 terminals, 1–3 gates each, 2
     profiles) and 22 drive trees.
5. **Ferry check.** Fail the build if any row's `road_environment` is
   `FERRY`.
6. **Samples.**
   - `/spt` returns one row per tower node, so pillar points along long
     ways are missing. Long waterfront paths with no junctions (the Bay
     Trail, piers, causeway approaches) would leave whole cells empty.
   - Each row is a tree edge from `(prev)` to `(node)`. Place samples every
     ≤ 25 m along the straight segment. Interpolate distance and time
     linearly from `prev_*` to the node's values.
   - A curving edge puts some samples off the path. The cell pads cover
     small offsets, and the validation catches large ones.
7. **Presence.** A cell has graph presence when either:
   - any of the mode's trees put a sample in it; or
   - localhost `/nearest` from the cell centre snaps to a point inside the
     cell. Whether `/nearest` sees edges in removed subnetworks is
     UNVERIFIED; a landmark below covers the fenced port case.
8. **Fill.** A cell with presence but no sample from a profile gets a
   25 m lattice of localhost `/route` requests to the gate with that
   profile. `/route` snaps to the middle of an edge, so it covers edges
   that aren't in the tree. Samples whose snap moves more than **40 m** are
   dropped.
9. **Walk cell** (per gate, then combined):
   - no presence: `255`;
   - presence but no `foot` sample (unreachable or private only): `254`;
   - any `foot` or `foot_lo` sample within 500 m of the distance limit:
     `254`;
   - otherwise:
     - `lo = floor(max(0, min d_lo − 90 m) / 50)`, where `d_lo` ranges over
       the `foot_lo` and `foot` samples;
     - `hi = ceil((max d_foot + 180 m) / 50)`;
     - `hi > 253` gives `254`.
   - **Gates:** `lo` = min over gates and `hi` = max over gates. A cell
     that is `254` for any gate is `254`.

   The pads differ on purpose. The lower bound only needs half a cell's
   diagonal (90 m). The upper bound takes a full diagonal (180 m), because
   a rider in one corner may have to cross the whole cell to reach the
   nearest path.
10. **Drive cell:**
    - no presence: `255`;
    - `254` when:
      - there's presence but no `car` sample;
      - any `car` or `car_lo` sample is within 5 min of the time limit; or
      - any `car` sample's tree path (traced with `prev_node_id`) has an
        edge endpoint inside a listed bridge box. Riders drive to their
        own side's terminal; peak toll-bridge trips can run 3–4× free
        flow.
    - For each `car` sample, the traffic factor is `m = 2.0` when
      `d/t ≥ 55 km/h` (freeway-dominated) and `1.6` otherwise.
    - `lo = max(0, floor(0.7 × min t_lo / 60 s) − 1)`, from `car_lo`. This
      is the **reach** bound: no drop-off, and 0.7 × free flow allows for a
      late-night driver beating GraphHopper's speeds.
    - `hi = ceil(max(t × m) / 60 s) + 1`; `hi > 253` gives `254`.

    The ±1 min covers the drive from anywhere in the cell to a node. All
    factors are UNVERIFIED placeholders: owner decision 7, calibrated with
    owner-timed drives.
11. **Write** the files into the three folders (the plain table JSON only
    to `web/public/data/`). Print the version, the sizes and the validation
    summary.

Call counts (all localhost):

- about 52 `/spt` calls;
- one `/nearest` per cell centre that has no tree sample (at most about
  115,000; far fewer in practice);
- `/route` calls for the lattice fill (UNVERIFIED count; likely thousands);
- `/route` calls for validation (below).

### Validation (`npm run travel -- validate`, by hand)

The random check only tests binning against the same graph. The ground
truth and the landmarks test the graph against the world.

- **Ground truth** (owner-made), in `service/travel/ground-truth.json`:
  - at least 30 timed walks and 10 timed drives (half of them at peak),
    covering every terminal and every landmark below;
  - each entry records its start, terminal, mode, measured minutes and
    date. Starts are public places the owner chooses (a street corner, to
    4 decimals), and no third-party map is used.
  - These must hold for **100%** of entries:
    - reach ≤ truth;
    - lo ≤ truth;
    - hi ≥ truth, for normal-pace walks and for drives.
  - A failure fails the build, unless the owner writes an exception into
    the file, with its reason.
- **Graph consistency** (random, stratified), per terminal and mode:
  - Sampling:
    - 500 points within 1.5 km of a gate, or within 300 m of a `254`/`255`
      boundary;
    - 500 points spread uniformly over the rest of the coverage;
    - drop points whose `/route` snap moves more than 40 m.
  - Look each point up at accuracy 0. Compare with `/route` (`foot` for
    `hi`, `foot_lo` for `lo` and reach).
  - Targets:
    - true ≤ hi for **≥ 99.9%**;
    - true ≥ lo for **≥ 99.9%**;
    - true ≥ reach for **100%**.
  - Drive compares free-flow only; the traffic factors need owner-timed
    drives.
  - Below target, the build fails. Every failure is listed in the sidecar.
- **Landmarks**, owner-written and two-sided. They run in CI against the
  committed file, as pure lookups at accuracy 10 m and age 0. All are
  UNVERIFIED until real data:
  - Bohol Circle dock → `jack-london-water-shuttle`, walk:
    - the path is between 2,500 m and 3,500 m, which is the Posey Tube
      walk, never 650 m;
    - the accuracy review saw a 3.95 km central-Alameda → Oakland walk in
      the local server log, consistent with the tube (UNVERIFIED).
  - Same side, for every dock and terminal: a point 150 m inland on its
    own shore has walk `hi` ≤ 500 m of path. This catches mirrored snaps.
  - Treasure Island → `sf-ferry-building`, walk: `off(noRoute)`.
  - Mare Island → `vallejo`, drive: the reach is between 3 and 10 min, by
    the causeway, never the 0.7 km straight line.
  - Main-island Alameda near the Bay Farm Island bridge → `harbor-bay`,
    walk: the path is ≤ 2,500 m over the bridge, not the Doolittle detour.
  - The Bay Trail at Oyster Point → `south-san-francisco`, walk: a band
    (not `254`/`255`), with a path within ±300 m of the trail distance.
  - Fenced Port of Oakland terminal land → `oakland`, walk: `off`.
  - The sidecar shows no `FERRY` edge in any tree and every snap ≤ 25 m.

### CI (no routing)

- Every `.deflate` copy is byte-identical. `sfbay-travel-table.json` equals
  the inflated JSON. The sidecar's sha256 and sizes match.
- `synthetic: false`, `apiVersion` is known, and the file is within the
  size budget.
- The notices test, the landmark checks, and the sidecar's ferry and snap
  flags.
- **Built 2026-12-06 (owner to confirm): a beta ship mode.** The owner
  wanted a v1 beta with location before the ground truth exists.
  `npm run travel -- ship --field-checks-open` ships a build whose validation
  fails **only** because the owner's own checks are open: ground truth
  incomplete, landmarks unplaced (`point: null`), or landmarks whose range
  is still a placeholder (`rangeToSet` in `landmarks.json`; evaluated and
  listed as `unset`, neither passing nor failing). Every automated check
  must pass: the format, size, checksums, ferry and snap checks, a gate
  walk for every gate, and graph consistency at every terminal and mode. No
  timed trip may fail without the owner's exception, and no placed
  landmark with a set range may fail. `ship` re-runs the landmark and
  ground-truth lookups against the committed files, then records what is
  open as `fieldChecksOpen` in the sidecar and in the committed provenance
  (`service/travel/sfbay-travel.json`). The validation result itself stays
  `passed: false`.
- CI accepts that record and nothing else. `checkTravelDir` fails a build
  whose validation failed without the record; whose record no longer
  matches what is open; whose record stands next to a passed validation;
  or that fails anything automated. On the committed copies, CI re-runs
  the landmarks and timed trips. Any failure fails, and anything still
  open must be one the record names. The owner can close items without
  re-shipping. Re-running `validate` drops the record.

## Lookup: fix → band

Pure: `travelBand(table, terminal, mode, fix, now, parking, previous) →
band | off(reason)`. Pinned by `service/fixtures/travel/cases.json`
`lookup`.

### Input

- `fix = { latE6, lonE6, accuracyMeters, speedMps | null, observedAt, injected }`.
- The platform adapter:
  - converts degrees with `floor(deg × 1e6 + 0.5)`;
  - measures the fix's age **through the clock provider**, then stamps
    `observedAt = injected now − age`. Nothing else reads the system clock
    (invariant 3):

    | Platform | Age |
    |---|---|
    | Apple | `WBClock.system.now().timeIntervalSince(location.timestamp)`, never `Date()` in the adapter. Under `-WBFixedNow` the injected `now` is pinned, and the age is still the real age. Apple then needs no required-reason API (no `systemUptime`). |
    | Android | `AppGraph.elapsedMillis() − location.elapsedRealtimeMillis` (monotonic) |

  - passes the age unclamped: a negative age gives a future `observedAt`,
    and the engine decides.
  - takes speed from Apple's `location.speed` (negative means unknown) and
    Android's `hasSpeed()`/`speed`.
- `CLLocation` and `android.location.Location` never leave the adapter.
- `noFix` when there's no accuracy, accuracy ≤ 0, or Apple's negative
  value.
- There is no separate "older than 60 s on arrival" rule. The engine's
  `maxAge` and future tolerance decide, and they are pinned.
- `previous`: the last usable band for the same terminal and mode (in
  memory), or null. It is used only for `confident`.
- Adapter unit tests on both platforms use fixed clocks: a normal age, a
  zero age, a negative age, and an `-WBFixedNow` run.

### Rule

All integer arithmetic, except `r = ceil(2 × accuracyMeters)` on the
reported double. `floorDiv` is mathematical floor division:

| Engine | `floorDiv` |
|---|---|
| Kotlin | `Math.floorDiv` |
| Swift | `(a - ((a % b) + b) % b) / b` |
| TypeScript | `Math.floor(a / b)` (values stay below 2^53) |

Kotlin's and Swift's plain `/` truncates toward zero, which is wrong
for negatives. `ceilDiv(a, b) = −floorDiv(−a, b)`.

```
off if   observedAt > now + 5 s                      → future
obs      = min(observedAt, now)
off if   now − obs > maxAge(mode)                    → stale
off if   mode = walk AND speedMps > 3.0              → moving       (a walk estimate from a vehicle means nothing)
r        = ceil(2 × accuracyMeters)                  integer metres (≈ 95–99% of unbiased fixes)
off if   r > maxRadius(mode)                         → rough
dLat     = ceilDiv(r × e6PerKm.lat, 1000)
dLon     = ceilDiv(r × e6PerKm.lon, 1000)
row0     = floorDiv(latE6 − dLat − origin.lat, step.lat);  row1 = floorDiv(latE6 + dLat − origin.lat, step.lat)
col0     = floorDiv(lonE6 − dLon − origin.lon, step.lon);  col1 = floorDiv(lonE6 + dLon − origin.lon, step.lon)
off if   row0 < 0 OR col0 < 0 OR row1 ≥ rows OR col1 ≥ cols   → outOfArea
cells    = rows row0…row1 × cols col0…col1
off if   any cell = 254                              → noRoute
data     = cells ≠ 255
off if   data is empty                               → noNetwork
loC      = min lo over data;   hiC = max hi over data           (table units)
if       the cell containing (latE6, lonE6) is 255:  hiC += noNetPad(mode)
off if   hiC − loC > maxSpread(mode)                 → barrier
for each p in pointsE6:                                         all 64-bit integers, no floating point
  dyMm   = floorDiv(|latE6 − p.lat| × 1,000,000, e6PerKm.lat)    millimetres, rounded down (a slightly shorter line)
  dxMm   = floorDiv(|lonE6 − p.lon| × 1,000,000, e6PerKm.lon)
  crowMm = isqrt(dxMm² + dyMm²)                                  exact integer floor square root
crowM    = max(0, floorDiv(min crowMm, 1000) − r)                integer metres
```

- `isqrt(x)` starts from `floor(sqrt(x))` and corrects it by ±1 until
  `s² ≤ x < (s+1)²`. That makes it exact on all three engines, whatever
  their `sqrt` does (ECMAScript doesn't promise a correctly rounded
  `Math.sqrt`).
- Inside the grid, `|Δ| × 1,000,000` stays below about 2.3 × 10¹¹, and the
  sum of squares below about 8 × 10¹⁴. Both are under 2^53, so TypeScript
  numbers are exact.

Then to minutes:

| | walk | drive |
|---|---|---|
| `reach` (running bound; only `cannot` uses it) | `max(floorDiv(loC × 3, 10), floorDiv(crowM × 3, 500))`: 10 km/h, and never below the straight line at 10 km/h | `max(loC, floorDiv(crowM × 3, 5000))`: the table's reach bound; 100 km/h straight-line floor |
| `lo` (label) | `max(floorDiv(loC, 2), floorDiv(crowM, 100))`: 6 km/h | `reach + dropOffMinutes` |
| `hi` | `ceilDiv(hiC × 3, 4) + agePad + crossingDelayMinutes`: 4 km/h | `hiC + parking + agePad + approachDelayMinutes` |
| then | `lo = max(lo, reach)`; `hi = max(hi, lo)` | the same |

- `parking` is the rider's minutes if they gave a number, else
  `parkAndWalkMinutes`. A commute window that says its minutes already
  include parking takes the table default, because the table's drive
  excludes parking.
- **Age pad.** The band describes where the rider was at `observedAt`, and
  the engine uses it until `maxAge`. So `hi` assumes the rider moved
  **away** for the whole `maxAge` and must come back:
  `agePad = ceil(k × maxAge / 60 s)`.
  - walk: k = 1.5 (6 km/h out, 4 km/h back);
  - drive: k = 2.
- Rounding:
  - `reach` and `lo` round **down** (toward "possible");
  - `hi` rounds **up** (toward "Leave now").
- The straight line is only the lookup key and a lower bound on the path,
  never an ETA.
- **Confident** (only a confident band may say `cannot`):

  ```
  precise          = accuracyMeters ≤ 30
  agrees           = previous ≠ null AND previous.observedAt ≤ obs − 20 s
                     AND |previous.reachMinutes − reach| ≤ 2
  crowReach        = walk: floorDiv(crowM × 3, 500);  drive: floorDiv(crowM × 3, 5000)
  barrierDominated = crowM < 1000 AND reach > 3 × max(1, crowReach)
  confident        = barrierDominated ? (precise AND agrees) : (precise OR agrees)
  ```

  Wi-Fi fixes at the water's edge can be confidently wrong. Near a barrier,
  where a fix on the wrong shore flips the answer, both tests must pass.
- Also `off`:
  - `noTable`: no table, an unknown `apiVersion`, or the terminal isn't in
    the table;
  - `notEstimated`: mode `transit` or `other` (bike has its own layer since
    the 2026-12-07 spec, [Lookup (bike)](#lookup-bike); a terminal without
    one is `noTable` for bike);
  - `denied`, `approximate`: passed through by the platform.
- The result is
  `{ loMinutes, hiMinutes, reachMinutes, observedAt: obs, confident, demo: { table, location } }`.
  - `demo.table` is true for a synthetic table.
  - `demo.location` is true for an injected fix.

**Review:** the invariants review suggested an allowance that grows with
the fix's age, `hi + ceil(k × age / 60 s)`. This spec uses a fixed pad at
`maxAge` instead, with a shorter `maxAge`. A growing allowance would:

- change the band label every minute, or leave it out of step with the
  leave-by;
- force the hold to ratchet on every refresh.

The fixed pad keeps the label equal to what the leave-by uses, and adds no
time-driven text changes. The cost is up to 3 min of extra margin on a
fresh fix.

The review's speed cap (`maxAge` 60 s above 3 m/s) became a walk-only
`moving` cutoff. A walking estimate from a moving vehicle is wrong at any
age, and drive `maxAge` is already 90 s.

### Constants (pinned by fixtures; all UNVERIFIED tuning)

| | walk | drive |
|---|---|---|
| `maxAge` | 120 s | 90 s |
| `agePad` | 3 min (k 1.5) | 3 min (k 2) |
| future tolerance | 5 s | 5 s |
| `moving` cutoff | speed > 3.0 m/s | none |
| `maxRadius` | 300 m (accuracy ≤ 150 m) | 1,500 m |
| `maxSpread` | 40 units (2,000 m) | 45 min |
| `noNetPad` (fix centre in a `255` cell) | 4 units (200 m) | 2 min |
| reach pace | 10 km/h (a jog) | table `lo` (0.7 × `car_lo` free flow), no drop-off |
| label lower pace | 6 km/h | reach + drop-off |
| upper pace | 4 km/h | table `hi` (traffic factors) + parking |
| straight-line floor | 10 km/h (reach), 6 km/h (label) | 100 km/h |
| `confident` | accuracy ≤ 30 m, or an agreeing previous band ≥ 20 s older (reach ±2 min); both when barrier-dominated | same |

Bike's constants are in [Lookup (bike)](#lookup-bike).

Approximate location always fails `maxRadius`, so it gives no estimate:

- iOS reduced accuracy is about 1–20 km;
- Android approximate is about 3 km².

## Engine rules

### Inputs

The answer (`leave-time.md`) gains one optional input. With
`here = null`, every existing fixture passes unchanged.

```
here = {
  mode:   "walk" | "drive" | "bike",            // bike: specced 2026-12-07, [Bike](#bike)
  status: "pending" | "off" | "band",
  offReason,                                    // when status = off
  band:   Band | null,                          // to the route's from-terminal
  other:  Band | null,                          // to the route's other terminal (other-end rule)
  held:   { key: { terminal, mode, T }, basisMinutes, band: Band } | null,
  demo:   { table: boolean, location: boolean }
}
Band = { loMinutes, hiMinutes, reachMinutes, observedAt, confident }
```

The plan also carries:

- `ownMinutes`:
  - **true** for a commute window and a Woodstock dock time (minutes the
    rider set for a known origin);
  - **false** while browsing (one generic value for every route);
- `mode`, for the typed footnote.

A band is **usable** only while `now − band.observedAt ≤ maxAge(mode)`. The
engine checks this itself, so fixtures pin the expiry.

### Near departure (the horizon)

```
T        = today's typed access minutes (the existing access rule, including parking for drive)
typed    = the answer with basis T (today's rules, unchanged)
near     = typed.primary departs today AND typed.primary.effectiveDep ≤ now + hereHorizon     (90 min)
```

- A from-here basis applies only while `near`, and then to all of today's
  sailings in the answer (primary, next and rows). Other days always use
  `T`: the `Next: …` detail, `nextDay`, plan-ahead's block, and the
  reminder sheet for another day's boat.
- At 9:00, a fix doesn't set "Leave here by" for the 5:20 PM boat. The
  typed answer stays until the boat is within 90 minutes.
- For a given sailing `near` only turns on: `effectiveDep` never moves
  later, because delays never add time.

**Review:** the review suggested a horizon per sailing. One switch, taken
from the typed primary, keeps the primary and `next` on the same basis, so
the footnote explains both. The reminder sheet does use a horizon per
sailing (below).

### The basis and the hold

```
candidate(band) = T                  if ownMinutes AND band.lo ≤ T ≤ band.hi     ← your own minutes fit
                = max(T, band.hi)    otherwise                                   ← never below T
```

So the basis is never below `T`. A closer position means "your minutes
still apply", never "you have more time".

`holdBasis(held, band, T, ownMinutes, near, now, event)` is pure and
idempotent. `event` is `lookup` (a lookup finished) or `show` (the main
screen became visible).

| held | event | condition | new held |
|---|---|---|---|
| any | any | `held.key` ≠ current `{terminal, mode, T}` | treat as none |
| none | lookup | not `near`, or band not usable | none |
| none | lookup | `near`, band usable | `candidate(band)`, held band = this band |
| some | lookup | `near`, band usable | `max(held, candidate(band))`; the held band changes only when the value rises |
| some | lookup | not `near`, or band not usable | unchanged |
| some | show | `now > held.band.observedAt + holdKeep` (15 min) | none |
| some | show | otherwise | unchanged |

```
basis = near AND held ≠ null ? held.basisMinutes : T          (held.basisMinutes ≥ T by construction)
```

Here `held` means a hold whose key matches the current terminal, mode and
`T`. A hold with any other key counts as none, both here and in the table
above. So does any hold while `here` is off for `denied`, `approximate` or
`notEstimated`, the switch-off case in [Off and fallbacks](#off-and-fallbacks):
it stays in memory and applies again once location is back (pinned by
`here-denied-ignores-hold`, `here-approximate-ignores-hold` and
`sheet-denied-ignores-hold`).

- The hold lives **in process memory across hide and show**. A quick
  reopen can't reset it, so GPS jitter (21 → 15 → 21 min) never moves a
  leave-by back and forth.
- It is dropped by:
  - a `show` more than 15 min after the band that set it;
  - a change of from-terminal, mode or `T`;
  - process death. It is never restored.
- While visible, nothing drops it, so within a visit a sailing's leave-by
  only moves earlier.
- A rider who walked toward the terminal keeps the older, larger basis.
  The footnote then says `from where you were at 4:40`.
- The basis comes **from a band** exactly when `basis > T`.

**Review:** the invariants review suggested keeping the hold until the
held band's `observedAt + maxAge`. That is 120 s, which wouldn't stop
jitter on a reopen a few minutes later. 15 min does, and it's still in
memory only.

### Per sailing

```
leaveBy   = effectiveDep − (basis + lineMinutes + marginMinutes) minutes   ← as today; basis replaces accessMinutes
                                                                    (lineMinutes: Driver defaults; 0 for most plans)
catchable = usable AND leaveBy ≥ now                                ← unchanged
reach class, only when:
    today's usable sailing, now < retainUntil, not catchable,
    here.band usable, and NOT otherEnd:
  slack   = lastBoatSlack (5 min) if no later usable sailing on today's service date, else 0
  cannot  = band.confident AND band.observedAt + band.reachMinutes > retainUntil + slack
  tight   = otherwise                                               ← might make it if you leave now
otherEnd  = here.other usable AND here.other.hiMinutes < here.band.reachMinutes
```

- `cannot` counts from **`observedAt`**, not from `now`. It assumes the
  rider could have been running since the fix. An old fix therefore errs
  toward "might make it", never toward "can't". The class changes only
  when a new band arrives or the band expires, never with time alone.
- `retainUntil` is the existing value. A fresh, **later** estimate counts,
  because `cannot` is a claim about what's possible, not a deadline. A
  delay still never moves a leave-by.
- The margin is **not** in the `cannot` test: arriving 3 minutes before
  departure is possible (owner decision 9).
- The boundary is strict: arriving exactly at `retainUntil + slack` is
  `tight`.
- **Last boat:** the last sailing of the day needs the reach to miss it by
  more than 5 minutes before it says "can't". A false "can't" there can
  strand a rider.
- A catchable sailing is never `tight` or `cannot`. Without a usable band
  there is no reach class, so missing data never marks a boat impossible.
- Reach classes don't need `near`: a boat in port is always about now.
- **Other end** (any route, Woodstock included): if the rider is plainly
  at the route's **other** terminal, the reach classes are suppressed, and
  rule 2 falls back to its non-reach wording. Example: standing at the
  Bohol Circle dock while "Towards Alameda" (from Jack London) is shown.
  Location still never picks the direction.

### Choosing the answer

- `primary` and `next` are unchanged: the first catchable sailings by the
  basis in effect.
- Detail: when `basis > T`, the place word becomes `here`:
  `Leave here by 4:54 · 5:20 ferry`. Otherwise it's as today
  (`Leave work by …`, `Leave by …`).
- Notes rule 2 (the most recent usable sailing still in port whose
  deadline has passed):

  | Case | Note |
  |---|---|
  | reach class `tight` | `Might make the 5:20 ferry if you leave now` |
  | reach class `cannot`, walk | `Can't walk to the 5:20 ferry in time` |
  | reach class `cannot`, drive | `Can't drive to the 5:20 ferry in time` |
  | reach class `cannot`, bike | `Can't bike to the 5:20 ferry in time` |
  | no reach class, `basis > T` | `Past your leave time for the 5:20 ferry` (not "usual": the deadline came from location) |
  | no reach class, `basis = T` | `Past your usual leave time for the 5:20 ferry` (as today) |

  Each takes ` · est. 5:28` as today.
- With a reach class, rule 2 also shows in `noMoreToday` (today it shows
  only in `leave` and `leaveNow`). So `Can't walk to the 10:35 ferry in
  time` sits under `No more boats today`. There's no new state in v1
  (`lastChance` is an owner decision).
- Row status for today's rows with a reach class:
  - `leave now · might make it` (tight);
  - `can't walk there in time`, `can't drive there in time` or `can't bike
    there in time` (cannot).

  Other rows are unchanged.

### The footnote

The segments come from the engine, in this order:

1. **Plan:**
   - if `basis > T`: `{held label} + {margin} min margin`. The held label
     reads `from here` when the held band is the current usable band, and
     `from where you were at {time}` otherwise;
   - else the typed plan segment (moved into the engine unchanged; see
     Text).
2. **Here** (at most one):
   - if `basis = T` and a reach class is shown: the current band label,
     bare (`11–21 min walk from here`);
   - if `near`, status is `off` (reasons `noFix`, `stale`, `future`,
     `moving`, `rough`, `outOfArea`, `noNetwork`, `noRoute`, `barrier`,
     `noTable`) and no hold is in effect: `no estimate from here`.
3. The existing segments (operator timetable and any others), unchanged.
4. **Attribution** `{ text: "© OpenStreetMap contributors", url:
   "https://www.openstreetmap.org/copyright" }`, if and only if a band
   label is shown in 1 or 2.
5. **Demo:**
   - `Demo location` if `demo.location` and a here-derived segment is
     shown;
   - `Demo travel times` if `demo.table` and a band label is shown.

   When both apply, location comes first (invariant 6).

When `T` wins and nothing band-derived is shown, the footnote is exactly
today's (owner decision 17).

### The reminder sheet (pinned in `reminders`)

```
sheetAccessMinutes(sailing, plan, here, armed, now) → { minutes, caption }
  base   = armed?.accessMinutes ?? T                          ← today's default, unchanged
  B      = held.basisMinutes   if near AND held ≠ null AND held.basisMinutes > T
                               AND sailing departs today AND sailing.effectiveDep ≤ now + hereHorizon
         = none                otherwise
  minutes = B ≠ none ? max(base, B) : base
  caption = B wins ? [held label, attribution, demo…] : []
remindTarget(board, plan, here, armed, now) = the first sailing s (in order) with
  s.effectiveDep − (sheetAccessMinutes(s, …).minutes + margin) ≥ now
```

- The sheet can only move an alert **earlier** than it would set it today:
  - a closer band keeps `T`;
  - a re-arm never goes below the armed minutes;
  - a sailing beyond the horizon, or on another day, gets today's default.
- **Review:** the review suggested `max(T, armed, B)`. That would change
  today's re-arm default whenever the rider had armed fewer minutes than
  `T`. Location adds only `B`.
- The rider can still change the stepper, as today. Whatever they choose
  is theirs, and `LiveActivities.show` takes that plan, as today.

### nextTextChange (adds)

- The usable band's expiry, `band.observedAt + maxAge(mode) + 1 ms`, when
  the band affects the text (a reach class, a band label or a `from here`
  label).
- When not `near` and the typed primary is today's: the moment it comes
  near, `typed.primary.effectiveDep − hereHorizon`.
- Hold changes are events (a lookup finishing, a `show`), not times.
- The first draft's `tight → cannot` time is gone: the class no longer
  depends on `now`.

### Off and fallbacks

| Situation | Basis | Reach | Footnote "here" segment |
|---|---|---|---|
| Switch off; mode transit or other; `denied`; `approximate` | `T` (a hold in memory counts as none) | none | none (as today) |
| Switch on, first fix still coming (`pending`, at most 15 s) | `T`, or the hold | none | none |
| Attempt done, not usable, nothing held | `T` | none | `no estimate from here` (only when `near`) |
| Usable band | the hold, when `near` | from `band.reach`, `cannot` only if confident | plan label, or the bare label when `T` wins and a reach class shows |
| Band expired, hold > `T` | the hold | none | the plan label `from where you were at …` + attribution |
| Band expired, hold = `T` | `T` | none | none |

### Why this is conservative (invariant 4)

- `basis ≥ T` always, so no sailing's leave-by is ever later than today's
  typed one. Within a hold, the basis only rises. `near` only turns on for
  a given sailing.
- The upper bound is rounded up. It is padded by the cell diagonal, by the
  fix's maximum age, and by the crossing or approach delay. It takes the
  worst gate.
- Only the running lower bound can say "can't". It:
  - is rounded down and compared strictly;
  - counts from the fix time and needs a confident fix;
  - is checked against `retainUntil`, with 5 min of slack on the last boat;
  - is suppressed at the route's other end;
  - otherwise falls back to "Might make it".
- No fix, a stale, rough or moving fix, or a fix outside coverage gives
  `T` or the hold. It never gives a later answer, and never "can't".
- The reminder sheet's default is never later than today's. `reconcile`
  and `deliver` never see location and never move an alert later.
- Every surface that can't hold the in-memory state is typed-only
  (Interactions).

## Driver defaults (owner decision 2026-12-07, provisional)

> **Approved 2026-12-07, provisional.** Raise the driver defaults for beta 3:
> Alameda Seaplane's park-and-walk goes from 6 to **12 min**, and a new
> **boarding-line allowance of 8 min** applies to drivers on its weekday
> commute-hour boats. Both numbers come from one real trip, so they stay
> UNVERIFIED tuning until more trips are timed
> ([ideas.md](../ideas.md#calibrating-when-to-leave-from-real-trips)).
>
> **Built:** the fixtures, the three engines (TypeScript, Kotlin, Swift), the
> region config, the table format (`line`, optional, written by the
> precompute) and the wiring on Apple, Android and the web, and the table
> was re-shipped with Seaplane's 12 and its `line` (`tt-261205-3fe2c72e`), so
> the apps' bundled table and the web's bundle say the same. The three
> platforms still have to be released together. Built pending an owner
> answer: D2, D3 and D5. See
> [What is built, and what ships later](#what-is-built-and-what-ships-later).

### The evidence

One weekday morning. A rider a short drive from Alameda Seaplane (6–10
minutes) took the 7:25 AM boat and left **29 minutes** before it. Beta 2 said
`Leave in 12 min` at that moment: a 17-minute plan. The rider's judgment was
that the app was far too late, because a driver still has to find a space,
walk from the lot and stand in the boarding line. It was a Monday, when the
lot is free; Tuesday to Thursday parking is paid and the lot fills.

### How a drive plan is built today (beta 2)

| Path | Minutes to the gate | Where the parking number comes from |
|---|---|---|
| A commute window, `Drive`, "Does that include parking and walking to the gate?" **No, add minutes** | typed drive + the rider's `Parking and walk` | The editor's stepper. It starts at **5 on every platform and at every terminal** (`DEFAULT_PARKING_MINUTES` on the web, `parkingMinutes = 5` in both apps), never at the terminal's value. |
| The same, **Yes** (or not answered) | the typed minutes, as they are | Nowhere: the minutes are the rider's own total. |
| The same, with location on | the typed total while it fits the band (`lo ≤ T ≤ hi`), else `max(T, hi)` | The band's `hi` takes the rider's own parking when they gave one, else the table's `parkAndWalkMinutes`. |
| Browsing with `Getting there: Drive` and a usable band | `max(10, hi)`, `hi = hiC + parking + agePad 3 + approachDelay` | The `Parking and walk to the gate` stepper in Settings if the rider set it, else the table's `parkAndWalkMinutes`. |
| Browsing with no band (switch off, not near, no fix) | the generic browse minutes (10) | Nowhere. |

Then every path subtracts the margin (5 by default). So the table's
per-terminal number reaches only a **band**. A typed commute never sees it.

**The real trip, reproduced** (scratch test against the shipped table,
7:25 from Seaplane, now 6:56):

- A typed commute, `Drive 6 min + 6 min parking + 5 min margin` (17
  minutes): `Leave in 12 min`, leave by 7:08. This is what beta 2 said, so
  the trip went down the typed path (pinned as `line-real-trip-beta2`).
- The same with the editor's default 5: `Leave in 13 min`.
- A drive whose 10 minutes include parking: `Leave in 14 min`.
- Location could not have helped that commute: its 12 minutes sit inside
  the band (about 3–23 from 3 to 4 km away), so the typed minutes stay.
- Browsing by car from the same places, the band alone already gives 18–26
  minutes (`hiC` 9–17 + 6 + 3), so leave by 6:54–7:02. With 12 in place of
  6 that is 24–32.

### The rule

1. **Parking at Seaplane.** `parkAndWalkMinutes` 12 (was 6), in
   `service/src/regions/sfbay.ts`. It reaches riders through the table, so
   it changes a drive band's `hi` and the Settings stepper's starting
   value. A parking number the rider typed still wins everywhere, as today.
2. **The line.** A terminal may list boarding-line windows:

   ```ts
   line: [{ minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30" }]
   ```

   - `days` are ISO weekdays (Monday = 1). `from` and `to` are
     terminal-local `HH:MM`, both inclusive, to the minute.
   - A sailing is in a window by its **scheduled** departure, read on the
     terminal's own clock. An estimate never moves a boat in or out, so a
     delay never adds or removes the allowance.
   - With several windows, the largest matching `minutes` applies.
   - **Seaplane: 8 min, weekday departures 6:00–9:30. Every other terminal:
     none**, until there is evidence. Fixed hours were chosen over reading
     "busy boats" from the timetable: they are simple, visible in one line
     of config, and a schedule change can't silently move them. Holidays on
     a weekday keep the allowance (it only makes a leave-by earlier).
3. **Drivers only (recommended, built).** The line is the same for a walker,
   but the evidence is a driver's, the decision is about driver defaults,
   and a walker's minutes are their own with the margin already on top.
   Adding 8 minutes to every commuter's answer with no control would be
   fussy. Applying it to every mode is
   [owner question D1](#owner-questions-driver-defaults).
4. **Where it is added: wherever the app adds a parking allowance.**

   ```
   lineMinutes(plan, sailing, fromDriveBand) =
     0   unless  plan.mode = drive AND plan.parkingMinutes > 0     ← the rider gave the drive alone
              OR fromDriveBand                                      ← this leave-by comes from a drive band
     else the largest minutes of the windows the sailing is in      (0 when none)

   leaveBy = effectiveDep − (basis + lineMinutes + marginMinutes) minutes
   ```

   - `fromDriveBand` is true for a sailing evaluated on a from-here basis
     (`basis > T`, departs today) while `here.mode` is `drive`. The band's
     minutes include parking, so the line belongs on top.
   - **Never double counted.** A drive whose minutes "include parking and
     walking to the gate" is the rider's own door-to-gate total: no line,
     on any boat. The same for an unanswered parking question, a parking
     of 0 (a drop-off), a walker, a bike, transit, browsing on the generic
     minutes, and Woodstock.
   - Other days use it too: tomorrow's 7:25 is a commute-hour boat
     (`Next: tomorrow 7:25 AM ferry · leave by 6:56 AM`).
   - **`near` is decided without the line.** The typed answer that decides
     `near` is the plan's with `line` taken off: the same sailing, at the
     same instant, as for a plan with no line. Otherwise the line would
     pass the typed leave-by 8 minutes sooner, `near` could turn off (the
     next boat more than 90 minutes out), the hold would drop, and a
     later boat's leave-by would get **later** than without a line
     (pinned by `line-near-hold-never-later`, beside
     `line-near-hold-without-line` and `line-near-no-hold`). The hold, its
     key and `candidate(band)` are unchanged: the line is never part of
     `T`, the band or the hold. So for up to those 8 minutes the board can
     be near while the answer is already the next boat; that is what the
     same plan without a line does a few minutes later.
   - Reach classes are unchanged. `cannot` still compares the running
     bound with `retainUntil`; neither the margin nor the line is in that
     test.
5. **The margin** is unchanged and still added last. The line is time in
   the queue; the margin is the rider's own cushion.
6. **Conservative (invariant 4).** A plan with a line is never later than
   the same plan without one, for any sailing, and a plan with no `line`
   (every existing fixture) is unchanged. It holds because `near`, the
   hold and the basis are all decided without the line (rule 4), so each
   sailing's leave-by is the line-less one minus its own allowance.

### The rider's own numbers

- **Parking** stays the rider's to change, as today (the commute editor's
  stepper; `Parking and walk to the gate` in Settings for browsing).
- **The line gets no control (recommended, built).** One more stepper for
  a provisional number is fussy. A rider who finds the plan too early can
  say their minutes include parking (their own total, no line). The
  commute model's `Arrive early` buffer
  ([commute-model.md](commute-model.md#the-buffer)) is the control for
  this later; when it ships, the line allowance becomes its starting value
  at such a terminal rather than a second number.
- **The reminder sheet.** The stepper's default carries the line once, so
  an alert set from the sheet fires at the main screen's leave-by:

  ```
  base    = armed?.accessMinutes ?? T + lineMinutes(plan, sailing, false)
  B       = held.basisMinutes + lineMinutes(plan, sailing, here.mode = drive)     (when B applies, as before)
  minutes = B ≠ none ? max(base, B) : base
  ```

  Armed minutes take nothing more: the rider kept them, line included.
  There is no new caption on the sheet. Whatever the rider steps to is
  theirs.
- **The commute editor's help lines** (platform text, the same words on
  Apple, Android and the web; **draft copy, owner to confirm**), only at a
  terminal with approved driver defaults and only for a drive with its
  parking apart:
  - `WhenBoat’s usual for Alameda Seaplane is 12 min.` while the rider's
    own parking is under the terminal's usual. It is how a rider with a
    saved commute learns the number: nothing rewrites theirs (D3).
  - `Busy boats from Alameda Seaplane get 8 min more for the boarding
    line.` while that parking is above 0, which is when the engine adds
    it. Android's total then names both plans (`You'll leave 21 min before
    departure, 29 min before a busy boat.`).

  The word "provisional" is in no UI string. `Settings > From where you
  are` says nothing about the line on any platform: the footnote names it.
  `reconcile` and `deliver` use the saved minutes and never see a line.

### Text (engine strings)

The plan segment of the footnote names the **answer's sailing's**
allowance, just before the margin. Minutes only, so 12 h and 24 h read the
same. Nothing is added when it is 0, or when there is no answer's sailing.

| Where | Display | Spoken |
|---|---|---|
| typed, a drive with its parking apart | `Drive 4 min + 12 min parking + 8 min line + 5 min margin` | `Drive 4 minutes, plus 12 minutes' parking, plus 8 minutes for the line, plus 5 minutes' margin` |
| from a drive band | `11–21 min drive from here + 8 min line + 5 min margin` | `11 to 21 minutes' drive from here, plus 8 minutes for the line, plus 5 minutes' margin` |
| one minute | `… + 1 min line + …` | `…, plus 1 minute for the line, …` |

The headline, detail, rows and notes need no new words: each row's
`leave 6:56` already comes from its own leave-by, so a commute-hour boat
and the 10:00 can differ in the same list. The footnote speaks for the
answer's boat only.

### Data and API

- **Region config** (`TerminalAccess` in `service/src/regions/types.ts`):
  optional `line: LineWindow[]`. It is part of the access object, so it is
  in the table's version hash.
- **Travel table** (the JSON inside `sfbay-travel.deflate`): a terminal may
  carry `line`, written after `crossingDelayMinutes` and left out when the
  terminal has none. `apiVersion` stays **1**: the field is optional, a
  reader that doesn't know it ignores it, and a table without it means "no
  allowance". `checkTable` (and the web's `parseTravelTable`) refuse a
  malformed window, like any other damage.
- **Engine.** `Plan` gains optional `line: { timeZone, windows } | null`;
  `Evaluated` gains `lineMinutes`. New pure functions, pinned by fixtures:
  - `lineMinutes(plan, scheduledDeparture, fromDriveBand)` (labels
    `lineMinutes`);
  - `planLine(table, terminal, timeZone)`: the plan's `line` for a board
    from `terminal`, or null (travel `line`);
  - `footnotePlan(plan, lineMinutes)` (labels `footnotePlans`).
- **No service API change.** The OpenAPI contract, day files, boards and
  the timetable snapshot are untouched.
- **Fixtures:** scenarios `line-real-trip-beta2`, `line-real-trip`,
  `line-rider-parking-kept`, `line-midday-boat-none`,
  `line-own-total-none`, `line-walker-none`, `line-here-drive`,
  `line-tomorrow`, `line-near-hold-without-line`,
  `line-near-hold-never-later`, `line-near-no-hold`,
  `line-window-typed-plan`, `line-window-typed-plan-no-line`; reminders `sheet-line-*` and `remind-target-line`. The
  pinned real trip: at 6:56, a 29-minute plan (`Drive 4 min + 12 min
  parking + 8 min line + 5 min margin`) says **`Leave now`** for the 7:25,
  where beta 2's plan said `Leave in 12 min`. The pinned plan's 4-minute
  drive is the decision's arithmetic (29 minutes), not what the rider
  typed: see D2. The track's expectations for these thirteen boards are
  pinned in `track/cases.json` too. The rule is in the motion spec
  ([§2.2](../design/studies/motion/spec-draft.md#22-from-time-to-position),
  "The buoy with a boarding line"): the buoy is the primary's leave-by, so
  it sits earlier by that boat's line minutes; the line is never in `T` or
  the window (`line-window-typed-plan` is the board where counting it
  would change the window), and no boat or boarding label moves. One
  layout rule came with it: a boat past its own leave time is never drawn
  short of the buoy (pose 5 there, owner question D10 below).

### What is built, and what ships later

- **Built and tested:** everything under Data and API above, and the
  platform wiring:

  | | Where the numbers come from | Reaches | Changes for riders |
  |---|---|---|---|
  | Apple | The bundled travel table, copied into the shared settings (`DriverDefaults`) | main screen, widgets, the watch, App Intents, the heads-up, location on or off | with the next app release (the table was re-shipped 2026-12-07) |
  | Android | The bundled travel table, read once per process (`DriverDefaultsCache`) | main screen, widget, tile, timetable, the heads-up, location on or off | with the next app release (the table was re-shipped 2026-12-07) |
  | Web | `web/src/data/sfbay-driver-defaults.json`, bundled from the region config (the table loads only with the location switch on) | the board, its sheet and timer | at the next web deploy |

  These are three mechanisms for owner question D5, built pending the
  owner's answer. The service's `test/unit/driver-defaults.test.ts` holds
  them together: the web bundle must equal the region config, and the
  shipped table must equal it too, or be exactly the older numbers the
  test records as waiting for a re-ship (none since 2026-12-07; it also
  pins that no terminal a Golden Gate Ferry pair leaves from has a line).
- **The commute editor** on all three starts `Parking and walk` at the
  terminal's usual minutes **only at a terminal with approved driver
  defaults**, read as "it lists a line": Alameda Seaplane (12). Every
  other terminal keeps the 5 it always had; its `parkAndWalkMinutes` is
  still only the band's number (D3, D4). New answers only, earlier only,
  and a saved number is never rewritten.
- **Merge checklist. The web must not deploy ahead of the apps: step
  6.** Steps 1 to 5 were done on
  2026-12-07 (merged onto the Golden Gate Ferry table, rebuilt as
  `tt-261205-3fe2c72e`, shipped with `--field-checks-open`); **step 6 is the
  owner's and is open**:
  1. Merge after the travel-table branch.
  2. Rebuild the table from the new config (`npm run travel`, then
     `ship`): the access object changed, so the version changes.
  3. That rewrites the three byte-identical copies of
     `sfbay-travel.deflate` and `sfbay-travel.json`
     (`apple/WhenBoat/Resources/Travel/`,
     `android/app/src/main/assets/travel/`, `web/public/data/`), the web's
     `web/public/data/sfbay-travel-table.json`, and the committed
     provenance `service/travel/sfbay-travel.json`.
  4. Empty `SHIPPED_BEFORE_RESHIP` in
     `service/test/unit/driver-defaults.test.ts` (it fails until then, on
     purpose).
  5. Run `make fixtures` only if `build.mjs` changed in the merge, then
     `verify.sh all`; re-record no golden unless a test says so (the
     Android and web tests use demo tables and the bundle, not the shipped
     table).
  6. Release Apple, Android and the web together.

  A released app still carries the table it shipped with (6, no `line`,
  which every reader takes as "no allowance"), so a web deploy ahead of
  the apps would put the web 8 to 14 minutes earlier than them at
  Seaplane: hence step 6.
- **What an existing rider gets** (say so in the release note): a saved
  drive commute with its parking apart gains only the line, 8 minutes
  earlier on weekday boats from 6:00 to 9:30 (`line-rider-parking-kept`:
  leave by 7:00 for the 7:25, not 6:56). A saved drive whose minutes
  include parking, or whose parking question was never answered, **does
  not change at all**. Only a commute set up after the release starts at
  12. The editor's `usual` line is the one thing that tells the others.
- **Not built:** a driver browsing with no location band still gets the generic 10 + 5 at
  Seaplane at 7 AM, with no parking and no line (D7).

### Owner questions (driver defaults)

- **D1. Every mode, or drivers only?** Built: drivers only. The other
  choice adds the line to every plan at that terminal and hour, including
  a walker's typed minutes.
- **D2. The real trip's exact minutes (open, decide before release).** The
  rider who reported the trip does **not** get "about 6:56" from this
  build. Their saved commute (`Drive 6 min + 6 min parking`) gains only
  the line: 25 minutes, leave by 7:00, `Leave in 4 min` at 6:56 (pinned
  as `line-rider-parking-kept`). If their 12 minutes were saved as
  including parking, nothing changes: still `Leave in 12 min`. A commute
  set up afresh with a 6-minute drive is 6 + 12 + 8 + 5 = 31 minutes,
  leave by 6:54. The 29 minutes the decision quotes needs a 4-minute
  drive, or parking 10, or a line of 6. Which of 12 and 8 should give, or
  is 31 fine?
- **D3. Existing commutes and the editor's start (built pending the
  owner).** Built: new answers start at the terminal's value, at Seaplane
  only; a saved number is never rewritten; one calm line in the editor
  names the usual while the rider's own is under it. Two things to decide:
  - **Raise saved parking?** Option (a): at Seaplane, raise a saved
    parking that still equals an old default (5, or the 6 a band showed)
    to 12, earlier only. It would give the reporting rider 6:54 without
    their doing anything, but it rewrites a number a rider may have
    chosen. Option (b), built: never rewrite, show the `usual` line, and
    say in the release note that existing drive commutes move 8 minutes,
    or 0 for a drive that includes its parking.
  - **Other terminals.** Should the editor also start at the other
    terminals' `parkAndWalkMinutes` (15 at the Ferry Building, 10 at
    Oakland and Vallejo, 8 at Harbor Bay, 6 at Main Street, Bohol Circle
    and Richmond; all were 5)? An earlier build did; it went beyond the
    approved decision, so it is held to Seaplane until the owner says.
- **D4. The other terminals' parking** (proposed, **not changed**):

  | Terminal | Today | Proposed | Why |
  |---|---|---|---|
  | harbor-bay | 8 | 12, and the same 8-minute weekday-morning line | The closest match to Seaplane: an Alameda commuter lot whose boats leave in the same peak. Clearly comparable, but there is no trip from it yet. |
  | main-street-alameda | 6 | 10 | A commuter lot with overflow parking farther from the gate. Six assumes a space by the ramp. |
  | richmond | 6 | 8 | A large lot; the far rows are a real walk. |
  | alameda-bohol-circle | 6 | 8 | Street parking only (the dock has no lot). |
  | vallejo | 10 | 12 | A parking structure and a plaza to cross. |
  | south-san-francisco | 5 | 6 | Small lot at the gate; low only by a minute. |
  | mare-island | 4 | 5 | The same. |
  | oakland, jack-london-water-shuttle | 10 | keep | Garage parking a few blocks away; already cautious. |
  | sf-ferry-building | 15 | keep | Already the most cautious. |

  All are guesses from the layout (UNVERIFIED): time one trip at each
  before changing any.
- **D5. Where the line lives (built pending the owner).** Built: the
  region config is the source; the apps read it from the bundled travel
  table (Apple copies it into the shared settings for widgets and the
  watch; Android reads the table's few numbers once per process), and the
  web bundles a small JSON from the same config. So the apps move with an
  app release and the web with a deploy, held together by the merge
  checklist and one test. The other choice is the terminal catalog: one
  mechanism, reaches every surface with a service deploy and no app
  release, at the cost of an API change.
- **D6. Paid-parking days.** Tuesday to Thursday the lot fills. The format
  can already say so (a second window, the larger wins). Raise those days
  once there is a timed trip?
- **D7. A driver who only browses.** With `Getting there: Drive` and no
  location band (switch off, not near, no fix) the plan is the generic
  10 + 5 at every terminal, Seaplane at 7 AM included: no parking, no
  line. It is the least cautious drive path and short of "cautious for
  drivers by default". Not changed here; should browsing by car take the
  terminal's parking and line without a band?
- **D8. The editor's line hint and the leg's hours** (review 2026-12-07,
  not changed). `Busy boats from Alameda Seaplane get 8 min more for the
  boarding line.` shows under any drive leg that leaves Seaplane with its
  parking apart, whatever that leg's hours. A reverse commuter (work at
  Seaplane) sees it under an evening leg whose boats are never in
  6:00–9:30, so the 8 minutes it names are never added. The answer and
  the footnote are right; only the hint over-promises. Options: show it
  only when a line window overlaps the leg's hours and days (all three
  platforms), or put the hours in the sentence. The copy is draft either
  way (D3).
- **D9. Rows with and without the line** (review 2026-12-07, not
  changed). The footnote names the line only for the answer's boat, while
  the rows under it mix boats that carry it and boats that don't, with no
  mark: the weekday 7:00 reads `leave 6:31` and Saturday's 7:00 reads
  `leave 6:39`, and after the last commute-hour boat's leave-by the
  footnote drops ` + 8 min line` while that boat's row was computed with
  it. Every number is right and never later than the plan supports; a
  rider just can't see why two like departures differ. Accept as is, or
  should the engine mark the rows whose leave-by includes the line (new
  engine strings and fixtures)?
- **D10. The track when the buoy steps back** (review 2026-12-07; built
  on one reading, pending the owner). When the answer moves from a boat with the
  line to one without, the buoy steps toward the pier and the boat just
  missed is still more steps out than it. It is now drawn just past the
  buoy until its steps catch up, never before it. The options are in the
  motion spec,
  [question 27](../design/studies/motion/spec-draft.md#14-owner-questions).

## Bike

> **Owner request 2026-12-07: bike timing to the terminal, estimated from
> where you are exactly like walk and drive.** The band from the table, the
> pace and the buffer, the terminal picked for you, On my way with location
> (the iPhone Live Activity and the Android trip notification), the widgets'
> usual time and the web board. It is for people who ride to the ferry, so
> it has to feel right to them: the ride's own minutes, a minute to wheel
> the bike aboard, no car-park arithmetic, and never a walker's or a
> driver's figure in its place.
>
> **Built: all of it.** This section, the fixtures (`service/fixtures/`,
> listed under [Fixtures](#fixtures-bike)), the engines (TypeScript,
> Kotlin, Swift), the region config, the pipeline, the table **`tt-261205-c541f28d`**
> (shipped `--field-checks-open`: no timed ride exists yet) and the platforms'
> screens, on the default decisions B1 to B6 below, each of which is also
> an [owner question](#owner-questions-bike). Every number in this section
> is UNVERIFIED tuning, and `bikeBoardingMinutes` is PROVISIONAL, until
> timed rides replace them (none of the 10 owner-timed rides exists).

### Decisions (built as the defaults; each is an owner question)

- **B1. The bike comes aboard.** Bikes ride free on San Francisco Bay Ferry
  and Golden Gate Ferry (the owner's statement; each operator's current
  policy and its capacity per boat are UNVERIFIED, and capacity is not
  modelled). So the ride ends where bikes board, and the
  only extra is getting the bike there:
  - **Bike access points** per terminal, in the region config: where bikes
    board (a bike gate or the bike line's entrance). **Default: the walk
    gates**, so every terminal has bike points with no new survey.
  - **`bikeBoardingMinutes`** per terminal: dismount and wheel the bike to
    the bike line. **Default 1, PROVISIONAL.** It is added to the bike
    band's lower and upper bounds, as drop-off and parking are to a
    drive's.
  - **No lock-up option in v1.** A rider who locks the bike at the terminal
    and walks on has a walk to the gate the table doesn't know; they pick
    `Bus or another way` and type their minutes (question B1b).
- **B2. Routing: GraphHopper's own bike model.** The realistic profile
  `bike` is the built-in `bike.json` plus `no_private_bike.json` and
  `no_ferry.json`: it keeps one-ways and bike access, pushes where OSM says
  to dismount, and never crosses a bridge span bikes may not use (there is
  no such edge in a bike tree, so no bridge box is needed). The lower-bound
  profile `bike_lo` is a fast rider: a constant 25 km/h (an e-bike's
  assisted speed, UNVERIFIED), `distance_influence: 0`, every way a bike may
  use in either direction, private ways allowed, like `foot_lo` and
  `car_lo`. **Hills:** the local GraphHopper setup has no elevation (the
  committed config sets no `graph.elevation.provider`, and the built graph's
  encoded values include no slope), so the climb is **UNVERIFIED** and the
  upper bound is padded instead (`hillFactor` 1.5, below). Adding elevation
  needs a download (SRTM or CGIAR tiles) and is question B2b.
- **B3. The table: an optional bike layer, `apiVersion` stays 1.** See
  [Format (bike)](#format-bike). Old app builds (beta 2 and 3) and every
  older reader keep working; `TRAVEL_VERSION` goes to 5 (6 since the
  [review](#review-2026-12-07-the-first-bike-table)); the graph is built
  in a **fresh folder**, `graph-travel-v5` (the existing `graph-travel` is
  never deleted). Attribution is unchanged: `© OpenStreetMap contributors`.
- **B4. Bike is a choice wherever the rider says how they get there.**
  `Getting there` gains **`Bike`** (SF Symbol `bicycle`, Material
  `directions_bike`), listed second, after `Walk`; `Bike, bus or another
  way` becomes **`Bus or another way`** (its stored id, `other`, is
  unchanged). A rider whose saved commute rode a bike **keeps their own
  minutes**: migration already marks that terminal `ownTime`
  ([commute-model.md section 8](commute-model.md#8-migration-from-todays-commutes)),
  and the estimate replaces them only when the rider taps `Use WhenBoat's
  estimate` on its row (pinned by `migration` `bike-legs-keep-their-minutes`
  and `pace` `usual-bike-own-time`). Engine strings, in the place of the
  walk's and drive's: `4–9 min bike ride from here`, `Can't bike to the 5:20
  ferry in time`, `can't bike there in time`, and the existing typed
  `Bike 12 min + 5 min margin` and `Leave by 5:00 · 5:20 ferry`.
- **B5. Woodstock offers Bike too.** The water shuttle carries bikes, and
  Woodstock's `Getting there` is the same list as WhenBoat's (one shared
  settings section on Apple and one list on Android, from `pace/cases.json`
  `gettingThere`; the Android list is UNVERIFIED), so adding Bike there is
  the same one line. Both docks get
  bike layers like every terminal.
- **B6. Docs.** This section; commute-model.md and live-activity.md where
  they list modes (amended in the same change). When the platforms are
  built: the privacy pages say "walk, bike or drive" where they enumerate
  (nothing else changes in substance: it is the same on-device estimate),
  the platform pages, and [ideas.md](../ideas.md) moves bike timing to built
  and keeps the bike-rack capacity ideas as ideas.

### Region config (bike)

`TerminalAccess` (`service/src/regions/types.ts`) gains two optional fields,
so it is in the table's version hash:

```ts
"oakland": {
  walk: [ … ],
  bike: null,                 // null or absent: the walk gates (B1). Else AccessPoint[] from the allowed sources (osm, survey, gtfs)
  bikeBoardingMinutes: 1,     // dismount and wheel the bike to the bike line. PROVISIONAL (B1); absent: 1
  …
}
```

- Every tabled entry gets a bike layer, `slug@source` entries included.
  **Angel Island's is 254 in every cell** (`bike: []` in the region
  config): neither bike profile snaps anywhere on the island in the local
  graph (both snap the dock 1.2 km away, on the Tiburon shore). Bikes are
  allowed on the island's perimeter road and riders bring them on the
  boats, so this is a gap, not a rule; the likely cause is GraphHopper's
  `prepare.min_network_size` 200 dropping the island's small bike network,
  or its OSM bicycle tags (UNVERIFIED, owner question B13). Bike there
  keeps the usual time, as at a terminal with no table.
- Placeholder `bikeBoardingMinutes`: **1 at every terminal**, PROVISIONAL.
  The Ferry Building's gates and Larkspur's long pier may need 2 (owner to
  time one boarding at each).

### Format (bike)

Additive inside `apiVersion` 1, like `line`:

```json
"oakland": {
  "e6PerKm": [8994, 11381],
  "dropOffMinutes": 2, "parkAndWalkMinutes": 10, "approachDelayMinutes": 0, "crossingDelayMinutes": 2,
  "bikeBoardingMinutes": 1,
  "walk":  { … },
  "drive": { … },
  "bike":  { "pointsE6": [[lat, lon], …], "originE6": [lat, lon], "stepE6": [2250, 2847], "rows": 64, "cols": 64, "unit": 1, "lo": "<base64>", "hi": "<base64>" }
}
```

- **`bike`**: a layer of the usual shape. Cells in **minutes** (`unit` 1),
  as drive; `lo` is the reach bound from `bike_lo`, `hi` the realistic ride
  with its pads. `pointsE6` lists the bike points (several, like walk
  gates), used only for the straight-line floor. Grid `BIKE_GRID`: 64 × 64
  cells of about 250 m, a 16 km square (±8 km) centred on the terminal
  (UNVERIFIED coverage, question B9). The codes 254 and 255 mean what they
  mean in every layer.
- **`bikeBoardingMinutes`**: an integer ≥ 0, written after `line` (or after
  `crossingDelayMinutes` when there's no line), and present exactly when
  `bike` is. Key order: `e6PerKm`, the four minute fields, `line`?,
  `bikeBoardingMinutes`?, `walk`, `drive`, `bike`?.
- **Why `apiVersion` stays 1.** Every reader already shipped ignores a key
  it doesn't know, checked in the code: the web's `parseTravelTable`
  (`web/src/lib/client/travel-table.ts`) checks the fields it knows and
  passes the object through; Swift's `TravelTerminal.init(from:)` reads a
  keyed container of its own `CodingKeys`; Android decodes with `WireJson`
  (`ignoreUnknownKeys = true`, `android/app/.../data/Json.kt`). Beta 2 and 3
  carry their own bundled table and never read a newer one; the web board
  and the plain copies on whenboat.com get the new file, and an older board
  script still in a browser reads walk and drive exactly as before.
- **New readers:** mode `bike` with no `bike` layer at that terminal is
  `off(noTable)` (a table built before bike), never a walk or drive figure
  (`travel` `bike-no-layer-no-table`). `checkTable` (service) and
  `parseTravelTable` refuse a terminal with `bike` but no
  `bikeBoardingMinutes` or the other way round, a bike layer whose `unit`
  isn't 1 or whose grid isn't `BIKE_GRID`, and the usual code mismatches.
- **Size:** bike adds 16 × 4,096 × 2 bytes before base64. Scaled from the
  built table (123,511 B deflated for 16 entries), about 165–190 KB in all,
  under the 200 KB budget (UNVERIFIED until the build; question B10).
- **Version:** `TRAVEL_VERSION` 5 (6 since the review's straddle rule). The hash already covers every config and
  custom-model file and every constant, so `no_private_bike.json`,
  `bike_lo.json`, the bike constants and the bike access points all move the
  version; the built-in `bike.json` is pinned by the jar's sha1.

### Routing and the precompute (bike)

```yaml
graphhopper:
  graph.location: graph-travel-v5                       # a fresh folder (new encoded values); never delete graph-travel
  graph.encoded_values: …the walk and drive list…, bike_access|block_private=false, bike_average_speed, bike_priority, bike_road_access, bike_network, roundabout, get_off_bike, smoothness
  profiles:
    - { name: bike,    custom_model_files: [bike.json, no_private_bike.json, no_ferry.json] }
    - { name: bike_lo, custom_model_files: [bike_lo.json, no_ferry.json] }
  profiles_ch: [ …, { profile: bike }, { profile: bike_lo } ]
```

The exact encoded values the 11.1 built-in `bike.json` needs are
UNVERIFIED (the import fails loudly when one is missing). The two new files:

- `no_private_bike.json`: `{"priority":[{"if":"bike_road_access == PRIVATE","multiply_by":"0"}]}`.
- `bike_lo.json`: `{"distance_influence":0, "priority":[{"if":"!bike_access && !backward_bike_access","multiply_by":"0"}], "speed":[{"if":"true","limit_to":"25"}]}`.
  The `backward_` form (both directions, so a one-way never lengthens the
  lower bound: a rider may walk the bike against it) is UNVERIFIED syntax in
  11.1; if it isn't accepted, `bike_lo` keeps one-ways and the reach's
  `− 1` and the 30 km/h straight line stay the only slack (validation
  checks `reach ≤ truth`).

Steps, as walk's and drive's:

1. **Snap check** of every bike point under `bike` and `bike_lo` (25 m).
2. **Trees:** one `/spt` per bike point per profile, `time_limit=3600`
   (seconds: an hour at 25 km/h is far beyond ±8 km). About two calls per
   walk gate (UNVERIFIED count).
3. **Ferry check, samples, presence and fill** as walk's, with a 50 m
   `/route` lattice (UNVERIFIED, between walk's 25 m and drive's 125 m).
4. **Bike cell** (per point, then combined like walk's gates: `lo` min,
   `hi` max, 254 if any point gives 254):
   - no presence: `255`;
   - presence but no `bike` sample, or any sample within 5 min of the time
     limit: `254`;
   - `lo = max(0, floor(min t_lo / 60 s) − 1)` from `bike_lo` (the −1 covers
     the cell);
   - `hi = ceil((hillFactor × max t_bike + 75 s) / 60 s)`, `hillFactor` 1.2
     with no elevation (UNVERIFIED, B2b and B7), 75 s half a cell's diagonal
     (177 m) at about 8.5 km/h, a rider wheeling to the street; `hi > 253`
     gives `254`. The first bike table used 1.5 and 150 s: its upper bound
     read as walking pace beside the terminals (see the review below).
     GraphHopper's own pushing sections (a dock approach OSM says to walk)
     are in `t_bike` already, so they are scaled by the factor too
     (UNVERIFIED how much that adds at the Ferry Building).
   - **Straddle:** a cell whose own `bike` rides differ by more than
     `straddleS` 480 s (the realistic tree's largest time in the cell minus
     its smallest, the 40 m margin included) is `254`. Such a cell holds two
     pieces of network a short ride apart only by a long way round, such as
     both shores of the Oakland estuary at the Jack London and Bohol Circle
     docks: its `lo` would come from one shore and its `hi` from the other.
     A 250 m cell with its margin is under 0.5 km across, about 2 min at
     GraphHopper's bike speeds and 6 min wheeled (UNVERIFIED). Walk cells
     (125 m) keep their own barrier rule; drive is unchanged.
   - No bridge boxes: a toll bridge with a bike path (the Bay Bridge's east
     span to Yerba Buena Island; the Richmond–San Rafael path, its status
     UNVERIFIED) is ridden as OSM maps it.
5. **Validation:**
   - graph consistency per terminal for bike, with `bike` for `hi` and
     `bike_lo` for `lo` and reach, against the same targets;
   - **ground truth:** at least 10 owner-timed rides (UNVERIFIED count),
     including climbs (Vallejo, Sausalito, Tiburon, San Francisco) and both
     Woodstock docks; `reach ≤ truth`, `lo ≤ truth` and `hi ≥ truth` for an
     everyday rider;
   - **landmarks** (two-sided, UNVERIFIED): Bohol Circle dock →
     `jack-london-water-shuttle` by bike is a band whose reach is ≥ 5 min
     (through the Posey Tube or round by a bridge, never the 650 m straight
     line; whether OSM lets bikes use the tube's walkway is UNVERIFIED);
     Treasure Island → `sf-ferry-building` by bike is `off(noRoute)`; a
     point 150 m inland on each terminal's own shore has bike `hi` ≤ 6 min.
   - `ship --field-checks-open` names the open bike ground truth like the
     walk's and drive's.
   - **Across the water (CI, no routing):** `bikeShoreProblems` fails a
     table with a bike cell at `lo` 0 and `hi` 12 min or more that holds a
     walk cell (its centre in the bike cell) needing 1.5 km or more: a cell
     the straddle rule missed. A `lo` of 1, or a short `hi`, is not tested:
     `bike_lo` honestly takes ways a walker can't (the Cross Alameda Trail
     at Seaplane Lagoon is 0.5 km by bike and 1.8 km on foot).

### Lookup (bike)

The same integer rule as walk and drive, with bike's own minutes (pinned by
`travel/cases.json` `lookup`, the `bike-*` cases):

```
reach = max(loC, floorDiv(crowM, 500))                                     the table's fast-rider bound; 30 km/h in a straight line
lo    = reach + bikeBoardingMinutes
hi    = hiC + bikeBoardingMinutes + agePad + crossingDelayMinutes          trains block a bike as they block a walker
then  lo = max(lo, reach); hi = max(hi, lo)
crowReach (confident) = floorDiv(crowM, 500)
floorMinutes (commute-model.md) = min(hi, reach + bikeBoardingMinutes + agePad + crossingDelayMinutes)
```

- Parking, drop-off and the approach delay are a drive's and are never
  read; the rider's parking stepper never reaches a bike band.
- `notEstimated` is now `transit` and `other` only.

| | bike |
|---|---|
| `maxAge` | 90 s (as drive: a rider covers ground fast) |
| `agePad` | 3 min (k 2) |
| future tolerance | 5 s |
| `moving` cutoff | speed > 12.0 m/s (43 km/h: a car or a train, not a bike) |
| `maxRadius` | 600 m (accuracy ≤ 300 m) |
| `maxSpread` | 30 min |
| `noNetPad` | 2 min |
| reach pace | table `lo` (`bike_lo`, 25 km/h), straight line 30 km/h |
| label lower | reach + `bikeBoardingMinutes` |
| upper | table `hi` (realistic ride × hill factor + cell pad) + boarding + age pad + crossing delay |
| `confident` | as walk and drive |

All of it UNVERIFIED tuning (question B7).

### Engine rules and strings (bike)

Everything in [Engine rules](#engine-rules) holds with `mode` `bike`: the
horizon, the hold (its key includes the mode), the reach classes and
`cannot`, the other-end rule, the footnote and the reminder sheet. Bike
never takes the driver's boarding line (`lineMinutes` is a drive's).

| Where | h12 display | Spoken |
|---|---|---|
| band label | `4–9 min bike ride from here`; equal `8 min bike ride from here`; `1 min bike ride from here`; lo 0 (only with `bikeBoardingMinutes` 0) `up to 6 min bike ride from here` | `4 to 9 minutes' bike ride from here`; `8 minutes' bike ride …`; `1 minute's bike ride …`; `up to 6 minutes' bike ride …` |
| band label, held | `4–9 min bike ride from where you were at 4:40` | `… at 4:40 PM` |
| footnote plan, band | `11–21 min bike ride from here + 5 min margin` | `11 to 21 minutes' bike ride from here, plus 5 minutes' margin` |
| note 2, cannot | `Can't bike to the 5:20 ferry in time` | `Can't bike to the 5:20 PM ferry in time` |
| row, cannot | `can't bike there in time` | the same |
| reminder sheet, cannot | `Can't bike to the 5:20 PM ferry in time` | |
| typed plan (unchanged) | `Bike 12 min + 5 min margin` | `Bike 12 minutes, plus 5 minutes' margin` |

The commute model's forms ([commute-model.md section 3](commute-model.md#footnote-engine-strings)):
`9 min bike ride from here`, `8 min bike ride from here at your pace`,
`at least 7 min bike ride from here`, `9 min bike ride from where you were
at 4:40`, `Your usual 10 min bike ride`. On the way
([live-activity.md](live-activity.md)): `Can't bike to the 5:20 ferry in
time`, short `Can't bike to the 5:20`, alert title `Can't bike to the 5:20
PM`.

### The commute model and On my way (bike)

- **`Getting there`** gains `bike`. `chooseMode`: bike → the bike band when
  it is usable, else **none** (the usual time): never the walk or the drive
  figure, as `drive` never falls back to the walk. Walk and Drive never
  read the bike band. Bike is one of the four glyphs in the main screen's
  `Getting there` row ([mode-picker.md](../design/mode-picker.md)), which
  replaced `Not walking?` on every platform (the engines' `askMode` went
  with `Walk or drive` in 1.1).
- **The usual time** learns from bike estimates only under Bike (`dates`:
  bike → bike), and a terminal marked `ownTime` keeps its typed minutes.
- **The floor** keeps the boarding minute, the age pad and the crossing
  delay. **At the terminal** a bike is at the gate only through
  `atTerminal` (the walk gates, within 100 m), never from its band: a
  bike's reach 0 is anything within about 500 m in a straight line (the
  30 km/h floor; `bike_lo`'s 25 km/h gives 0 under 2 min), and the first
  bike table's reach 0 also came up across the estuary (pace `atFrom`
  `bike-reach-0`, `bike-reach-0-across-the-water`, `bike-at-the-gate`).
- **Re-fix** 45 s after the bike band's fix (maxAge 90 s). **No boarding
  line** on a bike's usual time or rows.
- **On my way:** a trip reads location for `bike` as set (live-activity.md
  "Which way a trip reads location for"); iOS asks `CLLocationUpdate`'s
  `.fitness` configuration for a ride (UNVERIFIED, probe P1 as for walk),
  Android the same request as walk. The claims use the bike band: maxAge
  90 s and `Can't bike to …`. **A bike never latches `arrived`** from its
  band, as a drive doesn't: the trip keeps location until departure
  (`trip-bike-reach-0-not-arrived`, `trip-bike-reach-0-across-the-water`).
- **A build that doesn't know `bike`** (beta 3 after a downgrade, or a
  settings blob synced to an older web board) reads the stored
  `gettingThere: "bike"` as walk, as it reads any unknown value: the
  longest estimate, never a car.

### Surfaces (bike)

- **Typed-only surfaces** stay typed-only: widgets, the watch, the Mac, the
  tile, intents and the Live Activity before a trip use the usual time, which
  under Bike may be learned from bike estimates (`Your usual 10 min bike
  ride`).
- **The web board** uses the same table file and engine; its `Getting there`
  gains Bike.
- **Woodstock** (B5): Bike in the same `Getting there`, bike layers for both
  docks; the other-end rule applies to bikes as to walkers.
- **Privacy:** no new permission, network call, store or SDK. The trip
  memory's `est.mode` may be `bike` (it already stores a mode). The privacy
  pages change only where they enumerate ways of getting there.

### Fixtures (bike)

Hand-written, additive (no walk or drive expectation changed):

- `travel`: `constants.bike`; t-dock gains `bikeBoardingMinutes` 1 and a
  `bike` layer (the walk grid, minutes), t-shore has none; `decode`
  `t-dock-bike`; `lookup` `bike-*` (16) plus `transit-not-estimated` and
  `other-not-estimated` in place of `bike-not-estimated`; `labels` `bike`,
  `bike-equal-bounds`, `bike-one-minute`, `bike-lo-zero`, `held-bike`.
- `pace`: `gettingThere` (Bike; `Bus or another way`), and bike cases in
  `floor`, `mode`, `usual`, `lookEstimate`, `usualLine`, `rowTravel`,
  `refixAt`, `footnote` and `atFrom`.
- `near`: `tables.directionWithBike` and four cases: direction never reads a
  bike layer.
- `trip` `recordLook` (`first-look-by-bike`, `larger-walk-replaces-bike`),
  `migration` (`bike-legs-keep-their-minutes`, `bike-legs-with-location-on`),
  `live` (`trip-bike-*`, six), scenarios `here-bike` and `here-bike-cannot`
  with their track entries, reminders `sheet-cannot-bike`.

### What the engines must implement (build order)

1. **Engines** (TypeScript, Kotlin, Swift), until every case above passes:
   the bike layer and `bikeBoardingMinutes` in the table types and readers
   (`noTable` without a layer); `travelBand` for `bike` with its constants;
   the bike band label; `bike` in `here.mode`, rule 2's note, the row
   status and `sheetCannotLine`; `chooseMode`, `usualMinutes`, `bandFloor`,
   `atFrom`, `refixAt`, `usualTakesLine`, `rowTravel`, `lookEstimate` and
   `travelFootnote` for bike; `liveContent` for a bike trip (maxAge 90 s,
   `Can't bike …`, never an arrival from the band); `nearerEnd`, `nearestTerminal` and
   `atTerminal` unchanged (they must ignore the bike layer).
2. **Service:** `TerminalAccess.bike` and `bikeBoardingMinutes`,
   `BIKE_GRID`, the bike constants, `checkTable`, the aggregation for bike
   cells (unit-tested with a synthetic SPT CSV), the CLI's bike trees,
   `TRAVEL_VERSION` 5, `graph-travel-v5`, and the bike landmarks and ground
   truth; after the review, `TRAVEL_VERSION` 6 (the straddle rule) and the
   across-the-water check.
3. **The owner runs the build** on the local GraphHopper and ships the
   table (`ship --field-checks-open` until the bike ground truth exists).
4. **Platforms:** `Bike` in `Getting there` on Apple, Android and the web
   (WhenBoat and Woodstock), the On my way mode, demo injection, and the
   docs in B6.

### Owner questions (bike)

- **B1.** Bikes come aboard (built). **B1a:** `bikeBoardingMinutes` 1 at
  every terminal (PROVISIONAL), or more at the Ferry Building and Larkspur?
  **B1b:** a lock-up option later (`I lock my bike at the terminal`: the
  ride to the racks plus a walk to the gate)? Not in v1.
- **B2.** GraphHopper's bike model, a 25 km/h lower bound, one-ways kept
  for the upper bound only (built). **B2b:** download elevation (SRTM/CGIAR,
  a few hundred MB, UNVERIFIED) so the climbs are routed rather than padded
  (by 1.2 since the review; the first table's 1.5 read as walking pace)?
- **B3.** An optional layer inside `apiVersion` 1 (built), not a new table
  file or version path.
- **B4.** `Bike` second in `Getting there`, `other` relabelled `Bus or
  another way` (built). **B4b:** should choosing Bike also clear `ownTime`
  at terminals whose migrated leg was a bike (built: no; the row's `Use
  WhenBoat's estimate` does)?
- **B5.** Bike in Woodstock (built: one list).
- **B6.** The label word: `bike ride` (built: `9 min bike ride from here`,
  `Can't bike to …`), or `by bike` / `cycle`?
- **B7.** The tuning: maxAge 90 s, `moving` above 12 m/s, maxRadius 600 m,
  spread 30 min, noNetPad 2 min, 30 km/h straight line, the hill factor
  (1.5, then **1.2** after the review), the cell pad (150 s, then **75 s**)
  and the straddle limit (**480 s**). The measured bands are in the
  [review](#review-2026-12-07-the-first-bike-table): a handful of timed
  rides should settle them before tuning is called done.
- **B12.** At the terminal by bike (built: only the walk gates' 100 m
  `atTerminal` says so, never the bike band; and On my way by bike never
  latches `arrived`, so it keeps location to departure, as a drive). Would
  the owner rather have a bike arrival at the gate (the walk gate test on
  the trip's own fixes)? It needs a new input to the live engine.
- **B13.** Angel Island has no bike estimate (`bike: []`): find why neither
  bike profile snaps on the island (`prepare.min_network_size`, OSM tags)
  and add it, or leave it?
- **B14.** Glyphs in `Getting there` (built: a quiet glyph beside each of
  the four choices in both apps' Settings, SF Symbols on Apple and the
  app's own line icons on Android; the web board's Settings shows the
  labels alone). The main screen's `Getting there` row is those glyphs
  alone, on all three platforms ([mode-picker.md](../design/mode-picker.md)).
  Or only Bike's, or none, in Settings?
- **B15.** Bike cells that hold both shores are 254 (built: no estimate
  there, the usual time). Or the spec's later "refinement of cells that
  straddle a barrier" (finer bike cells near the water)?
- **B8.** `Walk or drive` stays walk-or-drive (built). A `Walk or bike`
  mode is not proposed. **Superseded 2026-12-08:** `Walk or drive` itself
  was removed in 1.1 (commute-model.md "Getting there").
- **B9.** Coverage ±8 km at about 250 m (built in the format), or ±6 km to
  save space?
- **B10.** If the built table passes 200 KB deflated: raise the budget to
  250 KB, or shrink the bike grid (B9)?
- **B11.** Bike capacity per boat (full bike racks) stays an idea, not a
  rule (built: nothing models it).

### Review 2026-12-07: the first bike table

The first bike table, `tt-261205-50579de0` (built and copied into the
apps, never released), was reviewed against the code and the table itself.
What it found, and what changed:

- **"At the terminal" and "arrived" from a bike band (blocker).** The
  engines treated a firm bike reach 0 as at the gate (basis 0) and, on the
  way, as arrived (location stops). A bike's reach 0 is anything within
  about 500 m in a straight line (515 m at most terminals and 652 m at the
  Ferry Building's Golden Gate entry, measured on that table), and three
  250 m bike cells held both shores of the Oakland estuary: Oakland's
  (30,33) was 0–23 min although the Alameda Landing land in it is a 3.5 km
  walk away; Jack London's (31,30) was 0–30 (the Bohol landmark's
  failure); Bohol Circle's (32,32) was 0–24 and held the Jack London dock.
  **Fixed:** spec and fixtures first (pace `atFrom`, live `trip-bike-*`),
  then the three engines: a bike is at the gate only through `atTerminal`,
  and never arrives from its band.
- **Cells across the water (major).** **Fixed in the pipeline**: the
  straddle rule (`TRAVEL_VERSION` 6) makes such a cell 254, the Bohol
  landmark is a real check again (`reachMinutesAtLeastOrOff` 5), two new
  two-sided landmarks cover Oakland from the Alameda Landing shore and
  Bohol Circle from the Jack London dock, and CI's `bikeShoreProblems`
  catches a straddle the rule missed (it finds all three in the first
  table). In the realistic tree those cells spread 633 to 951 s; the cells
  near the docks on one shore spread 315 s at most.
- **An upper bound that read as walking pace (major).** At 10 m accuracy
  the first table gave, for example, `2–19 min bike ride` 1 km from the
  Ferry Building (a real ride is about 5 min: GraphHopper's own bike route
  is 4.8–5.6 min to its three gates), and its cells 130–180 m from the
  gates had hi 8–12 min, at or above the walk's 4 km/h figure. **Changed:**
  the hill factor 1.5 → 1.2 and the cell pad 150 s → 75 s (B7), and a
  `same-shore-by-bike-*` landmark at each terminal (150 m from the gate,
  hi ≤ 9 min: the spec's 6 can't hold, since a 250 m cell's hi covers its
  farthest corner and every bike point; the new table gives 5 to 9) now
  fails the build when the bound drifts back up. The new
  table's sample bands are below. The 3 min age pad and the 1 min boarding
  stay: they are engine constants, pinned by fixtures.
- **Docs, parity and copy (minor):** the status notes, Angel Island, the
  privacy inventory and the store text (`walk, bike or drive`), ideas.md;
  Android now passes the other end's band (the other-end rule) and refuses
  a malformed bike layer at load, as Apple and the web do; the glyph
  decision is B14 (`Not walking?` has since given way to the `Getting
  there` row); the `I'm quick` line is mode-neutral
  (`I get going and don't hang about.`); the licenses page no longer says
  no road reaches Angel Island.

Sample bands on **`tt-261205-c541f28d`** (web engine, 10 m accuracy, age 0, pace
`About right`; `bike` is the band label's `lo–hi` including the boarding
minute, the 3 min age pad and the crossing delay; UNVERIFIED: no timed
ride yet):

| From | walk (`tt-261205-c541f28d`) | bike (first table) | bike (`tt-261205-c541f28d`) |
|---|---|---|---|
| SF Ferry Building, 300 m SW | 2–17 (reach 1) | 1–15 (reach 0) | 1–12 (reach 0) |
| SF Ferry Building, 1 km SW | 9–28 (reach 5) | 2–19 (reach 1) | 2–15 (reach 1) |
| SF Ferry Building, 2 km SW | 19–43 (reach 11) | 4–25 (reach 3) | 4–20 (reach 3) |
| Oakland, 1 km N | 9–33 (reach 5) | 2–20 (reach 1) | 2–16 (reach 1) |
| Oakland, 2 km N | 21–50 (reach 12) | 5–26 (reach 4) | 5–21 (reach 4) |
| Main Street Alameda, 1 km E | 13–44 (reach 8) | 2–23 (reach 1) | 2–18 (reach 1) |
| Main Street Alameda, 2 km SE | 25–50 (reach 15) | 5–24 (reach 4) | 5–19 (reach 4) |
| Seaplane, 1 km E | 11–31 (reach 6) | 2–17 (reach 1) | 2–14 (reach 1) |
| Seaplane, 2 km E | 21–47 (reach 12) | 4–23 (reach 3) | 4–18 (reach 3) |
| Larkspur, 2 km W | 20–48 (reach 12) | 4–35 (reach 3) | off: noRoute |
| Jack London dock (Woodstock), at the dock | 0–14 (reach 0) | 1–33 (reach 0) | off: noRoute |
| Jack London dock, 150 m W | 1–15 (reach 0) | 1–33 (reach 0) | off: noRoute |
| Bohol Circle dock (Woodstock), at the dock | off: noRoute | 1–28 (reach 0) | off: noRoute |
| Bohol Circle dock, 150 m S | 1–15 (reach 0) | 1–15 (reach 0) | 1–12 (reach 0) |

For comparison, GraphHopper's own bike route (its flat speeds, no factor)
from the 1 km point is 4.8–5.6 min to the Ferry Building's three gates,
and 5.0 min from Oakland's 1 km point; the band's `hi` also covers the
farthest corner of its 250 m cell, every bike point, the 3 min age pad and
the boarding minute. `noRoute` rows are bike cells the straddle rule left
254 (at the Jack London dock, and 2 km west of Larkspur, why there is
UNVERIFIED);
the rider there keeps the usual time, and at a dock `atTerminal` still
says `You're at the dock`. A bike's reach 0 still covers about 515 m
(619 m and 652 m at the Ferry Building's two entries), which is why it is
never read as the gate. Bike coverage moved from 25,879 to 24,694 data
cells over all terminals (about 4.6% became 254), and within 1 km of a
terminal by at most 5 cells (Larkspur).

## Text (new engine strings)

Main-screen times have no day period in h12; h24 swaps in `17:20`. Spoken
text always carries day periods (`5:20 PM`; h24 `17:20`). Pinned in
scenario `expect.text`, `expect.spoken`, `footnoteSegments` and
`footnoteSpoken`, and in the `travel` `labels` cases.

| Where | h12 display | Spoken |
|---|---|---|
| detail | `Leave here by 4:54 · 5:20 ferry` | `Leave here by 4:54 PM for the 5:20 PM ferry` (inside the spoken answer) |
| note 2, tight | `Might make the 5:20 ferry if you leave now` (+ ` · est. 5:28`) | `Might make the 5:20 PM ferry if you leave now` (+ `, est. 5:28 PM`) |
| note 2, cannot, walk | `Can't walk to the 5:20 ferry in time` | `Can't walk to the 5:20 PM ferry in time` |
| note 2, cannot, drive | `Can't drive to the 5:20 ferry in time` | `Can't drive to the 5:20 PM ferry in time` |
| note 2, cannot, bike | `Can't bike to the 5:20 ferry in time` | `Can't bike to the 5:20 PM ferry in time` |
| note 2, band basis, no reach | `Past your leave time for the 5:20 ferry` | `Past your leave time for the 5:20 PM ferry` |
| row, tight | `leave now · might make it` | `leave now, might make it` |
| row, cannot | `can't walk there in time` / `can't drive there in time` / `can't bike there in time` | the same |
| band label, walk | `11–21 min walk from here`; equal bounds `14 min walk from here`; `lo` 0 `up to 6 min walk from here` | `11 to 21 minutes' walk from here`; `14 minutes' walk from here`; `1 minute's walk from here`; `up to 6 minutes' walk from here` |
| band label, drive | `11–21 min drive from here` (drop-off and parking included) | `11 to 21 minutes' drive from here` |
| band label, bike | `4–9 min bike ride from here` (the boarding minute included) | `4 to 9 minutes' bike ride from here` |
| band label, held | `11–21 min walk from where you were at 4:40` (h24 `16:40`) | `11 to 21 minutes' walk from where you were at 4:40 PM` |
| footnote plan, band | `{band label} + 5 min margin` | `{spoken band label}, plus 5 minutes' margin` |
| footnote plan, typed (existing, moved) | `Walk 15 min + 5 min margin`; `10 min to the terminal + 5 min margin`; Woodstock `8 min to the dock + 2 min margin` | `Walk 15 minutes, plus 5 minutes' margin`; `10 minutes to the terminal, plus 5 minutes' margin`; `8 minutes to the dock, plus 2 minutes' margin` |
| footnote, off | `no estimate from here` | `No estimate from here` |
| footnote, attribution | `© OpenStreetMap contributors` → `https://www.openstreetmap.org/copyright` | `Copyright OpenStreetMap contributors` |
| footnote, demo | `Demo location`; `Demo travel times` | the same |
| reminder sheet caption | segments: band label, attribution, demo | as above |

- **Spoken answer.** `spokenAnswer` becomes an engine function on all three
  platforms. Kotlin's `core/engine/Speech.kt` is the reference:
  - leave states: headline (`Leave in 14 minutes`, `Leave in 1 hour 15
    minutes`, `Leave now`, `Leave at 6:50 AM`); then
    `{Leave here by | Leave {place} by | Leave by} {t} for the {t} ferry`;
    then `Next option: leave at {t}` or `Last boat of the day`; then the
    notes with day periods and ` · ` → `, `; then the zone note.
  - other states: headline, detail and next, with day periods and
    ` · ` → `, `; then the notes, which now carry rule 2 in `noMoreToday`.
  - parts are joined with `. ` and end with `.`.
- Apple's old `Engine.spokenSummary` hardcoded `Leave by` and used the
  display headline at an hour or more. **Built (Swift):** it is gone;
  WhenBoatKit's `Answer.spoken` is the pinned function, with the place word
  (`here`, `work`) from the engine's own test.
- The typed footnote and the row status words are composed per platform
  today. They **move into the engine first**, unchanged, with their spoken
  forms, as plan-ahead also proposes. The operator segment stays as each
  platform has it; written `{operator}` below.
- Not engine strings, so not pinned: Settings labels, OS purpose strings
  and status rows.

## Interactions

- **Commutes.**
  - Each window uses its own `mode` and minutes. `walk` and `drive` get
    estimates; `bike`, `transit` and `other` keep typed minutes. A saved
    window that bikes stays the rider's own minutes, as migration keeps them
    (`ownTime`, [Bike](#bike) B4): bike estimates come only through `Getting
    there` = `Bike` (engines built 2026-12-07; the Apple and Android route
    for a saved window keeps bike typed-only, pinned by their
    `aCommuteThatBikes…` and `HereReminderTest` cases).
  - `ownMinutes` is true, so a commuter at their usual origin or closer
    sees no change.
  - Location never flips the direction and never changes captions or
    `inWindow`.
  - The routine heads-up is planned in the background, so it always uses
    typed minutes.
- **Browsing.**
  - Uses the new `Getting there when browsing` mode (Walk or Drive). There
    is no browsing mode today, only `browseAccessMinutes`. (As built since
    1.1: `Getting there` is Walk, Bike, Drive or `Bus or another way`,
    remembered per departure terminal; commute-model.md "Getting there".)
  - `ownMinutes` is false, so a usable band sets the basis to
    `max(T, band.hi)`.
- **Reminders.**
  - The sheet's travel stepper starts at `sheetAccessMinutes` (above). The
    caption under it shows the band label, the attribution and any demo
    marker, but only when the band set the default.
  - `reconcile` and `deliver` take no location input. They keep the
    existing rule that an armed alert is never moved later. An alert armed
    from a band-derived default fires at that earlier time even if the
    rider then walks closer, which is conservative.
  - Only minutes are saved (see "What stays on the device").
  - A `cannot` sailing can still be armed (the rider may know better, for
    example a taxi). The sheet shows the cannot line and up to two
    `alternativeLabel` actions. The cannot line is
    `sheetCannotLine(board, sailingId, plan, here, now, clock)`: rule 2's
    note for that sailing with full times (`Can't walk to the 5:20 PM ferry
    in time`, ` · est. 5:22 PM` when a fresh estimate moved it) while its
    main-screen row is `cannot`, else none. It replaces `Time to leave now`,
    stays under an alert the rider's own minutes arm, and is worked out from
    the live clock and fix (never once when the sheet opens). Pinned by
    reminders `sheetCannot`.
  - No in-app "move alert earlier" notice in v1 (owner decision 16).
- **Typed-only surfaces.** These never receive `here`. They plan from
  settings, with typed minutes, exactly as today:
  - home and Lock Screen widgets, complications and the watch;
  - the Live Activity content and the Android live countdown (they follow
    the armed alert's saved minutes);
  - the Quick Settings tile's text and the Mac menu bar;
  - App Intents: `WhenToLeaveIntent`, `NextFerriesIntent`,
    `RemindMeToLeaveIntent`, `ReminderActions.remind`, and
    `SailingEntity`'s `leave by` subtitle;
  - Siri and Shortcuts, and Control Center controls ("Remind me for the
    next boat");
  - Android app shortcuts, except the sheet case below.

  The rules for them:
  - The planner APIs have no `here` parameter. A unit test runs each
    planner with a hold present in the app model, and asserts that the
    result equals the typed answer.
  - The app writes nothing location-derived to the App Group or DataStore
    except an armed alert's minutes.
  - **Known disagreement:** the app can say `Leave here by 4:39` while
    Siri or a widget says `Leave by 5:00`. The word `here` is the
    explanation.
  - Control Center's "Remind me for the next boat" arms at `T`, as today,
    possibly for a boat the app marks "can't walk there in time". Nothing
    there is ever later than today.
  - **Android tile and "Remind me" shortcut:** when either opens the
    reminder sheet over the main screen while a hold is in memory, the
    sailing is `remindTarget(…)`. That is the first sailing catchable
    under the sheet's own default. Otherwise it's typed, as today.
- **Woodstock.**
  - Same rules, strings and table; the table includes both docks.
  - `T` is the dock time (`accessMinutesByTerminal`, Android
    `minutesToTerminal`), with `ownMinutes` true, also before the rider
    sets one (the default 10 on a fresh install).
  - Example (synthetic board):
    - Tue 17:00, Towards Oakland, dock 8 + 2 min, band 10–18;
    - `T` < lo, so the basis is 18;
    - result: `Leave in 6 min`, `Leave here by 5:06 · 5:26 ferry`,
      `Next option: leave 5:28`;
    - footnote: `10–18 min walk from here + 2 min margin`.
  - **Other end:** a rider at the Bohol Circle dock looking at Towards
    Alameda has a band to Bohol of 0–6 min. That is less than the reach to
    Jack London, so the next boats don't say "Can't walk to …". Rule 2
    reads `Past your leave time for the 5:48 ferry`, and `Leave here by`
    still gives the honest Posey Tube answer. A hint such as "nearer the
    other dock" is owner decision 16.
- **Plan-ahead** (`docs/design/studies/plan-ahead/spec-draft.md`).
  - Today's keep-going line uses the from-here basis when `near`.
  - `nextDay`, the plan-ahead block and `Next: …` use the typed plan.
  - The footnote names both; the block's segment keeps its day prefix
    (`Mornings: …`).
  - `nextDay` already carries rule-2 notes, so `Can't walk to the 10:35
    ferry in time` under `Leave tomorrow at 6:50 AM` is the calm version of
    "you'll miss tonight's last boat".
  - If plan-ahead lands first, its `Or keep going until …` replaces
    `Next option: …` in the scenarios below. Land this with or after
    plan-ahead's footnote work.
- **Advisories, demo, telemetry.**
  - Advisory banners never change answers, and location never changes
    advisories.
  - Route counts never carry location, a band or a new `source`.
  - Demo mode never calls an OS location API. A debug-only injected fix
    (for example an Apple launch argument `-WBFixedLocation
    <latE6>,<lonE6>,<accuracy>` and the Android `DemoSupport` equivalent)
    is labelled `Demo location`. A synthetic table is labelled `Demo travel
    times` (invariant 6).
  - Production never ships a synthetic table.

## Opt-in and permissions

Off by default. One new Settings section, after the timing sections and
before Leave alerts (Woodstock: after "Your timing"):

- Header `From where you are`.
- Toggle `Estimate from my location`. It's the **only** thing that can
  raise an OS prompt.
- `Getting there when browsing`: Walk / Drive (WhenBoat). In Woodstock it's
  `Getting there`. (As built since 1.1: Walk, Bike, Drive or `Bus or
  another way`, remembered per departure terminal; commute-model.md
  "Getting there".)
- With Drive: `Parking and walk to the gate`, a stepper that defaults to
  the terminal's usual value. Stored as null until the rider sets it.
- Status rows: `Location is off for WhenBoat` and `Precise Location is
  off`, each with `Open Settings`, in the same pattern as notifications.
  The main screen never nags.
- Footer (owner copy):

  > WhenBoat uses your location on this device, only while it's open, to
  > estimate how long it takes you to get to the terminal. WhenBoat never
  > sends or saves your location. Commutes use each window's own way of
  > getting there. Travel times come from OpenStreetMap data.

  As built since build 3, the first sentence reads "only while it's open or
  during a trip you start with On my way" (WhenBoat), and the trip-memory
  footer of [commute-model.md](commute-model.md) sits beside it.
  > [About this data](https://whenboat.com/licenses#travel)

When a fix is taken:

1. The toggle tap.
2. The main screen becoming visible, if the switch is on, the grant is
   persistent, and there's no usable band.
3. Pull to refresh.
4. While visible, at `band.observedAt + maxAge − 45 s`: 75 s for walk,
   45 s for drive. With the 15 s timeout, a new band normally lands before
   the old one expires, so the footnote doesn't flicker.
5. **Owner decision 2026-12-06 (WhenBoat on iPhone and Android, an active
   trip only):** while a trip the rider started with On my way runs, until
   [the gate](live-activity.md#the-gate-when-location-must-stop) stops it;
   at most one evaluation every 20 s.

Fixes are one-shot only, never continuous updates, except during that trip:

- The timeout is 15 s.
- There's no separate age-on-arrival limit (the engine decides).
- A pending fix is cancelled on hide.
- Never from background refresh, WorkManager, App Intents, widgets,
  reminders or reconcile. The trip's own session (iOS
  `CLBackgroundActivitySession`) or location service (Android), started by
  a rider's tap inside WhenBoat and never by a URL, is the only background
  source (owner decision 2026-12-06).
- **Web board (owner decision 2026-12-06):** the same triggers, with no
  pull to refresh. The page becoming visible is the show (its first render,
  `visibilitychange` to visible, a `pageshow` from the back/forward cache).
  A hidden page never starts a fix, and a result that arrives after a hide,
  the switch going off or Reset is dropped (a generation counter: browsers
  can't cancel `getCurrentPosition`). Never from another tab's `storage`
  event (its switch, mode or parking) or a notification click: those
  renders adopt the route without a fix, and the next show, tap or route
  change made in this tab asks (a click that brings a hidden page forward
  is a show). A sync, a poll or the alert timer never asks on its own; a
  render they cause asks only if it puts a new from-terminal, mode or
  parking on screen (as a commute window turning does), like the apps'
  route trigger. Every automatic fix reads the grant again just before it
  asks (a grant can lapse unseen while the page is hidden or frozen), and
  the re-fix comes at least 15 s (the timeout) after the last fix arrived,
  as on Apple, so a browser that dates its fixes in the past can't make
  re-fixes run back to back. The web's typed-only surfaces: the alert's
  notification, the tab title, share links and the whenboat.com clock.
- Debug builds can count off-reasons in a debug overlay, for acceptance
  runs on simulators and real devices. Counts only, never fixes; never in
  release builds, never sent.

| Platform | v1 | How |
|---|---|---|
| iPhone, iPad (WhenBoat, Woodstock) | yes | **Permission:** When In Use only (never Always). **Owner decision 2026-12-06:** WhenBoat adds `UIBackgroundModes` `location`, `CLBackgroundActivitySession` and `CLLocationUpdate.liveUpdates`, used only during a trip the rider started with On my way, on iPhone (never iPad), in `CoreLocationProvider` only. `NSLocationWhenInUseUsageDescription` in each target (draft: "WhenBoat uses your location on this device to estimate how long it takes you to get to the terminal. WhenBoat never sends or saves your location." Woodstock says "Woodstock" and "dock"). **Request:** `CLLocationManager.requestLocation()`, under `#if os(iOS)` in the app targets only, behind a protocol injected like `WBClock`; a reading from before the ask is skipped and one more `requestLocation()` follows a second later (until a new reading or the timeout), as the web's `maximumAge: 0`. **Accuracy:** walk asks `kCLLocationAccuracyNearestTenMeters`, because waterfront Wi-Fi is sparse and a cell fix would be `rough` exactly where barriers matter; drive asks `kCLLocationAccuracyHundredMeters`; a `rough` result gets one retry at `kCLLocationAccuracyBest` (UNVERIFIED how often it's needed), and so does, when finding the terminal (the commute model's `nearHold`), a result over `precise` (30 m) near close terminals, which the near hold would count for nothing (2026-12-07, parity with Android's walk request); far from close terminals the first result decides. The more accurate of the two is the fix (the first when the retry is rougher or brings nothing); each request keeps its own 15 s timeout. WhenBoatKit gets plain numbers and never imports CoreLocation. No `NSLocationDefaultAccuracyReduced`, and no temporary full accuracy in v1. **Grant states:** "Allow Once" works for that visit, and when the grant lapses the toggle turns itself off (never re-prompt). Denied: the toggle stays on and shows the status row. After a restore on a new device the toggle comes back but the permission doesn't, so the status row shows. **Known limitation (built, v1):** an Allow Once grant that lapses while the app isn't running isn't noticed after the relaunch (iOS then reports "not determined" to a process that never saw the grant), so the toggle stays on with `Location is off for WhenBoat` (or Woodstock) instead of turning itself off; it never prompts. |
| Android phones (both flavors) | yes | **Permission:** manifest `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION`, requested together from the toggle. Never `ACCESS_BACKGROUND_LOCATION`. No location foreground service, except one of type `location` while a WhenBoat trip the rider started runs (owner decision 2026-12-06; Woodstock's manifest removes it). `uses-feature` `android.hardware.location.gps` and `.network` with `required="false"`. **Request:** one update request, `LocationManagerCompat.requestLocationUpdates` (androidx.core 1.18, already shipped), with no Play services. A walk's request ends with the first reading taken after the ask that is within the engine's `precise` (30 m, `PRECISE_ACCURACY_METERS`); without one by the 15 s timeout the most accurate new reading is the fix. Apple gets there with one retry at best instead: after a `rough` fix, and, finding the terminal, after one over 30 m near close terminals; Android waits for 30 m on every walk request, even far from close terminals. A drive's request ends with its first new reading. A new reading with no accuracy ends either request (as Apple's `noFix`) with the most accurate one kept so far, or none. A reading from before the ask (the platform's cache) is never a fix, as the web's `maximumAge: 0`; `getCurrentLocation`, used until 2026-12-07, returned a last location under 30 s old, so the confirming fix was the first reading again (versionCode 3's `Couldn't find you just now`). Provider: walk takes `fused` if present, else `gps`, else `network`; drive takes `fused`, else `network`, else `gps`. Whether fused quality can be set without Play services is UNVERIFIED. When location is off, send the rider to settings. "Only this time" works like Allow Once. **Play:** the precise-location declaration, per the "Minimum Scope" policy, opens in December 2026 and is mandatory from 2027-01-27. This was read through a fetch summary, so the wording, and whether it applies at targetSdk 36, are UNVERIFIED. The location button comes with targetSdk 37. |
| Web board (whenboat.app) | **yes (owner decision 2026-12-06)** | **Permission:** the browser's geolocation permission, on whenboat.app only (`Permissions-Policy: geolocation=(self)`); whenboat.com keeps `geolocation=()` and never asks. Secure contexts only: without `isSecureContext` and `navigator.geolocation` the section isn't shown. **Request:** `getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })`, behind a provider interface with an injected clock (`web/src/lib/client/location.ts`). Only the switch's tap (and, in Settings, `Use my location`) may raise the browser's prompt: the call is made synchronously inside that tap. Every other fix (on show, at the re-fix time, a new route) is taken only while the Permissions API says `granted`, never on `prompt` or unknown. **Table:** the board's own `/data/sfbay-travel.deflate`, read for location only while the switch is on (since 2026-12-08 also fetched once per page load with the switch off, for the directions link's point: [directions.md](../design/directions.md#web-board)), kept in page memory and the browser's HTTP cache (a day). **Grant states:** browsers have no precise/approximate grant, so a coarse fix (iOS Precise Location off, desktop IP or Wi-Fi location) is `rough`: no `Precise Location is off` row, and `no estimate from here` near departure. Denied (also a policy block): the switch stays on with `Location is off for WhenBoat` and a web line instead of `Open Settings` (a page can't open site settings). `prompt` after a reload (Safari reports `prompt` until the page uses the API; Chrome's "Allow this time" and Firefox's temporary grant lapse to it) doesn't turn the switch off, because `prompt` doesn't prove a lapse: no automatic fix, the main screen stays typed, and Settings shows `Not using your location yet` with `Use my location` (draft copy, owner to confirm) whenever the grant isn't `granted` (`prompt`, unknown, a dismissed prompt, a temporary grant the browser still reports as `prompt`) and there's no usable band for the route on screen. A no from the browser while it reports `granted` (the device or the browser blocking location) shows `Location is off for WhenBoat` with the help line, never `Use my location`. **Switch:** saved as it's switched, as in the apps; the rest of the dialog waits for Save. **Open (owner decision, UNVERIFIED on real devices):** if Safari really reports `prompt` on every new visit, an iPhone rider gets no estimate on a visit until they open Settings and tap `Use my location`, since the main screen never nags; options are a one-tap affordance near departure or a Settings line saying the browser asks again each visit. **Memory:** a reload or a closed tab is process death; a hidden page never starts a fix and drops a pending one's result. |
| Mac, Apple Watch, widgets, Lock Screen, Live Activity, complications, Quick Settings tile, menu bar, App Intents, Siri, Shortcuts, Control Center | never in v1, with one exception | Typed minutes. The Mac app reads only the table's terminal facts (the driver defaults and the directions points), never with a position. **Exception (owner decision 2026-12-06):** the Live Activity (and the watch's and CarPlay's mirrors of it) and the Android trip notification show the engine's claim during a WhenBoat trip the rider started; they never receive a fix, a band or a position. |

Store labels:

- **App Store privacy label:** unchanged. Data processed only on the
  device "is not 'collected'" (Apple's privacy details page). This holds
  only while no coordinate, and no request chosen by position, leaves the
  device.
- **Privacy manifests** (the six `PrivacyInfo.xcprivacy` files): unchanged.
  No `NSPrivacyCollectedDataTypePreciseLocation` is added, because
  processing is on-device only. The existing
  `NSPrivacyCollectedDataTypeCoarseLocation` entry is the IP-derived
  region attached to the telemetry count, and stays as it is.
- **Play Data safety:** unchanged (local processing isn't disclosed). The
  permissions are listed separately.

## In memory only: how it is enforced

- **Redacted types.** These are the Swift `HereFix`, `TravelBand` and
  `HereHold` types and their Kotlin equivalents.
  - Their `description`, `debugDescription`, `customMirror` (Swift) and
    `toString()` (Kotlin) return `Fix(redacted)`, `Band(redacted)` and
    `Hold(redacted)`.
  - In Kotlin, either use a plain class, or a data class with
    `toString()` overridden. The default `toString` of a data class prints
    the coordinates.
  - Equality and hashing still work, for tests.
- `CLLocation` and `android.location.Location` never leave the adapter.
  `Location.toString()` prints coordinates.
- No fix, band or hold ever appears in:
  - a log, error or exception message;
  - a `require`, `check`, `precondition` or `assert` message;
  - a crash breadcrumb.

  Any of those lands in logcat or the unified log, and through them in bug
  reports, Play Console vitals and App Store Connect crash reports. The
  existing patterns must never be handed here state:
  - `Log.w(TAG, "storage", e)` in `AppGraph.kt`;
  - `Log.w` in `SyncWorker` and `AdvisoryController`;
  - `print(...)` in `AppModel+Support.swift`.
- **No persistence path:**
  - Android: `SavedStateHandle`, `rememberSaveable`,
    `onSaveInstanceState`/`Bundle`, `Parcelable`, DataStore;
  - Apple: `@SceneStorage`, `@AppStorage`, `NSUserActivity`, state
    restoration, `UserDefaults`;
  - both: files, the App Group, widget timelines and notification payloads.

  Process death drops everything. The next visit starts with a new fix.
- **Tests.**
  - Redaction unit tests on both platforms: string interpolation,
    `print`/`dump`/`Mirror`, `String(reflecting:)` and `toString()`.
  - A source check that fails if any of those persistence APIs appears in
    the `here` packages.
- **Acceptance** (build step 7):
  1. Inject a fix with distinctive digits (for example 37.812345,
     −122.276543) with `xcrun simctl location … set` and `adb emu geo fix`.
  2. Use the feature and arm an alert.
  3. Background the app and force process death: on Android, "Don't keep
     activities" plus `adb shell am kill`; on iOS, stop it in Xcode and
     relaunch.
  4. Search for the digits, in both the decimal and the E6 forms:
     - `adb logcat -d`;
     - `log show --last 30m --predicate 'process == "WhenBoat"'` (and
       Woodstock);
     - the app and shared containers;
     - a local backup (iOS) and the backup set (Android `bmgr`);
     - every request in the network log.
  5. Nothing may contain them, and no hold may come back after process
     death.

## Privacy doc changes (same change as the platform code)

- `docs/privacy/inventory.md`:
  - **Permissions:** replace `Location | none` with:
    - iPhone and iPad, When In Use;
    - Android COARSE + FINE;
    - the web board (whenboat.app): the browser's geolocation permission
      (owner decision 2026-12-06);
    - why, and that it's asked only from the Settings toggle;
    - "never on Mac, watch, widgets, Lock Screen, Live Activity,
      complications, the tile, the menu bar, intents or whenboat.com; no
      background location".
  - **Network (web board, owner decision 2026-12-06):** `GET
    /data/sfbay-travel.deflate` from whenboat.app itself, only while the
    switch is on: the same file for everyone, never chosen by position.
  - **Embedded:** a new row for `sfbay-travel.deflate` + `.json` (OSM,
    ODbL). It ships in WhenBoat on iPhone, iPad **and Mac** (unread on
    Mac), in Woodstock, and in both Android flavors. The websites also
    serve the plain JSON.
  - **Stored:**
    - the settings row gains the switch, browsing mode and parking minutes
      (backed up like settings; Reset turns the switch off and never back
      on);
    - the **Armed reminders** row adds that an alert armed while an
      estimate is shown keeps the minutes shown, never the position. They
      are stored and backed up like any alert: in Apple backups, and
      excluded on Android. They are also in the Live Activity and the
      Android live countdown;
    - position, band and hold are in memory only.
  - **Network:** no new call. Keep "No request ever contains …
    coordinates", and add "and no request is made or chosen because of
    your position".
  - **Third parties:**
    - OpenStreetMap data, bundled;
    - no maps SDK;
    - the operating system's location service may contact Apple or Google
      to work out the position, under their terms.
  - **Woodstock** table:
    - Permissions;
    - Embedded;
    - "Stored on the device (Apple)" and "(Android)": the same alert-minutes
      note.
- `docs/privacy/telemetry.md`: add that location, bands and estimates never
  affect what's sent.
- `web/src/pages/privacy.md`:
  - line 17: "no precise location, and no location permission" becomes the
    optional, on-device location;
  - line 68 (the telemetry coarse location): "Your device's location is
    never used" becomes "The count never uses your device's location";
  - line 77: "never measures distance from your position" is rewritten;
  - **Backups:** an alert set while an estimate is shown keeps only its
    minutes, backed up like any alert;
  - a new section, "Your location (optional)":
    - what it's for, and when a fix is taken;
    - kept in memory only, never sent or saved by WhenBoat;
    - the operating system's location service may contact Apple or Google
      under their terms;
    - a leave alert keeps only minutes;
    - approximate location gives no estimate;
    - how to turn it off.
- `docs/release/store-worksheet.md`:
  - replace the "No location access" and "No location permission" copy
    (owner copy);
  - the Apple label is unchanged, with a note on why;
  - privacy manifests unchanged, with a note on why;
  - Play: the permissions to justify, the precise-location declaration,
    and the reviewer note "Location is optional; deny it and the app works
    with your own minutes".
- Also, with owner copy:
  - `android/store/listing.md`;
  - whenboat.com `index.astro` ("No location. WhenBoat never asks where you
    are.");
  - `docs/marketing/pitch.md`, claim register row 26 ("No location
    permission");
  - `docs/platforms/apple.md` (around line 762, "There's no location
    permission, no background location …"), `android.md` and `web.md`;
  - `android/AGENTS.md`;
  - `THIRD_PARTY_NOTICES.md` and `/licenses#travel`.
- Re-read and **keep**, still true because they're scoped to the count:
  - `android/app/src/main/res/values/strings.xml` `telemetry_explain`;
  - `web/src/components/SettingsDialog.astro`, the telemetry text.
- [leave-time.md](leave-time.md):
  - "Straight-line distance is never used" becomes "Straight-line distance
    is never a path or an ETA. It is used only to look up the travel table
    and as a lower bound ([travel-time.md](travel-time.md))";
  - add rule 2's from-here variants, the `here` place word, and the
    `noMoreToday` exception.

## Fixture plan (`service/fixtures/build.mjs` first)

### A. `travel/cases.json` (new; Apple, Android, web)

- **`table`:** a hand-written synthetic table, `synthetic: true`, in the
  shipped format.
  - Two terminals:
    - `t-dock`: walk 8×8 with two gates, drive 6×6;
    - `t-shore`: the other end of a route.
  - Header values chosen to show in the arithmetic: drop-off 2,
    park-and-walk 10, approach delay 1, crossing delay 2.
  - Each layer is given both as readable rows of numbers and as base64. A
    `decode` case asserts that the two match.
  - Cells include:
    - a water block (`255`) to the south;
    - a fenced block (`254`) to the east;
    - a "far shore" block about 650 m from the gate, with path values of
      58–72 units (2.9–3.6 km).
- **`lookup`**, each with `{terminal, mode, fix, now, parking, previous}` →
  band or `off(reason)`:
  1. Fix at a gate, accuracy 20 m: one cell. Checks `reach`, `lo` and `hi`,
     including the age pad and the crossing delay.
  2. Fix exactly on a cell edge: the north or east cell (half-open).
  3. A disk over 2×2 cells: min lo, max hi.
  4. A disk containing a `255` cell: that cell is ignored, and the result
     is a band.
  5. Fix centre in a `255` cell next to data cells: a band, with `hiC` + 4
     units.
  6. A disk containing a `254` cell: `noRoute`.
  7. Every cell is `255`: `noNetwork`.
  8. `outOfArea` in each of these cases:
     - a fix outside the grid;
     - a disk crossing the grid edge;
     - a fix **half a cell south** of the origin;
     - a fix **half a cell west** of the origin.

     The last two need floor division; truncation would give cell 0.
  9. Walk accuracy 150 m (`r` 300) gives a band; 150.5 m gives `rough`.
  10. Accuracy 3,000 m: `rough` for walk and drive (approximate location).
  11. Walk age 120 s gives a band; 120.001 s gives `stale`. Drive: 90 s
      and 90.001 s.
  12. `observedAt` 5 s ahead gives a band, with `observedAt` = now;
      5.001 s ahead gives `future`.
  13. Walk speed 3.0 m/s gives a band; 3.01 m/s gives `moving`; unknown
      speed gives a band. Drive at 30 m/s gives a band.
  14. Walk spread 41 units: `barrier`. Drive spread 46 min: `barrier`.
  15. The straight-line floor raises `lo` and `reach` above the table's
      values. It uses the nearest of two gates.
  16. Crow boundary (dx = 0, `e6PerKm.lat` 8994, accuracy 0.5 m so `r` = 1):
      - 9,002 µ° north of the gate: `crowM` 999, walk floor 9 min;
      - 9,003 µ° north: `crowM` 1,000, walk floor 10 min.
  17. Rounding: `loC` 25 gives `lo` 12 and `reach` 7. `hiC` 21 gives
      16 + 3 + 2 = 21.
  18. Drive:
      - with the default park-and-walk, and with the rider's 5 min;
      - `reach = loC`, and drop-off is added only to `lo`;
      - `hi = hiC + parking + 3 + 1`.
  19. **Estuary trap:** a fix on the far shore, 650 m from `t-dock`, walk,
      gives `lo ≥ 29` and `reach ≥ 17`, never the 4–8 min a straight line
      would suggest.
  20. Mode `transit` or `other`: `notEstimated`. An unknown terminal, or
      `apiVersion` 2: `noTable`. (Mode `bike` was `notEstimated` until the
      2026-12-07 spec; its cases are in [Fixtures (bike)](#fixtures-bike).)
  21. Any lookup on the synthetic table gives `demo.table: true`. An
      injected fix gives `demo.location: true`.
  22. `confident`:
      - accuracy 30 m → true; 30.5 m → false;
      - 30.5 m with a previous band 20 s older whose reach differs by 2 →
        true; by 3 → false;
      - a previous band only 19.999 s older → false;
      - a barrier-dominated far-shore fix at 20 m with no previous →
        false; with an agreeing previous → true.
- **`labels`:** display and spoken band labels, as in Text:
  - walk, drive and held;
  - equal bounds, `lo` 0, and 1 minute;
  - h12 and h24.
- **`hold`**, as sequences of `holdBasis` calls:
  1. Browsing, `T` 10, `near`:
     - band 11–21 @16:40 → 21;
     - band 8–15 @16:41:15 → 21 (the held band stays the 16:40 one);
     - band 14–26 @16:42:30 → 26;
     - that band expires → 26.
  2. Commute, `T` 15: band 11–21 → 15 (fits).
  3. Commute, `T` 15: band 2–6 → 15, never below `T`; then band 22–38 →
     38.
  4. Browsing, `T` 25: band 11–21 → 25.
  5. The same call twice gives the same hold (idempotent).
  6. A changed `T`, mode or from-terminal → none, then a new hold.
  7. Show events, starting from a hold of 21 (band @16:40):
     - a `show` at 16:40:30, then band 8–15 → stays 21 (a quick reopen
       can't reset it);
     - a `show` at 16:55:00.001 (15 min after 16:40) → released; then
       band 8–15 → 15.
  8. Not `near` → nothing recorded.
  9. Renewal without a gap: band @16:40 expires at 16:42:00.001; band
     @16:41:15 arrives at 16:41:16. The band is usable throughout, and the
     basis never falls to `T`.

### B. Answer scenarios with `here` (Apple, Android, web)

Each pins:

- `expect.text` (h12 and h24; h24 swaps times as usual);
- `expect.spoken` (h12 below);
- `footnoteSegments` and `footnoteSpoken` (from the Text table);
- `expect.nextChange` where stated.

`{operator}` is the existing operator segment.

Board B0 is `baseBoard()`: SF → Alameda Seaplane, Mon Dec 7, sailings
16:35, 17:20, 18:05, 19:00 and 20:10, then Tue 07:10 and 08:40.

Plans:

- BROWSE: `T` 10, margin 5, no place, `ownMinutes` false, walk;
- EVENING: `T` 15, margin 5, `work`, `ownMinutes` true, walk.

Bands are written `lo–hi r reach @observedAt`, and they are confident
unless noted. `held` is given when it's not simply the band's candidate.

| id | now · plan · here | text (h12) | footnote | spoken (h12) |
|---|---|---|---|---|
| `here-browse-farther` | 16:40 · BROWSE · 11–21 r6 @16:40, held 21 | `Leave in 14 min` / `Leave here by 4:54 · 5:20 ferry` / `Next option: leave 5:39` | `11–21 min walk from here + 5 min margin` · `{operator}` · `© OpenStreetMap contributors` | `Leave in 14 minutes. Leave here by 4:54 PM for the 5:20 PM ferry. Next option: leave at 5:39 PM.` |
| `here-tight` | 16:58 · BROWSE · 11–21 r6 @16:58 | `Leave in 41 min` / `Leave here by 5:39 · 6:05 ferry` / `Next option: leave 6:34` / note `Might make the 5:20 ferry if you leave now`; 5:20 row `leave now · might make it` | as `here-browse-farther` | `Leave in 41 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Might make the 5:20 PM ferry if you leave now.` |
| `here-tight-boundary` | 17:14:30 · BROWSE · 11–21 r6 @17:14:00.000 | `Leave in 24 min` / `Leave here by 5:39 · 6:05 ferry` / `Next option: leave 6:34` / note `Might make the 5:20 ferry if you leave now` (17:14:00 + 6 min = 17:20:00, strict) | as above | `Leave in 24 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Might make the 5:20 PM ferry if you leave now.` |
| `here-cannot` | 17:14:30 · BROWSE · 11–21 r6 @17:14:00.001 | as above, note `Can't walk to the 5:20 ferry in time`; 5:20 row `can't walk there in time` | as above | `Leave in 24 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Can't walk to the 5:20 PM ferry in time.` |
| `here-cannot-unconfident` | as `here-cannot`, band not confident | as `here-cannot`, but note `Might make the 5:20 ferry if you leave now` and 5:20 row `leave now · might make it` | as above | as `here-tight-boundary` |
| `here-cannot-delay-reopens` | 17:16 · BROWSE · board: 5:20 fresh est. 17:28 (observed 17:10) · 11–21 r6 @17:15:30 | `Leave in 23 min` / `Leave here by 5:39 · 6:05 ferry` / `Next option: leave 6:34` / note `Might make the 5:20 ferry if you leave now · est. 5:28` (17:21:30 ≤ 17:28, though without the estimate 17:21:30 > 17:20 would be `cannot`; the leave-by still comes from 17:20) | as above | `Leave in 23 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Might make the 5:20 PM ferry if you leave now, est. 5:28 PM.` |
| `here-commute-fits` | 16:48 · EVENING · 11–21 r6 @16:48 → held 15 | exactly `evening-12-min`: `Leave in 12 min` / `Leave work by 5:00 · 5:20 ferry` / `Next option: leave 5:45` | `Walk 15 min + 5 min margin` · `{operator}` (no attribution) | `Leave in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.` |
| `here-commute-closer` | 16:48 · EVENING · 2–6 r1 @16:48 → held 15 | exactly `evening-12-min` (location never makes it later) | as `here-commute-fits` | as `here-commute-fits` |
| `here-browse-closer` | 16:48 · BROWSE · 2–6 r1 @16:48 → held 10 | `Leave in 17 min` / `Leave by 5:05 · 5:20 ferry` / `Next option: leave 5:50` | `10 min to the terminal + 5 min margin` · `{operator}` | `Leave in 17 minutes. Leave by 5:05 PM for the 5:20 PM ferry. Next option: leave at 5:50 PM.` |
| `here-commute-farther` | 16:30 · EVENING · 22–38 r13 @16:30 | `Leave in 7 min` / `Leave here by 4:37 · 5:20 ferry` / `Next option: leave 5:22` / note `Can't walk to the 4:35 ferry in time` (16:43 > 16:35); 4:35 row `can't walk there in time` | `22–38 min walk from here + 5 min margin` · `{operator}` · attribution | `Leave in 7 minutes. Leave here by 4:37 PM for the 5:20 PM ferry. Next option: leave at 5:22 PM. Can't walk to the 4:35 PM ferry in time.` |
| `here-typed-with-reach` | 16:30 · EVENING · 11–21 r6 @16:30 → held 15 | `Leave in 30 min` / `Leave work by 5:00 · 5:20 ferry` / `Next option: leave 5:45` / note `Can't walk to the 4:35 ferry in time` (16:36 > 16:35) | `Walk 15 min + 5 min margin` · `11–21 min walk from here` · `{operator}` · attribution; spoken `Walk 15 minutes, plus 5 minutes' margin` · `11 to 21 minutes' walk from here` · `{operator}` · `Copyright OpenStreetMap contributors` | `Leave in 30 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. Can't walk to the 4:35 PM ferry in time.` |
| `here-drive` | 16:40 · BROWSE, drive · drive 11–21 r9 @16:40 (drop-off 2) | as `here-browse-farther` | `11–21 min drive from here + 5 min margin` · `{operator}` · attribution; spoken `11 to 21 minutes' drive from here, plus 5 minutes' margin` | as `here-browse-farther` |
| `here-held` | 16:43 · BROWSE · held 21 (11–21 r6 @16:40), band 8–15 r5 @16:42:30 | `Leave in 11 min` / `Leave here by 4:54 · 5:20 ferry` / `Next option: leave 5:39` | `11–21 min walk from where you were at 4:40 + 5 min margin` (h24 `16:40`) · `{operator}` · attribution; spoken `11 to 21 minutes' walk from where you were at 4:40 PM, plus 5 minutes' margin` | `Leave in 11 minutes. Leave here by 4:54 PM for the 5:20 PM ferry. Next option: leave at 5:39 PM.` |
| `here-band-expired` | 17:10 · BROWSE · held 21 (11–21 r6 @17:05), band expired at 17:07:00.001 | `Leave in 29 min` / `Leave here by 5:39 · 6:05 ferry` / `Next option: leave 6:34` / note `Past your leave time for the 5:20 ferry`; no reach rows | `11–21 min walk from where you were at 5:05 + 5 min margin` · `{operator}` · attribution | `Leave in 29 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Past your leave time for the 5:20 PM ferry.` |
| `here-off-segment` | 16:48 · EVENING · `off(outOfArea)`, no hold | `evening-12-min` text | `Walk 15 min + 5 min margin` · `no estimate from here` · `{operator}`; spoken `Walk 15 minutes, plus 5 minutes' margin` · `No estimate from here` · `{operator}` | as `here-commute-fits` |
| `here-off-no-table` | 16:48 · EVENING · `off(noTable)`, no hold (a terminal the table doesn't hold, or another operator's gates: `pairHere`, leave-time.md "Several operators") | `evening-12-min` text | as `here-off-segment` | as `here-commute-fits` |
| `here-pending` | 16:48 · EVENING · `pending` | `evening-12-min` text | `Walk 15 min + 5 min margin` · `{operator}` | as `here-commute-fits` |
| `here-off-denied`, `here-off-approximate`, `here-off-not-estimated` | 16:48 · EVENING · `off(denied)`, `off(approximate)`, `off(notEstimated)`, no hold (near) | `evening-12-min` text | `Walk 15 min + 5 min margin` · `{operator}` (never `no estimate from here`: the switch-off case) | as `here-commute-fits` |
| `here-denied-ignores-hold`, `here-approximate-ignores-hold` | 16:40 · BROWSE · `off(denied)` or `off(approximate)`, held 21 (11–21 r6 @16:40, key matches) | the typed answer: `Leave in 25 min` / `Leave by 5:05 · 5:20 ferry` / `Next option: leave 5:50` | `10 min to the terminal + 5 min margin` · `{operator}` | `Leave in 25 minutes. Leave by 5:05 PM for the 5:20 PM ferry. Next option: leave at 5:50 PM.` |
| `here-departs-today-by-estimate` | Mon 23:25 · BROWSE · board: 20:10, then Tue's service 00:05 with a fresh estimate 23:58 (observed 23:20) · 11–21 r6 @23:25, held 21 | `Leave in 7 min` / `Leave here by 11:32 · 12:05 ferry` / `Last boat of the day` / note `Estimated 11:58 departure · leave by 11:32` (it departs today by its effective departure, so it is `near`; by its scheduled departure or service date it would be tomorrow's and typed) | `11–21 min walk from here + 5 min margin` · `{operator}` · attribution | `Leave in 7 minutes. Leave here by 11:32 PM for the 12:05 AM ferry. Last boat of the day. Estimated 11:58 PM departure, leave by 11:32 PM.` |
| `here-beyond-horizon` | 15:04:30 · BROWSE · 11–21 r6 @15:04:30 (4:35 departs after now + 90 min → not `near`, nothing held) | `Leave in 1 hr 15 min` / `Leave by 4:20 · 4:35 ferry` / `Next option: leave 5:05` | `10 min to the terminal + 5 min margin` · `{operator}` | `Leave in 1 hour 15 minutes. Leave by 4:20 PM for the 4:35 PM ferry. Next option: leave at 5:05 PM.` · nextChange **15:05:00.000** (the 4:35 comes near; the countdown would change at 15:05:00.001) |
| `here-tomorrow-typed` | Mon 20:30 · BROWSE · 18–30 r10 @20:30, held 30 (key matches, but not `near`) | `No more boats today` / `Next: tomorrow 7:10 AM ferry · leave by 6:55 AM` / `Last boat today was 8:10` | `10 min to the terminal + 5 min margin` · `{operator}` | `No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today was 8:10 PM.` |
| `here-no-more-today-note` | 22:20 · BROWSE · B0 with 20:10 moved to 22:35 · 36–60 r21 @22:20 | `No more boats today` / `Next: tomorrow 7:10 AM ferry · leave by 6:55 AM` / `Last boat today was 10:35` (existing next line, unchanged) / note `Can't walk to the 10:35 ferry in time` (22:41 > 22:35 + 5); 10:35 row `can't walk there in time` | `10 min to the terminal + 5 min margin` · `36–60 min walk from here` · `{operator}` · attribution | `No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today was 10:35 PM. Can't walk to the 10:35 PM ferry in time.` · nextChange 22:22:00.001 (band expiry) |
| `here-last-boat-slack` | as above with 30–48 r18 @22:20 | note `Might make the 10:35 ferry if you leave now` (22:38 > 22:35 but ≤ 22:40); row `leave now · might make it` | `10 min to the terminal + 5 min margin` · `30–48 min walk from here` · `{operator}` · attribution | `No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today was 10:35 PM. Might make the 10:35 PM ferry if you leave now.` |
| `here-woodstock` | Tue 17:00 · own synthetic shuttle board, Towards Oakland (17:26, 17:48, 18:10) · dock `T` 8, margin 2, own · 10–18 r6 @17:00 | `Leave in 6 min` / `Leave here by 5:06 · 5:26 ferry` / `Next option: leave 5:28` | `10–18 min walk from here + 2 min margin` · `{operator}` · attribution | `Leave in 6 minutes. Leave here by 5:06 PM for the 5:26 PM ferry. Next option: leave at 5:28 PM.` |
| `here-woodstock-other-end` | Tue 17:10 · shuttle board, Towards Alameda (17:26, 17:48, 18:10, 18:32) · dock `T` 8, margin 2 · band to Jack London 30–48 r18 @17:10, `other` (Bohol) 0–6 r0 @17:10 | `Leave in 10 min` / `Leave here by 5:20 · 6:10 ferry` / `Next option: leave 5:42` / note `Past your leave time for the 5:48 ferry` (rule 2's sailing; reach suppressed, no "Can't walk"); no reach rows | `30–48 min walk from here + 2 min margin` · `{operator}` · attribution | `Leave in 10 minutes. Leave here by 5:20 PM for the 6:10 PM ferry. Next option: leave at 5:42 PM. Past your leave time for the 5:48 PM ferry.` |
| `here-demo-location` | as `here-browse-farther`, `demo.location` | same text | `11–21 min walk from here + 5 min margin` · `{operator}` · attribution · `Demo location` | same |
| `here-demo-table` | as `here-browse-farther`, `demo.table` | same text | `11–21 min walk from here + 5 min margin` · `{operator}` · attribution · `Demo travel times` | same |
| `here-demo-both` | as `here-browse-farther`, both flags | same text | `11–21 min walk from here + 5 min margin` · `{operator}` · attribution · `Demo location` · `Demo travel times` | same |

- `glance`: unchanged. No glance case references a `here` scenario, and the
  glance API takes no `here`.
- `estimates`: `bay-crossing-distance-trap` still returns `Enter your usual
  minutes` (the manual estimator never uses the straight line). Its note is
  amended to point here. Its "Main Street ↔ Jack London Square ~650 m"
  pair should be re-checked once GTFS coordinates are read: the ~0.7 km
  cross-estuary pairs look like Bohol Circle ↔ Oakland or Jack London
  (UNVERIFIED).

### C. `reminders` additions (Apple, Android, web)

`sheetAccessMinutes`, on board B0:

| id | now · input | expect |
|---|---|---|
| `sheet-closer-keeps-T` | 16:30 · EVENING, held 15 (band 2–6) · the 5:20 | 15, caption `[]` |
| `sheet-farther-band` | 16:30 · EVENING, held 38 (22–38 @16:30, current) · the 5:20 | 38, caption `22–38 min walk from here` · attribution |
| `sheet-rearm-never-lower` | 16:30 · EVENING, held 38, armed 40 · the 5:20 | 40, caption `[]` |
| `sheet-beyond-horizon` | 16:30 · EVENING, held 38 · the 7:00 (departs after now + 90 min) | 15, caption `[]` |
| `sheet-other-day` | 16:30 · EVENING, held 38 · Tue 7:10 | 15, caption `[]` |
| `sheet-no-here-armed-lower` | 16:30 · EVENING, no here, armed 12 · the 5:20 | 12 (today's re-arm default, unchanged) |
| `sheet-denied-ignores-hold` | 16:30 · EVENING, `off(denied)`, held 38 · the 5:20 | 15, caption `[]` (the hold counts as none) |
| `remind-target-skips-tight` | 16:58 · BROWSE, held 21 | the 6:05, not the 5:20 (typed `T` 10 would pick the 5:20) |

`reconcile` and `deliver` are unchanged and have no `here` input.

## Build order

1. **Owner decisions** 1–5, 8, 9 and 17 below, and the GTFS ZIP download
   (31,590 B) for the gates. The jar and an extract are already on disk.
2. **Into the engine first, unchanged, fixtures first** (shared with
   plan-ahead):
   - the footnote and the row status;
   - the spoken answer, with Kotlin's `Speech.kt` as the reference. Pin
     `expect.spoken` for `evening-12-min` and a few existing scenarios,
     and align Apple's `spokenSummary`.
3. **Fixtures:**
   - `travel` (`table`, `decode`, `lookup`, `labels`, `hold`);
   - the `here` scenarios;
   - the `reminders` additions.

   Amend `leave-time.md` and the estimates note in the same change.
4. **Engines:** TypeScript `web/src/lib/engine/travel.ts`, Kotlin `:core`
   and Swift WhenBoatKit. All pass `travel`, the scenarios and the
   `reminders` additions.
5. **Region config:**
   - `access` (gates, drive points, buffers, delays, sources), `bridges`,
     and the `checked` dates;
   - the aggregation unit tests.
6. **Pipeline:**
   - the committed config and custom models, the CLI, and the snap, ferry
     and validation steps;
   - the owner's ground truth;
   - the owner runs it, and the table is committed to the three folders;
   - the CI checks, the landmark checks, `SHARED` entries and the notices
     test.
7. **Platforms:**
   - the Apple and Android providers (clock adapters, redacted types);
   - the Settings section, purpose strings and the manifest;
   - demo injection;
   - the typed-only test for intents and surfaces.

   Acceptance: `xcrun simctl location … set`, `adb emu geo fix`, and the
   in-memory checks (logs, containers, backups, network, process death).
8. **Privacy, store, licenses and site copy**, in the same change as step
   7.
9. **Later** (bike is built: [Bike](#bike); the web board UI moved into
   v1 by owner decision 2026-12-06, see the platform table):
   - reminder notices;
   - refinement of cells that straddle a barrier (bike cells that hold
     both shores are 254 for now: [Bike](#bike), B15);
   - off-peak drive bounds;
   - a slower-walker setting;
   - a table versioned through R2.

## Open owner decisions

1. **Amend the rule.** Replace "Straight-line distance is never used" with
   "only a lookup key and a lower bound", keeping the estuary trap case.
   Recommended: yes.
2. **Data provenance and downloads.**
   - The jar and `norcal-latest.osm.pbf` (data date 2026-12-05) are already
     in `service/.data/routing/`. Recommended: build from that file and pin
     its md5 and data date.
   - The alternative is to download the dated `norcal-261201.osm.pbf`
     (657,735,223 B + `.md5` 56 B, download.geofabrik.de) so that the
     filename matches too.
   - Still needed either way: the operator GTFS ZIP (31,590 B) to read the
     gates from `stops.txt`.
3. **License path.**
   - Publish the table under ODbL 1.0 (recommended).
   - Serve plain copies at whenboat.com/data/ and whenboat.app/data/,
     including the inflated JSON.
   - State the offer on `/licenses#travel` and link it from Settings.
   - Publish the method (script, config, provenance).
   - Serve the unrestricted parallel copy.
   - Accept that the Mac app carries the file unread (recommended), or ask
     for exclusion from the macOS slice.
4. **Commit derived data.** Extend the bundled-snapshot exception to
   `sfbay-travel`.
5. **Access points.**
   - Gates and drive points from the allowed sources only (OSM, your
     on-site survey, GTFS), never commercial imagery.
   - Set the per-terminal drop-off, park-and-walk, approach delay (SF) and
     crossing delay (Oakland and Jack London: how long do trains block
     Embarcadero West? UNVERIFIED).
   - Coordinates stay out of the terminals API contract in v1
     (recommended).
6. **Coverage.**
   - Walk ±4 km at 125 m; drive ±20 km at 500 m, or ±40 km?
   - Should a straight-line-only "can't make it" (at 100 km/h) work outside
     coverage? Recommended: not in v1.
7. **Driving traffic.**
   - Calibrate the factors (0.7 reach, 1.6 and 2.0 upper) with owner-timed
     peak drives, or with PeMS?
   - Exclude drives across toll bridges in v1 (recommended)?
   - One peak upper bound, or peak and off-peak?
8. **Your own minutes.** Location only ever moves the basis earlier (this
   spec), with the "fits" rule for commute windows and dock times.
   - Recommended: yes.
   - "More time when you're closer" would be a separate rule, with its own
     fixtures and decision.
   - **Review:** the first draft allowed one later move per visit. Both
     reviews showed it breaks invariant 4 (a wrong first fix, a reopen
     resetting it), so it's withdrawn.
9. **"Can't make it" test.**
   - Recommended:
     - a running bound (10 km/h walk; 0.7 × lower-bound free flow for
       drive, with no drop-off);
     - counted from the fix time;
     - a confident fix only;
     - margin not included;
     - the mode named in the copy ("Can't walk to …").
   - Keep 6 km/h only for the label's lower number.
10. **Last boat.**
    - Recommended: 5 min of slack before "can't" on the last boat, and the
      rule-2 note in `noMoreToday`.
    - Alternatives: never say "can't" on the last boat, or add a
      `lastChance` state later.
11. **Surfaces.**
    - v1 on iPhone, iPad and Android phones (both apps); the web board
      later. **Owner decision 2026-12-06:** the web board (whenboat.app)
      too ("the web version should ask for location permissions and do the
      same things"); whenboat.com never.
    - Never on Mac, watch, widgets, intents, Siri, Shortcuts or Control
      Center in v1.
    - Accept the known disagreement (`Leave here by` vs a typed widget or
      Siri answer).
12. **Android precision.**
    - COARSE + FINE with the Play precise-location declaration
      (recommended), or COARSE only (no walking estimates)?
    - Adopt the location button at targetSdk 37?
13. **Copy.**
    - The new wording for every "No location" claim listed in "Privacy doc
      changes".
    - The purpose strings ("… WhenBoat never sends or saves your
      location.").
    - The Settings footer and its link.
    - The `/licenses#travel` paragraph.
    - The attribution segment (`© OpenStreetMap contributors`, recommended,
      vs a shorter form).
14. **Tuning** (all UNVERIFIED), pinned by fixtures once chosen:
    - paces: 4, 6 and 10 km/h;
    - radius caps: 300 m and 1.5 km;
    - fix ages: 120 s and 90 s, and the age pads;
    - the walking speed cutoff: 3 m/s;
    - spread caps: 2 km and 45 min;
    - `noNetPad`;
    - `confident`: 30 m, 20 s, ±2 min;
    - the horizon: 90 min;
    - the hold keep: 15 min;
    - last-boat slack: 5 min;
    - re-fix timing;
    - validation targets: 99.9% and 100%.
15. **Rebuild cadence.**
    - For example quarterly, or when a known path opens (Caltrans's Oakland
      Alameda Access Project is adding a Webster-side path).
    - Bundled only, or also versioned in R2?
16. **Later features.**
    - Bike estimates: specced with fixtures 2026-12-07 ([Bike](#bike),
      owner questions B1 to B11).
    - Another estimated mode (a scooter) needs its own `maxAge`,
      `maxRadius`, `maxSpread`, `noNetPad` and `moving` rule, as bike got,
      plus a routing profile with its data sources listed and a table-size check;
      the agent-side steps are in
      [guides/travel-mode.md](../guides/travel-mode.md).
    - An in-app "move alert earlier" notice for an armed reminder when the
      leave-by from here is earlier.
    - A "slower walker" or step-free setting (for example a 3.5 km/h upper
      pace; GraphHopper's foot profile routes over steps).
    - A "nearer the other dock" hint for the other-end case.
17. **Footnote when your own minutes win.**
    - Show nothing new (recommended: calm, and nothing band-derived is on
      screen, so no attribution is needed).
    - Or show the band label as a reassurance (`2–6 min walk from here`),
      which then also needs the attribution.

## Sources

- Repo:
  - `AGENTS.md`, this folder's `leave-time.md` and `advisories.md`;
  - `docs/privacy/inventory.md`, `docs/privacy/telemetry.md`,
    `docs/data-pipeline.md`;
  - `docs/design/studies/plan-ahead/spec-draft.md`;
  - `service/fixtures/build.mjs` (`baseBoard`, `evening-12-min`,
    `no-more-boats-today`, `estimates`), `service/src/regions/sfbay.ts`,
    `web/public/data/sfbay-snapshot.json`;
  - `web/astro.site.config.mjs` (`SHARED`), `web/src/pages/privacy.md`,
    `web/src/pages/licenses.md`, `service/test/unit/notices.test.ts`;
  - `apple/project.yml`, `apple/WhenBoatKit/Sources/WhenBoatKit/{Time,Engine,Direction,Settings,Estimates}.swift`,
    `apple/WhenBoat/Views/ReminderSheet.swift`,
    `apple/Shared/App/LiveActivities.swift`, the six
    `PrivacyInfo.xcprivacy` files;
  - `android/core/src/main/kotlin/dev/whenboat/core/engine/Speech.kt`,
    `android/app/src/main/kotlin/dev/whenboat/app/AppGraph.kt`;
  - `service/.data/routing/` (git-ignored): `config.yml`, `import.log`,
    `graph-cache/properties.txt`, `osm/*.md5`.
- Reported by the accuracy review and not re-read for this revision:
  - GraphHopper 11.1 `SPTResource` (columns, `time_limit` in seconds,
    CH and LM disabled);
  - `FootAccessParser` and `CarAccessParser` (ferry handling);
  - `DefaultSnapFilter`.
- Terms and licenses:
  - cloud.google.com/maps-platform/terms and …/maps-service-terms;
  - opendatacommons.org/licenses/odbl/1-0/;
  - osmfoundation.org Attribution Guideline and the Produced Work,
    Geocoding, and Substantial and Trivial Transformations (proposal)
    guidelines;
  - the FOSSGIS terms and routing.openstreetmap.de/about.html;
  - giscience.github.io/openrouteservice (hosted API restrictions).
- Tools and data: github.com/graphhopper/graphhopper (11.1, `/spt`,
  `config-example.yml`), repo1.maven.org, download.geofabrik.de (norcal),
  formulae.brew.sh, pypi.org/project/pyvalhalla.
- Platforms:
  - developer.apple.com: `requestLocation()`, `desiredAccuracy`, accuracy
    authorization, `CLLocation.timestamp` and `speed`, location Info.plist
    keys, app privacy details, privacy manifests, App Review Guidelines
    5.1.1 and 5.1.5;
  - developer.android.com: location permissions, `LocationManagerCompat`,
    `Location.getElapsedRealtimeMillis`, the location button,
    `uses-feature`;
  - support.google.com/googleplay/android-developer: answers 10787469,
    17033915 and 16909972;
  - MDN: Permissions-Policy `geolocation` and `getCurrentPosition`;
  - W3C Geolocation (accuracy at 68%).
