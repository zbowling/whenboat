# Directions: get me to the right gate

**The rider's question.** "How do I get there?" One button opens the rider's
map app to the terminal's gate, in the way they said they go.

```mermaid
flowchart LR
  W[Way for this terminal] --> H{A way there from here?}
  H -->|no| N[No button]
  H -->|yes| P[The gate for that way]
  P --> L[Link for the map app]
```

Full rules: [directions.md](../design/directions.md). Fixtures:
`service/fixtures/directions/`.

## Steps

### Hide it when there's no way

A fresh fix with no route in the rider's way hides the button. Location off,
or a fix too old to count, keeps it. So does a pair whose boats use another
operator's gates, which never has an estimate from here.
[Rules](../design/directions.md#when-theres-no-button).

<!-- code -->
- Web: `directionsHidden` in [directions.ts](../../web/src/lib/engine/directions.ts)
- Apple: `hidden` in [Directions.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Directions.swift)
- Android: `hidden` in [Directions.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Directions.kt)
<!-- /code -->

### Turn the way into a travel mode

Walk, bike and drive map to the map app's own modes. A custom time opens
transit. [Rules](../design/directions.md#modes-and-links).

<!-- code -->
- Web: `directionsMode` in [directions.ts](../../web/src/lib/engine/directions.ts)
- Apple: `mode` in [Directions.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Directions.swift)
- Android: `mode` in [Directions.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Directions.kt)
<!-- /code -->

### Pick the gate

The point comes from the bundled travel table: the drop-off for a drive, the
rack for a bike, the gate for a walk.
[Rules](../design/directions.md#the-destination).

<!-- code -->
- Web: `directionsPoint` in [directions.ts](../../web/src/lib/engine/directions.ts)
- Apple: `point` in [Directions.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Directions.swift)
- Android: `point` in [Directions.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Directions.kt)
<!-- /code -->

### Build the link

The link names the destination and the mode. It never carries where the
rider is. [Rules](../design/directions.md#modes-and-links).

<!-- code -->
- Web: `directionsLink` in [directions.ts](../../web/src/lib/engine/directions.ts)
- Apple: `link` in [Directions.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Directions.swift)
- Android: `link` in [Directions.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Directions.kt)
<!-- /code -->
