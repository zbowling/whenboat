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

<!-- files -->

Up: [service](../../AGENTS.md)

## Folders with their own guide

- [gtfs](gtfs/AGENTS.md): Turns the operators' GTFS ZIPs into one snapshot, with a terminal catalog and a file of trips for each date

## Files, by the doc they follow

### [WhenBoat API](../../../docs/api.md)

- [bytes.ts](bytes.ts): Reads a request body or a download up to a size limit, and stops as soon as it is crossed
- [time.ts](time.ts): Date and instant helpers
- [types.ts](types.ts): The public API's response shapes, and the records the importer, ingest and API share

### [Data pipeline](../../../docs/data-pipeline.md)

- [hash.ts](hash.ts): SHA-256 in hex, for version ids and stored copies, and the API's ETags
- [holidays.ts](holidays.ts): US holidays on which a ferry operator may run a different schedule: the federal holidays, the weekday each fixed-date one is observed on, and the Friday after…
- [json.ts](json.ts): JSON with object keys sorted, so equal content always serializes identically
- [live/ais.ts](live/ais.ts): Places the boats known only by the positions they broadcast themselves (AIS), for an operator whose own feed has none
- [pipeline/static-import.ts](pipeline/static-import.ts): One static-import run for a region: conditional download of every source, import, publish, and failure bookkeeping
- [publish/layout.ts](publish/layout.ts): Names a region's objects in R2, from the timetable to the state of its imports
- [publish/publish.ts](publish/publish.ts): Publishes a snapshot, the immutable version objects first and then a compare-and-swap on current.json
- [publish/status.ts](publish/status.ts): Ingest failure tracking
- [realtime/budget.ts](realtime/budget.ts): Upstream call budget and backoff, persisted in R2 so every invocation (and every retry) counts against one sliding hourly window per token
- [realtime/document.ts](realtime/document.ts): Merges the feeds a poll (poll.ts) read into the stored realtime.json
- [realtime/gtfsrt.ts](realtime/gtfsrt.ts): GTFS-Realtime FeedMessage decoder for the fields WhenBoat uses (gtfs-realtime.proto)
- [realtime/normalize.ts](realtime/normalize.ts): Decoded GTFS-RT → the public Realtime document
- [realtime/poll.ts](realtime/poll.ts): Runs one realtime poll for a region
- [realtime/protobuf.ts](realtime/protobuf.ts): Minimal protobuf reader, enough to walk GTFS-Realtime messages field by field and skip what gtfsrt.ts doesn't use
- [store/memory.ts](store/memory.ts): An object store in memory, for tests, tools and the bundled timetable's in-memory publish
- [store/r2.ts](store/r2.ts): Adapter for an R2 bucket binding (Workers, or getPlatformProxy in Node)
- [store/s3.ts](store/s3.ts): ObjectStore over R2's S3-compatible API, for publishing from outside Cloudflare (GitHub Actions) with a bucket-scoped access key
- [store/types.ts](store/types.ts): Minimal object-store interface over R2 (Workers binding), R2's S3 API, a local directory, or memory
- [through.ts](through.ts): Stay-aboard through trips
- [transcription.ts](transcription.ts): A timetable transcribed by hand from an operator's published schedule page, for an operator that publishes no GTFS of its own

### [Address search](../../../docs/domain/address-search.md)

- [search/index-format.ts](search/index-format.ts): The search index: one file of parts, read a part at a time, and a directory that says where each part is
- [search/search.ts](search/search.ts): Finds addresses, streets and places while a rider types
- [search/words.ts](search/words.ts): How addresses and names are cut into words: the index and a question use the same words, so "Santa Clara Avenue", "SANTA CLARA AV" and "santa clara ave" are…

### [Advisories (owner-written banners)](../../../docs/domain/advisories.md)

