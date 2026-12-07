# Data pipeline

How timetable and realtime data get from operators into R2 and out through the
API. Code: [`service/src/lib/`](../service/src/lib/) (runtime-neutral, runs in
Workers and Node). Operating it: [operations.md](operations.md).

```
operator GTFS ZIP ──(daily)──► importer ──► R2 regions/{r}/versions/{v}/…  ──► current.json (CAS)
511 GTFS-RT ──(every 3 min, service hours, production token only)──► normalizer ──► regions/{r}/realtime.json
                                                         whenboat-api reads R2 only ──► clients
```

## Static import (`lib/gtfs`, `lib/pipeline/static-import.ts`)

1. **Fetch** each source's `feed.url` (the sources this deployment sees, "Several operators" below) with `If-None-Match`/`If-Modified-Since` from `state/static-fetch.json` and `User-Agent: WhenBoat-ingest/1 (+https://whenboat.com)` (the site host is checked against the clients' in `test/unit/config.test.ts`); body capped at `feed.maxBytes` (5 MB for SF Bay Ferry, ZIP is ~31 KB). 304, or identical SHA-256, ends the run with zero snapshot writes, unless the importer version or the region's source config changed since the last finished run (a fingerprint in `state/static-fetch.json`): then every source is fetched and imported again. State written before the fingerprint existed counts as changed, so the first run after it shipped imports once more; for SF Bay Ferry that import gives the version already published and writes only the state file ("Versions are content-derived").
2. **Unzip** (fflate) only `agency, stops, routes, trips, stop_times, calendar, calendar_dates, feed_info`, plus `frequencies` so step 3 can refuse it; sizes are checked from the central directory before inflating (64 MB per table, 96 MB total). fflate inflates into a buffer of exactly the declared size and never checks CRCs, so an understated size would silently drop rows (e.g. a holiday removal). Every extracted table is therefore checked against the CRC-32 stored in the central directory; a mismatch rejects the import (`zip` issue).
3. **Filter** a source that lists `routeTypes` down to those routes ("Route filter" below), then **parse + validate**, collecting every problem, then reject the whole import if any exist: required files/columns, primary-key duplicates, foreign keys (trip→route/service, stop_time→trip/stop, stop→parent), `H:MM:SS` times (hours may exceed 23), unique stop_sequence, times never going backwards, first/last stop timed, ≥ 2 stops per trip, agency zone = region zone, and at least one service date on or after today. **Frequency-based trips are refused**: a `frequencies.txt` with any row rejects the import (`unsupported`, one issue per row naming the trip), because its trip's `stop_times` are a template repeated every `headway_secs`, and reading them as plain stop times would publish one invented departure in place of the whole period. A `frequencies.txt` with only a header is accepted and changes nothing (it isn't part of the version hash); one missing a required column is rejected, since we couldn't tell which trips are templates.
4. **Expand services** per date from `calendar.txt` (optional) plus `calendar_dates.txt` adds/removes. A source with a standing schedule is carried past its calendar's end ("Standing schedules" below).
5. **Expand times** with the GTFS noon-minus-12 h rule in the region zone (handles `>24:00` and DST).
6. **Map stops** to WhenBoat terminal slugs through the region config (parent station or standalone stop id → slug). Unmapped stops get an auto slug and a warning (the live-feed smoke test fails on such warnings).
7. **Join stay-aboard runs** (importer 3, below): add a two-stop through trip for each ride across a configured junction.
8. **Emit** one `DayFile` per covered date (`service`/`noService`), the terminal catalog (`destinations` = terminals you can board at and later alight at on the same trip, through trips included) and `version.json` (provenance). Each day-file stop keeps its GTFS `stop_sequence` as `stopSequence` (importer 2+), so realtime updates can name a stop by sequence. Through-trip stops have none.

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

`version = <prefix>-<feed_version>-<first 8 hex of SHA-256>` (e.g. `sb-2026-12-04-31757574`) where the hash covers the source tables (after the route filter, for a source that has one), the region's terminal mapping and stay-aboard junctions, the region coverage and the importer version. A snapshot that uses anything importer 4 added (several sources, or a source with an id prefix, route types, restricted pairs, a standing schedule or coverage caps) also hashes those settings and each source's own coverage and carried-forward date, and is stamped importer `4`. A version built from several sources is `<region>-<first 8 hex>`.

**A single source with none of those options is still importer `3`**: the same hash input byte for byte, the same output, the same version id as before a second operator could be configured (`usesOperatorOptions` in `lib/gtfs/import.ts`). That is SF Bay Ferry in production, so shipping the multi-operator code republishes nothing: the real 2026-12-04 feed is `sb-2026-12-04-e226a46c` under both main's importer and this one (checked 2026-12-06 on a saved copy of the ZIP). `test/unit/import.test.ts` pins the ids main gave for seven fixture feeds (`sb-demo-1-1f3f92ce`, `sb-sa-1-60f682a8`, …); never update those to make a change pass. Identical inputs give the identical version, and publishing an existing version is a no-op with **zero writes**. Bump `IMPORTER_VERSION` (`lib/gtfs/import.ts`) whenever the same input would produce different output.

### Publishing (`lib/publish/publish.ts`)

```
regions/{r}/versions/{v}/days/{date}.json   immutable
regions/{r}/versions/{v}/terminals.json      immutable except `retired`, computed vs the version it replaces
regions/{r}/versions/{v}/version.json        written last = completion marker
regions/{r}/current.json                     pointer, compare-and-swap only (+ cleanup claims, seq)
regions/{r}/status/ingest.json               consecutive failures (written only on change, by CAS)
regions/{r}/state/static-fetch.json          HTTP validators + ZIP hash
regions/{r}/realtime.json                    normalized realtime (+ per-feed headers, never served)
state/realtime-511.json                      shared 511 call budget/backoff
```

