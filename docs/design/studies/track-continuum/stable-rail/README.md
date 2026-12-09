# Track continuum study: the stable rail

**Status: study, not approved.** This is one of three directions for the
owner's request of 2026-12-08: "see all of the boats in a continuum with the
ideal boat … lit up", the buoy sliding when you switch Walk, Bike, Drive and
Bus or another way, and a tap on any boat or the buoy that says which boat it
is and why it's there. Open [`index.html`](index.html) in a browser. It has no
dependencies and no network access.

The spec this would amend is
[`../../motion/spec-draft.md`](../../motion/spec-draft.md) (revision 2, also
a draft). The times are illustrative (SF Ferry Building to Alameda Seaplane
Lagoon, 4:35, 5:20, 6:05, 7:00 and 7:45, arrivals 25 min later), and so are
the travel times (1.6 mi: 33 min walk, 11 min bike ride, 14 min drive, 24 min
by bus or another way, plus 5 min to spare).

## The idea in one paragraph

The wave becomes a **ruler of time that never changes with the mode**. Every
sailing on today's water within the window sits where its time puts it: its
bow is at "minutes until it reaches the pier" on a fixed linear scale. Each
minute it steps toward the pier, as it does today. The **buoy is your
cut-off for the way you're getting there**: it sits `T_eff − B` minutes
before the pier, which depends on the mode and not on the clock. So the buoy
stays still while the boats stream past it, and each boat hops from
"catchable" to "missed" at its own leave-by. Switching modes moves **only
the buoy**, which slides over 600 ms. As it crosses a boat, that boat changes
its look, and the light hops to the first boat still behind the buoy. Nothing
appears, vanishes or blinks because of a mode switch. There is a bonus: **the
gap between the lit boat's bow and the buoy is the countdown**. In
`Leave in 13 min` the bow is 13 minutes of rail short of the buoy.

## Screenshots (`npx playwright`, ambient phase frozen at 0)

