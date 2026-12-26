# Architecture

```
 operator GTFS ZIP ──┐                      ┌──────────── R2 (immutable, versioned) ────────────┐
 (sfbayferry.com)    │  whenboat-ingest     │ regions/sfbay/current.json   ← CAS pointer        │
 511 GTFS-RT ────────┼─ (cron; or GitHub ──►│ regions/sfbay/versions/<v>/{manifest,terminals,   │
 (later, w/ token)   │   Actions fallback)  │   days/YYYY-MM-DD}.json                           │
                     ┘                      │ regions/sfbay/realtime.json                        │
                                            └───────────────────────┬───────────────────────────┘
                                                                    │ read-only
                                                         whenboat-api (Worker, no secrets)
                                                                    │ GET /v1/… (ETag, CDN cache)
                       ┌──────────────────────────┬─────────────────┴───────────┬──────────────────────┐
                 iPhone/iPad/Mac             Android app                  Astro web board          Apple Watch
                 + widgets (App Group)       + widget (same files)        (localStorage cache)     (own cache; settings
                                                                                                    via WatchConnectivity)
                 └── each downloads manifest → day files → (realtime), caches them, and computes
                     every answer locally with its own engine, pinned by service/fixtures ──┘
```

Not drawn above: the other operators' timetables (Golden Gate Ferry, from
the District's own GTFS beside sfbayferry.com's; the Angel Island Tiburon
Ferry and the Treasure Island Ferry, transcribed by hand from the
schedules on their pages into `service/src/regions/transcribed/`); the
timetable snapshot and travel-time table bundled in every app and in
`web/public/data/`, so a fresh install answers offline; the Woodstock
builds (same engine, same data); whenboat.com (`web/site`), whose only server code is the beta
sign-up Worker (D1 and Cloudflare Email Service, never joined with app
data). Every surface the clients draw, from widgets to the Live Activity,
is in [surfaces.md](surfaces.md). The apps also download newer 3D models,
travel times, words, settings and rules:
[architecture-downloads.md](architecture-downloads.md).

## Principles

- **The service publishes data; clients compute.** Rider requests never
  trigger upstream fetches or unzip a feed, and they never compute a
  rider's answer. Everything the apps need fits in a few kilobytes per day
  of service.
- **Offline-first.** Clients keep a contiguous window of day files (about
  14 days). When the window runs out the app says **Timetable expired**. It
  never guesses.
- **Immutable versions plus a pointer.** Imports are content-addressed and
  idempotent. The pointer moves only after validation, by compare-and-swap,
  and never backwards. Cleanup claims a version in the pointer before deleting
  it, re-checks before every delete and stops half an hour after its claim, so
  it never removes a version that is, or becomes, current. The one residual
  case needs a single R2 delete request delayed past another run's takeover of
  a lapsed claim; `import --force` repairs it. Realtime writes are
  compare-and-swap too, and realtime.json records the newest feed it reflects
  per operator, so an older, overlapping poll never undoes a newer one
  ([data-pipeline.md](data-pipeline.md)).
- **One spec, three engines.** Swift, Kotlin and TypeScript each implement
  the leave-time rules natively. The hand-written JSON fixtures in
  `service/fixtures/` keep them identical. This is deliberate: there's no
  shared runtime library and no fifth "common" product.
- **No rider state on servers.** Trip memory, the trip decision, access
  times, pace and reminders stay on the device (location only in memory),
  and v1 sends nothing about the rider: no route counts (each platform's
  build flag is off). A later version may
  add an anonymous per-route daily count, opt-in only; see
  [privacy/telemetry.md](privacy/telemetry.md).

## Data shapes (see `service/contracts/openapi.yaml`)

| Object | Size (SF Bay Ferry) | Cache |
|---|---|---|
| Manifest | < 2 KB | 5 min + ETag |
| Terminal catalog | < 5 KB | 1 h |
| Day file (all trips for one service date) | ~20–40 KB raw, a few KB gzipped | immutable per version |
| Realtime overlay | small; only while an app is visible | 30 s |
| `/departures` (convenience board for one pair) | small | 60 s |

## Time

- Service dates and GTFS times are expanded into instants by the importer,
  using the noon-minus-12h rule in the agency zone. This handles times past
  24:00 and DST.
- Clients work in instants. They render wall-clock time in the terminal's
  zone and label it when the device is elsewhere.
- Every surface schedules one refresh at the next instant its text can
  change. Nothing ticks every second.

## Where things live

| Concern | Apple | Android | Web | Service |
|---|---|---|---|---|
| Engine | `WhenBoatKit/Engine.swift` | `core/…/engine/Answer.kt` (+ `AnswerParts.kt`) | `src/lib/engine/answer.ts` | (board builder only) |
| Offline board | `BoardBuilder.swift` | `core/…/engine/Board.kt` | `src/lib/engine/board.ts` | `src/lib/board.ts` |
| Local cache | `SnapshotStore` (App Group) | app files dir | localStorage | — |
| Reminders | `UNUserNotificationCenter` | `AlarmManager` + channel | page-open timer | — |

Every other concern, file by file: the `whenboat-feature` skill's
[platform map](../.agents/skills/whenboat-feature/references/platform-map.md).