- [advisories.ts](advisories.ts): WhenBoat advisories: the stored document `regions/{region}/advisories.json`, its validation (the CLI on write, the API on read) and the projection into `GET…

### [Content packs](../../../docs/domain/content-packs.md)

- [content/app.ts](content/app.ts): The app pack's index: words and settings that replace the ones built into the apps, and rules as a script
- [content/bay.ts](content/bay.ts): The Bay pack's index: the 3D Bay's models and the tables that must match them
- [content/flags.ts](content/flags.ts): The app pack's settings as feature flags the admin API can switch
- [content/pack.ts](content/pack.ts): What every content pack has in common: files named by their hash, and a revision that only goes up
- [content/region.ts](content/region.ts): The region pack's index: what the apps know of a region besides its timetable

### [Leave-time rules](../../../docs/domain/leave-time.md)

- [board.ts](board.ts): Builds a pair's departure board from day files and, when there is one, the realtime document

### [Terminal parking](../../../docs/domain/parking.md)

- [parking/provider.ts](parking/provider.ts): Where live parking counts come from
- [parking/records.ts](parking/records.ts): Parking records: checking one, applying corrections, and choosing the readings that may be called live
- [parking/sessions.ts](parking/sessions.ts): Paid parking sessions from payment transactions
- [parking/synthetic.ts](parking/synthetic.ts): Invented parking counts for development and tests: the same instant always gives the same counts
- [parking/types.ts](parking/types.ts): Terminal parking: the City's rules, and readings of how full a lot is
- [parking/usual.ts](parking/usual.ts): How full a lot usually is: checking a profile made from past counts, and what `/parking` serves

### [Route alerts: a notification when a route has a problem](../../../docs/domain/route-alerts.md)

- [push/message.ts](push/message.ts): What a route alert push carries to a phone
- [push/plan.ts](push/plan.ts): Which alerts to push, to which routes, and how
- [push/providers.ts](push/providers.ts): The two push providers: APNs for Apple, FCM topics for Android

### [Suspended boats](../../../docs/domain/suspensions.md)

- [suspensions.ts](suspensions.ts): Which routes an operator's alerts call suspended, and until when

### [The router: travel times for a place a rider sets](../../../docs/domain/travel-router.md)

- [router/cap.ts](router/cap.ts): The router's daily allowance: how many questions one region's container answers in a UTC day, whoever asks
- [router/query.ts](router/query.ts): Routed travel between a point and a terminal: the question the API takes, the route requests the router answers, and how its answers are read
- [router/use.ts](router/use.ts): How the router is used: counts by day in Workers Analytics Engine

### [Travel time from where you are](../../../docs/domain/travel-time.md)

- [travel/aggregate.ts](travel/aggregate.ts): Turns routed times into the travel table's cells
- [travel/constants.ts](travel/constants.ts): Travel-time table: format codes and every pipeline constant
- [travel/format.ts](travel/format.ts): The travel table document: UTF-8 JSON whose layers carry planar `lo`/`hi` byte arrays in base64
- [travel/grid.ts](travel/grid.ts): Integer geometry shared by the precompute and the lookup
- [travel/lookup.ts](travel/lookup.ts): The lookup's integer cell rule, from the accuracy radius onward, for the pipeline's own validation and landmark checks
- [travel/spt.ts](travel/spt.ts): Reads the CSV of GraphHopper 11.1's `/spt`, one row per shortest-path-tree label

### [How full the boat usually is](../../../docs/flows/how-full.md)

- [busy/counts.ts](busy/counts.ts): From the operator's count of every leg to the last trips of each departure
- [busy/types.ts](busy/types.ts): How full each boat usually is, from the operator's past passenger counts

### [The likely boat: which one is coming](../../../docs/flows/likely-boat.md)

- [live/boats.ts](live/boats.ts): Names the boat likely to run each sailing, for `/boats`

### [Live boats: where the boats are](../../../docs/flows/live-boats.md)

- [live/arriving.ts](live/arriving.ts): Keeps a boat on the sailing it is finishing when its feed moves on to the return trip before it docks
- [live/events.ts](live/events.ts): Recognizes the boats that carry riders to and from a game or a concert, at docks the timetable never calls at
- [live/poll.ts](live/poll.ts): Makes one request for boat positions, AIS reports or cloud cover, and stores the answer for `/vessels`
- [live/sky.ts](live/sky.ts): Reads how much of the sky is cloud from a weather station's recent observations
- [live/vessels.ts](live/vessels.ts): Joins one operator's vehicle positions to the published timetable

### [Helping improve WhenBoat: what a rider can share](../../../docs/flows/sharing.md)

- [store/totals.ts](store/totals.ts): The monthly totals of what riders chose to share, in D1 (migrations-sharing/)
- [usage.ts](usage.ts): Feature counts by day, in Workers Analytics Engine: what `POST /v1/sharing` writes there, and what the admin API reads back

### [Operating the WhenBoat service](../../../docs/operations.md)

- [errors.ts](errors.ts): What went wrong, short enough for a log line or a stored status
- [google-auth.ts](google-auth.ts): Signs a service account in to Google, for Android's pushes and Google Play's reports
- [jwt.ts](jwt.ts): Signs the tokens Apple and Google ask for, with WebCrypto: ES256 for Apple's keys, RS256 for Google's OAuth endpoint
- [store/sigv4.ts](store/sigv4.ts): AWS Signature Version 4 for S3-compatible APIs (R2's S3 endpoint)
- [stores/apple.ts](stores/apple.ts): App Store Connect's daily summary sales report: downloads and updates by app version
- [stores/doc.ts](stores/doc.ts): What the app stores report: downloads and updates by day and app version, and Google Play's releases
- [stores/google.ts](stores/google.ts): Reads Google Play's monthly install reports, from the developer account's Cloud Storage bucket, and the releases on each track
- [when.ts](when.ts): Times as a person types them, for the advisory CLI and the admin API

<!-- /files -->
