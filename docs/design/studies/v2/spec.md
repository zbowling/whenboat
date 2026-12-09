# WhenBoat v2 design spec: Harbor Signal

Status: **rejected**, kept for reference ([history.md](../../history.md)). This spec replaces the ivory,
navy and vermilion "printed timetable" look in [history-v1-printed-timetable.md](../../history-v1-printed-timetable.md). Screen
structure, strings and behavior stay as they are. Only the visual layer
changes.

- Study source: [`web/brand/studies/v2/final.html`](../../../../web/brand/studies/v2/final.html)
- Renders: [`final-1.png`](final-1.png) to `final-6.png`, plus `final-all.png`
- Regenerate: `cd web && node brand/studies/shoot-file.mjs brand/studies/v2/final.html ../docs/design/studies/v2 final`

| # | Frame |
|---|---|
| 1 | Main, light |
| 2 | Main, dark ("night sea") |
| 3 | Reminder sheet, armed (light) |
| 4 | Full timetable (light): two service dates, a departed row, the armed row, a cancelled row |
| 5 | Small widgets (lit and night), Lock Screen rectangular and circular, watch app and complication, Mac menu bar |
| 6 | Main at the largest accessibility text size (AX5): answer first, then route |

## The idea

A harbor wayfinding sign standing over the water. One harbor-blue **sign**
carries the answer. Its foot is a static **waterline**, and the WhenBoat boat
rides the crest nearest the trailing edge. White route and timetable panels sit
on a light-blue ground that shades from sky (top) to sea (bottom). At night the
sign is dimmed and lit over a deep navy sea with a moonlit foam line.

The fun comes from a few motifs. Each one means exactly one thing and appears
nowhere else:

| Motif | Means | Appears on |
|---|---|---|
| Sign over the water (blue sign, waterline foot, boat on a crest) | The leave signal: this is when to go | Main answer, the reminder's ALERT AT stub, the watch tile. Small widgets keep the sign color and waterline; the mark moves to the header row. |
| Dashed sea lane (FROM ring, dashed line, TO terminus) | The route | Route block, reminder ticket, timetable header |
| Line bullet (the mark, white on a blue tab) | The ferry line | Beside the direction caption, on the watch destination chip |
| Buoy orange (filled pill: bell plus the word ARMED) | A reminder is armed | Armed rows, the reminder stub. Orange otherwise appears only as the mark's speed dash. |
| Ship's wheel | Settings | Masthead (accessibility label "Settings"; a gear is the fallback) |
| Ticket tear line | A reminder is a ticket for one sailing | Reminder sheet only |

The WhenBoat mark appears at most three times on a screen, each time in a
different role: brand (masthead), line (bullet) and leave signal (boat on the
water). It is never used as decoration anywhere else.

Nothing loops, nothing floats, and nothing uses blur or filters. The whole
system is rectangles, circles, quadratic curves and two-stop linear gradients.

## Strings (unchanged, from the engine)

All rider-facing answer strings come from the engine and are never rephrased
(AGENTS.md invariant 2). The study uses exactly these:

