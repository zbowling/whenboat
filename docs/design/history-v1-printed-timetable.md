# WhenBoat design system

> **Historical: the v1 design, kept as a record.** It was replaced by v3,
> "Sky panel" (2026-12-05); the current system is [README.md](README.md),
> and [history.md](history.md) says why. Nothing below describes the apps
> today.

A pocket ferry clock: somewhere between a handsome printed timetable and a
small nautical instrument. Type, alignment and whitespace carry it. One
accent. No glass card stacks, nautical clip art, map wallpaper, decorative
coordinates, gradients or perpetual animation.

## Decision: Study A, "printed timetable"

We drew two studies with identical, real-sized content (390×844 pt). See
[`studies/comparison.png`](studies/comparison.png). The source is
[`web/brand/studies/index.html`](../../web/brand/studies/index.html), and
`node web/brand/studies/shoot.mjs` renders it.

| | A · Printed timetable | B · Nautical instrument |
|---|---|---|
| Answer | Largest thing on screen, left-aligned, wraps naturally | Split across a dial ("LEAVE IN / 12 / min") |
| Route | Labelled FROM / TO, full names, never truncated | Centered and small, reads as decoration |
| Controls | Direction flip sits beside the route it changes | Two big pills compete with the answer |
| Character | Rules, small caps, one vermilion wake line | Ticks, arc and a filled dial |
| Large text | Reflows like prose | The dial breaks or must shrink |

**A is quieter. It survives large text and long names, and it reads like
something you would pin to a fridge.** Every platform implements A.

## Three levels of attention

1. **Headline**: `Leave in 12 min`. It is the only large type on screen.
2. **Detail**: `Leave work by 5:00 · 5:20 ferry`. The middle dot uses the accent.
3. **Next**: `Next option: leave 5:45`, in secondary ink.

The route block above the answer names both terminals with FROM and TO labels.
The direction flip is a 44 pt circular button inside that block. Settings is a
quiet icon at top-right, outside the reading path. A rule and the wake line
separate the answer from the upcoming rows. Below them come up to three
upcoming rows and a "Full timetable" link. A footnote states the assumptions,
e.g. "Evening · walk 15 min + 5 min margin · SF Bay Ferry timetable".

A small caption sits above FROM and shows which way is active and why:
`EVENING · AUTOMATIC` or `MORNING · UNTIL 10:00` after a manual flip. Outside
a commute window it reads `BROWSING`.

Every text string comes from the shared engine (see
[`../domain/leave-time.md`](../domain/leave-time.md)). Don't rephrase it in
UI code.

## Color

| Token | Light | Dark ("lit instrument on the evening crossing") | Use |
|---|---|---|---|
| `paper` | `#F4EFE4` | `#0D1522` | Background |
| `ink` | `#13223A` | `#EFE8D8` | Primary text, top rule |
| `ink2` | `#4B5870` | `#A3AEC0` | Secondary text, labels |
| `rule` | `#D9CFBC` | `#243049` | Hairlines, button outlines |
| `accent` | `#B33A26` | `#F07A5F` | Wake line, middle dot, armed bell, links on focus |
| `wash` | `#EAE3D4` | `#131D2E` | Pressed/selected row background only |

The accent is vermilion. Use it for one thing per screen region, and never for
body text below 17 pt.

Contrast, checked by WCAG relative luminance:

- On paper, light: ink is 13.9:1, ink2 is 6.3:1, accent is 5.1:1.
- On paper, dark: ink is 14.8:1, ink2 is 8.2:1, accent is 6.7:1.

Increased-contrast variants (the OS "Increase Contrast" / high-contrast
setting):

- Light: ink `#0A1424`, ink2 `#2E3A50`, rule `#9C907A`, accent `#8E2A1A`.
- Dark: ink `#FFFFFF`, ink2 `#D0D8E4`, rule `#5A6A88`, accent `#FF9A80`.

Status colors are not added. Cancellations and estimates are words, never
color alone.

## Type

