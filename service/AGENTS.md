# service/ — WhenBoat data service

Publishes ferry timetable data, and never computes a rider's answer. It is four
Cloudflare Workers (the API, ingest, push and the router) and a set of command
line tools, which share one library that runs in Workers and in Node.

- What it feeds on each app and site: [surfaces.md](../docs/surfaces.md),
  "Service".
- A change that riders see: [add-a-feature.md](../docs/guides/add-a-feature.md).
- In depth: [api.md](../docs/api.md),
  [data-pipeline.md](../docs/data-pipeline.md) and
  [operations.md](../docs/operations.md).

## Where things are

| Folder                                  | What it holds                                                                                                                            |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `contracts/`                            | The public API's contract (`openapi.yaml`, the source of truth), the push requests (`push.yaml`) and the admin API (`admin.yaml`)        |
| `fixtures/`                             | The golden fixtures, synthetic GTFS feeds (`feeds/`) and GTFS-RT scenarios (`realtime/`)                                                 |
| [`src/api/`](src/api/AGENTS.md)         | `whenboat-api`, the public API                                                                                                           |
| `src/ingest/`                           | `whenboat-ingest`: the scheduled runs ([`run.ts`](src/ingest/run.ts)), the boat positions poller, and the app stores' reports once a day |
| [`src/push/`](src/push/AGENTS.md)       | `whenboat-push`: route alert pushes and the admin API                                                                                    |
| `src/router/`, `router/`                | `whenboat-router`: routed travel times, from a Valhalla container                                                                        |
| [`src/lib/`](src/lib/AGENTS.md)         | The library the Workers and the tools share                                                                                              |
| [`src/regions/`](src/regions/AGENTS.md) | Each region's operators, terminals and points                                                                                            |
| [`tools/`](tools/AGENTS.md)             | The command line tools                                                                                                                   |
| `travel/`                               | The travel-time table's routing config and custom models, its hand-made checks, and the shipped build's record                           |
| `content/`                              | The region pack and the app pack: what they are made from, and their indexes                                                             |
| `migrations/`, `migrations-sharing/`    | D1 tables: the push Worker's, and the monthly sharing totals                                                                             |
| [`test/`](test/AGENTS.md)               | The test suites                                                                                                                          |

Each Worker has its own config: `wrangler.api.jsonc`, `wrangler.ingest.jsonc`,
`wrangler.push.jsonc` and `wrangler.router.jsonc`.

## Commands

Node 24.22.3, from `mise install`. Run `npm ci` first, and everything from
`service/`.

**Check**

- `npm test`: the unit suite in Node, and the workers, push and router suites in
  workerd.
- `npm run typecheck`, and `npm run fixtures:check`.
- `npm run lint`: ESLint (strictTypeChecked and stylistic), then
  `prettier --check`. `npm run format` fixes. `fixtures/build.mjs` and the
  fixture JSON are never reformatted.
- `npm run test:feed`: the live feed, and its import timed in workerd. It uses
  the network and isn't part of `npm test`.

**Run it here**

- `npm run demo:seed`, then `npm run dev`: the API on :8787.
- `npm run dev:ingest`: the ingest Worker on :8788
  (`/__scheduled?cron=…` starts a run).

**Import and publish** ([how each tool works](tools/AGENTS.md))

- `npm run import -- <import|rollback|status>`: a timetable, into a folder, the
  local bucket or R2.
- `npm run advisory -- <add|edit|end|remove|list>`: WhenBoat's advisories.
- `npm run content -- <build|check|publish|detail>`: the packs the apps download.
- `npm run basemap`, `npm run search` and `npm run busy`: the 2D map, the address
  search's index, and how full each boat usually is.

**Build what the apps ship**

- `npm run bundle` (`make bundle-timetable`): the timetable every app starts
  from, made from the live feeds. It writes `sfbay-snapshot.deflate` and a
  `.json` sidecar into four folders: `apple/WhenBoat/Resources/Timetable/`,
  `apple/WhenBoatWatch/Timetable/`, `android/app/src/main/assets/timetable/` and
  `web/public/data/`.
- `npm run travel -- <build|validate|snaps|check|ship>` (`make travel-table`):
  the travel-time table, by hand and never in CI.

**Measure**

