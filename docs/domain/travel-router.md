# The router: travel times for a place a rider sets

The travel-time table ([travel-time.md](travel-time.md)) answers on the
device for where the rider stands. The router answers for a place the rider
sets on a map, and for where they stand once they turn on
[`More exact times`](travel-time.md#more-exact-times): how long the walk, the ride and the drive are between that
point and a terminal, in either direction. It is a service, asked once per
place. The answer is kept on the device, and showing a leave time never asks
again.

WhenBoat's apps and the web board ask it about pins
([flow](../flows/arrive-by.md#ask-the-router)). Woodstock has no pins, and
asks only about where the rider is.

## The question

`POST /v1/regions/{region}/travel`
([contract](../../service/contracts/openapi.yaml)), with a JSON body:

```json
{ "terminal": "sf-ferry-building", "direction": "to", "point": "37.7895,-122.3965" }
```

- `direction=to` routes from the point to the terminal, `from` routes from
  the terminal to the point.
- `point` has exactly four decimals in each number, and both lie on a
  0.0005° grid: about 55 m north to south and 44 m east to west on the Bay.
  The client snaps the place to the grid before asking, so a finer position
  never leaves the device. A point off the grid is a `400`.
- The point must lie inside the area the router holds (`ROUTER_BBOX` in
  [`query.ts`](../../service/src/lib/router/query.ts): the Bay from 37.2° to
  38.5° north and 122.75° to 121.6° west). Outside it the answer is
  `404 not_covered`.

## The answer

Each of `walk`, `bike` and `drive` holds the `quickest` and the `slowest`
path among the terminal's points, in `seconds` and `meters`, or is `null`.

- The terminal's points are the travel table's access points
  (`access` in [`sfbay.ts`](../../service/src/regions/sfbay.ts)). Walks go to
  every gate, of every operator that boards there. Drives go to the one drive point. Bikes go to the terminal's
  bike points where it names them, otherwise to the drive point, and to the
  walk gates only where no road reaches the terminal: gates sit on piers and
  ramps the router can't ride, and a bike is wheeled from the street.
- The times are the router's own. Nothing is added: no walk from a gate's
  entrance to the boat, no drop-off or parking, no boarding line, no traffic.
  Drives are free-flow.
- No path uses a ferry, and no point snaps onto a ferry line. Tiburon to
  Angel Island is `null` in every mode.
- A mode is `null` where the terminal has no point for it (driving to Angel
  Island), where no path exists, where no road or path lies within 500 m
  of the point, or where the terminal is too far: over 10 km in a straight
  line for a walk, 30 km for a bike (`REACH_M`). Longer ones take seconds to
  search and nobody goes that way.
- Walks to Angel Island are searched outward from its dock. A search
  that can't cross the water then ends at the shore, not after the whole
  mainland.
- `drive` is `null` where the path crosses a toll bridge, as in the table: rush
  hour there can run several times the free-flow time. The boxes are the
  table's (`bridges` in [`sfbay.ts`](../../service/src/regions/sfbay.ts)), held
  against the line of the path the router found.
- `router` names the software, its version and when its road network was
  built. `attribution` is `© OpenStreetMap contributors`, shown wherever an
  answer is shown.

## From an answer to minutes

The clients turn an answer into the one number the leave time counts. The
travel table still gives the terminal's own allowances. Fixtures: `routed` and
`question` in `service/fixtures/arrive/cases.json`.

| Way | The most it takes, from `slowest` | What a quick rider can't beat, from `quickest` |
|---|---|---|
| `walk` | `meters` + 40, at 4 km/h | `meters` at 6 km/h |
| `bike` | `seconds` × 1.2, + 20 s | `seconds` × 0.7 |
| `drive` | `seconds` × 2 when the path averages 55 km/h or more; else × 1.2 up to 10 minutes, rising to × 1.6 at 20 | `seconds` × 0.7 |

- A walk over 15 km or a ride over 45 km counts as no path: it is the way
  around the Bay.
- The most is rounded up to a whole minute, the least down.
- The 40 m and 20 s are for the point's grid: the pin is up to that far from
  the point asked about.
- The drive's factors are the travel table's
  ([travel-time.md](travel-time.md)).
- To both are added the table's allowances for the terminal: the crossing for a
  walk, boarding and the crossing for a bike, parking and the approach for a
  drive. A drive after the ferry is a ride, with 5 minutes to be picked up.
- The rider's pace moves the result between the two, as for the table
  ([pace](leave-time.md)). It is never under a minute.

When the pins are asked about, and how long an app waits:
[arrive-by.md](arrive-by.md#what-is-asked-about-a-place).

## How it runs

```
client ── POST /travel ──▶ whenboat-api ── ROUTER binding ──▶ whenboat-router ──▶ Valhalla container
                           (checks, limits)                   (Durable Object)     (OpenStreetMap network)
```

- **The API** ([`travel.ts`](../../service/src/api/travel.ts)) checks the
  question, counts it against the client's rate limits and asks the router
  Worker through a service binding. Without the binding the route answers
  `404`.
- **The router Worker** ([`router/index.ts`](../../service/src/router/index.ts))
  has no public address. Its Durable Object starts the container on the
  first question, waits for it to answer, and stops it two minutes after the
  last one. A question that arrives while it is stopped waits for the start.
  It sends one `/route` request per terminal point and mode.
- **The image** ([`router/Dockerfile`](../../service/router/Dockerfile)) is
  [Valhalla](https://github.com/valhalla/valhalla) 3.9.3 with the Bay's road
  network, cut from Geofabrik's Northern California OpenStreetMap extract
  while the image is built. The container has no internet access and
  downloads nothing when it runs. A newer map means building the image again.

## How much it answers

Two limits hold on top of the API's own
([api.md](../api.md#rate-limit)).

- **Per client:** 20 questions a minute (`TRAVEL_LIMIT` in
  `service/wrangler.api.jsonc`), keyed like the API's limit. Over it:
  `429` with `Retry-After: 60`. Cloudflare's count is approximate and lags,
  so a quick burst gets well past 20: it slows heavy use, and the daily
  number is the cap.
- **For everyone:** 5,000 questions per UTC day and region
  (`DAILY_QUESTIONS` in [`cap.ts`](../../service/src/lib/router/cap.ts)),
  counted by the router's Durable Object, which keeps only the day and the
  number. Over it: `503`, with `Retry-After` counting down to midnight UTC,
  and the container is neither asked nor started. A question that then
  fails still counts.

A client that meets either falls back on the travel-time table.

## What is kept

Nothing keeps a question or its answer on the service.

- The question comes in the request's body, never in the URL: Cloudflare's
  request analytics and Workers Logs keep URLs.
- No cache holds an answer. A key made from the question, hashed or not,
  would give the place away: the grid has few enough points to try them all.
  The client keeps the answer and doesn't ask the same question twice.
- Neither Worker logs a question. An error logs only its message, and an
  error answer never repeats the point. Production's Workers Logs are off.
- Valhalla prints a line per request with its path (`POST /route`) and time,
  and no body.
- The day's number is one count for everyone. The rate limits use the
  client's IP address as their key for a minute, and nothing stores or logs it.

## Watching it

Both Workers count how the router is used and how its container is doing, by
day, in Analytics Engine
([`use.ts`](../../service/src/lib/router/use.ts)). The admin API reads the
counts (`GET /admin/v1/router`), and the dashboard's Travel times page shows
them ([admin.md](../platforms/admin.md)).

| Counted | By | What it is |
|---|---|---|
| `answered`, `nothing` | router | An answer with a path, or with none in any mode, and how long it took |
| `failed` | API | A question the router gave no answer to (a `503`) |
| `started`, `notStarted` | router | The container starting, and how long that took |
| `running` | router | The container's time, with the two minutes before it stops |
| `memory` | router | The container's memory in use, read at most once a minute after an answer |

A count holds no part of a question: no point, terminal or direction. The
Durable Object keeps one time, up to when the container's time is counted.

## Checking the answers

`npm run router:check` ([`router-check.ts`](../../service/tools/router-check.ts))
asks a router on the same machine the Worker's questions from points about
1 km around every terminal, both ways, and lists what to look at: a mode
with no path where the walk has one, and a ride or drive several times the
walk. Results: [testing.md](../testing.md#service).

## Turning it on

Deploying is the owner's step ([operations.md](../operations.md#the-router)).
Staging's and production's APIs each have the `ROUTER` binding to their own
router. The pull request previews' have none, so `/travel` answers `404`
there.

<!-- files -->

## Code that follows this page

- **Apple:** [PlaceRouter.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/PlaceRouter.swift), [Routed.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Routed.swift)
- **Android:** [PlaceRouter.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/PlaceRouter.kt), [PlaceRoutes.kt](../../android/app/src/main/kotlin/dev/whenboat/app/trips/PlaceRoutes.kt), [Routed.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Routed.kt)
- **Web:** [TravelPage.tsx](../../web/admin/app/TravelPage.tsx), [router.ts](../../web/admin/lib/router.ts), [router.ts](../../web/src/lib/client/router.ts)
- **Service:** [admin-router.ts](../../service/src/push/admin-router.ts), [cap.ts](../../service/src/lib/router/cap.ts), [index.ts](../../service/src/router/index.ts), [query.ts](../../service/src/lib/router/query.ts), [router-check.ts](../../service/tools/router-check.ts), [travel.ts](../../service/src/api/travel.ts), [use.ts](../../service/src/lib/router/use.ts)

<!-- /files -->
