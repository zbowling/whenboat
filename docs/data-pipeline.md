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

1. **Fetch** each source's `feed.url` with `If-None-Match`/`If-Modified-Since` from `state/static-fetch.json` and `User-Agent: WhenBoat-ingest/1 (+https://whenboat.com)` (the site host is checked against the clients' in `test/unit/config.test.ts`); body capped at `feed.maxBytes` (5 MB for SF Bay Ferry, ZIP is ~31 KB). 304, or identical SHA-256, ends the run with zero snapshot writes.
2. **Unzip** (fflate) only `agency, stops, routes, trips, stop_times, calendar, calendar_dates, feed_info`, plus `frequencies` so step 3 can refuse it; sizes are checked from the central directory before inflating (64 MB per table, 96 MB total). fflate inflates into a buffer of exactly the declared size and never checks CRCs, so an understated size would silently drop rows (e.g. a holiday removal). Every extracted table is therefore checked against the CRC-32 stored in the central directory; a mismatch rejects the import (`zip` issue).
3. **Parse + validate**, collecting every problem, then reject the whole import if any exist: required files/columns, primary-key duplicates, foreign keys (trip→route/service, stop_time→trip/stop, stop→parent), `H:MM:SS` times (hours may exceed 23), unique stop_sequence, times never going backwards, first/last stop timed, ≥ 2 stops per trip, agency zone = region zone, and at least one service date on or after today. **Frequency-based trips are refused**: a `frequencies.txt` with any row rejects the import (`unsupported`, one issue per row naming the trip), because its trip's `stop_times` are a template repeated every `headway_secs`, and reading them as plain stop times would publish one invented departure in place of the whole period. A `frequencies.txt` with only a header is accepted and changes nothing (it isn't part of the version hash); one missing a required column is rejected, since we couldn't tell which trips are templates.
4. **Expand services** per date from `calendar.txt` (optional) plus `calendar_dates.txt` adds/removes.
5. **Expand times** with the GTFS noon-minus-12 h rule in the region zone (handles `>24:00` and DST).
6. **Map stops** to WhenBoat terminal slugs through the region config (parent station or standalone stop id → slug). Unmapped stops get an auto slug and a warning (the live-feed smoke test fails on such warnings).
7. **Join stay-aboard runs** (importer 3, below): add a two-stop through trip for each ride across a configured junction.
8. **Emit** one `DayFile` per covered date (`service`/`noService`), the terminal catalog (`destinations` = terminals you can board at and later alight at on the same trip, through trips included) and `version.json` (provenance). Each day-file stop keeps its GTFS `stop_sequence` as `stopSequence` (importer 2+), so realtime updates can name a stop by sequence. Through-trip stops have none.

Coverage is `feed_info` start..end (else the calendar span), intersected across sources, capped at 400 days (longer feeds are windowed from a month before "now").
Upstream `tripId`/`stopId`/`routeId` are kept verbatim (prefixed `source:` once a region has several operators), so a bad sailing traces to version → service date → trip, and `version.json` maps the version to feed URL, `feed_version`, ZIP SHA-256, publisher and `fetchedAt`.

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

`version = <prefix>-<feed_version>-<first 8 hex of SHA-256>` (e.g. `sb-2026-12-04-31757574`) where the hash covers the normalized source tables, the region's terminal mapping, coverage and `IMPORTER_VERSION`. Identical inputs give the identical version, and publishing an existing version is a no-op with **zero writes**. Bump `IMPORTER_VERSION` (`lib/gtfs/import.ts`) whenever the same input would produce different output.

### Publishing (`lib/publish/publish.ts`)

```
regions/{r}/versions/{v}/days/{date}.json   immutable
regions/{r}/versions/{v}/terminals.json      immutable (retired list computed vs the version it replaced)
regions/{r}/versions/{v}/version.json        written last = completion marker
regions/{r}/current.json                     pointer, compare-and-swap only
regions/{r}/status/ingest.json               consecutive failures (written only on change)
regions/{r}/state/static-fetch.json          HTTP validators + ZIP hash
regions/{r}/realtime.json                    normalized realtime
state/realtime-511.json                      shared 511 call budget/backoff
```

