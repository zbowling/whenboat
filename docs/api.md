# WhenBoat API

Public, read-only HTTPS + JSON. No accounts, keys or cookies. Clients download
timetable data and compute leave times on the device; the API never computes a
rider's answer and never fetches upstream data while serving a request.

- Contract (source of truth): [`service/contracts/openapi.yaml`](../service/contracts/openapi.yaml)
- Implementation: [`service/src/api/`](../service/src/api/) — `app.ts` routes, `telemetry.ts`
- A client ignores fields it doesn't know, so a `/v1` response can gain one. The indexes of the downloaded packs follow the same rule ([api-downloads.md](api-downloads.md#what-every-index-has)).
- Base URLs: `http://localhost:8787` (local, `npm run dev`), `https://api.whenboat.com` (production). Staging runs on its workers.dev URL. The production Worker route (`service/wrangler.api.jsonc`), the contract's `servers` and every release client (`apple/Config/Base.xcconfig` `WB_API_BASE`, `android/gradle.properties` `whenboat.apiBase.release`, `web/src/data/domains.json` `apiBase`) must name the same host; `service/test/unit/config.test.ts` fails when they drift.

## Quick tour

```sh
API=http://localhost:8787        # or https://api.whenboat.com
curl -s $API/health
curl -s $API/v1/regions
curl -s $API/v1/regions/sfbay/manifest
curl -s $API/v1/regions/sfbay/terminals
curl -s $API/v1/regions/sfbay/days/2026-12-07                        # current version
curl -s "$API/v1/regions/sfbay/versions/<version>/days/2026-12-07"     # immutable; <version> from manifest.links.day
curl -s "$API/v1/regions/sfbay/departures?from=sf-ferry-building&to=alameda-seaplane&date=2026-12-07&days=2"
curl -s $API/v1/regions/sfbay/realtime
curl -s $API/v1/regions/sfbay/alerts
curl -s -o /dev/null -w '%{http_code}\n' -H 'If-None-Match: "<etag>"' $API/v1/regions/sfbay/manifest   # 304
curl -s -X POST $API/v1/telemetry -H 'Content-Type: application/json' \
  -d '{"schema":1,"platform":"web","appVersion":"0.1.0","events":[{"type":"route","region":"sfbay","from":"oakland","to":"sf-ferry-building","source":"browse"}]}'
```

Local data comes from `npm run demo:seed` (synthetic demo feed, `schedule.synthetic: true`).

## Endpoints

