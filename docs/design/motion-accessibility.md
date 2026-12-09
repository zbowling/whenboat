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
    minute, on the frame the number changes (1.2 s glides). At its
    departure it turns into the lingering boat (see **Playful touches**
    below); it no longer sails off toward the pier. A leave-by buoy rides the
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
- **The track continuum** (the stable rail, owner-approved 2026-12-08,
  [track-continuum.md](track-continuum.md) §4 to §6; **built on Apple**,
  both apps, 2026-12-08; Android and the web still draw the rail above
  until they switch). It changes the bullets above and below on Apple:
  every sailing keeps its place by time alone; a **mode switch slides only
  the buoy** (600 ms) and each boat it crosses changes its look as it is
  crossed, no boat moving; a departed boat glides on under the pier and
  fades over its 2 minutes (no mirrored lingering outline); **a tap now
  carries information** (the engine's caption under the wave, tied to its
  glyph, 4 s; a resting pointer on the Mac; the captioned row's 8 % wash),
  with the same wobble, haptic and splash. **Reduce Motion:** positions
  jump, the buoy fades in at its new place and the looks cross-fade over
  200 ms; no wobble, no drift. **Screen readers:** the track is no longer
  hidden: a group labelled `Today's boats on the timetable. Their places
  aren't tracked.`, one button element per drawn glyph speaking the
  engine's sentence (departure order, the buoy after its boat), whose
  activation shows the caption; never a value or a progress bar; nothing
  is announced. The Mac's keyboard walks the glyphs with the arrows.
  Unverified on a device.
- **Playful touches** (spec §17; Apple and Android, both apps; not the web).
  Easter eggs: none carries information or changes an answer, a row or a
  reminder.
  - **A tap on a drawn boat or the buoy** makes that glyph bob faster and
    rock ±3° for 2 s (it rises over 0.15 s and eases back over the last
    0.6 s; another tap carries on from the current pose). Its x never
    moves. With it come one light haptic (iPhone; Android's
    `CONTEXT_CLICK`, which follows the system's touch-feedback setting) and
    a very quiet 0.22 s splash that follows the silent switch or ringer
    mode, Do Not Disturb on Android, and the app's sound setting (**Quiet**:
    none); never in the Mac's menu-bar popover, within 3 s of a leave
    alert, or over a horn preview.
  - **The boat that left lingers** for 2 minutes: a mirrored outline, its
    bow away from the pier, **never drawn above 55 %**, with no label. It
    pulls clear of the pier in its first 2 to 4 s (up to 18 pt, less where
    the buoy is near), holds for the first minute and fades over the
    second. It is the only boat ever drawn dimmed, and only on its way out;
    it is never a boat you can catch, never tappable, and the answer is for
    the next boat from the instant of departure. Its place and fade come
    from the injected clock.
  - **Reduce Motion, Remove animations:** no wobble; the haptic and the
    splash still answer the tap (they aren't motion, and each follows its
    own switch). The lingering boat stands still at its full offset at
    55 %, with no turn, drift or fade, and is gone at once after its 2
    minutes (a 200 ms cross-fade with Prefer Cross-Fade Transitions).
  - **Wave motion off, Low Power Mode, Battery Saver:** a tap still gets its
    2 s; the lingering boat stays and only its bob stops.
  - **Screen readers, Switch Control, keyboards:** nothing new. The track
    stays hidden; the tap adds no element, focus, label or action, and with
    VoiceOver or TalkBack on, touches go to the screen reader.
  - **Unverified on devices:** the splash by ear, the haptic, the Mac
    click, and Reduce Motion, VoiceOver and TalkBack with these touches.
- **Reduce Motion** (iOS/macOS), animator scale 0 (Android) and
  `prefers-reduced-motion` (web) all mean no animation: the text switches at
  once, boats jump to their places, a departing boat is at once the standing
  outline described above, and there is no drift or bob (the still v3
  wave). On iOS, Prefer Cross-Fade Transitions turns those immediate
  changes into 200 ms cross-fades. Auto-Play Animated Images off
  (Accessibility → Motion) also stops the drift and bob.
- **Never:** a splash screen, a per-second countdown in the app, animated
  loading skeletons, bouncing UI, confetti, wakes, glows, a boat in port
  drawn at reduced opacity (only the departed, lingering outline is dimmed),
  progress semantics on the track, or any word that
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
- The track's `Likely boarding` caption (the engine's label, no time,
  after a small warning glyph of the same size and color, owner
  2026-12-07) scales with Caption 1, capped at AX2, and wraps rather than
  truncate. Its lane under the wave is always
  reserved for it (one or two lines by width and text size), so nothing
  below the panel moves when it comes or goes.

## Screen readers
- The answer panel is one element. Its label is the engine's spoken
  summary, e.g. "Leave in 12 minutes. Leave by 5:00 PM for the 5:20 PM
  ferry. Next option: leave at 5:45 PM." Its trait is "updates frequently".
  Where the panel draws the track (Apple and Android so far), the label is
  the track's `panelSpoken`: the same words, plus "The 5:20 PM ferry is likely
  boarding." after the notes while the timetable says so. Nothing is
  announced when boarding starts or a boat moves.
- The track (wave, buoy, boats, pier and the visible `Likely boarding`
  label with its warning glyph) is hidden from assistive tech on Android:
  the spoken sentence above names the sailing instead. On Apple (the track
  continuum) its drawing is hidden and it is a group of the engine's
  elements, one per drawn boat and the buoy (above). It is never a progress
  bar and has no value.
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
- **Keyboard (Mac, iPad, web):** Space flips direction, ⌘R refreshes, ⌘T
  opens the timetable, Esc closes sheets. Focus returns to the control that
  opened a sheet.
- **RTL:** mirror the layout. The route line stays on the leading edge.
  Times stay left-to-right.
- **24-hour clock:** follows the system setting, overridable in Settings.
