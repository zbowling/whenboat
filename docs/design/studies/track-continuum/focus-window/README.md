# Track continuum, direction 2: Focus window

**Status: design study (2026-12-08). Not approved, not built.** It is one of
three directions exploring the owner's 2026-12-08 request: show every boat
on one continuum, light up the boat you're going for, move the buoy when
you switch Walk, Bike or Drive, and let a tap explain what a boat is. Open
[index.html](index.html) in any browser. It runs offline as one file.

The words on the phone are English stand-ins for **engine strings that
don't exist yet** (see [Strings](#strings-engine-strings-to-add)). The
engine function in the page is a sketch so the study can run. It is not a
reference implementation and it doesn't replace the fixtures.

## The idea

The track becomes a strip of **every remaining sailing of the day**. Each
boat sits at a fixed point in time, and the strip never rescales. The panel
is a **window** onto that strip:

- **x is time only.** A boat's bow sits at
  `xDock − (minutesToDock − pan) × s`. The scale `s` (pt per minute)
  depends on the panel width alone: 55 minutes fit between the left fade and
  the berth. It never changes with the mode, so a mode switch moves the buoy
  and nothing else.
- **The buoy is the cutoff.** It stands `T − B` minutes before the berth,
  where T is the access time plus the margin and B is the 10-minute boarding
  lead. Any boat to its left can be caught and any boat to its right can't.
  **Your boat is the nearest one to the left of the buoy**, and it is the
  only lit one. That is how the owner described it: "the one behind the
  buoy".
- **The window frames your boat.** It rests with the pier in view. It pans
  only when your boat would leave the frame, for example when walking means
  the 6:05 is your boat at 4:59. It pans just far enough to bring the boat
  in. The pier then slides partly off the right edge, and the right edge
  fades.
- **Neighbors fade at the edges.** A 36 pt fade on the left (26 pt on the
  right while the window is panned) lets the next boat show half in, half
  out. Later sailings that are out of frame show as up to four small beads
  on the waterline at the left edge, one per sailing. They are a "more
  boats later" cue without words.
- **Tap anything to ask "which boat is that?"** Tap a boat (including a
  departed one) or the buoy. The glyph wobbles (spec §17.1) and a caption
  appears in the reserved lane under the wave, joined to the glyph by a
  hairline and a 2 pt dot. If the glyph is in the fade, the window pans to
  bring it in first.
- **Peek.** Drag the track sideways to look along the day. After 4 s with
  no touch, the window settles back on your boat.

## States and marks

There are three boat looks, told apart by **shape**, never by color or
opacity alone. The buoy's side adds a second cue.

| State | Look | Where | Caption (stand-in) |
|---|---|---|---|
| **Your boat** (engine `primary`) | Solid `ink` with the blue speed dash: the v3 mark | Nearest boat left of the buoy | `5:20 ferry · leave by 5:01` |
| **Later, catchable** | Plain outline (`panel` fill, `ink2` 1.5 pt stroke) | Left of your boat | `6:05 ferry · next option, leave 5:46`, then `7:00 ferry · leave 6:41`, and `· last today` on the last one |
| **Past your leave time** | **Dashed** outline | Right of the buoy, stepped clear of it (pass gap, below) | `5:20 ferry · past your leave time`. With a confident location reach of `cannot`: `5:20 ferry · you'll miss it` |
| **Likely boarding** (dockAt ≤ now < departure) | Dashed outline at the berth, plus `⚠ Likely boarding` in the lane | At the berth | `5:20 ferry · likely boarding` |
| **Departed** (≤ 2 min, spec §17.2) | Dashed, mirrored (turned away from the pier), drifting up to 18 pt out and fading over 2 min | Off the berth | `4:35 ferry · departed` |
| **Buoy** | Lamp buoy, `ink`, with a 3 pt `panel` halo | `T − B` before the berth | `Leave by 5:01 · bike 14 min + 5 min margin` |
| **Out of frame, later** | Up to 4 beads (r 2, `ink2`, fading 70 % to 34 %) | Left edge | none. Tapping there pans to the nearest one and captions it |