- Headline `Leave in 12 min`. Detail `Leave work by 5:00 · 5:20 ferry`. Next `Next option: leave 5:45`.
- FROM `San Francisco Ferry Building`, TO `Alameda Seaplane Lagoon Ferry Terminal`, caption `EVENING · AUTOMATIC`.
- Footnote `Evening · walk 15 min + 5 min margin · SF Bay Ferry timetable`.
- Row labels `leave 5:00`, `departed`, `cancelled` (from `web/src/lib/client/model.ts`).
- Reminder confirmation `Boat horn set for 5:00 PM`. Buttons `Remind me to leave` (or `Edit leave alert` when the answer's sailing is armed), `Update leave alert`, `Remove reminder`.
- Demo marker `Demo timetable`. The long form is `Demo timetable — not real sailings`. The VoiceOver/TalkBack label is `Demo timetable. These are not real sailings.`

**Proposed fixture change (not made).** The engine should bind each number
to its unit with U+00A0 NO-BREAK SPACE (`12 min`, `1 hr`, `45 min`) and each
time to its noun (`5:20 ferry`), so that no platform can ever break
`12 / min`. Following invariant 1, edit `service/fixtures/build.mjs` first, run
`make fixtures`, and then make Swift, Kotlin and TypeScript pass. Until then,
clients may only control *where* a line may break: they may set no-wrap on
engine-provided segments, but they may never change the text. The study binds
` ·` to the segment before it, so the middle dot always ends a line and never
starts one.

## Color tokens

`ground-top → ground` is a vertical two-stop gradient behind the whole screen.
`sign → sign-lo` is a vertical two-stop gradient inside the answer sign, the
ALERT AT stub and the lit widget. Every other token is a flat color.

| Token | Light | Dark (night sea) | Light, increased contrast | Dark, increased contrast | Use |
|---|---|---|---|---|---|
| `ground-top` | `#F0F7FF` | `#0A2340` | same | same | Screen ground, top (sky) |
| `ground` | `#DDEBFA` | `#041122` | same | same | Screen ground, bottom (sea) |
| `sheet` | `#EAF3FD` | `#071A31` | same | same | Sheet ground (solid, so ticket notches can be painted in it) |
| `surface` | `#FFFFFF` | `#0B2342` | same | same | Route card, list card, timing card |
| `surface2` | `#EEF6FF` | `#11305A` | same | same | Selected row (the answer's sailing) |
| `sky` | `#D3E7FB` | `#14365E` | same | same | Steppers, watch chip |
| `ink` | `#0B2A5B` | `#EAF3FF` | `#061A3D` | `#FFFFFF` | Primary text, settings icon |
| `ink2` | `#3F5F8C` | `#9DB6D6` | `#2B4A75` | `#C6D8F0` | Labels, captions, list text, footnote |
| `hair` | `#CFE0F2` | `#1B3A62` | `#8EAED3` | `#4A73A6` | Row dividers, ticket rule |
| `lane` | `#0A55C2` | `#4C9BFF` | `#0846A6` | `#8CC4FF` | Sea lane, stop dots, row bells, selected-row bar, stepper icons and values |
| `link` | `#0A55C2` | `#7DB8FF` | `#0846A6` | `#A9D2FF` | Text links (`Full timetable`, `Remove reminder`, `Boat horn`) |
| `sign` | `#0A55C2` | `#0F4AAE` | `#0846A6` | `#0B3B8F` | Answer sign (top stop), primary button |
| `sign-lo` | `#084CB0` | `#0B3B8F` | `#063C90` | `#082E73` | Answer sign (bottom stop) |
| `on-sign` | `#FFFFFF` | `#FFFFFF` | same | same | Headline, detail, button labels on the sign |
| `on-sign2` | `#CFE2FF` | `#CFE2FF` | `#E6F0FF` | `#E6F0FF` | Next line, ALERT AT label, tear-line holes on blue |
| `sign-btn` | `#2A6BCB` | `#2559B8` | `#1C5DBF` | `#1D4FA8` | Tonal fill of `Remind me to leave` |
| `sign-btn-edge` | `#9CC2F5` | `#7FA9EA` | `#E6F0FF` | `#E6F0FF` | 1.5 pt inner edge of that button |
| `water` | `#073F99` | `#062B66` | same | same | Waterline fill |
| `foam` | `#8EC0FF` | `#7DB8FF` | same | same | Waterline crest stroke (moonlit in dark) |
| `swell` | `#2D6BC8` | `#1D4F9A` | same | same | Second, quieter wave inside the water |
| `flip` | `#0A55C2` | `#4C9BFF` | `#0846A6` | `#8CC4FF` | Direction-flip button fill |
| `on-flip` | `#FFFFFF` | `#04142A` | same | same | Flip icon |
| `bullet` | `#0A55C2` | `#2F6FD8` | `#0846A6` | `#3B7BE0` | Line-bullet tab |
| `signal` | `#DF4F17` | `#FF8A4C` | same | same | Buoy orange as a graphic: the mark's speed dash, the middle dot in the ticket's ferry row |
| `armed` | `#C2410C` | `#FF8A4C` | `#A3360A` | `#FFA36E` | ARMED pill fill |
| `on-armed` | `#FFFFFF` | `#1C0D04` | `#FFFFFF` | `#140800` | ARMED pill text and bell |
| `dot` | `#FFB892` | `#FFB892` | same | same | Middle dot in the detail line on the sign |
| `caution` | `#FFE9A6` | `#3A2F0B` | same | same | Demo marker fill (yellow, like a special-mark buoy) |
| `caution-edge` | `#C99A1E` | `#9C7A16` | `#8C6A0F` | `#D9B13A` | Demo marker 1 pt inner edge |
| `on-caution` | `#4D3800` | `#FFD966` | `#3A2900` | `#FFE48F` | Demo marker text and icon |

Rules:

- **Status never by color alone.** ARMED is a word with a bell. Cancelled is a word with the time struck through. The selected row has a 5 pt bar and heavier text. The no-boat states replace the boat and the headline text, not just a color.
- **Orange is one meaning.** `armed` is the only orange fill. It never carries text smaller than 12.5 pt bold, and it is never used for errors or for the Demo marker.
- **No red.** Destructive actions (`Remove reminder`) are links in `link`. The confirmation dialog carries the warning.
- **Increased contrast** (iOS Increase Contrast, Android high-contrast text, CSS `prefers-contrast: more`) swaps in the IC columns. It also strengthens every hairline and row divider via `hair`.

### Computed contrast (WCAG 2.x)

Computed by script from the tokens above (the script is reproduced in the
appendix). **Every text pair is held to 4.5:1, even large text.** Essential
graphics and control boundaries are held to 3:1. Decorative rows are listed for
information only. Result: **150 required pairs, 0 failures.**

#### Light

| Role | Foreground | Background | Ratio | Needs | |
|---|---|---|---:|---:|---|
| Wordmark, status bar | `ink` #0B2A5B | `ground-top` #F0F7FF | 13.00 | 4.5 | pass |
| Footnote (12.5) | `ink2` #3F5F8C | `ground` #DDEBFA | 5.37 | 4.5 | pass |
| Footnote at top of ground | `ink2` #3F5F8C | `ground-top` #F0F7FF | 6.03 | 4.5 | pass |
| Stop names, row times | `ink` #0B2A5B | `surface` #FFFFFF | 14.03 | 4.5 | pass |
| Caption, FROM/TO labels, list text | `ink2` #3F5F8C | `surface` #FFFFFF | 6.51 | 4.5 | pass |
| Selected row text | `ink` #0B2A5B | `surface2` #EEF6FF | 12.87 | 4.5 | pass |
| Unselected-row text on selected tint | `ink2` #3F5F8C | `surface2` #EEF6FF | 5.97 | 4.5 | pass |
| Full timetable link | `link` #0A55C2 | `surface` #FFFFFF | 6.79 | 4.5 | pass |
| Headline, detail (sign top) | `on-sign` #FFFFFF | `sign` #0A55C2 | 6.79 | 4.5 | pass |
| Detail, next (sign bottom) | `on-sign` #FFFFFF | `sign-lo` #084CB0 | 7.86 | 4.5 | pass |
| Next line (sign top) | `on-sign2` #CFE2FF | `sign` #0A55C2 | 5.17 | 4.5 | pass |
| Next line (sign bottom) | `on-sign2` #CFE2FF | `sign-lo` #084CB0 | 5.98 | 4.5 | pass |
| Remind label on its button | `on-sign` #FFFFFF | `sign-btn` #2A6BCB | 5.17 | 4.5 | pass |
| ARMED text on pill | `on-armed` #FFFFFF | `armed` #C2410C | 5.18 | 4.5 | pass |
| Demo marker text | `on-caution` #4D3800 | `caution` #FFE9A6 | 9.28 | 4.5 | pass |
| Sheet title, rows on sheet ground | `ink` #0B2A5B | `sheet` #EAF3FD | 12.52 | 4.5 | pass |
| Section labels on sheet ground | `ink2` #3F5F8C | `sheet` #EAF3FD | 5.81 | 4.5 | pass |
| Remove reminder link on sheet | `link` #0A55C2 | `sheet` #EAF3FD | 6.06 | 4.5 | pass |
| Stepper value (15 min) on white | `lane` #0A55C2 | `surface` #FFFFFF | 6.79 | 4.5 | pass |
| Primary button label | `on-sign` #FFFFFF | `sign` #0A55C2 | 6.79 | 4.5 | pass |
| ALERT AT label on stub | `on-sign2` #CFE2FF | `sign` #0A55C2 | 5.17 | 4.5 | pass |
| Flip icon on flip button | `on-flip` #FFFFFF | `flip` #0A55C2 | 6.79 | 3.0 | pass |
| Flip button vs route card | `flip` #0A55C2 | `surface` #FFFFFF | 6.79 | 3.0 | pass |
| Sea lane, stop dots vs card | `lane` #0A55C2 | `surface` #FFFFFF | 6.79 | 3.0 | pass |
| Row bell (unarmed) vs card | `lane` #0A55C2 | `surface` #FFFFFF | 6.79 | 3.0 | pass |
| Row bell (unarmed) vs selected row | `lane` #0A55C2 | `surface2` #EEF6FF | 6.23 | 3.0 | pass |
| Selected-row bar vs selected row | `lane` #0A55C2 | `surface2` #EEF6FF | 6.23 | 3.0 | pass |
| ARMED pill vs row | `armed` #C2410C | `surface2` #EEF6FF | 4.75 | 3.0 | pass |
| ARMED pill vs sign (stub) | `armed` #C2410C | `sign` #0A55C2 | 1.31 | — | decorative |
| Stepper icons on stepper | `lane` #0A55C2 | `sky` #D3E7FB | 5.37 | 3.0 | pass |
| Settings wheel on its button | `ink` #0B2A5B | `surface` #FFFFFF | 14.03 | 3.0 | pass |
| Line bullet vs card | `bullet` #0A55C2 | `surface` #FFFFFF | 6.79 | 3.0 | pass |
| Mark on line bullet | `on-sign` #FFFFFF | `bullet` #0A55C2 | 6.79 | 3.0 | pass |
| Remind button edge vs sign | `sign-btn-edge` #9CC2F5 | `sign` #0A55C2 | 3.70 | 3.0 | pass |
| Demo marker edge vs ground | `caution-edge` #C99A1E | `ground-top` #F0F7FF | 2.39 | — | decorative |
| Boat on water | `on-sign` #FFFFFF | `water` #073F99 | 9.63 | — | decorative |
| Foam line on water | `foam` #8EC0FF | `water` #073F99 | 5.11 | — | decorative |
| Middle dot on sign | `dot` #FFB892 | `sign` #0A55C2 | 4.05 | — | decorative |
| Speed dash on ground | `signal` #DF4F17 | `ground-top` #F0F7FF | 3.69 | — | decorative |

#### Dark (night sea)

| Role | Foreground | Background | Ratio | Needs | |
|---|---|---|---:|---:|---|
| Wordmark, status bar | `ink` #EAF3FF | `ground-top` #0A2340 | 14.14 | 4.5 | pass |
| Footnote (12.5) | `ink2` #9DB6D6 | `ground` #041122 | 9.11 | 4.5 | pass |
| Footnote at top of ground | `ink2` #9DB6D6 | `ground-top` #0A2340 | 7.61 | 4.5 | pass |
| Stop names, row times | `ink` #EAF3FF | `surface` #0B2342 | 14.07 | 4.5 | pass |
| Caption, FROM/TO labels, list text | `ink2` #9DB6D6 | `surface` #0B2342 | 7.57 | 4.5 | pass |
| Selected row text | `ink` #EAF3FF | `surface2` #11305A | 11.77 | 4.5 | pass |
| Unselected-row text on selected tint | `ink2` #9DB6D6 | `surface2` #11305A | 6.33 | 4.5 | pass |
| Full timetable link | `link` #7DB8FF | `surface` #0B2342 | 7.63 | 4.5 | pass |
| Headline, detail (sign top) | `on-sign` #FFFFFF | `sign` #0F4AAE | 8.04 | 4.5 | pass |
| Detail, next (sign bottom) | `on-sign` #FFFFFF | `sign-lo` #0B3B8F | 10.31 | 4.5 | pass |
| Next line (sign top) | `on-sign2` #CFE2FF | `sign` #0F4AAE | 6.12 | 4.5 | pass |
| Next line (sign bottom) | `on-sign2` #CFE2FF | `sign-lo` #0B3B8F | 7.84 | 4.5 | pass |
| Remind label on its button | `on-sign` #FFFFFF | `sign-btn` #2559B8 | 6.56 | 4.5 | pass |
| ARMED text on pill | `on-armed` #1C0D04 | `armed` #FF8A4C | 8.11 | 4.5 | pass |
| Demo marker text | `on-caution` #FFD966 | `caution` #3A2F0B | 9.66 | 4.5 | pass |
| Sheet title, rows on sheet ground | `ink` #EAF3FF | `sheet` #071A31 | 15.62 | 4.5 | pass |
| Section labels on sheet ground | `ink2` #9DB6D6 | `sheet` #071A31 | 8.41 | 4.5 | pass |
| Remove reminder link on sheet | `link` #7DB8FF | `sheet` #071A31 | 8.47 | 4.5 | pass |
| Stepper value (15 min) on white | `lane` #4C9BFF | `surface` #0B2342 | 5.58 | 4.5 | pass |
| Primary button label | `on-sign` #FFFFFF | `sign` #0F4AAE | 8.04 | 4.5 | pass |
| ALERT AT label on stub | `on-sign2` #CFE2FF | `sign` #0F4AAE | 6.12 | 4.5 | pass |
| Flip icon on flip button | `on-flip` #04142A | `flip` #4C9BFF | 6.53 | 3.0 | pass |
| Flip button vs route card | `flip` #4C9BFF | `surface` #0B2342 | 5.58 | 3.0 | pass |
| Sea lane, stop dots vs card | `lane` #4C9BFF | `surface` #0B2342 | 5.58 | 3.0 | pass |
| Row bell (unarmed) vs card | `lane` #4C9BFF | `surface` #0B2342 | 5.58 | 3.0 | pass |
| Row bell (unarmed) vs selected row | `lane` #4C9BFF | `surface2` #11305A | 4.67 | 3.0 | pass |
| Selected-row bar vs selected row | `lane` #4C9BFF | `surface2` #11305A | 4.67 | 3.0 | pass |
| ARMED pill vs row | `armed` #FF8A4C | `surface2` #11305A | 5.64 | 3.0 | pass |
| ARMED pill vs sign (stub) | `armed` #FF8A4C | `sign` #0F4AAE | 3.44 | — | decorative |
| Stepper icons on stepper | `lane` #4C9BFF | `sky` #14365E | 4.33 | 3.0 | pass |
| Settings wheel on its button | `ink` #EAF3FF | `surface` #0B2342 | 14.07 | 3.0 | pass |
| Line bullet vs card | `bullet` #2F6FD8 | `surface` #0B2342 | 3.29 | 3.0 | pass |
| Mark on line bullet | `on-sign` #FFFFFF | `bullet` #2F6FD8 | 4.79 | 3.0 | pass |
| Remind button edge vs sign | `sign-btn-edge` #7FA9EA | `sign` #0F4AAE | 3.36 | 3.0 | pass |
| Demo marker edge vs ground | `caution-edge` #9C7A16 | `ground-top` #0A2340 | 3.92 | — | decorative |
| Boat on water | `on-sign` #FFFFFF | `water` #062B66 | 13.59 | — | decorative |
| Foam line on water | `foam` #7DB8FF | `water` #062B66 | 6.58 | — | decorative |
| Middle dot on sign | `dot` #FFB892 | `sign` #0F4AAE | 4.80 | — | decorative |
| Speed dash on ground | `signal` #FF8A4C | `ground-top` #0A2340 | 6.77 | — | decorative |

#### Light, increased contrast

| Role | Foreground | Background | Ratio | Needs | |
|---|---|---|---:|---:|---|
| Wordmark, status bar | `ink` #061A3D | `ground-top` #F0F7FF | 15.91 | 4.5 | pass |
| Footnote (12.5) | `ink2` #2B4A75 | `ground` #DDEBFA | 7.41 | 4.5 | pass |
| Footnote at top of ground | `ink2` #2B4A75 | `ground-top` #F0F7FF | 8.32 | 4.5 | pass |
| Stop names, row times | `ink` #061A3D | `surface` #FFFFFF | 17.17 | 4.5 | pass |
| Caption, FROM/TO labels, list text | `ink2` #2B4A75 | `surface` #FFFFFF | 8.98 | 4.5 | pass |
| Selected row text | `ink` #061A3D | `surface2` #EEF6FF | 15.75 | 4.5 | pass |
| Unselected-row text on selected tint | `ink2` #2B4A75 | `surface2` #EEF6FF | 8.23 | 4.5 | pass |
| Full timetable link | `link` #0846A6 | `surface` #FFFFFF | 8.62 | 4.5 | pass |
| Headline, detail (sign top) | `on-sign` #FFFFFF | `sign` #0846A6 | 8.62 | 4.5 | pass |
| Detail, next (sign bottom) | `on-sign` #FFFFFF | `sign-lo` #063C90 | 10.21 | 4.5 | pass |
| Next line (sign top) | `on-sign2` #E6F0FF | `sign` #0846A6 | 7.50 | 4.5 | pass |
| Next line (sign bottom) | `on-sign2` #E6F0FF | `sign-lo` #063C90 | 8.88 | 4.5 | pass |
| Remind label on its button | `on-sign` #FFFFFF | `sign-btn` #1C5DBF | 6.24 | 4.5 | pass |
| ARMED text on pill | `on-armed` #FFFFFF | `armed` #A3360A | 6.80 | 4.5 | pass |
| Demo marker text | `on-caution` #3A2900 | `caution` #FFE9A6 | 11.66 | 4.5 | pass |
| Sheet title, rows on sheet ground | `ink` #061A3D | `sheet` #EAF3FD | 15.32 | 4.5 | pass |
| Section labels on sheet ground | `ink2` #2B4A75 | `sheet` #EAF3FD | 8.01 | 4.5 | pass |
| Remove reminder link on sheet | `link` #0846A6 | `sheet` #EAF3FD | 7.69 | 4.5 | pass |
| Stepper value (15 min) on white | `lane` #0846A6 | `surface` #FFFFFF | 8.62 | 4.5 | pass |
| Primary button label | `on-sign` #FFFFFF | `sign` #0846A6 | 8.62 | 4.5 | pass |
| ALERT AT label on stub | `on-sign2` #E6F0FF | `sign` #0846A6 | 7.50 | 4.5 | pass |
| Flip icon on flip button | `on-flip` #FFFFFF | `flip` #0846A6 | 8.62 | 3.0 | pass |
| Flip button vs route card | `flip` #0846A6 | `surface` #FFFFFF | 8.62 | 3.0 | pass |
| Sea lane, stop dots vs card | `lane` #0846A6 | `surface` #FFFFFF | 8.62 | 3.0 | pass |
| Row bell (unarmed) vs card | `lane` #0846A6 | `surface` #FFFFFF | 8.62 | 3.0 | pass |
| Row bell (unarmed) vs selected row | `lane` #0846A6 | `surface2` #EEF6FF | 7.90 | 3.0 | pass |
| Selected-row bar vs selected row | `lane` #0846A6 | `surface2` #EEF6FF | 7.90 | 3.0 | pass |
| ARMED pill vs row | `armed` #A3360A | `surface2` #EEF6FF | 6.23 | 3.0 | pass |
| ARMED pill vs sign (stub) | `armed` #A3360A | `sign` #0846A6 | 1.27 | — | decorative |
| Stepper icons on stepper | `lane` #0846A6 | `sky` #D3E7FB | 6.81 | 3.0 | pass |
| Settings wheel on its button | `ink` #061A3D | `surface` #FFFFFF | 17.17 | 3.0 | pass |
| Line bullet vs card | `bullet` #0846A6 | `surface` #FFFFFF | 8.62 | 3.0 | pass |
| Mark on line bullet | `on-sign` #FFFFFF | `bullet` #0846A6 | 8.62 | 3.0 | pass |
| Remind button edge vs sign | `sign-btn-edge` #E6F0FF | `sign` #0846A6 | 7.50 | 3.0 | pass |
| Demo marker edge vs ground | `caution-edge` #8C6A0F | `ground-top` #F0F7FF | 4.65 | — | decorative |
| Boat on water | `on-sign` #FFFFFF | `water` #073F99 | 9.63 | — | decorative |
| Foam line on water | `foam` #8EC0FF | `water` #073F99 | 5.11 | — | decorative |
| Middle dot on sign | `dot` #FFB892 | `sign` #0846A6 | 5.14 | — | decorative |
| Speed dash on ground | `signal` #DF4F17 | `ground-top` #F0F7FF | 3.69 | — | decorative |

#### Dark, increased contrast

| Role | Foreground | Background | Ratio | Needs | |
|---|---|---|---:|---:|---|
| Wordmark, status bar | `ink` #FFFFFF | `ground-top` #0A2340 | 15.82 | 4.5 | pass |
| Footnote (12.5) | `ink2` #C6D8F0 | `ground` #041122 | 13.06 | 4.5 | pass |
| Footnote at top of ground | `ink2` #C6D8F0 | `ground-top` #0A2340 | 10.91 | 4.5 | pass |
| Stop names, row times | `ink` #FFFFFF | `surface` #0B2342 | 15.75 | 4.5 | pass |
| Caption, FROM/TO labels, list text | `ink2` #C6D8F0 | `surface` #0B2342 | 10.86 | 4.5 | pass |
| Selected row text | `ink` #FFFFFF | `surface2` #11305A | 13.17 | 4.5 | pass |
| Unselected-row text on selected tint | `ink2` #C6D8F0 | `surface2` #11305A | 9.08 | 4.5 | pass |
| Full timetable link | `link` #A9D2FF | `surface` #0B2342 | 10.01 | 4.5 | pass |
| Headline, detail (sign top) | `on-sign` #FFFFFF | `sign` #0B3B8F | 10.31 | 4.5 | pass |
| Detail, next (sign bottom) | `on-sign` #FFFFFF | `sign-lo` #082E73 | 12.74 | 4.5 | pass |
| Next line (sign top) | `on-sign2` #E6F0FF | `sign` #0B3B8F | 8.97 | 4.5 | pass |
| Next line (sign bottom) | `on-sign2` #E6F0FF | `sign-lo` #082E73 | 11.08 | 4.5 | pass |
| Remind label on its button | `on-sign` #FFFFFF | `sign-btn` #1D4FA8 | 7.68 | 4.5 | pass |
| ARMED text on pill | `on-armed` #140800 | `armed` #FFA36E | 10.07 | 4.5 | pass |
| Demo marker text | `on-caution` #FFE48F | `caution` #3A2F0B | 10.52 | 4.5 | pass |
| Sheet title, rows on sheet ground | `ink` #FFFFFF | `sheet` #071A31 | 17.48 | 4.5 | pass |
| Section labels on sheet ground | `ink2` #C6D8F0 | `sheet` #071A31 | 12.06 | 4.5 | pass |
| Remove reminder link on sheet | `link` #A9D2FF | `sheet` #071A31 | 11.11 | 4.5 | pass |
| Stepper value (15 min) on white | `lane` #8CC4FF | `surface` #0B2342 | 8.59 | 4.5 | pass |
| Primary button label | `on-sign` #FFFFFF | `sign` #0B3B8F | 10.31 | 4.5 | pass |
| ALERT AT label on stub | `on-sign2` #E6F0FF | `sign` #0B3B8F | 8.97 | 4.5 | pass |
| Flip icon on flip button | `on-flip` #04142A | `flip` #8CC4FF | 10.06 | 3.0 | pass |
| Flip button vs route card | `flip` #8CC4FF | `surface` #0B2342 | 8.59 | 3.0 | pass |
| Sea lane, stop dots vs card | `lane` #8CC4FF | `surface` #0B2342 | 8.59 | 3.0 | pass |
| Row bell (unarmed) vs card | `lane` #8CC4FF | `surface` #0B2342 | 8.59 | 3.0 | pass |
| Row bell (unarmed) vs selected row | `lane` #8CC4FF | `surface2` #11305A | 7.19 | 3.0 | pass |
| Selected-row bar vs selected row | `lane` #8CC4FF | `surface2` #11305A | 7.19 | 3.0 | pass |
| ARMED pill vs row | `armed` #FFA36E | `surface2` #11305A | 6.72 | 3.0 | pass |
| ARMED pill vs sign (stub) | `armed` #FFA36E | `sign` #0B3B8F | 5.26 | — | decorative |
| Stepper icons on stepper | `lane` #8CC4FF | `sky` #14365E | 6.66 | 3.0 | pass |
| Settings wheel on its button | `ink` #FFFFFF | `surface` #0B2342 | 15.75 | 3.0 | pass |
| Line bullet vs card | `bullet` #3B7BE0 | `surface` #0B2342 | 3.82 | 3.0 | pass |
| Mark on line bullet | `on-sign` #FFFFFF | `bullet` #3B7BE0 | 4.12 | 3.0 | pass |
| Remind button edge vs sign | `sign-btn-edge` #E6F0FF | `sign` #0B3B8F | 8.97 | 3.0 | pass |
| Demo marker edge vs ground | `caution-edge` #D9B13A | `ground-top` #0A2340 | 7.76 | — | decorative |
| Boat on water | `on-sign` #FFFFFF | `water` #062B66 | 13.59 | — | decorative |
| Foam line on water | `foam` #7DB8FF | `water` #062B66 | 6.58 | — | decorative |
| Middle dot on sign | `dot` #FFB892 | `sign` #0B3B8F | 6.15 | — | decorative |
| Speed dash on ground | `signal` #FF8A4C | `ground-top` #0A2340 | 6.77 | — | decorative |

#### Fixed surfaces (widgets, Lock Screen, watch, menu bar, sheet scrim)

| Role | Foreground | Background | Ratio | Needs | |
|---|---|---|---:|---:|---|
| Sheet scrim status bar | #FFFFFF | #5E6E83 | 5.21 | 4.5 | pass |
| Small widget lit: Leave, 5:00, ferry | #FFFFFF | #084CB0 | 7.86 | 4.5 | pass |
| Small widget lit: to Alameda Seaplane | #CFE2FF | #084CB0 | 5.98 | 4.5 | pass |
| Small widget night: Leave, 5:00, ferry | #EAF3FF | #0B2342 | 14.07 | 4.5 | pass |
| Small widget night: to Alameda Seaplane | #9DB6D6 | #0B2342 | 7.57 | 4.5 | pass |
| Small widget night: mark | #7DB8FF | #0B2342 | 7.63 | 3.0 | pass |
| Lock Screen line 1-2 (worst wallpaper point) | #FFFFFF | #4B5563 | 7.56 | 4.5 | pass |
| Lock Screen line 3 (worst wallpaper point) | #C9CED6 | #4B5563 | 4.78 | 4.5 | pass |
| Lock Screen circular on system pill | #FFFFFF | #5C6573 | 5.89 | 4.5 | pass |
| Watch: app name | #7DB8FF | #000000 | 10.17 | 4.5 | pass |
| Watch: destination chip | #EAF3FF | #14365E | 10.91 | 4.5 | pass |
| Watch: headline on tile top | #FFFFFF | #0F4AAE | 8.04 | 4.5 | pass |
| Watch: detail on black | #FFFFFF | #000000 | 21.00 | 4.5 | pass |
| Watch: next on black | #9DC4FF | #000000 | 11.77 | 4.5 | pass |
| Watch complication: 5:00 | #FFFFFF | #1C2633 | 15.28 | 4.5 | pass |
| Watch complication: mark | #7DB8FF | #1C2633 | 7.40 | 3.0 | pass |
| Mac menu bar item (template, light) | #111111 | #DADDE3 | 13.88 | 4.5 | pass |
| Study board labels | #4A5462 | #E6E9EE | 6.31 | 4.5 | pass |

## Type

Two families only:

- **Barlow Semi Condensed** (SIL Open Font License), weights **500, 600 and 700**. It descends from California highway signage, which suits Bay Area transit. Bundle the TTF/WOFF2 files: Apple uses `UIAppFonts` in the app, widget and watch targets; Android uses `res/font/`; web self-hosts WOFF2 because the CSP is `'self'` and there is no font CDN. The study loads `fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@500;600;700` for convenience only.
- **Platform UI font** (SF Pro, Roboto/system, `system-ui`) for buttons, list text, sheet rows and the footnote.

Times in lists, rows, widgets, the menu bar and the ticket use **tabular
lining figures**: `.monospacedDigit()`, `fontFeatureSettings = "tnum"`, and
`font-variant-numeric: tabular-nums lining-nums`. Barlow's `tnum` has equal
digit widths. The **headline** uses default proportional figures so that `12`
has no gap.

| Role | Family / weight | Size / line height (pt, sp, px) | Tracking | Figures | Scaling (Dynamic Type, Android font scale, browser zoom/rem) |
|---|---|---|---|---|---|
| Headline | Barlow 700 | 74 / 0.87 (64.4) | −1.2 % | proportional | Does not grow; it is already larger than AX5 Large Title (60). **Fit rule:** never break inside a word; at most 2 lines. If the longest word or the 2-line fit needs it, shrink to as little as 60. Absolute floor 48 (widths ≤ 360 start at 64). |
| Detail | Barlow 600 | 22 / 1.2 | 0 | tabular | Relative to Title 2, capped at 40 |
| Next | Barlow 500 | 19 / 1.25, `on-sign2` | 0 | tabular | Relative to Title 3, capped at 34 |
| Notes (in the sign) | System 500 | 16 / 1.3 | 0 | tabular | Callout-relative, full scale |
| Stop name | Barlow 600 | 21 / 24 | 0 | — | Title 3, capped at 40. Wraps, never truncates. |
| FROM / TO label | Barlow 600 | 12 / 15, uppercase | +16 % | — | Caption 1, capped at 22 |
| Direction caption | Barlow 600 | 13 / 1.15, uppercase | +13 % | tabular | Caption 1, capped at 22 |
| Wordmark `WhenBoat` | Barlow 700 | 23 | +0.5 % | — | Fixed (brand) |
| Row time | Barlow 700 | 22 / 1 | 0 | tabular | Title 2, capped at 40 |
| Row label (`leave 5:00`) | System 400 (600 when selected) | 17 / 1.2 | 0 | tabular | Body, full scale |
| Section header (timetable) | Barlow 600 | 13, uppercase, first word 700 `ink` | +14 % | tabular | Caption 1, capped at 22 |
| Sheet title | Barlow 700 | 26 / 1.1 | 0 | — | Title 1, capped at 40 |
| Ticket ferry value | Barlow 700 | 21 | 0 | tabular | Title 3, capped at 34 |
| ALERT AT time | Barlow 700 | 50 / 0.95 | 0 | tabular | Fixed up to AX1, then capped at 60 |
| Stepper value (`15 min`) | Barlow 700 | 20 / 1.1, `lane` | 0 | tabular | Title 3, capped at 34 |
| Buttons, links, sheet rows | System 600 (rows 400) | 17 | 0 | tabular | Body, full scale. **Exception:** the Remind button inside the sign is capped at 34. |
| ARMED | Barlow 700 | 12.5, uppercase | +12 % | — | Caption 1, capped at 20 |
| Demo marker | Barlow 600 | 12, uppercase | +9 % | — | Caption 1. At accessibility sizes it switches to the long form on its own line at 24. |
| Footnote | System 400 | 12.5 / 1.4 | 0 | tabular | Footnote, full scale |
| Small widget | Barlow 600 19 `Leave`; 700 64/0.86 time; 600 16 ferry; 500 14 destination | | −1 % on time | tabular | System widget scaling only |
| Lock Screen rectangular | Barlow 700 19 / 600 14.5 / 500 14.5 | | | tabular | System |
| Watch | Barlow 700 36/0.88 headline; 600 17 detail; 500 15.5 next; 600 14 chip; 600 15 app name | | | tabular except headline | Watch Dynamic Type, same caps proportionally |
| Mac menu bar | System 600 13.5 | | | tabular | System |

**Why the caps.** The display roles already start well above body size. Without
caps, AX5 would push the headline's detail line off the first screen. The caps
keep the answer (headline, detail and next) on the first screen at AX5, as
frame 6 shows. Body-relative text such as rows, buttons and the footnote scales
fully.

Android: use `sp` with the same numbers. Android 14+ nonlinear font scaling
already limits growth above about 20 sp. Apply the caps as
`min(size × fontScale, cap)` through a small `TextUnit` helper. Web: sizes are
`rem` at a 16 px base, capped with `min(1.375rem * var(--scale), 40px)`-style
expressions, or plain `rem` with `max-width` reflow, because browsers zoom
instead of using OS text size.

## Space, radii, strokes

- **Grid** 4 pt; most spacing is in steps of 8.
- **Gutters:** cards sit 16 from the screen edge. Text inside cards and the sign starts 20 in, so **the text column is x = 36** for the caption bullet, the headline, row times, `Full timetable` and the footnote. Stop names start at x = 66 (a 30 pt dot gutter).
- **Vertical rhythm (main, default size):** status 54 · masthead 48 · 2 · route card · 8 · sign · 8 · list card · 8 · footnote. At 390 × 844 the footnote ends at y ≈ 818, clear of the home indicator.
- **Radii:** sign 26 · cards and ticket 22 · sheet 28 (top corners) · Demo chip 13 · ARMED pill 14 · line bullet 7 (watch 5) · small widget 24 · watch tile 20 · buttons are capsules.
- **Strokes:** hairline 1 `hair` · sea lane 4 · stop rings 4 (3.5 on the ticket, 3 on the compact timetable header) · foam 2 · swell 1.5 · remind button inner edge 1.5 · Demo chip inner edge 1 · icons 2–2.3 (helm spokes 1.7, rim 2.3).
- **Touch targets:** at least 44 × 44 everywhere. That covers row bells (44 × 44 cells), steppers (48 × 44 halves), flip, settings, close, list rows (min 44, 46 in the timetable) and `Full timetable` (46).
- **Elevation:** light cards use `0 1 0 rgba(11,42,91,.06)` plus `0 8 20 −12 rgba(11,42,91,.30)`. Dark cards have no shadow; they use a 1 pt `#12305A` outline. The sign has no shadow, because its color carries it.

## Motifs: exact construction

All geometry is in points. The mark's coordinates are in its own 100-unit
`viewBox="0 30 100 50"`.

### The mark (used as-is)

```svg
<svg viewBox="0 30 100 50">
  <path fill="currentColor" fill-rule="evenodd" d="M26 42h39q2 0 3 2l7 12q-13 6-47 8 35 1 51-7 7-3 16-3L82 73q-2 4-7 4H26l3-7H13l4-11h6l5-12h-5z M34 48v8h8v-8z M47 48v8h8v-8z M60 48v8h8l-4-8z"/>
  <path fill="currentColor" d="M42 32h11l5 8H47z"/>
  <path fill="var(--accent)" d="M7 74h17l-2 3H5z"/>  <!-- speed dash -->
</svg>
```

- Aspect ratio 2:1. The hull bottom is at mark y = 77, which is **0.94 of the height**. The hull's horizontal center is mark x ≈ 50, the middle of the width.
- Colors by context: masthead `ink` with a `signal` dash; on the sign and stub, white with a `#FF8A4C` dash; on the line bullet, Lock Screen and menu bar, one color (template, dash included); on the night widget and watch, `#7DB8FF` with a `#FF8A4C` dash.
- Platforms: Apple uses the generated `Mark` template image (no tint on the dash in template mode; use a two-layer symbol or two images where the dash is orange). Android uses `whenboat_mark.xml` with the dash path on its own `android:fillColor`. Web uses `public/mark.svg`. All of these are generated from `web/brand` by `make assets` (invariant 7).

### Waterline and boat (the sign's foot)

The foot is a box of height `H`, pinned to the bottom of the sign. It spans the
sign's full width and is clipped by the sign's corner radius. Draw it in the
foot's own coordinates, with y = 0 at the box top:

```
xc  = W − inset − boatW/2                 // crest under the boat, anchored to the TRAILING edge
x0  = xc − L/4 − k·L                      // largest k with x0 ≤ 0
wave(y, amp, start):
  move(start, y)
  repeat until x ≥ W:
    quad(to: x+L/2, y;  control: x+L/4, y − 2·amp)   // crest (peak at y − amp)
    quad(to: x+L,   y;  control: x+3L/4, y + 2·amp)  // trough
    x += L
water fill = wave(c, a, x0) → line(x_end, H) → line(x0, H) → close        fill `water`
swell      = wave(c + round(0.38·H), 0.6·a, x0 − L/2)                      stroke `swell` 1.5, round caps
foam       = wave(c, a, x0)                                                stroke `foam`  2,   round caps (drawn last)
boat frame = x: xc − boatW/2,  y: (c − a + 1.5) − 0.94·(boatW/2),  size boatW × boatW/2
```

The hull sits 1.5 pt into the crest, and the speed dash lands at the
waterline, where it reads as a wake. Because the crest is anchored to the
trailing edge, the boat rides a crest at any width: iPhone, iPad, Mac,
Android and desktop web. No per-device pixel math is needed.

| Where | W | H | c | a | L | Boat W / inset | Swell | Content clearance |
|---|---|---|---|---|---|---|---|---|
| Main answer sign | card width (358 at 390) | 28 | 10 | 3 | 48 | 60 / 24 | yes | sign bottom padding 33 (50 at accessibility sizes, so the boat clears a full-width Remind button) |
| Reminder ALERT AT stub | 358 | 28 | 10 | 3 | 48 | 54 / 24 | yes | stub bottom padding 34 |
| Watch tile | tile width (172 at 46 mm) | 15 | 6 | 1.8 | 30 | 34 / 12 | no | tile bottom padding 18. Hide the boat when the tile is narrower than 150. |
| Small widget | 170 (system size) | 18 | 8 | 2 | 34 | no boat | no | The mark rides the header row instead. |
| Quiet sign (no-boat states, see below) | as main | as main | | | | no boat | yes | — |

SwiftUI: `struct Waterline: Shape` with `addQuadCurve(to:control:)`, plus the
`Mark` image `.frame(width:height:)` positioned with `.position` inside a
`GeometryReader`, or an `.overlay(alignment: .bottomTrailing)` with the
computed offset. Compose: `Canvas`/`drawBehind` with `Path().quadraticTo(...)`
(`quadraticBezierTo` on older Compose), and the mark as an `ImageVector` drawn
at the computed `Offset`. CSS: inline SVG whose `d` is computed at runtime and
set with `setAttribute`. That keeps CSP-safe styling, because presentation
attributes are not inline styles. Recompute on `ResizeObserver`, never on a
timer.

### Sea lane

- 30 pt leading gutter. Dot centers sit at x = 9.
- **FROM ring:** circle r = 9 `lane`, then circle r = 5 `surface` (a 4 pt ring).
- **TO terminus:** circle r = 9 `lane`, then circle r = 5 `surface`, then circle r = 2 `lane` (a bullseye).
- Each dot is centered on the **first line** of its name: center y = label line height (15) + 2 + name line height / 2 (12), plus 1 optical = 30 from the top of the stop. With other sizes, align to the first text line (SwiftUI `.alignmentGuide(.firstTextBaseline)` offset by −0.35 em; Compose `FirstBaseline`). Long names wrap freely beneath.
- **Line:** 4 wide, dash 5, gap 4, butt caps. It runs from the bottom of the FROM ring (center + 9) to the top of the TO terminus (center − 9). SwiftUI `StrokeStyle(lineWidth: 4, dash: [5, 4])`; Compose `PathEffect.dashPathEffect(floatArrayOf(5.dp, 4.dp))`; CSS `repeating-linear-gradient(to bottom, var(--lane) 0 5px, transparent 5px 9px)`.
- Compact sizes: ticket rings r = 8 with a 3.5 stroke, and names 19/22. Timetable header rings r = 7 with a 3 stroke, a 3 wide line with dash 4 and gap 3, labels 11/13 and names 18/21.

### Line bullet

A rounded rectangle 38 × 24 with r = 7, filled with `bullet`. It holds the mark
at 28 × 14, centered, all white (the speed dash is white too). Watch chip: 28 ×
18 with r = 5 and the mark at 20 × 10. Hidden from accessibility, because the
caption next to it carries the meaning.

### Ship's wheel (settings)

24-unit grid, drawn at 26 pt inside a 44 pt circular `surface` button:

```svg
<path d="M12 2.4v19.2M2.4 12h19.2M5.2 5.2l13.6 13.6M18.8 5.2 5.2 18.8" stroke-width="1.7" stroke-linecap="round"/>
<circle cx="12" cy="12" r="6.4" stroke-width="2.3" fill="none"/>          <!-- rim -->
<circle cx="12" cy="12" r="2.5" fill="currentColor"/>                      <!-- hub -->
<!-- 8 handle knobs r = 1.5 at radius 9.8: (12,2.2) (12,21.8) (2.2,12) (21.8,12) (5.07,5.07) (18.93,18.93) (18.93,5.07) (5.07,18.93) -->
```

The accessibility label is always "Settings". If research shows people don't
recognize it, swap in the platform gear (`gearshape`, `Icons.Outlined.Settings`)
with no other change.

### Direction flip

A 44 pt circle filled with `flip`, with the icon in `on-flip`, 22 pt, stroke
2.3, round caps and joins:
`M7.5 4v15.5 M3.5 15.5l4 4 4-4 M16.5 20V4.5 M12.5 8.5l4-4 4 4`.
Accessibility label "Switch direction". The fill is the affordance: the button
is 6.8:1 against the card.

### Bells

- **Outline (armable):** `M18 9.5a6 6 0 0 0-12 0c0 6.5-2.5 8-2.5 8h17S18 16 18 9.5` plus `M10 21a2.2 2.2 0 0 0 4 0`, stroke 2, round. It is 21 pt in `lane` inside a 44 × 44 button.
- **Filled (armed):** `M12 2.5a6.8 6.8 0 0 0-6.8 6.8c0 5.6-2 7.2-2.6 7.7-.4.3-.2 1 .3 1h18.2c.5 0 .7-.7.3-1-.6-.5-2.6-2.1-2.6-7.7A6.8 6.8 0 0 0 12 2.5Z` plus `M9.2 19.6h5.6a2.8 2.8 0 0 1-5.6 0Z`.

### ARMED pill

A capsule 28 tall with padding 9 leading and 11 trailing, filled with `armed`.
It holds the filled bell at 14 pt, a gap of 5, and `ARMED` in Barlow 700 12.5
with +12 % tracking, all in `on-armed`. The pill is never shown without the
word. The accessibility label for the row is "Leave alert set for the 5:20
ferry. Edit or cancel".

### Ticket tear line (reminder sheet)

A 16 pt strip between the white top and the blue stub. The top half is
`surface` and the bottom half is `sign`, so the seam falls at y = 8. Paint, in
`sheet`:

- two **notches**, d = 22, centered on the seam at x = 0 and x = W;
- **punched holes**, d = 4, centered on the seam every 9 pt, from x = 20 to W − 20.

This works because the sheet ground is a solid color. Natively these are just
circles, with no cut-outs or masks.

### Demo marker

A capsule 26 tall with padding 7 leading and 9 trailing, filled with `caution`
and a 1 pt inner edge in `caution-edge`. It holds a caution triangle at 13 pt
(`M12 2.8 22.6 21H1.4Z`, stroke 2.6, round join; stem `M12 9.5v5.2`; dot r 1.5
at 12,17.8) and `DEMO TIMETABLE` in Barlow 600 12 with +9 % tracking, both in
`on-caution`.

- It sits in the masthead between the wordmark and settings.
- At accessibility sizes it becomes its own full-width line under the masthead: a 16-radius box showing `Demo timetable — not real sailings` at 24.
- It is repeated in the header of every sheet that shows sailings (timetable, reminder), because those cover the main screen's marker.
- Yellow is the special-mark buoy color. It is used only for this marker, which production never shows (invariant 6).

## Components

### Masthead

Height 48. From the leading edge: the mark at 44 × 22 (`ink`, `signal` dash),
a 9 pt gap, the wordmark `WhenBoat`, then the Demo marker (pushed to the
trailing edge, 10 pt before settings), then settings. Leading padding is 22,
trailing 16. There is no divider: the route card starts 2 pt below.

### Route block

A `surface` card with radius 22 and padding 12 top / 14 trailing / 15 bottom /
20 leading.

- **Caption row** (min height 24, 7 below): line bullet, a 9 pt gap, then the caption (`EVENING · AUTOMATIC`, `MORNING · UNTIL 7:30`, `EVENING · OUTSIDE COMMUTE HOURS` or `BROWSING`, from the engine).
- **Body:** a two-column grid `1fr 44` with a 10 gap and vertically centered content. Column 1 holds the stops (FROM then TO, 11 apart, each a label over a name). Column 2 holds the flip button.
- **Accessibility sizes** (`isAccessibilitySize`, fontScale ≥ 1.5, or a web container narrower than 22 em): the caption row becomes `bullet | caption | flip`, so the flip moves up beside the caption, and the stops take the full width. The route block moves **below** the answer sign. Visual and reading order are the same: answer, then route.

### Answer sign

The sign is a `sign → sign-lo` vertical gradient with radius 26 and padding 16
top / 20 sides / 33 bottom. It contains, in order:

1. **Headline**, then the **detail** 12 below, then the **next** line 3 below. These sit in one `aria-live="polite"` / `.accessibilityElement(children: .combine)` group, which is the only thing that cross-fades (see Motion).
2. **Notes** (only in `leave` and `leaveNow`, from the engine, in engine order). They come 12 below the next line. A 1 pt rule in `sign-btn-edge` sits above them. Each note is one line of System 500 16 `on-sign`, with a 4 pt `on-sign2` round bullet and an 8 pt gap. Examples: `5:20 ferry cancelled`, `Past your usual leave time for the 5:20 ferry · est. 5:28`. `zoneNote` goes in the footnote, not here.
3. **Remind action**, 13 below. It is a tonal capsule with auto width (never full width at default sizes), 44 tall, with padding 14 leading and 18 trailing. Fill `sign-btn`, 1.5 pt inner edge `sign-btn-edge`, an outline bell at 20, an 8 gap, and the label in System 600 17 `on-sign`. When the answer's sailing is armed, the label is `Edit leave alert` with the filled bell. It is hidden in states without a primary sailing.
4. **Waterline foot** with the boat (see Motifs). Hidden from accessibility.

**States** (by engine `state`):

| State | Sign | Boat | Notes |
|---|---|---|---|
| `leave`, `leaveNow` | harbor blue | yes | As drawn. `Leave now` uses the same sign. Urgency is in the words, not a new color. |
| `noMoreToday`, `noServiceToday` | **quiet sign:** `surface` fill, `ink` headline, `ink2` detail and next, the waterline in `sky`/`foam`/`swell` | **no**, because the boat has left | No Remind button |
| `expired`, `unverified` | quiet sign | no | Detail and next per the engine. There is no warning color: the words carry it. |

### Upcoming rows (main list)

A `surface` card with radius 22, clipped. There are up to three rows, starting
at the answer's sailing, then `Full timetable ›` (46 tall, System 600 17
`link`, chevron trailing).

Each row is a grid of 64 (time) / 1fr (label) / 44 (action), min height 44,
padding 20 leading and 6 trailing, with a 1 pt `hair` bottom divider.

| Row state | Time | Label | Trailing | Other |
|---|---|---|---|---|
| catchable | Barlow 700 22 `ink` | `leave 5:00`, System 17 `ink2` | outline bell (44 button) | — |
| **selected** (the answer's sailing) | same | System 600 `ink` | as its arm state | `surface2` fill and a 5 pt `lane` bar on the leading edge |
| **armed** | same | same | **ARMED pill** (trailing, 6 inset) | The pill replaces the bell button. Tapping the row opens the reminder sheet. |
| **cancelled** | Barlow 700 22 `ink2` with a **2 pt line-through** in `ink2` | `cancelled`, System 600 `ink` | none | The word always shows. The accessibility label is "7:50, cancelled". |
| **skips this stop**, **no boarding here**, **no drop-off there** | `ink2`, no strike | the word, System 600 `ink` | none | — |
| **past** (`departed`) | Barlow 600 22 `ink2` | `departed`, System 17 `ink2` | none | Only in the timetable. The main list never shows past rows. |
| **leave time passed** (`missed`) | `ink2` | `leave time passed`, System 17 `ink2` | none | — |

There are no split-flap tiles and no hairlines across digits: a line through a
time only ever means *cancelled*.

### Full timetable (sheet)

The sheet (large detent) has the `sheet` ground and radius 28.

- **Header:** grabber, then the title `Timetable` (Barlow 700 26) with the Demo marker beside it, then close (44, `surface` circle).
- **Compact route card:** the sea lane, small size.
- **One section per service date.** The header is an `h3` (`.isHeader` trait, Compose `heading()`), for example **TODAY** · MON DEC 7 or **TOMORROW** · TUE DEC 8, in Barlow 600 13 uppercase +14 % `ink2` with the first word 700 `ink`. It is followed by a `surface` card of rows (min height 46; the last row has no divider). The day labels follow the engine's `dayLabel`.
- **Initial scroll:** the last departed row is at the top, so now and the armed row are in view.

### Reminder sheet

- **Header:** the title `Remind me to leave`, with the Demo marker on its own line beneath (8 below), and close.
- **Ticket**, radius 22 and clipped:
  - **Top** (`surface`, padding 14 / 18 / 4 / 20): the route, sea lane at ticket size, then the **ferry row**. A 1 pt `hair` rule sits above it, with 10 top and 12 bottom padding. It shows `FERRY` (Barlow 600 12 +16 % `ink2`) leading and `5:20 PM · Mon Dec 7` (Barlow 700 21 tabular, middle dot in `signal`) trailing.
  - **Tear line** (see Motifs).
  - **Stub** (`sign → sign-lo`, padding 6 / 20 / 34): `ALERT AT` label (`on-sign2`, Barlow 600 13 +14 %) with the ARMED pill trailing (min row height 28); `5:00 PM` (Barlow 700 50 tabular); then the confirmation row, 10 below, as `role=status`: a 22 pt white check disc with a `sign`-colored check, an 8 gap, and `Boat horn set for 5:00 PM` in System 600 16. Then the waterline foot with a boat 54 wide.
  - Show the confirmation **only after the OS accepted the schedule**. Otherwise this row shows the real permission or scheduling state in the same position, without the check and with the bell outline.
- **YOUR TIMING** section label, then a `surface` card of rows (min height 56, padding 6 vertical, 18 leading, 6 trailing):
  - `Travel to the terminal` and `Boarding margin`: the label (System 17 `ink`) with the value beneath (Barlow 700 20 `lane`), and a trailing **stepper**. The stepper is a 96 × 44 capsule in `sky` made of two 48 × 44 halves (− and +, 16 pt icons, stroke 2.3, in `lane`), with a 1 pt `hair` divider between them. Labels: "Less travel time" / "More travel time".
  - `Sound`: trailing link `Boat horn ›` in `link`, padded to 44.
- **Primary:** `Update leave alert` (or `Remind me to leave` when unarmed). A 52 pt capsule, `sign` fill, System 600 17 white.
- **Text button:** `Remove reminder` in `link`, 44 tall. It is never red.

### Buttons summary

| Kind | Size | Fill | Label |
|---|---|---|---|
| Primary | 52 capsule | `sign` | System 600 17 `on-sign` |
| Remind (on sign) | 44 capsule, auto width | `sign-btn` + 1.5 `sign-btn-edge` | System 600 17 `on-sign` |
| Round icon (settings, close) | 44 circle | `surface` + elevation | `ink` icon |
| Flip | 44 circle | `flip` | `on-flip` icon |
| Row bell | 44 × 44, no fill | — | `lane` icon |
| Stepper | 96 × 44 capsule | `sky` | `lane` icons |
| Text / link | min 44 tall | — | System 600 17 `link` |

### Widgets

Widgets, Lock Screen and complications can't promise minute updates, so they
show the **absolute leave-by time** (`Leave 5:00`) and never a countdown.

- **Small (lit, light appearance):** container gradient `#0A55C2 → #084CB0`, padding 14 top and 16 sides.
  - Header row: `Leave` (Barlow 600 19) with the mark (38 × 19, white with a `#FF8A4C` dash) at the trailing end.
  - `5:00` (Barlow 700 64/0.86, tabular), 5 below.
  - `5:20 ferry` (600 16), 9 below.
  - `to Alameda Seaplane` (500 14 `#CFE2FF`). This is the catalog short name, never just "Alameda", because Alameda has two terminals.
  - Waterline foot H 18 (no boat, no swell).
- **Small (night, dark appearance):** container `#0B2342`, mark in `#7DB8FF`, destination in `#9DB6D6`, water `#0F3A73` with foam `#4C9BFF`.
- **Medium (not drawn):** the leading 50 % is the small widget's lit panel, with the boat on its waterline because there's room. The trailing 50 % is a `surface` (or `#0B2342`) list of the next two rows (`6:05 · leave 5:45`, `7:00 · leave 6:40`) in Barlow 700 20 tabular plus System 15 `ink2`, with `Next option: leave 5:45` as its first line.
- **Tinted / clear (iOS 18+):** the widget is a single-tone template. The mark and text take the tint, and the waterline drops to a single 2 pt foam stroke.
- **Lock Screen rectangular:** vibrant monochrome, so no colors are promised. Line 1 is the mark (30 × 15, template) then `Leave 5:00` (Barlow 700 19). Line 2 is `5:20 ferry · Alameda Seaplane` (600 14.5). Line 3 is `Next option: leave 5:45` (500 14.5, secondary).
- **Lock Screen / watch circular:** `AccessoryWidgetBackground`, with the mark (30 × 15, template) above `5:00` (Barlow 700 21 tabular). Inline: `Leave 5:00 · 5:20 ferry`.
- **Android:** RemoteViews (not Glance; see `android/AGENTS.md`). The background is a `shape` drawable with a two-stop gradient. The waterline is a `VectorDrawable` anchored to bottom|fill_horizontal (the widget has no boat on the water, so phase doesn't matter). The mark is an `ImageView` with `whenboat_mark.xml`. Barlow comes via `android:fontFamily="@font/barlow_semi_condensed_*"` in the layout XML. *(Unverified: confirm the font resource applies inside RemoteViews on API 26+; the fallback is `sans-serif-condensed` bold.)*

### Apple Watch app and complications

- **Top row:** `WhenBoat` (Barlow 600 15 `#7DB8FF`) and the system time. There is no mark here.
- **Destination chip:** a 24 tall capsule in `#14365E` holding the line bullet (28 × 18) and `to Alameda Seaplane` (Barlow 600 14 `#EAF3FF`). The watch always says which direction it is showing.
- **Tile:** `#0F4AAE → #0B3B8F`, radius 20, padding 9 / 12 / 18. It holds the headline (Barlow 700 36/0.88, number and unit bound) and the waterline foot (H 15, boat 34, inset 12). Hide the boat on tiles narrower than 150 (41 mm and smaller at large text).
- **Detail** (600 17 white, tabular) 8 below the tile, then **next** (500 15.5 `#9DC4FF`) 4 below.
- **Complications:** circular as above; rectangular is the same as the Lock Screen; corner is `5:00` with the mark. *Optional, needs a product decision:* a watch-only `accessoryCircular` gauge using `ProgressView(timerInterval:countsDown:)` that shows time left to leave without app ticking. It conflicts with the "never a countdown" widget rule, so it is not part of this spec.

### Mac menu bar label

A template image of the mark (24 × 12) and the text: `12 min` while the data is
fresh, otherwise `Leave 5:00`. System 600 13.5, tabular. The popover is the
compact main screen at 360 wide. A setting removes the item.

### iPad, Mac window, wide web

Two columns. The leading column (max 440) holds the masthead, route, sign and
upcoming rows. The trailing column holds the full timetable list, with the same
section and row components and no sheet chrome. The waterline's crest is
trailing-anchored, so the boat stays put as the column grows.

## Motion

- **One transition.** When the answer moves to a different sailing (the primary `sailingId` changes, including after a direction flip), the sign's text group (headline, detail, next, notes) **cross-fades once over 200 ms, ease-out**. Nothing else animates.
- **Reduce Motion** (iOS `accessibilityReduceMotion`, Android animator duration scale 0 / `ValueAnimator.areAnimatorsEnabled() == false`, CSS `prefers-reduced-motion: reduce`): the swap is instant. The study guards it in code: `@media (prefers-reduced-motion: no-preference) { .sign .swap { transition: opacity 200ms ease-out } }`.
- **Never animated:** the boat, the water, the sign itself, the countdown between minute boundaries (text changes only at `nextTextChange`), row insertions, the flip button. Nothing loops, and there is no splash or onboarding animation.

## Dark mode: night sea

Dark mode is designed, not inverted:

| Light | Dark | Why |
|---|---|---|
| Sky-to-sea ground `#F0F7FF → #DDEBFA` | Night sky to night sea `#0A2340 → #041122` | The ground gets *deeper* toward the bottom, like water at night |
| White cards | `#0B2342` cards with a 1 pt `#12305A` outline, no shadow | Shadows don't read on navy |
| Sign `#0A55C2 → #084CB0` | **Dimmed** lit sign `#0F4AAE → #0B3B8F` | Bright enough to find, quiet enough for a dark platform at night (white 8.0:1, next 6.1:1) |
| Foam `#8EC0FF` on water `#073F99` | Moonlit foam `#7DB8FF` on `#062B66` | The waterline glows faintly |
| Flip: blue fill, white icon | Light-blue fill `#4C9BFF`, navy icon | It stays the brightest control on the route card |
| ARMED `#C2410C` with white text | `#FF8A4C` with near-black text | Warm buoy light at night |
| Demo yellow `#FFE9A6` | Amber on brown `#FFD966` on `#3A2F0B` | Still says caution without glare |

## Accessibility

- **Three levels of attention**, all inside one sign and one group: the headline is biggest, the detail is middle, and the next line is smallest and lighter. The reading order is caption, FROM, TO, flip, then the answer group, Remind, rows, `Full timetable` and the footnote. At accessibility sizes the answer comes first visually and in reading order.
- **Labels:** Settings; Switch direction; "Remind me to leave for the 6:05 ferry" on row bells; "Leave alert set for the 5:20 ferry. Edit or cancel" on armed rows; "Demo timetable. These are not real sailings." on the marker. The boat, water, sea lane, line bullet and tear line are hidden from assistive tech.
- **Live region:** the answer group is `polite`. It announces only when the sailing changes, never each minute.
- **Status words:** ARMED, cancelled, departed, skips this stop, leave time passed. No state is shown by color alone.
- **Targets:** at least 44 pt everywhere (see Space).
- **Text never truncates.** Terminal names wrap, and the headline never splits a word (see the fit rule). Frame 6 shows AX5: Demo marker on its own line, then the answer sign (detail and next at their caps, Remind wrapping, the boat cleared), then the route with the flip beside the caption, and the stop names at 40.
- **Increase Contrast / Bold Text:** use the IC token columns. Bold Text raises Barlow 500 to 600 and 600 to 700, and leaves 700 as is.
- **Smart Invert / forced colors:** mark the mark and the sign as `accessibilityIgnoresInvertColors`. Under `forced-colors: active`, the sign falls back to `Canvas`/`CanvasText` with a 2 pt `CanvasText` border, and the waterline is hidden.

## Platform notes

### SwiftUI

- Fonts: `Font.custom("BarlowSemiCondensed-Bold", size: 22, relativeTo: .title2)` and so on. Apply the caps with `.dynamicTypeSize(...DynamicTypeSize.accessibility2)` on the detail, next and stop views, or compute `min(scaled, cap)` with `@ScaledMetric`. For the headline, use `Font.custom(_, fixedSize: 74)` with `.lineLimit(2)`, `.minimumScaleFactor(60/74)` and `.allowsTightening(false)`, inside a `ViewThatFits` fallback to 3 lines at 60.
- Digits: `.monospacedDigit()` on rows, widgets and the ticket. Not on the headline.
- Layout switch: `@Environment(\.dynamicTypeSize).isAccessibilitySize` moves the route below the sign and the flip into the caption row.
- Shapes: `Waterline: Shape`, sea-lane dots as `Circle`, and the lane as `Path` with `StrokeStyle(dash:)`. The sign uses `LinearGradient` with two stops, clipped by `RoundedRectangle(cornerRadius: 26, style: .continuous)`.
- Motion: `.contentTransition(.opacity)` and `.animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: answer.primaryId)`.
- Widgets: `containerBackground(for: .widget) { LinearGradient(...) }`; `AccessoryWidgetBackground()` on the Lock Screen; `widgetRenderingMode` to switch to the single-tone waterline.
- Colors live in an asset catalog with Any/Dark and High Contrast variants named after the tokens.

### Jetpack Compose

- `FontFamily(Font(R.font.barlow_semi_condensed_medium, W500), Font(..._semibold, W600), Font(..._bold, W700))`. Apply `TextStyle(fontFeatureSettings = "tnum")` for times. The headline auto-fit is a `TextMeasurer` loop from 74.sp down to 60.sp, using `softWrap` with `maxLines = 2`, without breaking words.
- Shapes: `Canvas`/`Modifier.drawBehind` with `Path().apply { quadraticTo(...) }`; `drawCircle` for the dots; `PathEffect.dashPathEffect` for the lane. The sign uses `Brush.verticalGradient(listOf(sign, signLo))` with `RoundedCornerShape(26.dp)`.
- Theme: a `WhenBoatColors` data class with light, dark, light-IC and dark-IC instances, chosen with `isSystemInDarkTheme()` and the platform high-contrast-text setting. Material 3 components are restyled with these tokens.
- Motion: `Crossfade(targetState = primaryId, animationSpec = if (animationsEnabled) tween(200) else snap())`.
- Widget: RemoteViews as described above. Its waterline uses a VectorDrawable per width bucket, never Canvas.

### CSS (web board)

- Tokens are custom properties on `:root`, overridden under `@media (prefers-color-scheme: dark)`, `@media (prefers-contrast: more)` and the combination of both. `body` gets an explicit background.
- Fonts are self-hosted WOFF2 (`font-display: swap`), never a CDN, because the CSP is `'self'`. Times use `font-variant-numeric: tabular-nums lining-nums`.
- No inline styles or scripts (CSP). The waterline is an inline `<svg>` in the Astro template. Its path `d` and the boat's `transform` are set with `setAttribute` from `client/main.ts` and recomputed on `ResizeObserver`.
- The headline fit uses the same rule. Start at `font-size: 4.625rem` and shrink in a measure loop (no per-second timers; run on resize and on text change).
- The reduced-motion guard is exactly as in the study. Forced colors are handled as described in Accessibility.

## What changed from the Harbor Signal study, and why

| Problem | Fix |
|---|---|
| The Blue Peter flag meant nothing to most commuters, was faint on the sign (1.9:1), read as a "report" icon and crowded the 40/41 mm watch | Removed. The leave signal is now the **sign over the water with the WhenBoat boat on a crest**. It needs no flag knowledge, it is the brand's own mark, and on the watch it scales down or hides by a width rule. |
| No water anywhere; seafaring rested on a flag and a wheel | The waterline foot (foam plus swell) on the sign, the stub and the watch tile, and a sky-to-sea ground |
| The orange-and-white buoy band read as hazard tape, and SwiftUI has no repeating gradient | Removed. A filled buoy-orange **ARMED** pill with a bell and the word. Unarmed rows show an outline bell. |
| The dark sign was loud for night use | Dimmed to `#0F4AAE → #0B3B8F` (white 8.0:1, next 6.1:1), with moonlit foam and a deeper sea gradient |
| The dashed blue Demo chip didn't read as caution | A yellow special-mark chip with a caution triangle, the long form at accessibility sizes, and repeated on sheets |
| The full-width white Remind pill out-shouted the detail line | A tonal, auto-width capsule (5.2:1 label) |
| The flip button's sky fill was 1.27:1 against the card | Filled `flip` (6.8:1), white icon |
| Two moves on a sailing change (fade plus flag re-hoist) | One 200 ms cross-fade, guarded in code for Reduce Motion |
| No AX5 proof | Frame 6: answer first, then route, flip beside the caption, Demo on its own line |
| The headline could split `12 / min` | NBSP in the study, proposed as an engine fixture change |
| The footnote started at x = 24 and orphaned "timetable" | Footnote at x = 36, breaking only at ` · ` |
| The watch had no destination | Destination chip with the line bullet |
| `Remind me to leave` still showed while armed | It reads `Edit leave alert` with a filled bell when the answer's sailing is armed (matching the web build) |
| Steppers were 32 pt visually | 96 × 44 capsule steppers |

## Appendix: contrast script

The script below produced the tables above. It recomputes the
tables from the token values, so if a token changes, rerun it and paste the
output.

```python
# WCAG 2.x contrast for every token pair in the v2 spec. Text pairs must reach 4.5:1 (we hold
# all text, even large, to 4.5); essential graphics and control boundaries 3:1. "deco" rows are
# decorative and reported for information only.
import sys
def lum(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    c = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
def ratio(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True); return (la + 0.05) / (lb + 0.05)
NEED = {'text': 4.5, 'graphic': 3.0, 'deco': 0}

L = dict(ground_top='#F0F7FF', ground='#DDEBFA', sheet='#EAF3FD', surface='#FFFFFF', surface2='#EEF6FF', sky='#D3E7FB',
         ink='#0B2A5B', ink2='#3F5F8C', hair='#CFE0F2', lane='#0A55C2', link='#0A55C2', sign='#0A55C2', sign_lo='#084CB0',
         on_sign='#FFFFFF', on_sign2='#CFE2FF', sign_btn='#2A6BCB', sign_btn_edge='#9CC2F5', water='#073F99', foam='#8EC0FF',
         flip='#0A55C2', on_flip='#FFFFFF', bullet='#0A55C2', signal='#DF4F17', armed='#C2410C', on_armed='#FFFFFF', dot='#FFB892',
         caution='#FFE9A6', caution_edge='#C99A1E', on_caution='#4D3800')
D = dict(ground_top='#0A2340', ground='#041122', sheet='#071A31', surface='#0B2342', surface2='#11305A', sky='#14365E',
         ink='#EAF3FF', ink2='#9DB6D6', hair='#1B3A62', lane='#4C9BFF', link='#7DB8FF', sign='#0F4AAE', sign_lo='#0B3B8F',
         on_sign='#FFFFFF', on_sign2='#CFE2FF', sign_btn='#2559B8', sign_btn_edge='#7FA9EA', water='#062B66', foam='#7DB8FF',
         flip='#4C9BFF', on_flip='#04142A', bullet='#2F6FD8', signal='#FF8A4C', armed='#FF8A4C', on_armed='#1C0D04', dot='#FFB892',
         caution='#3A2F0B', caution_edge='#9C7A16', on_caution='#FFD966')
# Increased contrast: only the tokens that change.
LIC = dict(L, ink='#061A3D', ink2='#2B4A75', hair='#8EAED3', lane='#0846A6', link='#0846A6', sign='#0846A6', sign_lo='#063C90',
           on_sign2='#E6F0FF', sign_btn='#1C5DBF', sign_btn_edge='#E6F0FF', flip='#0846A6', bullet='#0846A6', armed='#A3360A',
           caution_edge='#8C6A0F', on_caution='#3A2900')
DIC = dict(D, ink='#FFFFFF', ink2='#C6D8F0', hair='#4A73A6', lane='#8CC4FF', link='#A9D2FF', sign='#0B3B8F', sign_lo='#082E73',
           on_sign2='#E6F0FF', sign_btn='#1D4FA8', sign_btn_edge='#E6F0FF', flip='#8CC4FF', bullet='#3B7BE0', armed='#FFA36E',
           on_armed='#140800', caution_edge='#D9B13A', on_caution='#FFE48F')

def token_pairs(T):
    return [
        # role, fg token, bg token, kind
        ('Wordmark, status bar', 'ink', 'ground_top', 'text'),
        ('Footnote (12.5)', 'ink2', 'ground', 'text'),
        ('Footnote at top of ground', 'ink2', 'ground_top', 'text'),
        ('Stop names, row times', 'ink', 'surface', 'text'),
        ('Caption, FROM/TO labels, list text', 'ink2', 'surface', 'text'),
        ('Selected row text', 'ink', 'surface2', 'text'),
        ('Unselected-row text on selected tint', 'ink2', 'surface2', 'text'),
        ('Full timetable link', 'link', 'surface', 'text'),
        ('Headline, detail (sign top)', 'on_sign', 'sign', 'text'),
        ('Detail, next (sign bottom)', 'on_sign', 'sign_lo', 'text'),
        ('Next line (sign top)', 'on_sign2', 'sign', 'text'),
        ('Next line (sign bottom)', 'on_sign2', 'sign_lo', 'text'),
        ('Remind label on its button', 'on_sign', 'sign_btn', 'text'),
        ('ARMED text on pill', 'on_armed', 'armed', 'text'),
        ('Demo marker text', 'on_caution', 'caution', 'text'),
        ('Sheet title, rows on sheet ground', 'ink', 'sheet', 'text'),
        ('Section labels on sheet ground', 'ink2', 'sheet', 'text'),
        ('Remove reminder link on sheet', 'link', 'sheet', 'text'),
        ('Stepper value (15 min) on white', 'lane', 'surface', 'text'),
        ('Primary button label', 'on_sign', 'sign', 'text'),
        ('ALERT AT label on stub', 'on_sign2', 'sign', 'text'),
        ('Flip icon on flip button', 'on_flip', 'flip', 'graphic'),
        ('Flip button vs route card', 'flip', 'surface', 'graphic'),
        ('Sea lane, stop dots vs card', 'lane', 'surface', 'graphic'),
        ('Row bell (unarmed) vs card', 'lane', 'surface', 'graphic'),
        ('Row bell (unarmed) vs selected row', 'lane', 'surface2', 'graphic'),
        ('Selected-row bar vs selected row', 'lane', 'surface2', 'graphic'),
        ('ARMED pill vs row', 'armed', 'surface2', 'graphic'),
        ('ARMED pill vs sign (stub)', 'armed', 'sign', 'deco'),
        ('Stepper icons on stepper', 'lane', 'sky', 'graphic'),
        ('Settings wheel on its button', 'ink', 'surface', 'graphic'),
        ('Line bullet vs card', 'bullet', 'surface', 'graphic'),
        ('Mark on line bullet', 'on_sign', 'bullet', 'graphic'),
        ('Remind button edge vs sign', 'sign_btn_edge', 'sign', 'graphic'),
        ('Demo marker edge vs ground', 'caution_edge', 'ground_top', 'deco'),
        ('Boat on water', 'on_sign', 'water', 'deco'),
        ('Foam line on water', 'foam', 'water', 'deco'),
        ('Middle dot on sign', 'dot', 'sign', 'deco'),
        ('Speed dash on ground', 'signal', 'ground_top', 'deco'),
    ]

FIXED = [
    # surfaces whose colors don't follow the theme
    ('Sheet scrim status bar', '#FFFFFF', '#5E6E83', 'text'),
    ('Small widget lit: Leave, 5:00, ferry', '#FFFFFF', '#084CB0', 'text'),
    ('Small widget lit: to Alameda Seaplane', '#CFE2FF', '#084CB0', 'text'),
    ('Small widget night: Leave, 5:00, ferry', '#EAF3FF', '#0B2342', 'text'),
    ('Small widget night: to Alameda Seaplane', '#9DB6D6', '#0B2342', 'text'),
    ('Small widget night: mark', '#7DB8FF', '#0B2342', 'graphic'),
    ('Lock Screen line 1-2 (worst wallpaper point)', '#FFFFFF', '#4B5563', 'text'),
    ('Lock Screen line 3 (worst wallpaper point)', '#C9CED6', '#4B5563', 'text'),
    ('Lock Screen circular on system pill', '#FFFFFF', '#5C6573', 'text'),
    ('Watch: app name', '#7DB8FF', '#000000', 'text'),
    ('Watch: destination chip', '#EAF3FF', '#14365E', 'text'),
    ('Watch: headline on tile top', '#FFFFFF', '#0F4AAE', 'text'),
    ('Watch: detail on black', '#FFFFFF', '#000000', 'text'),
    ('Watch: next on black', '#9DC4FF', '#000000', 'text'),
    ('Watch complication: 5:00', '#FFFFFF', '#1C2633', 'text'),
    ('Watch complication: mark', '#7DB8FF', '#1C2633', 'graphic'),
    ('Mac menu bar item (template, light)', '#111111', '#DADDE3', 'text'),
    ('Study board labels', '#4A5462', '#E6E9EE', 'text'),
]

def run(name, T, out, fails):
    out.append(f'\n#### {name}\n\n| Role | Foreground | Background | Ratio | Needs | |\n|---|---|---|---:|---:|---|')
    for role, fg, bg, kind in token_pairs(T):
        r = ratio(T[fg], T[bg]); need = NEED[kind]
        ok = r >= need
        if not ok: fails.append((name, role, r))
        flag = 'pass' if need and ok else ('decorative' if not need else 'FAIL')
        out.append(f'| {role} | `{fg}` {T[fg]} | `{bg}` {T[bg]} | {r:.2f} | {need or "—"} | {flag} |')

out, fails = [], []
run('Light', L, out, fails); run('Dark (night sea)', D, out, fails)
run('Light, increased contrast', LIC, out, fails); run('Dark, increased contrast', DIC, out, fails)
out.append('\n#### Fixed surfaces (widgets, Lock Screen, watch, menu bar, sheet scrim)\n\n| Role | Foreground | Background | Ratio | Needs | |\n|---|---|---|---:|---:|---|')
for role, fg, bg, kind in FIXED:
    r = ratio(fg, bg); need = NEED[kind]; ok = r >= need
    if not ok: fails.append(('fixed', role, r))
    out.append(f'| {role} | {fg} | {bg} | {r:.2f} | {need} | {"pass" if ok else "FAIL"} |')
print('\n'.join(out))
n = sum(1 for l in out if l.endswith('| pass |'))
print(f'\n<!-- checked {n} required pairs, {len(fails)} failures -->', file=sys.stderr)
for f in fails: print('FAIL', f, file=sys.stderr)
```
