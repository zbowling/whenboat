# Surfaces beyond the main screen

Every glanceable surface follows one rule:

- **If it can't promise minute updates, it shows the absolute leave-by
  time** (`Leave 5:00`).
- **Only system-driven timers count down**, such as the Live Activity's.

Each surface refreshes at the engine's `nextTextChange`, which includes
local midnight.

## Widgets: iPhone, iPad, Mac (WidgetKit) and Android (RemoteViews)

| Size | Content |
|---|---|
| Small | `Leave` (15 medium `ink2`), then `5:00` (52 bold `ink`), then `5:20 ferry` (15 medium), then `to Alameda Seaplane` (13 `ink2`, 2 lines). The wave runs along the bottom edge; the boat is hidden below 120 pt width. Background `panel`. |
| Medium | The small layout on the left, and on the right FROM/TO in the route style with `Next option: leave 5:45`. |
| Large (iPad, Mac) | The medium layout on top, then the next four rows of the timetable. |
| Lock Screen rectangular | `Leave 5:00` (bold), `5:20 ferry · Alameda Seaplane`, `Next option: leave 5:45`, each line fitting on one line. Use `ViewThatFits` to drop the third line before clipping. |
| Lock Screen inline | `Leave 5:00 · 5:20 ferry` |
| Lock Screen circular | `LEAVE` (9 semibold) over `5:00` (17 bold) |
| Interactive (iOS 17+) | The medium widget gets a ↕︎ flip button (an App Intent). It changes direction until the next window end, the same as in the app. |

The deep link opens the commute (or the browsed pair) and never persists
browsing.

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

## Apple Watch

- **App:** the short route (`San Francisco → Alameda Seaplane`, 2 lines max),
  then the answer (number 44 bold with its unit), then the detail and the
  next line. The wave runs under the answer without the boat. Dark tokens.
- **Complications:** rectangular `Leave 5:00` / `5:20 ferry` / `Next 5:45`;
  inline `Leave 5:00`; circular `5:00` with `LEAVE`; corner `5:00` with a
  `Leave by` label.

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
  it opens the reminder sheet for that sailing.
- **Live update** (Android 16 progress-style ongoing notification): the
  route, `Leave by 5:00`, and a chronometer counting down to leave-by.
  Started and ended the same way as the iOS Live Activity.
- **App shortcuts:** "Evening commute", "Morning commute", "Remind me for the
  next boat".

## Web

- **Below 720 px:** the phone layout.
- **720 px and up:** the answer panel and route in the left column (max
  480), the timetable in the right column.
- The foreground alert sheet follows the reminder sheet, labelled "While
  this page is open".
