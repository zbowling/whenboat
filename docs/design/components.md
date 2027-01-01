# Components

Every string shown here comes from the engine
([../domain/leave-time.md](../domain/leave-time.md)). Components lay text
out; they never compose it.

## Masthead
The mark (34 × 17) sits 8 pt from the wordmark "WhenBoat" (17 bold `ink`).
It caps at Dynamic Type xxxLarge. On the web board and in the Mac popover a
gear (21 pt line icon, `ink2`, in a 44 pt target labelled "Settings") sits
trailing. The phone and tablet apps have the same gear in the tab bar.

The gear is an **eight-tooth outline gear with a round hub**: SF Symbol
`gearshape` on Apple, and the same silhouette drawn as one closed path on
Android (`WhenBoatIcons.Settings`) and the web
(`web/src/components/Board.astro`). Never use a
circle with separate rays: it reads as a sun, which riders take for a
light/dark toggle.

## Route
- A 3-column grid: line (18) | stops (flex) | flip (44).
- **Line:** a 2 pt dashed `blue` stroke at 55 % opacity between the dots.
  FROM is a 12 pt hollow dot (2.5 pt `blue` ring); TO is a 12 pt filled
  `blue` dot.
- **No FROM or TO words** beside the names. The dots and the line show the
  direction, both names start on one edge with the caption, and screen
  readers hear `From … to …`. The engine's trip caption (`NEAR YOU`, `YOUR
  WAY BACK`, `ON YOUR WAY`; commute-model.md "Captions") sits above the
  first name. A trip the rider picked has no caption: the controls are the
  explanation. FROM and TO on this page mean the two stops.
- **Names** use the terminal's short name on editable routes and wrap as
  needed. Keep full names in the picker and for screen readers.
  Compare the [iPhone route before](../screenshots/ios/picked-ferry-light.png)
  and [after](studies/commute-screen/iphone-after.png), and the web board
  [before](studies/commute-screen/web-before.png) and
  [after](studies/commute-screen/web-after.png).
- **Stops are controls.** Where FROM and TO open a picker, each is its own
  button, and its name ends
  in a `blue` chevron, glued to its last word so it never starts a line
  alone, and the stop shows a `panel` wash (10 pt corners, 8 pt wider than
  the text each side) while pressed or under the pointer. Never a resting
  surface: the answer panel is the one surface. In each platform's idiom:
  `chevron.down` (bold, footnote size) on iPhone and iPad,
  `chevron.up.chevron.down` (the pop-up button's) on the Mac, Material's
  `arrow_drop_down` on Android, and the board's own chevron on the web (hover
  only where the pointer can hover). Woodstock's dock route has no pickers and no
  chevron.
- **Bell:** route alerts for this route, 8 pt after TO's name on its first
  line, the size of the name, in `blue`. An outline when off, filled when on,
  with its own 44 pt target (48 dp on Android). The name wraps before it.
- **Flip:** a 44 pt `panel` circle with ↕︎ in `blue`. Labelled "Switch
  direction"; the hint names the new direction. Space (and ⌘D) on the Mac
  and an iPad keyboard; on the web the button itself, since Space scrolls the
  page.
- **While `On my way` runs** the route is held on the trip
  ([commute-model.md "While a trip runs"](../domain/commute-model.md#while-a-trip-runs)):
  the caption is `ON YOUR WAY`, FROM and TO are plain text with no chevron, and
  the flip button isn't drawn. Its column stays empty, so neither name moves or
  wraps differently when a trip starts or ends. The bell and the directions glyph
  stay. A screen reader hears FROM and TO each as text with no action, and the
  flip's keyboard shortcuts do nothing.
- **Accessibility:** the whole route reads as one element, "Near you. From
  San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal".
  Where FROM and TO are separate buttons (the trip pickers), FROM's spoken
  value is the engine's `spokenFrom`.

### The journey line
The route reads as a journey: you, the walk or drive, the ferry, and what
comes after. Spec and states:
[commute-model.md](../domain/commute-model.md#the-journey-line).

- **You line, above FROM:** the engine's `youLine.text` (`You · 0.6 mi away
  · 15 min walk`, or `You · 41 mi away` with no leg) in the route-label
  row's slot style: 13 pt Regular `ink2` with `You` at weight 500, one
  line, breaking only between its ` · ` parts, never inside one; the ` · `
  at a break is not drawn, so no line ends or starts with a dangling dot
  (`You · 0.6 mi away` / `15 min walk`). No glyph. Shown only when the engine
  returns a line; otherwise the route is exactly today's. Adds about 33 pt
  (the first-trip hint and `Full timetable` stay on screen at 393 pt).
- **You dot:** an 8 pt filled `ink2` dot at 60 % opacity, centred on the
  line column, level with the You line's first baseline. While the line reads
  `You · finding your location…` the platform's small spinner takes its place,
  still where motion is reduced on Android and the web.
- **Leg:** a short 2 pt **dotted** (round caps, 1 on / 4 off) `ink2`
  stroke at 60 % opacity from the You dot down into the FROM dot. With no
  leg in the engine's line (far away) there is **no stroke**: the dot
  stands alone, so nothing ties the rider to the terminal.
- **The ferry line** between FROM and TO is unchanged (the `blue` dash).
  Woodstock keeps its ferry dash at full strength so it can never be
  mistaken for the dotted walk leg.
- **After TO, the dots fade out:** three 3 pt `blue` dots below the TO dot
  on the line column, 6 pt apart, at 45 %, 25 % and 10 % opacity. The trip
  goes on past the ferry; nothing names where. Always drawn when the route
  is (with or without the You line). Static: no animation, so Reduce
  Motion changes nothing. Decorative and hidden from assistive tech
  (`accessibilityHidden`, `clearAndSetSemantics {}` / `invisibleToUser`,
  `aria-hidden="true"`); no text.
- **Accessibility:** the You line, its dot and leg are hidden too; what
  they say is in FROM's spoken value (`spokenFrom`), heard on FROM. Focus
  order stays FROM, TO, swap.
- **Unchanged:** the route caption (`NEAR YOU · FROM`) stays on FROM;
  the chevrons, the swap button and `Not your trip? Tap to change.` stay.

## Getting there row (the mode row)
On iPhone, iPad, Android and the web board, in WhenBoat and Woodstock, and in
the Mac window beside a saved place. Spec, rules and files:
[mode-picker.md](mode-picker.md).

- **When:** in three cases, once a trip shows.
  - Location is in use: the wish, the grant, and Precise Location on Apple and
    Android. Settings shows its own `Getting there` in this case only.
  - Location is off on a device or browser that has it: Walk, Bike and Drive are
    greyed and open the location sheet, and `Custom time` works. WhenBoat waits
    until FROM has a typed or learned time; Woodstock always shows the row
    ([With location off](mode-picker.md#with-location-off)).
  - The rider leaves from [a saved place](arrive-by.md#where-they-leave-from)
    (WhenBoat): the row sets that place's way, with location on or off.

  Never in the menu-bar popover, the watch, widgets or other glance surfaces.
- **Where:** between the `You` line and FROM, right of the dots (Woodstock's dock
  route too). The dotted leg runs on past it. At accessibility text sizes
  it moves with the route below the answer.
- **Look:** four equal segments (Walk, Bike, Drive, Custom time), one per
  `Getting there` choice in the engine's order,
  at most 64 wide each, starting on the names' edge; 44 pt / 48 dp / 44 px tall; no track, dividers
  or labels. Settings' glyph for each choice at 18 pt / 28 dp / 20 px
  (Android in a heavier line, to match the SF Symbols' size and weight),
  unselected `ink2`. The current choice: a capsule inset 2 from the
  segment's sides and 4 from its top and bottom (5 dp on Android), filled `panel`, with a 1.5 inside ring and the glyph in
  the accent role (`blue`; Woodstock `ink`). It slides to another choice
  ([small moves](motion-accessibility.md#small-moves)). No haptics.
- **A tap** writes what Settings writes, through the same call, and the
  answer changes in place. The current segment does nothing, except `Custom
  time`, which asks `Time to {FROM}` (Apple a popover from the
  segment, Android a dialog of radio rows, the web Settings focused on the
  time) on every tap, the first one too. Beside a saved place it asks the
  place's minutes instead, on the web in the `Leaving from` sheet.
- **Accessibility:** one group named `Getting there` (Apple a segmented
  picker, Android a selectable group of radio buttons, the web a toolbar
  with one tab stop and arrow keys that move without choosing); each
  segment named with the engine's label; glyphs hidden; no announcement
  after a tap.

## Answer panel
- **Leave states:** lead `Leave here in`, then the number with its unit (`12`
  `min`, `1` `hr` `15` `min`), then the detail and the next line. `Leave
  now` replaces lead + number as one 40 pt bold line.
- **Other states** (`No more boats today`, `No boats today`, `Timetable
  expired`, `Timetable unverified`): the 40 pt headline, then the detail and
  next lines. No lead.
- **Notes**, such as cancellations, estimates and "past your usual leave
  time": 15 pt `ink` lines under the next line, each with a 15 pt leading
  glyph in `blue` (ⓘ). At most three; more go in the timetable.
- **Zone note:** `Times in Pacific Time` as a 13 pt `ink2` line.
- **Trip action.** In WhenBoat on iPhone, iPad and Android, show a filled
  blue `On my way` button for an eligible departure. Show `Stop` for the
  trip in progress. While the panel shows another boat (past the leave
  time, or one the rider picked), `On my way · 5:20 ferry` above `Stop`
  names the trip's. Put the reminder beside it or below when space is tight.
  On iPhone and iPad the button is its words plus 8 pt above and below (about
  36 pt tall) in a 44 pt tap area, and never touches the boats on the wave.
- **Remind action:** a bell plus `Remind me to leave` in `blue`. When set,
  a filled bell plus `Reminder set · 5:00 PM`. When it's set but **can't
  sound** (notifications are off for WhenBoat), a **struck-through bell**
  (a bell with a diagonal line: SF Symbol `bell.slash` on Apple, the same
  line icon drawn as `WhenBoatIcons.BellSlash` on Android) plus `Reminder
  set · notifications are off`. Android also says `Reminder set · about
  5:00 PM`, with the filled bell, when it could only set an inexact alarm,
  and `Reminder set · battery use restricted`, with the struck-through
  bell, when the rider has restricted WhenBoat's battery use (Android then
  holds every alarm until the app is opened).
- **Back from a picked boat:** `Show 5:20 ferry`, words only, at the
  far end of the reminder's line, or under it where both don't fit. Hidden
  when there is no other boat to leave for.
- **The track** at the foot (below).
- **Accessibility:** one element whose label is the engine's spoken
  summary. Trip and reminder actions are separate buttons.

## Track (the panel's foot)
The stable rail ([track-continuum.md](track-continuum.md); motion and
accessibility in [motion-accessibility.md](motion-accessibility.md)). Built
on every answer panel: Apple (WhenBoat and Woodstock), Android (both
flavors) and the web board. Glyphs and colors are in [tokens.md](tokens.md).
- **The wave** is a ruler of time on a fixed linear scale, from the rail's
  start to the berth at the pier. It never depends on the way you're
  getting there.
- **Boats**, one per sailing within the window, each at its own time:
  your boat is the only **solid** mark, with its `blue` speed dash; later
  boats and a parked boat waiting at the rail's start are `panel` outlines
  in `ink2` (Woodstock: the 70 % later-sailing mark); a boat you're past
  leaving for, or likely boarding, is a **dashed** outline in its own place;
  the boat that left goes on under the pier, dashed, at 55 % then 32 %.
  Where boats crowd, a later boat becomes an `ink2` bead and a missed one a
  dashed ring, each still at its own time.
- **The lamp buoy** is your cut-off for the way you're getting there,
  drawn in front of a missed boat on a 3 pt `panel` halo. The gap between
  your boat's bow and the buoy is the countdown; at `Leave now` the bow
  touches the float.
- **The plank pier to shore** at the trailing end.
- **The lane** under the wave, reserved at the widest caption this plan
  can show at this width, text size and language, holds either the resting
  `⚠ Likely boarding` label (the engine's warning glyph and words, `ink2`,
  trailing at the berth, no time) or a tap's caption: the engine's bold
  `title` in `ink`, a dot, its `status` in `ink2`, centred under the glyph
  and kept 16 pt from the edges, tied to it by a 1 pt `ink2` hairline. The
  captioned sailing's row gets an 8 % `blue` wash.
- **Never** a progress bar, a value, a word for approaching or arriving,
  or a boat moved by a mode switch. Below a 240 pt panel, and when the
  answer is expired, unverified or has unknown coverage, the foot is the
  still wave alone.

## Rows
The main screen's next sailings and the full timetable are one table, on
Apple, Android and the web. The columns are in the order a trip happens:

| Column | Shows | Style |
|---|---|---|
| `Leave` | `5:00` | regular `ink2`; medium `ink` on the highlighted row |
| `Departs` | `5:20`, with the estimate, the day of a boat past midnight or the gate (`Gate G`) under it | bold `ink`, 13 `ink2` under it |
| `Arrives` | `5:45`, with the day under it when it isn't the departure's | regular `ink2` |
| `Likely boat` | the name, then people and bikes with their glyphs | 15 `ink`, 13 `ink2` |
| (no head) | the bell of a set reminder | `blue` |

Cells are always times, or `–` where the row has none. Any other words go on
one 13 `ink2` line under the times.

| State | `Leave` | `Departs` | Words under the times | Tap |
|---|---|---|---|---|
| catchable | the time | bold `ink` | none | shows this boat in the panel, the one already there too |
| past leave time, still in port | `–` | bold `ink2` | `past leave time`, or `leave now · might make it` | shows this boat in the panel, as `Leave now` |
| out of reach from here | `–` | bold `ink2` | `can't …` | none |
| cancelled / skips stop | `–` | `ink2` + strike-through | `cancelled` / `skips this stop` | none |
| no boarding / no drop-off | `–` | `ink2` | `no boarding here` / `no drop-off at …` | none |
| the boat you're on | `–` | bold `ink2` | `departed` | none |

