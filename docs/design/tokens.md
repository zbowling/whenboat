# Tokens

Source of truth for every platform:

- Apple: `WhenBoatUI/Theme.swift`
- Android: `ui/theme/WhenBoatTheme.kt`, plus `res/values*/colors.xml` for
  the RemoteViews widget
- Web: CSS custom properties

Names are identical everywhere.

## Color

| Token | Light | Dark | Light, increased contrast | Dark, increased contrast | Use |
|---|---|---|---|---|---|
| `bg` | `#FFFFFF` | `#08172A` | `#FFFFFF` | `#000000` | Page |
| `panel` | `#F3F8FE` | `#0D2038` | `#EEF5FE` | `#0A1A30` | The answer panel (and the reminder sheet's alert block) |
| `ink` | `#0B2545` | `#EAF2FF` | `#04152B` | `#FFFFFF` | Primary text, the number, the boat |
| `ink2` | `#5B6B82` | `#93A6C0` | `#33445C` | `#C9D6E8` | Secondary text, labels, the footnote |
| `blue` | `#1B6CD8` | `#6EAEFF` | `#0B4FA8` | `#9CC8FF` | The single accent: lead, links, the route line, the bell, the wave, the logo's speed dash |
| `rule` | `#E4ECF6` | `#17304D` | `#9DB3CC` | `#4C6A90` | Row hairlines |

Measured WCAG contrast ratios, all AA (4.5:1 normal text, 3:1 large text
and graphics):

| Pair | Light | Dark | HC light | HC dark |
|---|---|---|---|---|
| ink on bg / panel | 15.4 / 14.4 | 16.0 / 14.6 | 18.3 / 16.7 | 21.0 / 17.5 |
| ink2 on bg / panel | 5.4 / 5.1 | 7.3 / 6.6 | 9.9 / 9.0 | 14.3 / 11.9 |
| blue on bg / panel | 5.0 / 4.7 | 7.9 / 7.2 | 7.8 / 7.1 | 12.1 / 10.1 |

### Derived roles (mixes of the tokens, not new colors)

| Role | Derived as | Light | Dark | Light, increased contrast | Dark, increased contrast | Use |
|---|---|---|---|---|---|---|
| `control` | `ink2` mixed toward `bg`: 75 % in light, 60 % in dark | `#8490A1` | `#5B6D84` | `#667385` | `#79808B` | The outline of a control whose boundary is its only cue: text, number and time fields, picker faces, stepper circles, an off switch's track |

`control` against bg / panel (WCAG 1.4.11 asks 3:1): light 3.2 / 3.0, dark
3.4 / 3.1, HC light 4.8 / 4.4, HC dark 5.3 / 4.4. `rule` (1.2:1 in light)
stays the hairline between rows and sections and never outlines a control.
Built (build 4 accessibility audit):

- **Web:** `--control` in `web/src/styles/tokens.css` (the board's sheets
  and whenboat.com).
- **Android:** `WB.colors.control` in `WhenBoatTheme.kt`, also Material's
  `outline`: text and number fields, chips' borders, stepper circles, an off
  switch's border, the reminder sheet's drag handle.
- **Apple:** not needed. It outlines nothing with `rule` (only hairlines
  between rows), and its fields, steppers, pickers and toggles are system
  controls, drawn by the system at its own contrast.

### Fill

One gradient, for how full a parking lot or a boat is
([components.md](components.md) "Parking", "How full the boat usually is"). It is laid over the whole bar and cut at the level, so a color
always means the same level. An hour's column takes the one color at its
level. It is the same in light and dark, the empty part is `rule`, and the
engine's words are always beside it, so color never says anything alone.

| Percent taken | Color |
|---|---|
| 0 | `#6EAEFF` |
| 42 | `#3484E2` |
| 58 | `#68BAAA` |
| 74 | `#F0B040` |
| 100 | `#D64E26` |

There are no other colors. Cancelled and skipped sailings use `ink2` plus a
strike-through and the word itself, never red. The watch is always dark and
uses the dark set.

## Type

Helvetica Neue on Apple, where it's a system font: use `Font.custom("Helvetica
Neue", size:, relativeTo:)` so Dynamic Type still scales. On the web the
stack is `"Helvetica Neue", Helvetica, Arial, sans-serif`. Android has no
Helvetica, so bundle **Arimo** (Apache-2.0, Helvetica/Arial metrics) in
`res/font/` and use it for every role. The logo is the only exception.

| Role | Size / line height | Weight | Tracking | Figures | Scales with |
|---|---|---|---|---|---|
| Number (`12`) | 96 / 0.95 | Bold | −3.5 % | proportional | Large Title, capped at 132. At widths ≤ 360 it starts at 84. |
| Unit (`min`, `hr`) | 44 | Semibold | −1 % | — | with the number; separated by a 14 pt gap and a no-break space |
| Headline, other states (`Leave now`, `No more boats today`, `Timetable expired`) | 40 / 1.05 | Bold | −2 % | — | Large Title, capped at 64 |
| Lead (`Leave here in`) | 22 | Medium | −1 % | — | Title 2 |
| Detail | 20 / 1.25 | Medium | 0 | tabular | Title 3 |
| Next | 16 / 1.3 | Regular, `ink2` | 0 | tabular | Body |
| Remind action | 15 | Semibold, `blue` | 0 | — | Subheadline |
| Stop name | 17 / 1.25 | Medium | 0 | — | Body; wraps |
| Route label (`EVENING · FROM`, `TO`) | 11 | Semibold, uppercase, `ink2` | +8 % | — | Caption 2, capped at AX2 |
| You line (`You · 0.6 mi away · 15 min walk`, an engine string) | 13 / 1.3 | Regular, `ink2`; `You` Medium (500) | 0 | tabular | Footnote, capped at AX2 |
| Row time | 17 | Bold | 0 | tabular | Body |
| Row leave-by | 17 | Regular, `ink2` (selected: Medium, `ink`) | 0 | tabular | Body |
| Link (`Full timetable`) | 16 | Semibold, `blue` | 0 | — | Body |
| Footnote | 12 / 1.4 | Regular, `ink2` | 0 | tabular | Caption 1 |
| Wordmark `WhenBoat` | 17 | Bold | −1 % | — | fixed |

"Headline, other states" means any answer that isn't a number plus a unit.
Those strings render as one 40 pt bold line inside the panel, still with
the lead removed.

On Apple the buttons of `Help improve WhenBoat?` are capped at AX3: above
it a long word (`recommended`) breaks inside its button.

## Space and shape

- 8 pt grid. Page gutter 24, or 16 at widths ≤ 360.
- The answer panel: 16 pt side margin (it's wider than the text column),
  radius 26, inner padding 24 top, 22 sides. The wave runs edge to edge
  inside it, and its bottom is the panel's bottom.
- Rows: 48 tall, hairline `rule`, columns `64 | flex | 28`.
- Tap targets: at least 44 pt (48 dp on Android). The flip button is a
  44 pt circle on `panel`.
- Leave 16 between the masthead and route (10 on the web board), 16
  between the route and panel (20 on Android), 14 before the rows and
  16 before the link.

## The wave and the boat

The one playful touch. It's static on widgets, the Live Activity, the
watch and the menu bar; the answer panel draws it as the boat-progress
track ([motion-accessibility.md](motion-accessibility.md)).

- **Wave:** a single cubic path in a 390 × 34 box, stroked 2 pt in `blue`
  at 70 % opacity with round caps, and stretched to the panel's width:
  `M0 22 C40 22 60 14 100 14 S160 22 200 22 S260 14 300 14 S360 22 390 22`.
- **Boat:** the WhenBoat mark (`MarkShape` / `whenboat_mark.xml` /
  `mark.svg`), 40 × 20 pt, in `ink` with its speed dash in `blue`. It sits
  52 pt from the trailing edge with its hull on the wave crest, 9 pt above
  the wave box's top.
- Where the wave must appear smaller (widgets, the Live Activity, the
  watch), keep the same path and scale it. Drop the boat below 120 pt of
  width.

<!-- files -->

## Code that follows this page

- **Apple:** [MarkPaths.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/MarkPaths.swift), [Theme.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/Theme.swift), [TrackedText.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TrackedText.swift)
- **Android:** [Headlines.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Headlines.kt), [WhenBoatTheme.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/theme/WhenBoatTheme.kt)
- **Web:** [Mark.astro](../../web/src/components/Mark.astro)

<!-- /files -->
