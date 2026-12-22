# Timetable data: an answer with no signal

**The rider's question.** "Will it work on the dock with one bar?" The apps
answer from a timetable on the device. The service only publishes files.

**What goes in.** The timetable shipped with the app, the published manifest
and day files, and the realtime document when the operator has one.

```mermaid
flowchart LR
  I[Service imports and publishes] --> S[Sync]
  B[Timetable shipped with the app] --> C[Files on the device]
  S --> C
  C --> D[Build the board for the pair]
  R[Realtime document] --> O[Lay realtime over it]
  D --> O
  O --> A[The answer]
```

Full rules: [leave-time.md, "Boards"](../domain/leave-time.md#boards-offline)
and [data-pipeline.md](../data-pipeline.md). Fixtures:
`service/fixtures/boards/`, `operators/`, `stay-aboard/`, `feeds/`.

## Steps

### Publish the timetable

The service turns the operators' feeds into a manifest, a terminal catalog
and one file per day, named by their content. A bad feed never replaces a
good timetable.
[Rules](../data-pipeline.md#publishing-libpublishpublishts).
Not on: Web, Apple, Android. Clients only read what is published.

<!-- code -->
- Service: `runStaticImport` in [static-import.ts](../../service/src/lib/pipeline/static-import.ts); `publishSnapshot` in [publish.ts](../../service/src/lib/publish/publish.ts)
<!-- /code -->

### Start from the bundled copy

Every client ships with a timetable, so the first launch answers offline.
After an app update, a bundled timetable newer than the saved one replaces
it. The apps remember the bundle they installed: once the service has
replaced it, that one never comes back, so a service rollback holds. On the
web what the service sent always wins, and the bundle only fills days it
lacks.

The apps differ in one way: Apple also asks that the bundle covers today.
Rules: [Apple](../platforms/apple.md#data-flow),
[Android](../platforms/android.md#bundled-snapshot).

<!-- code -->
- Web: `withSnapshot` in [snapshot.ts](../../web/src/lib/client/snapshot.ts)
- Apple: `installIfNeeded` in [BundledTimetable.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BundledTimetable.swift)
- Android: `bundleAction` in [BundledTimetable.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/BundledTimetable.kt); `installBundledLocked` in [TimetableRepository.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/TimetableRepository.kt)
<!-- /code -->

### Sync the timetable

A sync asks for the manifest, then only the day files it lacks: today's, the
week ahead, and yesterday's for boats after midnight. A failure
keeps what is cached. [Rules](../api.md#caching-and-validators).

<!-- code -->
- Web: `wantedDates` in [cache.ts](../../web/src/lib/client/cache.ts); `run` in [sync.ts](../../web/src/lib/client/sync.ts)
- Apple: `performRefresh` in [Sync.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Sync.swift)
- Android: `wantedDates`, `sync` in [TimetableRepository.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/TimetableRepository.kt)
<!-- /code -->

### Read the realtime document

The realtime document is fetched only while someone is looking, at the pace
the manifest gives and never faster than every 15 seconds.
[Rules](../api.md#realtime-semantics).

<!-- code -->
- Web: `realtime`, `pollDelay` in [sync.ts](../../web/src/lib/client/sync.ts)
- Apple: `realtimePollInterval`, `refreshRealtime` in [Sync.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Sync.swift)
- Android: `realtimePollSeconds`, `refreshRealtime` in [TimetableRepository.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/TimetableRepository.kt)
- Service: `pollRealtime` in [poll.ts](../../service/src/lib/realtime/poll.ts)
<!-- /code -->

### Know whose boats these are

A pair belongs to the operators that serve both terminals. Its coverage is
where all of theirs overlap, so one operator's lapsed timetable never blanks
another's. [Rules](../domain/leave-time.md#several-operators).

<!-- code -->
- Web: `pairOperators` in [board.ts](../../web/src/lib/engine/board.ts)
- Apple: `pairOperators`, `pairCoverage` in [BoardBuilder.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BoardBuilder.swift)
- Android: `pairOperators`, `pairCoverage` in [Board.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Board.kt)
- Service: `pairOperators` in [board.ts](../../service/src/lib/board.ts)
<!-- /code -->

### Build the board

A trip gives a sailing when it calls at the first terminal and later at the
second. A covered day with no such trip has no service for the pair. A day
outside coverage is unknown, never "no boats".
[Rules](../domain/leave-time.md#boards-offline).

<!-- code -->
- Web: `buildBoard`, `sailingFor` in [board.ts](../../web/src/lib/engine/board.ts)
- Apple: `build`, `sailing` in [BoardBuilder.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BoardBuilder.swift)
- Android: `buildBoard`, `sailingFor` in [Board.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Board.kt)
- Service: `buildBoard`, `sailingFor` in [board.ts](../../service/src/lib/board.ts)
<!-- /code -->

### Lay realtime over it

Realtime joins by service date and trip id. It can cancel a sailing, skip a
stop or add an estimate. It never adds a sailing or changes a day's status.
[Rules](../domain/leave-time.md#boards-offline).

<!-- code -->
- Web: `buildBoard` in [board.ts](../../web/src/lib/engine/board.ts)
- Apple: `build` in [BoardBuilder.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BoardBuilder.swift)
- Android: `overlay` in [Board.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Board.kt)
- Service: `buildBoard` in [board.ts](../../service/src/lib/board.ts)
<!-- /code -->
