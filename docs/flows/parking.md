# Parking at the terminal

**The rider's question.** "I'm driving. What does parking cost, and will
there be room? When does the lot fill up?"

One line about the lot or garage at the terminal the rider leaves from, for the moment
they get there. It never changes an answer, a row or a leave alert. After an
`On my way` trip on a paid day, [one notification](trip-check.md) says to pay.

**State:** the web board and the iPhone, iPad, Mac and Android apps show it.
The service has no counts and no usual levels, so the line gives the price or
the size.

```mermaid
flowchart TD
  Q{Does the rider drive to a terminal with a listed lot or garage?}
  Q -->|no| Z[No line]
  Q -->|a garage| G[Park at 101 Washington St]
  Q -->|a lot| B{A live count, still fresh?}
  B -->|yes, and the rider is there within the hour| L[Parking: 32 spaces open]
  B -->|no| U{Usual levels for that weekday and time?}
  U -->|yes| V[Parking: usually almost full]
  U -->|no| C{Is the price known for that day?}
  C -->|no| N[Parking: 400 spaces]
  C -->|paid then| P[Parking: $3 a day today]
  C -->|free then| F[Parking: free today]
```

Rules: [domain/parking.md](../domain/parking.md). Fixtures:
`service/fixtures/parking/` (`drives`, `text`, `textLangs`, `rows`, `reaches`,
`nothing`).

## Steps

### Ask for the whole region

One document covers every lot, and it is asked for whether or not the rider
drives, so the request says nothing about them. Only where the manifest lists
`parking`, only while the answer or the full timetable is on screen: every 6 hours, or every 2 minutes
when a source gives live counts. A failed request keeps the saved copy. A
manifest that stops listing it hides the line at once.

<!-- code -->
- Web: `refresh` in [parking.ts](../../web/src/lib/client/parking.ts)
- Apple: `ask` in [ParkingModel.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ParkingModel.swift)
- Android: `askWhile` in [ParkingStore.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/ParkingStore.kt)
<!-- /code -->

### Show it only to a rider who drives

The line is for the boat on the panel and the terminal it leaves from. It
needs a rider who drives, and a listed lot or garage. Whether they drive is read in this
order (`drives`):

1. From [a saved place](arrive-by.md), only the place's way counts, whatever
   the terminal holds. A place with the rider's own minutes has no way, so it
   has no line.
2. The terminal's own Walk or Bike is not a drive.
3. Minutes carried over from a drive are a drive's.
4. Other typed minutes have no way, so there is no line.
5. Else the terminal's own way, or the way for every other terminal, must be
   `Drive`.

The rider
reaches the lot before the scheduled departure by the margin and the terminal's
park-and-walk minutes, and never earlier than now (`reaches`). An estimate
doesn't change it. A tap opens the details.

<!-- code -->
- Web: `drawParkingLine` in [main.ts](../../web/src/lib/client/main.ts); `drivesToLot` in [parking.ts](../../web/src/lib/engine/parking.ts)
- Apple: `line` in [ParkingModel.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ParkingModel.swift)
- Android: `parkingLine` in [ParkingLine.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/ParkingLine.kt); `reachesLotAt` in [Parking.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Parking.kt)
<!-- /code -->

### Drop a count that is too old

A count is live until its `liveUntil` by the device's clock, and never for
more than 20 minutes after it was true. A count from more than a minute in
the future is dropped too, since its age can't be told. Taken spaces become
open ones only when the number in use that day is known.

<!-- code -->
- Web: `liveCount` in [parking.ts](../../web/src/lib/engine/parking.ts)
- Apple: `count` in [Parking.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Parking.swift)
- Android: `liveCount` in [Parking.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Parking.kt)
<!-- /code -->

### Say the strongest thing that is known

In this order:

1. **Live:** the open spaces that aren't held for anyone, when the rider
   gets there within the hour.
2. **How full it usually is:** for the weekday and minute the rider gets
   there, where that weekday was counted.
3. **The price:** for the day and minute the rider gets there. Before paid
   hours on a paid day the line gives the price, because a car left then is
   still there when they begin.
4. **The size alone,** when the price isn't known: a holiday the source
   doesn't mention, no rule for the date, a saved copy over 14 days old, or a
   page last checked over 90 days ago.

The details list the price, how to pay when there is a price, the spaces, how
full the lot is and the source. Each live count there keeps its own age;
counts of the same age share one line for it. With neither a live count nor
usual levels, how full says `No current parking data`.

<!-- code -->
- Web: `parkingText` in [parking.ts](../../web/src/lib/engine/parking.ts)
- Apple: `text` in [Parking.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Parking.swift)
- Android: `parkingText` in [Parking.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Parking.kt)
<!-- /code -->

### Say where to validate

At a terminal with a garage instead of a lot, the line gives the garage's
address and says to validate at the dock or on the boat. The details say how
long a validated ticket parks free, that it can't stay overnight where that is
so, and to take the ticket along and validate
it before going back. A saved copy over 14 days old, or a page last checked
over 90 days ago, gives no line. A garage has no bar, no level on the timetable
and no reminder to pay.

<!-- code -->
- Web: `garageText` in [parking.ts](../../web/src/lib/engine/parking.ts)
- Apple: `garage` in [Parking.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Parking.swift)
- Android: `garageText` in [Parking.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Parking.kt)
<!-- /code -->

### Say how full it usually is

A bar beside the words shows the share of the lot that is taken when the
rider gets there: a live count's, else the usual level. The usual level rises
evenly between two counted times and rounds up, toward full. A weekday or a
minute that wasn't counted, a holiday, and a date over 180 days after the last
count have no level. With no live count either, there is no bar and no chart,
because an empty bar would look like room.

`Usually full from 8:10 AM` is the first minute the lot is full, rounded down
to 10 minutes. It is said until the lot starts to empty; in a lot that fills
again later, it then names the next time. The details add the day hour by
hour, each hour at its fullest, and how many days were counted.

<!-- code -->
- Web: `usualOn` in [parking.ts](../../web/src/lib/engine/parking.ts)
- Apple: `usual` in [UsualParking.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/UsualParking.swift)
- Android: `usualAt` in [UsualParking.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/UsualParking.kt)
<!-- /code -->

### Show it on the timetable

Each boat of the full timetable has a small bar and its words on a line under
its times, for when the rider would get to the lot for it. Bars and line go by
the same way of getting there while the timetable lists the trip on the main
screen. For another trip the terminal's way counts. The boats a
tap can show have one: any that can be caught or still might be, one past its
leave time but still in port among them. A boat that can't be reached, a
cancelled one, or a time with no usual level has none. `Lot usually full from
8:10 AM` goes over the first boat the lot is full for, only when a boat
before it finds room. A live count is never used here: it says nothing about
later boats.

<!-- code -->
- Web: `parkingRows` in [parking.ts](../../web/src/lib/engine/parking.ts)
- Apple: `rows` in [UsualParking.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/UsualParking.swift)
- Android: `parkingRows` in [UsualParking.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/UsualParking.kt)
<!-- /code -->
