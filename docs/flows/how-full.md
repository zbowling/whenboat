# How full the boat usually is

**The rider's question.** "Will I get a seat? Is there room for my bike?"

Past passenger counts answer it, never a live one. The section under the
answer says what boats like this one carried on past days, and the timetable
shows people on every row it knows. It never changes an answer, a row's words
or a reminder.

**State:** the service, the web board and WhenBoat for iPhone, iPad, Mac and
Android have it, wherever the service holds the counts. The answer and rows in
the Mac's menu-bar popover don't, but the full timetable it opens does.
Woodstock, the widgets, the watch, the Live Activity, Siri and notifications
never have it.

```mermaid
flowchart TD
  A[A ferry from one terminal to another] --> B{Four past trips at that time on that weekday?}
  B -->|no| Z[Say nothing]
  B -->|yes| C{A holiday, or over 90 days after the last count?}
  C -->|yes| Z
  C -->|no| D[Average the people on board]
  D --> E{Is the likely boat known?}
  E -->|yes| F[Compare with that boat's size]
  E -->|no| G[Compare with the size that ran most often]
  F --> H[Usually empty, has room, busier or almost full]
  G --> H
```

Fixtures: `service/fixtures/busy/`. The endpoint is in [api.md](../api.md).
The likely boat comes from [likely-boat.md](likely-boat.md).

## From the counts to the document

`npm run busy` in `service/` reads the operator's counts as CSV, one row for
each leg between two stops, and writes the last four to eight trips of each
departure on each weekday, for each stop it goes to.

- **Which trips.** The same terminal, stop, scheduled time and weekday, in the
  26 weeks before the last count. Left out: cancelled trips, special event
  trips, the water shuttle, holidays, the week of Thanksgiving, Christmas Eve
  to New Year's Day, and the dates in the region's `skipDates`, such as a
  parade.
- **Staying aboard.** The counts split a weekend boat from San Francisco to
  Oakland in two at Main Street Alameda. The import joins one boat's two
  trips there when they leave within 45 minutes. The timetable's import measures
  the layover instead ([data-pipeline.md](../data-pipeline.md#stay-aboard-through-trips)).
- **People** are the most on board on the way to the stop, so a boat that fills
  up at its second terminal reads as full from the first.
- **Bikes** aren't counted on board, only on and off. They add up along the
  boat's whole day.
- **The usual size** is the published size of the boat that ran most often on
  those trips.
- A departure that hasn't run in the 28 days before the last count has left
  the timetable, and is dropped.

## Steps

### Ask for the whole region

One document covers every departure, so the request says nothing about the
rider's trip. It is asked for only where the manifest lists `busy`, while the
answer or the timetable is on screen, every 6 hours. A failed request keeps the
saved copy and is made again after 5 minutes. A saved copy the engine can't
read, or in a time zone the device doesn't know, is dropped with its ETag.

<!-- code -->
- Web: `refresh` in [busy.ts](../../web/src/lib/client/busy.ts)
- Apple: `follow` in [BusyModel.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/BusyModel.swift)
- Android: `askWhile` in [BusyStore.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/BusyStore.kt)
<!-- /code -->

### Find the same departure

The trip with the same terminal, a stop at the destination, and the same local
time and weekday. There is no answer for a new time, for fewer than four
trips, on a holiday, or more than 90 days after the last count.

<!-- code -->
- Web: `tripOf` in [busy.ts](../../web/src/lib/engine/busy.ts)
- Apple: `trip` in [Busy.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Busy.swift)
- Android: `tripOf` in [Busy.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Busy.kt)
<!-- /code -->

### Compare people with the likely boat

Boats of different sizes run the same departure from week to week. So the
people are averaged, never the percentages, and the average is compared with
the size of today's likely boat. The same crowd can be `Usually busier` on a
small boat and `Usually has room` on a big one. With no likely boat, or one
without a published size, the usual size is used, and the words say so: `The
usual boat holds 400.`

| Average share of the boat | Words |
|---|---|
| Under 15% | `Usually empty` |
| 15 to 49% | `Usually has room` |
| 50 to 79% | `Usually busier` |
| 80% or more | `Usually almost full` |

<!-- code -->
- Web: `busyText` in [busy.ts](../../web/src/lib/engine/busy.ts)
- Apple: `text` in [Busy.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Busy.swift)
- Android: `busyText` in [Busy.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Busy.kt)
<!-- /code -->

### Warn about bike spots

`Bike parking often runs out` shows when at least half of the trips carried as
many bikes as the likely boat has spots, or more. Boats do carry more bikes
than their published spots.

<!-- code -->
- Web: `bikesText` in [busy.ts](../../web/src/lib/engine/busy.ts)
- Apple: `bikes` in [Busy.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Busy.swift)
- Android: `bikesText` in [Busy.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Busy.kt)
<!-- /code -->

### Show it under the answer

The day comes first, so it reads as history: `On past Wednesdays`, `Usually
busier`, ten people, and `About 175 people. Today's likely boat holds 320.` The
past trips are hidden until a tap: a chart with the boat's size as a line
across it, and whose counts they are. They are hidden again for the next ferry.

<!-- code -->
- Web: `drawBusySection` in [main.ts](../../web/src/lib/client/main.ts)
- Apple: `busyText` in [AppModel+Busy.swift](../../apple/WhenBoat/App/AppModel+Busy.swift)
- Android: `BusySection` in [BusySection.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/BusySection.kt)
<!-- /code -->

### Show it on every row

A row of the timetable has five people under the likely boat's name, in place
of the boat's size. Words are only for the boats that need them: `Busier` from
half full, and `Bike spots often full`. A line under each date says `How full:
from past Wednesdays, not live`. On a date with no likely boat, the column is
headed `How full`. A row with no history keeps the boat's size. A cancelled or
suspended boat, or one that skips the stop, has neither. The rows of the main
screen have the same column. On the web it goes from them while
[a time to be there](arrive-by.md) is set.

<!-- code -->
- Web: `boatCell` in [rows-ui.ts](../../web/src/lib/client/rows-ui.ts)
- Apple: `busyRows` in [AppModel+Busy.swift](../../apple/WhenBoat/App/AppModel+Busy.swift)
- Android: `BoatCell` in [SailingTable.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/SailingTable.kt)
<!-- /code -->
