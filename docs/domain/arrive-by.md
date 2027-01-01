# Arrive by a time

A rider can set the time they need to be somewhere. The app then answers
about the boat that gets them there by that time, in place of the next boat.
It is optional, and clearing it brings the next boat back.

Pinned by
[`service/fixtures/arrive/cases.json`](../../service/fixtures/arrive/cases.json).
The hand-written cases are in `service/fixtures/arrive.mjs`. If prose and
fixtures disagree, the fixtures win. Fix the prose.

## What the rider sets

| Setting | Meaning |
|---|---|
| Leaving from | Where they are now, a place they saved, or their own minutes to the ferry |
| Going to | The far terminal, a place they saved, or their own minutes after the ferry |
| Be there by | A clock time, in the terminal's time zone |

A time with no date is the next time the clock reads it: `8:00` set at 9 PM is
tomorrow's. When the clocks go back, `1:30` has two instants, and the first one
still ahead counts. The label
names the day when it isn't today (`Arrive by 8:00 AM
tomorrow`), and the sheet always does. On a 12-hour clock the time the rider set
always shows AM or PM. The setting ends when its time comes, and the answer goes back to
the next boat.

− and + move the clock's reading by 15 minutes: from `7:57`, + goes to `8:12`.
From `1:45` on the night the clocks go back it goes to `2:00`. In the hour that
repeats that night, a step takes the first of the two times still ahead that is
later (+) or earlier (−) than the time set: from the second `1:30`, + goes to
the second `1:45` even while the first is still to come. A time the spring
change skips is stepped over. A step that has no later (+) or earlier (−)
time to give is off: at 4:48 PM, − does nothing from `5:00 PM`, because the next
`4:45 PM` is tomorrow's.

A new setting starts at the first full hour, at least an hour away, that a
boat gets the rider there by, looking 24 hours ahead. With none, it starts at the
first of those hours. At 8:30 PM, with no more boats that night, that is a time
tomorrow morning.

Leaving from a saved place changes the headline, because `here` would be
wrong: `Leave Home in 12 min`, or `Leave in 12 min` for typed minutes. The
engine input is `Plan.origin`.

## When a boat gets the rider there

The timetable's arrival, plus a fresh delay to the departure, plus the minutes
after the ferry, rounded up to the minute. An early departure never makes the
arrival earlier. A boat with no arrival time in the timetable is never chosen.
It stays in the table with its usual words.

| Minutes to spare | Kind | Words |
|---|---|---|
| 5 or more | early | `8 min early` |
| 1 to 4 | tight | `3 min early, tight` |
| 0 | tight | `just on time` |
| Below 0 | late | `17 min late` |

## Which boat

Only the boats of the day count: those that leave in the 24 hours from
3:00 AM before the time. Last night's boat is never the answer for 9:00 AM.

The boat is the first of these that exists:

1. The latest boat the rider can still catch that is early.
2. The latest they can still catch that is tight.
3. The latest that gets there in time, is past its leave time, is still in
   port, and is not known to be out of reach.
4. The boat they can catch that gets there soonest. It is late.

Of two boats that leave together, the one that arrives first wins. With no
such boat, the answer is the one without a time. A cancelled boat is never
chosen. A boat the rider taps stays the answer, and the lines describe it.

The lines always describe the boat in the answer. At the terminal, a boat past
its leave time is never the answer ([leave-time.md](leave-time.md)), so step 3
doesn't apply there and a tap doesn't bring such a boat back, even while it is
delayed and still in port. When only that boat would do, the time can't be met.

## The lines

- `There about 8:52 · 8 min early` for the boat in the answer.
- `Miss it and you're there about 9:17` when the next boat would be late.
  Otherwise the next line names the next boat: `Then the 6:05 ferry, there
  about 6:42`, or `The 6:05 ferry is tight: there about 6:42`. The next boat is
  the very next one: when it has no arrival time there is no such line.
- The table is every boat of the time's day still in port (`listed`). Each one
  that could be the answer and has a known arrival (`rows`) gets it and its
  difference. A suspended boat, one with no arrival time, or one past its leave
  time while the rider is at the terminal shows none.

