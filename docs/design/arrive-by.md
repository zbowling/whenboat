# Setting both ends of the trip

The home screen starts with the ferry alone. A rider adds where they leave
from, and then a time to be somewhere, from top to bottom. Each part is
optional, has its own ×, and reuses the same answer panel and table. The rules
behind the answer are in
[domain/arrive-by.md](../domain/arrive-by.md).

This page covers WhenBoat on iPhone, iPad, Mac window, Android and the web
board. Widgets, the watch, Siri, the tile and the live countdown stay on the
next boat. Woodstock has neither end: its route is one short hop.

## The route block

```
  (pin)   Home ⌄                              ×     ← where they leave from
          14 min drive to the ferry
          walk  bike (drive)  sliders
    •
    •
    ○     Alameda Seaplane ⌄                 (↕)
    ┊
    ●     San Francisco ⌄
    •
    •
  (flag)  Arrive by 9:00 AM ⌄                 ×     ← where they go, and when
          Work · 12 min walk from the ferry
```

| State | Above FROM | Below TO |
|---|---|---|
| Nothing set | Blue text `Set where you're leaving from`. No dots, no mode row | Blue text `Set arrive by time`. No dots |
| Set | Pin icon, name, minutes, ×, the mode row, dots into FROM | Dots out of TO, flag icon, the time, the place and minutes, × |

- The dots mean a part of the trip the app is counting. Without that part
  there are no dots.
- A time that can't be met says so in the row: `Can't make 9:00 AM`, then the
  soonest arrival, then the place
  ([the rule](../domain/arrive-by.md#when-no-boat-gets-there)).
- Words are the engine's `ends.*` and `arrive.*` keys in
  `service/fixtures/strings/`. ` · ` between them is layout.
- Touch targets are at least 44 pt (48 dp). The × buttons are named
  `Clear where you're leaving from` and `Clear arrive by time`.

## Where they leave from

One choice per FROM terminal, kept on the device:

| Choice | Row | Minutes | Headline |
|---|---|---|---|
| Current location | `Current location`, with the `You` line's distance and directions | The estimate from the fix, as before | `Leave here in` |
| A saved place | Its name, or `Pinned spot` | `placeMinutes`, `to` | `Leave Home in`, or `Leave in` |
| Their own minutes | `12 min to the ferry`, then `Set manually` | The terminal's typed time, as in Settings | `Leave here in` |
| Their usual time | `Your usual time` | The time learned from their trips, with location off and none typed | `Leave here in` |
| Cleared (×) | The blue text | None: the untimed answer | `Departs in` |

- With location in use and nothing chosen, the row is `Current location`.
  With location off and no typed or learned time, it is the blue text: that
  opens the sheet, whose `Current location` row turns location on. The greyed
  mode row shows only once FROM has a typed or learned time.
- `Custom time` chosen with nothing typed counts with the default 10 minutes
  while location is on, as Settings shows it.
- While the first-visit ask card shows, both blue lines wait.
- × keeps the typed time and the saved places. It only stops using them here.
- From a saved place, `On my way` is never offered or started, in the reminder
  sheet too: it follows the rider from where they are. A leave alert or
  countdown goes by where its own trip starts: one set from a saved place has no
  `On my way`, and one set from where the rider is keeps it, whatever the row
  says later.
- A reminder starts at the minutes in use. From a place with no minutes, or
  after ×, it starts at the terminal's usual ones, with nothing taken from where
  the rider is.
- From a saved place, directions use the place's way, and the track's window
  covers every way the table can time from it, the rider's own minutes for it and
  the minutes in use.
