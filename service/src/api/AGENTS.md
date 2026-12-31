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
