# Surfaces beyond the main screen

This page is the **layout** of each glanceable surface. Which surfaces exist
(including the Control Center control, Siri and App Shortcuts, Smart Stack,
On my way, notifications, Woodstock's surfaces and whenboat.com), what feeds
each from the engine, and where its code and tests live:
[../surfaces.md](../surfaces.md).

Every glanceable surface follows one rule:

- **If it can't promise minute updates, it shows the absolute leave-by
  time** (`Leave 5:00`).
- **Only system-driven timers count down**, such as the Live Activity's.

Each surface refreshes at the engine's next change (`glanceNextChange`), which
includes local midnight.

The glance's lines come from the engine and are pinned by
`service/fixtures/glance/cases.json` (Apple and Android):

- **Leave states** (`leave`, `leaveNow`): the title is `Leave 5:00` and the
  ferry `5:20 ferry`, the scheduled time, never the estimate.
- **No time to the terminal** (`untimed`): the title is `Departs at 5:20`. The
  line under it on a widget is where the boat goes, `to Alameda Seaplane`.
- **Any other state:** the title is the engine's headline and the line under it
  the engine's detail: `No more boats today` over `Next: tomorrow 7:10 AM ferry
  · leave by 6:50 AM`. Never a dayless `7:10 ferry`, and never `to …` alone,
  which would name no boat.

Joins such as `to Alameda Seaplane`, the `LEAVE` and `DEPARTS` labels and the
Demo markers are the surfaces' own (see
[leave-time.md](../domain/leave-time.md)); where a widget has them is
[below](#where-the-boat-goes-and-the-demo-marker). A screen reader hears a widget
or a complication as one stop: the glance's spoken lines with day periods, never
a re-read of the short times.

With no trip known, a widget says `Pick your terminal` over `Tap to choose where
you catch the boat`. With no timetable on the device it says `No timetable yet`
over `Open the app to download it`: a widget never downloads one, so it never
says it is getting it. An accessory shows only the first of the two lines.

**The journey line is the main screen's only**
([components.md](components.md#the-journey-line),
[commute-model.md](../domain/commute-model.md#the-journey-line)).
It is drawn in the route block of the iPhone and iPad app, the Mac window,
the Android app, the web board and Woodstock (iPhone, iPad, Android), with
the fading dots after TO. No surface on this page shows it, its distance
or its dots: widgets, the Lock Screen, the Live Activity, the watch and its
complications, the Mac menu bar, the Android tile and countdown,
notifications, Siri and App Intents. They have no fresh fix, and a
distance there would be a location shown off the main screen. Whether any
of them should ever carry the fading dots (decoration only) is a follow-up,
not a decision.

**Advisory banners never appear on any surface on this page** (widgets,
Lock Screen, Live Activity, the Android countdown and tile, the watch and
its complications, the Mac menu bar, notifications). See
[advisories.md](../domain/advisories.md#presentation).

## Widgets: iPhone, iPad, Mac (WidgetKit) and Android (RemoteViews)

| Size | Content |
|---|---|
| Small | `Leave` (15 medium `ink2`), then `5:00` (52 bold `ink`), then `5:20 ferry` (15 medium), then `to Alameda Seaplane` (13 `ink2`, 2 lines). With no time to the terminal, `Departs at 5:20` over `to Alameda Seaplane`. In any other state, the headline over the engine's detail in place of `to …` (up to 3 lines, scaled before it is cut). The wave runs along the bottom edge; the boat is hidden below 120 pt width. Background `panel`. |
| Medium | The small layout on the left, and on the right FROM/TO in the route style with `Next option: leave 5:45` (`Last boat today was 8:10` once the day's boats have gone). |
| Large (iPad, Mac) | The medium layout on top, then the next four rows of the timetable. As built, a row whose boat departs on another day carries that day under its time (`Labels.rowDay`, 11 pt `ink2`). |
| Lock Screen rectangular | The boat (the mark in one color, 22 pt wide) and `Leave 5:00` (bold; the boat goes first where the title doesn't fit beside it at full size), `5:20 ferry · Alameda Seaplane`, `Next option: leave 5:45`, each line fitting on one line. With no time to the terminal the second line is the destination alone. In any other state it is the engine's detail, on up to 2 lines. Use `ViewThatFits` to drop the third line before clipping. As built, the third line is the zone note when there is one, and with demo data it is `Demo timetable`, kept at every step (`widget-lock-rectangular-render.png`). |
| Lock Screen inline | The `ferry.fill` symbol, then `Leave 5:00 · 5:20 ferry` (as built, `· Demo` is added with demo data) |
| Lock Screen circular | The boat (the mark, 16 pt wide) over `LEAVE` (9 semibold) over `5:00` (17 bold); `DEPARTS` over `5:20` with no time to the terminal. In a state with neither time, only the boat: never a label over a dash (as built, `DEMO` under it with demo data; where it doesn't all fit, the boat goes first) |
| Interactive (iOS 17+) | The medium widget gets a ↕︎ flip button (an App Intent, `SwitchDirectionIntent`). As built, it shows the reversed trip until the decision's next leg, and the app makes it a pick the next time it runs (`TripSurface.flipped`). |

The deep link opens the main screen on the trip the app chooses and is
never a pick (Apple `whenboat://trip`; Android the widget's pair with
`auto=1`).

