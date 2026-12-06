# Plan ahead: draft addition to the leave-time rules

> **Status: DRAFT, not adopted.** This proposes changes to
> [`docs/domain/leave-time.md`](../../../domain/leave-time.md) and new
> golden fixtures. Nothing in `service/fixtures/` or `docs/domain/` has been
> edited. Once the owner approves, the order is: edit
> `service/fixtures/build.mjs` first, run `make fixtures`, then make Swift,
> Kotlin and TypeScript pass (AGENTS.md invariant 1).
>
> Study: [`web/brand/studies/plan-ahead/final.html`](../../../../web/brand/studies/plan-ahead/final.html),
> renders `final-1.png` to `final-10.png` in this folder.

## The need

The owner works backward from the next boat. Two decisions come up:

1. **Wrap up or keep going?** "Should I finish this conversation, or eat
   faster, or just keep going and take the next one?"
2. **When do I set my alarm?** At 10 PM, with few or no boats left, the
   question is when to leave tomorrow. A single "first boat tomorrow" isn't
   enough.

## What changes, in one screen's worth

| # | Change | Where |
|---|---|---|
| 1 | In `leave`/`leaveNow`, the panel's last line states the alternative: `Or keep going until 6:05 · 6:25 ferry`. It is absolute and never ticks. | engine text |
| 2 | When two or fewer boats are left today, the rows show the next service day under one small-caps header. | rows (new `planAhead`) |
| 3 | When nothing is left today, a new state `nextDay` answers the next boat the way the panel does all day: `Leave tomorrow at 5:43 AM`, `6:00 AM ferry · first boat`. | engine state |
| 4 | Evening stays the automatic direction until the last evening boat's leave-by (`TONIGHT`). After it, the morning trip is captioned `TOMORROW MORNING`. | direction |
| 5 | A row followed by an unusual gap says so: `leave 8:38 · then none until 10:26`. | rows |
| 6 | The footnote names every plan behind a time on screen. | footnote |

Nothing else changes. There are no row countdowns, no new surfaces or
colours, and no picked or suggested boat.

---

## 1. The keep-going line (`leave`, `leaveNow`)

Replaces the `next` text in the Text table.

| Condition | `text.next` (h12) | h24 |
|---|---|---|
| `next` exists, has the primary's service date, and is **not** the last usable sailing of that service date | `Or keep going until 6:05 · 6:25 ferry` | `Or keep going until 18:05 · 18:25 ferry` |
| `next` exists, has the primary's service date, and **is** the last usable sailing of that service date | `Or keep going until 10:15 · last boat 10:35` | `Or keep going until 22:15 · last boat 22:35` |
| otherwise | `Last boat of the day` (unchanged) | unchanged |

- Pattern: `Or keep going until {next.leaveBy} · {next.scheduled} ferry`
  and `Or keep going until {next.leaveBy} · last boat {next.scheduled}`.
  Main-screen time format: no day period in h12.
- `next.leaveBy` is the same per-sailing value as before: a delay never
  adds time, a fresh earlier estimate brings it forward, and a cancelled or
  skipped sailing is never `next`.
- "Last usable sailing of that service date" means that no usable sailing on
  the board with the same `serviceDate` departs after it. A cancelled later
  sailing doesn't count.
- The line never ticks. Only the headline counts down, and its rules
  (floor seconds, inclusive deadline, `Leave now` below 60 s, `H hr M min`
  below 3 h, `Leave at` from 3 h) are unchanged.
- **New key `text.nextShort`** for surfaces that need one short line
  (medium widget, Lock Screen rectangular, watch). In `leave`/`leaveNow` it
  is exactly the old string: `Next option: leave 6:05`, or `Last boat of the
  day`. Glanceable surfaces therefore don't change in leave states.
- Layout: if the line can't fit on one line, it wraps at the separator and
  the dot is dropped there (as Woodstock D already does for the detail).
  Measured at 16 pt on a 390 pt phone, both forms fit on one line (252 pt and
  300 pt of 314 pt).
- Spoken: "Or keep going until 6:05 PM, for the 6:25 PM ferry." and "Or keep
  going until 10:15 PM, for the 10:35 PM ferry, the last boat."

## 2. New state `nextDay` (nothing left today)

### When

Inserted in "Choosing the answer", directly after the `leave`/`leaveNow`
row:

| Condition (evaluated in order) | state |
|---|---|
| primary exists and (its local departure date, its service date, **or its leave-by's local date** is today) | `leaveNow` if secondsLeft < 60, else `leave` |
| **coverage is non-null, today's date status is `service` or `noService`, primary exists, and its plan day is reachable** | **`nextDay`** |
| board coverage is null | `unverified` |
| … the existing rows, unchanged … | |

- **Leave-by today counts as today** (an extension of the primary test). A
  12:15 AM ferry with a leave-by of 11:55 PM tonight is a countdown
  (`Leave in 55 min`), never a plan for tomorrow. Today this case reads
  `Next: tomorrow 12:15 AM ferry · leave by today 11:55 PM` with no
  countdown.
- **Plan day** = the terminal-local date of the primary's leave-by.
- **Reachable** = the plan day is at most today + 7, and every board date
  strictly after today up to and including the plan day has status
  `service` or `noService`. Verified no-service days are never stretched over
  unverified ones. If any date on the way is `notCovered`/`unknown`, or
  nothing is catchable within 7 days, the existing `noMoreToday` /
  `noServiceToday` rows apply unchanged (`No verified timetable for tomorrow
  yet`, `No verified timetable after Tue Dec 8`, `No boats in the next N
  days`).
- The primary is still the engine's first catchable sailing, ordered as
  today. Nothing is chosen from a commute window and nothing is "picked".
  The panel answers the next boat, the same as it does all day.
- Expired data is never `nextDay` and never "No boats".

### Text

**Day word** `{day}`, from the plan day relative to today:
`tomorrow` (today + 1), the full weekday `Tuesday` (today + 2 to + 6), or
`Mon Dec 14` (today + 7, so it never collides with today's weekday).

| key | h12 | h24 |
|---|---|---|
| headline | `Leave tomorrow at 5:43 AM` · `Leave Tuesday at 7:10 AM` · `Leave Mon Dec 14 at 5:43 AM` | `Leave tomorrow at 05:43` |
| detail | `6:00 AM ferry · first boat` | `06:00 ferry · first boat` |
| next | see "Skipped days" below, else `null` | same |
| nextShort | the `next` line if there is one, else `Next option: leave 6:13 AM` when a second catchable sailing has the primary's service date, else `null` | `Next option: leave 06:13` |
| notes | rules 1 and 2 only: `10:35 ferry cancelled` / `skips this stop` for today's sailings between now and the answer, and `Past your usual leave time for the 10:35 ferry` while it is still in port. Rules 3 and 4 can't apply. | |
| zoneNote | unchanged | |

- The headline uses the day period in h12, because it names another day
  (the same rule as `Next: …`). In h24 there is no unit.
- `· first boat` is appended when no usable sailing with the primary's
  service date departs before the primary. Otherwise the detail is
  `6:30 AM ferry`.
- When the departure's local date differs from the leave-by's, the detail
  carries the departure day: `Mon 12:15 AM ferry` (and `· first boat` is
  dropped).
- **Panel layout.** `headlineLayout` splits `Leave {…} at` into the blue
  lead and the figure: lead `Leave tomorrow at`, figure `5:43 AM`. Regex:
  `^(Leave (?:in|(?:.+ )?at)) (\d.*)$`. The day period is a unit set at
  **32 pt Semibold** so its caps are as tall as the 44 pt unit's x-height
  (`min`). That is a new size in `tokens.md`, needed on all three
  platforms. The figure never wraps. At accessibility sizes the number steps
  down until `5:43 AM` fits on one line (108 + 38 pt at 390 pt, AX5). The
  lead's last two words are bound (`tomorrow&nbsp;at`), so `at` is never
  left alone on a line.
- **No remind action** in `nextDay`. Nothing is due now. Tapping a row
  opens the existing reminder sheet, and a leave alert set at bedtime is
  how a rider "sets the alarm".
- Spoken: "Leave tomorrow at 5:43 AM, for the 6:00 AM ferry, the first
  boat." Trait: not "updates frequently", because nothing ticks.

### Skipped days (`text.next` in `nextDay`)

Let *k* be the number of board dates strictly between today and the plan
day. They are all verified and have no catchable sailing on this pair, by
construction. *todayEmpty* is true when no usable sailing on the board has
today's service date (a `noService` day, or a `service` day with zero trips
for this pair).

| todayEmpty | k | `text.next` |
|---|---|---|
| false | 0 | `null` |
| true | 0 | `No boats today` |
| false | 1 | `No boats tomorrow` |
| otherwise | | `No boats until {Day}`: `No boats until Monday`, `No boats until Mon Dec 14` |

`No boats today` and `No boats tomorrow` are existing strings used for a new
condition: the whole pair at pair level, alongside a later boat. That needs
its own fixtures. `No boats until {Day}` is new. Status is always in words,
never colour: the day appears in the headline, in this line, and in the
block header.

### nextTextChange

No change to the function. `nextDay` is an "other state with a primary", so
it refreshes at the earlier of the next terminal-local midnight and
`primary.leaveBy + 1 ms`. At midnight the plan day becomes today, the state
becomes `leave`, and the number doesn't move:

| instant | headline | detail | next |
|---|---|---|---|
| Mon 23:59:59.999 | `Leave tomorrow at 5:43 AM` | `6:00 AM ferry · first boat` | — |
| Tue 00:00:00.000 | `Leave at 5:43` | `Leave home by 5:43 · 6:00 ferry` | `Or keep going until 6:13 · 6:30 ferry` |

## 3. The plan-ahead block (rows)

A new pure function, `planAhead(boards, now, plans, commute | null, shownPair,
answer, clock)`, returns `{ date, trip, header, spokenHeader, sailings[≤6],
emptyLine }` or `null`. Platforms lay it out. It is pinned by a new
`service/fixtures/plan-ahead/cases.json`.

### When it shows

| answer state | block |
|---|---|
| `leave` / `leaveNow`, with **2 or fewer** sailings left today on the shown pair (catchable and "today" by the primary test, counting the primary) | shown. It **replaces** today's rows, because the panel already names every remaining boat (the answer in the detail, the other in the keep-going line, or `Last boat of the day`). |
| `leave` / `leaveNow` with 3 or more left | not shown (today's 3 rows, unchanged) |
| `nextDay` | always: the rows are the plan day's sailings |
| `noMoreToday`, `noServiceToday`, `expired`, `unverified` | never. The panel's detail already says why. |

There is no clock threshold. Switching happens at the third-to-last
sailing's `leaveBy + 1 ms`, which is already a row-change instant in the
in-app `nextChange`, or at midnight, which is already in `nextTextChange`.
The answer changes sailing at the same instant, so the existing 200 ms
cross-fade covers it (instant with reduced motion).

Examples with the real Monday timetable, SF → Seaplane, walk 15 + 5:

| now | left today | block |
|---|---|---|
| 7:49 PM | 8:10, 9:05, 10:35 | no |
| 7:50:00.000 PM | 8:10 (leave 7:50, inclusive), 9:05, 10:35 | no |
| 7:50:00.001 PM | 9:05, 10:35 | yes |
| 9:40 PM | 10:35 | yes (W2) |
| 10:50 PM | none (the morning trip shows, `nextDay`) | yes (W3) |

### Which trip and which day

- **Commute, leave states, shown trip is the evening trip.** The block is
  the commute's **morning** trip (home → work) with the morning plan's
  access and margin (12 + 5 = 17 here), because that's tomorrow's trip.
- **Otherwise** (`nextDay`, browsing, Woodstock, or a commute already showing
  the morning trip): the shown pair. In `nextDay` the block is always the
  panel's pair and the panel's sailing's service date, so panel and rows
  agree.
- **Day** (leave states): the first service date after today that has a
  catchable sailing on the block's pair, reachable through verified dates
  only (as for `nextDay`), within 7 days. The search is pair-level: SF Bay
  Ferry's Saturday is a `service` date with zero Seaplane → SF trips, so
  Friday night's block is Monday.
- **Sailings**: usable sailings whose **service date** is the block's day,
  in effectiveDep order, starting at the first, up to 6. Sailings whose
  service date is today (for example a 12:30 AM trip on today's service day)
  stay in tonight and are never repeated in the block. Cancelled, skipped,
  no-boarding and no-drop-off sailings are removed. Missing realtime is not a
  cancellation. Nothing is invented: if the day has 2 sailings, there are 2
  rows.

### How many rows the phone shows

The fixtures pin up to 6 sailings. Wider layouts (iPad, Mac, web ≥ 720 px,
the large widget) may show more. The phone main screen shows:

| state | rows |
|---|---|
| `leave` / `leaveNow` with the block | 3 (today's usual count) |
| `nextDay` without a `next` line | 4. The panel has no remind action and no next line, and the rows take that space. |
| `nextDay` with a `next` line (`No boats tomorrow`, …) | 3 |

`Full timetable` follows and opens on the block's date. At 390 × 844 the
whole screen, including the footnote, fits without scrolling in W1–W4 and
K1–K3 (measured).

### Header

Route-label role (11 Semibold uppercase `ink2`, +8 %), marked as a heading.
The engine returns sentence case, and the UI uppercases it, as the timetable
header does.

| case | header (engine) | rendered | spoken |
|---|---|---|---|
| block trip differs from the route shown (commute evening → morning) | `Tomorrow morning · from home` | `TOMORROW MORNING · FROM HOME` | "Tomorrow morning, from home" |
| … day after tomorrow or later | `Monday morning · from home`, `Mon Dec 14 morning · from home` | | "Monday morning, from home" |
| … morning plan has no place label | `Tomorrow morning · from Alameda Seaplane` | | |
| same trip as the route | `Tomorrow · Tue Dec 8` (timetable format) | `TOMORROW · TUE DEC 8` | "Tomorrow, Tuesday, December 8" |
| … not tomorrow | `Tue Dec 15` | `TUE DEC 15` | "Tuesday, December 15" |

### Rows

- These are plain v3 rows, ferry first: `6:00  leave 5:43`. Bold always
  means the departure, everywhere on the screen. There is no grid, no new
  component and no new type role.
- In `nextDay` the primary's row is **selected** (Medium `ink`), as the
  answer's row is all day. In leave states the block has no selected row,
  because the answer is tonight's.
- Armed rows show the filled bell, with the label "Reminder set for 5:43
  AM". Tapping a row opens the reminder sheet, and its `Ferry 6:00 AM · Tue
  Dec 8` line already names the day.
- **No relative times on rows.** Only the answer panel counts down. Rows,
  the keep-going line, the block and every glanceable surface are absolute.
- Spoken, for another day: "Tuesday 6:00 AM ferry, leave by 5:43 AM". The
  weekday is used, never "tomorrow", so a row read after midnight is still
  true.

### Empty or unverified block (leave states only)

If the block's day isn't reachable, the block shows its header and one
`ink2` line, the engine's pair-level `noBoatsAhead` for the block's pair,
capped at 7 days. The line is `No verified timetable for tomorrow yet`,
`No verified timetable after Tue Dec 8`, or `No boats in the next 7 days`.
There are no rows. Expired data never says "No boats".

## 4. Direction: the evening hold and one-line captions

### Evening hold

- `holdUntil` is the latest **timetabled** leave-by, `scheduled − (evening
  access + margin)`, among today's usable sailings on the commute's evening
  pair (work → home) whose service date is today. It is taken from the
  cached day file, **ignoring realtime** (estimates and cancellations), so
  the direction is a function of the clock and static data only. It is
  capped at the next local midnight − 1 ms.
- Automatic direction: **evening** when `morning.end ≤ t < evening.end`
  **or** `evening.end ≤ t ≤ holdUntil` (inclusive, like the deadline).
  Otherwise **morning**.
- During the hold, `inWindow` is false, so no routine alerts fire.
- `nextAutoChange` gains `holdUntil + 1 ms` in place of `evening.end` when
  the hold is later. A manual flip made during or before the hold therefore
  lasts until `holdUntil + 1 ms` (`MORNING · UNTIL 10:15`).
- Why: with the default 16:00–19:30 window, a rider still in the city at
  9:40 PM would otherwise see the morning trip (`No more boats today`) and
  miss the 10:35 home. A rider who is already home sees tonight's countdown
  plus tomorrow morning's rows in the block, and tomorrow is one flip away.
- Woodstock and browsing have no commute, so there is no hold.

### Captions (FROM label)

| when | caption |
|---|---|
| during the hold (`evening.end ≤ t ≤ holdUntil`) | `TONIGHT` |
| morning shown, automatic, outside its window, after the evening switch, next commute day is tomorrow | `TOMORROW MORNING` |
| … next commute day later | `MONDAY MORNING` (full weekday) |
| morning shown, automatic, after local midnight and before a commute day's `morning.start` | `THIS MORNING` |
| everything else | unchanged (`EVENING · AUTOMATIC`, `MORNING · UNTIL 7:30`, `EVENING · OUTSIDE COMMUTE HOURS`) |

These replace the two-line `MORNING · OUTSIDE COMMUTE HOURS` at night.
Rendered with the dot bound to both sides (`MORNING&nbsp;·&nbsp;FROM`), so
neither `FROM` nor the dot is ever alone on a line. Spoken: "Tonight. From
San Francisco Ferry Building to Alameda Seaplane Lagoon Ferry Terminal."

The caption follows the commute's days. The panel follows the timetable.
They can only disagree when a pair has service on a day that isn't a
commute day, for example caption `MONDAY MORNING` above `Leave tomorrow at
8:00 AM` for a Saturday boat. Both statements are true.

## 5. Gap note on rows

A row's leave-by gets ` · then none until {next.scheduled}` (`leave 8:38 ·
then none until 10:26`) when **both** of these hold:

- `gapAfter` ≥ 60 min, and
- this is the first sailing of its local day, **or** `gapAfter` ≥
  `gapBefore` + 30 min.

`gapAfter` is the time from this sailing's scheduled departure to the next
usable sailing on the same pair with the same local departure date.
`gapBefore` is the time from the previous one. Both are differences between
instants, so they're DST-safe. They never cross a day boundary or a change
of pair. There is no note on a day's last sailing.

- The note flags a **break in the rhythm**, not a slow headway: Woodstock's
  8:48 → 10:26 (98 min after 22-min gaps) gets it, its 10:26 → 11:34
  (68 after 98) doesn't, and SF's 9:05 → 10:35 PM (90 after 55) does.
- It is static. It changes only when data changes (for example a cancelled
  following sailing), so it adds no refresh instants.
- It appears on main-screen rows, in the block, and in the timetable. Same
  role as the leave-by (17 `ink2`), after an `ink2` dot. When it can't fit,
  it wraps at the dot (measured at 251 pt; the WhenBoat middle column is 278
  pt without a bell).
- Spoken: "8:48 AM ferry, leave by 8:38 AM, then none until 10:26 AM."

## 6. Footnote

The footnote names every plan whose access and margin produced a time on
screen. Its segments are `{primary plan} · {operator} timetable`, then the
block's plan when it differs, prefixed with its window name:

`Walk 15 min + 5 min margin · SF Bay Ferry timetable` / `Mornings: bike 12
min + 5 min margin`

It wraps only at a segment boundary, and the dot is dropped at the wrap.
With no commute mode the plan reads `12 min to the terminal + 5 min margin`
(the study uses this wording because the brief named no mode). Synthetic
data still appends `Demo timetable` (invariant 6). See open question 6.

## 7. Glanceable surfaces (absolute times only)

Nothing counts down except system timers. `leave`/`leaveNow` use
`nextShort`, so they are unchanged. `nextDay`:

| surface | content |
|---|---|
| Small widget | `Leave tomorrow` (lead, 15 medium `ink2`) / `5:43` (52 bold) / `6:00 AM ferry` / `to San Francisco` |
| Medium widget | small layout + FROM/TO + `nextShort` (`No boats tomorrow`, or `Next option: leave 6:13 AM`) |
| Large widget (iPad, Mac) | medium layout on top, then the block header and up to 4 block rows |
| Lock Screen rectangular | `Leave tomorrow 5:43 AM` (bold) / `6:00 AM ferry · San Francisco` / `nextShort`; `ViewThatFits` drops line 3 before clipping |
| Lock Screen inline | `Leave tomorrow 5:43 AM` |
| Lock Screen circular | `TUE` (9 semibold, leave-by weekday) over `5:43` (17 bold) |
| Watch app | the panel (lead, number + day period, detail, next), no rows, wave without the boat |
| Watch complications | rectangular `Leave tomorrow 5:43 AM` / `6:00 AM ferry` / `Next 6:13 AM`; inline `Leave tomorrow 5:43 AM`; circular `TUE` / `5:43`; corner `5:43` with label `Tomorrow` |
| Mac menu bar | the mark only (no time: nothing is due now). The popover is the main screen at 340 pt with the same rules. |
| Android Quick Settings tile | label `Leave tomorrow 5:43`, subtitle `6:00 AM ferry` |
| Live Activity / Android live update | unchanged, with one guard: not started for an alert whose leave-by is more than 8 h away (it would exceed the system limit overnight). The leave alert itself still fires. Unverified on device. |

All of them refresh at `nextTextChange`, which already includes midnight,
plus `nextAutoChange`, which now includes the hold end.

**Woodstock** uses the same engine, strings and rules. It has no commute, so
there is no hold and no captions: the switch is the rider's direction, and
the block is always the shown pair with the timetable-format header. Its
widgets, Live Activity and watch keep D's dark set in both appearances.

## 8. Accessibility and motion

- At AX sizes the answer comes first, then the route (capped at AX2), then
  the block. Nothing truncates: the detail wraps at its separator, the
  figure steps down instead of wrapping, rows wrap at the gap dot, and
  captions bind `·&nbsp;FROM`. See `final-9.png`.
- Headings: the block header. One element: the panel, with the spoken
  summary above.
- Status never by colour: "first boat", skipped days and the gap are words;
  selection is weight; armed is a filled bell plus its label.
- Motion: only the existing 200 ms cross-fade, when the sailing, the
  direction or the state changes. Instant under reduced motion.

## 9. DST and midnight

- Leave-bys are instants (`dep − minutes`). Day words, headers and the
  plan day come from terminal-local dates. Gaps are instant differences.
- Spring forward (Sun 2027-03-14) and fall back (Sun 2026-11-01): `nextDay`
  shows the leave-by in the new offset. Midnight is
  `zonedInstant(date + 1, 00:00)`. The first countdown after midnight uses
  real elapsed time (a 23 h or 25 h night).
- Midnight handover: `nextDay` → `leave` (`Leave at 5:43`, absolute until 3 h
  out). The caption changes `TOMORROW MORNING` → `THIS MORNING`. The block
  header goes, and the rows become today's 3 (one fewer, because the panel
  regains its keep-going line and remind action). The number doesn't move.

---

## 10. Golden fixture cases to add to `service/fixtures/build.mjs`

Times are Pacific. Unless noted, the commute is home = Alameda Seaplane,
work = SF Ferry Building, Mon–Fri, morning 06:30–10:00 (bike 12 + 5,
`home`), evening 16:00–19:30 (walk 15 + 5, `work`). Boards are built from
the real bundled timetable times in the brief: SF → Seaplane Mon 16:30,
17:00, 17:30, 18:25, 19:15, 20:10, 21:05, 22:35, and Seaplane → SF Tue
06:00, 06:30, 07:00, 07:25, 08:20, 08:45, 09:15, 10:10. Every case pins h12
and h24 text and `nextChange`.

### A. Existing scenarios whose expectations change

| scenario | change |
|---|---|
| every `leave`/`leaveNow` scenario with `next` on the same service date (`evening-12-min`, `evening-delay-keeps-leave-time`, `leave-now-25-seconds`, `deadline-*`, `early-departure-moves-deadline`, `stale-estimate-ignored`, `skipped-stop`, `no-drop-off-at-destination`, `hours-away`, `browsing-without-commute`, `device-in-another-time-zone`, `missed-with-delay-estimate`, `delay-cleared`, `far-away-absolute`, `evening-cancelled-selects-next`) | `text.next` → `Or keep going until {next.leaveBy} · {next.scheduled} ferry`, e.g. `evening-12-min`: `Or keep going until 5:45 · 6:05 ferry` / `Or keep going until 17:45 · 18:05 ferry`. New `text.nextShort` = the old string. |
| `no-more-boats-today` (Mon 20:30) | `nextDay`: `Leave tomorrow at 6:50 AM` / `7:10 AM ferry · first boat` / next `null` / nextShort `Next option: leave 8:20 AM`. h24 `Leave tomorrow at 06:50` / `07:10 ferry · first boat`. nextChange unchanged (Tue 00:00). |
| `weekend-no-service` (Sat 10:00, Sun noService) | `nextDay`: `Leave Monday at 6:40 AM` / `7:00 AM ferry · first boat` / `No boats until Monday`. nextChange unchanged. |
| `holiday-no-service` (Fri Dec 25 09:00) | `nextDay`: `Leave tomorrow at 9:40 AM` / `10:00 AM ferry · first boat` / `No boats today`. |
| `next-ferry-after-midnight` (Sat 10:00; Sun service date, departs Mon 00:15) | `nextDay`: `Leave tomorrow at 11:55 PM` / `Mon 12:15 AM ferry` / `No boats today`. h24 `Leave tomorrow at 23:55` / `Mon 00:15 ferry`. |
| `no-verified-timetable-tomorrow`, `no-verified-timetable-after-no-service-day`, `expired-coverage`, `unknown-coverage` | unchanged (not reachable → existing states) |
| direction `late-night-next-morning` (Mon 21:00, no hold input) | caption `TOMORROW MORNING` |
| direction `window-start-minus-one-second` (Mon 06:29:59) | caption `THIS MORNING` |

Existing direction cases pass no evening timetable, so they have no hold and
their `nextAutoChange` stays the same.

### B. New answer scenarios

| id | inputs | expected |
|---|---|---|
| `keep-going-last-boat` | base board, Mon 18:30, walk 15 + 5 | `leave`, `Leave in 10 min`, `Leave work by 6:40 · 7:00 ferry`, next `Or keep going until 7:50 · last boat 8:10` (h24 `… 19:50 · last boat 20:10`), nextShort `Next option: leave 7:50` |
| `keep-going-skips-cancelled-next` | base, 18:05 cancelled, Mon 16:48 | next `Or keep going until 6:40 · 7:00 ferry` (the 19:00); notes `[]`, because the cancelled sailing departs after the answer |
| `keep-going-fresh-earlier-estimate` | 18:05 predicted 18:01, observed fresh | next `Or keep going until 5:41 · 6:05 ferry` (the leave-by moves, the ferry label stays scheduled) |
| `w1-real-evening` | real SF → Seaplane, Mon 16:58 | `Leave in 12 min`, `Leave work by 5:10 · 5:30 ferry`, next `Or keep going until 6:05 · 6:25 ferry`, notes `["Past your usual leave time for the 5:00 ferry"]` (the 17:00 is still in port; the study omits it per the brief), nextChange 16:58:00.001 |
| `next-day-bedtime` | real Seaplane → SF, Mon 22:50, bike 12 + 5, `home` | `nextDay`, `Leave tomorrow at 5:43 AM`, `6:00 AM ferry · first boat`, next `null`, nextShort `Next option: leave 6:13 AM`, nextChange Tue 00:00:00.000 |
| `next-day-midnight-before` / `-after` | same board, Mon 23:59:59.999 / Tue 00:00:00.000 | before: as above. After: `leave`, `Leave at 5:43`, `Leave home by 5:43 · 6:00 ferry`, `Or keep going until 6:13 · 6:30 ferry`, nextChange Tue 02:43:00.001 |
| `next-day-friday-night` | Seaplane → SF, Fri Dec 11 22:50; Sat/Sun `service` with zero pair sailings, Mon service | `Leave Monday at 5:43 AM`, `6:00 AM ferry · first boat`, `No boats until Monday` |
| `next-day-holiday-monday` | Seaplane → SF, Thu Dec 24 22:50; Fri Dec 25 `noService`; Sat/Sun zero pair sailings; Mon Dec 28 service | `Leave Monday at 5:43 AM`, `No boats until Monday` |
| `next-day-seven-days` | plan day = today + 7 (Mon → Mon) | `Leave Mon Dec 14 at …`, `No boats until Mon Dec 14` |
| `next-day-eight-days-not-reached` | first catchable at today + 8 | `noMoreToday` with `No boats in the next 7 days` |
| `next-day-unverified-gap` | tomorrow `noService`, day after `notCovered`, a sailing on day 3 | `noMoreToday`, `No verified timetable after Tue Dec 8` (never stretched) |
| `leave-by-tonight-for-after-midnight-ferry` | Mon 23:00, last Mon boat gone, Tue-service sailing departing Tue 00:15, walk 15 + 5 | `leave`, `Leave in 55 min`, `Leave work by 11:55 · 12:15 ferry` (the leave-by is today) |
| `next-day-dst-spring-forward` | Sat 2027-03-13 22:50 PST, browsing SF → Seaplane, Sun sailing 09:00 PDT | `Leave tomorrow at 8:40 AM`, nextChange 2027-03-14T00:00:00.000-08:00. At that instant: `Leave at 8:40`, secondsRemaining 27600 (7 h 40 min of real time) |
| `next-day-dst-fall-back` | Sat 2026-10-31 22:50 PDT, Woodstock, Sun sailing 08:00 PST | `Leave tomorrow at 7:50 AM`, nextChange 2026-11-01T00:00:00.000-07:00. At that instant: secondsRemaining 31800 (8 h 50 min) |
| `woodstock-k1` | Towards Oakland, Tue Dec 8 17:04, 8 + 2 | `Leave in 12 min`, `Leave by 5:16 · 5:26 ferry`, `Or keep going until 5:38 · 5:48 ferry` |
| `woodstock-k2` | Tue 22:00 | `nextDay`, `Leave tomorrow at 7:10 AM`, `7:20 AM ferry · first boat`, next `null` |
| `woodstock-k3-no-monday` | Sun Dec 13 22:00, Mon `noService` (and a variant with Mon `service`, zero trips) | `Leave Tuesday at 7:10 AM`, `7:20 AM ferry · first boat`, `No boats tomorrow` |
| `woodstock-monday-morning` | Mon Dec 14 09:12 | `Leave tomorrow at 7:10 AM`, `No boats today` |

### C. New `service/fixtures/plan-ahead/cases.json`

Each case takes `{ boards (by pair), now, commute | null, shownPair,
clock }` and pins `{ block: null | { date, trip, header (h12/h24),
spokenHeader, sailingIds[≤6], rows[{ text, gapNote }], emptyLine },
footnoteSegments, nextChange }`.

| id | now | expected block |
|---|---|---|
| `three-left-no-block` | Mon 19:49 (SF → Seaplane) | `null`. Today's rows 8:10, 9:05 `leave 8:45 · then none until 10:35`, 10:35 |
| `boundary-inclusive` | Mon 19:50:00.000 | `null` |
| `boundary-plus-1ms` | Mon 19:50:00.001 | morning trip, Tue Dec 8, header `Tomorrow morning · from home`, sailings 06:00, 06:30, 07:00, 07:25, 08:20, 08:45 |
| `w2-last-boat` | Mon 21:40 (hold, evening) | same block. Footnote `["Walk 15 min + 5 min margin", "SF Bay Ferry timetable", "Mornings: bike 12 min + 5 min margin"]`. nextChange 21:40:00.001 |
| `w3-bedtime` | Mon 22:50 (morning) | Seaplane → SF, Tue Dec 8, header `Tomorrow · Tue Dec 8`, first row selected, footnote `["Bike 12 min + 5 min margin", "SF Bay Ferry timetable"]` |
| `after-midnight-service-date-dedupe` | browsing SF → Seaplane, base board plus a Mon-service trip departing Tue 00:30; Mon 23:30 | `leave` for the 00:30 (`Leave in 40 min`, 1 left). Block: same pair, header `Tomorrow · Tue Dec 8`, sailings 07:10, 08:40. The 00:30 is not in the block |
| `tomorrow-unverified-leave-state` | Mon 21:40, Tue `notCovered` | header `Tomorrow morning · from home`, `emptyLine` `No verified timetable for tomorrow yet`, no sailings |
| `tomorrow-unverified-bedtime` | Mon 22:50, Tue `notCovered` | `null` (`noMoreToday`, panel says why) |
| `expired` | coverage ended yesterday | `null` (`Timetable expired`) |
| `friday-pair-level` | Fri 21:40 | morning trip, Mon Dec 14, header `Monday morning · from home` |
| `browsing-no-place` | no commute, SF → Seaplane, Mon 21:40 | same pair, header `Tomorrow · Tue Dec 8` |
| `woodstock-k2-gap` | Tue 22:00 | Wed Dec 9: 07:20, 07:42, 08:04, 08:26, 08:48 (`then none until 10:26`), 10:26 (no note: 68 min after a 98 min gap) |
| `woodstock-k3` | Sun 22:00 | header `Tue Dec 15`, 07:20 … |
| `gap-first-sailing-of-day` | a day whose first boat is 05:00, then 07:00 | 05:00 row `then none until 7:00` |
| `gap-steady-headway` | hourly midday service | no notes |

### D. New direction cases (`direction/cases.json`)

Add an optional input `eveningTimetable`: today's scheduled evening-pair
departures and statuses, from the day file.

| id | now | expected |
|---|---|---|
| `hold-tonight` | Mon 21:40, last evening departure 22:35 | evening, inWindow false, caption `TONIGHT`, nextAutoChange 22:15:00.001 |
| `hold-last-instant` | Mon 22:15:00.000 | evening, `TONIGHT` |
| `hold-ended` | Mon 22:15:00.001 | morning, caption `TOMORROW MORNING`, nextAutoChange Tue 10:00 |
| `hold-ignores-realtime` | Mon 21:40, 22:35 cancelled in realtime | still evening until 22:15:00.001. The panel is `nextDay` for the evening pair, with notes `["10:35 ferry cancelled"]` |
| `hold-none` | last evening leave-by 19:10 (before 19:30) | unchanged: morning from 19:30 |
| `hold-capped-at-midnight` | last evening departure 00:25 next day, service date today (leave-by 00:05) | hold ends 23:59:59.999; morning at midnight, caption `THIS MORNING`. Known limit: from 00:00 to 00:05 a rider still at work flips once |
| `override-during-hold` | flip to morning at 21:00 | morning, caption `MORNING · UNTIL 10:15` (h24 `UNTIL 22:15`), expires 22:15:00.001 |
| `friday-night-caption` | Fri 22:50 | morning, `MONDAY MORNING` |
| `this-morning` | Tue 00:10 | morning, `THIS MORNING` |

---

## New strings (verbatim)

| string | where |
|---|---|
| `Or keep going until {6:05} · {6:25} ferry` | panel next line, leave states |
| `Or keep going until {10:15} · last boat {10:35}` | panel next line, when next is the day's last boat |
| `Leave tomorrow at {5:43 AM}` · `Leave {Tuesday} at {7:10 AM}` · `Leave {Mon Dec 14} at {5:43 AM}` | `nextDay` headline (lead + figure) |
| `{6:00 AM} ferry · first boat` · `{6:30 AM} ferry` · `{Mon} {12:15 AM} ferry` | `nextDay` detail |
| `No boats until {Monday}` · `No boats until {Mon Dec 14}` | `nextDay` next line |
| `No boats today`, `No boats tomorrow` | existing strings, new pair-level condition in `nextDay` |
| `Next option: leave {6:13 AM}` | `nextShort` in `nextDay` (existing pattern, with the day period) |
| `{Tomorrow} morning · from {home}` · `{Monday} morning · from {home}` · `Tomorrow morning · from {Alameda Seaplane}` | block header, other trip |
| `Tomorrow · {Tue Dec 8}` · `{Tue Dec 15}` | block header, same trip (timetable format) |
| `then none until {10:26}` | row gap note, after ` · ` |
| `TONIGHT` · `TOMORROW MORNING` · `{MONDAY} MORNING` · `THIS MORNING` | route captions |
| `Mornings: {bike 12 min} + {5} min margin` | footnote segment |
| `Leave tomorrow` (small widget lead) · `Leave tomorrow 5:43 AM` (Lock Screen) · `TUE` (circular) · `Tomorrow` (watch corner label) | glanceables in `nextDay` |

Spoken additions: "Or keep going until 6:05 PM, for the 6:25 PM ferry." ·
"…, the last boat." · "Leave tomorrow at 5:43 AM, for the 6:00 AM ferry,
the first boat." · headings "Tomorrow morning, from home" / "Tomorrow,
Tuesday, December 8" · rows "Tuesday 6:00 AM ferry, leave by 5:43 AM" ·
"…, then none until 10:26 AM" · route "Tonight. From …".

No string is removed. In `nextDay`, `No more boats today` and `Last boat
today was …` don't appear, because the state replaces `noMoreToday` when a
plan day is reachable. They remain for the unreachable cases.

## What was rejected, and why

- **Row countdowns** (`in 1 hr 7 min` on rows; studies A and C). They
  duplicate the panel, make the list tick, and add a column. Only the panel
  counts down.
- **A 3 × 2 grid of leave times** (study D). It is a new component and a new
  type role, and its bold meant a different thing from the rows' bold.
- **A window-default "plan" and tap-to-plan** (study B). They imply a boat
  the rider never chose, contradict the engine at midnight (6:13 vs 5:43),
  and move the reminder sheet off the row tap.
- **Hiding or rewriting engine strings client-side** (studies C and D).
  Every change above is an engine string, pinned by fixtures.
- **`Tuesday, Dec 8` dividers that continue the list past midnight**
  (study C). There is one list per screen. The day is the block's header,
  and the list doesn't run off the fold.
