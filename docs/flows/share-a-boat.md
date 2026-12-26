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
  D --> H[The device's share sheet]
  H --> L[Someone opens the link]
  L --> N[Live boats, on that boat now]
  L --> T[What became of the trip]
```

Fixtures: `service/fixtures/boat-share/cases.json`. The picture's layout:
[boat-card.md](../design/boat-card.md).

## Steps

### Offer the arrival or the boat

`Share` is on the picked boat's row. A boat on its way to a stop, with a
timetable time still to come, offers `When I'll arrive` first and `Where it
is` second. Any other boat offers only where it is.
Not on: Service, Apple, Android. The apps have no share button yet.

<!-- code -->
- Web: `shareable` in [share-sheet.ts](../../web/src/lib/client/share-sheet.ts)
<!-- /code -->

### Draw the boat where it is

The picture is the 3D Bay with the boat at its last reported place, or at its
berth when docked. The camera stands where the boat is in full view and the
words fall on water ([the camera](../design/boat-card.md#the-camera)).
Without 3D, the card shows the boat's portrait instead.
Not on: Service, Apple, Android. The apps have no share button yet.

<!-- code -->
- Web: `createShareSheet` in [share-sheet.ts](../../web/src/lib/client/share-sheet.ts)
<!-- /code -->

### Say it on the card

An arrival says `Due in San Francisco` and the timetable's time, because the
time is the timetable's and not a forecast. A boat says its name, where it is
docked if it is, and when it was seen. The message says the same in a
sentence, and the link follows it. The words are the engine's.
Not on: Service, Apple, Android. The apps have no share button yet.

<!-- code -->
- Web: `shareCard` in [boat-share.ts](../../web/src/lib/engine/boat-share.ts)
<!-- /code -->

### Hand it to the device

The picture, message and link go to the device's share sheet. Where a browser
can't share a file it shares the words, and where it can't share it copies
the link. `Copy link` and `Save picture` are always there.
Not on: Service, Apple, Android. The apps have no share button yet.

<!-- code -->
- Web: `hand` in [share-sheet.ts](../../web/src/lib/client/share-sheet.ts)
<!-- /code -->

### Open the link

`https://whenboat.app/boat/vela?to=sf-ferry-building&due=2026-12-07T1125`
names a boat and, for an arrival, a stop and the timetable's time there. It
says nothing about who shared it. The board opens Live boats with that boat
picked. A `to` or `due` that can't be read is left out, and the boat still
opens. A boat without a page of its own opens Live boats.
Not on: Service, Apple, Android. The apps don't open these links yet.

<!-- code -->
- Web: `parseBoatLink` in [boat-share.ts](../../web/src/lib/engine/boat-share.ts)
<!-- /code -->

### Never show an old time as one to come

Before its time the link says `Due in San Francisco at 11:25 AM`. After it,
`Was due in San Francisco at 11:25 AM`, and from the next day `That trip was
Mon Dec 7`. The boat on the map is always where it is now.
Not on: Service, Apple, Android. The apps don't open these links yet.

<!-- code -->
- Web: `sharedTrip` in [boat-share.ts](../../web/src/lib/engine/boat-share.ts)
<!-- /code -->