1. List the version's folder and write whatever objects are missing, `version.json` last (an existing version writes nothing). The listing, not `version.json` alone, decides what exists. Then CAS `current.json` (`If-Match` on its etag, or create-if-absent). R2 binding: `onlyIf`; S3 API: `If-Match`/`If-None-Match` → 412. Every pointer write bumps `seq`, so a CAS against an older read fails even if the pointer has changed back to the same content.
2. A run that loses the CAS re-reads the pointer and re-decides, listing the folder again and recomputing the catalog's `retired` list (step 4) against the pointer it read this time. A run whose newest source `fetchedAt` is older than the current pointer's — or whose date-like `feed_version` is older — is **skipped**, so a delayed or overlapping job can never replace newer data (`--force` overrides). Republishing the version that's already current restores any of its objects that are missing.
3. The pointer keeps `current` + 4 previous versions (5 total). Versions that fall out are deleted; unreferenced version folders older than 24 h (crashed runs) are swept. Cleanup runs after the CAS and is coordinated with every other writer through the pointer, up to the delete itself:
   - It decides on a **fresh read** of the pointer, never on the pointer its own run wrote, and first **claims** the versions it will delete: a CAS adding `{version, claim, since}` entries to `retiring`. Claims run on the **wall clock**: `since`, whether a claim has lapsed and how old an orphan folder is never use a pinned time (`import --now` pins only the import itself).
   - It deletes each claimed version `version.json` first, so the folder reads as incomplete from the first deletion on. It **re-reads the pointer before every delete call** and stops as soon as its claim is gone or the version is referenced. Then it lists the folder again and deletes anything a writer that started before the claim added. Where the store has a conditional delete (memory and directory stores: an object is deleted only while its etag and upload time are the listed ones), an object rewritten since the listing stays. R2's Workers binding has no conditional delete, and whether R2's S3 API honors one is UNVERIFIED, so on R2 the claim and the deadline below are what keep deletes safe.
   - **Deadline.** A run sends no delete once its claim is 30 minutes old (half the lease) by its own clock. It checks right after each pointer re-check, and the store checks before every request it sends: each key over the S3 API, each call of up to 1000 keys over the Workers binding. A run that stops at its deadline releases its claims, since it sends nothing more. A scheduled Worker is stopped after 15 minutes anyway; the deadline matters for an owner's CLI run on a slow link or a laptop that sleeps.
   - Then it releases its claims (CAS). A pointer that keeps changing leaves the work, or the claim, to a later run.
   - A publish of a version under a claim younger than the lease (1 h) **fails** with "is being deleted by a cleanup run … retry once that has finished". The run records a failure and keeps no fetch state, so the next run retries. No publish points the pointer at a claimed version, and `rollback` only targets history, which is never claimed. A publisher that read the pointer before the claim can still write some of that version's objects while it is claimed. Its CAS then fails (the claim bumped `seq`), it re-reads, sees the claim and stops with the error above. The cleanup's second listing removes what it wrote. Anything written after that listing stays in an unreferenced folder that the next publish of the version completes, or the orphan sweep removes after 24 h.
   - A claim older than the lease belongs to a run that died or stalled. A later cleanup takes it over and finishes. A publish of that version withdraws the claim, which stops the old run at its next check, and writes every object again. Because of the deadline, the old run was done sending deletes 30 minutes before that. **Residual risk, only on a store without a conditional delete (R2):** one delete request sent before the old run's deadline that takes effect only after the takeover, so delayed by roughly 30 minutes or more (less any clock difference between the two machines; a laptop that sleeps in the middle of a request is the realistic case), would remove objects of the rewritten version. The API then answers 503 "version … is incomplete", or 404 `not_covered` for a date whose day file went. A scheduled run does **not** repair that while the feed bytes are unchanged: it stops at "not modified" before it publishes. `import --force` repairs it, because republishing the current version lists its folder and writes whatever is missing; so does any run whose bytes changed but whose content-derived version didn't ([operations.md](operations.md) "Repair a damaged version").
   Tests: `test/unit/publish.test.ts` "publishing while another run cleans up" (interleavings held at chosen store calls, including both cases the owner's review reported, a run kept alive past its deadline on a store without conditional deletes, and claims under a pinned `now`) and "stamps cleanup claims with the wall clock…" (static import); `test/unit/stores.test.ts` (atomic compare-and-swap in every local store; deletes that stop when asked).
4. `retired` = terminals in the previous catalog (or its retired list) missing now; `replacedBy` comes from the region's `replacements` map. "Previous" is the version the CAS replaces, so it isn't content-derived: a publish that finds the version's folder complete still reads its `terminals.json` and rewrites it (only that object) when a computation against the pointer it read adds entries. That rewrite is a union and only ever adds: ids live in the catalog are dropped, a live `replacedBy` beats a missing one, and a stored entry is never removed, because the pointer read can be older than the one the stored list was computed against (a stale run that finds the folder already complete, or a `--force` republish after a rollback). That happens when a run lost the CAS (or stopped before it) after writing the folder against an older pointer: three versions published overlapping then end with the same catalogs as published one after another, replacements included (review 2026-12-06, finding 6). Republishing the version that's already current leaves its catalog alone (a rollback may have made it current), except when this same run wrote it on an earlier attempt: then another run made it current meanwhile, and the catalog is recomputed against `history[0]`. **Residual risk:** a run that stops between that late write and its re-read leaves the catalog computed against the older pointer until the version is next published. Tests: `test/unit/publish.test.ts` "the catalog's retired list against the version a publish actually replaces".

### Rollback

`npm run import -- rollback [--to <version>] <target>` points `current` at the previous (or named) history entry and adds the abandoned version to `blocked`, so the next daily import of the same bytes is skipped instead of re-publishing it. A genuinely new feed version publishes normally. `import --force` overrides a block.

## Several operators in one region

Built in the service on 2026-12-06 (`IMPORTER_VERSION` 4) for Golden Gate Ferry, the second source in `sfbay`. **It is off in production and staging**: nothing a deployed Worker or the scheduled import does changes until the owner turns it on (below). That includes SF Bay Ferry's published version id, which stays what main's importer gives ("Versions are content-derived"). Not built yet: the engines' per-operator rules in the apps and on the web board, the travel table for the new terminals, and the items under "Deferred". Tests: `service/test/unit/operators.test.ts` (hand-written inputs; the feed fixture is `fixtures/feeds/golden-gate`) and `golden-gate-feed.test.ts` (the District's real ZIP from a local copy, skipped without one).

Owner decision, 2026-12-06: Golden Gate Ferry is a go. The District is a public agency with public timetables, and its name is used only to say whose times these are. Data comes from the District's own feed (`https://realtime.goldengate.org/gtfsstatic/GTFSTransitData.zip`), never 511. The attribution is "Timetable data from Golden Gate Ferry." No logos. The feed publishes no license (`license: null`).

### Sources a deployment sees

`SourceConfig.enabledIn` lists the `ENVIRONMENT` values (`development`, `staging`, `production`) that see a source. Absent means all of them. Golden Gate has `["development"]`.