- `npm run measure`: what the import, realtime and the API cost on the real feed
  ([results](../docs/data-pipeline.md#where-the-static-import-runs--measured-then-decided)).
- `npm run router:check`: asks a local router about every terminal.

**Deploy**

- `npm run deploy:staging` prints the plan. It runs only with
  `WHENBOAT_DEPLOY=staging npm run deploy:staging -- --execute`.

## What agents never do

- Deploy, to any environment.
- Run `npm run advisory` with `--env staging` or `--env production`, or call the
  admin API there.
- Import with `--add-sources` for staging or production. That run is the owner's:
  it puts an operator in front of riders.

## The contract and the fixtures

- Every API response matches `contracts/openapi.yaml`. Change the contract first,
  and as little as possible.
- `fixtures/build.mjs` is written by hand, and `make fixtures` writes the JSON from
  it. Don't edit the JSON. Change an expectation only as the
  [root guide](../AGENTS.md) says, never to make an implementation pass.

## What a deployment serves

- Production never serves or publishes `synthetic: true` data. The API answers 503
  instead, and production's ingest Worker refuses to publish it. The import CLI
  refuses it with `--env production`, or for a bucket whose name contains `prod`.
- Each deployment sees its own sources, switched in one place (`regionFor` in
  [`src/regions/index.ts`](src/regions/index.ts)). A source that is off changes
  nothing: the same version, and a byte-identical catalog, day files, realtime
  document and manifest.
- The manifest's operators and the bundle's attribution name what the published
  snapshot holds, never what the config could hold.
- Region coverage is the union of the operators' ranges, never the intersection
  ([Coverage](../docs/data-pipeline.md#coverage)). An operator that has run out
  reads `notCovered`, never `noService`.

## The import's schedule

- Production's static import is the Actions job on the default branch, so a
  source enabled on `main` is what it sees, whatever is deployed.
- It runs once a day, at 10:17 UTC, after the last boat
  ([Once a day](../docs/data-pipeline.md#once-a-day)). A test pins the one cron
  in the workflow, `run.ts` and `wrangler.ingest.jsonc`.
- A scheduled run never adds an operator the store hasn't imported. It runs as
  the region without it. Only `import --add-sources` (the workflow's
  `add_sources` input) adds one
  ([why](../docs/data-pipeline.md#a-new-operator-waits-for-a-deliberate-run)).
- A source that is turned off goes at the next run, with its fetch state and
  copies.
- Production polls 511 only with `API_KEY_511`, and every other environment only
  with its own `API_KEY_511_NONPROD`. 511's quota is per token and the call budget
  is per bucket, so two environments must never share a token.

## Advisories

- An advisory is a banner only. It never reaches `/realtime`, `/departures` or
  `alertIds` ([rules](../docs/domain/advisories.md)).
- [`src/lib/advisories.ts`](src/lib/advisories.ts) has the one check of the stored
  document: the CLI and the admin API run it on every write, and the API on every
  read.

## The router

`/travel` gives routed walk, bike and drive times between a terminal and a point
([rules](../docs/domain/travel-router.md)). The API checks the question, and
`src/router/` answers it over a service binding.

- Nothing keeps or logs a question or its answer. It comes in a POST body, never
  a URL. No cache holds it, since a hashed key gives the place away on so small a
  grid. No log line, error answer or usage count holds a point, terminal or
  direction.
- A point off the 0.0005° grid is a 400 and never reaches the router. The client
  snaps before it asks, since a refused request has already arrived.
- A failed ask is a 503 and is never cached.
- It has two limits of its own: `TRAVEL_LIMIT` per client (20 a minute, then a
  429), and `DAILY_QUESTIONS` per region and UTC day (then a 503 until midnight
  UTC). The Durable Object keeps the second as a day and a number.
- No path takes a ferry. The request excludes them, the image allows that, and an
  answer with one is dropped. A drive over a toll bridge (`bridges`) is `null`.
- The router Worker has no route and no workers.dev address in any environment.
- `ROUTER_BBOX` in `src/lib/router/query.ts` must equal `BBOX` in
  `router/Dockerfile`.
- The Durable Object starts the container on a question, waits for it, and lets it
  stop when idle.

## Hosts

`test/unit/config.test.ts` reads each client's files, never imports them, and
fails when any of these drift apart:

- The API: the `env.production` route in `wrangler.api.jsonc`
  (`api.whenboat.com`), the contract's Production server, and every release
  client's API base.
- The site: the terms link, the ingest `User-Agent`, and each client's legal and
  support links. Android's are followed through `android/app/build.gradle.kts` to
  whichever Gradle property feeds them.
- The board (`board` in `domains.json`) and the site must match the production
  routes in `web/wrangler.jsonc` and `web/wrangler.site.jsonc`. Android's verified
  app-link host must be one of those two.

Staging runs on workers.dev.

## Privacy, keys and logs

- No Worker stores or logs a rider's IP address, and the API never logs a request's
  body.
- Workers Logs are off in production by default for every Worker
  ([Logs](../docs/operations.md#logs)).
- The 511 token never appears in a log or in R2.
- The API and ingest Workers hold no push code, key or table.

## What is never committed

- The real feed's ZIP, or data derived from it. The one exception is the bundled
  timetable, with each operator's attribution line. `test/unit/notices.test.ts`
  checks that `THIRD_PARTY_NOTICES.md` names every app folder and website that
  ships it, and every bundled font with the copyright record its file carries.
- `.dev.vars`, or anything under `.data/` or `.wrangler/`.

<!-- files -->

Up: [the whole repository](../AGENTS.md)

## Folders with their own guide

- [src/api](src/api/AGENTS.md): Serves the public API that the apps and the web board read, from what the service has already stored
- [src/lib](src/lib/AGENTS.md): Imports, publishes and polls, and holds the rules that the Workers and the tools share
- [src/push](src/push/AGENTS.md): Sends route alert pushes to phones, and answers the admin API
- [src/regions](src/regions/AGENTS.md): Says which operators, terminals, gates and parking lots a region has, and where a deployment turns each on
- [test](test/AGENTS.md): Checks the service against the fixtures, the contract and its own rules, in Node and inside workerd
- [tools](tools/AGENTS.md): Imports a timetable, posts an advisory and builds the files the apps ship, from a terminal or a CI job

## Files, by the doc they follow

### [Data pipeline](../docs/data-pipeline.md)

- [src/ingest/index.ts](src/ingest/index.ts): Workers entrypoint for whenboat-ingest, which runs on a schedule and has no public address
- [src/ingest/run.ts](src/ingest/run.ts): Runs what each of whenboat-ingest's crons asks for, runtime-neutral for tests

### [The router: travel times for a place a rider sets](../docs/domain/travel-router.md)

- [src/router/index.ts](src/router/index.ts): Workers entrypoint for whenboat-router: routed travel times between a point and a terminal

### [Live boats: where the boats are](../docs/flows/live-boats.md)

- [src/ingest/vessel-poller.ts](src/ingest/vessel-poller.ts): The Durable Object that polls for boat positions, one per environment and the only thing that talks to Swiftly

### [Operating the WhenBoat service](../docs/operations.md)

- [src/ingest/stores.ts](src/ingest/stores.ts): The read of the app stores' reports, daily and when asked

<!-- /files -->
