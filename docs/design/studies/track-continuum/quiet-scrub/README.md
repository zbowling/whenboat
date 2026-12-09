# Track continuum, study C: Quiet scrub

> **Design study, 2026-12-08. Not built, not approved.** One of three
> directions for the owner's "continuum" request. Open
> [index.html](index.html) in any browser (no network). The engine inside
> it is a stand-in written for the study. The timetable is illustrative
> (marked Demo), and every number below is a proposal.

## The ask, in one line

Show every boat today in one continuum. Light the one you're going for.
Switching Walk, Bike, Drive or Bus moves only the buoy and the light, not
the boats. Touching a boat or the buoy says which boat it is and why it
looks the way it does.

## The idea

1. **Every usable sailing still in port today is on the water**, at its
   own timetable minute. A boat's x depends on time alone. The travel mode
   never moves a boat.
2. **The buoy is your cutoff.** It sits at the leave-by point of your
   travel time (`T_eff − B` minutes before the pier). Any boat whose bow
   hasn't reached the buoy is still catchable. The **lit boat** is the
   first one still left of the buoy. Any boat past the buoy is past your
   leave time. This is today's meaning of the buoy, made literal: one
   line divides catchable from not.
3. **Switching mode slides the buoy.** As it slides, each boat it passes
   changes look at the moment it's passed, and the light hops from boat
   to boat until the buoy stops. The boats stay where they are, so you
   can see which one you just gained or lost.
4. **Touch for words, drag to step.** Tapping a boat, a dot or the buoy
   gives the mark the existing 2 s wobble and shows one engine line under
   the wave, joined to the mark by a hairline: `5:20 ferry · leave by
   4:59`. Dragging along the track steps through the marks one by one,
   with a selection tick for each and the caption changing as you go. You
   can learn the whole day in one stroke without leaving the panel.
5. **Everything the caption says, assistive tech already gets** as one
   element per mark, in time order. Nothing on the track is "for sighted
   people only" any more.

## Layout: time-only x