This **remaps dashed** (Q14) to the owner's reading: dashed means "not for
you any more", whether you're past the leave time, it's likely boarding, or
it has departed. The caption says which. Today, dashed means a confident
`cannot`, and only with a location answer. In this direction, `cannot`
shows only in the caption's words (`you'll miss it`).

**The pass gap (the one exception to "x is time only").** A boat whose bow
has just passed the buoy would sit on top of it, because a glyph is 40 pt,
about 7 minutes. A past or boarding boat therefore steps right until its
stern clears the buoy by 6 pt, capped at the berth. The step is 300 ms
ease-in-out, and the boat glides back onto its own time as the gap closes.
It plays the same role as today's `passGap`, but only boats right next to
the buoy move. During a mode slide, a boat the buoy is about to cross
**waits where it is**, so the buoy never pushes it along. It slides back
behind the buoy at the moment of the crossing. A boat that stays past the
buoy is carried ahead of it.

## Motion

Every timing uses the spec's ease-in-out curve.

| Event | Motion | Reduce Motion |
|---|---|---|
| **Mode switch** (Walk, Bike, Drive, Bus, Another way) | The buoy slides to its new place in **600 ms**. Each boat it crosses changes role **at the instant of crossing** (250 ms cross-fade between solid, outline and dashed), so the light passes along with the buoy. If your new boat is out of frame, the window pans **600 ms together with the buoy**. Every other boat keeps its x. The answer text cross-fades in 250 ms. | The buoy and window jump. The track dips to 35 % and back in 200 ms. Role cross-fades take 150 ms. |
| **Minute step** | Boats glide one minute in **1.2 s** (unchanged: `glides = !rescaled && abs(Δ) == 1`). There is no rescale any more, so every step glides. A boat crossing the buoy turns dashed and steps through the pass gap (300 ms). If the light moves to a boat out of frame, the window pans 600 ms. | Snap |
| **Tap** | The glyph wobbles for 2 s (bob 2.5× faster, rock ±3°, spec §17.1 numbers). The caption and hairline fade in over **150 ms**, stay **4.5 s**, and fade out over **200 ms**. Tapping the same glyph again, tapping empty track or pressing Esc dismisses it. A new tap replaces the caption at once, and the hairline follows the glyph's bob. If the glyph is in the fade, the window pans 600 ms, then pans back 600 ms after dismissal. | No wobble. The caption fades in over 100 ms. The pan becomes the 200 ms dip. |
| **Drag (peek)** | 1:1 with the finger, clamped to the day. It settles back 600 ms after 4 s idle. | It settles back with the dip. |
| **Ambient** | As today: the wave drifts at 60 s per wavelength and boats bob ±1.5 pt over 6 s, only while the answer is current. | Off |

The minute glide is now the only x motion caused by the timetable. The
window pan moves the whole strip, so it never changes a boat's distance
from any other boat. That is the "identity" the owner asked for.

## Strings (engine strings to add)

These are all new engine outputs on `track` (the UI never phrases them).
They need all six languages (en, es, zh-Hant, zh-Hans, tl, vi), 12 h and
24 h, and fixtures in `service/fixtures/build.mjs`. The English below is a
proposal.

| Key (proposed) | Caption | Spoken (VoiceOver / TalkBack) |
|---|---|---|
| `track.cap.primary` | `{dep} ferry · leave by {leave}` | `{dep} ferry, leave by {leave}. Your boat.` |
| `track.cap.next` | `{dep} ferry · next option, leave {leave}` | `{dep} ferry, next option, leave at {leave}.` |
| `track.cap.later` | `{dep} ferry · leave {leave}` | `{dep} ferry, leave at {leave}.` |
| `track.cap.lastSuffix` | ` · last today` | ` Last ferry today.` |
| `track.cap.pastLeave` | `{dep} ferry · past your leave time` | `{dep} ferry, past your leave time.` |
| `track.cap.cannot` | `{dep} ferry · you'll miss it` (location `cannot` only) | `{dep} ferry, you'll miss it.` |
| `track.cap.boarding` | `{dep} ferry · likely boarding` | `{dep} ferry, likely boarding.` |
| `track.cap.departed` | `{dep} ferry · departed` | `{dep} ferry, departed.` |
| `track.cap.buoy` | `Leave by {leave} · {access footnote}` | `Your leave time, {leave}, for the {dep} ferry. {access, spoken}.` |
| `track.label` | (group name) `Sailings` | |

The vocabulary is checked against the "Never" list: no "approaching",
"arriving", "at the dock" or "live". "Likely boarding" and "departed"
already appear in the rows. The `{access footnote}` reuses the footnote's
existing `Walk 22 min + 5 min margin` string, lower-cased by the engine
where the language needs it. "Ferry" follows the operator noun, as today.

**Wording to confirm with the owner:** `you'll miss it` is his phrase. It
is used **only** for a confident location reach of `cannot`. Without
location the engine doesn't know where you are, so it says
`past your leave time`. Both lean toward "leave now / take the next one",
which is the conservative side.

## Accessibility