| File | What it shows |
|---|---|
| `00-study-page.png` | The study with its controls and legend |
| `01-drive-light.png` | Drive, 4:48 PM: the 5:20 lit, the 6:05 a later option, the 7:00 parked at the start, buoy near the pier |
| `02-walk-light.png` | Walk, the same instant: the buoy is far out, the 5:20 is dashed past it, the 6:05 is lit. **The same three boats sit in the same places as in 01.** |
| `03-switch-walk-to-drive.png`, `03-switch-drive-to-walk.png` | Frames of the 600 ms buoy slide. Looks change as the buoy crosses each boat, the light hops in one beat, and no boat moves |
| `04-tap-target.png` | Tap the lit boat: `5:20 ferry · your boat · leave by 5:01`, and its row is echoed |
| `05-tap-missed-walk.png` | Walk, tap the dashed 5:20: `5:20 ferry · can't walk there in time` |
| `06-tap-buoy.png` | Bus or another way, tap the buoy: `Leave by 4:51 for the 5:20` |
| `07-boarding-tap.png` | 4:30, walk: the 4:35 dashed at the berth, `4:35 ferry · likely boarding` |
| `08-departed-tap.png` | 4:36, drive: the 4:35 turned away from the pier, dim, `4:35 ferry · departed` |
| `09-leave-now-drive.png` | 5:01, drive: `Leave now`, the lit boat's bow at the buoy |
| `10-dark-tap-later.png` | Dark, bike, tap a later option: `6:05 ferry · leave by 5:49` |
| `11-narrow-largest-tap.png` | 320 pt and largest text: three boats fit, and the caption wraps into its reserved two-line lane |
| `12-today-compare-drive.png` | The "today's boat list" comparison: in drive, only the lit 5:20 is drawn (today's rules drop the 6:05) |
| `13-narrow-dark-bike.png` | 320 pt, dark, bike, with a tap |

## States: one look per meaning, told apart by shape

| State | Look (WhenBoat) | Where it sits | Meaning |
|---|---|---|---|
| **Your boat** (`target`) | The mark, solid `ink` with its `blue` speed dash. **Exactly one.** | Behind the buoy (left of it). Bow at the buoy at `Leave now` | The boat the number is for: `answer.primary` |
| **Later option** (`later`) | Complete outline: `panel` fill, 1.5 pt `ink2` solid stroke, no dash | Further back on the rail | Catchable, and not the one the number is for |
| **Past your leave time** (`missed`) | The same outline with a **dashed** stroke (2.5 on, 2 off) | Past the buoy, up to the berth | Your leave-by for this mode has passed: `pastLeave`. Includes a boat that is likely boarding |
| **Departed** (`departed`) | The dashed outline **mirrored** (bow away from the pier), at no more than 55 %, then 32 % | Pulls up to 18 pt clear of the berth | Left in the last 2 minutes (today's linger, made tappable) |
| **Parked** | A later option, clamped to the rail's start | `xStart` | The first sailing beyond the window. Only one is ever parked; it starts stepping once it is inside W |
| **Buoy** | Lamp buoy, `ink` (unchanged) | `T_eff − B` before the pier: mode only | Your leave-by line. Hidden when there's no lit boat or `T_eff ≤ B` |

- **Dashed now means "not for you any more"**, which matches how the owner
  reads it ("I've completely missed that one … departed … or boarding").
  This **reverses question 14**. Today dashed means a confident `cannot`
  reach, and only with location. Here every past-leave boat is dashed, and
  the `cannot` vs `tight` difference moves into the caption's words.
- Nothing depends on colour or opacity alone. Solid, outline, dashed and
  mirrored-dashed are four shapes. The departed boat's dimming is extra.
- **Woodstock:** the lit boat is the one yellow boat. Later options use the
  existing 70 % later-sailing mark, and missed boats the dashed `ink2`
  outline. With one vessel, each glyph is a sailing, which the continuum
  makes clearer.

## Layout (time only)

```
W         = fixed per route and plan, never per mode (see "Window")
lin(m)    = xBerth − (min(m, W) / W) × (xBerth − xStartBow)      xBerth = width − 53 (docked bow)
bow(s)    = lin(minutesToDock(s))                                   minutesToDock as in spec §2.2 (gridNow, floor)
buoyX     = min(lin(T_eff + line − B) + 6, xBerth − 8)              +6: the bow touches the float at Leave now
```

- **Boats never move on a mode switch**, so §1's rule "x moves only with the
  timetable" becomes literally true. It also removes the piecewise
  `leaveX`/`passX` layout (poses 1, 4 and 5) and the cross-fade on rescale.
- **The overlap rule stays** (44 pt; priority target, boarding, later
  soonest first, missed latest first, departed, parked). Since x is time
  only, which boats are dropped can't change with the mode either.
- **Known overlap: a missed boat can sit on the buoy.** For about 20 minutes
  after its leave-by (its 40 pt hull at 2 pt/min), a missed boat's hull
  overlaps the buoy (02, 05). The buoy is drawn **in front of** missed and
  departed boats, over its `panel` halo, so the cut-off always reads.
  Today's pass gap (pose 4) would keep it clear, but only by breaking "time
  only" in that zone. Owner question A.
- **The buoy clamps near the pier.** For a fast mode (bike: `T_eff − B` =
  6 min, 12 pt), the buoy is held 8 pt short of the berth. A boat that is
  catchable but less than about 4 minutes from the pier can then have its
  bow past the clamped buoy. This is rare, and its solid look says it's
  yours.

### Window

The continuum only works if W holds about 3 headways. With 45-minute
headways, W = 60 holds one boat (today's rule would park the 6:05 at
4:48). Proposed:

```
W = max(60, ceil10(T_slowest + 20), ceil10(2.5 × typical headway)), capped at 150
```

- `T_slowest` is the largest typed or band `T` among the modes the picker
  offers, so **no mode switch rescales the rail**. Bus or another way's own
  time counts as typed. Editing that time can rescale, and that is a plan
  change, which cross-fades the whole rail (200 ms).
- Typical headway is the median gap between today's sailings in the
  direction shown, from the engine, pinned in fixtures.
- Alameda: max(60, 60, 120) = **120**. That is 2.0 pt/min at 358 and 1.45
  pt/min at 288, and 45-minute headways sit 91 pt and 65 pt apart.
- The Woodstock shuttle (about every 15 to 20 min): W = 60, 2.9 pt/min at
  288, with boats 44 to 58 pt apart. That is tight but fits with the 70 %
  later marks. Dense commute peaks (Vallejo, Oakland/Alameda) need the
  overlap rule's fixtures checked at 288.

## Motion

| Event | Motion | Reduce Motion |
|---|---|---|
| Minute step | Every boat steps one minute, 1.2 s glide (unchanged). The buoy doesn't move | Jump in place |
| Leave-by passes | The lit boat hops past the buoy in that step; solid to dashed, and the next boat outline to solid, 600 ms cross-fade (today's role switch) | 200 ms cross-fade |
| **Mode switch** | **Buoy slides 600 ms ease-in-out (sine).** Each boat the buoy crosses changes its look (outline ↔ dashed) over 250 ms, starting 125 ms before the buoy reaches its bow. **The light hops in one beat**: the old and new lit boats change together, timed to the crossing of whichever of them the buoy passes. Boats don't move, appear or vanish. The headline cross-fades 200 ms (unchanged) | The buoy fades in at its new place (200 ms); looks cross-fade 200 ms together |
| Buoy appears or disappears | Fade 200 ms (in 300 ms) | 200 ms |
| A sailing enters the window | It fades in at the rail's start, 300 ms (unchanged) | 200 ms |
| Departure | Turns (mirrored cross-fade), drifts up to 18 pt clear of the berth over its 2 minutes (55 %, then 32 %), then fades | Placed, then fade |
| **Tap** | The glyph bobs faster and rocks ±3° for 2 s (today's §17.1), with a light haptic. The caption cross-fades in over 200 ms | No wobble; caption 200 ms |
| Caption ends | Stays 4 s, then fades 200 ms back to the lane's resting content (`⚠ Likely boarding` or nothing) | Same |
| Ambient | Wave drift and bob, unchanged, and only while the answer is current | Off |

The mode-picker spec's "Motion: None" (docs/design/mode-picker.md) needs one
exception: the buoy slide and its crossings.

## The caption

- **Where:** in the reserved label lane under the wave, which already exists
  for `Likely boarding`. It is centred under the tapped glyph and clamped to
  the panel's 22 pt inset. It is one line at default sizes; the lane
  reserves two lines from AX1 up, capped at AX2 like the You line.
- **Lifetime:** 4 s. A second tap on the same glyph dismisses it, a tap on
  open water dismisses it, and a tap on another glyph replaces it.
- **It follows its sailing.** If you switch modes while it shows, the caption
  re-words in place for the same sailing (for example from `5:20 ferry ·
  your boat · leave by 5:01` to `5:20 ferry · can't walk there in time`) and
  restarts its 4 s. That is the "why did it change" the owner asked for.
- **Row echo (optional):** while the caption shows, the sailing's row below
  gets a `panel` background. Drop it if it reads as busy.
- **Hit testing:** the nearest drawn glyph along the track within 36 pt, the
  whole foot height (at least 44 pt), under every control. The buoy is a
  target; the departed boat **becomes** a target.

### Strings (engine, new; English shown, needed in en, es, zh-Hant, zh-Hans, tl, vi)

The tap hint is engine output (invariant 2), pinned in `track/cases.json`
for 12 and 24 h. Visible strings use the row clock style with no AM or PM;
spoken strings use the spoken clock.

| Key (proposed) | Visible | Spoken |
|---|---|---|
| `track.tap.target` | `{time} ferry · your boat · leave by {leaveBy}` | `{time} ferry. Your boat. Leave by {leaveBy}.` |
| `track.tap.targetNow` | `{time} ferry · your boat · leave now` | `{time} ferry. Your boat. Leave now.` |
| `track.tap.targetBoarding` | `{time} ferry · your boat · likely boarding · leave by {leaveBy}` | `… Your boat, likely boarding. Leave by {leaveBy}.` |
| `track.tap.later` | `{time} ferry · leave by {leaveBy}` | `{time} ferry. A later option. Leave by {leaveBy}.` |
| `track.tap.pastLeave` | `{time} ferry · past your leave time` | `{time} ferry. Past your leave time.` |
| `track.tap.cannot.{walk,bike,drive}` | `{time} ferry · can't walk there in time` (bike, drive) | `{time} ferry. You can't walk there in time.` |
| `track.tap.boarding` | `{time} ferry · likely boarding` | `{time} ferry. Likely boarding. Past your leave time.` |
| `track.tap.departed` | `{time} ferry · departed` | `{time} ferry. Departed.` |
| `track.tap.buoy` | `Leave by {leaveBy} for the {time}` | `Your leave-by, {leaveBy}, for the {time} ferry.` |
| `track.group` | — | `Today's boats on the timetable. Their places aren't tracked.` |

- `cannot` is used only where the engine's reach class is a confident
  `cannot`. The study stands that in with "location mode and 5 or more
  minutes past the leave-by"; the engine's real rule replaces it.
- Never used: `approaching`, `arriving`, `at the dock`, `on its way`,
  `live`, `location`.
- "Ferry" follows the route's vehicle noun (Woodstock: `shuttle`).
- `you'll miss it` was considered and rejected as stronger than the data. A
  delay could still save you, and the engine never promises a miss.

## Accessibility

- **The track stops being hidden.** It becomes a group (`track.group`)
  holding one element per drawn glyph: the buoy first, then boats in
  departure order. Each element's label is its spoken caption. On Apple each
  is a plain element with the `button` trait and no hint. Activating it
  shows the visible caption (no announcement, since the label already said
  it). On Android each is a semantics node with `Role.Button` and
  `contentDescription`, merged so TalkBack reads one sentence. Hidden or
  dropped glyphs have no element.
- **Adjustable instead?** One adjustable element ("Today's boats, 5:20 PM
  ferry, your boat, leave by 5:01 PM", swipe up or down for others) is
  quieter in the swipe order, but it hides the count and has no Android
  equivalent that TalkBack users expect. **Recommendation: one element per
  boat**, at most 4 or 5. The rows already carry the same facts, so the
  group could also be skipped entirely by owner choice. Owner question C.
- **Web:** each glyph gets a transparent `<button>` over it with
  `aria-label` = the spoken caption, a roving tabindex (one Tab stop), and
  Arrow Left/Right to move by place on the rail, Home and End, Enter or Space
  to show the caption, and Escape to dismiss. Pointer taps use nearest-glyph.
  The study builds exactly this.
- **Nothing is carried by motion.** The light hop and the buoy slide are
  shown by the end state's shapes. Reduce Motion gives the same states with
  200 ms cross-fades. The caption names its sailing, so no pointer or caret
  is needed when nothing wobbles.
- **Contrast** is unchanged (`ink2` on `panel` 5.1:1 and 6.6:1). The dashed
  stroke's dash pattern is visible at the outline's 1.5 pt, and the study
  shows it at 288 pt.
- **Largest text:** the glyphs don't scale, and the caption lane grows to two
  lines. At AX5 the panel text wraps (11), and the rail is unaffected.

## What changes

**Engine (`track()`, all three: Swift `Track.swift`, Kotlin `Track.kt`,
TypeScript `track.ts`). Edit `service/fixtures/build.mjs` first:**

1. **Membership:** a new role `later` for every usable same-day sailing
   after the primary whose `minutesToDock < W`, plus the first one at or
   beyond W as `parked`. `next` folds into `later`. This reverses Q17.
2. **Window:** the W rule above, with `typicalHeadwayMinutes` and
   `T_slowest` as inputs. This reverses "W uses typed T" and touches Q11.
3. **Layout:** drop the piecewise `leaveX`/`passX`, so `x = lin(m)` and
   `buoyX` is clamped. Rewrite `layout` fixtures at 288, 308, 358, 398 and
   448, plus the overlap table with the new priorities.
4. **Looks:** `look` per boat (`solid | outline | dashed | turned`), with
   dashed for every `pastLeave` (reverses Q14), and departed becomes a
   listed, tappable boat.
5. **Captions:** `tap` (visible) and `spoken` per glyph, plus the buoy's and
   the group label, for 12 and 24 h, in 6 languages.
6. **Mode-switch choreography** stays in layout (UI), but the hand-off rule
   ("light changes when the buoy crosses old or new target") is pinned in
   `motion` like `drawOrder`, so all three platforms agree.

New hand-written scenarios: the same instant in each of the four modes,
asserting identical boat x values and only buoyX and the looks changing;
boarding plus a missed boat; departed with the caption; parked; Woodstock
dense headway at 288; line allowance (below).

**Apple** (`TrackScene`, `TrackFoot`, `TrackDrawing`): remove the rescale
cross-fade on mode change; add the crossing-timed look changes; turn
`TrackTaps` into captions plus per-glyph accessibility elements; make the
departed linger a target; replace `testTappingTheBoatAndBuoyChangesNothing`
with a caption test; add a draw order with the buoy in front of
missed/departed. Mac popover (308) and iPad (448) need layout checks.

**Android** (`TrackFoot.kt`, `TrackModel`, `TrackPlayful`): the same.
`relaid` no longer fires on a mode change; semantics nodes per glyph;
`TrackTapTest` asserts the caption; screenshot tests at 288 and 48 dp
targets.

**Web** (`track-motion.ts`, `track-foot.ts`, `main.ts`): the web gains tap
for the first time (buttons as above). `routeKey` stays `from|to`. The web
also builds the track itself (motion-accessibility.md says it keeps the
static foot until then).

**Docs:** spec §1 (time-only, now literal), §2.2, §2.3, §2.4, §3.1, §6,
§17.1; `motion-accessibility.md` (the tap now carries information; the
track isn't hidden); `mode-picker.md` "Motion: None"; `surfaces.md`;
`tokens.md` (four looks).

## Risks and open questions

- **A. Missed boats over the buoy.** Honest, but busier than today's pass
  gap. Alternatives: the pass-gap hop (breaks time-only for about 27 pt), or
  drawing missed boats on a lower lane (rejected: a second line).
- **B. The window grows to 120 min**, so steps are 1.45 to 2 pt a minute
  and the lit boat creeps more slowly than today. Watched over a minute it
  barely moves, which is calmer but less legible as a countdown. The
  bow-to-buoy gap and the number carry it.
- **C. Accessibility verbosity:** four or five more swipe stops above rows
  that say the same thing. Per-boat elements, adjustable, or hidden.
- **D. Line allowance.** With a per-sailing boarding line, the buoy is the
  lit boat's leave-by. A later boat without a line can be "missed"
  (or catchable) on the wrong side of the buoy by up to the line's minutes.
  Its look and caption are right, but its place relative to the buoy isn't.
  Today's pose 5 handles this by holding it; time-only can't.
- **E. Implied tracking.** More boats moving together looks more like a
  traffic map. Mitigations: the group label says their places aren't
  tracked; the parked boat at the start reads as a queue, not a vessel; no
  boat moves faster than the clock.
- **F. Dashed remap.** "Past your leave time" with a delay estimate could
  still be catchable. Conservative rules keep it dashed (round toward
  missed), which matches invariant 4.
- **G. Caption lane collision** with `Likely boarding`. The caption wins
  for 4 s, and the boarding status is still in the rows and panelSpoken.
- **H. Departed made tappable** reverses §17.2 ("never tappable"). It is
  needed for "4:35 · departed", which the owner asked for.
- **I. No live data.** Nothing here depends on realtime. If realtime
  returns, delays don't move a boat's x except by `effectiveDep`, in
  minute steps, as today.
