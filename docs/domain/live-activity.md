# Live Activity: the leave countdown and "On my way"

> **Owner decision 2026-12-06 (wording):** on the way the lead is
> `You have` + time to get there (option A of the joint wording study,
> web/brand/studies/words/; owner: "A: You have 14 min"), then
> `Departs in` near the end, with the claims `On track for` / `Might make`
> / `Can't walk to … in time`. This settles open decisions 2 and 3. The
> track marks match commute-model.md: buoy = be there by, pier = departure.
>
> **2026-12-07, built: bike.** A trip by bike reads location like walk and
> drive ([travel-time.md "Bike"](travel-time.md#bike)): `Can't bike to the
> 5:20 ferry in time`, maxAge 90 s, and **never** an arrival from the bike
> band, as a drive: a bike's reach 0 is anything within about 500 m in a
> straight line, and a 250 m bike cell could hold both shores of the
> Oakland estuary, so a rider still riding along the far waterfront would
> have lost the trip (review 2026-12-07). The trip keeps reading location
> until departure. Pinned by `live/cases.json` `trip-bike-*` (6 cases,
> `trip-bike-reach-0-not-arrived` and `trip-bike-reach-0-across-the-water`
> among them; 110 in all), which the three engines pass.
>
> **Fixtures exist (2026-12-07):** [`live/cases.json`](../../service/fixtures/README.md#the-live-activity-live),
> 104 hand-written cases (110 with the bike cases above) from `service/fixtures/live-content.mjs`, built on
> every **(recommended)** option below and the settled wording. Where this
> page contradicted itself or the built commute model, the fixtures take the
> conservative reading, listed under
> [Pinned (fixtures, 2026-12-07)](#pinned-fixtures-2026-12-07); the fixtures
> win over the prose.
>
> **Engines built (2026-12-07):** `liveContent` passes all 104 cases in
> both clocks in TypeScript (`web/src/lib/engine/live.ts`, the reference),
> Kotlin (`:core` `Live.kt`) and Swift (WhenBoatKit `LiveContent.make`,
> `Live*.swift`), and each also reproduces `glance/cases.json` `live`'s
> line and route.
>
> **Apps built (2026-12-07), on every (recommended) option:** the iPhone
> Live Activity and Dynamic Island and the Android live countdown and trip
> notification draw `liveContent`, with On my way (layer 2, WhenBoat only)
> on both, and the review fixes under [Built: one rule on both
> platforms](#built-one-rule-on-both-platforms). Woodstock's next shuttle
> (13a) is built but **off** until the owner decides. Seen running: unit
> tests, Robolectric renders and iOS simulator screenshots in demo mode
> (scripted trips, never OS location). **Not seen:** anything on a physical
> device, real background location, every probe under [Probes still to
> run](#probes-still-to-run).
>
> **Revision 4 of the spec, 2026-12-06; the decisions below are still the
> owner's.** It answers the owner's request with the narrowest change,
> folds in the owner's later direction from the same day, and lists every
> consequence. Choices marked **(recommended)** are what's built and wait
> for the owner's yes under [Open owner decisions](#open-owner-decisions).
> Anything marked UNVERIFIED was not checked. Rules that change an approved
> spec carry the label **owner decision 2026-12-06** and apply to an
> **active trip only**.
>
> Revision 2 split the first draft's single "trip claim" into two layers,
> framed the way there as time to get there, and added the arrival time,
> the next boat, the rider's adjustment and Woodstock's next shuttle.
> Revision 3 drew every state in one study
> ([`web/brand/studies/live-activity/index.html`](../../web/brand/studies/live-activity/index.html))
> and added `lines` and `ferry`. Revision 4 answers the review of
> revision 3; what changed, and the three suggestions not taken as
> written, are under [Revision 4 change notes](#revision-4-change-notes).

The owner, verbatim (2026-12-06): "I want something in the dynamic island
or lock screen to shows the count down of when to leave to make the boat.
and if you started moving to towards the terminal if are going to make it
or missed it. live activity thing."

Later the same day (owner direction, summarized, with the owner's own
phrases quoted):

- On the way it's "less about leave by time because you are leaving ...
  you have this amount of time to get there", and "you're either beating
  or not beating that estimate". "Ideally, you just stay above the green
  line. You may fall below the red line there." They like the motion
  draft's buoy, "but we just need to be clear".
- The use case: at the office, "I just want to look and have a glance at
  the timetable to see when should I leave if I wanted to make any one of
  these boats", so they can tell someone picking them up when to come. Then
  on the way: "did I leave too late?", and do they need to let that person
  know?
- Travel time is WhenBoat's estimate plus a personal adjustment, "add a
  minute, subtract a minute, based on your typical pace", never a hard
  value per commute.
- Woodstock: "I'm shopping at Target and I want to walk over and catch the
  thing home. Do I wrap up quickly?"
- "I do want to keep this simple for this initial release."

## In one paragraph

WhenBoat on iPhone already counts down to leave-by on the Lock Screen and
in the Dynamic Island, and Android already has the same countdown as an
ongoing notification ([What's built](#whats-built-today)). This page turns
that countdown into one engine-built **content object** with two layers.
**Layer 1, the countdown, needs no location**: `Leave in 11:47` to
leave-by (never later than a leave-by the activity or the alert already
showed), then `Leave now` until **last call**, a minute before the
rider's own minutes would only just reach the boat. A rider who hasn't
said they're on the way by then gets the "next boat" moment: the activity
follows the next sailing (`Leave in 41:00`, `Arrives 6:30`) and keeps the
old one named with its own departure timer (`5:20 ferry departs in
16:00`) until it leaves. When the rider taps **On my way**, the headline
becomes the time they have to get there, `You have 12:00`, with the
boat's arrival time (`Arrives 5:45`) for whoever is picking them up.
**Layer 2 adds location** to a WhenBoat trip the rider started, and only
while it runs: each fix gives one plain claim, `On track for the 5:20
ferry` or `Might make the 5:20 ferry` (with `If you miss it: 6:05 ferry ·
arrives 6:30`). Only two precise fixes that agree can say `Can't walk to
the 5:20 ferry in time`; that moves the trip to the next boat, shows
`Next: 6:05 ferry · arrives 6:30` and alerts once. A newer fix that finds
the 5:20 reachable again moves it back. A claim shows only while the fix
behind it is usable; when fixes stop, the activity shows the timetable.
Because iOS never promises the app another run, every update also carries
one **fallback** the system switches to by itself, written so it never
says more than the timetable supports however long it stays up. Every
word comes from the engine and is pinned by fixtures; the operating system
draws only the ticking digits and the bars' fill. WhenBoat sends nothing
and stores nothing new; the operating system may mirror the activity to a
paired watch, a car or a Mac. Woodstock gets the countdown only, framed
around the next shuttle and the one after.

## What's built today

As of 2026-12-06, before `liveContent` was built (code read for this
page; details in
[platforms/apple.md](../platforms/apple.md#live-activity-and-dynamic-island-ios),
[platforms/android.md](../platforms/android.md#live-countdown-live-update)
and [design/surfaces.md](../design/surfaces.md)):

- **Apple, WhenBoat only.** `CatchActivityAttributes` and `LiveActivities`
  (`apple/Shared/App/LiveActivities.swift`), the views (`CatchLiveActivity`,
  `apple/Shared/Widgets/CatchLiveActivity.swift`), and the text in
  `CatchGlance` (WhenBoatKit `Glance.swift`). It starts when a leave alert
  is armed or from **Show on Lock Screen** in the reminder sheet, for a
  boat leaving within 8 hours. It shows the route, `Leave in` and a system
  timer to leave-by, and `Leave by 5:00 · 5:20 ferry`. Its stale date is
  leave-by, after which it says `Time to leave`; a departed boat ends it at
  the next refresh. Local updates only (`pushType: nil`).
- **Android, WhenBoat only.** `reminders/LiveUpdate.kt`: one ongoing,
  silent notification with a system chronometer to leave-by, text from
  `:core liveCountdownText`, and on Android 16 a `ProgressStyle` route line
  with the boat parked at the start. It starts when an alert is armed (or 3
  hours before leave-by) and ends at departure (`setTimeoutAfter`), on
  removal, or when the horn alert takes its place. Its start alarm is a
  non-waking, inexact `AlarmManager.set(RTC)`.
- **Never later, on both.** Android's `liveCountdownText` shows
  `minOf(per-sailing leave-by, saved.fireAt)` (`GlanceText.kt`). iOS's
  `LiveActivities.content(_:start:offset:previous:)` keeps the previous
  state's leave-by and its text when the new one is later. Both keep an
  earlier estimate's leave-by after the estimate goes, like the alert
  ([leave-time.md "Never later"](leave-time.md)). This page keeps that
  guard in the engine ([The instants](#the-instants)).
- **Unresolvable sailings, today.** `CatchGlance.make` returns nil when the
  board doesn't list the sailing; `reconcile` keeps the activity when the
  board doesn't verify the date, ends it when the sailing is gone from a
  board that does, and `rekey` follows a renamed trip.
- **Demo clock.** Under `-WBFixedNow`, iOS shifts every instant it hands to
  ActivityKit by `LiveActivityMoment.offset`; Android maps through
  `wallTime`. Both stay.
- **Pinned today:** only the `live` line and route (`glance/cases.json`
  `live`, 4 cases). `Time to leave`, `Leave in` and the cancelled phase are
  composed in `CatchGlance` and are not pinned.
- **Typed only.** Neither surface ever takes the location state
  (`HereChecksTests.typedOnlySurfacesNeverTakeTheLocationState`,
  `HereTypedSurfacesTest`).
- **Woodstock has none:** the Live Activity, Dynamic Island and Android
  live update are under [woodstock.md "Not in v1"](../design/woodstock.md#not-in-v1).

So the first half of the request works today, after the rider arms an
alert or taps Show on Lock Screen. This page keeps those starts, moves the
text into one pinned engine function, and adds the rest.

## What this page assumes

- **Travel minutes (`T`) for layer 1.** The countdown plans with the
  activity's own typed minutes, as today: the armed alert's saved minutes,
  or the reminder sheet's stepper for Show on Lock Screen.
  [commute-model.md](commute-model.md) calls this the
  "usual time". This page doesn't depend on commute windows, captions,
  `inWindow` or the direction rule.
- **The adjustment (`A`).** commute-model.md proposes one signed
  adjustment per FROM terminal, in whole minutes, range **−15…+30**
  (its UNVERIFIED range), 0 when unset, for walk and drive only. This page
  assumes exactly that, clamps to that range, and uses `A = 0` if that
  spec lands without it. It applies only to trips with location
  ([Claims](#claims-engine-rules)).
- **Boarding lead (`B`).** `boardingLeadMinutes(routeId)` from the motion
  draft ([studies/motion/spec-draft.md §4.1](../design/studies/motion/spec-draft.md#41-when)):
  10 minutes (owner-stated, UNVERIFIED), and a proposed 4 for the water
  shuttle (`77075`). Whichever spec lands first defines the constant. The
  strings `Likely boarding` and `The 5:20 PM ferry is likely boarding` are
  the motion draft's.
- **Travel bands.** `travelBand` and its constants from
  [travel-time.md](travel-time.md#lookup-fix--band): `lo`, `hi`, `reach`,
  `observedAt`, `confident`, `maxAge` (walk 120 s, drive 90 s), `agePad`
  (3 min on both), the walk `moving` cutoff, the other-end rule and
  last-boat slack. **One change (owner decision 2026-12-06):** the band
  also exposes the two booleans `confident` is made of, `precise`
  (accuracy ≤ 30 m) and `agrees` (an earlier band at least 20 s older
  with a reach within 2 minutes). They are booleans, never an accuracy or
  a coordinate.
- **Times.** Instants everywhere; text in the board's time zone; the
  injected clock (invariant 3). Arrival is the timetable's
  `scheduledArrival` at the to-terminal, which the board already carries
  (nullable). There are no arrival predictions in the data, and realtime
  is off in v1, so estimates appear only in fixtures.

## Owner decision 2026-12-06: location during an active trip

The approved location spec ([travel-time.md](travel-time.md)) says fixes
are one-shot, only while the main screen shows, never continuous, never
in the background, never in a Live Activity, and on Android never a
location foreground service. The owner's request ("if you started moving
towards the terminal ... going to make it or missed it") can't be met
within those rules: the answer changes while the phone is in a pocket.

**Owner decision 2026-12-06** (the label for every changed doc): for an
**active trip only**, in **WhenBoat only**, WhenBoat may read location
continuously, including in the background, and may put the engine's claim
into the Live Activity and the Android trip notification. Everything else
in travel-time.md stays as approved. Woodstock gets no trips in v1
([Woodstock](#woodstock-the-next-shuttle)).

An **active trip** is:

- started by the rider with a tap on **On my way** inside WhenBoat, or on
  the action of WhenBoat's own leave alert, with WhenBoat in the
  foreground (iOS can only start background location then). Opening a URL
  never starts one ([Starting a trip](#starting-a-trip));
- for one dated sailing from one terminal, departing today within the
  90-minute `hereHorizon`;
- reading location only with `Use my location` on, a precise grant, a
  `walk`, `bike` or `drive` mode and, on Android, exact alarms allowed
  (otherwise it's a trip without location; see
  [Layer 1](#layer-1-the-countdown-no-location));
- shown the whole time by the Live Activity or the Android notification,
  and by the system's location indicator;
- checked by [the gate](#the-gate-when-location-must-stop) before every
  fix is used and at every launch, and never longer than 90 minutes.

What goes into the activity's content during a trip: the claim (an enum),
the engine's sentences, the roll reasons and whether the trip ended
location at the terminal or on the last boat. Never a position, distance,
pace, band label, accuracy or fix time. The lines this supersedes are
listed under [Privacy and the travel-time.md changes](#privacy-and-the-travel-timemd-changes).

## Layer 1: the countdown (no location)

### Starting it

The rider starts it; it's never automatic in v1.

| Start | Platforms | Status |
|---|---|---|
| Arming a leave alert (reminder sheet, alternatives, Remind Me to Leave, the control) | iOS; Android (its live countdown) | built; unchanged |
| **Show on Lock Screen** in the reminder sheet, opened from the answer (`Remind me to leave`) or from a row | iOS | built; unchanged |
| An alert armed earlier, when its boat comes within 8 hours and WhenBoat is in the foreground (`showDue`) | iOS | built; unchanged |
| **Show on Lock Screen** under the Woodstock answer (the next shuttle) | Woodstock iOS, Android | new, decision 13a |
| The same link on Android WhenBoat (no alert needed) | Android | owner decision 16; today Android has a countdown only with an alert |

The sailing it follows first is `follow.picked`: the answer's primary,
the tapped row, or the alert's sailing. Arming an alert starts it, as
today, and the leave alert notification gains an **On my way** action
([Layer 2](#starting-a-trip)).

**Not automatic.** Starting by itself (for example when the main screen
is open near leave-by, or when the phone starts moving toward the
terminal) would match "if you started moving" literally, but it would put
something on the Lock Screen, or turn on the location indicator, without
a tap. Moving detection would also need background location or motion
data, both excluded ([Why GPS only](#why-gps-only)). It's under
[Later](#later) and owner decision 9.

### The instants

For the followed sailing `s`, with `T` and `M` the activity's minutes and
margin and `B` the boarding lead:

| Instant | Rule | 5:20 example |
|---|---|---|
| `leaveBy` | `min(effectiveDep(s) − (T + M), floor(s))` | 5:00 |
| `P`, `departure` | `leaveBy + (T + M)`: the departure the activity plans for. It's `effectiveDep(s)`, or earlier while a floor holds. The target of `Departs in`. | 5:20 |
| `lastCall` | `max(leaveBy, P − T − 1 min)`. Leaving before it reaches the gate at least a minute before `P` by the rider's own minutes. **Exclusive:** at `lastCall` the countdown has moved on. | 5:04 |
| `boardingFrom` | `P − B` | 5:10 |
| `beThereBy` | `P − M` | 5:15 |
| `endAt` | `retainUntil(s)`: the boat is surely gone by the data, so the activity ends, `Likely boarding` stops and a rolled-from note goes, as in the motion draft and today's `CatchGlance` | 5:20 |
| `arrivalAt` | the sailing's `scheduledArrival` | 5:45 |

- **The floor (never later).** `floor(s)` is the earliest of: the
  leave-by the activity already showed for `s` (kept per sailing in
  `follow.boats`), and the armed alert's `fireAt` for `s` when that alert
  has the same minutes and margin as the activity. So a leave-by that a
  fresh earlier estimate moved to 4:57 stays at 4:57 after the estimate
  goes, like the alert reconcile moved ("Once moved to 4:57, an alert
  stays at 4:57"). An alert with other minutes never sets the floor: the
  activity then plans with its own minutes, as today's Show on Lock
  Screen does.
- **Everything derives from the clamped leave-by.** `P`, `lastCall`,
  `boardingFrom`, `beThereBy` and the bar come from `leaveBy`, so the
  horn, the countdown, last call and the bar can't disagree. With
  realtime off and no floor, `P = effectiveDep = retainUntil` =
  the timetable time.
- **Why a minute before.** At `P − T` the rider's own minutes arrive
  exactly at departure, when boarding has closed. One minute earlier keeps
  `Leave now` honest at its last instant. With a margin under a minute,
  `lastCall = leaveBy` and there is no `Leave now` phase.

### The timeline, one boat

Canonical example: SF → Alameda Seaplane, the 5:20 (arrives 5:45), plan
15 + 5 min walk, boarding lead 10, next boat the 6:05 (arrives 6:30).

| Time | Phase | Rider sees (app running; h12) | iOS when the app doesn't run again |
|---|---|---|---|
| 4:48 | `leave` | `Leave in` **12:00** (timer to 5:00) · `Arrives 5:45` · `Leave by 5:00 · 5:20 ferry` · `Then 6:05 ferry · leave by 5:45` | the same; posted with `staleAt` 5:00 |
| 5:00:00 | `leaveNow` | **`Leave now`** · `Arrives 5:45` · the same two lines; the leave alert sounds, with **On my way** | the 4:48 post's fallback: `Departs in` **20:00** · `Leave by 5:00 · 5:20 ferry` · `Then 6:05 ferry` (no arrival) |
| 5:01, rider taps **On my way** | `onTheWay` | `You have` **14:00** (to 5:15) · `Arrives 5:45` · `Be there by 5:15 · 5:20 ferry` · `If you miss it: 6:05 ferry · arrives 6:30` | the tap runs the app; this post's fallback is `Departs in` from 5:15 |
| 5:10 | `onTheWay` | plus `Likely boarding` at the dock | `Likely boarding` needs an app run (it's content) |
| 5:15 | `onTheWay` | `Departs in` **5:00** (to 5:20); the rest unchanged | fallback: `Departs in` **5:00** · `Be there by 5:15 · 5:20 ferry` · `Then 6:05 ferry` |
| 5:20:00 | ended | `5:20 ferry` · `Arrives 5:45` · `Then 6:05 ferry · arrives 6:30`, until 5:45 | the fallback stays (`Departs in 0:00`) until an app run (a background refresh is asked for at 5:20) or iOS ends it at 8 hours |
| or 5:04:00, no tap | **the next-boat switch** | `Leave in` **41:00** (to 5:45) · `Arrives 6:30` · `Leave by 5:45 · 6:05 ferry` · `5:20 ferry departs in` **16:00** (until 5:20, then `Then 7:00 ferry · leave by 6:40`) | when the app posted `Leave now` (the rider opened the leave alert), its fallback **is** the switch: `Departs in` **1:01:00** · `Leave by 5:45 · 6:05 ferry` · `5:20 ferry departs in` **16:00**; otherwise the 4:48 fallback continues |

So the sequence is countdown → `Leave now` → (on the way) → `Likely
boarding` → departed, or, for a rider who hasn't said they're on the way
by last call, the next-boat switch. `Likely boarding` is a label, not a
phase: with a short walk (3 + 2 min) boarding starts before leave-by.

On iOS the right-hand column is the honest floor: one system-driven
change per post ([Keeping it current](#keeping-it-current-without-push)).
The design spends it where it matters most.

### The next-boat switch ("missed")

- **When.** At `lastCall` (exclusive), if no trip runs. Before then,
  leaving now still reaches the boat a minute early by the rider's own
  minutes.
- **What.** The activity follows the next boat (`roll`, reason
  `lastCall`): the first usable sailing after `s` that departs on the same
  terminal-local date. It shows that boat's countdown, leave-by and
  arrival. The roll is **latched** in `follow.rolls`: later data (an
  earlier estimate that expires, a refresh) never undoes it. Only the
  rider's **On my way** can ([Starting a trip](#starting-a-trip)).
- **Two boats, not a verdict.** Until the old boat's `endAt`, the second
  line keeps it named with its own system timer, `5:20 ferry departs in
  16:00` (iOS Lock Screen and expanded island). Surfaces with no in-line
  timer (Android text, the watch, VoiceOver's sentence) show the existing
  `Past your leave time for the 5:20 ferry`. A rider who left at 5:04
  without tapping sees exactly how long the 5:20 has, never a bare "too
  late". **On my way** is the prominent button in `leaveNow` and after a
  switch on every surface that has buttons. Owner decision 5.
- **Words never say "missed".** The motion draft's "fun" moment is the
  bar: the new boat comes in from the left (Android: a repost).
- **Why not at leave-by**, as the main screen does: the leave alert says
  `Leave now for the 5:20 PM ferry` at leave-by, and the rider may still
  go. **Why not at departure:** a rider who stayed at the office would see
  `Leave now` for a boat they can't reach by their own minutes.
- **Several at once.** Rolls repeat in one evaluation until the followed
  boat's last call is ahead or there is no next boat (with short headways
  a late relaunch can roll twice). The timed line names the latest
  rolled-from boat still before its `endAt`.
- **A cancellation** rolls at once (reason `cancelled`) with the existing
  note: `5:20 ferry cancelled`, `5:20 ferry skips this stop`, `5:20 ferry ·
  no boarding here` or `5:20 ferry · no drop-off at Alameda Seaplane`,
  until that boat's `endAt`. The alert is still removed by reconcile, and
  nothing is re-armed: only the Lock Screen follows the next boat. Owner
  decision 7.
- **How many.** It keeps switching until the last boat of the day, the
  rider stops it, or iOS's 8-hour limit (recommended; the owner's "I could
  work for 40 or 60 minutes" case). A cap is owner decision 6.
- **The last boat** has no next: after its last call the activity shows
  the main screen's words, `No more boats today` over `Next: tomorrow
  7:10 AM ferry · leave by 6:50 AM`, with `8:10 ferry departs in` and its
  timer while it's still before `endAt`.

### When the sailing can't be resolved

`liveContent` applies reconcile's rules
([leave-time.md "Reconcile"](leave-time.md)) to every sailing it names,
and returns a `status`:

| Situation | `status` | Rider sees |
|---|---|---|
| `now ≥` the boat's saved scheduled departure and the board doesn't list it | `end` (immediately) | nothing; never `Leave now` for a boat that has gone |
| The board lists no sailing with that id, but exactly one with the same service date and scheduled departure | `show`, re-keyed | as before; `follow` carries the new id |
| No board, a board that doesn't verify the date, or expired coverage | `keep` | the last content stays; no roll, never "no service" (missing data is not a cancellation). Time-driven changes still happen from the last post's `staleAt` and fallback. |
| Gone from a board that verifies the date | `end`, with final content | `5:20 ferry` over `That sailing is no longer in the timetable`, dismissed 10 minutes later |
| Cancelled, with a next boat | `show` | the cancelled roll above |
| Cancelled, and it was the last boat | `show`, then `end` at its `endAt` | `No more boats today` · `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM` · `8:10 ferry cancelled` |
| A boat the trip already rolled to is cancelled | `show` | rolls again (reason `cancelled`) |

### Ending

| Event | Activity |
|---|---|
| The followed boat reaches `endAt` while it can't roll (a trip, or the last boat) | ends with **final content**: the ferry, `Arrives 5:45` (when reachable, below), and `Then 6:05 ferry · arrives 6:30`, always; dismissed at the boat's scheduled arrival (so the person on board can still read it), at the next terminal-local midnight if the content names a day, or at `endAt` when there's no arrival |
| The last boat reaches `endAt` | ends with `No more boats today` · `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM`, dismissed at the earlier of its scheduled arrival and the next midnight |
| The rider swipes it away, removes the alert, or Reset | ends, as today |
| 8 hours after it started | iOS ends it |
| The app runs at or after `dismissAt` (a late relaunch) | ends at once (`.immediate`) |

Final content has no compact text and, on Android, is posted
non-promoted and non-ongoing (no status-bar chip).

## Layer 2: on the way (location)

### Starting a trip

**On my way** is offered (`offers.onMyWay`) in WhenBoat when no trip runs
and the followed boat departs today within 90 minutes and before `P`. It's
a UI label, not an engine string.

| Entry point | How | Status |
|---|---|---|
| Reminder sheet, beside Show on Lock Screen | starts or reuses the activity and starts the trip | **(recommended)** |
| The leave alert's notification action `On my way` | iOS: `UNNotificationAction` with `.foreground`; the app's notification delegate receives the action (not a URL) after unlock and starts the trip. Android: an explicit, immutable `PendingIntent` to the app's own non-exported component. Whether either keeps while-in-use access: UNVERIFIED (probes P3, A2) | **(recommended)** |
| The `On my way` button on the Live Activity | opens WhenBoat to that sailing's reminder sheet, where the rider taps **On my way**. The link only navigates. | **(recommended)** |
| The main screen (commute-model.md proposes it) | the same in-app button | with commute-model.md |
| Automatically when the rider starts moving | needs background location or motion data | **not in v1** ([Later](#later)) |
| Woodstock | none in v1 | decision 13b |

- **Opening a URL never starts location.** Deep links, `widgetURL`,
  `Link`, `onOpenURL` and Android `ACTION_VIEW` intents navigate only. A
  web page or another app that opens WhenBoat's URL can't start a
  background location session. Pinned by a `HereChecksTests` source check
  and a `HerePrivacyTest`: no URL or intent handler calls the trip
  controller.
- **Undoing a switch.** On my way follows the earliest sailing in the
  roll chain from `follow.picked` whose `P` is still ahead. It undoes
  `lastCall` rolls (they assumed the rider hadn't left), never a `cannot`
  or `cancelled` one. When the restored boat's last call has passed
  (`trip.startedAt ≥ lastCall`), its arrival is left out and the
  `If you miss it: …` line comes first (`arrival` under
  [Rules for each field](#rules-for-each-field)).
- **The horn.** A trip started before leave-by doesn't silence that boat's
  leave alert: reminders never see trips. Whether On my way should also
  remove the alert is part of owner decision 9.

A trip starts **without location** (layer 1 only: `You have`, no claims,
no arrival detection) when the switch is off, the grant isn't precise, the
mode isn't walk, bike (specced 2026-12-07) or drive, the platform is iPad (owner decision 14), or on
Android when exact alarms aren't allowed. It starts **with location**
otherwise:

- **iOS:** a `CLBackgroundActivitySession` and `CLLocationUpdate.liveUpdates`,
  in `CoreLocationProvider` only. Configuration: `.automotiveNavigation`
  for drive; for walk `.fitness` or `.otherNavigation`, whichever probe P1
  finds better for cadence, stationary pauses and battery (UNVERIFIED); for
  bike `.fitness` (a ride; UNVERIFIED, the same probe).
  `.maritime` doesn't apply: the rider isn't on the boat.
- **Android:** a foreground service of type `location`, started from the
  visible activity (or the notification action, UNVERIFIED), with
  `LocationManagerCompat.requestLocationUpdates`, no Play services and no
  minimum distance (so fixes, which run the gate, keep coming while the
  rider stands still).
- It arms nothing and moves no alert. `reconcile` and `deliver` still
  never see location.

### While it runs

For each fix:

1. **The gate** runs first ([below](#the-gate-when-location-must-stop)).
   If it fails, the fix is dropped and location stops.
2. The adapter makes a `HereFix` with the injected clock, as today.
   `CLLocation` and `android.location.Location` never leave it.
3. The app evaluates at most once every 20 s (the `agrees` spacing):
   `travelBand` (unchanged apart from exposing `precise` and `agrees`),
   then `liveContent` with that band.
4. It updates the activity only when (a) any engine field changed, (b) a
   claim is shown, its `staleAt` is less than 45 s away and a newer usable
   band exists (renewal, so a good claim doesn't flicker into the
   fallback), or (c) `alert` is set. Never per fix otherwise, never per
   minute.
5. When the engine says `stopLocation`, the app stops location.

The hold (travel-time.md "The basis and the hold") isn't used: it exists
so a leave-by never moves later while the rider decides when to leave. On
a trip the question is arrival, and the claims have their own
conservative rules. The main screen keeps its own rules unchanged.

### The gate: when location must stop

End conditions are enforced by one check, not by remembering to stop. It
runs **at every launch** (including a background relaunch by Core
Location) and **before every fix is evaluated**. Location may continue
only if all hold:

- an activity for this trip is `.active` or `.stale` (iOS:
  `Activity.activities` by key; Android: the trip notification is posted,
  its channel's importance isn't `IMPORTANCE_NONE`, and
  `areNotificationsEnabled()`);
- `trip.located` and no `trip.stopped`;
- `now < P` of the followed boat and `now < trip.startedAt + 90 min`;
- `Use my location` is on, the grant is When In Use (iOS) or
  fine (Android) and precise, and Live Activities are enabled (iOS);
- Android: `canScheduleExactAlarms()`.

Otherwise: iOS calls `invalidate()` on the `CLBackgroundActivitySession`
and ends the `liveUpdates` task, and never creates a new session outside a
rider tap; Android stops the service. The trip continues without location
(layer 1) when its activity still runs.

- **iOS relaunch.** After process death Core Location may relaunch the app
  "for the next update", and a session "may be resumed ... when the app is
  next run". The app resumes it only after the gate passes; otherwise it
  creates no session, or invalidates the one it made to check. Whether a
  session the app never resumes ends by itself is UNVERIFIED (probe P13).
  The trip's follow state comes back from the running activity's content;
  the bands and any pending "can't" start empty.
- **Android.** `onStartCommand` returns `START_NOT_STICKY`; nothing
  restores a trip after process death. A receiver for
  `ACTION_NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED` and
  `ACTION_APP_BLOCK_STATE_CHANGED` stops the service, and the gate checks
  both again on every fix. An `ELAPSED_REALTIME_WAKEUP`
  `setExactAndAllowWhileIdle` alarm at `P` stops the service (never
  `setTimeoutAfter` alone; whether a timeout cancels a foreground-service
  notification is UNVERIFIED).
- **Tests.** One per condition on each platform: an ended or dismissed
  activity, a stopped trip, departure, the cap, the switch, a lost or
  reduced grant, Live Activities off, a blocked channel, notifications
  off, exact alarms withdrawn, and a relaunch for each.

### Claims (engine rules)

For the followed sailing `s`, with `R = endAt(s)`, `G = beThereBy(s)`,
`slack` = 5 min on the last usable sailing of its date (else 0), `A` the
adjustment clamped to −15…+30, and a **usable** band (`now − observedAt ≤
maxAge(mode)`, status `band`, not the other end):

```
hiA        = max(band.lo + agePad(mode), band.hi + A)     the adjustment moves the travel part only
cannotRaw  = band.observedAt + band.reach > R + slack     the approved test, unchanged, strict
arrived    = band.precise AND band.agrees AND mode = walk AND band.lo = 0
                                                          (never drive or bike: see "Arrival at the terminal" and the bike note at the top)
cannot     = band.precise AND band.agrees AND cannotRaw
             AND memory.cannotSeen = { s, at } with at ≤ band.observedAt − 20 s     two precise fixes
onTrack    = band.confident AND band.observedAt + hiA ≤ G
close      = band.confident, and none of the above
none       = no usable band (pending; off for any reason; other end), or an unconfident band
```

Evaluated in that order: `arrived`, `cannot`, `onTrack`, `close`, `none`.
A precise band that meets `cannotRaw` without the earlier one records
`memory.cannotSeen = { s, observedAt }` and shows `close`; a band that
doesn't meet it clears it.

- **Both directions are conservative.** `onTrack` uses the upper bound
  (padded for the fix's age), the planned departure and the margin, and
  needs a confident fix: a false "on track" makes a rider slow down.
  `cannot` keeps its approved test exactly and adds a second precise fix
  that agrees: a false "can't" changes who picks the rider up.
- **An unconfident band says nothing.** The first fix after On my way and
  fixes among tall buildings are often unconfident. Showing `Might make`
  for them would invent a "do I need to call ahead?" moment. They give the
  timetable content.
- **The adjustment touches only the travel part.** `hi` includes the
  fix-age pad and the crossing delay, which have nothing to do with pace,
  so however negative `A` is, `hiA` keeps `lo + agePad`. `reach` is never
  adjusted, so the adjustment can't make "can't" easier to say. Owner
  decision 20. (commute-model.md floors its basis at `band.lo`; the two
  pages must agree before fixtures are written.) **Pinned 2:** the built
  pace replaces `A`: `hiA = pacedMinutes(band, pace)`, never below the
  band's `floorMinutes`, and `reach` is never paced.
- **No time-driven changes.** Every class depends on the band and the
  sailing, never on `now` (except usability). It changes only when a band
  arrives or expires.
- **The rider's own minutes don't enter the claim.** `T` sets the
  countdown; on the way, the band is the estimate. That is the owner's
  "you're either beating or not beating that estimate".

### Moving to the next boat, and back

- **The move.** A confirmed `cannot` with a next boat rolls the trip
  (reason `cannot`) and evaluates the claim again for the new boat with
  the same band. At most **one** `cannot` roll per evaluation: the next
  boat needs its own two fixes.
- **What shows** while that band is usable: the `cannot` sentence takes
  the **claim slot** (`Can't walk to the 5:20 ferry in time`, bold), and
  directly under it the next boat and its arrival, `Next: 6:05 ferry ·
  arrives 6:30`. The arrival column switches to `Arrives 6:30` and the
  big row counts to the 6:05's be-there-by. This pair is never dropped at
  large text sizes ([Lock Screen](#iphone-lock-screen-and-the-banner-on-devices-without-the-island)).
  When the new boat is itself only `close`, the second line is its claim,
  `Might make the 6:05 ferry`.
- **One alert per trip** (WhenBoat only), in the evaluation whose output
  adds the first `cannot` roll: iOS `update(_:alertConfiguration:)`,
  Android one non-silent post. Its title and body appear only on Apple
  Watch (the SDK: "Apple Watch displays this string briefly"); on iPhone
  the alert lights up the activity itself, which is why the claim slot
  carries the words. Later rolls in the same trip are silent. Owner
  decision 12.
- **Back again.** A newer usable, confident band for which the
  rolled-from boat is not `cannotRaw`, while `now <` that boat's `P`,
  undoes the roll silently (the alert stays sent). Owner decision 12.
- **When the band expires**, the roll stays (the conservative pickup time
  is the later one) but stops claiming: the claim slot empties, and the
  second line names the old boat again with its own timer, `5:20 ferry
  departs in 4:00` (plain form `Be there by 5:15 · 5:20 ferry`), until its
  `endAt`. Nothing then says "can't" without a fix.
- **The last boat** has no next: the claim is `cannot`, the second line is
  the next-day line (`Next: tomorrow 7:10 AM ferry · leave by 6:50 AM`),
  the arrival is gone, and location stops (`trip.stopped = lastBoat`).
  After the band expires the claim goes but the arrival stays gone and the
  next-day line stays: the content never offers an arrival for a boat the
  activity said can't be reached. Owner decision 21.

### Arrival at the terminal (walk only)

- **Rule:** `arrived` above: walk, a precise fix (accuracy ≤ 30 m, so
  `r ≤ 60 m`) that agrees with an earlier one, and `lo = 0`. `lo = 0`
  needs a cell under the fix's disk with a path of at most one table unit
  (50 m) to a gate and a straight line minus `r` under 100 m, so the rider
  is within about 160 m of a gate. A 150 m fix can no longer qualify (it
  would have reached about 400 m). UNVERIFIED at real terminals and indoors
  (probe P9).
- **Drive never latches `arrived`.** At the drop-off point (`reach = 0`)
  parking and the walk are still ahead. Location and claims keep running
  until departure; `reach = 0` can't make `cannot` true, so the drive
  claims there are `onTrack` or `close`. Bike never latches it either: a
  bike's reach 0 can cover both shores (the bike note at the top).
- **What changes:** location stops (`trip.stopped = arrived`, a value,
  never a place or a time), no further claims or moves are made, and the
  activity shows the claim line `You're at the terminal` over `If you miss
  it: 6:05 ferry · arrives 6:30`, with `Departs in` to `P`, while that band
  is usable; then `5:20 ferry` over the same next line. The subject is
  "you": `At the terminal` alone could read as the boat, which the motion
  draft forbids.
- The `If you miss it` / `Then …` line is kept in `atTerminal` and in the
  final content whatever happened: arriving at the gate doesn't prove the
  rider boarded.

### When fixes stop or go stale

The rider's phone can stop delivering fixes (iOS pauses updates when
stationary, a tunnel, a ferry building's roof) or deliver unusable ones (a
run over 3 m/s on walk, a rough fix). In every case:

- **Every claim carries `staleAt` = its band's `observedAt + maxAge + 1
  ms`** (walk 120 s, drive 90 s), or `beThereBy` when that is earlier.
  iOS shows the content's **fallback** at that instant by itself
  (`staleDate`, if probe P12 confirms it re-renders a suspended app's
  activity). Android reposts from an exact alarm
  ([Keeping it current](#keeping-it-current-without-push)).
- **The trip's fallback keeps the trip's own timer.** Before `beThereBy`
  it is `You have` to `beThereBy` over `Be there by 5:15 · 5:20 ferry` and
  `Then 6:05 ferry`: no claim, no note, no arrival. So the big number
  doesn't jump by the margin when a fix ages, and if nothing updates
  before `beThereBy` it stops at `0:00`, which says "no time left", never
  more time.
- A new usable band brings the claim back at the next update.
- A `moving` or `otherEnd` result, a pending fix and an unconfident band
  are not stale but `none`: the same timetable content, at once.

### Ending a trip

| Event | Location | Activity afterwards |
|---|---|---|
| `arrived` | stops | `You're at the terminal` until its band expires, then `5:20 ferry`; ends at `endAt` |
| `cannot` on the last boat | stops | the `cannot` line and the next-day line until the band expires, then the timetable with no arrival; ends at `endAt` |
| The followed boat's `P` | stops (the gate) | `Departing now` until `endAt` when an estimate or floor made `P` earlier, then final content ([Ending](#ending)) |
| The rider taps **Stop** (in the app, the expanded Dynamic Island, a `LiveActivityIntent` button; ending works in the background) or swipes the activity away | stops | ends |
| 90 minutes after the trip started (`trip.stopped = cap`) | stops | the trip continues without location to departure |
| The gate fails for any other reason | stops | the trip continues without location; on Android, if the notification itself is gone, it ends |

### Why GPS only

The owner asked whether to use motion or health sensors ("see if it seems
like you're stepping"). v1 reads **GPS only, and only while a trip runs**:

- **Another permission.** iOS Motion & Fitness (`NSMotionUsageDescription`,
  its own prompt), Android `ACTIVITY_RECOGNITION` (a runtime permission
  since Android 10), and on Android Play services Activity Recognition,
  which the location spec already excludes.
- **More complexity.** Step counts say a person is walking, not toward
  where or how far is left. Turning them into "beating the estimate" needs
  a stride model and fusion with position, with its own fixtures and
  tuning.
- **Little gain.** The claim needs the remaining path to the terminal, and
  only position gives that, through the existing table. Speed, which the
  walk `moving` cutoff already uses, comes with the fix.
- **Privacy.** Motion activity is health-adjacent data the OS keeps; it
  would need its own inventory rows and store-label review.

## The engine: `liveContent`

One pure function in all three engines, beside `travelBand`: Swift
`LiveContent.make` (WhenBoatKit, new `Live.swift`), Kotlin `liveContent`
(`:core`, new `Live.kt`), TypeScript `liveContent`
(`web/src/lib/engine/live.ts`). The web shows nothing, but TypeScript is
the reference that passes the fixtures first. It replaces `CatchGlance`
and `liveCountdownText`, whose `live` fixture line it reproduces exactly.

As built, every engine finds `nextChangeAt` the same way: it collects the
instants at which a field could change (each named boat's leave-by, last
call, boarding start, be-there-by, `P`, `endAt` and `P` − 90 min, the
band's expiry, the cap, the next midnight), evaluates the content again at
each in order with the `follow` and `memory` it returned, and takes the
first at which anything differs other than the compact timer's start,
Woodstock's next-shuttle mark (redrawn with each update) and the one-time
`alert`. Every fresh estimate's expiry on the board counts too (Pinned 18).

```ts
liveContent(board, follow, now, settings, alert?, here?, memory?) → { status, content, follow, memory }

follow   = {
  picked:    sailingId,                                   // the boat the rider picked; never changes
  sailingId,                                              // the boat followed now
  boats:     { [sailingId]: { scheduledDeparture, floor: Instant | null } },  // every boat named so far
  rolls:     [{ from, to, reason: "lastCall" | "cannot" | "cancelled" }],      // latched, in order
  alerted:   boolean,                                     // the trip's one alert was sent
  trip:      { startedAt, located: boolean, stopped: null | "arrived" | "lastBoat" | "cap" } | null,
}
alert    = { sailingId, fireAt, accessMinutes, marginMinutes } | null          // the armed alert, for the floor
settings = { plan: { accessMinutes, marginMinutes, mode }, adjustMinutes, clock: "h12" | "h24",
             variant: "whenboat" | "woodstock", noun: "ferry" | "shuttle", deviceZone }
here     = { status: "pending" | "off" | "band", band: Band | null, other: Band | null, offReason?,
             demo: { table, location } }                  // a trip with location only; the travel-time shape, no hold
Band     = { lo, hi, reach, observedAt, confident, precise, agrees }
memory   = { cannotSeen: { sailingId, observedAt } | null }   // process memory only, never in the activity's content

status  = "show" | "keep" | "end"                         // keep: leave the activity as it is
content = LiveContent | null

LiveContent = {
  layer:  "countdown" | "trip",
  phase:  "leave" | "leaveNow" | "pastLastCall" | "onTheWay" | "atTerminal" | "departing" | "ended",
  claim:  "none" | "onTrack" | "close" | "cannot" | "arrived",
  sailingId, ferry: Line,                 // "5:20 ferry": the followed boat (scheduled time), for the watch
  route:  Line,                           // "San Francisco → Alameda Seaplane"
  big:    { headline: Line } | { lead: Line, target },        // "Leave now" | "Leave in" → leaveBy
  arrival: { line: Line, at } | null,     // "Arrives 5:45"
  lines:  [Line | null, Line | null],     // the two lines under the big row, in the order every surface draws them
  boarding: Line | null,                  // "Likely boarding"
  compact: { glyph: "mark" | "buoy" | "dock", timer: { start, target } | null, text: Line | null } | null,
  short:  Line | null,                    // watch .small: "On track"
  tags:   Line[],                         // "Demo timetable", "Demo location", "Demo travel times", "Times in Pacific Time"
  offers: { onMyWay: boolean },
  spoken: string,                         // one sentence, no relative durations
  leaveBy, lastCall, boardingFrom, beThereBy, departure, endAt, arrivalAt,
  progress: { start, end, marks: [{ kind: "leaveBy" | "beThereBy" | "next", at }] },
  staleAt, nextChangeAt, dismissAt,
  fallback: LiveContent without fallback, alert and stopLocation,
  alert:  { title: Line, body: Line } | null,
  stopLocation: boolean,
}
Line = { text, spoken, timer?: { target }, plain?: Line }    // a timed line: text is the lead before an OS timer;
                                                             // plain is its form where no in-line timer can be drawn
```

### Rules for each field

- **`follow` and `memory`.** The function is pure. The caller keeps
  `follow` in the activity's content (iOS) or the service's memory
  (Android) and `memory` in process memory only, and passes back what it
  returned. Rolls are latched: one appears in the output the first time
  and passing it back makes the next call idempotent (no second roll, no
  second alert). Only a trip start (undoing `lastCall` rolls) and a newer
  band (undoing a `cannot` roll) remove one. `follow.boats` records each
  boat's scheduled departure (for re-keying and rule 1) and the earliest
  leave-by shown for it (the floor).
- **`status`** ([When the sailing can't be resolved](#when-the-sailing-cant-be-resolved)).
- **`phase`.**
  - `leave`: no trip, `now < leaveBy`.
  - `leaveNow`: no trip, `leaveBy ≤ now < lastCall`.
  - at `lastCall` with a next boat: a roll, then the phase for that boat.
  - `pastLastCall`: no trip, last boat of the date, `lastCall ≤ now < P`.
  - `onTheWay`: a trip, `now < P`, not arrived.
  - `atTerminal`: a trip that arrived, `now < P`.
  - `departing`: `P ≤ now < endAt` (only when an estimate or the floor made
    `P` earlier than `endAt`; never with realtime off and no floor).
  - `ended`: `now ≥ endAt` of a followed boat that can't roll (a trip, or
    the last boat).
- **`big`** (the only ticking text in it is drawn by the OS):

  | Phase | Big row |
  |---|---|
  | `leave` | `Leave in` → `leaveBy` |
  | `leaveNow` | headline `Leave now` |
  | `pastLastCall` | headline `No more boats today` |
  | `onTheWay` before `beThereBy` | `You have` → `beThereBy` |
  | `onTheWay` from `beThereBy`, `atTerminal`, `cannot` on the last boat | `Departs in` → `P` |
  | `departing` | headline `Departing now` |
  | `ended` | headline `5:20 ferry`, or `No more boats today` on the last boat |

- **`arrival`: whose arrival shows.** The followed boat's
  `scheduledArrival` when it's **reachable**: the claim is `onTrack` or
  `arrived`; or there's no claim or a `close` one, no pending "can't" for
  it, and the rider's own minutes reach it (`now` before its `lastCall`
  with no trip; `trip.startedAt` before its `lastCall` on a trip). Null
  otherwise: after a `cannot` on the last boat, with a fresh **later**
  estimate (the timetable arrival would be early), and in every fallback.
  So the Lock Screen never offers an arrival time the rider can't make by
  the best evidence it has.
- **`lines`.** The engine, not each surface, picks the two lines, so every
  surface names the boat the same way. A surface with room for one line
  draws `lines[0]`. A line with a `timer` is drawn as its text plus the OS
  timer where the surface can (iOS Lock Screen and expanded island), and
  as `plain` elsewhere.

  | State | `lines[0]` | `lines[1]` |
  |---|---|---|
  | `leave`, `leaveNow` | caption `Leave by 5:00 · 5:20 ferry` | the old-boat line after a `lastCall` roll; else a cancelled note; else next `Then 6:05 ferry · leave by 5:45` or `Last boat of the day` |
  | `pastLastCall` | the next-day line `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM` | `8:10 ferry departs in` + timer (plain `Past your leave time for the 8:10 ferry`), or a cancelled note |
  | `onTheWay`, no claim, own minutes reach it | caption `Be there by 5:15 · 5:20 ferry` | the old-boat line after an expired `cannot` roll; else a cancelled note; else `If you miss it: 6:05 ferry · arrives 6:30` or `Last boat of the day` |
  | `onTheWay`, no claim, own minutes don't reach it | `If you miss it: 6:05 ferry · arrives 6:30` | caption `Be there by 5:15 · 5:20 ferry` |
  | `onTrack` | `On track for the 5:20 ferry` | `Be there by 5:15` |
  | `close` | `Might make the 5:20 ferry` | `If you miss it: 6:05 ferry · arrives 6:30` or `Last boat of the day` |
  | just after a `cannot` roll, its band usable | `Can't walk to the 5:20 ferry in time` | `Next: 6:05 ferry · arrives 6:30`, or the new boat's `Might make the 6:05 ferry` |
  | `cannot` on the last boat | `Can't walk to the 8:10 ferry in time` | the next-day line |
  | `atTerminal` | `You're at the terminal` while its band is usable, else `5:20 ferry` | `If you miss it: 6:05 ferry · arrives 6:30` |
  | `departing` | as the phase before | as the phase before |
  | `ended` | `Then 6:05 ferry · arrives 6:30`, or the next-day line on the last boat | null |
  | a fallback | the caption | the old-boat line if any, else `Then 6:05 ferry`, else `Last boat of the day` |

  The old-boat line is `{ferry} departs in` + a timer to that boat's `P`,
  shown until its `endAt`. Its plain form is `Past your leave time for
  the 5:20 ferry` after a `lastCall` roll and `Be there by 5:15 · 5:20
  ferry` after an expired `cannot` roll. Woodstock never shows an
  old-boat line: its next shuttle is simply there.
- **`ferry`:** the followed boat's glance ferry, `5:20 ferry` (scheduled
  time, never the estimate).
- **`boarding`:** `Likely boarding` while `boardingFrom ≤ now < endAt` for
  the followed boat (both edges exact, as in the motion draft). Spoken
  `The 5:20 PM ferry is likely boarding`. No warning glyph here, on
  purpose: the in-app track draws the engine's `track.boarding.glyph`
  before the same words (owner, 2026-12-07, in place of the time), but
  the Live Activity and the Android live notification keep the caption as
  bare text. Their compact glyph slot already says what the number counts
  to, and a second small symbol in a lock-screen row would compete with
  it. Adding one means a `glyph` field in `live/cases.json` first.
- **`compact`** (Dynamic Island compact and minimal, the Android chip and
  small icon): its glyph says what the number counts to, so the meaning
  never changes without a visible sign.

  | Phase | Glyph | Timer or text |
  |---|---|---|
  | `leave` | `mark` | → `leaveBy` |
  | `leaveNow` | `mark` | text `Now` (spoken `Leave now`) |
  | `pastLastCall` | `dock` | → `P` |
  | `onTheWay` before `beThereBy` | `buoy` | → `beThereBy` |
  | `onTheWay` from `beThereBy`, `atTerminal` | `dock` | → `P` |
  | `departing` | `dock` | none |
  | `ended` | — | no compact at all |
  | a fallback | `dock` | → its `P`, never `Now` |

  `timer.start` is the post instant (for the minimal ring). The glyphs are
  brand assets added under `web/brand/` and generated by `make assets`.
- **`short`** (watch `.small`): `On track`, `Might make it`, and after a
  `cannot` `Can't walk to the 5:20` / `Can't drive to the 5:20`; else null.
- **`tags`:** in this order, each only when it applies: `Demo timetable`
  (`board.schedule.synthetic`), `Demo location` (`here.demo.location` and
  a claim shows), `Demo travel times` (`here.demo.table` and a claim
  shows), `Times in Pacific Time` (the device zone differs from the
  board's). Invariant 6 and leave-time.md's zone note; the fallback
  carries the timetable and zone tags.
- **`offers.onMyWay`** ([Starting a trip](#starting-a-trip)); false in
  Woodstock.
- **`progress`** ([The bar](#the-bar)). Marks are kept only strictly
  inside `(start, end)`; others are dropped.
- **`staleAt`:** the earliest instant at which the content could claim
  more than the timetable supports, from:
  - `leave`: `leaveBy` (the `Leave in` timer);
  - `leaveNow`: `lastCall`;
  - a trip before `beThereBy`: `beThereBy` (the `You have` timer);
  - a claim line, the `cannot` note, `You're at the terminal`, or an
    arrival that shows only because of a claim: that band's `observedAt +
    maxAge + 1 ms`;
  - the next terminal-local midnight when a line says `today`, `tomorrow`
    or a day;
  - otherwise `endAt`.
- **`fallback`** is a complete content object of the same shape, shown
  from `staleAt` until the next update, **on every surface**
  ([The stale switch](#the-stale-switch-on-every-surface)). It must stay
  true for as long as it can show, which on iOS can be until the 8-hour
  limit:
  - its only timers count to a deadline or a departure and stop at `0:00`,
    which reads "no time left" or "departing": `Departs in`, `You have`,
    and an old-boat line. Never `Leave in` (a frozen `Leave in 0:00` would
    tell a rider to leave for a boat that may be out of reach), never
    `Leave now` or `Now`;
  - no claim, no note, no `You're at the terminal`, no arrival, no
    boarding label, no `alert`, and no day word (`Last boat of the day`
    instead of the next-day line);
  - the next line without its leave-by or arrival: `Then 6:05 ferry`;
  - **which boat and which timer:** posted in `leave`, the same boat with
    `Departs in` → `P`; posted in `leaveNow`, **the boat the switch would
    follow** (`Departs in` → its `P`, its caption, and the old-boat line),
    so the switch happens on time with no app run (on the last boat, the
    same boat with `Last boat of the day`); on a trip whose `staleAt` is
    before `beThereBy`, `You have` → `beThereBy`; otherwise `Departs in`
    → `P`; after a `cannot` roll, the rolled-to boat with the old-boat
    line. In `pastLastCall` the boat's own timed line is left out (the big
    row already counts to the same instant).
  - Its spoken form is built by the same rule from its own parts.
- **`nextChangeAt`:** the earliest instant after `now` at which any field
  above would differ: `leaveBy`, `lastCall`, `boardingFrom`, `beThereBy`,
  `P`, `endAt`, an old boat's or a cancelled boat's `endAt` (its line
  goes), a band's expiry, an estimate's freshness expiry
  (`predictionObservedAt + 601 s`, as in `nextTextChange`), and the next
  terminal-local midnight when a day word shows. Platforms schedule their
  next look at it.
- **`endAt`, `dismissAt`.** `endAt = retainUntil` of the followed boat
  (Android `setTimeoutAfter`; iOS ends it there when it runs). For final
  content `dismissAt` is the boat's `scheduledArrival` (or `endAt` when
  there is none), and no later than the next terminal-local midnight when
  the content names a day; for `That sailing is no longer in the
  timetable`, 10 minutes after now. A caller that runs at or after
  `dismissAt` ends the activity at once.
- **`alert`** ([Moving to the next boat](#moving-to-the-next-boat-and-back)):
  title `Can't walk to the 5:20 PM` (or `Can't drive to …`), body `Next:
  6:05 PM ferry · arrives 6:30 PM`, or on the last boat `Next: tomorrow
  7:10 AM ferry · leave by 6:50 AM`. Day periods in display, as
  notifications use.
- **`stopLocation`:** true when there's no trip with location, or
  `trip.stopped` is set, or `now ≥ P`, or `now ≥ trip.startedAt + 90 min`.
- **Day words.** The next boat is the first usable sailing after `s` that
  departs on the same terminal-local date (leave-time.md's `rowDay` rule:
  the departure's date, so a GTFS 24:30 trip seen at 11:50 PM is
  tomorrow's). A followed boat that departs on a later terminal-local date
  than `now` gets the day in its caption, `Tomorrow 7:10 AM ferry · leave
  by 6:50 AM`, until midnight ("a time with no day label never describes
  another day's boat").

### Engine text and OS timers (invariant 2)

Invariant 2 says UI code never rephrases "Leave in 12 min" and friends.
This surface keeps it:

- **Engine text, pinned:** every word and every clock time: the leads
  (`Leave in`, `You have`, `Departs in`, `5:20 ferry departs in`), the
  headlines, captions, arrival, lines, claims, boarding label, compact
  `Now`, the glyph choice, the watch short form, the tags, the alert, the
  fallback, and every spoken sentence.
- **OS timer, not text:** only the digits of a duration between the device
  clock and one engine instant (`Text(timerInterval:countsDown:)`; Android
  `setUsesChronometer` + `setChronometerCountDown`), and the fill of a bar
  or ring between two engine instants (`ProgressView(timerInterval:)`).
  The OS draws `11:47`; it never writes a word. The continuous fill is
  part of the same exemption: the motion draft steps the in-app boat in
  whole minutes, but a Live Activity can't redraw per minute. The engine's
  minute wording (`Leave in 12 min`) isn't used on this surface, so
  nothing is rephrased. [surfaces.md](../design/surfaces.md) already
  allows exactly this: "Only system-driven timers count down."
- **Why not engine minutes:** they'd need an update every minute, which
  only a push server or a running app can make. WhenBoat has neither
  reliably (no server state about riders; iOS suspends the app).
- **Rounding.** iOS's timer rounds **up** to the second (719.5 s shows
  `12:00`), at most one second more than the engine's floor (verified on
  macOS 27.2's formatter, assumed the same on iOS: UNVERIFIED). Android's
  rounding is UNVERIFIED. A sub-second difference in `mm:ss` isn't a
  minute claim; whole minutes in the system's own words are owner
  decision 17.
- **Spoken text never contains a relative duration.** It stays true for
  as long as the content shows; VoiceOver reads each timer's value itself
  ([Accessibility](#accessibility)).

## Text

Display times have no day period in h12 (`5:20`); h24 swaps in `17:20`.
Spoken text always has day periods (`5:20 PM`; h24 `17:20`), ` · ` becomes
`, `, parts are joined with `. `, and the sentence ends with `.`. A line
that names another day keeps day periods in display (`Next: tomorrow 7:10
AM ferry`), as today. The alert uses day periods in display text too, as
notifications do. `{noun}` is `ferry` (WhenBoat; and Woodstock until the
owner decides) or `shuttle` (Woodstock, if decided). Examples use the 5:20
(arrives 5:45), plan 15 + 5, next boat 6:05 (arrives 6:30).

| Field | h12 display | h24 display | Spoken (h12) | Status |
|---|---|---|---|---|
| route | `San Francisco → Alameda Seaplane` | same | `San Francisco to Alameda Seaplane` | display existing (`live`); spoken new |
| lead | `Leave in` | same | `Leave in` | existing constant, now pinned |
| lead | `You have` | same | `You have` | new; the same word as commute-model.md's `You have 14 min` |
| lead | `Departs in` | same | `Departs in` | new |
| old-boat line | `5:20 ferry departs in` + timer | `17:20 ferry departs in` + timer | lead `The 5:20 PM ferry departs in` (VoiceOver adds the timer) | new; plain forms existing |
| caption, countdown | `Leave by 5:00 · 5:20 ferry` | `Leave by 17:00 · 17:20 ferry` | `Leave by 5:00 PM for the 5:20 PM ferry` | existing (`live`); spoken new |
| caption, a later date | `Tomorrow 7:10 AM ferry · leave by 6:50 AM` | `Tomorrow 07:10 ferry · leave by 06:50` | `Tomorrow 7:10 AM ferry, leave by 6:50 AM` | new (the next-day detail without `Next:`) |
| caption, trip | `Be there by 5:15 · 5:20 ferry` | `Be there by 17:15 · 17:20 ferry` | `Be there by 5:15 PM for the 5:20 PM ferry` | new |
| caption, under a claim | `Be there by 5:15` | `Be there by 17:15` | `Be there by 5:15 PM` | new |
| caption, at the terminal, ended | `5:20 ferry` | `17:20 ferry` | `The 5:20 PM ferry` | existing glance ferry |
| headline | `Leave now` | same | `Leave now for the 5:20 PM ferry` | display existing; spoken new |
| headline | `Departing now` | same | `The 5:20 PM ferry is departing now` | new; commute-model.md's words |
| headline, ended | `5:20 ferry` | `17:20 ferry` | `The 5:20 PM ferry` | existing glance ferry |
| headline, last boat | `No more boats today` | same | same | existing |
| next-day line | `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM` | `Next: tomorrow 07:10 ferry · leave by 06:50` | `Next: tomorrow 7:10 AM ferry, leave by 6:50 AM` | existing detail |
| arrival | `Arrives 5:45` | `Arrives 17:45` | `Arrives at 5:45 PM` | new |
| next, countdown | `Then 6:05 ferry · leave by 5:45` | `Then 18:05 ferry · leave by 17:45` | `Then the 6:05 PM ferry, leave by 5:45 PM` | new |
| next, fallback | `Then 6:05 ferry` | `Then 18:05 ferry` | `Then the 6:05 PM ferry` | new |
| next, after a later-date caption | `Then 8:40 AM ferry · leave by 8:20 AM` | `Then 08:40 ferry · leave by 08:20` | `Then the 8:40 AM ferry, leave by 8:20 AM` | new (day periods: it follows a caption that names the day) |
| next, trip | `If you miss it: 6:05 ferry · arrives 6:30` | `If you miss it: 18:05 ferry · arrives 18:30` | `If you miss it, the 6:05 PM ferry arrives at 6:30 PM` | new |
| next, after `cannot` | `Next: 6:05 ferry · arrives 6:30` | `Next: 18:05 ferry · arrives 18:30` | `Next: the 6:05 PM ferry, arrives at 6:30 PM` | new |
| next, ended | `Then 6:05 ferry · arrives 6:30` | `Then 18:05 ferry · arrives 18:30` | `Then the 6:05 PM ferry arrives at 6:30 PM` | new |
| next, none today | `Last boat of the day` | same | same | existing |
| claim, onTrack | `On track for the 5:20 ferry` | `On track for the 17:20 ferry` | `On track for the 5:20 PM ferry` | new |
| claim, close | `Might make the 5:20 ferry` | `Might make the 17:20 ferry` | `Might make the 5:20 PM ferry` | new (rule 2's tight line without `if you leave now`: the rider has left) |
| claim, cannot | `Can't walk to the 5:20 ferry in time` / `Can't drive to …` / `Can't bike to …` | `… 17:20 …` | `Can't walk to the 5:20 PM ferry in time` | existing (bike: specced 2026-12-07) |
| claim, arrived | `You're at the terminal` | same | `You're at the terminal for the 5:20 PM ferry` | new |
| note, lastCall roll (plain) | `Past your leave time for the 5:20 ferry` | `… 17:20 …` | `Past your leave time for the 5:20 PM ferry` | existing |
| note, cancelled roll | `5:20 ferry cancelled` · `5:20 ferry skips this stop` · `5:20 ferry · no boarding here` · `5:20 ferry · no drop-off at Alameda Seaplane` | `17:20 …` | `5:20 PM ferry cancelled` (and so on) | existing (`CatchGlance`) |
| gone | `That sailing is no longer in the timetable` | same | same | existing (reconcile) |
| boarding | `Likely boarding` | same | `The 5:20 PM ferry is likely boarding` | motion draft |
| compact | `Now` | same | `Leave now` | new |
| short (watch) | `On track` · `Might make it` · `Can't walk to the 5:20` · `Can't drive to the 5:20` · `Can't bike to the 5:20` | `… 17:20` | `On track` · `Might make it` · `Can't walk to the 5:20 PM ferry in time` | new |
| alert title | `Can't walk to the 5:20 PM` / `Can't drive to the 5:20 PM` / `Can't bike to the 5:20 PM` | `Can't walk to the 17:20` | — | new |
| alert body | `Next: 6:05 PM ferry · arrives 6:30 PM`; none today: `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM` | `Next: 18:05 ferry · arrives 18:30` | — | new; existing |
| tags | `Demo timetable` · `Demo location` · `Demo travel times` · `Times in Pacific Time` | same | same | existing |

**The spoken sentence:** the headline's spoken form (if any); `lines[0]`;
the arrival, unless `lines[1]` already says it; `lines[1]`; the boarding
sentence; the tags. Timed lines use their plain form. In `leaveNow` the
headline already names the boat, so the caption is left out. Examples
(without the `Demo timetable.` that every fixture board adds):

- `leave`: `Leave by 5:00 PM for the 5:20 PM ferry. Arrives at 5:45 PM.
  Then the 6:05 PM ferry, leave by 5:45 PM.`
- `leaveNow`: `Leave now for the 5:20 PM ferry. Arrives at 5:45 PM. Then
  the 6:05 PM ferry, leave by 5:45 PM.`
- after the switch: `Leave by 5:45 PM for the 6:05 PM ferry. Arrives at
  6:30 PM. Past your leave time for the 5:20 PM ferry.`
- on track: `On track for the 5:20 PM ferry. Arrives at 5:45 PM. Be there
  by 5:15 PM.`
- after a `cannot` move: `Can't walk to the 5:20 PM ferry in time. Next:
  the 6:05 PM ferry, arrives at 6:30 PM.`

**Never shown:** `live`, `tracking`, `arriving`, `approaching`, `on its
way`, `at the dock` (without "You're"), `location`, a distance, a pace, an
ETA, a band label, or "missed". `Arrives 5:45` is the timetable's arrival
time and always carries a clock time; it says nothing about where the boat
is (owner decision 10 offers `Due 5:45`). The claims are about the rider.

**Not engine strings** (UI labels, like Settings): `On my way`, `Stop`,
`Show on Lock Screen`, `Towards Oakland` / `Towards Alameda`, purpose
strings, Settings rows.

## What each surface shows

Sky panel for WhenBoat; Harbor night (always the dark set, like
Woodstock's widgets) for Woodstock; Helvetica; one accent. Every surface
draws the same slots: the **big row**, the **arrival**, **`lines[0]`** and
**`lines[1]`**. Frames for each state, surface and variant are in the
study [`web/brand/studies/live-activity/index.html`](../../web/brand/studies/live-activity/index.html)
(render it to `index-all.png` with `web/brand/studies/shoot-file.mjs`;
the render isn't committed; static, one instant per frame; not checked on
a device). `trip.html` in the same folder is revision 2's
study, kept until the owner has seen both.

### Colors

Built 2026-12-08 after the owner's report on build 4 ("oh that live
activity dark mode looks unreadable"). Every color in the activity comes
from one **palette** (`LivePalette`, WhenBoatUI), never the app's dynamic
tokens. The palette is plain sRGB values chosen once per presentation
from one reading of the appearance, so the background tint, the words and
the glyphs always come from the same set. Before, each of them was a
dynamic token that the OS resolved on its own: the tint (`panel`), the
words, the Canvas glyphs and the button's system fill. One token resolved
in one appearance and drawn on a ground from the other appearance is ink
on ink: dark `ink` #EAF2FF on the light panel #F3F8FE is 1.06:1, and
light `ink` #0B2545 on the dark panel #0D2038 is 1.07:1.

| Where | Set | Ground |
|---|---|---|
| Lock Screen (and the banner), WhenBoat | the Sky panel in the appearance the activity reads (light or dark) | the palette's `panel`, painted by the view itself, opaque, edge to edge, and given as the tint |
| Lock Screen, Woodstock | Harbor night, always the dark set | the same |
| Dynamic Island (compact, minimal, expanded) | the dark set, always | the island's black |
| Always-On (luminance reduced), watch Smart Stack | the dark set | the system's black |

Increase Contrast picks each set's increased-contrast values. The view
paints its own ground because iOS 27.2 draws the tint at about half
strength over its own material: on a simulator the dark panel #0D2038
came out #061425. With the ground painted, neither the material nor the
wallpaper behind it can be under the words. `Stop` is the same outlined
capsule as `On my way`. Before, it used the bordered button style, whose
system-tinted fill measured #27466C under `Stop` in #6EAEFF, which is
4.2:1. `LivePaletteTests` measures every word (4.5:1) and glyph (3:1)
against its ground in every place, appearance and contrast setting for
both apps. It also checks that every palette color resolves to the same
value in light and dark, and that the activity's views use no `WB.*`
token.

**Seen on a simulator** (iPhone 17, iOS 27.2, 2026-12-08,
`apple/scripts/live-activity-screenshots.sh`): every state on the Lock
Screen and in the compact and expanded island, in the light and the dark
appearance, with Increase Contrast (every trip state in dark), at xxLarge
(every trip state) and with the appearance switched while the activity
ran. The simulator drew the Lock Screen activity in the dark set in both
appearances and after each switch, so the owner's unreadable screen was
not reproduced there. Every color measured its palette value (to
within 1 per channel) on its ground. On the Lock Screen panel #0D2038: `ink2` #93A6C0 (the route,
the tags, the second line, the dock) 6.60:1; the accent #6EAEFF (`You
have`, `Stop` and its capsule) 7.15:1; `ink` #EAF2FF (the timer, the
claim, the boat and the buoy) 14.56:1. With Increase Contrast, on
#0A1A30: 11.86:1, 10.07:1 and 17.45:1 (#C9D6E8, #9CC8FF, #FFFFFF). In
the island, on black: `ink2` 8.46:1, the accent and `Stop`'s capsule
9.16:1, `ink` 18.64:1 (14.27:1, 12.12:1 and 21:1 with Increase
Contrast). The bar's empty track (#263549 on #0D2038, 1.32:1) is
the one part under 3:1; the fill and the glyphs carry the progress.

**UNVERIFIED (device):** everything above on a device, including the
owner's report itself. The cause above is the one consistent with that
report, but it has not been seen on a device. Also unseen: the Lock
Screen's light set (no simulator drew it), which appearance a device's
Lock Screen gives the activity (it may follow the wallpaper), StandBy,
the minimal island (two activities at once) and Always-On. One more
risk, seen only on the simulator: after a fresh install, while iOS's
`Allow` question for the app's Live Activities is unanswered, it drops
the app's updates to the activity it shows. A rider's first `On my way`
starts the activity and the trip together, so on a device the trip may
not show until the next update after `Allow` (UNVERIFIED).

### The bar

The wave foot becomes a thin track with the dock (the motion draft's
small pier) at the trailing end. It's drawn with
`ProgressView(timerInterval:)`, so it moves with no updates.

- **Countdown.** `start = boardingFrom − W`, `end = boardingFrom`, with
  the motion draft's `W = max(60, ceil10(T + M + 20))` minutes. The fill
  reaches the dock when boarding likely starts and stays full after its
  end (UNVERIFIED that a finished `ProgressView(timerInterval:)` holds),
  matching the in-app track, where the boat docks at boarding start and
  sits under `Likely boarding` (here without the track's warning glyph;
  see `boarding` above). The hollow **buoy** marks `leaveBy`, as
  in the motion draft: when the fill reaches it, it's time to leave. The
  boat rides the fill's head if probe P8 allows a custom style in a Live
  Activity; otherwise it waits at the dock.
- **On a trip** (owner decision 4). `start = trip.startedAt`, `end = P`.
  The **boat is parked at the dock**: it is the destination, still, never
  a moving thing. The fill is time used. The **buoy** marks `beThereBy`,
  the owner's "green line": stay before it. The dock is departure, the
  "red line". There is **no "you" marker in v1**: a GPS-placed mark on the
  same track as a boat would read like a ride-share map of both of you,
  which the motion draft forbids. The words carry the claim.
- **Woodstock** adds a fainter second boat behind, the next shuttle
  ([Woodstock](#woodstock-the-next-shuttle)).
- **Marks** are kept only strictly inside `(start, end)`: a short walk
  (leave-by after boarding starts) drops the buoy, as the motion draft
  hides it there; a trip started after `beThereBy` drops the buoy. On
  iOS a buoy that would sit within 24 pt of the dock is hidden too, as
  the motion draft does (a long trip after a `cannot` move); the words
  still say be there by. Segment boundaries are sorted before Android
  segments are built.
- No green or red in v1: WhenBoat has one accent, and color never carries
  meaning alone.
- **Reduce Motion:** the fill is drawn static at the last update's
  fraction.

### iPhone: Lock Screen (and the banner on devices without the island)

Top to bottom, within Apple's 160 pt height (UNVERIFIED fit at the
largest text sizes; probe P11):

| Row | Content |
|---|---|
| 1 | route (14 medium `ink2`; it truncates at its end when the trailing side needs the room, and VoiceOver reads it whole); trailing: `On my way` before a trip (a filled button in `leaveNow` and after a switch), `Stop` during a trip with location (UI labels). With `tags`, the tags take the trailing side and the button moves to row 4's trailing side. |
| 2 | the big row: lead (17 medium) and timer (40 bold), or the headline (36 bold; scaled to fit one line, so `No more boats today` is 29); trailing column: `Arrives` over `5:45` (bold) |
| 3 | `lines[0]`: bold when it's a claim or the `cannot` sentence, else medium |
| 4 | `lines[1]`, `ink2`; bold when it's the `Next: …` line after a `cannot` |
| 5 | the bar, with `Likely boarding` (12 medium `ink2`) under it at the dock end while the boat boards |

- **Stale:** `context.isStale` draws `fallback` in full.
- **Ended:** row 2 is the headline and the arrival; row 3 the `Then …`
  line; no timer, no bar fill.
- **When it doesn't fit,** drop in this order: the bar; `lines[1]` when
  it's a caption, a `Then …` line or an old-boat line; the trailing
  arrival column (the arrival moves into row 3 as `· Arrives 5:45`).
  **Never dropped:** the claim or `cannot` sentence and, after a `cannot`,
  the `Next: … · arrives …` line under it.
- The study fits rows 1–5 in 160 pt at the default text size.

### iPhone: Dynamic Island

| Region | Content |
|---|---|
| Compact leading | the compact glyph (the mark, the buoy or the dock); `DEMO` with demo data |
| Compact trailing | the timer to `compact.timer.target`, or `Now`. Fixed width for `m:ss`, `mm:ss` or `h:mm:ss`, chosen from the duration at each update (`Text(timerInterval:)` is "horizontally flexible" in a widget) |
| Minimal | the glyph inside a circular `ProgressView(timerInterval:)` ring from `compact.timer.start` to its target (system-driven, no words); `Now` as text in `leaveNow`; `DEMO` with demo data |
| `isDynamicIslandLimitedInWidth` (iOS 27) | the minimal treatment (glyph and ring) in the compact slots. The system's minute format writes words (`11 minutes`, measured on macOS 27.2), so "minutes only" isn't an option. |
| Expanded leading | the compact glyph |
| Expanded trailing | the arrival on one line, `Arrives 5:45` |
| Expanded bottom | the big row with `On my way` or `Stop` trailing, `lines[0]`, `lines[1]`, then the bar. The bar goes first when space is short; the claim or `cannot` sentence and its `Next:` line never do. |

The route is left out of the expanded view so it fits in 160 pt (height
limit for the island UNVERIFIED); the Lock Screen and VoiceOver carry it.

**The location indicator.** A `CLBackgroundActivitySession` shows the
system's "Blue StatusBar/Pill" (CoreLocation header). On island iPhones it
may share the island with WhenBoat's activity and push it into the minimal
presentation for the whole trip (UNVERIFIED; probe P14). If it does, the
minimal glyph and ring are the trip's main glance, which is why minimal
carries the glyph that says what it counts to.

### Apple Watch Smart Stack

iOS shows the phone's activity on a paired watch without opting in
(`ActivityFamily .medium`, the compact views). Recommended:
`.supplementalActivityFamilies([.small])` with the glyph, the big row,
then `ferry` joined with ` · ` and `short` when there's one (`6:05 ferry ·
Can't walk to the 5:20` after a `cannot` move), then the tags. Updates may
be limited to alerting ones there (`isActivityUpdateReduced`), so a claim
can be older on the watch than on the phone; its stale switch still
applies. The `cannot` alert's title and body show on the watch. The watch
app needs nothing. What the watch draws without `.small` is UNVERIFIED
(probe P5).

### iPad, Mac, web, CarPlay

- **iPad:** the Lock Screen presentation only (no island). Layer 1 yes.
  Trips with location **not in v1** (recommended): few riders walk to a
  ferry holding an iPad, Wi-Fi iPads give rough fixes, and it would widen
  the background-location review case. Owner decision 14.
- **Mac:** none. ActivityKit is unavailable on macOS; the system may show
  an iPhone's activity in the Mac menu bar (macOS 26+, mechanism
  UNVERIFIED). The Mac app never uses location.
- **Web board:** none. The engine and fixtures only, for parity. The
  foreground alert sheet is unchanged.
- **CarPlay:** the system shows Live Activities there and buttons don't
  act (Apple's article; UNVERIFIED which family). A drive trip's content
  is glanceable as is; nothing asks for a tap.

### Android: Live Update

The same `liveContent`, posted by the app. **One notification at a time
per boat:** the countdown (layer 1) reuses `reminders/LiveUpdate.kt`'s
notification; when a trip starts, the countdown notification is cancelled
and the trip's foreground service posts its own (null tag, its own id,
code outside `reminders/`, which stays typed-only). When location stops
but the trip goes on, `ServiceCompat.stopForeground(…,
STOP_FOREGROUND_DETACH)` keeps that notification and the app keeps
updating it by id. The horn alert keeps its own (null tag, reminder id).

| Notification part | From the content |
|---|---|
| small icon | `compact.glyph` (`ic_stat_whenboat`, and new buoy and dock status icons from `make assets`); the chip shows it |
| title | the headline, else `lines[0]` (plain) |
| text | the arrival (unless `lines[1]` already says it), then the remaining line (plain), joined with ` · ` |
| subText (header) | the tags, then the big row's lead (`Leave in`, `You have`, `Departs in`) |
| `when` + chronometer, counting down | the big row's target, else `compact.timer.target`, else none (`leaveNow`: the chip shows `Now`) |
| `setShortCriticalText` | `Now` in `leaveNow` only (it replaces the chip's timer) |
| `ProgressStyle` segments | countdown `start → leaveBy → boardingFrom`; trip `start → beThereBy → P`; boundaries sorted, marks strictly inside, minutes as lengths (≤ 10 segments) |
| points (≤ 4, strictly inside) | the marks (`leaveBy`, `beThereBy`, Woodstock's `next`) |
| progress, tracker icon | minutes from `start` to the post time; countdown: the mark as the tracker; trip: no tracker (on a trip the boat isn't a moving thing) |
| end icon | the dock glyph (not made yet: the countdown ends at the existing dot, and a trip at the mark, the boat parked at the dock; a dock glyph needs `make assets`) |
| `setTimeoutAfter` | `endAt`, or `dismissAt` for ended content |
| ongoing, promoted | yes, except final content (non-ongoing, not promoted, no chip) |
| actions | `On my way` before a trip (first action in `leaveNow`), `Stop` during one (UI labels), each an explicit, immutable `PendingIntent` |
| `Likely boarding` | no slot; the tracker reaching the dock is all Android shows of it |
| visibility | countdown `VISIBILITY_PUBLIC` (as built); trip `VISIBILITY_PRIVATE` with a `publicVersion` built from `fallback` |

- **Promotion goes through `NotificationCompat` only.** The installed
  android-36 `android.jar` has `setShortCriticalText`, `ProgressStyle`,
  `setChronometerCountDown`, `canPostPromotedNotifications`,
  `FLAG_PROMOTED_ONGOING` and the location service constants, but no
  `Notification.Builder.setRequestPromotedOngoing` and no
  `Manifest.permission.POST_PROMOTED_NOTIFICATIONS`. Promotion is
  `NotificationCompat.Builder.setRequestPromotedOngoing` (androidx.core
  1.18.0), and the permission stays the literal string already in the
  main manifest. Never the platform builder at compileSdk 36.
- **Promotion rules** (verified in Android 16 QPR2 framework bytecode):
  ongoing, the request extra, a non-empty title, `ProgressStyle`, no
  custom views, not a group summary, **never `setColorized(true)`**, a
  channel above `IMPORTANCE_MIN`, and `POST_PROMOTED_NOTIFICATIONS`.
  Android 16.0 draws the style but never promotes.
- **Android 10–15:** the same ongoing notification and chronometer, no
  promotion and no chip. `NotificationCompat.ProgressStyle` falls back to
  a plain bar there; today's `SDK_INT ≥ 36` guard hides it, which can
  stay.
- **The boat moves only on a repost.** During a trip (the service keeps
  the process alive) repost at most once a minute when the fill would
  move. Outside a trip it moves only at `nextChangeAt` reposts.
- **One chronometer.** Android can't draw the old-boat line's timer
  inside the text, so it shows the plain form. Recorded as a platform
  difference.
- **The horn at leave-by** keeps taking the countdown's place, as built.
  It gains the `On my way` action. When it's dismissed or the app opens,
  the countdown comes back following the boat the engine names (after
  `lastCall`, the next one). Owner decision 16.
- **Wear OS:** an unpromoted ongoing notification isn't bridged to a
  watch; a promoted Live Update may be on Wear OS 7, depending on the OEM
  (UNVERIFIED). `setLocalOnly(true)` keeps it off watches (owner decision
  16).

### The stale switch on every surface

`fallback` is a whole content object, so no surface composes its own
stale view:

- **iOS:** the Lock Screen, every Dynamic Island presentation (compact,
  minimal, expanded), the watch families and CarPlay render `fallback`
  when `context.isStale`. A source check fails if a presentation reads
  `content` without that branch, and a snapshot test per presentation
  renders a stale context. A stale compact never shows `Now`; a stale
  watch never shows `On track`.
- **Android:** at `staleAt` the app reposts `fallback` from an exact alarm
  (below). The trip's `publicVersion` is the fallback.

## Woodstock: the next shuttle

Woodstock riders "catch whichever one comes next" and decide on the spot
("do I wrap up quickly?"). This reverses woodstock.md's "Not in v1" for
the Live Activity, Dynamic Island and Android live update, so it is its
own owner decision, split in two:

- **13a, the countdown (recommended for v1; built 2026-12-07 but off until
  the owner approves it, `LiveFeatures`, so Woodstock still follows
  [woodstock.md "Not in v1"](../design/woodstock.md#not-in-v1)).** Started
  from the main screen: `Show on Lock Screen` under the answer (the next
  shuttle); its alerts never start it, on both platforms.
  Reminders stay secondary. It always shows **the next shuttle and the one
  after**: `Leave in 6:00` · `Arrives 5:33` · `Leave by 5:16 · 5:26 ferry`
  · `Then 5:48 ferry · leave by 5:38`.
  - **Missing one is calm.** At last call it moves to the next shuttle
    with no note and no old-boat line. The `Then …` line moves up one.
  - **Boats keep coming.** The bar draws the following shuttle as a
    fainter second boat behind, on the same axis (`progress.marks` `next`
    at `max(start, now − Δ)`, with `Δ` the gap between the two boats'
    boarding starts, only when `Δ < W`; refreshed with each update). On
    Android it's one of the 4 `ProgressStyle` points. Across the midday
    break (`Δ ≥ W`) there's no second boat, and the next line names the
    shuttle after the break: `Then 10:26 ferry · leave by 10:16`
    (commute-model.md proposes `After this one, none until 10:26` for the
    main screen; if approved, the same string here).
  - **Words:** the noun follows the pending decision (`ferry` today,
    `shuttle` if chosen); no "usual" anywhere. The route row shows
    `Towards Oakland` / `Towards Alameda`, as Woodstock's widgets do (UI
    labels; the engine's route uses the data's short names, and dock
    labels in engine strings are a pending Woodstock decision).
  - **Arrival** (`Arrives 5:33`) sits in the same trailing column. When
    space runs short it goes before the `Then` line does (a 7-minute ride
    matters less than the next shuttle).
  - **Build:** `NSSupportsLiveActivities` in the Woodstock target, the
    activity views in `WoodstockWidgets`, `LiveActivities` in the Woodstock
    target (today the `WOODSTOCK` condition leaves them out). Android: a
    gate separate from `Variant.commuteSurfaces`, `Channels.ensure`
    creating the channel, `POST_PROMOTED_NOTIFICATIONS` back in the
    Woodstock manifest, new goldens. **No** `UIBackgroundModes` `location`
    and **no** location service in Woodstock.
- **13b, Woodstock trips with location: Later.** A 7–10 minute walk gains
  little from a claim, and it would add background location, a
  foreground-service declaration and their review cases to Woodstock.
  Revision 3's design (silent `cannot` moves, `You're at the dock`, the
  other-end rule) is kept for then.

## Keeping it current without push

No APNs and no FCM: a push token is a per-device identifier on a server,
which invariant 5 forbids. Every update is made by the app on the phone.

**iOS, layer 1.** The app updates the activity when it starts, on every
data refresh (`reconcile`), when WhenBoat comes to the foreground, when
the rider taps the alert, and from a background refresh requested for the
earlier of `nextChangeAt` and `endAt` (iOS may defer or skip it). When it
runs at or after `endAt` it ends the activity with final content, and at
or after `dismissAt` it ends it at once. It requests a start only for a
boat under 8 hours away (as built). Between updates the system timers,
the bar and the ring keep moving, and at `staleAt` the view switches to
the fallback by itself, **once**. That one switch is the only change iOS
guarantees, so the fallback is written to stay true afterwards (the
timeline's last column). That iOS re-renders at `staleDate` with the app
suspended or killed is UNVERIFIED (probe P12); every guarantee here rests
on it.

**iOS, a trip.** Location updates keep the app running in the background
("a few seconds of runtime" per update). The app updates on change and to
renew `staleAt`. When the rider stops moving, iOS pauses updates, the
claim expires on its own, and the fallback shows.

**Android.** Chronometers tick by themselves; `setTimeoutAfter` removes
the notification at `endAt` even if the app never runs. Android has no OS
stale switch, so the app makes its own: a look that keeps the last post
(`status` keep: no board, or one that doesn't verify the date) reposts the
posted face's fallback once that face's `staleAt` has come. After a process
death the fallback isn't known, so the countdown is withdrawn until a
verified board brings it back (never a rosier face).

- **Boundaries are exact.** Every look at a posted face's `staleAt` is
  `setExactAndAllowWhileIdle(RTC_WAKEUP)` (built 2026-12-07; the draft's
  non-waking `RTC` would leave `Leave now` for a boat the rider can no
  longer reach on screen in Doze or on Always On, and a chronometer runs
  negative past its target); other looks stay non-waking. During a
  trip, band expiry and `P` use `setExactAndAllowWhileIdle(ELAPSED_REALTIME_WAKEUP)`,
  and the service also re-evaluates on `SCREEN_ON`. The app already
  declares `SCHEDULE_EXACT_ALARM`. Today's inexact `set(RTC)` may deliver
  up to about 75% of its lead time late (AOSP `maxTriggerTime`;
  UNVERIFIED on 36.1), long enough to leave `Leave now` up after last
  call, so it is no longer used for these.
- **Without exact alarms** (`canScheduleExactAlarms()` false), Android
  never posts content whose truth ends before `endAt`: it posts the
  `fallback` instead of `Leave in`, `Leave now`, `You have` or a claim,
  and a trip starts without location. The reminder sheet's existing
  "Allow on-time alerts" row explains it. This changes today's countdown,
  which shows a chronometer to leave-by whatever the alarm permission.
- **A unit test** walks every post the app makes in the fixture timelines
  and asserts that its `staleAt ≥ endAt`, or that an exact alarm is
  scheduled at its `staleAt`.

**Injected clock.** Platforms map **every** engine instant through the
existing demo offset before handing it to the OS: `staleAt`, `endAt`,
`dismissAt`, every timer target, the bar's and the ring's intervals, and
alarm times (iOS `LiveActivityMoment.offset` under `-WBFixedNow`, Android
`wallTime`). Without it, a demo or screenshot run would stale, end and
count on the real clock.

**If the app is killed.**

- iOS, layer 1: the activity keeps its last content, its timers and its
  one stale switch, until the next app run or the 8-hour limit.
- iOS, a trip: Core Location may relaunch the app for the next update; the
  gate decides whether location goes on (probe P13). Either way a claim
  lasts at most `maxAge`, then the fallback shows.
- Android: the service, its notification and its location go with the
  process (`START_NOT_STICKY`); nothing restores the trip. The next app
  start re-arms the plain countdown, as today.

## Privacy and the travel-time.md changes

WhenBoat sends nothing and stores nothing new. The operating system may
mirror the activity to a paired watch, CarPlay and possibly the Mac menu
bar (paths UNVERIFIED), and keeps an ended activity's content for up to 4
hours. What changes is that, during a trip the rider started, location is
read continuously and the engine's claim is shown outside the app. Each
line below changes in travel-time.md (not edited here) with the label
**owner decision 2026-12-06**, for an active trip only:

| travel-time.md | Line today | During an active trip |
|---|---|---|
| "What stays on the device" | none of it is ever put into a ... notification, Live Activity | the claim (an enum), the engine's sentences, the roll reasons and `trip.stopped` go into the Live Activity's content and the Android trip notification; the fix, band, hold, position and fix times still never do |
| "Lookup", the result | `{ loMinutes, hiMinutes, reachMinutes, observedAt, confident, demo }` | adds `precise` and `agrees` (booleans) |
| "Opt-in and permissions" | Fixes are one-shot only, never continuous updates | continuous updates while a trip runs, at most one evaluation per 20 s |
| same | Never from background refresh, WorkManager, App Intents, widgets, reminders or reconcile | still never from those; the trip's own session (iOS) or location service (Android), started by a rider tap inside WhenBoat, never by a URL, is the only background source |
| same, "When a fix is taken" | four cases | adds "5. While a trip runs, until the gate stops it" |
| same, Apple row | When In Use only ... `requestLocation()` | still When In Use only (never Always); adds `UIBackgroundModes` `location` (WhenBoat only), `CLBackgroundActivitySession`, `CLLocationUpdate.liveUpdates` |
| same, Android row | Never `ACCESS_BACKGROUND_LOCATION`, and no location foreground service | still never `ACCESS_BACKGROUND_LOCATION`; one `location` foreground service while a WhenBoat trip runs |
| same, surfaces row | Live Activity ... never in v1 | the Live Activity (and its watch and CarPlay mirrors) and the Android trip notification show the claim; every other surface unchanged |
| same, Settings footer | "only while it's open" | owner copy, draft: "WhenBoat uses your location on this device while it's open, and during a trip you start with On my way, to estimate how long it takes you to get to the terminal. WhenBoat never sends or saves your location." |
| "Interactions", typed-only surfaces | the Live Activity content and the Android live countdown follow the armed alert's saved minutes | unchanged for layer 1; a trip with location is the one exception |
| "In memory only" | fix, band, hold in process memory | unchanged, plus the pending "can't" (`memory.cannotSeen`, which holds a fix time). The trip's follow state (sailing ids, roll reasons, `trip.startedAt`, `trip.stopped`) lives in the activity's content (iOS) or the service's memory (Android). The redaction tests and the log ban extend to `LiveContent`'s claim fields, `follow` and `memory` |
| "Privacy doc changes", inventory | "no background location" | "background location only during a trip you start, shown by the system's indicator, ending by itself" |

**Location-derived values the OS keeps** (for `docs/privacy/inventory.md`,
"Stored": up to 4 hours after the activity ends, and in Android
Notification history): the claim and its sentences, the `cannot` roll
reason, `trip.stopped = arrived` (a place-at-a-time fact: the rider was at
the terminal before that boat left), `trip.stopped = lastBoat`, and
`trip.startedAt`. No position, distance or fix time.

**Exposure.** The claim (`Can't walk to the 5:20 ferry in time`) is
visible on a locked phone and on the mirrors above. It reveals no
position, only that the rider is walking, biking or driving to that boat and how
it's going. Android: the trip notification is `VISIBILITY_PRIVATE`, so a
Lock Screen set to hide sensitive content shows only the fallback.
Notification history records the non-silent `cannot` post's title and text
(it's an interruptive post); whether silent, only-alert-once ongoing posts
are recorded is UNVERIFIED (probe A4). iOS has no per-notification
equivalent; whether `.privacySensitive()` redacts parts of a Live Activity
on a locked phone is UNVERIFIED (probe P16).

## Consequences

Each changes in the same change as the code, with the label "owner
decision 2026-12-06".

- **Permissions.**
  - iOS: still When In Use only; no new prompt (the Settings switch stays
    the only thing that asks). `NSLocationAlwaysAndWhenInUseUsageDescription`
    stays absent.
  - Android (WhenBoat flavor): `FOREGROUND_SERVICE` and
    `FOREGROUND_SERVICE_LOCATION`, one `<service android:exported="false"
    android:foregroundServiceType="location">`;
    `ServiceCompat.startForeground(…, FOREGROUND_SERVICE_TYPE_LOCATION)`
    promptly; `setForegroundServiceBehavior(IMMEDIATE)`; never
    `ACCESS_BACKGROUND_LOCATION`. A location service needs a coarse or
    fine grant at start (Android 14+ throws otherwise; verified in the
    36.1 policy). Notifications on and exact alarms allowed before
    starting. This is the app's first foreground-service type declaration.
    `SCHEDULE_EXACT_ALARM` is already declared.
  - Woodstock: no new permission (13a only).
- **Purpose strings** (owner copy; pinned by
  `HereChecksTests.purposeStringsAndNoBackgroundLocation`). Draft:
  "WhenBoat uses your location on this device to estimate how long it
  takes you to get to the terminal and, after you tap On my way, whether
  you'll make your boat. WhenBoat never sends or saves your location."
  Woodstock's stays as approved.
- **Background modes.** `UIBackgroundModes` gains `location` in WhenBoat
  only. Every install carries it, whether or not the rider uses trips.
  The macOS build of the shared Info.plist probably ignores it
  (UNVERIFIED).
- **App Review.** Guidelines 2.5.4 (background location for its intended
  purpose), 5.1.5 (location directly relevant, explained in the app) and
  5.1.1(ii) (purpose strings complete). The case: a visible tap starts
  it, the activity shows it the whole time, the indicator shows, When In
  Use only, it ends by itself, nothing is sent. Risks: a reviewer outside
  the Bay sees no claims and may call the mode unused, and demo mode never
  uses OS location. Recommended: review notes with a screen recording of a
  real trip. Whether App Store Connect warns about a missing Always string
  with the `location` mode is UNVERIFIED.
- **Play.** App content → Foreground service permissions for
  `FOREGROUND_SERVICE_LOCATION` (functionality, impact if interrupted, a
  video of the rider starting it, a use case), the precise-location
  declaration already planned, and the listing's permission list. Live
  Updates guidance (ongoing, user-initiated, time-sensitive) fits a trip;
  today's automatic start 3 hours before leave-by may stretch it. Exact
  alarm use stays `SCHEDULE_EXACT_ALARM` (rider-granted). All read through
  summaries: UNVERIFIED wording.
- **Source checks and tests that change on purpose.** Apple
  `HereChecksTests`: `purposeStringsAndNoBackgroundLocation` (now expects
  the `location` mode in WhenBoat only and the new strings),
  `coreLocationOnlyInTheAdapter` (allow the session and `liveUpdates` in
  the adapter; keep `startUpdatingLocation` and
  `allowsBackgroundLocationUpdates` forbidden),
  `typedOnlySurfacesNeverTakeTheLocationState` (keeps its word list: the
  activity receives a `LiveContent`, never `HereFix`, `TravelBand` or
  `HereController`), and new checks: no URL handler starts a trip; every
  presentation has an `isStale` branch. Android
  `HerePrivacyTest.theManifestAsksForCoarseAndFineOnlyNeverBackground`
  (allow exactly one `location` service, WhenBoat flavor only),
  `HereTypedSurfacesTest` (`reminders/` stays typed; the trip lives
  elsewhere), and new tests: the service is never started from receivers,
  workers, the tile, widgets or intents; `START_NOT_STICKY`; the gate's
  conditions; the post/alarm invariant.
- **Privacy docs.** `docs/privacy/inventory.md` (Permissions; Shown outside
  the app: the Live Activity and trip notification rows gain the claim;
  Stored: the values above, kept by the OS up to 4 hours),
  `web/src/pages/privacy.md` (the location section and the Live Activity
  sentence), `docs/privacy/telemetry.md` (no change: nothing is sent),
  travel-time.md (the table above).
- **Store labels.** App Store privacy label unchanged while processing
  stays on the device (Apple's "not collected"); privacy manifests
  unchanged; Play Data safety unchanged while nothing leaves the device
  (UNVERIFIED with a foreground service). Store and site copy that said
  location is used "only while it's open" now adds "and during a trip you
  start with On my way" (whenboat.com, the privacy page and the apps page
  changed 2026-12-08; travel-time.md lists the places).
- **Battery.** Navigation-grade location for at most 90 minutes, usually
  the 10–30 minutes of a trip. Mitigations: the cap; stop on arrival, on a
  last-boat `cannot` and at departure; iOS `stationary` pauses; one
  evaluation per 20 s; updates only on change or renewal. Suggested
  Android values: a fix every 15–30 s on walk, balanced power on drive, no
  minimum distance (all UNVERIFIED). Measure a 20-minute walk and a
  30-minute drive on devices before shipping (probes P1, A1).
- **Demo and screenshots.** Demo mode never calls OS location. A
  debug-only scripted trip (injected fixes, tagged `Demo location`) drives
  screenshots and UI tests, on the demo clock's offset.
- **Docs to update if approved:** travel-time.md, leave-time.md (a "Live
  countdown and trips" section and the glance list), commute-model.md (the
  adjustment floor, unconfident bands, the shared fixture file),
  design/surfaces.md, design/woodstock.md (decision 13), the motion
  draft's §8 row (the Live Activity is no longer static), platforms/apple.md,
  platforms/android.md, privacy/inventory.md, release/checklist.md,
  release/store-worksheet.md, testing.md, apple/AGENTS.md,
  android/AGENTS.md, service/fixtures/README.md, and the whenboat-feature
  platform map (a "Live countdown and trips" row).

## Accessibility

- **VoiceOver, Lock Screen and expanded island:** the route
  (`San Francisco to Alameda Seaplane`); the big row's group, its lead's
  spoken form followed by the system timer's own reading
  (`.accessibilityElement(children: .combine)` on just those two), so the
  duration is always current; an old-boat line's group the same way; then
  one element whose label is `spoken`, which never contains a relative
  duration. Buttons (`On my way`, `Stop`) are their own elements.
- **Compact and minimal:** the label is the lead plus the timer (`Leave
  in`, `You have`, `Departs in`), or `Leave now`, so the glyph's meaning is
  always spoken too.
- **Claims never rely on color or the bar.** The words carry everything;
  the bar, buoy, ring and glyphs are hidden from assistive tech, as the
  wave is today.
- **The alerting update** (WhenBoat `cannot`) is a system alert, read like
  a notification. No other announcements while walking.
- **TalkBack:** the notification's title and text are the display strings;
  whether TalkBack reads the chronometer, and how, is UNVERIFIED (probe
  A5). The text always carries the clock times, so nothing depends on it.
- **Reduce Motion:** the bar is drawn static at the last update's
  fraction; content changes use no transition (`.contentTransition(.identity)`);
  the boarding label appears at once. Android has no motion of its own
  beyond reposts. Prefer Cross-Fade Transitions: 200 ms cross-fades.
- **Larger text:** the drop order under [Lock Screen](#iphone-lock-screen-and-the-banner-on-devices-without-the-island);
  a fixture-driven view test pins that the `cannot` sentence and its
  `Next:` line survive the largest size.
- **Always On:** time text may drop seconds or show dashes at reduced
  luminance (SwiftUICore docs); how `mm:ss` looks is UNVERIFIED (probe P7).

## Fixture plan

`service/fixtures/build.mjs` first, every expectation written by hand
(invariant 1), into a new **`service/fixtures/live/cases.json`** for
Swift, Kotlin and TypeScript (Pinned 1: `trip/cases.json` is
commute-model.md's `chooseTrip`). Each
case pins every field of `LiveContent` for both clocks: the strings with
their spoken forms, `status`, the instants, `follow`, `memory`, `staleAt`,
`nextChangeAt`, `endAt`, `dismissAt`, `progress`, `compact`, `tags`,
`offers`, the complete `fallback`, `alert` and `stopLocation`. The
existing `glance/cases.json` `live` cases keep passing (the caption is the
same string). A further Apple test encodes the largest case's content
state and asserts it's under 4,096 bytes.

**Boards and plans.** B0 is `baseBoard()`: SF → Alameda Seaplane, Mon Dec
7, 2026 (PST), sailings 16:35, 17:20, 18:05, 19:00, 20:10, then Tue 07:10,
08:40; arrival is departure + 25 min. Every fixture board is synthetic, so
every case pins `tags` with `Demo timetable` and its spoken sentence ends
with `Demo timetable.` unless noted. Plan **L**: access 15, margin 5,
walk, adjust 0, boarding lead 10. Under L:

| Boat | leaveBy | lastCall | boardingFrom | beThereBy | P, endAt | arrival | countdown bar |
|---|---|---|---|---|---|---|---|
| 5:20 | 17:00 | 17:04 | 17:10 | 17:15 | 17:20 | 17:45 | 16:10 → 17:10 |
| 6:05 | 17:45 | 17:49 | 17:55 | 18:00 | 18:05 | 18:30 | 16:55 → 17:55 |
| 7:00 | 18:40 | 18:44 | 18:50 | 18:55 | 19:00 | 19:25 | |
| 8:10 (last Mon) | 19:50 | 19:54 | 20:00 | 20:05 | 20:10 | 20:35 | |

New helpers: **B15**, Mon 17:20, 17:35, 17:50, 18:05 (a 15-minute
headway); **BL**, Mon 22:30 and 23:40 (arrives 00:05 Tue), Tue 07:10;
**B24**, BL plus a Monday-service trip at GTFS 24:30 (departs Tue 00:30);
**BD**, Sun Nov 7, 2027 (the PDT → PST change), one sailing at 01:20 PST;
`early1717At(seen)`, `early1717()` with another observation time. Bands are
written `lo–hi rReach @observedAt`, **precise and agreeing** unless noted
(`conf` = confident by agreement only, `unconf` = not confident).
`seen 5:20@t` means `memory.cannotSeen = {5:20, t}`. Trips start at
17:00:00 with follow `{picked 5:20}` unless noted. `fb:` gives the
fallback as `big · [lines[0] | lines[1]]`; every fallback has no arrival,
no claim and a `dock` compact to its `P`.

### A. Countdown (no location)

| id | now · input | expect (h12; h24 swaps times) |
|---|---|---|
| `countdown` | 16:48:00 | `leave`; `Leave in` → 17:00; `Arrives 5:45`; lines `Leave by 5:00 · 5:20 ferry` / `Then 6:05 ferry · leave by 5:45`; `ferry` `5:20 ferry`; compact mark → 17:00; `offers.onMyWay` true; bar 16:10 → 17:10, marks leaveBy 17:00; `staleAt` and `nextChangeAt` 17:00:00.000; `endAt` 17:20; fb: `Departs in` → 17:20 · [`Leave by 5:00 · 5:20 ferry` \| `Then 6:05 ferry`]; spoken `Leave by 5:00 PM for the 5:20 PM ferry. Arrives at 5:45 PM. Then the 6:05 PM ferry, leave by 5:45 PM. Demo timetable.` (h24 `Leave by 17:00 for the 17:20 ferry. Arrives at 17:45. Then the 18:05 ferry, leave by 17:45. Demo timetable.`) |
| `countdown-one-second-before-leave-by` | 16:59:59 | as `countdown` |
| `countdown-at-leave-by` | 17:00:00 | `leaveNow`; headline `Leave now`; `Arrives 5:45`; lines as `countdown`; compact text `Now`; `staleAt` and `nextChangeAt` 17:04:00.000; fb (the switch): `Departs in` → 18:05 · [`Leave by 5:45 · 6:05 ferry` \| `5:20 ferry departs in` → 17:20]; spoken `Leave now for the 5:20 PM ferry. Arrives at 5:45 PM. Then the 6:05 PM ferry, leave by 5:45 PM. Demo timetable.` |
| `countdown-just-before-last-call` | 17:03:59.999 | as `countdown-at-leave-by` |
| `countdown-at-last-call` | 17:04:00.000 | **the switch:** roll `{5:20 → 6:05, lastCall}`; `leave` for 6:05; `Leave in` → 17:45; `Arrives 6:30`; lines `Leave by 5:45 · 6:05 ferry` / `5:20 ferry departs in` → 17:20 (plain `Past your leave time for the 5:20 ferry`); bar 16:55 → 17:55, marks leaveBy 17:45; `staleAt` 17:45:00.000; `nextChangeAt` 17:20:00.000 (the old line goes); `endAt` 18:05; fb: `Departs in` → 18:05 · [`Leave by 5:45 · 6:05 ferry` \| `5:20 ferry departs in` → 17:20]; spoken `Leave by 5:45 PM for the 6:05 PM ferry. Arrives at 6:30 PM. Past your leave time for the 5:20 PM ferry. Demo timetable.` |
| `countdown-next-boat-latched` | 17:05:00 · the follow `countdown-at-last-call` returned | the same content; `follow.rolls` unchanged (no second roll) |
| `countdown-next-boat-old-one-gone` | 17:20:00 · that follow | lines `Leave by 5:45 · 6:05 ferry` / `Then 7:00 ferry · leave by 6:40`; `nextChangeAt` 17:45:00.000 |
| `countdown-boarding-short-walk` | plan 3 + 2 · 17:09:59, then 17:10:00 | `leave` (`Leave in` → 17:15; `lastCall` 17:16); bar 16:10 → 17:10 with **no** leaveBy mark (17:15 is past the end); boarding null, then `Likely boarding` (spoken adds `The 5:20 PM ferry is likely boarding.`); next `Then 6:05 ferry · leave by 6:00`; `nextChangeAt` 17:10:00.000, then 17:15:00.000 |
| `countdown-last-boat` | follow 8:10 · 19:53:59.999, 19:54:00.000, 20:09:59, 20:10:00 | 19:53:59.999 `leaveNow`, next `Last boat of the day`, fb `Departs in` → 20:10 · [`Leave by 7:50 · 8:10 ferry` \| `Last boat of the day`]. 19:54:00 `pastLastCall`: headline `No more boats today`; arrival null; lines `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM` / `8:10 ferry departs in` → 20:10 (plain `Past your leave time for the 8:10 ferry`); compact dock → 20:10; `staleAt` Tue 00:00:00.000; `nextChangeAt` 20:00:00.000; fb `Departs in` → 20:10 · [`Leave by 7:50 · 8:10 ferry` \| `Last boat of the day`]. 20:09:59 the same plus `Likely boarding`. 20:10:00 `ended`: `status` end; headline `No more boats today`; lines `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM` / null; no compact; `dismissAt` 20:35 |
| `countdown-cancelled` | 16:48 · 5:20 cancelled | roll `{5:20 → 6:05, cancelled}`; lines `Leave by 5:45 · 6:05 ferry` / `5:20 ferry cancelled` (spoken `5:20 PM ferry cancelled`); `Arrives 6:30`; `nextChangeAt` 17:20:00.000 |
| `countdown-skips` | 16:48 · 5:20 skips the stop; then boarding none; then alighting none | the same with `5:20 ferry skips this stop`, `5:20 ferry · no boarding here`, `5:20 ferry · no drop-off at Alameda Seaplane` |
| `countdown-cancelled-last-boat` | 19:30 · follow 8:10, cancelled | no roll; headline `No more boats today`; lines `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM` / `8:10 ferry cancelled`; arrival null; compact mark, no timer; `endAt` 20:10; at 20:10 `status` end, `dismissAt` 20:10 |
| `countdown-earlier-estimate` | 16:48 · `early1717()` (17:17, seen 16:45) | `Leave in` → 16:57; caption `Leave by 4:57 · 5:20 ferry`; `P` 17:17, `lastCall` 17:01, `boardingFrom` 17:07, `beThereBy` 17:12, `endAt` 17:20; `Arrives 5:45` (the timetable's); `follow.boats` 5:20 floor 16:57; bar 16:07 → 17:07; `staleAt` 16:57:00.000; `nextChangeAt` 16:55:01.000 (the estimate goes stale) |
| `countdown-earlier-estimate-expires` | 16:55:01 · the follow above; the estimate is stale | **still** `Leave in` → 16:57 and `Leave by 4:57 · 5:20 ferry`; `P` 17:17, `lastCall` 17:01; `nextChangeAt` 16:57:00.000 |
| `countdown-alert-moved-earlier` | 16:58 · B0, no floor; alert `{5:20, fireAt 16:57, 15, 5}` | `leaveNow` (16:57 ≤ 16:58 < 17:01); caption `Leave by 4:57 · 5:20 ferry`; `staleAt` 17:01:00.000 |
| `countdown-alert-other-minutes` | 16:48 · alert `{5:20, fireAt 16:50, 20, 10}` | as `countdown`: an alert with other minutes sets no floor |
| `countdown-estimate-expiry-no-unroll` | 17:01:00, then 17:02:01 · `early1717At(16:52)` | 17:01:00: roll `{5:20 → 6:05, lastCall}` (last call 17:01), old line `5:20 ferry departs in` → 17:17. 17:02:01 with the returned follow and the estimate stale: still the 6:05 (latched); old line → 17:17 (the floor's `P`) until `endAt` 17:20 |
| `countdown-delay` | 16:48 · 5:20 fresh 17:28, seen 16:46 (the `live` case's board) | as `countdown` except arrival null (a fresh later estimate), `endAt` 17:28, `nextChangeAt` 16:56:01.000 |
| `countdown-many-rolls` | B15 · 17:20:00 · follow `{picked 5:20}` | two rolls in one call, `{5:20 → 5:35, lastCall}`, `{5:35 → 5:50, lastCall}`; `leave` for 5:50; `Leave in` → 17:30; `Arrives 6:15`; lines `Leave by 5:30 · 5:50 ferry` / `5:35 ferry departs in` → 17:35 (plain `Past your leave time for the 5:35 ferry`) |
| `countdown-not-synthetic` | 16:48 · B0 with `synthetic: false` | as `countdown` with `tags` [] and no `Demo timetable.` |
| `countdown-other-zone` | 16:48 · device zone America/New_York | `tags` `Demo timetable`, `Times in Pacific Time`; spoken ends `Demo timetable. Times in Pacific Time.` |
| `countdown-dst-fallback-day` | BD · 01:10 PDT (08:10Z) · follow 1:20 | `leaveBy` 09:00Z; `Leave in` → 09:00Z (50:00, not −10:00); caption `Leave by 1:00 · 1:20 ferry`; `Arrives 1:45`; spoken `Leave by 1:00 AM for the 1:20 AM ferry. Arrives at 1:45 AM. …` |
| `countdown-tomorrow-morning` | Mon 23:30 · follow Tue 7:10 (an armed alert's boat) | `leave`; `Leave in` → Tue 06:50; caption `Tomorrow 7:10 AM ferry · leave by 6:50 AM`; arrival null until midnight; next `Then 8:40 AM ferry · leave by 8:20 AM`; `staleAt` and `nextChangeAt` Tue 00:00:00.000; fb `Departs in` → 07:10 · [`Leave by 6:50 · 7:10 ferry` \| `Then 8:40 ferry`] |
| `follow-rekeyed` | 16:48 · the 5:20 under a new trip id, same date and time | as `countdown`; `follow.sailingId` and `follow.boats` carry the new id |
| `follow-unverified-board` | 16:48 · Mon `notCovered` | `status` keep, content null |
| `follow-no-board` | 16:48 · no board | `status` keep |
| `follow-gone` | 16:48 · Mon verified, no 5:20 | `status` end; headline `5:20 ferry`; lines `That sailing is no longer in the timetable` / null; `dismissAt` 16:58 |
| `follow-gone-after-departure` | 17:25 · Mon verified, no 5:20; saved departure 17:20 | `status` end, no content, immediately |
| `last-boat-crosses-midnight` | BL · follow 23:40 · 23:30:00, then 23:40:00 | 23:30 `pastLastCall` with `Likely boarding`; lines `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM` / `11:40 ferry departs in` → 23:40; `staleAt` Tue 00:00:00.000. 23:40 `ended`, `dismissAt` Tue 00:00:00.000 (not 00:05) |
| `service-date-24xx` | B24 · follow 23:40 · 23:30 | the 00:30 departs on Tuesday's date, so the 23:40 is the last boat: `pastLastCall`; lines `Next: tomorrow 12:30 AM ferry · leave by 12:10 AM` / `11:40 ferry departs in` → 23:40; `staleAt` Tue 00:00:00.000 |
| `ended-after-dismiss` | 17:50:00 · a trip on the 5:20 (relaunch) | `ended`; `dismissAt` 17:45 ≤ now: `status` end, ended at once |

### B. Trips (WhenBoat)

| id | now · input | expect |
|---|---|---|
| `trip-no-location` | 17:01:00 · location off | `onTheWay`, claim none; `You have` → 17:15; `Arrives 5:45`; lines `Be there by 5:15 · 5:20 ferry` / `If you miss it: 6:05 ferry · arrives 6:30`; compact buoy → 17:15; bar 17:00 → 17:20, marks beThereBy 17:15; `staleAt` 17:15:00.000; `nextChangeAt` 17:10:00.000; `stopLocation` true; fb `Departs in` → 17:20 · [`Be there by 5:15 · 5:20 ferry` \| `Then 6:05 ferry`]; spoken `Be there by 5:15 PM for the 5:20 PM ferry. Arrives at 5:45 PM. If you miss it, the 6:05 PM ferry arrives at 6:30 PM. Demo timetable.` |
| `trip-after-be-there-by` | 17:15:00 · as above | `Departs in` → 17:20; compact dock → 17:20; `Likely boarding`; `staleAt` and `nextChangeAt` 17:20:00.000 |
| `trip-started-early` | 16:56:00 · trip from 16:55, no location | `onTheWay`; `You have` → 17:15; bar 16:55 → 17:20, mark 17:15; `Arrives 5:45` (the 5:00 horn still sounds: reminders don't see trips) |
| `trip-started-after-be-there-by` | 17:16:00 · trip from 17:16 | `Departs in` → 17:20; bar 17:16 → 17:20, **no** mark (17:15 is before the start); arrival null (17:16 is past last call) |
| `trip-started-after-last-call` | 17:08:00 · follow `{picked 5:20, sailingId 6:05, rolls [{5:20 → 6:05, lastCall}]}`, trip from now, no location | the roll is undone: follows 5:20; `You have` → 17:15; arrival null; lines `If you miss it: 6:05 ferry · arrives 6:30` / `Be there by 5:15 · 5:20 ferry` |
| `trip-started-after-last-call-located` | as above · 2–6 r2 @17:08:00 | `onTrack` (17:14 ≤ 17:15); `Arrives 5:45`; lines `On track for the 5:20 ferry` / `Be there by 5:15` |
| `trip-pending-band` | 17:01:00 · `here.status` pending | claim none; as `trip-no-location`, `stopLocation` false |
| `trip-on-track` | 17:03:00 · 6–11 r4 @17:03:00 | `onTrack` (hiA 11, 17:14 ≤ 17:15); `Arrives 5:45`; lines `On track for the 5:20 ferry` / `Be there by 5:15`; `short` `On track`; `staleAt` and `nextChangeAt` 17:05:00.001; fb `You have` → 17:15 · [`Be there by 5:15 · 5:20 ferry` \| `Then 6:05 ferry`]; spoken `On track for the 5:20 PM ferry. Arrives at 5:45 PM. Be there by 5:15 PM. Demo timetable.` |
| `trip-on-track-boundary` | 17:03:00 · 6–12 r4 @17:03:00 | `onTrack` (17:15:00 ≤ 17:15) |
| `trip-just-behind` | 17:03:01 · 6–12 r4 @17:03:01 | `close`; lines `Might make the 5:20 ferry` / `If you miss it: 6:05 ferry · arrives 6:30`; `Arrives 5:45`; `short` `Might make it` |
| `trip-unconfident` | as `trip-on-track`, `unconf` | claim **none**; the timetable content of `trip-no-location` at 17:03; `stopLocation` false |
| `trip-confident-then-unconfident` | 17:03:30 · 6–11 r4 @17:03:30 `unconf` (after the `trip-on-track` band) | claim none: the newest usable band decides |
| `trip-band-still-usable` | 17:05:00.000 · 6–11 r4 @17:03:00 | `onTrack` |
| `trip-stale` | 17:05:00.001 · same band | claim none; as `trip-no-location` at that time, `stopLocation` false |
| `trip-moving` | 17:03:00 · off(`moving`) | claim none |
| `trip-cannot-single-fix` | 17:14:30 · 11–21 r6 @17:14:00.001, no `cannotSeen` | `close`, no roll; `memory.cannotSeen` `{5:20, 17:14:00.001}`; arrival null (a pending "can't"); lines `Might make the 5:20 ferry` / `If you miss it: 6:05 ferry · arrives 6:30`; `staleAt` and `nextChangeAt` 17:15:00.000 |
| `trip-cannot-next-boat` | 17:14:30 · 11–21 r6 @17:14:00.001 · seen 5:20@17:13:30.000 | roll `{5:20 → 6:05, cannot}`; 6:05 is `onTrack` (17:35:00.001 ≤ 18:00); claim `cannot`; `You have` → 18:00; `Arrives 6:30`; lines **`Can't walk to the 5:20 ferry in time`** / **`Next: 6:05 ferry · arrives 6:30`**; `ferry` `6:05 ferry`; `short` `Can't walk to the 5:20`; alert `Can't walk to the 5:20 PM` / `Next: 6:05 PM ferry · arrives 6:30 PM`; `follow.alerted` true; `staleAt` and `nextChangeAt` 17:16:00.002; bar 17:00 → 18:05, mark 18:00; fb `You have` → 18:00 · [`Be there by 6:00 · 6:05 ferry` \| `5:20 ferry departs in` → 17:20]; spoken `Can't walk to the 5:20 PM ferry in time. Next: the 6:05 PM ferry, arrives at 6:30 PM. Demo timetable.` |
| `trip-cannot-again` | the same call with the returned `follow` and `memory` | identical, `alert` null |
| `trip-cannot-boundary` | 17:14:30 · 11–21 r6 @17:14:00.000 · seen 5:20@17:13:30 | `close` (17:20:00 is not after 17:20, strict); `cannotSeen` cleared |
| `trip-cannot-unconfident` | as `trip-cannot-next-boat`, `unconf` | claim none; no roll |
| `trip-cannot-imprecise` | as `trip-cannot-next-boat`, `conf` (agrees, not precise) | `close`; no roll; no `cannotSeen` |
| `trip-cannot-then-recovers` | 17:15:30 · the follow after the roll · 3–8 r2 @17:15:20 | not `cannotRaw` for the 5:20 (17:17:20) and before its `P`: the roll is undone silently; follows 5:20; `close`; `Departs in` → 17:20; `Arrives 5:45`; `alert` null |
| `trip-cannot-band-expired` | 17:16:00.002 · the follow after the roll, no band | the roll stays; claim none; `You have` → 18:00; `Arrives 6:30`; lines `Be there by 6:00 · 6:05 ferry` / `5:20 ferry departs in` → 17:20 (plain `Be there by 5:15 · 5:20 ferry`); `nextChangeAt` 17:20:00.000 |
| `trip-third-boat` | B15 · 17:14:30 · 20–30 r22 @17:14:00 · seen 5:20@17:13:30; then 17:14:50 · 20–30 r22 @17:14:25 | first: roll `{5:20 → 5:35, cannot}` with the alert; the 5:35 is `cannotRaw` but unconfirmed, so `close`, `cannotSeen` `{5:35, 17:14:00}`; lines `Can't walk to the 5:20 ferry in time` / `Might make the 5:35 ferry`; arrival null. Then: roll `{5:35 → 5:50, cannot}`, **no** alert; 5:50 `onTrack` (17:44:25 ≤ 17:45); lines `Can't walk to the 5:35 ferry in time` / `Next: 5:50 ferry · arrives 6:15` |
| `trip-rolled-boat-cancelled` | 17:30 · after `trip-cannot-next-boat`, band expired, 6:05 cancelled | roll `{6:05 → 7:00, cancelled}`; lines `Be there by 6:55 · 7:00 ferry` / `6:05 ferry cancelled` |
| `trip-drive-close` | plan L drive · 17:01:00 · drive 11–21 r9 `conf` @17:00:30 | `close`; `staleAt` 17:02:00.001 (drive `maxAge` 90 s) |
| `trip-drive-cannot` | 17:01:00 · drive 25–40 r22 @17:00:30 · seen 5:20@17:00:00 | roll; lines `Can't drive to the 5:20 ferry in time` / `Next: 6:05 ferry · arrives 6:30`; `short` `Can't drive to the 5:20` |
| `trip-drive-at-drop-off` | 17:08:00 · drive 2–7 r0 @17:08:00 | never `arrived` on drive: `onTrack` (17:15 ≤ 17:15); `stopLocation` false |
| `trip-arrived` | 17:12:00 · 0–3 r0 @17:12:00 | `atTerminal`; claim `arrived`; `Departs in` → 17:20; `Arrives 5:45`; lines `You're at the terminal` / `If you miss it: 6:05 ferry · arrives 6:30`; `Likely boarding`; `follow.trip.stopped` arrived; `stopLocation` true; `staleAt` 17:14:00.001; fb `Departs in` → 17:20 · [`5:20 ferry` \| `Then 6:05 ferry`]; spoken `You're at the terminal for the 5:20 PM ferry. Arrives at 5:45 PM. If you miss it, the 6:05 PM ferry arrives at 6:30 PM. The 5:20 PM ferry is likely boarding. Demo timetable.` |
| `trip-arrived-imprecise-agrees` | 17:12:00 · 0–3 r0 `conf` (accuracy 150 m) | not `arrived`: `onTrack`; `stopLocation` false |
| `trip-arrived-precise-only` | 17:12:00 · 0–3 r0, precise, doesn't agree | not `arrived`: `onTrack` |
| `trip-not-quite-arrived` | 17:11:00 · 1–4 r0 @17:11:00 | `onTrack` (lo 1) |
| `trip-arrived-then-stale` | 17:14:00.001 · arrived, no band | `atTerminal`, claim none; lines `5:20 ferry` / `If you miss it: 6:05 ferry · arrives 6:30`; `Arrives 5:45`; `staleAt` 17:20:00.000 |
| `trip-departed` | 17:20:00 · arrived | `ended`; headline `5:20 ferry`; `Arrives 5:45`; lines `Then 6:05 ferry · arrives 6:30` / null; no compact; `dismissAt` 17:45 |
| `trip-departed-unknown` | 17:20:00 · trip without location | the same |
| `trip-departed-not-reachable` | 17:20:00 · the `trip-started-after-last-call` trip | the same, arrival null |
| `trip-last-boat-cannot` | follow 8:10, trip from 19:50 · 19:58:30 · 13–20 r18 @19:58:00 · seen 8:10@19:57:30 | claim `cannot`, no roll; `Departs in` → 20:10; arrival null; lines `Can't walk to the 8:10 ferry in time` / `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM`; alert `Can't walk to the 8:10 PM` / `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM`; `trip.stopped` lastBoat; `stopLocation` true; `staleAt` 20:00:00.001; `nextChangeAt` 20:00:00.000; fb `Departs in` → 20:10 · [`Be there by 8:05 · 8:10 ferry` \| `Last boat of the day`] |
| `trip-last-boat-cannot-expired` | 20:00:00.001 · that follow, no band | claim none; `Departs in` → 20:10; arrival **null**; lines `Be there by 8:05 · 8:10 ferry` / `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM`; `Likely boarding`; `staleAt` Tue 00:00:00.000 |
| `trip-last-boat-slack` | as `trip-last-boat-cannot`, r17 | `close` (20:15:00 is not after 20:10 + 5 min); lines `Might make the 8:10 ferry` / `Last boat of the day` |
| `trip-adjust-faster` | 17:03:00 · 8–14 r5 @17:03:00 · adjust 0, then −3 | `close`, then `onTrack` (hiA 11, 17:14) |
| `trip-adjust-floor` | as above · adjust −10 | `onTrack`; hiA 11 (`lo + agePad`, not 4) |
| `trip-adjust-slower` | 17:03:00 · 6–11 r4 @17:03:00 · adjust +2 | `close` (hiA 13, 17:16) |
| `trip-adjust-clamped` | 17:03:00 · 8–30 r5 @17:03:00 · adjust −20 | clamped to −15: hiA 15, 17:18: `close` (−20 would have given 11, `onTrack`) |
| `trip-adjust-never-reach` | as `trip-cannot-next-boat` · adjust −10 | still `cannot` (reach unadjusted) and the same roll |
| `trip-cap` | 18:29:59, then 18:30:00 · follow 7:00 after two `cannot` rolls, trip from 17:00, no band | `You have` → 18:55; `stopLocation` false, then true and `trip.stopped` cap (90 minutes, inclusive) |
| `trip-delayed` | 17:21:00 · 5:20 fresh 17:28, seen 17:15 · trip without location | `departing` (`P` 17:20, `endAt` 17:28); headline `Departing now`; arrival null; `Likely boarding`; compact dock, no timer; `nextChangeAt` 17:25:01.000 (the estimate goes stale, `endAt` falls to 17:20, and it ends) |
| `trip-demo-location` | as `trip-on-track` · `here.demo.location` | `tags` `Demo timetable`, `Demo location` |
| `trip-demo-table` | as `trip-on-track` · `here.demo.table` | `tags` `Demo timetable`, `Demo travel times`; both flags: all three in that order |

### C. Woodstock (countdown only, decision 13a)

Board W: Alameda Bohol Circle → Jack London Water Shuttle, Tue Dec 8,
sailings 17:26, 17:48, 18:10 (the last), Wed 07:00, route `77075` (B = 4,
pending the motion draft's question 4), arrival departure + 7 min (a new
`shuttleBoard` variant: today's helper uses route `FX` and + 25). Board W2:
Tue 8:26, 8:48, 10:26, 11:34. Plan: dock 8 + 2, walk, variant
`woodstock`. The 5:26: `leaveBy` 17:16, `lastCall` 17:17, `boardingFrom`
17:22, arrival 17:33, bar 16:22 → 17:22.

| id | now · input | expect |
|---|---|---|
| `woodstock-countdown` | 17:10:00 | `Leave in` → 17:16; `Arrives 5:33`; lines `Leave by 5:16 · 5:26 ferry` / `Then 5:48 ferry · leave by 5:38`; marks leaveBy 17:16, next 16:48; `offers.onMyWay` false; spoken `Leave by 5:16 PM for the 5:26 PM ferry. Arrives at 5:33 PM. Then the 5:48 PM ferry, leave by 5:38 PM. Demo timetable.` |
| `woodstock-shuttle-noun` | as above · noun `shuttle` | `Leave by 5:16 · 5:26 shuttle`; `Then 5:48 shuttle · leave by 5:38`; spoken `… for the 5:26 PM shuttle …` |
| `woodstock-leave-now` | 17:16:30 | `leaveNow`; `Leave now`; lines as above; fb `Departs in` → 17:48 · [`Leave by 5:38 · 5:48 ferry` \| `Then 6:10 ferry`] (no old-boat line) |
| `woodstock-next-shuttle` | 17:17:00 | roll `{5:26 → 5:48, lastCall}`; no old-boat line, no note; `Leave in` → 17:38; `Arrives 5:55`; lines `Leave by 5:38 · 5:48 ferry` / `Then 6:10 ferry · leave by 6:00`; bar 16:44 → 17:44, marks leaveBy 17:38, next 16:55 |
| `woodstock-break` | W2 · 8:30:00 · follow 8:48 | lines `Leave by 8:38 · 8:48 ferry` / `Then 10:26 ferry · leave by 10:16`; `Arrives 8:55`; **no** next mark (the gap is 98 min ≥ W); at 8:39:00 the roll to 10:26: `Leave in` → 10:16 (1:37:00) |
| `woodstock-last-shuttle` | follow 6:10 · 18:00:30, then 18:01:00 | `leaveNow`, next `Last boat of the day`; then `pastLastCall`: `No more boats today`; lines `Next: tomorrow 7:00 AM ferry · leave by 6:50 AM` / null (no old-boat line) |

**README.** `service/fixtures/README.md` gains a `live/cases.json` row and
must-know lines for `countdown-at-last-call` (the switch, exclusive, a
minute before), `countdown-earlier-estimate-expires` (never later),
`trip-cannot-single-fix` (two precise fixes) and `trip-stale` (claims
expire with their fix).

### Pinned (fixtures, 2026-12-07)

The fixtures are built in `service/fixtures/live-content.mjs` (`countdown`
33 cases, `follow` 9, `trip` 54, `woodstock` 8). Every **(recommended)**
option under [Open owner decisions](#open-owner-decisions) is built, with
decisions 2 and 3 as settled (`You have`, then `Departs in`; `On track for`
/ `Might make` / `Can't walk to … in time`). Where this page contradicted
itself, or the built commute model (commute-model.md, `pace/` and
`trip/cases.json`), the fixtures take the reading that never claims more
than the evidence supports. Each is below; the tables above are kept as
written, and where a case differs from them the case wins.

1. **File name.** `live/cases.json`. `trip/cases.json` is already
   commute-model.md's `chooseTrip`; the on-the-way content lives here.
2. **The pace, not the adjustment.** The built commute model replaced the
   per-terminal adjustment (`A`, −15…+30) with the pace. `settings.adjustMinutes`
   becomes `settings.pace` (a step id of `pace/cases.json` `paces`), and
   `hiA = pacedMinutes(band, pace) = max(band.floorMinutes, ⌈hi × percent /
   100⌉)`. The band carries `floorMinutes` (at least `lo + agePad`, so owner
   decision 20's floor holds) and `reach` is never paced. The `trip-adjust-*`
   rows are `trip-pace-usual`, `-quick`, `-floor`, `-unhurried` and
   `-never-reach`; `trip-adjust-clamped` has no counterpart (the pace has no
   range to clamp).
3. **No spare figure on this surface, and `Next:` after a move.** The claim
   line is `On track for the 5:20 ferry` over `Be there by 5:15`, not
   commute-model.md's `On track · 5 min to spare`: a Lock Screen claim stays
   up for a fix's whole `maxAge` while the OS timer runs, so a printed spare
   would overstate as time passes. After a `cannot` move the second line
   stays `Next: 6:05 ferry · arrives 6:30` (the alert body's words), not
   commute-model.md's `6:05 ferry instead · arrives 6:30` (its open
   question 10). Each is one string to change if the owner picks otherwise.
4. **Buffer 0** (a rider's choice; commute-model.md's default was 0 and
   is 5 since 2026-12-07, Woodstock 2) makes be-there-by the
   departure. The trip caption is then commute-model.md's `For the 5:20
   ferry`; under a claim `lines[1]` is null (`Be there by 5:20` would only
   repeat the departure); the buoy sits at the pier, so it is dropped from
   the bar. `lastCall` is `leaveBy`, so there's no `Leave now` phase
   (`countdown-buffer-0-*`, `trip-buffer-0*`).
5. **Woodstock's boarding lead is null**, as `track/cases.json` pins for
   `77075` until the motion draft's question is answered (this page proposed
   4). So `boardingFrom` is null, Woodstock never says `Likely boarding`,
   and its countdown bar ends at `P` instead of `boardingFrom`.
6. **`Likely boarding`** shows while `boardingFrom ≤ now < P` (not `endAt`),
   and never while a fresh later estimate is reported for the followed boat
   (the track's own `boarding` phase). `trip-delayed` shows `Departing now`
   with no boarding label.
7. **The spoken sentence** puts the arrival right after the first part that
   names the followed boat (the headline when it does, else `lines[0]`, else
   `lines[1]`), and leaves it out when `lines[1]` already gives it. That is
   every example on this page, and it decides ended content: `The 5:20 PM
   ferry. Arrives at 5:45 PM. Then the 6:05 PM ferry arrives at 6:30 PM.`
8. **Fallback fields.** A fallback's `staleAt`, `nextChangeAt` and
   `dismissAt` are null; its `layer` and `phase` are the post's; its
   `offers` are the post's; `compact.timer.start` is the post instant; its
   `progress` is the bar of the boat it names. Its compact counts to that
   boat's `P` with the dock even when its big row says `You have`, and has
   no timer once that `P` has passed.
9. **Ended content** (`status` end with content) has no `progress`,
   `compact` or `fallback`; `staleAt` is `dismissAt`; `nextChangeAt` is
   null. `status` end with **null** content means end at once (gone after
   departure, a late relaunch).
10. **The compact counts to the big row's target** when the big row has
    one: after a last-boat `cannot` it is the dock to `P`, not the buoy to
    be-there-by.
11. **A cancelled followed boat with no next** takes `pastLastCall`'s words
    at once: `No more boats today`, the next-day line and the note, with a
    bare `mark` compact, no bar, no boarding and no On my way. Its fallback
    names no day and never counts to it: `8:10 ferry cancelled` over `Last
    boat of the day`.
12. **The switch fallback whenever `staleAt` is last call.** A post whose
    `staleAt` is its boat's `lastCall` has the switch as its fallback: in
    `leaveNow`, and in `leave` when the margin is under a minute (leave-by is
    last call). Otherwise iOS would keep counting to a boat the rider's own
    minutes no longer reach.
13. **Re-keying** replaces the old id everywhere in `follow`, `picked`
    included.
14. **`follow.boats`** holds the followed boat, both boats of every roll,
    and every boat whose leave-by the post (content or fallback) shows; its
    `floor` is the earliest leave-by shown for it, else null. A trip shows no
    leave-by, so it records none.
15. **On a trip** every `lastCall` roll whose from-boat's `P` is after
    `trip.startedAt` is undone, and no `lastCall` roll happens. The `cannot`
    sentence shows while the current usable band still says can't for the
    latest `cannot` roll's from-boat, so the function needs no memory of
    which band made the move.
16. **A fresh later estimate** that holds `endAt` past `P` also bounds
    `staleAt` at its freshness expiry (`trip-delayed`: 17:25:01, when
    `Departing now` would stop being true).
17. **After a last-boat `cannot`** (`trip.stopped = lastBoat`) the big row
    stays `Departs in` when the band expires, and the be-there-by rule for
    `staleAt` applies only while the big row is `You have`.
18. **`nextChangeAt`** lists only instants at which a field changes: an
    unconfident band's expiry isn't one; every fresh estimate's expiry on the
    board is, as in `nextTextChange`.
19. **`memory`** is cleared by a confirmed `cannot`, and set again for the
    new boat when the same band is a first can't there (`trip-third-boat`).
20. **Gone** content has phase `ended`, instants from the saved departure
    and `arrivalAt` null.
21. **A boat on a later date** has `ferry` in the caption's day form
    (`Tomorrow 7:10 AM ferry`) until midnight, like the caption.
22. **`offers.onMyWay`** is false when the followed boat isn't usable.
23. **The clock** isn't a fixture input: every case pins `h12` and `h24`.
    Marks are listed by time.

**Left out of the fixtures:** commute-model.md's fixture G minute forms
(`You have 14 min`, `You have under a minute`, the spare figures): they are
the in-app panel's text, not fields of `LiveContent`. Also left out: the
Apple 4 KB content-state test (a platform test), Woodstock trips and
`woodstock-other-end` (decision 13b, Later), and everything with no engine
output (the gate, renewal, the 20-second evaluation, exact alarms,
`ProgressStyle` mapping). `travelBand` doesn't emit `precise`, `agrees` or
`floorMinutes` yet, so they are inputs here. `glance/cases.json` is
unchanged.

## Build order

1. **Owner decisions** 1–5, 8, 10, 12, 13a, 20 and 21 below; the motion
   draft's boarding lead (or its constant moved here); commute-model.md's
   adjustment and the shared fixture file name, or `A = 0`.
2. **Fixtures:** the `live` section of `build.mjs` by hand,
   `live/cases.json`, the README; `make fixtures`.
3. **Engines**, all passing `live` and the existing `glance` cases:
   TypeScript `live.ts` first (the reference), then Kotlin `Live.kt`, then
   Swift `Live.swift`. `travelBand` exposes `precise` and `agrees`.
   `CatchGlance` and `liveCountdownText` become thin wrappers or go.
4. **Apple, layer 1:** `ContentState` from `LiveContent` (with the 4 KB
   test), the views (Lock Screen, island with the glyphs and ring,
   `.small`, the bar, the `isStale` branch everywhere),
   `relevanceScore` passed on every update (today `update` resets it to 0),
   `isDynamicIslandLimitedInWidth`, background refresh at `nextChangeAt`
   and `endAt`, the leave alert's `On my way` category, the demo offset on
   every instant. Probes P12, P15.
5. **Apple, layer 2:** the location session in `CoreLocationProvider`,
   `UIBackgroundModes` (WhenBoat), the trip controller and the gate in the
   app model (not in `HereController`), the `HereChecksTests` changes,
   purpose strings, the scripted demo trip. Then device probes P1–P3, P9,
   P13, P14.
6. **Android, layer 1:** `LiveUpdate.kt` from `liveContent`, exact alarms
   with the fallback rule and its unit test, the `ProgressStyle` mapping,
   the glyph icons (`make assets`), the alert action.
7. **Android, layer 2:** the trip package, the service
   (`START_NOT_STICKY`, `DETACH`, the gate, the block receivers, the
   alarm at `P`), the manifest, the test changes. Then probes A1–A6.
8. **Woodstock 13a** on both.
9. **Docs, privacy, store** in the same change as steps 5 and 7.

## Built: one rule on both platforms

Review of the built apps, 2026-12-07. Where iOS and Android did something
different, both now do the same, built on the reading that never claims
more than the evidence supports. Each is pinned by a test on each platform
(WhenBoatKit `LiveActivityRunTests`, `HereChecksTests`; Android
`LiveTripTest`, `LiveTripModeTest`, `LiveNotificationTest`).

- **A stopped trip keeps its band.** When the engine stops location
  (`arrived`, a last-boat `cannot`), the source stops but the last band and
  the memory stay with the trip (`LiveTripSession` on iOS, `Running` on
  Android), so a data refresh or opening the app keeps saying `Can't walk
  to the 8:10 ferry in time` (or `You're at the terminal`) until that band
  expires, never `Be there by 8:05` for a boat it just said can't be made.
- **A gate stop un-locates the trip.** When the gate stops location (the
  switch, the precise grant, Live Activities, departure, the cap), the trip
  is posted with `trip.located = false` and no band, so its claims go at
  once and a later launch never resumes location without a tap.
- **The floor is the followed boat's alert.** After a next-boat switch the
  new boat's own armed alert sets its floor (`LiveActivityRun.alert(_:sailingId:)`).
- **Which way a trip reads location for**, from the settings at the tap,
  for every entry point (the sheet, the countdown's and the horn's On my
  way): `walk`, `bike` (specced 2026-12-07) and `drive` as set; `other` or
  a terminal with its own time, a trip without location. A drive rider's
  trip from a notification is never a walk (a false "can't" is the costly
  error). Until 1.1, `auto` (`Walk or drive`) took the mode the main screen
  chose for that pair (owner decision 23); with `Walk or drive` removed
  (owner decision 2026-12-08) every setting names its own mode, a stored
  `auto` reads as the walk, and the main screen's chosen mode is no longer
  passed in (iOS `LiveTripMode.mode(gettingThere:ownTime:)`, Android
  `liveTripMode(gettingThere, ownTime)`).
- **The mode stays the tap's.** iOS keeps it with the activity
  (`LiveActivityState.tripMode`: a mode, never a location), and a launch
  (a Core Location relaunch included) resumes location only with it,
  never with the settings at relaunch; a located trip whose mode wasn't
  kept (an older build) is posted un-located instead of guessed
  (`LiveTripSession.resume`). Android never restores a located trip after
  its process ends, so its mode never changes either.
- **A drive trip's parking** is the table's park-and-walk, as the main
  screen plans in the commute model (it has no parking setting): a
  migrated rider's stored browse-era `Parking and walk to the gate` is
  never read, so a trip's band is never shorter than the main screen's;
  the **pace** is the rider's current one at every evaluation.
- **The minutes a trip plans with** are the ones the rider tapped with:
  the sheet's stepper, or the alert's own. The engine's offer is checked
  with those minutes before anything changes, so a refusal leaves the
  running countdown as it was (iOS `LiveActivityRun.onMyWayStart`; Android
  `offersOnMyWay` before any write). How a countdown with other minutes
  takes them differs (below).
- **Notifications or Live Activities off.** iOS offers On my way only
  with Live Activities on. Android's sheet offers `Show on Lock Screen`
  and `On my way` before the notification ask (the tap asks, and the
  action runs only when allowed), and neither once the ask was answered
  with Don't allow, or below API 33 with notifications blocked, where
  there is no ask (`liveCanPost`): a tap never silently does nothing. Any
  other entry point (the countdown's or the alert's action) changes
  nothing without notifications: the countdown stays and no trip starts.
- **No location before this device's setup ask.** In the commute model a
  trip (and the main screen) reads location only once the device file's
  `askedAt` is set, on both: a restore brings `useLocation` back without
  the device file, and nothing runs behind `Where are you leaving from?`.
- **On my way only when offered.** Every entry point evaluates the engine
  first and refuses (the plain countdown stays) when `offers.onMyWay` is
  false: a boat that won't sail (Pinned 22) or beyond the 90-minute horizon.
- **During a trip the sheet offers only `Stop`** (no On my way, Show or
  Remove). `Show on Lock Screen` is offered only while the alert can still
  be armed (before leave-by), on both.
- **Removing a leave alert** ends that boat's countdown, whichever started
  it (iOS shares one activity per boat), and never a trip. After a
  next-boat switch "that boat" is also the one the countdown follows now
  (`LiveActivityRun.endsWithAlert`; Android `reminderRemoved`). Owner
  decision 22.
- **An ended or removed countdown** blocks only its own boat's alert from
  starting it again, never a different alert's (Android; iOS keys
  activities by boat already).
- **Android, the stale switch:** a kept post switches to its fallback at its
  `staleAt` ([Keeping it current](#keeping-it-current-without-push)); looks
  at `staleAt` wake the device.
- **Android, the words:** under a headline both lines show (`Last boat of
  the day`, `8:10 ferry cancelled`), except a timed line the header
  already counts; no chronometer without words to lead it.
- **iOS, the words:** the expanded Dynamic Island draws the tags (`Demo
  timetable`, `Times in Pacific Time`) too; a tag never truncates (the
  route does first, and two or more tags get their own line); minimal
  shows `DEMO`, and VoiceOver hears the tags with the compact timer.
- **iOS, larger text:** the Lock Screen and the expanded island scale with
  Dynamic Type (capped at xxLarge); at xLarge the bar goes, at xxLarge
  `lines[1]` too unless it's the `Next:` line after a `cannot`. The fit in
  160 pt at each size is UNVERIFIED on a device (probe P11).
- **iOS, Reduce Motion:** the still bar is drawn at the instant of the last
  update (`LiveActivityState.postedAt`), so `Leave now` never shows an
  empty bar.
- **iOS, the buttons:** a 44 pt tap area around the same capsule (whether
  the Lock Screen honors the larger area is UNVERIFIED on a device). With
  tags on the route row the button moves under `lines[1]`, and its row is
  drawn even when there is no `lines[1]` (a trip on track with no buffer),
  so `Stop` never disappears. The words there are one VoiceOver element on
  the line that carries them, and the button is its own, so VoiceOver
  reaches it (whether it does on a device's Lock Screen is UNVERIFIED).

**Platform differences kept on purpose** (the platforms can't do the same):

| | iOS | Android |
|---|---|---|
| When a countdown starts | at arming, for a boat within 8 hours (the OS limit) | 3 hours before leave-by |
| How many at once | one per boat (two alerts, two activities) | one countdown, the soonest alert's; `Show on Lock Screen` on another boat replaces it |
| `On my way` on the Lock Screen | opens the reminder sheet (a URL never starts location) | starts the trip at once (an explicit, immutable intent to the visible app) |
| `Stop` on the Lock Screen | on a trip with location | on every trip |
| The bar's boat | the fill moves by itself | moves only when the notification is reposted (at most once a minute on a trip, at `nextChangeAt` otherwise) |
| `Leave now` text | in its slots | the two lines may wrap under the headline; whether the expanded template keeps the bar then is UNVERIFIED on a device |
| On my way with other minutes than the running countdown | a new activity with the tapped minutes replaces it (ActivityKit's attributes can't change), only after the engine offers On my way with them; its follow starts afresh | the running countdown takes the sheet's minutes and keeps its follow |
| The arrival after a `cannot` move | the island's trailing corner and the Lock Screen's column switch to the next boat's `Arrives 6:30` ([Moving to the next boat](#moving-to-the-next-boat-and-back)), with `Next: 6:05 ferry · arrives 6:30` under the claim | no column: the notification's one text line leaves the arrival out when `lines[1]` already says it (`LiveNotification.parts`), as the spoken sentence does on both. Owner question: whether the iOS column should go blank instead |

## Later

Not in v1 (the owner: "keep this simple for this initial release"):

- **Learned personal travel times** (the rider's own typical time to the
  terminal): needs background processing and history, which "really makes
  the app way more complicated".
- **Paid traffic data** (traffic, school zones) for drive estimates.
- **Motion, pedometer or Health sensors** ([Why GPS only](#why-gps-only)).
- **Starting a trip automatically** when the rider starts moving: needs
  Always or background location, or motion activity.
- **Starting a trip from a widget, control, Siri or the Lock Screen
  without opening WhenBoat** (a location session needs the foreground;
  probe P3).
- **Woodstock trips with location** (decision 13b).
- **Trips on iPad**, the Mac, the web board; CarPlay-specific layouts.
- **A "you" marker** on the trip bar, in a shape that can't be mistaken
  for a boat (owner decision 4).
- **Green and red marks** on the bar (new tokens, contrast in three
  palettes).
- **Arrival times from realtime**, and live boat position (no data; 511 is
  off).
- **Push updates:** never while there's no server state about riders.

## Open owner decisions

1. **Approve trips with location** under "owner decision 2026-12-06",
   WhenBoat only, active trip only, including background location
   (recommended). **Built** on iPhone and Android, with the privacy docs
   updated to match (`docs/privacy/inventory.md`, `web/src/pages/privacy.md`,
   travel-time.md); none of it may ship without this yes and decision 24.
2. **On-the-way wording and its timer.** `Be there in 12:00` (revision 3)
   reads like a navigation ETA ("you'll be there in 12 minutes"), the
   opposite of the owner's "you have this many minutes to get there", so
   it's dropped. Each option below can only read as a deadline:
   - **`You have 12:00`** to be-there-by, then `Departs in` (recommended:
     the owner's words, and commute-model.md's main-screen `You have 14
     min`). Captions `Be there by 5:15 · 5:20 ferry` / `Be there by 5:15`.
   - `Get there within 12:00`, or `12:00 to get there` (the timer first).
   - **Option A:** `Departs in` the whole way, with `Be there by 5:15` as
     the caption and the buoy on the bar. It never freezes or jumps before
     departure, but it isn't "time to get there".
   - Absolute `Be there by 5:15`, no timer.

   The platform limit behind this: one `staleDate` gives one system
   switch, so a trip timer to be-there-by either switches to `Departs in`
   at be-there-by (no fix pending) or, when a fix's expiry comes first,
   keeps counting to be-there-by and stops at `0:00` if nothing updates
   (recommended; it then says "no time left", never more). The headline
   before leaving stays `Leave in`.
3. **Claim wording:** `On track for` / `Might make` / `Can't walk to … in
   time` (recommended: the existing vocabulary); `Ahead of the estimate` /
   `Behind the estimate`; `You're on track for`; or commute-model.md's
   `On track · 5 min to spare` (a figure that changes with each fix and
   reads like a promise). Not `You'll make it`.
4. **The bar on a trip:** the boat parked at the dock, the fill as time
   used, the buoy at be-there-by (the "green line") and the dock as
   departure (the "red line"), and **no "you" marker in v1**
   (recommended); or a "you" marker in a clearly different shape (Later);
   no green or red in v1 (recommended), or tints (new tokens).
5. **The next-boat switch** at last call, a minute before the rider's own
   minutes run out, keeping the old boat with its own departure timer
   until it leaves (recommended); or switch at leave-by + 1 minute, then
   `Departs in` with `Past your leave time for the 5:20 ferry`; or at
   leave-by (the main screen's moment); or at departure. The case to weigh:
   a rider who left at 5:04 without tapping On my way.
6. **How many switches:** until the last boat or 8 hours (recommended), or
   a cap of two.
7. **Cancellation:** follow the next boat with `5:20 ferry cancelled`
   (recommended), or today's show-then-end after 10 minutes.
8. **On my way without location** gives `You have` with no claims
   (recommended), or On my way only with location.
9. **Entry points:** the reminder sheet, the leave alert's action, and the
   activity's button opening the sheet (recommended); never a URL, never
   automatic in v1. Whether On my way also removes that boat's leave alert
   (recommended: no, reminders stay independent).
10. **Arrival:** `Arrives 5:45` (recommended) or `Due 5:45`; always the
    timetable's time, only when reachable; on the Lock Screen and the
    expanded island.
11. **Arrival detection:** walk only, a precise fix that agrees, `lo = 0`;
    never on drive (recommended). `You're at the terminal`.
12. **"Can't" and its alert:** two precise, agreeing fixes before a move
    (recommended), a newer fix can move it back (recommended), one alert
    per trip with the default sound (recommended), or silent, or none.
13. **Woodstock:** 13a the countdown with the next shuttle and the one
    after (recommended once WhenBoat's is proven on a device; **built,
    off** behind `LiveFeatures` on both, so Woodstock follows woodstock.md
    "Not in v1" until the owner says yes; what turning it on takes is in
    [woodstock.md "Pending owner decisions"](../design/woodstock.md#pending-owner-decisions));
    13b trips with location (Later). The noun (`ferry` / `shuttle`).
14. **iPad:** layer 1 yes, trips with location no (recommended).
15. **After departure,** keep `5:20 ferry · Arrives 5:45` until the
    arrival time (recommended) or end at once.
16. **Android:** Show on Lock Screen without an alert (parity with iOS;
    recommended); the horn keeps its place at leave-by (recommended);
    without exact alarms, only the fallback form and no location
    (recommended); `setLocalOnly` to keep it off watches or let it bridge.
17. **Timers:**
    - `mm:ss` (recommended; today's) or whole minutes in the system's words;
    - the compact view and chip: one target per phase with a glyph that
      says what it counts to (recommended), or departure only during a
      trip (no new glyphs, but the compact then differs from the big
      number);
    - long countdowns: an activity can start up to 8 hours (iOS) or 3
      hours (Android) ahead, so the compact view, minimal and chip tick
      `h:mm:ss` for hours (`7:42:13` is 7 characters, at the chip's limit,
      UNVERIFIED). Options: keep ticking (recommended for v1, today's
      behavior); show the absolute `Leave 5:00` until 60 minutes out
      (Android can, with an exact alarm; on iOS it would spend the one
      system switch, so leave-by would then need an app run); or start
      the activity no earlier than 60 minutes ahead (an alert armed in the
      morning would then get its activity only when WhenBoat is opened in
      that hour).
18. **Tuning** (all UNVERIFIED): the 90-minute cap, renewal 45 s before
    `staleAt`, one evaluation per 20 s, the arrival rule, the 20 s between
    the two "can't" fixes, fix cadence and accuracy per mode, the walk
    `moving` cutoff (a rider running for the boat gets no claim).
19. **Copy:** purpose strings, the Settings footer, `On my way`, `Stop`,
    the privacy page, store text, review notes.
20. **The adjustment** moves only the travel part: never below `lo +
    agePad`, never the running bound, clamped to −15…+30 (recommended).
21. **A last-boat "can't"** stops location and keeps the arrival hidden
    after its fix expires (recommended), or keeps location running to
    departure so the claim can be renewed or withdrawn.
22. **Removing a leave alert** ends that boat's countdown, whichever
    started it, and never a trip (recommended, built on both); or it ends
    only a countdown the alert itself started (iOS would then need to tell
    the two apart in one activity).
23. **`Walk or drive` (`auto`) on a trip** reads location as the mode the
    main screen chose for that pair, only while it shows it, else no
    location (recommended, built on both); or always no location for
    `auto` (never a guess, but most auto riders then get no claims).
    **Moot since 1.1:** `Walk or drive` was removed (owner decision
    2026-12-08).
24. **The privacy page and Settings footer copy** for trips (draft, built
    on both apps and the site): the privacy page's "On my way" bullet, and
    the footer's "while it's open and during a trip you start with On my
    way". Part of decision 19; the page must be approved before release
    because the apps as built read location in the background during a trip.

## Probes still to run

- **P1** A physical iPhone: a 20-minute walk (`.fitness` and
  `.otherNavigation`) and a 30-minute drive; battery, update cadence, the
  indicator, `stationary` pauses, relaunch after the app is killed and
  after a force-quit.
- **P2** Whether frequent local updates are throttled (no budget is
  documented).
- **P3** Whether the leave alert's `.foreground` action, and a
  `LiveActivityIntent`, count as "foregrounded and in direct use" for a
  new `CLBackgroundActivitySession`.
- **P4** A physical iPad: Lock Screen rendering.
- **P5** Watch Smart Stack and CarPlay without `.small`.
- **P6** Whether a scheduled (`pending`) activity can be updated.
- **P7** Always On: `mm:ss` at reduced luminance.
- **P8** Whether a custom `ProgressViewStyle` can read the fraction of a
  `ProgressView(timerInterval:)` inside a Live Activity, and whether a
  finished one stays full.
- **P9** The arrival rule at real terminals, including inside buildings.
- **P10** The UNVERIFIED timer rounding on iOS (measured on macOS).
- **P11** The Lock Screen layout within 160 pt at the largest text sizes,
  with the `cannot` pair.
- **P12** `staleDate` re-renders the Lock Screen, every island
  presentation and the watch with the app suspended, and with it killed.
- **P13** A background relaunch with the gate failing: the session the app
  doesn't resume ends, and the indicator goes.
- **P14** A located trip with the activity running on an island iPhone:
  whether the location indicator pushes WhenBoat into minimal.
- **P15** Minimal and `isDynamicIslandLimitedInWidth` rendering of the
  glyph, the ring and `Now`, and the compact widths for `m:ss`, `mm:ss`,
  `h:mm:ss`.
- **P16** `.privacySensitive()` inside a Live Activity on a locked phone.
- **A1** Android: battery and cadence of the location service on a walk
  and a drive.
- **A2** A location service started from a notification action keeps
  while-in-use access (API 34, 35, 36, 36.1).
- **A3** A countdown chronometer past its target in the shade and the
  chip; the alarm at `P` stopping the service.
- **A4** Whether a silent, only-alert-once ongoing post is recorded in
  Notification history.
- **A5** TalkBack's reading of the notification and its chronometer.
- **A6** Exact non-waking `RTC` alarms with the screen off and in Doze:
  delivered on the next screen-on; and the chip showing the small icon.

## Research notes

Gathered on 2026-12-06 from the installed SDKs and throwaway simulators;
kept here so the rules above can be checked.

### Apple

Read from Xcode 27.2: `iPhoneOS27.2.sdk` ActivityKit, WidgetKit,
SwiftUICore, SwiftUI, AppIntents, UserNotifications and CoreLocation;
`WatchOS27.2.sdk` WidgetKit; `MacOSX27.2.sdk` ActivityKit.

- **Starting with no push.** `Activity.request(…, pushType: nil)` from the
  foreground ("only receives updates from the app"). From the background a
  request throws `visibility` (verified). A `LiveActivityIntent` "launches
  your app process without opening the app" and may start one.
  `UNNotificationAction` has only `authenticationRequired`, `destructive`
  and `foreground`, so an action can start an activity only by opening the
  app. iOS 26's scheduled start (`request(…, alertConfiguration:, start:)`)
  gives `.pending` and needs an alert (verified on iPhone and iPad
  simulators).
- **Updating with no push.** `update` and `end` work from the background
  inside a background task (verified). A content state of 5,016 bytes was
  refused: "5,016 byte exceeded 4,096 byte" (verified). The widget
  extension can't receive location. No budget for local updates is
  documented.
- **Stale and alerts.** `ActivityContent.staleDate`: "At the specified
  date, the activityState changes to stale and you can update the Live
  Activity to indicate that its content is out of date"; whether the view
  re-renders with `isStale` without an app run is probe P12.
  `AlertConfiguration.title` and `.body`: "Apple Watch displays this
  string briefly as part of the alert".
- **Background location.** `CLBackgroundActivitySession` needs `location`
  in `UIBackgroundModes`; "A new session may only become active while the
  app is foregrounded and in direct use"; it may continue in the
  background and "be resumed immediately ... when the app is next run";
  it shows "the Blue StatusBar/Pill"; iOS 18 adds diagnostics
  (`insufficientlyInUse`, …). `CLLocationUpdate.liveUpdates`: "a few
  seconds of runtime to process each location update", relaunch "for the
  next update" after the app exits; `stationary` pauses updates.
  `CLLiveUpdateConfiguration` has `Default`, `AutomotiveNavigation`,
  `OtherNavigation`, `Fitness` ("tuned for fitness use cases"),
  `Airborne` and, from iOS 27, `Maritime`. Neither needs Always.
- **Timers.** `Text(timerInterval:)` rounds up to the second and, in a
  widget, "becomes horizontally flexible and expands to fill the available
  width"; `.timer(countingDownIn:maxPrecision: .seconds(60))` and `.offset`
  floor to minutes in the system's words (`11 minutes`); `.reference(to:)`
  rounds to the nearest minute (not conservative). Measured on macOS 27.2.
- **Where it appears.** `isDynamicIslandLimitedInWidth` (iOS 27);
  `ActivityFamily .small/.medium` (iOS 18) and `isActivityUpdateReduced`
  for the watch; iPad: activities enabled and a request succeeded on the
  iPadOS 27.2 simulator; every ActivityKit API is unavailable on macOS;
  CarPlay only in Apple's article. `staleDate` and `isStale` (16.2),
  `relevanceScore`, dismissal policies (up to 4 hours after the end), the
  8-hour limit (Apple's article).
- **This repo.** The views are in `WhenBoatWidgets` (`#if os(iOS)`);
  `LiveActivities.swift` is in both the app and the extension; Woodstock
  has neither; `UIBackgroundModes` is `[fetch]` in both apps;
  `CompactTrailing` sizes its timer by a fixed factor; the margin steppers
  allow 0…60 minutes.
- **App Review** (developer.apple.com, read 2026-12-06): 2.5.4, 5.1.5,
  5.1.1(ii).

### Android

Read from the installed android-36 SDK (`android.jar`, rev 2),
androidx.core 1.18.0 (javap), and framework, services and SystemUI
bytecode from the API 36.0 (BE2A) and 36.1 (BE4B) emulator images
(dexdump), read-only.

- **Promotion** (36.1 `Notification.hasPromotableCharacteristics` and
  `NotificationManagerService.isPromotable`): the conditions under
  [Android: Live Update](#android-live-update). 36.0 keys on
  `android.colorized` and never promotes. `FLAG_PROMOTED_ONGOING` needs
  `POST_PROMOTED_NOTIFICATIONS` and the rider's per-app switch.
- **API surface.** `android.jar` has `setShortCriticalText`,
  `ProgressStyle`, `setChronometerCountDown`,
  `canPostPromotedNotifications`, `FLAG_PROMOTED_ONGOING`,
  `ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS`,
  `FOREGROUND_SERVICE_LOCATION`, `FOREGROUND_SERVICE_TYPE_LOCATION`,
  `ACTION_NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED`,
  `ACTION_APP_BLOCK_STATE_CHANGED`, `START_NOT_STICKY` and
  `STOP_FOREGROUND_DETACH`, and lacks
  `Notification.Builder.setRequestPromotedOngoing` and
  `Manifest.permission.POST_PROMOTED_NOTIFICATIONS`. androidx.core 1.18.0
  has `NotificationCompat.Builder.setRequestPromotedOngoing` (it sets the
  `android.requestPromotedOngoing` extra), `ProgressStyle`,
  `LocationRequestCompat`, `ServiceCompat.startForeground` and
  `stopForeground`, and `FOREGROUND_SERVICE_IMMEDIATE`, all at compileSdk
  36. Don't move to core 1.19 (needs compileSdk 37).
  `ACTION_MANAGE_APP_PROMOTED_NOTIFICATIONS` from the web docs exists in
  neither build.
- **ProgressStyle:** max is the sum of segment lengths; more than 10
  segments collapse into one; points only strictly inside, at most 4; it
  never advances by itself.
- **The chip** (36.1 SystemUI): `shortCriticalText` wins over a
  chronometer timer, which wins over a time; at most 96 dp, under 7
  characters shown whole (docs; UNVERIFIED on device).
- **Foreground service.** Type `location` requires
  `FOREGROUND_SERVICE_LOCATION` and coarse or fine
  (`ForegroundServiceTypePolicy`, 36.1). Creating a while-in-use service
  from the background throws on 14+. No location-specific timeout in 36.1.
  `startForeground` posts with a null tag, the same as the horn alert and
  notice, so a trip needs its own id.
- **This repo.** `LiveUpdate.kt` posts with tag `countdown` and the
  reminder's id, and schedules its start with `AlarmManager.set(RTC)`; the
  main manifest declares `SCHEDULE_EXACT_ALARM` and the literal
  `android.permission.POST_PROMOTED_NOTIFICATIONS`.
- **Store:** Play's foreground-service declaration and Live Updates
  guidance were read through fetch summaries (UNVERIFIED wording).

## Revision 4 change notes

Revision 4 answers a 37-item review of revision 3 (5 blockers). Every
blocker and major item is fixed; most minor ones too. In order:

- **Never later** (blocker): `floor(s)` from the shown leave-by and a
  same-plan alert; `P`, `lastCall`, `boardingFrom` and `beThereBy` derive
  from the clamped leave-by; `lastCall` rolls are latched. Fixtures
  `countdown-earlier-estimate-expires`, `countdown-alert-moved-earlier`,
  `countdown-estimate-expiry-no-unroll`, plus `countdown-alert-other-minutes`
  (an alert with other minutes sets no floor, or Show on Lock Screen with
  new minutes would end early).
- **False arrival** (blocker): `Band` gains `precise` and `agrees`;
  `arrived` is walk, precise and agreeing, `lo = 0`; drive never latches
  it; the next line stays in `atTerminal` and ended content.
- **Unmistakable "can't"** (blocker): the sentence takes the claim slot
  with `Next: 6:05 ferry · arrives 6:30` under it, the arrival column
  switches, the pair is never dropped, and the watch-only alert has a
  short title.
- **Android exact alarms**, the **iOS fallback**, **the stale switch on
  every surface**, **the gate**, **no URL starts a trip**, **demo tags**,
  **unresolvable sailings** and **midnight**: as specified in their
  sections.
- **Two-fix "can't" with undo** and **strict last call** (`P − T − 1 min`,
  exclusive): done; owner decisions 12 and 5.
- **One staleDate, one timer:** option B with `You have`; the trip
  fallback keeps the trip's timer. **iOS switch without an app run:** the
  timeline's last column, and a `leaveNow` post's fallback is the switch.
- **Minimal and limited width:** the glyph in a ring. **Compact `5:45`
  after departure:** no compact in final content, and Android posts it
  non-promoted. **Compact meaning:** glyph per target, also Android's
  small icon. **ETA misreading:** named in decision 2.
- **Unconfident bands:** `none`. **Left without tapping:** the old-boat
  timer line and a prominent On my way. **Woodstock:** the next-boat mark;
  trips split to 13b (Later), so Woodstock has no background location.
- **The location indicator in the island:** probe P14. **One Android
  notification:** cancel the countdown at trip start, `DETACH` at
  location stop.
- **Minor items:** the countdown bar ends at `boardingFrom`; marks outside
  the axis are dropped and segments sorted; the claim caption is `Be there
  by 5:15` alone; `.fitness` is a walk candidate and `.maritime` doesn't
  apply; promotion goes through `NotificationCompat`; an alarm at `P`
  stops the service; long countdowns are in decision 17; the 1 ms error
  (`17:16:00.002`) is fixed and every `.001` case rechecked; `follow` is
  explicit (`picked`, `boats`) and multi-roll and third-boat cases are
  pinned; `lines[0]` is nullable and ended lines defined; the last-boat
  "can't" after expiry is pinned; `endAt = retainUntil` with
  `trip-delayed`; a trip without location ends its `You have` timer at
  be-there-by; restored boats past last call show no arrival; the
  adjustment floor is `lo + agePad` and clamped; the privacy wording and
  inventory list are corrected; the zone tag, DST, late relaunch, early
  start, pending band, Woodstock break and last shuttle, and the demo
  offset are covered.

**Taken differently from the review's wording, and why:**

1. **"State that lastCall rolls in the input are discarded and
   recomputed"** (minor) conflicts with the never-later blocker's "latch a
   lastCall roll once it has been shown". The blocker wins: rolls are
   latched, and only the rider's On my way undoes a `lastCall` roll.
2. **"The leaveNow post's fallback should be the rolled content ... the
   next boat's `Leave in` → its leave-by ... and arrival"** conflicts with
   the iOS fallback item ("restrict the fallback to statements true until
   `endAt`"). A fallback may stay up until the 8-hour limit, where a
   frozen `Leave in 0:00` or an arrival would over-claim. So the
   `leaveNow` fallback is the switch (the next boat, its caption, the old
   boat's departure timer) in the safe form: `Departs in`, no arrival.
3. **`woodstock-other-end`** (complete it with times and a board) is
   moved with Woodstock trips to decision 13b, which the review itself
   recommended deferring; the case returns with that work.

Cross-spec items for [commute-model.md](commute-model.md) as they stood
when this page's revision 4 was written (that page wasn't edited from here): its basis floors the adjustment
at `band.lo` (this page: `lo + agePad` for the trip claim); its `tight`
covers any usable band (this page: unconfident bands say nothing); its
fixture file is `trip/cases.json` (this page: `live/cases.json`); and its
`Departing now` and `You have` are the same words used here.

## Verification log

Run on 2026-12-06 on a local macOS arm64 machine, with scratch scripts
and a throwaway app (not in the repo):

| Check | Where | Result |
|---|---|---|
| `areActivitiesEnabled`, `request`, scheduled `request(…start:)`, `end` | a throwaway app on new iPad Pro 11-inch (M5) and iPhone 17 simulators, iOS 27.2, deleted afterwards | enabled, `active`, `pending`, then `dismissed` |
| request from the background | iPhone 17 simulator | `visibility` error |
| update and end from the background | same | applied, then `dismissed` |
| a 5,000-character content state | same | "5,016 byte exceeded 4,096 byte" |
| timer rounding | SwiftUICore on macOS 27.2 | as in [Engine text and OS timers](#engine-text-and-os-timers-invariant-2) |
| Android promotion, chip order, service policy | 36.0 and 36.1 framework, services and SystemUI bytecode | as in [Android](#android) |
| revision 4: `CLLiveUpdateConfigurationFitness`, `Maritime` (iOS 27), the "Blue StatusBar/Pill" text | `iPhoneOS27.2.sdk` CoreLocation headers | present, as quoted |
| revision 4: `AlertConfiguration` title and body doc comments; `staleDate` doc comment | ActivityKit symbol docs from the 27.2 SDK | as quoted under [Apple](#apple) |
| revision 4: promotion and service APIs | `android-36/android.jar` class constants | as listed under [Android](#android) |
| revision 4: the never-later guards and the start alarm | `GlanceText.kt`, `LiveActivities.swift`, `LiveUpdate.kt`, the main manifest | as described under [What's built](#whats-built-today) |

For revisions 3 and 4: the study `web/brand/studies/live-activity/index.html`
is written by `build.mjs` beside it (every string copied from
[Text](#text); timer digits computed from each frame's instant with iOS's
round-up) and rendered with `web/brand/studies/shoot-file.mjs` to
`index-all.png` (not committed). A Playwright check in Chromium on a local Mac looks for
clipped lines and text touching the bar in every Lock Screen and expanded
frame at 160 pt, and a second script checks that every string in a frame
appears on this page; that is a browser at the default text size, not a
device.

Fixture times were worked by hand from `baseBoard()`, `early1717()`,
`shuttleBoard()` and `dockPlan()` in `build.mjs` and the band arithmetic
from travel-time.md's rules; no engine code was run. Not run: anything on
a physical device, any Lock Screen or Dynamic Island rendering, background
location.

## Sources

- Repo: `AGENTS.md`; `.agents/skills/whenboat-feature/` (SKILL.md, the
  platform map); this folder's `leave-time.md`, `travel-time.md`,
  `commute-model.md` and `connections.md`; `docs/design/woodstock.md`,
  `surfaces.md`, `studies/motion/spec-draft.md`; `docs/platforms/apple.md`,
  `android.md`; `docs/privacy/inventory.md`; `service/fixtures/build.mjs`
  (`baseBoard`, `sailing`, `early1717`, `shuttleBoard`, `dockPlan`,
  `glance.live`); `apple/Shared/App/LiveActivities.swift`,
  `apple/Shared/Widgets/CatchLiveActivity.swift`,
  `apple/WhenBoatKit/Sources/WhenBoatKit/Glance.swift`;
  `android/core/…/engine/GlanceText.kt`,
  `android/app/…/reminders/LiveUpdate.kt`, the main `AndroidManifest.xml`;
  `android/AGENTS.md`, `apple/AGENTS.md`; the owner's notes of 2026-12-06
  (afternoon).
- SDKs and images as listed under [Research notes](#research-notes).
- Apple online (read 2026-12-06): "Displaying live data with Live
  Activities" (the 8-hour and 4-hour limits, platforms, CarPlay, the
  160 pt Lock Screen height) and the App Review Guidelines.
- Android online (fetch summaries, UNVERIFIED wording): Live Updates
  guidance, foreground service types and the Play declaration, Wear OS
  bridging, inexact alarm windows.
