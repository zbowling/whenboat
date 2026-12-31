# The shared library

Imports, publishes and polls, and holds the rules that the Workers and the tools
share. It runs unchanged in Workers and in Node, so nothing here imports `node:` or
`cloudflare:` modules.

What belongs to one Worker goes in that Worker's folder ([`../api/`](../api/AGENTS.md),
[`../push/`](../push/AGENTS.md), `../ingest/`, `../router/`). A file or a command
line goes in [`../../tools/`](../../tools/AGENTS.md), and what a region has goes in
[`../regions/`](../regions/AGENTS.md).

Start with [`pipeline/static-import.ts`](pipeline/static-import.ts) for the daily
import, [`realtime/poll.ts`](realtime/poll.ts) for live times, and
[`publish/layout.ts`](publish/layout.ts) for the names of a region's stored objects. The
long form is [data-pipeline.md](../../../docs/data-pipeline.md).

## Time

- Take the clock as an argument. `Date.now` appears only as the default of an
  optional clock.
- `clock` is the wall clock and `now` may be pinned (`import --now`). Cleanup
  claims, failure times and start times use `clock`, never a pinned time.

## Stores

`store/types.ts` is one interface over R2, R2's S3 API, memory, and a folder
([`fs-store.ts`](../../tools/lib/fs-store.ts)).

- Every local store keeps R2's conditional writes: a compare-and-swap is checked
  and written in one step, so racing writers can't both win. `MemoryStore` has no
  `await` in between, and `FsStore` has one queue per file in the process.
- Stores ask `proceed` before each delete request they send.

## Publishing

