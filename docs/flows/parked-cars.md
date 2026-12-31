# Cars in the ferry lots

**The rider's question.** None. It is scenery on the 3D map: the parking lots
at the ferry terminals fill in the morning and empty as the evening's boats
land, as they do in life.

Riders aren't cars. Many walk, ride or get dropped off, and nobody counts who
drives. So the lots never say how many cars are parked or whether there is
room, never look completely full, and have nothing to do with
[Parking](parking.md), which has the price and the live count. They change no
answer, row or reminder.

**State:** the web's 3D maps and the 3D map on iPhone, iPad, Mac and Android
phones draw them. The 2D map, the pictures of a shared boat, the watch, the
widgets and Quest don't. Seven lots: Alameda Seaplane, Main Street Alameda,
Harbor Bay, Richmond, Vallejo, Mare Island and Larkspur.

```mermaid
flowchart TD
  A[A lot large enough on the screen] --> B{Past counts for a day like this one?}
  B -->|yes| C[Riders away on boats now, against the fullest hour of the week]
  B -->|no| D[An ordinary weekday or day off, by the hour]
  C --> E[That many spaces taken, closest to the boat first]
  D --> E
```

Fixtures: `service/fixtures/lots/`. The counts are those of
[How full the boat usually is](how-full.md). The lots' shapes, spaces and
cars: [lots.md](../design/studies/bay/lots.md).

## Steps

### Follow the riders

A lot holds the riders who left on its boats and aren't back yet. Each rider
parks 8 minutes before the boat leaves and drives off `back` minutes after the
boat home leaves the other side, give or take 14. A boat with several stops
counts once, with its fullest. Everyone who leaves comes back, so a day
whose counts don't balance still ends empty.

That number, as a share of the fullest hour of the week, is how full the lot
looks. The fullest hour takes `most` of its spaces, which is under nine in
ten, and 3 of 100 of those are taken at any hour.

An ordinary day's shape stands in where the counts have nothing to say: on a
holiday, more than 90 days after the last count, with demo data, without the
document (offline, or in Woodstock), and at Larkspur, whose operator publishes
no counts per boat. It fills from 6 to 9:20 AM and empties from 3:45 to
7:30 PM. Weekends and holidays reach less than half of that, around midday.

<!-- code -->
- Web: `lotShare` in [lots.ts](../../web/src/lib/engine/lots.ts)
- Apple: `share` in [Lots.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Lots.swift)
- Android: `lotShare` in [Lots.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Lots.kt)
<!-- /code -->

### Draw the lots up close

A lot shows once a car on it is about 3 points long on the screen. The number
of cars is looked at once a minute. The closest spaces to the boat fill first,
with a few people who park far away. Which car stands where stays the same all
day and changes at 3 AM in winter, 4 AM in summer.

<!-- code -->
- Web: `update` in [bay-lots.ts](../../web/src/lib/client/bay-lots.ts)
- Apple: `park` in [BayRenderer.swift](../../apple/WhenBoat/Views/BayRenderer.swift)
- Android: `update` in [ParkedLots.kt](../../android/app/src/phone/kotlin/dev/whenboat/app/ui/bay/ParkedLots.kt)
<!-- /code -->
