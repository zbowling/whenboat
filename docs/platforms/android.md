# Android

Kotlin + Jetpack Compose (Material 3 restyled with the calm v3 "Sky panel"
tokens from [`docs/design/`](../design/README.md)), minSdk 29, compile
SDK 37, target SDK 36. Application id `com.whenboat.app` (the Kotlin namespace stays
`dev.whenboat.app`). Code: [`android/`](../../android/). Commands:
[`android/README.md`](../../android/README.md). The same code also builds
**Woodstock by WhenBoat** (`com.whenboat.woodstock`), the `woodstock`
product flavor: see [Woodstock by WhenBoat](#woodstock-by-whenboat-the-woodstock-flavor).

## Architecture

| Module | Contents |
|---|---|
| `:core` (Kotlin/JVM) | Contract models (kotlinx.serialization, field-for-field with `service/contracts/openapi.yaml`); the leave-time engine: `computeAnswer`, `nextTextChange`, `chooseDirection`, `directionCaption`, `validateCommute`, `planReminder`, `walkEstimate`/`accessTotal`, `buildBoard`/`cachedRange` (per-pair date status), `reconcile` (an armed reminder against new data, re-keying a renamed trip), `deliver` (an alert the OS hands over, maybe late), `dateLine`/`alternativeLabel`/`rowDay` (empty timetable dates, offered sailings, another day's row), `selectAdvisories`/`pairRouteIds`/`advisoryDismissKey` (the advisory banner), plus `glanceText` (title and ferry) / `glanceNextChange` (widgets, tile), `liveContent` (the live countdown and On my way: every word, `follow`, the fallback, `nextChangeAt`; `liveUpdateStartsAt` the alert's start horizon; `liveCountdownText` is no longer used by the app) and `spokenAnswer`/`spokenGlance` (TalkBack, every time with its day period). The answer also carries the main screen's row status (`Answer.rows`: words as shown and heard), the footnote's segments (`Answer.footnote`, with an operator placeholder each surface fills in through `footnoteLine`) and the spoken answer (`Answer.spoken`). Travel time from where you are: `travelBand` (fix → band from the travel table), `bandLabel`, `holdBasis`, `nearDeparture`, `sheetAccessMinutes`/`remindTarget`/`sheetCannotLine`, and `computeAnswer(…, here)`; `Fix`, `Band`, `Held` and `Here` print redacted ([From where you are](#from-where-you-are-location)). Instants via `java.time`; display strings are built by hand so they match the web and Apple ports byte for byte. |
| `:app` | Compose UI, data sync, reminders and the live countdown (`reminders/LiveUpdate.kt`, `LiveNotification.kt`, `LiveSession.kt`), On my way (`live/`: the trip, its gate and its location service), widget, Quick Settings tile, app shortcuts, location (`here/`: the one-shot provider, the bundled travel table, the in-memory session; [From where you are](#from-where-you-are-location)), the route counter (off in v1: [Telemetry](#telemetry)). |

`AppGraph` wires everything by hand (no DI framework). A **profile** bundles a
timetable source, a settings store, a reminder store, a clock and an advisory
source (the live service's list, or none for the demo). The live
profile uses the service cache and the system clock. The debug-only demo
profile uses a synthetic timetable and a pinned clock, with its own stores, so
demo data never touches real settings or reminders. `AppGraph.systemClock`
is the only wall-clock read; `AppGraph.elapsedMillis` (monotonic) times
waits and ages, such as a fix's.

Screens are stateless composables fed by pure models (`MainModel.kt`,
`TimetableModel.kt`, `WidgetUiState.kt`, `RouteModel.kt`) computed from one
`UiInputs` value. The JVM tests and the widget use the same models. All
colours (light, dark and both increased-contrast sets, named exactly as in
`tokens.md`: `bg`, `panel`, `ink`, `ink2`, `blue`, `rule`), type roles and
geometry live in `ui/theme/WhenBoatTheme.kt`. The widget's colour resources
(`res/values*/colors.xml`) mirror those tokens.

### Calm v3 on Android

- **Type:** Arimo (Helvetica/Arial metrics, SIL OFL 1.1, not Apache) is
  bundled as one variable font in `res/font/` and used for every role,
  including Material components, with tracking 0 unless a role says otherwise
  (Material's own +0.1–0.5 sp is overridden). Its OFL text ships in the APK at
  `assets/licenses/arimo-OFL.txt` and Settings shows it
  ([Open-source licenses](#open-source-licenses-in-the-app)). The number is 96 sp (84 at ≤ 360 dp), capped at 132 dp; other
  headlines are 40 sp, capped at 64 dp; route labels stop growing at 20 dp; the
  wordmark is a fixed 17 dp. On API 34+ Android's own non-linear font scaling
  already keeps the number near 100 dp at 200 %.
- **Main screen:** masthead (mark + `WhenBoat`; Settings is a tab), the route with the
  dashed ferry line (hollow FROM dot, filled TO dot) and the flip button on a
  `panel` circle, the sky answer panel (lead, number + unit, detail with a
  `blue` middle dot, next, ⓘ notes, zone note, the remind action, then the
  track at its foot: see [The track](#the-track-boat-progress)), notices under the panel, up to three rows, `Full
  timetable` and the footnote. An [advisory banner](#advisory-banners), when
  one applies, sits directly above the panel (above the route's gap, or under
  the masthead when the answer comes first). The engine's `Leave here in 12 min` is laid out as
  lead + number + unit by `countdown()`, which only splits the text and must
  rejoin to it exactly; any other headline is one line.
- **Accessibility sizes:** from a system font scale of 1.5 the answer panel
  moves directly under the masthead, before the route. Nothing truncates:
  names wrap, and a line of parts joined by ` · ` breaks only at a dot,
  which is then not drawn
  ([localization.md](../localization.md#line-breaks-only-at-a-dot)). A number
  never leaves its unit, nor a time its day period (`5:00 PM`): no-break
  spaces added at render time only, so the text still equals the engine's.
- **Lines broken at a dot** are `DotSeparatedText`: the panel's detail and
  arrival line, the caption over FROM, the details of `Leaving from` and
  `Arrive by`, an advisory's attribution, the parking detail, the reminder
  sheet's summary, a moved alert's notice, `On my way · 5:20 ferry` and every
  footnote (`FootnoteText`). It answers for its own size, so it can stand
  inside a parent that takes its height from its words (the route's rail). The
  panel's next line and notes, the sheet's message when there is no alert time
  and the `soonest` line under `Arrive by` wrap between words, as on Apple.
- **Wide and short windows:** the clock column is at most 480 dp wide (as on
  iPad, Mac and the web), centred, so landscape and tablets keep a phone panel.
  Below 480 dp of window height (a phone on its side) the answer also comes
  first, so the detail is on the first screen. The track's berth is always
  `width − 72` (the same picture as Apple and the web at the same width);
  `boatEnd` (the boat following the stretched wave's crest, never closer than
  52 dp to the edge) is only for the v3 static foot below 240 dp.
- **Rows (main screen):** the first three sailings still in port, in
  timetable order, as on Apple, with the engine's row status as shown and
  heard (`Answer.rows`): a boat past its leave time stays on top as
  `past leave time` (bold `ink2`) until it leaves, so the panel's "Past your
  usual leave time" note has its row; a cancelled or skipped boat shows the
  word (struck through). A tap on a row the rider could still take, or on one
  past its leave time that is still in port, shows its boat in the panel
  ([leave-time.md](../domain/leave-time.md#a-picked-sailing)), the
  one already there too; no row opens the reminder sheet. A boat's fresh
  estimate that differs from the timetable is under its time (`est. 5:30`),
  also past its leave time or with none. The list runs past today's last
  boat, so the rows sit under their day, `Today`, `Tomorrow` or `Mon Dec 14`
  (`TableDay`, `:core tableDay`), as on Apple. No day shows in a row, but
  TalkBack hears it: `7:10 AM ferry tomorrow, leave by 6:50 AM` (`… on Mon`;
  `:core rowDay`, pinned by `labels/cases.json` `rowDays`).
- **Timetable:** title, `San Francisco → Alameda Seaplane`, then one section
  per service date (`TODAY · MON DEC 7`, a heading) with plain rows, for today
  and the next 7 days (`TIMETABLE_DAYS_AHEAD`). Boats that have left are not
  listed (as on Apple), except the one you're on, so today starts at the boats
  still in port. Yesterday comes first only while one of its boats is in port or
  is the one you're on. The boat in the main screen's panel is highlighted here
  too, by the same rule (`Answer.leavingFor`). Opened for one boat
  (`Screen.Timetable.focus`: a tapped alert's), the list has it in the middle on
  the `panel` colour, or shows its day when it is no longer listed. Rows say `past leave time`,
  `cancelled` (struck through), `skips this stop`, `no boarding here` or `no drop-off at …` in words. A boat past
  midnight (a GTFS 24:30 trip, listed under its service date) carries its
  departure day under the time (`12:30 AM` / `tomorrow`), as on the web. No
  date chips. A
  date with nothing to list gets the engine's one line (`:core dateLine`,
  from the pair's own status): `No boats tomorrow`, `No boats on Sat`, or
  `No verified timetable for today yet` / `… for Fri yet`. With nothing
  verified for today (an expired timetable) today still gets its line, and
  when the saved days stop inside the week the list ends with the first date it
  has none for. Date
  status is per pair, so the water shuttle's Monday says `No boats tomorrow`
  while the region runs boats. The advisory banner, when one applies, sits
  above the list. It recomputes when a leave-by passes, a boat leaves or a
  banner changes, on return and on clock changes. For the water shuttle
  towards Oakland a row can carry WhenBoat's connection line (`For the 8:00
  ferry to San Francisco`), with the note once above the list:
  [Connections](#connections-full-timetable).
- **Reminder sheet:** grouped sections (Route and ferry, Your timing with
  steppers and the sound), the `panel` alert block (`ALERT AT`, `5:00 PM`, the
  engine summary), the outcome line (note size, so it doesn't compete with
  the alert time) with a filled bell only after the OS accepted the alarm,
  and the filled `blue` button `Set leave alert` / `Update leave alert`.
  Stepper values sit in a fixed, centred slot, so the − and + buttons line up
  from row to row and don't move as digits change. A `Boat horn set for …`
  outcome disappears once the plan is no longer armed (the alert fired, the
  sailing was cancelled or its leave time passed). The boarding margin goes from
  0 to 60 minutes; a higher one set in Settings shows and can be stepped down.
- **Settings:** the sections and their order are in
  [components.md](../design/components.md#settings), and About's items in
  [About](../design/components.md#about), with Debug last in debug builds. `Your timing` is `TimingSection`
  ([The commute model](#the-commute-model-trips-pace-memory)). In Leave
  alerts the reminders still waiting to sound come first, each with `Remove
  reminder`. Privacy holds the privacy policy, and the route-count switch only
  in a build with the route counter, not in v1. The rows are
  plain Material 3 list rows: `ink` titles with an `ink2` line, `blue` only as the tint of radios, switches and the odd icon
  (`+`, the speaker, ↗ for web pages). One "Notification settings" row opens
  the app's notification page (horn, quiet alerts and the countdown);
  "Allow on-time alerts" shows only while exact alarms aren't allowed
  (re-checked on return). "Update now" says `Updated Today, 4:52 PM` or
  `Couldn't update. The saved timetable still works.` A card above About
  (`MakerCard`) says who makes WhenBoat, with the author's photo and website.
- **The boat:** `Mark` recolours the generated `whenboat_mark.xml` at the use
  site (hull `ink`, speed dash `blue`). The widget can't recolour a drawable
  per path, so `:app:themedWidgetMark` derives `widget_mark.xml` from the same
  generated file at build time with `@color/ink` / `@color/blue`, and the brand
  asset stays single-sourced.

The main screen doesn't tick. The ViewModel computes the answer, then sleeps
until the earliest of `nextTextChange(answer)` and the other instants the
screen changes at (`nextChange` in `ui/MainModel.kt`), and recomputes once.
`nextTextChange` already includes the next terminal-local midnight, so
`No more boats today` turns into the morning's first `Leave …` and
`tomorrow` labels move on without new data. It also includes every instant a
fresh estimate on the board stops being fresh (`predictionObservedAt + 601
s`): an expiring earlier estimate can bring a boat back (`No more boats
today` at 4:52, `Leave here in 4 min` at 4:55:01), so the screen wakes then. The
full timetable's wake-up includes the same instants for its `· est.` rows.
When the answer moves to a different sailing it cross-fades over 200 ms, or
switches instantly when `ANIMATOR_DURATION_SCALE` is 0.

### The track (boat progress)

The stable rail: [track-continuum.md](../design/track-continuum.md),
with question A answered
(a missed boat keeps its own time under the buoy, drawn in front on its
halo; a mode switch never moves a boat). Questions B to J are built with the
spec's defaults and listed there. Built for both flavors on 2026-12-08
(Robolectric and Roborazzi; once on a throwaway
API 36 emulator, demo at 4:48 PM: the accessibility tree reads the group
label, then the 5:20, the buoy, the 6:05, the 7:00 and the parked 8:10 in
that order, and a tap on the 5:20 shows its caption, its tie and the row's
wash. The mode switch, TalkBack itself, the haptic and RTL were not run on
a device). It replaces the draft motion spec's piecewise
poses, the rescale cross-fade, the sail-off and the mirrored linger; the
pier, the buoy, the wave, the ambient, Wave motion and the stale rest are as
the motion spec built them.

- **Model** (`ui/MainModel.kt`, `ui/TrackModel.kt`). `mainUiState` computes
  `:core continuum(answer, board, plan, now, clock, here, lang, noun,
  slowestMinutes)` with the answer's own inputs (`noun` is Woodstock's
  `shuttle`, else `ferry`) and keeps it in `TrackUi` with the instant,
  `validUntil` (the earliest of `nextTextChange`, the rail's and the old
  track's `nextChange`), the resting `Likely boarding` label
  (`track(...).boarding`: the older engine track still gives the label and
  `track.panelSpoken`), the **rail key** and the **lane captions**.
  - `slowestMinutes`: while the main screen's `Getting there` row shows
    (trip model, location on and precise; never in Woodstock or browsing),
    the answer is computed again for each of its modes on the same pair
    (`offered`: `choosingGettingThere` on a copy of the settings) and the
    largest `T_eff` (the boat's leave-by to its effective departure, the
    line included; with no boat the plan's own; the drive's without its
    boat's line plus the terminal's largest, as on Apple, so a line window
    never changes W during the day) is the W rule's `T_slow`,
    so no mode switch rescales the rail. **A mode not yet estimated from
    here counts with its usual time** (the in-memory state looks up only the
    shown mode's layer), so if a switch's new estimate changes W, the rail
    cross-fades as a plan change instead of sliding. Rare at today's
    routes: W follows the headway unless `T_slow` passes 100 minutes at
    Alameda or 50 on a 15-minute route.
  - **At the terminal** ([track-continuum.md](../design/track-continuum.md#at-the-terminal)) the
    rail has no buoy for a boat that departs today, and its captions say when it
    departs and arrives (`Departs at 4:35`, `arrives 5:45`); the engine's plan there has no time to the terminal, but W
    still reads the plan's own minutes (`effectiveMinutes`), so arriving
    doesn't rescale the rail (`TripModelTest`).
  - **Rail key** (`railKey`): the pair, W, the margin and FROM's typed time.
    A change is a plan change (a margin or bus-time edit, another pair) and
    cross-fades the whole rail (200 ms); a mode switch never changes it.
  - **Lane captions**: the engine's `captionWidest`, its
    `buoyCaptionWidest(plan, lang)` (every buoy the plan can show, so a line
    window or a two-digit estimate never grows the lane on a minute step),
    plus the buoy's caption (`Leave by 12:58 · <plan>`) in every offered
    mode, measured at the current width, text size and language.
  - `footTarget(ui, width, woodstock)` is `:core continuumLayout` (time only:
    every drawn glyph's bow and center, the beads, rings and the parked bead,
    the buoy at `T_eff − B`, the departed boat at `xBerth + 42`) mapped to
    looks: solid (your boat), outline (later, parked; Woodstock's 70 %
    later-sailing mark), dashed (past your leave time, likely boarding,
    departed at 55 % then 32 %), bead, ring. `marks` keeps the engine's
    captions for the drawn glyphs and a drawn buoy, in accessibility order.
  - How the foot moves is pure too (`footChange`, `glyphMotion`,
    `slideBeat`, `buoyMove`): `Place` (a new width: everything at once),
    `Swap` (another pair, a plan change, into or out of rest: 200 ms
    cross-fades), `Slide` (the buoy moved: a mode switch or a new estimate)
    and `Time` (the clock).
- **Drawing** (`ui/TrackDrawing.kt`, one `Canvas` in `ui/TrackFoot.kt`), back
  to front in `DRAW_ORDER` (`ui/TrackRules.kt`, pinned by `continuum.json`
  `motion.drawOrder`): the wave up to the berth; dashed boats and rings; the
  departed boat; the lamp buoy **in front of them** (fill and a 3 dp `panel`
  halo, then `ink`), so a missed hull shows on both sides of it; later
  boats and beads; your boat; the pier, over the departed boat (it sailed on
  under it); then the wave from the berth on. A dashed hull strokes only the
  silhouette (2.5 on, 2 off), since dashed windows read as noise at 40 dp.
  A bead is a 3 dp `ink2` dot and a ring a dashed 3 dp circle on `panel`,
  centred on the wave line; neither bobs. The departed boat drifts 10 dp out
  over its 2 minutes, read from the clock provider four times a second
  (`departedDrift`), placed under Remove animations. The pier, the wave and
  its drift, the mark's shapes and Increase Contrast are as before.
- **Motion** (`ui/TrackAnimator.kt`; track-continuum.md §4; timings from
  `continuum.json` `motion`, checked by `TrackModelTest`):
  - **A minute step** glides 1.2 s, only for exactly one minute; more at
    once cross-fades in place (200 ms). The buoy stays still.
  - **The leave-by passes:** solid to dashed and outline to solid, 600 ms.
  - **A mode switch** slides only the buoy, 600 ms, sine ease-in-out. A boat
    it crosses changes its look over 250 ms from `continuumLookDelay`
    (125 ms before the buoy reaches its bow); the old and new lit boats
    change together at `continuumLightHop`. No boat moves, at any instant
    (`noBoatMovesOnAModeSwitchAtAnyInstant` sweeps the demo day; nothing is
    held at the buoy). Only your boat, old or new, may change how it is
    drawn: a bead becoming its hull on the same bow jumps (`XMove.Jump`).
  - **Departure:** the boat glides past the berth under the pier (1.2 s),
    drifts, then fades (200 ms) when it leaves the rail.
  - A glyph that enters fades in (300 ms); one that leaves fades (200 ms).
  - **Remove animations:** places jump, looks cross-fade over 200 ms, and on
    a mode switch the buoy fades in at its new place (200 ms) instead of
    sliding.
  - The cold launch's draw-on, the label's fade and rise, the stale rest and
    the panel's height ease are unchanged.
- **The tap and the caption** (§5). A `pointerInput` over the whole foot:
  a tap goes to the nearest drawn glyph or the buoy along the rail within
  36 dp (`tapped`), at any height in the foot; open water dismisses. A hit
  shows the engine's caption (`title · status`, the title bold `ink`, the
  status `ink2`, a no-break space keeping the dot with the title) in the
  reserved lane, centred under the glyph and clamped 16 dp in
  (`captionLeft`), tied to it by a 1 dp `ink2` hairline from a 1.5 dp dot at
  the glyph down to the lane, following its bob; it fades in and out over
  200 ms and goes after 4 s. A second tap on the same glyph dismisses it,
  another replaces it (`captionAfterTap`). It follows its sailing: on a mode
  switch it re-words (a 250 ms fade from 25 %, instant under Remove
  animations) and starts its 4 s again; it goes with its glyph. While it
  shows, the resting `⚠ Likely boarding` hides, and the captioned sailing's
  row gets an 8 % `blue` wash (`Rows(washed = …)`, shared through
  `TrackCaption`, which `MainContent` and Woodstock's screen hoist). The
  glyph wobbles 2 s (the §17.1 numbers, not under Remove animations), with
  `HapticFeedbackConstants.CONTEXT_CLICK` and the splash request (both
  always). **The lane** is reserved at the widest of the lane captions and
  the resting label at this width, text size and language (one line in
  English at 393 dp, two at 320 dp with the largest text), so nothing below
  moves on a tap, a mode switch or a minute. No pointer hover on Android
  (the spec's hover is Mac and web).
- **TalkBack and Switch Access** (§6). The rail is a traversal group whose
  label is the engine's `groupLabel` (`Today's boats on the timetable.
  Their places aren't tracked.`: one stop, since Android has no group name
  that isn't one), then one merged element per drawn glyph in the engine's
  order (departure order, the buoy right after your boat, `traversalIndex`),
  `Role.Button`, labelled with the mark's `spoken`; its click shows the
  caption and announces nothing. Each element is 48 dp wide across the
  foot's whole height (60 dp and up), on its glyph, nudged apart where
  glyphs are closer than 48 dp so none covers another
  (`elementCenters`), and inside the foot. The caption and the resting label
  are never stops of their own (`hideFromAccessibility`,
  `clearAndSetSemantics`). The panel above is still one stop with
  `track.panelSpoken`; no progress semantics anywhere. The widget, tile,
  live countdown, shortcuts and notifications keep `answer.spoken` and the
  static v3 wave.
- **Settings → Display → `Wave motion`**: unchanged (the engine's label and
  footer; on by default).
- **The splash** (`ui/Splash.kt`) answers the same tap as the caption, the
  wobble and the haptic. It plays only when `SplashGate` lets it: `Default
  sound` isn't `Quiet`, the phone isn't on vibrate or silent, Do Not Disturb is
  off, a second has passed since the last one and 3 seconds since a leave alert. The continuum
  spec's tap row names only the wobble and the haptic.
- **Tests:** `TrackModelTest` (the wave; the foot is the engine's layout,
  one solid boat, the marks' order; the bow-to-buoy gap is the countdown;
  Leave now at the float, then dashed in its own place; boarding; the boat
  that left under the pier, its opacity and drift; **no boat moves on a mode
  switch** across Walk, Bike, Drive and Bus at 288 to 448 dp, with one
  rail key and one W; the light's one beat; the lane's buoy captions; the
  kinds of change; taps, captions and their placement; the elements never
  covering each other; the shared view rules against `continuum.json` and
  the bob against `cases.json`; the draw order), `TrackTapTest` (a tap
  shows the caption, washes the row, wobbles, and goes after 4 s; a second
  tap, another glyph and open water; the buoy's and the departed boat's
  captions; Remove animations; rest; a TalkBack activation, the elements'
  48 dp and their places; **on screen, Drive to Walk: every boat's drawn
  place stays put frame by frame while the buoy slides, and the caption
  re-words and restarts**; the `SplashPlayer`), `TrackMotionTest` (the
  ambient's run conditions; the stale rest; the buoy whole in front of a
  missed boat; a plan change cross-fades the buoy; a new width; the
  draw-on; the group and its buttons), `TrackPlayfulTest` (the wobble and
  the splash gate), `TrackScreenshotTest` (`track_*.png`: light, dark,
  320 dp, the largest text, Spanish, Traditional Chinese, a tapped boat,
  buoy, later boat and boarding boat, Drive and Walk and the switch 300 ms in
  with its Remove-animations twin, the departure and the boat under the
  pier) and `WoodstockTrackScreenshotTest` (one yellow boat, later marks,
  the dashed missed shuttle, the departed shuttle never yellow, a tapped
  shuttle's caption). The accessibility audit's icon-button contrast check
  reads a rail element's box as mostly wave; it is noted, not a finding
  (`A11Y-AND-10` in [testing.md](../testing.md)).
- **Open on Android** (besides the spec's B to J): whether a caption tap
  splashes; offered modes not yet estimated count with their usual time; the
  mode switch not watched on a device, nothing felt (haptic) or heard; RTL
  not checked; the lane in zh and vi at the largest text (J).

## Offline sync

### Bundled snapshot

Every build ships the real SF Bay Ferry timetable in
`assets/timetable/sfbay-snapshot.deflate` (built by `make bundle-timetable`
from the live feed: raw DEFLATE of `{apiVersion, region, generatedAt,
manifest, terminals, days}`, where the manifest, catalog and day files are
exactly what `/v1` serves for that version; sidecar `sfbay-snapshot.json`).
`BundledTimetable` streams it through `Inflater(nowrap = true)` and
`android.util.JsonReader`, so only the manifest, the catalog and the kept day
files are ever in memory, and it stops after the manifest when nothing is
needed. `TimetableRepository.installBundled()` runs at app start (and at the
start of every sync):

- nothing cached, or the bundle's `publishedAt` is newer than the cached
  manifest's (another version): install it like a sync would, catalog and
  yesterday … today + 13 first, then the manifest (no ETag), then prune;
- the same version: copy over only the missing days of that window, so a
  phone that stays offline rolls forward through the bundle's coverage;
- a newer version from the service: leave the cache alone.
- the service replaced this same bundle version before (recorded in
  `meta.json`): leave the cache alone. The service is authoritative, so a
  rollback or an ingest that lags the APK doesn't make the two replace each
  other on every start and sync. Only a different, newer bundle (an app
  update) installs over a service timetable, and then the old sync time is
  cleared so the next visible start syncs again.
- coverage already ended (a stale APK installed offline): the bundle's last
  day is kept, so the answer is `Timetable expired` with the date it ended,
  not `Coverage unknown`.

Reading stops after the last wanted day (days are in date order), so a first
install inflates about a sixth of the document. Nothing reads the cache on the
main thread: `TimetableRepository` starts empty, and `load()` reads it once on
`Dispatchers.IO` under the repository lock (every install, sync, realtime poll
and Reset loads first). `WhenBoatApplication` starts `AppGraph.start()` on a
background thread; receivers, the widget, `afterDataChange`, the live
countdown and the screen's refresh wait for `AppGraph.ready()` before they look
at a snapshot. Building the graph doesn't even look up `filesDir`. Measured on
the emulator with a 15-day live cache: the main thread used to wait 358–433 ms
for the profile (the repository read the cache in its constructor); now it
waits 1–5 ms, and `am start -W` went from 1.05–1.5 s to 0.61–0.73 s. While the
cache loads, or the first install runs, the main screen shows the masthead
only; `Getting the timetable…` appears only if it takes longer than 1.5 s. The bundled manifest has `realtime.supported:
false`; realtime status comes from the live manifest after the first
successful sync.

**Storage.** Every cache write goes through a synced temporary file. On a
disk that can't be written (full, read-only) the app keeps answering: an
install answers from the bundle held in memory, a sync reports
`Failed("storage")` and keeps what it had, and the status file is best effort.
App-wide scopes log an `IOException` instead of crashing (`StorageErrors`).
WorkManager starts on demand with `WhenBoatApplication`'s configuration (its
startup initializer is removed in the manifest): when it can't open its
database it hands the `IllegalStateException` ("The file system on the device
is in a bad state…") to the initialization and scheduling exception handlers,
which log it, and only the background refresh waits for the disk to recover.
Setting a reminder whose record can't be saved takes its alarm back and the
sheet says `The phone's storage is full, so the reminder couldn't be saved and
no alert was set.` Files that can't be read (a torn write) are deleted on load,
so the bundle or the next sync puts them back. Checked on the emulator with
`/data` filled by `fallocate` ([testing.md](../testing.md#android)).

### From the service

`TimetableRepository` (HttpURLConnection, no SDKs):

1. `GET /v1/regions/sfbay/manifest` with `If-None-Match`.
2. Terminal catalog, when its `scheduleVersion` differs from the manifest's.
   It is stored under that version (`catalogs/{version}.json`, like the day
   files) and read only with the manifest of the same version, so a sync that
   gets a new catalog and then fails on the days never pairs it with the old
   timetable. A catalog of another version than the manifest it was fetched
   for fails the sync (published in between; the next sync gets a matching
   pair).
3. Versioned day files (`links.day`), yesterday through today + 13, inside
   feed coverage. Yesterday is kept so trips past midnight (GTFS > 24:00)
   stay visible. Files are immutable per version and only missing ones are
   fetched. A day in that range that answers 404 fails the sync (`day not
   found`): the days that came are kept, the last good sync time doesn't move,
   and the next sync asks for the day again.
4. The new manifest is committed only after its catalog and today's file are
   on disk, so a failed sync leaves the previous version fully usable. Other
   versions (catalogs and days) and days older than yesterday are then
   pruned. A cache from before catalogs were versioned keeps its one
   `terminals.json` only while it matches the manifest's version.
5. Realtime is fetched only while the app is visible (`VisibleRefresh`): it
   first waits for a sync of stale data, then follows the manifest, polling at
   its `realtime.pollSeconds` (minimum 15 s; 60 s when it names none) and
   starting or stopping whenever a newer manifest turns realtime on or off. A first launch on the bundle
   (which advertises no realtime) therefore starts polling as soon as the live
   manifest arrives. Each new document reconciles reminders and redraws the
   widget; leaving the app cancels it. A poll holds the repository lock, so a
   Reset never ends up with the previous realtime document in a fresh cache.
6. A failed sync is tried again while the app is visible (`VisibleRefresh`,
   `SyncFailure.waitSeconds`): after 30 s, then twice as long each time up to
   5 minutes, and never sooner than `Retry-After` asks (up to 15 minutes). It
   tries at once when the connection comes back (`ui/Online.kt`). The wait
   counts from the failure (`TimetableSource.retryWaitMillis`, on the monotonic
   clock) and goes on while the app is hidden, so a return after it is due
   tries at once. That covers a failed `Update now`, and a failure saved from
   the last time the app ran, whose wait starts as the app does.
   A failed sync that brought new files reconciles the reminders and redraws
   the widgets; one that brought nothing does neither
   (`AppGraph.liveSync`).

Raw JSON is stored in `filesDir/timetable/`. Boards are always rebuilt locally
with `:core buildBoard`. Board coverage is feed coverage ∩ the contiguous
cached run (`cachedRange`). A phone that has been offline too long therefore
shows **Timetable expired**, not "No boats today". With no data at all (which
the bundled snapshot makes rare) it shows "No timetable yet" and `Try again`.

`SyncWorker` (WorkManager) runs periodically every 6 h (1 h flex) with a
network constraint. An app opened when its last good sync is more than 3 h
old also syncs straight away. Every data or settings change goes through
`AppGraph.afterDataChange`, which reconciles reminders and redraws the
widgets and the countdown.

## Reminders ("Catch this boat")

The sheet opens from the panel's `Remind me to leave`, the `Remind me`
shortcut, the tile and the other boat a notice offers. No row and no tapped
alert opens it. It pre-fills the time to the terminal and `Arrive early` the
main screen counts with. The sound it starts on is the one
in Settings, which an alert's own choice never changes. `ReminderManager`
turns `:core planReminder` into side effects.

- **Key** `{region}|{serviceDate}|{tripId}|{originId}`. Re-arming the same key
  replaces the alarm (same PendingIntent identity) and never duplicates it.
- **Scheduling**: `setExactAndAllowWhileIdle` when `canScheduleExactAlarms()`.
  Otherwise Android's default inexact window opens at the trigger and can run
  an hour late, after the boat has gone, so the alert is a `setWindow` that
  *ends* at the alert's time (up to 10 minutes early, never late) plus an
  allow-while-idle backup at that time for a phone in Doze. Whichever arrives
  first posts; the other is cancelled. The sheet says exactly that and links
  to "Alarms & reminders"; the main screen says `Reminder set · about 4:55 PM`.
  An exact alert gets the same allow-while-idle backup at its time (inexact,
  so it never comes early); when the exact alarm fires first, posting cancels
  it.
- **Delivery** (`:core deliver`, pinned by `reminders/cases.json` `deliver`):
  Android delivers alarms late under Doze, a standby bucket, an inexact
  window or restricted battery use (then only when the app is next opened).
  Whatever arrives (the alarm, its idle backup, or an alert missed while the
  phone was off and found by a re-arm) goes through `deliver` with the newest
  board for the pair first: `drop` once the boat has left (its effective
  departure: a fresh earlier estimate, else the timetable time; a delay never
  extends it) ends the reminder with nothing posted, never `Leave now`;
  `remove` (cancelled, skips the stop, gone) posts the removal notice instead
  of the alert; `show` posts the engine's title and body, stamped with the
  delivery instant (`setWhen`), never the planned one, so a late alert doesn't
  look on time in the shade.
- **Renamed trips** (`:core reconcile`'s re-key): SF Bay Ferry's trip ids
  embed the calendar period, so a new feed version can rename every trip.
  When the newest board verifies the reminder's date and lists one sailing
  with its service date and scheduled departure under a new trip id, the
  stored reminder takes the new trip id, sailing id and key silently; its
  alarm is replaced by one under the new key at the same instant (if
  AlarmManager refuses, the old key and alarm stay and the next reconcile
  tries again). None or several such sailings: it's gone, as before. Only a
  reminder that stays armed (`keep`, `moveEarlier`) gets an alarm under the
  new key; when the same reconcile or delivery fires, drops or removes it,
  the old alarm is just cancelled, so no allow-while-idle alarm is set only
  to go off at once. The reminder keeps its notification id
  (`ArmedReminder.notificationId`, from the key it was first armed under and
  kept when the same sailing is armed again), so a later `Reminder removed`
  notice still replaces an alert posted under the old key. If the alert has
  already sounded and is still showing, it's rebuilt silently
  (`setOnlyAlertOnce`, same text and time) so a tap opens the renamed
  sailing; a dismissed alert stays dismissed.
- **Process start re-arms**: revoking "Alarms & reminders" cancels the app's
  exact alarms and kills it with no broadcast. The inexact backup survives, so
  the alert still comes (possibly late, and not after departure), and every
  process start re-arms the stored reminders (inexactly if it must) so the UI
  shows that state.
- **Every "Reminder set" says how it will arrive** (`reminderDelivery`): on
  time, `about` (inexact), that it can't sound (notifications, or that
  alert's channel, are off), or that battery use is restricted
  (`ActivityManager.isBackgroundRestricted`: Android then holds every alarm
  until the app is opened). The main screen says `Reminder set · about 5:00
  PM`, `Reminder set · notifications are off` (Apple's words) or `Reminder set
  · battery use restricted`, the last two with a struck-through bell (Apple's
  `bell.slash`); rows, full-timetable rows and the tile read "reminder set for
  about 5:00 PM", "reminder set for 5:00 PM, but notifications are off" or
  "…, but battery use is restricted"; the sheet shows the filled bell and
  `Reminder set for 5:00 PM` only for an on-time alert that can sound, and
  otherwise the inexact sentence with "Allow on-time alerts", `Reminder set
  for 5:00 PM, but notifications are off for this alert, so it can't sound.`
  with "Open notification settings", or `Alert set for 5:00 PM, but battery
  use for WhenBoat is restricted, so Android holds the alert until you open
  the app.` with "Allow background battery use" (the app's system page).
  Settings → Leave alerts lists the same restriction with that link.
- **Confirmation honesty**: the engine's `Boat horn set for 5:00 PM` is shown
  only when the alarm was accepted as exact, the horn channel is enabled with
  sound, *and* battery use isn't restricted. Otherwise the sheet shows the
  real state: notifications off (no alarm), channel blocked (no alarm),
  channel silent, battery restricted, inexact, or scheduling failed.
- **POST_NOTIFICATIONS** is requested when the rider taps "Set reminder",
  never at launch.
- **Cold starts** (a notification, the widget, a shortcut or a link opening a
  process that wasn't running) wait for the stored settings, reminders and the
  bundled timetable before acting, so the sheet is pre-filled with the
  rider's stored time and a widget tap shows the trip the app chooses. Links naming a date that isn't one, or terminals this timetable
  doesn't serve, are ignored. A reminder sheet restored after process death
  closes at once, because `ReminderSheetHost` closes a sheet whose board isn't
  loaded (`MainActivityTest`); `HereReminderTest` checks what was saved.
- **The boats a sheet offers** in the place of its own are the engine's
  (`:core alternativesAfter`), from a board of nine days starting at the
  sailing's date (`TimetableSnapshot.boardFrom`) with the suspended boats
  marked. So the day's last boat offers tomorrow's, and Friday's offers
  Monday's on a weekday route. While the sheet is open it follows its boat to a
  new trip id (`SheetState.following`, `:core sameSailing`). A boat that has
  gone from the timetable keeps its time in the sheet, with the ones after it
  offered. On a day whose timetable is missing, the sheet keeps the boat, says
  the date's line (`No verified timetable for tomorrow yet`) and offers nothing,
  and an alert that is set stays and can be removed (`:core unlistedSailing`).
  `Set alert` answers with the same words when the timetable drops the boat as
  it is pressed (`ReminderSheetController.arm`).
  A sheet opened for a boat with an alert starts from the departure the alert
  saved (`ReminderSheetTest`, `AppViewModelTest`).
- **Reconcile** runs on every data refresh (`AppGraph.afterDataChange`: a
  sync, each realtime poll, a cache load, the bundle) for every stored
  reminder, with its saved minutes and sound, and applies `:core reconcile`
  (docs/domain/leave-time.md, "Reconcile"; pinned by
  `reminders/cases.json` `reconcile`):
  - `departed` (now at or past the effective departure: a fresh earlier
    estimate, else the timetable time): removed silently, never `Leave now`.
  - `keep` while the data doesn't verify the date: missing data is never a
    cancellation.
  - `remove` (cancelled, skips the stop, or gone from a timetable that
    verifies its date): the alarm goes, a notice with up to two
    alternatives, from the same nine days, is stored and posted on the
    quiet channel. Alternatives are named by `:core alternativeLabel` (`Use the 6:05 PM ferry`, `Use the
    7:10 AM ferry tomorrow`), relative to now when shown, and one that has
    left is no longer offered (`noticeUi`); nothing re-arms automatically. This also reaches a rider whose alert has already sounded.
    The notice names no day, so it ends by itself (`:core removalHolds`,
    `ReminderNotice.holds`): when its boat would have left if it offers none
    still to leave, when the last one it offers leaves, or at terminal midnight
    after its boat's departure, whichever is first. The screen wakes for each,
    and `AppGraph.endNotices` deletes it from the store then and on every data
    refresh. A notice saved without the departure ends with the service date in
    its sailing's id. The notification that said the same goes with it
    (`ReminderManager.endingNotices`), also when the rider dismisses the notice,
    sets a new alert for the boat or resets. With the app closed Android takes
    it down at that midnight, or at the departure when there was nothing to
    offer (`ReminderNotice.lasts`).
  - `fireNow` (a fresh earlier estimate pulled the deadline into the past):
    the engine's title and body, once, now.
  - `moveEarlier`: the alarm is replaced; only once AlarmManager accepted it,
    the stored title and body say the new leave time and a notice under the
    panel shows the engine's confirmation (`Boat horn set for 4:57 PM`, with the filled bell) and summary, or `Reminder set · about
    4:57 PM` / `Reminder set · notifications are off` when the alert can't
    sound on time. The countdown moves with it. If AlarmManager refuses, the
    old alarm and its words stay and nothing is said.
  - Never later, never twice: a delay, a stale or cleared estimate, or the
    same data again is `keep` (no re-arm, no second confirmation).
- **An alert sounds once.** Delivering it (the alarm, `fireNow`, or a reminder
  missed while the phone was off) marks the stored reminder `sounded`, sets
  its alert time to now at the latest and cancels its alarm and idle backup;
  the reminder itself stays until its boat leaves, so a later cancellation
  still reaches the rider. Screens, the tile and the countdown use only
  reminders still waiting to sound (`ReminderState.armed`), so the bell clears
  when the alert sounds, as before. A sounded reminder is removed by the next
  reconcile or process start after departure.
- **Re-arm** on `BOOT_COMPLETED`, `TIME_SET`, `TIMEZONE_CHANGED`,
  `MY_PACKAGE_REPLACED`, exact-alarm permission grants and every process
  start (`AppGraph.rearmAll`). A reminder missed while the phone was off is
  delivered then through `deliver` (above). `TIME_SET`/`TIMEZONE_CHANGED` also make a visible screen
  recompute at once (the zone note, `today`, its next wake-up).
- **Firing**: the receiver runs `deliver` (above). The idle backup of an
  alert that already sounded posts nothing. Tapping opens
  `whenboat://sailing/{id}`: the full timetable over Next boat, at that
  sailing's highlighted row, with no reminder sheet. After an alert that has
  sounded, the panel behind it is about that boat again, also once the rider
  tapped `Show 6:05 ferry` or picked another one.
- The bell on rows is part of the row's label ("…, reminder set for 5:00 PM",
  or how it will really arrive, above). The sheet inspects, edits and removes
  the reminder. Changing the viewed route never touches reminders.

### Channels

Created once at startup when missing and never recreated, so the rider's
changes stick. The two for route alerts are made for the first one shown, so
only a rider who uses them finds them in the phone's settings.

| Id | Name | Importance | Sound |
|---|---|---|---|
| `leave_alerts` | Leave alerts | HIGH | `android.resource://<pkg>/raw/whenboat_horn`, USAGE_NOTIFICATION |
| `leave_alerts_quiet` | Leave alerts (quiet) | HIGH | none (vibration on); also carries cancellation notices |
| `leave_countdown` | Leave countdown | DEFAULT | none, no vibration, no badge; the ongoing countdown (DEFAULT keeps its status-bar icon and its eligibility for promotion). WhenBoat; Woodstock's Show on Lock Screen is built but off |
| `on_my_way` | On my way | HIGH | default sound and vibration, no badge; WhenBoat only. Every trip post is silent and alert-once except the one `cannot` alert per trip |
| `after_trip` | After your trip | DEFAULT | the phone's own; WhenBoat only: whether the rider made the boat, and the parking reminder |
| `route_alerts` | Route alerts | DEFAULT | the phone's own |
| `route_alerts_quiet` | Route alerts (quiet) | LOW | none |

Settings has one "Notification settings" row (the app's page, listing every
channel) and "Preview boat horn", which plays the bundled sound only on a
tap. `res/raw/keep.xml` keeps the
horn through resource shrinking.

Turning route alerts off, by the switch, an age with no route alerts or Reset,
takes down the ones still showing (`clearRouteAlerts`).

The commute heads-up is retired and nothing schedules it. `HeadsUp.kt` only
cancels an alarm an older build left set, at every start (`AppGraphTest`). The
`heads_up` channel isn't created, and every start deletes the one an older
install had, which takes down a heads-up still showing
(`Channels.removeRetired`, `ChannelsTest`).

## Widget

`LeaveWidgetProvider` is a RemoteViews widget in the calm v3 style: one sky
panel (`panel`, system corner radius), no border.

- **Small (default 2×2):** `Leave` (15 sp `ink2`), `5:00` (52 sp bold `ink`),
  `5:20 ferry` (15 sp medium), `to Alameda Seaplane` (13 sp `ink2`, 2 lines),
  and the wave along the bottom edge with the boat on its second crest. The
  boat is dropped below 120 dp of width. `Demo timetable` sits at the end of
  the `Leave` line when the data is synthetic.
- **Medium (from 300 × 180 dp, more at larger text sizes; `mediumMinSize`
  below):** the same stack on the left; on the right FROM/TO in the route style
  (hollow and filled dots joined by the dashed line, short names,
  `FROM` and `TO` above them) and the engine's next line (`Next option: leave 5:45`).
- Other states (`No more boats today`, `Timetable expired`, `Pick your
  terminal`, `No timetable yet`) show the headline at 24 sp over its detail.
  `Departs at 5:20`, with no time to the terminal, is over where the boat goes
  (`to Alameda Seaplane`).
- The content is centred in the space above the wave, so a taller cell (a
  real 4×2 is taller than 2 rows of the golden) has no empty band.
- **Large text:** a widget's box is fixed, so its text follows the system
  font size only up to 1.3×; from 1.3× the small stack drops `to Alameda
  Seaplane` and the demo marker shortens to `Demo` rather than clip. `Leave`
  never gives way. The medium (two-column) layout is used only in a box where
  every line fits at the current font scale (`mediumMinSize`: 300 × 180 dp at
  1×, 330 × 200 below 1.3×, 360 × 220 from 1.3×); a shorter or narrower wide
  box gets the small stack. A Pixel's 4×2 is about 360 × 223 dp and its 2×2
  about 172 × 223. `ScreenshotTest`'s fit check fails if any line is cut by
  its view, its container or the widget's edge, ellipsized (other than the
  demo marker) or under the wave. Sizes are set when the widget is drawn, and
  opening the app redraws it, so a font change shows as soon as the rider
  comes back to WhenBoat.

The widget text is the engine's glance text (`:core glanceText`, pinned by
`glance/cases.json`): the title `Leave 5:00` (split only for layout;
`leaveParts` must rejoin to it exactly) and the ferry `5:20 ferry`, the
scheduled departure, never the estimate. The `to Alameda Seaplane` line is
the widget's own join. Outside leave states there is no ferry line, so
tomorrow's boat never shows as a dayless `7:10 ferry`: the widget shows the
engine's headline over its detail, or over the destination with no leave time
(`TooFarFlagSurfacesTest`). A title whose time comes first (`09:35 出发`) is
shown as a headline too, and a headline of words wraps only at its spaces: a
Chinese word's characters are held together with word joiners (`wordsWhole`, `WidgetWordsWholeTest`),
so zh-Hans on a 24-hour clock never draws `09:35 出` / `发`. The small
stack's leave time is one line sized to the widget's own width
(`fitTime`, `WidgetTimeFitTest`). A five-character time (`09:35` on a
24-hour clock, `10:10` on any) is wider than a phone's 2×2 at 52 sp, so
it's drawn smaller until it fits; a time that fits keeps 52 sp, and so
does the medium layout. It never shows a countdown. On Android 12+ it uses
responsive `RemoteViews(Map<SizeF, RemoteViews>)` (narrow, small, medium); on
10–11 it picks a layout from the widget options. `updatePeriodMillis="0"`:
the widget redraws on data changes and once at the earliest of
`glanceNextChange` (the next terminal-local midnight, just after the leave-by
passes, a fresh estimate going stale, a suspended boat's leave-by, a boat in
port leaving), the end of the too-far flag and the trip decision's next leg,
via a non-waking `AlarmManager.RTC` alarm that is exact when exact alarms are
allowed, always with a 10-minute window alarm as a backup (Android's default
inexact window can run an hour, leaving `Leave 5:00` up after 5:00). Revoking
"Alarms & reminders" removes the exact alarm and ends the process without a
broadcast; the window survives, so the widget still moves on within 10 minutes.
Each redraw sets both again for the next change, so the backup only fires when
the exact alarm didn't. It never polls.

A tap opens `whenboat://board?from&to&auto=1`: the trip the app chooses, never a
pick. Android 12+ uses `res/layout/widget_preview.xml` (the small layout with
example values) in the picker; 10–11 use
`widget_preview_image`. Settings → "Add the widget to your home screen" uses
`requestPinAppWidget`.

### The big number is never cut

`widget_big` (52 sp, `letterSpacing="-0.035"`, `wrap_content`) is not
clipped to its own box: the two layouts above it (the padded row and the
column) have `clipChildren="false"`, and the number has an invisible shadow
of radius 8. The widget's root still clips to the widget.

- **Why.** By default a view draws nothing outside itself: a parent clips
  each child to the child's bounds, and `TextView.onDraw` clips the text to
  its content box (widened only by the shadow radius). Android 15 and later
  take tracking off the two ends of a line, so the ink fits the measured
  width there. Android 10 to 14 (minSdk is 29) put half the tracking
  outside each end: the line starts 0.91 sp left of the view and its last
  glyph ends that much nearer the right edge, which cut a digit with no
  side bearing (the left tip of the `4` in `4:05` at the default font
  size; a trailing `4` and a leading `3` at larger ones).
  `clipChildren="false"` answers the parents' clip and the shadow answers
  TextView's. `@color/widget_big_no_shadow` is transparent but not 0,
  because TextView ignores a shadow whose colour is 0. Making the view
  `match_parent` would not have helped the left
  edge, which is where the content box starts either way.
- **Tests.** `WidgetNumberClipTest`, for the small, medium and picker-preview
  layouts at font scales 1 and 2, every first and last digit:
  `…DrawsItsWholeNumber` renders the view as this platform lays it out
  (Robolectric's native text is the API 35+ behaviour) against the uncut
  text, and `…KeepsItsWholeNumberOnAndroid10To14` draws the same laid-out
  text moved half a tracking step each way through the clip the view tree
  really has (TextView's own, then every view whose parent clips its
  children, up to the widget's root). **Not run on a device:** no API 29–34 system image was
  available, so the Android 10–14 half is a model of that layout, not
  a recording of it. The widget goldens (API 36) are unchanged. The fix
  leans on two TextView internals: its clip widens by the shadow radius,
  and a shadow colour of 0 means no shadow (so the colour is transparent
  white). `shadowRadius` is raw pixels: the worst case, the picker preview
  at font scale 2.0 on a 640 dpi screen, needs 7.3 px of the 8.
  `theShadowRadiusCoversHalfATrackingStepAtTheLargestSizeAndDensity` fails
  if `TIME_SP`, `MAX_TEXT_SCALE`, the tracking or the radius changes past
  that. Looking at it on an API 29–34 device is on the release checklist.

## Shortcuts, Quick Settings tile and live countdown

The Android extras from [`surfaces.md`](../design/surfaces.md). None of them
names the app: each shows the mark and the engine's text.

### App shortcuts

`res/xml/shortcuts.xml` declares three **static** shortcuts, so the launcher's
long-press menu and the Google assistant have them from install, before the
app has ever run:

| Id | Label (long / short) | Opens |
|---|---|---|
| `evening` | Your way back / Way back | a pick of the seed reversed |
| `morning` | Your trip / Your trip | a pick of the seed, the rider's first trip |
| `remind_next` | Remind me for the next boat / Remind me | the reminder sheet for the boat the main screen answers with |

- **`Your trip` and `Your way back`** with no seed open the trip the app
  chooses, never a pair nobody chose (`showCommute` in `AppViewModel.kt`).
- **Remind me** opens the sheet over the main screen; nothing is armed until
  the rider taps `Set leave alert`. With no boat to catch, the main screen's
  honest answer is all that shows. A cold start waits for the bundled
  timetable and reads the stores, so the sheet is pre-filled with the
  trip's minutes, not defaults.
- **Assistant:** the same file declares the `actions.intent.OPEN_APP_FEATURE`
  capability, with each shortcut's names (`res/values/strings.xml`
  `shortcut_*_names`) as inline inventory: "Hey Google, open evening commute
  on WhenBoat". The assistant starts `MainActivity` with a `feature` extra
  that `Shortcuts.linkForFeature` maps back to the shortcut's link, by id or
  name in any case.
- Shortcut intents are explicit and use `whenboat://commute/{evening|morning}`
  and `whenboat://remind[?sailing=…]`. Those hosts aren't in the manifest's
  intent filter, so a browser can't open them.
- `targetPackage` in `shortcuts.xml` must equal the application id; resource
  files can't use manifest placeholders, so `GlanceSurfacesTest` fails if
  `whenboat.applicationId` changes without it.
- **Dynamic shortcuts:** none are published. The three must be static for the
  assistant and the launcher to see them from install, and Android refuses a
  dynamic shortcut with a static one's id, so a dynamic copy would show twice.
  Handing dynamic shortcuts to Google's assistant needs
  `androidx.core:core-google-shortcuts`, which pulls in Firebase App Indexing
  (a third-party SDK, so ruled out). Instead the app calls
  `ShortcutManagerCompat.reportShortcutUsed` when the rider does the same
  thing in the app (the flip button, the panel's `Remind me to leave`), which
  is what launchers rank shortcuts by.
- Icons are adaptive icons on `panel`: the themed boat (`widget_mark`, from
  the brand file) for the commutes, the filled `blue` bell for Remind me.

### Quick Settings tile

`tile/LeaveTileService.kt`, a non-active tile named "Leave time" in the tile
editor, with the mark (`ic_stat_whenboat`) as its icon.

- **Label** `Leave 5:00`, **subtitle** `5:20 ferry`: the engine's glance title and ferry
  (`tileUiState` in `WidgetUiState.kt`, from `widgetUiState`), so it never
  counts down. With no time to the terminal it is `Departs at 5:20` over
  `5:20 ferry`. Other states show the engine's headline and detail (`No more
  boats today`, `Pick your terminal`).
- It's computed from local data when the panel opens, and follows the stores
  while it listens, so setting or removing an alert from the sheet it opened
  shows at once. Nothing polls.
- **Active** (accent) only while a leave alert is set for that sailing, with
  the state description "Reminder set for 5:00 PM"; inactive otherwise.
  TalkBack reads the engine's full glance text (`Leave 5:00. 5:20 ferry to
  Alameda Seaplane`).
- **Tap** opens the reminder sheet for exactly the sailing the tile showed
  (`whenboat://remind?sailing={id}`), over the main screen; with no sailing it
  opens the app. On a locked phone it unlocks first. Android 14+ uses the
  `PendingIntent` form of `startActivityAndCollapse`.
- Demo data puts `Demo` first in the subtitle (`Demo · 5:20 ferry`) so a
  narrow tile can't cut the marker off.
- Android 16 QPR2 adds small tiles that show only the icon; a rider resizes
  the tile to see its label.

### Live countdown (Live Update)

Built from [live-activity.md](../domain/live-activity.md)'s
"Android: Live Update" section. Every word on these notifications is `:core
liveContent`'s (pinned by `service/fixtures/live/cases.json`); the system
draws only the chronometer's digits and the `ProgressStyle` bar. Not yet run
on an emulator or a device: what's below is checked by JVM and Robolectric
tests (the notification drawn with Android 16's own templates), not on
hardware. The chip, promotion and the Lock Screen aren't checked.

**Layer 1, the countdown** (`reminders/LiveUpdate.kt`, typed only):

- **Starts** when it is a leave alert's turn (WhenBoat; 3 hours before
  leave-by), or from **Show on Lock Screen** with no alert: a link in
  the reminder sheet (`Remove from Lock Screen` once it shows), for a boat
  leaving within 8 hours, as on iOS. Woodstock: **Show on Lock Screen** under
  the answer starts it for the next shuttle, built but off
  (`LiveFeatures.WOODSTOCK_COUNTDOWN`); Woodstock's alerts don't start one.
- **One alert at a time** ([live-countdown.md](../flows/live-countdown.md#pick-one-alerts-countdown),
  `:core countdownAlert`, pinned by `live/holder.json`): the soonest leave-by
  among the alerts still to sound and the one showing. Every look asks again
  (an alarm, an alert set or removed, the app opening, a trip's end). A sooner
  alert takes the place of a later one's countdown, and the later one comes
  back when its turn does. While an alert's countdown waits, or another boat
  holds the place, an alarm is set for the moment it can start
  (`LiveUpdate.Plan.nextStart`), so the second alert's countdown appears with
  the app closed. Setting the showing alert again with other minutes changes its
  countdown at once. When the rider is too far to walk or bike to the showing
  alert's boat, its countdown ends and the next due one starts in the same look
  (`LiveUpdate.turn`). A countdown the rider swiped away doesn't come back: its
  alert is marked in `reminders.json` (`ArmedReminder.countdownEnded`) until it
  is set again. `Show on Lock Screen` and On my way keep the place until their
  boat leaves.
- **One session** (`reminders/LiveSession.kt`): the boat it follows, its
  minutes and margin, and the engine's `follow` (the floors and the latched
  rolls). iOS keeps `follow` in the activity's content; Android writes it to
  one small file under `noBackupFilesDir` (`live-countdown.json`, the demo's
  `demo-live-countdown.json`), deleted when the countdown ends. Nothing
  derived from location is ever in it: a `cannot` roll (and every roll after
  it) is dropped before it's written, and a trip with location writes nothing
  but `onTrip`.
- **What it shows**, per the page's table (`reminders/LiveNotification.kt`,
  pure `LiveParts`): title = the headline, else `lines[0]`; text = the
  arrival (unless `lines[1]` gives the same one) and the one remaining line
  (`lines[0]` under a headline, else `lines[1]`), timed lines in their plain
  form (Android draws one chronometer); subText = the tags, then the big
  row's lead (`Leave here in`, `You have`, `Departs in`), or, under a headline,
  the timed line's own lead to the same instant (`9:05 ferry departs in`), so
  the digits never stand alone like a clock time; `when` + a counting-down
  chronometer to the big row's target, else the compact timer's;
  `setShortCriticalText("Now")` in `leaveNow`; `setTimeoutAfter` at `endAt`
  (final content: `dismissAt`); ongoing and `setRequestPromotedOngoing`
  except final content; `setLocalOnly(true)` (kept off
  watches); `On my way` as its action when the engine offers it (WhenBoat).
- **The bar** (Android 16): `ProgressStyle` segments `start → marks → end`
  in whole minutes (each at least 1, sorted, more than 10 collapse into
  one), the marks (`leaveBy`, `beThereBy`, Woodstock's `next`) as up to 4
  points strictly inside, the fill at the post instant, the boat
  (`widget_mark`) as the tracker on the countdown only, and the TO dot at the
  end. Android 10–15: no style (unchanged `SDK_INT ≥ 36` guard).
- **The next-boat switch, cancellations, the last boat, re-keying, missing
  data** are the engine's: at last call it follows the next boat with
  `Past your leave time for the 5:20 ferry` (Woodstock: no note); `keep`
  leaves the last post as it is (missing data is not a cancellation);
  `end` with content posts final content (non-ongoing, no chip, no bar) until
  `dismissAt`; `end` with none cancels at once.
- **The horn**, 5 minutes before leave-by, takes the countdown's place (same id, no
  tag; it removes every countdown before it posts), and gains `On my way`.
  While it shows, a look never brings the countdown back over it; its delete
  intent (dismissed) and the app opening bring the countdown back following
  the boat the engine names. An alert removed (or cancelled) before it
  sounded ends its countdown; after it sounded the countdown carries on.
- **Exact alarms.** Each post schedules its next look at the earlier of its
  `staleAt` and `nextChangeAt` with `setExactAndAllowWhileIdle(RTC_WAKEUP)`
  when exact alarms are allowed (a stale `Leave now` must not stay up in
  Doze). A look that finds no verified board reposts the posted face's
  fallback once its `staleAt` has come (or, after a process death, withdraws
  the countdown until a verified board is back). Without them it never posts content whose truth ends
  before `endAt`: it posts the engine's `fallback` (`Departs in`, no
  arrival, no `Leave here in` or `Leave now`) and looks again inexactly at
  `nextChangeAt`. `LiveNotificationTest` walks every post along the demo's
  evening (four plans, countdown and trip, both alarm states) and checks
  that each lasts until `endAt` or has an exact look at its `staleAt`. The
  demo's pinned clock never moves, so it schedules nothing.
- **Ends** with final content, when the rider removes the alert, swipes the
  countdown away (its delete intent: the alert that started it doesn't start
  it again), `Remove from Lock
  Screen`, on Reset or leaving the demo, and by itself at `endAt`.
- **Small icon:** `ic_stat_whenboat` for every glyph the engine names:
  `make assets` has no buoy or dock status icon.

**Layer 2, On my way** (`live/`, WhenBoat only):

- **Starts** only from a tap in the visible app: the reminder sheet's `On my
  way` link (when the engine offers it), or the `On my way` action on the
  countdown or the horn alert, an explicit, immutable intent to the
  non-exported activity alias `.OnMyWay` (which no other app can name;
  `MainActivity` handles it only for that component). It lands on the answer
  ([the rule](../domain/live-activity.md#starting-a-trip);
  `AppViewModel.toAnswer`, `AppViewModelTest`). From an alert, the panel is
  then about that alert's trip and boat, as after a tap on the alert itself,
  whatever was on screen. A link never starts a trip (`LiveTripSourceTest`).
- **The trip** (`live/LiveTrips.kt`) lives in process memory: its follow,
  the bands, the pending "can't" (`memory`). It cancels every countdown and
  posts its own notification (null tag, id `LiveTrips.NOTIFICATION_ID`) on
  the `on_my_way` channel (IMPORTANCE_HIGH, every post silent and
  alert-once except the one `cannot` post per trip), `VISIBILITY_PRIVATE`
  with the fallback as its `publicVersion` (a Lock Screen that hides
  sensitive content never shows a claim), `Stop` as its action, and no
  tracker on the bar (the boat is the destination).
- **With location** only when every gate condition already holds (the
  switch on, a precise grant, walk, bike or drive, exact alarms allowed,
  notifications on); `other` and a terminal the rider reaches their own
  way start a trip without location (a stored `auto`, the `Walk or drive`
  removed in 1.1, is the walk)
  (never a guess). `ContextCompat.startForegroundService`
  from the visible app starts `live/TripService.kt` (type `location`,
  `START_NOT_STICKY`, `setForegroundServiceBehavior(IMMEDIATE)`), and only
  once it's in the foreground do the platform's updates start
  (`here/LocationSource.kt` `AndroidLocationUpdates`:
  `LocationManagerCompat.requestLocationUpdates`, every 15 s, high accuracy
  on a walk or a ride and balanced on a drive, no minimum distance, no Play services;
  `android.location.Location` still never leaves that file). The demo never
  reaches the OS: it polls its injected fix every 20 s.
- **Each fix:** the gate (`live/TripGate.kt`, pure) first, then at most one
  evaluation per 20 s: `travelBand` and `paceBand` for the from-terminal
  (and the to-terminal, the other-end rule) → `LiveBand` (`floorMinutes`,
  `precise`, `agrees`) → `liveContent` with that `here`. It reposts when
  any field changes (which renews a claim's `staleAt` with a newer band), the
  bar's minute moves, or the engine sets `alert`. When the engine says
  `stopLocation` (arrived, a last-boat `cannot`, the cap), location stops
  and the last band keeps backing its claim until it expires.
- **The gate** runs before every fix and on every look: the trip
  notification posted, its channel not blocked, notifications on, located
  and not stopped, before `P`, under 90 minutes, the switch on, a precise
  grant, exact alarms. A lost notification ends the trip; anything else
  stops location (`STOP_FOREGROUND_DETACH`) and the trip goes on without it.
  While the service runs, the screen coming on and a channel or app block
  change make it look again. Looks are `setExactAndAllowWhileIdle
  (ELAPSED_REALTIME_WAKEUP)` at the earlier of the post's next look and `P`.
- **The main screen keeps the trip** while it runs
  ([trip.md](../flows/trip.md#keep-a-trip-in-progress)): `LiveTrips.pair` is
  the engine's trip in progress, so a fix, a pick, a link or a changed
  timetable doesn't change FROM or TO. There is no flip button, FROM and TO are
  plain words without a chevron, an open picker closes, and the other
  direction's timetable has no rows to tap. A pick made elsewhere (a link, a
  notification) waits, and shows when the trip ends.
- **After the process ends** nothing restores a trip with location (the
  plain countdown comes back). A trip started without location is noted in
  the countdown's session (only the instant On my way was tapped), so a look
  after a process death shows it again. When that boat has left, the look ends it
  and the next alert's countdown may start.
- **Ends** with final content at departure, at once on a late look, on
  `Stop` or a swipe (it stays ended: the countdown for that boat doesn't come
  back), on Reset and when leaving the demo.

**Woodstock** (built, **off** while
[woodstock.md](../design/woodstock.md) lists it under "Not in v1":
`LiveFeatures.WOODSTOCK_COUNTDOWN` is false, so the link never shows and
the flavor manifest removes `POST_PROMOTED_NOTIFICATIONS` again): the
countdown only, with `Show on Lock Screen` under the answer (not on a
no-service day). The next shuttle and the one after;
missing one moves on calmly with no note and no old-boat line; the fainter
next boat is one of the bar's points; no `On my way`, no trip channel, no
location service (its manifest removes the service, its permissions, its
receiver and the alias).

**Tests:** `CountdownTurnsTest` (two alerts: whose countdown shows, when the
other's starts, a swipe, a horn left in the shade, `Show on Lock Screen`),
`LiveNotificationTest` (the table, the switch, a trip, final
content, the fallback rule and the post walk), `TripGateTest` (one case per
condition), `LiveTripTest` (Robolectric, the demo: On my way takes the
countdown's place, `Stop` ends it, the public version, a trip without
location after a process death, a trip with location never restored, a
claim from the demo's injected fix tagged `Demo location`),
`LiveTripSourceTest` (who may start a trip, location or the service),
`GlanceSurfacesTest` (the countdown's notification fields, the horn and its
`On my way`, the countdown back after the horn is dismissed, `Show on Lock
Screen` with no alert, never later than the alert, the `live` glance
fixtures), `HerePrivacyTest` (exactly one `location` service, WhenBoat
only), `WoodstockSurfacesTest` and `WoodstockLiveTest`. Screenshots,
Robolectric's Android 16 templates (no chip, no promotion, no SystemUI):
`src/test/screenshots/live_*.png` (countdown, leave now, the next boat, the
fallback, the last boat, `You have`, on track, might make, can't, at the
terminal, the public version, departed) and
`src/testWoodstock/screenshots/woodstock_live_*.png`.

Riders can turn the countdown off per app (Android's Live Updates switch) or
silence either channel; Settings → Leave alerts links to the notification
settings.

### AppFunctions: follow-up

Not implemented. `androidx.appfunctions` (with `appfunctions-compiler`, a KSP
processor) reached a stable **1.0.0 on 2026-11-18**, but every release, from
1.0.0-alpha13 through 1.0.0 and 1.1.0-alpha01, declares `minCompileSdk=37` and
`minAndroidGradlePluginVersion=9.1.0` in its AAR metadata. This project builds
with compileSdk 37 and older AndroidX libraries (see the note in
`gradle/libs.versions.toml`: Compose BOM 2026.08+, core 1.19+ and lifecycle
2.11+ move together). Adopting it means:

1. Raise the libraries in that catalog note and re-record the screenshot
   goldens.
2. Add the KSP plugin and `androidx.appfunctions:appfunctions` +
   `appfunctions-compiler` 1.0.0. They bring Guava, `kotlinx-coroutines-guava`
   and AppSearch 1.1.0; check the APK size and update the privacy inventory.
3. Expose read-only functions only, such as "when should I leave for my
   ferry?" answered with the engine's text (like the iOS `WhenToLeaveIntent`).
   Setting an alert stays a tap in the app, because the honesty rules need the
   OS's answer shown to the rider.

Callers are system agents (Gemini) on Android 16+, through
`android.app.appfunctions`, which compileSdk 36 already has.

## Advisory banners

Owner-written advisories and operator alerts from `GET /alerts`, as one
banner per view ([docs/domain/advisories.md](../domain/advisories.md)). A
banner only: it never changes the answer, the rows, a reminder or a
notification. A `NO_SERVICE` advisory on a route still shows `Leave here in 12
min` under it.

- **Engine:** `:core selectAdvisories` (`Advisory.kt`) chooses from the
  cached list exactly as received, validating item by item: cache age (48 h),
  scope (route ids, either terminal, region-wide), dismissals, active periods,
  severity order, `N other notices`, attribution, glyph and `nextChange`.
  `pairRouteIds` takes the route ids from every cached day file, so the
  water shuttle's banner shows on a Monday with no trips. Pinned by
  `advisories/cases.json` (`hashVectors`, `dismissKeys`, `routeIds`, `cases`)
  in `AdvisoryFixtureTest`.
- **Fetch** (`data/Advisories.kt`, `AdvisoryRepository`): `manifest.links.alerts`,
  or `/v1/regions/{region}/alerts` for an older manifest, with `If-None-Match`.
  While the app is visible (`AppViewModel.whileVisible`, which covers the
  main and timetable views): when it becomes visible if the last attempt was
  at least 60 s ago, then every 5 minutes. The background sync asks
  too, because the widget, the tile and reminders mark
  [suspended boats](../domain/suspensions.md). No glance surface shows a banner. A 200 with a valid document (an object for
  this region with an `alerts` array) replaces the list and ETag and confirms
  it now, then drops this region's dismissal keys whose `(source, id)` is gone;
  a 304 confirms it now; anything else leaves the cache untouched. The request
  carries no route, terminal or identifier.
- **Stores:** `datastore/advisories.json` holds the list per region, its ETag,
  when it was last confirmed, and up to 50 dismissal keys (oldest dropped).
  Excluded from backup; cleared by Reset. The debug demo has no advisories.
- **Presentation** (`ui/AdvisoryBanner.kt`, the Notice style): the glyph (ⓘ,
  or Material's `block`, a circle with a slash, for `NO_SERVICE`, labelled
  `No service` for TalkBack) in the route rail's column, the header in 15 sp
  `ink` (verbatim; tapping it opens the list), then `Details` (opens the https
  link in the browser) and `N other notices` in `blue`, then the attribution in `ink2`,
  with ✕ (`Dismiss`) at the trailing edge. The links keep 48 dp targets that
  reach into the lines above and below, so the banner is as compact as the
  web's. Above the answer panel on the main screen and above the list in the
  timetable. `Notices for this route` is a bottom sheet: every visible item
  with its description, `Details`, attribution and ✕; it closes when the last one
  is dismissed. No new colours, no badges, no motion beyond the sheet's own.
  Never on the widget, the tile, the live countdown, shortcuts or
  notifications.
- The main screen and the timetable also redraw at the selection's
  `nextChange` (a period starting or ending, the 48 h cut-off).

## Arrivals (main rows, full timetable)

Built from [docs/domain/commute-model.md](../domain/commute-model.md)
section 4 (no route model, adjustment or direction changes).

- **Rows.** Main rows and timetable rows are one table (`ui/SailingTable.kt`,
  [components.md](../design/components.md#rows)). At a font scale of 1.5 and
  up each row is its time and words, joined by ` · `:
  `5:20  leave 5:00 · arrives 5:45`, h24 `arrives 17:45`, another day
  `arrives 12:10 tomorrow`. The words are `RowStatus.arrival` (main rows) and
  `:core arrivalLabel` row style (timetable rows), verbatim; null, and so
  absent, on cancelled, skipped, no-boarding, no-drop-off and `can't … there
  in time` rows. `past leave time` and `leave now · might make it` keep it.
  `RowWords` (`ui/RowParts.kt`) draws it: the status keeps its row style
  (medium `ink` on the answer's row), the arrival is always regular `ink2`;
  on one line when it fits, else broken only at a dot, which is then not
  drawn, with `arrives` kept beside its time (checked at 200 % font).
- **TalkBack.** The row's one node hears the arrival after the status:
  `5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM`, then any reminder;
  a timetable row with a connection: `…, arrives at 7:49 AM. For the 8:00 AM
  ferry …`.
- **The boat you're on.** `Answer.departed` (`:core departedRow`) as one
  quiet row above the upcoming rows: `5:20  departed · arrives 5:45`, styled
  like `past leave time`, plain text (no reminder, never a button), heard
  `5:20 PM ferry, departed, arrives at 5:45 PM`. It is in addition to the
  three upcoming rows. The screen redraws at its arrival and whenever a boat
  leaves port (`retainUntil`), so it appears and goes on time (`nextChange`).
  At the design-study instant (Mon 16:48) it shows the 4:35 (`departed ·
  arrives 5:00`), as the spec's table B0 does, so the main goldens gained
  that row. The full timetable shows the same boat first in its date's
  section (`4:35  departed · arrives 5:00`, heard `4:35 PM ferry,
  departed, arrives at 5:00 PM`, not a button), as Apple's and the web's
  do, and redraws at its arrival; other departed boats are still dropped.
  It keeps its connection line (connections.md, "Departed rows": which
  ferry a shuttle meets is a timetable fact, wanted most by the rider who
  just boarded it), heard after the arrival. When two day boards each have
  a boat on the water (a past-midnight trip on yesterday's service date),
  the timetable picks between them in the engine's own order (effective
  departure, scheduled departure, id), so it is always the main screen's
  boat (`TimetableReviewTest`).
- **Where rows show none:** widgets, the tile, the reminder sheet, and
  Woodstock. Leave alerts name no arrival either.
- **Other arrivals, never a row's.** The live countdown and the On my way
  notification draw the engine's `Arrives 5:45` (`LiveFace.arrival`,
  `reminders/LiveNotification.kt`). With no time to the terminal the answer
  itself names it, `5:20 ferry · arrives 5:45`, in the panel and spoken,
  Woodstock included.
- **Woodstock** leaves arrivals out of its rows by layout (`Variant.arrivals` = false →
  `UiInputs.arrivals`), on its rows and its timetable, and has no departed
  row on its main screen. Its `Full timetable` does list the boat you're
  on, as `6:10  departed` with its connection line and no arrival, so a
  rider who has just boarded keeps the line
  (`WoodstockConnectionsTest.theBoatYoureOnKeepsItsLineInWoodstocksTimetable`).
- **Timetable times.** A timetable row is the engine's row words, verbatim,
  like a main row: `:core computeAnswer(dayBoard, …).rows` gives each
  sailing still in port its status (`leave 11:50`, `past leave time`,
  `cancelled`, …) and arrival (`arrives 12:15`), and the departure is
  `clockTime`. So every shown time on a row has no day period (`11:45
  leave 11:25 · arrives 12:10`, 24-hour `17:20  leave 17:00 · arrives
  17:45`), as on Apple and the web. A fresh estimate is written the same way
  under the departure (`est. 5:15`, `UiInputs.estimate`) and heard after the
  status (`leave by 5:00 PM, estimated 5:15 PM`). At the terminal
  (`RowKind.AtTerminal`) and with no leave time (`RowKind.NoLeaveTime`) the
  status is the arrival, so the estimate is heard before it. What
  TalkBack hears keeps the day period on every time (`5:20 PM ferry, leave
  by 5:00 PM, arrives at 5:45 PM`), and so does the armed reminder
  (`Reminder set · 5:00 PM`, a confirmation). Section headers say the day;
  a boat past midnight says `tomorrow` under its time.
- **Not marked:** a later boat that arrives first is shown with both
  arrivals and nothing else.
- Tests: `ArrivalsModelTest` (rows and timetable carry the engine's arrival
  in h12/h24, none on a cancelled boat, the departed row's words, state,
  spoken form and redraw instant, none without arrivals), AccessibilityTest
  `theBoatYoureOnIsOnePlainTextLineAboveTheRows`, WoodstockModelTest
  `theShuttleShowsNoArrivalsAndNoBoatYoureOn`, goldens `main_boat_youre_on`
  (light, dark) and every main and timetable golden re-recorded.

## Connections (full timetable)

Built from [docs/domain/connections.md](../domain/connections.md)
with the spec's defaults (T 7, M 25, San Francisco and South San Francisco,
towards Alameda off, Q5). Display only, like an advisory: it never changes
the answer, a row's status, a reminder or a notification.

- **Where:** only the full timetable, for the pair a rule shows
  (`alameda-bohol-circle` → `jack-london-water-shuttle`): Woodstock's `Full
  timetable` Towards Oakland and WhenBoat's timetable for the same pair. Both
  are the shared `TimetableScreen`, so it's one code path. Never on the main
  screen's answer or rows, the widget, the tile, the live countdown,
  notifications or the reminder sheet: only `TimetableModel` calls
  `:core connections`. Towards Alameda has no rule in v1, so no labels and no
  note.
- **The rules** come from the [region pack](../domain/content-packs.md#the-region-pack)
  (`data/RegionPack.kt`), through `AppViewModel.region` and
  `UiInputs.connections`. ConnectionsTest pins the shipped pack to the
  fixtures' `config`.
- **Model** (`ui/TimetableModel.kt`): for each date section, `connectionsOn`
  builds the ferry boards (`oakland` → each of the rule's terminals) from the
  same cached day files as the shuttle's (offline, per date), and calls `:core
  connections` on the whole day's shuttle board, departed boats included, as
  the rule needs. Rows then get the engine's `label` verbatim
  (`TimetableRowUi.connection`). Boards are built with the snapshot's realtime
  document, so a cancellation or a breaking estimate removes a label, and
  nothing adds one. Nothing depends on the clock: labels change only with the
  data, which already recomputes the screen. `connectionsNote` is `:core
  CONNECTIONS_NOTE` when any listed row has a label.
- **Look** (`ui/TimetableScreen.kt`): one extra line under the row, from the
  time's leading edge to the bell column (`end = rowTrailingColumn`), in
  rowDay's 12 sp `footnote` style and `ink2`, 2 dp under the row's first line,
  under the rowDay or estimate when the row has one. No glyph (Q15 is open),
  no colour, never Woodstock's yellow. A row without a label is laid out
  exactly as before (its goldens are unchanged). Visible times have no day
  period, as the engine gives them. Two-ferry labels take two lines on a
  phone; a place name is kept whole when it wraps (`keepPhrasesTogether`, no-break
  spaces at render time only: `… and the 8:05 to` / `South San Francisco`,
  never `South` / `San Francisco`). At 200 % text the line wraps under the
  row and nothing truncates. The note is a 12 sp `ink2` line under the
  subtitle (and the `Demo` marker), below any advisory banner, before the
  first section header; the list's scroll-to-date counts it.
- **TalkBack:** the heard line is part of the row's one node, after the time
  and status and before the reminder, so a day of labels adds no swipes and
  the visible line is never its own stop: `7:42 AM ferry, leave by 7:32 AM.
  For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San
  Francisco. Reminder set for 7:32 AM.` A row without a connection reads as
  before (`8:04 AM ferry, leave by 7:54 AM`). The note is plain text read
  before the first section header. Read on an emulator as uiautomator's content
  descriptions, which TalkBack speaks; not heard aloud
  ([testing.md](../testing.md#android)).
- **Demo:** the debug demos have no Oakland ferries (Woodstock's synthetic
  shuttle week, WhenBoat's evening scenario), so demo mode shows no labels
  and no note. The real bundled timetable does, offline.
- **Tests:** `ConnectionsTest` (WhenBoat flavor, JVM: the rule equals the
  fixtures' `config`; every row on Tue to Thu, Fri, Sat and Sun equals the
  connections fixture's `operator` expectations in both clocks, through the
  app's own day files and boards; 11 of 24, 15 of 34 and 14 of 34 labelled;
  the note only towards Oakland; towards Alameda off although a `fromFerry`
  rule would label those boards; Monday; labels don't depend on now; the
  spoken order; a cancelled ferry, a cancelled shuttle and a late shuttle
  only remove; the main screen never carries a label or the note).
  `ConnectionTimetable` (test helper) builds the week as day files from the
  fixture's `operator` cases. `ConnectionScreenshotTest` (WhenBoat, Robolectric:
  the row node and the note's position, and goldens
  `src/test/screenshots/timetable_connections_{tue,tue_dark,fri,24h,font_200,narrow_360}.png`).
  `WoodstockConnectionsTest` (Woodstock: dock-label subtitle, labels, the
  spec's TalkBack sentence word for word with the study's 8 + 2 timing,
  Towards Alameda off, main screen and widget never labelled, goldens
  `src/testWoodstock/screenshots/timetable_connections_{tue,tue_dark,fri_dark}.png`).
  Every earlier golden is unchanged.

## The commute model (trips, pace, memory)

Built from [docs/domain/commute-model.md](../domain/commute-model.md)
(phase B, Android). Verified by unit and Roborazzi tests only: **not yet run
on a device or an emulator**, so the permission prompt, TalkBack's
announcement, the real location provider, widgets on a launcher and an
upgrade over an installed build are all unverified.

**Settings files.** Stored settings are schema v11 (v7 the commute model, v8
the one-time `Arrive early` reset, v10 the way of getting there per
terminal, v11 the saved commutes and the rest of the old copy deleted), and a
new install is `AppSettings.fresh()`. `LegacySettings` is the shape from before
v7: only the migration reads it, and nothing writes it. `tripModel` is always
written true, because builds 1.0 to 1.3 show the trip only then. Tests draw a
rider's trip with `Demo.settings`, `Demo.trip` and `ShuttleFixture.settings`.
Settings' `Your timing` is `TimingSection` (`ui/TripSettings.kt`) in both
flavors, with the engine's full `Getting there` list, so a new option
reaches Woodstock's `WoodstockSettingsScreen.kt` too. Both show the
timetable's last date, its version, the days saved and `Update now` in About
(`TimetableAbout`). Woodstock's dates are the shuttle's operator's
(`shuttleTimetable`).

| Piece | Where |
|---|---|
| Which trip shows (`chooseTrip`, `settlePick`, `pickTrip`, `tripAnnouncement`), the ask, the look after 10 s; a new fix chooses again only when it turns the trip on screen round (rule 5, `neverTowardsHere`, [commute-model.md](../domain/commute-model.md#never-towards-where-you-are-rule-5)) | `ui/TripController.kt` |
| Rule 5's fix: the freshest fix's straight line to each terminal, its speed and whether it is on land (`onLand`), before any terminal is confirmed (`HereState.tripFix`; Woodstock `anIndoorFixSouthOfTheDocksTurnsTheWayBackRound`) | `here/HereState.kt`, in memory only |
| The route and plan for a surface (the engine's trip on the main screen, the decision's leg on a widget) | `ui/TripsInputs.kt` (`tripRoute`, `tripPlan`, `tripSide`) |
| The timetable as `chooseTrip` reads it (catalog, boards, last departures); the first run's list (`setupTerminals`) and the picker's `Near you` rows (`nearTerminals`) | `trips/TripWorld.kt` |
| Nearest terminal and its hold, the fix the hold last acted on (for `Near you`), the gate, pace bands, the paced hold, `chooseMode`, the paced plan | `here/HereState.kt` (`located`, `nearYou`, `tripLookedUp`, `travel`), in memory only |
| One location path: the same `HereSession` and `HereController` take every fix | `here/HereSession.kt` (`nearAttempt`), `ui/HereController.kt` |
| The device file and the decision | `trips/TripStore.kt`, under `noBackupFilesDir` |
| Migration v6 → v8 (commutes to trips; skips the v7 → v8 `Arrive early` reset) | `:core` `engine/Migration.kt` (`tripFromCommutes`, pinned by migration/cases.json), `settings/LegacySettings.kt` (the old shape), `settings/TripMigration.kt` (the mapping), `SettingsMigrations.v6ToV7`, `AppGraph.settleTrips` |
| The old copy deleted ([rule](../domain/commute-model.md#the-old-copy-is-deleted)) | `SettingsMigrations.withoutTheOldCopy`, `AppGraph.settleTrips`, `AppGraph.forgetTrips` |
| The line, each row's travel, the next fix | `:core` `engine/CommuteRules.kt` (`usualTakesLine`, `rowTravel`, `refixAt`, pinned by pace/cases.json) |
| The ask, `Finding your terminal…`, the terminal list | `ui/TripSetup.kt` |
| `Your timing`, the location switch, `Trips WhenBoat remembers` | `ui/TripSettings.kt` (both products); the page it opens: `ui/TripMemoryScreen.kt` (`Screen.TripMemory`) |

**The trip.** The main screen shows the engine's trip and its caption
(`NEAR YOU`, `YOUR WAY BACK`, `DEMO LOCATION`, or none, as for a pick: then
the label is `FROM` alone). It is chosen again on a show, a newly held
terminal, a pick, a remembered trip, new settings or a new timetable
version, never on a clock tick or a realtime poll. A pick is renewed once
per visit, on the visit's first choice that shows it while visible; a lapsed
one is erased and never renewed. The first frame of a visit draws the trip
at once and holds back its caption until the first fix or 1 s
(`FIRST_FRAME_MS`). The flip button, the picker, Woodstock's switch, a board
link, a tapped alert (`showSailing`) and `On my way` on one are all picks (`pickTrip`); a pick
replaces this visit's automatic look. A tap on FROM or TO opens the picker on
that stop, and one tap on a terminal picks it and closes
(`:core pickStop`, [trip.md](../flows/trip.md#settle-a-pick)): the other stop
stays, unless no boat goes from a new FROM to it, when `:core
defaultDestination` chooses. The other stop itself turns the trip around. `Closest to me` in the picker clears
one; its value is the located terminal's name, `Not found yet` or `Location
is off`. With location off, choosing `Closest to me` turns the switch on,
which asks; after a refusal Android won't ask again (no rationale) so it
opens the app's settings page; with location on it takes a fix. Below it,
while location is on and holds a terminal or candidates, FROM's picker has
`Near you` (`TripController.near`, `HereState.nearYou`, :core `nearYou`,
[commute-model.md](../domain/commute-model.md#near-you-the-pickers-closest-terminals)):
the located terminal or candidates, then the terminals within 30 minutes
of the fix `nearHold` last acted on (within 20 km, by the quicker of its
walk and drive values), the quickest way there first, at most 4, among the
terminals the picker lists, and no group when that is one terminal or every
one of them. TalkBack hears "Selected" once: on `Closest to me` while no
pick is live, else on the FROM under `Near you` when it is there, else
under `All terminals` (`AccessibilityTest.theRoutePickerSaysSelectedOnce`);
the radios stay filled on every row of the current terminal. `HereState` keeps that fix and the
instant it was read beside the hold (`nearFix`, `nearNow`), in memory only;
a moving, imprecise or stale fix later changes nothing. It changes no trip
or answer. On the demo table about 7 km south of the Ferry Building the
rows are its three candidates (`TripAppTest`); Woodstock has no FROM
picker. `All terminals` always follows,
on FROM (every boarding terminal by name, the near ones included) and on TO
(the destinations by name), as on Apple. Rows are names only. A widget's
own tap is not a pick: its link carries `auto=1`
(`DeepLink.boardLink(auto = true)`), and the app then shows its own choice.
The tile and `Remind me` read the decision unless the main screen is on
screen. Only the located terminal alone turning the trip within a visit is
announced, once (`View.announceForAccessibility`), after any sheet, picker,
dialog or other screen over the main screen closes and the rider is back from
Live boats, and only if that trip is still shown.
Opening the full timetable records the look at once; setting an alert
records a picked look (memory only). `Remind me to leave` never shows at
the gate (`answer.atTerminal`). Automatic looks are never `picked`;
their `near` is the held terminal, else the first candidate. Woodstock
locates only between its two docks (`nearerEnd`), and finding a terminal
always asks for the walk's accuracy. The hint `Not your trip? Tap to change.`
shows only under a trip the app picked (`tripHint`): never under a pick, the
terminal chosen at setup or a migrated commute; a visit that counted it
keeps it to its end. On a first run the first fix that names a terminal ends
`Finding your terminal…`, confirmed or not (`tripLocated`, `HereState.likely`);
`Pick a terminal myself` ends it at any time (`stopFinding`), and it gives up
55 s after the ask was answered (`FINDING_MAX_MS`, as on Apple). A process that
ends before the first trip is remembered leaves the first run unfinished: the
next one takes it up (`takeUpFirstRun`, `setupState`'s `find`).

**The confirming fix.** `HereController.confirm` takes one more one-shot fix
20 s after a fix that left a terminal waiting in `nearHold` (two terminals
close together: west Alameda, Woodstock's two docks) or a band that is
precise but not yet agreeing, and one further if that one is still
unsettled; then it stops (`CONFIRM_TRIES = 2`). It runs after every fix,
the re-fixes included, two per trigger. The first run doesn't wait for it:
the trip shows from the waiting terminal, with no `NEAR YOU`. The list with
`You're a long way from the ferry` shows only when a fix actually said so
(`HereState.far`: `far` or `outOfArea`); a fix that settled nothing gives
`Couldn't find you`. The confirming fix is always a new reading, taken after
it was asked for ([the provider](#from-where-you-are-location)), so it is
at least 20 s after the first. The demo's pinned clock takes no confirming fix. The
second fix for a precise band and the bound of two are Android's reading of
the spec, not pinned by a fixture.

**At the gate.** The gate result lasts as long as its fix is current
(`NearTuning.MAX_AGE_SECONDS`, 120 s, from `HereState.trip.atAt`).
`PacedPlan.atUntil` carries that instant and `gateAnswer` adds it to
`hereChanges`, so the screen goes back to the usual time when it passes;
the re-fix follows `refixAt` (`HereState.tripRefixAt`), which counts from
the gate fix when the gate cell holds no band. A rider who walked away and reopened the app where no fix arrives
never still reads `You're at the terminal`. At the gate the words of every boat
that departs today are its arrival (`arrives 5:45`), in Woodstock too, whatever
boat is picked (`HereContext.atGate`), with no reach and no buoy; one after
midnight or on another day keeps its leave time, and past it the reach class of
a band from here (`leave now · might make it`), as on the track. A footnote that
names minutes there (the answer is another day's boat, or none) names the usual
ones, never an estimate held on the way, and credits OpenStreetMap when they
were learned from estimates. The reminder sheet starts from the usual minutes
too, with no caption (`pacedSheetAccess`). `gateNotes` are the notes said there:
a boat cancelled or skipping the stop before this one, an estimate too old to
use, and unknown timetable coverage. None gives a leave time, and TalkBack hears
their times with AM or PM. The boarding-line note never shows there. The next
line names the boat `following` finds, past its own leave time or not, and the
ordinary answer does the same when no later boat can be caught.

**Travel.** `Plan.paced` carries what the commute model decided
(`PacedPlan`): the usual time `T` (`usualMinutes`), near departure the paced
basis (`paceHold` → `paceBasis`, today's rows through `rowBasis`), at FROM's
gate the `atTerminal` answer (`Departs in 8 min`), and beyond the walk table
the drive figure as a floor (every one of today's boats; the reminder sheet
defaults to it too). With no band in the rider's way (it expired, or the next
fix failed, was rough or moving) `unbandedBasis` answers: the longest of the
usual time, the hold, the drive figure and the straight line. The hold's key
is the rider's way, so the answer, its footnote (`from where you were at
4:48`) and the reminder sheet keep the held minutes (`HeldTravelTest`).
The buffer is `Plan.marginMinutes`. The line: the usual
time takes it by `usualTakesLine` (a learned drive time, `drove`, or a typed
or default time under `Drive`, never for an own-way
terminal), kept in `PacedPlan.usualDrive`; each row takes its own by
`rowTravel` (rows on `T` the usual time's, rows on the basis the band's mode
or the drive floor's). Parking is
the travel table's own value: there is no parking setting. A widget uses the
longer of its decision leg's minutes and the usual time now, so a decision
written before the rider chose a longer time never shortens it.

**What pins the engine composition.** `track/continuum.json` runs the whole
answer with a plan from the case (`Fixtures.casePlan`: at the terminal, a usual
time, an estimate held on the way): its notes, next line, spoken text and
footnote. `picked/cases.json` does so for a picked boat, and the `sheet` cases
of `reminders/cases.json` for the reminder sheet. `CommuteParityTest` holds what
no fixture has: the sheet's drive floor, the demo markers beside a learned usual
time, and late boats in port with no time to the terminal. `paceBand` has no
fixture of its own.

**Surfaces without location.** Widgets, the tile, shortcuts and the full
timetable never read the in-memory state. They follow the decision
(`tripDecision`: at most four legs, each with its usual minutes) written by
the app after every look, pick, settings change and data change, else the
seed, else Woodstock's one route. With none, the widget says `Pick your
terminal` / `Tap to choose where you catch the boat` rather than answer for
a pair nobody chose (as on Apple). The static `morning` and `evening` shortcuts
(`Your trip`, `Your way back`) are picks of the seed and its reverse; with
no seed they open the trip the app chooses. The one-time note after the
migration (`Commutes are now trips`) uses the same words as Apple and the
web board, and shows for any migrated commute, a retired heads-up, parking
minutes or timed walks. What it lists stays in the settings until the rider
closes it (`CarryOver.afterNote`).

**Stored.** Settings (backed up): `useLocation`, `pace`, `bufferMinutes`, `gettingThere` (the
default for a terminal with no way of its own), `gettingThereAsked`,
`terminals` (each with `typedMinutes`, `ownTime`, `drove` and its own
`gettingThere`, per terminal), `carriedMinutes`, `seed`,
`carryOver`, `pendingGettingThereMigration`, `pendingCleanup`. Settings v10
(`SettingsMigrations.toV10`, run from v8 and
from the unreleased v9): a stored `auto` becomes the default walk with
Drive at every `drove` terminal, and `pendingGettingThereMigration` until
`AppGraph.settleTrips` adds Drive at each terminal the trip memory shows
was driven to (`:core` `gettingThereMigration`). Every reader asks
`AppSettings.gettingThereFrom(id)` for the leg's FROM (`tripSide`, so the
answer, the row, the journey line and the line; the reminder sheet's and
On my way's `liveTripMode`); `typedTime` still reads a carried time at a
terminal with only a way of its own. `bufferMinutes` starts at the variant's default
(`Variant.bufferDefaultMinutes`: WhenBoat 5, Woodstock 2) on a new install,
Reset, an unreadable file (a non-number `bufferMinutes` makes the whole
file unreadable, so `AppSettings.fresh()` replaces every setting, unlike
Apple and the web, which keep the rest) or a file without the key
(`SettingsSerializer.withBufferDefault`). A 0 stored at v7 (whose default
was 0) becomes the variant's default once (`SettingsMigrations.v7ToV8`); the v8 written with it is the marker, so any
other stored value, or a 0 chosen since, is kept. A v6 or earlier file
migrates from its commutes straight to v8 and skips the reset. A v7 build
saves any file it reads as v7, so a downgrade to one (only by a
side-load, `adb install -d`; Play can't install an older build without an
uninstall, which wipes the data) that is then upgraded again resets a
chosen 0 once more; that is accepted. Device file (never backed up, never sent):
when setup was shown, the trip memory, the pick, the hint's visit count, the
saved places and both ends, and whether trips the settings still hold were
forgotten (`seedsForgotten`); and the decision in its own file. Neither holds a
fix's coordinate, accuracy, distance or time (`TripStoreTest`). `Forget my trips`
empties the memory, the pick and the decision; Reset removes both files.

**Migration.** A v6 file becomes v8 (skipping the v7 → v8 `Arrive early`
reset) with the new keys in place of the old ones, in one write.
The default commute becomes the seed and two seeded trips (written to the
device file at the next start, dated the day before); each leg's minutes
become that terminal's usual time, the longest when several commutes leave
from one terminal, with `drove` set when that leg was a drive (so that
terminal gets its own Drive although `Getting there` becomes `walk` for a
rider with a walk leg and a drive leg; it was `auto` until 1.1). The buffer is the largest margin the rider had
anywhere: every commute's legs and the browse margin. A browse time the
rider had changed from the default fills both ends of the browsed pair and
is kept as `carriedMinutes` for every terminal with no time of its own
(`AppSettings.typedTime`). A browsed pair beside a commute is one picked
entry at noon. All of this is core's `tripFromCommutes`, pinned by
migration/cases.json with Apple and the web. A
rider who had `Estimate from my location` on is not asked again; anyone else
sees the ask once. A rider who had the heads-up on, or more than one
commute, gets one note.

**The old copy** ([rule](../domain/commute-model.md#the-old-copy-is-deleted))
is the keys only versions before v7 used: `commutes`, `defaultCommuteId`,
`overrides`, `browse`, `minutesToTerminal`, `estimateFromLocation` and
`headsUp`.

- **Read:** `SettingsMigrations.withoutTheOldCopy` drops them from any file up
  to this build's schema that has one, whatever number it is stored under, after
  moving commutes that were never moved. In a file that already has trips
  (schema 7 and up) a damaged old key is dropped too, so it costs no other
  setting. The move reads an older file, so there a damaged `commutes`,
  `defaultCommuteId`, `browse`, `minutesToTerminal` or `estimateFromLocation`
  makes the whole file unreadable; a damaged `overrides` or `headsUp` still costs
  nothing. A newer version's file is left alone.
- **Written:** DataStore writes only a value that changed, so `pendingCleanup`
  has `settleTrips` write the file once, at the first start that a widget, an
  alarm or the rider causes.
- **The seeded trips** stay in `carryOver` until `trips.json` is on the disk
  (`TripStore.onDisk`), and a later change tries again. `Forget my trips`
  empties `carryOver` first, so they can't come back. When the settings can't be
  saved, `trips.json` says so instead (`seedsForgotten`, written in place on a
  full disk): every start then leaves the seeded trips out, until the settings
  let go of them and the flag is dropped. Builds from before the flag ignore it.
  With neither file writable, nothing can remember it past the process.
- **A full disk:** `settleTrips` logs a settings write that fails, and the
  widget still gets its decision. The file stays as it was, and the next start
  does it all again.
- **An unreadable file** is replaced by the defaults at the first read, its
  commutes with it. Apple and the web keep theirs until something is saved.
- **Going back:** builds 1.0 to 1.3 read a v11 file as their own and keep the
  trip, the times and `Arrive early`. They write empty old keys back, which the
  next start of this build deletes. A build from before v7 finds no commutes,
  and its first save drops the times.
- **Tests:** `OldSettingsTest` (whole starts over files on a disk, from every
  schema, with each write failing), `TripMigrationTest`, `SettingsMigrationTest`.

**The terminal list** (`Where do you catch the boat?`) is every terminal with
service in the product, by the name it shows (`setupTerminals`, code-unit
order as every picker; never the catalog's id order). It writes the seed (no
caption, no lapse), not a pick, so it never comes back; the ask, `Finding…`
and the list stand in only on the first run (`TripController.firstRun`).
After it, a visit with no trip shows the default pair.

**Settings.** With location off (the wish or the grant), `Your timing` is
three rows: `Time to …` for the terminal on screen (one row with its value;
tapping it opens the choices in a dialog, the main screen row's
`TypedTimeDialog`), `Arrive early` and the switch. With location on, the row sits right under
`Getting there` while `Custom time` is chosen, and choosing `Custom time`
opens the dialog. A terminal reached the rider's own way keeps
its row there too, with `Use WhenBoat's estimate`. A stored buffer
above 30 shows as stored; − steps down by one. `Your pace`
and `Getting there` show only with location on and precise. The switch
reads on only then too; refused, it reads off above `Location is off for
WhenBoat`. `Arrive early` stacks above its stepper at accessibility text
sizes and is one TalkBack stop named `Arrive early at the terminal`
(`None` at 0). `Trips WhenBoat remembers` is a row that opens a page of
its own (`TripMemoryScreen`, both products; Back returns to the same place
in Settings), grouped under day headings
(`Today`, `Yesterday`, `Friday, December 4`), with the live pick first under
`Your choice now` (`pickRow`), full terminal names, one source label
(picked, guessed, seeded), every word a string resource, each row one
spoken sentence with `to` for the arrow. The ask keeps `Continue`
pinned at the bottom at 200% text.

**Woodstock.** A new install is seeded with `Towards Oakland` (`tripSeed`),
so no dock list ever shows; the ask, the switch and the two docks' times are
in dock words (`app/src/woodstock/res/values/strings.xml`; the privacy
footer's dock wording is Android's adaptation of the spec's text).

**Bike** (`docs/domain/travel-time.md` "Bike"; not run on a device or
emulator). `Getting there` lists the engine's
`GettingThere` (Walk, Bike, Drive, Custom time; `Walk or drive`
was removed in 1.1, and settings v10
(`SettingsMigrations.toV10`) turns a stored `auto` into per-terminal
choices once: **Stored**, above), in
WhenBoat's and Woodstock's `Your timing` alike. Under Bike the trip's
location side looks up the bike layer (`HereState.tripLayers`) and
`chooseMode` uses it or nothing: a table without bike layers (an older
bundle), or a terminal without one (Angel Island), keeps the usual time,
never a walk or drive figure. Every word is the engine's (`13 min bike ride
from here`, `Can't bike to the 5:20 ferry in time`, `can't bike there in
time`, the sheet's cannot line, the trip notification's claims); the trip
memory's rows use `TravelMode.word` (`13 min bike ride away`). On my way by
bike reads location in `TripService` exactly as a walk does (high accuracy,
15 s), with bike's 90 s `maxAge`, and never arrives from the bike band (as a drive: its reach 0 is anything within about 500 m). A terminal
marked `ownTime` (a migrated bike or bus leg) is `Custom time` to the
location side (`tripSide`), as on Apple and the web board: its typed minutes
answer until `Use WhenBoat's estimate`; before this change Android used the
estimate there. The location side also looks up the route's other end in
each mode (`HereState.otherLayers`) and passes that band as `Here.other`,
as Apple and the web board do, so the engine's other-end rule (the reach
rows go when the rider is plainly nearer TO) runs on Android too
(`TripReviewTest.aRideBesideTheOtherEndCarriesItsBandToTheEngine`; before
the bike review the trip path never set it). A table whose bike layer is
malformed (a bike layer without `bikeBoardingMinutes` or the other way
round, or not in minutes) is refused whole at load (`decodeTravelTable`),
as on the web and Apple (`BundledTravelTableTest.aMalformedBikeLayerIsNoTable`).
**The `Getting there` row** (docs/design/mode-picker.md) is in `ui/TravelModeRow.kt`:
`TravelModeRow` draws four equal 48 dp segments (five until 1.1) across the answer panel's
width (gutter − 8 dp each side), one per `GettingThere` in the engine's
order, each Settings' glyph at 31 dp in a heavier line
(`gettingThereGlyph(g, bold = true)`: `WhenBoatIcons.WalkBold` … `BusBold`,
the same paths, so they match the iPhone's SF Symbols in size and weight;
dp, so the font scale never crowds them; 320 dp gives about 61 dp segments); the current one sits in a `panel`
capsule inset 2 dp with a 1.5 dp `blue` ring and a `blue` glyph (Woodstock's
`blue` role is its ink, so it matches the direction switch), the others
`ink2`. No labels, no motion. TalkBack: a `selectableGroup` (a one-row
collection of four) with no name of its own, since a named `Row` is a fifth
stop that says only `Getting there` (Android has no group name that isn't
a stop; Woodstock's direction switch is the same), and each segment
`selectable(role = RadioButton)` named with the engine's label in the app's
language (`g.label(lang)`, `rememberEngineLanguage()`: `Walk`, `A pie`,
`步行`). The time list's rows are `R.string.minutes_short` (`20 min`,
`20 分鐘`); `R.string.trip_not_walking` went from every language folder.
`GettingThereRow` adds the rules: the current segment does nothing except
`Custom time`, which opens `TypedTimeDialog` (Settings' `Time to
{FROM}` list, 5 to 60 min, Cancel) to change the time; choosing Bus when
FROM has no typed time of its own (`MainUiState.fromMinutes == null`) writes
the mode and opens the dialog at once (Cancel keeps the default 10).
`MainUiState.gettingThere` is `route.trip.setting` (so `Custom time`
for an `ownTime` FROM) while `trips.locationOn` (the rider's wish and a
precise grant, the rule Settings' `TimingSection` uses), else null: no row
with location off, denied, not asked, approximate, or before a timetable.
`MainActions.onGettingThere` → `AppViewModel.chooseGettingThere` (FROM is
the route on screen's) → `TripController.gettingThere(choice, from)`
(`AppSettings.choosingGettingThere`: FROM's own `gettingThere` (the
default and other terminals untouched; per terminal),
`gettingThereAsked`, and FROM's `ownTime` cleared for any choice but Bus;
Settings' `TimingSection` makes the same write for the first of
`TripSettingsUi.terminals`, the trip's FROM, keeping `ownTime`, and shows
`GettingThere.fromLabel` (`From {terminal}`) under the choices); `onTypedTime` →
`AppViewModel.typeTimeToFrom` → `TripController.typedMinutes`
(`withTypedMinutes`, Settings' `Time to` write). Placement: between the `You` line and
FROM, right of the rail (`JourneyLead` in `JourneyRail.kt`, both products);
at accessibility sizes (`answerFirst`) it moves with the route below the
panel. The time dialog's state is the row's own
(`rememberSaveable`), so unlike the old picker it does not pause the track's
ambient or hold the trip announcement while open. Tests:
`TravelModeRowTest` (semantics, no TalkBack stop but the four segments,
Spanish and Traditional Chinese names and time list, 48 dp targets at 393
and 320 dp, tap rules,
the answer following a tap through the engine, Settings agreeing, Bus and
`20 min to the terminal`, an own-time FROM cleared by Walk, no row with
location off), `TripModelTest` (`theRowShowsOnlyWithLocationInUse`,
`theRowStaysWhenTheModeChangesNothing`, `anOwnTimeFromShowsBus`),
`BikeTripTest.theRowShowsBike`, `TripAppTest.theGettingThereRowWritesThroughTheTripController`
(MainActivity's wiring through the real graph and view model),
`WoodstockTripTest.theRowSitsAboveTheDocks` (8 dp above FROM's dock),
`WoodstockAccessibilityAuditTest.mainLocationOnRow` and the WhenBoat audit's
`mainLocationOn` (the row in every look, no new findings);
goldens `trip_main_getting_there{,_dark,_font_200,_w320,_bus_time}.png` and
Woodstock's `trip_getting_there{,_dark}.png`, copied to
`docs/screenshots/android/getting-there-*.png` and
`docs/screenshots/woodstock/android/getting-there-*.png`. **Glyphs**: Settings' `Getting there` list draws a quiet `ink2` glyph
beside each choice, as Apple's SF Symbols (`figure.walk`, `bicycle`,
`car`, `bus`), in the app's own line-icon set
(`WhenBoatIcons.Walk`, `Bike`, `Car`, `Bus`; the fork `Branch` went with
`Walk or drive` in 1.1; no Material icon
library is bundled). The web board's list has none. The demo table (`DemoTravel`) has a synthetic bike layer
(±8 km at 250 m, 1 min boarding). Tests: `BikeTripTest`
(`app/src/test/screenshots/bike_*.png`), `LiveTripTest`
(`aBikeTripReadsLocationForTheRide`), `LiveNotificationScreenshotTest`
(`live_trip_bike_*.png`), `LiveTripModeTest`, and Woodstock's
`WoodstockTripTest` (`trip_bike_dark.png`, `trip_settings_bike.png`).

**Tests.** `TripModelTest` (the trip and travel per situation, the track at
the terminal), `OtherOperatorsGatesTest` (San Francisco to Larkspur),
`TripMigrationTest` (every stored shape, both directions), `TripStoreTest`,
`QuickPicksTest` (taps close together, each saved in order), `TripAppTest`
(the real graph: ask, pick, forget, On my way keeping its trip, a migrated rider, a
restored backup, the sheet's default, a widget tap, `Near you` emptied by
the gate with a fix still held (about 7 km south of the Ferry Building,
`TripDemo.between`, where the rows are the three candidates and Oakland is
over 30 minutes away), and no group at the Ferry Building, where every
demo terminal is in reach), `NearYouTest` (`HereState.nearYou` on the
shipped table and catalog: Alameda City Hall, the Bohol Circle gate, a
moving, imprecise or stale fix after, the grant, the hold dropped on show,
Woodstock's two docks),
`TerminalOrderTest` (the first run's list by name, `Near you` in the
engine's order), `TripReviewTest` (the review's regressions: the stale
gate, the confirming fix, migration never later, the widget's link and
minutes, the hint), `TripScreenshotTest`
(`app/src/test/screenshots/trip_*.png`, with 200% text at 320 dp, and the
FROM picker at Alameda City Hall on the shipped timetable and travel table,
`trip_picker_near_you`) and
Woodstock's `WoodstockTripTest`
(`app/src/testWoodstock/screenshots/trip_*.png`).

**Not built:** launcher shortcuts
repointed as picks; the widget's empty-state copy; the wording of
`Remind me to leave` while standing at the terminal.

## Both ends of the trip

Spec: [docs/design/arrive-by.md](../design/arrive-by.md); rules:
[docs/domain/arrive-by.md](../domain/arrive-by.md). WhenBoat's main screen on
phones and tablets (`Variant.bothEnds`). Never in Woodstock, the widget, the
tile, the shortcuts or the live countdown, which stay on the next boat: only
`mainUiState` reads `UiInputs.ends`.

| Piece | Where |
|---|---|
| What is stored: places, choices per terminal, minutes, the time | `trips/TripEnds.kt`, `trips/StoredEnds.kt`, in `TripStore`'s `trips.json` |
| What is in use at each end, and the answer with it | `ui/Ends.kt` (`fromEnd`, `toEnd`, `leavingPlan`, `endsAnswer`) |
| Writes | `ui/EndsController.kt` |
| The rows above FROM and below TO, and their rail | `ui/EndsRoute.kt` |
| The two sheets | `ui/EndsSheets.kt` |
| The pin | `ui/PinScreen.kt` (the card and the keys), `ui/PinMap.kt` (the map) |
| The connection | `ui/Online.kt` |

- **Stored:** a file from before, or a damaged part, reads as nothing set, and
  the rest of the file still loads. `Forget my trips` keeps places; Reset
  erases them. The types print without names or coordinates.
- **The travel table** loads when a place needs it or a sheet opens. A place's
  minutes read it through `EndsInputs.tableAt`, null at a terminal where the
  trip's boats use other gates than the table's.
- **The reminder sheet** asks `MainUiState.startsElsewhere` before it uses where
  the rider is, and offers no `On my way` from a saved place. The alert and the
  countdown keep `fromPlace`: they have no such action either, and
  `LiveTrips.start` refuses it from any button.
- **The way back:** `MainEnds.untapped` is the answer with no boat tapped, and
  `MainUiState.back` names its boat once the tapped one differs from it.
- **The sheets:** `Leaving from` applies each tap. `Arrive by` is a draft until
  `Done`, and survives a rotation. `Done` waits until the minutes are known.
  − and + are off when `stepTime` has no time to give.
- **`Set a custom time`** in the sheet shown while location is off opens the
  minutes at once: the mode row's dialog, or with no row on screen, or a saved
  place as the start, `Leaving from` on `Custom time` (`EndsSheet.CustomTime`).
  From a saved place the minutes are that place's. Nothing is chosen until the
  rider picks some (`LocationOffTest`).
- **`Custom time` with no minutes** is a place's likely way
  (`EndsInputs.settled`): for the way back from a place the rider leaves in
  their own time, and for a place that has moved.
- **A moved place:** `TripEnds.adding` keeps the id of the saved place with the
  pin's name and drops its minutes. The sheets choose it by that id
  (`TripEnds.stored`). The map starts at the place in use (`PinUi.start`).
- **The pin map** is the Live boats 2D style in a dialog over the sheet, drawn
  as a texture so it moves with its window. The pin is a Compose element placed
  by the map's projection. With no connection one line takes the pin row's
  place; when the map can't load, the same line takes the map's. `Use this place`
  is off until the map is drawn (`PinMapEvents`).
- **Travel times for a pin:** `PlaceRouter` asks, from `PinScreen` (`routesFor`)
  and, for a pin with no answer yet, from the main screen
  (`EndsController.askFor`). The answers are in `SavedPlace.routes`. The demo
  asks nothing.
- **`Custom time` beside a saved place** opens the sheet's minutes, 5 to 90.
  Until the rider picks some the way in use stays, unless they gave that place
  minutes before (`MainUiState.placeMinutes`).
- **`Current location`** with location off asks for it. Where Android won't ask
  again, or the phone's location is off, the sheet with the steps opens.
- **Tests:** `TripEndsTest`, `EndsScreenTest` (with the `ends_*` goldens) and
  the `ends-*`, `leaving-from` and `arrive-by` scenes of the accessibility
  audit.

## Driver defaults

[travel-time.md, "Driver defaults"](../domain/travel-time.md#driver-defaults-provisional)
(**provisional**). The engine owns the rule and
every word (`:core` `inLineWindow`, `planLine`, `footnotePlan`,
`sheetAccessMinutes`); the app only puts the terminal's numbers on the plan.
A line window adds no minutes: the footnote shows the engine's note when
the answer's sailing is in one. WhenBoat only: a Woodstock dock plan never
carries a line.

**The bundled table carries them.**
`assets/travel/sfbay-travel.deflate` was re-shipped from the new region
config (3 min at Alameda Seaplane and its `line`), so riders get them
with the next release. Everything below is checked against
the debug demo's synthetic table, whose Seaplane carries its own 12 min parking
and a line window on weekday departures 6:00 to 9:30.

- **Where the numbers come from** (`data/DriverDefaults.kt`). Each
  terminal's `parkAndWalkMinutes` and `line` windows, read from the bundled
  travel table **once per process, whatever `Use my location`
  says** (`AppGraph.loadDriverDefaults`, off the main thread). They are the
  same numbers for every rider and say nothing about where anyone is. Only
  those few numbers are kept: the table's grids still load only while the
  switch is on (`RegionTravelTable.readOnce` reads and lets go). The file
  must be the one its sidecar describes and not synthetic, as for location
  (the demo profile uses the demo table). Without a table, or before the
  first read, there are no defaults and every plan is the typed one: never
  later than before.
  The note shows with the location switch off too, and the widget and the
  tile use the same plan, because all of them run in the app process and
  read the same asset. `AppGraph.settleTrips` also drops the
  trips' estimates once when the table's version is new
  (`TripDevice.keepEstimates`, travel-time.md "Usual time and the travel
  table").
- **Every surface plans with the same plan.** `UiInputs.driver` carries the
  defaults; `resolveRoute` and `planFor` put the
  from-terminal's `PlanLine` (in the timetable's zone) on the plan. So the
  main screen, its rows, the full timetable, the widget
  (`WidgetUpdater.updateAll`) and the Quick Settings tile all give one
  leave-by. Armed alerts and the live countdown use the minutes the alert saved, as always.
- **Main screen.** Nothing new is composed: the footnote is the engine's
  (`15 min to the terminal + 5 min early · boarding line may be long at this
  time`), and each row's `leave 6:39` is its own boat's, the same with or
  without the window.
- **Reminder sheet** (`ReminderSheetController.open`). The travel stepper's
  default is the engine's `sheetAccessMinutes`, now also without location:
  the armed minutes, else `T` (a 4 + 12 drive on the 7:00 opens at 16
  min), so an alert set from the sheet fires at the
  main screen's leave-by. Armed minutes are never topped up. No new
  caption: the location caption shows only when a band set the default, as
  before. `SavedSheet` keeps this default (it is not location-derived).
- **Parking.** Settings has no parking stepper: a drive's band takes the
  table's value, as on Apple and the web.
- **Tests** (JVM): `DriverDefaultsTest` (the real trip's plan says `Leave
  now` where the typed plan says `Leave here in 8 min`; own totals, walkers and
  a terminal without an allowance take nothing; widget, tile, timetable
  rows agree), `DriverDefaultsAppTest`
  (the real graph with the location switch off: main screen, widget inputs
  and sheet agree, the alert fires at the leave-by, a reopened sheet adds
  nothing) and `DriverDefaultsScreenshotTest` (`driver_main_line`,
  `driver_main_line_dark`). Not run on an emulator.

## Settings, persistence, backup

- Settings live in a JSON DataStore (`datastore/settings.json`) with an
  explicit `schemaVersion` (currently 11; v7, v8, v10 and v11 belong to
  [the commute model](#the-commute-model-trips-pace-memory), **Stored**, and
  v9 was never released). `SettingsMigrations` upgrades one
  version per step. The v1 → v2 step (one `commute` and a `use24Hour` flag
  become a list of commutes and a three-way clock preference) was written to
  exercise the migration path. v2 → v3 adds `minutesToTerminal` (empty):
  Woodstock's time to each dock; WhenBoat doesn't set it. v3 → v4 makes route
  counts opt-in: `telemetryEnabled` defaults off, and every earlier file's
  value becomes off (it was on unless the rider turned it off, so no stored
  "on" was a choice to share; a restored backup is migrated the same way).
  v4 → v5 adds location: `estimateFromLocation` (off for every earlier file),
  `browse.mode` (walk) and `browse.parkingMinutes` (unset). Never a position.
  v5 → v6 adds `waveMotion` (on, as for a new install; the motion
  spec's `Wave motion` switch). Corrupt files fall back to defaults. A file
  from a newer build is read leniently. `SettingsMigrationTest` covers all of
  these against a real DataStore.
- Armed reminders: `datastore/reminders.json`. Route-count de-duplication:
  `datastore/telemetry.json`, only in a build with the route counter; v1
  deletes one an earlier build left, at every start and on Reset. Advisories (the cached `/alerts` list, its ETag
  and when it was last confirmed, plus dismissal keys):
  `datastore/advisories.json`. Parking (the cached `/parking` document, its ETag
  and when it was last confirmed): `datastore/parking.json`, WhenBoat only,
  excluded from backup, cleared by Reset. The past passenger counts (`/busy`)
  are the same, in `datastore/busy.json`. The demo has its own `demo-*.json` files and
  no advisories.
- **Backup** (`data_extraction_rules.xml` for 12+, `backup_rules.xml` for
  10–11) includes **only `settings.json`**: the times to terminals, the trip
  the app starts from, clock format, the route-count choice (off in v1) and the
  reminder sound. With location, only the switch (after a restore it comes back
  but the grant doesn't, so Settings shows `Location is off for WhenBoat`). A
  backup from before v7 is moved and its commutes deleted at the first start.
  Excluded:
  - the timetable cache, which is re-downloadable and dated;
  - armed reminders, which are alarms tied to this device and expire within
    hours, so restoring them elsewhere would ring for stale sailings;
  - route-count state, the advisory cache and dismissals (re-downloadable, and
    dismissals belong to this device), and demo data.
- "Reset all data" clears all stores (advisories included), cancels alarms and the
  demo, deletes the cache (waiting for a running sync, which holds the same
  lock), puts the bundled timetable straight back (no network needed) and
  queues a sync. It keeps nothing the rider set or chose: route counts and
  `Help improve WhenBoat` go back to off, and WhenBoat asks about the second
  again. Reset also deletes any `telemetry.json` an earlier build left.
  `SettingsStore.reset` is a single DataStore `updateData` that writes
  `AppSettings.fresh()`; the settings file is never deleted first. Tests:
  AppGraphTest `anOptInSendsTheRouteCountUntilReset` and
  `aResetThatChangesNothingCountsNothingAfterAReopen`, on a graph with the
  counter; `v1ResetStillWorks` is the v1 case.
- **Navigation state:** the screen stack and an open reminder sheet are kept
  in the activity's saved state, so a rider who switches apps comes back to
  the same place even if Android ended the process. Dialogs (route picker,
  Reset, time picker) survive rotation. A picked pair is in the device file,
  so it outlives the process until it lapses.

## Renamed terminals (`retired[].replacedBy`)

The terminal catalog lists each id the feed no longer uses with the one that
replaced it (null when the terminal is gone). `settings/RetiredTerminals.kt`
follows it for everything the rider saved by terminal id: the seed's two
terminals, the time to each terminal and the pinned routes, so a renamed
terminal never drops the rider's trip or their minutes (the web and Apple
follow it too, [commute-model.md](../domain/commute-model.md)).

- `resolveRetired(id, retired)` is the web's rule
  (`web/src/lib/client/route.ts`): at most 4 hops; null when the terminal is
  gone. `TimetableSnapshot.currentId` applies a rename only when it ends at
  a terminal the catalog has, so a terminal that is gone, an unknown
  replacement or a cycle changes nothing and the usual fallback (the default
  pair) still applies: never another dock's times.
- `AppSettings.following(snapshot)` gives the settings with the ids as the
  catalog names them. A pair whose two ends would become the same terminal
  (two docks merged) is left alone. Minutes move to the new id unless the rider
  already set that one.
- It is applied as the settings are read and never saved, like Apple's
  `UserSettings.following`: `Profile.settingsNow()` and
  `Profile.settingsData` are what every surface reads (the view model's
  settings flow, so the main screen, timetable and sheets; the
  widget; the tile; `AppGraph.afterDataChange`), and
  `Profile.settings` is for writes. `RetiredTerminalTest`
  (`everySurfaceReadsTheSettingsFollowed`) keeps a surface from reading the
  stored settings directly.
  Sync accepts an older service version (`BundledTimetable.kt`
  `bundleAction`: a rollback, or ingest that lags the APK). On the catalog
  from before the rename, a rewritten trip would hold an id that catalog
  neither knows nor retires, so the main screen would fall to the default
  pair for good (`anOlderCatalogAfterTheRenameStillShowsTheTrip`).
- **Armed reminders follow too.** A reminder holds the ids it was armed
  with. `TimetableSnapshot.boardFor` asks for its board by the pair as the
  catalog names it now (`currentPair`), `:core reconcile` finds the boat
  there by its day and departure and re-keys it, and `ReminderManager.rekey`
  moves the reminder's `fromId`/`toId` (and its notice's) with the key.
  When only the destination was renamed the key is unchanged and the alarm
  is left alone. Before, the board for the retired pair was empty: the
  alert still fired at its stored time, but no earlier estimate or
  cancellation reached it and the row under the new id had no bell
  (`ReminderRekeyTest`, `anArmedRemindersBoardFollowsTheRename`). Not run
  on an emulator.
- Not covered: an id *newer* than the catalog that answers, which happens
  only when the rider saved a terminal (a first trip, a typed time) after a
  rename and an older timetable then answers. The web resolves that through the newest
  catalog's list (`resolveSaved`); Android and Apple keep the
  fallback there. Not in the fixtures: no client pins this with a shared
  case yet (commute-model.md plans `retired-terminal`).
- Tests: `RetiredTerminalTest` (hops, gone, unknown, cycles, merged ends,
  minutes, the same object back when nothing changes, and a sync through a
  real `AppGraph` after which the stored trip is as saved and the
  profile's followed view has the new id; the older-catalog case; the
  reminder's board).

## Open-source licenses in the app

Settings → `Open-source licenses` (WhenBoat and Woodstock) opens a full-screen
reader, `LicensesDialog` (`ui/LicenseEntry.kt`), not the website. Each license
is there in full, read from `assets/licenses/` in the APK, so it works offline:

| License | File | Covers |
|---|---|---|
| Apache License 2.0 | `apache-2.0.txt` | AndroidX, Kotlin, Guava, Filament, Firebase Cloud Messaging and the other libraries `license_apache_covers` names |
| SIL Open Font License 1.1 | `arimo-OFL.txt` | Arimo, with its copyright line |
| BSD 2-Clause | `maplibre-BSD-2.txt` | MapLibre Native and its gestures library |

`Data sources and other notices` there opens whenboat.com/licenses for the
timetable, the travel-time table, the horn and the mark.

- `arimo-OFL.txt`'s first line is the font's own copyright record
  (`Copyright 2020 The Arimo Project Authors`), read from the font's name
  table by `LicensesTest`.
- The build excludes no license file (`META-INF/AL2.0`, `LGPL2.1`).
- `versionName` is the Apple apps' `MARKETING_VERSION` (`apple/project.yml`);
  `LicensesTest` fails when they differ.
- Tests: `LicensesTest` (each text in the APK in full; everything in
  `assets/licenses` is shown; Settings shows them without opening a
  browser; Back closes the reader; no license file excluded; the version),
  `WoodstockLicensesTest`. Screenshot:
  [licenses.png](../screenshots/android/licenses.png).

## Deep links

- `whenboat://board?from=…&to=…`
- `whenboat://sailing/{id}`
- `whenboat://commute/{evening|morning}` and `whenboat://remind[?sailing={id}]`:
  shortcuts and the tile only, in explicit intents (not in the intent filter).
- `https://whenboat.app/boat/{boat}[?to=…&due=…]`: a shared boat
  ([flow](../flows/share-a-boat.md#open-the-link)), the only https link the
  app claims. The filter has `autoVerify`, and Android checks it against
  `web/public/.well-known/assetlinks.json` when the app is installed. That
  file names the certificate Google Play signs the app with. A debug build or
  one installed from a file has another certificate, so there the link opens
  in the browser (`pm get-app-links com.whenboat.app` shows the state).
  `whenboat.webHost` (`gradle.properties`) is only the host of the Privacy,
  Terms, Licenses and Support pages. Tests:
  `DeepLinkTest.onlyASharedBoatsHttpsLinkIsClaimed`, `web/test/app-links.test.ts`
  (what the file says) and `service/test/unit/config.test.ts` (an
  `autoVerify` host must be a WhenBoat web host whose sources hold the file).
- **Woodstock** claims none of these and no scheme or host of its own: its
  notification and widget taps are explicit intents to `MainActivity` with
  `woodstock://sailing/{id}` and `woodstock://board?from=…&to=…`
  (`DeepLink.sailingLink` / `boardLink`, `Variant.linkScheme`). Its
  `DeepLink.parse` ignores `whenboat://`, every https link and the shortcut
  and tile links (`commute`, `remind`; `Variant.commuteSurfaces`). `MainActivity` is exported (it's the
  launcher activity), so any app can still send it an explicit VIEW intent
  with any data: the view model takes a board or sailing link only for a pair
  the timetable serves **and** the product shows (`BrowseRoute.inProduct`: Woodstock's
  two shuttle directions), so `woodstock://board?from=sf-ferry-building&to=oakland`
  changes nothing.

Release builds use `https://api.whenboat.com`; debug builds use
`http://10.0.2.2:8787` (cleartext allowed only for the emulator host in the
debug network security config).

## Telemetry

**None in v1**, in both flavors. One build-time flag, `whenboat.telemetryAvailable`
in `android/gradle.properties` (`false`), becomes
`BuildConfig.TELEMETRY_AVAILABLE`. While it's off:

- `AppGraph.telemetry` is null: no `TelemetryReporter`, so no
  `POST /v1/telemetry`, nothing recorded and no `telemetry.json`.
  `AppGraph.recordRoute` returns at once and `AppViewModel` doesn't start its
  route collector.
- Settings has no `Share anonymous route counts` switch (`RouteCountsToggle`
  returns nothing); Privacy keeps the policy link. Reset's explanation (row and dialog) doesn't mention route
  counts.
- An earlier build's stored "on" sends nothing: nothing reads it, and the v4
  migration turns it off. No route count is ever queued or sent in the
  background. The two Workers are the timetable's (`data/SyncWorker.kt`) and
  route alerts' (`push/RouteAlertWorker.kt`, which brings Google's topic
  subscriptions in line with the rider's picks). The one piece
  of state, `datastore/telemetry.json` (the pairs already reported today), is
  deleted at every start and on Reset.

Bringing it back means setting the flag to `true` (and the Play Data safety
form, `android/store/listing.md`). It's then opt-in: `telemetryEnabled`
defaults off and the switch starts off, also after Reset. When it's
on, at most one `route` event is sent per terminal pair per region-local day:
`POST /v1/telemetry` with `{schema:1, platform:"android", appVersion,
events:[{type:"route", region, from, to, source}]}` and nothing else. A pair
is marked before sending (at-most-once), failures are not retried, and demo
data is never reported. Tests: AppGraphTest (`v1HasNoRouteCounter`,
`v1SendsNoRouteCountAfterAnUpgradeFromABuildThatSentThem`,
`v1IgnoresAStoredOptIn`, `v1ResetStillWorks`; with the counter
`anOptInSendsTheRouteCountUntilReset` and the two other Reset
cases), AppViewModelTest `aRouteOnScreenCountsNothingInV1`,
RouteCountsOffTest and WoodstockRouteCountsOffTest (no switch, no
"route count" or "anonymous" text, Reset's dialog included),
SettingsMigrationTest `v3MigratesToV4WithRouteCountsOff`,
TelemetryReporterTest (the reporter itself, for later).

## Accessibility

- The answer is one merged TalkBack node from `:core spokenAnswer`, e.g.
  "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next
  option: leave at 5:45 PM.", read as the engine's `track.panelSpoken`
  (the same, plus `The 5:20 PM ferry is likely boarding` before the zone
  note while a boat is likely boarding; the rail is a group of buttons, one per boat and the buoy:
  [The track](#the-track-boat-progress)). It is not a live region: the countdown changes
  every minute, and TalkBack would re-read the whole summary each time; the
  current text is read on focus (like iOS "updates frequently"). It's a button
  only when there is a boat to remind about (never a disabled button). The
  remind action is a separate button.
- The route picker shows each terminal with a radio (the current one filled)
  and an `ink` name. Compose removes the click action from a node marked
  `selected`, so the rows say "Selected" / "Not selected" as their state
  description instead: every row, the current terminal included, stays an
  action.
- Rows that show their boat in the panel are buttons, a boat past its leave
  time but still in port included (`RowKind.canShow`). The others are plain text
  with their spoken label, never a disabled button: cancelled, skips this stop,
  no boarding or drop-off, suspended, `can't walk there in time`, and the boat
  you're on.
- Note glyphs (ⓘ) scale with the note's text and sit on its first line.
- FROM and TO are a button each, at least 48 dp tall: "Near you. From San
  Francisco Ferry Building", led by the caption, and "To Alameda Seaplane
  Lagoon Ferry Terminal". Their hints are "Double-tap to change where you're
  leaving from" and "… where you're going", so the on-screen `Not your trip?`
  hint is hidden from TalkBack. While On my way runs they are plain text with
  the same words and no hint. Each is a polite live region, so a flip, a
  pick or an automatic change is spoken;
  the flip button's hint names the direction it shows next ("Double-tap to
  show Alameda Seaplane Lagoon Ferry Terminal to San Francisco Ferry
  Building"). Rows read "5:20 PM ferry, leave by 5:00 PM, reminder set for
  5:00 PM" (or "…for about 5:00 PM", "…, but notifications are off", "…, but
  battery use is restricted"). A timetable row with a connection says it
  between its status and its reminder, in the same node: "7:42 AM ferry,
  leave by 7:32 AM. For the 8:00 AM ferry to San Francisco and the 8:05 AM
  to South San Francisco. Reminder set for 7:32 AM."
  ([Connections](#connections-full-timetable)). Timetable section headers are
  headings. Icon buttons are labelled Settings, Switch direction, Dismiss.
- Heard, every time has its day period: the answer's notes and lines (`Past
  your usual leave time for the 5:00 PM ferry`, `Last boat today was 10:35
  PM`) come from `:core spokenAnswer`, and the widget and tile from `:core
  spokenGlance` (`Leave 5:00 PM. 5:20 PM ferry to Alameda Seaplane. Next
  option: leave 5:45 PM`). The visible text stays compact.
- Settings and Full timetable set a pane title, so TalkBack names the screen it opened (and `WhenBoat` on the way back), not
  just "Back".
- Back from the timetable or the remembered trips, keyboard and D-pad
  focus returns to the control that opened it (`Full timetable`, or `Trips
  WhenBoat remembers` in Settings): `Navigator.returnedFrom` and
  `ReturnFocus`. In touch mode Compose keeps
  focus off buttons (`Focusability.SystemDefined`) and gives apps no public
  way to place TalkBack's focus, so nothing moves there. TalkBack says the
  pane title, and the rider starts from the top (not checked with TalkBack).
- Steppers: each − / + button carries the value as its state ("17 minutes",
  "1 minute"), which TalkBack speaks after every press; in the reminder sheet
  the `ALERT AT` block is a polite live region, so the new alert time is
  spoken too.
- The reminder sheet draws its handle without a TalkBack node, so there's no
  "Drag handle" stop. uiautomator lists Material's scrim (`Close sheet`)
  before `Remind me to leave` in tree order, but Material3 1.4.0 gives the
  sheet traversal index 0 and the scrim 1 (decompiled `ModalBottomSheetKt`),
  so TalkBack's order starts with the sheet's content; AccessibilityTest
  checks both. The first TalkBack focus itself (and after the notification
  permission dialog) is unconfirmed: it needs a TalkBack image. Back and the
  scrim dismiss the sheet.
- Text scales with the system, within the caps in `tokens.md`. From font
  scale 1.5 the answer panel comes first. Headlines shrink only as far as
  needed for their longest word to fit (28 sp floor); the number shrinks with
  its unit and then wraps between quantities, never between a number and its
  unit.
- Targets are 48 dp. High-contrast tokens are used when Android's contrast
  setting is ≥ 0.5 (API 34+) or high-text-contrast is on. Layout uses
  start/end and is RTL-safe. The 24-hour clock follows the system or a
  Settings override.

## From where you are (location)

Built from [travel-time.md](../domain/travel-time.md), in both flavors. The engine decides everything ([`:core`](#architecture), pinned by
`service/fixtures/travel` and the `here-*` scenarios); the app only takes a
fix, keeps the state in memory and passes `here` to `computeAnswer`.

Too far from here ([travel-time.md](../domain/travel-time.md#too-far-from-here)):
`HereState` keeps each lookup's straight line (`straightFromHere`);
`travel()` raises the basis to it near departure with no band in the
rider's way and returns `tooFar` for a walk or bike out of reach, which
`routed` puts on the plan. `JourneyUi.hidesDirections` drops the
directions button, and the answer panel and reminder sheet drop `On my
way`. `unplaced` goes on the plan the same way (location on, nothing to
place the rider).

- **Settings, `Use my location`** (`TimingSection`, `ui/TripSettings.kt`).
  Off by default. The OS prompt (coarse + fine together, from `MainActivity`'s
  `RequestMultiplePermissions`) comes only after a tap: this switch, the first
  run's ask, the location sheet, `Current location` in the `Leaving from`
  sheet, or `Closest to me` in the terminal picker. A precise grant is never
  asked for again. Whatever the answer, the section says
  what's off, with `Open Settings`: `Location is off for WhenBoat` (no
  grant: the app's system page; the device's location off: the location
  settings) or `Precise Location is off` (approximate only). Turning it on
  again asks again (Android 12+ offers the upgrade to precise). Under it,
  `About this data` → `/licenses#travel`.
  With location off the main screen greys what needs it and explains on a
  tap (`LocationSheet.kt`;
  [mode-picker.md](../design/mode-picker.md#with-location-off)).
- **The provider** (`here/LocationSource.kt`), behind `LocationSource` (tests
  and the demo inject their own). The main screen always asks as for a walk,
  whatever the way, because each fix also finds the closest terminal
  (`HereSession.nearAttempt`,
  [commute-model.md](../domain/commute-model.md#when-fixes-are-taken)). What
  follows about a drive is what the provider does when asked for one; an `On
  my way` trip's updates do ask by the trip's own way. Walk takes `fused`, else `gps`, else
  `network`; drive `fused`, else `network`, else `gps`. One update request
  (`LocationManagerCompat.requestLocationUpdates`, interval 0, quality
  `HIGH_ACCURACY` for a walk and `BALANCED_POWER_ACCURACY` for a drive; on the
  emulator a balanced fused request never got the emulator's GPS fix, so the
  walk asks for high accuracy, as Apple asks for 10 m). A drive's request is
  removed by the first reading taken for it. **A walk's request waits for a
  precise reading**: it is removed by the first new reading
  within the engine's `precise` (`PRECISE_METERS`, the smaller of
  `NearTuning` and `TravelTuning`'s `PRECISE_ACCURACY_METERS`, 30 m); a
  rougher one is kept if it is the most accurate so far, and at the 15 s
  timeout that best new reading is the fix (null only if no new reading came).
  Near close terminals the near hold counts a fix over 30 m for nothing
  (`close && !precise`), so keeping the first reading, which indoors can be
  Wi-Fi at 40–70 m before GPS settles, still ended in `Couldn't find you`.
  A bike's request is the walk's in all of
  this (provider order, high accuracy, the wait for a precise reading): only
  a drive is different. Readings before the
  answer go to `HereState.early`
  ([the first reading](../domain/travel-time.md#the-first-reading)). Apple asks
  10 m, takes the most accurate reading after 8 s, and retries once at best after a `rough` fix (a walk's
  over 150 m, `⌈2 × accuracy⌉ > 300`) and, finding the terminal, after a fix
  over 30 m near close terminals (`wantsPrecise`); far from close
  terminals its first fix decides, where Android's walk request still waits.
  Near close terminals, where the retry runs, Apple's ask can take 30 s (two
  15 s requests) to Android's 15 s, so the two reach the same answer with
  different waits. A new reading with no accuracy (`noFix`) ends
  either request, as Apple's, with the most accurate one kept so far or none;
  the most accurate new reading is kept before a precise one resumes the
  caller, so one arriving just as the timeout fires still answers. The trade-off: a walk that never gets
  under 30 m answers at the timeout instead of at once, even far from close
  terminals where the first reading would have decided; the provider can't
  know in advance whether precision matters, and the mode is its only hint (a
  drive asks a balanced quality that is rarely under 30 m, as Apple's drive
  asks only 100 m). How long a real phone takes to get under 30 m indoors and
  outdoors isn't checked. **A fix is a reading taken at or after the ask**
  (its `elapsedRealtime` on the graph's monotonic clock is not before the
  ask's), as the web's `maximumAge: 0`: a reading the platform had before it
  is skipped, never the fix. It doesn't use
  `LocationManager.getCurrentLocation`, which answers at once with the
  provider's last location while it is under 30 s old on API 31+ (10 s on
  29): the confirming fix, asked for 20 s after the first, would come back
  as the first reading itself, `nearHold` would refuse it (not 20 s apart),
  and a first run between close terminals would show `Finding your
  terminal…` for about 25 s, then `Couldn't find you just now`
  (`FindingTerminalTest`, on an API 36 emulator).
  15 s timeout (also the request's own duration); the timeout and cancelling
  the coroutine remove the request, and hiding cancels it without a fix. The adapter (`fixOf`) turns
  the reading into the engine's `Fix` where it arrives: `floor(deg × 1e6 +
  0.5)`, `noFix` without a positive accuracy, speed only with `hasSpeed()`,
  and `observedAt = injected now − (elapsedMillis() − elapsedRealtimeMillis)`,
  unclamped. `android.location.Location` never leaves that file.
- **When a fix is taken** (`ui/HereController.kt`, only while the activity is
  visible): the switch turned on (or a new grant, or a new route or mode),
  the screen becoming visible with no usable band, and while visible at
  `band.observedAt + maxAge − 45 s` (75 s walk, 45 s drive or bike; `:core
  refixAt`, from `HereState.tripRefixAt`); a re-fix that brings no new band ends that timer. The way changes
  none of this
  ([commute-model.md](../domain/commute-model.md#when-fixes-are-taken)), except
  that with `Custom time` a fix finds only the terminal and the gate, and only
  the gate is refreshed. A fresh band that isn't `confident` (an imprecise fix
  with nothing to agree with) counts for these decisions, so a show inside
  its life takes no new fix; it
  waits at most until that band's re-fix (75 s walk, 45 s drive or bike after it was
  observed). An unconfident band can only turn
  `cannot` into `might make it`, never move a leave-by later, and asking
  again on every show would gain little before the timer does. One at a time; hiding cancels a pending one. Never from WorkManager, receivers, the
  widget, the tile, shortcuts or reminders. Android has no pull to refresh,
  so the spec's third trigger doesn't exist here. With no travel table no
  request is made at all (`noTable`). With none for the route's from-terminal
  (a synced timetable newer than the bundled table) the fix still finds the
  nearest terminal, and the usual time answers (`HereSessionTest`).
- **In memory only** (`here/HereSession.kt`, `here/HereState.kt`): one session
  per process in `AppGraph.here`, so a hold survives hide and show (and a
  finished activity) but never process death. The state holds the latest fix,
  its bands, the last usable band per terminal and mode (for `confident`)
  and the hold; it and the engine's types print redacted. No
  `SavedStateHandle`, `rememberSaveable`, `Bundle`, DataStore, file or log in
  the location code (`HerePrivacyTest`). The reminder sheet's saved state
  keeps the typed default, never a location-set one (`SavedSheet.of`), and a
  sheet whose sailing `remindTarget` chose (the tile, `Remind me`) isn't
  saved at all (`SavedSheet.kept`: process death closes it). The
  switch off, Reset and a profile change drop everything; a fix that lands
  afterwards is ignored. The only location-derived number stored is an armed
  alert's minutes (`reminders.json`, excluded from backup), as the spec says.
- **The model** (`ui/HereModel.kt`): `tripHereRoute` gives the way the rider
  gets to FROM (a walk for `Custom time`), `near` (`:core nearDeparture`) and
  the travel rules' inputs (`TripSide`: the setting, `T` and the pace). A
  drive's band takes the table's parking. The route, `T`, mode or `near`
  changing looks the fix in memory up again (no new request), and `paceHold`
  follows. `tripTravel` reads the in-memory state (`HereState.travel`) only
  with the switch on. Where the pair's boats use other gates than the table's
  (`HereRoute.covers` is false: San Francisco to Larkspur), the location rules
  read `Custom time` (`HereRoute.side`): no estimate, no `finding your
  location` and no question to the router, but standing at any of the
  terminal's gates is being at the terminal, and the line above FROM has the
  distance alone. The mode row and the directions button stay
  (`OtherOperatorsGatesTest`). Denied, the device's location off and approximate are
  the usual time with nothing said beside it ("Off and fallbacks"): a hold
  already in memory (the device's location turned off mid-visit) isn't
  applied, stays under its own rules and applies again once location is back
  (`HereModelTest`). The
  footnote's attribution segment is a link (`FootnoteText`, Woodstock's
  `DotSeparatedText`) to openstreetmap.org/copyright. TalkBack reads one node
  in the engine's spoken forms (`33 minutes' walk from here, plus 5
  minutes early. … Copyright OpenStreetMap contributors`), joined by `. `
  as on Apple, with the attribution a link and an action named `Copyright
  OpenStreetMap contributors`; the same for the reminder sheet's caption and
  the typed footnote (`15 minutes to the terminal, plus 5 minutes early.
  …`). A row the engine marks `can't walk there in time` is plain text, not a tap target; `leave now · might make it` is a button.
- **Reminder sheet**: the travel stepper starts at `:core sheetAccessMinutes`
  when the sheet is for the route the main screen shows, with the caption
  (band label, attribution link, demo markers) under it when an estimate raised
  it, which never happens at the terminal; moving the stepper
  makes the minutes the rider's and removes the caption. For a sailing whose
  row says `can't walk there in time` (or drive), the sheet shows `:core
  sheetCannotLine` (`Can't walk to the 5:20 PM ferry in time`) instead of
  `Time to leave now`, with the next boats, and keeps it under the alert when
  the rider's own minutes arm it (the web and Apple do the same). It is worked out on every recompute of the main screen from
  the live clock and fix (`ReminderSheetController.cannotLine`, into
  `SheetView`), so it comes and goes with the row while the sheet stays
  open, and it is never saved. **Tile and `Remind
  me`**: while the main screen leaves by the estimate it holds from here,
  the sheet opens for `:core remindTarget` (the first sailing catchable
  under the sheet's own default), even though the tile names its typed
  sailing; otherwise, and from a saved place or with no start, typed
  (`HereReminderTest`).
- **Typed only**: the widget, the tile's text, the live countdown,
  shortcuts, notifications, WorkManager and route counts never
  receive `here` (`HereTypedSurfacesTest`: with a hold in memory,
  `widgetUiState`, `tileUiState` and Woodstock's widget equal the typed
  ones, and none of their sources names the location code).
- **`More exact times`** ([travel-time.md](../domain/travel-time.md#more-exact-times)):
  `data/ExactTimes.kt` keeps the choice and the answers on this device,
  `HereController` asks while the main screen shows, `here/HereState.kt`
  narrows the estimate and `ui/ExactAsk.kt` is the question. A question with
  no answer goes out again a minute later while the rider still stands there
  (`keepAsking`). Neither the card nor a request comes up while the answer
  starts from a saved place or a cleared start (`exactRoute`). On a full disk
  a save that deletes answers writes over the old file, so they don't come back
  at the next start (`writeText`'s `erases`; `TripStore` does the same for
  forgotten trips and a removed place). Tests:
  `ExactTimesTest`, `HereExactTest`, `HereScreenshotTest.exactAsk`.
- **The travel table** (`here/TravelTables.kt`): the region pack's `travel`
  file (`data/RegionPack.kt`), either `assets/travel/sfbay-travel.deflate` or a
  newer download. It is raw DEFLATE of UTF-8 JSON, and both flavors read the
  same files. Read once on first use while the switch is on and kept in memory.
  Without a whole pack there is no table (`noTable`): the estimate is off,
  never an error (`RegionStoreTest`; `BundledTravelTableTest` decodes every
  layer of the shipped file).
- **Demo** (debug only): `whenboat.demo` uses `DemoTravel`, a synthetic table
  around approximate terminal positions (`Demo travel times`), and an
  injected fix (`Demo location`), never the OS. The fix defaults to about
  1.4 km inland of San Francisco (Woodstock: about 730 m from Alameda
  Landing); `--es whenboat.demo.location <latE6>,<lonE6>,<accuracy>` moves it
  (kept in memory only): the old state goes and a visible screen takes a fix
  there at once (`HereSession.moved`). The permission and the switch still
  apply.

### The journey line

The main screen's route block (WhenBoat and the Woodstock flavor) carries
the journey line
([commute-model.md "The journey line"](../domain/commute-model.md#the-journey-line),
[components.md](../design/components.md#the-journey-line)):
`You · 0.6 mi away · 15 min walk` above FROM, a dimmed You dot and a dotted
leg into the FROM dot, and three `blue` dots fading out after TO
(`JourneyRail`). Never on the widget, the tile, the live countdown or
notifications.

- **Strings:** `:core` `youLine` through `JourneyUi` (`JourneyModel.kt`);
  `YouLineText` draws them with `You` at weight 500, breaking only after a
  ` · ` and leaving the dot that ends a wrapped line undrawn (transparent,
  so the layout never changes).
- **Inputs:** `HereState.journey` gives `:core` `youLocation`
  (labels/cases.json `youLocations`, on the lookup the answer's number came
  from), the last instant the fix counts, `crowMm` to FROM (near/cases.json
  `crow`, null past 60 km on an axis), `hereBand` (the same fix gave a band
  in the chosen mode) and `atTo`. `journeyUi` pairs them with the answer's
  own basis; the screen wakes just after the fix stops counting
  (`JourneyUi.until`).
- **Units:** the locale's country into `distanceUnits`.
- **Accessibility:** the line and dots add no node; TalkBack hears FROM as
  the engine's `spokenFrom` on the FROM button (Woodstock: inside the route's
  one element).
- **Privacy:** in memory only; `JourneyFix` and `JourneyUi` print redacted.
- Tests: `:core` `JourneyFixtureTest`, `NearFixtureTest` (`crow`),
  `CrowTest`; `:app` `JourneyModelTest`, `TripScreenshotTest` and
  `WoodstockTripTest` goldens. The record run can reorder terminals in
  unrelated goldens (`two_operators_settings_w320`, Woodstock `trip_settings`): revert those.

### Directions to the terminal

The main screen's one directions button, WhenBoat and Woodstock
([directions.md](../design/directions.md)): the `WhenBoatIcons.Directions`
glyph (a soft diamond with a turn-up-right arrow, the silhouette of Material
Symbols `directions`, drawn in the house line style), `ink2`, no label.

- **Where:** at the journey line's right end (placement A: `LineGlyph`, 16 dp scaled
  and capped with the line, centred in the flip button's 48 dp column on the
  first line, so it never moves when the words change), else
  after FROM's name (placement B: `NameWithDirections`, 20 dp scaled with
  the name, 8 dp after its widest line, centred on the first line; the name
  wraps before it). Never on the widget, tile, countdown, notifications,
  the sheet or the timetable.
- **The target:** FROM (in Woodstock the route) is one TalkBack element with cleared semantics,
  so the glyph is decoration and the button is a separate 48 dp circle laid
  over it (`WithDirections`, `DirectionsSpot`: the glyph's centre relative
  to the route's box, so scrolling moves nothing). `contentDescription` =
  `directions.label` (`Directions to San Francisco Ferry Building`, the FROM
  terminal's catalog name, in Woodstock too), `onClickLabel` =
  `directions.hint.mapApp`; before the route in traversal on the journey
  line, after it beside the name. The 48 dp circle can reach a few dp past
  the glyph onto FROM's own tap area (its picker): the button wins there.
- **The point and link:** `DriverDefaults` (read once from the bundled
  travel table, whatever the location switch says) now keeps each
  terminal's three `pointsE6` lists; `directionsUi` (`DirectionsUi.kt`)
  asks `:core Directions.point` with the way of getting to FROM as the
  mode row shows it (`AppSettings.shownGettingThere`, per terminal since
  1.1: FROM's own way, else the default; `Custom time`, so transit,
  at a FROM the rider reaches their own way; an id this build doesn't know
  walks), as on Apple and the web board, and builds the `googleMaps` and `geo` links with `:core Directions.link`.
  No point for FROM (no table yet, a terminal newer than the table): no
  button.
- **A tap:** `MainActions.onDirections` → `openDirections` (`OpenDirections.kt`):
  `directionsIntents` = the Google Maps link with `CATEGORY_BROWSABLE` and,
  on API 30+, `FLAG_ACTIVITY_REQUIRE_NON_BROWSER`; the `geo:` pin; the
  Google link with no flag. `startFirst` tries each, catching
  `ActivityNotFoundException`; none: nothing happens. No chooser, no
  `<queries>`, nothing stored or sent to WhenBoat.
- Tests: `DirectionsTest` (the model in each way, the leftover `auto`,
  FROM's own way (`theWayIsFromsOwn`: Drive at San Francisco drives, the
  default Bike bikes, Seaplane's Drive isn't FROM's, an own-way FROM is
  transit), the
  words in Spanish and Traditional Chinese, a flip, the chain with a fake
  start and with Robolectric's `ShadowPackageManager` + `checkActivities`,
  the button's semantics, 48 dp target and fake opener in both placements),
  `DirectionsScreenshotTest` (`directions_*`), `WoodstockDirectionsTest`,
  and the `trip_*`, `bike_main_*`, `driver_main_line*` and
  Woodstock `trip_*` goldens.

## Permissions

| Permission | Why |
|---|---|
| `INTERNET` | Download timetable data (no route counts in v1). |
| `ACCESS_NETWORK_STATE` | WorkManager waits for a network before background refreshes. |
| `POST_NOTIFICATIONS` | Leave alerts. Requested in context when setting a reminder. |
| `SCHEDULE_EXACT_ALARM` | On-time alerts. Optional: denied means inexact, and the app says so. `USE_EXACT_ALARM` is not used. |
| `RECEIVE_BOOT_COMPLETED` | Re-arm alerts, the widget refresh and the countdown after a reboot. |
| `POST_PROMOTED_NOTIFICATIONS` | Android 16+: lets the leave countdown (and a trip) show as a Live Update (status-bar chip). A normal permission granted at install; riders can switch Live Updates off per app. WhenBoat only: Woodstock's manifest removes it while its countdown is off. |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION` | WhenBoat only: the On my way trip's one `location` foreground service, started from the visible app after the rider's tap, stopped by the gate. Woodstock's manifest removes both. Play's foreground-service declaration is still to write. |
| `ACCESS_COARSE_LOCATION` + `ACCESS_FINE_LOCATION` | `Use my location` (`Estimate from my location` before the commute model), off by default: asked together, only after a tap (setup's `Use my location`, the switch in Settings, the location sheet, `Current location` in the `Leaving from` sheet, or `Closest to me` in the terminal picker), never at launch. One-shot fixes while the app is visible; in WhenBoat, also continuous fixes during an On my way trip the rider started (the `location` foreground service above). Precise location is needed for walking: approximate (about 3 km²) always fails the 300 m radius. Both flavors. |

`uses-feature` `android.hardware.location.gps` and `.network` are
`required="false"`. Never `ACCESS_BACKGROUND_LOCATION`, no location
foreground service other than On my way's (WhenBoat only, started by the
rider's tap) and no Play services for location. The Live boats map and the
pin's map draw with MapLibre (`ui/BayMap.kt`, `ui/PinMap.kt`) and the 3D Bay
with Filament, and none of them asks for a permission. Firebase is
there for [route alerts](../domain/route-alerts.md), which need Google Play
services and aren't offered without them, and for
[crash reports](../flows/sharing.md#send-crash-reports), which don't need them
(`HerePrivacyTest` checks the manifests and the build file). The Play
precise-location declaration: [store-worksheet.md](../release/store-worksheet.md).

## Languages (app chrome)

See [localization.md](../localization.md). Built and tested by CI
(Robolectric); not run on a device or emulator. Machine
translations; Spanish has had a first native speaker's review
(localization.md), the rest are unreviewed.

- **Resources.** `res/values/strings.xml` is English and the spec for the
  others: `values-es`, `values-b+zh+Hant` (Traditional: Android resolves
  `zh-TW`, `zh-HK`, `zh-MO` and `zh-Hant*` to it by script),
  `values-zh` (Simplified: every other Chinese, plain `zh` included),
  `values-tl` and `values-fil` (identical; devices report Filipino as
  `fil`), `values-vi`. The Woodstock flavor has the same folders under
  `src/woodstock/res` for its own strings and the ones it rewords.
  `translatable="false"` strings are never copied.
- **Adding a string.** Add it to `values/strings.xml` (main, or the
  Woodstock flavor's) and to every translated folder with the same name
  and placeholders (`values-tl` and `values-fil` byte for byte), using the
  glossary in localization.md. `LocalizationTest` fails on a missing or
  extra name, different placeholders, or tl ≠ fil; lint's
  `MissingTranslation` fails the build too. Plurals: `one`/`many`/`other`
  in Spanish, `one`/`other` in Tagalog, only `other` in Chinese and
  Vietnamese.
- **Engine strings stay verbatim.** Answers, row words, notifications'
  text, the footnote, `Wave motion` and every other `:core` string are
  never in strings.xml; the engine's own catalog localizes them
  ([The engine's language](#languages-app-chrome), below). Timetable data (terminal, route and operator names,
  the operators' attribution) and the dock labels are never translated.
  What TalkBack hears as a list is joined with the catalog's `punct.*` marks
  (`，` and `。` in Chinese), never a literal comma or full stop.
- **Pure models.** `*Model.kt` and `WidgetUiState.kt` have no Context, so
  the app's own words they need travel in `UiInputs.words`
  (`ui/ChromeWords.kt`: English defaults for plain JVM tests,
  `ChromeWords.from(resources)` on every surface; `LocalizationTest`
  keeps the defaults equal to strings.xml).
- **Language picker.** Settings → Display → `Language` in both flavors
  (`LanguageSection`): `Automatic` and each language in its own name.
  Android 13+ uses `LocaleManager` (the same setting as system Settings →
  Apps → Language, listed from `res/xml/locales_config.xml` through
  `android:localeConfig`). Android 10–12 keep the pick in one device-local
  preference (`app_language`, not backed up) applied in
  `attachBaseContext` of the application, `MainActivity`, the tile and
  the trip service (`AppLocales.wrap`), so widgets, the tile and
  notifications follow it too. No AppCompat: `MainActivity` is a
  `ComponentActivity`, and AppCompat's own pre-13 path only localizes
  activities. Reset puts the language back to `Automatic`, like every
  other setting (`AppGraph.resetLanguage`: Android 13+ clears the per-app
  language, Android 10–12 clear the `app_language` preference and the
  Settings screen recreates its activity).
  Notification channel names follow the language (`Channels.relabel`:
  only name and description, the rider's sound and importance stay).
- **The engine's language.** `currentEngineLanguage(context)`
  (`locale/AppLanguage.kt`) returns `en`, `es`, `zh-Hant`, `zh-Hans`,
  `tl` or `vi`: the rider's pick, else the first supported system
  language by `:core matchLanguage` (localization.md's matching rule),
  else `en`. Every `:core` call that words something passes it (CI built and tested it, no device run yet): pure models through
  `UiInputs.lang`, composables through `rememberEngineLanguage()`
  (`ui/ChromeWords.kt`), and off-screen work through
  `AppGraph.engineLanguage()` (reminders via `ReminderManager`'s `lang`,
  the live countdown and On my way via `LiveUpdate.settings`, the trip
  decision via `tripInput`, the sheet's lines). A language
  change re-words everything once the app's resources are in the new
  language: `AppGraph.localesMaybeChanged()` compares the resources'
  locales with the ones last worded and, when they differ, bumps
  `languageVersion` (the main screen), relabels the channels and runs
  `afterDataChange` (trip captions, widgets, live
  notification). `WhenBoatApplication.onConfigurationChanged` calls it
  (the system language, and an Android 13+ pick, which `LocaleManager`
  applies asynchronously), and so does `LanguageSection` (below 13 the
  pick switches the resources at once, with no configuration change; on
  13+ the call is a no-op until the configuration arrives).
  `LanguageChangeTest` covers both paths in Robolectric; the Android 13+
  timing on a device isn't checked. `SystemEventsReceiver` also handles
  `LOCALE_CHANGED` (a process that wasn't running). The tile words itself
  each time it is shown. An armed reminder keeps the words it was armed
  with until the engine words it again (reconcile, delivery).
- **Layout splits read the catalog.** `countdown` and `leaveParts` split
  through `:core countdownLayout` / `glanceLeaveLayout`, which read the
  catalog's own templates: `Sal de aquí en` / `12 min` splits, a language whose
  countdown or glance title starts with the number (`12 分鐘後從這裡出發`,
  `5:00 出發`) stays one line. `TrackFoot` measures
  `track.likelyBoarding` in the engine's language; `operatorName`'s fallback
  is `advisory_operator`; a row's TalkBack sailing is `spokenSailing`
  (English unchanged, other languages the engine's `ferry.*` keys); the
  timetable's heard estimate is `timetable_estimated_spoken`.
  `keepTimesTogether` and `DotSeparatedText` keep `p. m.`, `SA`, `CH` and
  the other languages' units with their numbers. The advisory list's
  route is the engine's `route.text`, heard as `route.spoken`
  (`AdvisoryUi.routeSpoken`). A remembered trip's day heading is
  `Monday, December 7` in US English for English (and every unsupported
  phone language, which falls back to it), and the engine's
  `absoluteDate` in the other languages, as on the web board
  (`TripDayHeadingTest`).

## Platform differences

- **Widget font.** The Pixel Launcher (API 36 emulator) renders RemoteViews
  text in the system sans-serif: app font resources (`@font/arimo`, also the
  TTF referenced directly) aren't applied in the launcher process. The widget
  layouts still name Arimo, so a host that honours it uses it; the Roborazzi
  goldens inflate the layouts in-process and therefore show Arimo. Everything
  else (colours, sizes, the wave and the themed boat) matches.
- **Inexact alerts.** Without "Alarms & reminders" Android can't promise a
  time; WhenBoat's inexact alert comes up to 10 minutes early (Doze: the
  backup at the alert's time, which may be late and is dropped after departure).
  Apple has no such state.
- **Restricted battery use.** With "Restricted" battery use Android holds
  every alarm until the app is opened, so no alert can sound on time; the
  app says so wherever a reminder shows and links to the app's system page.
  Apple has no such state.
- **Widget refresh without exact alarms.** Android only promises a window of
  at least 10 minutes to an app without "Alarms & reminders", so after a
  leave-by passes the widget can show it for up to 10 minutes. Apple's widget
  timeline switches on time. With exact alarms allowed it switches on time.
- **Focus on the way back.** Keyboard and D-pad focus returns to the control
  that opened a screen. TalkBack's doesn't: Compose has no public way for an
  app to place accessibility focus, and its buttons take no input focus in
  touch mode, so TalkBack says the pane title (`WhenBoat`) and the rider
  starts from the top. Apple's navigation usually restores VoiceOver focus
  by itself (not checked here).
- **Track motion signals (motion spec §7).** Apple also pauses the
  ambient for thermal state and when Auto-Play Animated Images is off;
  Android has no Auto-Play setting and the app doesn't read the thermal
  status. Remove animations (animator scale 0) is Android's Reduce Motion.
  The 60 fps ceiling during steps and sail-offs is a frame-rate preference
  (`preferredFrameRate`), which Android 15+ can honour (not checked on a
  high-refresh device); older devices run Compose's 1.2 s steps at the
  display's rate. The ambient's ≤ 15 fps holds everywhere.
- **Number at 200 %.** Android 14+ scales large text non-linearly, so the
  96 sp number stays near 100 dp instead of reaching the 132 dp cap.
- **Live countdown vs the iOS Live Activity** (see
  [Live countdown (Live Update)](#live-countdown-live-update)).
  The horn alert takes the countdown's place 5 minutes before leave-by
  and the countdown comes back when the horn is dismissed or the app
  opens; a cancelled alerted boat's `Reminder removed` notice takes its place
  too. Android draws one chronometer, so the old boat's timed line shows its
  plain form (`Past your leave time for the 5:20 ferry`), and `Likely
  boarding` has no slot (the tracker reaching the dock is all it shows of
  it). An alert's countdown starts 3 hours before its leave-by here, by an
  alarm; on iPhone from 8 hours before the boat, when the app is open. The `follow` iOS keeps in the activity's content is one file under
  `noBackupFilesDir` here, never with anything from location. The buoy and
  dock status-bar glyphs aren't made yet (`ic_stat_whenboat` for all).
- **Live Update bar.** `ProgressStyle` draws the page's bar (segments to the
  marks, points, the fill at each post); it never advances by itself, so the
  fill moves only when the app reposts (at each look; during a located trip
  at most once a minute with the fixes). The notification's large icon is
  the launcher icon.
- **Live Update promotion** needs Android 16 QPR2 (API 36.1): there the
  countdown gets the `PROMOTED_ONGOING` flag and the status-bar chip. Android
  16.0 (API 36.0, build BE2A) draws the same `ProgressStyle` notification but
  doesn't promote it. With exact alarms denied, the horn comes up to 10
  minutes early (or, in Doze, from the backup at the alert's time), and the
  countdown posts only the engine's fallback (`Departs in`), never `Leave
  in` or `Leave now`.
- **Moved alerts.** When a fresh earlier estimate moves an alert, Android
  shows the engine's confirmation and summary as a notice under the panel
  (with the bell), and the countdown notification moves with it; no extra
  notification is posted (realtime is only fetched while the app is visible).
  The countdown is the board's per-sailing line, never later than the alert,
  so it keeps the moved leave-by if the estimate later clears. The iOS Live
  Activity does the same in effect (`LiveActivities.content(previous:)` never
  moves an earlier leave-by later). No fixture covers an estimate that clears
  after a move.
- **Shortcut labels.** With the earlier labels the Pixel launcher (API
  36.1 emulator) cut `Morning commute` to `Morning commu…` in the
  long-press menu: it measures the long label before laying out its
  add-to-home button. The labels are now `Your trip`, `Your way back` and
  `Remind me for the next boat` (short: `Your trip`, `Way back`, `Remind
  me`), used wherever a launcher falls back; whether the long ones fit
  there isn't checked.
- **Tile size.** Android 16 QPR2 adds a new tile as a small, icon-only tile;
  the label shows once the rider makes it large. Earlier versions always show
  the label and subtitle.
- **Location grants.** Android can't tell a lapsed "Only this time" grant
  from a denial. As on Apple, the rider's wish is kept, the switch reads off
  without a precise grant, `Location is off for WhenBoat` shows with `Open
  Settings`, and a tap on the switch asks again. A device with
  location turned off shows the same row, which opens the location settings;
  the engine gets `denied` either way. There is no pull to refresh, so no
  fix on refresh. The fix is asked for while the activity is visible (any
  screen), and the show event is the activity starting. The one exception
  is an On my way trip (WhenBoat only), which follows location from its
  foreground service until the trip ends.
- **The reminder sheet for a boat location says can't be made** opens with the default from the hold, so the leave
  time has passed: the alert block says the cannot line (`:core
  sheetCannotLine`), not `Time to leave now`, and offers the next boats; the
  rider can lower the stepper to arm it, and the line stays
  (`HereReminderTest`, which also opens the sheet at 5:05 and leaves it open
  to 5:12). Reminders `sheetCannot` pins it on all three platforms
  (`SheetFixtureTest`, which also runs `sheetSailing`).
- **Woodstock's unset dock time.** On both platforms the default 10 minutes
  answer on a fresh install, and a firm estimate from here replaces them.
- **A hold with location off.** Denied, the device's
  location off and approximate give the typed answer even with a hold in
  memory, as the spec's table says. Android's `HereState.travel` gives
  the usual time there, and every engine now ignores one anyway (`Here.notInUse`; fixtures
  `here-denied-ignores-hold`, `here-approximate-ignores-hold`,
  `sheet-denied-ignores-hold`), so Apple, whose controller still passes it,
  gives the typed answer too.

## Woodstock by WhenBoat (the `woodstock` flavor)

Built from [`docs/design/woodstock.md`](../design/woodstock.md)
(study D "Harbor night"). One Gradle flavor dimension, `variant`:
`whenboat` (default, WhenBoat as before) and `woodstock` (application id
`woodstock.applicationId` = `com.whenboat.woodstock`, label `Woodstock`).
It is a variant, not a fork: the engine, fixtures, bundled snapshot, API,
sync, reminders (plan, reconcile with re-key, `deliver`), per-pair day
status, `rowDay` rows, advisory banners and every engine string are the
shared code. The shuttle keeps working in WhenBoat unchanged.

**How the code divides.**

| Where | What |
|---|---|
| `app/src/main/.../Variant.kt` | `Variant.current` (from `BuildConfig.FLAVOR`): the app's own link scheme (`whenboat` / `woodstock`), and `commuteSurfaces` (shortcuts, tile, the On my way channel, and so the shortcut and tile links: WhenBoat only). |
| `ui/theme/WhenBoatTheme.kt` | Woodstock's four token sets (light, dark, both increased-contrast sets from the study's `:root` blocks and comment) next to WhenBoat's. `Tokens` gained role fields that default to WhenBoat's colours: `lead` (`Leave here in`), `dot` (the detail's middle dot), `num` (number, unit and `Leave now`), `sea` (route line, dots, wave, speed dash) with `routeAlpha`/`waveAlpha`, `boat` and `boatEdge`. Woodstock's `blue` is its `ink` (no text accent), so links, the remind action, bells, ⓘ, the filled button and the settings tint are `ink`. |
| `app/src/{whenboat,woodstock}/kotlin/.../variant/VariantUi.kt` | The bridge: the same five functions in each flavor, plus `variantRoutes` (WhenBoat `null`: every pair; Woodstock the two shuttle directions, `Towards Oakland` first). MainActivity and the widget call them; WhenBoat's call its existing screens with the same arguments. `BrowseRoute.inProduct` and `defaultPair` (`RouteModel.kt`) read `variantRoutes`. |
| `app/src/woodstock/kotlin/.../woodstock/` | `Shuttle.kt` (directions by terminal id, dock labels, footer, `woodstockUiState`), `WoodstockMainScreen.kt` (masthead, direction switch, route block, then the shared `AnswerPanel`, `Rows`, `Notice`, `AdvisoryBanner`, `EmptyPanel`), `WoodstockSettingsScreen.kt`, `WoodstockWidget.kt`. |
| `app/src/woodstock/res/` | `app_name` and the strings that name the app, widget gallery copy, `values/colors.xml` (window chrome tokens; the widget's always-dark `widget_*` set in `values/` only), `values-night/colors.xml`, `dimens.xml` (wave and route line at 100 %), and the generated launcher icons (`make assets`). |
| `app/src/woodstock/AndroidManifest.xml` | Removes every intent filter of `MainActivity` but the launcher's (no `whenboat://`, no verified https host, no scheme of its own), the app shortcuts, the Quick Settings tile, and On my way (the trip's location service, its two permissions, its receiver and the `.OnMyWay` alias). It removes `POST_PROMOTED_NOTIFICATIONS` while the next shuttle's countdown is off. |
| `app/src/debug/.../ShuttleDemoTimetable.kt` | Woodstock's debug demo: a synthetic shuttle week from the fixtures' facts (dock names, 7-minute ride, no Monday boats), every 22 min from 7:10 AM to 8:00 PM, back 11 min later; the demo profile gets the study's example timing (8 min to each dock + 2 min margin). |

**Shared code changes that keep WhenBoat identical.** The widget layouts and
drawables reference `widget_*` colours (aliases of WhenBoat's tokens in
`src/main`) and float `dimen`s for the wave and line opacity; the medium
layout's names align to the dots rather than the captions, so they still sit
right when Woodstock hides the captions. `Mark()` takes hull, dash and an
optional outline (Woodstock's light boat is yellow outlined in `ink`, 2.4
units with round joins). `AnswerPanel`, `Rows`, `Notice`, `EmptyPanel`, the
settings' `LeaveAlertsSection`, `ResetDialog`, `Section`, `Choice` and
`HornPreview` became `internal` (two moved to `SettingsSections.kt`).
`SheetView` takes From/To labels (default: the terminal names). Notification
taps and the widget build their links through `DeepLink.sailingLink` /
`boardLink` in the product's scheme. Notifications use
`R.color.notification_accent` (WhenBoat's `blue`, Woodstock's `sea`).
A Woodstock rider's minutes to each dock are their times in
`AppSettings.terminals`, as WhenBoat's are. Proof: WhenBoat's 33 goldens,
re-recorded after the change, are byte-identical (SHA-1) to a re-record
before it, and its merged debug and release manifests are identical.

**Only the shuttle.** Every way a pair reaches the screen passes
`BrowseRoute.inProduct` (`RouteModel.kt`): `resolveRoute` skips a pair the product
doesn't show, whether picked or stored; `defaultPair` is the first of
`variantRoutes` the timetable serves, or none (the honest empty panel, never
the first route the data has); `AppViewModel.setBrowse`, board links and
sailing links (notification taps, notice alternatives) refuse other pairs.
`woodstockUiState` also drops a shared answer whose route isn't a shuttle
direction rather than show it under the shuttle's labels. So a stored seed for
another pair (an older version's browsed route) shows `Towards Oakland` on the
next start. Tests:
WoodstockModelTest (`onlyTheShuttlesTwoDirectionsAreInTheProduct`,
`aStoredOrBrowsedPairThatIsntTheShuttleFallsBackToTowardsOakland`,
`aTimetableWithoutTheShuttleShowsNoRouteRatherThanAnother`,
`anotherRoutesAnswerIsNeverShownUnderTheShuttlesLabels`) and
WoodstockSurfacesTest (over the real graph and bundle:
`httpsShortcutAndTileLinksAreNotWoodstockLinks`,
`aBoardLinkForAnotherPairChangesNothing`,
`aSailingLinkForAnotherPairOpensNothing`,
`aStoredPairThatIsntTheShuttleStartsOnTowardsOakland`).

**The screen.** Masthead: the mark (`ink`, `sea` dash), `Woodstock`, `by
WhenBoat` (one heading, `Woodstock by WhenBoat`). The direction
switch: `Row(selectableGroup())` with `selectable(role = Role.Tab)` halves
(48 dp), the chosen one a `panel` capsule with a 1.5 dp `ink` outline, bold;
the other medium `ink2`. Tapping the chosen half does nothing (Compose drops
the click from a selected node, which is the wanted behaviour); from 150 %
font the halves stack. The choice is a pick via `AppViewModel.setBrowse`,
kept in the device file (`trips/TripStore.kt`; Reset clears it; first launch
`Towards Oakland`); the widget reads the same file. Route block: dock labels
(`Alameda Landing`, `Jack London Square`) on the `sea` line, one TalkBack
element with the official names (`From Alameda Landing, Alameda Bohol Circle
Dock, to …`), a polite live region. Then the shared banner, panel, rows,
`Full timetable ›` (`ink2` chevron) and the footer `8 min to the dock + 2
min margin` (`· Demo timetable` on synthetic data), pushed to the bottom of a
short screen. On a day the pair has no trips (the engine's
`noServiceToday`: every Monday) the screen is the study's Monday: no rows, and no `Remind me to leave`, neither the
action nor the panel's tap (the panel is plain text for TalkBack), with
30 dp from the words to the wave's box (the study's `.quiet .wave`) and
`Full timetable ›` 4 dp under the panel, as it sits under the rows. The
shared `AnswerPanel` does this only when it's passed
`quietWithoutService = true`, which only Woodstock does, in both of its
calls (route first, and answer first at large text or in a short window);
WhenBoat keeps its rows and the remind action for tomorrow's boat in every
state. The words are the engine's, unchanged. Tests pin each part, in both layouts:
WoodstockScreenshotTest `mondayShowsNoRowsAndNoRemindAction`,
`mondayIsQuietWhenLargeTextPutsTheAnswerFirst` and
`mondayIsQuietWhenAShortWindowPutsTheAnswerFirst`, with
`tuesdayHasRowsAndTheRemindAction` as the control, and WhenBoat's
NoBoatsTodayPanelTest.
The footer breaks only at a dot, as WhenBoat's (`ui/DotSeparatedText.kt`).
At large text or in a short window the panel comes before the
route; the switch stays above it.

**Settings.** Your timing (`TimingSection` in Woodstock's words: the time to
each dock and `Arrive early`), WhenBoat's leave-alerts block, Display (`Wave motion` and the language), Privacy (the privacy
policy; the route-count switch only in a build with the route counter, none
in v1), About ([the same items](../design/components.md#about) as WhenBoat's,
with no timetable name and `Not affiliated with San Francisco Bay Ferry.`
after the operator's attribution), Reset (also forgets the direction and dock
times). No timing set yet: 10 min to the dock and Woodstock's `Arrive
early` default of 2 (`Variant.bufferDefaultMinutes`), not the study's 8 + 2.

**Widget.** WhenBoat's RemoteViews layouts with `woodstockWidgetUiState`:
`Leave` / `5:16` (yellow) / `5:26 ferry` / `Towards Oakland`. Only the leave
time is `widget_num`: every other headline (`No boats today`, `No more boats
today`, `Timetable expired`) is `widget_ink`. `WidgetUpdater.render` sets the
headline colour on every update, because a launcher reapplies an update to
the views it already shows and a colour left out keeps the last one (API 31+:
`setColorStateList` with the resource, which the launcher resolves, so
WhenBoat's still follows night mode; Android 10–11: a resolved colour, only
where num isn't ink, i.e. Woodstock's fixed dark set). Tests:
WoodstockScreenshotTest `widgetHeadlineIsYellowOnlyForTheLeaveTime` (and
`…AtNight`: leave, Monday, last minute, after the last boat, applied one
after another to the same view in both layouts) and WhenBoat's
WidgetHeadlineColourTest (its leave time still follows light and dark). The medium one
adds the route with dock labels and no captions, and the engine's next line.
Without captions the TO name gets an 8 dp top gap; `setRoute` sets that
padding on every update, 0 when there are captions, for the same reason
(otherwise WhenBoat's medium widget kept the gap after `Pick your terminal`
or `No timetable yet`, leaving `Alameda Seaplane` 8 dp below its `TO`; test:
WhenBoat's WidgetRouteGapTest).
Always the dark set (also in night mode), boat yellow without an outline,
wave `sea` at 100 %. Gallery copy `Leave for the ferry` / `When to leave for
the ferry, from the timetable on this device.` (WhenBoat's Apple wording).
Advisories never show there. A tap opens Woodstock (`woodstock://board…`,
explicit).

**Connections.** `Full timetable` Towards Oakland carries WhenBoat's
connection lines and the note, from the shared timetable
([Connections](#connections-full-timetable)): `ink2`, never yellow, no glyph,
place names from the catalog (never the dock labels). Towards Alameda has
none in v1. Never on the main screen or the widget.

**Not in Woodstock v1 on Android:** On my way (trips with location),
app shortcuts, the Quick Settings tile, the ride line (no engine string yet),
live boat position. The countdown, `Show on Lock Screen` under the answer for
the next shuttle and the one after, is built but off ([Live countdown (Live
Update)](#live-countdown-live-update)).

**A reminder for another day.** On a day with no boats the main screen has
neither the remind action nor the rows, so an alert set for tomorrow's boat
doesn't show there. `Full timetable` shows it: tomorrow's row has the bell, and
a tap shows the boat in the panel, whose action opens the sheet. Settings →
Leave alerts lists it too, with `Remove reminder`. The alert sounds as armed.

## Lint and CI

ktlint 1.8.0 runs through Spotless (`ktlint_official`, 140 columns,
`@Composable` naming allowed; see `android/.editorconfig`). detekt 1.23.8 runs
with `android/config/detekt.yml`: defaults plus Compose-only relaxations, no
baseline. Android Lint uses `android/lint.xml` with `abortOnError` and
`checkDependencies`. ktlint and detekt report no issues; Android Lint reports
no errors and warnings only in the widget layouts (`clipToOutline` before API
31, the weighted spacer views and nested layouts lint calls useless),
`widget_wave.xml` and the `rule` colour that mirrors the tokens. CI
(`.github/workflows/android.yml`) runs lint (Android Lint for both flavors),
then the tests and screenshot verification of both flavors
(`:app:testWhenboatDebugUnitTest` + `:app:verifyRoborazziWhenboatDebug`,
`:app:testWoodstockDebugUnitTest` + `:app:verifyRoborazziWoodstockDebug`),
then both debug APKs (two artifacts). `src/test` compiles for both flavors but
only runs for WhenBoat (`app/build.gradle.kts` filters the woodstock test
tasks to `dev.whenboat.app.woodstock.*`). detekt reads every source set under
`app/src`: a new one goes in the list in `android/build.gradle.kts`, and a
flavor's tests in the exclusions in `config/detekt.yml`.

## Tests and checks

What ran where, and when, is in [testing.md](../testing.md#android).

The unflavored debug task names (`:app:testDebugUnitTest`, which
`make test-android` runs, `:app:installDebug`, and
`:app:verifyRoborazziDebug`, `recordRoborazziDebug` and
`compareRoborazziDebug`) are aggregate tasks in `app/build.gradle.kts`: each
runs its task for WhenBoat and Woodstock, like AGP's own `assembleDebug`. CI
and `verify.sh` name the flavored tasks, Quest's included.

### Robolectric and the app's startup

Every Robolectric test that doesn't name its own Application runs on
`TestWhenBoatApplication` (`app/src/test/resources/robolectric.properties`).
Its `afterTest` cancels the graph's work and runs the main looper until it has
stopped, so no startup outlives its test. Robolectric keeps posted
notifications in one static map for the whole sandbox, and the startup ends in
a countdown refresh that cancels every countdown it doesn't own, so a startup
left running can cancel the one a later test has just posted.
`TestHarnessTest` fails if the properties file is missing, because Robolectric
would quietly fall back to the manifest's `WhenBoatApplication`.
`GlanceSurfacesTest` runs on a plain `Application` for the same reason
(`@Config(application = Application::class)`).

### Screenshot goldens

The goldens are in `android/app/src/test/screenshots/` (WhenBoat) and
`android/app/src/testWoodstock/screenshots/` (Woodstock). They are recorded on
macOS arm64, and CI verifies them on Linux with a 1 % pixel tolerance. If font
rasterisation differs there, re-record on CI and commit.

WhenBoat's cover, among others, the main screen in light, dark, 24 h, 200 %
font, high contrast (light and dark), at 360 dp, in landscape
(`main_landscape`) and at 5:05 PM with the 5:20 past its leave time
(`main_past_leave_time`); the timetable (light, dark); the armed reminder sheet
(light, dark); the advisory banner (`main_advisory`, `main_advisory_dark`,
`main_advisory_font_200`), `Notices for this route` (`advisory_list`) and the
timetable with a banner (`timetable_advisory`); a moved-alert notice
(`main_moved_notice`); rows naming another day (`main_rows_other_days`,
`main_rows_other_days_font_200`); Settings; and the small, medium, tall medium
(`widget_medium_tall`), Pixel 4×2 (`widget_medium_pixel`), 200 %
(`widget_medium_font200`, `widget_small_font200`,
`widget_short_wide_font200`), dark and picker-preview widgets.

### The debug demo

A made-up timetable at a chosen instant, for screenshots and for watching a
departure. Every surface says `Demo timetable` or `Demo`. The commands and every
extra are in [android/AGENTS.md](../../android/AGENTS.md#the-debug-demo).

- **Debug builds only** (`BuildConfig.DEMO_ALLOWED`). `DemoTimetableFactory` is
  what the app sees of it: `DemoSupport.factory` implements it in `src/debug` and
  is null in `src/release`.
- **On and off.** `MainActivity.applyDemoExtras` reads the extras, and only when
  `whenboat.demo` is among them. The switch at the bottom of Settings does the
  same at the default instant. The instant and the cancelled trips are kept
  (`demo-mode` preferences), so the demo outlives a restart until it is turned
  off. The likely boats, the passenger counts and the location are in
  memory, set again by each launch with extras.
- **The clock.** `whenboat.fixedNow` pins it, at Mon 2026-12-07 4:48 PM Pacific
  unless given. `whenboat.startNow` wins over it: the clock starts there and
  runs. The widget, the countdown and a trip set no alarm for demo time
  (`Profile.clockFrozen`), and `AppGraph.wallTime` moves its instants onto the
  device's clock for the countdown. A leave alert is still handed to Android at
  its own instant, by the device's clock.
- **Its own stores.** Settings, reminders, trips, the decision, the too-far flag
  and the countdown are in files named `demo-…`, so real ones are never touched.
  Turning it off clears its reminders and its countdown.
- **WhenBoat's timetable** (`DemoTimetable`, `data/DemoSupport.kt`) comes from
  two golden fixtures that `copyDemoFixtures` puts in the debug assets:
  `scenarios/evening-12-min.json` and `boards/cases.json`. It runs on weekdays,
  with each return trip 5 minutes after a boat arrives.
- **Woodstock's timetable** (`ShuttleDemoTimetable`): Tuesday to Sunday, from
  Alameda Landing every 22 minutes between 7:10 AM and 8:00 PM, back from Jack
  London Square 11 minutes later, a 7-minute ride.
- **Both** cover 7 days before the demo's day to 28 after, are
  `synthetic: true`, and never sync or poll. `whenboat.demo.cancel` makes a
  realtime document that cancels those trips on the demo's day.
- **The rider.** With no trip set yet, WhenBoat starts on Alameda Seaplane ⇄ San
  Francisco, and Woodstock with 8 minutes to each dock and a 2-minute margin.
  Location is an injected fix on a made-up travel table (`DemoTravel`), never
  the OS's.
- **Left out:** the first run, advisories, route alerts, sharing, the age check,
  the rating card, More exact times, travel times to a pin, Live boats, and the
  service's likely boats, parking and passenger counts.

The builders are pure, so the JVM and screenshot tests use the same timetables.

### Serve `/alerts` to a debug build

The demo has no advisories. To see a banner on an emulator, build the debug
APK with `-Pwhenboat.apiBase.debug=<base URL>` and answer
`/v1/regions/sfbay/alerts` there. Answer 404 for everything else and the app
keeps its bundled timetable. The default base is `http://10.0.2.2:8787`, the
host's port 8787. Where the emulator can't reach the host, run the responder
on the device (toybox `nc -L` with a small shell handler) and use
`http://127.0.0.1:8787`. The debug build allows plain HTTP to `10.0.2.2`,
`localhost` and `127.0.0.1` only. Reply with an `ETag` to see the 304 path.
Reinstall the standard debug build afterwards.

### Emulator notes

- **Battery Saver:** run `adb shell dumpsys battery unplug` before `cmd power
  set-mode 1`, which does nothing while the emulator is charging. `dumpsys
  battery reset` undoes it.
- **Restricted battery use:** `cmd appops set com.whenboat.app
  RUN_ANY_IN_BACKGROUND ignore`; `allow` undoes it.
- **Exact alarms:** Android 14 and later don't grant `SCHEDULE_EXACT_ALARM` at
  install, so alerts are inexact until it is allowed (`appops set
  com.whenboat.app SCHEDULE_EXACT_ALARM allow`).
- **TalkBack:** `adb shell input` taps skip touch exploration. Write the
  touches to the emulator's touchscreen with `sendevent` (find the device with
  `getevent -p`, and hold for about 0.6 s). With TalkBack's developer log level
  at verbose, logcat has each phrase it speaks
  (`SpeechControllerImpl: Speaking fragment text=…`).

### Not verified

- **The live countdown and On my way** (not run on an emulator or a device;
  JVM and Robolectric only): the chip, promotion and the Lock Screen; `setShortCriticalText("Now")`; the `ProgressStyle` bar
  on a device (Robolectric's template draws it); the countdown's exact
  `RTC` looks and the trip's `ELAPSED_REALTIME_WAKEUP` looks in Doze (probe
  A6); the location service started from a notification action keeping
  while-in-use access (probe A2: the action opens the visible app first);
  its battery and fix cadence on a walk and a drive (probe A1); a silent,
  alert-once ongoing post in Notification history (A4); TalkBack's reading
  of the chronometer (A5); the delete intent on an ongoing countdown (Android
  14+ lets riders swipe it) and on a `setTimeoutAfter` timeout; the
  `cannot` alert's sound on the `on_my_way` channel; `ACTION_APP_BLOCK_STATE_CHANGED`
  reaching a context-registered receiver. The tuning (15 s fixes, 20 s
  evaluations, 90-minute cap, 8-hour Show on Lock Screen horizon) isn't checked.
- A full disk on hardware (checked on the emulator with `fallocate`).
- When an inexact alert's window or its idle backup actually arrives in Doze
  on hardware; the emulator showed the two alarms as scheduled.
- The horn's **audio** (the emulator ran with `-no-audio`). A person needs to
  listen to it on a device. When two alerts were auto-grouped by Android 16,
  `dumpsys notification` listed both with `flags=AUTO_CANCEL|SILENT`; whether
  the system's autogrouping kept them from sounding wasn't checked.
- Live sync against the real service: no run is recorded. Sync is covered by
  `TimetableRepositoryTest` against a fake API on fixture data.
- A real reboot (`BOOT_COMPLETED`) and Doze behaviour. The re-arm logic is
  covered by JVM tests, and `TIME_SET` re-arm was exercised on the emulator.
- The midnight refresh on a device (the instant is covered by the fixtures
  and `ModelTest`).
- TalkBack navigation by a person. The merged node text was checked with
  uiautomator.
- Android 10–11 devices. The widget layout picking, the inset wave (no
  corner clipping before 12) and the `fullBackupContent` path there were
  checked only in code and with lint.
- The countdown on Android 10–15 (no `ProgressStyle`) and on hardware,
  including the Lock Screen (the emulators had no lock screen set) and the
  chip on a real Pixel. Only the 36.0 and 36.1 emulators were used.
- The 3-hour start alarm firing on a device (the timing is covered by
  `GlanceSurfacesTest`), and the tile's unlock-then-open path on a locked
  phone.
- The release build against `https://api.whenboat.com`, and a shared boat's
  link opening the app ([Deep links](#deep-links)), which needs a build from
  Google Play. The first sync after the bundle
  installs was checked only against the fake service.
- Increased contrast and RTL on a device: covered by the Roborazzi goldens
  (high contrast) and by start/end layout code only.
- Advisories against the real service (`/alerts` from a local `npm run dev`
  or staging): only [a local responder](#serve-alerts-to-a-debug-build). The
  5-minute poll while visible wasn't watched for 5 minutes (covered by code;
  the 60 s gap was seen). `Details` opening the browser was not tapped on the
  emulator.
- A moved-earlier alert, fire-now and a cancellation after the alert sounded
  on a device (JVM tests and the reconcile fixtures only).

<!-- files -->

## Code that follows this page

- **Android:** [AppViewModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AppViewModel.kt), [DemoConfig.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/DemoConfig.kt), [DemoSupport.kt](../../android/app/src/debug/kotlin/dev/whenboat/app/data/DemoSupport.kt), [DemoSupport.kt](../../android/app/src/release/kotlin/dev/whenboat/app/data/DemoSupport.kt), [DemoTimetableFactory.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/DemoTimetableFactory.kt), [HeadsUp.kt](../../android/app/src/main/kotlin/dev/whenboat/app/reminders/HeadsUp.kt), [JsonFile.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/JsonFile.kt), [LicenseEntry.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/LicenseEntry.kt), [MainActivity.kt](../../android/app/src/main/kotlin/dev/whenboat/app/MainActivity.kt), [Navigation.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Navigation.kt), [ReminderStore.kt](../../android/app/src/main/kotlin/dev/whenboat/app/reminders/ReminderStore.kt), [ReturnFocus.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/ReturnFocus.kt), [SettingsEditor.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/SettingsEditor.kt), [SettingsStore.kt](../../android/app/src/main/kotlin/dev/whenboat/app/settings/SettingsStore.kt), [ShuttleDemoTimetable.kt](../../android/app/src/debug/kotlin/dev/whenboat/app/data/ShuttleDemoTimetable.kt)

<!-- /files -->
