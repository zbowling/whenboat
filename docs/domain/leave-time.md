# Leave-time rules

These rules are the product. Each platform implements them natively: Swift in
`apple/WhenBoatKit`, Kotlin in `android/core`, and TypeScript in
`web/src/lib/engine`. Each implementation must pass the hand-written golden
fixtures in [`service/fixtures/`](../../service/fixtures/README.md). If prose
and fixtures disagree, the fixtures win. Fix the prose.

## Inputs

- **Board**: a `DepartureBoard` (the `/departures` response shape). Apps build
  it offline from cached day files; see [Boards](#boards-offline).
- **now**: an injected instant. Nothing reads the system clock directly.
- **Plan**: `accessMinutes` (the rider's
  [usual time](commute-model.md#without-an-estimate-your-usual-time) to the
  trip's FROM terminal), `marginMinutes` (the buffer, `Arrive early`) and
  `accessTo` (`terminal`, or Woodstock's `dock`). The rider's way of getting
  there and pace come with the trip
  ([commute-model.md section 3](commute-model.md#3-travel-time-the-estimate-your-pace-and-the-buffer)).
  - `placeLabel`: the name of a place the rider leaves from
    ([arrive-by.md](arrive-by.md)), or null.
  - `ownMinutes`: the minutes are the rider's own. Only `holdBasis` reads it
    ([travel-time.md](travel-time.md#the-basis-and-the-hold)).
  - A commute window's plan, which only fixtures make
    ([the older path](#the-commute-direction-before-the-commute-model)), has
    `"work"` or `"home"` as its `placeLabel`. It also has `mode`, the window's
    way of getting there, and `parkingMinutes`, the part of a drive's minutes
    that is parking and the walk to the gate, or null. A trip leaves both
    null.
- **deviceTimeZone** and **clock** (`h12` | `h24`).
- **here** (optional): the in-memory location state of
  [travel-time.md](travel-time.md). With `here = null` every rule on this page
  is unchanged. With a usable band near departure, a from-here basis replaces
  `accessMinutes`. A firm, current fix may give more time than the rider's
  usual time, only for today's boats within 90 minutes and never below the
  band's floor. Any other estimate only moves a leave-by earlier
  ([commute-model.md](commute-model.md#the-candidate-the-hold-and-the-basis)).

## Per sailing

```
estimate      = none | fresh (observed ≤ 600 s ago, inclusive) | stale
effectiveDep  = predicted if (fresh AND predicted < scheduled) else scheduled
leaveBy       = effectiveDep − (accessMinutes + marginMinutes) minutes
retainUntil   = max(scheduled, predicted) if fresh else scheduled
usable        = status == scheduled AND boarding != none AND alighting != none
catchable     = usable AND leaveBy ≥ now          ← inclusive deadline
secondsLeft   = floor((leaveBy − now) / 1 s)      ← rounds toward "leave now"
```

- A delay never grants extra time. A fresh *earlier* estimate brings the
  deadline forward.
- A boarding-line window
  ([travel-time.md "Driver defaults"](travel-time.md#driver-defaults-provisional))
  adds no minutes, for any way of getting there. It only adds the
  footnote's note when the answer's sailing is in one.
- An explicit cancellation or a skipped stop removes the sailing
  immediately. A missing update is not a cancellation.
- A sailing the operator's alert calls suspended stays listed and marked, and
  is never the next boat ([suspensions.md](suspensions.md)).
- Work in instants. Render wall-clock times only in the board's `timeZone`.

## Choosing the answer

`primary` is the first catchable sailing ordered by effectiveDep, then
scheduled departure, then id. `next` is the second.

| Condition (evaluated in order) | state |
|---|---|
| the first boat of today that could still be caught but for the operator's alert comes before today's next boat that isn't suspended, that next boat is on the same route or there is none, and no boat is picked | `suspended`, with no primary and no next ([suspensions.md](suspensions.md#the-answer)) |
| primary exists and (its local departure date or its service date is today) | `leaveNow` if secondsLeft < 60, else `leave` |
| board coverage is null | `unverified` |
| today's date status is `noService` | `noServiceToday` |
| today's date status is `service` | `noMoreToday` |
| coverage end ≤ today | `expired` |
| otherwise | `unverified` |

With no time to the terminal, `leave` and `leaveNow` become `untimed`
([No time to the terminal](#no-time-to-the-terminal)). That is so with
location off, and near departure with location on when the rider is too far
away or nothing places them. It never replaces the at-the-terminal answer.

### A picked sailing

A tap on a boat's row, on the main screen or in the full timetable,
makes the answer about that boat. The engines take its sailing id as
`picked` and set `picked: true` on the answer. The cases are in
`picked/cases.json`.

- The pick is the primary while it can still be caught. The next option is
  the first catchable boat after it. A pick that isn't on the board changes
  nothing, and neither does picking today's next boat. With no time to the
  terminal, or too far away, the answer counts to the pick's departure
  (`untimed`).
- A picked boat past its leave time is the primary until it leaves
  (`now < retainUntil`): the state is `leaveNow` and the headline `Leave now`,
  because the rider may be quicker than their usual minutes. It changes
  nothing when it is cancelled, when location says it can't be reached (its
  row says `can't …`), or when the rider is at the terminal, where the
  answer already counts to the departure.
- The headline, detail and spoken answer read as they do for the next boat.
  The detail of a boat of another day names the boat and its day, `For the
  7:10 AM ferry tomorrow`, and leaves the leave time to the headline. A boat
  whose leave time falls on a different day than its departure gives both:
  `Mon 12:15 AM ferry · leave by tomorrow 11:55 PM`.
- At the terminal the headline counts to the departure of a picked boat that
  leaves today. One after midnight or on another day keeps its leave time, and
  today's rows still give their arrivals
  ([at the terminal](commute-model.md#at-the-terminal)).
- The notes about earlier boats (`Past your usual leave time…`, a cancelled
  one) are left out. The rows say them.
- The rows don't move. The picked one is highlighted.

The rows are pinned by `rows/cases.json`:

- The main screen lists the first three sailings still in port, whatever their
  status and whatever is picked. The full timetable lists them all.
- One row at most is highlighted: the primary's, while the state is `leave`,
  `leaveNow` or `untimed`, or the answer is at the terminal. In every other
  state the panel isn't telling the rider to leave for a boat, so tomorrow's
  first boat isn't highlighted under `No more boats today`.

The screens share these rules:

- A tap on a row whose boat can be caught, or still might be, shows it in the
  panel: `leave now · might make it` and `past leave time` are tap targets
  while the boat is in port. So is every boat with no leave time, when the
  answer is `untimed` or [too far](travel-time.md#too-far-the-answer-pinned-by-the-too-far--scenarios).
  The boat the panel already shows stays there, and the panel comes back into
  view.
- A tap on any other row does nothing: a boat location says can't be reached,
  and one that is cancelled, suspended or has left. The row is plain text,
  never a disabled button.
- **The boat of a leave alert.** Once a leave alert has sounded, its boat is
  the panel's as if picked, for its own trip, until the boat leaves. `Show
  6:05 ferry` ends that, and a tap on the alert brings it back. A pick of
  another boat goes before it. Time away from the app doesn't end it. Where the
  panel has `On my way`, it is for that boat.
- **An alert that has sounded is no longer set.** The bell on its row, `Reminder
  set`, the confirmation on the main screen and its entry in Settings go when it
  sounds, so nothing shows a time that has passed as set. `Remind me to leave`
  is back while the leave time is ahead. A cancellation of that boat is still
  said, until it leaves.
- A row never opens a reminder. `Remind me to leave` in the panel does. A
  row with a reminder set shows its bell and keeps the same tap. The panel
  edits that reminder. So does a tap on its row in Settings on iPhone, iPad and
  Mac, in Woodstock too: it opens that boat's sheet. The web board has the line
  under the answer for it. Android's Settings only removes it.
- Under a pick the panel offers the boat the answer would choose without it,
  by its time: `Show 5:20 ferry`, heard `Show 5:20 PM ferry`. That boat can be
  earlier or later than the picked one, and with an arrive-by time it is the
  time's boat. It is `Show today's 5:20 ferry` when
  the picked boat leaves on another day. There is no link when the answer
  without the pick has no boat to leave for today, or is about the same one
  (`Leave now · Might make the 9:36 ferry` on the last boat). `Remind me to
  leave` is for the picked boat, and goes once its leave time has passed.
- Changing how you get there keeps the pick. Changing the trip or its
  direction ends it, and so does five minutes away from the app. It is
  never saved.
- Widgets, the menu bar title, Live Activities, the watch, Siri, sharing
  and the timetable's scroll position stay on the next boat.

### The gate

Some terminals board from gates, and the timetable says which gate each
sailing uses ([data-pipeline.md](../data-pipeline.md#gates)). A sailing
carries it as `gate`, the letter alone, for the terminal it leaves from. The
cases are in `gates/cases.json`.

- The line about the answer's boat ends with it: `Leave here by 5:00 · 5:20
  ferry · Gate G`, `Might make the 5:20 ferry · est. 5:28 · Gate G`, `You're
  at the terminal · 5:20 ferry · Gate G`. Heard, it ends the same sentence:
  `Leave here by 5:00 PM for the 5:20 PM ferry, Gate G.`
- With [no time to the terminal](#no-time-to-the-terminal) it follows the
  ferry, so it isn't taken for the arrival's: `5:20 ferry · Gate G · arrives
  5:45`.
- On the trip and the countdown it ends the line about the followed boat:
  `Be there by 5:15 · 5:20 ferry · Gate G`, `On track for the 5:20 ferry ·
  Gate G`.
- Lines about another boat (`Next option`, `Next: tomorrow …`, notes, `If
  you miss it`) leave it out, and so does a boat the rider can't make.
- A row shows the gate of a boat still to board, under its departure, heard
  after the ferry: `5:20 PM ferry, Gate G, leave by 5:00 PM`. A departed or
  cancelled boat has none.
- The gate comes from the timetable, so a change made on the day isn't in
  it. It never changes a time, a state or a reminder.
- Where the timetable names no gate, nothing is said about one.

### A boat still in port

`noMoreToday` means no usable sailing today can be made on the plan's
minutes. It doesn't mean every boat has left. When one hasn't, the answer
talks about that boat and never says `No more boats today`. The rule is the
same on every surface: say the most helpful thing that is true.

The **boat still in port** is the most recent usable sailing whose
deadline has passed and which is still in port (`now < retainUntil`), among
those that depart today or are on today's service. A boat of tomorrow's
service with a later deadline doesn't hide it. Its
reach class comes from travel-time.md "Per sailing". **Other ways** are the
rider's other estimated ways from the same fix (`here.ways`: walk, bike or
drive, each with the minutes a tap on it would start from and its band's fix
time). A way **would make it** when its band is usable (its own `maxAge`)
and `effectiveDep − (minutes + margin) ≥ now`, inclusive. `effectiveDep` is
never later than the timetable, so a delay never makes a way count. Other ways are
named only beside a reach class (never at the route's other end or at
FROM), in the order walk, bike, drive. At FROM the boat still in port is
never out of reach: its class is `tight`.

| The boat still in port | headline | detail | next | notes |
|---|---|---|---|---|
| none (every usable boat today has left) | `No more boats today` | `Next: …` (as below) | `Last boat today was 8:10` (the last **usable** boat on today's service) | — |
| tight | `Leave now` | `Might make the 7:30 ferry · last boat today` (`Might make the 7:30 ferry` when another usable boat on its service date leaves after it) | `Next: …` | `Biking or driving could make the 7:30 ferry` when another way would make it |
| cannot, another way would make it | `Too late to walk` (`… to bike`, `… to drive`) | `Biking or driving could make the 7:30 ferry` | `Next: …` | — |
| cannot, no other way | `Too late to walk` | `Next: …` | `Last boat today leaves at 7:30` | — |
| no reach class (no location, an expired band, the other end) | `Past your leave time` | `Next: …` | `Last boat today leaves at 7:30` | — |

- `Next: …` is the `noMoreToday` detail: tomorrow's boat with its leave-by,
  or the no-boats line.
- A fresh estimate that moved the boat adds ` · est. 7:38` to every line
  that names it (`Last boat today leaves at 5:20 · est. 5:30`, `Driving
  could make the 10:35 ferry · est. 10:45`).
- It is the last boat today when no usable boat on its service date leaves
  after it (`retainUntil`). A later boat that has already left doesn't count,
  so a late 5:20 still in port after the 6:05 has gone is the last boat, with
  the last boat's 5 min of reach slack. When
  another boat does leave after it (rare: that boat would be catchable),
  `next` is rule 2's note instead of `Last boat today leaves at`.
- `missed` is the boat still in port, so the track notes it.
- The text changes when it leaves (`retainUntil` is a text change), when a
  named way's band expires (`observedAt + maxAge + 1 ms`) and when a named
  way's own leave-by passes (`+ 1 ms`).
- With the commute model the footnote names the minutes that boat was
  judged on (the band, when its leave-by came from the band), so the
  journey line's leg agrees with the headline. At FROM it names the
  [usual time](commute-model.md#at-the-terminal).
- In `leave` and `leaveNow`, another way that would make rule 2's sailing
  adds a note right after rule 2's: `Driving could make the 5:20 ferry`.
- Spoken: the headline, the detail, the next line and the notes, each with
  ` · ` heard as `, `.
- Pinned by the `still-in-port-*`, `here-tight-other-way`,
  `last-boat-you-can-take`, `here-last-boat-slack`,
  `here-no-more-today-note` and `expiring-early-estimate-on-the-last-boat`
  scenarios, and by the track and continuum cases that show a boat in port.

"Today" means the terminal-local date of `now`. Date statuses are the
board's, which are **per pair** (see [Boards](#boards-offline)): a day the
region runs boats but this pair has none is `noService`, so the water
shuttle on a Monday says `No boats today`, never `No more boats today`.

### No time to the terminal

With location off, a rider who has set no time to the terminal has given the
app nothing to work with. A guess of 10 minutes would look like an answer, so
the app counts to the boat instead and never says when to leave.

`untimed(canLocate, locationOn, source)` is true when all three hold (pace
`untimed`):

- the device can use location. A device that can't (the Mac) keeps the
  default 10 minutes;
- location is off: the switch, the permission, or approximate only;
- the [usual time](commute-model.md#without-an-estimate-your-usual-time)'s
  source is `default`: the rider typed no time, and no earlier trip taught one.

The plan then carries `untimed`, with no minutes and no buffer, so every
leave-by is the departure. The state is `untimed` wherever it would be `leave`
or `leaveNow`; every other state is unchanged.

| Part | Text |
|---|---|
| Headline | `Departs in 22 min` |
| Detail | `5:20 ferry · arrives 5:45`; `5:20 ferry · est. 5:28` when a fresh estimate moved it |
| Footnote | Why there is no time: `Your time to the terminal isn't set` (Woodstock: `the dock`), `Too far to walk from here` or `No estimate from here`; then the boarding line's note when the boat is in a window |
| Glance | `Departs at 5:20`, and `Then 6:05 ferry` with no arrival. The line between them is where the boat goes on a widget (`to Alameda Seaplane`), since the title already says the time, and `5:20 ferry` on Android's tile |

The day's last boat, held in port by a later estimate, stays the answer until
it leaves. When several are held, it is the last of them. A reminder can still
be set: its sheet starts at the default minutes, which the rider sees and can
change.

`Leave here in` returns as soon as the rider sets a time or location is on.
Pinned by the `untimed-*` scenarios.

**With location on** the same answer covers two more cases, only while the
usual time's boat leaves today within 90 minutes (`planNow`):

- the rider is too far away to walk or bike
  ([travel-time.md](travel-time.md#too-far-from-here); `answer.tooFar` is
  true, the `too-far-*` scenarios);
- nothing places them and they have no time of their own
  ([travel-time.md](travel-time.md#no-way-to-place-the-rider); the
  `unplaced-*` scenarios).

Widgets, the watch, Siri and the tile follow the same rule for a trip the app
has never timed. Nothing then asks for location, and walk, bike and drive aren't greyed.

## Text (English, identical on every platform)

**Language.** Every engine function that returns words takes `lang`
(default `en`): one of `en`, `es`, `zh-Hant`, `zh-Hans`, `tl`, `vi`. The
English below is the spec. Each string is a template in
`service/fixtures/strings/<lang>.json` under a stable key, filled by the
same rules on every engine ([localization.md](../localization.md),
"Catalog format"): `{name}` is a value, and `{name|form}` is a word from that
language's `forms`, `one` when the value's first number is exactly 1, else
`other` (English `1 minute` / `2 minutes`; Spanish `a la 1:20` / `a las
5:20`). Day periods (`time.am`, `time.pm`, `time.withPeriod`), weekdays,
months, `today`/`tomorrow`, the date (`date.absolute`), the zone's name
(`zone.<IANA id>`), the list words and the sentence punctuation
(`punct.sentenceJoin`, `punct.sentenceEnd`, `punct.spokenSeparator`) come
from the catalog, never from the platform's locale data. A spoken answer
joins its sentences with `punct.sentenceJoin` and ends with
`punct.sentenceEnd` unless the last sentence already ends with it (Spanish
`p. m.`). Times, states and sailings never depend on `lang`; only words
do. `service/fixtures/l10n/cases.json` pins answers, labels, a reminder,
Live Activity lines and a pace line per language, written by hand from the
catalogs.

Times in `h12` are `5:20`, with no day period on the main screen. In `h24`
they are `17:20`. Notifications and confirmations add the day period:
`5:20 PM`.

| state | headline | detail | next |
|---|---|---|---|
| leave | `Leave here in N min` (< 60 min), `Leave here in H hr M min` / `Leave here in H hr` (< 3 h), `Leave at 6:50` (≥ 3 h) | `Leave {place} by {leaveBy} · {scheduled} ferry` (`Leave by …` with no place) | `Next option: leave {next.leaveBy}` if next has the same service date, else `Then {time} ferry · arrives {time}` or `Last boat of the day` (see "The day's last boat" below) |
| leaveNow | `Leave now` | as above | as above |
| noMoreToday | `No more boats today`, or a boat still in port's headline ([above](#a-boat-still-in-port)) | `Next: {day} {time} ferry · leave by {time}` (see "Another day" below), or `No verified timetable for tomorrow yet`, `No boats tomorrow`, `No boats in the next N days`, or `No verified timetable after Tue Dec 8` | `Last boat today was {time}` |
| noServiceToday | `No boats today` | as noMoreToday | — |
| expired | `Timetable expired` | `Verified timetable ended Sun Dec 6` | `Check the operator for current times` |
| unverified | `Timetable unverified` | `Next: …` if known, else `Coverage unknown · check the operator` | — |
| untimed | `Departs in 22 min` | `5:20 ferry · arrives 5:45` ([above](#no-time-to-the-terminal)) | `Then 6:05 ferry · arrives 6:30` |
| suspended | `Suspended`, or `Unconfirmed` once the alert is gone | `Timetable: 5:20, then 6:05` | `These boats may not run` ([suspensions.md](suspensions.md#the-answer) has the other words) |

**Another day.** In the `Next: …` detail the sailing is labelled by the
terminal-local date it *departs* (`today`, `tomorrow`, `Mon`, `Mon Dec 14`),
not by its service date, and both times include the day period in 12-hour
time: `Next: Mon 7:00 AM ferry · leave by 6:40 AM`. When the leave-by falls
on a different day from the departure, it gets its own day label:
`Next: Mon 12:15 AM ferry · leave by tomorrow 11:55 PM`.

**The day's last boat.** `Last boat of the day` needs every other usable
boat on the answer's service date to have left or to depart before it, by the
departure the answer uses: a late 5:20 doesn't come after the 6:05. When the
only boats that follow are past their own leave time, the line names the first
of them with its arrival, `Then 12:30 ferry · arrives 12:55`, with no leave time
(heard `Then the 12:30 AM ferry arrives at 12:55 AM`), or `Then 12:30 ferry`
with no arrival in the timetable. It happens to a picked boat that is past its
leave time, and at the terminal before a boat after midnight. `Answer.next`
stays the next boat that can be caught, and the boat's own row and its place on
the track say what they always do.

**No catchable sailing ahead.** Look at the board dates after today, in
order. Only `service` and `noService` count as verified:

- The first date is unverified (or there are none): `No verified timetable
  for tomorrow yet`.
- Every date is verified: `No boats tomorrow` (1) or `No boats in the next
  N days`.
- A run of verified dates is followed by an unverified one: `No verified
  timetable after {last verified date}`.

Verified no-service days are never stretched over unverified ones.

Notes appear for `leave` and `leaveNow`, in this order (a boat still in
port has its own lines, [above](#a-boat-still-in-port)):

1. `5:20 ferry cancelled` or `5:20 ferry skips this stop`, for each such
   sailing departing between now and the answer.
2. `Past your usual leave time for the 5:20 ferry`, with ` · est. 5:28`
   appended when a fresh estimate differs. This covers the most recent usable
   sailing whose deadline has passed but which hasn't left yet (now <
   retainUntil). The rider may already be walking. With location
   ([travel-time.md](travel-time.md) "Per sailing"), a usable band and not at
   the route's other end, a reach class replaces the wording:
   - tight: `Might make the 5:20 ferry if you leave now`;
   - cannot (a confident band whose running bound, counted from the fix,
     arrives after `retainUntil`, plus 5 min on the day's last boat): `Can't
     walk to the 5:20 ferry in time`, `Can't drive to the 5:20 ferry in
     time` or, by bike (travel-time.md "Bike"), `Can't
     bike to the 5:20 ferry in time`;
   - no reach class, but the deadline came from location: `Past your leave
     time for the 5:20 ferry`.

   Each takes ` · est. 5:28` as above. With a reach class, another way that
   would make it follows: `Biking could make the 5:20 ferry`.
3. For the answer's own estimate:
   - Later: `Estimated 5:28 departure · still leave by 5:00`.
   - Earlier: `Estimated 5:17 departure · leave by 4:57`.
   - Stale: `Estimate of 5:15 is 28 min old · using timetable`.
4. `Timetable coverage unknown` when coverage is null.

The [at-the-terminal answer](commute-model.md#at-the-terminal) keeps note 1, the
stale estimate and note 4. It has no note 2, and no later or earlier estimate:
those give a leave time, and its headline already counts to the estimate.

`zoneNote` is `Times in Pacific Time` when the device zone differs from the
board zone.

### Spoken answer, footnote and rows (engine strings)

These come from the engine, with Kotlin's wording as the reference, and
every scenario pins them (`expect.spoken`, `footnoteSegments`, `footnoteSpoken`, and `rows` where
listed).

- **Spoken answer** (`spokenAnswer`; Kotlin `core/engine/Speech.kt`). It's one
  sentence for screen readers and Siri, and every time in it carries its day
  period (`5:20 PM`; 24-hour `17:20`). ` · ` becomes `, `. Parts are joined
  with `. ` and the sentence ends with `.`.
  - Leave states:
    - the headline in words: `Leave here in 12 minutes`, `Leave here in 1 minute`,
      `Leave here in 1 hour 15 minutes`, `Leave now`, `Leave at 6:50 AM`;
    - `Leave work by 5:00 PM for the 5:20 PM ferry` (`Leave by …` with no
      place, `Leave here by …` from a location basis);
    - `Next option: leave at 5:45 PM`, `Then the 12:30 AM ferry arrives at
      12:55 AM` or `Last boat of the day`;
    - the notes, then the zone note.
  - Other states: the headline, the detail, the next line, the notes, then
    the zone note: `No more boats today. Next: tomorrow 7:10 AM ferry, leave
    by 6:50 AM. Last boat today was 8:10 PM.`
- **Footnote**, as segments in order:
  1. The plan. A trip's is in
     [commute-model.md "Footnote"](commute-model.md#footnote-engine-strings)
     (`10 min to the terminal + 5 min early`). A plan without a trip
     (whenboat.com's clock, the `whenboat` CLI and the MCP server) reads
     `10 min to the terminal + 5 min margin`. Only fixtures make the others:
     - a commute window: `Walk 15 min + 5 min margin` (also `Bike`, `Drive`,
       `Transit`, `Other`), with ` + 6 min parking` after a drive's minutes
       when they leave parking out;
     - a dock: `8 min to the dock + 2 min margin`;
     - with location: the band's label (see travel-time.md).

     Heard: `Walk 15 minutes, plus 5 minutes' margin`.
  2. At most one location segment (travel-time.md).
  3. The boarding-line note, `boarding line may be long at this time`
     (heard `The boarding line may be long at this time`), when the answer's
     sailing is in one of its terminal's line windows (labels `lineNote`).
     Never in the at-the-terminal answer.
  4. The operator's timetable, from the engine (`operatorLine`, below).
     Scenarios keep a placeholder here, because the words depend on the
     board alone. Apple adds `estimates delayed` while the estimates are old
     (its own word, not pinned).
  5. `Data provided by 511.org`, a link to 511.org, while the board carries
     delays and cancellations (its `realtime.status` is `fresh` or `stale`).
     The same words in every language.
  6. The OpenStreetMap attribution and the demo markers, only with location.

  Pinned by `labels/cases.json` `footnotePlans` and every scenario.
- **Row status** on the main screen, for each sailing still in port
  (`retainUntil > now`). How many rows a surface shows is layout. In order:
  - `cancelled`, `skips this stop`, `no boarding here`, `no drop-off at
    Alameda Seaplane`;
  - `suspended` or `unconfirmed`, for a [marked boat](suspensions.md);
  - with location, a reach class: `leave now · might make it` (heard `leave
    now, might make it`), `can't walk there in time`, `can't drive there in
    time`, `can't bike there in time`;
  - `past leave time`;
  - otherwise `leave 5:00` (heard `leave by 5:00 PM`).

  With no time to the terminal, and for today's boats
  [at the terminal](commute-model.md#at-the-terminal), the arrival takes the
  place of the last three. With no arrival in the timetable the status is empty,
  and the row is heard as the ferry, with its estimate if it has one.
- **Arrival** on each row
  ([commute-model.md section 4](commute-model.md#4-the-office-glance-leave-and-arrive-for-each-boat)):
  `arrives 5:45` (heard `arrives at 5:45 PM`) from the timetable's arrival
  at the destination, `arrivalLabel`; none on `cancelled`, `skips this
  stop`, `no boarding here`, `no drop-off at …` and `can't … there in
  time`. On the main screen and the timetable only (not widgets, the watch,
  notifications or Woodstock rows).
- **The row as a table.** The main screen and the timetable show each row in
  columns: `tableCells` gives the leave time, the departure, the arrival and the
  remaining words, each time with its half of the day (`5:00 PM`, or `17:00` on
  a 24-hour clock), and `tableDay` the heading over a day's rows (labels `tableCells`,
  `tableDays`). At accessibility text sizes layout joins the status and the
  arrival with ` · ` instead (`leave 5:00 · arrives 5:45`).
- **Likely boat**, a guess beside the row that changes nothing else in it, and
  a line on the answer (`Likely boat: Argo`):
  [likely-boat.md](../flows/likely-boat.md).
- **The boat you're on**, beside the rows (`departed`): the latest usable
  sailing no longer in port whose timetable arrival is still ahead,
  `departed · arrives 5:45`, else none. Pinned by every scenario's
  `departed` and labels `arrivals` / `departedRows`.

## Direction

`chooseTrip` picks the trip on screen
([commute-model.md section 2](commute-model.md#2-which-trip-choosetrip)),
pinned by `service/fixtures/trip/cases.json`. Riders have no commutes, windows
or commute days.

### The commute direction (before the commute model)

`chooseDirection` picks between a saved commute's two legs. No app calls it, or
shows its captions and messages. It stays in the engines until the
[cleanup step](commute-model.md#the-cleanup-step), pinned by
`service/fixtures/direction/cases.json` (`cases`, with captions, and
`validation`).

A commute has a home terminal, a work terminal, ISO commute days, and a
morning and evening window `[start, end)` in operator time. Each window has
its own access minutes, margin, mode and place label.

- Automatic choice: **evening** when `morning.end ≤ local time < evening.end`,
  otherwise **morning**. The choice depends only on time of day, so
  browsing at midday shows the evening trip and late at night shows tomorrow
  morning's.
- `inWindow` is true only on a commute day inside the shown direction's
  window.
- A manual flip lasts until the next window end after it was made, when the
  automatic choice would change anyway.
- Caption above the route: `EVENING · AUTOMATIC` (in window), `MORNING ·
  UNTIL 7:30` (manual flip; `UNTIL 19:30` in 24-hour time), `EVENING ·
  OUTSIDE COMMUTE HOURS` (commute, outside its window). A route the rider
  picked without a commute shows `BROWSING`.
- Commute validation (`validateCommute`) returns these messages, in this
  order. Windows are same-day `[start, end)` with start < end, and the evening window starts at or
  after the morning one ends.
  1. `Pick at least one day`
  2. `Home and work need different terminals`
  3. `The morning window must end after it starts, on the same day`
  4. `The evening window must end after it starts, on the same day`
  5. `The evening window must start after the morning window ends`
- `nextAutoChange` is the next window end after `now`.

## Catch this boat (one-off reminders)

- The key is `{region}|{serviceDate}|{tripId}|{originTerminalId}`. Re-arming
  the same key replaces the earlier reminder; it never duplicates.
- `fireAt` is 5 minutes before the per-sailing `leaveBy` (the lead), so the
  rider has time to get ready. When that instant is not ahead of `now`,
  `fireAt` is `leaveBy` itself, with no lead. A reminder saves its lead as
  `leadMinutes`; one saved without it was set for the leave time (0). An
  alert's leave time is `fireAt` plus its lead.
- Arm only when `leaveBy > now`. Otherwise the result is `tooLate`: show `Time to leave now` and up to two
  catchable sailings departing after the chosen one.
- A cancelled sailing returns `cancelled`, with the message `The 5:20 PM
  ferry was cancelled, so its reminder was removed.` and up to two
  alternatives. Pick one explicitly; nothing re-arms automatically. A
  sailing that skips the stop uses the same words.
- Every offered alternative (reminder sheet, notices) is named with
  `alternativeLabel`: `Use the 6:05 PM ferry`, `Use the 7:10 AM ferry
  tomorrow` (see [Timetable lines and alternatives](#timetable-lines-and-alternatives)).
  They are looked for over nine days, never the sailing's own day alone: from
  yesterday, as on the main screen, or from the sailing's service date. So the
  sheet of the day's last boat offers tomorrow's first ones. A
  [suspended](suspensions.md) boat is never offered.
- **An open sheet follows its sailing.** When a new timetable renames the trip,
  the sheet stays on the boat without a word, found as
  [below](#reconcile-new-data-for-an-armed-reminder). When the boat is gone, the
  sheet keeps its layout, says `That sailing is no longer in the timetable` and
  offers up to two catchable boats after the departure it last showed. A boat
  before that departure is never offered, and nothing is when no departure was
  ever known. Pinned by `reminders/cases.json` `sheetSailing`.
- **A boat is gone only on a verified date** (`service` or `noService`), as in
  [reconcile](#reconcile-new-data-for-an-armed-reminder). On any other date it
  may still run. The sheet keeps it, says the date's line (`No verified
  timetable for tomorrow yet`,
  [`dateLine`](#timetable-lines-and-alternatives)) and offers nothing. `Set
  alert` answers with the same line when the timetable drops the boat as it is
  pressed, and so do [Siri and Shortcuts](siri.md#reminders). An alert
  already set stays set, and the rider can still remove it. A sheet opened from
  an alert starts from the boat the alert saved, so it shows that boat's time
  and day although the timetable doesn't list it.
- **The sheet's numbers.** Travel time goes from 0 to 180 minutes. The web board
  takes up to 240, a typed time plus parking. The boarding margin goes from 0 to
  60. A default outside its range shows as it is and can be stepped back: it is
  never cut down, which would make the alert later.
- **The sheet's sound** starts at the armed alert's own, else at the default in
  Settings. Setting an alert never changes that default, so one quiet alert
  doesn't silence the next. The web board has no sound setting and starts at the
  horn.
- With a lead, the notification's title is `Get ready to leave for the ferry`
  and its body `Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to
  Alameda Seaplane.` Without one, or shown at the leave time or later, they
  are `Time to leave for the ferry` and `Leave now for the 5:20 PM ferry from
  San Francisco to Alameda Seaplane.` The web board's notice changes from the
  first to the second at the leave time, with no second horn.
- Show the confirmation `Boat horn set for 4:55 PM` (or `Quiet alert set
  for 4:55 PM`) **only after the OS accepted the schedule request**.
  Otherwise show the real permission or scheduling state. A change to the
  minutes or the sound, or a plan that is no longer armed, takes the
  confirmation away.

### Reconcile (new data for an armed reminder)

The alert instant below is the new `leaveBy` less the reminder's own saved
lead.

Every platform reconciles **every** armed reminder whenever new timetable or
realtime data arrives (a sync, a realtime poll, a cache load, an overlay),
against a board built from that data for the reminder's pair. It uses the
reminder's **saved** travel time, margin and sound, never the trip on
screen's. `reconcile(reminder, board, now)` is pure.

**Finding the sailing (before rule 1).** The reminder's sailing is the
board's sailing with its service date and trip id. A new timetable version
can rename trip ids. SF Bay Ferry's ids embed the calendar period
(`20261102_20270228_…`), so a changed period would rename every trip in it
(not yet seen across two real versions). So when the board verifies the
reminder's service date (`service`/`noService`) and doesn't list its trip
id, the sailing is the one on the board (built for the reminder's pair) with
the same service date and the same scheduled departure as the saved one:

- Exactly one: **re-key** the reminder silently. It now carries that
  sailing's trip id, sailing id and key (`rekey` in the result), and the rules
  below run on that sailing. The rider sees nothing. It isn't a new alert:
  no confirmation and no sound. A platform whose OS request is identified
  by the key replaces it with an identical one under the new key at the same
  `fireAt`.
- None (gone, or retimed even by a minute) or several (ambiguous): the rules
  run without a sailing, so rule 1 uses the saved departure and rule 3 says
  it's gone.

A board that doesn't verify the date never re-keys (rule 2 keeps the
reminder as it is). The first matching rule wins:

| # | Condition | Action | Rider sees |
|---|---|---|---|
| 1 | `now ≥` the sailing's effective departure (a fresh earlier estimate, else the timetable time; the saved departure when the board doesn't list the sailing) | `departed`: end it, no alert | nothing (never `Leave now` for a boat that has gone) |
| 2 | the board doesn't verify the reminder's service date (status not `service`/`noService`, or no board) | `keep` | nothing. Missing data is never a cancellation. |
| 3 | the sailing isn't on a board that verifies its date (a new timetable dropped it, or made the date `noService`) | `remove` | `That sailing is no longer in the timetable`, plus alternatives |
| 4 | the sailing is `cancelled` or `skipped` | `remove` | `The 5:20 PM ferry was cancelled, so its reminder was removed.`, plus alternatives |
| 5 | new alert instant `≤ now` and the saved alert is still ahead | `fireNow`: deliver the alert **once, now**, with the engine's title and body; the saved `fireAt` becomes `now` | `Leave by 4:57 PM …` while the leave time is ahead, else `Leave now for the 5:20 PM ferry from …` |
| 5′ | new alert instant `≤ now` and the saved alert is at or before now | `keep` | nothing (it has sounded, or the OS delivers it this instant) |
| 6 | new alert instant earlier than the saved alert (only a fresh earlier estimate does that) | `moveEarlier` to it: replace the OS request | the new confirmation and summary (`Boat horn set for 4:52 PM`), shown only after the OS accepted it |
| 6′ | otherwise | `keep` | nothing |

- New `leaveBy` is the per-sailing rule above with the saved minutes.
  Alternatives are up to two catchable sailings departing after the
  reminder's sailing, over the same nine days as in the sheet. When a
  weekday route loses Friday's last boat, it offers Monday's first ones.
- **Never later.** A delay, an estimate that expires or goes stale, a
  realtime outage or a timetable time later than the saved alert all give
  `keep`. Once moved to 4:52, an alert stays at 4:52.
- **Idempotent.** The same data delivered twice gives `keep` the second
  time: no second alert, no re-arm, no repeated confirmation. A platform may
  still re-submit an identical request the OS lost (after a restore); that
  isn't a new alert.
- The removal message is shown even after the alert sounded (the rider may
  be walking), until rule 1 ends the reminder.
- **With the app closed**, a removal is still said. The message is saved and
  waits on the main screen until the rider dismisses it or it ends (below), with
  its alternatives' labels made when it is drawn. On iPhone, iPad and Android a
  silent notification with the same words is posted too, when notifications are
  allowed. A new confirmation after `moveEarlier` is saved but never posted. The
  Mac app and the web board learn of a removal when they next get data: the Mac
  app has no background refresh, and the web board works only while its page is
  open.
- **A removal message ends by itself.** It names a time and no day, so on
  another day it would read as that day's boat. It is deleted at the first of:
  - the boat's timetable departure, or after it the moment none of the boats
    the message offers is still to leave;
  - the end of the day the boat departs: midnight in the terminal's time zone.

  A system notification that says the same goes with the message. The message
  for a boat of tomorrow stays through tonight. The web board also
  drops one when its page loads an hour or more after the removal. Pinned by
  `reminders/cases.json` `removalNotice`.
- Edges: rule 1 is inclusive (at exactly 17:20:00, or at exactly a fresh
  17:17 estimate, the boat has gone), and it comes before rules 2–4, so a
  boat that is cancelled, gone or unverified whose time has passed ends
  silently. Rule 5′ covers a saved alert exactly at `now`. Alternatives start
  after the reminder's sailing, never after its alert (a 5:10 boat between
  a 4:55 alert and the 5:20 isn't offered).
- Pinned by `service/fixtures/reminders/cases.json` `reconcile` (`rekey` is
  null in every case that keeps its trip id).

### Delivery (the OS hands over a due alert)

The OS can deliver an alert late: Doze, a reboot, a restricted or rarely used
app, a throttled browser tab. Whenever an alert reaches the app's own code (an
Android alarm, a web timer, an Apple notification the app presents itself),
the platform runs `deliver(reminder, board, now)` with the newest board it
has for the reminder's pair (or none) before showing anything. It's
reconcile at the delivery instant, mapped to what the rider sees:

| reconcile at `now` | `deliver` | Rider sees |
|---|---|---|
| `departed` (`now ≥` the effective departure; a delay never extends it; the saved departure when the board doesn't list the sailing or there's no board) | `drop` | nothing, and the reminder ends. Never `Leave now` for a boat that has gone, however late the OS was. |
| `remove` (gone from a board that verifies its date, cancelled, skips the stop) | `remove` | reconcile's removal message and alternatives, never the alert |
| anything else | `show` | the alert's title and body: when to leave while the leave time is ahead, else `Leave now for the 5:20 PM ferry from …`, even when it's late but the boat hasn't left. With no board the engine gives only the title, and the alert keeps the body it was armed with. |

- A shown alert is stamped with the delivery instant, never the planned
  `fireAt`, so a late alert doesn't look like an on-time one.
- There's no "you missed it" line. A dropped alert says nothing, as rule 1
  does.
- Pinned by `service/fixtures/reminders/cases.json` `deliver`.

## Timetable lines and alternatives

One wording on every platform, from the engine, with a day label. The day
label is the one the `Next: …` detail uses: `today`, `tomorrow`, the weekday
(`Sat`) 2–6 days ahead, otherwise the date (`Mon Dec 14`), all relative to
the terminal-local date of `now`.

- **`dateLine(date, status, today)`**: the one line under a timetable date
  that has nothing to list. It uses the board's per-pair status:
  - `service`: no line (the rows speak).
  - `noService`: `No boats today`, `No boats tomorrow`, `No boats on Sat`,
    `No boats on Mon Dec 14`.
  - `notCovered` or `unknown`: `No verified timetable for today yet`, `… for
    tomorrow yet`, `… for Thu yet`, `… for Fri Dec 25 yet`.
- **`alternativeLabel(departure, now, timeZone, clock)`**: a sailing
  offered instead of one that was cancelled, skipped, gone or too late (the
  reminder sheet and the notices). `Use the 6:05 PM ferry`, `Use the 7:10 AM
  ferry tomorrow`, `Use the 7:00 AM ferry on Mon`, `Use the 5:20 PM ferry on
  Mon Dec 14`. The time carries the day period in 12-hour time (`18:05` in
  24-hour). The day is the date the boat **departs**, so a GTFS 24:30 trip
  is `tomorrow`.
- **`rowDay(departure, now, timeZone)`**: the day under a main-screen row's
  time when its boat departs on another terminal-local day than today
  (`5:20` over `tomorrow`; a Saturday 10:00 PM row followed by Sunday's
  `tomorrow` and Monday's `Mon` rows). null for today. It uses the scheduled
  departure's date, so a GTFS 24:30 trip seen at 11:50 PM is `tomorrow`, and
  the same trip seen at 12:10 AM is today. A time with no day label never
  describes another day's boat. Where the label sits in the row is layout,
  not pinned.
- These replace the per-platform lines (`No boats on this date`, `no boats on
  this route`, `No direct ferries between these terminals on this date`,
  `No verified timetable for this date`, `Remind me for the … ferry`, `Use
  the … ferry instead`). With per-pair status, a `service` date always has
  at least one sailing for the pair, so there's no "between these
  terminals" case left. (Today's boats that have all left are the
  timetable's own departed handling, not a date line.)
- Pinned by `service/fixtures/labels/cases.json` (`dateLines`,
  `alternatives`, `rowDays`) and by the `reconcile` removals.
- Shuttle rows in a full timetable can also carry a connection line
  (`For the 8:00 AM ferry to San Francisco`): display only, see
  [connections.md](connections.md).

## Access estimates (optional)

- Without an estimate, the minutes are the rider's
  [usual time](commute-model.md#without-an-estimate-your-usual-time).
- **From where you are** (optional, off by default;
  [travel-time.md](travel-time.md)). Near departure, a bundled travel table
  gives a band of minutes from the phone's position, with no network
  request.
  - A straight line is only a lookup key into the table and a lower bound on
    the routed path, never an ETA. A fix 650 m across the Estuary still gets
    the routed 29–59 min (`travel/cases.json` lookup `estuary-trap`).
  - A firm, current fix may give more time than the rider's usual time, only
    for today's boats within 90 minutes and never below the band's floor.
    Any other estimate only moves a leave-by earlier
    ([commute-model.md](commute-model.md#the-candidate-the-hold-and-the-basis)).
  - Pinned by `service/fixtures/pace/cases.json` (`hold`, `basis`),
    `service/fixtures/travel/cases.json` and the `here-*` scenarios.
- **From a path's length** (`walkEstimate`, Swift's `AccessEstimator`). No app
  calls it; `service/fixtures/estimates/cases.json` pins it.
  - Path meters × 60 / (pace km/h × 1000), rounded **up**. With no pace, a
    4–5 km/h range: `Roughly 15–18 min (1.2 km at 4–5 km/h) before your
    boarding margin`.
  - A missing, zero or >10 km path gives `Enter your usual minutes`. A
    straight line is never a path: Alameda and Oakland are ~650 m apart
    across the Estuary, and there's no 650 m walk between them.
  - A drive's minutes count as given when they include parking and the walk to
    the gate. If not, the extra minutes are added.

## Boards (offline)

Apps cache the manifest, the terminal catalog and a contiguous range of day
files, plus the latest realtime document, and build boards locally:

- A trip yields a sailing for (from, to) when it visits `from` and later
  visits `to`. Boarding comes from the `from` stop's pickup; alighting comes
  from the `to` stop's drop-off. Order matters: a day whose only trip runs SF
  → Main Street Alameda → Oakland has no Main Street → SF sailing.
- Day files can hold **stay-aboard through trips**: one boat the operator's
  table shows as a single run, which its GTFS splits into two trips at a
  terminal (Saturday SF 9:20 → Main Street Alameda 9:40 → Oakland 9:55). The
  importer adds a two-stop trip for each such ride ([data
  pipeline](../data-pipeline.md#stay-aboard-through-trips)), so a Saturday SF
  → Oakland rider sees those boats instead of only the 10:15 PM one. Board
  builders treat them as ordinary trips. Realtime arrives for them under
  their own trip id.
- Realtime joins on `(serviceDate, tripId)` only. Unknown trips are ignored.
  A trip `cancelled` cancels the sailing. A `skipped` from/to stop marks it
  `skipped`. A prediction at `from` sets `predictedDeparture` and
  `predictionObservedAt` (the trip's own, or else the document's).
- **A realtime time that can't be read is a missing one**, and the rest of the
  document stands: a cancellation next to it still counts. With no time for the
  document the board's realtime status is `none`. An estimate with no
  `predictionObservedAt` is stale, and no note gives its age.
- Board coverage is feed coverage ∩ cached range. Window dates outside it are
  `notCovered`, so a phone that has been offline too long says **Timetable
  expired**, never "No boats today".
- **Date status is per pair.** A covered date takes its day file's status,
  except that a `service` date on which no trip visits `from` and later
  `to` (whatever the pickup, drop-off or realtime status, the same test as a
  sailing) is `noService` **for this pair**. In the bundled timetable
  (checked for Dec 4–12, 2026) the water shuttle has no trips on Mondays,
  and Seaplane, Harbor Bay and South San Francisco have none on weekends,
  while other routes run; those days are `noService` on those pairs. Only the timetable decides: realtime never changes a date's
  status. Dates outside coverage stay `notCovered` (`unknown` without
  coverage) however few trips the pair has there, so expired data still
  never reads as no service. The service's `/departures` follows the same
  rule; day files keep the region's status.
- Pinned by [`service/fixtures/boards/cases.json`](../../service/fixtures/boards/cases.json).
- Owner-written [advisories](advisories.md) never enter boards. They are
  banners only and don't change anything on this page.

### Several operators

One region can hold several operators' boats (San Francisco Bay Ferry and
Golden Gate Ferry share the Ferry Building). The catalog then lists
`operators` on each terminal, each day file's `schedule.operators` gives
every operator's own coverage, and `schedule.coverage` is their union.
Built in all three engines and the service's `/departures`; pinned by
[`service/fixtures/operators/cases.json`](../../service/fixtures/operators/cases.json).

1. **Pair operators** (`pairOperators`): the operators serving both
   terminals, in the `from` terminal's order. A terminal without `operators`
   has the one in `operator`. With neither (a catalog entry that names no
   operator) the pair's operators are unknown and every rule below is off:
   the board is built exactly as before.
2. **A pair is two different terminals the operator sells a ride between.**
   `from` = `to` has no sailings, though a loop trip calls there twice. When
   the `from` terminal lists `destinations` and `to` isn't among them, the
   pair has no sailings either: the operator's GTFS allows the ride on a
   multi-stop trip but it isn't sold (Tiburon to Angel Island). Pickers
   offer only listed destinations, so this is for saved and linked routes.
3. **Coverage is the pair's.** Board coverage is feed coverage ∩ cached
   range ∩ every pair operator's own range (from the manifest's
   `schedule.operators`, when it has them; an operator missing from that
   list covers nothing). So when one operator's timetable has run out, its
   pairs read **Timetable expired** with that operator's last date, and the
   other operator's pairs keep their answers. The reverse holds too. An
   empty intersection is left as it falls (`end` before `start`), as it
   always was for feed ∩ cache: no date is inside it, and `end` is still the
   day after the last verified one.
4. **The day file decides its own date.** A date inside board coverage is
   still `notCovered` when its day file's `schedule.operators` doesn't cover
   it for every pair operator. Day files on a device can be from an older
   version than the manifest. A day file without `schedule.operators`,
   while the manifest has them, covers only its `schedule.source.id`. Never
   `noService` from a file that doesn't hold the operator's boats.
5. **A holiday is not a lapse.** An operator that covers the date and runs
   nothing gives `noService` (or `service` with the other operator's boats
   on a shared pair). Only a date outside its range is `notCovered`.
6. **Realtime belongs to an operator.** When the day files list operators
   and no pair operator has `realtime: true`, the board ignores the realtime
   document altogether: status `none`, no estimates, no cancellations, no
   operator alerts. A Golden Gate board never says `fresh` because San
   Francisco Bay Ferry's feed is. The banner follows the same rule
   (`operatorAlerts`): operator alerts from `/alerts` show only on pairs
   with an operator that has realtime, labelled with that operator's name.
   WhenBoat advisories are unaffected ([advisories.md](advisories.md)).
7. **Order** on a pair two operators serve: departure, then trip id by code
   unit, as before.
8. **The board's `schedule.operators` is the pair's**, in pair order, so a
   board says whose times it shows.
9. **Location estimates only to the right gates** (`locationApplies`). The
   [travel table](travel-time.md) holds one set of gates per terminal, the
   terminal's first operator's. A pair gets a location estimate only when
   that operator is the pair's only one. So San Francisco → Larkspur has
   none (Golden Gate Ferry boards at Gates B and C, up to a few minutes'
   walk from San Francisco Bay Ferry's E, F and G, and an estimate to the
   wrong gate could be too short). Such a pair answers with the rider's
   [usual time](commute-model.md#without-an-estimate-your-usual-time), and
   the footnote says nothing of an estimate: `10 min to the terminal + 5 min
   early · Golden Gate Ferry timetable`.

   **The rider's place still counts for two things**, on the web board, Apple and
   Android:

   - Standing at any of the terminal's gates, whichever operator's, is
     [being at the terminal](commute-model.md#at-the-terminal): `Departs in 37
     min`, `You're at the terminal · 5:28 ferry`. The walk between two operators'
     gates isn't counted.
   - Away from it, the line above FROM says how far it is, with no minutes: `You ·
     0.3 mi away` (`labels/cases.json` `youLines` `another-operators-gates`). A
     rider whose own way is `Custom time` keeps their leg: `You · 0.3 mi away · 10
     min to the terminal`.

   Everything else is as for `Custom time`: no `finding your location…`, no `Too
   far to walk`, no straight-line floor, no held estimate and no question to the
   travel router. The mode row still shows the rider's own way, and the
   [directions button](../design/directions.md#when-theres-no-button) stays.

   `pairHere` is the rule for a plan without a pace, which no app uses with a
   location: the pair is a terminal with no table, and near departure the
   footnote adds `no estimate from here` (scenario `here-off-no-table`).

   **The table holds the data, and this rule is unchanged.**
   The travel table has Larkspur, Sausalito, Tiburon and Angel Island
   (walk-only), so a pair **from** one of them is estimated like any other:
   Larkspur → San Francisco gets a band. It also has Golden Gate Ferry's
   own gates at the Ferry Building, as a second entry keyed
   `sf-ferry-building@goldengateferry`
   ([travel-time.md](travel-time.md#golden-gate-ferrys-terminals)). No
   estimate reads that entry (the where-you-are rules read it only as
   more gates of the Ferry Building), so San Francisco → Larkspur uses the
   usual time, and the two directions of that commute differ
   until it does. Lifting it is an engine change, fixtures first: choose the
   table entry by the pair's operator (the plain slug for the terminal's
   first operator, `slug@source` for another), and keep `no estimate` for a
   pair two operators run. **Not built.**

   **The transcribed operators add two more such pairs.** Treasure Island Ferry boards at the Ferry Building
   (its gate is the entry `sf-ferry-building@treasureislandferry`), and
   the Angel Island Tiburon Ferry shares Golden Gate Ferry's Angel Island
   landing. So San Francisco → Treasure Island and Angel Island →
   Tiburon, 21 Main St use the usual time, while the reverse
   directions are estimated from their own entries (`treasure-island`,
   `tiburon-21-main`). Four-operator catalog cases in
   `operators/cases.json` pin `pairOperators` and `locationApplies` for
   them.

**Carried-forward dates.** An operator that runs a set schedule can be
published past the end of its feed's calendar by repeating its last weekly
pattern, with its printed holidays applied
([data pipeline](../data-pipeline.md#standing-schedules-when-the-feeds-calendar-has-lapsed)).
Such a date's day file lists the operator in `carriedForward`, and the board
marks the date `carriedForward: true` when a pair operator is listed. The
answer, the rows and reminders are **unchanged**: the boats are shown as
usual, never as "expired" and never with a warning. The only difference is
the footnote's words (next), which stop claiming the feed's timetable.

**When a carried-forward timetable runs out** the detail reads `Timetable
ended Sun Jan 10`, without "Verified": the last date was repeated from the
weekly pattern and was never in the operator's feed. The rule: the board's
last date (`coverage.end` − 1) is on or after some pair operator's
`carriedForwardFrom`. Otherwise it reads `Verified timetable ended …`, as it
always has. Scenarios `one-operator-lapsed-timetable-expired` and
`one-operator-lapsed-feed-date-stays-verified`.

**Operator words** (`operatorWords`, `operatorLine`; labels in the same
fixture file). `operatorLine(board, date)` is the footnote's operator
segment, heard as written:

- synthetic data: `Demo timetable`, whatever the operators, on every
  platform (the web board shows no operator's name beside it);
- one operator: `Golden Gate Ferry timetable`; two: `Golden Gate Ferry and
  San Francisco Bay Ferry timetables` (names sorted by code unit, never by
  locale); three or more: `A, B and C timetables`;
- when `date` is carried forward on the board: `Golden Gate Ferry usual
  schedule` (`… usual schedules` for several);
- the names are the board's `schedule.operators`, or `schedule.source.name`
  when it lists none. `date` is the answer's primary sailing's service
  date, or today (terminal-local) without one. A timetable an assistant or the
  command line lists uses the date it lists, whatever day the next boat is on:
  a date that repeats the usual schedule says so, also with no boats that day;
- a board with no day file (the timetable has ended or hasn't started, or its
  days aren't on the device) takes `schedule` from the manifest, with the
  pair's operators only: still `Golden Gate Ferry timetable`, or `Demo
  timetable` for synthetic data. With no manifest either there is no
  timetable to name: the web board leaves the segment out, and the apps show
  no board. The engine's stand-in source, `No timetable`, is never shown.

The name says whose times these are and nothing else: no logo, no "official".

**Owner questions** (each with the default that is built):

1. Carried-forward dates: `usual schedule` in the footnote and nothing
   else. Should the full timetable's date header or the row say it too?
2. A lapsed operator whose last date was carried forward reads `Timetable
   ended Sun Jan 10` (built, the conservative default). Is that the final
   wording, or should it give the last date from the operator's own feed
   (`Verified timetable ended Sat Dec 12`)?
3. A pair two operators run, when one has lapsed: `notCovered` for the
   whole pair (built), or the other operator's boats alone?
4. San Francisco → Larkspur, Sausalito, Tiburon and Angel Island get no
   location estimate until an engine reads Golden Gate Ferry's own entry
   (rule 9: the table holds Gates B and C, and the way back is
   estimated). They leave by the usual time, with the distance and no minutes
   above FROM (built). Should the engines read the entry, so these pairs get
   minutes from here too?
5. Settings → About shows each operator's last date, the engine's
   `operatorRanges` (`Golden Gate Ferry through Sun Jan 10`), the same on
   every platform and only with more than one operator. Is "through" the
   right word for a range that is partly carried forward?
6. The full timetable and About on carried-forward dates (this sharpens
   1 and 5). The footnote follows the answer's
   date, so on Golden Gate's last verified day it reads `Golden Gate Ferry
   timetable` while the full timetable under it lists the carried days with
   nothing to tell them apart, and About reads `Golden Gate Ferry through
   Sun Jan 10` though only the first week is from the feed. Not built.
   The cheapest honest option: the engine's `usual schedule` words once on
   the first carried day's heading, and About's row split (`Golden Gate
   Ferry through Sat Dec 12, usual schedule through Sun Jan 10`). Any new
   string goes into the fixtures first.
7. A pair no operator serves (Larkspur → Oakland by a link). Its footnote
   ends with a bare `Timetable` (`operatorWords` with no names, pinned by
   the fixture case `no-names`); before the second operator it always
   named San Francisco Bay Ferry. Drop the segment there, or name the
   `from` terminal's operators? Not changed. The web board adds its own
   line, "No direct ferry from Larkspur to Oakland in the current
   timetable."; the apps don't (it isn't an engine string). On iPhone
   neither the picker nor a link opens such a pair; a shortcut still can.
8. A boat that a later one overtakes. San Francisco → Larkspur has a 5:35
   pm boat by way of Tiburon that arrives at 6:50, after the 6:00 direct
   boat's 6:35 (the feed and the printed card agree). Between 5:10 and
   5:20 it is the headline, and before that the `Next option`, and the
   panel shows no arrival; the rows show both. Mark it (`arrives after
   the 6:00`), or skip it as the next option? Not built
   ([commute-model.md](commute-model.md), question 11).

## Widgets and other surfaces that can't tick

Surfaces that can't update every minute show the absolute leave-by time
(`Leave 5:00`). Each surface schedules its next refresh at
`nextTextChange(answer)` and never polls.

`nextTextChange` is the earliest of these:

- The next **terminal-local midnight**. "Today" changes there, and states
  like `No more boats today` flip to the morning's first `Leave …`.
- In `leave`/`leaveNow` states, the countdown's next minute boundary,
  `leaveBy − ⌊seconds/60⌋·60 s + 1 ms`. While the headline is absolute
  (3 h or more), it's the 3-hour boundary, `leaveBy − 3 h + 1 ms`.
- In other states with a primary, its `leaveBy + 1 ms`.
- **Every instant a fresh estimate stops being fresh**: for each sailing on
  the board whose estimate is fresh at `now`, whatever its status or day,
  `predictionObservedAt + 601 s`. That's the first instant its age, in whole
  seconds, passes 600.
  - An earlier estimate that expires can make a boat catchable again. With
    the last boat estimated at 5:10 (seen 4:45), its deadline is 4:50, so at
    4:52 the answer is `No more boats today`. At 4:55:01 the estimate is
    stale, the deadline is the timetable's 5:00 again, and the answer is
    `Leave here in 4 min`.
  - Any of these sailings can change the answer, its notes, the next line or
    the rows when its estimate goes, so all of them count.
  - Pinned by `expiring-early-estimate-on-the-last-boat` and
    `expiring-early-estimate-on-the-next-boat`.
- With location ([travel-time.md](travel-time.md) "nextTextChange"):
  - the usable band's `observedAt + maxAge + 1 ms`, when the band shows in
    the text (a reach class, a band label or a `from here` label);
  - when not near, the instant the typed primary comes near,
    `effectiveDep − 90 min`.
- **The boat you're on arriving**: when the answer has a departed row
  (`departed`, above), that sailing's timetable `scheduledArrival`, exactly,
  with no `+ 1 ms`: the row shows while `now < scheduledArrival`, so that
  instant is the first without it
  ([commute-model.md](commute-model.md) section 4). Pinned by
  `leave-now-25-seconds` and `deadline-59-seconds` (the departed 4:35
  arrives at 5:00:00.000, 1 ms before the countdown's own boundary) and
  `no-verified-timetable-tomorrow` (8:35 PM, with no primary at all).

The engines collect every candidate after the first three in the answer's
`refreshAt` (the estimate expiries, the location instants and the departed
row's arrival) and take the earliest one still ahead of `now`.

Notes may lag by at most one minute in leave states. Every scenario pins it
as `expect.nextChange`.

**A glance redraws less often** (`glanceNextChange`, pinned by
`glance/cases.json` `nextChange` and, for a suspended service, by
`suspensions/cases.json`). It takes the same instants, without the minute
countdown and the departed row's arrival, which it never shows: midnight, the
primary's `leaveBy + 1 ms`, an estimate going stale, a boat in port leaving and
a suspended boat's `leaveBy + 1 ms`. The surface then adds the next leg of the
[trip decision](commute-model.md#widgets-the-watch-and-the-mac)
and the end of the [too-far flag](travel-time.md#the-too-far-flag).

Glance strings (engine-built on Apple and Android, rendered verbatim;
pinned by `service/fixtures/glance/cases.json`):

- **Absolute title**: `Leave 5:00` (time without day period) in `leave`
  **and** `leaveNow`, never a countdown and never `Leave now`; otherwise the
  engine headline (`Departs at 5:20` in `untimed`; `No more boats today`, `Timetable expired`, …).
  In every language it is the row's `leave {time}` (`row.leave`) with a
  capital: `Sal a las 5:00`, `Alis 5:00` (`l10n/cases.json` `glance`).
- **Ferry**: `5:20 ferry`, the scheduled departure (never the estimate), in
  `leave` and `leaveNow` only. Otherwise there is none: a time with no day
  label must not describe another day's boat.
- **Detail**: the line under the title when there is no ferry line. It is the
  engine's detail, which names the day and time of the next boat (`Next:
  tomorrow 7:10 AM ferry · leave by 6:50 AM`), says when the timetable ended
  or gives a suspended boat's time. In `untimed` it is `5:20 ferry`.
- **Next**: the zone note when there is one, else the engine's next line
  (`Next option: leave 5:45`), in `untimed` without the arrival. It is the
  first line dropped where space is short.
- **Spoken**: the same lines with day periods, as one stop for a screen
  reader: `Leave 5:00 PM`, `5:20 PM ferry`, `Next option: leave 5:45 PM`
  (`spoken`). A widget or a complication adds where the boat goes in
  `leave`, `leaveNow` and `untimed`, and `Demo timetable` with demo data.
- **Live countdown** (iOS Live Activity, Android live update): `Leave by
  5:00 · 5:20 ferry` over the route `San Francisco → Alameda Seaplane`, with
  leave-by from the per-sailing rule (an earlier estimate moves it, a delay
  doesn't).
- Not engine strings, so not pinned: layout joins of the pieces above
  (`Leave 5:00 · 5:20 ferry`, `5:20 ferry · Alameda Seaplane`), the static
  `LEAVE` / `DEPARTS` / `Leave` / `Leave by` / `Departs at` labels, the
  `to Alameda Seaplane` line and the Demo markers
  ([surfaces.md](../design/surfaces.md#where-the-boat-goes-and-the-demo-marker)),
  the Live Activity's `Time to leave` / `5:20 ferry cancelled` phases (Apple only;
  lifecycle pending) and the Mac menu bar's `12 min` (Apple only).

<!-- files -->

## Code that follows this page

- **Apple:** [AppModel+Pick.swift](../../apple/WhenBoat/App/AppModel+Pick.swift), [Direction.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Direction.swift), [Engine.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Engine.swift), [EngineStrings.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineStrings.swift), [EngineUntimed.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineUntimed.swift), [Estimates.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Estimates.swift), [Footnote.swift](../../apple/WhenBoat/Views/Footnote.swift), [Labels.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Labels.swift), [OtherWay.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/OtherWay.swift), [ReminderNotices.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ReminderNotices.swift), [ReminderText.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ReminderText.swift), [Time.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Time.swift)
- **Android:** [Answer.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Answer.kt), [AnswerParts.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/AnswerParts.kt), [Direction.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Direction.kt), [Estimate.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Estimate.kt), [Footnote.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Footnote.kt), [Labels.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Labels.kt), [Speech.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Speech.kt), [Untimed.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Untimed.kt)
- **Web:** [answer.ts](../../web/src/lib/engine/answer.ts), [direction.ts](../../web/src/lib/engine/direction.ts), [estimate.ts](../../web/src/lib/engine/estimate.ts), [labels.ts](../../web/src/lib/engine/labels.ts)
- **Service:** [board.ts](../../service/src/lib/board.ts)

<!-- /files -->
