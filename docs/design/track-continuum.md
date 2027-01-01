# The track continuum (the stable rail)

**Status: built on every platform for 1.1.** Open question A is answered
(below). Questions B to J are open:
each is built with the default this spec names, and listed in
[Owner questions](#owner-questions-b-to-j). The study it comes from is
[`studies/track-continuum/`](studies/track-continuum/README.md), with its
interactive page and screenshots in
[`recommended/`](studies/track-continuum/recommended/index.html). This spec
replaces that folder's `spec-draft.md` (kept as the record of the study) and
amends the track spec, [`studies/motion/spec-draft.md`](studies/motion/spec-draft.md)
(§1, §2.2 to §2.4, §3.1, §5, §6, §17.1 and §17.2).

**What's built.** The engine (TypeScript, Swift and Kotlin) and its
fixtures, `service/fixtures/track/continuum.json`, and every answer panel
that draws the track, each with the caption lane, the captioned row's wash
and the group of elements:

| Panel | Where it's documented |
|---|---|
| WhenBoat on iPhone, iPad, the Mac window and the menu-bar popover; Woodstock on iPhone and iPad (hover and the keyboard on the Mac) | [../platforms/apple.md](../platforms/apple.md#boat-progress-the-answer-panels-track-iphone-ipad-mac) |
| WhenBoat and Woodstock on Android phones | [../platforms/android.md](../platforms/android.md#the-track-boat-progress) |
| The web board's foot (hover and the keyboard) | [../platforms/web.md](../platforms/web.md#the-track-the-stable-rail-on-the-panels-foot) |

Every panel draws `continuum()` and `continuumLayout()` and still takes the
resting `Likely boarding` label and the panel's spoken label
(`panelSpoken`) from `track()`. The old layout (`trackLayout()`, its
constants and the `layout` and `motion.playful.lingerPoses` groups of
`track/cases.json`) is removed from all three engines and the fixtures.
`track()` keeps its boats (pinned per scenario in `track/cases.json`): they
are what its `Likely boarding` label is chosen from, and no panel draws
them. `track/cases.json` `windows` stays: it pins `trackWindowMinutes`, the
Live Activity bar's window. Widgets,
the watch, the Live Activity, the menu-bar label, Siri and Android's tile,
live countdown and notifications keep today's static foot. whenboat.com's
hero clock has no track. The haptic and the splash are the apps' only.

**Not checked on devices.** Each panel ran in its own tests (Swift package
renders and iPhone simulators, Robolectric and Roborazzi with one emulator
look on Android, Chromium on the web). TalkBack and VoiceOver themselves,
the haptic, the splash by ear, right-to-left, Safari and Firefox, and the
lane in zh and vi at the largest text are not run anywhere.

The request, in short: when switching Walk, Bike, Drive and
Custom time, boats shouldn't disappear and reappear. Show all the
boats in a continuum, with the one you're going for lit up and the buoy
sliding to your cut-off. A tap on any boat or the buoy says which boat it is
and why it looks the way it does (including dashed: missed, boarding or
departed). Give the boats an identity that survives a mode switch.

## 1. The model in one paragraph

The wave is a **ruler of time that never depends on the mode**. Every
usable sailing within the window W sits where its timetable puts it: its
bow is at "minutes until it reaches the pier" on a fixed linear scale, and
it steps one minute toward the pier each minute. The **buoy is your
cut-off** for the way you're getting there: `T_eff − B` minutes before the
pier, which depends on the mode and not on the clock. Switching modes moves
**only the buoy** (a 600 ms slide). As the buoy crosses a boat, that boat
changes its look, and the light hops to the first boat still behind the
buoy. **No boat appears, vanishes or moves because of a mode switch, at any
instant** (§3.5 says exactly how, and names the one case where your own boat
is drawn differently). The gap
between the lit boat's bow and the buoy **is** the countdown: at `Leave here in
13 min` the bow is 13 minutes of rail short of the buoy, and at `Leave now`
it touches the float.

## 2. Decisions

- **A (answered 2026-12-08): a missed boat keeps its own time.** Positions
  are time only. A boat whose leave-by has passed stays at `lin(m)` even
  while its hull overlaps the buoy (for about 20 minutes after its leave-by
  at Alameda's W). The buoy is drawn **in front** of missed and departed
  boats on a 3 pt `panel` halo, and the dashed hull shows on both sides of
  it. A mode switch never moves a boat: the focus window's pass gap is not
  used, and nothing holds a catchable boat back at the buoy (2026-12-09: an
  earlier build held a catchable bow at the float, which moved it by up to
  5.3 pt on a switch to Bike).
- Dashed means **"not for you any more"** (past your leave time, including
  likely boarding). `tight` and `cannot` are in the caption's words (D).
- The departed boat **sails on past the berth, under the pier**; it never
  sails back across the water (G).
- W is per route and plan, never per mode (E).
- A crowded boat becomes a **bead in its own time place**; a crowded parked
  boat waits as a bead at the rail's start (F).
- `you'll miss it` is never said: a delay could still save you, and the
  engine never promises a miss.

## 3. The engine

Pure: `continuum(answer, board, plan, here, now, clock, lang, noun,
slowestMinutes) → Rail`, beside today's `track()` in
`web/src/lib/engine/track.ts`, `apple/WhenBoatKit/Sources/WhenBoatKit/Track.swift`
and `android/core/src/main/kotlin/dev/whenboat/core/engine/Track.kt`. Every
rule below is pinned by `service/fixtures/track/continuum.json`.

### 3.1 The window W

```
h       = typicalHeadwayMinutes(board, date): the lower median of the gaps, in whole minutes,
          between the distinct scheduled departures (any status) of `date`'s sailings on the board;
          null with fewer than two. date = today at the terminal (never the primary's, which is the mode's).
T_slow  = max(slowestMinutes ?? 0, plan.accessMinutes + plan.marginMinutes)
          slowestMinutes: the largest T_eff (access + margin [+ parking] [+ line]) among the modes
          the picker offers, from the platform; absent (no mode row, or Woodstock): the plan's own.
B_W     = the smallest boarding lead (null as 0) among `date`'s sailings; 0 with none
want    = min(150, max(60, ceil10(T_slow + 20), ceil10(2.5 × h)))      (no h: no headway term)
fit     = floor10(h × 174 / 44)          174 pt: xBerth − xStartBow at the narrowest panel (288 pt)
floor   = ceil10(T_slow − B_W + 10)      the slowest mode's buoy keeps room on the rail
W       = max(floor, min(want, fit))     (no h: max(floor, want))
```

- Alameda (h 45, T_slow 38): want 120, fit 170, floor 40, so **W = 120**:
  2.0 pt/min at 358 pt and 1.45 pt/min at 288 pt.
- A 15-minute route: want 60, fit 50, floor 40, so **W = 50**.
- A cancelled sailing still counts in h, so a cancellation never rescales
  the rail. Because `T_slow` covers every offered mode, no mode switch
  rescales it either. Editing the bus time or the margin is a plan change
  and cross-fades the whole rail (200 ms), as a terminal switch does.

### 3.2 Which sailings, and their roles

`mode` is `rest` (no boats, no marks, no buoy) for expired, unverified, and
a leave answer whose board coverage is unknown, as today. Otherwise every
**usable** sailing with `now < departsAt + TRACK_LINGER_MINUTES` (2) is a
candidate, in departure order, with `departsAt = retainUntil`. A candidate
that hasn't departed is listed only if it is **today's** as the answer
counts it: it departs today at the terminal, or it is on today's service
date. That is time only, so every mode lists the same boats:

| Role | Rule |
|---|---|
| `departed` | `departsAt ≤ now`. `minutesToDock` 0, `minutesSinceDeparture` 0 or 1 |
| `pastLeave` | `leaveBy < now`, with `reach` (`tight`, `cannot` or null, the row's reach class) |
| `primary` | the answer's primary (leave, leave now and at the terminal only) |
| `later` | catchable, not the primary (so the answer has one). The first one after the primary has `next: true` |
| (not listed) | not today's, or catchable with no primary (no answer counts one today) |

`minutesToDock` is the boat's own whole minutes to the pier,
`floor((dockAt − now) / 1 min)`, clamped to 0…W. The primary's are the
headline's (its leave-by is its `dockAt` less whole minutes), so it steps on
the frame the number changes. A grid taken from the lit boat would shift
every other boat by a minute for part of each minute when the lit boat's
departure is off the minute (a fresh earlier estimate), and the lit boat is
the mode's, so the rail never uses one (2026-12-09).

Then the window: a non-departed boat whose `minutesToDock` is W or more is
listed only if it is the **first**
such boat, at `minutesToDock = W`; a `later` boat there takes the role
`parked`. A picked boat
([leave-time.md](../domain/leave-time.md#a-picked-sailing)) at W or more
takes that place, so the answer's boat is always on today's rail. The rest
wait their turn. A cancelled sailing is never listed; a
delay moves a boat only through `effectiveDeparture`. Membership is **time
only**: the mode changes a boat's role, look and caption, never whether it
is listed.

While the rider is [at the terminal](#at-the-terminal), `leaveBy` is the boat's
own departure for every boat that departs today, whatever boat is picked. So
only a boat still in port after its time is `pastLeave`, and it has no `reach`.
W still comes from the plan's own minutes (3.1), so arriving at the terminal
moves and rescales no boat.

`phase` is today's (approaching, boarding, atDock, departed). `look`:
`primary` solid, `later` and `parked` outline, `pastLeave` dashed,
`departed` gone.

### 3.3 The buoy

`buoyMinutes = M = (primary.dockAt − primary.leaveBy) / 1 min` (that is
`T_eff − B`), and null when there is no primary, `M ≤ 0`
(`T_eff ≤ B`: with a primary whose own boarding has begun, its caption
carries the leave-by) or `M ≥ W`. At the terminal a boat that departs today has
none: its `T_eff` is 0.

A boarding-line window adds no minutes (travel-time.md "Driver defaults"),
so `M` is the same for every boat of one plan: a boat is past its leave
time exactly when it is under the buoy. `invariance.sweeps` `line` pins
that a line window changes nothing on the rail.

### 3.4 Captions and spoken sentences (`marks`)

`marks[]`, in accessibility order: every listed boat in departure order,
with the buoy right after the primary. Each is `{ id (sailingId or "buoy"),
title, status, spoken }`. Visible times use the row clock (no AM/PM);
spoken times use the spoken clock. The noun follows the route (`ferry`,
Woodstock `shuttle`). Titles are the scheduled departure (`5:20 ferry`).

| Boat | Status | Spoken (after `5:20 PM ferry.`) |
|---|---|---|
| Primary | `your boat · leave by 5:01` | `Your boat. Leave by 5:01 PM.` |
| Primary, Leave now | `your boat · leave now` | `Your boat. Leave now.` |
| Primary, likely boarding | `your boat · likely boarding` | `Your boat, likely boarding. Leave by 5:12 PM.` (`Leave now.` in Leave now) |
| Later, `next` | `next option, leave 5:46` | `Next option. Leave at 5:46 PM.` |
| Later (and parked) | `leave 6:41` (`row.leave`) | `Leave at 6:41 PM.` |
| Past leave | `past your leave time` | `Past your leave time.` |
| Past leave, `tight` | `might make it if you leave now` | `Past your leave time. You might make it if you leave now.` |
| Past leave, `cannot` | `can't walk there in time` (`row.cannot.*`) | `You can't walk there in time.` |
| Likely boarding, past leave | `likely boarding`, `likely boarding · might make it`, `likely boarding · can't walk there in time` (`bike`, `drive`) | `Likely boarding.` then `Past your leave time.`, `You might make it if you leave now.` or `You can't walk there in time.` (`bike`, `drive`) |
| Departed | `departed` (`row.departed`) | `Departed.` |

The buoy: title `Leave by 5:01`; status the plan in the footnote's form,
with the primary's own minutes (`Drive 14 min + 5 min
margin`, `Drive 4 min + 12 min parking + 5 min margin`,
`24 min to the terminal + 5 min margin`, `8 min to the dock + 2 min
margin`). When the primary's leave-by comes from location, the minutes are
its basis and the mode is the location's (`Walk 21 min + 5 min margin`),
never the `from here` wording, so it stays one line at 390 pt. A held
estimate keeps its own way after its band is gone. When the drive figure or the
straight line sets the minutes, which the footnote says as `at least 95 min to
the terminal`, the buoy names no way: `95 min to the terminal + 5 min margin`.
The caller gives the engine no location then. Spoken:
`Your leave-by, 5:01 PM, for the 5:20 PM ferry. Drive 14 minutes, plus 5
minutes' margin.`

`groupLabel` is `Today's boats on the timetable. Their places aren't
tracked.` `captionWidest` is every boat caption this language and noun can
show, with the widest time (`12:58`): the view measures them, with this
plan's buoy captions, to reserve the lane. Never used: `approaching`,
`arriving`, `at the dock`, `on its way`, `live`, `on time`, `location`,
`you'll miss it`. All of it is in en, es, zh-Hant, zh-Hans, tl and vi (J).

#### At the terminal

While the rider is [at the terminal](../domain/commute-model.md#at-the-terminal),
today's boats on the track and in the rows say when they depart and arrive,
never when to leave, and none of them has a buoy. It goes by where the rider is
(`atFrom`) and by the day the boat departs, never by the answer. So it holds
whatever boat is picked, and when the last boat's time has passed and the panel
says `Past your leave time`.

| Boat | Status | Spoken (after `5:20 PM ferry.`) |
|---|---|---|
| Primary | the panel's headline: `Departs in 32 min`, `Departs at 4:35` from 3 hours out, `Departing now` in the last minute | `Your boat. Departs in 32 minutes.` |
| Primary, likely boarding | `your boat · likely boarding` | `Your boat, likely boarding. Departs in 8 minutes.` |
| Later, `next` | `arrives 6:30` (`arrival.row`) | `Next option. Arrives at 6:30 PM.` |
| Later (and parked) | `arrives 7:25` | `Arrives at 7:25 PM.` |
| Later, no arrival in the timetable | `Departs at 6:05` | `Departs at 6:05 PM.` |
| Past its time, still in port on a fresh late estimate | `arrives 5:45`, with no reach words | `Arrives at 5:45 PM.` |
| Departed | `departed` | `Departed.` |

- A boat that departs after midnight or on another day keeps the usual time and
  its words (`next option, leave 12:11`, `past your leave time`, or `might make
  it if you leave now` with an estimate from here), as its row does. Picked, the
  one after midnight keeps its buoy too. One of another day isn't on the track,
  so no boat there is lit.
- `Likely boarding` under the track and in the panel's sentence works as in the
  leave states.
- `nextChange` has no term for the headline's minutes. The answer's own refresh
  covers them.
- When the rider is no longer at the terminal, the buoy and the `leave by`
  captions return with the panel's `Leave here in`.

Pinned by the `at-the-terminal-*` cases, which also give the rows and the
footnote of the same instants, and by those of `rows/cases.json` `estimates`.

### 3.5 Positions (`continuumLayout(rail, width)`)

```
xBerth  = width − 53     xStartBow = 61     a hull's center is its bow − 19
lin(m)  = xBerth − (min(m, W) / W) × (xBerth − xStartBow)
buoyX   = min(lin(M) + 6, xBerth − 8)            +6: the bow touches the float at Leave now
bow     = lin(minutesToDock) (parked: lin(W)); departed xBerth + 42
opacity = 1; departed 0.55 in its first minute, 0.32 in its second
```

Positions are **time only**: no boat is held back at the buoy. Where the
buoy is clamped near the pier (bike, M = 6, at 288 to 358 pt) your boat's
bow at Leave now passes the float, by 5.3 pt at 288 pt and 1.8 pt at 358 pt,
and is drawn over the buoy.

**Crowding, by time alone.** Glyphs are placed farthest from the pier first
(latest departure first), then the parked boat, then the departed one. A
hull whose center is less than 44 pt from a placed hull's isn't drawn as a
hull: it becomes a **bead** (outline) or a dashed **ring** (past your leave
time), its right edge on its bow (center bow − 3), and a crowded parked
boat waits as the bead at the rail's start (bow 19, center 16). A bead
needs 24 pt from every hull center and 10 pt from every bead, or it isn't
drawn; a departed boat that collides isn't drawn. Bead or ring is the
boat's look; which boats are hulls, beads or not drawn depends only on
their places, so it is the same in every mode. **Your boat is the one
exception**, applied after: it is always a solid hull at
`lin(minutesToDock)`, drawn over anything it overlaps. So a mode switch can
change only how the old and the new lit boat are drawn, on their own bows
(a bead or ring becoming a hull, or one crowding left undrawn appearing as
your boat), and in one case the place of the lit boat itself: a parked boat
that crowding makes the bead at the rail's start is, while it is your boat,
a hull at the window's edge (it needs a trip whose buoy is within 44 pt of
the edge, 100 minutes or more at Alameda). Nothing else changes. Below
240 pt, or at rest, the foot is the static wave (`still`).

`continuum.json` `invariance.sweeps` pins this at every instant across the
day (37 s steps, so every second of the minute comes up), for every pair of
plans, on the Alameda timetable (with and without a line window),
a fresh estimate off the minute, a 15-minute route, two routes 8 minutes
apart, a 105-minute trip and Woodstock's shuttle. All three engines and the Apple, Android and web
panels run it with zero tolerance.

**Known limit (F).** A boat holds the berth for B = 10 minutes, so on a
15-minute route the next boat comes within 5 minutes of rail of it. The
boat at the berth gives way: it is drawn as a dashed ring (or not at all at
the narrowest widths) for those minutes, and its row is still there. This
comes from time alone, never from a mode switch. Woodstock's shuttle has no
boarding phase.

### 3.6 nextChange

The earliest instant after now among: each listed boat's next minute step
or window entry (as today), its `dockAt`, `boardingEnd` and `departsAt`,
and each departed boat's `departsAt + 1 min` (the opacity step) and
`departsAt + 2 min` (gone). The answer's own refresh instant still applies.

## 4. Looks and motion (views)

| State | Look |
|---|---|
| **Your boat** (`primary`) | The mark: solid `ink`, `blue` speed dash. Exactly one |
| **Later option**, **parked** | Outline: `panel` fill, 1.5 pt `ink2` solid stroke |
| **Not for you any more** (`pastLeave`, incl. likely boarding) | The same outline, **dashed** (2.5 on, 2 off) |
| **Departed** | The dashed outline at 55 %, then 32 %, past the berth under the pier |
| **Crowded** | Bead (r 3 dot) or dashed ring, in its own time place |
| **Buoy** | Lamp buoy, `ink`, 3 pt `panel` halo, in front of missed and departed boats |

Nothing relies on colour or opacity alone. Woodstock: the lit boat is the
one yellow boat, later boats use the 70 % later-sailing mark, and past-leave
boats the dashed `ink2` outline.

| Event | Motion | Reduce Motion |
|---|---|---|
| Minute step | Every boat steps one minute, 1.2 s glide. The buoy stays still | Jump |
| Leave-by passes | Solid to dashed and outline to solid, 600 ms cross-fade | 200 ms cross-fade |
| **Mode switch** | The buoy slides 600 ms, ease-in-out (sine). Each boat it crosses changes its look over 250 ms, starting 125 ms before the buoy reaches its bow. **The light hops in one beat**, at the crossing of whichever of the old and new lit boats the buoy passes (the midpoint, if neither). The headline cross-fades 200 ms. No boat moves | The buoy fades in at its new place (200 ms) and the looks cross-fade together over 200 ms |
| Departure | Glides past the berth under the pier (1.2 s), drifts 10 pt over its 2 minutes, then fades | Placed, then fade |
| A sailing enters W | It starts stepping from the parked place; a new parked boat fades in, 300 ms | 200 ms |
| Tap | The glyph wobbles (§17.1 numbers) with one light haptic; the caption and its tie fade in over 200 ms | No wobble; haptic stays |
| Caption re-words | 250 ms fade from 25 % | Instant |

A crossing at fraction `y = (bow − fromX) / (toX − fromX)`, `0 < y < 1`,
starts its look change `max(0, 0.6 × acos(1 − 2y) / π − 0.125)` seconds
after the slide starts (the inverse of the sine ease); the light hop's
midpoint is 0.175 s. The engines carry this as `continuumLookDelay` and
`continuumLightHop`, pinned in `continuum.json` `motion`. Mode picker
"Motion: None" (mode-picker.md) gains one exception: the buoy slide.

## 5. The tap caption (views)

- **Targets:** every drawn glyph (hull, bead, the departed boat) and the
  buoy. A tap goes to the nearest along the track within 36 pt, across the
  whole foot height (at least 44 pt / 48 dp), under every control. A tap on
  open water dismisses.
- **Where:** the reserved lane under the wave, centred under its glyph,
  clamped to a 16 pt inset, tied to it by a 1 pt `ink2` hairline with a
  1.5 pt dot at the glyph end. Title in `ink`, bold.
- **Lifetime:** 4 s, then a 200 ms fade. A second tap on the same glyph
  dismisses it; a tap on another replaces it. It follows its sailing: on a
  mode switch it re-words and restarts its 4 s. Its row gets an 8 % `blue`
  wash. Pointer hover (Mac, web): 300 ms shows it, leaving hides it, a click
  pins it. No scrub in v1.
- **Lane height** is reserved at the widest of `captionWidest`,
  `buoyCaptionWidest(plan, lang)` (every buoy the plan can show, whatever
  the way, the time or the boat: walk, bike, drive with the plan's parking
  and, when the plan has line windows, its line, and `to the terminal` or
  `to the dock`, each with two-digit minutes; pinned in `continuum.json`)
  and the buoy captions in every offered mode, at the current width, text
  size and language, so a tap, a mode switch or a minute step never moves
  the rows. All three platforms measure the same set (2026-12-09: Android
  and the web used to measure only this instant's buoys, so a line window
  opening could grow the lane on a minute step). While a caption shows, the
  resting `⚠ Likely boarding` label hides.
- **Line breaks** fall only at a dot, which is then not drawn (`5:20 ferry
  · your boat` over `leave by 5:01`); only a part wider than the lane wraps
  inside it, and a number keeps its unit.

## 6. Accessibility

- The track is a group labelled `groupLabel`, one element per drawn glyph
  in `marks` order (departure order, the buoy after its boat). Each label is
  the mark's `spoken`; activating it shows the visible caption. Apple: a
  plain element with the button trait. Android: a merged semantics node,
  `Role.Button`. Web: a transparent `<button>` per glyph with `aria-label`,
  a roving tabindex, Arrow Left/Right, Home/End, Enter/Space, Esc.
- Targets 44 × 56 pt (48 dp). Nothing is carried by motion. Contrast is
  unchanged (`ink2` on `panel` 5.1:1 light, 6.6:1 dark). At 320 pt and the
  largest text the glyphs don't scale and the lane wraps (capped at AX2).

## Owner questions (B to J)

Each is open, and built with the default named here.

- **B. `B = 10`** (boarding starts about 10 min before departure) is
  unverified. Default: 10 on every route but 77075 (none).
- **C. Screen reader verbosity.** Default: one element per drawn glyph.
  Alternatives: one adjustable element, or keep the track hidden because the
  rows already say it.
- **D. The dashed remap (Q14).** Default: dashed means "not for you any
  more", with `can't` and `might` in the caption. A boarding boat you can't
  reach says the way, as every row does (`likely boarding · can't walk
  there in time`), never the shorter `can't make it` (changed 2026-12-09:
  it dropped the way and came close to `you'll miss it`).
- **E. The bigger window (W = 120 at Alameda).** Default: the W rule; the
  lit boat creeps at 1.45 to 2 pt a minute. The bow-to-buoy gap and the
  number carry the countdown.
- **F. Dense routes with a boarding phase** drop the next boat for the 5
  minutes it closes on the boarding boat. Default: accepted (the row stays).
- **G. The departed boat under the pier.** Default: 55 % then 32 %, 2
  minutes. Does it read as "it left"?
- **I. Implied tracking.** Default mitigations: the group label, no boat
  faster than the clock, a parked boat as a queue, no word for approaching
  or arriving. Worth a look on a device.
- **J. Languages.** The strings in es, zh-Hant, zh-Hans, tl and vi are
  first drafts and need native review, as does the lane height in zh and vi.

## Notes from building it on Apple

- `slowestMinutes` on Apple is the walk, bike and drive estimates at the
  fix in memory at the rider's pace, and the rider's own time, plus the
  margin (`HereController.slowestAccessMinutes`). Android and the web take
  each offered way's own answer instead. A line window adds nothing to any
  of them. Every platform covers every way,
  so no switch rescales the rail; a new location fix still can, as a plan
  change. Nil without the mode row (the Mac) and in Woodstock.
- The lane also measures this plan's buoy in every way of getting there
  (`Engine.buoyCaptionWidest`, now in all three engines and pinned by
  `continuum.json`), on the Mac too, where there is no mode row: a few
  points of lane that may stay empty, kept so the set is the same
  everywhere. The drive's parking words come only from the plan's
  `parkingMinutes`, which the apps leave empty (a drive's estimate counts
  parking in its minutes), so the set covers every buoy Apple draws. A caption
  breaks only at a dot (`DotSeparatedText`), so the lane counts lines the
  same way.
- The Mac's Return or Space with no caption showing shows your boat's (the
  web's tab stop starts there too), else the first glyph's.
- The dashed look strokes the silhouette alone (no windows): dashed
  windows read as noise at 40 × 20 pt, as the study draws it.
- A caption stays while `-WBTrackStill` is on (Debug screenshots); the 4 s
  lifetime is tested with the ambient running.

## Notes from building it on Android and the web

- Android counts a mode not yet estimated from here with its usual time in
  `slowestMinutes`, so a new estimate that changes W cross-fades the rail
  as a plan change instead of sliding. Its caption breaks only at a dot, as
  Apple's (2026-12-09: at 320 dp and 200 % text a line used to end in a
  dangling ` ·`). Its rail is one traversal group
  whose label is a stop of its own (Android has no group name that isn't
  one). Whether a caption tap should splash is open there. The rest:
  [android.md](../platforms/android.md#the-track-boat-progress), "Open on
  Android".
- The web board works out `slowestMinutes` from every way its mode row
  offers (the plan a tap would set, never saved), and has one tab stop on
  the rail with the arrows walking it. No haptic or sound on the web. The
  rest: [web.md](../platforms/web.md#the-track-the-stable-rail-on-the-panels-foot),
  "Not built" and "Not checked".

## Notes from building it

- The study's departed fixture instants were off by a minute: a boat that
  left at 4:35 lingers until 4:37 (`TRACK_LINGER_MINUTES` 2), so the
  fixtures pin 4:36:59.999 (still there) and 4:37:00 (gone).
- Walk to Drive at 4:48 hops at the 5:20's crossing, which is the **new**
  lit boat; Drive to Walk hops at the 5:20's crossing as the **old** one.
  Only one of the two can ever be crossed: the new lit boat is behind the new
  buoy and the old one behind the old buoy.

<!-- files -->

## Code that follows this page

- **Apple:** [TrackAtTerminal.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TrackAtTerminal.swift), [TrackCaption.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TrackCaption.swift), [TrackContinuum.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TrackContinuum.swift), [TrackDrawing.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TrackDrawing.swift), [TrackFoot.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TrackFoot.swift), [TrackFrame.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TrackFrame.swift), [TrackMotion.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TrackMotion.swift), [TrackPlay.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TrackPlay.swift), [TrackScene.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/TrackScene.swift), [track-frames.swift](../../apple/scripts/track-frames.swift)
- **Android:** [TrackAnimator.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TrackAnimator.kt), [TrackContinuum.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TrackContinuum.kt), [TrackDrawing.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TrackDrawing.kt), [TrackFoot.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TrackFoot.kt), [TrackModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TrackModel.kt), [TrackPlayful.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TrackPlayful.kt), [TrackRules.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TrackRules.kt)
- **Web:** [track-foot.ts](../../web/src/lib/client/track-foot.ts), [track-motion.ts](../../web/src/lib/client/track-motion.ts), [track.ts](../../web/src/lib/engine/track.ts)

<!-- /files -->