- **Each boat is an element** with its spoken sentence. So is the buoy,
  ordered right after your boat. The track becomes a group labelled
  `Sailings` that is **no longer hidden** from assistive tech. This
  reverses motion-accessibility.md's "track hidden" and spec §17's "no
  information", for this direction only.
- **Order is departure time** (earliest first), not left to right: the
  track runs later on the left, which would read backwards.
- **Keyboard (web, Mac, iPad keyboard):** one tab stop (roving tabindex),
  starting on your boat. ←/↓ moves to a later boat and →/↑ to an earlier
  one, matching the visual direction. Home/End jump to the ends, Esc
  dismisses. Focus shows the caption (no auto-dismiss while focused), and
  focusing an off-frame boat pans the window to it. Try it in the study by
  tabbing past the mode buttons.
- **VoiceOver / TalkBack:** swiping to a boat pans it into view and shows
  its caption for sighted helpers. Each element is a 44 pt / 48 dp target.
  **Open question: adjustable or not.** With 7+ sailings, per-boat elements
  make the track a long swipe. An alternative is one adjustable element
  (`accessibilityAdjustableAction` on iOS; on Android, a
  pair of custom accessibility actions, never progress semantics) whose value is the focused
  boat's sentence, with swipe up and down to move along the day. We
  recommend **per-boat elements on the web and Android and adjustable on
  iOS**, but the constraint says "each boat an element", so the study ships
  per-boat everywhere. The rows below carry the same facts, so neither form
  is the only path.
- **No progress semantics.** No element says or implies where a vessel is.
- **Touch:** with VoiceOver or TalkBack on, the drag-to-peek isn't there.
  Element navigation replaces it.