- It is applied in one place, `regionFor` in `service/src/regions/index.ts`, which `regionById(id, environment)` and `enabledRegions(list, environment)` call. Nothing downstream ever sees a source that is off: the static import doesn't fetch it, the poller doesn't count it, the manifest and `/health` don't name it, the advisory CLI doesn't accept its slugs.
- Without an environment, only sources enabled everywhere are kept (fail closed).
- **Staging and production also need the owner's sign-off**: `SourceConfig.enabledSignOff[<environment>]` (`{ date, by: "owner", note }`). A deployment named in `enabledIn` without one still doesn't see the source (`sourceEnabled`), and `operators.test.ts` fails. So turning an operator on for riders is never a one-word edit, and an agent never writes a sign-off. Local development needs none.
- The API and the ingest Worker pass their `ENVIRONMENT`. `tools/import.ts` passes `--env` (GitHub Actions runs it with `--env production`) and treats a run without `--env` as local development. `tools/bundle-snapshot.ts` always uses the production view, so the apps bundle only what production serves. `tools/advisory.ts` uses its `--env` (`local` is development).
- A disabled source changes nothing: `sfbay` in production is the same object tree as `sfbay` without the Golden Gate entry, and a publish with it gives byte-identical `realtime.json`, catalog, day files and manifest (`operators.test.ts` "end to end").

**To turn Golden Gate on** (owner, and only after "Before production" below): add `"staging"`, then `"production"`, to `enabledIn` in `service/src/regions/sfbay.ts`, each with its `enabledSignOff` entry saying what was checked, and deploy both Workers. The next scheduled import sees a changed source config and imports again even though no feed changed (`state/static-fetch.json` keeps a fingerprint of the importer version and the source configs). Read "Before production" below first.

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

`schedule.coverage` is the **union**: earliest start to latest end. Before this it was the intersection, and today's Golden Gate feed (ending 2026-12-12) would have cut every SF Bay Ferry pair on 2026-12-13 instead of 2027-03-01 (the research's probe of both real feeds). Day files are written for every date of the union; a date gets an operator's trips only inside that operator's own range, and `DayFile.status` stays region-wide.

`schedule.operators[]` (`id`, `name`, `coverage`, `carriedForwardFrom`, `realtime`) carries the ranges. It is published only with several operators or carried-forward dates; a single-operator snapshot has exactly the shape it had (`operators.test.ts` pins the keys). In a multi-operator version each trip also has `operator`, and each terminal `operators`.

**Readers must not take a date inside the union as covered for every pair.** The service's `/departures` already does it right: a pair's coverage is the intersection of the ranges of the operators serving both terminals, so a lapsed operator's pairs read `notCovered`, never `noService`, while the other operator's pairs keep their answers. The apps and the web board compute boards on the device from day files and `schedule.coverage`, and don't know this rule yet. That is the main reason Golden Gate stays off in production.

An operator whose range has ended doesn't fail the import (only "no service at all on or after today" does), and keeps its terminals in the catalog from its feed's regular trips, with a warning: expired is not retired, and riders keep their saved terminals.

`SourceConfig.coverageCaps` (`{ before, notice, checked }`) ends an operator's range at `before`. It is for a change the operator has announced that the feed doesn't hold yet: riders then read "Timetable expired" from that day instead of times known to be wrong. The owner adds one with the notice's URL and removes it when a corrected feed is out. None is set.

### Standing schedules: when the feed's calendar has lapsed

Golden Gate runs a set schedule, printed on a card and changed a few times a year. Its feed's calendars end on fixed dates (this one on 2026-12-12), and the next feed has been posted only the day before the old one ran out. The owner's decision is that a lapsed feed calendar must not block anything. This is the rule that keeps that honest. **Proposed here and built; the owner to confirm.**

**Rule.** A source with `standingSchedule` keeps publishing after its feed's calendar ends, until a newer feed takes over:

1. **What is carried.** The `calendar.txt` rows still running in the feed's last seven days that also ran on every one of their weekdays through its last 21 days (`STANDING_MIN_RUN_DAYS`), each on the weekdays it lists. A row that ended earlier is a season that is over and is not carried. A row that started inside those three weeks is an event or a special week (the District sells event ferries) and is not carried either: before this rule, a one-week row ending with the calendar was repeated on every carried weekday. The import warns with each carried `service_id` and each last-week row it did not carry. A service that exists only in `calendar_dates.txt` (an event) is never carried, and neither is any `calendar_dates` exception. Trips, times, stops and ids are the feed's, unchanged.
2. **From when.** `carriedForwardFrom` is the day after the feed has nothing left to say: after `feed_info`'s end and after the last `calendar.txt` date, whichever is later. Every earlier date is the feed's own calendar, exceptions included, and nothing in the config changes it. So a `feed_info` that ends before `calendar.txt` does (the plan asks the District to add one) never hides a `calendar_dates` removal the feed still holds.
3. **Until when.** `standingSchedule.through`, a date in the region config, inclusive. It is the last date for which the owner has checked the operator's printed schedule and holiday list. Nothing is carried past it, so carrying forward never runs on by itself: someone has to look at the card and move the date. A coverage cap still ends it earlier.
4. **Holidays.** `standingSchedule.holidays` lists the operator's holidays up to `through`, each `none` (no boats), `weekend` (the Sunday pattern) or `weekday` (the date's own pattern, listed so the check is on record). They apply to carried-forward dates only. On a date the feed covers, the feed decides, and a `none` holiday on which the feed runs trips is an import warning. The list is checked two ways (`lib/holidays.ts`: the US federal holidays, their observed weekdays and the Friday after Thanksgiving). `operators.test.ts` fails when `through` is more than 45 days after `checked`, or when a weekday holiday between `checked` and `through` is not in the list (list it as `weekday` if the operator runs its normal schedule). And the import warns for each carried weekday holiday the list doesn't mention. Neither changes what is published: the owner's list decides.
5. **A newer feed wins.** Its dates are verified again, and only what lies past its end is carried.

**How the data tells the two apart.** Carried-forward dates are never passed off as verified:

- `schedule.operators[].carriedForwardFrom`: the first carried date, or `null`. `[coverage.start, carriedForwardFrom)` is verified against the feed; `[carriedForwardFrom, coverage.end)` is carried forward. The same pair is in the manifest's `operators[]`, in `/health` and in the pointer.
- `DayFile.carriedForward`: the operator ids it applies to on that date (omitted when none). A carried holiday is a covered date with that mark and no trips of the operator, which is different from a date past `through`, which has no mark and is outside the operator's coverage.
- `/departures` marks each such date for the pair, `dates[].carriedForward: true`.
- `version.json` `warnings` names the range, and `/health` turns `degraded` when any operator's range ends within 7 days, which for a standing schedule means `through` needs moving.

What riders are shown for a carried-forward date is not decided: the fields are there, no client reads them yet, and any wording is the engines' (owner question below).

