# Travel time from where you are

> **Built as recommended.** Every "(recommended)" choice under
> [Open owner decisions](#open-owner-decisions) is built, including the v1
> surfaces (iPhone, iPad and Android phones), Android precise location and
> publishing the table under ODbL 1.0 on whenboat.com. Stop coordinates come
> from the operator GTFS ZIP. Tuning numbers stay unchecked until real data
> replaces them.
>
> A firm, current fix may give more time than the rider's usual time, only for
> today's boats within 90 minutes and never below the band's floor. Any other
> estimate only moves a leave-by earlier
> ([commute-model.md](commute-model.md#the-candidate-the-hold-and-the-basis)).
>
> **Built:** the fixtures, engines, precompute, table and location UI, in
> this order (build order steps 2–6, then step 7 below):
> - the `travel` fixtures (synthetic table, decode, lookups, labels, hold),
>   the `here` answer scenarios and the `reminders` additions, which the
>   TypeScript, Kotlin and Swift engines pass;
> - the region config (`access`, `bridges` in `service/src/regions/sfbay.ts`)
>   and the precompute, `npm run travel` (details and the full run in
>   [data-pipeline.md](../data-pipeline.md) "Travel-time table");
> - the table, shipped with `npm run travel -- ship --field-checks-open` to
>   `apple/WhenBoat/Resources/Travel/`, `android/app/src/main/assets/travel/`
>   and `web/public/data/` (whenboat.com `/data/` through `SHARED`), with
>   `/licenses#travel` and `THIRD_PARTY_NOTICES.md`.
>
> **Table versions.** `tt-261205-b30d9b2a` was the first. `tt-261205-2e3f0133`
> (16 entries, 123,444 B deflated) adds Larkspur, Sausalito, Tiburon, Angel
> Island (walk-only) and Golden Gate Ferry's Gates B and C at the Ferry
> Building (a second entry that no estimate reads); the 11 earlier
> terminals are byte-identical
> ([Golden Gate Ferry's terminals](#golden-gate-ferrys-terminals)).
> `tt-261205-3fe2c72e` (123,511 B) raises the driver defaults, provisionally
> (Alameda Seaplane's parking 12, an 8-minute boarding-line allowance on
> its weekday commute-hour boats); every routing cell is byte-identical,
> and only Seaplane's two numbers, the version and the sidecar moved
> ([Driver defaults](#driver-defaults-provisional)).
> `tt-261205-c541f28d` (174,462 B) adds the bike layer.
> `TRAVEL_VERSION` 7 (`tt-261205-5d326134`, 190,674 B) changes only the
> drive layers and the parking numbers; walk and bike are byte-identical
> ([Driver defaults](#driver-defaults-provisional)).
>
> **Bike** is an estimated way of getting there, like walk and drive, from
> an optional bike layer in the same table. See [Bike](#bike): the
> decisions B1 to B6 are built as defaults and listed as open questions
> (B1 to B15). Built: the fixtures, the three engines, the pipeline
> (`TRAVEL_VERSION` 6, the `bike` and `bike_lo` profiles in the graph
> `graph-travel-v5`), the table, and `Getting there` and On my way on
> Apple, Android and the web board, in WhenBoat and Woodstock. A bike's
> band never says "at the terminal" or "arrived", a bike cell that holds
> both shores of the water is 254, and the upper bound is tuned down (hill
> factor 1.2, 75 s cell pad):
> [The first bike table](#the-first-bike-table).
>
> It is a **beta**: every automated check passed (format, size, checksums,
> ferry, snaps, gate walks, graph consistency at every terminal and mode
> that has estimates) except one bike-route sample from Alameda Seaplane,
> recorded with its reason in `service/travel/graph-exceptions.json`. The
> owner's ground truth (30 walks, 10 drives) and seven landmarks (five
> unplaced, two placeholder ranges) are open. The sidecar's
> `fieldChecksOpen` names them and the excepted sample, and CI accepts
> exactly that.
> Step 7 is built on that beta table: the Apple and Android providers and
> the `From where you are` Settings section in WhenBoat and Woodstock on
> iPhone, iPad and Android phones, and the web board's section
> (whenboat.app). Details and acceptance runs:
> [apple.md](../platforms/apple.md#from-where-you-are-location-iphone-and-ipad),
> [android.md](../platforms/android.md#from-where-you-are-location),
> [web.md](../platforms/web.md#from-where-you-are-location) and
> [testing.md](../testing.md). Every number marked not checked is a
> placeholder until real data or an owner decision replaces it.

## Goal

- Answer "when do I leave **from here**?" using the phone's current
  position, with no network request and no map.
- Give two bounds for walking, biking or driving from here to the terminal
  (bike: [Bike](#bike)):
  - the **upper bound** sets the leave-by (conservative);
  - a **running lower bound**, counted from the moment of the fix, is the
    only thing that can say a boat **can't be made**.
- Without a usable position, everything falls back to the rider's own
  minutes, exactly as today.
- A firm, current fix **may give more time than the rider's usual time**,
  only for today's boats within 90 minutes and never below the band's floor.
  Any other estimate only moves a leave-by earlier
  ([commute-model.md](commute-model.md#the-candidate-the-hold-and-the-basis)).
  The reminder sheet's default is never later than the usual time's.
- v1 is calm: no map, no address, no pin, no new panel line. The estimate
  **replaces** words that are already on screen. The one distance shown is
  the journey line's rounded straight line to FROM on the main screen
  (`You · 0.6 mi away`,
  [commute-model.md](commute-model.md#the-journey-line)).

## What stays on the device

- **In memory only**, inside the app process:
  - the fix (position, accuracy, speed, time);
  - the previous band;
  - the current band;
  - the hold;
  - the rider's place on the Live boats map, from the last fix when the tab
    opens or one of its own, taken again with each poll while the tab shows
    (`HereController.onMap`, `HereSession.onMap`, the web's `place`);
  - the straight-line distance from the fix to FROM on the main screen's
    journey line (`You · 0.6 mi away`,
    [commute-model.md](commute-model.md#the-journey-line)),
    computed from the fix the leave time used and rounded for display.

  With [`More exact times`](#more-exact-times) on, the fix's point rounded to
  about 50 m is sent to be timed, and kept with its answer. Apart from that,
  none of it is ever stored, backed up, restored, logged, sent, or put into
  a URL, share link, widget, notification, Live Activity or telemetry. How
  this is enforced: [In memory only](#in-memory-only-how-it-is-enforced).
  The one thing the app derives from it for those surfaces is the
  [too-far flag](#the-too-far-flag), below.
  **An active trip only (WhenBoat on iPhone and Android):** during a trip the rider started with On my way, the engine's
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
- **One location-derived flag can be stored.** When the main screen gives
  no leave time because it's too far to walk or bike, the app saves **a terminal, a way (walk or
  bike) and a time**: `too far to walk to terminal sf-ferry-building as of
  8:22`. It holds no coordinates, no distance, no accuracy and no fix time.
  It exists so the surfaces that never see a location can say the same
  thing for 10 minutes ([The too-far flag](#the-too-far-flag)).
  - Apple: `too-far-flag.json` in the App Group container beside the
    decision, excluded from backups; sent to the rider's own paired watch
    with the decision (WatchConnectivity, never a server), which keeps its
    own copy outside backups.
  - Android: `too-far-flag.json` under `noBackupFilesDir` beside the
    decision, outside Auto Backup and device transfer.
  - WhenBoat and Woodstock each keep their own.
  - It is overwritten on the next too-far answer, cleared as soon as the
    app's answer for that terminal isn't too far or location is turned off,
    and deleted with `Forget my trips` and Reset. It is never read by the
    main screen, and it stops counting 10 minutes after its time.
  - With the terminal and the time it says roughly that the rider was far
    from that terminal then, and nothing else: no direction, place or
    distance.
- **The trip memory and the decision are stored**, on the device and outside
  backups: terminal ids (the trip's and the one the rider was nearest),
  15-minute times and the estimate's minutes. The decision also goes to
  widgets and the rider's own watch
  ([commute-model.md](commute-model.md#trip-memory)). Neither holds a
  coordinate, an accuracy, a distance or a fix time.
- The travel table is **bundled** with the app. It is one region-wide file,
  the same bytes for everyone.
  - An estimate adds **no network call**, and no request is made or chosen
    because of where the rider is, with two exceptions. With
    [`More exact times`](#more-exact-times) on, the rider's point, rounded to
    about 50 m, goes to the router. And outside estimates, the Live boats
    maps, 2D and 3D, load the tiles around the rider's closest dock when they
    open, and those for their part of the Bay after a tap on `My location`
    ([inventory.md](../privacy/inventory.md)). For the maps the position is
    not sent.
  - Fetching the table per tile or per nearby terminal would reveal the
    rider's area, so it is never allowed.
- No reverse geocoding, maps SDK, MapKit, Geocoder, map tiles or routing
  API, on the device or off it, for an estimate. The service's router
  ([travel-router.md](travel-router.md)) times the way to a place the rider
  sets with a pin and, only with `More exact times` on, from where the rider
  is. The one exception is not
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
  details not checked). WhenBoat sends nothing itself and can't see or
  control that. The purpose strings and the privacy page say so.

## Data path (recommended)

**Self-hosted GraphHopper 11.1 over the Geofabrik Northern California
OpenStreetMap extract, precomputed by hand into a per-terminal grid of
lower and upper bounds, bundled as its own ODbL-licensed file.**

| Option | Verdict | Why |
|---|---|---|
| **GraphHopper 11.1** (Apache-2.0), one jar on the JDK 21 already installed with mise | **Recommended; already running locally** | One import serves foot and car. The open-source `/spt` endpoint with `reverse_flow=true` gives time and distance from every reachable node to one point in one call: about 52 localhost calls in all (gates × 2 walk profiles, terminals × 2 drive profiles). No Docker, no Homebrew, no Python. |
| Valhalla 3.9.3 (MIT) | Runner-up | Not in homebrew-core; the `pyvalhalla` wheel works but adds Python packaging and its own tile config. |
| OSRM 26.11.0 (BSD-2) | Works, heavier | Brew pulls boost, tbb, lua and libarchive (sizes not checked); one dataset and server per profile. |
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
- `/spt` disables CH and LM (SPTResource), so CH
  only speeds up `/route` and the validation.

### Access points (region config)

`service/src/regions/sfbay.ts` gains `access` (keyed by terminal slug) and
`bridges`, in the same style as the stay-aboard junctions:

```ts
access: {
  "sf-ferry-building": {
    // Every boarding gate. The table takes lo = min and hi = max over gates.
    walk: [
      { e6: [37795500, -122393700], name: "Gate E", source: "gtfs", ref: "platform stop (id not checked)" },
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
  Ferry`). The sidecar lists the same credits as an
  array, and CI checks that the two agree and that every operator whose
  feed gave a point is credited.
- Walking routes to each **gate**, so no separate gate walk is added.
  **Built (to confirm):** where routing can't end at the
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
- Placeholders (minutes, all unchecked, owner to set):

| Terminal | Drop-off | Park and walk | Approach delay (drive) | Crossing delay (walk) |
|---|---|---|---|---|
| sf-ferry-building | 2 | 15 | owner-timed (signal-dense Embarcadero) | 0 |
| oakland | 2 | 10 | 0 | owner to check (trains on Embarcadero West) |
| jack-london-water-shuttle | 2 | 10 | 0 | owner to check (trains on Embarcadero West) |
| vallejo | 2 | 5 ([parking by terminal](#parking-by-terminal)) | 0 | 0 |
| harbor-bay | 1 | 4 ([parking by terminal](#parking-by-terminal)) | 0 | 0 |
| main-street-alameda | 1 | 4 ([parking by terminal](#parking-by-terminal)) | 0 | 0 |
| alameda-seaplane | 1 | 3 (the owner's figure; [parking by terminal](#parking-by-terminal)) | 0 | 0 |
| alameda-bohol-circle | 1 | 6 | 0 | 0 |
| richmond | 1 | 4 ([parking by terminal](#parking-by-terminal)) | 0 | 0 |
| south-san-francisco | 1 | 5 | 0 | 0 |
| mare-island | 1 | 4 | 0 | 0 |

`pier-41` and `pier-48` get no entry until something serves them. A
terminal without an entry has no table and no estimate.

A terminal may also list `line`, its boarding-line windows (only
alameda-seaplane does). They add no minutes; the footnote shows a note: see
[Driver defaults](#driver-defaults-provisional).

### Golden Gate Ferry's terminals

**Built.** Everything here is not checked and field-checks-open like the rest of the table.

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
    pinned by near/cases.json `tables.shared`). Listing the keys instead
    would, near Golden Gate Ferry's gates, name the key (not a catalog
    terminal) or split the Ferry Building into two candidates.
- **Toll bridges** need no new box: a drive to a Marin terminal over the
  Golden Gate or the Richmond–San Rafael Bridge is 254, like every other
  toll-bridge drive in v1.

Placeholders (minutes, all unchecked, owner to set; by analogy with the
table above):

| Entry | Drop-off | Park and walk | Approach delay (drive) | Crossing delay (walk) |
|---|---|---|---|---|
| sf-ferry-building@goldengateferry | 2 | 15 | owner-timed (the same Embarcadero) | 0 |
| larkspur | 2 | 10 (a large car park; owner to time its far end) | 0 | 0 |
| sausalito | 1 | 8 | 0 | 0 |
| tiburon | 1 | 6 | 0 | 0 |
| angel-island | none (walk-only) | none | none | 0 |

### The transcribed operators' terminals

**Built** for the Angel Island Tiburon Ferry and the Treasure
Island Ferry ([data-pipeline.md](../data-pipeline.md), "Transcribed
timetables"), and shipped in `tt-261205-d59d4878` with the other 16 entries
unchanged ([data-pipeline.md](../data-pipeline.md), "Travel-time table"). Neither operator publishes stop coordinates
or GTFS (and 511's copy is never used), so the points are
**OpenStreetMap's**, read from the same norcal extract the graph is built
from (data date 2026-12-05), plus Golden Gate Ferry's own GTFS gate at the
Ferry Building. All of it is not checked and field-checks-open like the rest.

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
  [Driver defaults](#driver-defaults-provisional)),
  after `crossingDelayMinutes`. Absent means none, so it needed no new
  `apiVersion`.
- Readers refuse an unknown `apiVersion` (no estimate). Changing the format
  bumps `apiVersion` and updates every reader.
- Two things were added without a format change, because
  every reader already reads them correctly:
  - a key in `terminals` may be `slug@source`: another operator's gates at
    a shared terminal. `travelBand` and the driver defaults look terminals
    up by slug, so neither reads the entry (the driver defaults copy every
    key, this one included, but are only ever asked for a slug). The
    where-you-are rules are the one reader that names terminals from the
    keys: they merge each `slug@source` entry into its slug's terminal (its
    walk points, layers and discs), so they only ever name catalog slugs;
  - a walk-only terminal's `drive` layer is 254 in every cell.
- **Bike.** A terminal may carry an optional `bike`
  layer (minutes) with its `bikeBoardingMinutes`, inside `apiVersion` 1 for
  the same reason: [Format (bike)](#format-bike).

255 keeps its old "nothing here" meaning, so the ignore rule still holds
for water.

### Coverage and size

| Layer | Cell | Extent | Cells per terminal |
|---|---|---|---|
| walk | about 125 m | 8 km square centred on the terminal (±4 km) | 4,096 |
| drive | about 500 m | 40 km square centred on the drive point (±20 km) | 6,400 |
| bike (specced, [Bike](#bike)) | about 250 m | 16 km square centred on the terminal (±8 km) | 4,096 |

- Size: about **85–150 KB deflated** for all 11 terminals (not checked):
  - 85 KB came from a smooth synthetic field;
  - a noisy per-cell simulation gave 108–132 KB.

  The bundled timetable is 310 KB.
- **Built:** 96,754 B for the 11 terminals, 123,444 B for the 16 entries
  with Golden Gate Ferry's and 123,511 B with Seaplane's driver
  defaults. The budget below is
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
| `apple/WhenBoat/Resources/Travel/` (`.deflate` + `.json`) | WhenBoat on iPhone and iPad. The WhenBoat target builds for iOS **and macOS** (`apple/project.yml`), so the **Mac app carries the file too**. It reads only the terminals' facts from it (the driver defaults, `refreshDriverDefaults`, and the directions points, docs/design/directions.md), never with a position, and the notices and inventory say so. Excluding it from the macOS slice is optional later (not checked that XcodeGen can filter resources by destination). The Woodstock target (iOS only) bundles the same folder, as it does `Timetable/`. Never the watch or the widget extensions. |
| `android/app/src/main/assets/travel/` | Both flavors (WhenBoat and Woodstock) |
| `web/public/data/` (`.deflate`, `.json` and `sfbay-travel-table.json`) | Served by whenboat.app. Copied to **whenboat.com `/data/`** by three new entries in `SHARED` (`web/astro.site.config.mjs`); without them nothing is copied. These are the plain, unrestricted public copies. The board reads its own `/data/sfbay-travel.deflate` (same origin, the same bytes for everyone), and only while `Estimate from my location` is on; the home page never does. |

Every `.deflate` copy is byte-identical, and `sfbay-travel-table.json`
equals its inflated content. Apps load the table lazily, only when the
switch is on, and keep it in memory.

The apps read it as part of the [region pack](content-packs.md#the-region-pack),
so a newer table can reach them without an app update. After `ship`, raise the
pack's revision and run `npm run content -- build`.

### License and attribution

- **The table is published under ODbL 1.0**, as data derived from
  OpenStreetMap.
  - License the file under ODbL 1.0, with the license, attribution and
    notice inside it and in the sidecar.
  - Keep it a **separate file**, never merged into `sfbay-snapshot`.
  - **Offer it to the people who see the estimates**, where they see
    them, not only at a URL:
    - `/licenses#travel` (`web/src/pages/licenses.md`) has a "Travel times"
      entry. It names ODbL 1.0 and `© OpenStreetMap contributors`, and
      states the offer with the three URLs
      (`whenboat.com/data/sfbay-travel-table.json`, `.deflate`, `.json`).
      Which copies carry the file is in `THIRD_PARTY_NOTICES.md` only.
    - The new Settings section's footer links to `/licenses#travel`.
    - The apps' existing "Licenses & data sources" (Apple) and
      "Open-source licenses" (Android) rows open `/licenses`, which now
      contains the paragraph.
    - `THIRD_PARTY_NOTICES.md` has the detail.
  - Publish the method: the script, GraphHopper config, custom models and
    provenance.
  - An unrestricted copy is served alongside the app-store builds.
- **Attribution text:** `© OpenStreetMap contributors`, linked to
  `https://www.openstreetmap.org/copyright` (the URL is pinned in
  fixtures). It is shown:
  - as a footnote segment wherever a band-derived string is on screen
    (engine rule, below);
  - as a footnote segment while a saved place's minutes come from the router or
    the table ([arrive-by.md](../design/arrive-by.md#where-they-leave-from));
  - in the reminder sheet's caption, when the default came from a band;
  - on `/licenses#travel` and in `THIRD_PARTY_NOTICES.md`;
  - in the Settings footer of the new section.
- `service/test/unit/notices.test.ts` checks both pages.
  `THIRD_PARTY_NOTICES.md` and `licenses.md` must name ODbL 1.0,
  `© OpenStreetMap contributors` and the offer URLs. `THIRD_PARTY_NOTICES.md`
  must also:
  - name `sfbay-travel`;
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
- **Built:** GraphHopper 11.1 refuses a custom model file named
  like a built-in. So the realistic profiles are the built-in `foot.json`
  and `car.json` plus the committed `no_private_foot.json` and
  `no_private_car.json` (the private rules above) and `no_ferry.json`. Other
  build notes and the full run are in
  [data-pipeline.md](../data-pipeline.md) "Travel-time table".
- **Built after the first full run** (to confirm; each is listed in
  data-pipeline.md). Graph consistency missed the targets at 10
  of 11 terminals with steps 7–10 as written. Four additions bring every
  terminal and mode to 100%:
  - a `/nearest` hit counts as presence only where some profile can snap,
    so ferry lines no longer turn open water into 254;
  - each cell's values also cover samples within 40 m of it (the snap limit);
  - cells with tree samples also get a `/route` lattice (25 m walk, 125 m
    drive, not checked), which sees curving streets and edges outside the
    tree;
  - a point that snaps onto network it can't route from (a cut-off
    component) makes its cell 254.

Config sketch. The option syntax for `block_private` and `turn_costs` in
11.1 is not checked; the rest matches the local config that already runs.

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
  that carry no foot or motor tags (from a reading of the 11.1 source). Without `no_ferry.json`, two things go wrong:
  - the walk tree from the Jack London dock crosses the estuary on the
    shuttle's own line;
  - the SF tree reaches Treasure Island on the TI ferry.

  With priority 0, the ferry edge is also not snappable by profile (snap
  filter behaviour not checked). The snap check and the ferry check below
  catch it either way.
- **Lower-bound profiles:** `/spt` grows the tree by the profile's
  **weight**, not by distance. So with the realistic models, `min d` and
  `min t` overestimate the shortest walk and the fastest drive wherever
  priorities, private paths or `distance_influence` change the route.
  Lower bounds therefore come from `foot_lo` and `car_lo`. A preferred
  path is never shorter, so upper bounds stay conservative with the
  realistic profiles.
- **Turn costs** for car cost one re-import. Whether `/spt` honours them is
  not checked; the sidecar records what was used.

### Steps

1. **Inputs.**
   - Hash the extract actually used (md5) and compare it with the `.md5`
     beside it.
   - Check the jar's sha1.
   - After import, read `datareader.data.date` from
     `graph-cache/properties.txt` for the version.
2. **Start.** The owner starts GraphHopper on localhost
   (`java -Xmx8g -jar graphhopper-web-11.1.jar server graphhopper.yml`).
   Import plus CH for four profiles takes unchecked time; two took about
   100 s.
3. **Snap check.** For each access point and each profile it uses:
   - request localhost `/route` from the point to a point 30 m away, and
     read `snapped_waypoints`. That should be the same profile-aware snap
     filter as `/spt` (not checked);
   - fail the build if the snap moves more than **25 m**;
   - store the snapped coordinates and the distance in the sidecar.

   This catches a dock whose pier ways were dropped by
   `prepare.min_network_size` and snapped to the far shore. Otherwise the
   whole terminal's table would be mirrored across the estuary.

   Not `/nearest`: its snap may not check the profile (not checked), so the
   check reads the profile's own snap from `/route`. `/nearest` is still logged beside it in the sidecar.
4. **Trees.** Run one call per gate for walk (profiles `foot` and
   `foot_lo`), and one per drive point (`car` and `car_lo`):
   `/spt?point={lat},{lon}&profile={p}&reverse_flow=true&columns=longitude,latitude,time,distance,prev_longitude,prev_latitude,prev_time,prev_distance,node_id,prev_node_id,road_environment`
   - Limits:
     - walk: `distance_limit=12000` (metres);
     - drive: `time_limit=2700` (**seconds**: 45 min of free flow is well
       beyond ±20 km).
   - The units come from a reading of SPTResource 11.1:
     `time_limit` is in seconds, defaults to 600, and is ignored when
     `distance_limit` is set.
   - The `prev_*` columns were confirmed by the same reading. `node_id`,
     `prev_node_id` and the encoded-value column are not checked until the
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
     not checked; a landmark below covers the fenced port case.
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
    - For each `car` sample with free-flow time `t`, the traffic factor is
      `m = 2.0` when `d/t ≥ 55 km/h` (freeway-dominated). Otherwise it
      depends on `t`: `1.2` up to 10 min, `1.6` from 20 min, and a straight
      line between, `m = 1.2 + 0.04 × (t − 10 min)`. There is no step, so
      neighbouring cells never jump at a boundary. The pipeline computes
      it in integers (BigInt, `driveTrafficTf` in aggregate.ts).
    - `lo = max(0, floor(0.7 × min t_lo / 60 s) − 1)`, from `car_lo`. This
      is the **reach** bound: no drop-off, and 0.7 × free flow allows for a
      late-night driver beating GraphHopper's speeds.
    - `hi = ceil(max(t × m) / 60 s)`; `hi > 253` gives `254`. There is no
      slack minute: the maximum over every sample of the cell's corners
      already covers the drive from anywhere in the cell.

    The factors are tuning (`TRAVEL_VERSION` 7). A short trip in town is
    mostly signals and side streets, close to free flow; a long one meets
    the traffic the 1.6 was set for. They were set from the owner's
    figures ([Driver defaults](#driver-defaults-provisional), "The
    evidence"): before, a 2 mi drive in Alameda came out at nearly twice
    the real trip. Trips with 20 min or more of free flow lose only the
    slack minute.

    The 1.2 for short trips is provisional off the island. A short drive
    across the estuary, through the tubes or over a bridge, gets it too,
    and no timed trip covers one at rush hour: Lake Merritt to Seaplane
    reads 16 min (30 before), Fruitvale BART 22 (36 before). Timing one is
    part of D4.
11. **Write** the files into the three folders (the plain table JSON only
    to `web/public/data/`). Print the version, the sizes and the validation
    summary.

Call counts (all localhost):

- about 52 `/spt` calls;
- one `/nearest` per cell centre that has no tree sample (at most about
  115,000; far fewer in practice);
- `/route` calls for the lattice fill (unchecked count; likely thousands);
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
  not checked until real data:
  - Bohol Circle dock → `jack-london-water-shuttle`, walk:
    - the path is between 2,500 m and 3,500 m, which is the Posey Tube
      walk, never 650 m;
    - a 3.95 km central-Alameda → Oakland walk appeared in
      the local server log, consistent with the tube (not checked).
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
- **Built (to confirm): a beta ship mode,** so a v1 beta can have
  location before the ground truth exists.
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
- **Graph-consistency exceptions.** A sample the owner accepts as failing
  goes in `service/travel/graph-exceptions.json` with its terminal, mode,
  kind (`hi`, `lo` or `reach`), point, reason, date and approver. It counts
  as passing only when it matches one recorded failure exactly; the
  check's rates are recomputed with it and must meet the targets. A
  toll-bridge failure is never excepted. `ship --field-checks-open` refuses
  an entry that matches nothing and copies the list into
  `fieldChecksOpen.graphExceptions`, and the published note names the
  excepted samples. CI checks the committed copies carry exactly the
  file's entries. Table `tt-261205-5d326134` has one: an Alameda Seaplane
  bike `hi` sample in Oakland that the bike profile can't route from
  (`bike_lo` routes it in 26.6 min, inside the cell's 23–53 min band).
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
    [Lookup (bike)](#lookup-bike); a terminal without
    one is `noTable` for bike);
  - `denied`, `approximate`: passed through by the platform.
- The result is
  `{ loMinutes, hiMinutes, reachMinutes, observedAt: obs, confident, demo: { table, location } }`.
  - `demo.table` is true for a synthetic table.
  - `demo.location` is true for an injected fix.

**Why a fixed pad:** an allowance that grows with the fix's age,
`hi + ceil(k × age / 60 s)`, was considered. This spec uses a fixed pad at
`maxAge` instead, with a shorter `maxAge`. A growing allowance would:

- change the band label every minute, or leave it out of step with the
  leave-by;
- force the hold to ratchet on every refresh.

The fixed pad keeps the label equal to what the leave-by uses, and adds no
time-driven text changes. The cost is up to 3 min of extra margin on a
fresh fix.

A speed cap (`maxAge` 60 s above 3 m/s) became a walk-only `moving`
cutoff. A walking estimate from a moving vehicle is wrong at any
age, and drive `maxAge` is already 90 s.

### Constants (pinned by fixtures; all unchecked tuning)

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

**Why one switch:** rather than a horizon per sailing, one switch, taken
from the typed primary, keeps the primary and `next` on the same basis, so
the footnote explains both. The reminder sheet does use a horizon per
sailing (below).

### The basis and the hold

The screens use the hold with the rider's pace,
[commute-model.md](commute-model.md#the-candidate-the-hold-and-the-basis).
This section is `holdBasis`, the form without a pace. It is pinned by
`travel/cases.json` `hold` and the `here-*` scenarios.

```
candidate(band) = T                  if ownMinutes AND band.lo ≤ T ≤ band.hi     ← your own minutes fit
                = max(T, band.hi)    otherwise                                   ← never below T
```

So in this form the basis is never below `T`. A closer position means "your
minutes still apply", never "you have more time".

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

`mode` in the key is the rider's way for the terminal (walk, bike or drive),
also while no band is usable; `Custom time` holds nothing. So a hold outlives
its band and a fix that gives none.

- The hold lives **in process memory across hide and show**. A quick
  reopen can't reset it, so GPS jitter (21 → 15 → 21 min) never moves a
  leave-by back and forth.
- It is dropped by:
  - a `show` more than 15 min after the band that set it;
  - a change of from-terminal, mode or `T`;
  - process death. It is never restored.
- While visible, nothing drops it, so within a visit a sailing's leave-by
  only moves earlier. A fix that fails, or one the table has no band for,
  leaves it as it is.
- A later fix with no band can still say the way is longer than the hold: the
  basis is then the straight line or the drive figure
  ([The straight-line floor](#the-straight-line-floor-every-estimated-way)).
- A rider who walked toward the terminal keeps the older, larger basis.
  The footnote then says `from where you were at 4:40`.
- The basis comes **from a band** exactly when `basis > T`.

**Why 15 min:** holding only until the held band's `observedAt + maxAge`
is 120 s, which wouldn't stop
jitter on a reopen a few minutes later. 15 min does, and it's still in
memory only.

### Per sailing

```
leaveBy   = effectiveDep − (basis + marginMinutes) minutes          ← as today; basis replaces accessMinutes
                                                                    (a line window adds nothing: Driver defaults)
catchable = usable AND leaveBy ≥ now                                ← unchanged
reach class, only when:
    a usable sailing that departs today or is on today's service,
    now < retainUntil, not catchable, here.band usable, and NOT otherEnd:
  slack   = lastBoatSlack (5 min) if no later usable sailing on its service date, else 0
  cannot  = NOT atFrom AND band.confident AND band.observedAt + band.reachMinutes > retainUntil + slack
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
  This rule doesn't change the trip:
  [`chooseTrip`](commute-model.md#2-which-trip-choosetrip) picks it.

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
- With no catchable boat today, rule 2's sailing is a boat still in port and
  the answer talks about it ([leave-time.md "A boat still in port"](leave-time.md#a-boat-still-in-port)):
  `Leave now` / `Might make the 10:35 ferry · last boat today` when tight,
  `Too late to walk` when it can't be made, never `No more boats today`
  while it hasn't left. The state stays `noMoreToday`, so surfaces that
  switch on state are unchanged.
- `here.ways` names the rider's other estimated ways from the same fix,
  with the minutes a tap on each would start from: that way's hold
  candidate (`holdCandidate(band, T, pace)`), so an unfirm band never counts
  for less than the usual time. A drive's includes parking. Beside a reach class, a
  way that would make the boat is named: `Biking or driving could make the
  10:35 ferry`. It never changes a leave-by, a row or the chosen way.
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
3. **Line** (at most one): `boarding line may be long at this time` when
   the answer's sailing is in a boarding-line window
   ([Driver defaults](#driver-defaults-provisional)).
4. The existing segments (operator timetable and any others), unchanged.
5. **Attribution** `{ text: "© OpenStreetMap contributors", url:
   "https://www.openstreetmap.org/copyright" }`, if and only if a band
   label is shown in 1 or 2.
6. **Demo:**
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
- **Not `max(T, armed, B)`:** that would change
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
| Attempt done, not usable, nothing held | `T`, typed or learned. With only the default, no leave time near departure ([No way to place the rider](#no-way-to-place-the-rider)) | none | `no estimate from here` (only when `near`) |
| Usable band | the hold, when `near` | from `band.reach`, `cannot` only if confident | plan label, or the bare label when `T` wins and a reach class shows |
| Band expired or the last fix gave none, hold from a band ≥ `T` | the hold | none | the plan label `from where you were at …` + attribution |
| The same, and the last fix's straight line or drive figure is longer than both | that figure | none | `at least 45 min to the terminal` |
| Band expired or the last fix gave none, hold below `T` or set by the usual time | `T` | none | none |

### Why this is conservative (invariant 4)

- In `holdBasis`, the form without a pace, `basis ≥ T` always, so no
  sailing's leave-by is later than the typed one, and within a hold the basis
  only rises. With the pace, more time than `T` needs a firm, current fix
  ([commute-model.md](commute-model.md#bounds-and-invariant-4)).
- `near` only turns on for a given sailing.
- The upper bound is rounded up. It is padded by the cell diagonal, by the
  fix's maximum age, and by the crossing or approach delay. It takes the
  worst gate.
- Only the running lower bound can say "can't". It:
  - is rounded down and compared strictly;
  - counts from the fix time and needs a confident fix;
  - is checked against `retainUntil`, with 5 min of slack on the last boat;
  - is suppressed at the route's other end;
  - otherwise falls back to "Might make it".
- No fix, or a stale, rough or moving fix, gives a typed or learned `T`, or
  the hold. It never gives a later answer, and never "can't". With only the
  default to go on, near departure there is no leave time
  ([No way to place the rider](#no-way-to-place-the-rider)). A fix outside
  coverage gives no leave time for walk and bike, and a straight-line floor
  for every way ([Too far from here](#too-far-from-here)).
- The reminder sheet's default is never later than today's. `reconcile`
  and `deliver` never see location and never move an alert later.
- Every surface that can't hold the in-memory state is typed-only
  (Interactions).

## More exact times

The table's band covers a whole grid square, so near a terminal its upper
bound can be several minutes long. With `More exact times` on, the
[router](travel-router.md) is asked about the spot the rider stands on, and
its answer narrows the band. The table still answers first, offline and alone
when there is no answer. Steps:
[time-to-terminal.md](../flows/time-to-terminal.md#ask-for-a-more-exact-time).

### The rider's choice

- Off until the rider says yes. `Want more exact times?` shows under the
  answer, on the main screen only, once there is something to ask. It stays
  until answered and never comes back after `No thanks`. It hides while the
  answer starts from a saved place or a cleared start.
- The question doesn't wait for a connection. A yes is kept on the device, and
  the first request goes out when the service can be reached.
- The switch is `More exact times`, under `Use my location` in Settings. It
  shows only while location is in use.
- Never offered to a rider the app store says is under 13, in demo mode, or on
  the Mac and the watch, which never use location. Woodstock offers it like
  WhenBoat and says "dock".
- The choice stays on the device, outside backups, so a new phone asks again.

### When it asks (pinned by arrive/cases.json `asks`)

All of these hold:

- the answer's boat departs within 90 minutes;
- the answer starts from where the rider is, not from a saved place or a
  cleared start;
- the table gave a band in the rider's way of getting there;
- the fix is 50 m accurate or better, and not moving faster than 3 m/s;
- no kept answer for this terminal is within 75 m;
- the rider isn't at the terminal, and the fix isn't an early reading;
- the main screen shows.

It asks from the rider to the terminal, with the point rounded to the router's
0.0005° grid. One question goes out at a time, and a refusal or a busy service
is left alone as for pins ([arrive-by.md](arrive-by.md#what-is-asked-about-a-place)).
A request that fails goes out again about a minute later while the rider still
stands there. A rider who walks asks about once a minute. An `On my way` trip in the
background asks nothing and reads the table.

### What an answer does (pinned by arrive/cases.json `exact`)

- The nearest kept answer counts within 200 m of the fix.
- Its minutes use the [router's factors](travel-router.md#from-an-answer-to-minutes)
  and the terminal's allowances. One and a half times the distance from the
  fix to the point, with the fix's accuracy, is added to the way.
- `hi` becomes the smaller of the two, `lo` and `floor` the larger. `reach`,
  the only bound that says a boat can't be made, stays the table's.
- An answer whose `hi` is under the table's `lo` disagrees with it, and the
  table stands. The rounded point can lie across the water.
- A narrowed band replaces a [hold](commute-model.md#the-candidate-the-hold-and-the-basis)
  that came from the table alone.

### What is kept

- On the device: the rounded point, the terminal, the paths and when they came.
  40 answers at most, for 30 days, outside backups: `exact-times.json` on
  Apple and Android, `wb:ways` in the browser (the choice is `wb:exact`).
- Turning the switch or location off, `Forget my trips` and Reset delete them,
  and an answer still on its way then is dropped.
- The service keeps nothing ([travel-router.md](travel-router.md#what-is-kept)).

## Too far from here

**Rule: never show a leave time the rider plainly can't make from where
they are.** Without it, a rider in Alameda with the trip San Francisco →
Alameda Seaplane on foot read `Leave in 28 min · Leave by 8:51 · 9:05
ferry`: beyond the walk table there was no estimate, so the answer used
the usual time as if the rider stood near the Ferry Building.

### The straight line (pinned by travel/cases.json `straight`)

`straightFromHere(table, terminal, mode, fix, now) → { minutes, tooFar,
observedAt } | null` reads what a fix says when the table gives no
estimate.

- **Null** for a way with no table (`transit`, `other`), a terminal or
  layer the table lacks, and a `noFix`, `future` or `stale` fix (the
  lookup's own constants).
- **A moving or rough fix** counts only when everywhere the rider could be
  is off the grid. Its disk is `⌈2 × accuracy⌉` m, plus `⌈speed × maxAge⌉` m
  while moving; a disk over 60 km, or one that touches the grid, gives null.
  Such a fix can't say where the rider is, but it can say they are far: a
  rider in a car an hour away is still too far to walk.
- **minutes:** the straight line to the layer's nearest access point, less
  the disk (`crowM` as the lookup measures it, each axis capped at 60 km before
  squaring), at the way's fastest plausible pace, rounded down: walk
  6 km/h (`⌊crowM / 100⌋`), bike 25 km/h (`⌊3 × crowM / 1250⌋`), drive
  100 km/h (`⌊3 × crowM / 5000⌋`).
- **tooFar** (walk and bike): the fix's disk is beyond the grid (the
  lookup's `outOfArea` rule), or every cell with a network in the disk
  grown by one cell is `254`. One `254` cell beside cells with values (a
  freeway cell, a bike cell that holds both shores) is never too far.
  Drive is never too far: a drive's `254` also marks a toll-bridge route
  the table doesn't estimate, so the table can't say a car can't get there.

### Too far: the answer (pinned by the `too-far-*` scenarios)

The platform passes `plan.tooFar = { mode, until, demo }` when
`straightFromHere` says `tooFar` for FROM in the rider's way (Walk or
Bike); `until` is the fix's `observedAt + maxAge + 1 ms`. The engine
applies it when `now < until` and the usual time's answer is a boat
departing today within the 90-minute horizon (`near`), never at the
terminal. It is decided on the usual time, so a straight-line floor that
leaves no boat catchable today never reads `No more boats today`.

The answer is then the one a rider with location off gets
([No time to the terminal](leave-time.md#no-time-to-the-terminal)), with no
invitation to turn location on:

| Field | Too far |
|---|---|
| state | `untimed`, with `answer.tooFar` true; primary and next are boats as usual |
| headline | `Departs in 22 min` |
| detail, next | `5:20 ferry · arrives 5:45`, `Then 6:05 ferry · arrives 6:30` |
| spoken | the same words, no leave time |
| rows | every boat gives the departure and the arrival only (`9:05 · arrives 9:30`) |
| footnote | `Too far to walk from here` (`Too far to bike from here`), the boarding line's note, the operator, `© OpenStreetMap contributors`, and the demo markers |
| track | rests: no boat says `your boat` or `past your leave time` |
| next change | `until`, a minute boundary or the boat leaving; before `near`, the instant the usual time's boat comes near if the fix still counts then |

What the main screen does while it lasts:

- The mode row stays live. Nothing is greyed, and no tap opens the location
  sheet: location is on.
- A tap on a row shows that boat, still with no leave time.
- `Remind me to leave` stays. Its sheet starts from the straight line, and for
  a boat still to leave today it says `Too far to walk from here` (or bike)
  where it would say `Time to leave now`. The line stays under an alert the
  rider's own minutes set. It is `sheetCannotLine`, pinned by reminders
  `sheet-too-far-*`.
- `On my way` goes, in the panel and in the sheet: there is no trip to start
  to a boat the rider can't reach. A trip already running keeps `Stop`.
- The rider's choice stands: the trip is never turned round and the way
  is never changed. The mode row and the swap button are one tap away.
- Beyond the horizon the usual time answers, as for any from-here basis:
  at 9:00 a rider at home may still plan the 5:20 from the office.
- The journey line keeps `You · 7.1 mi away` with no leg, and the
  directions button goes ([directions.md](../design/directions.md#when-theres-no-button)).
- Drive and `Custom time` never say too far.

### No way to place the rider

Location is on, and still nothing says how long the rider takes: the first
fix is on its way, it failed, or it was moving, rough or stale. The default
10 minutes would be a guess, so near departure the answer is the same one,
`Departs in 22 min`, with the footnote `No estimate from here`.

`unplaced({ estimates, source, way, placed, straight })` decides it
(pace/cases.json `unplaced`; the `unplaced-*` scenarios), and the plan
carries it as `plan.unplaced`:

- `estimates`: location is on, and the table lists FROM in the rider's way
  or is still loading. Where the table can't ever answer, the default stays.
- A typed time always answers. So does a learned one, except for a drive
  whose fix gave only a straight line: the table covers the drives it was
  learned from, not this one.
- With a band, a held estimate, the drive floor or the gate, the rider is
  placed. A walk or bike with a straight line has its floor.

`On my way` stays: the rider may be close by.

**Surfaces that never see a location** (widgets, complications, the watch,
Siri, the Quick Settings tile) can't tell that a fix failed. With location
on, they give no leave time near departure only when nothing has ever timed
the trip (`neverTimed`, pace/cases.json): the rider has no time of their own,
and no look has estimated the trip to that terminal in their way.

- One estimate is enough. A rider six minutes away keeps `Leave 5:05` from
  their first look on, though the default 10 minutes stands until there are
  five days of them.
- On Apple the app lists those terminals in the decision
  (`TripDecision.neverTimed`, ids only), which the watch gets too. A time
  typed since then counts at once. Android works it out from the trip memory
  when it draws.
- A rebuilt travel table clears the estimates
  ([Usual time and the travel table](#usual-time-and-the-travel-table)), so
  these surfaces count to the boat until the next look.
- A rider who has been timed once and then travels far away still gets a
  leave time there, unless the [too-far flag](#the-too-far-flag) is fresh.

### The straight-line floor (every estimated way)

Near departure, with no usable band in the rider's way (walk, bike or
drive) and a fresh, accurate fix, the commute plan's basis is never below
`straightFromHere`'s minutes. It joins the drive floor beyond the walk
table: the basis is the largest of the usual time, the
[hold](#the-basis-and-the-hold), the drive figure (walk only) and the straight
line (`pace/cases.json` `unbanded`). So a fix 7 miles away is never given a
14-minute walk, and a rider who got a lift away isn't left with the walk held
before it. The footnote names the longest: the hold's `30 min walk from where
you were at 4:48`, or `at least {n} min to the terminal` for the other two. A hold
from a band that equals the usual time still names it. The other two do only
when they are longer than both. Too far still removes the leave time, whatever
is held. The floor needs the table's layer for FROM in that way (every shipped
terminal has walk, bike and drive): with no table, or one the engine can't
read, the usual time answers, as with no fix.

### Re-fixing and surfaces

- While the screen stays up, a new fix is asked for before the last one
  stops counting (pace/cases.json `refixAt`, `straightAt`), whether it said
  too far, set the floor or gave nothing. The answer finds the rider again
  without a pull to refresh.
- The Mac and its menu bar never place the rider, so they never say too
  far. Every other surface without the fix reads the
  [flag](#the-too-far-flag) instead.
- Near departure the reminder sheet's default for today's boats starts at the straight
  line (the commute floor, `at least 116 min to the terminal`), never at
  the usual time, so it never offers the leave-by the answer dropped. The
  rider can still change the minutes, as for any boat.
- `Remind me` from outside the app (Android's shortcut and tile, Siri and the
  control) opens that sheet when the answer has no leave time, and sets nothing
  by itself ([siri.md](siri.md#reminders)).

### The too-far flag

**Rule: a surface that never sees a location drops the leave time for being
too far only while the app has done so in the last 10 minutes, and otherwise
gives the usual answer.** It is pinned by `flag/cases.json`.

The value is `{ v: 1, terminal, way: walk | bike, takenAt }`.

- **Written** by the app after each answer for the main screen (WhenBoat and
  Woodstock, iPhone and Android), only for the live data:
  - `answer.tooFar` is true for the shown FROM and the rider's way: write
    `takenAt = now` (whole seconds), but leave a flag for the same terminal
    and way that is under 60 s old alone;
  - the answer is not too far for the terminal the flag names: clear it
    (another terminal's flag stays);
  - location is off: clear it.
  `nextTooFarFlag` is the rule. The main screen's answer never reads the
  flag.
- **Read** by `tooFarFromFlag(flag, terminal, mode, now)`, where `terminal`
  is the surface's FROM and `mode` the way it follows for that terminal
  (the terminal's own way, else the default; none for Drive and `Custom
  time`). It gives `plan.tooFar = { mode, until: takenAt + 10 min,
  demo: none }` only when the version is 1, the flag names this terminal and
  this way, `takenAt` is not more than 5 s ahead of now, and `now <
  until`: a flag exactly 10 minutes old is stale. Anything else gives the
  usual answer (invariant 4).
- The engine then applies it as for a fix: the same state, headline,
  footnote and rows ([the answer](#too-far-the-answer-pinned-by-the-too-far--scenarios)),
  decided on the usual time's boat, so a boat beyond the 90-minute horizon
  keeps its leave time.

What each surface shows while the flag is fresh:

| Surface | Shows |
|---|---|
| Home and Lock Screen widgets, complications (Apple), Android widget and Quick Settings tile | What they show with location off: `Departs at 5:20` where the leave time was, and rows with departures and arrivals only. They reload when the flag stops counting. |
| Watch app | The app's too-far answer (`Departs in 22 min`, the footnote, the rows). It gets the flag from the phone with the decision. |
| Siri and App Shortcuts | The engine's spoken sentence: when the boat departs, and no leave time. `Remind me` and the control open the app on that boat's reminder sheet and set nothing. |
| Live Activity (iPhone) and the live countdown (Android) | The countdown for a boat from that terminal in that way **ends**: it never counts down to a leave time the flag says can't be made. The leave alert stays armed, and the countdown isn't started again for that boat. A trip the rider started with On my way is left alone. |

A different terminal or way ignores the flag, and the Mac never has one.

## Driver defaults (provisional)

> **Built.** Alameda Seaplane's park-and-walk is **3 min**, the owner's
> figure. The other terminals' parking is set from the lot type and stays
> provisional until a trip is timed (table below). Seaplane's weekday
> commute-hour boats have a **boarding-line window**: it adds **no
> minutes** to any leave-by, for any way of getting there. When the
> answer's boat is in a window, the footnote shows a note,
> `boarding line may be long at this time`. Built in the fixtures, the
> three engines, the region config, the table and the wiring on Apple,
> Android and the web. The three platforms are released together.

### The evidence

- **A real weekday-morning drive** to the 7:25 from Alameda Seaplane: the
  rider left 29 minutes before it, and beta 2 said `Leave in 12 min` (a
  17-minute plan). That trip set Seaplane's parking to 12 and added an
  8-minute line allowance.
- **The owner's figures**, after living with those numbers: from central
  Alameda, about 2 mi from Seaplane (public proxy: Littlejohn Park), it is
  under 15 min door to the ferry by car, most days, and about 3 min to
  park. The app said `28 min to the terminal` by car from there, above the
  bike ride's 23, and moved the rider to a later boat. The road routing was
  right (about 5.6 min of free flow over 3.9 km); the traffic factor, the
  slack minute and 12 minutes of parking doubled it, and the 8-minute line
  came on top. A drive estimate twice the real trip is not cautious: it
  takes a boat away from the rider.

Journey-line minutes (drive and bike, to Seaplane, at age 0) from public
places, before (`TRAVEL_VERSION` 6, parking 12) and after (7, parking 3):

| From | Drive before → after | Bike |
|---|---|---|
| Littlejohn Park | 28 → 15 | 23 |
| Washington Park | 31 → 18 | 25 |
| Mastick Senior Center | 25 → 13 | 19 |
| Franklin Park | 33 → 19 | 28 |
| Jean Sweeney Open Space Park | 27 → 14 | 18 |

On rings around every terminal with a bike layer, the drive's journey
line was at least the bike's at 59% of points at 2 km and 42% at 3 km;
after, 22% and 16% (18% and 11% without San Francisco, whose garages keep
15 min of parking).

So the table's drive `hi` was tuned to short trips (pipeline step 10,
`TRAVEL_VERSION` 7), Seaplane's parking became 3, and the line became a
note. The landmark `littlejohn-to-seaplane-by-car` holds it: the drive's
`hiC` at most 9, its journey line at most 15, and below the bike's.

### Parking by terminal

`parkAndWalkMinutes` in `service/src/regions/sfbay.ts` (and
`web/src/data/sfbay-driver-defaults.json`). It reaches riders through the
table: a drive band's `hi = hiC + parking + agePad + approachDelay`.

| Terminal | Minutes | Basis |
|---|---|---|
| alameda-seaplane | 3 | The owner's figure. |
| harbor-bay | 4 | Provisional, untimed: a large free lot beside the terminal. |
| main-street-alameda | 4 | Provisional, untimed: a large free lot beside the terminal. |
| richmond | 4 | Provisional, untimed: a free lot beside the terminal. |
| vallejo | 5 | Provisional, untimed: the garage and lot across Mare Island Way. |
| larkspur | 6 | Provisional, untimed: a very large lot, and the far rows are a walk. |
| sausalito | 6 | Provisional, untimed: city lots one to three blocks away. |
| oakland, jack-london-water-shuttle | 10 | Paid garages blocks away. |
| sf-ferry-building (all three entries) | 15 | Paid garages blocks away. |
| alameda-bohol-circle 6, south-san-francisco 5, mare-island 4, tiburon 6, tiburon-21-main 6, treasure-island 5 | as listed | Unchanged placeholders. |
| angel-island | 0 | Walk-only. |

A parking number the rider typed for a commute still wins. Browsing by
car takes the table's number on all three platforms: there is no browse
parking stepper (Apple and Android passed a stored browse number before;
Apple still decodes it so old settings load, and nothing reads it).

### The line window

A terminal may list boarding-line windows:

```ts
line: [{ minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30" }]
```

- `days` are ISO weekdays (Monday = 1). `from` and `to` are
  terminal-local `HH:MM`, both inclusive, to the minute.
- A sailing is in a window by its **scheduled** departure, on the
  terminal's own clock. An estimate never moves a boat in or out.
- `minutes` stays in the format and is ignored.
- **Seaplane: weekday departures 6:00–9:30. Every other terminal: none.**

```
inLineWindow(line, scheduledDeparture) → boolean       (labels `lineNote`)
leaveBy = effectiveDep − (basis + marginMinutes) minutes   (no line term)
```

A window never changes a leave-by, a row, `near`, a hold, a reminder or
the track. It changes one thing: when the answer has a primary sailing in
a window, the footnote adds the `line` segment after the plan and any
`here` segment, before the operator's. It is the same for a walker, a
driver, a bike and a rider browsing: everyone stands in the same line.
Woodstock has no windows, so no note.

### Text (engine strings)

| Key | Display | Spoken |
|---|---|---|
| `footnote.lineNote` | `boarding line may be long at this time` | `The boarding line may be long at this time` |

In all six languages. The footnote is joined with ` · `, so the note is in
lower case like `no estimate from here`. The plan segment never names the
line.

### Usual time and the travel table

A learned usual time is the largest `hi` of the rider's recent looks
(pace.ts `usualMinutes`), and each look keeps the estimate it had. After a
table rebuild, old looks would keep the old, slower drive times for days.
So every platform keeps the version (`tt-…`) of the table the trips'
estimates came from next to the trip memory (Apple `TripDevice.estimatesTable`,
Android `TripFile.estimatesTable`, web `wb:tripsTable`). When the loaded
table's version differs, the estimates are cleared once and the new
version is kept; a device with none kept counts as a change. The trips
themselves (pairs, times, picks) stay. No engine or fixture change.

### Data and API

- **Region config** (`TerminalAccess`): optional `line: LineWindow[]`, in
  the table's version hash.
- **Travel table:** a terminal may carry `line`, after
  `crossingDelayMinutes`. `apiVersion` stays 1.
- **Engine:** `Plan.line`; `inLineWindow(line, scheduledDeparture)`;
  `planLine(table, terminal, timeZone)`; footnote kind `line`. `Evaluated`
  has no line minutes, and `footnotePlan(plan)` takes no line.
- **Fixtures:** labels `lineNote`; scenarios `line-real-trip-beta2`,
  `line-real-trip` (Drive 12 + 3 parking + 5 margin: leave by 7:05 for the
  7:25, `Leave here in 9 min`, with the note), `line-rider-parking-kept`,
  `line-midday-boat-none` (no note on the 10:00), `line-own-total-note`,
  `line-walker-note`, `line-here-drive`, `line-tomorrow`,
  `line-near-hold-without-line`, `line-near-hold-never-later` (now equal
  to the line-less one, plus the note), `line-near-no-hold`,
  `line-window-typed-plan` and `-no-line`; reminders `sheet-line-*` and
  `remind-target-line` (the line adds nothing to the sheet).
- **No service API change.**

### What is built, and what ships later

| | Where the numbers come from | Reaches |
|---|---|---|
| Apple | The bundled travel table, copied into the shared settings (`DriverDefaults`) | main screen, widgets, the watch, App Intents, the heads-up |
| Android | The bundled travel table, read once per process (`DriverDefaultsCache`) | main screen, widget, tile, timetable, the heads-up |
| Web | `web/src/data/sfbay-driver-defaults.json`, from the region config | the board, its sheet and timer |

The service's `test/unit/driver-defaults.test.ts` holds them together: the
web bundle and the shipped table must both equal the region config.

- **The commute editor** starts `Parking and walk` at the terminal's usual
  minutes only at a terminal that lists a line window (Seaplane), and
  never below the 5 every terminal started at; Seaplane's 3 leaves it at
  5. Its one help line, `WhenBoat’s usual for Alameda Seaplane is 3 min.`,
  shows only while the rider's own number is under the usual. There is no
  line help: the line adds no minutes.
- **What an existing rider gets:** a saved drive commute at Seaplane is 8
  minutes later on weekday-morning boats than the last build (the line
  allowance is gone) and gets the note; a drive band from Seaplane drops
  by the parking (12 to 3) and the drive factor.

### Owner questions (driver defaults)

- **D4. Time the provisional terminals.** Every parking value marked
  provisional above is a guess from the lot type, and the short-trip
  traffic factor is untimed across the estuary. One timed trip at each
  would settle it.
- **D5. Where the windows live.** The region config, read from the
  bundled table by the apps and from a bundled JSON by the web. The
  terminal catalog would reach every surface with a service deploy, at
  the cost of an API change.
- **D6. Paid-parking days.** Tuesday to Thursday the Seaplane lot fills.
  A second window or a higher parking number on those days, once there is
  a timed trip?
- **D7. A driver who only browses.** With `Getting there: Drive` and no
  location band, the plan is the generic 10 + 5 at every terminal, with no
  parking.

## Bike

> **Bike timing to the terminal, estimated from where you are exactly
> like walk and drive.** The band from the table, the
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
> is not checked tuning, and `bikeBoardingMinutes` is PROVISIONAL, until
> timed rides replace them (none of the 10 owner-timed rides exists).

### Decisions (built as the defaults; each is an owner question)

- **B1. The bike comes aboard.** Bikes ride free on San Francisco Bay Ferry
  and Golden Gate Ferry (the owner's statement; each operator's current
  policy and its capacity per boat are not checked, and capacity is not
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
    `Custom time` and type their minutes (question B1b).
- **B2. Routing: GraphHopper's own bike model.** The realistic profile
  `bike` is the built-in `bike.json` plus `no_private_bike.json` and
  `no_ferry.json`: it keeps one-ways and bike access, pushes where OSM says
  to dismount, and never crosses a bridge span bikes may not use (there is
  no such edge in a bike tree, so no bridge box is needed). The lower-bound
  profile `bike_lo` is a fast rider: a constant 25 km/h (an e-bike's
  assisted speed, not checked), `distance_influence: 0`, every way a bike may
  use in either direction, private ways allowed, like `foot_lo` and
  `car_lo`. **Hills:** the local GraphHopper setup has no elevation (the
  committed config sets no `graph.elevation.provider`, and the built graph's
  encoded values include no slope), so the climb is **not checked** and the
  upper bound is padded instead (`hillFactor` 1.5, below). Adding elevation
  needs a download (SRTM or CGIAR tiles) and is question B2b.
- **B3. The table: an optional bike layer, `apiVersion` stays 1.** See
  [Format (bike)](#format-bike). Old app builds (beta 2 and 3) and every
  older reader keep working; `TRAVEL_VERSION` goes to 5 (6 since the
  [review](#the-first-bike-table)); the graph is built
  in a **fresh folder**, `graph-travel-v5` (the existing `graph-travel` is
  never deleted). Attribution is unchanged: `© OpenStreetMap contributors`.
- **B4. Bike is a choice wherever the rider says how they get there.**
  `Getting there` gains **`Bike`** (SF Symbol `bicycle`, Material
  `directions_bike`), listed second, after `Walk`; `Bike, bus or another
  way` becomes **`Custom time`** (its stored id, `other`, is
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
  `gettingThere`; the Android list is not checked), so adding Bike there is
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
  or its OSM bicycle tags (not checked, owner question B13). Bike there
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
  (not checked coverage, question B9). The codes 254 and 255 mean what they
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
  under the 200 KB budget (not checked until the build; question B10).
- **Version:** `TRAVEL_VERSION` 6 (5 before the straddle rule). The hash already covers every config and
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
Not checked (the import fails loudly when one is missing). The two new files:

- `no_private_bike.json`: `{"priority":[{"if":"bike_road_access == PRIVATE","multiply_by":"0"}]}`.
- `bike_lo.json`: `{"distance_influence":0, "priority":[{"if":"!bike_access && !backward_bike_access","multiply_by":"0"}], "speed":[{"if":"true","limit_to":"25"}]}`.
  The `backward_` form (both directions, so a one-way never lengthens the
  lower bound: a rider may walk the bike against it) is not checked syntax in
  11.1; if it isn't accepted, `bike_lo` keeps one-ways and the reach's
  `− 1` and the 30 km/h straight line stay the only slack (validation
  checks `reach ≤ truth`).

Steps, as walk's and drive's:

1. **Snap check** of every bike point under `bike` and `bike_lo` (25 m).
2. **Trees:** one `/spt` per bike point per profile, `time_limit=3600`
   (seconds: an hour at 25 km/h is far beyond ±8 km). About two calls per
   walk gate (unchecked count).
3. **Ferry check, samples, presence and fill** as walk's, with a 50 m
   `/route` lattice (not checked, between walk's 25 m and drive's 125 m).
4. **Bike cell** (per point, then combined like walk's gates: `lo` min,
   `hi` max, 254 if any point gives 254):
   - no presence: `255`;
   - presence but no `bike` sample, or any sample within 5 min of the time
     limit: `254`;
   - `lo = max(0, floor(min t_lo / 60 s) − 1)` from `bike_lo` (the −1 covers
     the cell);
   - `hi = ceil((hillFactor × max t_bike + 75 s) / 60 s)`, `hillFactor` 1.2
     with no elevation (not checked, B2b and B7), 75 s half a cell's diagonal
     (177 m) at about 8.5 km/h, a rider wheeling to the street; `hi > 253`
     gives `254`. The first bike table used 1.5 and 150 s: its upper bound
     read as walking pace beside the terminals (see
     [the first bike table](#the-first-bike-table)).
     GraphHopper's own pushing sections (a dock approach OSM says to walk)
     are in `t_bike` already, so they are scaled by the factor too
     (not checked how much that adds at the Ferry Building).
   - **Straddle:** a cell whose own `bike` rides differ by more than
     `straddleS` 480 s (the realistic tree's largest time in the cell minus
     its smallest, the 40 m margin included) is `254`. Such a cell holds two
     pieces of network a short ride apart only by a long way round, such as
     both shores of the Oakland estuary at the Jack London and Bohol Circle
     docks: its `lo` would come from one shore and its `hi` from the other.
     A 250 m cell with its margin is under 0.5 km across, about 2 min at
     GraphHopper's bike speeds and 6 min wheeled (not checked). Walk cells
     (125 m) keep their own barrier rule; drive is unchanged.
   - No bridge boxes: a toll bridge with a bike path (the Bay Bridge's east
     span to Yerba Buena Island; the Richmond–San Rafael path, its status
     not checked) is ridden as OSM maps it.
5. **Validation:**
   - graph consistency per terminal for bike, with `bike` for `hi` and
     `bike_lo` for `lo` and reach, against the same targets;
   - **ground truth:** at least 10 owner-timed rides (unchecked count),
     including climbs (Vallejo, Sausalito, Tiburon, San Francisco) and both
     Woodstock docks; `reach ≤ truth`, `lo ≤ truth` and `hi ≥ truth` for an
     everyday rider;
   - **landmarks** (two-sided, not checked): Bohol Circle dock →
     `jack-london-water-shuttle` by bike is a band whose reach is ≥ 5 min
     (through the Posey Tube or round by a bridge, never the 650 m straight
     line; whether OSM lets bikes use the tube's walkway is not checked);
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

All of it unchecked tuning (question B7).

### Engine rules and strings (bike)

Everything in [Engine rules](#engine-rules) holds with `mode` `bike`: the
horizon, the hold (its key includes the mode), the reach classes and
`cannot`, the other-end rule, the footnote and the reminder sheet. The
boarding line adds no minutes to a bike either; its note shows in the
footnote as for every way of getting there.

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
  `.fitness` configuration for a ride (not checked, probe P1 as for walk),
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
- `pace`: `gettingThere` (Bike; `Custom time`), and bike cases in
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
   `graph-travel-v5`, the bike landmarks and ground truth,
   `TRAVEL_VERSION` 6 (the straddle rule) and the across-the-water check.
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
  a few hundred MB, not checked) so the climbs are routed rather than padded
  (by 1.2; the first table's 1.5 read as walking pace)?
- **B3.** An optional layer inside `apiVersion` 1 (built), not a new table
  file or version path.
- **B4.** `Bike` second in `Getting there`, `other` relabelled `Custom
  time` (built). **B4b:** should choosing Bike also clear `ownTime`
  at terminals whose migrated leg was a bike (built: no; the row's `Use
  WhenBoat's estimate` does)?
- **B5.** Bike in Woodstock (built: one list).
- **B6.** The label word: `bike ride` (built: `9 min bike ride from here`,
  `Can't bike to …`), or `by bike` / `cycle`?
- **B7.** The tuning: maxAge 90 s, `moving` above 12 m/s, maxRadius 600 m,
  spread 30 min, noNetPad 2 min, 30 km/h straight line, the hill factor
  (**1.2**; the first table's 1.5), the cell pad (**75 s**; the first 150 s)
  and the straddle limit (**480 s**). The measured bands are in
  [the first bike table](#the-first-bike-table): a handful of timed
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
  mode is not proposed. **Superseded:** `Walk or drive` itself
  was removed in 1.1 (commute-model.md "Getting there").
- **B9.** Coverage ±8 km at about 250 m (built in the format), or ±6 km to
  save space?
- **B10.** If the built table passes 200 KB deflated: raise the budget to
  250 KB, or shrink the bike grid (B9)?
- **B11.** Bike capacity per boat (full bike racks) stays an idea, not a
  rule (built: nothing models it).

### The first bike table

The first bike table, `tt-261205-50579de0` (never released), had three
problems. Each set a rule:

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

Sample bands on **`tt-261205-c541f28d`** (web engine, 10 m accuracy, age 0, pace
`About right`; `bike` is the band label's `lo–hi` including the boarding
minute, the 3 min age pad and the crossing delay; not checked: no timed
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
Not checked);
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
  - leave states: headline (`Leave here in 14 minutes`, `Leave here in 1 hour 15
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

- **Trips.** Location picks the FROM terminal and the trip memory picks TO,
  never while `On my way` runs and never over a manual pick
  ([commute-model.md section 2](commute-model.md#2-which-trip-choosetrip)).
  `Getting there` is `Walk`, `Bike`, `Drive` or `Custom time`, remembered per
  departure terminal ([Getting there](commute-model.md#getting-there)).
- **Commutes, for settings without a trip**
  ([leave-time.md](leave-time.md#the-commute-direction-before-the-commute-model)).
  - Each window uses its own `mode` and minutes. `walk` and `drive` get
    estimates; `bike`, `transit` and `other` keep typed minutes. A saved
    window that bikes stays the rider's own minutes, as migration keeps them
    (`ownTime`, [Bike](#bike) B4): bike estimates come only through `Getting
    there` = `Bike` (the Apple and Android route
    for a saved window keeps bike typed-only, pinned by their
    `aCommuteThatBikes…` and `HereReminderTest` cases).
  - `ownMinutes` is true, so a commuter at their usual origin or closer
    sees no change.
  - Location never flips the direction and never changes captions or
    `inWindow`.
  - The routine heads-up is planned in the background, so it always uses
    typed minutes.
- **Browsing, for settings without a trip.** It uses `Getting there when
  browsing` (`Walk` or `Drive`). `ownMinutes` is false, so a usable band sets
  the basis to `max(T, band.hi)`.
- **Reminders.**
  - The sheet's travel stepper starts at `sheetAccessMinutes` (above). The
    caption under it shows the band label, the attribution and any demo
    marker, but only when the band set the default.
  - `reconcile` and `deliver` take no location input. They keep the
    existing rule that an armed alert is never moved later. An alert armed
    from a band-derived default fires at that earlier time even if the
    rider then walks closer, which is conservative.
  - Only minutes are saved (see "What stays on the device").
  - A `cannot` sailing can still be armed from a sheet already open on it, or
    opened from a notification or a link (the rider may know better, for
    example a taxi). Its row doesn't open the sheet. The sheet shows the cannot line and up to two
    `alternativeLabel` actions. The cannot line is
    `sheetCannotLine(board, sailingId, plan, here, now, clock)`: rule 2's
    note for that sailing with full times (`Can't walk to the 5:20 PM ferry
    in time`, ` · est. 5:22 PM` when a fresh estimate moved it) while its
    main-screen row is `cannot`, else none. It replaces `Time to leave now`,
    stays under an alert the rider's own minutes arm, and is worked out from
    the live clock and fix (never once when the sheet opens). Too far from
    here, the line is the footnote's `Too far to walk from here`
    ([Too far: the answer](#too-far-the-answer-pinned-by-the-too-far--scenarios)).
    Pinned by reminders `sheetCannot`.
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
    - result: `Leave here in 6 min`, `Leave here by 5:06 · 5:26 ferry`,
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
  `Getting there`. (As built since 1.1: Walk, Bike, Drive or `Custom
  time`, remembered per departure terminal; commute-model.md
  "Getting there".)
- With Drive: no parking stepper. Browsing by car takes the terminal's
  usual value from the table on all three platforms
  ([Driver defaults](#driver-defaults-provisional)).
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
5. **WhenBoat on iPhone and Android, an active trip only:** while a trip the rider started with On my way runs, until
   [the gate](live-activity.md#the-gate-when-location-must-stop) stops it;
   at most one evaluation every 20 s.

Fixes are one-shot only, never continuous updates, except during that trip:

- One request may read several positions before its fix, and it ends with
  the fix or the timeout.
- The timeout is 15 s.
- There's no separate age-on-arrival limit (the engine decides).
- A pending fix is cancelled on hide.
- Never from background refresh, WorkManager, App Intents, widgets,
  reminders or reconcile. The trip's own session (iOS
  `CLBackgroundActivitySession`) or location service (Android), started by
  a rider's tap inside WhenBoat and never by a URL, is the only background
  source.
- **Web board:** the same triggers, with no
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

### The first reading

While no fix counts and one is on its way, the
[journey line](commute-model.md#the-journey-line) reads `You · finding your
location…`. On iPhone, iPad and Android, a request's first reading within 100 m
is used at once for the distance, the estimate and the answer, and the line
says `about 15 min walk`. The request goes on, and its fix replaces the
reading and drops the `about`. The reading counts in the rider's own way, with
that way's speed limit: a drive has none, so a reading in a moving car counts.
An early reading never reaches `nearHold`, `chooseTrip`, the pace
hold or the trip memory: a hold only rises, so a rough reading would keep its
extra minutes for 15 minutes. A hide or a cancel drops it. The browser gives
one position per request, so the web board has no early reading.

| Platform | v1 | How |
|---|---|---|
| iPhone, iPad (WhenBoat, Woodstock) | yes | **Permission:** When In Use only (never Always). WhenBoat adds `UIBackgroundModes` `location`, `CLBackgroundActivitySession` and `CLLocationUpdate.liveUpdates`, used only during a trip the rider started with On my way, on iPhone (never iPad), in `CoreLocationProvider` only. `NSLocationWhenInUseUsageDescription` in each target (draft: "WhenBoat uses your location on this device to estimate how long it takes you to get to the terminal. WhenBoat never sends or saves your location." Woodstock says "Woodstock" and "dock"). **Request:** `CLLocationManager.startUpdatingLocation()` until a reading is enough, then stopped, under `#if os(iOS)` in the app targets only, behind a protocol injected like `WBClock`. The main screen asks as for a walk, whatever the way, because each fix also finds the closest terminal ([when fixes are taken](commute-model.md#when-fixes-are-taken)). Enough is 30 m for a walk or a bike and 100 m for a drive, or, 8 s after the ask, the most accurate reading so far (`FixReadings`). A reading from before the ask is skipped, as the web's `maximumAge: 0`; when nothing newer comes within 3 s, `requestLocation()` asks for one instead. **Accuracy:** walk asks `kCLLocationAccuracyNearestTenMeters`, because waterfront Wi-Fi is sparse and a cell fix would be `rough` exactly where barriers matter; drive asks `kCLLocationAccuracyHundredMeters`; a `rough` result gets one retry at `kCLLocationAccuracyBest` (not checked how often it's needed), and so does, when finding the terminal (the commute model's `nearHold`), a result over `precise` (30 m) near close terminals, which the near hold would count for nothing (2026-12-07, parity with Android's walk request); far from close terminals the first result decides. The more accurate of the two is the fix (the first when the retry is rougher or brings nothing); each request keeps its own 15 s timeout. WhenBoatKit gets plain numbers and never imports CoreLocation. No `NSLocationDefaultAccuracyReduced`, and no temporary full accuracy in v1. **Grant states:** "Allow Once" works for that visit, and when the grant lapses the toggle turns itself off (never re-prompt). Denied: the toggle stays on and shows the status row. After a restore on a new device the toggle comes back but the permission doesn't, so the status row shows. **Known limitation (built, v1):** an Allow Once grant that lapses while the app isn't running isn't noticed after the relaunch (iOS then reports "not determined" to a process that never saw the grant), so the toggle stays on with `Location is off for WhenBoat` (or Woodstock) instead of turning itself off; it never prompts. |
| Android phones (both flavors) | yes | **Permission:** manifest `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION`, requested together from the toggle. Never `ACCESS_BACKGROUND_LOCATION`. No location foreground service, except one of type `location` while a WhenBoat trip the rider started runs (Woodstock's manifest removes it). `uses-feature` `android.hardware.location.gps` and `.network` with `required="false"`. **Request:** one update request, `LocationManagerCompat.requestLocationUpdates` (androidx.core 1.18, already shipped), with no Play services. The main screen asks as for a walk, whatever the way, because each fix also finds the closest terminal ([when fixes are taken](commute-model.md#when-fixes-are-taken)). A walk's request ends with the first reading taken after the ask that is within the engine's `precise` (30 m, `PRECISE_ACCURACY_METERS`); without one by the 15 s timeout the most accurate new reading is the fix. Apple gets there with one retry at best instead: after a `rough` fix, and, finding the terminal, after one over 30 m near close terminals; Android waits for 30 m on every walk request, even far from close terminals. A drive's request ends with its first new reading. A new reading with no accuracy ends either request (as Apple's `noFix`) with the most accurate one kept so far, or none. A reading from before the ask (the platform's cache) is never a fix, as the web's `maximumAge: 0`; `getCurrentLocation` (no longer used) returned a last location under 30 s old, so the confirming fix was the first reading again (versionCode 3's `Couldn't find you just now`). Provider: walk takes `fused` if present, else `gps`, else `network`; drive takes `fused`, else `network`, else `gps`. Whether fused quality can be set without Play services is not checked. When location is off, send the rider to settings. "Only this time" works like Allow Once. **Play:** the precise-location declaration, per the "Minimum Scope" policy, opens in December 2026 and is mandatory from 2027-01-27. This was read through a fetch summary, so the wording, and whether it applies at targetSdk 36, are not checked. The location button comes with targetSdk 37. |
| Web board (whenboat.app) | **yes** | **Permission:** the browser's geolocation permission, on whenboat.app only (`Permissions-Policy: geolocation=(self)`); whenboat.com keeps `geolocation=()` and never asks. Secure contexts only: without `isSecureContext` and `navigator.geolocation` the section isn't shown. **Request:** `getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })`, behind a provider interface with an injected clock (`web/src/lib/client/location.ts`). Only the switch's tap (and, in Settings, `Use my location`) may raise the browser's prompt: the call is made synchronously inside that tap. Every other fix (on show, at the re-fix time, a new route) is taken only while the Permissions API says `granted`, never on `prompt` or unknown. **Table:** the board's own `/data/sfbay-travel.deflate`, read for location only while the switch is on (also fetched once per page load with the switch off, for the directions link's point: [directions.md](../design/directions.md#web-board)), kept in page memory and the browser's HTTP cache (a day). **Grant states:** browsers have no precise/approximate grant, so a coarse fix (iOS Precise Location off, desktop IP or Wi-Fi location) is `rough`: no `Precise Location is off` row, and `no estimate from here` near departure. Denied (also a policy block): the switch stays on with `Location is off for WhenBoat` and a web line instead of `Open Settings` (a page can't open site settings). `prompt` after a reload (Safari reports `prompt` until the page uses the API; Chrome's "Allow this time" and Firefox's temporary grant lapse to it) doesn't turn the switch off, because `prompt` doesn't prove a lapse: no automatic fix, the main screen stays typed, and Settings shows `Not using your location yet` with `Use my location` (draft copy, owner to confirm) whenever the grant isn't `granted` (`prompt`, unknown, a dismissed prompt, a temporary grant the browser still reports as `prompt`) and there's no usable band for the route on screen. A no from the browser while it reports `granted` (the device or the browser blocking location) shows `Location is off for WhenBoat` with the help line, never `Use my location`. **Switch:** saved as it's switched, as in the apps; the rest of the dialog waits for Save. **Open (owner decision, not checked on real devices):** if Safari really reports `prompt` on every new visit, an iPhone rider gets no estimate on a visit until they open Settings and tap `Use my location`, since the main screen never nags; options are a one-tap affordance near departure or a Settings line saying the browser asks again each visit. **Memory:** a reload or a closed tab is process death; a hidden page never starts a fix and drops a pending one's result. |
| Mac, Apple Watch, widgets, Lock Screen, Live Activity, complications, Quick Settings tile, menu bar, App Intents, Siri, Shortcuts, Control Center | never in v1, with one exception | Typed minutes. The Mac app reads only the table's terminal facts (the driver defaults and the directions points), never with a position. **Exception:** the Live Activity (and the watch's and CarPlay's mirrors of it) and the Android trip notification show the engine's claim during a WhenBoat trip the rider started; they never receive a fix, a band or a position. The widgets, watch, Siri, the Live Activity and the tile also read the [too-far flag](#the-too-far-flag) (a terminal, a way and a time). |

Store labels:

- **App Store privacy label:** unchanged. Data processed only on the
  device "is not 'collected'" (Apple's privacy details page). This holds
  only while no coordinate, and no request chosen by position, leaves the
  device. The Live boats maps are the exception. The 2D one asks for tiles
  around the rider's closest dock, and for some 60 km wide on `My location`.
  The 3D one asks for finer models of the blocks it looks at closely, about
  3 km each ([rules](content-packs.md#finer-models)).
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
     ;
    - why, and that it's asked only from the Settings toggle;
    - "never on Mac, watch, widgets, Lock Screen, Live Activity,
      complications, the tile, the menu bar, intents or whenboat.com; no
      background location".
  - **Network (web board):** `GET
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
      `apiVersion` 2: `noTable`. (Mode `bike` has its own
      cases, in [Fixtures (bike)](#fixtures-bike).)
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
| `here-browse-farther` | 16:40 · BROWSE · 11–21 r6 @16:40, held 21 | `Leave here in 14 min` / `Leave here by 4:54 · 5:20 ferry` / `Next option: leave 5:39` | `11–21 min walk from here + 5 min margin` · `{operator}` · `© OpenStreetMap contributors` | `Leave here in 14 minutes. Leave here by 4:54 PM for the 5:20 PM ferry. Next option: leave at 5:39 PM.` |
| `here-tight` | 16:58 · BROWSE · 11–21 r6 @16:58 | `Leave here in 41 min` / `Leave here by 5:39 · 6:05 ferry` / `Next option: leave 6:34` / note `Might make the 5:20 ferry if you leave now`; 5:20 row `leave now · might make it` | as `here-browse-farther` | `Leave here in 41 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Might make the 5:20 PM ferry if you leave now.` |
| `here-tight-boundary` | 17:14:30 · BROWSE · 11–21 r6 @17:14:00.000 | `Leave here in 24 min` / `Leave here by 5:39 · 6:05 ferry` / `Next option: leave 6:34` / note `Might make the 5:20 ferry if you leave now` (17:14:00 + 6 min = 17:20:00, strict) | as above | `Leave here in 24 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Might make the 5:20 PM ferry if you leave now.` |
| `here-cannot` | 17:14:30 · BROWSE · 11–21 r6 @17:14:00.001 | as above, note `Can't walk to the 5:20 ferry in time`; 5:20 row `can't walk there in time` | as above | `Leave here in 24 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Can't walk to the 5:20 PM ferry in time.` |
| `here-cannot-unconfident` | as `here-cannot`, band not confident | as `here-cannot`, but note `Might make the 5:20 ferry if you leave now` and 5:20 row `leave now · might make it` | as above | as `here-tight-boundary` |
| `here-cannot-delay-reopens` | 17:16 · BROWSE · board: 5:20 fresh est. 17:28 (observed 17:10) · 11–21 r6 @17:15:30 | `Leave here in 23 min` / `Leave here by 5:39 · 6:05 ferry` / `Next option: leave 6:34` / note `Might make the 5:20 ferry if you leave now · est. 5:28` (17:21:30 ≤ 17:28, though without the estimate 17:21:30 > 17:20 would be `cannot`; the leave-by still comes from 17:20) | as above | `Leave here in 23 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Might make the 5:20 PM ferry if you leave now, est. 5:28 PM.` |
| `here-commute-fits` | 16:48 · EVENING · 11–21 r6 @16:48 → held 15 | exactly `evening-12-min`: `Leave here in 12 min` / `Leave work by 5:00 · 5:20 ferry` / `Next option: leave 5:45` | `Walk 15 min + 5 min margin` · `{operator}` (no attribution) | `Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.` |
| `here-commute-closer` | 16:48 · EVENING · 2–6 r1 @16:48 → held 15 | exactly `evening-12-min` (location never makes it later) | as `here-commute-fits` | as `here-commute-fits` |
| `here-browse-closer` | 16:48 · BROWSE · 2–6 r1 @16:48 → held 10 | `Leave here in 17 min` / `Leave by 5:05 · 5:20 ferry` / `Next option: leave 5:50` | `10 min to the terminal + 5 min margin` · `{operator}` | `Leave here in 17 minutes. Leave by 5:05 PM for the 5:20 PM ferry. Next option: leave at 5:50 PM.` |
| `here-commute-farther` | 16:30 · EVENING · 22–38 r13 @16:30 | `Leave here in 7 min` / `Leave here by 4:37 · 5:20 ferry` / `Next option: leave 5:22` / note `Can't walk to the 4:35 ferry in time` (16:43 > 16:35); 4:35 row `can't walk there in time` | `22–38 min walk from here + 5 min margin` · `{operator}` · attribution | `Leave here in 7 minutes. Leave here by 4:37 PM for the 5:20 PM ferry. Next option: leave at 5:22 PM. Can't walk to the 4:35 PM ferry in time.` |
| `here-typed-with-reach` | 16:30 · EVENING · 11–21 r6 @16:30 → held 15 | `Leave here in 30 min` / `Leave work by 5:00 · 5:20 ferry` / `Next option: leave 5:45` / note `Can't walk to the 4:35 ferry in time` (16:36 > 16:35) | `Walk 15 min + 5 min margin` · `11–21 min walk from here` · `{operator}` · attribution; spoken `Walk 15 minutes, plus 5 minutes' margin` · `11 to 21 minutes' walk from here` · `{operator}` · `Copyright OpenStreetMap contributors` | `Leave here in 30 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM. Can't walk to the 4:35 PM ferry in time.` |
| `here-drive` | 16:40 · BROWSE, drive · drive 11–21 r9 @16:40 (drop-off 2) | as `here-browse-farther` | `11–21 min drive from here + 5 min margin` · `{operator}` · attribution; spoken `11 to 21 minutes' drive from here, plus 5 minutes' margin` | as `here-browse-farther` |
| `here-held` | 16:43 · BROWSE · held 21 (11–21 r6 @16:40), band 8–15 r5 @16:42:30 | `Leave here in 11 min` / `Leave here by 4:54 · 5:20 ferry` / `Next option: leave 5:39` | `11–21 min walk from where you were at 4:40 + 5 min margin` (h24 `16:40`) · `{operator}` · attribution; spoken `11 to 21 minutes' walk from where you were at 4:40 PM, plus 5 minutes' margin` | `Leave here in 11 minutes. Leave here by 4:54 PM for the 5:20 PM ferry. Next option: leave at 5:39 PM.` |
| `here-band-expired` | 17:10 · BROWSE · held 21 (11–21 r6 @17:05), band expired at 17:07:00.001 | `Leave here in 29 min` / `Leave here by 5:39 · 6:05 ferry` / `Next option: leave 6:34` / note `Past your leave time for the 5:20 ferry`; no reach rows | `11–21 min walk from where you were at 5:05 + 5 min margin` · `{operator}` · attribution | `Leave here in 29 minutes. Leave here by 5:39 PM for the 6:05 PM ferry. Next option: leave at 6:34 PM. Past your leave time for the 5:20 PM ferry.` |
| `here-off-segment` | 16:48 · EVENING · `off(outOfArea)`, no hold | `evening-12-min` text | `Walk 15 min + 5 min margin` · `no estimate from here` · `{operator}`; spoken `Walk 15 minutes, plus 5 minutes' margin` · `No estimate from here` · `{operator}` | as `here-commute-fits` |
| `here-off-no-table` | 16:48 · EVENING · `off(noTable)`, no hold (a terminal the table doesn't hold, or another operator's gates: `pairHere`, leave-time.md "Several operators") | `evening-12-min` text | as `here-off-segment` | as `here-commute-fits` |
| `here-pending` | 16:48 · EVENING · `pending` | `evening-12-min` text | `Walk 15 min + 5 min margin` · `{operator}` | as `here-commute-fits` |
| `here-off-denied`, `here-off-approximate`, `here-off-not-estimated` | 16:48 · EVENING · `off(denied)`, `off(approximate)`, `off(notEstimated)`, no hold (near) | `evening-12-min` text | `Walk 15 min + 5 min margin` · `{operator}` (never `no estimate from here`: the switch-off case) | as `here-commute-fits` |
| `here-denied-ignores-hold`, `here-approximate-ignores-hold` | 16:40 · BROWSE · `off(denied)` or `off(approximate)`, held 21 (11–21 r6 @16:40, key matches) | the typed answer: `Leave here in 25 min` / `Leave by 5:05 · 5:20 ferry` / `Next option: leave 5:50` | `10 min to the terminal + 5 min margin` · `{operator}` | `Leave here in 25 minutes. Leave by 5:05 PM for the 5:20 PM ferry. Next option: leave at 5:50 PM.` |
| `here-departs-today-by-estimate` | Mon 23:25 · BROWSE · board: 20:10, then Tue's service 00:05 with a fresh estimate 23:58 (observed 23:20) · 11–21 r6 @23:25, held 21 | `Leave here in 7 min` / `Leave here by 11:32 · 12:05 ferry` / `Last boat of the day` / note `Estimated 11:58 departure · leave by 11:32` (it departs today by its effective departure, so it is `near`; by its scheduled departure or service date it would be tomorrow's and typed) | `11–21 min walk from here + 5 min margin` · `{operator}` · attribution | `Leave here in 7 minutes. Leave here by 11:32 PM for the 12:05 AM ferry. Last boat of the day. Estimated 11:58 PM departure, leave by 11:32 PM.` |
| `here-beyond-horizon` | 15:04:30 · BROWSE · 11–21 r6 @15:04:30 (4:35 departs after now + 90 min → not `near`, nothing held) | `Leave here in 1 hr 15 min` / `Leave by 4:20 · 4:35 ferry` / `Next option: leave 5:05` | `10 min to the terminal + 5 min margin` · `{operator}` | `Leave here in 1 hour 15 minutes. Leave by 4:20 PM for the 4:35 PM ferry. Next option: leave at 5:05 PM.` · nextChange **15:05:00.000** (the 4:35 comes near; the countdown would change at 15:05:00.001) |
| `here-tomorrow-typed` | Mon 20:30 · BROWSE · 18–30 r10 @20:30, held 30 (key matches, but not `near`) | `No more boats today` / `Next: tomorrow 7:10 AM ferry · leave by 6:55 AM` / `Last boat today was 8:10` | `10 min to the terminal + 5 min margin` · `{operator}` | `No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today was 8:10 PM.` |
| `here-no-more-today-note` | 22:20 · BROWSE · B0 with 20:10 moved to 22:35 · 36–60 r21 @22:20 | `No more boats today` / `Next: tomorrow 7:10 AM ferry · leave by 6:55 AM` / `Last boat today was 10:35` (existing next line, unchanged) / note `Can't walk to the 10:35 ferry in time` (22:41 > 22:35 + 5); 10:35 row `can't walk there in time` | `10 min to the terminal + 5 min margin` · `36–60 min walk from here` · `{operator}` · attribution | `No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today was 10:35 PM. Can't walk to the 10:35 PM ferry in time.` · nextChange 22:22:00.001 (band expiry) |
| `here-last-boat-slack` | as above with 30–48 r18 @22:20 | note `Might make the 10:35 ferry if you leave now` (22:38 > 22:35 but ≤ 22:40); row `leave now · might make it` | `10 min to the terminal + 5 min margin` · `30–48 min walk from here` · `{operator}` · attribution | `No more boats today. Next: tomorrow 7:10 AM ferry, leave by 6:55 AM. Last boat today was 10:35 PM. Might make the 10:35 PM ferry if you leave now.` |
| `here-woodstock` | Tue 17:00 · own synthetic shuttle board, Towards Oakland (17:26, 17:48, 18:10) · dock `T` 8, margin 2, own · 10–18 r6 @17:00 | `Leave here in 6 min` / `Leave here by 5:06 · 5:26 ferry` / `Next option: leave 5:28` | `10–18 min walk from here + 2 min margin` · `{operator}` · attribution | `Leave here in 6 minutes. Leave here by 5:06 PM for the 5:26 PM ferry. Next option: leave at 5:28 PM.` |
| `here-woodstock-other-end` | Tue 17:10 · shuttle board, Towards Alameda (17:26, 17:48, 18:10, 18:32) · dock `T` 8, margin 2 · band to Jack London 30–48 r18 @17:10, `other` (Bohol) 0–6 r0 @17:10 | `Leave here in 10 min` / `Leave here by 5:20 · 6:10 ferry` / `Next option: leave 5:42` / note `Past your leave time for the 5:48 ferry` (rule 2's sailing; reach suppressed, no "Can't walk"); no reach rows | `30–48 min walk from here + 2 min margin` · `{operator}` · attribution | `Leave here in 10 minutes. Leave here by 5:20 PM for the 6:10 PM ferry. Next option: leave at 5:42 PM. Past your leave time for the 5:48 PM ferry.` |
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
  (not checked).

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
9. **Later** (bike is built: [Bike](#bike); the web board UI is in v1,
   see the platform table):
   - reminder notices;
   - refinement of cells that straddle a barrier (bike cells that hold
     both shores are 254: [Bike](#bike), B15);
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
     Embarcadero West? Not checked).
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
8. **Your own minutes.** A firm, current fix may give more time than the
   rider's usual time, only for today's boats within 90 minutes and never
   below the band's floor. Any other estimate only moves a leave-by earlier
   ([commute-model.md](commute-model.md#the-candidate-the-hold-and-the-basis),
   `pace/cases.json`). `holdBasis`, the form without a pace, never gives more
   time and has the "fits" rule for the rider's own minutes.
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
    - Decided: no new state, but `noMoreToday` never says
      `No more boats today` while a boat is still in port
      ([leave-time.md "A boat still in port"](leave-time.md#a-boat-still-in-port)).
11. **Surfaces.**
    - v1 on iPhone, iPad and Android phones (both apps); the web board
      later. The web board (whenboat.app)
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
14. **Tuning** (all unchecked), pinned by fixtures once chosen:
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
    - Bike estimates: built ([Bike](#bike), questions B1 to B11).
    - Another estimated mode (a scooter) needs its own `maxAge`,
      `maxRadius`, `maxSpread`, `noNetPad` and `moving` rule, as bike got,
      plus a routing profile with its data sources listed and a table-size check;
      the steps are in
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
- Read once and not re-read:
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
