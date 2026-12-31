# Motion and accessibility

## Motion

- **The answer panel's text:** when the answer switches to a different
  sailing, its words fade in as they rise 12 pt into place (280 ms). On the
  watch it cross-fades over 200 ms.
- **Small moves** ([below](#small-moves)): what appears pops in, what goes
  away pops out, and what is left glides to its new place.
- **Boat progress, the panel's foot: the track continuum** (the stable
  rail, [track-continuum.md](track-continuum.md)
  §4 to §6; it amends the motion draft,
  [studies/motion/spec-draft.md](studies/motion/spec-draft.md) revision 2,
  whose wave, pier, buoy, ambient and Wave motion it keeps). **Built on
  every panel that draws the track:** Apple (iPhone, iPad, the Mac window
  and menu-bar popover, Woodstock's iPhone and iPad;
  [../platforms/apple.md](../platforms/apple.md#boat-progress-the-answer-panels-track-iphone-ipad-mac)),
  Android phones in both flavors
  ([../platforms/android.md](../platforms/android.md#the-track-boat-progress))
  and the web board
  ([../platforms/web.md](../platforms/web.md#the-track-the-stable-rail-on-the-panels-foot)).
  - The wave is a ruler of time. Every sailing within the window sits where
    its timetable puts it and steps one minute toward the pier each minute,
    on the frame the number changes (1.2 s glides; more than a minute at
    once cross-fades in place, 200 ms). The lamp buoy is your cut-off for
    the way you're getting there and stays still as time passes. When the
    leave-by passes, that boat turns dashed in its own place (600 ms) and
    the next one lights. A sailing entering the window fades in (300 ms).
  - **A mode switch slides only the buoy** (600 ms, sine ease-in-out). Each
    boat it crosses changes its look over 250 ms as the buoy reaches it, and
    the light hops to your boat in one beat. No boat appears, vanishes or
    moves, at any instant; only your boat, old or new, may change how it is
    drawn on its own bow (a bead in a crowd becoming your boat's hull;
    track-continuum.md §3.5). A plan change (another
    pair, a margin or bus-time edit, a new window) cross-fades the whole
    rail (200 ms). A new panel width puts everything in place at once.
  - **Departure:** the boat glides on past the berth, under the pier, drawn
    at 55 % in its first minute and 32 % in its second, drifting a little
    outward, then fades. It is the only boat drawn dimmed, never a boat you
    can catch, and the answer is for the next boat from the instant of
    departure. Its place and fade come from the injected clock.
  - While the answer is current, the wave drifts toward the pier (one
    wavelength a minute) and the boats bob (±1.5 pt over 6 s). This only
    means "the clock is running": it never shows where a boat is. It runs
    only when the panel is on screen with no sheet over it, the shown answer
    is still valid, and the device isn't in Low Power Mode or hot (Android:
    the activity is resumed with no dialog over it, not in Battery Saver;
    no thermal check; the web: the tab is visible, the foot is on screen and
    no dialog is open); otherwise it settles where it is over 1.2 s. At most
    15 frames a second, 60 while a step, slide, fade or wobble runs, none
    when nothing moves.
  - A cold launch draws the wave on (700 ms) and fades the boats and the buoy
    in where they are. No splash, no glide-in.
  - **Wave motion** (Settings → Display, on by default) turns the drift and
    bob off, leaving the still wave; steps, slides and departures stay. Its
    footer is the one sentence that says what the boat is: `The wave drifts
    and the boat bobs while the times are current. The boat moves with the
    timetable. Its place isn't tracked.`
  - Widgets, the Lock Screen, the Live Activity and Dynamic Island, the
    watch and complications, the Mac menu-bar label, Siri, and Android's
    Quick Settings tile, live countdown and notifications stay static
    (the v3 wave and resting boat). whenboat.com's hero clock has no track.
  - Unverified on a device.
- **The tap carries information** (track-continuum.md §5; every panel). A
  tap or click on the foot goes to the nearest glyph along the rail within
  36 pt and shows the engine's caption for it (`5:20 ferry · your boat ·
  leave by 5:01`; the buoy `Leave by 5:01 · Drive 14 min + 5 min margin`)
  in the lane under the wave, tied to its glyph by a hairline, for 4 s; a
  second tap or open water hides it, another glyph replaces it. It follows
  its sailing through a mode switch, re-worded. The captioned sailing's row
  gets an 8 % `blue` wash, and the resting `Likely boarding` label steps
  aside. On the Mac and the web a pointer resting 300 ms on a glyph shows
  its caption until it leaves. The lane is reserved at the widest caption
  the plan can show, so nothing below moves.
- **Playful touches** (motion draft §17). Easter eggs: none changes an
  answer, a row or a reminder.
  - **The tapped glyph** bobs faster and rocks ±3° for 2 s (it rises over
    0.15 s and eases back over the last 0.6 s; another tap carries on from
    the current pose). Its x never moves. On Apple and Android, both apps,
    with it come one light haptic (iPhone; Android's `CONTEXT_CLICK`, which
    follows the system's touch-feedback setting) and a very quiet 0.22 s
    splash that follows the silent switch or ringer mode, Do Not Disturb on
    Android, and the app's sound setting (**Quiet**: none); never in the
    Mac's menu-bar popover, within 3 s of a leave alert, or over a horn
    preview. The web has the wobble only, no haptic or sound.
  - **Wave motion off, Low Power Mode, Battery Saver:** a tap still gets its
    caption and its 2 s wobble.
  - **Unverified on devices:** the splash by ear, the haptic, the Mac
    click, and Reduce Motion, VoiceOver and TalkBack with these touches.
- **Reduce Motion** (iOS/macOS), animator scale 0 (Android) and
  `prefers-reduced-motion` (web) all mean no animation: the text switches at
  once, boats jump to their places, the [small moves](#small-moves) don't play, on a mode switch the buoy fades in at
  its new place (200 ms) and the looks cross-fade together (200 ms), a
  departed boat is at once in its place under the pier, a caption re-words
  at once, and there is no wobble, drift or bob (the still v3 wave). The
  haptic and the splash still answer a tap (they aren't motion, and each
  follows its own switch). On iOS, Prefer Cross-Fade Transitions turns the
  immediate changes into 200 ms cross-fades. Auto-Play Animated Images off
  (Accessibility → Motion) also stops the drift and bob.
- **Never:** a splash screen, a per-second countdown in the app, animated
  loading skeletons, anything that keeps bouncing, confetti, wakes, glows, a boat in port
  drawn at reduced opacity (only the departed boat, under the pier, is
  dimmed), a boat moved by a mode switch, progress semantics or a value on
  the track, or any word that suggests the boat is tracked.
- System timers, in the Live Activity and Dynamic Island, are the OS's own
  and are allowed.

### Small moves

The same feel on the web board, iPhone, iPad, the Mac window and Android, in
both apps. The state changes at once, and the moves only play the way there:
nothing waits for them, and a screen reader has the new words from the first
frame. The first answer after a launch is simply there.

![A flip on iPhone, a minute passing and a notice arriving on Android, and a flip on the web](../screenshots/small-moves.jpg)

| When | What moves | Time |
|---|---|---|
| A notice, a banner, the parking line or a panel action appears | pops in from 92 %, a little past its size and back | about 320 ms |
| It goes away | fades to 96 % | 150 ms |
| Something above came or went | the rest glides to its new place, and the panel eases to its new height | 300 ms |
| New rows | each rises 10 pt into place, 35 ms after the one above it | 300 ms |
| A minute passes | the old number drops out as the new one drops in; the unit stays | 360 ms |
| A flip | the two names trade places and the arrows turn over | 380 ms |
| Another way of getting there, or Woodstock's other direction | the capsule slides there | about 300 ms |
| A reminder is set | the bell rings once | 700 ms |
| A button is pressed | gives to 96 % (round ones 88 %) and springs back | about 220 ms |
| The parking details open | they unfold and the chevron turns | about 260 ms |
| Another tab | fades in; the Live boats map is simply there on the apps | 180 ms |
| A screen opens (Android) | slides in from the end; Back plays it the other way | 280 ms |
| A sheet opens (web) | rises in as the page dims; the apps' sheets are the system's | 340 ms |

- **In order, on Apple:** what goes fades out first (100 ms), then the rest
  glides, then what is new comes in, so old and new words never cross. The
  minutes roll only when one minute passes and the number keeps its count of
  digits; any other number changes at once. The bell rings once the reminder
  sheet has closed.
- **On Android and the web** the answer's old words are gone before the new
  ones come in, too.
- **Off** under Reduce Motion, Remove animations and
  `prefers-reduced-motion`. Wave motion doesn't change them.
- **Never** in widgets, the Lock Screen, the watch, the Mac's menu-bar label
  and popover, or notifications.
- **Code:** `apple/WhenBoatKit/Sources/WhenBoatUI/Moves.swift`,
  `android/app/src/main/kotlin/dev/whenboat/app/ui/Moves.kt`,
  `web/src/lib/client/moves.ts` and `web/src/styles/moves.css`. A new piece of
  the main screen joins in through `ClockMoves` (Apple), `Popping` (Android)
  or `PIECES` (web).

## Text size
- Everything scales with Dynamic Type, Android font scale or browser zoom.
  Caps are in [tokens.md](tokens.md).
- **At accessibility sizes (AX1+)**, the answer panel comes **first**,
  directly under the masthead. The route follows it, capped at AX2.
- No truncation of terminal names at any size. Rows wrap their middle
  column.
- The track's `Likely boarding` caption (the engine's label, no time,
  after a small warning glyph of the same size and color) scales with Caption 1, capped at AX2, and wraps rather than
  truncate. Its lane under the wave is always
  reserved for it (one or two lines by width and text size), so nothing
  below the panel moves when it comes or goes.

## Screen readers
- The answer panel is one element. Its label is the engine's spoken
  summary, e.g. "Leave here in 12 minutes. Leave by 5:00 PM for the 5:20 PM
  ferry. Next option: leave at 5:45 PM." Its trait is "updates frequently".
  Where an app panel draws the track (Apple and Android), the label is the
  track's `panelSpoken`: the same words, plus "The 5:20 PM ferry is likely
  boarding." after the notes while the timetable says so; the web board
  puts that sentence in a visually hidden note. Nothing is announced when
  boarding starts or a boat moves.
- The track's drawing (wave, buoy, boats, pier), its caption and the
  visible `Likely boarding` label with its warning glyph are hidden from
  assistive tech on every platform. The track itself is a group labelled
  with the engine's `groupLabel` (`Today's boats on the timetable. Their
  places aren't tracked.`), holding one button element per drawn glyph in
  the engine's order (departure order, the buoy right after your boat),
  each speaking its `marks` sentence; activating one shows its caption and
  announces nothing. Targets are 44 × 56 pt (48 dp on Android). On the Mac
  and the web the arrows walk the glyphs (the web: one tab stop). Android's
  group label is a stop of its own. It is never a progress bar and has no
  value.
- The route is one element: "Near you. From … to …" (the caption's
  spoken form, when there is one).
- Rows read "5:20 PM ferry, leave by 5:00 PM, reminder set for 5:00 PM".
- Icon-only buttons have labels: Settings, Switch direction, Dismiss.
- Timetable section headers are headings.

## Contrast
- Every text pair meets AA in light, dark and both increased-contrast sets
  ([tokens.md](tokens.md)).
- Status is never color alone: cancelled shows the word plus a strike;
  armed shows a filled bell plus "Reminder set". On the track, a boat you're
  past your leave time for is told apart by shape (an outline), never by
  fading, and the words carry every meaning.
- Increase Contrast draws the track's wave at 100 % (it's 70 % `blue`
  otherwise).

## Other
- **Keyboard (Mac, iPad):** Space or ⌘D flips direction, ⌘R refreshes, ⌘T
  opens the timetable, Esc closes sheets.
- **Keyboard (web):** no page-wide shortcuts. Esc closes dialogs.
- Focus returns to the control that opened a sheet, on every platform.
- **RTL:** mirror the layout. The route line stays on the leading edge.
  Times stay left-to-right.
- **24-hour clock:** follows the system setting, overridable in Settings.

<!-- files -->

## Code that follows this page

- **Apple:** [Moves.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/Moves.swift), [TapFeedback.swift](../../apple/WhenBoat/Services/TapFeedback.swift), [WaveMotionToggle.swift](../../apple/WhenBoat/Views/WaveMotionToggle.swift)
- **Android:** [Moves.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Moves.kt), [Sideways.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Sideways.kt), [Splash.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Splash.kt), [TrackMotion.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TrackMotion.kt)
- **Web:** [moves.ts](../../web/src/lib/client/moves.ts)

<!-- /files -->
