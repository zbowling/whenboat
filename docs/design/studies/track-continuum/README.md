# Track continuum study

**Status: study. The recommended direction was approved by the owner on
2026-12-08; the spec is [`../../track-continuum.md`](../../track-continuum.md).** Owner request, 2026-12-08: when you switch
between Walk, Bike, Drive and Bus or another way, boats on the panel's
track disappear and reappear because the rules recalculate which boats make
sense. Instead, show **all the boats in a continuum**, with the one you're
going for lit up, and **the buoy sliding** to your cut-off as you switch.
**A tap on any boat or the buoy** should say which boat it is and why it
looks that way ("that's the 5:30 … you're going to miss it", or a dashed
one that has departed or is boarding). Boats need an identity that survives
a mode switch. The owner asked for a design review to experiment.

Each study is a self-contained `index.html` with no dependencies or network
access. Open it in a browser. Times are illustrative. The spec they would
amend is [`../motion/spec-draft.md`](../motion/spec-draft.md) (revision 2,
a draft).

## The explorations

| Direction | Idea | Files |
|---|---|---|
| **Stable rail** | x is time only on a fixed linear rail. A mode switch moves only the buoy, and the light hops to the boat behind it | [`stable-rail/`](stable-rail/README.md) |
| **Focus window** | A camera frame that pans to the lit boat, with off-frame boats as beads and drag-to-peek | [`focus-window/`](focus-window/README.md) |
| **Quiet scrub** | A curved axis g(m) = m/(m+80), with scrub to select, hover, and double dots | [`quiet-scrub/`](quiet-scrub/README.md) |
| **Recommended** | The stable rail with the review's grafts and fixes | [`recommended/`](recommended/index.html), [spec draft](recommended/spec-draft.md) |

## The review

The design review (2026-12-08) read each README and its screenshots. It
then ran each study headless at one instant (4:48; 4:59 for the focus
window), at 390 and 320 pt, in every mode, and logged each per-boat
button's x, size and accessibility label. The score is 1 to 5, where 5 is
best; for engineering cost, 5 is cheapest.

| Criterion | Stable rail | Focus window | Quiet scrub |
|---|---|---|---|
| Owner's asks (stable boats, buoy slides to the cut-off, lit target, tap to identify incl. dashed, boarding, departed) | **5** | 3 | 4 |
| Calm (not busy) | **4** | 3 | 3 |
| Never implies live tracking | **4** | 3 | 2 |
| Clarity of "which boat am I catching and why" | **5** | 4 | 4 |
| Accessibility (VoiceOver/TalkBack, targets, large text, Reduce Motion) | **4** | 4 | 3 |
| Narrow widths (320 pt, largest text) | **4** | 3 | 3 |
| Engineering cost across Apple, Android, web and the engine | **4** | 2 | 2 |
| **Total (35)** | **30** | **22** | **21** |

What decided it:

- **Stable rail.** The probe confirmed that every boat's x is identical
  across all four modes; only the buoy and the looks change. On a linear
  axis, the gap from the lit bow to the buoy is the countdown itself. Dashed
  reads as "not for you any more". Targets are 44 × 56, the web has a roving
  tabindex, and it is the cheapest to build (no pan, gestures or curve).
  Defects: (a) a missed boat sits under the buoy for about 20 minutes;
  (b) in Drive, the departed linger was drawn on the catchable side of a
  buoy clamped near the pier; (c) W = 120 leaves the 7:45 off the rail;
  (d) it needs `typicalHeadwayMinutes` and a W rule; (e) the line-allowance
  mismatch.
- **Focus window.** Boats move on a mode switch: in the probe the 5:20
  shifted 59 px between Bike and Walk. Off-frame beads stack 3 or 4 hit
  targets on one rect. Camera pans and peek read most like tracking, and
  gesture arbitration is the most expensive. It showed a five-chip picker
  (the real one has four modes). Its "you'll miss it" is stronger than the
  data.
- **Quiet scrub.** Boats are stable, but the curved axis makes them speed up
  near the pier (about 3.5 pt/min there against 0.5 far out), which reads
  like a vessel arriving, and distances stop reading as time. At 320 pt its
  dot grouping drew the 7:45 out of time order, and the bug carried into the
  accessibility labels. Dashed keeps the shipped "can't make it" meaning.
  The lane grows on tap and moves the rows.

