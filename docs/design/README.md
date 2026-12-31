# WhenBoat design

**One calm screen that answers one question: how long until I leave?**
It uses Helvetica, blue and white, lots of space, and exactly one playful
touch: your boat riding a single wave.

![Calm v3, "Sky panel", light and dark](studies/v3/calm-comparison.png)

*(B, "Sky panel", is the right two frames.)*

## The screen

From top to bottom:

1. **Masthead.** The mark and the wordmark "WhenBoat" on the left.
   Nothing else in the phone and tablet apps, where Settings is a tab; the
   web board and the Mac popover have a settings gear on the right.
2. **Route.** Two stops joined by a dashed ferry line, in the transit-map
   style with a hollow dot for FROM and a filled dot for TO. Editable stops
   use short names. The pickers and screen readers keep the full names.
   A round flip button sits on the right.
   While location is in use, the `Getting there` **mode row** sits
   between the `You` line and FROM: four glyphs, the current way in a quiet capsule
   ([mode-picker.md](mode-picker.md)).
3. **Answer panel.** The one soft sky-blue surface on the screen. It holds
   the three levels of attention:
   - `Leave here in` (small, blue)
   - `12 min` (huge: the number is the biggest thing anywhere)
   - `Leave work by 5:00 · 5:20 ferry`, then `Next option: leave 5:45`

   When a trip can start, `On my way` comes first on iPhone, iPad and
   Android. `Remind me to leave` stays a separate text button. A single
   wave line carries the boat at the foot of the panel.
4. **Rows.** Up to three upcoming sailings as plain rows: the time, `leave
   5:00`, and a bell when a reminder is set. Then "Full timetable".
5. **Footnote.** `Walk 15 min + 5 min margin · SF Bay Ferry timetable`, plus
   `Demo timetable` when the data is synthetic.

## Rules that keep it calm

- **One** surface color besides the page: the answer panel. No cards on
  cards.
- **One** accent: blue. It goes on the lead, the middle dot, links, the
  route line, the bell and the wave. Status is never shown by color alone.
- **One** playful element: the boat on the wave (on the apps' and the
  board's answer panel, the boat-progress track with its buoy and pier; in
  Live boats, the picked boat [on the water](components.md#boat-on-the-water)).
  No flags, wheels, stamps, chips, badges or patterns.
- **One** typeface: Helvetica Neue, with Helvetica and Arial as fallbacks.
  Only the logo isn't Helvetica.
- **Small moves, then stillness.** What appears pops in, what goes away pops
  out, and what is left glides to its new place, each in under half a second
  ([small moves](motion-accessibility.md#small-moves)). Only the track moves
  by itself: it steps the boats a minute at a time, sails
  them off at departure and, while `Wave motion` is on (the default),
  drifts the wave and bobs the boats; widgets, the Live Activity, the
  watch and the menu bar keep the still wave. With Reduce Motion the answer
  switches instantly, the boats jump instead of gliding, and nothing drifts
  or bobs ([motion-accessibility.md](motion-accessibility.md)).
- When something must be added, take something away. If a reviewer could
  call it busy, it is.

## Go deeper

| Page | What's in it |
|---|---|
| [miniatures.md](miniatures.md) | Ferry illustration study with a Blender reference, color values and examples from the watch to Quest |
| [tokens.md](tokens.md) | Colors (light, dark, increased contrast) with measured contrast ratios; type roles; spacing; radii; the wave and boat geometry |
| [components.md](components.md) | Masthead, route, flip, answer panel, rows (every state), timetable, reminder sheet, notices, empty and error states, settings |
| [surfaces.md](surfaces.md) | Widgets (small, medium, large, Lock Screen, Mac), Live Activity and Dynamic Island, Apple Watch, Mac menu bar, Android widget, tile and live update, web layouts |
| [motion-accessibility.md](motion-accessibility.md) | The track's motion, the small moves, reduced motion, Dynamic Type and font scale, VoiceOver and TalkBack, contrast, RTL, keyboard |
| [history.md](history.md) | v1 printed timetable → v2 "Harbor Signal" (rejected as busy) → v3 calm (chosen) |
| [mode-picker.md](mode-picker.md) | Getting there on the main screen: one row of mode icons between the `You` line and FROM, the same setting as Settings (Apple, Android and the web board) |
| [arrive-by.md](arrive-by.md) | Setting both ends of the trip: where you leave from above FROM, a time to be somewhere below TO, their sheets and the pin map |
| [directions.md](directions.md) | Directions to the terminal: a quiet glyph after the journey line or the FROM name that opens the rider's map app (Apple Maps, Google Maps, Waze; Android's maps app; the web's link), the per-app links and modes, the iPhone sheet and Settings row (design spec; built on Apple, Android and the web board) |
| [track-continuum.md](track-continuum.md) | The track continuum (the stable rail): every boat keeps its time place, a mode switch moves only the buoy, and a tap on any boat or the buoy says why it looks that way (1.1; built in the engines and on every answer panel: Apple, Android and the web board) |
| [woodstock.md](woodstock.md) | Woodstock by WhenBoat, the water-shuttle variant (study D "Harbor night"): its tokens, masthead, direction switch, dock labels, footer, widgets and icon, and what differs from WhenBoat |

Implementing on a platform? Use the `whenboat-design` skill
(`.agents/skills/whenboat-design/SKILL.md`). Every rider-facing string
comes from the engine; see [../domain/leave-time.md](../domain/leave-time.md).

<!-- files -->

## Code that follows this page

- **Android:** [MainScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/MainScreen.kt)

<!-- /files -->
