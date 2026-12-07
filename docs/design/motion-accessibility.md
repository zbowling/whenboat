# Motion and accessibility

## Motion

- **The answer panel's text:** when the answer switches to a different
  sailing, it cross-fades over 200 ms ease-in-out.
- **Boat progress, the panel's foot** (DRAFT spec, not yet approved:
  [studies/motion/spec-draft.md](studies/motion/spec-draft.md), revision 2,
  study C trimmed as its §16 says). **Built on Apple** (iPhone,
  iPad, the Mac window and menu-bar popover, Woodstock's iPhone and iPad;
  [../platforms/apple.md](../platforms/apple.md#boat-progress-the-answer-panels-track-iphone-ipad-mac));
  and on Android phones in both flavors
  ([../platforms/android.md](../platforms/android.md#the-track-boat-progress)).
  The web keeps the static foot until it builds it.
  - The wave is a timeline: the boat steps toward a small pier once a
    minute, on the frame the number changes (1.2 s glides), and at its
    departure pulls away and fades out in its first 12 pt, before the pier
    (about 0.7 s; owner decision 2026-12-06). A leave-by buoy rides the
    wave. A boat you're past your leave time for becomes an outline (600 ms
    cross-fade); the boat you can still catch fades in where the timetable
    puts it (300 ms). Nothing else moves a boat across the track.
  - While the answer is current, the wave drifts toward the pier (one
    wavelength a minute) and the boats bob (±1.5 pt over 6 s). This only
    means "the clock is running": it never shows where a boat is. It runs
    only when the panel is on screen with no sheet over it, the shown answer
    is still valid, and the device isn't in Low Power Mode or hot (Android:
    the activity is resumed with no dialog over it, not in Battery Saver;
    no thermal check); otherwise
    it settles where it is over 1.2 s. At most 15 frames a second, 60 while
    a step or sail-off runs, none when nothing moves.
  - A cold launch draws the wave on (700 ms) and fades the boats and markers
    in where they are. No splash, no glide-in.
  - **Wave motion** (Settings → Display, on by default) turns the drift and
    bob off, leaving the still wave; steps and sail-offs stay. Its footer is
    the one sentence that says what the boat is: `The wave drifts and the
    boat bobs while the times are current. The boat moves with the
    timetable. Its place isn't tracked.`
  - Widgets, the Lock Screen, the Live Activity and Dynamic Island, the
    watch and complications, the Mac menu-bar label, Siri, and Android's
    Quick Settings tile, live countdown and notifications stay static
    (the v3 wave and resting boat).
- **Reduce Motion** (iOS/macOS), animator scale 0 (Android) and
  `prefers-reduced-motion` (web) all mean no animation: the text switches at
  once, boats jump to their places, a departing boat is simply gone, and
  there is no drift or bob (the still v3 wave). On iOS, Prefer Cross-Fade
  Transitions turns those immediate changes into 200 ms cross-fades. Auto-Play
  Animated Images off (Accessibility → Motion) also stops the drift and bob.
- **Never:** a splash screen, a per-second countdown in the app, animated
  loading skeletons, bouncing UI, confetti, wakes, glows, a boat drawn at
  reduced opacity, progress semantics on the track, or any word that
  suggests the boat is tracked.
- System timers, in the Live Activity and Dynamic Island, are the OS's own
  and are allowed.

## Text size
- Everything scales with Dynamic Type, Android font scale or browser zoom.
  Caps are in [tokens.md](tokens.md).
- **At accessibility sizes (AX1+)**, the answer panel comes **first**,
  directly under the masthead. The route follows it, capped at AX2.
- No truncation of terminal names at any size. Rows wrap their middle
  column.
- The track's `5:20 likely boarding` scales with Caption 1, capped at AX2,
  and wraps rather than truncate. Its lane under the wave is always
  reserved for it (one or two lines by width and text size), so nothing
  below the panel moves when it comes or goes.

## Screen readers
- The answer panel is one element. Its label is the engine's spoken
  summary, e.g. "Leave in 12 minutes. Leave by 5:00 PM for the 5:20 PM
  ferry. Next option: leave at 5:45 PM." Its trait is "updates frequently".
  Where the panel draws the track (Apple and Android so far), the label is the track's
  `panelSpoken`: the same words, plus "The 5:20 PM ferry is likely
  boarding." after the notes while the timetable says so. Nothing is
  announced when boarding starts or a boat moves.
- The track (wave, buoy, boats, pier and the visible `5:20 likely boarding`
  label) is hidden from assistive tech. It is never a progress bar and has
  no value.
- The route is one element: "Evening. From … to …".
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
- **Keyboard (Mac, iPad, web):** Space flips direction, ⌘R refreshes, ⌘T
  opens the timetable, Esc closes sheets. Focus returns to the control that
  opened a sheet.
- **RTL:** mirror the layout. The route line stays on the leading edge.
  Times stay left-to-right.
- **24-hour clock:** follows the system setting, overridable in Settings.
