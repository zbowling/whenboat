# The shared boat card

The picture a rider shares from Live boats
([flow](../flows/share-a-boat.md)). A JPEG, 1080 × 1350.

The scene fills the card: the boat above the middle, the Bay behind it. The
words are on the water at the bottom left, in this order: the lead (`Due in
San Francisco`), a large time or boat name, then the boat and the date. The
WhenBoat mark is at the bottom right, and `© OpenStreetMap` is under the
words.

The scene has the 3D map's light: daylight, or what the rider picked in
Settings. The water behind the words is washed with its own middle color, so
ripples and glints don't break them up. The words are navy on light water and
pale on dark.

| Part | Web | Apple | Android |
|---|---|---|---|
| Words, mark and sizes | `share-card.ts` | `BoatCard.swift` | `BoatPicture.kt` |
| The 3D scene | `share-scene.ts` | `BayRenderer.picture` | `BayRenderer.picture` |
| Where the camera stands | `share-shot.ts` | `BayShot.swift` | `BayShot.kt` |

## The camera

The camera tries the boat's four quarters and its sides, from 19° to 60°
above the water. It takes the best place by these, most important first:

1. Nothing stands in front of the boat.
2. The words are on water, not on land or a dock.
3. The San Francisco skyline is behind the boat.
4. The camera is low, so the horizon shows.

A boat out on the Bay is drawn larger than on the map, up to three times. At
a dock it is the size it has on the map, so that it fits its berth.

## The link's preview

Chat apps show a picture with a link. Each boat's page has one, the same
scene at 1200 × 630 with no words, in `web/public/boats/`. It shows the boat
near San Francisco, or in the estuary for the water shuttle, on a summer
afternoon, not where it is now. After a change to the models, the lights or the camera, run
`npm run boat-previews` in `web/`.

<!-- files -->

## Code that follows this page

- **Apple:** [BayShot.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BayShot.swift), [BoatCard.swift](../../apple/WhenBoat/Views/BoatCard.swift)
- **Android:** [BayShot.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/bay/BayShot.kt), [BoatPicture.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/share/BoatPicture.kt)
- **Web:** [share-card.ts](../../web/src/lib/client/share-card.ts), [share-scene.ts](../../web/src/lib/client/share-scene.ts), [share-shot.ts](../../web/src/lib/client/share-shot.ts)

<!-- /files -->