1. Write all version objects (skipped if `version.json` already exists), then CAS `current.json` (`If-Match` on its etag, or create-if-absent). R2 binding: `onlyIf`; S3 API: `If-Match`/`If-None-Match` → 412.
2. A run that loses the CAS re-reads the pointer and re-decides. A run whose newest source `fetchedAt` is older than the current pointer's — or whose date-like `feed_version` is older — is **skipped**, so a delayed or overlapping job can never replace newer data (`--force` overrides).
3. The pointer keeps `current` + 4 previous versions (5 total). Versions that fall out are deleted; unreferenced version folders older than 24 h (crashed runs) are swept.
4. `retired` = terminals in the previous catalog (or its retired list) missing now; `replacedBy` comes from the region's `replacements` map.

### Rollback

`npm run import -- rollback [--to <version>] <target>` points `current` at the previous (or named) history entry and adds the abandoned version to `blocked`, so the next daily import of the same bytes is skipped instead of re-publishing it. A genuinely new feed version publishes normally. `import --force` overrides a block.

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

- **Free plan (default, shipped):** the static import runs in GitHub Actions (`.github/workflows/ingest.yml`, daily 10:17 UTC) using `tools/import.ts --s3`, the same library, publishing over R2's S3 API with a bucket-scoped token. The ingest Worker keeps `STATIC_IMPORT_IN_WORKER = "false"` and only polls realtime (~4 ms CPU worst case — fits, but verify CPU time in Workers Logs on staging once a 511 token exists; cold isolates are slower).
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

1. Read `state/realtime-511.json`; stop if backing off or the sliding-hour budget can't cover the calls; **reserve** the calls with a CAS write before calling (overlapping invocations can't overspend).
2. Fetch `…/transit/tripupdates?agency=<id>` then `…/servicealerts?agency=<id>` (protobuf, 2 MB cap, 10 s timeout). On failure: stop, back off exponentially (180 s × 2ⁿ, cap 1 h, equal jitter) with `Retry-After` as a floor. Retries happen on later ticks and count against the same budget. The token is scrubbed from every error string.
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
6. Write `realtime.json` only if anything but `fetchedAt` changed.

R2 cost per poll: ~7 Class B reads, 2–3 Class A writes. A failed poll during an outage reads one day file per service date with a kept cancellation or skip (usually 0–1).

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

- `service/fixtures/feeds/*`: synthetic GTFS (plain `.txt`, zipped in tests): `demo`, `calendar-dates-only`, `holiday-removal`, `after-midnight`, `dst`, `stations`, `malformed`, `stay-aboard` (blocks and junctions; it uses the real route ids 11114/19417, so the real sfbay junction list applies). Publisher names say "synthetic", which forces `synthetic: true`.
- `service/fixtures/realtime/*.json`: GTFS-RT scenarios encoded to protobuf at test time (`test/shared/gtfsrt-encode.ts`), including future and millisecond header timestamps, a future per-trip timestamp, a `stop_sequence`-only SKIPPED update, and the stay-aboard fan-out inputs (`stay-aboard-cancelled`, `stay-aboard-estimates`).
- `service/fixtures/stay-aboard/cases.json` (from `build.mjs`): the junction config, the expected day-file trips and destinations for `feeds/stay-aboard`, and the expected realtime trips for the fan-out inputs, including two outage polls.
- The real feed ZIP is never committed; `npm run test:feed` downloads it and writes provenance to `service/.data/feed-smoke/provenance.json` (untracked). The one exception for derived data is the bundled timetable snapshot (owner decision: the apps ship a real precached timetable): `npm run bundle` builds `sfbay-snapshot.deflate` + `.json` from the live feed into the four app folders listed in `service/AGENTS.md`, and those files are committed. The board serves `web/public/data/` and the marketing site (whenboat.com) copies the same two files for its live clock. Attribution is required, and the feed license is still UNVERIFIED (see `THIRD_PARTY_NOTICES.md`; `test/unit/notices.test.ts` fails if a destination or website is missing there).