### Where the boat goes, and the demo marker

The small, medium and large widgets name where the boat goes under the ferry:
`to Alameda Seaplane`, or `Towards Oakland` in Woodstock. A widget turns round by
itself, so the direction is always in the block a rider reads first, also on
medium and large, where the route names it again. In a state with no boat to
catch, the engine's detail takes that line. On Android, from font scale 1.3 the
line goes before anything is cut.

Demo data shows `Demo timetable` at every size. On Apple it is the last line of
the widget's text. On Android it ends the `Leave` line, and shortens to
`Demo` at large text.

## Live Activity and Dynamic Island (iOS)

This starts when the rider sets a leave alert, or taps "Show on Lock
Screen" from the reminder sheet. It ends at departure or when the sailing
is cancelled. It runs on local updates only; there's no push server.

- **Lock Screen:** route line (FROM → TO, short names), then `Leave by 5:00
  · 5:20 ferry`. A system timer counts down to leave-by (`Text(timerInterval:
  countsDown:)`), and the wave with the boat runs along the bottom.
- **Dynamic Island compact:** leading is the mark; trailing is the timer to
  leave-by (`mm:ss`).
- **Minimal:** the timer.
- **Expanded:** leading is the route, trailing is `5:20 ferry`, center is
  `Leave by 5:00`, bottom is the timer and the wave.
- **Stale and ending:** the stale date is the leave-by time. After it, the
  content says `Time to leave` until departure, then the activity ends. A
  cancellation updates it to `5:20 ferry cancelled`, then ends it after
  10 minutes.