**What it does not protect against.** A change the operator makes without a new feed and before `through`: a schedule change, or a reduced holiday schedule "posted closer to the holiday" (the card's own footnote reads "Holiday schedule subject to change"). Mitigations, all by hand: keep `through` short, add a coverage cap when a notice appears, post an owner advisory.

**Golden Gate's values** (`service/src/regions/sfbay.ts`):

- `through: "2027-01-10"`. The research for the plan read a District notice (posted 2026-12-01) of a schedule change on Monday 2027-01-11 that moves two departures **earlier** (the 5:35 pm San Francisco → Tiburon → Larkspur boat to 5:25, and the last Angel Island → San Francisco boat from 4:55 to 4:45). Carrying the old pattern past that day would show a boat ten minutes after it leaves. The notice was not re-read for this change (UNVERIFIED here).
- Holidays, from the printed card's "NO SERVICE" list: Christmas Day, Friday 2026-12-25, and New Year's Day, Friday 2027-01-01, both `none`. The card lists no other holiday in the range, so Christmas Eve and New Year's Eve run the Monday to Friday schedule, as the District's holiday page also says.
- With the 2026-12-06 feed that gives: verified 2026-09-13 to 2026-12-12, carried forward 2026-12-13 to 2027-01-10 (60 trips Monday to Friday, 29 at weekends, none on the two holidays), expired from 2027-01-11.

### Terminals

- Golden Gate's parents map to `larkspur`, `sausalito`, `tiburon` and `angel-island`, with curated names; the feed's stop names ("Tiburon-No Service to Angel Island") never reach the catalog.
- **The Ferry Building is one terminal.** Golden Gate's parent `SFFT` maps to the existing `sf-ferry-building`, with SF Bay Ferry's `7201`. Its `operators` is `["sfbayferry", "goldengateferry"]`, `operator` stays the first, `url` stays the first operator's page (SF Bay Ferry's, the link existing clients already show; a per-operator link would be a new additive field, not built), and `upstream.stopIds` holds both operators' gates (`72011`–`72013`, and `gg:43008` Gate B, `gg:43000` Gate C). Each day-file stop keeps its own `stopId`, so a gate label later needs no new data.
- **Restricted pairs.** `SourceConfig.restrictedPairs` lists rides the GTFS allows but the operator doesn't sell. The feed's pickup and drop-off flags are all 0, and the restriction is only in two stop names. A restricted pair is left out of the catalog's `destinations`, and `/departures` drops that operator's trips for it (the same trips still serve the pairs that are sold). Day files are not changed, so a client must offer only listed destinations. Golden Gate's: Tiburon ↔ Angel Island (the operator's stop names), and Angel Island → Sausalito, Sausalito → Tiburon and Tiburon → Larkspur (the card prints no table for any ride between two Marin terminals; UNVERIFIED whether they are sold, restricted until the owner confirms).
- **Multi-stop trips.** The "TRIA" trips are single GTFS trips and are imported as they are: loops that call at San Francisco twice (10:55 → Angel Island 11:25/11:35 → Tiburon 11:45/11:50 → 12:20), the 17:35 boat to Larkspur by way of Tiburon (arriving 18:50, after the 18:00 boat's 18:35), and the 19:15 to Tiburon by way of Sausalito. Dwell is kept as different arrival and departure times, including at three first stops. Golden Gate has no stay-aboard junction and none is inferred from its blocks.

### Checked against the printed card

`golden-gate-feed.test.ts` compares the 2026-12-06 feed (sha256 `3bf02b79…`) with the District's printed card (`2026_ferry_card_final.pdf`, "Effective April 13, 2026", read 2026-12-06): every row of all sixteen tables, Monday to Friday and Saturday/Sunday/Holiday, both directions, for Larkspur, Sausalito, Tiburon and Angel Island. **All 106 rows match, departure and arrival** (68 Monday to Friday, 38 at weekends). That includes the multi-stop rides the card prints inside the ordinary tables, such as the starred 5:35 pm to Larkspur ("Crossing is 1 hour 15 minutes (via Tiburon)").

Mismatches and oddities found:

- **The card's holiday list has two dates that can't be right.** "Labor Day Mon., Sept. 1": 2026-09-01 is a Tuesday, and Labor Day 2026 is September 7 (September 1 was Labor Day in 2025). "Presidents' Day Mon., Feb. 22, 2027": Presidents' Day 2027 is February 15, which is also what the District's holiday page says. Neither date is inside the carried-forward range, and neither is in the config. Check the District's holiday page, not the card, before moving `through` past February.
- The feed agrees with the card on Thanksgiving (no service) and the Friday after (the weekend table).
- The card gives no gate per sailing. The feed puts the 17:35 Larkspur boat at Gate B and the District's web table under "Gate C" (from the research; UNVERIFIED which is right). No gate is shown to riders today.
- The card is dated April 13, 2026 and the feed's period starts September 13, 2026; the times are the same.

### Once a day

The static import runs once a day, at 10:17 UTC (02:17 PST), after the last boat: `.github/workflows/ingest.yml`, `STATIC_CRON` in `src/ingest/run.ts` and `wrangler.ingest.jsonc` are what they were before Golden Gate. A second run at 22:17 UTC (14:17 PST) was tried on this branch and removed. A feed whose coverage starts tomorrow, imported in the afternoon, moves that operator's coverage start to tomorrow, so the rest of today's sailings read "Timetable expired". That applies to SF Bay Ferry too (its coverage comes from `feed_info`'s start), and with carry-forward built a lapsed Golden Gate calendar no longer needs a same-day pickup. Add the afternoon run only once the per-date merge below exists. `operators.test.ts` pins the single cron in all three places.

### Before production (owner)

These gate `enabledSignOff` for staging and production. Each must be built, or accepted by the owner in the sign-off's note.

1. **Clients first.** Old clients read `schedule.coverage` as every pair's coverage. With Golden Gate on, that is the union (2026-09-13 to 2027-03-01 with the feeds of 2026-12-06). So:
   - from Golden Gate's last date (2027-01-11 today) the apps and the web board, which compute on the device from day files, would show "No boats" on its pairs instead of "Timetable expired" (invariant 4);
   - they can't show the carried-forward mark, so 2026-12-13 to 2027-01-10 would read as verified;
   - they credit only SF Bay Ferry in the footnote, and they take realtime status and alerts from `/realtime` and `/alerts` for the whole region (the service's own `/departures` is scoped, "Realtime per pair" below).

   Builds already on TestFlight can't be changed. Either clients read `schedule.operators[]` first (and the old builds are gone or accepted), or the separate `/v2` path that old builds never read is built. It is **not built**.

2. **A new feed that starts tomorrow.** The District overwrites its ZIP in place, and has posted a feed the day before its period starts. Importing such a feed moves Golden Gate's coverage start to tomorrow, and the rest of today's Golden Gate boats read "Timetable expired" until midnight. The 02:17 PST run does this only after the last boat; a manual daytime import or a second cron would do it before the evening commute. The fix is to keep the previous good copy and take each date from the newest copy that covers it (or, at the least, to keep the current version while it still covers today and the new feed doesn't). **Not built.**
3. **One source failing fails the run.** A Golden Gate outage or a bad ZIP rejects the whole import, so SF Bay Ferry's updates wait too (the published version stays as it is). Keeping each source's last good copy in R2 fixes this. **Not built.**
4. **`/health` with a standing schedule.** It turns `degraded` whenever any operator's range ends within 7 days or has ended, so with Golden Gate on it stays `degraded` from a week before `through` until someone moves it, whatever SF Bay Ferry's state. Decide whether the alerting should tell the two apart before an alert is wired to it. **Not built.**
5. **The union for every other reader.** `GET /days/{date}` and the bundled snapshot answer for any date inside the union. A reader that doesn't apply the pair rule ("Coverage" above) has the problem in item 1.

Client-visible changes for SF Bay Ferry once Golden Gate is on, all additive: `operators` on terminals, `operator` on trips, `schedule.operators[]`, extra `destinations` and `gg:` stop ids at the Ferry Building, and the multi-operator version id (`sfbay-<sha8>`). Its trips, ids, times and every terminal `url` are unchanged (compared on all 119 dates of the real feed, 2026-12-06).

### Realtime per pair

`/departures` gives a pair served only by operators without realtime (`schedule.operators[].realtime: false`, Golden Gate) realtime status `none`, no estimates and no operator alerts: the region's realtime document is not read for it at all. A Golden Gate board never says `fresh` because SF Bay Ferry's feed is, and never shows an SF Bay Ferry alert that names the Ferry Building or names nothing. Only a version that lists operators can tell, so a single-operator board is byte for byte what it was. `/realtime` and `/alerts` are still region-wide (item 1 above).

### Deferred

- The `/v2` path, the two-copy per-date merge and last-good copies (above).
- `operator` on realtime alerts and on `/alerts`, for the day two operators in a region both have realtime: until then every operator alert is SF Bay Ferry's, and "Realtime per pair" keeps them off Golden Gate boards. A pair both operators serve (there is none today) would still show every alert.
- A per-operator terminal link (the Ferry Building's `url` is SF Bay Ferry's page).
- Unmapped stops as errors for a source enabled in staging or production (they are warnings; the real-feed test fails on one).
- A per-source license note in the bundle sidecar (`LICENSE_NOTE` still describes SF Bay Ferry only; bundles use the production view, so it is right today).
- The feed-swap checks in `npm run test:feed` (it still downloads SF Bay Ferry only).
- Client fixtures for any of this in `fixtures/build.mjs`, and everything outside `service/`.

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

- **Free plan (default, shipped):** the static import runs in GitHub Actions (`.github/workflows/ingest.yml`, 10:17 UTC) using `tools/import.ts --s3`, the same library, publishing over R2's S3 API with a bucket-scoped token. The ingest Worker keeps `STATIC_IMPORT_IN_WORKER = "false"` and only polls realtime (~4 ms CPU worst case — fits, but verify CPU time in Workers Logs on staging once a 511 token exists; cold isolates are slower).
- **Paid plan:** set `STATIC_IMPORT_IN_WORKER = "true"` for the env in `wrangler.ingest.jsonc` and disable `ingest.yml`. Nothing else changes.

## Realtime (`lib/realtime`)

Disabled unless the ingest Worker has **its environment's** 511 token; without it the 3-minute cron returns before touching R2 or the network.

| Environment (`ENVIRONMENT`) | Polls with | Default |
|---|---|---|
| `production` | `API_KEY_511` | off until the secret is set |
| `staging`, `development` (local) | `API_KEY_511_NONPROD`, a **separate** 511 token | off; `API_KEY_511` is ignored here |

`REALTIME_MAX_CALLS_PER_HOUR = "0"` also turns polling off (an explicit 0 is honored; only an unset or unparsable value falls back to 40).

511's terms restrict redistribution without written MTC authorization, so this stays off in production until that is resolved (release blocker, see operations.md).

Per poll, during the region's service hours (SF Bay: 05:00–00:30 local):

1. Read `state/realtime-511.json`; stop if backing off or the sliding-hour budget can't cover the calls; **reserve** the calls with a CAS write before calling (overlapping invocations can't overspend). Its `lastHeader` is the **ledger**: the newest header timestamp accepted per feed.
2. Fetch `…/transit/tripupdates?agency=<id>` then `…/servicealerts?agency=<id>` (protobuf, 2 MB cap, 10 s timeout). On failure: stop, back off exponentially (180 s × 2ⁿ, cap 1 h, equal jitter) with `Retry-After` as a floor. A backoff already recorded is never shortened, and a success clears only a backoff that ended before the poll reserved its calls (step 6). Retries happen on later ticks and count against the same budget. The token is scrubbed from every error string.
3. Decode with the hand-rolled protobuf reader; reject a feed whose header timestamp is missing, more than 60 s in the future (this also catches milliseconds sent as seconds) or went backwards; treat an equal timestamp as a duplicate (no write). A rejected feed never becomes the baseline for the next comparison, and a future baseline stored by an older build is discarded on the next poll, so one bad header can't freeze realtime. Rejections don't back off but are recorded in the budget file's `lastError` and logged.
4. Join each TripUpdate on (start_date, trip_id) against the current version's day files; no start_date is accepted only if exactly one of yesterday/today runs the trip. Unknown, ambiguous, ADDED/UNSCHEDULED/DUPLICATED trips change nothing. Each StopTimeUpdate lands on one visit: by `stop_sequence` when the day file has `stopSequence` and it agrees with `stop_id`, otherwise by `stop_id` (platform, parent station or standalone ids → terminal) searching forward from the previous match, so a trip that calls at a terminal twice gets each update on the right call. Delays propagate downstream. Older per-trip observations never overwrite newer ones (late-arriving updates); a per-trip timestamp from the future falls back to the header's, and stored observations from the future are dropped before merging.
   **Through trips** (stay-aboard, above) get their entries from A's and B's final entries in the same document, after late updates are merged. Upstream updates never name a through trip.
   - It's `cancelled` (with no stops) when A or B is cancelled.
   - Otherwise its stops are A's entry for the boarding visit (an estimate or a skip), then B's entry for the alighting visit. So it skips when A skips the boarding stop or B skips the alighting stop, and its departure estimate is A's at the boarding stop.
   - `observedAt` is A's when it takes anything from A, else B's. A board's `predictionObservedAt` is then the age of A's estimate.
   - There's no entry when it would carry nothing: neither cancelled nor any stop entry.
   - In an outage it's kept like any trip, until its own last scheduled call. Its cancellation can outlive A's: SF → Oakland still calls at Oakland after A has reached Main Street.

   Pinned by `service/fixtures/stay-aboard/cases.json` `realtime`, with inputs in `fixtures/realtime/stay-aboard-*.json`.
5. **Outage.** When a poll fails and the last observation is more than 600 s old, publish `status: unavailable`. Predictions are dropped (they've expired). Explicit changes are kept: a trip `cancelled`, and each `skipped` stop (with its prediction cleared), stay with their own `observedAt` for their **dated sailing** (service date + trip id) until that sailing's last scheduled call has passed (delays never extend it) or the next accepted trip-updates feed replaces the trip list. A missing update is not a reinstatement, so the 17:25 cancelled at 16:53 stays cancelled when 511 fails at 17:05. Pruning happens on polls, not on a timer: every failed poll re-checks the kept changes against the current version's day files for their service dates, and a trip they no longer contain is dropped, because no board can show it. No poll runs during backoff or outside service hours (00:30–05:00 local), so `realtime.json` can still hold a change for a sailing that has already left until the next poll prunes or replaces it. That's harmless: the change only describes a departure in the past. Other trips and dates are never touched. Tests: `test/unit/realtime.test.ts` ("keeps explicit cancellations…") and `test/unit/api.test.ts` ("realtime outage", through `/departures`).
6. **Commit**, so that an older or overlapping poll never undoes a newer one. An invocation can still be running when the next tick starts (a slow 511 call, a manual dispatch), and the two can finish in either order.
   - First record the poll's outcome in the budget file by CAS: success, or failure and backoff, and the ledger's newest header per feed. If another poll wrote it meanwhile, re-read and record again. A poll never reserves while backing off, so a backoff that ends after this poll reserved was recorded meanwhile by an overlapping poll that failed (a 429's `Retry-After`, say). A success keeps it, with its failure count and `lastError`, and a failure only ever extends it (review 2026-12-06, finding 5: a 16:50 poll that succeeded after a 16:53 poll got a 15-minute 429 used to clear it, and the 16:56 tick called 511 twice). The ledger only drives step 3's regression and duplicate checks; it never holds a feed back. A poll that recorded a feed there may have been stopped before it wrote `realtime.json`.
   - `realtime.json` keeps, per feed (`SB:tripupdates`, `SB:servicealerts`), the header timestamp of the newest feed it reflects: `feedHeaders`, written in the same object as the entries it describes and left out of every API response. Each fetched feed is compared with its own entry: newer is published, the same changes nothing, older is **superseded** (an overlapping poll published a newer one). Superseded is logged, but it isn't an upstream error and doesn't back off. A per-operator entry is exact with several operators too, where the document's `observedAt` is only the oldest operator's. A document written before `feedHeaders` existed falls back to its `observedAt` for trip updates (exact with one operator, which is all sfbay has).
   - Write `realtime.json` only if anything but `fetchedAt` changed, and only by CAS against the etag read. On a conflict, re-read it and evaluate again: merge onto the newer document, or leave it alone. `observedAt` never moves backward, and a newer poll's cancellations are never dropped. The stores the tests use (memory, directory) check a CAS and write in one step like R2, so racing writes can't both win.
   - A poll that started before the one that wrote the document judges "from the future" by that poll's clock (the later of its own clock and the document's `fetchedAt`), and so does ledger healing (the latest reserved call). A genuine newer observation is never discarded as a bogus future one.
   - A trip-updates feed that repeats the ledger's header (a duplicate) is normalized again when the document doesn't reflect it yet, which happens only when the poll that recorded it stopped before writing.
   Tests: `test/unit/realtime.test.ts` "overlapping polls" (held 511 calls and held store calls: the owner's review case, a 16:50 poll finishing after a 16:53 cancellation; an older poll succeeding or failing after a newer poll's 429; two writes released together; a newer poll stopped after recording its feed; two operators after a budget reset). `test/unit/api.test.ts` checks that `feedHeaders` is never served.

R2 cost per poll: ~7 Class B reads, 2–3 Class A writes. A failed poll during an outage reads one day file per service date with a kept cancellation or skip (usually 0–1). A lost compare-and-swap costs one more read and one more write.

### Budget arithmetic

511's default quota is **60 requests / 3600 s per token**. One operator × 2 feeds × 20 polls/hour (every 3 min) = **40 calls/hour**, enforced as a hard cap (`REALTIME_MAX_CALLS_PER_HOUR`, never above 60) that includes retries, leaving 20/hour of headroom for manual checks and the static `datafeeds` endpoint if ever used.

The cap is tracked in `state/realtime-511.json` **inside each environment's own bucket**, but the quota belongs to the **token**. Two environments polling with one token would each believe they are under budget while together spending 2 × 40 = **80 calls/hour against a 60/hour quota** — 429s, backoff and production realtime outages. Hence one token per environment, enforced in code (`src/ingest/run.ts`):

| Setup | Calls/hour on the production token | Fits 60? |
|---|---|---|
| Default: production polls, staging has no `API_KEY_511_NONPROD` | 40 (production) + 0 (staging) = **40** | yes, 20 spare |
| Staging given its own token in `API_KEY_511_NONPROD` | 40 (production); staging spends 40 of **its own** 60 | yes |
| Production's token copied into staging's `API_KEY_511_NONPROD` (don't) | 40 + 40 = **80** | **no** |
| Local `npm run dev:ingest` with your own token | 0 on production's | yes |

If staging and production ever must share one token, split the cap so the sum stays ≤ 60 with headroom (e.g. production `30`, staging `10` via `REALTIME_MAX_CALLS_PER_HOUR`); with 30/hour the 20 ticks an hour can't all fetch both feeds, so the budget code fetches trip updates first and skips alerts (or the whole tick) when the sliding hour is spent.

Adding operators on the same token scales linearly: N operators × 2 feeds × 60/interval-minutes. Two operators at 3 min = 80/hour (over quota) → poll every 6 min (40/hour), drop alerts to every other poll, ask 511 for a higher quota, or use a regional feed that covers several operators in one call (UNVERIFIED for 511). The budget code always polls trip updates first and skips what doesn't fit.

## Fixtures and tests

- `service/fixtures/feeds/*`: synthetic GTFS (plain `.txt`, zipped in tests): `demo`, `calendar-dates-only`, `holiday-removal`, `after-midnight`, `dst`, `stations`, `malformed`, `stay-aboard` (blocks and junctions; it uses the real route ids 11114/19417, so the real sfbay junction list applies), `golden-gate` (shaped like Golden Gate Ferry's feed: bus and ferry in one ZIP, no `feed_info`, an `agency_name` that says synthetic, padded coordinates, "No Service to" stop names, multi-stop trips with dwell, an event after the calendars end, GTFS+ extra files; only the parent station ids are the real ones, and every time is off the operator's five-minute grid). Publisher names (or, without `feed_info`, an `agency_name`) say "synthetic", which forces `synthetic: true`; a synthetic schedule never carries a real operator's name or URL.
- `service/fixtures/realtime/*.json`: GTFS-RT scenarios encoded to protobuf at test time (`test/shared/gtfsrt-encode.ts`), including future and millisecond header timestamps, a future per-trip timestamp, a `stop_sequence`-only SKIPPED update, and the stay-aboard fan-out inputs (`stay-aboard-cancelled`, `stay-aboard-estimates`).
- `service/fixtures/stay-aboard/cases.json` (from `build.mjs`): the junction config, the expected day-file trips and destinations for `feeds/stay-aboard`, and the expected realtime trips for the fan-out inputs, including two outage polls.
- The real feed ZIP is never committed; `npm run test:feed` downloads it and writes provenance to `service/.data/feed-smoke/provenance.json` (untracked). The one exception for derived data is the bundled timetable snapshot (owner decision: the apps ship a real precached timetable): `npm run bundle` builds `sfbay-snapshot.deflate` + `.json` from the live feed into the four app folders listed in `service/AGENTS.md`, and those files are committed. The board serves `web/public/data/` and the marketing site (whenboat.com) copies the same two files for its live clock. Attribution is required, and the feed license is still UNVERIFIED (see `THIRD_PARTY_NOTICES.md`; `test/unit/notices.test.ts` fails if a destination or website is missing there).

## Travel-time table (`npm run travel`)

The precompute in [domain/travel-time.md](domain/travel-time.md) "Precompute pipeline" is built, has run for all 11 terminals, and the table **shipped on 2026-12-06 as a beta** (`npm run travel -- ship --owner-pending`, below): version `tt-261205-b30d9b2a` in `apple/WhenBoat/Resources/Travel/`, `android/app/src/main/assets/travel/` and `web/public/data/`, which whenboat.com serves at `/data/` through `SHARED` in `web/astro.site.config.mjs`. The location UI that reads it is built in the apps and on the web board (build order step 7). The table is built by hand on a local macOS arm64 machine, never in CI, a Worker or an agent's network. `tools/lib/travel-gh.ts` refuses any GraphHopper that isn't on localhost.

- **Files.** `service/travel/` holds `graphhopper.yml`, `foot_lo.json`, `car_lo.json`, `no_ferry.json`, `no_private_foot.json`, `no_private_car.json`, `ground-truth.json` (empty until the owner times trips), `landmarks.json` (drafts: four unplaced, two placeholder ranges marked `ownerToSet`) and `sfbay-travel.json`, the shipped build's sidecar (committed provenance, "publish the method"). `service/src/lib/travel/` holds the pure code: constants, integer grid helpers, the `/spt` CSV reader, the aggregation, the format and the lookup helpers. `service/tools/travel-table.ts` and `tools/lib/travel-*.ts` hold the CLI, the localhost client, the build, the validation and the file and CI checks. Access points, San Francisco's boarding platforms (`board`) and toll-bridge boxes are `access` and `bridges` in `service/src/regions/sfbay.ts`.
- **Custom models.** GraphHopper 11.1 refuses a custom model file named like a built-in ("Custom model file name 'foot.json' is already used for built-in profiles"). So the realistic profiles are the built-in `foot.json` and `car.json` plus `no_private_*.json` and `no_ferry.json`. The jar's sha1 pins the built-ins, and the version hash covers it.
- **Graph.** Built in `service/.data/routing/graph-travel/` on 2026-12-06 from `norcal-latest.osm.pbf` (md5 `58117c9c…`, matching Geofabrik's `.md5`; PBF data date 2026-12-05T21:22:02Z). Import plus CH for the four profiles took 5 min 40 s. `car` has turn costs, so its edge-based CH alone took 302 s. Resident memory was 5.4 GB under `-Xmx16g`; `-Xmx8g` was not tried with four profiles. The jar sha1 is `6e6c173c2b46cb0a3c1df124b2144d557931597e`, pinned in `tools/lib/travel-build.ts` (UNVERIFIED against Maven Central).
- **`/spt`, as observed.** All requested columns exist, including `node_id`, `prev_node_id`, `edge_id`, `prev_edge_id` and `road_environment`. `time` is in ms and `distance` in metres. The root row has `null` prev coordinates. SPTResource traverses edge-based when the profile has turn costs (`car`). Every label arrived after its parent in all four smoke trees. The toll-bridge tracer depends on that order and fails the build if a label ever arrives early.
- **Choices beyond the spec's text.** Each one is listed for the owner.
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
    - **Lattice in sampled cells too.** Cells with a tree sample also get a lattice of `/route` requests: 25 m for walk (25 per cell) and 125 m for drive (16 per cell, UNVERIFIED tuning). `/spt` gives only tree edges, as straight chords between junctions, so curving streets and edges no tree uses were otherwise unseen. Cells the trees missed keep the spec's 25 m lattice.
    - **Cut-off network is 254.** A lattice point that snaps (≤ 40 m) but gets "Connection between locations not found" marks its snapped spot unreachable, and that cell (with the margin) becomes 254. GraphHopper keeps cut-off components of 200 edges or more. One sits in Oakland at about 37.830–37.839, −122.245–−122.232 (about 530 `foot` and 635 `car` nodes, isolated for all four profiles). Every drive validation miss in the first run, and one walk miss, snapped into it.
  - Added after an independent check of the `TRAVEL_VERSION` 2 build (`TRAVEL_VERSION` 3):
    - **Gate walks (the walk to where riders board).** That build was optimistic in San Francisco. Its walk routed to the gate entrances (`gatee`, `gatef`, `gateg`), because the platform stops (72011, 72013, 72012) sit on gangways OSM tags private, which `foot` never uses. So `hi` left out the 64–69 m from each entrance to its boat. Each gate now has a measured walk from where its `foot` tree starts to where riders board: the platform (`board` in the region config), or the stop itself. It is the larger of the straight line and the `foot_lo` route (private ways allowed) plus both snap offsets, rounded up, and it is added to that gate's `hi` only, never to `lo` or the reach. Checking every terminal for the same gap found one more: the Bohol Circle dock's `foot` snap is 22 m from the stop, but the path from there to the dock runs about 130 m. Built values: San Francisco 65, 69 and 69 m (gates E, F and G to platforms 72011, 72013 and 72012); Bohol Circle 131 m; Jack London 26 m; Mare Island 3 m; Richmond 2 m; the other five 1 m. The sidecar lists each as `checks.gateWalks`; CI fails a build without one per gate.
    - **The walk lattice fill asks for `road_environment`** like the drive fill, so the ferry check covers every fill route, not only the trees. It found none.
    - **The table's own `attribution`** carries the operator's credit after OpenStreetMap's, `© OpenStreetMap contributors; Terminal locations: San Francisco Bay Ferry`: one string, because every reader decodes it as one. The sidecar lists the same credits, and CI checks they agree.
- **Beta ship mode (owner to confirm).** The owner wanted a v1 beta with location before the ground truth exists. `npm run travel -- ship --owner-pending` ships a build whose validation fails **only** on the owner's own checks: ground truth incomplete, landmarks unplaced, or placeholder ranges (`ownerToSet`, evaluated and listed as `unset`). Everything automated must pass: format, size, checksums, ferry, snaps, a gate walk per gate, and graph consistency at every terminal and mode. No timed trip may fail without the owner's exception, and no placed landmark with a set range may fail. `ship` first re-runs the landmark and ground-truth lookups against the committed files, then records what is open as `ownerPending` in the sidecar and in `service/travel/sfbay-travel.json`; `validation.passed` stays `false`. CI (`checkTravelDir`, `travel-files.test.ts`) accepts exactly that record and fails anything else: a failed validation without the record, a record that no longer matches, a record beside a passed validation, any automated failure, or (re-run on the committed copies) any landmark or timed-trip failure or an open item the record doesn't name. `validate` drops the record. Tried on a damaged copy before shipping: refused for a failed or missing graph-consistency check, a ferry row, a bad snap, missing gate walks, a partial build, no validation, a corrupt `.deflate`, the attribution, a checksum, and (without `--owner-pending`) the open owner items; the shipped files stayed byte-identical.
- **Shipped build** (all 11 terminals, 2026-12-06, version `tt-261205-b30d9b2a`, 26 min at `--concurrency 12` on a busy machine, against the server running from `graph-travel`):
  - 48 `/spt` trees (13 gates × 2 walk profiles + 11 drive points × 2), no ferry row in any tree, fill route or gate walk, every snap ≤ 21.6 m;
  - 8.71 M localhost `/route` calls and 52,826 `/nearest`;
  - walk cells: 22,598 data, 2,132 `254`, 20,326 `255`; drive cells: 22,297 data, 22,620 `254` (paths over a toll bridge, foot-only and private land, cut-off network), 25,483 `255`;
  - **96,754 B deflated** for all 11 terminals (budget 200,000 B); the plain table is 313,147 B and the sidecar 85,323 (with the `ownerPending` record) B;
  - **graph consistency passes everywhere:** `hi` (against the route plus the gate walk), `lo` and reach 100% for all 22 terminal–mode checks (94–652 points compared per check after the spec's drops and lookups that give no estimate);
  - against the `TRAVEL_VERSION` 2 build (`tt-261205-40720944`), only walk `hi` moved, and only up: every San Francisco walk data cell rose 1–2 units (mean 1.35, about 68 m), every Bohol Circle cell 2–3 (mean 2.63), 1,559 of 2,988 Jack London cells 1, and 24–88 cells at each other terminal 1. Every `lo`, every code (254/255) and the whole drive layer are unchanged.
- **Earlier runs.** Before the four `TRAVEL_VERSION` 2 additions (the same graph), walk failed graph consistency at 10 of 11 terminals (40 `hi`, 23 `lo` and 12 reach misses; worst `alameda-seaplane` `hi` 97.53%), and drive failed at `harbor-bay` (98.45%) and `richmond` (99.40%). The misses were snaps into the neighbouring cell, curving or non-tree edges, and the cut-off Oakland component. The additions raised walk `hi` by 2.1 units (107 m) on average over cells that were data in both runs, lowered `lo` by 1.6 units, and turned 54 walk and 127 drive cells from data into 254.
- **Open for the owner (why it ships as a beta).** Ground truth is empty (it needs 30 walks and 10 drives, half at peak). Four landmarks are unplaced. Two placed landmarks have placeholder ranges that can't hold as the spec wrote them: "Bohol → Jack London" gives 3,400–4,050 m (the local `foot` route is 3,735 m through the Posey Tube, so 2,500–3,500 m can't hold), and "Mare Island → Vallejo" gives reach 2 min (the causeway drive is 5.6 min free flow, and `floor(0.7 × 5.6) − 1 = 2`, so the spec's 3–10 min can't hold with its own constants). Treasure Island gives `off(noRoute)` as expected. The release checklist lists what's left.
- **Hand checks** (on the `TRAVEL_VERSION` 2 build; walk `hi` has only grown since): Alameda Landing (Bohol dock) → Jack London walks 3,735 m through the tube; Oakland terminal → Jack London 283 m (band 50–650 m); Vallejo → Mare Island walks 4,158 m over the causeway (band 3,550–4,550 m); Alameda → San Francisco and San Rafael → Richmond drives are `off(noRoute)` (toll bridges); the cut-off Oakland component is `off(noRoute)`; a ferry line at the estuary mouth is `off(noNetwork)`. Points 150 m from each gate on its own shore read `hi` 650–1,300 m, never a mirrored table, but above the spec's draft 500 m "same side" bound.
- **Outputs.** `build` writes `sfbay-travel.deflate`, `sfbay-travel.json` (the sidecar: provenance, snaps, gate walks, checks and every validation failure) and `sfbay-travel-table.json` into `service/.data/travel/` (git-ignored), and a complete build copies the sidecar to `service/travel/sfbay-travel.json`. `ship` copies a complete, checked and validated build (or, with `--owner-pending`, one recorded as above) into `apple/WhenBoat/Resources/Travel/` (WhenBoat on iPhone, iPad and Mac, and Woodstock through `apple/project.yml`), `android/app/src/main/assets/travel/` (both flavors) and `web/public/data/` (the plain table only goes to web), and writes the shipped sidecar to `service/travel/sfbay-travel.json`. `check` runs the CI checks on a folder. `test/unit/travel-files.test.ts` and `notices.test.ts` apply them to the committed copies, `/licenses#travel`, `THIRD_PARTY_NOTICES.md` and `SHARED`, and `web/site/e2e/data.spec.ts` checks whenboat.com serves the three files.
