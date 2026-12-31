# Woodstock by WhenBoat

**A slim companion app for the Oakland Alameda Water Shuttle** (route
`77075`, one small yellow boat, MV Woodstock, a 7-minute ride, no Monday
service). It's a variant of the WhenBoat apps, not a fork. It uses the same
engine, fixtures, bundled timetable snapshot and API, and the shuttle keeps
working in the main WhenBoat app unchanged.

This page turns study **D, "Harbor night"** into a spec. It covers only what differs from the WhenBoat pages
([README](README.md), [tokens](tokens.md), [components](components.md),
[surfaces](surfaces.md), [motion and accessibility](motion-accessibility.md)).
Anything it doesn't mention is identical to WhenBoat.

![Study D "Harbor night": light, dark, Monday with no service, and the app icon](studies/woodstock/d-harbor-night-all.png)

Source: [`web/brand/studies/woodstock/d-harbor-night.html`](../../web/brand/studies/woodstock/d-harbor-night.html).
The token values in that file's `.light`/`.dark` blocks, and the
increased-contrast sets in its comment, are authoritative.

**Built on both platforms** from the shared code: the
Apple `Woodstock` target (iPhone and iPad) with its widget extension, and
the Android `woodstock` product flavor (`com.whenboat.woodstock`), plus
the icons (`make assets`, see [Icon](#icon)). What was verified, and on
what, is in [../testing.md](../testing.md#woodstock-by-whenboat); the
platform notes are in [../platforms/apple.md](../platforms/apple.md) and
[../platforms/android.md](../platforms/android.md). Not built: the ride line
(no engine string, see [Ride line](#ride-line)). Open owner decisions
are listed under [Pending owner decisions](#pending-owner-decisions).

## In one line

Navy and warm white, dark-first. **Yellow means one thing: the boat, and
when to leave for it.** In dark, only the answer number and the boat are
yellow. In light, only the boat is yellow, outlined in ink. Text is never
yellow on a light ground. The calm rules don't change: Helvetica only, one
surface besides the page, and one playful element, the boat on a single
wave.

## Names and words

| What | Value |
|---|---|
| Store name | `Woodstock by WhenBoat` |
| Home-screen name | `Woodstock` (`CFBundleDisplayName`, Android `android:label`) |
| Bundle / application id | `com.whenboat.woodstock` |
| Masthead | the mark + `Woodstock` + `by WhenBoat` |
| About | `Timetable data from San Francisco Bay Ferry.` and, right next to it, `Not affiliated with San Francisco Bay Ferry.` |

- No bird imagery, anywhere and ever. The name is the boat's name.
- No operator branding, logos, colors or typefaces.
- Rider-facing answer text comes from the engine, verbatim. The noun
  `ferry` stays in `5:26 ferry`, `Leave by 5:16 · 5:26 ferry` and the rest
  (whether to say `ferry` for the shuttle is an open decision).
- Woodstock adds only these fixed UI labels: `Towards Oakland`,
  `Towards Alameda`, the two [dock labels](#dock-labels) and the settings
  labels below. None of them is an answer string. The footer's
  `8 min to the dock` is the engine's (`footnote.toDock`; Apple
  `WoodstockFooter`, Android `Shuttle.kt` `footnoteLine`).

## How riders use it

The shuttle is rarely a commute: riders have no regular boat, and it runs
often enough that they catch whichever one comes.

What this means for design (guidance; nothing here is built unless it
says so):

- **The answer is "whichever boat comes next".** There is no "your boat"
  and no "usual" boat. Keep "usual" wording (for example `Past your usual
  leave time`) off Woodstock screens.
  **Not done (deferred):** the engine's rule-2
  note still reads `Past your usual leave time for the 5:04 ferry` in
  Woodstock, visibly and in the panel's spoken label, and the boat-progress
  track draws beside it on iPhone, iPad and Android. Changing it is an
  engine change, fixtures first, and waits on the wording (motion
  spec [§10.3 and question 8](studies/motion/spec-draft.md#103-prerequisite-engine-changes-before-any-track-fixture)).
- **Missing a boat is low-stakes.** The next one is about 20 minutes away.
  Motion and copy should feel relaxed: when you'd miss one, the next is
  simply there. No warning tone, no drama. In the boat-progress studies
  ([studies/motion/](studies/motion/)), Woodstock's track should make
  "boats keep coming" visible (for example the next boat already on the
  track behind) rather than counting down to one boat.
- **The next two or three departures matter more than one leave-by.**
  Rows and the widget's "next option" carry more weight than in WhenBoat.
  A medium widget showing the next few boats is a natural follow-up.
- **"From here" fits best.** Riders decide on the spot, so the location
  estimate ([../domain/travel-time.md](../domain/travel-time.md)) is
  especially useful in Woodstock. Built in Woodstock on iOS and
  Android: `Use my location`, asked on the first run and in Settings, and off
  until the rider turns it on.
- **Reminders are secondary.** Keep them (someone may still plan a
  specific boat), but don't push them.
- **Possible engine addition (open decision):** a frequency hint such as
  "every ~22 min" would need a new engine string pinned in the fixtures.
- **Store and listing copy** already avoid commute language for Woodstock;
  keep it that way.

## What's identical and what differs

**Identical, through the shared code (never a copy):** the engine and
every engine string; per-pair day status (`No boats today` on Mondays);
boards; reminders (plan, reconcile with re-key, `deliver` for a late OS
delivery, a confirmation only after the OS accepted); `rowDay` labels
under another day's rows; advisory selection and the banner component;
`DotSeparatedText` (the detail breaks at its dot and drops it there); the
type roles and sizes in [tokens.md](tokens.md#type); the answer panel's
geometry, wave path and boat placement; rows; the timetable; the reminder
sheet; notices; the [small moves](motion-accessibility.md#small-moves); Dynamic Type and font-scale
rules; the horn; the status-bar icon; the Demo markers.

**Differs:**

| Piece | WhenBoat | Woodstock |
|---|---|---|
| Palette | `bg panel ink ink2 blue rule` | `bg panel ink ink2 num boat edge sea rule` ([Tokens](#tokens)) |
| Masthead | mark + `WhenBoat` | mark + `Woodstock` + `by WhenBoat` ([Masthead](#masthead)) |
| Route choice | the trip picked for the rider, the FROM and TO pickers, the flip button | the side picked for the rider, and the [direction switch](#direction-switch); no pickers, no flip |
| Route block | 3 columns with `NEAR YOU · FROM` / `TO` captions and the flip | 2 columns, [dock labels](#dock-labels), [ride line](#ride-line) between the stops |
| Accent | `blue` for text and graphics | none for text: actions are `ink` semibold; `sea` is graphic only |
| Number | `ink` | `num`: yellow in dark, `ink` in light |
| Boat | `ink` mark, `blue` speed dash | yellow mark (`boat`) outlined in `edge`, speed dash in `sea` |
| Footnote | `24 min to the terminal + 5 min early · San Francisco Bay Ferry timetable` | `8 min to the dock + 2 min early` ([Footer](#footer)) |
| Widgets | follow light/dark | always the dark set ([Widgets](#widgets-and-lock-screen)) |
| Settings | [all its sections](components.md#settings) | the same without the Clock and the Mac's, with a time for each dock ([Settings](#settings)) |
| Surfaces | iPhone, iPad, Mac, menu bar, watch, Live Activity, Android tile and live update | iPhone, iPad, Android phone, home-screen and Lock Screen widgets ([Not in v1](#not-in-v1)) |

## Tokens

Names are the same on every platform. The page follows the system's
light/dark setting, as WhenBoat does. Whether Woodstock should default to
dark is an open decision, so don't add an appearance setting.

| Token | Light | Dark | Light, increased contrast | Dark, increased contrast | Use |
|---|---|---|---|---|---|
| `bg` | `#FFFFFF` | `#0B1626` | `#FFFFFF` | `#000000` | Page; text on the filled button |
| `panel` | `#EEF3F9` | `#13243B` | `#E8EEF6` | `#0B1626` | The one surface: the answer panel, the selected half of the switch, the reminder sheet's alert block, the widget background |
| `ink` | `#0B1626` | `#F3EEE3` | `#050B14` | `#FFFFFF` | Text, actions (semibold), glyphs, the masthead mark, the switch outline, the filled button |
| `ink2` | `#525C6C` | `#9DAABD` | `#3A4352` | `#C3CDDB` | Quiet text: `Leave here in`, unselected half, ride line, next line, middle dot, row leave-by, footer, gear, chevron |
| `num` | `#0B1626` | `#FFC93C` | `#050B14` | `#FFD34F` | The answer number and its unit only |
| `boat` | `#FFC93C` | `#FFC93C` | `#FFC93C` | `#FFD34F` | The boat on the wave (hull and funnel) |
| `edge` | `#0B1626` | none | `#050B14` | none | The boat's outline, light sets only |
| `sea` | `#4A78B8` | `#5E8DCC` | `#2C5A99` | `#8DB4E8` | Graphics only: the wave, the route line and dots, the boat's and the mark's speed dash, the Android notification accent |
| `rule` | `#E2E8F0` | `#22365A` | `#9FB0C6` | `#4C6A90` | Row hairlines |

Increased contrast is the same trigger as WhenBoat: iOS Increase Contrast
(`accessibilityContrast == .high`) and Android's `prefersHighContrast`.
Only the values change, never the layout.

Measured WCAG ratios (AA is 4.5:1 for text and 3:1 for large text and
graphics):

| Pair | Light | Dark | HC light | HC dark |
|---|---|---|---|---|
| `ink` on `bg` / `panel` | 18.2 / 16.3 | 15.7 / 13.5 | 19.7 / 16.9 | 21.0 / 18.2 |
| `ink2` on `bg` / `panel` | 6.8 / 6.1 | 7.7 / 6.6 | 10.0 / 8.5 | 13.1 / 11.3 |
| `num` on `panel` | 16.3 | 10.2 | 16.9 | 12.7 |
| `sea` on `bg` / `panel` (graphic) | 4.5 / 4.0 | 5.3 / 4.6 | 6.9 / 5.9 | 9.8 / 8.5 |
| `boat` on `panel` (graphic) | 1.4, so `edge` carries it: 16.3 on `panel`, 11.8 on `boat` | 10.2 | 1.3, `edge` 16.9 / 12.8 | 12.7 |
| `bg` on `ink` (filled button) | 18.2 | 15.7 | 19.7 | 21.0 |

`sea` is never text: 4.0:1 on the light panel is fine for a 2 pt line, but
not for words.

### Role mapping

Where the shared components take a color, Woodstock passes these:

| Element | WhenBoat | Woodstock |
|---|---|---|
| Lead `Leave here in` | `blue` | `ink2` |
| Number and unit (`12` `min`), `Leave now` | `ink` | `num` (only these; other headlines such as `No boats today` stay `ink`) |
| Detail | `ink`, middle dot `blue` | `ink`, middle dot `ink2` |
| Remind action and its bell (all three bell states) | `blue` | `ink`, semibold |
| Note and notice glyph ⓘ, the advisory `noService` glyph | `blue` | `ink` |
| Links: `Full timetable`, `Details`, `N other notices`, notice actions, `Remove reminder` | `blue` | `ink`, semibold; the `Full timetable` chevron is `ink2` |
| Row bell (armed) | `blue` | `ink` |
| Route line, dots | `blue`, line at 55 % | `sea`, at 100 % |
| Wave | `blue` at 70 % | `sea` at 100 % |
| Boat on the wave | `ink`, dash `blue` | `boat` with an `edge` outline, dash `sea` |
| Masthead mark | `ink`, dash `blue` | `ink`, dash `sea` |
| Primary button (`Set leave alert`) | filled `blue`, white text | filled `ink`, `bg` text |
| Settings tint (toggles, steppers, links) | `blue` | `ink` |
| Android notification accent (`setColor`) | `blue` | `sea` |

## The screen

Top to bottom, as in the study:

1. [Masthead](#masthead)
2. [Direction switch](#direction-switch)
3. [Route block](#route-block): the `You` line, the mode row, FROM, ride
   line, TO
4. In the route block, the `Getting there` mode row, while location is in use
   ([mode-picker.md](mode-picker.md#woodstock): the same row as WhenBoat's,
   in Woodstock's roles: the chosen capsule `panel` with an `ink` ring and
   glyph, the others `ink2`; on iPhone, iPad and Android)
   WhenBoat's [two ends of the trip](arrive-by.md) are left out.
5. Advisory banner, when there is one (as in
   [components.md](components.md#notices-after-a-cancellation-and-similar), colors from the role table)
6. Answer panel (identical structure; colors from the role table)
7. Up to three rows, then `Full timetable`
8. [Footer](#footer)

Spacing. The new pieces use the study's spacing, and everything from the
answer panel down keeps [tokens.md](tokens.md#space-and-shape)'s, so the
shared components stay unchanged:

- Masthead as WhenBoat's (44 tall). Masthead → switch 16, switch → route
  24, route → panel 24 (WhenBoat's route → panel is 34). The mode row is inside the route block, 8 above
  FROM's dock. A banner sits between the route and the panel with WhenBoat's spacing. At accessibility text sizes the switch
  stays on top, and the dock route, with the row in it, follows the panel.
- The switch has the panel's 16 pt side margins, so it lines up with the
  panel's edges. The route block uses the 24 pt gutter (16 at widths
  ≤ 360).
- Inside the panel, and panel → rows → link → footer: as tokens.md (panel
  padding 24 top, 22 sides; panel → rows 14; rows → link 16). The study
  draws a few points tighter (22 top, 14 above the wave, 12 and 6 below);
  tokens.md wins so the panel component is reused as is.

### Masthead

- The WhenBoat mark at 34 × 17, hull and funnel `ink`, speed dash `sea`
  (Apple `WhenBoatMark(boat: ink, dash: sea)`; Android `Mark()` with the
  dash recolored to `sea`). Decorative, hidden from assistive tech.
- 8 pt, then `Woodstock` in 17 bold `ink`, tracking −0.2 pt.
- 6 pt, then `by WhenBoat` in 13 regular `ink2`, on the wordmark's first
  baseline.
- Nothing trailing: Settings is a tab, as in WhenBoat.
- Accessibility: `Woodstock by WhenBoat` is one element with the header
  trait. Caps at Dynamic Type xxxLarge, as WhenBoat's masthead does. At
  320 pt wide it still fits on one line.

### Direction switch

A two-way segmented control, in place of the route pickers and the flip.

| Segment | From | To |
|---|---|---|
| `Towards Oakland` (leading) | `alameda-bohol-circle` | `jack-london-water-shuttle` |
| `Towards Alameda` (trailing) | `jack-london-water-shuttle` | `alameda-bohol-circle` |

The direction is defined by terminal ids, never looked up from a label.

**Look.**

- 44 tall (48 dp on Android), with 16 pt side margins. Two equal halves,
  no track and no divider.
- **Selected half:** a capsule (corner radius = half its height) filled
  with `panel`, with a 1.5 pt inside stroke in `ink`. The label is 16 bold
  `ink`. The outline carries the contrast on both grounds.
- **Unselected half:** no fill and no stroke. The label is 16 medium `ink2`.
- Pressed: the platform's default highlight only. Keyboard focus: the
  platform focus ring around the half.
- Labels never truncate. They scale with Body. Inside its half a label
  wraps to two lines and the switch grows. From AX1 up, the halves stack
  (`Towards Oakland` on top), each full width and at least 44 tall, the
  selected one still a capsule.

**Behavior.**

- The selected half is the trip's FROM: `chooseTrip` over the two docks
  ([commute-model.md section 6](../domain/commute-model.md#6-woodstock-do-i-wrap-up-quickly)).
- Tapping the unselected half selects it at once. Tapping the selected half
  does nothing. The capsule slides to the other half (at once with Reduce
  Motion, and where the halves stack).
- Switching updates the route block, the answer, the rows, the footer (the
  time to the new FROM dock), the advisory banner and the widgets (reload
  their timelines). Armed reminders are untouched; they belong to their
  sailing.
- **Remembered on device.** The last choice is stored locally where the
  widgets can read it: the app group's `UserDefaults` on Apple, and the
  app's preferences, which the widget provider also reads, on Android. It's
  never sent anywhere and never in a URL or telemetry. Reset clears it.
- First launch, and after Reset: the app asks `Which side are you on?`. Until
  that or a trip decides, the direction is `Towards Oakland`.
- Hardware keyboard (iPad): Space switches direction (WhenBoat's flip
  key). ⌘T, ⌘R and Esc are as in WhenBoat.

**Accessibility.** It must announce as a segmented control or tab row with
its selected state, not as two plain buttons.

- **Apple:** draw it yourself, and give the container
  `.accessibilityRepresentation { Picker("Direction", selection: $direction) { … }.pickerStyle(.segmented) }`
  bound to the same state, so VoiceOver treats it as a native segmented
  control: label, `Selected` on the chosen half, its position (`1 of 2`),
  and double-tap to select. *As built:* this applies up to the default
  text sizes. From AX1, when the halves stack, the container instead
  represents them as a tab row of the two drawn halves, so each
  accessibility frame matches its drawn half (a stacked segmented Picker
  put both side by side). Whether VoiceOver announces the tab-row trait
  is not checked on a device, and this choice is an open decision.
- **Android:** `Row(Modifier.selectableGroup())`, and on each half
  `Modifier.selectable(selected = …, role = Role.Tab, onClick = …)` with a
  48 dp minimum. TalkBack announces the label, `Selected` on the chosen half,
  and `Tab`.
- Verify the exact announcement on a device with VoiceOver and TalkBack, and
  record it in `docs/platforms/*.md`. Reading order: masthead, switch, route,
  banner, panel, …

### Route block

The WhenBoat transit route, with no captions and no flip.

- A 2-column grid: line (18) | stops (flex), 12 pt column gap, 24 pt gutter.
- **Line:** a 2 pt dashed `sea` stroke at full opacity between the dots.
  FROM is a 12 pt hollow dot (2.5 pt `sea` ring, filled with `bg`); TO is a
  12 pt filled `sea` dot. The dots center on the first and last stop lines.
- **Stops:** the [dock labels](#dock-labels), 17/1.25 medium `ink`. They
  wrap and never truncate.
- **Ride line** between them: `7 min ride`, 13/18 regular `ink2`, 3 pt
  above and below.
- No `FROM` / `TO` labels.
- **Journey line:** as WhenBoat's
  ([components.md](components.md#the-journey-line)):
  the engine's `You · 0.3 mi away · 6 min walk` above FROM with a dimmed
  You dot and a dotted leg (`ink2`), and the dots fading out after TO
  (`sea`). The ferry dash between the docks stays at full strength, so it
  never reads as the dotted walk leg. `to the dock` for the rider's own
  minutes. Hidden at the dock (the panel says `You're at the dock`). With
  a line, the one route element's FROM part is the engine's `spokenFrom`,
  given the same FROM wording as `from` (`From Alameda Landing, Alameda
  Bohol Circle Dock, 0.3 miles away in a straight line, 6 minutes' walk`).
- **Directions to the dock (built on Apple and Android 2026-12-08,
  [directions.md](directions.md)):** WhenBoat's button, the same glyph and
  rules: at the right end of the You line, else after the FROM dock's label on
  its first line. It routes to the FROM dock's travel-table point
  (`alameda-bohol-circle`, `jack-london-water-shuttle`), and its label
  uses the official name (`Directions to Alameda Bohol Circle Dock`). Its
  own focus stop, after the route's one element (the route stays one
  element, so it can't come between FROM and TO as in WhenBoat). iPhone
  and iPad as WhenBoat's: `Open directions in` and the remembered choice,
  and `Directions open in` last in Settings → Your timing (with another
  map app installed). Android: the same placements and the WhenBoat
  chain (Robolectric only).
- **Accessibility:** one element: `From Alameda Landing, Alameda Bohol
  Circle Dock, to Jack London Square, Jack London Square Water Shuttle
  Dock. 7 minute ride.` The official names come from the terminal catalog's
  `name`. At AX1 and up, the route block moves below the answer panel and
  the switch stays above it, because the switch decides what the answer is.
  The route caps at AX2, as WhenBoat's does.

#### Dock labels

Riders, the operator's own shuttle timetable and the design call
the docks by their places, so the visible labels are:

| Terminal id | Visible label | Official name (data, spoken after the label) |
|---|---|---|
| `alameda-bohol-circle` | `Alameda Landing` | `Alameda Bohol Circle Dock` |
| `jack-london-water-shuttle` | `Jack London Square` | `Jack London Square Water Shuttle Dock` |

- The table is Woodstock configuration, one table per platform, keyed by
  terminal id. If the catalog ever lacks one of these ids, show the
  catalog's `name` for that terminal. Never invent a label.
- **Use the dock labels in:** the route block, the timetable subtitle
  (`Alameda Landing → Jack London Square`), the reminder sheet's From and
  To rows, the settings labels and the widgets' destination.
- **And in the reminder's words** (waiting for the owner's approval:
  [Pending owner decisions](#pending-owner-decisions)): the
  sheet's alert card (`Alameda Landing → Jack London Square · 5:26 PM ferry
  · …`), the leave alert's body (`Leave now for the 5:26 PM ferry from
  Alameda Landing to Jack London Square.`) and a moved alert's notice. The
  engine still fills its own templates; the app plans the reminder on the
  board with the dock labels as the terminals' short names (Apple
  `DepartureBoard.named(AppConfig.terminalLabels)`, Android
  `variantNamedBoard`), so the card never contradicts the rows above it.
  Ids and the official names stay the data's. Other engine text (Siri's
  route line, docs/domain/siri.md) keeps the data's short names. Advisory
  text stays the owner's words, verbatim.

#### Ride line

`7 min ride` is timetable data, never a hard-coded 7.

- **Value:** the sailing's scheduled arrival at TO minus its scheduled
  departure at FROM, in whole minutes (`scheduledArrival −
  scheduledDeparture` on the board's sailing). Use the answer's sailing. If
  the answer has none today (`No boats today`, `No more boats today`), use
  the sailing named in the `Next: …` detail. With neither, or without an
  arrival time, leave the line out. The spoken form is `7 minute ride`.
- **Not built.** Invariant 2 says rider-facing strings come from the
  engine, and no engine function makes this one. It needs
  a ride label in the engine, pinned in `service/fixtures/` (for example
  beside `rowDays` in `labels/cases.json`), on all three engines before
  any UI shows it. Until then, the route block shows no ride line.

### Answer panel, rows and the timetable link

Structure, type, geometry and states are as in
[components.md](components.md#answer-panel); colors come from the role table
above.

- The wave runs edge to edge in `sea` at 2 pt, the same path and box as
  WhenBoat's.
- **The boat** is the WhenBoat mark at 40 × 20, placed exactly as WhenBoat's
  boat (tokens.md). Hull and funnel are filled with `boat`; the speed dash
  is `sea`. In the light sets, hull and funnel (window cut-outs included)
  get a 2.4-unit `edge` stroke in the mark's 100-unit grid (about 1 pt at
  40 pt wide), with round joins. In dark there is no outline. Apple:
  `MarkShape` filled, then stroked. Android: `Mark()`'s recolor, adding a
  stroke on those two paths (`strokeLineWidth` 2.4, `StrokeJoin.Round`).
- Rows: as WhenBoat's, with `rowDay` under another day's times, except on
  a day the pair has no trips, which shows none (see [States](#states)).
  With no time to leave in any row, as at the dock, the `Leave` column is
  left out ([components.md](components.md#rows)).
  The selected row's leave-by is medium `ink`. The armed bell is `ink`.
  A tap on a later shuttle shows it in the panel, as in WhenBoat
  ([leave-time.md](../domain/leave-time.md#a-picked-sailing)). `Show on
  Lock Screen` stays on the next shuttle.
- `Full timetable`: 16 semibold `ink`, then an 8 × 13 chevron in `ink2`, in
  a 44 pt target.

### Footer

`8 min to the dock + 2 min early`: 12/1.4 regular `ink2`, tabular figures,
broken only at a dot (`DotSeparatedText`).

- `8` is the rider's time to the **FROM** dock of the selected direction
  (Towards Oakland uses the time to Alameda Landing), and `2` is
  `Arrive early`. Both come from Settings.
- Synthetic data appends WhenBoat's marker: `8 min to the dock + 2 min
  early · Demo timetable`. With delays and cancellations on,
  `· Data provided by 511.org` is appended as in WhenBoat.
- How this differs from WhenBoat's footnote: `to the dock` rather than `to the
  terminal`, and no `San Francisco Bay Ferry timetable` segment. An estimate
  names its way in both (`15 min bike ride from here + 2 min early`). The attribution lives in About (see
  [Pending owner decisions](#pending-owner-decisions)).
- The footer comes last in the scroll content, at least 16 pt below the
  link, and sits at the bottom of the safe area when the screen is taller
  than the content.

### States

All engine strings, verbatim. No new strings and no new layouts.

| When | Panel |
|---|---|
| A boat is catchable | `Leave here in` / `12 min` / `Leave by 5:16 · 5:26 ferry` / `Next option: leave 5:38` / `Remind me to leave` |
| Under a minute | `Leave now` (40 bold `num`) |
| Monday, and any day the pair has no trips (the engine's `noServiceToday`) | `No boats today` / `Next: tomorrow 7:20 AM ferry · leave by 7:10 AM`, as in study D: **no rows and no `Remind me to leave`**, and 30 pt between the words and the wave (`.quiet .wave` in the study). The switch, route block, `Full timetable ›` and footer stay. This is Woodstock only: WhenBoat keeps its rows in every state. |
| After the last boat | `No more boats today` / the `Next: …` detail / `Last boat today was …` / `Remind me to leave` for the next morning's shuttle (on iPhone with its Lock Screen link, as for a catchable boat). Built on both apps; open question J in [commute-model.md](../domain/commute-model.md). |
| Expired, unverified | `Timetable expired`, `Timetable unverified`, with their details. Never `No boats today`. |
| Too far from the dock to walk or bike, near departure | `Departs in 22 min` / `Then …`, `Too far to walk from here` in the footnote, rows with the departure only (Woodstock leaves arrivals out), as in WhenBoat ([travel-time.md](../domain/travel-time.md#too-far-from-here)). |
| Demo data | as above, plus `· Demo timetable` in the footer |

An advisory on route `77075` (for example `Woodstock is out of service
today…`) shows as the banner above the panel and never changes the
answer, rows or reminders ([advisories.md](../domain/advisories.md)). On
Mondays it still shows, through Sunday's route id.

### Timetable, reminder sheet, notices

As in [components.md](components.md), with these changes:

- **Timetable:** title `Timetable`, subtitle `Alameda Landing → Jack London
  Square` (dock labels, in the selected direction), and no route picker.
  Section headers and `dateLine` lines come from the engine (`No boats
  today`, `No boats on Mon`). It's a sheet on iPhone and Android phones, and
  the right-hand column on iPad. Towards Oakland only, a row whose shuttle
  connects with the Oakland ferry gets the engine's line under it (`For the
  8:00 AM ferry to San Francisco`) in `ink2`, never yellow, and the engine's
  note (`WhenBoat's connections, from the timetable. Not guaranteed.`) sits
  once at the top of the list. No glyph (open question Q15). Rules:
  [connections.md](../domain/connections.md).
- **Reminder sheet:** From and To use the dock labels. The steppers are the
  saved time to the FROM dock and the margin. The alert block is on
  `panel`; its time is 40 bold `ink`, not `num`, because the yellow belongs
  to the main answer. The primary button is filled `ink` with `bg` text;
  `Remove reminder` is `ink`.
- **Notices and the advisory banner:** glyphs in `ink`, actions and
  `Details` / `N other notices` in `ink` semibold, attribution in `ink2`.

### First launch

After `Which side are you on?`: the shuttle's alerts, yes or no, then
`Help improve WhenBoat?`. No routes to pick or pin, and no clips. A rider who
updated gets one small sheet that offers the alerts
([flows/welcome.md](../flows/welcome.md)).

### Settings

A platform-native grouped form (SwiftUI `Form` / Material 3 list) with
`ink` as the tint and no custom chrome. The sections and their order are
[WhenBoat's](components.md#settings), from the same code. What differs:

1. **Your timing:** `Time to Alameda Landing`, `Time to Jack London Square`
   (minute steppers) and `Arrive early`, whose
   default is **2** in Woodstock while WhenBoat's is 5
   (`constants.buffer.woodstockDefault`; commute-model.md "Arrive early
   defaults to 5" and question 21). A stored 0 becomes Woodstock's 2 once
   (question 20); any other stored value is kept.
2. **Leave alerts, Route alerts and Help improve WhenBoat:** as in WhenBoat,
   without `On my way` and the rough distance. iPhone and iPad also have the
   Siri tip, with no Shortcuts link.
3. **Display:** no Clock. The 24-hour clock follows the system.
4. **Privacy:** the privacy policy link, on Android too. The
   anonymous route-count switch appears only in a build with telemetry on
   (off in v1, [../privacy/telemetry.md](../privacy/telemetry.md)).
5. **About:** `Woodstock by WhenBoat` and the version; the timetable, with
   the last date it is verified through, its version and `Update now` with how
   the last try went, [as in WhenBoat](components.md#settings);
   `Timetable data from San Francisco Bay Ferry.` followed directly by `Not
   affiliated with San Francisco Bay Ferry.`; then terms, licenses and
   support, the same pages as WhenBoat. The date is the shuttle operator's
   own, never another operator's or the whole timetable's, and no other
   operator is named.
6. **Reset:** as WhenBoat's. It also clears the trips it remembers, the
   remembered direction and both dock times, and its words name the
   trips.

**As built.** Both apps' timing section is
WhenBoat's trip-model one, in Woodstock's words, so `Getting there` offers
the same options as WhenBoat (and so does the mode row on the main screen,
under the same rule, writing the same setting):

- **Apple:** `apple/Woodstock/Views/WoodstockSettingsView.swift` shows
  WhenBoat's `TimingSettingsSection(companion: true)` (listed in
  Woodstock's `sources` in `apple/project.yml`). A new `Getting there`
  option reaches Woodstock automatically.
- **Android:** `WoodstockSettingsScreen.kt` shows WhenBoat's
  `TimingSection` (`ui/TripSettings.kt`). A new option reaches Woodstock
  automatically there too.

Adding a mode: [guides/travel-mode.md](../guides/travel-mode.md).

### iPad

The same as WhenBoat on iPad. In regular width, the left column (max 480)
holds the masthead, switch, route, banner, panel, rows, link and footer, and
the timetable fills the right column. The banner sits above the answer
column only.

## Widgets and Lock Screen

**Always the dark set, in both appearances:** `panel` background, `num`
yellow number, `ink` warm-white text, `ink2` quiet text, a `sea` wave and
the yellow boat with no outline. With Increase Contrast, use the dark
increased-contrast set where the platform can resolve it (Apple). Text
comes from the engine's glance strings (`service/fixtures/glance/cases.json`)
and is rendered verbatim; the joins and labels are Woodstock's own, as
listed. Advisory banners never appear on these surfaces.

The widgets show the side the app last chose (the trip decision's current
leg), else the remembered direction. They have no direction setting of their
own and no flip button.

| Family | Content |
|---|---|
| Small (iPhone, iPad, Android) | `Leave` (15 medium `ink2`), `5:16` (52 bold `num`), `5:26 ferry` (15 medium `ink`), `Towards Oakland` (13 `ink2`; this replaces WhenBoat's `to …` line). The wave runs along the bottom edge, with the boat from 120 pt wide. |
| Medium (iPhone, iPad, Android) | the small layout on the left; on the right the route in the route style (FROM and TO dock labels, plus the ride line once the engine has it) and `Next option: leave 5:38` |
| Large (iPad) | the medium layout, then the next four rows, with `rowDay` under another day's times |
| Lock Screen rectangular (iOS) | `Leave 5:16` (bold), `5:26 ferry · Jack London Square` (TO dock label; `5:26 ferry` alone when that doesn't fit), then the engine's next line, or the zone note, or `Demo timetable` |
| Lock Screen inline (iOS) | `Leave 5:16 · 5:26 ferry` (`· Demo` with demo data) |
| Lock Screen circular (iOS) | `LEAVE` over `5:16` (`DEMO` under it with demo data) |

- **No time to the dock:** `Departs at 5:26` over `Towards Oakland`. The Lock
  Screen's circular family is then `DEPARTS` over `5:26`.
- **Other states** follow [surfaces.md](surfaces.md): the title is the
  engine's headline (`No boats today`), then its detail. There's no ferry
  line, so no dayless `7:20 ferry` ever appears.
- **Apple rendering modes.** The Lock Screen accessory families render in
  the system's vibrant mode, so the palette doesn't apply there. In
  full-color home-screen widgets, force the dark scheme
  (`.environment(\.colorScheme, .dark)`) on the widget's content and
  background. In the accented rendering mode (tinted or clear Home Screen
  appearances), mark the number and the boat `widgetAccentable()` and let
  the system color the rest.
- **Android** phones have no Lock Screen widgets, so Android ships the
  small and medium home-screen widgets only.
- **Android RemoteViews.** RemoteViews resolve colors from resources, so
  the widget needs its own always-dark names. Recommended: the shared
  layouts reference `@color/widget_bg`, `widget_panel`, `widget_ink`,
  `widget_ink2`, `widget_num`, `widget_sea` and `widget_rule`.
  `src/main/res/values/colors.xml` defines them as aliases of the WhenBoat
  colors (`widget_num` → `@color/ink`, `widget_sea` → `@color/blue`), so
  WhenBoat renders exactly as before. `src/woodstock/res/values/colors.xml`
  defines them as the dark hexes above, in `values/` only, so they hold in
  both appearances. Like WhenBoat's widget, it uses the dark set rather than
  the increased-contrast one.
- **Gallery copy:** the same as WhenBoat's (`Leave for the ferry`), with
  the description `When to leave for the ferry, from the timetable on this
  device.` until the noun is decided.

## Notifications and sounds

- The title and body come from the engine, verbatim: `Time to leave for
  the ferry` / `Leave now for the 5:26 PM ferry from Alameda Landing to
  Jack London Square.` The docks have their [labels](#dock-labels).
- The horn is WhenBoat's (`web/brand/horn/` →
  `apple/WhenBoat/Resources/horn.caf`, `android/app/src/main/res/raw/whenboat_horn.wav`).
  It isn't copied again: the Woodstock target references the Apple file,
  and the Android flavor inherits `src/main`.
- Status-bar icon: WhenBoat's `ic_stat_whenboat`, the same boat. Android's
  notification accent color is `sea`.

## Icon

A yellow boat on a single wave, on the dark `panel` navy, at the same
scale as the WhenBoat icon, so the two read as siblings. No bird and no
text.

![Woodstock icon, 1024 master](../../web/brand/icons/woodstock-icon-1024.png)

- **Source:** [`web/brand/woodstock-harbor.svg`](../../web/brand/woodstock-harbor.svg),
  a 100-unit grid with parts named `tile`, `sea`, `boat` (`hull`, `funnel`,
  `wake`). It redraws study D's app-icon panels: the study's wave, windowed
  so a crest sits at the center (x 50, y 65.6), stroked 2.78 units in dark
  `sea` `#5E8DCC` and drawn past both edges. On it sits the WhenBoat mark
  verbatim, scale 0.811, with the hull's center (mark x 50.5) on the crest
  and the keel resting on the stroke. The hull and funnel are `#FFC93C` and
  the speed dash is `#5E8DCC`. The tile is `#13243B`. Boat and wave
  together are centered, and the boat spans about 73 % of the tile's width.
- **Generator:** `make assets` (`web/brand/sync-assets.mjs`). It refuses a
  source whose boat isn't the mark from `whenboat-wake.svg`, so the sibling
  icons can't drift apart. Edit the SVG, run `make assets`, and never edit
  the outputs.
- **Variants:**

| Output | What |
|---|---|
| `web/brand/icons/woodstock-icon-1024.png` | Master for store listings and docs |
| `apple/Woodstock/Resources/Assets.xcassets/AppIcon.appiconset/icon-ios-1024.png` | iOS and iPadOS, any appearance: the navy tile |
| `…/icon-ios-1024-dark.png` | Dark: the same opaque navy tile, on purpose. D is designed dark-first and the icon is the same on every wallpaper, as the study shows. |
| `…/icon-ios-1024-tinted.png` | Tinted: transparent, the boat white and the sea `#8C8C8C`, so the boat stays brightest after the system's tint |
| `apple/Woodstock/Resources/Assets.xcassets/Contents.json`, `AppIcon.appiconset/Contents.json` | The catalog. iOS only: no Mac or watch sizes in v1. |
| `android/app/src/woodstock/res/drawable/ic_launcher_background.xml` | A solid `#13243B` |
| `android/app/src/woodstock/res/drawable/ic_launcher_foreground.xml` | The 100-unit tile mapped onto the 72 dp a mask shows (scale 0.72, offset 18), with the wave running past the 108 dp canvas. The whole boat stays inside the 66 dp safe circle (bow at 26 dp from center, stern dash at 29). |
| `android/app/src/woodstock/res/drawable/ic_launcher_monochrome.xml` | Themed icon (Android 13+): boat and wave in one color |
| `android/app/src/woodstock/res/mipmap-anydpi-v26/ic_launcher.xml`, `ic_launcher_round.xml` | The adaptive icon. The names match `src/main`, so the flavor overrides WhenBoat's icon and the manifest's `@mipmap/ic_launcher` needs no change. |
| `android/store/woodstock/play-icon-512.png` | Play listing icon |

Checked: the asset catalog compiles with `actool` (iPhone and
iPad, iOS 18) with no warnings, the Android resources compile with `aapt2`
36.1.0, and a render beside the study's icon panel matches it. WhenBoat's
generated files stayed byte-identical (42 files, SHA-256 before and after).
The icons have been seen on the iPhone 17 simulator's Home Screen
(`docs/screenshots/woodstock/ios/home-screen-icon-dark.png`) and in the
Android launcher's widget picker on the API 36.1 emulator, not on a
physical device.

## Live boats

Three tabs under the screen, as in WhenBoat: `Next boat` (everything above),
`Live boat` and `Settings`. The Live boat tab is WhenBoat's Live boats
([state.md](../state.md)), narrowed to this route:

- On iPhone, iPad and Android the map opens in 3D on the
  [miniature Bay](studies/bay/README.md#on-iphone-ipad-mac-and-android), at the
  estuary. 2D is one tap away.
- The map shows the two docks, under their [dock labels](#dock-labels),
  and opens fitted to them, and to the rider too with location on
  ([where the map opens](studies/bay/README.md#where-the-map-opens)). The button that zooms back out reads
  `Both docks`.
- One boat runs the route, so there is no list. The panel's title is the
  boat: its picture, name and what it is doing, then the status line and
  the footnote. A tap on it centres it on the map, and there is no ✕ or
  marked row. The words speak of `the boat`.
- The boat is MV Woodstock wherever it reports from, or another boat that is
  sailing between the two docks or tied up at one of them with no sailing (a
  boat running in its place).
- Under the footnote the boat shows large,
  [on the water](components.md#boat-on-the-water), over what it carries, the
  year it began service and what its name means. The title then has no small
  picture. With the sheet part open, the boat is partly below its edge.
- When two or more of those boats report at once, the panel is a list under
  `Live boats`, with one kind of row and no route headings.
- With no boat reporting, the title is `Live boat` and the panel says
  `The boat isn’t reporting right now.`
- On a phone the sheet rests at 30 % of the screen part open (WhenBoat's
  list, 42 %). On a wide screen the panel is a card as tall as its words.
  At accessibility text sizes (Android: a font scale of 1.5 or more) the
  title scrolls with the rest.
- Picking the boat centres it; the view is already close, so it doesn't
  zoom in.
- The same request, timing and attribution line as WhenBoat's tab. No tab
  bar shows under the first-run ask.

Code: `one` in Apple's `LiveBoatsView` and Android's `LiveBoatsScreen`;
Apple `LiveBoatsView(scope:)` with `Woodstock.liveBoats`
(`LiveBoatsScope` in `WhenBoatKit/Vessels.swift`); Android
`variantLiveBoats` in the flavor's `VariantUi.kt` (`LiveBoatsScope` in
`data/Vessels.kt`).

## Not in v1

Apple Watch and complications, the Mac app and menu bar, the Live Activity
and Dynamic Island, the Android live update, the Quick Settings tile,
Control Center controls, app shortcuts, a web board, and plan-ahead (more of
tomorrow in the evening, an open decision for both apps). Don't add
them through shared code either. Gate WhenBoat-only surfaces off in the
Woodstock target and flavor.

**Siri:** two App Shortcuts, "When's the next
shuttle in Woodstock?" and "Remind me for the next shuttle in Woodstock",
with Woodstock's own `AppShortcutsProvider`. Their words are the engine's
(`Voice.shuttle`, `Voice.reminded`, [../domain/siri.md](../domain/siri.md)):
the data's short names and the noun `ferry`, as every engine string here.
No controls. Built (`Woodstock/Intents`): spoken only, no snippet (no new
layouts), a `SiriTipView` in Settings above Display, no app-name synonym
(open question in siri.md). The remind shortcut asks `Which way are
you going?` between the two ways (Siri's own chooser, no new layout),
since the way the app shows is only where the rider went last.

The next shuttle's Live Activity and Android live update (live-activity.md
decision 13a, "Woodstock: the next shuttle") are built in the shared code
but **off**: `LiveFeatures.woodstockCountdown` (WhenBoatKit) and
`LiveFeatures.WOODSTOCK_COUNTDOWN` (Android) are false, the Woodstock
target has no `NSSupportsLiveActivities`, the flavor manifest removes
`POST_PROMOTED_NOTIFICATIONS`, and neither app offers `Show on Lock Screen`
(`testShowOnLockScreenIsOffInWoodstock`, `woodstocksCountdownIsOffUntilApproved`
on both). Turning it on is open decision 13a below; On my way trips
with location stay Later (13b).

## Pending owner decisions

These are noted here and not decided:

- **The noun `ferry`** in engine strings for the shuttle (`5:26 ferry`,
  `Time to leave for the ferry`) and in the widget gallery copy. Until it's
  decided, keep the engine's wording.
- **Light or dark by default.** Woodstock follows the system setting.
- **The name** (`docs/release/checklist.md`, "Woodstock" name) and **no
  operator endorsement** (the About line covers the app side).
- **Attribution placement.** WhenBoat's footnote names the operator; the
  Woodstock footer doesn't, and the attribution sits in About.
- **Dock labels in the reminder's words: the approach.** The apps plan the
  reminder on a board `named` with the dock labels, so the alert card
  matches the From and To rows, with no engine change and no fixture case.
  The other route is the engine taking a terminal's display label, pinned
  in `service/fixtures/build.mjs`.
- **Dock labels in Siri's words** (`When's the next shuttle`): they keep the
  data's short names.
- **The next shuttle on the Lock Screen** (live-activity.md decision 13a,
  recommended "once WhenBoat's is proven on a device"): built, off. If
  approved: flip both `LiveFeatures` switches, add `NSSupportsLiveActivities`
  back to the Woodstock target and `POST_PROMOTED_NOTIFICATIONS` back to the
  flavor, update this page's [Not in v1](#not-in-v1) and Surfaces rows and
  `docs/privacy/inventory.md`'s Woodstock rows, and record the Woodstock
  states in both screenshot runs. Already the same on both platforms:
  alerts never start it (only `Show on Lock Screen` under the answer).
  Still different, to align before turning it on: Android's link doesn't
  turn into `Remove from Lock Screen`, has no 8-hour limit and is hidden on
  a day with no service; iOS's toggles and stops at 8 hours.
- Follow-ups not in v1: a medium widget showing both directions at once,
  and a per-widget direction.

## Paths for implementers

| What | Path |
|---|---|
| Icon source (edit this) | `web/brand/woodstock-harbor.svg` |
| Generator (`make assets`) | `web/brand/sync-assets.mjs`, the "Woodstock by WhenBoat" section |
| Apple asset catalog of the Woodstock app target | `apple/Woodstock/Resources/Assets.xcassets` (AppIcon only; set `ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon`) |
| Android flavor resources | `android/app/src/woodstock/res/` (`drawable/ic_launcher_*.xml`, `mipmap-anydpi-v26/ic_launcher*.xml`) |
| Play icon | `android/store/woodstock/play-icon-512.png` |
| Icon master | `web/brand/icons/woodstock-icon-1024.png` |
| Reused as is, no copies | the mark (`WhenBoatUI/MarkPaths.swift`, `res/drawable/whenboat_mark.xml`), `ic_stat_whenboat.xml`, the horn, the timetable snapshot |
| Approved study | `web/brand/studies/woodstock/d-harbor-night.html`, `docs/design/studies/woodstock/d-harbor-night-*.png` |

<!-- files -->

## Code that follows this page

- **Apple:** [FixedPair.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/FixedPair.swift), [Mark.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/Mark.swift), [SceneSupport.swift](../../apple/WhenBoat/App/SceneSupport.swift), [Woodstock.swift](../../apple/Woodstock/Shared/Woodstock.swift), [WoodstockApp.swift](../../apple/Woodstock/App/WoodstockApp.swift), [WoodstockIntents.swift](../../apple/Woodstock/Intents/WoodstockIntents.swift), [WoodstockScreen.swift](../../apple/Woodstock/Views/WoodstockScreen.swift), [WoodstockSettingsView.swift](../../apple/Woodstock/Views/WoodstockSettingsView.swift), [WoodstockWidget.swift](../../apple/WoodstockWidgets/WoodstockWidget.swift)
- **Android:** [DotSeparatedText.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/DotSeparatedText.kt), [SettingsSections.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/SettingsSections.kt), [Shuttle.kt](../../android/app/src/woodstock/kotlin/dev/whenboat/app/woodstock/Shuttle.kt), [Variant.kt](../../android/app/src/main/kotlin/dev/whenboat/app/Variant.kt), [VariantUi.kt](../../android/app/src/whenboat/kotlin/dev/whenboat/app/variant/VariantUi.kt), [VariantUi.kt](../../android/app/src/woodstock/kotlin/dev/whenboat/app/variant/VariantUi.kt), [WoodstockMainScreen.kt](../../android/app/src/woodstock/kotlin/dev/whenboat/app/woodstock/WoodstockMainScreen.kt), [WoodstockSettingsScreen.kt](../../android/app/src/woodstock/kotlin/dev/whenboat/app/woodstock/WoodstockSettingsScreen.kt), [WoodstockWidget.kt](../../android/app/src/woodstock/kotlin/dev/whenboat/app/woodstock/WoodstockWidget.kt)

<!-- /files -->
