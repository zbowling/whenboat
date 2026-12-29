# The router: travel times for a place a rider sets

The travel-time table ([travel-time.md](travel-time.md)) answers on the
device for where the rider stands. The router answers for a place the rider
sets on a map: how long the walk, the ride and the drive are between that
point and a terminal, in either direction. It is a service, asked once per
place. The answer is kept on the device, and showing a leave time never asks
again.

No app or site calls the router. The service side is built: the contract,
the API route, the router Worker and its image. What a client does with an
answer (the band, the allowances, the wording) is not specified.

## The question

`GET /v1/regions/{region}/travel?terminal={slug}&direction=to|from&point={lat},{lon}`
([contract](../../service/contracts/openapi.yaml)).

- `direction=to` routes from the point to the terminal, `from` routes from
  the terminal to the point.
- `point` has exactly four decimals in each number, and both lie on a
  0.0005° grid: about 55 m north to south and 44 m east to west on the Bay.
  The client snaps the place to the grid before asking, so a finer position
  never leaves the device and nearby places share one cached answer. A point
  off the grid is a `400`.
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
- Toll bridges are not marked. The table reads a drive over one as no
  estimate; the router routes over it.
- `router` names the software, its version and when its road network was
  built. `attribution` is `© OpenStreetMap contributors`, shown wherever an
  answer is shown.

## How it runs

```
client ── GET /travel ──▶ whenboat-api ── ROUTER binding ──▶ whenboat-router ──▶ Valhalla container
                           (checks, cache, limit)             (Durable Object)     (OpenStreetMap network)
```

- **The API** ([`app.ts`](../../service/src/api/app.ts)) checks the
  question, answers from the Cache API when it holds the same question, and
  otherwise asks the router Worker through a service binding. An answer is
  cached for a day (`public, max-age=86400`) under the normalized question.
  Only a cache miss counts against the client's rate limits. Without the
  binding the route answers `404`.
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
([api.md](../api.md#rate-limit)). Neither counts an answer from the edge
cache.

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

The Cache API keeps an answer for a day under its URL, which holds the
terminal, the direction and the point. Nothing else stores a question, and
neither Worker logs one: an error logs only its message, and Workers Logs
leave out query strings (`redact_query_string`).

## Watching it

Both Workers count how the router is used and how its container is doing, by
day, in Analytics Engine
([`use.ts`](../../service/src/lib/router/use.ts)). The admin API reads the
counts (`GET /admin/v1/router`), and the dashboard's Travel times page shows
them ([admin.md](../platforms/admin.md)).

| Counted | By | What it is |
|---|---|---|
| `answered`, `nothing` | router | An answer with a path, or with none in any mode, and how long it took |
| `cached` | API | An answer from the Cache API |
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
