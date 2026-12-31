# Data pipeline

How timetable and realtime data get from operators into R2 and out through the
API. Code: [`service/src/lib/`](../service/src/lib/) (runtime-neutral, runs in
Workers and Node). Operating it: [operations.md](operations.md).

```
operator GTFS ZIP (or a transcription in the region config) ──(daily)──► importer ──► R2 regions/{r}/versions/{v}/…  ──► current.json (CAS)
511 GTFS-RT ──(every 3 min, service hours, production token only)──► normalizer ──► regions/{r}/realtime.json
Swiftly vehicle positions ──(at most every 10 s, only while asked)──► VesselPoller (ingest Worker) ──► R2
Open Waters AIS, Golden Gate boats ──(at most every 60 s, only while asked)──► VesselPoller ──► R2
                                                         whenboat-api reads R2 ──► clients
```

For `/vessels`, the API first asks the ingest Worker's `VesselPoller` Durable
Object ([`vessel-poller.ts`](../service/src/ingest/vessel-poller.ts)) to
refresh the stored positions, then reads them from R2. It skips the ask where
the region or the environment has no poller (local development), and still
reads R2 when the ask fails. It fetches nothing from an operator itself and
holds no secret. The poller's two feeds keep their own time and need their own
secrets, so either works without the other. `/boats` asks the same poller for a single fetch at most once
a minute.