- **As built:** the Lock Screen puts `Leave here in` before the
  timer so the big number never reads as the time of day; the expanded view
  puts `Leave by 5:00` under `5:20 ferry` on the trailing side rather than
  in the center (it sat on a third baseline there). It starts only for a
  boat leaving within 8 hours (iOS's limit); an alert armed earlier gets its
  activity the next time the app is in the foreground inside that window. With
  several alerts, one activity shows
  ([One countdown at a time](../domain/live-activity.md#one-countdown-at-a-time)).
  Each data refresh re-plans it: an earlier estimate moves leave-by
  earlier, a delay never moves it later. Details:
  [platforms/apple.md](../platforms/apple.md#live-activity-and-dynamic-island-ios).
- **Words:** every word comes from the shared
  live content (`liveContent` / `LiveContent.make`, pinned by
  `service/fixtures/live/cases.json`), with On my way's phases (`You have`,
  `On track for`, `Might make`, `Can't walk to … in time`, `Departs in`).
  Where the bullets above disagree with
  [domain/live-activity.md](../domain/live-activity.md) or the fixtures,
  those win; the exact layout is in
  `apple/Shared/Widgets/CatchLiveActivity.swift`.

## Apple Watch

- **App:** the short route (`San Francisco → Alameda Seaplane`, the full
  width), with the round swap button (↑↓, the iPhone's flip) in the
  top-leading corner across from the time, then the answer
  (number 44 bold with its unit), then the detail and the next line. The
  wave runs under the answer without the boat. Dark tokens, Helvetica, the
  system's side margins (`scenePadding`).
- **Swap and trip picker.** The swap reverses the trip. Tapping the route opens a short list
  the Digital Crown scrolls: `Use iPhone's trip`, `Your trips` (the phone's
  trip and the seed, and their reverses, from the decision the phone
  already sends; never the trip memory), then `Leaving from`, whose
  terminal opens `Going to` with only the terminals it serves. One tap picks
  (a click) and closes; rows are short names only, 44 pt tall, with one
  checkmark at most (`Leaving from` rows are never checked); the first
  header is `Choose terminals`. A swap or pick that lands on the phone's
  own trip is no choice: the watch follows the phone again.
  - **Rules:** the choice is local to the watch (a file in its
    App Group, never sent anywhere) and shows no caption over the route,
    as a pick does on the iPhone. It lasts until the phone sends a new trip
    (a new automatic choice or a change on the phone), which then wins, or
    until the phone's own timeline comes round to the chosen trip (a
    morning swap to the way home ends at the phone's evening leg);
    `Use iPhone's trip` clears it at once. Complications
    follow the watch's current choice.
  - **Open questions:** should the choice also lapse on its own
    like the phone's pick (2 hours unseen)? Should an explicit pick of the
    same trip on the phone win too? Is `Your trips` (at most four, reverses
    included) the right size? Keep the wording `Use iPhone's trip`? Short
    names in `Leaving from` and `Going to` (as built) or full names as on
    the iPhone? Keep `Choose terminals` as the sheet's header? Should the
    choice end when the phone's own trip comes round to it?
    Details: [platforms/apple.md](../platforms/apple.md#the-watchs-own-choice-swap-and-trip-picker).
- **Complications:** the watch shares the Lock
  Screen accessories (`WhenBoatWidget.swift`). The rectangular shows `Leave
  5:00`, `5:20 ferry · Alameda Seaplane` (just `5:20 ferry` when that
  doesn't fit) and the engine's next line, `Next option: leave 5:45` (the
  zone note instead when there is one); the inline is `Leave 5:00 · 5:20
  ferry`; the circular is `LEAVE` over `5:00`; the corner is `5:00` with a
  `Leave by` label. With no time to the terminal the circular is `DEPARTS` over
  `5:20` and the corner `5:20` with `Departs at`. In a state with neither time
  the circular is the boat alone and the corner the `ferry.fill` symbol with the
  title as its label (`No more boats today`). Each carries a boat so the time reads as the time to
  leave for the ferry: the mark beside the rectangular's `Leave 5:00` and
  above the circular's `LEAVE`, and the `ferry.fill` symbol before the
  inline text and the corner's label. They follow the trip the watch shows, its own choice
  included. Demo data adds its marker on each: `Demo timetable` as
  the rectangular's third line, `· Demo` inline, `DEMO` on the circular and
  `Demo · Leave by` or `Demo · Departs at` on the corner.

## Mac menu bar

- **Label:** the WhenBoat mark only, as a 28 × 14 pt template image. In
  `leave` and `leaveNow` states it adds one short time: `12 min` under an
  hour, `Leave 5:00` otherwise, or `Leave now`. Never the app name or a
  sentence; the details are in the popover. The VoiceOver label is the
  spoken summary.
- **Popover:** the main screen at 340 pt wide, then `Open WhenBoat` and
  `Quit`. What it opens stays in it: a picker or sheet shows in place of
  the clock under `Back`, and the gear opens the Settings window alone.
  Only `Open WhenBoat` brings the main window forward.
- **Default:** menu-bar only, with a Show in Dock setting.

## Android extras

- **Quick Settings tile:** label `Leave 5:00`, subtitle `5:20 ferry`. Tapping
  it opens the reminder sheet for that sailing. With no time to the terminal it is
  `Departs at 5:20` over `5:20 ferry`; in any other state the subtitle is the
  engine's detail. As built, demo data puts
  `Demo` before the subtitle, and an armed reminder makes the tile active.
- **Live update** (Android 16 progress-style ongoing notification): the
  route, `Leave by 5:00`, and a chronometer counting down to leave-by.
  Started and ended the same way as the iOS Live Activity.
  As built: title `Leave by 5:00 · 5:20 ferry` (the engine's
  `live` glance line), text `San Francisco → Alameda Seaplane`, a system
  chronometer to leave-by, and on Android 16 a `ProgressStyle` route line
  with the boat at the start; promoted, it shows a status-bar chip with the
  mark and the countdown. Android 10–15 get the same notification without
  the style. It is public on the Lock Screen. It starts when the alert is
  set, or 3 hours before leave-by for a later alert, for one alert at a time
  as on iOS. `Show on Lock Screen` in the reminder sheet starts it with no alert, for
  a boat within 8 hours, as on iOS. It ends at departure, on removal or Reset,
  or when the horn alert or a cancellation notice takes its place. The iOS Live
  Activity starts earlier, for a boat within 8 hours
  ([why](../domain/live-activity.md#one-countdown-at-a-time)).
- **App shortcuts:** "Your trip", "Your way back" (picks of the rider's
  first trip and its reverse; ids `morning` and `evening`), "Remind me for
  the next boat".

## Web

- **Below 720 px:** the phone layout.
- **720 px and up:** the answer panel and route in the left column (max
  480), the timetable in the right column.
- The foreground alert sheet follows the reminder sheet, labelled "While
  this page is open".

<!-- files -->

## Code that follows this page

- **Apple:** [Glance.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Glance.swift), [LeaveTimeline.swift](../../apple/Shared/Widgets/LeaveTimeline.swift), [MacActivation.swift](../../apple/WhenBoat/Mac/MacActivation.swift), [MenuBar.swift](../../apple/WhenBoat/Mac/MenuBar.swift), [WhenBoatWidget.swift](../../apple/Shared/Widgets/WhenBoatWidget.swift), [WidgetParts.swift](../../apple/Shared/Widgets/WidgetParts.swift)
- **Android:** [LeaveTileService.kt](../../android/app/src/main/kotlin/dev/whenboat/app/tile/LeaveTileService.kt), [Shortcuts.kt](../../android/app/src/main/kotlin/dev/whenboat/app/shortcuts/Shortcuts.kt), [Widget.kt](../../android/app/src/main/kotlin/dev/whenboat/app/widget/Widget.kt)

<!-- /files -->
