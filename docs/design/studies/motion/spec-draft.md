# Motion and boat progress: spec draft

> **DRAFT, revision 2, 2026-12-06. Not approved.** The engine half of
> [§10](#10-engine-outputs-and-fixtures) is built on `main` (shipped from TestFlight build 2)
> (TypeScript `track.ts`, Swift `Track.swift`, Kotlin `Track.kt`), pinned
> by `service/fixtures/track/cases.json`; see
> [§10.8](#108-engine-as-built). **Apple (iPhone, iPad, Mac) and Android draw
the track, in WhenBoat and Woodstock, and so does the web board
(whenboat.app, [platforms/web.md](../../../platforms/web.md), "The track");
whenboat.com's hero clock doesn't yet.** It is the spec the motion studies illustrate, revised after
> the taste, honesty and accessibility reviews of the first three studies
> ([§16](#16-studies-compared)). Open decisions are listed under
> [Owner questions](#14-owner-questions). If it's approved, it reverses some
> v3 rules (see [§1](#1-ground-rules)), and the pages listed in
> [§13](#13-docs-to-update-if-approved) change with it.
> **Added 2026-12-06:** [§17](#17-playful-touches-owner-request-2026-12-06),
> playful touches (tap the boat or buoy, a splash, a departed boat that
> lingers). Built on Apple and Android in both apps (the engine half,
> `track.departing`, in all three engines); the web board draws the
> lingering boat only (no tap, no splash).
> Nobody has heard the splash or felt the haptic on a device yet.

The owner, verbatim:

1. "ok I want little fun animations in the app. Especially iOS/Mac. This
   should be fun. Animations in and out or when loading in or when the
   boats leave, etc. I also want to estimate how close the boat is with
   little markers. Like this almost should be a progress bar with how far
   away the boat is and little dock icon on there and the boat should
   gradually get closer. Boats usually start boarding ten minutes before
   departure (not always) but typically always leave on time. Something to
   show me if I won't make it for the next boat but I can make the one
   after it in a fun way"
2. "Yeah show a little status to it with the boat while it's likely
   boarding"
3. "some very slow waves moving with the boat bobbing up and down maybe,
   but slowly. just let the users subtly know that this live"

Woodstock guidance added the same day ([woodstock.md](../../woodstock.md),
"How riders use it"): the track should make "boats keep coming" visible,
there is no "usual" boat, and missing a boat is low-stakes.

## In one paragraph

The panel's wave becomes a **track**. Time runs left to right, the boat
moves toward a small **pier** near the trailing edge, and its place is the
timetable counting down, one step a minute, on the same frame as the
number. A small **buoy** marks your leave-by: when the boat's bow reaches
it, the number says `Leave now`. The boat reaches the pier when boarding
usually starts (10 minutes before departure, owner-stated, UNVERIFIED),
waits there while a small `⚠ Likely boarding` caption (a warning glyph,
then the words; owner, 2026-12-07) sits at the berth,
and at departure pulls away and fades out before it would pass behind the
pier (the glyphs and these poses are the **owner's decision of
2026-12-06**, [§3](#3-markers)). A boat you're past your leave time for turns
into an outline and carries on to the pier. The boat you can still catch
fades in where the timetable puts it. While the answer is current, the wave
drifts very slowly toward the pier and the boat bobs a little, so the
screen looks awake. When it isn't current, everything goes still, and the
words say why.

## What changed in revision 2

- The wave drifts **toward the pier**, not toward the stern
  ([§7](#7-ambient-motion-the-clock-is-running)).
- Boats still in port are the **rows' in-port set**, not rule 2's single
  sailing. A boat leaves the track only by departing or by leaving the
  board. The role `missed` is now `pastLeave`, with `noted` and `reach`
  ([§2.3](#23-which-boats-are-on-the-track)).
- **One solid boat**: the one the number is for. A `pastLeave` boat is an
  `ink2` outline, never a faded fill or faded yellow. In Woodstock each
  mark is a sailing, and the next sailing is a small outline of the boat,
  never a second solid one ([§2.4](#24-how-boats-are-drawn)).
- The buoy is the salient marker (`ink`, a lamp buoy 11 pt wide). The pier
  is quiet (`ink2`) and drawn over the boats. No glyph from the route line appears on the track
  ([§3](#3-markers)).
- The visible label is `Likely boarding` after a small warning glyph
  (owner, 2026-12-07; revision 2 named the sailing, `5:20 likely
  boarding`), and sits at the berth. Its lane is **always reserved**, sized for the text size
  ([§4](#4-the-boarding-status)).
- `answer.spoken` is **unchanged**. The boarding sentence is a separate
  pinned field read only by views that draw the track; Siri and the Mac
  menu-bar label don't say it. The web gets it as hidden text
  ([§4.6](#46-voiceover-talkback-and-the-web)).
- 77075 has **no boarding phase** until the owner answers. Woodstock's
  rule-2 note loses "usual" in the engine first. Realtime cases wait for
  the owner ([§4.1](#41-when)).
- No boat for another day under `No more boats today` / `No boats today`.
  `Timetable coverage unknown` rests ([§5](#5-every-state)).
- No x travel except minute steps and departures: new boats, the cold
  launch and the foreground catch-up **fade in place**
  ([§6](#6-the-switch-past-one-boat-onto-the-next), [§8](#8-entrances-and-exits)).
- The ambient runs only while the shown answer is still valid. A **Wave
  motion** switch is required on the web and in the apps
  ([§7](#7-ambient-motion-the-clock-is-running)).
- New exclusions: glows, nods, settle dips, water lifts, wakes, route-line
  glyphs, progress semantics ([§12](#12-not-doing)).

## 1. Ground rules

- **Honesty.** There is no live boat position: no AVL, and 511 realtime is
  off. Each boat on the track is **a sailing in the timetable, not a
  vessel**. No visible or spoken word may suggest tracking: never `live`,
  `arriving`, `approaching`, `on its way`, `at the dock` or `location`. The
  one sentence that mentions tracking denies it (`Its place isn't tracked`,
  [§4.6](#46-voiceover-talkback-and-the-web)). Phase and role names
  (`approaching`, `boarding`, `atDock`, `departed`, `pastLeave`) are code
  identifiers and are never shown.
- **x moves only with the timetable.** A boat's horizontal place changes
  only in whole-minute steps that land on the same frame as the number, or
  at its departure. Entrances fade in place. Nothing crosses the track
  faster than the timetable does.
- **Ambient motion means "the clock is running".** It never means "the
  boat's position is live". It runs at one constant speed everywhere, never
  changes with how close a boat is, and runs only while the shown answer
  is valid. It is decorative: it carries nothing a still screen lacks, and
  stillness is never the only sign that something is off.
- **Calm v3.** "Fun" here means gentle, purposeful motion. No bouncing UI,
  confetti, sounds, wakes, glows or particles. One accent (`blue`; `sea` in
  Woodstock), and no track marker uses it. The boat stays `ink` with its
  `blue` speed dash in WhenBoat, and yellow (`boat`) only in Woodstock,
  where yellow is on exactly one boat. No bird imagery in Woodstock, ever.
- **Accessibility.** Every motion has a Reduce Motion equivalent: static
  positions and immediate changes (200 ms cross-fades at most). Nothing is
  carried by motion, color or opacity alone; shapes and the engine's words
  carry it.
- **Strings come from the engine.** This draft adds two answer strings, the
  visible `Likely boarding` (after a warning glyph the engine names) and
  the spoken `The 5:20 PM ferry is likely boarding`, plus the Wave motion setting's label and footer, all
  pinned in `service/fixtures/` ([§10](#10-engine-outputs-and-fixtures)).
- **Owner knowledge is a named constant, never a promise.** "Boarding
  starts about 10 minutes before departure" is `BOARDING_LEAD_MINUTES =
  10`, UNVERIFIED and owner-stated, and every word built on it is hedged
  (`likely`).
- **No per-second countdown.** Nothing ticks every second.
- **Injected clock.** Every position, phase and validity check comes from
  the engine or the clock provider. The ambient wave and bob run on the
  platform's animation clock (frame timestamps), which never feeds a
  decision. Screenshot tests freeze the ambient phase at 0.

**What this reverses (if approved).** For the answer panel's foot on the
app screens and the web board only:

- README: "Nothing moves except a single 200 ms cross-fade … The boat never
  bobs."
- [tokens.md](../../tokens.md#the-wave-and-the-boat): the wave and boat are
  "static", and the wave's "bottom is the panel's bottom" (the reserved
  label lane now sits under the wave, [§4.4](#44-where-it-sits)).
- [motion-accessibility.md](../../motion-accessibility.md): "a bobbing boat,
  a moving wave" under **Never**.

The other **Never** items stay: no splash screen, no per-second countdown,
no animated loading skeletons. The boat on the wave is still the one
playful element; the buoy and pier are quiet markers.

## 2. The track

```
  parked          buoy (your leave-by)       berth      pier
    │              ▐boat▌ ♙                  ▐boat▌   ▖╤══╤══╤═ → shore (a departing boat fades out here)
 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
                               ⚠ Likely boarding           (reserved lane)
 W min or more           leave-by            dep − B                departure
 before the pier
```

### 2.1 Geometry

All in points (dp on Android, CSS px on the web), inside the wave foot. The
wave path, its 390 × 34 box, the 2 pt stroke and the boat's 40 × 20 size
are unchanged from [tokens.md](../../tokens.md#the-wave-and-the-boat).

| Name | Where | Why |
|---|---|---|
| `xDock` | The resting boat's center: trailing edge 52 pt from the panel's trailing edge, so **center = width − 72, on every platform**. Android's crest-following `boatEnd(width)` stays for the static v3 foot only; on the track the boat rides the wave wherever it is, so crest alignment isn't needed. | A docked boat looks like v3 today, and the three platforms draw the same picture at the same width. |
| `xStart` | 42 pt: the boat's leading edge on the panel's 22 pt text inset | The parked boat lines up with the text. |
| Track length | `xDock − xStart` | |
| Bow | `xDock + 19` when docked (the mark's bow is at 97 of its 100-unit grid) | Places the pier. |
| Off-stage right | center at width + 24 | Where a departing boat heads. It is gone 12 pt past the berth ([§3.1](#31-poses-owner-decision-2026-12-06)). |
| Foot height | `28 + lines × label line height + 5`: 48 pt at the default size (14 pt more than v3's 34) | The reserved label lane ([§4.4](#44-where-it-sits)). |

The track needs at least 240 pt of panel width. Below that (widgets, the
watch) the foot stays the v3 static wave and boat.

Track length and one minute's step at `W = 60`:

| Panel | Width | `xDock` | Length | Per minute |
|---|---|---|---|---|
| 320 pt phone | 288 | 216 | 174 | 2.9 pt |
| Mac popover (340) | 308 | 236 | 194 | 3.2 pt |
| 390 pt phone | 358 | 286 | 244 | 4.1 pt |
| 430 pt phone | 398 | 326 | 284 | 4.7 pt |
| iPad, wide web (column 480) | 448 | 376 | 334 | 5.6 pt |

### 2.2 From time to position

Per sailing `s` on the track (engine rules, pinned in
[§10](#10-engine-outputs-and-fixtures)):

```
T             = plan.accessMinutes + plan.marginMinutes       typed; never the location basis
W             = max(60, ceil10(T + 20))                       windowMinutes
B             = boardingLeadMinutes(s.routeId)                10; null for 77075 (question 3)
dockAt        = effectiveDep(s) − (B ?? 0) min                when the boat reaches the pier
boardingEnd   = effectiveDep(s)                               B ≠ null only; the label never outlasts it
departsAt     = retainUntil(s)                                when it sails off: the rows' rule
gridNow       = primary.leaveBy − 60 s × floor((primary.leaveBy − now) / 60 s)
                                                              the headline's minute grid; `now` with no primary
minutesToDock = min(W, max(0, floor((dockAt − gridNow) / 60 s)))
progress      = 1 − minutesToDock / W                         0 = parked at xStart, 1 = at the pier
x             = xDock − (minutesToDock / W) × (xDock − xStart)
```

With timetable data only (v1), `effectiveDep`, `boardingEnd`, `departsAt`
and the scheduled departure are the same instant.

- **Linear, in whole-minute steps.** The boat only moves when
  `minutesToDock` drops, and each step glides over 1.2 s. A continuous
  creep (about 0.07 pt/s) would be invisible, would lose the link with the
  number, and would need fractional fixtures.
- **Steps are never out of sync with the number.** Every boat's minutes are
  counted on the headline's grid (`gridNow`), so all steps land on the frame
  where `Leave in 12 min` becomes `Leave in 11 min`, even when an estimate
  carries seconds. A step at its own second would look like a position
  update. Pinned through a single `track.nextChange` per minute.
- **Rounded toward the pier**, like `secondsLeft` rounds toward
  `Leave now` (`gridNow ≥ now`). A boat never looks farther away than it is.
  It can reach the pier up to a minute before its label appears; at the
  pier without a label means "not yet boarding".
- **The buoy property.** When `T ≥ B`, the primary boat is exactly N steps
  before its `Leave now` place whenever the headline says `Leave in N min`
  (N under the window), and it sits there, **its bow at the buoy, never on
  top of it**, for the whole `Leave now` minute, because `dockAt − leaveBy`
  is a whole number of minutes, `T − B`. So **every catchable boat is left
  of the buoy, and every `pastLeave` boat is past it**: it hops the buoy in
  its one step at the leave-by and is never drawn on it. The places are in
  [§3.1](#31-poses-owner-decision-2026-12-06).
- **Why W grows for long trips.** With `W = 60` and a 70 min drive, the
  buoy would sit at the very start and the boat wouldn't move until after
  you should have left. `ceil10(T + 20)` keeps at least 20 track-minutes
  before the buoy: T = 20 → 60, T = 45 → 70, T = 70 → 90. W uses the typed
  T, so a location estimate never rescales the track; it only moves the
  buoy. **When the location basis puts the buoy at W or beyond**
  (`T_eff − B ≥ W`, for example typed 20 with a 75-minute drive band),
  `leaveMarkMinutes` is null and no buoy is drawn, so a parked boat never
  sits on a buoy under `Leave in 15 min`.
- **The buoy with a boarding line** (2026-12-07; the driver defaults,
  [travel-time.md](../../../domain/travel-time.md#driver-defaults-owner-decision-2026-12-07-provisional)).
  The buoy is the primary's leave-by instant, and a leave-by carries its
  own sailing's line allowance, so nothing here needs a second rule:
  - **The buoy moves earlier by the primary's line minutes**:
    `leaveMarkMinutes = T_eff + line − B`, still whole, still null at W or
    more. A 29-minute plan (16 + 8 line + 5) puts it at 19 where the same
    plan without the line puts it at 11. The buoy property holds: at
    `Leave now` the boat's bow is at the buoy.
  - **The line is never in `T`, so W doesn't change.** `T` is the typed
    `accessMinutes + marginMinutes`. The line differs boat by boat (the
    7:25 has it, the 10:00 doesn't), and a track that rescaled when the
    primary changed would move every boat with no time passing.
  - **Boats and the boarding label don't move.** `dockAt`, `boardingEnd`,
    `departsAt` and `minutesToDock` come from the departure alone. The
    line is time in the queue before boarding, not a change to when the
    boat is at the pier, so `likely boarding` still starts B minutes
    before departure.
  - **The buoy is the primary's own.** When the primary changes to a boat
    outside the line's hours, the buoy steps back to that boat's mark (19
    to 11 in `line-midday-boat-none`); a boat is `pastLeave` from its own
    leave-by, line included.
  - **A boat past its own leave time is never drawn short of the buoy.**
    That boat can still be more steps from the pier than the new primary's
    mark (in `line-midday-boat-none` the 8:15 is 14 out and the 10:00's
    buoy is at 11), which no board without a line could do. Drawn by the
    steps alone it would sit before the buoy, as if there were still time.
    The layout holds it at `passX` until its steps reach the mark and then
    it steps on to the pier ([§3.1](#31-poses-owner-decision-2026-12-06),
    pose 5; an implementation reading,
    [question 27](#14-owner-questions)).
  - Pinned by the thirteen `line-*` scenarios in `track/cases.json` (two
    of them, `line-window-typed-plan` and its sibling without the line, pin
    the window) and the two `track-line-past-leave-…` cases with their
    layouts.
- **Hours away.** While `minutesToDock` is capped at W the boat is
  **parked** at `xStart`, still bobbing, and starts moving W minutes before
  it reaches the pier. `Leave in 1 hr 15 min` and `Leave at 6:50` look
  parked. That's honest: not close yet. (A compressed outer zone is an
  alternative, [question 11](#14-owner-questions).)

### 2.3 Which boats are on the track

The engine lists the boats; roles come from the answer and the rows, so the
track never disagrees with the words.

| Role | Which sailings | When listed |
|---|---|---|
| `pastLeave` | **Every** usable sailing with `leaveBy < now < departsAt`: the same in-port set the rows show as `past leave time`, in departure order. `noted: true` on the one rule 2's note names (`answer.missed`); `reach` is its reach class (`tight`, `cannot` or null). | While in port, in every `countdown` state |
| `primary` | `answer.primary` | In `leave` and `leaveNow` only, where it always departs today |
| `next` | `answer.next` | In `leave` and `leaveNow`, only while its `minutesToDock < W` (never parked) |

- **Exits (pinned).** A boat leaves the track only by **departing**
  (`now ≥ departsAt`: it sails off) or by **leaving the board** (cancelled,
  skips the stop, a route or direction change: it fades). A role change
  (`primary` → `pastLeave`, the note moving on to a later sailing, `next`
  → `primary`) never removes a boat. So when rule 2 starts naming the
  17:35, the 17:20 stays at the pier under its label until it departs.
- **Only today's water.** No boat is listed for another service day. Under
  `No more boats today` and `No boats today` the track shows the pier and
  the wave, plus any boat still in port.
- Each boat's view identity is its **sailing id**, so a `primary` that
  becomes `pastLeave` is the same boat changing its look, never a new one.

### 2.4 How boats are drawn

Drawing is layout, except the glyph-drop table, which is pinned so all
three platforms draw the same boats.

| Role | WhenBoat | Woodstock |
|---|---|---|
| `primary` | The mark, solid: `ink` with its `blue` dash | The mark, solid yellow (`boat`, ink outline in light). **The only yellow on the track.** |
| `pastLeave` | The mark as an **outline**: `panel` fill, 1.5 pt `ink2` stroke, **no speed dash** (the dash belongs to the one solid boat; `motion.OUTLINE_SPEED_DASH` is false, on both platforms). A confident `cannot` uses a dashed stroke ([question 14](#14-owner-questions)). | The same `ink2` outline, never faded yellow; or not drawn ([question 7](#14-owner-questions)) |
| `next` | Not drawn ([question 17](#14-owner-questions)) | A **later-sailing mark: a complete small boat in outline** (owner feedback 2026-12-06, on a screenshot of the hull-only mark this replaced: "half drawn boat there"). The same silhouette as the mark (hull, cabin and funnel; the windows are left out, since at this size they close up under the stroke), at 70 % (28 × 14 pt), scaled about the waterline so it sits on the water like the other boats, a 1.25 pt `ink2` outline, no fill, so it reads as "the next one coming". It must never look partial or broken. Or not drawn ([question 7](#14-owner-questions)) |

- **Each glyph is a sailing.** On the shuttle's one vessel, two glyphs are
  two sailings of the same boat, never two boats.
- The outline is told apart by **shape**, so it also works with
  Differentiate Without Color. Measured against the panel: 5.1:1 (light)
  and 6.6:1 (dark) in WhenBoat, 6.1:1 and 6.6:1 in Woodstock, and 9.0:1 and
  11.9:1 with Increase Contrast. Nothing on the track is drawn at reduced
  opacity.
- **Overlap.** Priority is `primary`, then a `boarding` boat, then the
  `noted` boat, then other `pastLeave` boats (latest first), then `next`. A
  lower-priority glyph whose center would be within 44 pt of a
  higher-priority one isn't drawn. **The label never depends on this**: it
  sits at the berth and names its sailing, so a dropped boat never takes
  its label. Pinned in `track/cases.json` `layout` at panel widths 288,
  308, 358, 398 and 448.

## 3. Markers

Two glyphs are added, both hidden from assistive tech. Neither uses the
accent.

| Marker | Glyph | Where | Shown |
|---|---|---|---|
| **Your leave-by: the buoy** | **Owner decision 2026-12-06: Buoy 1, "Lamp buoy"** (the 8 pt ring of revision 2 was rejected). **The salient marker**, because the leave-by is what the rider acts on: a round-bottomed float, a leaning cone with one band, and a solid lamp ball, solid `ink`, 11 pt wide, 15.8 pt above the wave line and 2.4 pt below it, leaning 6° clockwise, over a 1 pt `panel` halo. Paths in [§3.2](#32-glyph-paths-owner-decision-2026-12-06). It rides the wave (its waterline follows the wave at its x, snapped to whole device pixels so it doesn't shimmer) and doesn't bob. It looks the same at `Leave now`: the headline carries that, and the boat stops with its bow at it. | `buoyX` ([§3.1](#31-poses-owner-decision-2026-12-06)) | `leave` and `leaveNow`, when `leaveMarkMinutes` isn't null. Hidden when the leave mark would sit within 24 pt of `xDock` (T ≤ B, or nearly), where the pier is the mark. |
| **The pier** | **Owner decision 2026-12-06: Dock 1, "Plank pier to shore"** (the two-piling pier of revision 2 was rejected: "doesn't really look like a dock"). **Quiet**, `ink2`: a 3.25 pt deck at y 5 from `bow + 3` running off the panel's trailing edge to land, one low, fat bollard at the berth end, and three 2.5 pt pilings at `bow + 11`, `+ 26` and `+ 41` from the deck down to **1 pt under the wave** at their x (they follow the wave), each stroke over a `panel` halo 1.5 pt wider. Paths in [§3.2](#32-glyph-paths-owner-decision-2026-12-06). (y is in the wave box, 0 at its top; the wave spans y 14–22.) The deck never moves. It is drawn **over** the boats, and the wave is drawn again **on top** from the bow on, so the water runs over the pilings' feet. A departing boat never passes behind it: it fades out first. | Ahead of the docked boat's bow | In every `countdown` state; never in `rest` |
| Berth | No glyph. It is where the boat waits, at `xDock`, and where the label sits. | `xDock` | — |
| Departure | No glyph. The time is already in the detail line (`5:20 ferry`) and the label. | — | — |

### 3.1 Poses (owner decision 2026-12-06)

The owner picked these with the glyphs, from the comparison board
(`board.png`, rendered from the glyph study; the numbers are the board's).
The first and third are layout, pinned in `track/cases.json` `layout`
(`buoyX` and every boat's x at five widths); the second is motion.

1. **At `Leave now` the boat stops with its bow at the buoy**: its center
   23 pt before the buoy's x, never on top of it.
2. **A departing boat fades out over the first 12 pt past the berth**
   instead of passing behind the dock: opacity = 1 − (distance past the
   berth / 12 pt), gone after 12 pt.
3. **The buoy is never nearer than 34 pt to the docked boat's center**
   (it matters at 320 pt, where ten minutes of track is 29 pt).
4. **Boat and buoy sit side by side, never one on the other** (2026-12-06,
   beta 2: the board's rule applied to every minute, after the outline of a
   boat past your leave time was seen covering the buoy's lamp). Once the
   leave-by passes, the boat hops the buoy in its one step and its center
   is never nearer than 27 pt past the buoy's x (`TRACK_PASS_GAP`: its stern
   clear of the lamp). No boat's center is ever between `leaveX` and
   `passX`.
5. **A boat past its own leave time is never short of the buoy**
   (2026-12-07, with the boarding line; an implementation reading, not the
   owner's words: [question 27](#14-owner-questions)). The buoy is the
   primary's, and a boat with a line can be past its own leave-by while it
   is still more steps out than a line-less primary's mark. Such a
   `pastLeave` boat waits at `passX` until its steps reach the mark, then
   steps on as pose 4 says. It never moves back, and it is never drawn
   where a boat you can still catch would be.

How the three layout rules place everything (`lin(m) = xDock − (m / W) ×
(xDock − xStart)`, `M = leaveMarkMinutes`):

```
buoy drawn   = M ≠ null and xDock − lin(M) ≥ 24 pt        unchanged from revision 2
buoyX        = max(xStart + 23, min(lin(M), xDock − 34))
leaveX       = buoyX − 23                                   the boat's center at Leave now
passX        = buoyX + 27                                   the nearest a boat past the mark comes
x(m), m ≥ M  = xStart + ((W − m) / (W − M)) × (leaveX − xStart)
x(m), m < M  = xDock − (m / M) × (xDock − passX)
pastLeave, m ≥ M : passX                                    pose 5: never short of the buoy
no buoy      : x(m) = lin(m)
```

So a boat still takes **one step a minute**: even steps from the start to
its `Leave now` place, one step over the buoy (50 pt and a little more: it
glides across in front of the buoy during the switch's cross-fade and never
rests on it), then even steps from there to the pier (on a 358 pt panel
with `T = 20`: 3.6 pt, the hop, then 1.4 pt). Where the buoy is held 34 pt
from the docked boat (panels of 288 and 308) a boat past your leave time
has only 7 pt left to cover, so it waits just short of the berth; a boat at
the pier outranks it there (the 44 pt rule) and it isn't drawn. The lower clamp only
matters when a location basis puts the mark in the window's last minutes;
the boat then waits at `xStart` with its bow at the buoy. **How the board's
three poses become one rule for every minute is an implementation reading,
not the owner's words**; the board shows only far, `Leave now`, docked and
departing ([question 25](#14-owner-questions)).

Known wart: under `No more boats today` there is no leave mark, so a boat
still in port is placed by `lin(m)`; at the instant the last leave-by
passes, its one step is larger than usual (about 20 pt at 358) while the
buoy fades.

### 3.2 Glyph paths (owner decision 2026-12-06)

Original drawings from the glyph study, ported exactly (SwiftUI `Path`,
Compose `Path`). Colors: dock `ink2`, buoy `ink`, halos and cut-outs
`panel`; nothing else. **Draw order, back to front (the glyph board's rule,
one rule on both platforms): the wave up to the bow, the buoy, the boats,
the dock, then the wave again from the bow on.** Among the boats, back to
front: Woodstock's later-sailing marks, boats past your leave time (and any
boat that is leaving), then the solid boat. The order only shows while a
boat glides over the buoy in its one step at the leave-by: the outline's
fill is the mark's whole silhouette (its windows are stroked, not cut
through), so the buoy never shows through a window. At rest no boat
overlaps the buoy (poses 1 and 4). Pinned in `track/cases.json`
`motion.drawOrder` and `boatOrder`, which both apps' view tests read.
(Review 2026-12-06: the builds had drifted, and for a while both drew the
buoy in front. Beta 2: the outline hops past the buoy, one of the options of
[question 25 and 26](#14-owner-questions); the owner hasn't seen it yet.)

**Dock 1, plank pier to shore.** x = 0 at the docked boat's bow, y in the
wave box. No fill; each stroke is first drawn in `panel` at its width
+ 1.5.

| Part | Path | Width | Cap |
|---|---|---|---|
| Deck | `M3 5H62` (clipped by the panel's trailing edge) | 3.25 | round |
| Bollard | `M8 2.2V3` | 3.5 | round |
| Pilings | `M11 5V{wave+1}`, `M26 5V{wave+1}`, `M41 5V{wave+1}` | 2.5 | butt |

**Buoy 1, lamp buoy.** (0, 0) is the wave line at the buoy's x, y grows
down. Three solid shapes, each first stroked in `panel` at 2 pt with round
joins, then the whole glyph rotated 6° clockwise about (0, 0). The band is
a real 1.8 pt gap between shapes, not a painted stripe.

```
float + lower tower  M-5.5 -3.6H-3.6L-2.6 -7.4H2.6L3.6 -3.6H5.5V-1.6Q5.5 2.4 1.5 2.4H-1.5Q-5.5 2.4 -5.5 -1.6Z
upper tower          M-2.13 -9.2L-1.4 -12H1.4L2.13 -9.2Z
lamp ball            circle, center (0, −13.8), radius 2
```

**No route-line glyph on the track.** No dotted connector, no second line
under the wave, no filled dot, nothing in `blue` or `sea`. The buoy is a
leave-by marker, not a stop, and isn't described as echoing the route's
FROM dot.

Rejected as busy or misleading: minute or 10-minute ticks, a leave-by time
label under the buoy (it would repeat the detail line), a color change or a
filled buoy at `Leave now`, a flag or person icon, a hairline tick for the
leave-by (too faint, shimmers as it rides), and a glow or halo at the berth
(a halo around a vehicle is how maps show a live location).

## 4. The boarding status

### 4.1 When

```
phase(s, now) = approaching  if now < dockAt
                boarding     if dockAt ≤ now < boardingEnd, B ≠ null, and no fresh later estimate
                atDock       if dockAt ≤ now < departsAt otherwise        (realtime only in practice)
                departed     if now ≥ departsAt
                null         for a sailing that isn't usable (cancelled, skips the stop, no boarding)
```

- Both edges are exact instants. At exactly `dep − 10 min` it's boarding;
  at exactly the departure it's departed. Pinned.
- **`BOARDING_LEAD_MINUTES`**, per route, in the engine:

  | Route | B | Basis |
  |---|---|---|
  | every route by default (SF Bay Ferry) | 10 | OWNER-STATED 2026-12-06, "not always". UNVERIFIED. |
  | `77075` Oakland Alameda Water Shuttle | **null** (no boarding phase) | Pending [question 3](#14-owner-questions). The boat reaches the pier at departure and sails straight on; no label, no sentence. |

  If the owner adopts 4 minutes for 77075, mark it **DERIVED, UNVERIFIED**
  (next to OWNER-STATED for the default) and record the evidence in the
  fixtures README: in the bundled timetable the one boat is scheduled to
  reach a dock 4 minutes before its next departure from it on 40 of 48
  departures (Tue Dec 8, 2026) and 57 of 67 (Sat Dec 12), from a scripted
  check of `sfbay-snapshot`. Arrival isn't boarding: riders get off first.
- **Realtime (latent: off in v1).** Pending
  [question 10](#14-owner-questions), and kept out of the fixtures until
  it's answered. Draft default: a fresh **earlier** estimate (17:17 for a
  17:20) moves `dockAt` to 17:07 and ends the label at 17:17, as reminder
  reconcile rule 1 treats the boat as gone at its effective departure; the
  boat stays at the pier without a label (`atDock`) until `retainUntil`,
  when the rows drop it too. A fresh **later** estimate (17:28) shows no
  label (the boat may not be there yet); the boat waits at the pier
  (`atDock`) until 17:28. Delays never add time to anyone's leave-by.

### 4.2 Which boat gets it

At most one label. It goes to the first boat in this order whose phase is
`boarding`: `primary`, the `noted` boat, other `pastLeave` boats, `next`.

- With the canonical walk (15 + 5) the leave-by comes 10 minutes before
  boarding, so the boarding boat is usually one you're past your leave time
  for. The label then tells a rider who's already walking that the boat is
  probably boarding. Whether to show it then is
  [question 5](#14-owner-questions). The primary boards only when `T < B`
  (a short walk, for example 3 + 2), or at the single instant `T = B`,
  `now = leaveBy`.
- **No label under `No more boats today` or `No boats today` without a
  reach class.** The boat still in port stays on the track at the pier, but
  `boarding` is null and nothing is spoken, so the summary never says
  `Last boat today was 8:10 PM. The 8:10 PM ferry is likely boarding.`
  With a reach class (`Might make the 10:35 ferry…`) the label shows as
  usual. Pinned.

### 4.3 Strings (engine)

| Field | 12-hour | 24-hour |
|---|---|---|
| Glyph before the label, `track.boarding.glyph` | `warning` | `warning` |
| Visible label, `track.boarding.label` | `Likely boarding` | `Likely boarding` |
| Spoken sentence, `track.boarding.spoken` | `The 5:20 PM ferry is likely boarding` | `The 17:20 ferry is likely boarding` |
| Panel's spoken label, `track.panelSpoken` | `answer.spoken` with the sentence added after the notes and before the zone note | same |

- **No time in the visible label** (owner, 2026-12-07: "Why is the time
  there? How about a warning emoji instead of a time there?"). The label
  sits at the berth under the docked boat, which already says which
  sailing it is. `glyph: warning` asks each view to draw a small warning
  sign (a triangle with an exclamation mark) just before the words, in the
  label's own color (`ink2`) and size, never a color emoji: Apple's SF
  Symbol `exclamationmark.triangle`, Android's Material outlined warning
  icon, an inline SVG on the web. The glyph is decorative and hidden from
  screen readers.
- The spoken sentence still names the sailing, by its **scheduled**
  departure with its day period (`The 5:20 PM ferry`), so a screen-reader
  user learns which boat. No day label is needed: a boarding boat leaves
  within B minutes.
- `track.panelSpoken` example: `Leave in 35 minutes. Leave work by 5:45 PM
  for the 6:05 PM ferry. Next option: leave at 6:40 PM. Past your usual
  leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding.`
  It equals `answer.spoken` whenever `boarding` is null.
- **`answer.spoken`, `text.notes` and `nextTextChange` don't change.** The
  label isn't a note: it lives in the track.
- [Question 4](#14-owner-questions) is answered: bare `Likely boarding`
  with the warning glyph. Not `Boarding` or `Boarding now` (unhedged).
- Woodstock: no new expectation that contains "usual". Its rule-2 note
  changes in the engine first ([question 8](#14-owner-questions)).

### 4.4 Where it sits

**At the berth, under the wave**, trailing-aligned to the docked boat's bow
(`xDock + 19`), so it grows leftward and never reaches the pier or the
panel's rounded corner.

- Type: 12/15 Medium `ink2` (5.1:1 on the light panel), as the engine
  gives it: the engine's `boarding.glyph` (`warning`, a small outlined
  triangle with an exclamation mark, drawn in the label's own color and
  size, never a color emoji, hidden from screen readers) and then
  `Likely boarding`, with no time (owner, 2026-12-07). It scales with
  Caption 1, capped at AX2 (as the route label is), and wraps to two lines
  rather than truncate, the glyph staying with `Likely`.
- Its top is at y 28 in the foot: 6 pt below the lowest point the drifting
  wave reaches (22), and clear of the buoy at a trough.
- **The lane is always reserved**, in `countdown` and `rest` alike, so the
  panel, the rows and their tap targets never move when a label comes or
  goes. Its height follows the text size, never whether a label is
  showing: `28 + lines × line height + 5`, where `lines` is 2 when the
  label (the glyph, its gap and `Likely boarding`) can't fit between the
  text inset (22) and the bow at that width and size, and 1 otherwise.
  Apple and Android measure the words and add a glyph allowance in ems of
  the label's size: Apple 1.6 em (`TrackLane.glyphEms`, the SF Symbol and
  a space), Android 1.35 em (a 1.05 em icon and a 0.3 em gap). The web
  measures a hidden copy of the glyph (a 1.1 em SVG, 0.3 em gap) and the
  words together. Use `@ScaledMetric` on Apple, sp on Android and em on the
  web. Check it at AX2 on a 320 pt screen.
- The cost: the wave no longer meets the panel's bottom; there's one lane
  of panel under it ([question 12](#14-owner-questions)).
- It isn't placed above the wave beside the boat: a catchable boat coming
  in behind would run into it whenever boats are less than about 45
  minutes apart.

### 4.5 How it enters and leaves

| Moment | Motion | Reduce Motion |
|---|---|---|
| Boarding starts | The label fades in (300 ms, ease-out) with a 3 pt rise. The lane is already there. | Appears at once |
| Departure | The label fades (200 ms, ease-in) as the boat starts to sail off | Goes at once |
| Boat leaves the board (cancelled, route switch) | The label and the boat fade together (200 ms) | At once |

### 4.6 VoiceOver, TalkBack and the web

- **The whole foot** (wave, pier, buoy, boats, label) stays **hidden** from
  assistive tech, as the wave is today. It never carries progress
  semantics (no `role="progressbar"`, `<progress>`, `aria-valuenow`,
  `accessibilityValue` or `ProgressBarRangeInfo`), never has a focusable
  descendant, and the track is never its own element. A progress value
  would add a number that isn't the engine's, would read like live
  tracking, and would chatter every minute.
- **Apple and Android.** The answer panel stays one element. Its label
  becomes `track.panelSpoken`, so the boarding sentence is heard there,
  after the notes and before the zone note. Its trait stays "updates
  frequently". No announcement is posted when boarding starts or a boat
  moves, which avoids chatter while walking.
- **Other readers of `answer.spoken` don't change**, because it doesn't:
  the Siri "When to leave" dialog (`apple/WhenBoat/Intents/WhenToLeaveIntent.swift`)
  and the Mac menu-bar item's accessibility label
  (`apple/WhenBoat/Mac/MenuBar.swift`). Neither draws the track, and
  neither would refresh at boarding start or departure, so neither says
  `likely boarding`. Adding it to either needs a per-surface decision and
  fixture.
- **The web board** doesn't read `answer.spoken` today: its answer section
  is labelled by the headline, screen readers read the visible text, and
  the `#live` region announces `{headline}. {detail}`
  ([../../../platforms/web.md](../../../platforms/web.md)). So the board
  adds `track.boarding.spoken` as a **visually hidden item in `#notes`**,
  after the notes and before the zone note. It isn't put in `#live`, so
  nothing is announced. An axe or Playwright check confirms the boarding
  fixtures' accessible text contains the sentence.
- **Disclosure.** Nothing on the track speaks, so one plain sentence,
  identical everywhere, says what the boat is, in the Wave motion setting's
  footer and on the help page: `The boat moves with the timetable. Its
  place isn't tracked.` (The footer is built everywhere the track is. The
  help page, `web/src/pages/support.md`, doesn't carry the sentence yet:
  it is final public text, so the wording there is the owner's to
  approve.) The hedge in the boarding sentence (`likely`) is the
  only spoken claim about a boat.

## 5. Every state

`mode` is the engine's ([§10](#10-engine-outputs-and-fixtures)). "Ambient"
is [§7](#7-ambient-motion-the-clock-is-running).

| Engine state and situation | `mode` | Boats | Buoy | Pier | Label | Ambient |
|---|---|---|---|---|---|---|
| `leave`, far (`Leave in 1 hr 15 min`, `Leave at 6:50`) | countdown | `primary` parked at `xStart` | yes | yes | — | runs |
| `leave`, soon (`Leave in 12 min`) | countdown | `primary` 12 steps before the buoy (with `T ≥ B`) | yes | yes | only if the primary is boarding (`T < B`) | runs |
| `leaveNow` | countdown | `primary` with its bow at the buoy, its center 23 pt before it ([§3.1](#31-poses-owner-decision-2026-12-06)) | yes | yes | if boarding (`T ≤ B`) | runs |
| Boats past your leave time still in port (`Past your usual leave time…`, `Might make…`, `Can't walk…`) | countdown | `pastLeave` outlines past the buoy (never on it), carrying on to the pier; `primary` left of the buoy | yes | yes | the boarding one ([§4.2](#42-which-boat-gets-it)) | runs |
| A boat departs | (event) | it pulls away and fades out in its first 12 pt, before the pier ([§6](#6-the-switch-past-one-boat-onto-the-next)) | — | yes | leaves | runs |
| `noMoreToday` | countdown | none, except a boat still in port (`pastLeave`, at or near the pier) | no | yes | only with a reach class | runs |
| `noServiceToday` (`No boats today`; Woodstock's quiet Monday) | countdown | none | no | yes | — | runs |
| `leave` or `leaveNow` with `Timetable coverage unknown` | **rest** | none; the v3 resting boat (`ink`, at `xDock`), which means nothing | no | no | — | **still** |
| `expired` | rest | as above | no | no | — | **still** |
| `unverified` (even with a `Next: …` detail) | rest | as above | no | no | — | **still** |
| Getting the timetable…, an error, no data | — | no wave at all, as today ([components.md](../../components.md#empty-and-error-states)) | — | — | — | — |

- **Stillness is never the only "not current" signal.** In `rest` the
  headline (`Timetable expired`) or the note (`Timetable coverage unknown`)
  says it, and the pier and buoy are gone, so a boat at `xDock` reads as
  the brand mark on the wave, not a boat at a pier. Stillness also has
  harmless causes (Low Power Mode, Reduce Motion, Wave motion off, the
  panel off screen, heat), so it means nothing on its own.
- Demo data behaves the same; the `Demo` marker stays in the footnote.
- Increase Contrast changes only token values (and draws the wave at full
  opacity, [§7](#7-ambient-motion-the-clock-is-running)), never this table.

## 6. The switch: past one boat, onto the next

Canonical plan (walk 15 + margin 5), the 5:20 and the 6:05, 390 pt phone:

| Time | Words (engine, unchanged) | Track |
|---|---|---|
| 4:48 | `Leave in 12 min` | The 5:20 boat 12 steps (43 pt) before its `Leave now` place |
| 4:59:35 | `Leave now` | The 5:20 boat with its bow at the buoy |
| **5:00:00.001** | `Leave in 44 min` · `Past your usual leave time for the 5:20 ferry` | **The switch.** The panel text cross-fades (200 ms, as today). On the same frame the 5:20 boat **turns into an outline** (600 ms cross-fade) and hops past the buoy in its one step, and the 6:05 boat **fades in where the timetable puts it** (300 ms), 54 steps from the pier, near the left edge. |
| 5:10:00 | the same; the panel's spoken label adds `The 5:20 PM ferry is likely boarding` | The outlined 5:20 has reached the pier; `⚠ Likely boarding` fades in at the berth. Nothing below moves: the lane was already there. |
| **5:20:00** | the note goes (`departsAt`) | **The sail-off** (owner decision 2026-12-06). The label fades, and the outlined boat pulls away toward the pier on the 2.4 s accelerating curve, riding the wave, and **fades out over its first 12 pt past the berth** (about 0.7 s): it never passes behind the dock. The 6:05 carries on alone. |

- **The alternative** ([question 6](#14-owner-questions)): the 6:05 glides
  in from off-stage left (1.2 s, decelerating). It's livelier at the moment
  the owner asked to be "fun", but it moves the boat 54 track-minutes in
  about a second, the only x motion that would be neither a minute step
  nor a departure, and it reads as the boat travelling.
- **Woodstock:** one solid yellow boat, the one the number is for. At the
  switch the old `next` later-sailing mark cross-fades (300 ms) into the
  solid boat in place, and the old `primary` becomes an outline (or fades
  out, if Woodstock doesn't draw `pastLeave`). A new later-sailing mark
  fades in if it's within the window. No warning tone, no drama.
- **Reach classes** share the outline. A confident `Can't walk…` dashes it
  ([question 14](#14-owner-questions)); `Might make it` and no reach class
  differ only in words.
- **Cancelled while on the track:** the boat fades out (200 ms) in place
  and never sails off. The note `5:20 ferry cancelled` says why.
- **Reduce Motion:** the text switches at once (as today), the 5:20 is an
  outline at once, the 6:05 appears at its place, the label appears and
  goes at once, and at departure the 5:20 is simply gone.

## 7. Ambient motion: "the clock is running"

This is the owner's "very slow waves … the boat bobbing up and down … but
slowly". It means only that the screen is current and running.

| Part | Value |
|---|---|
| **Wave drift** | The path is periodic every 200 of its 390 units. It slides **toward the bow and the pier** (rightward; leftward in right-to-left layouts), like a swell rolling into the harbor, one wavelength every **60 s**: about 3.1 pt/s on a 358 pt panel (2.5 on 288, 3.8 on 448). A docked boat then reads as rocking at rest, not under way. It's drawn from −200 to 590 units and clipped by the panel. Phase 0 is exactly the v3 path. |
| **The boat rides the wave** | Each boat's y follows the line under it: `top = −9 + (waveYₜ(x) − wave₀(xDock)) + bob(t)`. So the docked boat at phase 0 is exactly the v3 pose, and as the wave passes a boat rises and falls up to 8 pt over 30 s, too slowly to notice as motion. |
| **Bob** | ±1.5 pt (3 pt peak to peak), a 6 s sine. `pastLeave` boats run a quarter period behind (1.5 s) and Woodstock's later-sailing mark half a period (3 s), so two boats never move in lockstep. The later-sailing mark bobs by its own scale: 70 % of the mark, so ±1.05 pt (while it cross-fades into the solid boat, the bob grows with it). One rule on both platforms, pinned in `track/cases.json` `motion` (`BOB_POINTS`, `BOB_PERIOD_SECONDS`, `BOB_LAG_SECONDS`, `BOB_SCALE`). ([Question 18](#14-owner-questions): or ±1 pt with no tilt.) |
| **Tilt** | 0.25 × the wave's local slope: at most about 2°, bow up on a rising slope. It's geometry, so it also holds when still. |
| **Buoy** | Rides the wave (y only, snapped to device pixels), with no bob of its own. |
| **Pier** | Never moves; the wave slides through the pilings. |
| **Wave line** | `blue` at 70 % as v3 (2.84:1 on the light panel). It's decorative: the boats, the buoy and the words carry the meaning. Under Increase Contrast (and `prefers-contrast: more`) it's drawn at 100 % (7.1:1). |
| **Frame rate** | At most **15 fps** for ambient-only frames. Up to 60 fps only while a step, sail-off or fade runs, then back to 15. Never above 60, even on ProMotion. 0 fps when nothing moves. |
| **Region** | Only the foot redraws (about 358 × 48 pt). Nothing else on the screen is invalidated. |

**When it runs.** All of these must hold:

- the track's `mode` is `countdown` (not `rest`);
- **the shown answer is still valid**: the clock provider's `now` is before
  `validUntil + 2 s`, where `validUntil` is the earlier of the shown
  answer's `nextTextChange` and `track.nextChange` (no limit when both are
  null). If the update at that instant stalls (a suspended timer, a missed
  wake, stale state on return), the motion settles instead of drifting
  beside an out-of-date number;
- **the foot itself is visible** (observe the foot, not the panel or the
  page): app or scene active, window not occluded or minimized (Mac),
  popover open (menu bar), no sheet or dialog over the main screen, foot not
  scrolled away (at accessibility sizes it can leave while the panel's top
  stays), tab visible (web);
- not Low Power Mode (iOS and macOS `ProcessInfo.isLowPowerModeEnabled`;
  Android `PowerManager.isPowerSaveMode`; the web has no dependable signal);
- thermal state below `.serious` (Apple);
- not Reduce Motion (iOS/macOS), not animator scale 0 (Android, the app's
  `animationsDisabled()`), not `prefers-reduced-motion: reduce` (web,
  **listening for changes**, so it stops while the page is open);
- on Apple, **Auto-Play Animated Images** (Accessibility → Motion) is on
  (SwiftUI `accessibilityPlayAnimatedImages`; API name UNVERIFIED, check it
  on each OS version);
- the rider hasn't turned off **Wave motion**. This switch is **required**,
  on by default, on the web and in the apps: in Settings → Display on
  Apple and Android, and in the board's settings dialog on the web
  (reachable by keyboard, stored in this browser's prefs). On the web the
  motion starts by itself, lasts more than 5 s and runs beside other
  content (WCAG 2.2.2 Pause, Stop, Hide, Level A), and a system preference
  isn't the page's own control. In the apps it spares Zoom users (at 5×
  the drift and bob are five times larger) and riders distracted by motion
  beside the number from turning off motion everywhere. Turning it off
  gives the Reduce Motion pose for the ambient only; steps, sail-offs and
  the number are unchanged. Label `Wave motion`; footer `The wave drifts
  and the boat bobs while the times are current. The boat moves with the
  timetable. Its place isn't tracked.` (engine strings,
  [question 19](#14-owner-questions)).

Android animator scales between 0 and 1 (or above 1) don't change the
ambient: only 0 stops it. Compose steps and fades follow the scale as
usual.

**Settle and resume.** When the answer stops being current (it expires at
midnight while open, new data makes it unverified, or `validUntil + 2 s`
passes), the drift eases to a stop and the bob decays to nothing over
1.2 s (ease-out). The wave stays at whatever phase it stopped at. The boats
cross-fade (200 ms) to the v3 resting boat, and the pier and buoy fade out.
Low Power Mode, leaving the screen, heat and the Wave motion switch use the
same settle but keep the boats and markers. **Before resuming** (foreground,
tab visible again, popover opened), re-evaluate the answer with the clock
provider's `now` first, so the ambient never resumes beside a stale answer
(background tabs throttle timers). Motion then eases in over 1.2 s. Reduce
Motion never runs the ambient at all: phase 0, no bob.

**No static stand-in** is needed under Reduce Motion or with Wave motion
off: the ambient is decorative, the numbers and words carry the meaning,
and the still wave is the v3 design.

**The hand-off with steps.** The two never fight because they own
different axes:

- **x belongs to the timetable.** A minute step or a sail-off animates x
  only, from the engine's positions, with the curves in §9.
- **y and tilt belong to the water.** Every frame computes them from the
  wave at the boat's current x and the ambient time, plus the bob.

So a stepping or departing boat rides the waves on the way. With the
ambient paused (Low Power), steps still run, with y from the frozen wave.
With Reduce Motion there are no steps: x jumps, and y is the phase-0 wave.

## 8. Entrances and exits

| Moment | Motion | Reduce Motion |
|---|---|---|
| **Cold launch, or first data after `Getting the timetable…`** | The text appears at once (it's the answer; no splash, no skeleton). The wave **draws on** left to right (700 ms, ease-out). The boats, buoy and pier **fade in where they are** (400 ms, ease-out, starting at 300 ms). Done by about 700 ms. Nothing glides in: that would tell the story "the boat just travelled here". `countdown` only; in `rest` everything simply appears, **and a first frame in `rest` (`Getting the timetable…`, `Timetable expired`) doesn't spend the entrance**: it is kept for the first track that counts down, where the resting boat cross-fades out (200 ms) as the wave draws on. Once a track has counted down (with or without motion), it never replays. | All in place at once |
| **A boat appears** (the switch, `next` entering the window, new data) | Fades in where it is (300 ms) | Appears |
| **Back to the foreground** | No entrance and no replays. The answer is re-evaluated first. If boats moved by one minute while away, the normal step runs; by more, they cross-fade to their current places (200 ms). A boat that departed while away is simply gone, with no sail-off: "while away" is more than **10 s** after its `departsAt` (`motion.SAIL_OFF_WINDOW_SECONDS`; the model wakes at each departure, so only a return finds it that late). | Positions jump |
| **A new panel width** (rotation, split screen, a resized Mac window) | Everything is in its new place at once: no glide, no ghost, and a transition in flight ends there. | The same |
| **Reduce Motion turned on mid-transition** | Whatever is in flight (a step, a sail-off, a fade, the draw-on) ends at once, in its end state; frames stop. | — |
| **Flip direction** (WhenBoat) | The text cross-fades (200 ms, as today). The boats, buoy and label cross-fade (200 ms) to the new route's. The wave keeps drifting and the pier stays: the sea is the same, the sailings change. The ↕︎ glyph turns 180° (300 ms ease-in-out). A flip is never shown as a departure. | Immediate; no rotation |
| **Woodstock direction switch** | As above, minus the glyph. Still no sliding pill (owner decision, [woodstock.md](../../woodstock.md#direction-switch)). | Immediate |
| **Route change** (route picker, commute edit) | As the flip, after the picker closes. The buoy cross-fades with the boats (200 ms): the old one fades where it was while the new one fades in at its place; it never slides or jumps between two routes. | Immediate |
| **Timetable sheet** | The platform's default sheet or screen transition, nothing custom. On iPad, Mac and the wide web it's a column and doesn't move. The ambient pauses while a sheet covers the main screen. | The platform's own reduced transition |
| **Rows when a boat leaves** | At departure its main-screen row fades (200 ms), then the rows below close up (250 ms ease-in-out). A newly shown row fades in (200 ms). A row turning into `past leave time` cross-fades its middle text (200 ms). | Immediate |
| **Reminder set (the bell)** | Only after the OS accepted the request: the filled bell cross-fades in (200 ms), then swings once about its top, 0° → 10° → −6° → 0° (450 ms, ease-out), as `Reminder set · 5:00 PM` cross-fades in. The row's bell only cross-fades. Removing a reminder cross-fades back to the outline bell, with no swing. The struck-through bell never swings. | Cross-fade only |
| **Widgets, Lock Screen, Live Activity, Dynamic Island, watch, complications, Mac menu bar label, Android tile and live update, Siri snippet** | **Static.** These can't promise minute updates ([surfaces.md](../../surfaces.md)), so a boat position would go stale and mislead. They keep the v3 resting wave and boat exactly as today, and their spoken text stays `answer.spoken`. The Live Activity's system timer is unchanged. | — |

## 9. Durations and curves

In the spirit of [motion-accessibility.md](../../motion-accessibility.md):
short, eased, one thing at a time, nothing faster than it needs to be. The
drift is under 4 pt/s. A minute step moves 3–6 pt over 1.2 s. The fastest
motion is the once-per-departure sail-off: the first 12 pt of a 96 pt,
2.4 s accelerating run, after which the boat has faded out (about 0.7 s,
under 40 pt/s). Nothing else moves a boat across the track.

| Motion | Duration | Curve | Reduce Motion |
|---|---|---|---|
| Answer text cross-fade (existing) | 200 ms | ease-in-out | immediate (as today) |
| Boat minute step | 1200 ms | `cubic-bezier(.45, 0, .55, 1)` | jump |
| Buoy move (a location estimate, a timing change) | 600 ms | ease-in-out | jump |
| Boat becomes `pastLeave` (solid → outline) | 600 ms cross-fade | ease-in-out | immediate |
| Boat appears (switch, entering the window) | 300 ms fade, in place | ease-out | appears |
| Sail-off (owner decision 2026-12-06: it fades before the pier) | The start of a 2400 ms run to off-stage; opacity = 1 − (distance past the berth / 12 pt), gone at 12 pt (about 700 ms) | `cubic-bezier(.4, 0, 1, 1)` (accelerate) | disappears |
| Boat leaves the board (cancelled, route switch) | 200 ms fade | ease-in-out | immediate |
| Boarding label in | 300 ms fade + 3 pt rise | ease-out | immediate |
| Boarding label out | 200 ms fade | ease-in | immediate |
| Cold launch: wave draw-on / boats and markers | 700 / 400 (+300) ms | ease-out / ease-out | none |
| Foreground catch-up (more than one minute) | 200 ms cross-fade | ease-in-out | jump |
| Ambient settle / resume | 1200 ms | ease-out / ease-in | — (never runs) |
| Bell swing | 450 ms | ease-out, damped | cross-fade only |
| Flip glyph | 300 ms, 180° | ease-in-out | none |
| Row leaves / rows close up | 200 + 250 ms | ease-in-out | immediate |
| Wave drift | 60 s per wavelength, toward the pier, continuous | linear | off |
| Bob | 6 s period, ±1.5 pt | sine | off |

With Apple's **Prefer Cross-Fade Transitions**
(`UIAccessibility.prefersCrossFadeTransitions`, under Reduce Motion), use
200 ms cross-fades wherever this table says "immediate", "appears" or
"disappears". The label lane never animates in any mode: it's always there.

## 10. Engine outputs and fixtures

All three engines (Swift `WhenBoatKit`, Kotlin `:core`, TypeScript
`web/src/lib/engine`) gain the same pure function, so all three platforms
agree on every boat, step, phase and string. **Edit
`service/fixtures/build.mjs` first and hand-write every expectation
(invariant 1).**

### 10.1 What is engine, and what is layout

| Engine, pinned | Layout, pinned in `track/cases.json` `layout` | Layout, not pinned |
|---|---|---|
| `mode`; `windowMinutes`; `leaveMarkMinutes`; each boat's `sailingId`, `role`, `noted`, `reach`, `phase`, `minutesToDock`, `dockAt`, `boardingEnd`, `departsAt`; `departing` (sailing, `departedAt`, `lingerUntil`: [§17.2](#172-the-lingering-departed-boat)); `boarding` (sailing, label, spoken); `panelSpoken`; `nextChange`; `boatPhase()`; `boardingLeadMinutes()`; the `progress` and `leaveMark` fractions; the Wave motion strings | Which glyphs are drawn at a width (the 44 pt rule, the buoy's 24 pt rule), the buoy's x and every boat's x (the 34 pt and 23 pt pose rules, [§3.1](#31-poses-owner-decision-2026-12-06)), with the single `xDock = width − 72` | Glyph shapes, colors; the lane's height; every duration and curve; the ambient |

### 10.2 Shape (TypeScript shown; Swift and Kotlin mirror it)

```ts
type TrackMode = "countdown" | "rest";     // rest ⇔ expired, unverified, or a leave answer with coverage null
type BoatRole = "pastLeave" | "primary" | "next";
type BoatPhase = "approaching" | "boarding" | "atDock" | "departed";

interface TrackBoat {
  sailingId: string;
  role: BoatRole;
  noted: boolean;                          // pastLeave only: the sailing rule 2's note names
  reach: "tight" | "cannot" | null;        // pastLeave only: its reach class
  phase: "approaching" | "boarding" | "atDock";   // a departed boat is never listed
  minutesToDock: number;                   // whole minutes on the headline's grid, 0…windowMinutes
  progress: number;                        // 1 − minutesToDock / windowMinutes
  dockAt: string;                          // instant: effectiveDep − B (B null → effectiveDep)
  boardingEnd: string | null;              // instant: effectiveDep; null when B is null
  departsAt: string;                       // instant: retainUntil
}

interface Track {
  mode: TrackMode;
  windowMinutes: number;                   // W
  leaveMarkMinutes: number | null;         // T_eff − (B ?? 0), clamped at 0; null when ≥ W or not leave/leaveNow
  leaveMark: number | null;                // 1 − leaveMarkMinutes / W
  boats: TrackBoat[];                      // pastLeave (departure order), primary, next; [] in rest
  departing: { sailingId: string; departedAt: string; lingerUntil: string }[];   // §17.2; [] in rest
  boarding: { sailingId: string; label: string; spoken: string } | null;
  panelSpoken: string;                     // answer.spoken, plus boarding.spoken before the zone note
  nextChange: string | null;               // null in rest
}

function track(answer: Answer, board: DepartureBoard, plan: Plan, now: Instant): Track;
function boatPhase(s: Sailing, plan: Plan, now: Instant): BoatPhase | null;   // null when not usable
function boardingLeadMinutes(routeId: string): number | null;                 // 10; "77075" → null (pending)
```

- `leaveMarkMinutes` comes from the primary: `(dockAt − leaveBy) / 60 s`,
  which is `T_eff − B` and always whole. A location basis moves the buoy
  without a separate rule, and hides it when it would be W or more. So does
  a boarding line: the primary's line minutes are in its `leaveBy`, never
  in `T` or W ([§2.2](#22-from-time-to-position)).
- **`track.nextChange`** is the earliest instant after `now` among:
  - the headline's next minute boundary, while any boat on the track still
    has steps to take (`gridNow`'s next value, the same `.001` shape as
    `nextTextChange`; a parked boat enters the window on this grid);
  - each on-track boat's `dockAt`, `boardingEnd` and `departsAt`;
  - `answer.next`'s entry into the window, while it's outside;
  - each `departing` boat's `lingerUntil` ([§17.2](#172-the-lingering-departed-boat)).

  Platforms re-evaluate the main screen at `min(nextTextChange,
  track.nextChange)`, and the ambient's `validUntil` uses the same pair.
  Widgets ignore it.
- `answer.spoken`, `text`, `rows` and `nextTextChange` are unchanged.

### 10.3 Prerequisite engine changes (before any track fixture)

- **Woodstock's rule-2 note** drops "usual" (owner guidance in
  [woodstock.md](../../woodstock.md#how-riders-use-it-owner-2026-12-06)):
  when the plan's `accessTo` is `dock`, rule 2 uses the engine's existing
  wording `Past your leave time for the 5:04 ferry`. Fixtures first;
  wording is [question 8](#14-owner-questions).
- **The realtime footnote** becomes engine footnote segments, pinned:
  Apple's own `live estimates` / `estimates delayed`
  (`apple/WhenBoat/Views/ClockScreen.swift`, `realtime()`) is renamed, for
  example `operator estimates` / `estimates delayed`, so the word `live`
  never sits under a moving boat ([question 9](#14-owner-questions)).
  Latent while realtime is off, but it must land before the track ships
  alongside realtime.

### 10.4 Changes to existing fixtures

- **Every scenario gains `expect.track`**, hand-written. In most it's one
  parked or moving `primary`. For example, `evening-12-min` (4:48 PM, the
  5:20, T = 20):

  ```json
  "track": {
    "mode": "countdown", "windowMinutes": 60,
    "leaveMarkMinutes": 10, "leaveMark": 0.8333,
    "boats": [{ "sailingId": "fx:2026-12-07:T1720:sf-ferry-building:alameda-seaplane",
                "role": "primary", "noted": false, "reach": null,
                "phase": "approaching", "minutesToDock": 22, "progress": 0.6333,
                "dockAt": "2026-12-07T17:10:00-08:00", "boardingEnd": "2026-12-07T17:20:00-08:00",
                "departsAt": "2026-12-07T17:20:00-08:00" }],
    "boarding": null,
    "nextChange": "2026-12-07T16:48:00.001-08:00"
  }
  ```

  Fractions are pinned to 4 decimals for readers; clients compare within
  0.00005. The integers are authoritative. `panelSpoken` is pinned where
  `boarding` isn't null; elsewhere the harness checks it equals `spoken`.
- **`expect.spoken` changes nowhere.** Six timetable-only scenarios whose
  noted sailing is boarding at `now` (B = 10) gain `track.boarding` and
  `track.panelSpoken`: `here-band-expired` (17:10:00, the exact first
  instant), `here-cannot`, `here-cannot-unconfident`, `here-tight-boundary`
  (17:14:30), `here-commute-farther` and `here-typed-with-reach` (16:30,
  the 4:35). Every `here-*` scenario pins `reach` and `noted`.
- **Scenarios with a fresh estimate** (`here-cannot-delay-reopens`,
  `early-departure-moves-deadline`, `evening-delay-keeps-leave-time`,
  `missed-with-delay-estimate` and the other estimate cases) get their
  `phase`, `boardingEnd` and `boarding` expectations only after
  [question 10](#14-owner-questions).
- **No boat for another day:** `no-more-boats-today`, `holiday-no-service`
  and `shuttle-monday-no-boats-today` pin `boats: []`.
- Worth reading as pinned examples of the buoy property:
  `deadline-60-seconds` (`Leave in 1 min`, `minutesToDock` 11 against a buoy
  at 10), `deadline-59-seconds`, `deadline-exact-second` and
  `leave-now-25-seconds` (`Leave now`, 10: on the buoy),
  `deadline-one-second-after` (`pastLeave` noted, 9, just past the buoy;
  `primary` 54), and `hours-away` (parked at 60; `nextChange` 15:25:00.001).
- `expired-coverage` and `unknown-coverage` (both `unverified`): `mode`
  `rest`, no boats, `nextChange` null.

### 10.5 New scenarios (canonical evening board, Dec 7, 2026, unless noted)

| Id | now | Plan (T) | Key expectations |
|---|---|---|---|
| `boarding-starts` | 17:10:00 | walk 15 + 5 (20) | `pastLeave` 17:20 noted, `boarding`, 0; `primary` 18:05, 45; `boarding` = 17:20, glyph `warning`, `Likely boarding`, `The 5:20 PM ferry is likely boarding`; `panelSpoken` ends `Past your usual leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding.`; `spoken` unchanged; `nextChange` 17:10:00.001 |
| `boarding-one-second-before` | 17:09:59 | 20 | `pastLeave` `approaching`, 0 (at the pier, no label); `boarding` null; `track.nextChange` **17:10:00.000** (boarding starts), before the minute boundary at .001; `nextTextChange` unchanged |
| `boarding-ends-at-departure` | 17:20:00 | 20 | the 5:20 isn't listed (`boatPhase` = `departed`, so the platforms sail it off); no note; `primary` 18:05, 35; `Leave in 25 min` |
| `boarding-short-walk-primary` | 17:12:00 | 3 + 2 (5), browsing | `Leave in 3 min`; `primary` 17:20 `boarding`, 0; `leaveMarkMinutes` 0 (buoy hidden: the pier is the mark); `next` 18:05, 43; `panelSpoken` `Leave in 3 minutes. Leave by 5:15 PM for the 5:20 PM ferry. Next option: leave at 6:00 PM. The 5:20 PM ferry is likely boarding.` |
| `boarding-leave-equals-boarding-start` | 17:10:00 | 8 + 2 (10), route FX | `leaveNow` (inclusive deadline) **and** `boarding` at the same instant; `panelSpoken` `Leave now. Leave by 5:10 PM for the 5:20 PM ferry. Next option: leave at 5:55 PM. The 5:20 PM ferry is likely boarding.` |
| `track-long-trip-window` | 15:30:00 | drive 60 + 10 (70) | `windowMinutes` 90; `leaveMarkMinutes` 60; `pastLeave` 16:35 noted, 55 (right of the buoy); `primary` 17:20 parked at 90 (it enters at 15:40:00.001); `nextChange` 15:30:00.001 |
| `track-long-trip-rule-2-moves-on` | 16:10:00.001 | 70 | the 17:20's leave-by has just passed: `pastLeave` 16:35 (noted **false**, `approaching`, 14: it reaches the pier at 16:25) **stays**; `pastLeave` 17:20 noted, 59; `primary` 18:05 parked at 90; `boarding` null. (Revision 2 said `boarding`, 0 here, which contradicts §4.1; corrected when the fixtures were written.) |
| `track-close-headway` | 17:12:00 | 20; board adds a 17:35 | `pastLeave` 17:20 noted, `boarding`, 0; `primary` 17:35 (`Leave in 3 min`), 13. `layout` (with the 2026-12-06 poses): 74 pt apart at 358 and 64 pt at 288, both drawn at every width |
| `track-close-headway-rule-2-moves-on` | 17:15:00.001 | as above | `primary` 18:05 (`Leave in 29 min`), 39; `pastLeave` 17:20 (noted **false**, `boarding`, 0) **stays**; `pastLeave` 17:35 noted, 9; `boarding` = 17:20 |
| `track-close-headway-boarding` | 17:16:00 | as above | the same boats; `nextChange` 17:16:00.001 |
| `track-close-headway-two-boats-near-the-pier` | 17:18:00 | as above | added with the 2026-12-06 poses: `Leave in 27 min`; `pastLeave` 17:20 `boarding`, 0; `pastLeave` 17:35 noted, 7; `primary` 18:05, 37. `layout`: the 17:35 is 39.9 pt from the boarding 17:20 at 288 and 308 (not drawn), 44.6 pt at 358 (drawn) |
| `track-last-boat-boarding-no-reach` | 20:00:00.001 | 20 | `noMoreToday`; `pastLeave` 20:10 (noted false, `answer.missed` null), `boarding`, 0; **`boarding` null**; no tomorrow boat; no buoy; `panelSpoken` = `spoken`; `nextChange` 20:10:00.000 |
| `track-last-boat-in-port-no-reach` | 20:05:00 | 20 | as above; it sails off at 20:10 |
| `track-here-buoy-beyond-window` | a `here-*` drive board | typed 20, a drive band putting `T_eff − B ≥ 60` | `leaveMarkMinutes` null; `primary` parked |
| `track-leave-coverage-unknown` | a board with null coverage and a primary today | 20 | `leave` with `Timetable coverage unknown`; `mode` `rest`; `boats` []; `nextChange` null |
| `track-shuttle-…` | — | Woodstock | **Not written yet.** Waits for [question 3](#14-owner-questions) and the rule-2 change (§10.3). No new Woodstock expectation may contain "usual". |
| `boarding-with-later-estimate` | — | — | **Not written yet.** Waits for [question 10](#14-owner-questions). |

### 10.6 New file: `service/fixtures/track/cases.json`

- `phases`, for `boatPhase` at exact instants (timetable only for now):
  - the 17:20, route FX: 17:09:59 approaching, 17:10:00 boarding, 17:19:59
    boarding, 17:20:00 departed;
  - route 77075 (B null), the 07:42: 07:41:59 approaching, 07:42:00
    departed, never boarding;
  - cancelled, or skips the stop: null;
  - estimate cases after [question 10](#14-owner-questions).
- `leads`: `FX` → 10, `11110` → 10, `77075` → null.
- `windows`: T 0 → 60, 20 → 60, 40 → 60, 41 → 70, 45 → 70, 70 → 90.
- `layout`: for `track-close-headway`, `track-close-headway-boarding`,
  `track-close-headway-two-boats-near-the-pier`,
  `track-long-trip-rule-2-moves-on` (two boats past the buoy, nothing at the
  pier), `boarding-short-walk-primary` and one Woodstock leave answer, at panel
  widths 288, 308, 358, 398 and 448: the sailing ids drawn, whether the
  buoy is drawn, and (owner decision 2026-12-06, the pose rules) `buoyX`
  and every listed boat's x, hand-computed to 2 decimals.
- `strings`: the Wave motion label and footer
  ([§7](#7-ambient-motion-the-clock-is-running)).
- `motion`: the view rules the three track views share. They aren't
  engine outputs (no engine computes them); they are pinned so Apple,
  Android and the web board's foot draw and move the same way
  (`web/test/track-motion.test.ts` reads them too): `drawOrder`
  (wave, buoy, boats, pier, wave over the pilings) and `boatOrder`
  ([§3.2](#32-glyph-paths-owner-decision-2026-12-06)),
  `OUTLINE_SPEED_DASH` false ([§2.4](#24-how-boats-are-drawn)),
  `SAIL_OFF_WINDOW_SECONDS` 10 and `SAIL_OFF_FADE_POINTS` 12
  ([§8](#8-entrances-and-exits)), and the bob: `BOB_POINTS` 1.5,
  `BOB_PERIOD_SECONDS` 6, `BOB_LAG_SECONDS` (primary 0, pastLeave 1.5,
  next 3), `BOB_SCALE` (1, 1, 0.7) and `LATER_MARK_SCALE` 0.7
  ([§7](#7-ambient-motion-the-clock-is-running)).
- The fixtures README gains a row for `track/cases.json` and a must-know
  line for `boarding-starts`, `track-close-headway-rule-2-moves-on` and
  `track-last-boat-boarding-no-reach`.

### 10.7 Constants (each engine, same names)

```
BOARDING_LEAD_MINUTES          = 10   // UNVERIFIED, OWNER-STATED 2026-12-06:
                                      // "Boats usually start boarding ten minutes before departure (not always)"
BOARDING_LEAD_MINUTES_BY_ROUTE = { "77075": null }   // no boarding phase until the owner answers question 3;
                                                     // if 4 is adopted: DERIVED, UNVERIFIED (timetable turnaround)
TRACK_MIN_WINDOW_MINUTES       = 60
TRACK_LEAD_ROOM_MINUTES        = 20   // W = max(60, ceil10(T + 20))
TRACK_LINGER_MINUTES           = 2    // PROPOSED 2026-12-06 from the owner's "a minute or 3"; not confirmed (§17.2)
```

### 10.8 Engine as built

The fixtures pin these readings of the rules above, where the text left a
choice:

- **Where the expectations live.** The existing scenarios' tracks are in
  `track/cases.json` `scenarios`, keyed by scenario id (as `glance` does),
  so no scenario file changes; every scenario is either there or in
  `pending` with the owner question it waits for, and build.mjs checks it.
  The §10.5 scenarios are `cases`, each with the answer it must give.
- **Signature.** `track` also takes the answer's `here` (the same location
  state, so the in-port set and reach use the answer's basis) and the clock
  style (the label is per clock). Instants are each engine's own type.
- **`next` and other days.** `next` is listed only when it has the
  primary's service date (the answer's `Next option` line); after the last
  boat it is never listed, and its window entry isn't a `nextChange`.
- **`gridNow` without a countdown** (`No more boats today`, `No boats
  today`) is `now`, so a boat still coming in steps on its own minute:
  `track-no-more-today-still-coming`, `here-no-more-today-note`.
- **`nextChange` for a parked boat** is the last grid instant at or before
  `dockAt − W`, plus 1 ms (`hours-away`: 15:25:00.001).
- **Woodstock's track shipped ahead of §10.3.** Both apps draw it in
  Woodstock while the engine still says `Past your usual leave time for the
  5:04 ferry` (visibly and in the panel's spoken label). Dropping "usual"
  for dock plans is knowingly deferred: it is blocked on
  [question 8](#14-owner-questions), and the `here-woodstock` scenarios
  stay in `pending`. The realtime footnote is still `live estimates`
  (latent: no realtime in v1); it is blocked on question 9, and
  `docs/release/checklist.md` says to rename it before realtime is enabled
  (held by a WhenBoatKit source check).
- **Views as built (2026-12-06).** One rule on both platforms for a glide:
  `minutesToDock` changed by exactly one and `windowMinutes` and
  `leaveMarkMinutes` are unchanged; anything else that moves a boat
  cross-fades in place. One sail-off window: 10 s after `departsAt`. A
  stale answer (`validUntil + 2 s`) draws as `rest` (§7). The buoy is drawn
  **behind** the boats on both (§3.2, the glyph board's order), an outline
  boat has no speed dash on either, and the later-sailing mark bobs at 70 %
  on both: these, the sail-off window and fade and the bob's numbers are
  `track/cases.json` `motion`, checked by `TrackMotionTests` (Apple) and
  `TrackModelTest` (Android). A new width snaps on both, a route swap
  cross-fades the buoy on both, Reduce Motion turned on ends what is in
  flight on both, and the cold launch's draw-on waits for the first track
  that counts down on both (§8). `track()` never throws on an answer and a
  board that disagree: Kotlin and TypeScript list no boat for a sailing the
  board doesn't have, as Swift does. The panel's height eases with the 200 ms
  text cross-fade, so the foot doesn't jump at the switch or the sail-off
  ([§6](#6-the-switch-past-one-boat-onto-the-next)).
- **Ties.** Among other `pastLeave` boats, both the label and the drawing
  priority go to the latest departure first. In layout, a glyph exactly
  44 pt from a drawn one is drawn (only `< 44` drops it); the buoy shows
  when its leave mark is 24 pt or more from `xDock`, and is then never
  drawn nearer than 34 pt to it.
- **The estimate draft default** (§4.1) is implemented for phase (a fresh
  later estimate gives `atDock`, never `boarding`) but no fixture pins it
  until question 10 is answered. Woodstock's scenarios wait for questions
  3 and 8; `track-woodstock-leave` uses route 77075 and no rule-2 note.

## 11. Per-platform notes

### Apple (iPhone, iPad, Mac window and menu-bar popover)

- `WaveFoot` in `WhenBoatUI/Components.swift` becomes a track foot taking
  the engine's `Track` and a motion policy. The static `WaveFoot` stays for
  widgets, the Live Activity and the watch.
- One `TimelineView(.animation(minimumInterval: 1.0 / 15, paused:
  !needsFrames))` around a `Canvas`. `needsFrames` = ambient running, or a
  step, sail-off or fade in flight. The Canvas draws, in order: the wave at
  the ambient phase up to the bow, the boats (resolved symbols: `WhenBoatMark`
  solid, outline and later-sailing variants through Canvas `symbols`) in
  front of the buoy, the pier, then the wave again from the bow on (over the pilings'
  feet).
- **Every motion is a pure function of the timeline date.** A step is
  stored as `(fromX, toX, start, duration, curve)` and evaluated in the
  Canvas. This keeps previews and screenshot tests deterministic (freeze
  the date, phase 0).
- Identity per boat is the sailing id. No `matchedGeometryEffect`: boats
  never move between containers.
- The label and lane are a SwiftUI `Text` under the Canvas, so Dynamic
  Type works; the lane's height is a `@ScaledMetric`. The foot keeps
  `.accessibilityHidden(true)`. The panel's `accessibilityLabel` becomes
  `track.panelSpoken`; the Siri intent and the menu-bar label keep
  `answer.spoken`.
- Signals: `@Environment(\.accessibilityReduceMotion)`,
  `UIAccessibility.prefersCrossFadeTransitions`, Auto-Play Animated Images
  (UNVERIFIED API name), `scenePhase`, `ProcessInfo.isLowPowerModeEnabled`
  plus `NSProcessInfoPowerStateDidChange`, `ProcessInfo.thermalState`, the
  foot's own visibility, and on Mac `NSWindow.occlusionState` and the
  popover's open state. The Wave motion toggle lives in Settings → Display.
- Bell swing: a `rotationEffect` keyframe animation anchored at `.top`. Not
  `.symbolEffect(.bounce)` (no bouncing UI).

### Android (Compose)

- `WaveWithBoat` in `ui/Components.kt` becomes the track foot, using
  `xDock = width − 72` (not `boatEnd`). The RemoteViews widget keeps the
  static wave.
- Ambient time: a `LaunchedEffect` loop on `withFrameNanos`, inside
  `repeatOnLifecycle(Lifecycle.State.RESUMED)`, that writes the phase to a
  `State` at most every 66 ms. The `Canvas` reads it in the draw phase
  only, so ambient frames redraw without recomposing. Partial animator
  scales don't affect it; 0 stops it.
- Steps: one `Animatable` per boat inside `key(sailingId)`, with
  `animateTo(x, tween(1200, easing = CubicBezierEasing(.45f, 0f, .55f,
  1f)))`, or `snapTo` under the app's `animationsDisabled()`.
- Low Power: `PowerManager.isPowerSaveMode`, watched with
  `ACTION_POWER_SAVE_MODE_CHANGED`. Wave motion in Settings → Display.
- The label is a `Text` (Arimo, `ink2`, sp-sized lane) under the Canvas.
  The foot has no semantics and no `ProgressBarRangeInfo`. The panel's
  content description becomes `track.panelSpoken`.
- Out of scope: the Android 16 live update's `ProgressStyle`
  ([question 23](#14-owner-questions)). If it's ever adopted, its content
  description is built from the engine's words and pinned.

### Web board (Astro, `index.astro`, `board.css`, `main.ts`)

As built 2026-12-06; the detail is in
[../../../platforms/web.md](../../../platforms/web.md), "The track".

- `.sea` (`#sea`) keeps one inline SVG. `src/lib/client/track-motion.ts` is
  the motion model, pure and DOM-free (the apps' `TrackScene` and
  `AmbientWave` ported, checked against the fixtures' `motion` block);
  `src/lib/client/track-foot.ts` draws each frame by **setting SVG
  attributes only** (the page's CSP is `'self'`, so no inline styles and no
  Web Animations API keyframes). Each boat is one `<g>` whose `transform`
  carries both x (the timetable) and y and tilt (the water). Back to front:
  the wave up to the docked boat's bow, the buoy, the boats, the pier, then
  the wave again from the bow on.
- **One `requestAnimationFrame` loop** runs everything: the minute step (a
  1.2 s tween, `cubic-bezier(.45, 0, .55, 1)`, computed in the model), the
  fades, the sail-off and the ambient. Ambient-only frames are skipped
  until 66 ms have passed; a step, fade or sail-off draws every frame; when
  nothing moves there are no frames at all.
- The ambient stops when `document.visibilityState` is hidden, when an
  `IntersectionObserver` on **the foot element itself** says it's
  off-screen, when a `<dialog>` is open, under `prefers-reduced-motion:
  reduce` (with a `change` listener), when Wave motion is off, and when the
  shown answer is no longer current (2 s past the earlier of its
  `nextTextChange` and the track's `nextChange`). On `visibilitychange`
  back to visible, the board recomputes the answer before the foot resumes.
- **Wave motion** is a switch in the settings dialog
  (`SettingsDialog.astro`): keyboard-reachable, on by default, stored in
  the existing prefs. A Playwright check confirms that turning it off gives
  0 ambient redraws.
- `prefers-contrast: more` draws the wave at 100 % (CSS); `forced-colors:
  active` uses `CanvasText` and `Canvas`.
- The `.sea` block stays `aria-hidden="true"` with the label inside it.
  `track.boarding.spoken` goes in `#notes` as a visually hidden item after
  the notes and before the zone item, never in `#live`
  ([§4.6](#46-voiceover-talkback-and-the-web)). The hidden item takes no
  room, and the list keeps no gap when it is the only item, so nothing
  moves when boarding starts.
- Load-in: the wave draw-on is a **clip rectangle that widens** over 700 ms
  on the first track that counts down; the boats and markers fade in place.
- Not built or not verified: the help page's disclosure sentence
  ([§4.6](#46-voiceover-talkback-and-the-web)), whenboat.com's hero clock,
  right-to-left beyond a mirrored drawing, and any browser but Chromium.

## 12. Not doing

Confetti, a splash, sounds on boarding or departure (the horn stays the
alert's), wakes, spray, gulls (and never birds in Woodstock), clouds, sun or
moon, a sliding pill on Woodstock's switch, a color change or filled buoy at
`Leave now`, a bouncing buoy, per-minute tick marks, a per-second creep, a
progress percentage or progress semantics, any motion on widgets, the watch
or Siri, and any word that suggests the boat is being tracked. Also, from
the reviews:

- a glow or halo at the berth while boarding;
- a settle dip when a boat reaches the pier, a "wave-off" nod when you're
  past your leave time, or a lift of the water after a sail-off;
- a glide in from off-stage (on launch, at the switch or on return);
- a second line under the wave, a dotted connector, a filled dot, or any
  other route-line glyph on the track;
- a boat in port drawn at reduced opacity, and faded yellow in Woodstock
  (the one dimmed glyph is the departed, lingering outline of
  [§17.2](#172-the-lingering-departed-boat), on its way out);
- more than one yellow boat in Woodstock, or a solid or filled glyph for a
  later sailing (it is the small `ink2` outline of the boat, §2.4);
- a boat for another service day.

## 13. Docs to update if approved

- [README.md](../../README.md) "Rules that keep it calm", the **Nothing
  moves** line.
- [tokens.md](../../tokens.md#the-wave-and-the-boat): "It's static", the
  wave's bottom on the panel's bottom (now one lane above it), the single
  `xDock`, the buoy, the pier, the outline and later-sailing marks, the
  100 % wave under Increase Contrast.
- [motion-accessibility.md](../../motion-accessibility.md): the motion list,
  the **Never** list (keep splash, per-second countdown and skeletons), the
  ambient's run conditions and the Wave motion switch, "the ambient is
  decorative", the no-progress-semantics rule, and the boarding sentence
  under Screen readers.
- [components.md](../../components.md): the answer panel's foot and the
  Settings → Display switch.
- [woodstock.md](../../woodstock.md): one yellow boat, the later-sailing
  mark, B for 77075, the rule-2 wording, and its `live estimates` line.
- [../../../domain/leave-time.md](../../../domain/leave-time.md): a "Boat
  progress (track)" section, `track.panelSpoken`, Woodstock's rule-2
  wording, and the realtime footnote segments.
- [../../../platforms/apple.md](../../../platforms/apple.md): the
  `live estimates` footnote (renamed and moved into the engine), the panel's
  accessibility label.
- [../../../platforms/web.md](../../../platforms/web.md): the hidden
  boarding sentence, the Wave motion switch.
- `service/fixtures/README.md`, the help page (the disclosure sentence), and
  the platform notes in `docs/platforms/*.md` once built.

## 14. Owner questions

**Need your answer before building:**

1. **Lift the v3 rules for the foot.** May the panel's foot move (a slowly
   drifting wave, a gently bobbing boat, a boat stepping once a minute
   toward a pier) while everything else keeps v3's single cross-fade, with
   the wave sitting one label line above the panel's bottom?
2. **Boarding lead, SF Bay Ferry.** Is "about 10 minutes before departure"
   right on every route, or does it differ (short hops, the first boat of
   the day)?
3. **Boarding lead, water shuttle (77075).** No boarding status (this
   draft), 4 minutes (the timetable's usual turnaround, our inference,
   UNVERIFIED; arrival isn't boarding), or 10?
4. **Wording.** ANSWERED 2026-12-07: bare `Likely boarding` after a small
   warning glyph, no time; the spoken sentence keeps `The 5:20 PM ferry is
   likely boarding` ([§4.3](#43-strings-engine)).
5. **Whose boarding to show.** With the usual walk (15 + 5), the boat that's
   likely boarding is one you're already past your leave time for. Show its
   label then (this draft: you may already be walking), or only for the
   boat you're catching, plus one you "might make"?
6. **The switch.** When you can't make the next boat, the one after it
   fades in where the timetable puts it (this draft), or glides in from the
   left (livelier, but it reads as the boat travelling 50 minutes in a
   second)?
7. **Woodstock's boats.** Exactly one solid yellow boat, the one the number
   is for (this draft). Should a sailing you're past leaving for show as an
   `ink2` outline, or not at all? Should the next sailing show as a small
   later-sailing mark, or not at all? Is it fine that each mark is a sailing
   of the one vessel, never a second boat?
8. **Woodstock's note.** Replace `Past your usual leave time for the 5:04
   ferry` with the engine's existing `Past your leave time for the 5:04
   ferry` (an engine change, pinned before any Woodstock track work)?
9. **Realtime footnote.** Rename Apple's `live estimates` / `estimates
   delayed` to `operator estimates` / `estimates delayed` and move it into
   the engine? (Latent: realtime is off in v1.)
10. **Known delays** (can wait; realtime is off). An earlier estimate ends
    the label at the estimated departure (this draft, as reminders do). A
    later estimate hides the label (this draft), or starts it at the
    estimate minus the boarding lead?

**Defaults the reviews settled (say if you disagree):**

11. **The window**: 60 minutes, linear, the boat parked at the left when
    further away, longer for long trips. (Alternative: a compressed outer
    zone so far boats still creep.)
12. **The label's lane is always reserved**, sized for the text size, so
    the panel and rows never jump when boarding starts or ends.
13. **The wave drifts toward the pier**, like a swell rolling in, one
    wavelength a minute, so a docked boat looks at rest.
14. **A boat you're past your leave time for is an outline** (shape, not
    fading), dashed only for a confident `Can't walk…`. Or the same outline
    for all three notes?
15. **`No more boats today` / `No boats today`**: only the pier and the
    drifting wave (plus a boat still in port), never tomorrow's boat.
16. **`Timetable expired`, `Timetable unverified` and `Timetable coverage
    unknown`**: everything still, with the v3 resting boat. Or no boat at
    all?
17. **WhenBoat draws** the boat you're catching and boats still in port,
    but not the next one behind (Woodstock does).
18. **The bob**: ±1.5 pt with a ≤ 2° tilt that follows the wave (this
    draft), or study B's calmer ±1 pt with no tilt?
19. **Wave motion switch**, on by default, on the web (WCAG) and in the
    apps, labelled `Wave motion`, footer `The wave drifts and the boat bobs
    while the times are current. The boat moves with the timetable. Its
    place isn't tracked.`
20. **Cold launch**: the wave draws on (700 ms) and the boats, buoy and pier
    fade in where they are. Only on a cold launch.
21. **The bell** swings once when a reminder is set.
22. **Right-to-left**: mirror the track, so the boat moves right to left.
23. **Live Activity, Dynamic Island, widgets, watch, menu-bar label, Siri
    and Android's live update** stay static and never say `likely boarding`.
24. **VoiceOver and TalkBack**: the track stays hidden and is never a
    progress bar; only the boarding sentence is spoken.
25. **The poses between the board's frames** (added 2026-12-06, after the
    glyph decision). The board shows far, `Leave now` (bow at the buoy),
    docked and departing. The build fills in every other minute as
    [§3.1](#31-poses-owner-decision-2026-12-06) says: even steps to the
    `Leave now` place, larger even steps from there to the pier, and a boat
    past your leave time passing **in front of** the buoy (the glyph
    board's draw order: buoy, then boats) for about 7 of its last 10
    minutes. OK, or should the buoy fade while a boat passes it, or the
    boat hop past it in one step? **Beta 2 (2026-12-06): the build now hops
    it past in one step** (pose 4 in §3.1, `TRACK_PASS_GAP` 27 pt), because
    the outline hid the buoy's lamp. Still yours to confirm or change.

26. **A boat past your leave time, tangled with the buoy** (review
    2026-12-06, against "calm"). With the default plans the leave mark is 10
    track-minutes from the pier, and the 40 pt outline needs about 7 of its
    last 10 minutes to pass the 11 pt buoy. In Woodstock (22-minute headway)
    that is about a third of the time, and the foot then holds five things
    in about 330 pt: the later-sailing boat, the yellow boat, the outline
    over the buoy, and the pier (Tue 4:54:01 and 5:20:00; WhenBoat shows the
    same clump at 5:00:01). **Beta 2 ships the hop (the second
    option below), so the outline is never over the buoy; the clump of
    glyphs is otherwise as described and still needs your call before
    approval.** The calmer options: in
    Woodstock don't draw `pastLeave` boats at all (question 7); or the
    outline hops past the buoy in one step; or it isn't drawn while its
    center is within about 20 pt of the buoy (question 25). Whichever you
    pick gets pinned in `track/cases.json` `layout` so all three platforms
    agree. Frames: `android/app/src/testWoodstock/screenshots/track_past_leave.png`,
    `track_past_leave_light.png` and `android/app/src/test/screenshots/track_switch.png`.
27. **A boat past its leave time that is still short of the buoy**
    (2026-12-07, review of the boarding line). The buoy is the primary's
    own leave mark. On a weekday at Alameda Seaplane a driver's last boat
    inside the line's hours passes its leave-by 8 minutes before a
    line-less boat would, and the next boat has no line, so the buoy steps
    back toward the pier: for those 8 minutes the outline would be drawn
    before the buoy, in the pose of a boat you can still catch.
    **Built (an implementation reading): the outline waits at `passX`, just
    past the buoy, for those minutes and then steps on** (pose 5 in §3.1;
    pinned in `track/cases.json` `layout`, cases
    `track-line-past-leave-short-of-the-buoy` and `…-steps-on`).
    The other options: hide the buoy while such a boat is short of it; or
    keep the buoy at the missed boat's own mark until it has passed. OK as
    built, or one of those?

## 15. Frames the studies should show

Each study page gets a **width switch** (390, 340 and 320 pt screens: panels
of 358, 308 and 288) and derives its geometry from it. Below about 1300 px
of viewport the phones stack (or the viewer picks one), and the scrubber
thins out its tick labels, so the page never scrolls sideways on a phone.
Every frame has its Reduce Motion still next to it, and every caption gives
the measured contrast of each marker against its panel.

1. Far away (parked) and `Leave in 12 min`.
2. `Leave now`: the boat with its bow at the buoy.
3. The switch at 5:00:00.001: the 5:20 turning into an outline past the
   buoy, the 6:05 fading in.
4. Boarding: `⚠ Likely boarding` at the berth, in the reserved lane.
5. The sail-off at 5:20: fading out before the pier.
6. Woodstock through the same switch: one yellow boat, the later-sailing
   mark (a complete small outline boat), no label (pending question 3), no
   "usual" note (pending the engine change).
7. `No more boats today` (with and without a boat still in port), `No boats
   today`, `Timetable expired` (still).
8. Location frames: `here-tight`, `here-cannot` (dashed), and the buoy
   beyond the window.
9. `boarding-short-walk-primary` and `track-close-headway` at 320 pt.
10. Increase Contrast light and dark; AX2 with the label and lane at
    320 pt; Woodstock light.
11. The ambient cycle (drift toward the pier and the bob) as a short loop,
    its settle to still, and the Wave motion switch.

## 16. Studies compared

Three studies illustrate the first draft
([web/brand/studies/motion/](../../../../web/brand/studies/motion/), stills
here). The rankings are of those first versions; each page has since been
revised toward this revision, so check its header for what
changed.

| | A · Quiet tide | B · Harbor line | C · Little voyage |
|---|---|---|---|
| Idea | The calmest reading: the v3 foot plus quiet markers | A dotted "harbor line" under the wave carries the markers | The spec's geometry, with small flourishes |
| Leave-by marker | 1 pt `ink2` hairline tick: too faint, shimmers | Blue ring on the dotted line, plus a filled dot for boarding | 7 pt `ink2` buoy on the wave, filled at `Leave now` |
| Pier | Π, two pilings to the water (best) | Tall pier | Deck with a post (reads as a cross at 1x) |
| Boat past leave time | 40 % fade | `ink2` outline (best) | 40 % fade |
| The switch | Next boat fades in place | Glides in from off-stage | Glides in, plus a wave-off nod |
| Extras rejected | Accent glow at the berth | Wake at departure; fixed 44 pt foot | Settle dips; water lift after sail-off |
| Spoken sentence (web) | After the zone note | Hidden one-sentence summary, before the zone note | Before the zone note |

| Lens | 1st | 2nd | 3rd | Why, in one line |
|---|---|---|---|---|
| Taste | C (trimmed) | A | B | C has the clearest glanceable marker and the most fun; B is the busiest |
| Honesty | A | C | B | A's next boat never travels and its tick is neutral; B's dotted line reads as a route map with a position on it |
| Accessibility | B | C | A | B tells the past-leave boat apart by shape and orders the sentence right; A's tick is the hardest to see and its glow drops the label below AA |

**Verdict.** No study wins every lens. **Build from C** (best overall:
first, second and second), trimmed of its nod, settle dips and water lift,
with A's two-piling pier (**since replaced: on 2026-12-06 the owner
rejected it and the ring buoy and picked the plank pier to shore and the
lamp buoy, [§3](#3-markers)**), B's outline for boats past your leave time, and
A's fade-in-place at the switch unless the owner picks the glide
([question 6](#14-owner-questions)). Keep C's foot-scoped visibility check;
A watched the whole stage and B the panel, so both kept redrawing with the
foot off screen. B's ±1 pt bob is the alternative in
[question 18](#14-owner-questions). Every study also needed the changes
that are now in this draft: the drift toward the pier, the always-reserved
lane, fading in place on launch, one yellow boat in Woodstock, and the
in-port set.

## 17. Playful touches (owner request 2026-12-06)

The owner, verbatim: "Let's make the boat a little more playful. When I
touch it it should bob up and down faster. Same with the buoy. Also have it
rock back and forth a little too. Little fun Easter Eggs ... I want to
humanize this app. Maybe a little subtle splash sound when you do. Maybe the
boat turns away from the dock and is there for a minute or 3 after departure
time and then slowly fades away if you miss the boat departure time."

**Status (2026-12-06).** Built on **Apple** (iPhone, iPad, the Mac window;
Woodstock's iPhone and iPad: `TrackPlay.swift`, `TapFeedback.swift`) and on
**Android** in both flavors (`ui/TrackPlayful.kt`, `ui/Splash.kt`). **On the
web board, only the lingering boat of
[§17.2](#172-the-lingering-departed-boat)** (`web/src/lib/client/track-motion.ts`,
`track-foot.ts`), in place of its sail-off; **the tap of
[§17.1](#171-tap-the-boat-or-the-buoy) is not built there** (and the web
board never plays the splash). The engine half of §17.2
(`track.departing`) is pinned in all three engines. The view numbers are in
`track/cases.json` `motion.playful`; Apple's `TrackPlayTests`, Android's
`TrackPlayfulTest` and the web's `test/track-motion.test.ts` read them. The linger window and every number here are
proposals made while building, not the owner's words.

**Unverified:** the splash has been heard by nobody (the owner included),
on any speaker; the haptic has not been felt on a device; the Mac click has
not been driven in the window or the popover; Reduce Motion, VoiceOver and
TalkBack have not been checked on a device (only in tests and by reading
the code); the running departure has been watched on the iOS Simulator and
an Android emulator only.

These are easter eggs. None carries information, none changes what the
track says about the timetable, and a rider who never finds them misses
nothing. They reverse three earlier lines, for these cases only: "no
sounds" ([§1](#1-ground-rules)), "a bouncing buoy" ([§12](#12-not-doing))
and the sail-off of [§6](#6-the-switch-past-one-boat-onto-the-next) and
[§3.1](#31-poses-owner-decision-2026-12-06) pose 2.

### 17.1 Tap the boat or the buoy

| Rule | Value |
|---|---|
| **What responds** | Every drawn boat in `track.boats` (solid, outline, Woodstock's later-sailing mark) and the buoy. Not the pier, not the lingering boat (§17.2), not the v3 resting boat, and nothing while the track is `rest` or still: where nothing may move, nothing does. App screens only; never widgets, the watch or the Live Activity. |
| **The wobble** | Until `TAP_HOLD_SECONDS` = 1.4 s after the tap the glyph's bob runs `TAP_BOB_RATE` = 2.5× faster (a 2.4 s period instead of 6 s; the same ±1.5 pt, scaled by `BOB_SCALE`) and it rocks ±`TAP_ROCK_DEGREES` = 3° about its waterline center, a sine of `TAP_ROCK_PERIOD_SECONDS` = 0.8 s, added to the wave's tilt. Its strength (0 to 1, which scales the rock and the extra rate) rises linearly over the first `TAP_ATTACK_SECONDS` = 0.15 s, from whatever it was at the tap (0 for a first tap). Then both ease back over `TAP_EASE_SECONDS` = 0.6 s (ease-out, (1 − p)²): 2 s in all. The bob's phase is continuous (the rate is integrated), so nothing jumps at the start or the end. The buoy, which has no bob of its own, borrows the boat's for those 2 s. |
| **Only the tapped glyph** | Its x never changes: x belongs to the timetable ([§7](#7-ambient-motion-the-clock-is-running)). A minute step or cross-fade in flight carries on underneath. |
| **Repeat taps** | Restart the 2 s from the current pose: the rock and the bob carry on in phase, and the strength rises from where it had eased to (never snapping back to full). Nothing queues and nothing grows: ten taps look like one long wobble. |
| **With the ambient off** | Wave motion off, Low Power Mode, heat: the tap still gets its 2 s (the bob fades in and out with the same envelope). It is the rider's own gesture and it ends by itself. |
| **Hit target** | `TAP_TARGET_POINTS` = 44 pt square, centered on the glyph (the boat is 40 × 20, the buoy 11 × 18), clipped to the wave foot. It sits **under** every control: a button, link or row whose frame it overlaps always wins, and it never extends above the foot into the panel's text or buttons. Where two targets overlap, the nearer center wins. A tap that hits nothing does nothing, as today. |
| **Haptic** | One light tap per tap, where the device has one: iOS `UIImpactFeedbackGenerator(style: .light)`, Android `HapticFeedbackConstants.CONTEXT_CLICK` (so it follows the system's touch-feedback setting). None on Mac, iPad without a haptic engine, or the web. |
| **Splash sound** | Very quiet and short: at most 0.25 s, played at `SPLASH_GAIN` = 0.3 of the asset's level. At most one every `SPLASH_MIN_INTERVAL_SECONDS` = 1 s (a faster tap still wobbles and taps, silently). It follows the **silent switch and ringer mode** (iOS: an `.ambient` audio session, which also mixes under the rider's music without ducking it; Android: `USAGE_ASSISTANCE_SONIFICATION`, and only when the ringer mode is normal, never on vibrate or silent or in Do Not Disturb), and the app's existing sound setting: with **Default sound** set to **Quiet** there is no splash. No new setting. It never plays within `SPLASH_ALERT_QUIET_SECONDS` = 3 s of a leave alert sounding in the foreground, and never on the web board or the Mac menu-bar popover. |
| **The asset** | **Original, synthesized, never a download.** A small script (`web/brand/splash/synth.py`, Python standard library only, a fixed seed) writes `splash.wav` (44.1 kHz mono 16-bit): a 0.22 s burst of white noise, band-passed (high-pass 400 Hz, a low-pass falling from 6 kHz to 1.5 kHz), 4 ms attack, exponential decay (τ 50 ms), peak −12 dBFS. Committed with a `PROVENANCE.md` beside it, as [web/brand/horn/](../../../../web/brand/horn/PROVENANCE.md) does, and copied to the platforms by `make assets`. **Written, and heard by nobody yet.** The owner rejected synthesized horns as fake (2026-12-05), so **it must not ship until the owner has listened** on a real iPhone and Android phone; a licensed recording with its provenance, or the tap with the haptic only, is the fallback. On Apple the splash and the horn preview share one audio queue and session owner (`AppAudio`), and there is no splash while a preview sounds. |
| **Reduce Motion, Remove animations, `prefers-reduced-motion`** | **No wobble.** The haptic and the splash still play: they aren't motion, each follows its own system switch, and the tap still gets an answer. |
| **Screen readers** | Decorative. The track stays hidden from assistive tech: the targets are not accessibility elements, not focusable (keyboard, Switch Control, TalkBack), have no label, hint or action, and nothing is announced. With VoiceOver or TalkBack on, touches go to the screen reader, so the easter egg simply isn't there. |

### 17.2 The lingering departed boat

Today a boat sails off at `departsAt` and is gone in 0.7 s. Instead, for
`TRACK_LINGER_MINUTES` after it, the boat that left is still drawn on its
way out. The owner said "a minute or 3": **2 minutes is proposed**, one
named constant in each engine.

**Engine (built, pinned).** The linger is a timetable fact, so it is in
`track()`, not in a view timer:

```ts
interface TrackDeparting { sailingId: string; departedAt: number; lingerUntil: number }
interface Track { /* … */ departing: TrackDeparting[] }
```

- `departing` is every **usable** sailing with `departsAt ≤ now <
  lingerUntil`, in departure order; `departedAt = departsAt`
  (`retainUntil`), `lingerUntil = departedAt + TRACK_LINGER_MINUTES`.
  `[]` in `rest`. A cancelled sailing never sailed, so it never lingers.
- A lingering boat is **never in `boats`** (a departed boat is still never
  listed there), never takes the boarding label, and is never in
  `panelSpoken`. It has no phase, no minutes and no reach class.
- **It never delays the next boat.** The answer, the primary, the buoy and
  every step are exactly what they were without it: the next boat is the
  primary from the instant of departure (`boarding-ends-at-departure`).
- `nextChange` also counts each `lingerUntil`
  (`linger-last-millisecond`: 5:22:00.000, a millisecond before the
  headline's minute).
- It agrees with the rows: while it lingers, the rows' `departed` boat is
  the last of `departing` (build.mjs checks this, and that no lingering boat
  is also a row still in port).

**View (built on Apple, Android and the web board; revised 2026-12-06 after review).**
How it stays honest: the boat has left, and nothing may suggest it can
still be caught. The first build drew it at full opacity, drifting 0.1 pt a
second, so for most of a minute it read as an outline boat at the berth
(which is also how a boat past your leave time that is still in port is
drawn). **The whole window is now its exit:** it is dimmed from the turn
on, and open water shows between it and the pier within two seconds.

| Rule | Value |
|---|---|
| **Shape** | An **outline, never solid** (never yellow in Woodstock), **mirrored** so its bow points away from the pier, with no speed dash. It is the only boat facing away from the dock. |
| **Opacity** | Never above `LINGER_OPACITY` = 0.55, from the turn to the end. It is the one boat on the track drawn dimmed, and only ever on its way out: a boat in port is never dimmed ([§12](#12-not-doing)). |
| **Words** | None. No label, no time, no boarding status, nothing spoken. The rows already say `departed · arrives 5:45`. |
| **At `departedAt`** | The boarding label fades (200 ms) and the boat cross-fades into the dimmed, mirrored outline over `LINGER_TURN_SECONDS` = 0.6 s, already pulling away. No flip animation, no spin. |
| **Where it goes** | Out to open water, the way it now faces. `s` seconds after `departedAt` its center is `drift × (1 − (1 − min(1, s / LINGER_DRIFT_SECONDS))³)` away from `xDock`, with `LINGER_DRIFT_SECONDS` = 4 (an ease-out: 58 % at 1 s, 88 % at 2 s, all of it at 4 s) and `drift = min(LINGER_DRIFT_POINTS = 18, xDock − (buoyX + TRACK_PASS_GAP))`, floored at 0: 18 pt on a wide panel or with no buoy, 13.67 pt at 358 pt in the demo, 7 pt at 288 and 308 pt. Then it holds there. Read from the injected clock, riding the wave and bobbing like any outline boat. **It never passes behind or beyond the pier** (the owner's pose 2 stands: the deck runs to shore). |
| **How it ends** | Its opacity is `LINGER_OPACITY × min(1, (lingerUntil − now) / LINGER_FADE_SECONDS)` with `LINGER_FADE_SECONDS` = 60: it holds 0.55 for the first minute, fades linearly over the second, and is gone at `lingerUntil`. |
| **Priority** | The lowest. At most one is drawn (the latest departure), behind every listed boat, and not at all when a drawn boat is within `TRACK_OVERLAP` of anywhere on its way (`linger-beside-the-next-boat-in`). It is not tappable. |
| **With no outline drawn for it** | The departed boat fades where it is over `LINGER_HIDDEN_FADE_SECONDS` = 0.2 s (the next boat in is beside the berth, or the turn's moment passed more than `SAIL_OFF_WINDOW_SECONDS` ago). **It never sails off toward the pier**: the linger replaces the sail-off for every sailing in `track.departing`, on both platforms. |
| **Back from the background, or opened mid-window** | It is wherever the clock puts it, with no replay of the turn: the outline is simply there (it fades in over 200 to 300 ms with the rest), already turned, including at the very instant of departure when there is no boat to cross-fade from. After `lingerUntil` it is not there. |
| **Wave motion off, Low Power Mode** | The linger stays (it follows the timetable, like a step); only its bob stops. |
| **Reduce Motion** | No turn, no drift, no fade: the mirrored outline stands still at its full drift offset at `LINGER_OPACITY` and is gone at once at `lingerUntil` (a 200 ms cross-fade with Prefer Cross-Fade Transitions). |
| **Screen readers** | Hidden, like the rest of the track. |

`motion.playful.lingerPoses` pins the pose at 0, 1, 2, 4, 60, 90 and 105 s;
all three platforms' tests read it.

Fixtures: the scenario `departed-lingers-on-the-track` (with its rows) and
the cases `linger-one-second-before-departure`,
`boarding-ends-at-departure` (the instant of departure),
`linger-one-minute-after`, `linger-last-millisecond`, `linger-ends`,
`linger-after`, `linger-beside-the-next-boat-in`, `linger-last-boat`,
`linger-never-for-a-cancelled-sailing`, `linger-rests-with-the-track` and
`linger-woodstock`.

**For the owner:** is 2 minutes right; should the boat head out to open
water (as written) rather than past the pier; is the dimmed, quick
pull-away the right way to say "gone" (the alternative is a plain fade from
departure); is the quiet 0.6 s cross-fade enough of a "turn", given that the
panel loses a line at the same instant; is the wobble (±3°, ±1.5 pt, 2 s)
big enough to notice under a fingertip; and does the synthesized splash
pass by ear, at this level (it is about 24 dB under the horn).