All of it, step by step:
[Publishing](../../../docs/data-pipeline.md#publishing-libpublishpublishts).

- An import is all or nothing. `current.json` changes only by compare-and-swap,
  after the version's objects exist, with `version.json` written last.
- Every pointer write bumps `seq`.
- A publish lists a version's folder before reusing it.
- An older or delayed run never replaces a newer pointer, and a version that was
  rolled back is blocked.
- **Cleanup** decides on a fresh pointer read. It claims versions in `retiring` by
  compare-and-swap before deleting, and re-reads the pointer before every delete
  call. It sends no delete once its claim is 30 minutes old, and releases its claims
  afterwards.
- A version under a claim younger than the 1 hour lease is never published. The
  publish fails and is retried.

### Version ids

- A version's id comes from its content, so the same input means zero writes. Bump
  `IMPORTER_VERSION` when the output changes for the same input. The rest is in
  [gtfs/](gtfs/AGENTS.md#version-ids).
- The one exception is the catalog's `retired` list, computed against the version
  the compare-and-swap replaces. A publish works it out again on every attempt, even
  over a complete folder that was written against another pointer (a lost swap, or a
  run that stopped).

### The terminal catalog

- `terminals.json` is written only by `storeCatalog`: create if absent, or
  `If-Match`, merged with the stored `retired` list. So a stale writer can't drop a
  retired terminal or change its replacement. Of two live replacements the stored
  one stays.
- Only a forced publish (`import --force`) lets its own region config win, also for
  the version that is already current. That is how a replacement is corrected.
  Between two forced runs the last writer wins.
- After 5 conflicts `storeCatalog` throws. The run fails before its pointer swap and
  is recorded as an ingest failure.

### The record of failures

`status/ingest.json` ([`publish/status.ts`](publish/status.ts)) is written by
compare-and-swap.

- A success clears only the failures recorded before its run started.
- Failures recorded out of order never move `lastFailureAt` back. `lastError` stays
  that failure's, and `firstFailureAt` is the earliest.
- A stored time more than an hour ahead of the run's clock (`MAX_OVERLAP_MS`) is a
  wrong clock, not an overlapping run. A new failure replaces it and a success clears
  it.

## Realtime

[The rules](../../../docs/data-pipeline.md#each-poll), and the
[budget](../../../docs/data-pipeline.md#budget-arithmetic). `poll.ts` asks 511, and
`document.ts` works out what `realtime.json` becomes.

- At most 40 calls an hour, retries included. `plannedCallsPerHour` stays within the
  cap in every deployment, and each feed's interval is a multiple of the 180 s tick
  (tested). `REALTIME_MAX_CALLS_PER_HOUR=0` turns polling off.
- Every request sends `Accept: application/x-google-protobuf`.
- **Refused:** a 401 or 403 stops every request until the key changes or a daily
  check. A 404 stops that feed for a day. Neither backs off.
- **Failed:** 429, 5xx and network errors back off. A backoff that an
  overlapping poll recorded is never cleared by this poll's success or shortened by
  its failure.
- The token never appears in a log or in R2. The state file keeps a fingerprint of a
  refused key.
- A feed stamped more than 60 s in the future is rejected. Only upstream timestamps
  from 60 s ahead to 600 s behind are `fresh`.
- `realtime.json` records the newest header it reflects for each feed
  (`feedHeaders`). A poll publishes only a newer feed, by compare-and-swap, and
  evaluates again on a conflict. So an older poll never moves `observedAt` back or
  drops a newer cancellation.
- The budget's `lastHeader` serves only the regression and duplicate checks.
- A stop update matches by `stop_sequence`, else by `stop_id` going forward. An
  unknown or ambiguous trip changes nothing.
- An alert is placed only on published routes, trips and stops. 511's route ids are
  learned from its trip updates. An alert that names nothing published, or nothing at
  all, is left out and never widened to the region. One that names only the agency
  covers the source's own routes, and the terminals only it serves.
- **An outage** (a failed poll, with the last observation over 600 s old) publishes
  `unavailable` and drops predictions. Explicit cancellations and skipped stops stay
  until the first poll after their sailing's last scheduled call, or the next
  accepted feed. No poll runs in a backoff or overnight.

## Boards

`board.ts` is a copy of the web's algorithm, held to it by `fixtures/boards` and
`fixtures/operators`. Change the fixtures first, then every copy.

## Through trips

`through.ts` names a stay-aboard trip and finds its two parts again in a day file
([the rule](../../../docs/data-pipeline.md#stay-aboard-through-trips)).

- A through trip's live times come from its two parts, after late updates merge.
- Upstream never names one, so an update that does is unknown.
- In an outage it is kept like any trip, until its own last call.

## Transcribed timetables

`transcription.ts` turns an operator's printed tables into GTFS tables. It is pure,
and the API may import it. Zipping them is `gtfs/source.ts`, which the API may not.

## Parking

[The rules](../../../docs/domain/parking.md). `records.ts` checks a record,
`sessions.ts` rebuilds paid sessions, `usual.ts` checks a stored profile of usual levels
and picks what `/parking` serves, and `provider.ts` stores a provider's counts.

- `synthetic.ts` is the only provider, and nothing schedules it.
- The API never imports a provider.
- Nothing works out usual levels from past counts
  ([Not built](../../../docs/domain/parking.md#not-built)).

## Boats, content packs and app stores

- `live/`: the boats' reported positions, joined to the sailings they are on
  ([live-boats.md](../../../docs/flows/live-boats.md)), and the boat likely to run each
  sailing ([likely-boat.md](../../../docs/flows/likely-boat.md)). `poll.ts` makes the
  requests, and the rest is pure.
- `busy/`: how full each boat usually is, from the operator's past counts
  ([how-full.md](../../../docs/flows/how-full.md)).
- `content/`: the content packs' indexes, and the switches laid over the app pack's
  settings ([content-packs.md](../../../docs/domain/content-packs.md)).
- `stores/`: the App Store's and Google Play's reports
  ([Store numbers](../../../docs/operations.md#store-numbers)). `store/`, without the s,
  is the object storage above.

## Folders that open no connection

What these read or send goes through what they are given, so their tests need no
network or router.

- `travel/`: the travel-time table's cells and format
  ([rules](../../../docs/domain/travel-time.md#precompute-pipeline)). A tree edge is
  sampled at least every 25 m and at each cell boundary, and a sample also widens the
  cells within 40 m. Network that is cut off from the terminal is 254. A gate's walk to
  where riders board is added to the walk's `hi` only.
- `router/`: `query.ts` has the point grammar, the area covered, one Valhalla
  `/route` request per access point and mode, and how the answers are read.
  `use.ts` counts how the router is used and `cap.ts` its day's questions
  ([rules for the whole router](../../AGENTS.md#the-router)).
- `search/`: how names are cut into words (`words.ts`), the index's format and
  builder (`index-format.ts`), and the search (`search.ts`). The index is in the
  bucket under `search/`, read by byte ranges, and no app or site asks it
  ([rules](../../../docs/domain/address-search.md)).
- `push/`: `plan.ts` decides which alerts to push, to which routes, with what sound
  and expiry (`fixtures/push`). `message.ts` has the payloads and topic names.
  `providers.ts` talks to APNs and FCM through the `fetch` it is given, and stores
  nothing ([rules](../../../docs/domain/route-alerts.md)).
