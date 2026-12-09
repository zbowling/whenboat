# Track continuum: spec draft (recommended direction)

**Status: superseded.** Approved 2026-12-08 and promoted to
[`../../../track-continuum.md`](../../../track-continuum.md), which answers
question A and is the spec to build from. Kept as the record of the study;
the draft as written follows.

This is the stable rail from
[`../stable-rail/`](../stable-rail/README.md) with the grafts and fixes the
design review picked ([`../README.md`](../README.md#the-review)). It would
amend the track spec,
[`../../motion/spec-draft.md`](../../motion/spec-draft.md) (revision 2,
itself a draft). The interactive study is [`index.html`](index.html). Its
times are illustrative: SF Ferry Building to Alameda Seaplane Lagoon at
4:35, 5:20, 6:05, 7:00 and 7:45, a 33 min walk, an 11 min bike ride, a
14 min drive, or 24 min by bus or another way, each plus 5 min margin.
Nothing here has been tried on a device or in the other five languages.

Owner request (2026-12-08), in short: when switching Walk, Bike, Drive and
Bus or another way, boats shouldn't disappear and reappear. Show all the
boats in a continuum, with the one you're going for lit up and the buoy
sliding to your cut-off. A tap on any boat or the buoy says which boat it is
and why it looks the way it does (including dashed: missed, boarding or
departed). Give the boats an identity that survives a mode switch.

## 1. The model in one paragraph

The wave is a **ruler of time that never depends on the mode**. Every
usable sailing within the window W sits where its timetable puts it: its
bow is at "minutes until it reaches the pier" on a fixed linear scale, and
it steps one minute toward the pier each minute, as it does today. The
**buoy is your cut-off** for the way you're getting there: `T_eff − B`
minutes before the pier, which depends on the mode and not on the clock.
Switching modes moves **only the buoy** (a 600 ms slide). As the buoy
crosses a boat, that boat changes its look, and the light hops to the first
boat still behind the buoy. No boat appears, vanishes or moves because of
a mode switch. The gap between the lit boat's bow and the buoy **is** the
countdown: at `Leave in 13 min` the bow is 13 minutes of rail short of the
buoy, and at `Leave now` it touches the float.

## 2. The track model

### 2.1 Which sailings

`track.boats` lists every **usable, same-day** sailing in the direction
shown whose `departsAt + TRACK_LINGER_MINUTES > now` and whose
`minutesToDock < W`, plus the **first** sailing at or beyond W (parked at
the rail's start). Cancelled sailings are never listed. A delay moves a
boat only through `effectiveDeparture`, in minute steps, as today. Missing
data is never drawn as an empty sea: `rest` stays as it is.

| Role | Rule | Was |
|---|---|---|
| `primary` | `answer.primary` (the boat the number is for). Exactly one, or none | same |
| `later` | catchable (`leaveBy ≥ now`), after the primary. The first one carries `next: true` | `next` only; others were dropped (reverses Q17) |
| `pastLeave` | `leaveBy < now < departsAt`, with `reach` (`tight`, `cannot` or null) and `phase` (`approaching`, `boarding`) | same, now always listed |
| `departed` | `departsAt ≤ now < departsAt + TRACK_LINGER_MINUTES` | was `departing[]`, untappable (reverses §17.2) |
| `parked` | the first sailing with `minutesToDock ≥ W`; drawn at the rail's start until it enters W | new |

Membership is **time only**. The rider's mode changes each boat's role, and
so its look and caption, never whether it is listed.

### 2.2 The window W (per route and plan, never per mode)

```
h       = typicalHeadwayMinutes: median gap between today's sailings in this direction (engine, pinned)
T_slow  = the largest T_eff (access + margin [+ parking] [+ line]) among the modes the picker offers
M_slow  = T_slow − B
want    = min(150, max(60, ceil10(T_slow + 20), ceil10(2.5 × h)))
fit     = floor10(h × 174 / 44)          174 pt: xBerth − xStartBow at the narrowest panel (288 pt)
floor   = ceil10(M_slow + 10)            the slowest mode's buoy keeps room on the rail
W       = max(floor, min(want, fit))
```

- Alameda (h 45, T_slow 38): want 120, fit 170, floor 40, so **W = 120**:
  2.0 pt/min at 358 pt and 1.45 pt/min at 288 pt. 45-minute headways sit
  91 pt and 65 pt apart.
- The study's dense timetable (every 15 min): want 60, fit 50, floor 40,
  so **W = 50**. Boats one headway apart sit 52 pt apart at 288 pt and
  never collide while both are moving.
- Because `T_slow` covers every offered mode, **no mode switch rescales the
  rail**. Editing the bus time or the margin is a plan change and
  cross-fades the whole rail (200 ms), as a terminal switch does.

### 2.3 Positions

```
lin(m)  = xBerth − (min(m, W) / W) × (xBerth − xStartBow)    xBerth = width − 53, xStartBow = 61
bow(s)  = lin(minutesToDock(s))                               on the headline's minute grid (spec §2.2)
buoyX   = min(lin(M) + 6, xBerth − 8)        M = T_eff − B    +6: the bow touches the float at Leave now
```

- **Catchable** bows (primary, later) are `min(bow, buoyX − 6)`. This only
  bites while the buoy is clamped near the pier (bike: M = 6), by at most
  about 2 pt.
- **Past leave** boats keep `lin(m)`. For about 20 minutes after its
  leave-by, a missed boat's hull overlaps the buoy (02, 06). The buoy is
  drawn **in front** of missed and departed boats on a 3 pt `panel` halo,
  and the dashed hull shows on both sides of it. (Owner question A.)
- **Departed** (the fix for the review's defect b): the boat **sails on
  past the berth, under the pier**. Its bow goes to `xBerth + 42` on the
  departure step (a 1.2 s glide) and drifts to `xBerth + 52` over its 2
  minutes, at 55 %, then 32 %, drawn under the deck and pilings. Its stern
  then clears any buoy (the buoy never passes `xBerth − 8`), so a boat that
  has left can never sit on the catchable side. It never sails back across
  the water, which also ends today's mirrored "turned away" pose (10).
- **Parked:** `lin(W)` (center 42). It doesn't move until it enters W.
- **Buoy hidden** when there is no primary or `M ≤ 0` (`T_eff ≤ B`), as
  today. With a primary whose own boarding has begun, the caption carries
  the leave-by.

### 2.4 Crowding (overlap rule)

Glyphs are placed in priority order: primary, the boarding boat, later
(soonest first), past leave (latest first), departed, parked. A hull whose
center is within `TRACK_OVERLAP` = 44 pt of a placed hull doesn't get a
hull. Instead:

- A `later` or `pastLeave` boat becomes a **bead** (r 3 dot on the
  waterline; a dashed ring when past leave) whose right edge is its bow, so
  it stays in its own time place. It needs 24 pt from any hull center and
  10 pt from another bead, otherwise it isn't drawn.
- A crowded **parked** boat waits as a bead at the rail's very start
  (x = 16): "more boats later" (18).
- The primary is never a bead. A departed boat that collides isn't drawn.

**Known limit (dense routes with a boarding phase).** A boat holds the
berth for B = 10 minutes, so on a 15-minute headway the next boat comes
within 5 minutes of rail of it (17 pt at 288 pt). For those 5 minutes the
next boat isn't drawn (16, 17), although its row is still there. This
comes from time alone and never from a mode switch. Woodstock's shuttle has
no boarding phase (B = null), so the case doesn't arise there. Owner
question F.

### 2.5 Identity across mode switches

The view key is `sailingId` (as today). For a given instant, x and the
drawn set are the same in every mode. Only `buoyX`, each boat's `look`,
the primary and the captions change. The one exception is the overlap
rule's tie-break, which puts the primary first. It can change which of two
boats closer than 44 pt gets the hull. While both boats are moving, that
only happens on gaps shorter than W × 44 / 174 minutes at 288 pt (30 min
at Alameda's W = 120), which `fit` keeps out of a route's typical service;
near the berth, the boarding hold (below) can still cause it.

## 3. States and looks

| State | Look | Where |
|---|---|---|
| **Your boat** (`primary`) | The mark: solid `ink`, `blue` speed dash. Exactly one | Behind the buoy; bow at the float at Leave now |
| **Later option** | Outline: `panel` fill, 1.5 pt `ink2` solid stroke | Further back |
| **Not for you any more** (`pastLeave`, incl. likely boarding) | The same outline, **dashed** (2.5 on, 2 off) | Past the buoy, up to the berth |
| **Departed** | The dashed outline, 55 % then 32 % | Past the berth, under the pier |
| **Crowded** | Bead (later) or dashed ring (past leave) | Its own time place |
| **Buoy** | Lamp buoy, `ink`, 3 pt `panel` halo | `buoyX` |

- **Dashed means "not for you any more"**, which is how the owner reads it.
  This reverses Q14, where dashed meant a confident `cannot` and only with
  location. The `tight`/`cannot`/unknown difference moves into the
  caption's words.
- Nothing relies on colour or opacity alone. Solid, outline, dashed, bead
  and ring are distinct shapes, and the departed boat's place under the
  pier is unique.
- **Woodstock:** the lit boat is the one yellow boat. Later boats use the
  existing 70 % later-sailing mark, and past-leave boats the dashed `ink2`
  outline.

## 4. Motion

| Event | Motion | Reduce Motion |
|---|---|---|
| Minute step | Every boat steps one minute, 1.2 s glide (unchanged). The buoy stays still | Jump |
| Leave-by passes | The lit boat goes solid to dashed and the next one outline to solid, 600 ms cross-fade (today's role switch) | 200 ms cross-fade |
| **Mode switch** | **The buoy slides 600 ms, ease-in-out (sine).** Each boat it crosses changes its look over 250 ms, starting 125 ms before the buoy reaches its bow. **The light hops in one beat:** the old and new lit boats change together, at the crossing of whichever of them the buoy passes (the midpoint, if neither). The headline cross-fades 200 ms. No boat moves (03a, 03b, 03c) | The buoy fades in at its new place (200 ms), and the looks cross-fade together over 200 ms (19) |
| Departure | Glides past the berth under the pier (1.2 s), drifts 10 pt over 2 min, then fades | Placed, then fade |
| A sailing enters W | It starts stepping from the parked place; a new parked boat fades in at the start, 300 ms | 200 ms |
| Tap | The glyph wobbles 2 s (§17.1 numbers) with one light haptic. The caption and its tie fade in over 200 ms | No wobble; haptic stays; caption 200 ms |
| Caption re-words (mode switch while shown) | Text swaps with a 250 ms fade from 25 % | Instant swap |
| Ambient | Drift and bob unchanged, only while the answer is current | Off |

The mode picker's "Motion: None" (docs/design/mode-picker.md) gains one
exception: the buoy slide and its crossings. The choreography rule (the
light hops when the buoy crosses the old or new primary) is pinned in the
`motion` fixtures, like `drawOrder`, so all three platforms agree.

## 5. The tap caption

### 5.1 Behaviour

- **Targets:** every drawn glyph (hull, bead, the departed boat) and the
  buoy. A tap goes to the nearest one along the track within 36 pt, across
  the whole foot height (at least 44 pt / 48 dp), and sits under every
  control. A tap on open water dismisses the caption.
- **Where:** in the reserved lane under the wave, centred under its glyph
  and clamped to a 16 pt inset. It is tied to the glyph by a 1 pt `ink2`
  hairline with a 1.5 pt-radius dot at the glyph end. The tie follows the
  glyph's bob.
- **Lifetime:** 4 s, then a 200 ms fade. A second tap on the same glyph
  dismisses it, and a tap on another glyph replaces it.
- **It follows its sailing.** If the mode changes while it shows, the
  caption re-words for the same sailing and restarts its 4 s (11-before:
  `5:20 ferry · your boat · leave by 5:01`; 11-after:
  `5:20 ferry · can't walk there in time`).
- **Row echo:** while it shows, that sailing's row gets an 8 % `blue` wash.
- **Pointer hover (Mac, web):** resting 300 ms on a glyph shows its
  caption with no wobble. It hides when the pointer leaves, and a click
  pins it like a tap. There is no scrub or drag-to-peek in v1.
- **Lane height:** reserved at the widest caption this plan can show (every
  boat state, and the buoy in every offered mode), measured at the current
  width and text size, in the rider's language. A tap, a mode switch or a
  minute step therefore never moves the rows. The engine pins
  `track.captionWidest` per language (the widest boat caption, with the
  widest times), like today's `LANE_WIDEST_LABEL`, and the UI measures it
  together with this plan's buoy captions. In English it is one line at
  390 pt, and two at 320 pt (the bus buoy caption wraps) and at largest
  text (capped at AX2 like the You line).
- **Lane sharing:** while a caption shows, the resting `⚠ Likely boarding`
  label hides. The berth boat's caption carries the same words.

### 5.2 Strings (engine output, invariant 2)

New: `track.marks[]`, in accessibility order, each with
`{ sailingId | "buoy", caption: { title, status }, spoken }`, plus
`track.groupLabel` and `track.captionWidest`. They are in en, es, zh-Hant,
zh-Hans, tl and vi, and in 12 and 24 h. Visible strings use the row clock
style (no AM/PM); spoken strings use the spoken clock. The vehicle noun
follows the route (`ferry`, Woodstock `shuttle`). English:

| Case | Title | Status | Spoken |
|---|---|---|---|
| Primary | `5:20 ferry` | `your boat · leave by 5:01` | `5:20 PM ferry. Your boat. Leave by 5:01 PM.` |
| Primary at Leave now | `5:20 ferry` | `your boat · leave now` | `5:20 PM ferry. Your boat. Leave now.` |
| Primary, likely boarding | `5:20 ferry` | `your boat · likely boarding` | `5:20 PM ferry. Your boat, likely boarding. Leave by 5:12 PM.` |
| First later (`next`) | `6:05 ferry` | `next option, leave 5:46` | `6:05 PM ferry. Next option. Leave at 5:46 PM.` |
| Later | `7:00 ferry` | `leave 6:41` | `7:00 PM ferry. Leave at 6:41 PM.` |
| Past leave, no reach (typed time, bus or another way) | `5:20 ferry` | `past your leave time` | `5:20 PM ferry. Past your leave time.` |
| Past leave, reach `tight` | `5:20 ferry` | `might make it if you leave now` | `5:20 PM ferry. Past your leave time. You might make it if you leave now.` |
| Past leave, reach `cannot` | `5:20 ferry` | `can't walk there in time` (`bike`, `drive`) | `5:20 PM ferry. You can't walk there in time.` |
| Likely boarding, past leave | `4:35 ferry` | `likely boarding` · `likely boarding · might make it` · `likely boarding · can't make it` | `4:35 PM ferry. Likely boarding.` + ` Past your leave time.` / ` You might make it if you leave now.` / ` You can't walk there in time.` |
| Departed | `4:35 ferry` | `departed` | `4:35 PM ferry. Departed.` |
| Bead | as its boat | as its boat | as its boat |
| Buoy | `Leave by 5:01` | `Drive 14 min + 5 min margin` | `Your leave-by, 5:01 PM, for the 5:20 PM ferry. Drive 14 minutes, plus 5 minutes' margin.` |
| Buoy, bus or another way | `Leave by 4:51` | `24 min to the terminal + 5 min margin` | `… 24 minutes to the terminal, plus 5 minutes' margin.` |
| Group | — | — | `Today's boats on the timetable. Their places aren't tracked.` |

- The buoy's status is the commute-window footnote form
  (`footnote.mode.*`, then ` + {n} min parking`, ` + {n} min line`,
  ` + {n} min margin`, all existing segments). The bus or another way form is
  `footnote.toTerminal` (`toDock` on Woodstock). It is the plan, not the
  location estimate's `from here` wording, so it stays one line at 390 pt.
- Reuse: `can't walk there in time` is `row.cannot.*`. `might make it if
  you leave now` is new; `note.mightMake` has the same sense.
- **Never used:** `approaching`, `arriving`, `at the dock`, `on its way`,
  `live`, `on time`, `location`, and `you'll miss it`. The last is the
  owner's own phrase, but it is stronger than the data: a delay could still
  save you, and the engine never promises a miss.
- `cannot` appears only where the engine's reach class is a confident
  `cannot`. (The study stands this in with "3 minutes after a location
  leave-by", and the engine's band rule replaces it.)

## 6. Accessibility

- **The track stops being hidden.** It becomes a group labelled
  `track.groupLabel`, with one element per drawn glyph **in departure
  order, and the buoy right after its boat** (matching the rows). Each
  label is the spoken caption, and activating an element shows the visible
  caption (nothing is announced, since the label already said it).
  - Apple: a plain element with the button trait, no hint.
  - Android: a semantics node with `Role.Button` and `contentDescription`,
    merged.
  - Web: a transparent `<button>` over each glyph with `aria-label`, a
    roving tabindex (one Tab stop), Arrow Left/Right by place, Home/End,
    Enter/Space to show, Esc to dismiss. The study builds exactly this.
- **Targets** are 44 × 56 pt (48 dp on Android). There are at most 5 or 6
  elements.
- **Nothing is carried by motion.** The end state's shapes show the light
  hop and the buoy slide. With Reduce Motion the states are the same, with
  200 ms cross-fades, and the caption names its sailing.
- **Contrast** is unchanged (`ink2` on `panel` 5.1:1 light, 6.6:1 dark).
  The hairline is `ink2`. The caption title is `ink`.
- **Largest text and 320 pt:** the glyphs don't scale, and the lane holds
  the wrapped caption (14, 15).
- **Verbosity:** this adds four or five swipe stops above rows that say
  similar things. Owner question C.
- Widgets, the watch, the Live Activity, the menu-bar label and Android's
  tile and notifications keep today's static track.

## 7. Per-platform changes

**Engine (all three).** Swift
`apple/WhenBoatKit/Sources/WhenBoatKit/Track.swift`, Kotlin
`android/core/src/main/kotlin/dev/whenboat/core/engine/Track.kt`,
TypeScript `web/src/lib/engine/track.ts`; strings in
`web/src/lib/engine/catalog.ts` and its Swift and Kotlin twins:

1. Roles `later` (with `next`), listed `departed`, and `parked`, with
   membership as in §2.1.
2. `typicalHeadwayMinutes` and the W rule in §2.2 (replaces
   `trackWindowMinutes(typed T)`).
3. `trackLayout`: x = `lin(m)` only. Drop the piecewise `leaveX`/`passX`
   poses (`TRACK_LEAVE_GAP`, `TRACK_PASS_GAP`) and the rescale cross-fade.
   Add the buoy clamp, catchable hold, departed-past-the-berth, beads and
   the new overlap priorities.
4. `look` per mark (`solid | outline | dashed | gone | bead | ring`).
5. `track.marks[]` captions and spoken sentences, `groupLabel` and
   `captionWidest`, in 6 languages and 12/24 h.

**Apple** (`WhenBoatUI`): `TrackScene.swift`, `TrackDrawing.swift` (bead,
ring, departed under the pier, buoy halo 3 pt, draw order with the buoy in
front of missed and departed), `TrackFoot.swift` (the caption lane, tie,
hit-testing, accessibility elements), `TrackMotion.swift` (crossing-timed
looks, the light hop), `TrackPlay.swift` (tap now shows a caption; departed
is tappable), and `onContinuousHover` on Mac. Tests:
`TrackDrawingTests`, `TrackMotionTests`, `TrackPlayTests`,
`TrackLingerTests`, and the UI test `apple/WhenBoatUITests/TrackTests.swift`.
There, `testTappingTheBoatAndBuoyChangesNothing` becomes a caption test,
and a VoiceOver-order test is added. Check the layout on the Mac popover
(308 pt) and iPad (448 pt). Run `make apple-project` for any new file.

**Android** (`android/app/src/main/kotlin/dev/whenboat/app/ui/`):
`TrackModel.kt`, `TrackRules.kt`, `TrackMotion.kt` (`relaid` no longer
fires on a mode change), `TrackPlayful.kt` and `TrackFoot.kt` (semantics
nodes, the caption lane, `CONTEXT_CLICK` haptic). Tests: `TrackTapTest`
asserts the caption; `TrackModelTest`, `TrackMotionTest`; and
`TrackScreenshotTest` at 288 dp and largest font, plus the Woodstock
screenshot test.

**Web board**: `web/src/lib/client/track-foot.ts` and `track-motion.ts`.
The web builds the animated track for the first time (today it keeps the
static foot). It gets buttons, roving tabindex, hover and the caption lane.
CSP stays `'self'`: set positions through SVG attributes and CSSOM, with no
inline styles. `web/e2e/track.spec.ts` gets the tap, keyboard and
mode-switch cases.

**Docs if approved:** the track spec §1, §2.2 to §2.4, §3.1, §5, §6, §17.1,
§17.2; `docs/design/motion-accessibility.md` (the tap now carries
information, and the track isn't hidden); `docs/design/mode-picker.md`
("Motion: None"); `docs/surfaces.md`; `docs/design/tokens.md` (the looks).

## 8. Fixtures to add (`service/fixtures/build.mjs` first, then `make fixtures`)

Write these in `service/fixtures/track/cases.json` by hand, never generated
from an implementation:

1. **Mode invariance.** For the same instant (4:48) in Walk, Bike, Drive and
   Bus or another way, assert identical `sailingId` sets and x at 288, 308,
   358, 398 and 448, with only `buoyX`, `look`, the primary and the
   captions differing.
2. **Window.** `typicalHeadwayMinutes` and W for Alameda (45 → 120), a
   15-minute route (→ 50), and a plan edit that changes `T_slow`.
3. **Buoy clamp.** Bike (M = 6) at 288 and 358, with the catchable hold
   ≤ 2 pt.
4. **Missed under the buoy.** Walk at 4:48: the 5:20 dashed, at `lin(m)`,
   overlapping the buoy, with the buoy drawn in front.
5. **Departed.** Drive at 4:36: the 4:35 past the berth with its stern
   clear of the buoy, tappable, caption `departed`. Also at 4:37:59.999 and
   4:38.
6. **Boarding with each reach.** 4:30 walk (`cannot`), a short-walk plan
   (`tight`), and the bus with no reach.
7. **Leave now.** Drive at 5:01: the bow at the float, caption
   `leave now`.
8. **Crowding.** The dense route at 288 and 4:48 (the boarding hold drops
   the 5:05), and the parked bead at 5:01 (Alameda drive, 358).
9. **Captions.** Every row of §5.2 in 6 languages × 12/24 h, with
   `captionWidest` per language.
10. **Accessibility order.** Departure order with the buoy after the
    primary, for no primary (no buoy), for the primary boarding, and for a
    departed boat present.
11. **Motion.** The light-hop timing rule for Drive→Walk and Walk→Drive
    (the hop at the old primary's crossing), and the case where neither
    boat is crossed.
12. **Woodstock.** The shuttle at 288 (B = null, no bunching), with
    `shuttle` captions.

## 9. Open questions for the owner

- **A. A missed boat under the buoy** for about 20 minutes after its
  leave-by. Keep time-only (this draft), or adopt the focus window's
  one-boat pass gap? The pass gap moves a boat on a mode switch, which is
  what you objected to.
- **B. `B = 10`** (boarding starts about 10 min before departure) is still
  unverified, and dense-route bunching (F) depends on it.
- **C. Screen reader verbosity:** one element per boat (this draft),
  a single adjustable element, or keep the track hidden because the rows
  already say it?
- **D. The dashed remap (Q14):** dashed now means "not for you any more"
  (past leave, boarding), with `can't` and `might` in the caption. OK?
- **E. The bigger window (W = 120 at Alameda):** the lit boat creeps at
  1.45 to 2 pt a minute instead of about 4. It's calmer, but less of a
  visible countdown. The bow-to-buoy gap and the number carry it.
- **F. Dense routes with a boarding phase** drop the next boat for the 5
  minutes it closes on the boarding boat (§2.4). Acceptable, or shorten the
  berth hold on short headways?
- **G. The departed boat under the pier** replaces today's mirrored
  "pulls away" linger. Does it read as "it left", and is 32 % too faint?
- **H. The line allowance** (stable rail risk D): with a per-sailing
  boarding line, a later boat without a line can sit on the wrong side of
  the buoy by up to the line's minutes. Its look and caption are right, but
  its place isn't.
- **I. Implied tracking.** More boats moving together looks more like a
  traffic map. The mitigations: the group label says their places aren't
  tracked, no boat moves faster than the clock, a parked boat reads as a
  queue, and no word says approaching or arriving. Worth a look on a device.
- **J.** None of this has been tried on a device or in es, zh-Hant,
  zh-Hans, tl or vi. Native review is needed for the short status
  fragments, and the lane height in zh and vi.