| Rule | Value |
|---|---|
| Axis | Time runs left to right, toward the pier. The bow's x = `xDock − span · g(m) / g(H)`, where `m = dockAt − now` in whole minutes, `g(m) = m / (m + K)`, `K = 80`, `H = 180`. `dockAt = departsAt − B` (B = 10, unverified). The bow (not the center) is the anchor, so at **Leave now** the primary's bow touches the buoy (today's pose 1, for free). |
| Ends | `xDock = width − 52` (the bow at the berth). `xStart = 52`. A boat with `m > H` is a dot at the left edge. |
| Why not linear | The decisions sit in the next 10 to 40 min (the cutoff is 9 to 33 min from the pier for these modes). A linear 3-hour axis would crush them into the last 60 pt. `g` gives the near term about 3.5 pt/min on a 358 pt panel and compresses the evening. It's a fixed curve: it never depends on the mode, so nothing rescales on a switch. |
| Always drawn whole | The lit boat, every past-leave and can't-make boat, the boat at the berth and the departing boat. |
| Later boats | Drawn whole if their center is at least 44 pt from every whole glyph. Otherwise drawn as a **dot**: a 3.5 pt circle in `ink2` on the wave, pushed out to 26 pt from a glyph it would hide under, so order is kept but the position is approximate. Dots within 12 pt merge into a **double dot** (several boats). Every dot is a stop for touch, scrub and assistive tech. |
| Buoy | Drawn **in front of** the boats with a 3 pt `panel` halo. With a time-only axis, a boat just past its leave time has its hull behind the buoy for a few minutes (see Risks). |
| Rows | Unchanged. The selected boat's row gets an 8 % blue wash while its caption shows. |

At 390 pt, 4:48 PM, Bike: 6:05 and 7:00 are whole, and 7:45 and 8:30
merge into a double dot. At 320 pt, 7:00 becomes a dot too.

## The marks (shape first, never color or opacity alone)

| Mark | When | Look | Status |
|---|---|---|---|
| **Lit boat** | `answer.primary` (leave, leaveNow) | Solid `ink`, blue speed dash, 100 % | as today |
| **Later** | Catchable, not the primary | Solid `ink2`, **no speed dash, 85 % size** | new (WhenBoat); Woodstock keeps its 70 % outline, and the yellow boat stays the only yellow one |
| **Past leave** | `pastLeave`, reach `might` or unknown | Plain outline, `panel` fill, `ink2` stroke | as today |
| **Can't make** | `pastLeave`, reach `cannot` (location only) | Dashed outline | as today: **dashed is not "departed"**, and the caption says what it is |
| **At the berth** | `dockAt ≤ now < departsAt` | Whatever its reach says, at the berth; lane label `⚠ Likely boarding` | as today |
| **Departing** | `track.departing` (2 min) | Mirrored, 55 % to 17 %, drifting 18 pt off the berth | as today, **now tappable** |
| **Dot / double dot** | Later, no room to draw whole | Circle(s) on the wave | new |
| **Buoy** | Leave-by for the primary | Lamp buoy, `ink`, halo | as today, in front |

## Words (English; all **proposed engine strings**, none exist yet)

The caption is one line: **bold title** · status. It is the engine's
output (`track.marks[i].caption`, split into `title` and `status`) and the
spoken sentence is `track.marks[i].spoken`. UI code never builds either.

| Mark | Caption | Spoken (VoiceOver / TalkBack) |
|---|---|---|
| Lit boat | **5:20 ferry** · leave by 4:59 | 5:20 PM ferry, your boat. Leave by 4:59 PM. |
| Lit boat, Leave now | **5:20 ferry** · leave now | 5:20 PM ferry, your boat. Leave now. |
| Later | **6:05 ferry** · leave by 5:44 | 6:05 PM ferry. Leave by 5:44 PM. |
| Past leave, location | **4:35 ferry** · might make it if you leave now | 4:35 PM ferry. Past your leave time. You might make it if you leave now. |
| Past leave, typed time | **5:20 ferry** · past your leave time | 5:20 PM ferry. Past your leave time. |
| Can't make | **5:20 ferry** · can't walk there in time (`bike`, `drive`) | 5:20 PM ferry. Can't walk there in time. |
| At the berth | **4:35 ferry** · likely boarding · can't make it / might make it / past your leave time | 4:35 PM ferry. Likely boarding. Can't bike there in time. |
| Departing | **4:35 ferry** · departed | 4:35 PM ferry. Departed. |
| Double dot | **7:45 and 8:30** · later today | 7:45 PM, 8:30 PM ferries. Later today, leave by 7:24 PM for the first. |
| Buoy | **Leave by 4:59** · your cutoff for the 5:20 | Leave-by mark. Leave by 4:59 PM for the 5:20 PM ferry. |
| Group name | — | Boats today |

Rules: each caption fits one line at 390 pt in English (the berth case
was shortened to "can't make it" for that). The lane grows to two lines
when a language, 320 pt or large text needs it, and shrinks back after.
Times follow the clock style (12/24 h). No word says approaching,
arriving, at the dock, on time or live. "Departed" is the timetable's
departure, the same moment the row disappears today. All six languages
(en, es, zh-Hant, zh-Hans, tl, vi) are owed, and native review is needed
for the short status fragments.

## Interaction

| Gesture | What happens |
|---|---|
| **Tap** | The nearest mark along the track is selected (the whole foot is the target, ≥ 44 pt tall, under every control). It gets the 2 s wobble (§17.1 numbers), a light impact haptic and its caption. Tapping the same mark again dismisses the caption. Tapping elsewhere also dismisses it, except the mode row: a switch keeps the selection so you can watch that boat's status change. |
| **Scrub** | Touch down on the track and move horizontally more than 8 pt (and more than vertically): the track takes the gesture (vertical motion still scrolls, via `touch-action: pan-y`, UIKit's `gestureRecognizerShouldBegin`, or Compose `detectHorizontalDragGestures`). The selection follows the nearest mark with 4 pt hysteresis. Each change gives one **selection tick** (iOS `UISelectionFeedbackGenerator`, Android `HapticFeedbackConstants.SEGMENT_FREQUENT_TICK`, falling back to `CLOCK_TICK`), a 0.6 s nod (not the full wobble) and an instant caption swap. On release the caption holds 4 s, then fades over 300 ms. |
| **Pointer hover** (Mac, web) | After resting on a mark for 300 ms, its caption shows. No wobble, no tick. Click pins it like a tap. |
| **Keyboard** (web, Mac, iPad keyboard, Android D-pad) | The track is one Tab stop, entering on the lit boat. ← / → move along the screen, Esc dismisses. The caption stays while focused. |
| **Mode switch** | Selection and caption carry over (identity is the sailing id). The caption re-times for 4 s. |

## Motion

| Moment | Motion | Reduce Motion |
|---|---|---|
| Mode switch: buoy | Slides 600 ms ease-in-out (today's number) | 200 ms cross-fade in place |
| Mode switch: light hand-off | Live: each boat cross-fades its look (200 ms) at the frame the buoy passes its bow. The light hops to the first boat left of the buoy. Boats **don't move**. | All looks cross-fade together, 200 ms |
| Mode switch: headline | 200 ms cross-fade (as today) | same |
| Minute step | 1.2 s glide, only when Δ = 1 min (as today) | jump |
| Leave-by passes (clock) | Solid to outline, 600 ms cross-fade (as today) | 200 ms |
| A dot becomes whole | 300 ms fade in at its x | 200 ms |
| Tap | 2 s wobble (§17.1) | none (haptic still plays) |
| Scrub step | 0.6 s nod: rock ±3° with the §17.1 envelope | none |
| Caption | Instant on, held 4 s after release, 300 ms fade out; the lane height eases over 200 ms | no lane ease |
| Ambient | Drift and bob as today (§7) | off |

There is no new kind of motion. Everything reuses §6, §7 and §17
curves. The only new choreography is that role changes are triggered by
the buoy's animated x instead of all at once.

## Accessibility

**Recommended: one element per mark** (meets the brief on every
platform). Inside a group named `Boats today`, in **time order, soonest
first** (the same order as the rows), the buoy comes just before the boat
it belongs to. Each element's label is the engine's `spoken` sentence.
The trait is plain static text with no button (nothing happens on
activate) and no progress or value semantics. The track stops being
`accessibilityHidden` / `aria-hidden`.

- **Apple**: `accessibilityElements` built from `track.marks`, each with
  a frame of 44 × 44 pt around the mark (so VoiceOver's cursor sits on
  the drawing). The group is `.accessibilityElement(children: .contain)`.
- **Android**: one semantics node per mark (`Modifier.semantics {
  contentDescription }` on 48 dp boxes in a `traversalIndex` order). The
  group has `isTraversalGroup = true`.
- **Web**: a `role="group"` with `aria-label="Boats today"`, one
  zero-size-pointer, focusable element per mark with `aria-label`, and
  roving tabindex (the study builds exactly this; the side panel prints
  what a screen reader hears).
- **Duplication**: the rows already speak times and leave-bys, so a
  screen-reader user now hears the day twice. The track's sentences add
  what the rows lack (your boat, likely boarding, can't make it,
  departed, your cutoff). Owner's call: keep both, or make the rows the
  source and the track a single "Boats today, 5 boats" summary.

**Considered: one adjustable element (Apple only).** The track becomes one
stop: "Boats today, 5:20 PM ferry, your boat, leave by 4:59 PM. 2 of 5.
Adjustable", and swipe up or down steps exactly like the scrub. It's
compact and the closest match to the scrub, but it hides the count until
you adjust. Android and the web have no honest equivalent without
range/slider semantics, which the motion rules forbid on the track, so
it would break parity. Kept in the study as a toggle, **not
recommended**.

Other checks: captions use `ink` on `panel` (16:1) at `t-remind` size,
capped at 28 pt. At the largest text sizes they wrap to two lines and the
lane grows. The hairline and dots are decorative, and their mark carries
the meaning. Haptics follow the system's touch-feedback switch. Nothing
is announced on a sighted tap (VoiceOver users get the element itself).

## What it changes

**Spec and docs**: `spec-draft.md` §1 ("x moves only with the timetable"
now holds strictly), §2.3 roles (adds `later` for every usable same-day
sailing, which reverses Q17), §2.4 drawing (dots, buoy in front), §3.1
poses (piecewise poses 1, 4 and 5 replaced by the time-only axis), §6
(the buoy-driven hand-off), §14 Q11 (answered: the curve plus dots) and
Q14 (dashed stays "can't make it", and the caption explains it), and
§17.1 (the tap now carries information, the departing boat is a target,
and the scrub is added). `motion-accessibility.md` (the track is no
longer hidden; the "tap carries no information" line is reversed),
`mode-picker.md` ("Motion: None" becomes "the buoy slides"),
`surfaces.md`, and `docs/domain/travel-time.md` D10.

**Engine (Swift `Track.swift`, Kotlin `Track.kt`, TypeScript
`track.ts`)**, fixtures first in `service/fixtures/build.mjs`:
- `track.boats` lists every usable sailing still in port today, with a new
  role `later` beside `primary` and `pastLeave`. `next` stays for
  Woodstock's look.
- `trackLayout` swaps the piecewise poses for `g(m)` and returns `dots`
  (with their merged sailing ids) and `buoyX`. W stays only as the
  fixture-pinned horizon `H`, and nothing depends on typed T.
- A new `track.marks[]` (boats, dots, buoy, departing) in accessibility
  order, each with `{ id, x, caption: { title, status }, spoken }`, in
  every language and clock style.
- `track.cutoffMinutes` (= today's `leaveMarkMinutes`).
- New fixture cases: a mode switch at fixed `now` pins identical boat x
  and a different `buoyX` and lit id; dots at 288/320/358/448; captions in
  12/24 h × 6 languages; berth with each reach; departing.

**Apple** (`TrackScene`, `TrackFoot`, `TrackDrawing`, `TrackPlay`):
- `later` and dot drawing; the buoy in front with its halo.
- Role cross-fades keyed to the buoy tween's current x.
- The scrub recognizer and selection feedback; the caption in the lane
  (replacing `Likely boarding` while shown).
- Accessibility elements.
- `testTappingTheBoatAndBuoyChangesNothing` is replaced by tap, scrub,
  caption and VoiceOver-order UI tests. Mac: hover via `onContinuousHover`.

**Android** (`TrackFoot.kt`, `TrackModel.kt`, `TrackRules.kt`,
`TrackPlayful.kt`):
- The same set as Apple.
- Drag via `pointerInput` with horizontal-intent slop.
- `SEGMENT_FREQUENT_TICK` on API 30+.
- Semantics nodes; tests in `TrackTapTest` plus a new scrub test and a
  screenshot test.

**Web board** (`track-motion.ts`, `track-foot.ts`, `main.ts`): gains the
tap for the first time, plus pointer scrub, hover and the keyboard path.
The study's DOM is a working sketch of it. CSP stays `'self'` (no inline
styles: set positions as SVG attributes and a CSS custom property via
CSSOM).

**Woodstock**: the strongest case for the continuum, because one vessel
makes every mark a sailing. Its later-sailing mark (70 % outline) becomes
the `later` look, the yellow boat stays the one lit boat, and the
shuttle has no `B`, so there's no berth boarding caption. It needs its
own fixture pass.

## Risks and open questions

1. **Speed reads as tracking.** On a curved axis a boat steps about
   3.5 pt a minute near the pier and about 0.5 pt far out, which could
   look like it's "speeding up as it arrives". Steps are still once a
   minute on the headline's grid. If the owner sees tracking in it, fall
   back to linear inside 60 min with dots beyond.
2. **The buoy covers a just-missed boat.** For a few minutes after its
   leave-by, a boat's hull sits behind the buoy (the halo keeps the buoy
   legible, see `walk-later-past.png`, `scrub-walk.png`). The old
   piecewise layout avoided this with `passGap` by moving boats, which is
   exactly what the owner disliked.
3. **Gesture conflicts.** A horizontal drag on the panel foot competes
   with iOS back-swipe (it starts at the screen edge, while the track
   starts 16 pt in), Android's back gesture inset (needs
   `systemGestureExclusion` or the 24 dp inset) and vertical scroll
   (8 pt slop and direction test). It still needs testing on a device.
4. **Busy-ness.** Up to six marks plus the pier on a 288 pt panel. Dots
   keep it calm, but the owner has rejected busy designs before. The
   evening frame (`evening.png`) is the sparse case and 4:48 Bike is the
   dense one.
5. **The caption lane is shared** with `Likely boarding`. While a
   caption shows, the label hides, and the berth's own caption carries
   "likely boarding" instead.
6. **Screen-reader duplication** with the rows (see Accessibility).
7. **B is unverified** (10 min), and the cutoff, the berth and the
   "likely boarding" caption all lean on it.
8. **Drive and Bike cutoffs sit close to the berth** (9 and 11 min) and
   at 320 pt the buoy is about 27 pt from a docked boat's center. It
   doesn't overlap, but it's tight.
9. **Hover on the web** may be one interaction too many. It's easy to
   drop.

## Screenshots (headless Chromium, 2×, from this page's hash parameters)

| File | State |
|---|---|
| `default-bike.png` | 4:48, Bike: the 5:20 lit, 6:05 and 7:00 later, double dot for 7:45 and 8:30 |
| `tap-target.png`, `tap-buoy.png` | Caption for the lit boat and the buoy |
| `walk-later-past.png` | Same instant, Walk: the buoy slid left, 5:20 dashed (can't walk), 6:05 lit; no boat moved |
| `drive.png`, `bus-other.png` | Drive (cutoff 9 min) and Bus or another way (typed 25 min, no reach, so plain outline) |
| `switch-mid.png`, `switch-end.png` | Bike → Walk at 700 ms and 1.5 s: the buoy mid-slide over the 5:20 as it changes |
| `leave-now.png` | Bow on the buoy |
| `might-make.png`, `boarding-cannot.png`, `departed.png` | 4:20, 4:28, 4:36 with the 4:35 selected |
| `pip-group.png`, `evening.png` | Double-dot caption; 7:40 PM with the last boat lit |
| `scrub-walk.png` | Mid-scrub (mouse drag standing in for a finger) |
| `dark.png`, `narrow-320.png`, `largest-text.png`, `largest-320-dark.png`, `adjustable.png` | Dark, 320 pt, largest text (answer first), the adjustable model |
| `page.png` | The whole study page with its controls |

Hash parameters: `#t=16:28&mode=bike|walk|drive|other&sel=16:35|buoy|g19:45&dark=1&narrow=1&ax=1&rm=1&hold=1&model=adjustable&from=bike`.
