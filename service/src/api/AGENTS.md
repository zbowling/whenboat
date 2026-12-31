# The public API

Serves the public API that the apps and the web board read, from what the service
has already stored. This is `whenboat-api`: [`index.ts`](index.ts) is the Worker, which hands
its bindings to [`app.ts`](app.ts), where the routes are.

Fetching, parsing or publishing data doesn't belong here: that is
[`../ingest/`](../ingest/index.ts) and [`../lib/`](../lib/AGENTS.md). Neither does
a rider's answer ("Leave here in 12 min"), which the clients work out.

Start with [`app.ts`](app.ts), then [`http.ts`](http.ts) for errors and caching.
The contract is [`openapi.yaml`](../../contracts/openapi.yaml), and
[docs/api.md](../../../docs/api.md) explains it.

## What it may read and import

- It reads R2 and fetches nothing from an operator: no upstream request, no
  unzipping, no secrets. `test/unit/api.test.ts` walks the imports and spies on
  `fetch`.
- `/vessels` and `/boats` first ask the ingest Worker's poller to refresh the
  positions, where one is bound. A failed ask still reads R2.
- `/travel` asks the router Worker, where one is bound, and reads nothing. The API
  never imports `src/router/`.
- From `lib/parking/` it may import `records.ts`, `types.ts` and `usual.ts`, never
  a provider.
- `app.ts` doesn't depend on the Workers runtime, so the tests run it in Node.

## Errors

- An unexpected error answers the contract's 503, with CORS and `Retry-After`.
  Only the error's message is logged.
- `/alerts` works without realtime and without a published timetable. An unusable
  advisories document answers 503, never an empty 200. An invalid item is dropped
  with only its id logged, and an advisory that has ended is dropped at serve
  time.

## What a pair's board says

- `/departures` gives each date a status for the pair: a `service` day with no trip
  for the pair is `noService`, and realtime never changes that. Day files keep the
  region's status.
- It covers a pair only where every operator serving both terminals does, so an
  operator that has run out reads `notCovered`, never `noService`.
- A pair whose operators all lack realtime gets status `none` and no operator
  alerts.
- `realtime.json`'s `feedHeaders` are never served.

## The rate limit

[`limit.ts`](limit.ts), over the `API_LIMIT` binding
([rules](../../../docs/api.md#rate-limit)).

- Only uncached work counts: a cache miss, a basemap range or content file, and a
  telemetry, sharing, travel or search post. `/health` is never cached, so it always
  counts.
- A cache hit never counts. Neither does a request that fails validation, nor telemetry
  sent with `Sec-GPC`.
- Over the limit it answers the contract's 429 (`rate_limited`), with
  `Retry-After: 60`, CORS and `no-store`.
- The key is the client's IP address, with IPv6 cut to its /64. It is never stored
  or logged.
- These have no limit: a request with no `CF-Connecting-IP` (a service binding), a
  Worker in WhenBoat's own zones (`OWN_ZONES`, for the MCP server), and any request
  while the limiter fails.
- Other zones' Workers share one Cloudflare address, so each is keyed by its
  `CF-Worker` zone.

## Posts that keep nothing of the rider

- **Telemetry:** a strict schema, at most 4 KiB. `Sec-GPC: 1` is dropped unread.
  Never log a body or an IP address. Validate before asking the limiter.
- **`/travel`:** the question and its answer are never cached, logged or repeated in
  an error ([the router's rules](../../AGENTS.md#the-router)).
- **`/v1/sharing`:** adds one to a monthly total. Where the `USAGE` dataset is bound,
  a feature count is also kept on its own for three months, with the time it arrived. A
  rough distance never is. Neither has an ID, an IP address or coordinates
  ([rules](../../../docs/flows/sharing.md#send-what-was-shared)).
- **`/search`:** the text is answered and not kept
  ([what is kept](../../../docs/domain/address-search.md#what-is-kept)).

## The map's files and the content packs

`/v1/basemap/` and `/v1/content/` keep each GET's answer in the Cache API, by file and
byte range ([`files.ts`](files.ts)). An answer over 8 MiB isn't kept, and a HEAD always
goes to storage.

<!-- files -->

Up: [service](../../AGENTS.md)

## Files, by the doc they follow

### [WhenBoat API](../../../docs/api.md)

- [app.ts](app.ts): Every route of the public API
- [data.ts](data.ts): Reads what a route answers from, once per request, and makes its JSON and ETag
- [files.ts](files.ts): Serves the files of the map under the Live boats tab, and the content packs the apps download
- [http.ts](http.ts): Response helpers shared by every API route: JSON bodies, error schema, CORS, ETag/If-None-Match handling
- [index.ts](index.ts): Workers entrypoint for whenboat-api, the public API: it hands the bindings to app.ts, which has the routes
- [limit.ts](limit.ts): Limits each client's uncached work on the API: a storage read, the vehicle-positions poller, a basemap range or content file, and a telemetry, sharing, travel…
- [params.ts](params.ts): Strict query/path parameter parsing

### [Address search](../../../docs/domain/address-search.md)

- [search.ts](search.ts): Answers POST /v1/regions/{region}/search with addresses, streets and places while a rider types

### [The router: travel times for a place a rider sets](../../../docs/domain/travel-router.md)

- [travel.ts](travel.ts): Answers POST /v1/regions/{region}/travel with routed travel between a point and a terminal

### [Live boats: where the boats are](../../../docs/flows/live-boats.md)

- [vessels.ts](vessels.ts): Answers `/vessels` (where the boats are) and `/boats` (the likely boat of each sailing) from the feeds the ingest Worker's poller stores (lib/live)

### [Helping improve WhenBoat: what a rider can share](../../../docs/flows/sharing.md)

- [sharing.ts](sharing.ts): Answers POST /v1/sharing, one feature count or one rough distance a rider chose to share

### [Telemetry: anonymous route counts](../../../docs/privacy/telemetry.md)

- [telemetry.ts](telemetry.ts): POST /v1/telemetry → Workers Analytics Engine

<!-- /files -->