- **Words.** The engine splits each row into cells (`tableCells`) and gives
  the heads and day headings (`table.*`, `tableDay`), pinned by
  `labels/cases.json`. Screen readers skip the heads and hear each row whole:
  `6:05 PM ferry, leave by 5:45 PM, arrives at 6:30 PM`. One order
  everywhere: the ferry, the gate, the status, the estimate, the arrival, the
  likely boat and the parking, joined as one sentence. Then, each a sentence of
  its own, how full the boat usually is, the connection and the set reminder.
- **Times.** Every time in a column says its half of the day, smaller than the
  digits and on the same line (`5:20 PM`). On a 24-hour clock there is none
  (`17:20`). The clock follows the device, or the rider's choice in Settings.
- **Highlight.** One row at most: the boat the panel says when to leave for, or
  counts to at the terminal or with no time to it. There is none under `No more
  boats today`, `Suspended` or an expired timetable, so tomorrow's first boat is
  highlighted only once the rider picks it
  ([leave-time.md](../domain/leave-time.md#a-picked-sailing)).
- **Day.** The main screen lists the first three sailings still in port,
  whatever their status, so a cancelled or suspended boat keeps its place. They
  sit under one heading per day (`Today`, `Tomorrow`, `Mon Dec 14`), with the
  heads once above the first row. The full timetable shows every row, and
  repeats the heads under each date.
- **Estimate.** `est. 5:30`, on the main screen's rows and in the full
  timetable, for a boat the rider can take while its estimate is fresh and
  differs from the timetable. A boat past its leave time, one with no leave time
  and the boat you're on show it too. A cancelled or suspended boat never does,
  nor one that skips the stop or has no boarding or no drop-off here. Heard as
  `estimated 5:30 PM`, before the arrival, also at the terminal and with no
  leave time, where the arrival is the row's status: `5:20 PM ferry, estimated
  5:30 PM, arrives at 5:45 PM`. With no arrival in the timetable such a row has
  no words, two `–` cells, and is heard as `5:20 PM ferry, estimated 5:30 PM`.
  Pinned by `rows/cases.json` `estimates`.
- **Gate.** Rows of boats still to board show it, where the terminal has gates
  ([leave-time.md](../domain/leave-time.md#the-gate)). It is heard after the
  ferry, so it isn't taken for the arrival's: `6:05 PM ferry, Gate G, leave
  by 5:45 PM`.
- **Likely boat.** Only a boat that runs is named, never a cancelled or
  suspended one or one that skips the stop. The column is there only when a
  listed row has a name ([likely-boat.md](../flows/likely-boat.md)). Without it the times share
  the width in thirds. The full timetable's dates share one set of columns,
  so they line up, and a date with no boat to name leaves out the
  `Likely boat` head. The answer panel names its boat too: `Likely boat:
  Argo`, a blue link on its own line above the panel's actions, led by the
  Live boats tab's arrow.
- **Narrow or large text.** The boat takes its own line under the times. At
  accessibility text sizes on Apple and Android each row is its departure
  and its words (`leave 5:00 · arrives 5:45`), with no heads.
- **Woodstock** has `Leave` and `Departs` only. When no listed row has a time
  to leave, as at the dock, `Leave` is left out and `Departs` comes first.
- **Bell.** Filled for a set reminder, and the label adds `Reminder set for
  5:00 PM`. Android strikes it through when the reminder can't sound, and
  the label says why.

Widgets and other small surfaces keep the row in words, with the engine's day
(`rowDay`) under the time of a boat from another day.

**The struck-through bell.** It marks a reminder
that is set but can't sound, never a missing one, and it is never shown by
color alone (the words say it too).

- **Apple:** the remind action (`Reminder set · notifications are off`),
  the reminder sheet's outcome line (`Alert set for 5:00 PM — sounds are
  off for WhenBoat in Settings`) and the notice that offers to turn
  notifications on. Rows keep the filled bell.
- **Android:** the remind action, the main and timetable rows (with the
  label above) and a moved-alert notice. The reminder sheet says the alert
  can't sound and offers `Open notification settings`, with no filled
  bell.
- **Web:** none. Its alerts run in the page, and it never asks for
  notification permission.

Whether Apple's rows should also strike the bell is not decided here.

## Timetable
Opened by `Full timetable` under the main screen's rows, on every screen size. A
sheet on iPhone, iPad, the Mac window and the web, a full screen on Android and
Quest. It never sits beside the answer. It lists no boat that has left, except
the one you're on.

- Title `Timetable` (28 bold), then `San Francisco → Alameda Seaplane` (17
  `ink2`).
- One section per service date, for today and the next 7 days. The header is
  11 semibold uppercase `ink2` (`TODAY · MON DEC 7`) and is marked as a heading
  for accessibility.
- Yesterday comes first, on top of those days, while one of its boats is still
  in port or is the boat you're on: at 12:05 AM the 12:15 AM boat is under
  `YESTERDAY · SUN DEC 6`. The section holds only those boats, and each says the
  day it leaves (`today`) under its time.
- The row of the panel's boat is highlighted, as on the main screen.
- A tapped leave alert opens the list at its boat, which is highlighted, on
  Apple and Android. On the web it closes the list and shows its boat in the
  panel.
- Dates with no service or no verified timetable show one `ink2` line
  stating which.
- Synthetic data shows `Demo timetable` under the route, always on screen.
  Apple at accessibility text sizes (build 4 accessibility audit): the
  title block scrolls away with the list, Done has its own line, and
  `Demo timetable` is pinned on Done's line, so a list that opens scrolled
  to a sailing never hides it. The pinned day header is opaque `bg` with
  6 pt under its words, so the rows passing under it never touch them.

## How full the boat usually is

The section under the answer and the timetable's people
([flows/how-full.md](../flows/how-full.md)).

- **People.** Ten of 16 by 22 under the answer, five of 8 by 11 on a row, at
  least one filled. The filled ones take the [fill gradient](tokens.md#fill)'s
  one color at the level, the rest `rule`. People are for boats and bars for
  parking lots, so the two are never confused.
- **Order.** The day (`On past Wednesdays`, 12 bold `ink2`), the level, the
  people, the numbers (`footnote`, `ink2`), then the bike warning beside its
  triangle.
- **Past trips.** On a tap: a column a trip, 84 high for the larger of the
  boat's size and the fullest trip, with a dashed `ink2` line at the boat's
  size. A trip with no bike spots left is orange. Screen readers hear each trip
  in words. At accessibility text sizes the apps show those words instead of
  the columns.
- **Rows.** The people take the place of the boat's size, and words follow them
  on the same line where they fit. Words only from half full (`Busier`) and where bike spots often
  fill. They are heard where [the row's words](#rows) say.

## Parking

The line under the answer, its details and the timetable's lot line
([flows/parking.md](../flows/parking.md)).

- **Fill bar.** Full width, 12 high, between the line's title and its detail.
  The [fill gradient](tokens.md#fill) is cut at the level; the rest is `rule`.
  No level known: no bar, never an empty one.
- **Hour chart.** Under `How full` in the details: a column an hour, 120 high
  for a full lot, in the fill color at its level. The rider's hour has a 2 px
  `ink` outline, a dashed `ink2` line marks full, and every third hour is
  named: every sixth at accessibility text sizes, and on the web wherever the
  text is too large for the columns. Screen readers hear each hour in words.
- **Timetable.** A 96 by 8 bar and its words (`footnote`, `ink2`) on a line of
  their own under a boat's times; the words wrap under the bar when they don't
  fit. `Lot usually full from 8:10 AM` is a heading over the first boat the
  lot is full for, under a 2 px line in the color of a full lot. A bar is
  hidden from screen readers, and its words are heard where
  [the row's words](#rows) say.
- Invented levels show `Demo` beside the line's title and under the day's heading.

## Reminder sheet
- A grouped list on the page's own `bg` (not the system's grouped grey),
  its rows on `panel`, as in the trip picker; so `blue` actions on it
  (`Remove reminder`, `On my way`) read 5.0:1 (build 4 accessibility
  audit). Sections:
  1. Route and ferry: From, To, and Ferry `5:20 PM · Mon Dec 7`.
  2. Your timing: steppers for travel and margin (values tabular), and a
     Sound picker (Boat horn / Quiet).
- An **alert block** on `panel` (radius 18): `ALERT AT` (11 semibold
  `ink2`), `5:00 PM` (40 bold `ink`), then the engine's summary line in
  13 `ink2`.
- The outcome line appears **only after the OS accepted the request**: a
  filled bell plus `Boat horn set for 5:00 PM`. Denied, inexact, too late
  and cancelled each say exactly that.
- Primary button `Set leave alert` / `Update leave alert` (filled `blue`,
  white text, radius 14, 50 tall). Secondary: `Remove reminder` in `blue`
  text.

## Boat on the water
The boat picked in Live boats, and Woodstock's one boat. Nothing here is
labelled in a column: the picture leads, and the words are centred under it.
- **The boat**, its [portrait](miniatures.md#live-boats-in-2d) 150 wide,
  centred. The row's small picture and its capacity line go while it shows.
- **The water**: a still wave from edge to edge, 20 tall with a crest every 36,
  in `blue` (Woodstock: `sea`) at 16 %, drawn in front of the hull.
- **Figures**: people, bikes and knots, the number 20 bold `ink`, its unit 15
  `ink2`, with a 1 pt line (`ink2` at 35 %) between them. When they don't fit
  on one line, each has its own and the lines go.
- **Class and year** in 15 `ink`, then **the name's meaning** in 15 `ink2`.
- What isn't known is left out. A boat with nothing known keeps its small row.
- **Accessibility:** the picture and the water are decorative. Each figure is
  read as one phrase, `400 people`.

## Notices (after a cancellation and similar)
A 15 pt `ink` sentence with a leading ⓘ in `blue`, then up to two one-tap
actions in `blue` (`Use the 6:05 PM ferry`). Placed under the answer
panel. Dismiss ✕ in `ink2`, a full target on every platform: 44 pt on
Apple (it takes 32 pt in the layout and reaches 6 pt past it), 48 dp on
Android, 44 px on the web.

**Advisory banner** (the same component; rules in
[domain/advisories.md](../domain/advisories.md#presentation)). One per
view, placed **above** the answer panel (and above the list in the
timetable view), not under it, between the route and the panel. Top to
bottom: the glyph and the header sentence verbatim, then `Details` and
`N other notices` in `blue`, then a quiet attribution line in `ink2` 13 pt
(`WhenBoat advisory · updated 9:12 AM`, or `{operator} alert`), with ✕
(`Dismiss`) at the trailing edge. Glyph: ⓘ, or for `NO_SERVICE` the
`noService` circle with a slash (SF Symbol `nosign`, Material `block`),
the same size and `blue` as ⓘ and labelled `No service`, so no-service
differs by shape, not color. Assistive tech hears the glyph label and the
attribution as the header's description. No red, no surface, no badges.

As built (screenshots in
`docs/screenshots/{ios,ipad,android,web}/advisory-*`):

| Platform | Where | No-service glyph |
|---|---|---|
| iPhone, iPad, Mac window | Above the answer panel; on iPad above the answer column only, not across the timetable column. Above the list in the timetable sheet. Not in the Mac menu-bar popover. | SF Symbol `nosign` (ⓘ is `info.circle`), labelled `No service` |
| Android | Above the answer panel on the main screen, and above the list on the timetable screen | `WhenBoatIcons.NoService`: the ⓘ's ring with a diagonal, drawn as a line icon at the same size and stroke, labelled `No service` (Material `block` is the reference shape) |
| Web board | Above the answer panel; below 720 px a copy above the timetable list | An inline SVG of the ⓘ's ring with a slash (`noServiceIcon`), labelled `No service` |

None shows on widgets, the Lock Screen, Live Activities or the live
countdown, complications, the watch app, the Mac menu bar, the Android tile
or in notifications.

## Empty and error states
- **First launch with nothing cached:** this shouldn't happen, because the
  app bundles a timetable snapshot. If it ever does, the panel holds
  `Getting the timetable…` with no wave, then the honest error sentence and
  a `Try again` link.
- **Expired or unverified:** the engine's 40 pt headline in the panel, with
  its detail.

## Settings
Platform-native grouped forms (SwiftUI `Form` / Material 3 lists / web
`<dialog>`), with `blue` as the tint and no custom chrome. These are WhenBoat's
sections, in order. Woodstock's are in
[woodstock.md](woodstock.md#settings).

| Section | What it holds | Where |
|---|---|---|
| `Your timing` | The time to the terminal, location, the trips it remembers ([commute-model.md](../domain/commute-model.md#settings)) | All |
| `Leave alerts` | The sound, the alerts that are set, and what keeps one from sounding: `Notifications are off for WhenBoat, so your leave alerts can't sound.` with `Turn on notifications` on Apple, the notification, sound, battery and exact-alarm rows on Android | Apple, Android. On the web an alert is set from the board |
| `Route alerts` | The switch and the routes ([route-alerts.md](../domain/route-alerts.md)) | iPhone, iPad, the App Store Mac app, Android phones |
| Siri | The tip and the Shortcuts link | iPhone, iPad |
| `Display` | Clock, `Light on the 3D map`, `Wave motion`. Android and the web also have Language, Android the add-widget row, the web Theme and `Real weather on the 3D map` | All |
| `Language` | The system's page for the app's language | Apple |
| `Menu bar` | `Show in Dock`, `Show in menu bar` | Mac |
| `Privacy` | `What stays on this device` (Apple) and the privacy policy. The web keeps the policy link in About, and shows this section only in a build with [route counts](../privacy/telemetry.md) | Apple, Android |
| `Help improve WhenBoat` | What the rider shares ([sharing.md](../flows/sharing.md)) | Apple, Android |
| Who makes WhenBoat | The photo, the words and the links | All |
| `About` | The version, `What it can do`, the timetable, the attribution and the links ([in order](#about)) | All |
| Reset | `Reset WhenBoat` | All |

- `What stays on this device` names every kind of data that
  [inventory.md](../privacy/inventory.md) says the app stores or sends. A change
  to one changes the other.

### About

The apps show the same items in the same order, in WhenBoat and Woodstock:

1. The app's name and version.
2. `What it can do`: [the clips](../flows/welcome.md) of the first launch. Not in
   Woodstock, which has none.
3. How far ahead the timetable goes. With several operators, one line each in the
   engine's words (`Golden Gate Ferry through Sun Jan 10`, `operators/cases.json`
   `operatorRanges`). With one, the timetable's name, then `Verified through Sun
   Feb 28`. Woodstock gives only the shuttle operator's date, with no name line.
   Demo data says it is synthetic.
4. `Timetable version`.
5. `9 days saved offline (Sun Dec 6 – Mon Dec 14)`: the days on this device,
   which work with no connection. There are usually fewer than the timetable
   covers.
6. `Update now`, with a second line: `Updating…`, then `Updated Today, 4:52 PM`
   or `Couldn't update. The saved timetable still works.` A demo timetable has no
   such row.
7. The operators' attribution, then the independence line.
8. Terms.
9. Licenses.
10. Support.

- **With no timetable,** `No timetable downloaded yet.` stands in for items 3 to
  5, and `Update now` stays. With no known range there is no date line, and with
  no day on the device no days-saved line.
- **Each platform's own:** Android opens the licenses in the app
  (`Open-source licenses`) and Apple opens the web page (`Licenses & data
  sources`). Android's debug builds have a Debug section. The Mac download has
  `Check for Updates...` in its menus.
- **The web's** About has the version, the credits, the timetable's last date and
  version, and the privacy, licenses, support and app links. It says nothing of
  days saved.

Destructive actions (`Reset WhenBoat`, `Reset Woodstock`, `Forget my
trips`) are in the tint (`blue`), never the system red: red on a light row
fails contrast (3.57:1, build 4 accessibility audit A11Y-IOS-04), and the
design has no red (studies/v2/spec.md). The confirmation dialog is the
guard. Don't put `role: .destructive` (or Material's error color) back.

## Links inside text
A link inside a line of text (the footnote's `© OpenStreetMap
contributors`) stays inline, in the footnote's size. On Apple its tap area
reaches 14 pt above and below its words (`DotSeparatedText.linkReach`), so
a finger has 44 pt without moving a line. With a link the footnote's
element is at least 44 pt tall for VoiceOver and Voice Control, which offer
the link as an action; the room that adds sits under the words, and the
link's tap area reaches into it.
Android and the web keep the link's own text bounds (WCAG 2.5.8's inline
exception); Android offers it to TalkBack as an action, and on the web it
is an ordinary link.

<!-- files -->

## Code that follows this page

- **Apple:** [AuthorSection.swift](../../apple/WhenBoat/Views/AuthorSection.swift), [BoatOnWater.swift](../../apple/WhenBoat/Views/BoatOnWater.swift), [BusyPeople.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/BusyPeople.swift), [ClockRows.swift](../../apple/WhenBoat/Views/ClockRows.swift), [ClockScreen.swift](../../apple/WhenBoat/Views/ClockScreen.swift), [Components.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/Components.swift), [DotSeparatedText.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/DotSeparatedText.swift), [LeaveAlertsSection.swift](../../apple/WhenBoat/Views/LeaveAlertsSection.swift), [PanelDetails.swift](../../apple/WhenBoat/Views/PanelDetails.swift), [ParkingFill.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/ParkingFill.swift), [RouteViews.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/RouteViews.swift), [Rows.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/Rows.swift), [SailingTable.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/SailingTable.swift), [SettingsView.swift](../../apple/WhenBoat/Views/SettingsView.swift), [SyncStatus.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/SyncStatus.swift), [TimetableVersionRows.swift](../../apple/WhenBoat/Views/TimetableVersionRows.swift)
- **Android:** [BoatOnWater.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/BoatOnWater.kt), [BusyPeople.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/BusyPeople.kt), [Components.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Components.kt), [JourneyRail.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/JourneyRail.kt), [Layout.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Layout.kt), [MainModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/MainModel.kt), [MakerCard.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/MakerCard.kt), [OpeningRow.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/OpeningRow.kt), [ParkingFill.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/ParkingFill.kt), [ReminderSheet.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/ReminderSheet.kt), [RowParts.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/RowParts.kt), [SailingTable.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/SailingTable.kt), [SettingsScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/SettingsScreen.kt), [StopName.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/StopName.kt), [Table.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Table.kt), [TimetableModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TimetableModel.kt), [TimetableScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TimetableScreen.kt)
- **Web:** [Board.astro](../../web/src/components/Board.astro), [ReminderSheet.astro](../../web/src/components/ReminderSheet.astro), [SettingsDialog.astro](../../web/src/components/SettingsDialog.astro), [author.ts](../../web/src/lib/author.ts), [model.ts](../../web/src/lib/client/model.ts), [rows-ui.ts](../../web/src/lib/client/rows-ui.ts), [theme.ts](../../web/src/lib/client/theme.ts)

<!-- /files -->
