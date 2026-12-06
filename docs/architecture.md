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
- **No rider state on servers.** Commutes, access times, stopwatch samples
  and reminders stay on the device, and v1 sends nothing about the rider:
  no route counts (each platform's build flag is off). A later version may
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
| Engine | `WhenBoatKit/Engine.swift` | `core/…/Engine.kt` | `src/lib/engine/answer.ts` | (board builder only) |
| Offline board | `BoardBuilder.swift` | `core/…/BoardBuilder.kt` | `src/lib/engine/board.ts` | `src/lib/board.ts` |
| Local cache | `SnapshotStore` (App Group) | app files dir | localStorage | — |
| Reminders | `UNUserNotificationCenter` | `AlarmManager` + channel | page-open timer | — |