Use the platform UI font: SF Pro on Apple, Roboto/system on Android, and the
`system-ui` stack on the web. Every number uses **tabular lining figures**:
`.monospacedDigit()`, `fontFeatureSettings = "tnum"`, and
`font-variant-numeric: tabular-nums`.

| Role | Size (pt/sp/px at default) | Weight | Notes |
|---|---|---|---|
| Headline | 64 | Bold | tracking −3.5 %, line height 0.98, wraps; Dynamic Type relative to Large Title; floor 40 on narrow widths |
| Detail | 21 | Medium | |
| Next | 17 | Regular | ink2 |
| Route stop | 19 | Semibold | Full official short name; wraps, never truncates |
| Route label | 11 | Semibold | Uppercase, tracking +12 %, ink2 |
| Table time | 17 | Semibold (selected) / Medium | |
| Footnote | 13 | Regular | ink2 |

All sizes scale with the OS text size. At the largest accessibility sizes,
the upcoming rows and footnote move below the fold, while the headline and
detail stay first.

## Space and shape

- 8 pt grid. The side gutter is 24 (16 at widths ≤ 360).
- Top rule is 1.5 pt `ink`. Hairlines are 1 pt `rule`.
- Buttons are 44 pt minimum targets, drawn as circles or text links. Don't
  use filled pills.
- There are no cards. Group content with rules and space.

## The mark and the icon

The logo is the owner-supplied mark in
[`web/brand/whenboat-wake.svg`](../../web/brand/whenboat-wake.svg), drawn on
a 100-unit grid. It is a ferry moving right: three cabin windows, a wake
swoosh carved into the hull, a raked funnel and one speed dash. The boat is
drawn in `ink`. The speed dash is the single `accent` (vermilion), which is
where the brand's one accent lives.

In the app UI the mark appears at about 40 × 20 pt beside the wordmark
"WhenBoat". The wordmark is the system font at semibold, with exact
capitalization.

`node web/brand/sync-assets.mjs` derives every icon from that one file, and
the outputs are committed:

- iOS light, dark and tinted
- the macOS plate sizes
- the watch circle
- the Android adaptive and monochrome icons and the status-bar silhouette
- the Play Store 512 px icon
- the favicon, touch and manifest icons
- the inline marks (`web/public/mark.svg`, the Apple `Mark` template image,
  and Android `whenboat_mark.xml`)

The icon is the navy boat on chart-paper ivory, or ivory on night navy for
dark. It has no text, no gradient and no border. The mark reads at 24 px.

The visual studies above were drawn before the owner's mark existed, so they
show an earlier placeholder silhouette.

## Motion

When the answer switches to a different sailing, it cross-fades once over 200
ms. With Reduce Motion it switches immediately. There's no splash screen,
nothing loops, and the boat never bobs. The countdown changes only on minute
boundaries, and no animation runs between them.

## Platform notes

- **iPhone**: one screen. The timetable is a sheet, and the direction flip is
  reachable one-handed.
- **iPad and Mac window**: two columns, with the answer on the left and the
  full timetable on the right. Both work with the keyboard: ⌘R refreshes, the
  space bar flips direction, and ⌘T focuses the timetable.
- **Mac menu bar**: shows `Leave 5:00`, or `12 min` while the data is fresh.
  The popover is the compact screen. A setting removes the menu bar item.
- **Widgets, Lock Screen and watch complications**: these surfaces can't
  promise minute updates, so they show the **absolute leave-by time** (`Leave
  5:00`). A minute countdown appears only in-app.
- **Android**: Material 3 components restyled with these tokens. The widget
  uses the same absolute leave-by rule.
- **Web**: the compact layout below 720 px, and the two-column layout above
  it.

## Screenshot matrix

Every key surface is captured at the same fixed moment: Monday 2026-12-07
16:48 PT, SF Ferry Building → Alameda Seaplane, using demo data marked
synthetic. Each is captured in light, dark, 24-hour and largest-text
variants. See [`../testing.md`](../testing.md).