## Recommendation: the stable rail, with grafts and fixes

Built in [`recommended/index.html`](recommended/index.html) and specified in
[`recommended/spec-draft.md`](recommended/spec-draft.md).

**Grafts:**

- From quiet scrub, the caption is a bold title, then the status
  (`**5:20 ferry** · your boat · leave by 5:01`). From the focus window, a
  hairline and dot tie it to its glyph.
- The **buoy caption carries the plan**: `**Leave by 5:01** · Drive 14 min
  + 5 min margin`. This comes from the focus window.
- The words `next option, leave 5:46` (focus window) and `might make it if
  you leave now` (quiet scrub). `can't walk there in time` is used only for
  a confident `cannot`. `you'll miss it` is never used.
- The **reserved lane** is sized to the widest caption the plan can show, so
  neither a tap nor a mode switch moves the rows (focus window).
- From quiet scrub: pointer hover on Mac and the web, the light haptic, the
  caption sticking to its sailing across a mode switch, and the 8 % blue
  wash on its row.

**Fixes:**

- A departed boat **sails on past the berth, under the pier**, so it can't
  sit on the catchable side of a buoy near the pier.
- A missed boat under the buoy keeps its place. The buoy is in front on a
  3 pt halo (owner question A).
- W is sized so a typical headway fits at 288 pt. A crowded boat shrinks to
  a **bead in its own place** instead of vanishing, and a crowded parked
  boat waits as a bead at the rail's start.

No scrub or drag-to-peek in v1. Accessibility uses one element per boat in
departure order, with the buoy after its boat, inside a group labelled
"Today's boats on the timetable. Their places aren't tracked." Widgets, the
watch and the Live Activity keep today's track.

### Screenshots (`recommended/`, ambient phase frozen)

| File | What it shows |
|---|---|
| `00-study-page.png` | The study with its controls, legend and notes |
| `01-drive-light.png`, `02-walk-light.png` | 4:48, Drive then Walk: the same boats in the same places, with the buoy and the light moved |
| `03a/b/c-switch-drive-to-walk-*.png` | The 600 ms buoy slide: the 5:20 turns dashed as the buoy crosses it, the light hops to the 6:05, and no boat moves |
| `04-tap-target.png` | `5:20 ferry · your boat · leave by 5:01`, with its row washed |
| `05-tap-next-option.png` | `6:05 ferry · next option, leave 5:46` |
| `06-tap-dashed-cant-walk.png` | Walk: the dashed 5:20, `can't walk there in time` |
| `07-tap-dashed-might-make-it.png` | Walk at 4:44: `might make it if you leave now` |
| `08-tap-buoy-bike.png` | The buoy: `Leave by 5:04 · Bike 11 min + 5 min margin` |
| `09-boarding-tap.png` | 4:30, Walk: the 4:35 at the berth, `likely boarding · can't make it` |
| `10-departed-tap-drive.png` | 4:36, Drive: the 4:35 past the berth under the pier, `departed` |
| `11-caption-follows-before/after.png` | Tap the 5:20 in Drive, switch to Walk: the same caption re-words |
| `12-dark-bike-tap-later.png`, `13-dark-walk.png` | Dark |
| `14-narrow-largest-tap.png` | 320 pt and largest text, with a two-line reserved lane |
| `15-narrow-dark-buoy.png` | 320 pt, dark, Bus or another way, the buoy's caption wrapping |
| `16-dense-320-walk.png`, `17-dense-320-drive.png` | A 15-minute timetable at 288 pt (W = 50). The 5:05 is closing on the boarding 4:50 and isn't drawn (spec §2.4, question F) |
| `18-leave-now-drive.png` | 5:01, Drive: `Leave now`, the bow at the float, the 7:45 waiting as a bead at the start |
| `19-reduce-motion-switch.png` | Reduce Motion, after the switch: the same end state, with no slide |

Open questions for the owner are in
[the spec draft, §9](recommended/spec-draft.md#9-open-questions-for-the-owner).