## When no boat gets there

The app says why, then `Soonest is about 7:57, 12 min late` when there is a
boat to take. Checked in this order:

| Reason | When |
|---|---|
| `mayNotRun` | A boat that would do is marked suspended by the operator's alert |
| `left` | The last boat that would do has left since the rider set the time |
| `tooLate` | A boat would have done, but it is too late to catch it |
| `noTimetable` | No boat to offer, and the timetable doesn't cover that day |
| `noBoat` | No boat that day arrives in time |

A boat has left when its last estimated departure, not the timetable's, is
past: one that was still in port when the rider set the time counts as `left`,
never as `tooLate`. For this check an old estimate still counts. It moves no
arrival, where only a fresh one does.

After `left`, the rider may be on that boat, so a second line says
`If you're on it, you're there about 8:52`. The line goes at 8:52.

In the sheet, a button offers another time: the soonest arrival, or with no boat
left to take, the time a new setting would start at. It offers none for a day
without a timetable.

The answer panel says why. The row where the time was set has the soonest arrival,
under `Can't make 9:00 AM` (`Can't make 8:00 AM tomorrow`) after `tooLate` and
`noBoat`. After the others a boat may still do it, so the row keeps
`Arrive by 9:00 AM`.

## Minutes for a place

A place is a point the rider picked on the map, with an optional name. The
router ([travel-router.md](travel-router.md#from-an-answer-to-minutes)) gives
the minutes for walk, bike and drive once it has answered for the place, the
terminal and the direction. Until then, and for a way it has no path for, the
bundled travel table ([travel-time.md](travel-time.md)) gives them. The table
is built toward the terminal and is read the same way in both directions.

- The rider's pace applies, never below the floor.
- A point on the map doesn't move, so there is no allowance for an old fix.
- A drive after the ferry is a ride: 5 minutes to be picked up, no parking,
  and no allowance for the approach to the terminal.
- When neither gives minutes, the rider picks them.
- The table reads one operator's gates at a terminal. Where the trip's boats use
  another's (`locationApplies`, [leave-time.md](leave-time.md)), it gives no
  minutes for a place at that terminal, at either end. The router counts every
  operator's gates, so its answer is used there too.

## What is asked about a place

- Only a place set with a pin, on a screen that says the pin is sent. A place
  saved before the apps said so is never asked about, until it is set again.
- Nothing for a rider the app store says is under 13
  ([age.md](../flows/age.md)): the table answers. Where the rider is now has
  its own switch and rules ([travel-time.md](travel-time.md#more-exact-times)).
- The pin's point rounded to the router's grid, the terminal and the direction.
  No name, no ID, no minutes and no time.
- Once per place, terminal and direction. On the pin screen that is when the
  pin has stayed put for 0.7 s, and never where it starts. A place without an
  answer for the trip on screen is asked about from the main screen.
- One question at a time.
- After a `429` or `503` nothing is asked for as long as `Retry-After` says, a
  day at most, and for a minute after any other failure. A place or terminal
  the router doesn't cover (`400`, `404`) isn't asked about again until the app
  restarts.

The address field over the pin's map asks another question, about the text in it
([address-search.md](address-search.md)):

- From the third character, once the typing has paused for 0.2 s. A question
  that is out when the rider types on is dropped.
- The text, up to 120 characters, and nothing else. It is kept neither on the
  device nor by the service. The place they use is saved like any pin.
- Never for a rider the app store says is under 13, or with no connection.

The pin's card says `Working out the time…` for 4 seconds at most, then shows
the table's minutes. An answer that comes later still replaces them, and is
kept with the place.

Places, their names, the answers, minutes and the time are stored only on the
device.

<!-- files -->

## Code that follows this page

- **Apple:** [Arrive.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Arrive.swift)
- **Android:** [Arrive.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Arrive.kt)
- **Web:** [arrive.ts](../../web/src/lib/engine/arrive.ts), [place-search.ts](../../web/src/lib/client/place-search.ts)

<!-- /files -->