- The footnote ends with `© OpenStreetMap contributors` when a place's minutes
  come from the router or the table: FROM's, or TO's with a time set. The
  rider's own minutes need no credit
  ([License and attribution](../domain/travel-time.md#license-and-attribution)).
- A saved place the table has no minutes for uses minutes the rider picks,
  remembered for that place and terminal. Until then the answer is untimed. So
  does one at a terminal where the trip's boats use another operator's gates
  than the table's.

## Where they go, and when

| Choice | Row | Minutes |
|---|---|---|
| A saved place | `Work · 12 min walk from the ferry` | `placeMinutes`, `after`, or the rider's own |
| Your usual time | `Your usual time · 12 min after the ferry` | The learned time to that terminal, when there is one |
| Their own minutes | `20 min after the ferry · Set manually` | As picked |
| Just the ferry terminal | `Just the ferry terminal` | 0 |

The place is remembered per TO terminal. The first time, it is the place they
leave from when that terminal is FROM, else their usual time, else the
terminal. Minutes the rider gave that place on the way there aren't carried
over: it starts on its [likely way](#the-sheets), unless they gave it minutes
from the ferry too. The time belongs to where they go: it stays when only the FROM terminal
changes, and the answer is worked out again from there. Changing the TO
terminal, swapping, ×, or the time itself passing clears it. Swapping lets each terminal bring its own
place back.

## The panel and the table with a time set

- The detail line, then `There about 8:52 · 8 min early`, then the next line
  (`Miss it and you're there about 9:17`) in place of `Next option`.
- When it can't be met: the reason in bold above the answer, with a rule
  between. The row has the soonest arrival. The panel still answers for the soonest boat.
- Where the panel comes before the route (the largest text, and a short window on
  Android), it has the soonest arrival under the reason too, shown and heard.
- The table's third column is `You're there`, with the difference beside it.
  It starts one boat before the answer's and shows four at most. A boat with no
  arrival time stays in it with its usual words, and so does a suspended one:
  neither shows an arrival. When no boat has a known arrival they all stay, with
  the column empty.
- On the web the likely boat and how full it is give up their column, since the
  arrival has its difference beside it. The apps keep them.
- A tap on a row shows that boat, as always.

## The sheets

Each sheet asks in the order a rider decides.

The places are one group, each with a radio mark: a ring, filled for the one in
use. With nothing set every ring is empty. `Find an address or drop a pin` is the group's last row, in
blue with a pin and no ring, since it is an action and not a choice.

In **Leaving from** each tap applies at once. **Arrive by** is a draft until
`Done`: Close, Esc or Back puts back the time, the place and the minutes there
were. A pin added or a place removed in the sheet stays. `Done` is off while the
chosen place has no minutes.

**Leaving from.** First `How are you getting to the ferry?`: `Walk`, `Bike`,
`Drive` or `Custom time`, each glyph over its label. Then `Where are you leaving
from?`: `Current location`, the saved places, `Find an address or drop a pin`. The way
sets the words and the minutes of every place in the list, the place chosen next
and a new pin. A place with no walking time says `Too far to walk` when another way
has one, else `Set the minutes`.

A place's likely way is a walk of up to 25 minutes, else a drive, else a longer
walk, else a bike ride. A place none of them can time has no likely way.

The sheet opens with the way in use, or on `Custom time` when the rider came from
[`Set a custom time`](mode-picker.md#with-location-off): the minutes are in view
and none is chosen for them. With no way in use it is a walk if any saved place is
a walk of up to 25 minutes, else the places' likely way, then the rider's
`Getting there` setting, then a walk. Until the rider picks a way themselves,
choosing a place that way has no time for moves the row to the place's likely way.

The minutes from 5 to 90 show only under `Custom time`, and for a chosen place
that has no estimate. They are headed `How long from Home to the ferry?`, or `How
long to the ferry?` with no place. A number the rider has that isn't in the list
is added to it, in order. `Custom time` changes nothing until the rider
picks the minutes. The mode row beside a saved place on the main screen works the
same way: `Custom time` opens the same 5 to 90, and closing the list keeps the
way and the answer. Minutes the rider gave that place before come back at once,
checked in the list.

**Arrive by.** `Be there by` comes first: the time, with − and + by 15 minutes
and the platform's time picker on a tap. It changes more often than the rest.
− is off when 15 minutes earlier has passed, and + when 15 minutes later is more
than a day away.
Under the time is its day: `Arrive by 11:59 PM today`. With no time set, the sheet starts at
[a full hour a boat makes](../domain/arrive-by.md#what-the-rider-sets). A way or
a place that puts it out of reach moves it to the next one, until the rider sets
a time themselves. Then
`How are you getting there from the ferry?`, with the same four ways, kept apart
from the way to the ferry. Then `Where are you going?`: the saved places, `Your
usual time`, `Just the ferry terminal`, `Find an address or drop a pin`.

The answer comes last, in a box that stays in view at the bottom while the rest
scrolls: `Leave by 8:03 · 8:20 ferry` and `There about 8:52 · 8 min early`. When
the time can't be met it says why and offers `Use 7:57 AM`, the soonest arrival. With
no boat left tonight it offers a time tomorrow, `Use 8:00 AM tomorrow`.
While a place has no minutes it says to pick them. At the largest text the box
scrolls with the form. With no place set the answer is for the terminal, or their
usual time. Removing the place it goes to, or leaving `Custom time` with no place
chosen, brings that back.

A saved place has a remove button (`Remove Home`). With 12 saved places the pin
row is gone until one is removed.

**The pin.** The Live boats 2D map, the terminal's marker, and a pin the rider
moves with a tap, a drag or the arrow keys. The pin's point stands on the exact
spot tapped, and that spot is what is saved. The card below it says `12 min walk
from the ferry`, with the modes, a name field, `Your search and your pin go to
WhenBoat to find the place and work out the time. We don't keep them.` and `Use
this place`. The map starts at the place in use, else at the terminal. The modes
start on the way picked in the sheet. While the router works
it says `Working out the time…`
([rules](../domain/arrive-by.md#what-is-asked-about-a-place)). It credits
`© OpenStreetMap contributors`. In the apps it takes 62 % of the height at most
and scrolls at large text, so the map stays in view.

A pin saved with the name of a saved place moves that place, at every terminal
that uses it. The minutes the rider gave the place go, since they were for the
old spot. A pin with no name is always another place.

**The address field.** Over the top of the pin's map: `Address or place`. It
doesn't take the focus by itself, so the map shows first. While the rider types,
up to six suggestions open under it, each a name over its city, with the credit
always in view below them ([address-search.md](../domain/address-search.md)). In
the apps the card makes room while the rider is in the field. The keyboard's
search key takes the first suggestion.

A pick moves the pin and the map, close in, and from there it is a pin like any
other: the same rounding, question and name field. The place's name goes into the
name field, by as many whole words as fit, unless the rider wrote one or a saved
place somewhere else has that name. The
nearest number is another address, so it leaves the name empty. A suggestion that isn't the exact spot says
so: `Nearest number` before its city, and the card's first line is `Close, but not
exact. Move the pin to the right spot.` until the pin is moved. When nothing fits:
`Nothing found. Try the street and city, or tap the map.` When the service can't
answer: `Search isn't working right now. Tap the map instead.`

The field hides with no connection, where the service has no address search, and
where a pin isn't sent. There the row in the sheet is `Drop a pin on the map`.

**With no connection** the pin row is replaced by one line that says the map is
off. Saved places and minutes work.

## Stored on the device

| What | Shape |
|---|---|
| Saved places | `id`, `name`, latitude and longitude in millionths, whether its pin may be asked about, and the router's answers. 12 at most, and a new one never replaces an old one |
| FROM's choice, per terminal | `none`, or a place with a mode and optional minutes |
| TO's choice, per terminal | A place with a mode and optional minutes, minutes, usual, or the terminal |
| The time | `at`, `setAt`, FROM and TO |

A name is one line, trimmed, of at most 24 characters. A character is never cut
in half.

Only the text typed to find a place, and a pin's rounded point to be timed, are
sent ([rules](../domain/arrive-by.md#what-is-asked-about-a-place)). Resetting
WhenBoat erases all of it.

<!-- files -->

## Code that follows this page

- **Apple:** [AddressField.swift](../../apple/WhenBoat/Views/AddressField.swift), [AppModel+Ends.swift](../../apple/WhenBoat/App/AppModel+Ends.swift), [ClockState+Ends.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ClockState+Ends.swift), [EndsRoute.swift](../../apple/WhenBoat/Views/EndsRoute.swift), [EndsSheets.swift](../../apple/WhenBoat/Views/EndsSheets.swift), [OnlineWatch.swift](../../apple/WhenBoat/Services/OnlineWatch.swift), [PinScreen.swift](../../apple/WhenBoat/Views/PinScreen.swift), [RouteEndRow.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/RouteEndRow.swift), [TripEnds.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripEnds.swift)
- **Android:** [AddressField.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AddressField.kt), [Ends.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Ends.kt), [EndsController.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/EndsController.kt), [EndsRoute.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/EndsRoute.kt), [EndsSheets.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/EndsSheets.kt), [PinMap.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/PinMap.kt), [PinScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/PinScreen.kt), [RouteModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/RouteModel.kt), [ScreenActions.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/ScreenActions.kt), [StoredEnds.kt](../../android/app/src/main/kotlin/dev/whenboat/app/trips/StoredEnds.kt), [TripEnds.kt](../../android/app/src/main/kotlin/dev/whenboat/app/trips/TripEnds.kt)
- **Web:** [EndsSheets.astro](../../web/src/components/EndsSheets.astro), [ends-ui.ts](../../web/src/lib/client/ends-ui.ts), [ends.ts](../../web/src/lib/client/ends.ts), [pin-map.ts](../../web/src/lib/client/pin-map.ts)

<!-- /files -->
