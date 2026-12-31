# Share a boat: show someone where it is

**The rider's question.** "Can I show them which boat I'm on, and when it
gets in?" Live boats makes a picture of the boat on the 3D Bay with a link.
The link opens Live boats on that boat.

```mermaid
flowchart LR
  P[Pick a boat] --> S[Share]
  S --> K{On its way to a stop?}
  K -->|Yes| A[When I'll arrive]
  K -->|Yes or no| B[Where it is]
  A --> D[Draw the boat on the 3D Bay]
  B --> D
  D --> C[Edit the caption]
  C --> H[The device's share sheet]
  H --> L[Someone opens the link]
  L --> N[Live boats, on that boat now]
  L --> T[What became of the trip]
```

Fixtures: `service/fixtures/boat-share/cases.json`, and `shareable` in
`service/fixtures/live-map/rows.json`. The picture's layout:
[boat-card.md](../design/boat-card.md).

## Steps

### Offer the arrival or the boat

`Share` is at the end of the picked boat's row, beside the ✕ that unselects it.
In Woodstock, with one boat, it is at the end of the title. A boat on its way to a stop, with a
timetable time still to come, offers `When I'll arrive` first and `Where it
is` second. Any other boat offers only where it is (`shareable`). An arrival
whose time passes while the sheet is open is no longer offered.

The sheet keeps the boat as it was reported at the tap. A later report never
closes it, even when the boat changes route, docks or leaves the list.
Not on: Service.

<!-- code -->
- Web: `shareable` in [share-sheet.ts](../../web/src/lib/client/share-sheet.ts)
- Apple: `shareable` in [BoatShare.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BoatShare.swift)
- Android: `shareable` in [ShareBoat.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/share/ShareBoat.kt)
<!-- /code -->

### Draw the boat where it is

The picture is the 3D Bay with the boat at its last reported place, or at its
berth when docked. The camera stands where the boat is in full view and the
words fall on water ([the camera](../design/boat-card.md#the-camera)).
Without 3D, the card shows the boat's portrait instead.
Not on: Service.

<!-- code -->
- Web: `createShareSheet` in [share-sheet.ts](../../web/src/lib/client/share-sheet.ts)
- Apple: `draw` in [ShareBoatView.swift](../../apple/WhenBoat/Views/ShareBoatView.swift); `of` in [BayShot.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayShot.swift)
- Android: `of` in [BayShot.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayShot.kt); `make` in [ShareBoatSheet.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/share/ShareBoatSheet.kt)
<!-- /code -->

### Say it on the card

An arrival says `Due in San Francisco` and the timetable's time, because the
time is the timetable's and not a forecast. A boat says its name, where it is
docked if it is, and when it was seen. The words are the engine's.
Not on: Service.

<!-- code -->
- Web: `shareCard` in [boat-share.ts](../../web/src/lib/engine/boat-share.ts)
- Apple: `card` in [BoatShare.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BoatShare.swift)
- Android: `shareCard` in [BoatShare.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/BoatShare.kt)
<!-- /code -->

### Write a caption

The caption starts as a sentence that says what the card says. The rider can
change it, and theirs stays when they switch between `When I'll arrive` and
`Where it is`. The link is shown under it and always follows it. An empty
caption sends the link alone.
Not on: Service.

<!-- code -->
- Web: `shareMessage` in [boat-share.ts](../../web/src/lib/engine/boat-share.ts)
- Apple: `message` in [BoatShare.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BoatShare.swift)
- Android: `shareMessage` in [BoatShare.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/BoatShare.kt)
<!-- /code -->

### Hand it to the device

The picture and the caption with its link go to the device's share sheet, with
a subject line for the apps that have one, such as Mail. On an iPhone or iPad,
Instagram is given the picture alone, because it refuses one that comes with
words. Other apps may leave the caption out too, so `Copy caption` copies it
with its link, and `Copy link` the link. Where a browser can't share a file it
shares the words, and where it can't share it copies the link. The web also
has `Save picture`; on a phone the share sheet does that.
Not on: Service.

<!-- code -->
- Web: `hand` in [share-sheet.ts](../../web/src/lib/client/share-sheet.ts)
- Apple: `share` in [ShareBoatView.swift](../../apple/WhenBoat/Views/ShareBoatView.swift); `SharedItem` in [ShareCaption.swift](../../apple/WhenBoat/Views/ShareCaption.swift)
- Android: `handOver` in [ShareBoat.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/share/ShareBoat.kt)
<!-- /code -->

### Open the link

`https://whenboat.app/boat/vela?to=sf-ferry-building&due=2026-12-07T1125`
names a boat and, for an arrival, a stop and the timetable's time there. It
says nothing about who shared it. The board opens Live boats with that boat
picked. A `to` or `due` that can't be read is left out, and the boat still
opens. A boat without a page of its own opens Live boats. With WhenBoat
installed on an iPhone, iPad or Android phone, the link opens the app. On the
Mac, a window that is already open shows the boat. What the link says stays over
the list until the rider leaves the tab.
Not on: Service.

<!-- code -->
- Web: `parseBoatLink` in [boat-share.ts](../../web/src/lib/engine/boat-share.ts)
- Apple: `parse` in [BoatShare.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BoatShare.swift)
- Android: `parseBoatLink` in [BoatShare.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/BoatShare.kt)
<!-- /code -->

### Never show an old time as one to come

Before its time the link says `Due in San Francisco at 11:25 AM`. After it,
`Was due in San Francisco at 11:25 AM`, and from the next day `That trip was
Mon Dec 7`. The boat on the map is always where it is now.
Not on: Service.

<!-- code -->
- Web: `sharedTrip` in [boat-share.ts](../../web/src/lib/engine/boat-share.ts)
- Apple: `trip` in [BoatShare.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BoatShare.swift)
- Android: `sharedTrip` in [BoatShare.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/BoatShare.kt)
<!-- /code -->
