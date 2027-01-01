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

A sync asks for the manifest, then only the day files it lacks. A failure keeps
what is cached. [Rules](../api.md#caching-and-validators).

- **Which days**, inside the published coverage: iPhone, iPad, Mac and Android
  yesterday through 13 days after today, the watch yesterday through 6 days
  after, the web board today through 7 days after and yesterday's before 4 AM.
  Days already on the device beyond that stay usable, such as the bundled
  timetable's.
- **When.** The apps sync on opening when the last good sync is more than
  3 hours old, and in the background when the system lets them. The web board
  looks while it is visible: at the realtime document's pace, or every 15 minutes
  without one. A look, or coming back to the tab, is a sync when the last one is
  5 minutes old. It also syncs once when the connection comes back, in a hidden
  tab too.
- **A new version** is used only once its catalog and today's file are on the
  device. Until then the old one answers. When the coverage has no day from
  today on, today's file isn't waited for. The web board still answers from an
  older saved version that has today. When the connection drops or the service
  refuses after today's file and before the rest, every platform answers from
  the new version with the days that came. The sync has failed, and the next one
  asks only for the days still missing. A day that hasn't come has no verified
  timetable, which is never "no boats".
- **The same version** gains the days that came at once, up to the first one
  missing, whatever stopped the rest.
- **A day inside the coverage that answers 404 is a failed sync**, like a 503,
  never "no boats". The days that came are kept, the time of the last good sync
  doesn't move, and the next sync asks for that day again.
- **A day file for another region, date or version, or with a time that can't be
  read, is refused** and counts as missing: the sync fails, the days before it
  are used, and it is asked for again. One already saved is dropped when it is
  read, and the days in use end before it. A sync that finds a saved day of a new
  version checks it the same way before keeping it.
- **After a failure**, while the app or the board is on screen, it tries again
  after 30 seconds, then twice as long each time up to 5 minutes. A
  `Retry-After` is the least it waits, up to 15 minutes. It tries at once when
  the connection comes back or the rider asks. Opening the app with an old
  timetable tries at once too, unless a `Retry-After` still runs.
- **The rider can see it.** The board's status line says it can't reach WhenBoat.
  In the apps, `Update now` in [Settings](../design/components.md#settings) says
  when the last good sync was, or that it couldn't update.

<!-- code -->
- Web: `isUsableDay`, `wantedDates` in [cache.ts](../../web/src/lib/client/cache.ts); `run` in [sync.ts](../../web/src/lib/client/sync.ts)
- Apple: `usable` in [Models.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Models.swift); `day` in [SnapshotStore.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/SnapshotStore.swift); `performRefresh` in [Sync.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Sync.swift); `retryFailed` in [SyncRetry.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/SyncRetry.swift)
- Android: `usableDay` in [TimetableCache.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/TimetableCache.kt); `wantedDates`, `sync` in [TimetableRepository.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/TimetableRepository.kt); `retryWhenDue` in [VisibleRefresh.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/VisibleRefresh.kt)
<!-- /code -->

### Use the newest region pack

The shuttle connections and the travel times come from the copy that came
with the app, or from a download with a higher revision whose files are all
intact. Both always come from the same copy. [Rules](../domain/content-packs.md#the-region-pack).
Not on: Web. The board ships both with each deploy.

<!-- code -->
- Apple: `read`, `load` in [RegionPack.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RegionPack.swift)
- Android: `read`, `load` in [RegionPack.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/RegionPack.kt)
<!-- /code -->

### Check for a newer region pack

After a sync that worked, in the open app or in the background, the app asks
WhenBoat's API whether there is a newer region pack, and saves it for the next
start. It fetches only the files that
changed. Any failure leaves the copy in use. It doesn't ask while the device
is saving data. [Rules](../domain/content-packs.md#when-the-apps-look).
Not on: Web. The board ships both with each deploy.

<!-- code -->
- Apple: `update` in [RegionPack.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/RegionPack.swift)
- Android: `update` in [RegionPack.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/RegionPack.kt)
<!-- /code -->

### Read the realtime document

The realtime document is fetched only while someone is looking, at the pace
the manifest gives and never faster than every 15 seconds. Behind the web's Live
boats it is fetched only for a leave alert, which a cancellation removes and an
earlier estimate moves. The web board's sync when the connection comes back asks
for it once, in a hidden tab too.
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
A time in it that can't be read counts as missing, and the rest of it stands.
[Rules](../domain/leave-time.md#boards-offline).

<!-- code -->
- Web: `buildBoard` in [board.ts](../../web/src/lib/engine/board.ts)
- Apple: `build` in [BoardBuilder.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BoardBuilder.swift)
- Android: `overlay` in [Board.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Board.kt)
- Service: `buildBoard` in [board.ts](../../service/src/lib/board.ts)
<!-- /code -->