Each fetch also updates `regions/{r}/live/sightings.json`, the last boat to
report each sailing on the two latest service dates, the last sailing each
boat reported and where it last lay still. `/boats` joins it to the day files'
`block` ([flows/likely-boat.md](flows/likely-boat.md)), and `/vessels` uses it
to [keep a sailing until the boat docks](flows/live-boats.md#keep-the-sailing-until-the-boat-docks).

## Boats known by AIS

Golden Gate Ferry's realtime feed carries its buses only
(`realtime.goldengate.org/gtfsrealtime/VehiclePositions`, checked
2026-12-24). Its boats come from [Open Waters](https://openwaters.io/ais/),
`GET /v1/vessels?mmsi=…`, by the list in `vessels.ais.boats`
([`sfbay.ts`](../service/src/regions/sfbay.ts)). A report there changes
about every 5 minutes. Those reports reach Open Waters from AISHub, which
leaves it on January 1, 2027
([announcement](https://openwaters.io/updates/ais-coverage-is-changing/));
from then on it has a boat only while a volunteer receiver hears it. A new
or renamed boat needs an entry with its MMSI and the routes its class runs
([fleet status](https://www.goldengate.org/ferry/fleet-status/)).

AIS doesn't say which sailing a boat is on, so
[`ais.ts`](../service/src/lib/live/ais.ts) works it out from the timetable
([flow](flows/live-boats.md#work-out-the-sailing-of-a-boat-that-reports-none)).
Replayed against recorded tracks of December 15 to 18, 2026, it placed 2,549
of 2,880 moving reports on a sailing, and 2,507 of those on the one the
boat's own dock calls gave.

## Boat facts

`/vessels` sends `facts` with each boat, and `/boats` its capacity, from the
region's fleet list
([`sfbay-fleet.ts`](../service/src/regions/sfbay-fleet.ts)). It is typed by
hand from these pages, checked 2026-12-24. A new boat needs an entry there,
and a `boatFact.name.*` string in each catalog if its name has a source.

| Fact | Source |
|---|---|
| People, bikes, class, builder, service speed | [Meet our fleet](https://sanfranciscobayferry.com/meet-our-fleet/) |
| Year | The same page. For the Hydrus, Pyxis and Dorado classes, the operator's [timeline](https://sanfranciscobayferry.com/timeline/), because the fleet page gives two years for Carina. Zalophus: its [commissioning](https://sanfranciscobayferry.com/celebrating-mv-zalophus/) |
| Woodstock's people, bikes, year and settlement | [City of Alameda](https://www.alamedaca.gov/watershuttle) |
| Woodstock's Peanuts bird and first name | Alameda Post, [launch](https://alamedapost.com/news/estuary-water-shuttle-overcomes-hiccups-launches-to-fanfare/) and [history](https://alamedapost.com/news/woodstock-the-little-yellow-ferry/) |
| Golden Gate Ferry's boats | Its [fleet page](https://www.goldengate.org/ferry/history-research/fleet/). `150+` bikes is stored as 150, and 20.5 knots as 20 |
| Karl, Zalophus | Their commissionings: [Karl](https://sanfranciscobayferry.com/carb-chair-liane-randolph-joins-sf-bay-ferry-in-celebrating-mv-karls-commissioning/), [Zalophus](https://sanfranciscobayferry.com/celebrating-mv-zalophus/) |
| Intintoli | [Ferry Riders](https://ferryriders.com/m-v-intintoli) |
| Mare Island | [California landmark 751](https://ohp.parks.ca.gov/ListedResources/Detail/751) |
| The constellations | [OpenStax Astronomy, appendix L](https://openstax.org/books/astronomy/pages/l-the-constellations). These say what the word means, not why the boat has it |

Peralta and Golden Gate Ferry's boats have no source for their names, and
Woodstock none for its speed or builder. The apps and the board don't show the builder.

## Static import (`lib/gtfs`, `lib/pipeline/static-import.ts`)

1. **Fetch** each source's `feed.url` (the sources this deployment sees, "Several operators" below; a transcribed source is built from the region config instead, "Transcribed timetables" below) with `If-None-Match`/`If-Modified-Since` from `state/static-fetch.json` and `User-Agent: WhenBoat-ingest/1 (+https://whenboat.com)` (the site host is checked against the clients' in `test/unit/config.test.ts`); body capped at `feed.maxBytes` (5 MB for SF Bay Ferry, ZIP is ~31 KB). 304, or identical SHA-256, ends the run with zero snapshot writes, unless the importer version or the region's source config changed since the last finished run (a fingerprint in `state/static-fetch.json`): then every source is imported again. State written before the fingerprint existed counts as changed, so the first run after it shipped imports once more; for SF Bay Ferry that import gives the version already published and writes only the state file ("Versions are content-derived"). Each source's ZIP is kept in the store as downloaded ("Last good copies" below): a source that answered 304 while another changed is imported from its kept copy, not downloaded again, and a source whose fetch or import fails is imported from it too.
2. **Unzip** (fflate) only `agency, stops, routes, trips, stop_times, calendar, calendar_dates, feed_info`, plus `frequencies` so step 3 can refuse it; sizes are checked from the central directory before inflating (64 MB per table, 96 MB total). fflate inflates into a buffer of exactly the declared size and never checks CRCs, so an understated size would silently drop rows (e.g. a holiday removal). Every extracted table is therefore checked against the CRC-32 stored in the central directory; a mismatch rejects the import (`zip` issue).
3. **Filter** a source that lists `routeTypes` down to those routes ("Route filter" below), then **parse + validate**, collecting every problem, then reject the whole import if any exist: required files/columns, primary-key duplicates, foreign keys (trip→route/service, stop_time→trip/stop, stop→parent), `H:MM:SS` times (hours may exceed 23), unique stop_sequence, times never going backwards, first/last stop timed, ≥ 2 stops per trip, agency zone = region zone, and at least one service date on or after today. **Frequency-based trips are refused**: a `frequencies.txt` with any row rejects the import (`unsupported`, one issue per row naming the trip), because its trip's `stop_times` are a template repeated every `headway_secs`, and reading them as plain stop times would publish one invented departure in place of the whole period. A `frequencies.txt` with only a header is accepted and changes nothing (it isn't part of the version hash); one missing a required column is rejected, since we couldn't tell which trips are templates.
4. **Expand services** per date from `calendar.txt` (optional) plus `calendar_dates.txt` adds/removes. A source with a standing schedule is carried past its calendar's end ("Standing schedules" below).
5. **Expand times** with the GTFS noon-minus-12 h rule in the region zone (handles `>24:00` and DST).
6. **Map stops** to WhenBoat terminal slugs through the region config (parent station or standalone stop id → slug). Unmapped stops get an auto slug and a warning (the live-feed smoke test fails on such warnings).
7. **Join stay-aboard runs** (importer 3, below): add a two-stop through trip for each ride across a configured junction.
8. **Emit** one `DayFile` per covered date (`service`/`noService`), the terminal catalog (`destinations` = terminals you can board at and later alight at on the same trip, through trips included) and `version.json` (provenance). Each day-file stop keeps its GTFS `stop_sequence` as `stopSequence` (importer 2+), so realtime updates can name a stop by sequence. Through-trip stops have none. From importer 5 a trip carries `block`, its GTFS `block_id` under the source's `idPrefix`, when the feed has one. From importer 6 a stop carries [`gate`](#gates).

Coverage is per source: `feed_info` start..end; else, for a source with a route filter or a standing schedule, the span of `calendar.txt`; else the span of all service dates. The region's coverage is the union of its sources', capped at 400 days (longer feeds are windowed from a month before "now"). See "Coverage" below.
Upstream `tripId`/`stopId`/`routeId` are kept verbatim, under the source's `idPrefix` (none for SF Bay Ferry, `gg:` for Golden Gate Ferry), so a bad sailing traces to version → service date → trip, and `version.json` maps the version to feed URL, `feed_version`, ZIP SHA-256, publisher and `fetchedAt`.

### Stay-aboard through trips

The operator's published weekend Oakland & Alameda eastbound table (sfbayferry.com/routes-schedules/oakland-alameda, "Depart Downtown S.F. | Arrive Main Street Alameda | Arrive Oakland", checked 2026-12-06) lists SF 9:20 → Main Street 9:40 → Oakland 9:55 as one boat. The GTFS splits each such run at Main Street: `…_oa_wknd1_oa_2` runs SF 09:20 → Main St 09:40, and the same vessel (`block_id` `OA WKND1`, same `service_id`) continues as `…_oa_wknd1_oa_3`, Main St 09:45 → Oakland (arr 09:55, dep 10:05) → SF 10:30. Without a join, a Saturday SF → Oakland rider sees only the 10:15 PM boat although 13 more run.

**Rule.** For each `(block_id, service_id)` with a non-empty `block_id`, take its trips in first-departure order. For each consecutive pair A then B, add through trips when all of these hold:

- A and B have the same route;
- A's last stop and B's first stop are the same terminal;
- the region config lists that terminal as a stay-aboard junction **for that route**;
- B departs there at most 15 minutes after A arrives there.

The junction list is per source in the region config. sfbay has exactly one: route `11114` at `main-street-alameda`, the only one checked against a published table. Junctions are never inferred from block data: an open rule would invent rides where everyone gets off, such as Oakland → SF → Main Street (A ends at SF) or Vallejo → SF → Mare Island. Add one only with a published table that shows the run as one boat, and add the date and source to the config.

Each through trip is one ride, with **two stops**:

- **Boarding**: a stop of A before its last, with pickup ≠ none.
- **Alighting**: a stop of B after its first, with drop-off ≠ none, at a terminal A never visits (so never the boarding terminal).
- **Stops**: copies of A's boarding stop and B's alighting stop (terminal, stop id, arrival, departure, pickup, drop-off), without `stopSequence`.
- `routeId` is A's and `headsign` is null.
- **`tripId`** is `{A}+{B}`. When A and B yield more than one through trip, each is `{A}+{B}@{A's stop_sequence}-{B's stop_sequence}`, using GTFS values. A derived id that collides with a feed trip id on the same service is skipped with a warning.

Two stops only, so a through trip adds exactly one row to one pair. It never duplicates a row for a pair A or B already serves, and it never adds a "no boarding" or "no drop-off" row. Through trips are built only from feed trips (never chained), they run on exactly A's service dates, and they're sorted with the other trips (first departure, then trip id). Everything downstream treats them as trips: the catalog's `destinations`, per-pair date status, boards and the bundled snapshot.

On the real feed (2026-12-06) the rule adds 13 weekend trips, all SF → Oakland (OA WKND1–3). With the direct 22:15 boat, the weekend SF → Oakland board is 9:20, 10:35, 11:30, 12:50, 1:45, 2:10, 2:30, 3:30, 4:30, 5:00, 5:50, 7:10, 8:30 and 10:15, each arriving 35 minutes later. That is row for row the operator's published weekend eastbound table, read in a browser on 2026-12-06 (14 rows). The version hash covers the junction list, and `IMPORTER_VERSION` is `3`. Pinned by `service/fixtures/stay-aboard/cases.json` `config` and `import`, over `feeds/stay-aboard`: two positive blocks (the real shape, and a 15-minute layover that gives two rides with sequence-suffixed ids) and nine negatives (different route, a junction listed only for another route, an unlisted junction, a 16-minute layover, different blocks, empty block ids, different services, A ending elsewhere, no pickup at the boarding stop).

### Versions are content-derived

`version = <prefix>-<feed_version>-<first 8 hex of SHA-256>` (e.g. `sb-2026-12-04-31757574`) where the hash covers the source tables (after the route filter, for a source that has one), the region's terminal mapping and stay-aboard junctions, the region coverage and the importer version. A snapshot that uses anything importer 4 added (several sources, or a source with an id prefix, route types, restricted pairs, a standing schedule or coverage caps) also hashes those settings and each source's own coverage and carried-forward date, and is stamped importer `4`. A version built from several sources is `<region>-<first 8 hex>`. Its `schedule.source.feedVersion` is the sources' feed versions joined with `+` only when every feed has one, and `null` otherwise (Golden Gate's feed has no `feed_info`); each source's own is in `version.json` `sources[].feedVersion`. It was `2026-12-04+?` until 2026-12-07, before any multi-operator version was published.

**A single source with none of those options is still importer `3`**: the same hash input byte for byte, the same output, the same version id as before a second operator could be configured (`usesOperatorOptions` in `lib/gtfs/import.ts`). That is SF Bay Ferry in production, so shipping the multi-operator code republishes nothing: the real 2026-12-04 feed is `sb-2026-12-04-e226a46c` under both the single-operator importer and the multi-operator one (checked 2026-12-06 on a saved copy of the ZIP). `test/unit/import.test.ts` pins the ids the single-operator importer gave for seven fixture feeds (`sb-demo-1-1f3f92ce`, `sb-sa-1-60f682a8`, …); never update those to make a change pass. Identical inputs give the identical version, and publishing an existing version is a no-op with **zero writes**. Bump `IMPORTER_VERSION` (`lib/gtfs/import.ts`) whenever the same input would produce different output.

### Publishing (`lib/publish/publish.ts`)

```
regions/{r}/versions/{v}/days/{date}.json   immutable
regions/{r}/versions/{v}/terminals.json      immutable except `retired`, computed vs the version it replaces
regions/{r}/versions/{v}/version.json        written last = completion marker
regions/{r}/current.json                     pointer, compare-and-swap only (+ cleanup claims, seq)
regions/{r}/status/ingest.json               consecutive failures, and per failing source (written only on change, by CAS; `lastFailureAt` never moves back)
regions/{r}/state/static-fetch.json          HTTP validators + ZIP hash; each source's good and previous copy
regions/{r}/sources/{source}/{sha256}.zip    a source's feed as downloaded: the last copy that imported and the one before (never served)
regions/{r}/realtime.json                    normalized realtime (+ per-feed headers, never served)
state/realtime-511.json                      the 511 poller's state: call budget, backoff, schedule, refusals, learned routes
```

1. List the version's folder and write whatever objects are missing, `version.json` last (an existing version writes nothing). The listing, not `version.json` alone, decides what exists. Then CAS `current.json` (`If-Match` on its etag, or create-if-absent). R2 binding: `onlyIf`; S3 API: `If-Match`/`If-None-Match` → 412. Every pointer write bumps `seq`, so a CAS against an older read fails even if the pointer has changed back to the same content.
2. A run that loses the CAS re-reads the pointer and re-decides, listing the folder again and recomputing the catalog's `retired` list (step 4) against the pointer it read this time. A run whose newest source `fetchedAt` is older than the current pointer's — or whose date-like `feed_version` is older — is **skipped**, so a delayed or overlapping job can never replace newer data (`--force` overrides). Republishing the version that's already current restores any of its objects that are missing.
3. The pointer keeps `current` + 4 previous versions (5 total). Versions that fall out are deleted; unreferenced version folders older than 24 h (crashed runs) are swept. Cleanup runs after the CAS and is coordinated with every other writer through the pointer, up to the delete itself:
   - It decides on a **fresh read** of the pointer, never on the pointer its own run wrote, and first **claims** the versions it will delete: a CAS adding `{version, claim, since}` entries to `retiring`. Claims run on the **wall clock**: `since`, whether a claim has lapsed and how old an orphan folder is never use a pinned time (`import --now` pins only the import itself).
   - It deletes each claimed version `version.json` first, so the folder reads as incomplete from the first deletion on. It **re-reads the pointer before every delete call** and stops as soon as its claim is gone or the version is referenced. Then it lists the folder again and deletes anything a writer that started before the claim added. Where the store has a conditional delete (memory and directory stores: an object is deleted only while its etag and upload time are the listed ones), an object rewritten since the listing stays. R2's Workers binding has no conditional delete, and whether R2's S3 API honors one is not checked, so on R2 the claim and the deadline below are what keep deletes safe.
   - **Deadline.** A run sends no delete once its claim is 30 minutes old (half the lease) by its own clock. It checks right after each pointer re-check, and the store checks before every request it sends: each key over the S3 API, each call of up to 1000 keys over the Workers binding. A run that stops at its deadline releases its claims, since it sends nothing more. A scheduled Worker is stopped after 15 minutes anyway; the deadline matters for an owner's CLI run on a slow link or a laptop that sleeps.
   - Then it releases its claims (CAS). A pointer that keeps changing leaves the work, or the claim, to a later run.
   - A publish of a version under a claim younger than the lease (1 h) **fails** with "is being deleted by a cleanup run … retry once that has finished". The run records a failure and keeps no fetch state, so the next run retries. No publish points the pointer at a claimed version, and `rollback` only targets history, which is never claimed. A publisher that read the pointer before the claim can still write some of that version's objects while it is claimed. Its CAS then fails (the claim bumped `seq`), it re-reads, sees the claim and stops with the error above. The cleanup's second listing removes what it wrote. Anything written after that listing stays in an unreferenced folder that the next publish of the version completes, or the orphan sweep removes after 24 h.
   - A claim older than the lease belongs to a run that died or stalled. A later cleanup takes it over and finishes. A publish of that version withdraws the claim, which stops the old run at its next check, and writes every object again. Because of the deadline, the old run was done sending deletes 30 minutes before that. **Residual risk, only on a store without a conditional delete (R2):** one delete request sent before the old run's deadline that takes effect only after the takeover, so delayed by roughly 30 minutes or more (less any clock difference between the two machines; a laptop that sleeps in the middle of a request is the realistic case), would remove objects of the rewritten version. The API then answers 503 "version … is incomplete", or 404 `not_covered` for a date whose day file went. A scheduled run does **not** repair that while the feed bytes are unchanged: it stops at "not modified" before it publishes. `import --force` repairs it, because republishing the current version lists its folder and writes whatever is missing; so does any run whose bytes changed but whose content-derived version didn't ([operations.md](operations.md) "Repair a damaged version").
   Tests: `test/unit/publish.test.ts` "publishing while another run cleans up" (interleavings held at chosen store calls, including both reported cases, a run kept alive past its deadline on a store without conditional deletes, and claims under a pinned `now`) and "stamps cleanup claims with the wall clock…" (static import); `test/unit/stores.test.ts` (atomic compare-and-swap in every local store; deletes that stop when asked).
4. `retired` = terminals in the previous catalog (or its retired list) missing now; `replacedBy` comes from the region's `replacements` map. "Previous" is the version the CAS replaces, so it isn't content-derived: a publish that finds the version's folder complete still reads its `terminals.json` and rewrites it (only that object) when a computation against the pointer it read adds entries. That rewrite is a union and only ever adds: ids live in the catalog are dropped, a live `replacedBy` beats a missing one (where both name a live terminal the stored one stays, so a stale run or a Worker still deployed with an older region config can't change it; only a forced publish lets its own region config win, see below), and a stored entry is never removed, because the pointer read can be older than the one the stored list was computed against (a stale run that finds the folder already complete, or a `--force` republish after a rollback). That happens when a run lost the CAS (or stopped before it) after writing the folder against an older pointer: three versions published overlapping then end with the same catalogs as published one after another, replacements included. Republishing the version that's already current leaves its catalog alone (a rollback may have made it current), with two exceptions. When this same run wrote it on an earlier attempt, another run made it current meanwhile, and the catalog is recomputed against `history[0]`. And a forced publish (`import --force`) merges a computation against `history[0]` into it, with the forcing run's `replacements` winning over a stored replacement: that is how the owner corrects a wrong `replacedBy` on the live version (change the region config, then `import --force`; [operations.md](operations.md) "Correcting a retired terminal's replacement"). The result is `published` with one write, the pointer untouched. It is last writer wins between two forced runs, so the corrected config should be what every forced run uses; an unforced run with the old config never changes it back. Every write of `terminals.json` is that same merge by compare-and-swap, into an incomplete folder too: created only if absent (`If-None-Match: *`), replaced only at the etag just read, and read and merged again on a conflict (after 5 conflicts the run fails before its pointer CAS and is recorded as an ingest failure; what the other writers stored stays). So a run that computed its catalog against an old pointer and was held up before writing it can't take away an entry stored by a run that overtook it, whether it then stops, dies at its pointer CAS or ends `older`. Tests: `test/unit/publish.test.ts` "the catalog's retired list against the version a publish actually replaces".

### Rollback

`npm run import -- rollback [--to <version>] <target>` points `current` at the previous (or named) history entry and adds the abandoned version to `blocked`, so the next daily import of the same bytes is skipped instead of re-publishing it. A genuinely new feed version publishes normally. `import --force` overrides a block.

## Gates

A day-file stop's `gate` is the gate its boat uses there, the letter alone
(`G`), and a stop with none leaves it out. Two sources give it:

- GTFS `platform_code` in `stops.txt`. San Francisco Bay Ferry's feed has one
  for each of its Ferry Building stops: `E`, `F` and `G`.
- `gates` in the region config, by upstream stop id, for a feed without the
  column. Golden Gate Ferry's puts it in the stop's name (`San
  Francisco-Gate C`), and Treasure Island Ferry's page says Gate B. The
  config wins where both name one, and is part of the version hash.

Checked 2026-12-23: every sailing from the Ferry Building names a gate. A
route mostly keeps to one, but not always (one weekday Oakland boat uses
Gate E, the others Gate G), so the gate is the sailing's and never the
route's.

## Last good copies (`lib/pipeline/static-import.ts`)

Built. Two gaps had the same cause: a run knew only the bytes it had just downloaded. Now every run keeps what it imported.

**What is kept.** After a run imports, each source's ZIP is stored exactly as downloaded at `regions/{r}/sources/{source}/{sha256}.zip`, and `state/static-fetch.json` names two copies per source:

- `good`: the last copy that imported (`sha256`, `fetchedAt`, `url`, and `start`, the first date of its own coverage);
- `previous`: the copy before it that still covers the days before `good` starts.

A copy is named by its hash, so it is written once and never changed, and its bytes are checked against the name every time it is read: a copy that is missing or doesn't match is treated as absent and the feed is downloaded again. A copy that no source's state names is deleted by the next run that stores one, once it is 24 hours old (`COPY_GRACE_MS`; the grace keeps a copy that an overlapping run stored a moment ago and is about to name). Two details keep that grace honest under overlapping runs: a run whose new bytes are already in the store under a name no state held when it started stores them again (one more write), so the copy is new again for the grace; and a copy whose upload time the store couldn't give (the S3 store reads a missing `Last-Modified` as 0) is taken as new, never as old. The fetch state and the copies of a source the deployment no longer has (an operator turned off) are dropped by the first run after that, the copies at once: no run can import them, and one still in flight with the older config downloads again. The copies are never served and never leave the bucket. A synthetic snapshot that production refused leaves no copy.

It applies to every source, SF Bay Ferry alone included. Nothing here changes a version id: SF Bay Ferry's is still what the single-operator importer gives. The first run after this ships finds validators but no copy, downloads the feed once without them, arrives at the version already published, and writes the copy and the state file (2 writes, no snapshot write). After that an unchanged feed ends the run at the 304 with zero writes, as before.

### One source failing

A source **fails** when its fetch fails (network, HTTP status, size cap) or when its new bytes are rejected by the import (ZIP, validation, coverage). Then:

1. The run goes on with that source's `good` copy and imports the region as usual. So SF Bay Ferry's new feed publishes on a day Golden Gate's server is down or its ZIP is broken, with Golden Gate's boats as last published, and the other way round. `version.json` gives each source the `fetchedAt` of the bytes it really holds.
2. The failed source's fetch state doesn't move, and rejected bytes are never kept. The next run asks again with the validators of the good copy, so a broken feed is downloaded and tried again every run until it is fixed.
3. **The run is reported as failed**, with what it published: `status: "failed"`, `error` naming each source, `sources` (source id → error) and `published` (the publish result; absent when nothing else had changed and nothing was imported). `npm run import` exits 1, so the ingest workflow sends its failure e-mail, and `status/ingest.json` counts it in `consecutiveFailures`, so `/health` is `degraded` until a run finds every source well. A source quietly living on an old copy would otherwise go unnoticed until its timetable ran out.
4. `status/ingest.json` `sources` holds one record per failing source (`consecutiveFailures`, `firstFailureAt`, `lastFailureAt`, `lastError`), kept by the same rules as the run's own: written by CAS, times on the wall clock, `lastFailureAt` never moving back, and a success clearing only failures recorded before its run started, so an overlapping run's success never hides a source's failure. A source that is well has no record, and a healthy run still writes nothing. A run that didn't fetch a source (`import --file` for another one) says nothing about it.

How the import knows whose error it is: every validation issue of a multi-source import carries its `source`. A source with new bytes and a good copy whose issues are named is imported again from the good copy, and the import repeats until it passes or nothing is left to swap. With one source, every issue is its own.

**What still fails the whole run**, publishing nothing, exactly as before:

- a source that fails with **no good copy** (the very first run, or its first run after being switched on): there is nothing to stand in for it, and leaving it out would retire its terminals;
- a failed source whose good copy is gone from the store;
- an error no source owns: the region config (two sources sharing an id prefix), no service on or after today, the store, the publish.

A single-source region behaves as it did: a rejected feed is a failed run and the published version stays. The only difference is that the run now also imports the good copy, which finds the version already current (`published.status: "unchanged"`, no snapshot write), so a config change waiting behind a broken feed still gets out.

### A feed that starts tomorrow

The District overwrites its ZIP in place and has posted a feed the day before its period starts. Imported alone, such a feed moves the operator's coverage start to tomorrow, and the boats still to run today read "Timetable expired". SF Bay Ferry is the same (its coverage is `feed_info`'s).

**Rule: a per-date merge of two copies of one source's feed.** When a source's feed starts after today (the region's date at the import), the import is also given the copy before it, and **each date comes from the newest copy that covers it**: the dates before the new feed's first day from the previous copy, everything from that day on from the new feed. Nothing else is merged: trips, times, ids, exceptions and carried-forward dates on the kept days are the previous copy's own, read with today's region config.

- The operator's coverage becomes `[previous start, new end)`. Today's and earlier dates keep their day files and their boats; tomorrow's are the new feed's, so an evening look at tomorrow is already right.
- The previous copy is used only if its coverage (carried-forward dates included) reaches the new feed's first day. If it stops short, a gap would publish as days without boats, so the new feed is imported alone and the import warns. The same when the previous copy can't be read any more (it never fails the import).
- It is used only while it is needed. A run on or after the feed's first day imports the new feed alone, with the same hash as if there had been no previous copy; a version already published with the merge simply stays until the next change (the earlier dates in it are history by then).
- **Which copy is "the one before".** For a new download it is the `good` copy, unless that one starts after today itself (a second new feed, or a correction, posted the same day): then it can't supply today, and the `previous` kept behind it still can. For a run that re-imports the `good` copy (another source changed the same afternoon), it is the stored `previous`. After a successful import, the copy that was handed over stays as `previous`.
- **On record.** `version.json` `sources[].previous` (`sha256`, `fetchedAt`, `url`, `feedVersion`, `dates`) says which copy the kept dates came from, and `warnings` has `<source>: this feed starts …, after today (…); … are kept from the previous copy (sha256 …, fetched …)`. The version hash covers the previous copy's tables and kept range, and a snapshot that uses one is importer `4`. A single-source snapshot keeps its shape (no `schedule.operators`).
- **Carried-forward marks.** A kept date that the previous copy carried forward keeps its `DayFile.carriedForward` mark, so the board still says "usual schedule" for it. `schedule.operators[].carriedForwardFrom` is the new feed's own (the first carried date after it, or `null`), so `[coverage.start, carriedForwardFrom)` can hold carried dates from the previous copy; they are always before the new feed's first day and always marked in their day files.

**Overlapping runs.** Copies are immutable and named by content, so two runs storing the same feed write one object. `state/static-fetch.json` is still last writer wins: an older run that finishes after a newer one can leave the state naming its own, older download as `good`. That costs one more download: the next run's conditional request doesn't match, it fetches the newer feed again, picks the same pair of copies (the `previous` survives, because a `good` copy that starts after today is never promoted over it), arrives at the version already live (`unchanged`) and rewrites the state. The pointer never moves back (the older run is `skipped (older)` as before), and no copy is lost inside the 24 hour grace.

**Not covered.** The previous copy must have been imported by this code: the first feed swap after shipping has a `good` copy only if a run has stored one (the first scheduled run does). A feed whose first day is today, imported after midnight, still drops yesterday's service date (boats after midnight on yesterday's timetable); the 02:17 run is after the last boat.

Tests: `service/test/unit/source-copies.test.ts`, hand-written feeds only: each kind of failure for each operator, both at once, no good copy, a lost or altered copy, the status records under overlapping runs; the merge in the import (dates, hash, provenance, the gap, an unreadable copy, the District's lapsed-then-replaced pattern, SF Bay Ferry alone with its pinned id) and through whole runs (an afternoon run, a second run the same day, the feed's first day, two new feeds in a day, both safeguards at once, an older run finishing last, two runs at once); and the housekeeping.

## Several operators in one region

Built in the service (`IMPORTER_VERSION` 4) for Golden Gate Ferry, the second source in `sfbay`. **It is on in staging and production** (one commit, which can be reverted alone; below). Nothing a deployed Worker or the scheduled import does adds it until the owner publishes it with `import --add-sources` (below; Golden Gate has been live on the API, [state.md](state.md)); from that run on, the published version id is `sfbay-<sha8>` and SF Bay Ferry's trips, ids and times are what they were ("Versions are content-derived", "Before production"). The engines' per-operator rules are built in the apps, the web board and `/departures` ([leave-time.md](domain/leave-time.md#several-operators), pinned by `service/fixtures/operators/cases.json`). The travel table holds the new terminals ("Travel-time table" below). Not built: the items under "Deferred". Tests: `service/test/unit/operators.test.ts` (hand-written inputs; the feed fixture is `fixtures/feeds/golden-gate`) and `golden-gate-feed.test.ts` (the District's real ZIP from a local copy, skipped without one).

Golden Gate Ferry's timetable is in WhenBoat. Data comes from the District's own feed (`https://realtime.goldengate.org/gtfsstatic/GTFSTransitData.zip`), never 511. The attribution is "Timetable data from Golden Gate Ferry." No logos. Its manifest entry has `license: null`.

### Sources a deployment sees

`SourceConfig.enabledIn` lists the `ENVIRONMENT` values (`development`, `staging`, `production`) that see a source. Absent means all of them. Golden Gate has `["development", "staging", "production"]` (it had `["development"]` before).

- It is applied in one place, `regionFor` in `service/src/regions/index.ts`, which `regionById(id, environment)` and `enabledRegions(list, environment)` call. Nothing downstream ever sees a source that is off: the static import doesn't fetch it, the poller doesn't count it, the manifest and `/health` don't name it, the advisory CLI doesn't accept its slugs.
- Without an environment, only sources enabled everywhere are kept (fail closed).
- The API and the ingest Worker pass their `ENVIRONMENT`. `tools/import.ts` passes `--env` (GitHub Actions runs it with `--env production`) and treats a run without `--env` as local development. `tools/bundle-snapshot.ts` always uses the production view, so the apps bundle only what production serves. `tools/advisory.ts` uses its `--env` (`local` is development).
- A disabled source changes nothing: a region whose second source is listed for development only is, in production, the same object tree as the region without that entry, and a publish with it gives byte-identical `realtime.json`, catalog, day files and manifest (`operators.test.ts` "end to end", on a copy of the config with Golden Gate listed for development only).

**The turn-on** is one commit that can be reverted alone ("Golden Gate Ferry: on in staging and production"). It holds:

- `enabledIn` with `"staging"` and `"production"` (`service/src/regions/sfbay.ts`), and the tests that pinned the old state moved to the new one (`operators.test.ts` keeps testing the switch on a copy of the config with Golden Gate listed for development only).
- **The bundled timetable, rebuilt with both operators** (`make bundle-timetable`, 2026-12-07 07:59 PST, from the two live feeds): version `sfbay-0e64bb2d`, **344,645 B deflated** (was 309,951 with SF Bay Ferry alone), 8,299,195 B inflated (was 7,150,809), 85 days, 16,852 trips, 15 terminals, the same bytes in all four copies. What it holds per operator:
  - San Francisco Bay Ferry: 2026-12-06 to 2027-02-28, all from its feed (`feed_version` 2026-12-04).
  - Golden Gate Ferry: 2026-12-06 to 2026-12-12 from the feed's own calendar (7 days), then 2026-12-13 to 2027-01-10 carried forward from its weekly pattern (29 days, marked `carriedForward`, no boats on 2026-12-25 and 2027-01-01), and nothing from 2027-01-11 to 2027-02-28: its pairs read "Timetable expired" there until a newer feed or a later `through` is bundled.
  - The pins that moved: `service/test/unit/bundle.test.ts` (two sources, both attributions, both license notes) and `web/site/e2e/data.spec.ts` (the sidecar's license and attribution).
- whenboat.com's copy (`web/site/pages/index.astro`: the description, the lead, step 1, four answers), `/licenses` (the built-in timetable holds both operators') and `THIRD_PARTY_NOTICES.md`. The footer credits, About and the noscript line list every operator in the bundled manifest (`web/src/lib/build/operators.ts`), so they changed with the bundle.
- The store listings' wording, as a draft in [release/store-worksheet.md](release/store-worksheet.md) (only the owner edits App Store Connect and Play Console).

Before that commit: Larkspur, Sausalito, Tiburon and Angel Island went into `web/src/data/sfbay-terminals.json` (the board's build-time terminal list), so a shared link to one of them opens as that route instead of "Choose your route" (`web/e2e/operators.spec.ts` opens San Francisco → Larkspur by its link).

**Merging that commit to `main` turns nothing on by itself**, and deploying the Workers doesn't either. Production's import is the Actions job on `main`, and a scheduled run never adds an operator ("A new operator waits for a deliberate run", next): with the commit on `main` the 02:17 run keeps publishing SF Bay Ferry alone (`sb-…`) and warns that `goldengateferry` is held. Golden Gate reaches riders at the owner's run with `add_sources`. (Before the hold was built, the merge alone would have published two operators at the next 02:17 run, to an API and a board deployed before the several-operator rules.)

**The owner's steps to turn it on** (only the owner deploys or runs `--add-sources`), in this order. What is live is in [state.md](state.md).

1. Read "Before production" below, or revert the turn-on commit. The commit can sit on `main` meanwhile: nothing publishes.
2. Deploy the board (whenboat.app) and whenboat.com. A board from before the several-operator rules reads a two-operator timetable the way TestFlight beta 2 does; a board built from this commit reads both shapes. Its bundled timetable holds both operators, while the API still serves SF Bay Ferry alone until step 5; which of the two answers on the board in between follows its usual rule (`DataCache.activeCatalog`) and was not checked in a browser against production, so keep steps 2 to 5 close together.
3. Deploy both Workers (staging, then production), so `/departures` has the pair rule and the manifest names both operators when the data arrives. A Worker deployed from this commit over an SF-only bucket serves the same timetable as before (the manifest names only the operators the published version holds).
4. Staging: `npm run import -- import --s3 --env staging --add-sources`, and look at it.
5. **Production: run the `ingest` workflow by hand with `add_sources` ticked.** This is the turn-on. Both feeds must be reachable (Golden Gate has no last good copy yet, so a failure there fails the whole run and nothing changes). The version id becomes `sfbay-<sha8>`, `/health` lists both operators, and every later scheduled run keeps both.
6. Ship app builds with the new bundle, and update the store listings.

**To turn it off again:** `git revert` the turn-on commit on `main` (config, tests, bundle and wording go back together). **The revert takes effect at the next scheduled import, or at a dispatch (no flag); no Worker deploy gates it.** That run publishes SF Bay Ferry alone under its `sb-…` id again and drops Golden Gate's fetch state and kept ZIP from the bucket. Then deploy both Workers, the board and the site so they match. What riders see:

- **Saved Golden Gate routes are cleared on riders' devices, and don't come back.** The republished catalog lists `larkspur`, `sausalito`, `tiburon` and `angel-island` as `retired` with no replacement, so current builds drop a commute or a browsed pair that uses one. Turning Golden Gate on again later doesn't restore them; the rider sets them up again.
- That SF-only version has the same id as the one published before the turn-on (`sb-2026-12-04-e226a46c` for the same feed), but its `terminals.json` now carries those four `retired` entries, as the publish rules say ("Publishing", 4).
- The commit before the turn-on that put the four terminals into the board's build-time list (`web/src/data/sfbay-terminals.json`) is **not** part of the revert. Left in, a board built offline offers the four terminals in its pickers until the live catalog loads, and a link to one opens as a route with no boats. Revert it too ("Web board: Golden Gate Ferry's four terminals in the build-time terminal list") if Golden Gate is staying off.
- Turning it on again is a new operator again: it needs another run with `add_sources`.

### A new operator waits for a deliberate run

**Where production's import runs.** Not in a Worker: `STATIC_IMPORT_IN_WORKER` is `"false"` for staging and production. Production's static import is the GitHub Actions job `.github/workflows/ingest.yml`, which checks out the **default branch** and runs `tools/import.ts import --s3 --env production` at 10:17 UTC. So the import sees whatever source config `main` has, whatever any Worker is deployed with. Without a guard, a commit that enables a source for production would publish it at the next 02:17 run after it reached `main`, with the API Worker, the board and the apps still as last deployed.

**Rule** (`runStaticImport` `newSources`, `lib/pipeline/static-import.ts`). A source is **new** to a store when `state/static-fetch.json` has no entry for it while it has one for another source of the region: the state gets a source's entry only once that source has imported there.

- A run with `newSources: "hold"` leaves new sources out. It is then exactly the run of the region without them: the same fetches, the same config fingerprint, the same version id (`sb-…` for SF Bay Ferry alone), zero writes when the feed is unchanged, and no failure recorded. It says so in its log and in `held` in its summary; in GitHub Actions the line is a workflow warning.
- `hold` is what `tools/import.ts` uses with `--env staging` or `--env production`, and what the ingest Worker uses outside local development. So every scheduled run holds.
- **`--add-sources`** imports them (`newSources: "add"`): `npm run import -- import --s3 --env production --add-sources`, or the ingest workflow run by hand with its `add_sources` input ticked. That run is what puts a new operator in front of riders. It needs every new source's feed reachable (a new source has no last good copy to stand in), and from then on scheduled runs keep the source like any other.
- Runs that always add: local development (no `--env`), and `--file`/`--dir` runs, which import exactly the sources they name.
- An empty store has nothing published, so its first run imports every source. A store with a pointer whose state names none of the region's sources (the state file was lost) can't tell new from published: a holding run fails, publishing nothing, and asks for one run with `--add-sources`.
- **Turning a source off needs no flag.** A run that no longer sees a source publishes the region without it and drops its state and copies ("Last good copies"). So a revert on `main` takes effect at the next scheduled run, or at a dispatch, and no Worker deploy gates it. Turning it on again is a new operator again.

Tests: `test/unit/source-copies.test.ts` "a new operator waits for a deliberate run"; `test/unit/config.test.ts` (the workflow passes `--add-sources` only from its by-hand input).

### Route filter

`SourceConfig.routeTypes` (Golden Gate: `[4]`, ferry) keeps only those GTFS `route_type`s. The District's ZIP is its whole network: 15 routes, 686 trips and 349 stops, of which 5 routes, 89 trips and 6 boarding stops are ferry. `lib/gtfs/filter.ts` drops the rest **before** parsing, validation, coverage and the version hash:

- kept: routes of a wanted type; their trips; those trips' stop times; the stops they call at and those stops' parents; the `calendar.txt` and `calendar_dates.txt` rows of the services those trips use; `frequencies.txt` rows of those trips; `agency.txt` and `feed_info.txt` whole;
- so no bus stop becomes a terminal (the District's bus network has its own "Larkspur Ferry Terminal" parent, 97 m from the ferry's), no bus trip past midnight and no bus calendar counts, a frequency-based bus trip doesn't refuse the feed, and a broken bus row doesn't block the ferry;
- a row that belongs to neither (a trip on a route `routes.txt` doesn't list, a stop time for an unknown trip) is kept, so validation still rejects the feed for it;
- the kept tables are rewritten in one canonical form (LF, quoted only when needed, the feed's row order), and that text is what the version hash covers. A bus-only edit, or CRLF instead of LF, gives the identical version. Row numbers in validation issues then count the kept rows, not the feed's.

A source without `routeTypes` is imported whole, as before.

### Ids

`SourceConfig.idPrefix` is put on a source's trip, route and stop ids everywhere they are published. SF Bay Ferry has none, so its ids, armed reminders, route-scoped advisories and realtime joins are exactly what they were. Golden Gate has `gg:` (`gg:9508100`, `gg:TRIA-271`, `gg:43008`). Before this, any two-source import prefixed every id with `<source id>:`, which would have renamed every SF Bay Ferry trip the day a second operator was configured.

- The import fails if two sources share a prefix, if an id of one source starts with another's prefix, or if two sources publish the same trip id.
- The realtime poller takes each source's namespace from the same field, never from how many sources the region has.
- A multi-operator version id is `sfbay-<sha8>` (no feed version); a single-operator one keeps `sb-<feed_version>-<sha8>`.

### Coverage

Each operator has its own `[start, end)`:

1. `feed_info`'s dates when it gives both (SF Bay Ferry).
2. Otherwise, for a source with `routeTypes` or a `standingSchedule` (Golden Gate, which has no `feed_info`), the span of the kept `calendar.txt` rows. A `calendar_dates.txt` addition outside that span is dropped with a warning. Otherwise one event special dated a month after the regular calendars would stretch coverage over weeks the feed says nothing about, and every regular pair would read "no boats" there.
3. Every other source, and a feed with no `calendar.txt` rows, keeps the old rule: the span of all its service dates, additions included. SF Bay Ferry is unchanged if it ever drops `feed_info`.
4. A standing schedule may carry it further (next section). A coverage cap may end it early.

`schedule.coverage` is the **union**: earliest start to latest end. Before this it was the intersection, and today's Golden Gate feed (ending 2026-12-12) would have cut every SF Bay Ferry pair on 2026-12-13 instead of 2027-03-01 (a probe of both real feeds). Day files are written for every date of the union; a date gets an operator's trips only inside that operator's own range, and `DayFile.status` stays region-wide.

`schedule.operators[]` (`id`, `name`, `coverage`, `carriedForwardFrom`, `realtime`) carries the ranges. It is published only with several operators or carried-forward dates; a single-operator snapshot has exactly the shape it had (`operators.test.ts` pins the keys). In a multi-operator version each trip also has `operator`, and each terminal `operators`.

**Readers must not take a date inside the union as covered for every pair.** A pair's coverage is the intersection of the ranges of the operators serving both terminals, so a lapsed operator's pairs read `notCovered`, never `noService`, while the other operator's pairs keep their answers. `/departures`, the apps and the web board all build boards with the one rule in [leave-time.md](domain/leave-time.md#several-operators) (`lib/board.ts` here; fixtures `operators/cases.json`). Builds from before 2026-12-06 (TestFlight betas 1 and 2) don't know it: see "Before production".

An operator whose range has ended doesn't fail the import (only "no service at all on or after today" does), and keeps its terminals in the catalog from its feed's regular trips, with a warning: expired is not retired, and riders keep their saved terminals.

`SourceConfig.coverageCaps` (`{ before, notice, checked }`) ends an operator's range at `before`. It is for a change the operator has announced that the feed doesn't hold yet: riders then read "Timetable expired" from that day instead of times known to be wrong. The owner adds one with the notice's URL and removes it when a corrected feed is out. None is set.

### Standing schedules: when the feed's calendar has lapsed

Golden Gate runs a set schedule, printed on a card and changed a few times a year. Its feed's calendars end on fixed dates (this one on 2026-12-12), and the next feed has been posted only the day before the old one ran out. The owner's decision is that a lapsed feed calendar must not block anything. The rule below keeps that honest. **Built; the owner to confirm.**

**Rule.** A source with `standingSchedule` keeps publishing after its feed's calendar ends, until a newer feed takes over:

1. **What is carried.** The `calendar.txt` rows still running in the feed's last seven days that also ran on every one of their weekdays through its last 21 days (`STANDING_MIN_RUN_DAYS`), each on the weekdays it lists. A row that ended earlier is a season that is over and is not carried. A row that started inside those three weeks is an event or a special week (the District sells event ferries) and is not carried either: before this rule, a one-week row ending with the calendar was repeated on every carried weekday. The import warns with each carried `service_id` and each last-week row it did not carry. A service that exists only in `calendar_dates.txt` (an event) is never carried, and neither is any `calendar_dates` exception. Trips, times, stops and ids are the feed's, unchanged.
2. **From when.** `carriedForwardFrom` is the day after the feed has nothing left to say: after `feed_info`'s end and after the last `calendar.txt` date, whichever is later. Every earlier date is the feed's own calendar, exceptions included, and nothing in the config changes it. So a `feed_info` that ends before `calendar.txt` does (the plan asks the District to add one) never hides a `calendar_dates` removal the feed still holds.
3. **Until when.** `standingSchedule.through`, a date in the region config, inclusive. It is the last date for which the owner has checked the operator's printed schedule and holiday list. Nothing is carried past it, so carrying forward never runs on by itself: someone has to look at the card and move the date. A coverage cap still ends it earlier.
4. **Holidays.** `standingSchedule.holidays` lists the operator's holidays up to `through`, each `none` (no boats), `weekend` (the Sunday pattern) or `weekday` (the date's own pattern, listed so the check is on record). They apply to carried-forward dates only. On a date the feed covers, the feed decides, and a `none` holiday on which the feed runs trips is an import warning. The list is checked two ways (`lib/holidays.ts`: the US federal holidays, their observed weekdays and the Friday after Thanksgiving). `operators.test.ts` fails when `through` is more than 45 days after `checked`, or when a weekday holiday between `checked` and `through` is not in the list (list it as `weekday` if the operator runs its normal schedule). And the import warns for each carried weekday holiday the list doesn't mention. Neither changes what is published: the owner's list decides.
5. **A newer feed wins.** Its dates are verified again, and only what lies past its end is carried.

**How the data tells the two apart.** Carried-forward dates are never passed off as verified:

- `schedule.operators[].carriedForwardFrom`: the first carried date, or `null`. `[coverage.start, carriedForwardFrom)` is verified against the feed; `[carriedForwardFrom, coverage.end)` is carried forward. The same pair is in the manifest's `operators[]`, in `/health` and in the pointer. (One exception, for a day at most: dates kept from a previous copy that had carried them forward are before `carriedForwardFrom` and marked only in their day files, "A feed that starts tomorrow".)
- `DayFile.carriedForward`: the operator ids it applies to on that date (omitted when none). A carried holiday is a covered date with that mark and no trips of the operator, which is different from a date past `through`, which has no mark and is outside the operator's coverage.
- `/departures` marks each such date for the pair, `dates[].carriedForward: true`.
- `version.json` `warnings` names the range, and `/health` turns `degraded` when any operator's range ends within 7 days, which for a standing schedule means `through` needs moving.

What riders are shown for a carried-forward date (built, the owner to confirm the wording): the boats as usual, never a warning, and the footnote's operator words read `Golden Gate Ferry usual schedule` instead of `Golden Gate Ferry timetable` ([leave-time.md](domain/leave-time.md#several-operators), `operatorLine`).

**What it does not protect against.** A change the operator makes without a new feed and before `through`: a schedule change, or a reduced holiday schedule "posted closer to the holiday" (the card's own footnote reads "Holiday schedule subject to change"). Mitigations, all by hand: keep `through` short, add a coverage cap when a notice appears, post an owner advisory.

**Golden Gate's values** (`service/src/regions/sfbay.ts`):

- `through: "2027-01-10"`. A District notice (posted 2026-12-01, read when the plan was written) announces a schedule change on Monday 2027-01-11 that moves two departures **earlier** (the 5:35 pm San Francisco → Tiburon → Larkspur boat to 5:25, and the last Angel Island → San Francisco boat from 4:55 to 4:45). Carrying the old pattern past that day would show a boat ten minutes after it leaves. The notice has not been re-read since (not checked).
- Holidays, from the printed card's "NO SERVICE" list: Christmas Day, Friday 2026-12-25, and New Year's Day, Friday 2027-01-01, both `none`. The card lists no other holiday in the range, so Christmas Eve and New Year's Eve run the Monday to Friday schedule, as the District's holiday page also says.
- With the 2026-12-06 feed that gives: verified 2026-09-13 to 2026-12-12, carried forward 2026-12-13 to 2027-01-10 (60 trips Monday to Friday, 29 at weekends, none on the two holidays), expired from 2027-01-11.

### Terminals

- Golden Gate's parents map to `larkspur`, `sausalito`, `tiburon` and `angel-island`, with curated names; the feed's stop names ("Tiburon-No Service to Angel Island") never reach the catalog.
- **The Ferry Building is one terminal.** Golden Gate's parent `SFFT` maps to the existing `sf-ferry-building`, with SF Bay Ferry's `7201`. Its `operators` is `["sfbayferry", "goldengateferry"]`, `operator` stays the first, `url` stays the first operator's page (SF Bay Ferry's, the link existing clients already show; a per-operator link would be a new additive field, not built), and `upstream.stopIds` holds both operators' gates (`72011`–`72013`, and `gg:43008` Gate B, `gg:43000` Gate C). Each day-file stop keeps its own `stopId` and its [`gate`](#gates).
- **Restricted pairs.** `SourceConfig.restrictedPairs` lists rides the GTFS allows but the operator doesn't sell. The feed's pickup and drop-off flags are all 0, and the restriction is only in two stop names. A restricted pair is left out of the catalog's `destinations`, and `/departures` drops that operator's trips for it (the same trips still serve the pairs that are sold). Day files are not changed, so a client must offer only listed destinations. Golden Gate's: Tiburon ↔ Angel Island (the operator's stop names), and Angel Island → Sausalito, Sausalito → Tiburon and Tiburon → Larkspur (the card prints no table for any ride between two Marin terminals; not checked whether they are sold, restricted until the owner confirms).
- **Multi-stop trips.** The "TRIA" trips are single GTFS trips and are imported as they are: loops that call at San Francisco twice (10:55 → Angel Island 11:25/11:35 → Tiburon 11:45/11:50 → 12:20), the 17:35 boat to Larkspur by way of Tiburon (arriving 18:50, after the 18:00 boat's 18:35), and the 19:15 to Tiburon by way of Sausalito. Dwell is kept as different arrival and departure times, including at three first stops. Golden Gate has no stay-aboard junction and none is inferred from its blocks.

### Checked against the printed card

`golden-gate-feed.test.ts` compares the 2026-12-06 feed (sha256 `3bf02b79…`) with the District's printed card (`2026_ferry_card_final.pdf`, "Effective April 13, 2026", read 2026-12-06): every row of all sixteen tables, Monday to Friday and Saturday/Sunday/Holiday, both directions, for Larkspur, Sausalito, Tiburon and Angel Island. **All 106 rows match, departure and arrival** (68 Monday to Friday, 38 at weekends). That includes the multi-stop rides the card prints inside the ordinary tables, such as the starred 5:35 pm to Larkspur ("Crossing is 1 hour 15 minutes (via Tiburon)").

Mismatches and oddities found:

- **The card's holiday list has two dates that can't be right.** "Labor Day Mon., Sept. 1": 2026-09-01 is a Tuesday, and Labor Day 2026 is September 7 (September 1 was Labor Day in 2025). "Presidents' Day Mon., Feb. 22, 2027": Presidents' Day 2027 is February 15, which is also what the District's holiday page says. Neither date is inside the carried-forward range, and neither is in the config. Check the District's holiday page, not the card, before moving `through` past February.
- The feed agrees with the card on Thanksgiving (no service) and the Friday after (the weekend table).
- The card gives no gate per sailing. The feed puts the 17:35 Larkspur boat at Gate B and the District's web table under "Gate C" (read when the plan was written; not checked which is right). Riders see the feed's gate ([Gates](#gates)).
- The card is dated April 13, 2026 and the feed's period starts September 13, 2026; the times are the same.

### Once a day

The static import runs once a day, at 10:17 UTC (02:17 PST), after the last boat: `.github/workflows/ingest.yml`, `STATIC_CRON` in `src/ingest/run.ts` and `wrangler.ingest.jsonc` are what they were before Golden Gate. A second run at 22:17 UTC (14:17 PST) was tried and removed, because a feed whose coverage starts tomorrow, imported in the afternoon, moved that operator's coverage start to tomorrow. The per-date merge ("A feed that starts tomorrow" above, built) removes that reason: a daytime run, scheduled or by hand, now keeps today's boats. The schedule itself is unchanged and `operators.test.ts` still pins the single cron in all three places; adding an afternoon run is the owner's call (with carry-forward built, a lapsed Golden Gate calendar doesn't need a same-day pickup).

### Before production (owner)

The items checked before Golden Gate went on in staging and production: 1 is built in every client, with the old TestFlight builds an open decision; 2 and 3 are built; 4 is open (no alert is wired to `/health`); 5 has no reader besides the clients in 1.

1. **Clients first.** Old clients read `schedule.coverage` as every pair's coverage. With Golden Gate on, that is the union (2026-09-13 to 2027-03-01 with the feeds of 2026-12-06). So:
   - from Golden Gate's last date (2027-01-11 with these feeds) the apps and the web board, which compute on the device from day files, would show "No boats" on its pairs instead of "Timetable expired" (invariant 4);
   - they can't show the carried-forward mark, so 2026-12-13 to 2027-01-10 would read as verified;
   - they credit only SF Bay Ferry in the footnote, and they take realtime status and alerts from `/realtime` and `/alerts` for the whole region (the service's own `/departures` is scoped, "Realtime per pair" below).

   **Built in every client** (the apps, the web board, whenboat.com's clock): they read `schedule.operators[]`, the day files' `carriedForward` and the catalog's `operators`. Builds already on TestFlight (betas 1 and 2) can't be changed, and the separate `/v2` path that old builds never read is **not built**.

   **TestFlight betas 1 and 2 misread a two-operator timetable (no `/v2`): an open decision.** Either accept what follows, or put out a beta 3 and expire beta 2 before production serves two operators. **In one line: no wrong sailing time; but from Golden Gate's last date its pairs read "No boats today" where they should read "Timetable expired", and with the location estimate on, "Leave here by" for a Golden Gate boat can be minutes late.** The first of those never shows if a newer feed or a checked `through` is published before 2027-01-11, so that is in the list too. Both break invariant 4 (conservative) on a build that stays alive until about March 2027. What a beta 2 rider sees once production serves two operators, read from the beta 2 code (commit `f275ace`: `BoardBuilder.swift`, `Models.swift`, `ClockScreen.swift`, `SettingsView.swift`, `SnapshotStore.swift`) and checked by running that commit's engine and today's on the real two-operator timetable of 2026-12-07 (22 pairs at 9 moments, from 2026-12-07 to 2027-01-12):

   - **Nothing crashes and no sailing time is wrong.** Every new field is additive and beta 2's decoders ignore it; `schedule.source` is still there (`id: "sfbay"`, name "San Francisco Bay Ferry + Golden Gate Ferry"). San Francisco Bay Ferry pairs get the same boats, times and answers as today's build on every date tried. So do Golden Gate Ferry's sold pairs (the Ferry Building to and from Larkspur, Sausalito, Tiburon and Angel Island) on every date up to its last (2027-01-10), the two holidays included. Reminders keep working (`gg:` trip ids parse; `SailingAddress` joins the middle parts).
   - **The pickers gain Larkspur, Sausalito, Tiburon and Angel Island**, and the Ferry Building gains them as destinations. The pickers offer only the catalog's `destinations`, so no unsold ride can be chosen there.
   - **The footnote names both operators on every board**: `San Francisco Bay Ferry + Golden Gate Ferry timetable`, also on an Oakland board, and also on a carried-forward date (never `usual schedule`). Settings → About reads "Timetable: San Francisco Bay Ferry + Golden Gate Ferry", shows both attribution lines, and "Verified through Sun Feb 28" (the union's end) for both operators, though Golden Gate's dates after 2026-12-12 are its usual schedule and end on 2027-01-10. The commute setup's "Operator" row reads "San Francisco Bay Ferry" whatever the terminals.
   - **From Golden Gate's last date (2027-01-11 with these feeds), its pairs read `No boats today`, with `No boats in the next … days` under it, instead of `Timetable expired` and `Timetable ended Sun Jan 10`** (invariant 4). The evening before, after the last boat, it reads `No more boats today` with `No boats in the next … days` where today's build reads `No verified timetable for tomorrow yet`. This lasts until a newer feed is imported or `through` is moved, which a scheduled import then publishes to beta 2 as well. A TestFlight build stops opening 90 days after its upload, so beta 2 (uploaded about 2026-12-06) is still alive on that date.
   - **A ride the operator doesn't sell shows its boat when asked for by name.** Beta 2 doesn't know restricted pairs. They can't be picked in the app (the Marin terminals list only the Ferry Building as a destination, and flipping such a route gives a sold one), but the "Next ferries from … to …" shortcut and a `whenboat://board?from=…&to=…` link take any two terminals: Tiburon → Angel Island then shows the one boat a day that calls at both (4:30 PM Monday to Friday), where today's build shows `No boats today`. The same for Angel Island → Tiburon, Angel Island → Sausalito, Sausalito → Tiburon and Tiburon → Larkspur. The boat and its times are real; the operator's stop names say the ride isn't offered.
   - **Estimate from my location (off by default) aims at San Francisco Bay Ferry's gates for a Golden Gate boat.** Beta 2 has no `locationApplies`, and its travel table has one set of gates at the Ferry Building (E, F and G). With the switch on, near departure, San Francisco → Larkspur (or Sausalito, Tiburon, Angel Island) gets `Leave here by` from the walk to those gates. Golden Gate boards at Gates B and C, north of the building and 116 to 345 m from those in a straight line, so for a rider coming from the south the band can be a few minutes short, and the `Leave here by` time that many minutes **too late** for the boat: a late leave-by, the one effect here that can make a rider miss a boat. It is never later than the rider's own typed minutes give (the basis is never below them), and the switch is off unless the rider turned it on. From the four Marin terminals beta 2 has no table and says `no estimate from here`.
   - Realtime and operator alerts: nothing to misread while 511 is off.

2. **A new feed that starts tomorrow.** The District overwrites its ZIP in place, and has posted a feed the day before its period starts. Importing such a feed moves Golden Gate's coverage start to tomorrow, and the rest of today's Golden Gate boats read "Timetable expired" until midnight. The 02:17 PST run does this only after the last boat; a manual daytime import or a second cron would do it before the evening commute. **Built**: the previous good copy is kept and each date is taken from the newest copy that covers it ("A feed that starts tomorrow" above, which also lists what it doesn't cover).
3. **One source failing fails the run.** A Golden Gate outage or a bad ZIP used to reject the whole import, so SF Bay Ferry's updates waited too. **Built**: each source's last good copy is kept in R2 and stands in for a feed that can't be fetched or read; the run is still reported as failed, naming the source ("One source failing" above). A source with no good copy yet (its first run after being turned on) still fails the whole run.
4. **`/health` with a standing schedule.** It turns `degraded` whenever any operator's range ends within 7 days or has ended, so with Golden Gate on it stays `degraded` from a week before `through` until someone moves it, whatever SF Bay Ferry's state. Decide whether the alerting should tell the two apart before an alert is wired to it. **Not built.**
5. **The union for every other reader.** `GET /days/{date}` and the bundled snapshot answer for any date inside the union. A reader that doesn't apply the pair rule ("Coverage" above) has the problem in item 1.

Client-visible changes for SF Bay Ferry once Golden Gate is on, all additive: `operators` on terminals, `operator` on trips, `schedule.operators[]`, extra `destinations` and `gg:` stop ids at the Ferry Building, and the multi-operator version id (`sfbay-<sha8>`). Its trips, ids, times and every terminal `url` are unchanged (compared on all 119 dates of the real feed, 2026-12-06).

### Realtime per pair

`/departures` gives a pair served only by operators without realtime (`schedule.operators[].realtime: false`, Golden Gate) realtime status `none`, no estimates and no operator alerts: the region's realtime document is not read for it at all. A Golden Gate board never says `fresh` because SF Bay Ferry's feed is, and never shows an SF Bay Ferry alert that names the Ferry Building or names nothing. Only a version that lists operators can tell, so a single-operator board is byte for byte what it was. `/realtime` and `/alerts` are still region-wide (item 1 above).

### Deferred

- The `/v2` path (above).
- `operator` on realtime alerts and on `/alerts`, for the day two operators in a region both have realtime: until then every operator alert is SF Bay Ferry's, and "Realtime per pair" keeps them off Golden Gate boards. A pair both operators serve (there is none today) would still show every alert.
- A per-operator terminal link (the Ferry Building's `url` is SF Bay Ferry's page).
- Unmapped stops as errors for a source enabled in staging or production (they are warnings; the real-feed test fails on one).
- The feed-swap checks in `npm run test:feed` (it still downloads SF Bay Ferry only).
- Reading Golden Gate Ferry's own gates at the Ferry Building. The travel table has held them as a second entry, `sf-ferry-building@goldengateferry`, beside Larkspur, Sausalito, Tiburon and Angel Island (walk-only), so a pair from one of those four gets a location estimate. No engine reads the second entry yet: a pair another operator runs from a shared terminal still gets none (`locationApplies` and `pairHere`, leave-time.md rule 9) and reads `no estimate from here` near departure. Choosing the entry by the pair's operator is an engine change, fixtures first.
- `operator` on a board's sailings, and the reminder rekey rule's "same operator" test (no pair is run by two operators today).

## Transcribed timetables

**Built, and on in the config for staging and production in a commit of its own** (as Golden Gate Ferry's was), and published on the production API since 2026-12-31 by a run with `add_sources` ("A new operator waits for a deliberate run"). Two operators publish no GTFS of their own, and the only GTFS copy of either is 511's, which WhenBoat never uses: the **Angel Island Tiburon Ferry** (Tiburon, 21 Main Street ↔ Angel Island) and the **Treasure Island Ferry** (the Ferry Building's Gate B ↔ Treasure Island). Their timetables are copied by hand from each operator's schedule page into the region config, and the import builds a small GTFS feed from that copy instead of downloading one. From there everything is the same importer: validation, coverage, ids, the version hash, publishing.

### How it works

- **Where.** `SourceConfig.feed.transcription` (`service/src/regions/transcribed/angel-island-tiburon-ferry.ts`, `treasure-island-ferry.ts`). `feed.url` is then the operator's schedule page, which is what the provenance and the bundle sidecar record. Nothing is fetched from it.
- **What it holds.** The operator's tables as printed: each row's departure and arrival (`printed.ts` reads "7:30am", "1 pm"), the weekdays each table runs (`services`), optional per-season date ranges, every holiday the operator names (`exceptions`: `none`, `usual`, or the one table that runs instead), and the range it is published for (`start`, `through`). Stop coordinates come from OpenStreetMap; neither operator publishes any.
- **To GTFS** (`lib/transcription.ts`, pure, which the API may import, then `lib/gtfs/source.ts`, which zips): one route, one two-stop trip per printed boat (board at the first stop, alight at the second), `calendar.txt` per table, `calendar_dates.txt` for the holidays, and a `feed_info.txt` whose dates are `start` and `through`. So coverage is exactly that range: a date past `through` reads "Timetable expired", never "No boats". The ZIP is deterministic.
- **The "download".** `fetchSource` answers for a transcribed source as a server with an ETag would: the bytes' hash is the ETag, so an unchanged transcription is a 304 and a scheduled run writes nothing. An edited one is a new feed at the next run (it is also in the config fingerprint). Kept copies, one source failing and "A new operator waits for a deliberate run" apply unchanged.
- **Checked by `transcriptionProblems`** (the import refuses a transcription with any): dates inside the range, `HH:MM` times that arrive after they leave, known stops, no two boats leaving one stop at one minute, holidays naming a real table, an https page, and never 511.
- **Checked by tests** (`test/unit/transcription.test.ts`): every printed row of both pages, written out again by hand and run through the real importer; holidays and the range's end; an undated page (`dated: false`) may be published at most 45 days past `checked`, like a standing schedule's `through`; every weekday US holiday in range is listed, so each was looked at; both sources are on in every deployment; and a four-operator static import downloads only the two real feeds, shares the terminals and republishes nothing when unchanged.

### Keeping one current (by hand)

Read the operator's page, edit the rows, `checked`, `through` and the holidays, and run `npx vitest run test/unit/transcription.test.ts`. The importer publishes the change at the next scheduled run. Nothing watches the page: a transcription runs out on its `through` date (and `/health` goes `degraded` a week before, as for any operator range), so someone has to look again. A one-day change (a weather cancellation, which the Angel Island ferry posts on its page) is an owner advisory, not an edit.

### The two operators

**Angel Island Tiburon Ferry** (`angelislandferry`, ids `ai:`). Page: <https://angelislandferry.com/schedule>, "Ferry Schedule 2026/2027", read 2026-12-31. It prints its schedule by month (`dated: true`). From December through March it runs weekends only: from Tiburon at 10 am, 11 am and 1 pm, and from Angel Island at 10:20 am, 11:20 am, 1:20 pm and 3:20 pm. New Year's Day, Martin Luther King Jr. Day and Presidents' Day run the same times, and it's closed on Christmas Day. April has another table, so `through` is 2027-03-31.
- The 3 pm boat from Tiburon is "campers only" and is left out; the 3:20 pm return is open to all and is in.
- No crossing time is printed, so arrivals are departure + 15 min, a placeholder (`CROSSING_MINUTES`; OpenStreetMap's route says 12). Not checked.
- **Terminals.** Its Tiburon dock is a terminal of its own, `tiburon-21-main` ("Tiburon, 21 Main Street", short "Tiburon, 21 Main St": the operator's own address). That's a separate pier about 25 m from Golden Gate Ferry's "Tiburon Ferry Landing". One terminal for both would make Tiburon ↔ Angel Island a pair that two operators serve, which would bring two problems. Golden Gate's unsold loop boat would show on it, because clients don't know restricted pairs. And its coverage would be the shorter of the two timetables (Several operators, Coverage). Angel Island is the same landing in Ayala Cove as Golden Gate's, so it stays one terminal (`angel-island`, operators `goldengateferry`, `angelislandferry`), and its destinations become the Ferry Building and Tiburon, 21 Main Street. Golden Gate's own Tiburon ↔ Angel Island stays restricted.
- Wednesday to Friday school-group trips ("piggyback") are posted separately and are not included.

**Treasure Island Ferry** (`treasureislandferry`, ids `ti:`). Page: <https://www.tisf.com/ferry>, read 2026-12-31. A Monday to Friday table (14 round trips, 7:30 am to 8:20 pm) and a Saturday and Sunday table (13, 9:30 am to 8:50 pm), each crossing 8 minutes, with no dates and no holiday table (`dated: false`).
- **Holidays (not checked).** They follow the operator's 2025 alerts, seen only as search snippets: no boats on Christmas Day, the usual table on Christmas Eve and New Year's Eve, and the weekend table on New Year's Day. `through` is 2027-01-17, before Martin Luther King Jr. Day, which nothing says anything about.
- **Terminals.** San Francisco is the one Ferry Building terminal (Gate B, shared with Golden Gate Ferry), so `sf-ferry-building`'s operators become `sfbayferry`, `goldengateferry`, `treasureislandferry`. Treasure Island is `treasure-island` ("Treasure Island Ferry Landing", as tisf.com names it; Prop SF and OpenStreetMap say "Terminal").
- San Francisco Bay Ferry is planned to take the route over (reported since 2024, no date confirmed). When it does, its own feed carries the route, and this transcription and its source are removed. Riders' saved `treasure-island` routes keep working if the new feed's stop maps to the same slug.

**Compared with 511's feeds (2026-12-08).** 511's GTFS datafeeds for these operators (`https://api.511.org/transit/datafeeds?operator_id=AF` and `operator_id=TF`, read with a 511 API key kept out of git; nothing from them is committed or imported) were checked against the transcriptions:

| | 511 feed | Against the operator's page |
|---|---|---|
| Angel Island Tiburon Ferry (AF) | `feed_version` 20260830, `feed_end_date` 2026-12-31; November–December service 77688, Saturdays and Sundays | The same departures, plus the 3 pm from Tiburon that the page marks campers only; crossings 15 min (the transcription's placeholder). No January, which the page has posted |
| Treasure Island Ferry (TF) | `feed_version` 20260106, 2026-01-01 to 2026-12-31, one weekday and one weekend service, no `calendar_dates` | Every departure the same except the weekend's last boat from San Francisco: 20:00 in the feed, 8:05 pm on the page. Crossings 10 min (the page prints 8). No holidays |

Neither feed covers 2027. The transcriptions stay the source; switching an operator to a 511 feed would mean a `feed.url` with the token as an ingest secret, set up by the owner, and the line "data provided by 511.org" beside its times.

What riders get once an operator is on is the ordinary several-operator behaviour ([leave-time.md](domain/leave-time.md#several-operators), pinned by `operators/cases.json`, which has four-operator catalog cases). The footnote reads `Treasure Island Ferry timetable`. There's no realtime and there are no operator alerts. And there's no location estimate from a shared terminal for a pair that isn't the terminal's first operator's (rule 9): San Francisco → Treasure Island and Angel Island → Tiburon, 21 Main St read `no estimate from here` near departure, while Treasure Island → San Francisco and Tiburon, 21 Main St → Angel Island are estimated from the travel table.

### Open for the owner

1. The Treasure Island holidays (above), and whether `through` may pass Martin Luther King Jr. Day.
2. The Angel Island ferry's crossing time.
3. The 21 Main Street terminal's name in pickers ("Tiburon, 21 Main St" beside Golden Gate's "Tiburon").
4. Whether to watch either page for changes (nothing does today).

## Where the static import runs — measured, then decided

Real feed (2026-12-05, `feed_version` 2026-12-04, 31.6 KB ZIP / 188 KB unzipped → 119 day files, 11 terminals, 8.5 MB JSON, largest day 95 KB, 122 R2 writes per new version). Reproduce with `npm run measure` (Node) and `npm run test:feed` (workerd).

| Measurement | Node 24.22.3 (Apple Silicon) | workerd (vitest-pool-workers 0.23.0, local) |
|---|---|---|
| Import, cold | 27–44 ms wall, 43–89 ms CPU¹ | 37 ms wall |
| Import, warm median | 21–26 ms wall, 28–35 ms CPU¹ | 18–22 ms wall |
| Serialize + publish | 14–22 ms CPU (to memory) | 115 ms wall (122 writes to local R2) |
| Import heap growth | ~25 MB | not observable |
| Realtime poll, worst case (227 trips predicted, 3 day files parsed) | 3.2–4.2 ms CPU | — |
| API cache miss: `/departures?days=8` / `days=2` / manifest / day file | 1.3–1.6 / 0.3–0.4 / 0.1 / 0.1 ms CPU | — |

¹ Node CPU exceeds wall time because V8's GC runs on helper threads. The import is synchronous, so in workerd (single thread, no I/O inside it) wall ≈ CPU. Measured on a laptop; Cloudflare's CPUs differ.

Cloudflare limits (developers.cloudflare.com/workers/platform/limits, checked 2026-12-05): Free plan **10 ms CPU** per invocation including Cron Triggers and **50 subrequests** (the page counts R2 binding calls as subrequests, but also lists an undefined 1,000 limit for "internal services"); Paid **30 s** CPU by default (configurable to 5 min; 15 min for crons with intervals ≥ 1 h); **128 MB** memory; scheduled Workers get 15 min wall time.

**Decision.** The import needs ~20–90 ms of CPU and ~125 R2 operations, so it does **not** fit the Free plan (10 ms, 50 subrequests) and fits a Paid plan with roughly 1000× CPU headroom.

- **Free plan (default, shipped):** the static import runs in GitHub Actions (`.github/workflows/ingest.yml`, 10:17 UTC) using `tools/import.ts --s3`, the same library, publishing over R2's S3 API with a bucket-scoped token. The ingest Worker keeps `STATIC_IMPORT_IN_WORKER = "false"` and only polls realtime. Its CPU per poll was 3.2–4.2 ms in the Node measurement above, but on staging with a 511 token (2026-12-08, 29–31 SF Bay Ferry trips per poll) `wrangler tail` reported **16–30 ms CPU per poll**, every invocation `ok`: above the Free plan's 10 ms per invocation. That measurement is an input to the plan choice (operations.md "Release blockers"). Which plan the account is on, and whether Cloudflare would stop such polls on Free, is unchecked.
- **Paid plan:** set `STATIC_IMPORT_IN_WORKER = "true"` for the env in `wrangler.ingest.jsonc` and disable `ingest.yml`. Nothing else changes.

## Realtime (`lib/realtime`)

Disabled unless the ingest Worker has **its environment's** 511 token; without it the 3-minute cron returns before touching R2 or the network.

| Environment (`ENVIRONMENT`) | Polls with | Default |
|---|---|---|
| `production` | `API_KEY_511` | off until the secret is set |
| `staging`, `development` (local) | `API_KEY_511_NONPROD`, a **separate** 511 token | off; `API_KEY_511` is ignored here |

`REALTIME_MAX_CALLS_PER_HOUR = "0"` also turns polling off (an explicit 0 is honored; only an unset or unparsable value falls back to 40).

`REALTIME_TRIPS` on the API says who gets the delays and cancellations. Production leaves it out: everyone does. `"false"` turns them off: `/alerts` still reads the realtime document, and the manifest, `/departures`, `/realtime` and `/trips` ignore it. `"credited"` puts them at `/trips` alone, which the manifest links: the web board and the app versions that show the 511.org credit read it, and older apps, `/departures` and `/realtime` stay without. A change needs an API deploy.

### 511 requests

Checked against 511's Open Data Specification - Transit (version 1.35) and live requests on 2026-12-08:

- Base `https://api.511.org/transit` (the spec's examples use `http://`; https answers the same). Every request carries `api_key` and `agency`.
- Trip updates: `GET /transit/tripupdates?agency=SB` (spec 2.15). Service alerts: `GET /transit/servicealerts?agency=SB` (2.19). Both send `Accept: application/x-google-protobuf`, which the spec names for a protobuf answer without a `format` parameter; 511 answers `Content-Type: application/x-google-protobuf`, uncompressed, with `gtfs_realtime_version` "1.0".
- `SB` is San Francisco Bay Ferry in 511's `gtfsoperators` and `operators` lists, with `Monitored: true` (realtime-enabled). Its trip updates carry the operator feed's own trip ids (`20261102_20270228_oa_pm1_oa_9`) and stop ids; their route ids are the operator's route short names (`OA`, `HB`, `SSF`, `VJO`, `RCH`, `SEA`, `OAS`), where the operator's feed has route ids `11114` and so on.
- `agency=RG` is 511's regional feed, every operator in one response, with ids prefixed by agency (`WH:202`). On 2026-12-08 at 17:50 PST its service alerts were 85,289 B (99 alerts from 12 agencies, none for SB) and its trip updates 2,352,860 B, more than the poller's 2 MiB cap.
- Every response carries `RateLimit-Limit: 60` and `RateLimit-Remaining`: 60 requests an hour per token.
- The spec lists 401 (invalid key), 404 (not found) and 500 as errors. The poller tells them apart (step 2).
- 511's attribution line is "data provided by 511.org" (or "powered by 511.org"), linked to 511.org, next to where 511 data is shown. The engine adds it to the footnote while a board carries delays or cancellations, and the apps' full timetable shows it under the title. Realtime is on in production. Staging (polling with `API_KEY_511_NONPROD`) has no client pointed at it.

### Each poll

During the region's service hours (SF Bay: 05:00–00:30 local):

1. Read `state/realtime-511.json`. Stop if 511 refused the key (`keyRejected`, below) and the key hasn't changed, or if backing off. Pick the feeds that are **due**: each feed (`{agency}:{kind}`) has its own interval, trip updates every `pollSeconds` and alerts every `alertsSeconds` (region config; sfbay 180 and 180), counted from `lastFetched` with 30 s of slack for a late tick, so a tick with nothing due makes no request (`not-due`). A feed 511 answered 404 for (`missing`) isn't due until its daily check. Stop if the sliding-hour budget can't cover the due trip updates; alerts are what a short budget leaves out. **Reserve** the calls, and mark the feeds as requested, with a CAS write before calling (overlapping invocations can't overspend or fetch twice). Its `lastHeader` is the **ledger**: the newest header timestamp accepted per feed.
2. Fetch the due feeds, trip updates first (protobuf, 2 MiB cap, 10 s timeout). An answer that would only come back the same stops instead of backing off:
   - **401 or 403** (an invalid or revoked key): no request at all until the key changes or a day passes, when one request checks again. `keyRejected` keeps the status, the time and a fingerprint of the refused key (the first 16 hex digits of its SHA-256, never the key), so a new key is tried on the next tick.
   - **404** (no such feed or agency): that feed alone stops for a day (`missing`); the others go on. A config that names another operator id is another feed, requested at once.
   - Both are recorded in the state file's `lastError`, logged once (`sfbay realtime stopped: …`) and repeated in every poll's detail (status `stopped` when nothing was requested). Refused trip updates are an outage for the document (step 5); a refused alerts feed's alerts are dropped, since nobody can confirm them.
   - Anything else (429, 5xx, a network or decode error): stop, back off exponentially (180 s × 2ⁿ, cap 1 h, equal jitter) with `Retry-After` as a floor. A backoff already recorded is never shortened, and a success clears only a backoff that ended before the poll reserved its calls (step 6). Retries happen on later ticks and count against the same budget.
   The token is scrubbed from every error string, and no message carries it.
3. Decode with the hand-rolled protobuf reader; reject a feed whose header timestamp is missing, more than 60 s in the future (this also catches milliseconds sent as seconds) or went backwards; treat an equal timestamp as a duplicate (no write). A rejected feed never becomes the baseline for the next comparison, and a future baseline stored by an older build is discarded on the next poll, so one bad header can't freeze realtime. Rejections don't back off but are recorded in the budget file's `lastError` and logged.
4. Join each TripUpdate on (start_date, trip_id) against the current version's day files; no start_date is accepted only if exactly one of yesterday/today runs the trip. Unknown, ambiguous, ADDED/UNSCHEDULED/DUPLICATED trips change nothing. Each StopTimeUpdate lands on one visit: by `stop_sequence` when the day file has `stopSequence` and it agrees with `stop_id`, otherwise by `stop_id` (platform, parent station or standalone ids → terminal) searching forward from the previous match, so a trip that calls at a terminal twice gets each update on the right call. Delays propagate downstream. A time or delay more than 24 hours from the timetable is ignored, so every `predictedDeparture` is a readable time near its sailing. Older per-trip observations never overwrite newer ones (late-arriving updates); a per-trip timestamp from the future falls back to the header's, and stored observations from the future are dropped before merging.
   **Through trips** (stay-aboard, above) get their entries from A's and B's final entries in the same document, after late updates are merged. Upstream updates never name a through trip.
   - It's `cancelled` (with no stops) when A or B is cancelled.
   - Otherwise its stops are A's entry for the boarding visit (an estimate or a skip), then B's entry for the alighting visit. So it skips when A skips the boarding stop or B skips the alighting stop, and its departure estimate is A's at the boarding stop.
   - `observedAt` is A's when it takes anything from A, else B's. A board's `predictionObservedAt` is then the age of A's estimate.
   - There's no entry when it would carry nothing: neither cancelled nor any stop entry.
   - In an outage it's kept like any trip, until its own last scheduled call. Its cancellation can outlive A's: SF → Oakland still calls at Oakland after A has reached Main Street.

   Pinned by `service/fixtures/stay-aboard/cases.json` `realtime`, with inputs in `fixtures/realtime/stay-aboard-*.json`.

   **Alerts** are placed on what the timetable publishes, never on 511's ids as they come:
   - A route id goes through `routes` in the state file: 511's route id → the published routeId, learned from trip updates whose trips are in the day files (`SB:OA` → `11114`). A route id that equals a day-file routeId is taken as it is (the synthetic feeds). A route id seen on trips of two routes isn't learned.
   - A trip id names its trip's route in the day files. A stop id names its terminal.
   - An entity that names only the agency names everything the source runs in the day files: its own routes (its `idPrefix`, and no other source's longer one), and the terminals only its trips call at. A terminal another operator also serves (the Ferry Building) is left out; the alert still reaches that terminal's boards through its routes' sailings.
   - No alert is published with no route and no terminal: boards show such an alert on every pair that reads the realtime document, whichever operator runs it. An alert that names nothing (no entity, or entities with no agency, route, trip or stop) is left out and its id logged, like one whose entities name nothing the timetable has (`left out alerts naming nothing in the timetable: …`). It is never widened to the whole region and never put on a route it doesn't name. A stored alert with no route and no terminal (an earlier build published agency-wide alerts that way) is never kept from one poll to the next. Tests: `test/unit/realtime.test.ts` "alert scope", `test/unit/operators.test.ts` ("a Golden Gate pair never borrows…").
   - From the regional feed (`alerts: "regional"`), only entities of the source's own agency count (its `agency_id`, or ids prefixed `SB:`, prefix removed). Another agency's stop with the same id isn't ours.
   - Alerts never change a prediction, a cancellation or a sailing (docs/domain/advisories.md). On a board they only tag sailings (`alertIds`) of the routes they name; clients show operator alerts as the banner only.
5. **Outage.** When a poll fails (or 511 refuses the trip updates, step 2) and the last observation is more than 600 s old, publish `status: unavailable`. Predictions are dropped (they've expired). Explicit changes are kept: a trip `cancelled`, and each `skipped` stop (with its prediction cleared), stay with their own `observedAt` for their **dated sailing** (service date + trip id) until that sailing's last scheduled call has passed (delays never extend it) or the next accepted trip-updates feed replaces the trip list. A missing update is not a reinstatement, so the 17:25 cancelled at 16:53 stays cancelled when 511 fails at 17:05. Pruning happens on polls, not on a timer: every failed poll re-checks the kept changes against the current version's day files for their service dates, and a trip they no longer contain is dropped, because no board can show it. No poll runs during backoff or outside service hours (00:30–05:00 local), so `realtime.json` can still hold a change for a sailing that has already left until the next poll prunes or replaces it. That's harmless: the change only describes a departure in the past. Other trips and dates are never touched. Tests: `test/unit/realtime.test.ts` ("keeps explicit cancellations…") and `test/unit/api.test.ts` ("realtime outage", through `/departures`).
6. **Commit**, so that an older or overlapping poll never undoes a newer one. An invocation can still be running when the next tick starts (a slow 511 call, a manual dispatch), and the two can finish in either order.
   - First record the poll's outcome in the budget file by CAS: success, or failure and backoff, and the ledger's newest header per feed. If another poll wrote it meanwhile, re-read and record again. A poll never reserves while backing off, so a backoff that ends after this poll reserved was recorded meanwhile by an overlapping poll that failed (a 429's `Retry-After`, say). A success keeps it, with its failure count and `lastError`, and a failure only ever extends it (before this, a 16:50 poll that succeeded after a 16:53 poll got a 15-minute 429 cleared it, and the 16:56 tick called 511 twice). The ledger only drives step 3's regression and duplicate checks; it never holds a feed back. A poll that recorded a feed there may have been stopped before it wrote `realtime.json`.
   - `realtime.json` keeps, per feed (`SB:tripupdates`, `SB:servicealerts`), the header timestamp of the newest feed it reflects: `feedHeaders`, written in the same object as the entries it describes and left out of every API response. Each fetched feed is compared with its own entry: newer is published, the same changes nothing, older is **superseded** (an overlapping poll published a newer one). Superseded is logged, but it isn't an upstream error and doesn't back off. A per-operator entry is exact with several operators too, where the document's `observedAt` is only the oldest operator's. A document written before `feedHeaders` existed falls back to its `observedAt` for trip updates (exact with one operator, which is all sfbay has).
   - Write `realtime.json` only if anything but `fetchedAt` changed, and only by CAS against the etag read. On a conflict, re-read it and evaluate again: merge onto the newer document, or leave it alone. `observedAt` never moves backward, and a newer poll's cancellations are never dropped. The stores the tests use (memory, directory) check a CAS and write in one step like R2, so racing writes can't both win.
   - A poll that started before the one that wrote the document judges "from the future" by that poll's clock (the later of its own clock and the document's `fetchedAt`), and so does ledger healing (the latest reserved call). A genuine newer observation is never discarded as a bogus future one.
   - A trip-updates feed that repeats the ledger's header (a duplicate) is normalized again when the document doesn't reflect it yet, which happens only when the poll that recorded it stopped before writing.
   Tests: `test/unit/realtime.test.ts` "overlapping polls" (held 511 calls and held store calls: the reported case, a 16:50 poll finishing after a 16:53 cancellation; an older poll succeeding or failing after a newer poll's 429; two writes released together; a newer poll stopped after recording its feed; two operators after a budget reset). `test/unit/api.test.ts` checks that `feedHeaders` is never served.

R2 cost per poll: ~7 Class B reads, 2–3 Class A writes. A failed poll during an outage reads one day file per service date with a kept cancellation or skip (usually 0–1). A lost compare-and-swap costs one more read and one more write.

### Budget arithmetic

511's quota is **60 requests an hour per token** (`RateLimit-Limit: 60` on every response). SF Bay Ferry: trip updates every 180 s (20/hour) + its alerts every 180 s (20/hour) = **40 calls/hour**, enforced as a hard cap (`REALTIME_MAX_CALLS_PER_HOUR`, default 40, never above 60) that includes retries, leaving 20/hour of headroom for manual checks and the static `datafeeds` endpoint if ever used. A refused key makes no request until it changes (one a day to check); a refused feed one a day.

The cap is tracked in `state/realtime-511.json` **inside each environment's own bucket**, but the quota belongs to the **token**. Two environments polling with one token would each believe they are under budget while together spending 2 × 40 = **80 calls/hour against a 60/hour quota** — 429s, backoff and production realtime outages. Hence one token per environment, enforced in code (`src/ingest/run.ts`):

| Setup | Calls/hour on the production token | Fits 60? |
|---|---|---|
| Default: production polls, staging has no `API_KEY_511_NONPROD` | 40 (production) + 0 (staging) = **40** | yes, 20 spare |
| Staging given a different token in `API_KEY_511_NONPROD` | 40 (production); staging spends 40 of **its own** 60 | yes |
| Production's token copied into staging's `API_KEY_511_NONPROD` (don't) | 40 + 40 = **80** | **no** |
| Local `npm run dev:ingest` with your own token | 0 on production's | yes |

If staging and production ever must share one token, split the cap so the sum stays ≤ 60 with headroom (e.g. production `30`, staging `10` via `REALTIME_MAX_CALLS_PER_HOUR`); with 30/hour the 20 ticks an hour can't all fetch both feeds, so the budget code fetches trip updates first and skips alerts (or the whole tick) when the sliding hour is spent.

**Adding operators.** Calls per hour = Σ over feeds of 3600 / interval: each operator's trip updates (3600 / `pollSeconds`), plus each operator's own alerts feed, or **one** regional alerts feed for all of them (3600 / `alertsSeconds`). `plannedCallsPerHour(region)` computes it, and `test/unit/realtime.test.ts` fails when a deployment's schedule passes the default cap or an interval isn't a multiple of the 180 s tick.

| Plan (tick 180 s) | Calls/hour | Fits 40? |
|---|---|---|
| SB trip updates 180 s + SB alerts 180 s (today) | 20 + 20 = **40** | yes |
| SB trip updates 180 s + regional alerts (`agency=RG`) 180 s | 20 + 20 = **40** | yes, and covers every operator's alerts |
| SB + one more operator, trip updates 180 s each, regional alerts 180 s | 40 + 20 = **60** | no: alerts every 360 s → 40 + 10 = 50, raise the cap to 50 (60 leaves no headroom), or trip updates every 360 s |
| Two operators, each with its own feeds, all at 360 s | 4 × 10 = **40** | yes |

Only operators 511 marks `Monitored: true` have trip updates worth polling; on 2026-12-08 that was SB alone among the ferry operators (Golden Gate Ferry `GF`, Angel Island-Tiburon Ferry `AF` and Treasure Island Ferry `TF` were `false`). A source with `realtime` set always polls its trip updates, so an operator without them stays `realtime: null`. 511's regional trip updates (`agency=RG`) are larger than the 2 MiB cap and aren't usable. The budget code always polls trip updates first and skips what doesn't fit; a tick refused for budget makes no request.

## Fixtures and tests

- `service/fixtures/feeds/*`: synthetic GTFS (plain `.txt`, zipped in tests): `demo`, `calendar-dates-only`, `holiday-removal`, `after-midnight`, `dst`, `stations`, `malformed`, `stay-aboard` (blocks and junctions; it uses the real route ids 11114/19417, so the real sfbay junction list applies), `golden-gate` (shaped like Golden Gate Ferry's feed: bus and ferry in one ZIP, no `feed_info`, an `agency_name` that says synthetic, padded coordinates, "No Service to" stop names, multi-stop trips with dwell, an event after the calendars end, GTFS+ extra files; only the parent station ids are the real ones, and every time is off the operator's five-minute grid). Publisher names (or, without `feed_info`, an `agency_name`) say "synthetic", which forces `synthetic: true`; a synthetic schedule never carries a real operator's name or URL.
- `service/fixtures/realtime/*.json`: GTFS-RT scenarios encoded to protobuf at test time (`test/shared/gtfsrt-encode.ts`), including future and millisecond header timestamps, a future per-trip timestamp, a `stop_sequence`-only SKIPPED update, and the stay-aboard fan-out inputs (`stay-aboard-cancelled`, `stay-aboard-estimates`).
- `service/fixtures/stay-aboard/cases.json` (from `build.mjs`): the junction config, the expected day-file trips and destinations for `feeds/stay-aboard`, and the expected realtime trips for the fan-out inputs, including two outage polls.
- `service/test/unit/source-copies.test.ts`: last good copies (one source failing, a feed that starts tomorrow, overlapping runs) and a standing schedule whose `through` date has passed, on hand-written edits of `demo` and `golden-gate` served by a fake upstream.
- The real feed ZIP is never committed; `npm run test:feed` downloads it and writes provenance to `service/.data/feed-smoke/provenance.json` (untracked). The one exception for derived data is the bundled timetable snapshot (the apps ship a real precached timetable): `npm run bundle` builds `sfbay-snapshot.deflate` + `.json` from the live feed into the four app folders listed in `service/AGENTS.md`, and those files are committed. The board serves `web/public/data/` and the marketing site (whenboat.com) copies the same two files for its live clock. The attribution is shown wherever its times are (see `THIRD_PARTY_NOTICES.md`; `test/unit/notices.test.ts` fails if a destination or website is missing there).

## Travel-time table (`npm run travel`)

The precompute in [domain/travel-time.md](domain/travel-time.md) "Precompute pipeline" is built and has run for every terminal. The table **ships as a beta** (`npm run travel -- ship --field-checks-open`, below). It first held San Francisco Bay Ferry's 11 terminals (version `tt-261205-b30d9b2a`), and was **rebuilt and shipped the same way with Golden Gate Ferry's** ("Golden Gate Ferry's terminals" below): version `tt-261205-2e3f0133`, 16 entries, in `apple/WhenBoat/Resources/Travel/`, `android/app/src/main/assets/travel/` and `web/public/data/`, which whenboat.com serves at `/data/` through `SHARED` in `web/astro.site.config.mjs`. The location UI that reads it is built in the apps and on the web board (build order step 7). The table is built by hand on a local macOS arm64 machine, never in CI, a Worker or an agent's network. `tools/lib/travel-gh.ts` refuses any GraphHopper that isn't on localhost.

- **Files.** `service/travel/` holds `graphhopper.yml`, `foot_lo.json`, `car_lo.json`, `no_ferry.json`, `no_private_foot.json`, `no_private_car.json`, `ground-truth.json` (empty until the owner times trips), `landmarks.json` (drafts: five unplaced, two placeholder ranges marked `rangeToSet`) and `sfbay-travel.json`, the shipped build's sidecar (committed provenance, "publish the method"). `service/src/lib/travel/` holds the pure code: constants, integer grid helpers, the `/spt` CSV reader, the aggregation, the format and the lookup helpers. `service/tools/travel-table.ts` and `tools/lib/travel-*.ts` hold the CLI, the localhost client, the build, the validation and the file and CI checks. Access points, San Francisco's boarding platforms (`board`) and toll-bridge boxes are `access` and `bridges` in `service/src/regions/sfbay.ts`.
- **Custom models.** GraphHopper 11.1 refuses a custom model file named like a built-in ("Custom model file name 'foot.json' is already used for built-in profiles"). So the realistic profiles are the built-in `foot.json` and `car.json` plus `no_private_*.json` and `no_ferry.json`. The jar's sha1 pins the built-ins, and the version hash covers it.
- **Graph.** Built in `service/.data/routing/graph-travel/` on 2026-12-06 from `norcal-latest.osm.pbf` (md5 `58117c9c…`, matching Geofabrik's `.md5`; PBF data date 2026-12-05T21:22:02Z). Import plus CH for the four profiles took 5 min 40 s. `car` has turn costs, so its edge-based CH alone took 302 s. Resident memory was 5.4 GB under `-Xmx16g`; `-Xmx8g` was not tried with four profiles. The jar sha1 is `6e6c173c2b46cb0a3c1df124b2144d557931597e`, pinned in `tools/lib/travel-build.ts` (not checked against Maven Central).
- **`/spt`, as observed.** All requested columns exist, including `node_id`, `prev_node_id`, `edge_id`, `prev_edge_id` and `road_environment`. `time` is in ms and `distance` in metres. The root row has `null` prev coordinates. SPTResource traverses edge-based when the profile has turn costs (`car`). Every label arrived after its parent in all four smoke trees. The toll-bridge tracer depends on that order and fails the build if a label ever arrives early.
- **Choices beyond the spec's text:**
  - The snap check reads both `/route`'s snap and the `/spt` root, and fails above 25 m on either.
  - Tree edges get a sample every ≤ 25 m and one at each cell-boundary crossing. Without the crossing samples, a 457 m edge clipping a cell corner skipped that cell, and its `hi` came out 1.3 km short.
  - A toll-bridge box spans the stretch's full width and the middle 70% of its over-water length. `/spt` edges are straight chords between tower nodes, and a chord from either side must cross the box. An edge counts if it touches a box (endpoint inside or chord crossing).
  - `e6PerKm` is the largest value over ±0.2° of latitude under either GraphHopper's sphere or WGS84, rounded up.
  - Grids are centred on the mean of the gates (walk) and on the drive point (drive).
  - Validation `hi` compares the `/route` distance plus the gate walk (below). Each check also records `hi` with the snap offset added, as information only.
  - The spec's "200 KB" budget is read as 200,000 bytes.
  - Added after the first full run (`TRAVEL_VERSION` 2; constants `CELL_MARGIN_M` and `FILL_SAMPLED_LATTICE_M`, both hashed into the version):
    - **Presence ignores ferry lines.** A `/nearest` hit counts only when some profile (`foot_lo`, `car_lo`, `foot`, `car`, with only ferries snap-prevented) can snap the hit into the same cell. `/nearest` sees every edge, ferry lines included, and the open water they cross read 254 instead of 255: 146 of the 381 walk 254s for Jack London were ferry lines.
    - **40 m margin.** A sample also widens the `lo`/`hi` (and the near, bridge and unreachable flags) of every cell within 40 m of it, without counting as that cell's own sample. Validation routes from a point's snap, which may lie up to 40 m into the next cell (the spec's own drop limit), so the margin is the same 40 m.
    - **Lattice in sampled cells too.** Cells with a tree sample also get a lattice of `/route` requests: 25 m for walk (25 per cell) and 125 m for drive (16 per cell, unchecked tuning). `/spt` gives only tree edges, as straight chords between junctions, so curving streets and edges no tree uses were otherwise unseen. Cells the trees missed keep the spec's 25 m lattice.
    - **Cut-off network is 254.** A lattice point that snaps (≤ 40 m) but gets "Connection between locations not found" marks its snapped spot unreachable, and that cell (with the margin) becomes 254. GraphHopper keeps cut-off components of 200 edges or more. One sits in Oakland at about 37.830–37.839, −122.245–−122.232 (about 530 `foot` and 635 `car` nodes, isolated for all four profiles). Every drive validation miss in the first run, and one walk miss, snapped into it.
  - Added after an independent check of the `TRAVEL_VERSION` 2 build (`TRAVEL_VERSION` 3):
    - **Gate walks (the walk to where riders board).** That build was optimistic in San Francisco. Its walk routed to the gate entrances (`gatee`, `gatef`, `gateg`), because the platform stops (72011, 72013, 72012) sit on gangways OSM tags private, which `foot` never uses. So `hi` left out the 64–69 m from each entrance to its boat. Each gate now has a measured walk from where its `foot` tree starts to where riders board: the platform (`board` in the region config), or the stop itself. It is the larger of the straight line and the `foot_lo` route (private ways allowed) plus both snap offsets, rounded up, and it is added to that gate's `hi` only, never to `lo` or the reach. Checking every terminal for the same gap found one more: the Bohol Circle dock's `foot` snap is 22 m from the stop, but the path from there to the dock runs about 130 m. Built values: San Francisco 65, 69 and 69 m (gates E, F and G to platforms 72011, 72013 and 72012); Bohol Circle 131 m; Jack London 26 m; Mare Island 3 m; Richmond 2 m; the other five 1 m. The sidecar lists each as `checks.gateWalks`; CI fails a build without one per gate.
    - **The walk lattice fill asks for `road_environment`** like the drive fill, so the ferry check covers every fill route, not only the trees. It found none.
    - **The table's own `attribution`** carries the operator's credit after OpenStreetMap's, `© OpenStreetMap contributors; Terminal locations: San Francisco Bay Ferry`: one string, because every reader decodes it as one. The sidecar lists the same credits, and CI checks they agree.
- **Beta ship mode (to confirm)**, so a v1 beta can have location before the ground truth exists. `npm run travel -- ship --field-checks-open` ships a build whose validation fails **only** on the owner's own checks: ground truth incomplete, landmarks unplaced, or placeholder ranges (`rangeToSet`, evaluated and listed as `unset`). Everything automated must pass: format, size, checksums, ferry, snaps, a gate walk per gate, and graph consistency at every terminal and mode. No timed trip may fail without the owner's exception, and no placed landmark with a set range may fail. `ship` first re-runs the landmark and ground-truth lookups against the committed files, then records what is open as `fieldChecksOpen` in the sidecar and in `service/travel/sfbay-travel.json`; `validation.passed` stays `false`. CI (`checkTravelDir`, `travel-files.test.ts`) accepts exactly that record and fails anything else: a failed validation without the record, a record that no longer matches, a record beside a passed validation, any automated failure, or (re-run on the committed copies) any landmark or timed-trip failure or an open item the record doesn't name. `validate` drops the record. Tried on a damaged copy before shipping: refused for a failed or missing graph-consistency check, a ferry row, a bad snap, missing gate walks, a partial build, no validation, a corrupt `.deflate`, the attribution, a checksum, and (without `--field-checks-open`) the open owner items; the shipped files stayed byte-identical.
- **The provenance files are public.** `sfbay-travel.json` and `sfbay-snapshot.json` are served under `/data/` by whenboat.app and whenboat.com and linked from `/licenses`, so the sentences in them are written for a reader: what is known, what was checked and what isn't done, never a note to ourselves or a build command. The two strings come from the tools (`fieldChecksNote` in `tools/lib/travel-files.ts`, which names any excepted graph-consistency samples, and `LICENSE_NOTE` in `tools/lib/bundle.ts`). `travel-files.test.ts` and `bundle.test.ts` check every copy carries the tool's words, and `web/site/e2e/data.spec.ts` checks what whenboat.com serves. The files record that `validation.passed` is `false`, `groundTruth` is 0 of 30 walks and 0 of 10 drives, and the `fieldChecksOpen` record (its key and its `mode`, `field-checks-open`, are what CI's gate reads) lists what is open. Renaming that key or mode is a sidecar schema change for the next real `ship`, which needs the local GraphHopper build; until then `/licenses#travel` says in plain words that the table is a beta and what the record means.
- **Shipped build** (all 11 terminals, 2026-12-06, version `tt-261205-b30d9b2a`, 26 min at `--concurrency 12` on a busy machine, against the server running from `graph-travel`):
  - 48 `/spt` trees (13 gates × 2 walk profiles + 11 drive points × 2), no ferry row in any tree, fill route or gate walk, every snap ≤ 21.6 m;
  - 8.71 M localhost `/route` calls and 52,826 `/nearest`;
  - walk cells: 22,598 data, 2,132 `254`, 20,326 `255`; drive cells: 22,297 data, 22,620 `254` (paths over a toll bridge, foot-only and private land, cut-off network), 25,483 `255`;
  - **96,754 B deflated** for all 11 terminals (budget 200,000 B); the plain table is 313,147 B and the sidecar 85,271 (with the `fieldChecksOpen` record) B;
  - **graph consistency passes everywhere:** `hi` (against the route plus the gate walk), `lo` and reach 100% for all 22 terminal–mode checks (94–652 points compared per check after the spec's drops and lookups that give no estimate);
  - against the `TRAVEL_VERSION` 2 build (`tt-261205-40720944`), only walk `hi` moved, and only up: every San Francisco walk data cell rose 1–2 units (mean 1.35, about 68 m), every Bohol Circle cell 2–3 (mean 2.63), 1,559 of 2,988 Jack London cells 1, and 24–88 cells at each other terminal 1. Every `lo`, every code (254/255) and the whole drive layer are unchanged.
- **Earlier runs.** Before the four `TRAVEL_VERSION` 2 additions (the same graph), walk failed graph consistency at 10 of 11 terminals (40 `hi`, 23 `lo` and 12 reach misses; worst `alameda-seaplane` `hi` 97.53%), and drive failed at `harbor-bay` (98.45%) and `richmond` (99.40%). The misses were snaps into the neighbouring cell, curving or non-tree edges, and the cut-off Oakland component. The additions raised walk `hi` by 2.1 units (107 m) on average over cells that were data in both runs, lowered `lo` by 1.6 units, and turned 54 walk and 127 drive cells from data into 254.
- **Golden Gate Ferry's terminals** (rebuilt, version `tt-261205-2e3f0133`, `TRAVEL_VERSION` 4, 26 min at `--concurrency 16`, the same graph and server; rules in [domain/travel-time.md](domain/travel-time.md#golden-gate-ferrys-terminals)):
  - **Five new entries, 16 in all:** `larkspur`, `sausalito`, `tiburon`, `angel-island` (walk-only) and `sf-ferry-building@goldengateferry` (Gates B and C). Gates are the stop coordinates in the District's `GTFSTransitData.zip` (sha256 `3bf02b79…`), never 511's copy; every other point is a snap onto the same OpenStreetMap graph.
  - **The 11 existing terminals are byte-identical** to the 2026-12-06 build: every layer and every number, compared entry by entry. Only the version id and the attribution moved, so no San Francisco Bay Ferry estimate changes.
  - **Size: 123,444 B deflated** (was 96,754; budget 200,000 B, not raised). The plain table is 455,319 B and the sidecar 118,289 B. Alone, the new entries deflate to about 10.1 KB (Larkspur), 6.2 KB (Sausalito), 5.5 KB (the Golden Gate gates), 5.2 KB (Tiburon) and 1.1 KB (Angel Island).
  - **Cells** (walk data / 254 / 255, then drive): Larkspur 2,651 / 148 / 1,297 and 1,336 / 1,959 / 3,105; Sausalito 1,025 / 533 / 2,538 and 922 / 2,300 / 3,178; Tiburon 693 / 566 / 2,837 and 923 / 2,530 / 2,947; Angel Island 166 / 580 / 3,350 (the island; the 580 are the Tiburon and Belvedere shore, network with no route across Raccoon Strait) and 0 / 6,400 / 0; the Golden Gate gates 1,519 / 228 / 2,349 and 864 / 2,597 / 2,939. The Marin drive layers are mostly 254 or water: everything south of the Golden Gate Bridge and east of the Richmond–San Rafael Bridge is a toll-bridge drive.
  - **All 16 entries:** walk 28,652 data, 4,187 `254`, 32,697 `255`; drive 26,342 data, 38,406 `254`, 37,652 `255`. 68 `/spt` trees (19 gates × 2 walk profiles + 15 drive points × 2), 11.94 M localhost `/route` calls and 82,137 `/nearest`. No ferry row in any tree, fill route or gate walk; every snap ≤ 21.6 m.
  - **Gate walks** (added to `hi` only): Larkspur 43 m and Sausalito 77 m (from where `foot` can snap to the stop out on the pier), Golden Gate's Gate C 51 m and Gate B 1 m, Tiburon 7 m, Angel Island 0 m.
  - **Graph consistency passes at all 31 checks** (16 walk, 15 drive; Angel Island has no drive estimate to compare): `hi`, `lo` and reach 100% everywhere, 68–639 points compared per check (68 is Angel Island's walk, where most sampled points are water).
  - **Walk-only** (`drive: null`): no `car` request, a drive layer that is 254 in every cell, no drive check, and `checkTravelDir` accepts the empty layer only where the sidecar records `drive: null` (and fails a recorded walk-only terminal that has drive data).
  - **Credits per feed.** A point read from another source's GTFS carries `feed`; the attribution is now `© OpenStreetMap contributors; Terminal locations: San Francisco Bay Ferry; Terminal locations: Golden Gate Ferry`, and CI fails a build that uses a feed's stops without its credit.
  - **Checked in every engine** (the shipped file through the TypeScript, Swift and Kotlin lookups, 20 points at 10 m accuracy, identical answers): Larkspur Landing → Larkspur walk 3–19 min; San Rafael → Larkspur drive 4–28 min; San Francisco → Larkspur drive `off(noRoute)` (the Golden Gate Bridge); Oakland → Larkspur `off(outOfArea)`; Angel Island's summit trails → the dock walk 29–58 min, Drive `off(noRoute)` anywhere, and the Tiburon dock → Angel Island `off(noRoute)`; Market Street → the Golden Gate gates 2–18 min against 3–18 min to San Francisco Bay Ferry's (the entry no reader uses yet); Pier 41 `off(noTable)`.
  - **Three landmarks added** to `service/travel/landmarks.json`: Tiburon → Angel Island is `off(noRoute)` and Angel Island is walk-only (both placed and set, so CI runs them on the committed table), and Larkspur Landing over the footbridge (unplaced).
  - **Not checked:** every minute for the new entries (drop-off, park and walk) is a placeholder by analogy; no timed walk or drive covers them; the graph has no elevation, so Angel Island's and Sausalito's hills are walked at the flat 4 km/h; whether Golden Gate Ferry still boards at Gates B and C is read from the feed only.
- **Open (why it ships as a beta).** Ground truth is empty (it needs 30 walks and 10 drives, half at peak). Five landmarks are unplaced. Two placed landmarks have placeholder ranges that can't hold as the spec wrote them: "Bohol → Jack London" gives 3,400–4,050 m (the local `foot` route is 3,735 m through the Posey Tube, so 2,500–3,500 m can't hold), and "Mare Island → Vallejo" gives reach 2 min (the causeway drive is 5.6 min free flow, and `floor(0.7 × 5.6) − 1 = 2`, so the spec's 3–10 min can't hold with its own constants). Treasure Island gives `off(noRoute)` as expected. The release checklist lists what's left.
- **Driver defaults** (rebuilt, version `tt-261205-3fe2c72e`, `TRAVEL_VERSION` still 4, 29 min at `--concurrency 16`, the same graph and server; rules in [domain/travel-time.md](domain/travel-time.md#driver-defaults-provisional)):
  - **Only the region config changed**: Alameda Seaplane's `parkAndWalkMinutes` 6 → 12 and its new `line` (8 min, weekday departures 6:00–9:30). Both are in the access object, so the version id moved; no pipeline constant did.
  - **Every routing cell is byte-identical** to `tt-261205-2e3f0133`: all 16 entries' walk and drive layers, compared entry by entry on the inflated tables. Besides the version, the table differs only in those two Seaplane fields. The pipeline has no way to re-emit the metadata from a cached routing result, so this was a full build.
  - **Size: 123,511 B deflated** (was 123,444; budget 200,000 B). The plain table is 455,390 B and the sidecar 118,569 B.
  - Shipped with `ship --field-checks-open` exactly as before: the same open ground truth (0 of 30 walks, 0 of 10 drives) and the same seven landmarks. Graph consistency passes at all 31 checks; no ferry row; every snap ≤ 21.6 m.
- **Bike** (rebuilt, version `tt-261205-c541f28d`, `TRAVEL_VERSION` 6, about 85 min at the default concurrency on a busy machine, against a server on `graph-travel-v5`, the walk, drive and bike graph; rules in [domain/travel-time.md](domain/travel-time.md#bike)):
  - **Every walk and drive layer is byte-identical** to `tt-261205-3fe2c72e`; each of the 16 entries gains `bikeBoardingMinutes` 1 and a 64 × 64 bike layer at about 250 m (minutes). Bike cells over all entries: 24,694 data, 10,290 `254` (Angel Island's 4,096 among them: neither bike profile snaps on the island, not checked why), 30,552 `255`.
  - **Size: 174,462 B deflated** (budget 200,000 B, not raised). The plain table is 632,976 B and the sidecar 163,119 B.
  - **Graph consistency passes** for bike at all 15 entries with bike data (`bike` for `hi`, `bike_lo` for `lo` and reach), 100% everywhere, 149–396 points compared per check, and walk and drive still pass at every check.
  - **The first bike build** (`tt-261205-50579de0`, `TRAVEL_VERSION` 5, never released) had three 250 m bike cells holding both shores of the Oakland estuary and an upper bound near walking pace. This build adds the straddle rule (a cell whose own `bike` rides differ by more than 480 s is `254`), retunes `hi` (hill factor 1.2, 75 s pad), and CI's `bikeShoreProblems` check finds none of the three (it finds all three in the first build). Details and sample bands: [the first bike table](domain/travel-time.md#the-first-bike-table).
  - **Landmarks:** `bohol-to-jack-london-by-bike` is a real check again, with two new two-sided ones (Oakland from the Alameda Landing shore, Bohol Circle from the Jack London dock), all `reachMinutesAtLeastOrOff` 5, and a `same-shore-by-bike-*` landmark 150 m from the gate at every terminal with bike data (hi ≤ 9 min; the new table gives 5 to 9). All placed bike landmarks pass.
  - **Not checked:** no timed ride exists (0 of 10); no elevation (hills padded by the factor); `bikeBoardingMinutes` 1 everywhere is PROVISIONAL; owner questions B1 to B15 in travel-time.md.
- **The transcribed operators' terminals** (rebuilt, version `tt-261205-d59d4878`, `TRAVEL_VERSION` still 6, about 1 h 30 min at `--concurrency 12` on a busy machine, against a second local server on `graph-travel-v5`; rules in [domain/travel-time.md](domain/travel-time.md#the-transcribed-operators-terminals)):
  - **Three new entries, 19 in all:** `treasure-island`, `tiburon-21-main` and `sf-ferry-building@treasureislandferry` (Gate B, Golden Gate Ferry's point). Their points are OpenStreetMap's (norcal extract, data date 2026-12-05) and that one GTFS gate.
  - **The 16 existing entries are byte-identical** to `tt-261205-c541f28d` (every field compared entry by entry on the plain tables). Only the version moved; the attribution is unchanged (OSM points need no operator credit).
  - **Size: 190,680 B deflated** (was 174,462; budget 200,000 B, not raised, now with 9,320 B to spare). The plain table is 751,553 B and the sidecar 191,561 B.
  - **Cells** (walk / drive / bike data, 254, 255): Treasure Island 181/639/3,276, 13/3,850/2,537 and 499/1,133/2,464 (from San Francisco and Oakland every drive crosses the Bay Bridge); Tiburon, 21 Main Street 691/562/2,843, 921/2,553/2,926 and 799/895/2,402; the Gate B entry 1,526/226/2,344, 863/2,597/2,940 and 1,365/391/2,340.
  - **Gate walks:** Tiburon, 21 Main Street 41 m (from the public end of Main Street on to the stop), Treasure Island 0 m, Gate B 1 m.
  - **Graph consistency passes** at every terminal and mode; no ferry row; every snap within the limit. Shipped with `ship --field-checks-open`, the same open owner items as before.
  - **Four landmarks added**, all passing on the shipped table: San Francisco → Treasure Island by car and on foot are `off(noRoute)`, and same-shore bike points at Treasure Island and at 21 Main Street read `hi` ≤ 9 min.
  - **The first attempt ran out of memory.** Node's default heap was exhausted at the 18th entry, after about 55 minutes. `npm run travel` now runs Node with a 24 GB heap.
- **Hand checks** (on the `TRAVEL_VERSION` 2 build; walk `hi` has only grown since): Alameda Landing (Bohol dock) → Jack London walks 3,735 m through the tube; Oakland terminal → Jack London 283 m (band 50–650 m); Vallejo → Mare Island walks 4,158 m over the causeway (band 3,550–4,550 m); Alameda → San Francisco and San Rafael → Richmond drives are `off(noRoute)` (toll bridges); the cut-off Oakland component is `off(noRoute)`; a ferry line at the estuary mouth is `off(noNetwork)`. Points 150 m from each gate on its own shore read `hi` 650–1,300 m, never a mirrored table, but above the spec's draft 500 m "same side" bound.
- **Outputs.** `build` writes `sfbay-travel.deflate`, `sfbay-travel.json` (the sidecar: provenance, snaps, gate walks, checks and every validation failure) and `sfbay-travel-table.json` into `service/.data/travel/` (git-ignored), and a complete build copies the sidecar to `service/travel/sfbay-travel.json`. `ship` copies a complete, checked and validated build (or, with `--field-checks-open`, one recorded as above) into `apple/WhenBoat/Resources/Travel/` (WhenBoat on iPhone, iPad and Mac, and Woodstock through `apple/project.yml`), `android/app/src/main/assets/travel/` (both flavors) and `web/public/data/` (the plain table only goes to web), and writes the shipped sidecar to `service/travel/sfbay-travel.json`. `check` runs the CI checks on a folder. `test/unit/travel-files.test.ts` and `notices.test.ts` apply them to the committed copies, `/licenses#travel`, `THIRD_PARTY_NOTICES.md` and `SHARED`, and `web/site/e2e/data.spec.ts` checks whenboat.com serves the three files.