- **Largest text and 320 pt:** the caption wraps. The lane is reserved at
  the height of the tallest caption the current answer could show at this
  width and text size (like today's `LANE_WIDEST_LABEL`), so a tap never
  moves the rows. See `14-320-largest-text.png`. At AX5 that is three lines
  of reserved space under the wave, which is a cost.
- **Light and dark** use only the v3 tokens (`ink`, `ink2`, `panel`,
  `blue`, `rule`). The hairline is `ink2`, at 3:1 or better on `panel` in
  both.

## What it changes

**Engine (Swift `Track.swift`, Kotlin `Track.kt`, TS `track.ts`). Edit
`build.mjs` first and hand-write the expectations (invariant 1).**

1. **Membership:** `track.boats` lists **every usable sailing of the same
   service date** from the first one still in port (or lingering) to the
   last. The roles are `primary`, `later` (new), `pastLeave`, `boarding`
   (new, now a role rather than only a lane caption) and `departed` (folded
   in from `track.departing`). `next` becomes plain `later` with a flag.
   This reverses Q17 ("next not drawn") and rewrites spec §2.3.
2. **Layout:** the piecewise poses (§3.1 rules 1, 4, 5: leaveGap, passGap,
   rescale) give way to a linear x with `s = (xDock − 40) / 55` per width,
   plus `pan` and the pass gap. W (`max(60, ceil10(T + 20))`) goes away and
   `rescaled` is always false. The new outputs are `leaveMarkMinutes`
   (unchanged meaning), `focusPan` (minutes, from the panFor rule) and
   `maxPan`.
3. **Strings:** the caption and spoken pairs above, per glyph, plus
   `track.label`.
4. **Fixtures (`track/cases.json`):** new `continuum` cases (walk, bike,
   drive, bus and another way at one instant, asserting that only roles,
   the buoy and the pan differ), a pass-gap case, a dense-headway case,
   captions in six languages × 12/24 h, and layout `xs`/`pan` at 288 to
   448 pt.

**Apple (`WhenBoatUI`: `TrackScene`, `TrackFoot`, `TrackDrawing`,
`TrackPlay`).** Add the camera pan. Animate the buoy by its animated value
and drive the role cross-fades from it, so the light changes at the
crossing. Drop the rescale cross-fade. Add the caption overlay with its
hairline, the accessibility elements (or adjustable), and drag-to-peek on
iPhone and iPad, but **not** on the Mac popover (scroll wheel or trackpad
there). Rewrite `testTappingTheBoatAndBuoyChangesNothing` as "tapping
shows the engine caption and changes no answer". Woodstock: the lit boat
is its only yellow boat, every later sailing is an outline, and the
70 % "later-sailing mark" retires.

**Android (`TrackFoot.kt`, `TrackModel.kt`, `TrackRules.kt`,
`TrackPlayful.kt`).** The same as Apple, in Compose: `pointerInput` for
tap and drag, with `Modifier.semantics` per boat (or the adjustable
equivalent). `MainModel.kt`'s routeKey stays `from|to`, and a mode change
is not a swap.

**Web board (`track-motion.ts`, `track-foot.ts`, `main.ts`).** The same
model. Add pointer and keyboard handling, which the board has none of
today, and HTML buttons over the SVG (the CSP allows no inline styles, so
use SVG attributes and classes as `track-foot.ts` does now).

**Docs.** spec-draft §2.3, §3.1, §6, §14 (Q11, Q14, Q17), §17;
motion-accessibility.md; mode-picker.md ("Motion: None" becomes the buoy
slide); surfaces.md "Boat progress".

**Widgets, the watch and the Live Activity** keep today's track: no
continuum, no tap.

## Risks

1. **The pier can leave the frame.** When your boat is more than about 47
   minutes out (Walk at 4:59), the window pans and the berth slides
   partly off. The fixed anchor of today's design is then gone, and the
   right-edge fade is the only cue. Alternatives: cap the pan so a piling
   always shows, or compress the far zone (another direction's idea).
2. **Panning moves everything.** A camera pan is honest (distances hold),
   but a rider may read the whole sea sliding as boats moving. Keep pans
   rare: only when your boat would leave the frame, never on a minute step
   unless the light moved.
3. **Short trips put the buoy on the berth.** With `T − B` under about 8
   minutes (Drive here: 5), a boarding or departed boat overlaps the buoy
   (see `09-departed-tap.png`). The halo keeps it legible but it's
   crowded. Today's rule hides the buoy within 24 pt of the berth, and the
   caption could then carry the leave time.
4. **Dense headways** (Woodstock's shuttle, peak 15-minute service): at
   288 pt, 1 minute is about 3.2 pt, so a 10-minute headway is 32 pt, which
   is less than a 40 pt glyph. That needs a rule: shrink later glyphs to
   70 %, or draw every other sailing as a bead. It isn't pinned yet.
5. **Remapping dashed** changes a shipped meaning. Riders who learned
   "dashed = can't make it" now see dashed for "past your leave time" too.
6. **More marks on screen.** Two to four boats plus the buoy, beads and a
   caption push against "calm, busy designs rejected". The fades and the
   single lit boat are the mitigation, and the owner should judge it on a
   device.
7. **Drag versus scroll:** a horizontal drag inside a vertical scroll view
   needs careful gesture arbitration (`touch-action: pan-y` on the web;
   simultaneous gestures on iOS). Drop the peek if it fights scrolling;
   tap-to-pan and the beads still reach every boat.
8. **Accessibility reversal:** making the track interactive reverses a
   settled rule and adds VoiceOver/TalkBack surface to test on devices.
9. **Unverified:** B = 10 is still owner-stated. None of this has been
   tried on a device, with VoiceOver or TalkBack, or in the six languages
   (zh and vi captions may be wider).

## Screenshots

Taken with headless Chromium from this file (2× pixel ratio; the panel
alone unless the name says otherwise). Demo timetable: San Francisco Ferry
Building to Alameda Seaplane, sailing at 3:50, 4:35, 5:20, 6:05, 7:00, 7:45
and 8:30. Access times: walk 22, bike 14, drive 10, bus 18, another way 35,
each plus a 5 min margin.

| File | What it shows |
|---|---|
| `00-study-page.png` | The whole study after Walk → Drive, with the motion log |
| `01-bike-your-boat.png` | Bike at 4:59: the 5:20 is lit just behind the buoy, "leave in 2" |
| `02-walk-past-leave.png` | Walk at 4:59: the 5:20 is dashed past the buoy, the window has panned to the 6:05 |
| `03a`/`03b`/`03c` | Walk → Drive: start, mid-slide (the buoy crossing the 5:20, the light moving) and end (pan back, pier home) |
| `04a`/`04b` | Drive → Walk: mid-slide and end |
| `05-later-boat-tap.png` | Tapping the 6:05, half in the left fade |
| `06-buoy-tap.png` | Tapping the buoy: leave-by and access time |
| `07`/`08` | The 5:20 likely boarding: the lane label, then the tap caption replacing it |
| `09-departed-tap.png` | The departed 4:35 turned away, with its caption (shows risk 3) |
| `10-located-miss-it.png` | With a confident location: "you'll miss it" |
| `11-another-way-far.png` | Another way (35 min): the buoy far out, a small pan |
| `12-last-boat.png` | 7:50 with Walk: the 8:30 is the last boat |
| `13-dark.png` | Dark |
| `14-320-largest-text.png` | 320 pt at the largest text: the wrapped caption in its reserved lane |
| `15-320-dark.png` | 320 pt, dark, the buoy caption wrapping |
| `16-reduce-motion.png` | Reduce Motion after a mode switch (jump and dip, no wobble) |