| Path | What | Cache-Control | Errors |
|---|---|---|---|
| `GET /health` | `ok` / `degraded` / `unavailable` per region, coverage end, realtime status. No diagnostics. | `no-store` | 503 when every region is unavailable (or on an internal error: `{"status":"unavailable","regions":[]}`) |
| `GET /v1/regions` | Regions this deployment serves (env `REGIONS`). | `public, max-age=3600` | 503¹ |
| `GET /v1/regions/{r}/manifest` | Current version, coverage, provenance, realtime status, operators/attribution, links. Poll ~4×/day with `If-None-Match`. | `public, max-age=300, stale-while-revalidate=3600` | 404, 503 |
| `GET /v1/regions/{r}/terminals` | Terminal catalog with `destinations` and `retired`. | `public, max-age=3600` | 404, 503 |
| `GET /v1/regions/{r}/versions/{v}/days/{date}` | Every trip on one service date. Immutable. Each stop carries `stopSequence` (GTFS `stop_sequence`) from importer 2 on; older versions omit it. From importer 3 the list also holds stay-aboard through trips: two-stop trips with a derived `tripId` (`{A}+{B}`, or `{A}+{B}@{seqA}-{seqB}`) whose stops have no `stopSequence` ([data-pipeline.md](data-pipeline.md#stay-aboard-through-trips)). | `public, max-age=31536000, immutable` | 404 `not_found` / `not_covered`, 503¹ |
| `GET /v1/regions/{r}/days/{date}` | Same, current version. | `public, max-age=300` | 404, 503 |
| `GET /v1/regions/{r}/departures?from&to[&date][&days]` | Board for one pair, built with the clients' algorithm (`fixtures/boards`) plus the realtime overlay. `dates[].status` is per pair: a covered `service` day with no trip for the pair is `noService`. `date` defaults to today in the region zone; `days` 1–8, default 2. | `public, max-age=60` | 400, 404, 503 |
| `GET /v1/regions/{r}/realtime` | Normalized trip updates + alerts. `status: none` = no live data configured. | `public, max-age=30` | 404, 503¹ |
| `GET /v1/regions/{r}/trips` | The same document, for clients that show its 511.org credit; the manifest's `links.trips` says when to read it. | `public, max-age=30` | 404, 503¹ |
| `GET /v1/regions/{r}/vessels` | Live boat positions: the operator's GTFS-realtime vehicle positions (Swiftly), each joined to the published sailing it reports, or the one it is [still finishing](flows/live-boats.md#keep-the-sailing-until-the-boat-docks) (`trip.from`, `to`, `nextStop`, `nextStopGate` (the gate it arrives at there, where the terminal has gates), `routeName`, the route by the terminals it serves, since the feeds name no routes, and `routeColor`: the water shuttle's yellow, San Francisco Bay Ferry's routes in shades of blue, from `vessels.colors`), whether it is docked (`at`), and every terminal's position, with the places boats tie up out of service that aren't terminals (`kind: yard`, from `vessels.yards`: WETA's maintenance facility at Alameda Point, and the Bay Ship & Yacht shipyard beside Main Street Alameda). A docked boat with no trip, alone at its terminal, gets `nextSailing`: that terminal's next sailing within 30 min that no boat reports (not a claim that the boat runs it). `event` marks special event service, which the timetable doesn't have: a boat with neither, at a dock used for events only (`vessels.eventDocks`) or seen at one within 90 min ([flow](flows/live-boats.md#recognize-special-event-service)). A boat known by AIS (Golden Gate Ferry's) has it only while it is at the dock. `facts` is the boat itself (people, bikes, class, year, service speed, builder, name), null when it isn't in the fleet list ([data-pipeline.md](data-pipeline.md#boat-facts)). Golden Gate Ferry's boats (`vessels.ais`) are added from their own broadcasts (AIS, through Open Waters), since its feed has no boats: their sailing is worked out from the timetable ([flow](flows/live-boats.md#work-out-the-sailing-of-a-boat-that-reports-none)), and a report is often several minutes old, so clients show each boat's age. They need `OPENWATERS_TOKEN` on the ingest Worker, are fetched at most every `vessels.ais.pollSeconds` (60 s) by the same poller, and are stored at `regions/{r}/live/ais.json`. The status is `live` while either source is. `sky` is the cloud cover at one airport (`vessels.sky`, National Weather Service, `GET api.weather.gov/stations/{station}/observations`, the newest of the last 12 that has cloud layers), fetched at most every 15 min by the same poller and stored at `regions/{r}/live/sky.json`; it is left out when the last report is over 2 h old ([flow](flows/live-boats.md#show-the-sky-as-it-is)). Clients list boats by route. `status`: `live`, `unavailable` (the last fetch or the newest report over 300 s old) or `off` (no feed stored yet: no `SWIFTLY_API_KEY` on the ingest Worker, or Swiftly has refused every request so far). Read from R2 like every route: on a cache miss the route asks the ingest Worker's one poller (a Durable Object, the only caller of Swiftly), which fetches at most every `vessels.pollSeconds` (10 s) while riders ask, stops `vessels.idleSeconds` (60 s) after the last request, and stores the feed at `regions/{r}/live/vehicles.json`. A request that finds a fetch due waits for it. | `public, max-age=10` | 404, 503¹ |
| `GET /v1/regions/{r}/boats` | The boat likely to run each unfinished sailing, for the timetable's `Likely boat` column: `serviceDate`, `tripId`, `name`, `basis` (`reported`, `run` or `dock`), and the most `people` and `bikes` it carries (null when the boat isn't in the fleet list). Sailings with no evidence are left out. `status` as for `/vessels`; `sailings` is empty unless it is `live`. A miss asks the poller for one fetch when the last is `vessels.boatsSeconds` (60 s) old, and never starts its loop. The rule: [flows/likely-boat.md](flows/likely-boat.md). | `public, max-age=30` | 404, 503¹ |
| `GET /v1/regions/{r}/parking` | The parking lots at the terminals: spaces, price rules by date, and `live` counts where a sensor or gate measures them, each good until its `liveUntil`. `garages` are the ones that validate a rider's ticket. Region-wide; clients match a lot to a terminal on the device. Where a deployment has parking off it is a 404 and `manifest.links.parking` is absent. The web board and the iPhone, iPad, Mac and Android apps ask for it where the manifest lists it; Woodstock never does. The rules: [domain/parking.md](domain/parking.md). | `public, max-age=60` | 404, 503¹ |
| `GET /v1/regions/{r}/busy` | How full each boat usually is: the people and bikes on board on the last four to eight counted trips of each departure and weekday, and the boat size that ran most often. Past counts, never live. Region-wide; clients match a trip to a sailing on the device. A 404 where a deployment has it off or holds no counts; `manifest.links.busy` is absent where it is off. The rules: [flows/how-full.md](flows/how-full.md). | `public, max-age=3600` | 404, 503¹ |
| `GET /v1/basemap/{file}` | The map under the Live boats tab: `sfbay-{hash}.pmtiles` (named by its content, cached for a year; a PMTiles extract of the Bay from the Protomaps OpenStreetMap build, z0–13), `style-light.json` / `style-dark.json` (MapLibre styles whose URLs say `{api}` for the client's API base) and `fonts/{fontstack}/{range}.pbf`. Built and uploaded by `npm run basemap` (`tools/basemap.ts`) into the bucket's `basemap/`. A single `Range: bytes=a-b` gets `206` with `Content-Range`. | the archive `public, max-age=31536000, immutable`; styles `max-age=300`; glyphs `max-age=86400` | 404, 416 |
| `GET /v1/content/bay/2.json` | The index of the newest [Bay pack](domain/content-packs.md#the-bay-pack), format 2. | `public, max-age=300` | 404 (none published), 503 |
| `GET /v1/content/regions/{region}/1.json` | The index of a region's newest [region pack](domain/content-packs.md#the-region-pack), format 1. | `public, max-age=300` | 404 (none published), 503 |
| `GET /v1/content/app/1.json` | The index of the newest [app pack](domain/content-packs.md#the-app-pack), format 1. | `public, max-age=300` | 404 (none published), 503 |
| `GET /v1/content/files/{sha256}.deflate` | One file of a pack as raw DEFLATE, named by the SHA-256 of the inflated file. All four in detail: [api-downloads.md](api-downloads.md). | `public, max-age=31536000, immutable` | 404, 503 |
| `POST /v1/regions/{r}/travel` with `{terminal, direction, point}` | Routed walk, bike and drive between a point on the 0.0005° grid and a terminal's boarding points, `to` or `from` it: the quickest and the slowest point per mode in seconds and meters, `null` where there is no path, or the drive crosses a toll bridge. The apps and the web board ask once per place a rider sets and, with `More exact times` on, about where the rider is. Answers 404 where the deployment has no router. See [the router](domain/travel-router.md). | `no-store` | 400, 413, 404 (also `not_covered`: the point is outside the router's area), 503 |
| `POST /v1/regions/{r}/search` with `{text}` | Addresses, streets and places for a text being typed, best first, at most six, each with its point ([domain/address-search.md](domain/address-search.md)). Nothing is kept. | `no-store` | 400, 404 (also where the deployment has no index), 413, 503 |
| `GET /v1/regions/{r}/alerts` | Operator alerts (`source: operator`, only with realtime) and WhenBoat advisories (`source: whenboat`) for the whole region. Served with or without realtime and without a timetable snapshot. Also `manifest.links.alerts`. See [Alerts and advisories](#alerts-and-advisories). | `public, max-age=30` | 404, 503¹ (also for an unreadable advisories document) |
| `POST /v1/telemetry` | Anonymous route counter (below). | — | 400, 413, 503¹ |
| `POST /v1/sharing` | One feature count or one rough distance from a rider who chose to share it ([flows/sharing.md](flows/sharing.md#send-what-was-shared)). Adds one to a monthly total in D1 (binding `SHARING`, `service/migrations-sharing/`). With the `USAGE` binding (staging and production), a feature count is also one data point in Analytics Engine, kept three months with its arrival time; a rough distance never is. No ID, IP address or geography. Without either binding it checks the body and keeps nothing. | — | 400, 413, 503¹ |

`HEAD` works wherever `GET` does. `OPTIONS` answers CORS preflight.

¹ Every route can answer `503 unavailable` (with `Retry-After: 300`, CORS headers and `no-store`) when something on our side fails unexpectedly, such as storage being unreachable. Clients treat it like any other 503: keep using cached data and retry later. The message never includes internal details.

## Time and dates

- Instants are RFC 3339 with the region's offset at that instant, e.g. `2026-12-07T17:20:00-08:00`.
- Dates are **service dates** in the region zone. A GTFS trip at `24:30` on service date D departs at 00:30 on D+1 and is listed under D.
- GTFS times count from "noon minus 12 h" on the service date, so on DST change days times before 02:00 shift by an hour (e.g. `00:30` on 2027-03-14 is `2027-03-13T23:30:00-08:00`). This is the GTFS rule, not a bug.
- Ranges are `[start, end)`. `coverage.end` and health's `coverageEnd` are the first date **not** covered.

## Empty vs unknown

| Situation | Response |
|---|---|
| Covered date, no sailings (holiday) | 200, `status: noService` |
| Covered date, the region runs boats but none for this pair (the water shuttle on a Monday) | day files: `status: service` (region-wide); `/departures`: `dates[].status: noService` (per pair) |
| Date outside coverage | day files: `404 not_covered`; boards: `dates[].status: notCovered` |
| Several operators, a date only some of them cover | day files: 200 with the covering operators' trips (`schedule.coverage` is the union; each operator's own range is in `schedule.operators[]`); boards: `notCovered` for a pair whose operators don't all cover it, and the board's `schedule.coverage` and `schedule.operators` are the pair's ([leave-time.md](domain/leave-time.md#several-operators)) |
| A date past the end of an operator's feed calendar, carried forward from its standing weekly pattern | 200 like any covered date, and marked: `schedule.operators[].carriedForwardFrom`, `DayFile.carriedForward`, boards `dates[].carriedForward: true` (data-pipeline.md "Standing schedules") |
| No valid snapshot ever published (or production asked to serve synthetic data) | `503 unavailable` + `Retry-After: 300` |
| Temporary internal error (e.g. storage unreachable) | `503 unavailable` + `Retry-After: 300` |
| No realtime configured | 200, `status: none` (not "on time") |
| No advisories and no realtime | `/alerts`: 200, `observedAt: null`, `alerts: []` |

## Realtime semantics

- `fresh` only when the upstream feed's own header timestamp (`observedAt`) is within 600 s; a successful fetch alone never counts. Status is recomputed on every request. An `observedAt` more than 60 s in the future is never `fresh`; the poller rejects such feeds (including timestamps sent in milliseconds) and never publishes them.
- `fetchedAt` is when WhenBoat polled; `observedAt` is the upstream observation time.
- `unavailable`: upstream kept failing and the last observation is too old. Predictions are dropped and alerts kept. Explicit cancellations and skipped stops are kept for their dated sailing until a poll finds its last scheduled call has passed or a newer accepted feed replaces them (no poll runs during backoff or overnight, so a kept change can outlive its sailing until the next poll; it only ever describes a departure that has left), so a cancelled sailing never reads as running again just because 511 went down. Clients and `/departures` apply them as usual (a missing update is not a reinstatement).
- Joins use (service date, trip id) only. Unknown or ambiguous trips are ignored. `CANCELED`/`DELETED` trips → `cancelled`; `SKIPPED` stops → `skipped: true`.
- Stay-aboard through trips have their own entries, derived from the two feed trips they join: cancelled when either is, the first trip's estimate or skip at the boarding stop, the second's at the alighting stop. Clients join them like any trip.
- Each stop update lands on one visit of the trip: by `stop_sequence` when it agrees with `stop_id` (so a trip that calls at a terminal twice gets each update on the right call), otherwise by `stop_id` searching forward from the previous match. `stop_sequence`-only updates (allowed by GTFS-RT) work against day files that carry `stopSequence`.
- Known limit: `realtime.trips[].stops[]` has no visit index, so client board builders (and `/departures`) still join a terminal's first visit. Only matters for trips that revisit a terminal; none do in the fixtures or the demo feed (not checked against the live SF Bay Ferry feed).
- Alerts never change predictions or trip status.

## Alerts and advisories

Rules and client behavior: [domain/advisories.md](domain/advisories.md) (pinned by `service/fixtures/advisories`; the service passes its `serve` cases). Posting one: [operations.md](operations.md#posting-an-advisory).

- `/alerts` covers the whole region; clients filter by route and terminal on the device, so the service never learns which route anyone views. Operator alerts come first, in realtime-document order, plus `source: "operator"`. Advisories follow by `id`, with `source: "whenboat"` and `updatedAt`. Clients must not rely on the order.
- `suspensions` lists the routes the operator's own alerts call suspended, and until when ([domain/suspensions.md](domain/suspensions.md)). The poller keeps it, so an alert that goes early stays `unconfirmed` until its stated end.
- Advisories live in `regions/{r}/advisories.json` in the API's bucket, written by `npm run advisory` and by the [admin API](operations.md#admin-api). The API re-validates the document on every read (it's cached for 30 s), re-renders instants in the region's offset, and leaves out `createdAt`.
- At serve time the API drops advisories whose every period has ended (`end ≤ now`) and keeps ones that start later, so offline clients show them on time. The ETag changes when one drops out.
- A document that's unusable as a whole answers `503 unavailable` with `Retry-After: 300`. That covers invalid JSON, a non-object, `schema` ≠ 1, the wrong `region`, a non-array `advisories` or unknown top-level fields. It's never an empty 200, so clients keep their cached advisories. The log line is `advisories (sfbay): <reason>; answering 503`.
- An invalid item inside a valid document is dropped, and its id is logged (`advisories (sfbay): dropped <id>: <rules>`), never its text. For a repeated id, the first item wins. At most 20 are served. A missing object means no advisories (200).
- Advisories are banners only. They never appear in `/realtime`, in `/departures` boards or in `sailing.alertIds`, and they never change predictions or trip status.

## Validation and errors

Errors are `{"error":{"code","message"}}` with `Cache-Control: no-store` and CORS headers. Codes:
`bad_request`, `not_found`, `not_covered`, `range_too_large`, `unavailable`, `payload_too_large`, `rate_limited`.

- Unknown, repeated or empty query parameters → 400. Endpoints without parameters reject any.
- Region and terminal ids are lowercased, then must match `^[a-z0-9][a-z0-9-]{0,62}$`.
- `days` > 8 → 400 `range_too_large`; `date` more than 8 days outside coverage → 400 `range_too_large`.
- Unknown terminal → 404 `not_found`; `from == to` → 400.
- Wrong method → 405 (`bad_request` body, `Allow` header).

## Caching and validators

- Every response has an `ETag`; `If-None-Match` (weak comparison, lists, `*`) → 304 with no body.
- Day files and terminal catalogs use the stored object's content hash; other responses hash their body. `/departures` excludes `generatedAt` from its ETag so an unchanged board revalidates.
- The API keeps a Cache API copy per data center keyed by the **normalized** request (lowercased ids, sorted parameters, defaults filled — `?to=B&from=A` and `?from=a&to=b&days=2&date=<today>` share one entry). Errors are not cached.
- `/days/{date}` (alias) can lag a new version by up to 5 minutes; the body's `schedule.version` says which version it is.
- `/v1/basemap/` and `/v1/content/` keep each answer to a GET in the same cache, keyed by file and byte range (`?range=a-b`), since every reader asks for the same ones. A range is stored as a 200 and answered as a 206 again. Whole files over 8 MiB aren't kept, and a `HEAD` always goes to storage.

## Rate limit

The API limits each client's uncached work: a request that misses the edge cache and reads storage (basemap and content files included) or asks the vehicle-positions poller, and each accepted post to `/telemetry`, `/sharing`, `/travel` or `/search`, which is never cached. `/health` always counts. Answers from the edge cache never count, so riders behind one address (a ferry's Wi-Fi, a carrier's NAT) share cached answers freely.

- Workers rate limiting binding `API_LIMIT` (`service/src/api/limit.ts`), keyed by `CF-Connecting-IP`: an IPv4 address as it is, an IPv6 address cut to its /64. The address is the key only, never stored or logged.
- Production and staging (and pull request previews): 200 uncached requests per 60 s per client, in each Cloudflare location. Local development: 1,000. The counts are approximate and per location ([Cloudflare's rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)).
- `/travel` has a second, smaller allowance (`TRAVEL_LIMIT`: 20 per 60 s), and the router behind it answers 5,000 questions a day in all, then `503` until midnight UTC ([domain/travel-router.md](domain/travel-router.md#how-much-it-answers)).
- Over the limit, any route answers `429 rate_limited` with `Retry-After: 60`, CORS and `no-store`. Clients treat it like a 503: keep using cached data and retry later. The web board waits `Retry-After`.
- Requests that fail before any work (400, 413, unknown routes, preflight, a malformed `Range`), telemetry sent with `Sec-GPC: 1` and requests without `CF-Connecting-IP` (an internal caller over a service binding) aren't counted. If the limiter itself fails, the request goes through.
- A Worker's request from another zone arrives from Cloudflare's one Workers address (`2a06:98c0:3600::103`) with `CF-Worker` naming its zone. Those are keyed per zone (`worker:<zone>`), so one zone's Workers can't use up another's allowance. WhenBoat's own zones (`whenboat.app`, `whenboat.com`: the MCP server, the web board, whenboat.com) aren't limited, because the MCP server answers many people from that one address.
- Raw request volume, cached or not, is for the zone's WAF rate limiting rule in front of the Worker ([operations.md](operations.md#abuse-and-rate-limits)).

## Telemetry

`POST /v1/telemetry` with `Content-Type: application/json` (or `text/plain`), body ≤ 4 KiB, matching `TelemetryBatch` exactly (no extra fields, 1–8 events, slugs only, region must be served). Returns 204.

- `Sec-GPC: 1` → 204 and the request is discarded unread.
- Stored as one Workers Analytics Engine data point per event: blobs `type, region, from, to, source, platform, appVersion, country, region/state, city`; double `1`; index `region`.
- Geography comes from Cloudflare's edge geolocation; precision via env `TELEMETRY_GEO_PRECISION` = `country` | `region` | `city` (default `city`; unknown values fall back to `country`). The IP address and the body are never stored or logged.
- Without the `TELEMETRY` binding (local dev) requests are validated and dropped.

## Production guarantees

- Production (`ENVIRONMENT=production`) never serves a `synthetic: true` version: the region answers 503 and versioned day files 404.
- When imports fail, the last valid snapshot keeps being served; `/health` turns `degraded` and `coverage.end` in the manifest shows when data runs out.

<!-- files -->

## Code that follows this page

- **Android:** [Api.kt](../android/app/src/main/kotlin/dev/whenboat/app/data/Api.kt)
- **Web:** [api.ts](../web/src/lib/client/api.ts), [basemap.ts](../web/src/lib/client/basemap.ts), [contract.ts](../web/src/lib/client/contract.ts)
- **Service:** [app.ts](../service/src/api/app.ts), [basemap.ts](../service/tools/basemap.ts), [bytes.ts](../service/src/lib/bytes.ts), [data.ts](../service/src/api/data.ts), [files.ts](../service/src/api/files.ts), [http.ts](../service/src/api/http.ts), [index.ts](../service/src/api/index.ts), [limit.ts](../service/src/api/limit.ts), [params.ts](../service/src/api/params.ts), [time.ts](../service/src/lib/time.ts), [types.ts](../service/src/lib/types.ts)

<!-- /files -->
