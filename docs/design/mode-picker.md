# Getting there on the main screen (the mode row)

> The row shows once the rider has said where they leave from. With location off
> and no time set, one blue line takes its place: [arrive-by.md](arrive-by.md).

> **Built on all three platforms** (Apple iPhone and iPad, Android, the
> web board; WhenBoat and Woodstock; in every language): [platforms/apple.md](../platforms/apple.md),
> [platforms/android.md](../platforms/android.md),
> [platforms/web.md](../platforms/web.md#the-mode-row-getting-there-on-the-board).
> As built: the row sits between the `You` line and FROM, right of the
> dots, because it chooses that leg of the trip;
> Apple's `Time to {FROM}` is a popover from that segment with the
> current minutes checked; Android's glyphs are 28 dp in a heavier
> line, to match Apple's SF Symbols in size and weight;
> Android's row has no group name of its own (see
> [Accessibility](#accessibility)). It changes no engine rule and no fixture: the row writes
> the same stored setting Settings writes, and every word it uses already
> exists in every language (see [Strings](#strings)).
>
> **1.1: four segments.** `Walk or drive` and
> its fork glyph are gone, leaving Walk, Bike, Drive and Bus or another
> way, on every platform and in Woodstock. See
> [Four segments: why Walk or drive went](#four-segments-why-walk-or-drive-went).
>
> **Remembered per terminal.** A rider who drives to their home terminal and walks on the
> San Francisco side would retap one app-wide choice every leg. A tap
> on the row sets the way of getting to **the trip's FROM only**
> (`terminals[FROM].gettingThere`); the app-wide `gettingThere` is the
> default for a terminal with no choice of its own, and the row shows the
> FROM's way. Settings' `Getting there` is FROM's too, with one line naming
> it (`From {terminal}`, the engine's `gettingThere.from`). See
> [Per terminal](#per-terminal) and
> [commute-model.md "Getting there"](../domain/commute-model.md#getting-there).

## The ask

Pick how you're getting there on the main screen, as a row of icons,
without opening Settings. Settings keeps the spelled-out choices.

**Core moment** ([product.md](../product.md) §3): "how much longer can I
stay?" and "when do I leave?". The leave time depends on how the rider
gets to the terminal, and riders change that day to day (drive in the
rain, bike when it's dry). Before the row that was a trip into Settings,
or the one-time `Not walking?` link. The row makes it one tap, and the answer
changes in place.

## What it is

One row of four small icon segments **between the `You` line and FROM, right
of the dots**, one per `Getting there` choice, in the engine's order. The
current choice sits in a quiet capsule. Tap another and the answer, the
journey line, the rows and the footnote update at once.

```
  •  You · 2.1 mi away · 13 min bike ride ⟡
  ┊    walk   (bike)   car   sliders             ← the mode row (glyphs)
  ┊
  ○  EVENING · FROM                          (↕)
  │  San Francisco Ferry Building
  ●  TO
  ·  Alameda Seaplane Lagoon
  ·
 ╭──────────────────────────────────────────────╮
 │ Leave here in                                     │   ← the answer panel
 │ 12 min                                       │
```

The row has no track, no border and no surface of its own.

### The control

| Part                  | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Segments              | Four (five until 1.1), equal width, at most 64 each, on the names' edge (the first capsule starts where the names do). No track, no dividers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Height                | 44 pt on Apple, 48 dp on Android, 44 px on the web. Each whole segment is the tap target (at 320 wide a segment is about 62 × 44); the capsule is drawn 36 tall (38 dp on Android).                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Glyph                 | The Settings glyph for each choice, so the two can never differ: Apple SF Symbols `figure.walk`, `bicycle`, `car`, `slider.horizontal.3` (`TravelModeRow.symbol`); Android `WhenBoatIcons.Walk`, `Bike`, `Car`, `Sliders` (`gettingThereGlyph`; the row draws the same paths in a heavier line, `WhenBoatIcons.WalkBold` … `SlidersBold`: 2.1 for the walker, 1.9 for the car and sliders and 1.5 for the bicycle, in 24-grid units, so each reads with the weight of the SF Symbol beside it); the web draws the Android line icons' own paths inline (24 × 24 viewBox, `stroke="currentColor"`, as the gear is drawn). Size 18 pt / 28 dp / 20 px, centred. |
| Unselected            | Glyph `ink2`. No fill, no stroke.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Selected              | A capsule inset 2 pt from the segment's sides, filled `panel`, with a 1.5 pt inside stroke in the accent role, and the glyph in the accent role. WhenBoat's accent is `blue` (Apple `WB.accent`, Android `WB.colors.blue`, web `--accent`); Woodstock's is `ink`, through the same role tokens. This is the selected half of Woodstock's direction switch ([woodstock.md](woodstock.md#direction-switch)) at icon size: no new token, no new shape.                                                                                                                                                                                                           |
| Labels                | None on screen. The words are Settings' (with their lines), and the journey line and footnote already say the mode in use (`13 min bike ride`, `18 min drive from here`, `15 min to the terminal`). No tooltips: on iOS `.help` becomes a spoken hint that repeats the name, and a web `title` repeats it too.                                                                                                                                                                                                                                                                                                                                                |
| Motion                | The capsule slides to the chosen way ([small moves](motion-accessibility.md#small-moves); at once with Reduce Motion). The answer follows as always. No haptics.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Pressed, hover, focus | The platform's own pressed highlight. Web hover turns an unselected glyph `ink`. Keyboard focus draws the platform focus ring (web: `:focus-visible`, 2 px `--accent` outline, offset 2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Contrast, from [tokens.md](tokens.md#color) and
[woodstock.md](woodstock.md#tokens): unselected glyph `ink2` on `bg` 5.4:1
(dark 7.3); selected glyph and ring `blue` on `panel` 4.7:1 (dark 7.2);
Woodstock `ink` on `panel` 16.3 (dark 13.5). All pass 3:1 for graphics,
and the selected one also differs by shape (the ring and the fill), never
by color alone. Increase Contrast swaps the token values only; the layout
and stroke widths stay.

### Placement and spacing

| Screen                                                                                                               | Order (top to bottom)                                                                                                                                                   | Spacing                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| WhenBoat, iPhone, Android, web phone                                                                                 | masthead, `You` line, **mode row**, FROM and TO, `Not your trip? Tap to change.`, `Back to my commute`, advisory banner, answer panel, rows, `Full timetable`, footnote | `You` line → row target 2 (6 dp on Android), row target → FROM 4 (8 px on the web); route → panel 34, with or without the row |
| WhenBoat, iPad and the web board from 720 px                                                                         | the left column as above; the timetable column is unchanged                                                                                                             | as above                                                                                                                      |
| Woodstock (iPhone, iPad, Android)                                                                                    | masthead, direction switch, `You` line, **mode row**, the docks, banner, panel, …                                                                                       | row target → FROM's dock 8; route → panel 24                                                                                  |
| Accessibility text sizes (Apple AX1+; Android's `answerFirst`: an accessibility font scale or a window under 480 dp) | the answer first, then the route with the row in it. Woodstock's direction switch stays on top.                                                                         | as above                                                                                                                      |

Why there: the row chooses how the rider covers the leg from `You` to
FROM, so it sits on that leg. The dotted leg runs on past it, from the You
dot to the FROM dot. With no `You` line (at the terminal, a stale fix) the
row keeps its place above FROM, with nothing beside it on the rail.

The whole `You` line above it is the directions button's target
([directions.md](directions.md#a-at-the-right-end-of-the-journey-line-when-the-line-shows)),
down to the capsules' top edge and never over them (on Android, down to
the row's 48 dp targets).

The row never wraps or stacks. Its glyphs scale with text up to Dynamic
Type xxxLarge (Apple `@ScaledMetric(relativeTo: .body)`, capped like the
masthead) and the segments stay 44 tall, so four always fit at 320 wide.
Android icons are in dp and don't follow the font scale; the web's are in
px and follow page zoom, where 320 CSS px is the reflow case and still
fits.

## When it shows

**Exactly when Settings shows `Getting there`**: location is in use, which
is the rider's wish and the grant, with Precise Location on Apple and
Android.

| Platform | The one test (shared with Settings, never copied)                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Apple    | `model.locationOn && model.location.permission == .granted(precise: true)`, as `AppModel.choosesGettingThere`, which the row and `TimingSettingsSection` both read |
| Android  | `settings.useLocation && location.access == LocationAccess.Precise` (`TimingSection`'s `located`); `MainUiState.gettingThere` is non-null exactly then             |
| Web      | `on && !denied && deps.location.granted()`, the exported `locationInUse(…)` in `settings-ui.ts` that the row and `showTiming` both call                            |

With location off, denied, not yet asked or approximate the row shows greyed,
and in WhenBoat only once FROM has a time
([With location off](#with-location-off)); Settings shows no `Getting there`
then. The row is **hidden** before any timetable is shown
(the empty state), and everywhere location never runs: the Mac window and
menu-bar popover, the watch, widgets, the Live Activity, Siri, the Android
tile and countdown. The menu-bar popover is also excluded by its
`showsJourney: false`.

It **stays** while location is in use even when the mode changes nothing
on screen right now: far away (`You · 41 mi away`, no estimate), at the
terminal (`You're at the terminal`), a stale or pending fix, a Bike choice
with no bike band, a hand-picked or shared-link route, or a travel table
that didn't load. A row that came and went with the fix would move the
answer up and down under the rider's thumb; the choice still governs the
next estimate and which remembered dates count towards `Your usual`.

## With location off

Riders who turned location off still see what it would give them. On a device
that can use location:

- **WhenBoat shows the row once FROM has a typed or learned time**, with
  nothing above it. Before that it shows only `Set where you're leaving from`
  ([arrive-by.md](arrive-by.md#where-they-leave-from)), whose sheet turns
  location on.
- **Woodstock always shows the row**, with `Turn on location` above it, where
  the `You` line would be. A tap on that opens the location sheet.
- **Walk, Bike and Drive are greyed** (0.45 opacity). They still take taps,
  and a screen reader hears `Needs your location`. A tap opens the location
  sheet.
- **`Custom time` works.** It is shown as chosen once FROM has a typed time.
  A tap asks `Time to {FROM}` with nothing checked until the rider picks, and
  saves the minutes only, so the way they chose is back when location is.
- **`On my way` is greyed** in the answer panel and opens the same sheet, with
  its own reason. The reminder sheet leaves it out. A trip already running
  keeps `Stop`.
- With no typed time the answer reads `Departs in 22 min`
  ([leave-time.md](../domain/leave-time.md#no-time-to-the-terminal)), and
  Settings' `Time to the terminal` reads `Not set`.

**The location sheet** says why (`location.reason.*`), that the location stays
on the device, and what to do. Its button depends on what is missing:

| Missing | Apple | Android | Web |
|---|---|---|---|
| The switch, or a permission the system will still ask for | `Use my location` | `Use my location` | `Use my location` |
| The permission, refused | The steps, and `Open Settings` (the app's own page) | The steps, and `Open Settings` (the app's own page) | How to allow it in the browser |
| Precise location | `Turn on Precise Location` steps, and `Open Settings` | The same | (none) |
| Location for the whole phone | One line on where the switch is, under the steps | `Open Settings` (the phone's location page) | (none) |

`Open Settings` also turns the app's own switch on, so allowing it there is
enough. The sheet closes itself once location is on. It opens only on a tap.

`Set a custom time` closes the sheet and opens where the minutes are set:

- WhenBoat on Apple: `Leaving from`.
- WhenBoat on Android: the row's minutes, or `Leaving from` when there is no
  row.
- The web board: Settings, on the time.
- Woodstock: `Time to {FROM}`.

The words are the engine's (`location.*` in `service/fixtures/strings/`), in
every language. The Mac, the watch, widgets and Siri have no row and no sheet.

## What a tap does

**One source of truth.** A tap writes the same stored fields as Settings,
through the same function, and nothing else:

| Platform | Call                                                                                                                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apple    | `AppModel.chooseGettingThere(_:)` → `UserSettings.setGettingThere(_:from:)` (`terminals[FROM].gettingThere`, `gettingThereAsked = true`); Settings' picker calls `answerGettingThere(_:)`, the same write |
| Android  | `TripController.gettingThere(choice, from)` → `AppSettings.choosingGettingThere(choice, from)` (the same write, then `afterDataChange`); Settings' radios call it too                                     |
| Web      | `setWay(from, way)` in `main.ts` (`terminals[FROM].gettingThere`, `gettingThereAsked: true`); Settings' radios call it through `deps.setWay`                                                              |

Each write is **for the trip's FROM only**: the default
(`gettingThere`) and every other terminal's choice stay as they were. With
no trip on screen (no FROM to name), Settings writes the default.

Then everything follows as it does after a change in Settings: the answer
and rows recompute at once, the travel hold re-keys on the new mode, a new
fix is taken only if the new mode's lookup needs one (the existing
`HereController` / `HereModel` / `here-session` path), the trip decision
for widgets and the watch is rewritten, and Settings shows the same
choice next time it opens. A running **On my way** trip keeps the mode it
started with (`LiveActivityState.tripMode`: "a trip never changes mode
with the settings"). Armed reminders keep their saved minutes. No new
location request, permission, stored key or network call.

- **Tapping the selected segment does nothing**, except `Custom
time` (below).
- **A terminal the rider reaches their own way** (`terminals[FROM].ownTime`,
  a migrated bike or bus leg): the engine already treats FROM as `other`
  whatever the setting says, so the row shows `Custom time`
  selected there, matching the journey line (`15 min to the terminal`).
  Tapping any other segment there writes the setting **and** clears FROM's
  `ownTime`, the two writes Settings' `Getting there` and `Use WhenBoat's
estimate` make. The rider asked for an estimate here; giving one is what
  the tap means.
- **`Custom time` has no estimate:** the answer uses the rider's own
  `Time to {FROM}`. Every tap on it, the first one too, opens **the same
  time choice Settings uses**, with the minutes in use marked (the default
  10 when FROM has none of its own): the title `Time to {FROM name}`, the list
  5, 10, 15, 20, 30, 45, 60 min (with the current value if it isn't one),
  and Cancel. Choosing writes `terminals[FROM].typedMinutes`
  (`setTypedMinutes` / `TimeToRow`'s write / `setTerminal`). Cancel keeps
  the mode and the time as it was, which the journey line and footnote show
  (`10 min to the terminal`). The glyph is three sliders, not a bus: the
  choice is the rider's own time, however they travel.
  - Apple (as built): a popover from the segment itself titled `Time
to {name}`, one row per `{n} min` with the current minutes checked; a
    tap outside closes it (iOS 27 draws a `confirmationDialog` as a
    popover too, with no Cancel and no way to mark the current value).
  - Android: an `AlertDialog` with radio rows (`GettingTherePicker`'s
    pattern), title `trip_time_to`, rows `{n} min`, `cancel`.
  - Web: the board has one dialog, Settings; it opens with focus on the
    `Time to {name}` select (`settings.open("time")`, a new `SettingsFocus`
    value beside `"getting-there"`).
- **`Not walking?` goes.** It existed to ask once how a rider gets there
  after a long walk. It can only show while a drive band is usable, which
  needs location in use, which is exactly when the row is on screen, so
  the row answers it. The main-screen action is removed on all three
  platforms. A row tap still sets `gettingThereAsked`. The engines'
  `askMode` was dropped, fixtures first, in 1.1 with `Walk or drive`.

## Accessibility

- **One group** before FROM in focus order (directions, the row, FROM, TO,
  swap), at every text size. On Apple and the web it is named
  `Getting there` (the Settings section's own label). Android's has no
  name: a named `Row` is a fifth TalkBack stop that says only `Getting
there`, and Compose has no group name that isn't one, so the
  `selectableGroup` carries the four radio buttons alone, as Woodstock's
  direction switch does. Reading order follows the layout direction;
  glyphs are not mirrored in right-to-left layouts.
- **Each segment's name is the engine's mode label** (`Walk`, `Bike`,
  `Drive`, `Custom time`, from `Pace.gettingThere` /
  `GettingThere.label` / `GETTING_THERE`), never a glyph name. The glyphs
  are hidden.
- **Selected state, the platform's own way:**
  - Apple: drawn as buttons, represented to VoiceOver as a segmented
    `Picker("Getting there")` through `.accessibilityRepresentation`, sized
    to the drawn row, exactly as `DirectionSwitch` does: "Walk, selected,
    1 of 4". Voice Control: "Tap Drive". The selected state is the
    representation's; the drawn buttons carry no traits of their own (the
    representation replaces them).
  - Android: `Row(Modifier.selectableGroup())`, unnamed (above); each
    segment `Modifier.selectable(selected, role = Role.RadioButton,
onClick)` with `contentDescription` = the label and a 48 dp minimum.
    TalkBack: "Walk, radio button, selected".
  - Web: `<div role="toolbar" aria-label="Getting there">` holding four
    `<button type="button" aria-pressed>` named by a visually hidden span
    with the label. One tab stop (roving `tabindex`: the pressed one is
    0); Left/Right (and Home/End) move focus without choosing; Enter or
    Space chooses. Arrow keys must never choose, so passing over `Custom
time` never opens Settings.
- **No announcement** after a tap: the selected state changes under focus,
  and the new answer is one swipe away in the panel, as after a flip.
- **Targets:** 44 pt / 48 dp / 44 px, the whole segment.
- **Largest text:** nothing truncates (there is no text); glyphs cap at
  xxxLarge; the row moves with the route below the answer.
- **Increase Contrast, dark, Smart Invert:** token values only; the glyphs
  are template images (they don't invert wrongly).
- **The accessibility audits** (`AccessibilityAuditTests`, Android
  `AccessibilityAuditTest` and `WoodstockAccessibilityAuditTest`, web
  `a11y.spec.ts` with axe) run with the row on screen in light, dark and
  the largest text, and pass with no new exemptions.

## Woodstock

The same row, the same four choices (Woodstock's `Getting there` offers
WhenBoat's set, [woodstock.md](woodstock.md#settings)), drawn in its
roles: the selected capsule `panel` with an `ink` ring and an `ink`
glyph, unselected `ink2`. Placed between the `You` line and the FROM dock. The `Custom
time` time choice is titled with the dock's label (`Time to Alameda
Landing`), as Woodstock's Settings rows are. Its shuttle riders decide on
the spot, so a one-tap mode fits them at least as well as commuters.

## Four segments: why Walk or drive went

`Walk or drive` walked while the walk was at most 25 minutes and drove
beyond that. On screen it was a fork glyph that never said which way it
had picked or why, and the time it showed was simply the figure it chose,
with no word on whether driving, walking or a ride-hail would be better.
Being explicit beats a guess the rider can't see. So in 1.1 it goes, everywhere at once (fixtures first; Apple, Android and
the web board; WhenBoat and Woodstock):

- **The row has four segments**, Walk, Bike, Drive and Custom time,
  in the engine's order; Settings lists the same four. The fork glyph
  (`arrow.triangle.branch`, Android's `Branch`, the web's inline copy) is
  deleted, and so are the `gettingThere.auto.*` strings in all six
  languages.
- **Each choice says exactly what it does:** Walk is always the walk,
  Drive always the drive. Switching is one tap on the row.
- **A stored `auto` becomes Walk once** (WhenBoat never assumes a car), so
  a rider who had it sees Walk chosen and can tap Drive. With the
  per-terminal choice ([below](#per-terminal)) the released migration also
  gives Drive to each terminal the rider has driven to
  ([commute-model.md "Getting there"](../domain/commute-model.md#getting-there)).
- Four segments are wider than five (about 72 pt each at 320 wide instead
  of 57), with nothing else on the row changed: same height, capsule,
  spacing and placement.

Being smart about it again is an idea, not a plan:
[ideas.md "Smart getting there"](../ideas.md#smart-getting-there-removed-in-11-to-come-back-smarter).

## What Settings keeps

Everything, unchanged: `Your timing` → `Getting there` with each choice's
glyph, label and line (`You choose the time.` under `Custom time`),
shown under the same rule. It is the place that
explains the choices; the row is the place that switches them. A change in
either shows in the other.

## Per terminal

A common commute drives to the ferry on the home side and walks on the
San Francisco side.

- **The row and Settings show and set the trip's FROM's way**: its own
  choice when it has one, else the default (the engine's
  `gettingThereFor`). Tap Drive at Seaplane and Seaplane is Drive from then
  on; the Ferry Building keeps its own (or the default Walk), so the way
  home is a walk with no tap.
- **Settings says which terminal**: one short line under the choices on
  Apple and Android (the section's footer), under the question on the web
  board, `From {terminal}` with the FROM's name (the engine's
  `gettingThere.from`, in all six languages; Woodstock names the dock as
  its route does). It is read as it is; on the web it is the group's
  description. Other terminals' remembered choices are not listed (one
  terminal's choice is all Settings changes).
- **Reset** clears every terminal's choice with the rest of the settings.
- **A running On my way trip keeps the mode it started with**; the next
  trip reads its own FROM's way.

## Strings

**No new user-visible strings on the row.** Everything the row says or
speaks exists today (Settings' `From {terminal}` line, added with the
per-terminal choice, is the engine's `gettingThere.from`):

| What                       | Apple                                               | Android                                                                                                   | Web                                                                                                                           |
| -------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Group name `Getting there` | `TimingSettingsSection`                             | none on the row (Settings' `R.string.trip_getting_there` only)                                            | `SettingsDialog.astro` legend, `settings.gettingThere` (the row's `aria-label` in `Board.astro`, with `data-i18n-aria-label`) |
| Mode names                 | `Pace.gettingThere[].label` (engine)                | `GettingThere.label` (engine)                                                                             | `GETTING_THERE[].label` (engine, rendered at build time; `data-i18n="engine:gettingThere.{id}.label"` as Settings' radios)    |
| `Time to {name}`           | `TimingSettingsSection.typedRow`                    | `R.string.trip_time_to`                                                                                   | `settings-ui.ts` time label                                                                                                   |
| `{n} min`, `Cancel`        | `TimingSettingsSection.typedRow`, existing `Cancel` | `R.string.minutes_short` (Settings' `TimeToRow` and the row's `TypedTimeDialog` alike), `R.string.cancel` | the Settings select's options                                                                                                 |

**Removed:** `Not walking?` and its spoken form `Not walking? Change how
you get there.` (Apple `NotWalkingAction` in `ClockScreen.swift`; Android
`R.string.trip_not_walking`; web `#not-walking` in `index.astro`, `foot.notWalking` and
`foot.notWalkingLabel` in `ui-strings.ts`), and
with them the dialog-only use of the labels in Android's
`GettingTherePicker`. Their keys are deleted from every language's
catalog on all three platforms, not translated.

## Files to change

### Apple (iPhone, iPad; Woodstock iPhone and iPad)

- **New** `apple/WhenBoatKit/Sources/WhenBoatUI/TravelModeRow.swift`: the
  drawn row (`TravelModeRow(options:selected:label:onChoose:)`: the
  engine's choices and the group's name in the rider's language), its segmented
  `accessibilityRepresentation`, and `static func symbol(_ way:
GettingThere) -> String` (moved here from `TimingSettingsSection`). A
  package source, so no XcodeGen change and Woodstock gets it through the
  package.
- `apple/WhenBoat/App/AppModel+Trip.swift`: `var choosesGettingThere:
Bool` (the rule above); `var shownGettingThere: GettingThere` (`.other`
  when FROM's `ownTime`, else the setting); `func chooseGettingThere(_ way:
GettingThere)` (calls `answerGettingThere`, and clears FROM's `ownTime`
  for any way but `.other`).
- `apple/WhenBoat/Views/ClockScreen.swift`: a small `GettingThereRow` view
  (the row plus the `Time to {name}` dialog, reading `AppModel`) that
  `ClockBody` passes to `RouteView` (`modes`), which draws it between the You
  line and FROM, only with `showsJourney &&
model.choosesGettingThere`; delete `NotWalkingAction` and its line in
  `ClockFooter`.
- `apple/Woodstock/Views/WoodstockScreen.swift`: `GettingThereRow` inside
  `DockRoute`, between the You line and FROM.
- `apple/WhenBoat/Views/TimingSettingsSection.swift`: `on` reads
  `model.choosesGettingThere`; `symbol` forwards to
  `TravelModeRow.symbol`.
- `apple/WhenBoat/App/AppModel.swift`: drop `askMode` (the kit's went
  too, in 1.1).

### Android (WhenBoat and the Woodstock flavor)

- **New** `android/app/src/main/kotlin/dev/whenboat/app/ui/TravelModeRow.kt`:
  `TravelModeRow(current, onChoose)`, `TypedTimeDialog(name, minutes,
onChoose, onDismiss)` and `GettingThereRow(current, fromName,
fromMinutes, onChoose, onTypedTime, inset)`, the two as both main
  screens place them (in `main`, so both flavors have it).
- `android/app/src/main/kotlin/dev/whenboat/app/ui/MainModel.kt`:
  `MainUiState.gettingThere: GettingThere?` (null: hidden; `Other` for an
  own-time FROM) and `fromMinutes: Int?` (FROM's typed time, null when it
  has none of its own). The app's `askMode` (`MainUiState`, `HereTravel`)
  is gone; the engine's went too, in 1.1.
- `android/app/src/main/kotlin/dev/whenboat/app/ui/MainScreen.kt`:
  `MainContent` places the row after `Route(...)` in both orders; remove
  the `trip_not_walking` link and its footnote padding switch.
- `android/app/src/main/kotlin/dev/whenboat/app/ui/ScreenActions.kt`:
  `onNotWalking` becomes `onGettingThere: (GettingThere) -> Unit` and
  `onTypedTime: (Int) -> Unit`.
- `android/app/src/main/kotlin/dev/whenboat/app/ui/TripController.kt`:
  `gettingThere(choice, from)` also clears FROM's `ownTime` for any choice
  but `Other`; `typedMinutes(terminal, minutes)` for the dialog.
- `android/app/src/main/kotlin/dev/whenboat/app/MainActivity.kt`: wire
  both; the `gettingTherePicker` state becomes the time dialog's.
- Delete `android/app/src/main/kotlin/dev/whenboat/app/ui/GettingTherePicker.kt`
  (its only caller was `Not walking?`).
- `android/app/src/woodstock/kotlin/dev/whenboat/app/woodstock/WoodstockMainScreen.kt`:
  the row after the dock route, both orders.
- `android/app/src/main/kotlin/dev/whenboat/app/ui/TripSettings.kt`: no
  behavior change; `gettingThereGlyph` is shared with the row.

### Web board

- `web/src/pages/index.astro`: the row after the route notes inside
  `.route-block` (`#modes`, built `hidden`, four buttons from
  `GETTING_THERE` with the inline glyphs); remove `#not-walking`.
- `web/src/lib/client/main.ts`: show and fill the row in `render` under
  `locationInUse`; `aria-pressed` and roving `tabindex`; a click calls
  `setPrefs` (and `setTerminal` to clear an own-time FROM); `Custom
time` without a typed time calls `settings.open("time")`; remove the
  `notWalking` handler.
- `web/src/lib/client/settings-ui.ts`: export `locationInUse`; add the
  `"time"` focus.
- `web/src/styles/board.css`: `.modes` (a four-column grid, the panel's
  inset, 44 px rows, the capsule on `[aria-pressed="true"]`); remove the
  `#not-walking` rules.

## Tests and screenshots to add

Every platform: the row is greyed with location off (once FROM has a time)
and usable with it;
four segments named with the engine's labels in order, `Walk` selected by
default; a tap moves the selection and changes the answer (demo mode, the
fixed instant Mon 2026-12-07 16:48 PT and the demo location: `Drive`
changes the footnote from the walk to `… drive from here`); Settings then
shows the same choice; `Custom time` with no typed time opens
`Time to {FROM}`, and `20 min` makes the footnote say `20 min to the
terminal`; an own-time FROM shows Bus selected and `Walk` clears it;
`Not walking?` is gone.

| Platform | Tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Screenshots (open every one)                                                                                                                                                                                                                                                                                                               |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Apple    | `apple/WhenBoatUITests/LocationTests.swift`: replace the `not-walking` checks; add `testGettingThereRow` (the cases above, through `app.segmentedControls["Getting there"]`), `testGettingThereRowBusAsksTheTime`, `testGettingThereRowAtTheLargestText` (AX5: after the panel, nothing clipped). `AccessibilityAuditTests.testMainLocationOn` waits for the row instead of `not-walking`. `apple/WoodstockUITests/WoodstockLocationTests.swift`: the row under the dock route with Woodstock's labels.                           | `apple/scripts/location-acceptance.sh` → `docs/screenshots/ios/getting-there-{light,dark,ax5,bus-time}.png`, `docs/screenshots/ipad/getting-there.png`; `apple/scripts/woodstock-acceptance.sh` → `docs/screenshots/woodstock/ios/getting-there-{light,dark}.png`                                                                          |
| Android  | **New** `app/src/test/…/TravelModeRowTest.kt` (semantics: group, four radio buttons, selected, 48 dp; clicks reach `onGettingThere`; Bus without a typed time shows the dialog). `TripModelTest` / `JourneyModelTest`: `gettingThere` is null off, denied, approximate; the setting when precise; `Other` for an own-time FROM. Update `BikeTripTest` (its `Not walking?` check). `AccessibilityAuditTest` and `wsTest/WoodstockAccessibilityAuditTest` with the row on screen. `wsTest/WoodstockHereTest`: the row in Woodstock. | Roborazzi: `HereScreenshotTest` adds the row in light, dark, font scale 2.0 and a 320 dp width; `wsTest/WoodstockHereScreenshotTest` light and dark; re-record `recordRoborazziWhenboatDebug` and `…WoodstockDebug`; copies to `docs/screenshots/android/getting-there-*.png` and `docs/screenshots/woodstock/android/getting-there-*.png` |
| Web      | **New** `web/e2e/mode-row.spec.ts` (with Playwright's granted geolocation at the demo location: the cases above; arrow keys move focus without choosing; Enter chooses; Bus opens Settings focused on the time select; no horizontal overflow at 320). Update `web/e2e/location.spec.ts` and `commute.spec.ts` (their `#not-walking` steps). `a11y.spec.ts`: an axe pass with the row shown, light and dark.                                                                                                                      | `web/e2e/screenshots.spec.ts` → `docs/screenshots/web/getting-there-{light,dark,320,large-text,desktop}.png`                                                                                                                                                                                                                               |

Verify each product with `whenboat-verify` (`apple`, `android`, `web`).
`make test-contracts` needs no change: no fixture moves.

## Docs that describe it

- [commute-model.md](../domain/commute-model.md): `Getting there` (the row
  replaces `Not walking?`), the
  Settings table (shown in two places under one rule), Accessibility.
- [components.md](components.md): a "Getting there row" section from this
  page; [README.md](README.md): the screen list gains the row under the
  route; [woodstock.md](woodstock.md): The screen.
- [surfaces.md](../surfaces.md): the Location row (the row is on the
  main screens of iPhone, iPad, Android and the web board, both products;
  never where location never runs).
- [guides/travel-mode.md](../guides/travel-mode.md): a new mode appears in
  the row by itself, but needs a glyph on all three platforms.
- The platform pages and [state.md](../state.md).
- Privacy and stores: nothing new is collected or asked. The main-screen
  store screenshots change; flag that in
  [release/store-worksheet.md](../release/store-worksheet.md).
