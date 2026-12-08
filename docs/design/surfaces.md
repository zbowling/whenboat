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

Each surface refreshes at the engine's `nextTextChange`, which includes
local midnight.

The glance title and ferry come from the engine and are pinned by
`service/fixtures/glance/cases.json` (Apple and Android): the title is
`Leave 5:00` in the `leave` and `leaveNow` states and the engine's headline
otherwise; the ferry (`5:20 ferry`, the scheduled time, never the estimate)
exists only in leave states, so outside them a surface shows the headline
and detail and never a dayless `7:10 ferry`. Joins such as `to Alameda
Seaplane`, the `LEAVE` labels and the Demo markers are the surfaces' own
(see [leave-time.md](../domain/leave-time.md)); whether to keep `to …` on
the widgets and where the Demo marker goes are still owner decisions.

**The journey line is the main screen's only** (owner decision
2026-12-07; [components.md](components.md#the-journey-line-owner-decision-2026-12-07),
[commute-model.md](../domain/commute-model.md#the-journey-line-owner-decision-2026-12-07)).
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
| Small | `Leave` (15 medium `ink2`), then `5:00` (52 bold `ink`), then `5:20 ferry` (15 medium), then `to Alameda Seaplane` (13 `ink2`, 2 lines). The wave runs along the bottom edge; the boat is hidden below 120 pt width. Background `panel`. |
| Medium | The small layout on the left, and on the right FROM/TO in the route style with `Next option: leave 5:45`. |
| Large (iPad, Mac) | The medium layout on top, then the next four rows of the timetable. As built, a row whose boat departs on another day carries that day under its time (`Labels.rowDay`, 11 pt `ink2`). |
| Lock Screen rectangular | `Leave 5:00` (bold), `5:20 ferry · Alameda Seaplane`, `Next option: leave 5:45`, each line fitting on one line. Use `ViewThatFits` to drop the third line before clipping. As built, the third line is the zone note when there is one, and with demo data it is `Demo timetable`, kept at every step (`widget-lock-rectangular-render.png`). |
| Lock Screen inline | `Leave 5:00 · 5:20 ferry` (as built, `· Demo` is added with demo data) |
| Lock Screen circular | `LEAVE` (9 semibold) over `5:00` (17 bold) (as built, `DEMO` under it with demo data) |
| Interactive (iOS 17+) | The medium widget gets a ↕︎ flip button (an App Intent). It changes direction until the next window end, the same as in the app. |

The deep link opens the trip the widget shows (or the browsed pair) and
never persists browsing.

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
- **As built (2026-12-06):** the Lock Screen puts `Leave in` before the
  timer so the big number never reads as the time of day; the expanded view
  puts `Leave by 5:00` under `5:20 ferry` on the trailing side rather than
  in the center (it sat on a third baseline there). It starts only for a
  boat leaving within 8 hours (iOS's limit); an alert armed earlier gets its
  activity the next time the app is in the foreground inside that window.
  Each data refresh re-plans it: an earlier estimate moves leave-by
  earlier, a delay never moves it later. Details:
  [platforms/apple.md](../platforms/apple.md#live-activity-and-dynamic-island-ios).
- **Rebuilt 2026-12-07 (build 3):** every word now comes from the shared
  live content (`liveContent` / `LiveContent.make`, pinned by
  `service/fixtures/live/cases.json`), with On my way's phases (`You have`,
  `On track for`, `Might make`, `Can't walk to … in time`, `Departs in`).
  Where the bullets above disagree with
  [domain/live-activity.md](../domain/live-activity.md) or the fixtures,
  those win; the exact layout as built is in
  `apple/Shared/Widgets/CatchLiveActivity.swift` (UNVERIFIED against the
  bullets above).

## Apple Watch

- **App:** the short route (`San Francisco → Alameda Seaplane`, 2 lines max),
  then the answer (number 44 bold with its unit), then the detail and the
  next line. The wave runs under the answer without the boat. Dark tokens.
- **Complications** (as built, 2026-12-06): the watch shares the Lock
  Screen accessories (`WhenBoatWidget.swift`). The rectangular shows `Leave
  5:00`, `5:20 ferry · Alameda Seaplane` (just `5:20 ferry` when that
  doesn't fit) and the engine's next line, `Next option: leave 5:45` (the
  zone note instead when there is one); the inline is `Leave 5:00 · 5:20
  ferry`; the circular is `LEAVE` over `5:00`; the corner is `5:00` with a
  `Leave by` label. Demo data adds its marker on each: `Demo timetable` as
  the rectangular's third line, `· Demo` inline, `DEMO` on the circular and
  `Demo · Leave by` on the corner.

## Mac menu bar

- **Label:** the owner's mark only, as a 28 × 14 pt template image. In
  `leave` and `leaveNow` states it adds one short time: `12 min` under an
  hour, `Leave 5:00` otherwise, or `Leave now`. Never the app name or a
  sentence; the details are in the popover. The VoiceOver label is the
  spoken summary.
- **Popover:** the main screen at 340 pt wide, then `Open WhenBoat` and
  `Quit`.
- **Default:** menu-bar only, with a Show in Dock setting.

## Android extras

- **Quick Settings tile:** label `Leave 5:00`, subtitle `5:20 ferry`. Tapping
  it opens the reminder sheet for that sailing. As built, demo data puts
  `Demo` before the subtitle, and an armed reminder makes the tile active.
- **Live update** (Android 16 progress-style ongoing notification): the
  route, `Leave by 5:00`, and a chronometer counting down to leave-by.
  Started and ended the same way as the iOS Live Activity.
  As built (2026-12-06): title `Leave by 5:00 · 5:20 ferry` (the engine's
  `live` glance line), text `San Francisco → Alameda Seaplane`, a system
  chronometer to leave-by, and on Android 16 a `ProgressStyle` route line
  with the boat at the start; promoted, it shows a status-bar chip with the
  mark and the countdown. Android 10–15 get the same notification without
  the style. It is public on the Lock Screen. It starts when the alert is
  set, or 3 hours before leave-by for a later alert, for the soonest alert
  only, and ends at departure, on removal or Reset, or when the horn alert
  or a cancellation notice takes its place. The start and end differ from
  the iOS Live Activity (8 hours, and Show on Lock Screen without an alert
  exists only on iOS); whether to align them is an open owner decision.
- **App shortcuts:** "Your trip", "Your way back" (picks of the rider's
  first trip and its reverse; ids `morning` and `evening`), "Remind me for
  the next boat".

## Web

- **Below 720 px:** the phone layout.
- **720 px and up:** the answer panel and route in the left column (max
  480), the timetable in the right column.
- The foreground alert sheet follows the reminder sheet, labelled "While
  this page is open".
