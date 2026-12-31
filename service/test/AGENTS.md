# The service's tests

Checks the service against the fixtures, the contract and its own rules, in Node and
inside workerd. Most test files open with a comment that says what they cover.

Expectations that the apps share don't belong here. They are hand-written in
[`../fixtures/`](../fixtures/README.md), and the tests only run them. Start with
[`unit/api.test.ts`](unit/api.test.ts) for the contract,
[`unit/import.test.ts`](unit/import.test.ts) for the import, or
[`unit/realtime.test.ts`](unit/realtime.test.ts) for live times.

## The suites

| Folder                   | Runs in                 | What it covers                                                                                                                                                                |
| ------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unit/`                  | Node                    | Most of what is below                                                                                                                                                         |
| `workers/`               | workerd                 | R2's `onlyIf`, the Cache API (a basemap range is kept, and answered as a 206), the `API_LIMIT` binding, the monthly sharing totals in D1, and the API's and ingest's handlers |
| `push/`                  | workerd, with a real D1 | The check, queueing, sending, the device requests and the admin API, with fake providers                                                                                      |
| `router/`                | workerd                 | What the router answers before it needs its container                                                                                                                         |
| `feed/`, `feed-workerd/` | Node, workerd           | The live feed. Only `npm run test:feed` runs them                                                                                                                             |
| `shared/`                |                         | A deterministic ZIP builder, a GTFS-RT encoder, the checks of through trips, which the unit tests run on fixtures, and typed matchers                                         |

`npm test` runs the first four rows and never uses the network.

## Rules for a test

- Never update a pinned version id in `unit/import.test.ts` to make a change pass. A new id
  for the same feed makes every client download the same timetable again.
- A real feed is never committed. `unit/golden-gate-feed.test.ts` reads the District's ZIP
  from `GOLDEN_GATE_FEED_ZIP` or `.data/golden-gate/GTFSTransitData.zip`, is skipped
  without one, and never downloads it.
- `unit/config.test.ts` and `unit/notices.test.ts` read other products' files and never
  import them. `unit/ci.test.ts` checks that a change to one of those files still runs
  them.

## What holds which rule

**The API**

- `unit/api.test.ts`: every endpoint against `openapi.yaml` (with ajv), through trips
  included, and that the API never fetches upstream.
- `unit/board.test.ts`: every case of the board fixture, such as every sailing cancelled,
  one-way days, and an uncovered day file in hand. Its own cases add what the fixture
  doesn't pin: skips, `unavailable`, stops with only pickup or drop-off, and coverage that
  ends.
- `unit/operators-fixture.test.ts`: `fixtures/operators/cases.json`, the pair rules that
  `/departures` shares with the clients. They are the pair's operators, its coverage, the
  carried-forward dates and each operator's realtime.
- `unit/advisories.test.ts`: the `serve` cases, the checks on a stored document, the CLI
  against a folder, and the arguments given to `wrangler`.
- `unit/limit.test.ts`: the rate limit's key, and who is let in.
- `unit/busy.test.ts`: how full each boat usually is, from the counts to `/busy`.

**The import**

- `unit/import.test.ts`: the importer, a ZIP's CRC-32, and `fixtures/stay-aboard` (`config`
  and `import`). Its own stay-aboard cases cover the layover from A's arrival to B's
  departure (0 to 15 minutes), sorting by the boarding departure, and untimed stops.
- `unit/publish.test.ts`:
  - publishing, the pointer's compare-and-swap, rollback and cleanup;
  - a cleanup that races a publish, held at chosen store calls;
  - the catalog's `retired` list after a lost swap, a stopped run, two runs of one version,
    a stale run's late write and a corrected replacement;
  - the failure record, with overlapping imports and failures out of order.
- `unit/stores.test.ts`: the stores' conditional writes, and the import CLI.
- `unit/source-copies.test.ts`: each source's
  [last good copies](../../docs/data-pipeline.md#last-good-copies-libpipelinestatic-importts).
  One source failing doesn't stop the others, a feed that starts tomorrow keeps today's
  boats, and a new operator waits for a deliberate run.
- `unit/transcription.test.ts`: the tables built from a transcription, and both transcribed
  operators' rows against their printed pages.
- `unit/operators.test.ts`: a second operator, from `fixtures/feeds/golden-gate` (synthetic)
  and the real config:
  - **Sources:** what production, staging, development and no environment see; a disabled
    source end to end; the first production run after shipping, which republishes nothing;
    the cron dispatch and the one daily cron.
  - **The route filter:** bus edits and line ends don't change the version. Frequencies and
    broken rows count per mode.
  - **Ids and coverage:** id prefixes, the union, an operator that has run out, coverage from
    `calendar.txt` with an event dropped, and coverage caps.
  - **The standing schedule:** carried dates, holidays, a short last-week row, a `feed_info`
    that ends before the calendar, the checks on the config, the holiday warning, a newer
    feed, and a config change published without a feed change.
  - **Terminals and trips:** the shared Ferry Building and its link, restricted pairs,
    multi-stop trips and dwell, and the synthetic label without `feed_info`.
  - **The API with two operators:** the contract, the manifest, `/health`, a pair's coverage,
    unsold rides, realtime for each pair, and how updates join.
  - **The import CLI:** its `SOURCE=` files.
- `unit/golden-gate-feed.test.ts`: the structure of any copy of the District's ZIP. For the
  copy of 2026-12-06 it also checks the coverage, the carried dates and every row of the
  printed 2026 ferry card.

**Realtime**

- `unit/realtime.test.ts`:
  - the decoder, with unknown length-delimited fields such as 511's tts text;
  - the budget, each feed's own schedule, and the `Accept` header;
  - what a 401, 403 and 404 stop, and a 429's backoff kept through an older poll's success or
    failure;
  - matching stops, and polls that overlap;
  - which routes an alert covers, with learned routes and the regional feed;
  - `fixtures/stay-aboard` `realtime`, and a through trip's `observedAt` when both parts are
    cancelled or only B gives a stop.
- `unit/ingest.test.ts`: which 511 token each environment polls with.
- `unit/suspensions.test.ts`: `fixtures/suspensions`, what an alert's header says, and what
  the poller stores and `/alerts` serves.

**Live boats**

- `unit/vessels.test.ts`, `unit/arriving.test.ts` and `unit/events.test.ts`: which sailing a
  boat is on, the one it is finishing, and special event service.
- `unit/ais.test.ts`: boats known by their AIS reports, and their poller.
- `unit/boats.test.ts`: the likely boat of each sailing.
- `unit/vessel-poll.test.ts` and `unit/sky.test.ts`: one request for positions, and the cloud
  cover.

**Pushes, parking, search and the router**

- `unit/push.test.ts`: `fixtures/push`, payloads, signatures, and how each APNs answer is
  read.
- `unit/parking.test.ts`: `fixtures/parking`, a provider's counts, and `/parking`.
- `unit/search.test.ts` and `unit/router.test.ts`: the pure rules, and the API over a fake.

**What the apps ship**

- `unit/bundle.test.ts`: a round trip from the demo feed, and the committed files in all four
  folders. It also checks that they hold only sources production sees.
- `unit/travel.test.ts`, with no router:
  - integer helpers, the `/spt` CSV reader, and samples along an edge, with a corner clipped
    between two 25 m samples and the 40 m margin;
  - presence from `/nearest`, where a ferry line doesn't count;
  - the walk, drive and bike cell rules, with cut-off network, and gates combined on
    synthetic trees;
  - tracing a toll bridge, the format (base64, canonical JSON, `checkTable`), the lookup's
    helpers and the version;
  - the region's access points: every entry listed by hand, the placeholder minutes pinned,
    Golden Gate Ferry's `feed` marks and `slug@source` entry, and the one walk-only
    terminal;
  - each feed's credit, and the walk-only drive layer.
- `unit/travel-files.test.ts`:
  - the CI checks on a synthetic build, and each kind of damage;
  - a build with field checks open, accepted only as recorded, where any other damage fails;
  - a walk-only terminal's empty drive layer, accepted only as recorded;
  - a missing operator credit, the copies, and landmarks and ground truth as plain lookups;
  - then the committed copies: every check, with landmarks and timed trips run again, and
    open items only as recorded.
- `unit/content.test.ts`: the content packs' indexes, the committed packs against their files
  and the apps' copies, publishing, and the feature flags.
- `unit/driver-defaults.test.ts`: the region config, the web's bundled copy and the shipped
  table say the same.
- `unit/notices.test.ts`: `THIRD_PARTY_NOTICES.md`, and for the travel table the notices,
  `/licenses#travel` and the site's `SHARED` list.

**Deployment**

- `unit/config.test.ts`: Workers Logs defaults, the ingest workflow's secrets, and the
  production hosts across the Workers, the contract and the clients
  ([Hosts](../AGENTS.md#hosts)). Also the usage and router datasets, and the pull request
  previews.
- `unit/stores-reports.test.ts`: how each app store's report is read, the daily run, and
  `/admin/v1/stores`.
- `unit/upload-guards.test.ts`: the tools that upload by hand refuse production without
  `--yes`.

**The live feed**

- `feed/real-feed.feed.ts` also checks the real feed's through trips: realtime finds each one
  again, and none repeats a row that A or B already serves. It records how many each pair has
  in the provenance file.

<!-- files -->

Up: [service](../AGENTS.md)

<!-- /files -->
