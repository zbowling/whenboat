# The commute model: where you are, where you're going and your time to the terminal

> **Built on its recommended options.** The apps (Apple and Android,
> WhenBoat and Woodstock) and the web board run the commute model: the trip
> picked for you, trip memory and the migration from saved commutes. The
> **(recommended)** options are open under [Owner questions](#owner-questions).
> Not built: the break line (`breakAfter`) and `onMyWayTarget`.
> [Cross-platform parity](#cross-platform-parity) lists where the three
> builds agree beyond the fixtures, and
> [state.md](../state.md) what is built where. Every tuning number is
> unchecked until fixtures pin it and real use confirms it. The geometry
> numbers come from research on the beta travel table
> `tt-261205-b30d9b2a` and are not checked in the field.
>
> **Fixtures for sections 1 to 3 and the captions** are built on the
> recommended defaults: pace label set A in three steps, the trip memory
> that keeps `near` and `est`, and every other "(recommended)" choice. They
> are [`near/`, `pace/` and `trip/cases.json`](../../service/fixtures/README.md#the-commute-model-near-pace-trip),
> and the engines (TypeScript, Swift and Kotlin) pass every case. Each open
> choice sits in one place there (`paces`, `gettingThere`, `constants`), so
> a different pick is a small change. Where this page was ambiguous or
> disagreed with itself, the fixtures pin the conservative reading and say
> so in each group's description; the fixtures win. Those readings are
> written into the sections below and marked **Pinned**; two of them are
> owner questions 18 and 19.
>
> **Bike.** `Getting there` has `Bike`, estimated from the travel table's
> bike layer like walk and drive, and `Custom time` replaces `Bike,
> bus or another way`. The rules are in
> [travel-time.md "Bike"](travel-time.md#bike) (decisions B1 to B6,
> questions B1 to B15); `pace/`, `near/`, `trip/` and `migration/cases.json`
> carry the bike cases, which the three engines pass. Built in the apps
> (WhenBoat and Woodstock on Apple and Android) and on the web board.
>
> The design study is
> [`web/brand/studies/setup/index.html`](../../web/brand/studies/setup/index.html)
> (the ask, the auto-picked screen at home and at work, the one-tap
> override, the three pace label sets with the buffer, the screen with
> location off, the ask and Settings at the largest text size, the first
> long walk, and the web board's ask).

Rules on this page follow [leave-time.md](leave-time.md) and
[travel-time.md](travel-time.md): instants, the injected clock, the board's
time zone, engine strings pinned by [`service/fixtures/`](../../service/fixtures/README.md).
If prose and fixtures disagree, the fixtures win.

## Requirements

1. **Pick the direction from where you are.** Show the trip from the
   terminal you're closest to: at work, the ferry terminal there; at home,
   your local one.
2. **No "name your commute" setting.** The app estimates the time to the
   terminal from where you are. At the office, a glance shows the next
   boats, with when to leave for each and when it arrives, so you can tell
   someone picking you up when to come. On the way the words may flip to
   "you have this many minutes to get to the ferry". Keep v1 simple.
3. **Settings are two things, in friendly words.** A **pace** choice that
   scales the time WhenBoat works out, as a percentage, not minutes, and
   reads as "how fast you get to the terminal" (from "I usually need a few
   more minutes" to "I'm fast"). Below it, an explicit **buffer**: extra
   minutes to arrive early (the line may be long), default 5
   ([Arrive early defaults to 5](#arrive-early-defaults-to-5)).
   No typed-minute steppers as the normal control.
4. **Ask for location.** One clear ask with the reason, as part of setup.
   The typed screen is only the fallback for a rider who refuses, and the
   app never nags.
5. **Be automatically smart.** Pick the **closest terminal** across all
   terminals, assume the **likely destination**, **remember earlier trips
   on the device** (terminal pairs and times only, never coordinates) and
   assume the return journey later the same day. A manual pick always wins
   and is one tap.
6. **On the way the headline is `You have 14 min`**, with one line under it
   such as `On track · 5 min to spare`, or the `Can't walk to the 5:20
   ferry in time` note and the next boat. On the track the buoy is "be
   there by" (the green line) and the pier is departure (the red line), the
   same on the app screen and the Lock Screen.

## In one paragraph

WhenBoat asks for location once, in setup, and says why. With it, every
time the main screen appears the app shows the trip it thinks you want:
**from** the terminal you're plainly closest to, **to** where you usually
go from there (or back where you came from today), with a leave time worked
out from where you are. One tap changes it and the app learns from the
change. Settings has two friendly controls: **your pace**, which scales
WhenBoat's estimate and can never drop below a physically possible floor,
and **arrive early**, a buffer in minutes that starts at 5. The app keeps a
small **trip memory** on the device (which terminals, roughly when, which
terminal you were nearest and about how many minutes away; never
coordinates), which is also what lets widgets, the watch and a rider with
location off see the right direction. A rider who refuses location
picks a terminal once and gets a plain time to the terminal instead. Every
row also shows when the boat **arrives**. On the way, the headline is `You
have 14 min`.

## What v1 is

v1 has five pieces:

| | Piece | The rider's moment | Depends on |
|---|---|---|---|
| a | **Arrival** on every row, and the boat you're on until it arrives ([section 4](#4-the-office-glance-leave-and-arrive-for-each-boat)) | at the office, telling someone picking them up when to come | **built** (engines and rows) |
| b | **The ask, and the trip picked for you**: closest terminal, likely destination, trip memory, one-tap override ([sections 1](#1-setting-up) and [2](#2-which-trip-choosetrip)) | "at work I see the ferry terminal and at home my local terminal" | travel-time.md's table and location code |
| c | **Pace and buffer** ([section 3](#3-travel-time-the-estimate-your-pace-and-the-buffer)) | "it only takes me 10 minutes"; "maybe the line gets long" | b |
| d | **On the way**: `You have 14 min` ([section 5](#5-on-the-way)) | "did I leave too late?", and whether to let the person picking them up know | live-activity.md |
| e | **The break line** (`After this one, none until 10:26`) ([section 6](#6-woodstock-do-i-wrap-up-quickly)) | Woodstock: "do I wrap up quickly?" | nothing |

### The first slice, and what waits

The page describes the whole design so that its parts agree. It doesn't
all ship at once. **The first slice is four things: the ask, the closest
terminal with the way back, the pace and the buffer.** It is complete
without the rest.

| In the first slice | Waits for a later slice |
|---|---|
| The ask and the fallback ([section 1](#1-setting-up)), with their [accessibility](#accessibility) | The first-time hint line, if it's wanted at all (question 3) |
| The closest terminal, the way back the same day, what you last chose from here, and the one-tap pick ([section 2](#2-which-trip-choosetrip)) | The after-midnight carry in the time-of-day rule |
| The pace, in three steps ([Pace](#pace)) | Set C's five stops |
| The buffer ([The buffer](#the-buffer)) | |
| `Getting there`: `Walk` (the default) ([Getting there](#getting-there)) | `Drive` on its own; `Walk or drive`, removed in 1.1 |
| The usual time: typed, 10, or learned once five days exist ([Without an estimate](#without-an-estimate-your-usual-time)) | A list of typed times for terminals other than the one on screen |
| Migration, including a leg by bike or bus ([section 8](#8-migration-from-todays-commutes)) | |
| Arrival (**built**) and the break line, which needs nothing else | On the way ([section 5](#5-on-the-way)) |
| Widgets and the watch on the decision | The web board's ask card, if the owner picks it (question 14); location on the Mac |

What an earlier draft proposed and is not built is listed once, in
[Not built on purpose](#not-built-on-purpose).

## 1. Setting up

### The first run

One screen, before the main screen is ever drawn, in the app's own design
(v3 Sky panel; Harbor night in Woodstock). No account. The other screens of
the first launch come after the trip is set up:
[flows/welcome.md](../flows/welcome.md). UI labels are owner copy, but for
the button and the line above it, which are engine strings (`welcome.*`):

| Part | WhenBoat | Woodstock |
|---|---|---|
| Headline | `Where are you leaving from?` | `Which side are you on?` |
| Reason | `WhenBoat can find your closest terminal and work out when you need to leave, from wherever you are.` | `Woodstock can tell which dock you're closer to and when you need to leave.` |
| Promise | `Your location stays on this device unless you turn on More exact times.` | the same |
| What comes next | `You'll be asked about location next. If you say no, you pick your terminal from a list.` | `You'll be asked about location next. If you say no, you switch sides yourself.` |
| The one button | `Continue` | the same |

- `Continue` raises the OS prompt (When In Use only, with the
  purpose string in [Permission strings](#permission-strings)). The button
  is the only thing in setup that can raise it.
- A no in that prompt goes to [the fallback](#the-fallback-pick-a-terminal).
  A device with no location to ask for goes there from `Continue`.
- The screen is shown once per install. `askedAt` is kept **on the device
  only**, in the same file as the trip memory, never in the backed-up
  settings. So a restore to a new phone or a reinstall shows the ask again,
  once: the OS permission doesn't come back with a backup, and neither does
  the record of having asked.
- **The switch shows what's true.** `useLocation` is the rider's wish and
  is backed up; the OS grant isn't. `Use my location` reads on only when
  both hold. A restored `useLocation: true` with no grant behaves as
  location off (rule 4 and the usual time) until the rider answers the ask
  or turns the switch on.
- What a screen reader hears and how the screen lays out at the largest
  text size: [Accessibility](#accessibility).

### What each answer does

| The rider's answer | What happens next | Later |
|---|---|---|
| **Allow While Using App** (Android: While using the app), precise | One fix (up to 15 s, the panel reads `Finding your terminal…`, a UI label). The main screen appears with the closest terminal and its likely destination, `NEAR YOU`. Between close terminals the first fix is enough to show the trip, without the caption until its [confirming fix](#hysteresis-nearhold); if that fix names another terminal, the trip changes to it. No other setup step. | Fixes as in [When fixes are taken](#when-fixes-are-taken). |
| **Allow Once** (Android: Only this time) | Exactly the same for this visit. What the rider looked at goes into the trip memory like any other visit. | When the grant lapses the app does **not** ask again on its own. The next visit shows what [memory and time of day](#without-a-located-terminal) pick, and the picker's `Closest to me` row asks again when the rider taps it. |
| **Don't Allow**, Location Services off, or restricted | [The fallback](#the-fallback-pick-a-terminal), with no comment about the refusal. | Never asked again. Settings shows `Use my location: Off` with `Open Settings`; the picker's `Closest to me` row opens the same place. |
| **Precise Location off** (iOS), **Approximate** (Android) | The fallback, with one line above the list: `Your location is set to approximate, so WhenBoat can't tell which terminal is closest.` and `Open Settings`. | An approximate fix never picks a terminal and never gives an estimate (as travel-time.md). If the rider turns Precise on, the next visit picks for them. |
| Allowed, but **no fix in 15 s** (indoors) | The fallback with `Couldn't find you just now. Pick a terminal and WhenBoat will try again next time.` A fix cancelled because the app went away for a moment (iOS does this as its prompt closes) is not a miss: the panel keeps reading `Finding your terminal…` and the fix is taken again. | The next visit takes a fix as usual. |
| Allowed, and the rider is **far from every terminal** or outside the table | The fallback with `You're a long way from the ferry right now. Pick the terminal you'll use.` | Location stays on; it decides once the rider is in the area. |
| The rider dismisses the prompt without choosing (Android back, web) | As Don't Allow, except `Closest to me` can still ask. | |
| **A restore to a new phone, or a reinstall** (settings come back, `askedAt` and the grant don't) | The ask, once, exactly as on a first run. Until it's answered the app uses the restored settings with no location: the restored typed times, pace and buffer. | `Continue` answers as [a known trip](#a-trip-already-known) when the settings brought one back, else as any row above. |

While `Finding your terminal…` shows, `Pick a terminal myself` (Woodstock on
iPhone: `I'll pick`) opens the list at once. Location stays on, and the
terminal picked there is a [manual pick](#a-manual-pick), so a fix that lands
later doesn't change it.

**A first run that didn't finish goes on.** An app closed before its first
trip was remembered (a look takes [10 seconds](#trip-memory)) knows no trip
when it is opened again. With location on it shows `Finding your terminal…`
again and starts from the terminal the first fix names, as in the first row
above, never on the region's default pair. The rows for no fix and for a
rider far away hold too. The same is true after `Forget my trips`, from the
next launch.

`setupState`'s `find` says when to look for a terminal, right after the tap
and at a launch alike: the ask is answered, location is on, and no trip is
remembered, picked or set up. This is for the apps. The web board has no
`Finding…` screen, and says so in its note under the route.

The main screen **never** raises a location prompt by itself. With location
off and no time typed or learned for FROM, WhenBoat shows only the blue
`Set where you're leaving from`. With one, the mode row shows with Walk, Bike
and Drive greyed, and nothing above it. Woodstock always shows the greyed row,
with `Turn on location` above it. A tap on that line, on a greyed way or on the
greyed `On my way` opens a sheet that says why and how
([mode-picker.md, "With location off"](../design/mode-picker.md#with-location-off)).
Settings and the picker's `Closest to me` row offer it too.

### A trip already known

The answers above are for a rider with no trip. When one is remembered, picked
or set up on this device, `Continue` goes straight to the main screen
with that trip, and the location updates it when it lands, as on any later
visit. `Finding your terminal…` and the list never show. With a refusal, an
approximate position, no fix, or a rider far away, the known trip stays, with
its usual time.

### The fallback: pick a terminal

One list, in the app's design:

- Title `Where do you catch the boat?` (Woodstock has no list: its fallback
  is the main screen with `Towards Oakland` selected, as today.)
- Every terminal with service, by name. One tap picks it.
- The destination is filled in for the rider ([Likely destination](#likely-destination))
  and the main screen opens. Changing the destination is the same one-tap
  picker as everywhere else.
- The time to the terminal starts at the plain default, `10 min to the
  terminal`, and is changed in Settings ([Without an
  estimate](#without-an-estimate-your-usual-time)). Setup never asks for
  minutes.
- One line under the list, `ink2`: `You can change this any time by tapping
  the route.` (UI label, owner copy.)

### The one-tap override

- **Flip** (the round button, one tap): swaps FROM and TO.
- **Tap a stop** (FROM or TO): a picker sheet opens on that stop. One tap
  picks and closes. UI labels, owner copy:

  | Part | Label |
  |---|---|
  | Title | `Leaving from` on FROM, `Going to` on TO |
  | First row (FROM only) | `Closest to me`, with the located terminal's name under it when there is one |
  | First section, FROM only, while location has placed the rider | `Near you`: up to 4 terminals the rider could start from, the quickest way there first, none when that is one terminal ([Near you](#near-you-the-pickers-closest-terminals)) |
  | The rest | `All terminals`: every terminal, by name, the ones under `Near you` included; on TO, only terminals with service from FROM |

  **Rows are names only.** The picker never shows minutes, a distance or a
  way of getting there beside a terminal: that would be a second set of
  numbers derived from location, with no rule for firmness or pace behind
  them. The time to the trip's FROM is shown in the footnote and on
  [the journey line](#the-journey-line)
  above FROM, which repeats the footnote's own number beside an exact
  straight-line distance.
- The first time the app picks a trip for a rider, one quiet line sits
  under the route: `Not your trip? Tap to change.` (UI label, `ink2`). It
  goes after the rider's first pick or the third visit, whichever comes
  first, and never returns (recommended; owner question 3).
- A pick wins at once, shows no caption, and is remembered
  ([A manual pick](#a-manual-pick)).
- While `On my way` runs there is no flip button and no picker
  ([While a trip runs](#while-a-trip-runs)).

#### A pick changes one end

One engine function, `pickStop`, pinned by `trip/cases.json` `pickStop`:

- **Leaving from.** TO stays while the picked terminal has boats to it. Picking
  the terminal that is TO swaps the trip, when there are boats that way.
  Otherwise TO becomes the picked terminal's
  [likely destination](#likely-destination). A terminal with no boats to
  anywhere changes nothing.
- **Going to.** FROM stays. A terminal with no boats from FROM changes nothing.
  Picking the terminal that is FROM swaps the trip, when there are boats that
  way. The picker leaves that terminal out, so this only guards a list drawn
  before the trip changed.
- **Has boats** means the timetable has the pair at all, not that a boat runs
  that day. A swap onto a day without one shows `No boats today`, as the flip
  does.
- Retired terminal ids are followed to their replacements first.
- An arrive-by time set for the old TO ends when TO changes, as with a flip.

#### Near you: the picker's closest terminals

Built on the web board, Apple and Android, from one engine function on
each (`nearYou` in `engine/near.ts`, `Travel.nearYou` in WhenBoatKit's
`Near.swift`, `nearYou` in `android/core` `Near.kt`) and pinned by
`near/cases.json` `nearYou`. Listing only `nearestTerminal`'s terminal or
candidates would leave one name once one terminal is decisive, the same
one `Closest to me` already shows. The rows are ordered by the time to get there.

`nearYou(table, fix, grant, now, held, listed) → terminal ids`:

- **held**: the hold's terminal, else its candidates (`located(nearHold)`).
  Nothing held, no readable table, or a grant that is denied or approximate:
  no group, as before.
- **reach**: from `fix`, the last fix `nearHold` acted on (its
  `nearestTerminal` result named a terminal or candidates and wasn't close
  and imprecise), read with the `now` it was taken at, so the rows follow
  the hold and don't lapse with the fix's age. Kept in memory beside the
  hold, never stored. With no such fix, or one `nearestTerminal` places
  nowhere, there is no reach. Otherwise: `nearestTerminal`'s terminal (or
  its candidates, in its order), then every other terminal of the travel
  table that is not more than 20 km away (`far`) and whose **way there is
  at most 30 minutes** (`nearYouReachMinutes`), the quickest first.
- **The way there**, in minutes, from the cells alone:
  `q = min(⌈walk hiMax × 3 / 4⌉, drive hiMax)` over the modes the fix gives
  a value for (`nearerEnd`'s disc: a 254 cell, a terminal reached only
  across a listed bridge, gives none). Walk cells are 50 m, so
  `⌈× 3 / 4⌉` is `travelBand`'s walk minutes before its pads (age, crossing
  delay); drive cells are minutes, before parking. A terminal with no value
  in either mode has no `q` and is never in reach. Ties: the smaller walk
  `hiMax` (a terminal with a walk value before one without), then id.
- **The rows**: held, then reach, each terminal once, only terminals the
  picker lists, **at most 4**. No group when that is **one terminal** (the
  one `Closest to me` already names) or every terminal the picker lists
  (it would repeat `All terminals`; Woodstock's two docks).
- Names only, as every row of the picker. It changes no trip, hold,
  answer, leave time or string: `chooseTrip`, `nearHold` and the candidates
  are as they were.
- **Said once.** On Apple and Android, assistive tech hears "selected" on
  one row of `Leaving from`: `Closest to me` while automatic (no pick is
  live), else the FROM under `Near you` when it is listed there, else under
  `All terminals`. The checkmarks (Apple) and radios (Android) still show
  on every row of the current terminal. Apple's rows have their own
  identifiers (`near-pick-<id>` under `Near you`, `pick-<id>` under `All
  terminals`). The web board's `<select>` has one selection.

On the shipped table (fixtures `alameda-city-hall`, `bohol-circle-gate`,
`ferry-building`, every `q` a drive there): Alameda City Hall lists Bohol
Circle, Seaplane Lagoon and Main Street (the candidates), then Harbor Bay
(15 min, before Oakland's 16 and Jack London's 17); the Bohol Circle gate
lists Bohol Circle (`nearestTerminal`'s terminal), Oakland (11), Main
Street and Seaplane Lagoon (14 each, Main Street's walk the shorter); the
Ferry Building's gate has no group: South San Francisco's 35-minute drive
is over 30, so the rows would be the Ferry Building alone.

### Settings

`Your timing`. Labels are UI labels, owner copy:

| Setting | Stored | Default | Notes |
|---|---|---|---|
| `Your pace` | `pace`: one of the steps in [Pace](#pace) | the middle step (100%) | Shown while location is on. Its footer shows the effect on the estimate in hand: `From here now: 21 min → 17 min`. |
| `Arrive early` | `bufferMinutes`, 0…30 | **5** (Woodstock **2**) | A stepper in whole minutes. Footer: `Extra minutes at the terminal, in case the line gets long.` A stored value is the rider's and is kept, except a 0 stored before the default became 5, which becomes the default once ([Arrive early defaults to 5](#arrive-early-defaults-to-5)). |
| `Getting there` | `terminals[id].gettingThere`: `walk`, `bike`, `drive`, `other`, per terminal; `gettingThere`, the same four, is the default for a terminal with no choice of its own | `walk` | **Remembered per terminal** ("Yes, per terminal"): it is the trip's FROM's, and Settings names it in one line, `From {terminal}`. Shown while location is on (and precise), in Settings and as the main screen's [mode row](#getting-there) under the route, under one rule; a change in either shows in the other. Four explicit choices: `Walk`, `Bike` (built, [travel-time.md "Bike"](travel-time.md#bike)), `Drive`, `Custom time` (was `Bike, bus or another way`) ([Getting there](#getting-there)). `Walk or drive` (`auto`) was removed in 1.1; a stored `auto` becomes per-terminal choices once ([Getting there](#getting-there)). WhenBoat never assumes a car. `Custom time` has no estimate and uses a typed time. |
| `Time to the terminal` | `terminals[id].typedMinutes` | 10 | **Only shown when there's no estimate to use**: location off, or `Custom time`. **One row, for the terminal on screen** (its name is the row's label). A short list of choices (5, 10, 15, 20, 30, 45, 60 min), not a stepper. Other terminals get their own time when the rider is leaving from them. With location on, the row sits right under `Getting there` on Apple and Android. |
| `Use my location` | `useLocation` | on after `Use my location` in setup, else off | The switch; it reads on only with the OS grant ([The first run](#the-first-run)). Turning it on is a rider tap, so it may raise the OS prompt. Status rows `Location is off for WhenBoat` and `Precise Location is off`, each with `Open Settings`, as today. |
| `Trips WhenBoat remembers` | the [trip memory](#trip-memory) | empty | A row that opens the list on its own page (the web board unfolds it in place), never printed in Settings itself: everything the memory holds, in words, with `Forget my trips`. |

A rider who never opens Settings gets: location as answered in setup, the
middle pace, `Arrive early` at 5 (Woodstock 2), a walk.

**With location off, Settings is three rows**: `Time to the terminal` (one
row), `Arrive early`, and `Use my location` with `Trips WhenBoat
remembers`. No pace (there's nothing to scale) and no `Getting there`
(there's no table to choose). That's all that's left of the typed-minute
controls: one number, from a list.

### Stored shape

A changed shape never reuses an old key (an older build decoding a new
shape under an old key throws, and both apps then start over). New keys are
decoded tolerantly.

```
settings (backed up like today's settings)
  useLocation        = boolean                             the rider's wish; the OS grant is never stored
  pace               = "quick" | "usual" | "unhurried"     (step ids, not labels; a 5-step set adds "brisk" and "easy")
  bufferMinutes      = 0…30
  gettingThere       = "walk" | "bike" | "drive" | "other"     the DEFAULT for a terminal with no choice of its own (per terminal); bike: built (travel-time.md "Bike"); an older build reads it as walk. "auto" (Walk or drive) until 1.1: migrated to per-terminal choices once, and read as walk anywhere
  gettingThereAsked  = boolean                             the rider has chosen a way of getting there (Settings or the mode row; before 2026-12-08 also `Not walking?`)
  terminals          = { [terminalId]: { typedMinutes, ownTime, drove, gettingThere } }
                       typedMinutes: a time the rider chose, or one carried over by migration
                       ownTime: true when the rider gets to this terminal their own way (a migrated bike or bus leg); never an estimate there until they opt in
                       drove: true when a migrated drive leg left from it (usualLine; the boarding line adds no minutes since build 6)
                       gettingThere: the rider's way of getting to this terminal (the mode row and Settings write it for the
                                     trip's FROM); absent: the default. A value a build doesn't know reads as walk
  pendingGettingThereMigration = boolean (Apple and Android)  the auto migration's trip-memory half is still owed (see Getting there)
  carriedMinutes     = number | null                       a browse time a migrated rider had changed from 10: every terminal
                                                           with no time of its own reads it as its typed time
  seed               = { from, to } | null                 the terminal picked from the first run's list, or the migrated
                                                           commute; on the web `wb:route`, the last trip picked
  owed               = what the move from commutes still has to store or say: seeded trips, and the one-time note's list until
                       it is closed (Apple `pendingTripMigration`, Android `carryOver`, the web `moved`, the list only).
                       Nothing else of an older version's commutes is kept (section 8)

device file (one file, this device only, never backed up or synced)
  setup              = { askedAt: instant | null }         see The first run
  trips              = Entry[]                             see Trip memory
  pick               = { from, to, setAt, lastShownAt, at: terminalId[] } | null      see A manual pick
  hint               = { visits, done }                    `Not your trip? Tap to change.`: the visits that showed it, and
                                                           whether the rider has used the picker
  estimatesTable     = "tt-…" | null                       the travel table the trips' estimates came from
                                                           (travel-time.md "Usual time and the travel table")
  ends               = both ends of the trip               see design/arrive-by.md; on the web in `wb:prefs`

decision (its own file, outside backups; shown by widgets and sent to the rider's own watch; rebuilt from the two above)
  decision           = { madeAt, timeline: [{ at, from, to, minutes, mode }] }      see Widgets, the watch and the Mac
    Apple adds, each optional:
      pastDate (on a leg)   looks before the leg's date gave the same minutes, so they may read `Your usual`
      locationOff           location was off when the app decided
      neverTimed            the terminals with no time of the rider's and no look that timed a trip there
    Its widgets and the watch read only this file. Android's surfaces work all three out from the settings, the memory
    and the grant when they draw.
```

## 2. Which trip: `chooseTrip`

One pure engine function decides the trip on screen: FROM and TO.

### Precedence

The first rule that applies wins.

1. **A trip in progress** ([section 5](#5-on-the-way)). The trip's
   terminals stay until it ends. Location never changes them
   ([While a trip runs](#while-a-trip-runs)). iPhone, iPad and Android give
   the engine the running trip. The web board has none.
2. **A manual pick that's still live** ([A manual pick](#a-manual-pick)).
3. **A located terminal** `N` ([Closest terminal](#closest-terminal-nearestterminal),
   held by [`nearHold`](#hysteresis-nearhold)). FROM and TO come from the
   first of:
   - **return:** today's memory has a trip that ended at `N` (`X → N`).
     Show `N → X`, for the most recent such trip.
   - **habit:** memory has trips looked at while near `N`. Show the pair
     with the highest score ([Likely destination](#likely-destination)).
     FROM is usually `N` itself, but a rider who always overrides to the
     next terminal along gets that one.
   - **default:** `N →` its default destination.
4. **No located terminal** (location off, denied, approximate, no fix, on
   the water, far away): [memory and time of day](#without-a-located-terminal).
5. **Never towards where you are**: an automatic
   answer of rule 3 or 4 whose TO is plainly where the rider is gets turned
   round ([below](#never-towards-where-you-are-rule-5)). A trip in progress
   and a pick are never turned.

```
chooseTrip({
  catalog:    terminals and the pairs with service (from the bundled timetable)
  boards:     what Likely destination and the time-of-day rule need (sailing counts, last departures)
  timeZone, now
  trip:       { from, to } | null
  pick:       { from, to, setAt, lastShownAt, at } | null      after settlePick
  located:    { terminal, candidates[], confirmed, demo } | null      nearHold's output
  memory:     Entry[]
  seed:       { from, to } | null          the fallback's pick or the migrated commute, until memory has entries
  fix:        { observedAt, accuracyMeters, speedMps, onLand, crowMm{ id: mm }, demo } | null
                                           rule 5: the freshest fix as straight lines (never coordinates)
}) → {
  from, to,                                null only with source none (no memory, no seed, no location)
  source:     trip | pick | near | return | usual | recent | timeOfDay | none
  guessed:    boolean                      the destination is the app's own default guess
  caption, spokenCaption                   engine strings (null for none)
  nextChange: instant | null               the next instant a rule that needs no location may change the answer
}
```

- Pure, with the injected `now`. Operator time zone throughout, so a phone
  in New York still splits at noon Pacific. Day boundaries come from
  terminal-local **dates**, never "+ 24 h" (pinned across both DST changes).
- The platform runs it **before** it resolves the board, so the travel band
  is looked up to the chosen FROM terminal.
- **Nothing changes under the rider's thumb.** While the main screen stays
  visible, the trip on it changes only when the rider taps, when a trip
  starts, when `nearHold` confirms a different terminal, or when a new fix
  turns the trip on screen round (rule 5: a fix that leaves it as it is
  keeps it, so it never lets a clock rule in). Rules that turn
  with the clock (return, time of day) apply the next time the screen is
  shown. After a tap, location changes nothing for 15 minutes
  ([A manual pick](#a-manual-pick)). When the trip does change on its own,
  a screen reader says so once and focus stays where it was
  ([Accessibility](#accessibility)).
- `chooseDirection(commute, now, override)`, the choice between a saved
  commute's two legs, is still in each engine, and no app calls it
  ([The cleanup step](#the-cleanup-step)).
- **Pinned** (fixtures, 2026-12-07):
  - Every stored id is followed through the catalog's `replacedBy` before
    any rule reads it: the trip, the pick and its `at`, `located.terminal`
    and its candidates, the seed and every memory entry.
  - **The engine never turns a trip round onto a pair the catalog has no
    service for.** A located return is taken only from entries whose
    reversed pair is in `catalog.pairs`; without a located terminal the way
    back and the time-of-day turn treat such a pair as `lastBack none`.
  - A located terminal with no pair from it, and candidates none of which
    has one, fall through to rule 4. Between candidates the default is
    taken from the first candidate that has a pair.
  - A located return has source `near` (its caption is `NEAR YOU`);
    `return` is rule 4's way back only. No rule produces `usual`.
  - Entries dated after today (a wrong device clock) are ignored by every
    rule, and `recordLook` drops them.
  - `keepUntil` is capped at the next terminal-local midnight: an entry is
    today's only until then.

### Never towards where you are (rule 5)

Two cases, both on a fresh launch in Alameda:

- **WhenBoat** showed `San Francisco Ferry Building → Alameda Seaplane
  Lagoon`, a trip towards the terminal the rider was much nearer. In
  Alameda a fix is usually ambiguous between close terminals (Seaplane,
  Main Street, Harbor Bay), or held for nothing when it is over 30 m
  indoors, so nothing is located and rule 4 (or rule 3's habit over the
  candidates) decides: the seed or the habit `F → S`, or the time of day's
  way back in the evening.
- **Woodstock** showed `Towards Alameda`. The two docks are close, so a
  first fix waits for a second precise one 20 s later, and an indoor fix
  never confirms. Until then rule 4's time of day shows the way back of an
  Alameda-to-Oakland morning habit from noon: `Towards Alameda`.

The fix in hand already says which end the rider is at; only the terminal
hold waits. So after rules 3 and 4, before the answer is shown:

```
automatic   = source near, recent, return or timeOfDay (the seed alone included); never trip, pick or none
towards     = located.terminal ≠ null ?  TO = located.terminal
            : fix usable and both ends measured ?  crowMm[TO] ≤ 20 km  and  crowMm[FROM] − crowMm[TO] > margin
            : false
margin      = max(⌈3 × accuracy⌉, 150 m)                                         (unchecked tuning)
fix usable  ⇔ accuracy > 0, observedAt ≤ now + 5 s, now ≤ observedAt + 15 min,
              onLand, and speed unknown or ≤ 2 m/s                               (unchecked tuning)
turned      = the reverse pair, when the catalog has it                          (guessed false)
            | else TO → defaultDestination(TO)                                   (guessed true)
            | else unchanged
```

- **Only which end is FROM, never a terminal.** The located terminal and
  its two-precise-fix wait (`nearHold`) are unchanged: a fix that rule 5
  reads names no terminal, sets no caption of its own and is never
  recorded. A turned answer has source `near`, the caption of `near` from
  `located` (with nothing located: none, or `DEMO LOCATION` for a demo fix,
  invariant 6), and the `nextChange` of the rule that produced it.
- **Only a fix taken where the rider could be waiting.** A fix from the boat mid-crossing, or from a car or a
  train, says nothing about which end the rider is at, and turning the trip
  then would take away the `departed · arrives` row of the boat they are
  on. So the fix must be **on land**: near/cases.json `land`, the fix's own
  cell has a value (0–253) in some walk or drive layer of the travel table,
  so a path or a road reaches it. Open water is 255 there, and 254 inside an
  island terminal's drive grid (Angel Island's covers the whole bay), so
  neither counts. Along the straight line between the two gates in the
  bundled table, the bay is off land from about 350 m out of the Ferry
  Building to about 1.3 km short of Seaplane Lagoon. And it must be **at walking
  pace or slower**: no speed reported, or at most 2 m/s (7.2 km/h, a brisk
  walk; a bike, a car, a train or a boat under way is faster). That is
  slower than `nearHold`'s `moving` (3 m/s), because a rider at home or
  walking to the terminal is what rule 5 is for. A drive cell is coarser
  than a narrow channel (Woodstock's estuary, the last 1.3 km into Seaplane
  Lagoon), so out there the speed gate is what holds: a boat slowing under
  2 m/s is docking, where `nearHold` confirms that terminal and rule 3's
  return already shows the way back. A car stopped at a light is a fix at
  rest on land and can turn the trip; the next show, or the rider's tap,
  settles it. Pinned: `no-turn-on-the-boat` (Mon 17:30 on the 17:20 F → S,
  a 10 m fix with F 7 km behind and S 4 km ahead, off land: unchanged),
  `no-turn-on-the-boat-by-the-shore`, `no-turn-driving`,
  `no-turn-just-over-walking-pace`, `turn-at-walking-pace`,
  `turn-standing-still`, `no-turn-off-land` and
  `woodstock-no-turn-on-the-shuttle`.
- **A located terminal outranks the straight line.** With one, `towards`
  is only `TO = located.terminal` (so a habit towards the terminal the
  rider is held at is turned, also with a carried terminal and no fix), and
  the fix is not read: across water the straight line can name the wrong
  side (a rider on the Oakland bank is crow-near Bohol Circle and a long
  walk from it). Candidates are not where the rider plainly is (a rider
  between two close terminals may be going from one to the other):
  between candidates the straight line decides.
- **The margin.** The fix's accuracy moves each straight line by up to its
  radius, so their difference by up to twice it; 3 × is beyond that. The
  floor is 150 m, not more, because the difference of two straight lines
  is never more than the distance between their ends, and Woodstock's docks
  are 254 m apart across the estuary (the bundled travel table's walk
  points). Measured from that table, the difference is 251 m at Encinal
  High School (2.5 km south-south-west of Bohol Circle), 229 m at the
  West End library (2.2 km south-south-east), 213 m 1.1 km south-west and
  169 m 1.4 km south-east. So for Woodstock an indoor fix (65 m:
  margin 195 m) turns the trip only in the part of Alameda roughly in line
  with the two docks (south and south-west of Bohol Circle), a precise one
  (margin 150 m) in most of it, and one over about 84 m never. Until the
  two precise fixes confirm a dock, elsewhere in Alameda the time of day
  still decides: **unverified in the field; see owner question 22**. Between WhenBoat's terminals the differences are
  kilometres (from most of Alameda, several between Seaplane Lagoon and
  the Ferry Building).
- **Far away, or nowhere plainly nearer, nothing changes**: a rider
  equidistant from both ends, more than 20 km from TO (where
  `nearestTerminal` says `far`: in San Jose Seaplane Lagoon is 7 km nearer
  than the Ferry Building, but 60 km away it is no end of the trip), past
  60 km on an axis (no terminal measured), with a fix over 15 min old, or
  with one off land or faster than a walk keeps rules 1 to 4's answer.
- **The fix is in memory only**, like the hold: never stored, logged or
  sent. `crowMm` is `journeyCrowMm` for each terminal of the travel table,
  `onLand` is near.ts `onLand` for it, and `speedMps` is the platform's
  reported speed (null when it has none).
- **The screen** (Apple `TripVisit`, Android `TripController`, the web
  board's `current`) chooses again on a new fix only when the trip on
  screen would be turned (`neverTowardsHere` on the shown choice); else it
  keeps it, so a clock rule still waits for the next show.
- Pinned in `trip/cases.json` `chooseTrip`: `turn-seed-towards-here`,
  `turn-time-of-day-towards-here`, `turn-ambiguous-habit`,
  `turn-ambiguous-habit-to-a-candidate`, `turn-recent-at-the-other-end`,
  `turn-return-towards-here`, `turn-demo-fix`,
  `turn-to-the-nearer-ends-default`, `turn-margin-a-millimetre-over`,
  `turn-fix-fifteen-minutes-old`, `woodstock-turn-fresh-launch-afternoon`,
  `located-habit-never-heads-here`, `woodstock-habit-never-heads-here`; and
  unchanged: `no-turn-equidistant`, `no-turn-far-away`,
  `no-turn-margin-is-not-enough`, `no-turn-fix-too-old`,
  `no-turn-fix-from-the-future`, `no-turn-far-but-measured`,
  `no-turn-nearer-end-past-20-km` (and `turn-nearer-end-at-20-km`),
  `no-turn-live-pick`,
  `no-turn-trip-in-progress`, `woodstock-no-turn-between-the-docks`,
  `woodstock-located-dock-outranks-the-line`,
  `ambiguous-habit-to-a-candidate-without-a-fix`, and the land and speed
  cases above. `onLand` itself: near/cases.json `land`.

### Closest terminal: `nearestTerminal`

"Closest" means **plainly quicker to reach** by the travel table, not the
shortest straight line: across an estuary the nearest dock by line can be
an hour's walk away. The rule runs the researched two-terminal comparison,
[`nearerEnd`](#which-of-two-is-nearer-nearerend), over every pair of
tabled terminals.

```
nearestTerminal(table, fix, grant, now) → Nearest

Nearest = { terminal: id | null, candidates: id[], via, off, close, precise, observedAt, demo }

off (terminal null, candidates empty), in this order, as nearerEnd's gates:
  noTable, denied, approximate, noFix, future, stale, moving, rough, outOfArea, onWater

at = atTerminal(table, fix, grant, now)
  at ≠ null                      → terminal at, candidates [at], via at

beats(e, o) = nearerEnd(table, e, o, fix, grant, now).end = e
far(e)      = ⌈crowMm(e) / 1000⌉ > 20,000 m, the line step's measure, whatever e's drive grid covers
unbeaten    = terminals e for which no o has beats(o, e), and which the fix is not far from

unbeaten is empty               → off far
exactly one, and it beats every other terminal that isn't far
                                → terminal e, candidates [e], via nearerEnd's step against its closest rival
otherwise                       → terminal null, off ambiguous,
                                  candidates = unbeaten, ordered by the smaller walk hiMax (then drive hiMax, then id), at most 3
close   = the fix is inside the walk grids of two or more candidates
```

- **A terminal is a slug.** A travel-table key `slug@source` (another
  operator's gates at a shared terminal, as Golden Gate Ferry's at the
  Ferry Building: [travel-time.md](travel-time.md#format)) is more gates of
  `slug`, never a terminal of its own, so no rule here names it and
  `nearerEnd` given one answers `noTable`. A terminal's entries merge:
  `crowMm` is to the nearest walk point of any entry; a layer holds the fix
  when any entry's does, and its own cell is water only when it is in every
  entry that holds it; a disc has a value when any entry's has one, from
  the entries that have one (an entry with none is skipped, as a 254 cell
  inside one disc is), and takes the least `loMin` and `hiMin` and the
  least `hiMax` (the quickest gate's worst case bounds the terminal's); a
  drive disc is `own 254` only when every entry's is. A terminal with one
  entry is unchanged. Pinned by near/cases.json `tables.shared` and
  `tables.offset` (entries whose grids are offset, as the Ferry Building's
  two are, so one entry often has a value, or holds the fix, where the
  other doesn't).
  - **Why any entry's value, not every entry's** (2026-12-08): the real
    table's two Ferry Building entries have grids offset by about 200 m, so
    near their edges, and wherever Golden Gate Ferry's entry has a 254
    cell, only one has a value. Requiring both loses the Ferry Building
    there: a fix in the Bayview whose plain drive cell is 5–21 min but
    whose Golden Gate Ferry cell is 254 is "the Ferry Building, by bridge"
    with this rule and, with that one, ambiguous among three Alameda
    terminals (299 of about 112,000 sampled San Francisco fixes, the Ferry
    Building not even a candidate in 39). Skipping the entry
    with no value keeps the upper bound sound (the terminal is at least as
    quick as any one of its entries); its lower bound can be a gate's few
    minutes high, which is the same trade a single disc already makes when
    it skips a 254 cell.
- **Ambiguous is normal** between terminals a short way apart (the three
  around the Oakland estuary, Alameda Seaplane and Main Street Alameda from
  the middle of the island). The app still shows a trip then: see
  [Ambiguous, on the boat, far away](#ambiguous-on-the-boat-far-away).
- **Approximate location never picks a terminal**, by grant, not by the
  reported accuracy.
- **Pinned: `far` is the straight line alone.** An earlier draft also let a
  terminal count when the fix was inside its drive grid. A drive grid
  reaches a long way, so that made a terminal 40 km off a candidate for
  "closest". The fixtures pin the conservative reading: beyond 20,000 m the
  app says nothing about where you are. Whether a rider with a long drive
  should get their terminal from location is owner question 19.
- 55 pair comparisons per fix on the beta table's 11 terminals (136 on the
  17 terminals of `main`'s table); all integer arithmetic over the table already in
  memory. Not checked on the slowest supported phone.
- The research grid measured `nearerEnd` only on the 12 pairs with service.
  Over all 55 pairs, how often a rider at home or at work gets one terminal
  rather than `ambiguous` is not checked.

### At a terminal: `atTerminal`

The building block under `nearestTerminal`. The beta table has 254 (no estimate) at the gate cells of five of its eleven
terminals (walk: Bohol Circle, Main Street Alameda, Mare Island, Oakland;
drive: Harbor Bay), so "at the terminal" can't rest on bands alone. A pure,
cell-free test, run on every fix:

```
atTerminal(table, fix, grant, now) → terminal id | null
  null without a precise grant (denied, approximate): by the platform's grant, never by the reported accuracy
  null unless the fix passes nearerEnd's gates (noFix, future, stale, moving) and accuracyMeters ≤ 30
  for each terminal t in the table:  m(t) = max(0, floorDiv(crowMm(t), 1000) − r)     crowMm to t's nearest walk point, as travelBand
  the one terminal with the smallest m(t) ≤ 100 (unchecked tuning); a tie → null
```

- At ≤ 30 m that's within about 160 m of a gate. Its effect on the
  research's measured pick rates is not checked: re-run the research grid
  with it before build.
- It's `nearestTerminal`'s first step: a rider at a gate is at that
  terminal. At the FROM terminal it feeds "at the terminal" in the answer
  ([section 3](#at-the-terminal)); at any other terminal while a pick or a
  trip keeps FROM, it suppresses reach classes
  ([Other terminals](#other-terminals)).


### Which of two is nearer: `nearerEnd`

The pair rule `nearestTerminal` runs over every pair.

The geometry research compared five rules over 1.76 million land fixes on
the beta table and recommends this one (`FINAL`): 0 disagreements with the
walk table, 90.1% of land fixes inside the walk grids decided over all 12
pairs, and abstention where the answer is genuinely unclear (not checked in
the field). On top of `FINAL` it has the grant, the terminal step (0), the
one-sided bridge step (b′) and the `far` precedence.

```
nearerEnd(table, a, b, fix, grant, now) → NearerEnd

off noTable      a or b isn't in the table, or an unknown apiVersion
off denied       grant = denied                     (from the platform's grant, never inferred from accuracy)
off approximate  grant = approximate                (iOS Precise Location off, Android approximate)
off noFix        accuracy missing or ≤ 0
off future       observedAt > now + 5 s
obs              = min(observedAt, now)
off stale        now − obs > 120 s
off moving       speedMps > 3.0                     (unknown speed passes; any mode: direction is about where you are)
r                = ceil(2 × accuracyMeters)
close            = the fix is inside both a's and b's walk grids (the grid box, not the disc)
precise          = accuracyMeters ≤ 30
(0) terminal     at = atTerminal(table, fix, now)
                 at ∈ {a, b}  → at, via at
                 at ≠ null    → off atOther
off rough        r > 1500                           (accuracy above 750 m)
covering         = the fix's own cell in each of the four layers (walk and drive of a and b) whose grid contains it
off outOfArea    covering is empty
off onWater      every covering cell is 255         (a ferry mid-bay when speed is unknown)

disc(e, mode)    = travelBand's disc for e and mode (the same dLat, dLon, row and col maths), except:
                   the disc leaves the grid         → no value
                   the fix's own cell is 254        → no value ("own 254")
                   other 254 cells and all 255 cells → skipped
                   no data cell left                → no value
                   loMin, hiMin, hiMax over data cells; hiMax += noNetPad(mode) when the own cell is 255

(a) walk    if both a and b have walk values:
              a  if hiMax(a) < hiMin(b);   b  if hiMax(b) < hiMin(a)
              otherwise off walkTie, and stop (no later step after a walk tie)
(b) drive   if both have drive values:
              a  if 3 × hiMax(a) + 6 < 2 × hiMin(b)          (1.5 × + 3 min, in integers)
              b  if 3 × hiMax(b) + 6 < 2 × hiMin(a)
(b′) bridge accuracyMeters ≤ 150, and one end e has a drive value with hiMax(e) ≤ 30
            while the other end's drive disc is "own 254" (reached only across a listed bridge)   → e, via bridge
(c) line    off outOfArea unless the fix is inside a's or b's drive grid
            crowMm(e) = travelBand's integer crow distance to e's nearest walk point (before −r)
            floor(e)  = 50 × loMin of e's walk disc, or 0 when e has no walk value
            e wins over o when all hold:
              the fix is inside e's drive grid
              ceilDiv(crowMm(e), 1000) ≤ 20,000
              worst(e) = ceilDiv(crowMm(e), 1000) + r
              best(o)  = max(0, max(floorDiv(crowMm(o), 1000), floor(o)) − r)
              best(o) ≥ 2 × worst(e)
              best(o) > floor(e)                              (a short line across water can't beat the path)
              NOT (close AND floor(o) = 0)                    (fenced land between close ends abstains)
            no end wins: off far when every end whose drive grid contains the fix has ceilDiv(crowMm, 1000) > 20,000;
                         otherwise off lineClose
```

- **One estimator for both ends.** Both ends are compared in raw table
  units over the same disc. The engine's minute bands mix paces and pads,
  and its other-end predicate (`hi < reach`) decided at most 2.5% of
  close-pair land in the research, so neither is reused.
- **The walk table first.** Straight-line distance alone was wrong 323
  times on the near grid, mostly on Main Street Alameda–Oakland (at the
  Bohol Circle dock the line says Oakland and the path says Main Street
  Alameda). The line is a last step, floored by walk paths.
- **The bridge step** helps riders whose home terminal isn't the nearest
  one to home: a Harbor Bay–SF rider in west Alameda, or Richmond–SF in
  Emeryville, got `lineClose` across whole home areas, and the evening fell
  back to the trip from the other end. Research: 0 wrong picks at 30 and
  150 m on every pair, wrong picks only at 750 m (Seaplane–SF 4, Oakland–SF
  8, hence the 150 m limit); land decided rises, for example 10.1% → 20.8%
  for Seaplane–SF at 30 m. Measured on the beta table: it decides Harbor Bay
  at Alameda Landing and at the Seaplane and Oakland gates. Emeryville to
  Richmond still abstains (31 > 30). All not checked in the field.
- **254 at the docks.** Skipping 254 unless it's the fix's own cell lets the
  walk step decide near those docks; at a 254 gate cell the terminal step,
  the drive step or the line decides.
- **Integer arithmetic only**, as in travel-time.md. The line step runs only
  inside a drive grid, which keeps `dx² + dy²` below about 7.2 × 10¹⁵ for
  the region's longest pair (35.7 km) plus 20 km: under 2^53. If drive
  coverage grows past ±25 km (travel-time owner decision 6), revisit this.
- **Mode-independent.** It never uses the shown terminal's mode, parking or
  plan, and never reads a bike layer (pinned by `near`
  `tables.directionWithBike`). A bike or transit rider gets a direction too.
- **Approximate location never picks a direction**, by grant, not by the
  reported accuracy (an obfuscated position could report ≤ 750 m;
  not checked on Android). The Settings footer says direction needs Precise
  Location (owner copy). With 1–3 km accuracy the 2× line test can't pass
  for 10–14 km cross-bay pairs anyway; a different rule for that is
  [deferred](#deferred).

What the research measured with `FINAL` (beta table, not checked; steps 0
and b′ not included):

| Pair kind | At an end's own boarding point | Within 1 km of an end | Fails safe |
|---|---|---|---|
| Cross-bay (Seaplane–SF, Oakland–SF, Richmond–SF, …) | picked at every accuracy, 5 to 750 m | 100% | 6 km from both ends, Berkeley for Richmond–SF, the Oakland Airport for Oakland–SF, past 20 km: no decision |
| Bohol Circle–Jack London (Woodstock) | picked at 5–30 m, none from 65 m | 84–89% (5–65 m) | on the water, the tube approaches |
| Main Street Alameda–Oakland | 5–150 m and 5–65 m | 68–79% | fenced port land: no decision |
| Mare Island–Vallejo | 5–65 m and 5–150 m | 70–92% | |

Moving: a ferry at 10 m/s with speed reported never decides; with speed
unknown, the open-water gate leaves only near-shore fixes (SF→Vallejo 8 of
49). A car at 25 m/s never decides. Whether ferries and cars report speed
on both platforms is not checked. The research simulated only "30 m reported,
3× worse" jumps (0 wrong first picks for Woodstock, 10 of 2,806 for Main
Street–Oakland); bigger jumps are not checked, which is why close pairs need
two fixes ([Hysteresis](#hysteresis-nearhold)).


### Hysteresis: `nearHold`

One-shot fixes jitter. Without a hold, the research saw the screen change
in up to 22.7% of visits on close pairs; with the hold, 0–0.47% (measured
for pairs; not checked for `nearestTerminal`).

```
NearHold = { terminal: id | null, candidates: id[], lastAt, confirmed, challenger: { terminal, at } | null, demo }
           terminal = null with a challenger means a close pick waiting for its second

nearHold(held, call) → NearHold | null       call = { event: "show", now } | { event: "fix", result: Nearest }
```

First match first:

| held | event | condition | new held |
|---|---|---|---|
| any | show | `now > lastAt + 15 min`, or the terminal is null | none |
| any | show | otherwise | `confirmed := false`, `challenger := null` |
| any | fix | `off` says nothing about where you are (`noFix`, `future`, `stale`, `moving`, `rough`, `approximate`, `denied`, `noTable`) | unchanged, challenger included |
| any | fix | `off` is about where you are (`outOfArea`, `onWater`, `far`) | what is held stays (the terminal, or the candidates), `challenger := null` |
| any | fix | `result.close` and not `result.precise`, `ambiguous` or decisive | unchanged (an imprecise close fix counts for nothing) |
| none, or no terminal | fix `ambiguous` | | candidates only: `{ terminal: null, candidates: the result's, confirmed: true }` |
| x | fix `ambiguous` | x is one of the candidates | x kept; `candidates` := the result's; `challenger := null` |
| x, not confirmed | fix `ambiguous` | x isn't a candidate | candidates only (a carried terminal gives way at once) |
| x, confirmed | fix `ambiguous` | x isn't a candidate; the challenger is one of the candidates and `obs ≥ c.at + 20 s` | candidates only |
| x, confirmed | fix `ambiguous` | x isn't a candidate; the challenger is one of the candidates, too soon | unchanged |
| x, confirmed | fix `ambiguous` | x isn't a candidate; otherwise | x kept; challenger `{ the first candidate, obs }` |
| no terminal, no challenger | fix e | not close | `{ e, lastAt: obs, confirmed: true }` (applies at once) |
| no terminal, no challenger | fix e | close | waits: challenger `{ e, obs }`; **the candidates that were known stay** |
| no terminal, challenger c | fix e | `e = c.terminal` and `obs ≥ c.at + 20 s` | `{ e, lastAt: obs, confirmed: true }` |
| no terminal, challenger c | fix e | `e = c.terminal`, too soon | unchanged |
| no terminal, challenger c | fix e | `e ≠ c.terminal`, close or not | waits: challenger `{ e, obs }`; the known candidates stay |
| x | fix x | | `lastAt = max(lastAt, obs)`, `confirmed: true`, `challenger := null` |
| x, not confirmed | fix e ≠ x | not close | `{ e, lastAt: obs, confirmed: true }` (a carried terminal gives way at once) |
| x | fix e ≠ x | no challenger for e | x kept; challenger `{ e, obs }` |
| x | fix e ≠ x | challenger for e, `obs < c.at + 20 s` | unchanged (the same fix counts once) |
| x | fix e ≠ x | challenger for e, `obs ≥ c.at + 20 s` | `{ e, lastAt: obs, confirmed: true }` (switch) |

- **Pinned: waiting keeps what was known.** An earlier draft dropped the
  carried terminal, or the candidates, the moment a close fix started
  waiting for its second, so the screen had nothing from location for 20
  seconds on every visit between close terminals. Now the carried terminal
  stays (unconfirmed, so with no `NEAR YOU`) and the candidates stay until
  the second fix decides.
- **Pinned: a confirmed terminal needs two fixes to leave, also for
  "between these".** One `ambiguous` fix that doesn't include the confirmed
  terminal starts a challenger; a second, at least 20 s later, that
  includes the challenger gives the candidates.
- **Pinned: an imprecise close fix counts for nothing when it's
  `ambiguous` too**, not only when it names a terminal.
- **Far-apart terminals:** the first decisive fix of a visit applies at
  once.
- **Close terminals** (`close`: the fix is inside two candidates' walk
  grids, as at Woodstock's docks) need two precise fixes agreeing at least
  20 s apart before location shows one, and again to switch. A Wi-Fi fix at
  the water's edge can be confidently wrong.
- **A new visit** marks the held terminal unconfirmed; the first decisive
  fix confirms or replaces it.
- **A confirming fix.** When a fix is waiting, the platform takes one more
  one-shot fix 20 s later while the main screen is visible, so a switch
  takes about 20 s, not the 75 s refresh. It must be a new reading, taken
  after it was asked for (the web's `maximumAge: 0`): a platform's cached
  reading is the first fix again, never 20 s after it, so it can never
  confirm (Android versionCode 3 asked `getCurrentLocation`, which returns
  a last location under 30 s old, and every first run between close
  terminals ended `Couldn't find you just now`). Near close terminals a fix
  over 30 m counts for nothing. Android's walk request waits up to its 15 s
  for a new reading within 30 m and otherwise takes the most accurate new one
  (real-phone timing not checked). Apple asks 10 m and
  takes the first reading within 30 m, or the most accurate one after 8 s;
  finding the terminal, a result over 30 m near close
  terminals (`close && !precise`, the fix the near hold would ignore) gets
  the same one retry at best that a `rough` fix gets, and the more accurate
  of the two is the fix (2026-12-07). Far from close terminals the first
  result decides, with no wait. Each request keeps its own 15 s, so an ask
  with its retry can take up to 30 s; whether a real iPhone indoors gets
  under 30 m within the retry is not checked. The first run doesn't wait for
  the confirming fix ([What each answer does](#what-each-answer-does)).
- In memory only, with the travel hold's lifetime: dropped by a show more
  than 15 minutes after its last confirming fix, the switch going off,
  Reset and process death. Never restored. (What the rider looked at is
  what goes to the trip memory, not this hold.)
- `located` for `chooseTrip` is `{ terminal, candidates, confirmed, demo }`
  when there's a terminal or a non-empty candidate list, else null.

### Likely destination

```
weight(entry) = picked ? 3 : guessed ? 0 : 1                                       (unchecked tuning)
score(pair)   = Σ weight over the entries (56 days) with near = N and that (from, to)

near N (rule 3):
  return   the most recent entry of today's date with to = N        → N → that entry's from
  habit    newHabit: a pair picked near N on 2 or more of the last 14 dates   → that pair (the most recently picked, if two qualify)
           else the pair with the highest score, when that score is above 0;
           ties → the pair looked at most recently, then catalog order
  default  N → defaultDestination(N)

defaultDestination(catalog, boards, N, now)
  = the destination with the most usable sailings from N on today's service date;
    no service from N today → on its next service date; ties → the catalog's order
```

- **Return comes first** because today beats habit: a rider who usually
  goes San Francisco → Alameda but came in from Vallejo this morning sees
  San Francisco → Vallejo tonight.
- **Habit is keyed by where the rider was, not by FROM**, so "from home I
  take Main Street, not the Seaplane Lagoon" is learned from one pick.
- **Default** is a guess for a first visit at a hub (the Ferry Building has
  many destinations). One tap fixes it, and the pick outweighs the guess
  from then on, because a pick replaces the look it corrected
  ([Trip memory](#trip-memory)).
- **A guess teaches nothing.** A look at a trip the app showed by
  `default`, which the rider didn't pick, is recorded as `guessed` and
  scores 0. It still counts for today's way back; it just never makes the
  app surer of its own guess. A rider who glances at a wrong default five
  times and closes the app hasn't agreed with it.
- **One pick against a long habit doesn't overturn it; two do.** After 20
  mornings of Seaplane → San Francisco, one morning's pick of Main Street
  (an errand) scores 3 against 20, and tomorrow is Seaplane again. Picking
  Main Street on a second day within two weeks is a new habit, and it wins
  outright from then on, whatever the old score. So a real change costs two
  taps on two days, never "many repeated picks", and a one-off costs none.
- **With little history, one pick is enough**: 3 beats two looks.
- **A habit towards here is turned round** (rule 5: Woodstock, opened in
  Alameda, must not show `Towards Alameda`). A
  rider at home who taps the way home to plan the evening (`F → S` near S)
  makes a pick near S worth 3, while the default they see there every other
  day (`S → F`) is a guess worth 0; two such taps are a new habit. Rule 5
  shows its reverse, `S → F`, while the rider is located at S.
- Woodstock has two docks, so its destination is always the other one.

### Without a located terminal

Location off, denied, approximate, no fix, on the water, moving or far
away. The same rule runs on every surface that has no location (widgets,
the watch, the Mac, Siri), through the [decision](#widgets-the-watch-and-the-mac).

```
L         = the entry of today's date with the latest lastAt (none when there's no entry today)
keepUntil = max(L.lastAt + 2 h, L.boatAt)                             (KEEP_HOURS = 2, not checked; boatAt null → L.lastAt + 2 h)
            boatAt = the departure of the boat the rider was shown at that look (Trip memory)

recent     L exists AND now < keepUntil                               → L's pair
return     L exists AND no earlier entry today is L reversed          → L reversed
timeOfDay  otherwise:
  first        = the highest-scoring pair among entries (56 days) first looked at before noon;
                 none → the reverse of the highest-scoring pair among the rest;
                 no entries at all → show the seed as it is, at any hour (nothing below applies)
  back         = first reversed
  lastBack     = lastDeparture(board(back), today)                    unknown | none | { at }
  noon         = 12:00 on today's terminal-local date
  eveningFloor = 20:00 on today's terminal-local date
  H            = lastBack unknown → the next terminal-local midnight
                 lastBack none    → noon                              (the way back never applies today)
                 { at }           → max(at, eveningFloor)
  carry        = yesterday's lastBack = { at } AND now < at ? at : none      (a boat after midnight)
  show back when (noon ≤ now < H) OR carry ≠ none; else first
```

- **Recent** keeps the trip the rider just looked at for two hours, which
  covers the walk, the wait and most rides: on the boat with no fix, the
  screen still shows the trip they're on.
- **It never turns before the boat they were shown has left.** A rider who
  checks at 6:30 for the 9:00 boat is still at home at 8:30; the widget
  keeps showing the way out until 9:00. The rule needs no location: the
  memory keeps that boat's departure time, which is timetable data.
- **Return** is the owner's "out in the morning from A to B means B to A in
  the evening". It turns two hours after the rider last looked at the way
  out (or when that boat leaves, if later), so at the office at 10:00 the
  widget already shows the boats home.
- **Time of day** (noon, the last boat back, at least 8 PM, the
  after-midnight carry) uses a learned first trip instead of a home
  setting. It's what a rider who only ever uses the widget gets.
- `lastDeparture(board, serviceDate)` is `unknown` when the date's status
  is `notCovered` or `unknown` (missing data is never "no boat": the way
  back then stays until midnight); `none` for `noService` or a service day
  with no usable sailing on the pair; else `{ at }`, the latest
  `scheduledDeparture` among that service date's sailings whose boarding
  and alighting aren't `none`. Status and predictions are ignored, so
  realtime never moves the direction; a stay-aboard through trip and an
  after-midnight trip on that service date count.
- After the last boat back has left (and from 8 PM), the screen shows
  tomorrow's first trip, which is where plan-ahead's block goes.
- `nextChange` is the first of `keepUntil`, `carry`, `noon`, `H` and
  tomorrow's noon that is after `now`.
- **On the main screen a fix still counts here** (rule 5,
  [Never towards where you are](#never-towards-where-you-are-rule-5)): a
  fix that has located nothing yet (an indoor fix between close terminals,
  a first fix waiting for its second, a rough one) still turns a recent
  look, the way back or the time of day round when the trip's TO end is
  plainly where the rider is. Surfaces with no location (widgets, the
  watch, the Mac, Siri) are unchanged.

### A manual pick

```
pick   = { from, to, setAt, lastShownAt, at: terminalId[] }
         at = where the rider was when they picked: nearHold's terminal when it is confirmed;
              else its candidates (a pick made while `ambiguous`);
              else [] (not known yet, or the terminal is only carried from an earlier visit)

settlePick(pick, located, now) → pick | null              on every show and every fix, before chooseTrip
  now ≥ lastShownAt + 2 h                       → null: the pick has lapsed and the platform erases it
  located.terminal is null, or not confirmed    → unchanged
  at is empty                                   → at := [located.terminal]      the first confirmed terminal after the pick
  at has several AND located.terminal ∈ at      → at := [located.terminal]
  otherwise                                     → unchanged

grace  = now < setAt + 15 min                             (PICK_GRACE: nearHold's own lifetime; unchecked tuning)
moved  = located.terminal ≠ null AND located.confirmed
         AND located.terminal ≠ pick.from AND located.terminal ∉ pick.at         (after settlePick)
live   ⇔ now < lastShownAt + 2 h                         (KEEP_HOURS; a visit renews lastShownAt once, when it first shows it)
         AND (grace OR NOT moved)
```

- A flip, a pick in the sheet, a tap on Woodstock's switch, and an explicit
  open of a pair the timetable serves (a share link or a plain
  `board?from&to`, a notification for a sailing, a Shortcut that names a trip)
  are all picks. The apps ignore a link to a pair the timetable doesn't serve.
  The web board shows such a pair when both terminals are known, and says there
  is no direct ferry.
- **It wins at once and stays for this trip**: while the rider keeps
  coming back to it, and until WhenBoat sees them **at a different terminal
  from the one they were at when they picked**. So a pick made at home is
  gone by the time the rider opens the app at the office, and the return
  rule takes over with the pair they picked.
- **"Where they were" is often not known at the tap.** `nearHold` has no
  terminal during the first frame's second, during the first fix (up to
  15 s), during the 20 s wait for a second fix between close terminals
  (every Woodstock visit), and while the result is `ambiguous`. A rider is
  quickest exactly then. So the pick doesn't guess: an unknown `at` is
  filled by the first confirmed terminal after the pick, and a pick made
  while ambiguous keeps every candidate until one of them is confirmed.
  Example: at Jack London Square the rider taps the switch within 20 s of
  opening Woodstock. The confirming fix then says Jack London Square. That
  becomes where they were when they picked, and the pick stays.
- **For 15 minutes after a tap, location never ends a pick**, whatever the
  fixes say. Nothing changes under the rider's thumb.
- **The cost of filling in later.** A rider who picks at home with no fix
  at all, and next opens the app at the office inside two hours, has `at`
  filled with the office terminal, so the pick stays for that glance. It's
  wrong once, `Closest to me` is one tap, and it lapses two hours after
  it's last shown. The other choice (end the pick at the first confirmed
  terminal) flips the screen at home, which is the failure this rule
  exists to prevent. Not checked how often either happens.
- **It teaches.** A pick is a memory entry with `picked: true` (score 3),
  and it replaces the look recorded earlier in the same visit.
- **Getting back to automatic** is one tap: `Closest to me` in the picker
  clears the pick.
- **Pinned: picking the trip already shown is still a pick.** An earlier
  draft cleared the pick when it equalled what the app would show anyway.
  That broke "a manual pick always wins": the rider taps the trip they
  want, and a minute later location moves it. Now every choice is a pick,
  with its 15 minutes and its two hours.
- **Pinned: a lapsed pick is erased, not only ignored.** `at` and `setAt`
  are where the rider was and the exact time of a tap. `settlePick` returns
  null two hours after the pick was last shown, and the platform deletes
  the stored pick then.
- **Pinned: a carried terminal isn't "where they were".** A pick made
  before this visit's first decisive fix has `at` empty, and `settlePick`
  fills it in with the first confirmed terminal.
- `pick` is stored with the trip memory, so widgets and a relaunch honour
  it until it stops being live.
- Caption: none.

`pickTrip(input, { from, to } | null) → { pick | null, look | null }` is
pure and pinned: it returns the pick to store with its `at`, and the look
to record (`near` is the held terminal, carried or not, else the first
candidate). Both are null only for `Closest to me`. `settlePick` is pure
and pinned too; the platform stores the pick it returns, and erases it when
that is null.

### Ambiguous, on the boat, far away

| Situation | What `nearestTerminal` says | What the screen shows |
|---|---|---|
| Between two or three terminals, with history | `ambiguous`, candidates | Rule 3 with "near `N`" read as "near any candidate": return, then habit over entries whose `near` or `from` is a candidate. Caption `NEAR YOU` once confirmed. A habit whose TO the fix's straight lines say is plainly nearer than its FROM is turned round (rule 5). |
| Between terminals, no history | `ambiguous`, candidates | The first candidate (the quickest to reach) → its default destination. The picker lists the candidates first under `Near you`, then other terminals within 30 minutes, up to 4 ([Near you](#near-you-the-pickers-closest-terminals)). |
| At a gate | a terminal, via `at` | That terminal, and the answer is [at the terminal](#at-the-terminal). |
| On the boat, speed reported | `moving` | Nothing changes: a held terminal stays, else rule 4's `recent` shows the trip the rider last looked at. The `departed · arrives 5:45` row is their boat. Rule 5 never reads a fix over 2 m/s. |
| On the boat, speed unknown | `onWater` | The same: rule 5 never reads a fix off land. |
| In a car or on a train | `moving` | The same; the next fix at rest decides. |
| Just off the boat, at the far terminal | that terminal | The way back (`return`). It's the wrong moment for it, but harmless and one glance away from right. |
| Far from every terminal, inside the table | usually a terminal (a long drive) | That terminal with the drive estimate. |
| Outside the table, or more than 20 km from all | `outOfArea`, `far` | Rule 4, with the usual time. No message on the main screen. |
| A jumped fix across the water | a close terminal, once | Nothing: `nearHold` waits for a second agreeing fix. |
| Standing at a terminal while a pick shows another | `at` ≠ FROM | The pick stays (no caption); reach classes are suppressed ([Other terminals](#other-terminals)). |

### Trip memory

What "remember earlier trips" means, exactly.

```
Entry = {
  date:     the terminal-local date                       (YYYY-MM-DD)
  near:     terminal id | null                            nearHold's terminal (or first candidate) when the rider looked
  from, to: terminal ids
  firstAt, lastAt: minutes of the day, rounded down to 15
  boatAt:   minutes of the day, rounded up to 15 | null   the departure of the boat shown at the last look, when it leaves today
  picked:   boolean                                       the rider chose this pair
  guessed:  boolean                                       every look was at the app's `default` guess, and the rider didn't pick
  est:      { mode, hi, floor } | null                    the largest estimate used for it that day (minutes; see section 3)
  seeded:   boolean                                       written by migration, not by a visit
}

recordLook(memory, look, now) → memory
  look = { near, from, to, picked, guessed, boatAt, est }
  one entry per (date, near, from, to): firstAt = the earliest, lastAt = the latest, boatAt = the last look's,
  picked = any, guessed = all AND not picked, est = the one with the largest hi
  a picked look replaces the unpicked entry this visit created
  then prune: entries older than 56 days go, and entries dated after today (a wrong device clock);
              at most 120 entries, the oldest first                                       (unchecked tuning)
```

- **When a look is recorded:** when the main screen has shown one trip for
  10 seconds, or at once when the rider acts on it (a pick, a flip, an
  alert set, `On my way`, opening the full timetable; opening the alert
  sheet alone is not acting on it). A trip that flashed by and was
  corrected teaches nothing, and the region's default pair, shown before
  any trip is known, is never a look: nobody chose it.
- **What's in it, in full:** the two terminals of the trip; the terminal
  the rider was nearest (`near`); a date; two times rounded to 15 minutes;
  the departure time of the boat they were shown, rounded to 15 minutes;
  whether the rider chose the trip or the app guessed it; and the
  estimate's minutes with its way of getting there (`est`). **Never**
  coordinates, accuracy, a distance in metres, the fix's own time, a speed
  or a sailing id.
- **What that adds up to, said plainly.** `near` and `est` together say
  roughly how far the rider was from a terminal: a ring around it, to the
  minute, on a day, to a quarter of an hour. That is not where they are,
  but it is derived from it, and it is **more than the owner's "terminal
  pairs and times only"**. The copy and the list below say so, and whether
  to keep them is owner question 4.
- **The stricter alternative (owner question 4): pairs and times only.**
  `near` and `est` go. Then habit is keyed by FROM, so "from home I take
  Main Street, not the Seaplane Lagoon" isn't learned: the app shows the
  closest terminal each morning and the rider picks again. And the usual
  time is the typed time or 10, so a located rider's widgets, watch and
  later rows show `10 min to the terminal` while the app says `21 min walk
  from here`: later than the app's own answer, which is against invariant
  4. Even then the trip itself may have been chosen by location, so the
  copy still can't say WhenBoat saves nothing that came from it.
- **Where it lives:** one small file on the device, outside every backup
  and sync: Apple's Application Support with `isExcludedFromBackup`, never
  iCloud key-value or CloudKit; Android's `noBackupFilesDir`, excluded in
  the data-extraction rules; the web board's `localStorage` (`wb:trips`),
  this browser only. A new phone starts with an empty memory.
- **How long:** 56 days, at most 120 entries. A seeded entry also goes as
  soon as the rider has 5 real ones.
- **Who can read it:** the app only. Widgets and the watch get the
  [decision](#widgets-the-watch-and-the-mac), never the memory.
- **Forgetting:** `Trips WhenBoat remembers` → `Forget my trips` empties
  the memory, the pick and the decision, and on the web board the last trip
  picked (`wb:route`). Reset does that and everything
  else. Turning `Use my location` off keeps the memory (it's also how a
  rider without location gets the way back), and its footer says so.
  On a full disk the apps write over the old file, so forgotten trips, a
  removed place and deleted exact times don't come back at the next start.
- **It works with location off**, from picks and looks alone (`near` is
  null, `est` is null).
- **The list shows all of it.** `Trips WhenBoat remembers` prints every
  field in words, one row per entry: `Alameda Seaplane Lagoon → San
  Francisco`, then `around 6:45 AM · boat around 7:15 AM · nearest Alameda
  Seaplane Lagoon · 12 min walk away`. The parts, in order, each only when
  the entry has it: the time (`around 6:45 AM`, or `6:45 to 7:30 AM` when
  `firstAt` and `lastAt` differ); `boat around 7:15 AM` (`boatAt`);
  `nearest …` (`near`); `12 min walk away` (`est`); then one of `you picked
  this` (`picked`), `WhenBoat's guess` (`guessed`) or `from your old
  commute` (`seeded`). UI labels, owner copy. Nothing is stored that the
  list doesn't show.
- Logs and crash reports never print an entry (the type is redacted like
  `HereFix`).
- **Pinned:** a memory has one entry per (date, near, from, to), and the
  engines rely on it. `est` comes from `lookEstimate`
  ([Without an estimate](#without-an-estimate-your-usual-time)): the
  estimate as it was, never scaled by the pace, and none for a look at the
  gate. The stored pick is device-only data like the memory, with the same
  file rules; it lapses and is erased after two hours
  ([A manual pick](#a-manual-pick)). The list and the privacy copy must
  name it, and `est.floor`, before phase B ships (owner copy).

Privacy copy (owner copy; the three places it appears):

- Setup, the promise line: `Your location stays on this device unless you
  turn on More exact times.` Without it, coordinates never leave the device
  and are never saved. With it, a point rounded to about 50 m is sent to be
  timed and kept on the device with its answer
  ([what is kept](travel-time.md#what-is-kept)).
- The Settings footer under `Use my location`: `WhenBoat uses your
  location on this device while it's open, to find your closest terminal
  and work out when you need to leave. To guess your next trip it
  remembers which terminals you travel between, roughly when, which
  terminal you were nearest and about how many minutes away you were. It
  keeps no coordinates and sends your location nowhere, unless you turn on
  More exact times. The trip it picks
  is shown on your widgets and your Apple Watch.` (Android and the web
  board end at `…on your widgets.` and `…nowhere.`)
- The memory list's footer: `Kept on this phone for 8 weeks. Not in your
  backups. Never sent to WhenBoat or anyone else. The next trip WhenBoat
  picks from these is shown on your widgets and your Apple Watch.`
- **Words the copy may not use:** `never saves where you are`, `never saves
  your location` and `nothing leaves this phone`. The first two are untrue
  once `near` and `est` are kept; the third is untrue for a rider with a
  watch.

### Captions (engine strings)

Above the route, joined with `FROM` by the existing layout
(`NEAR YOU · FROM`):

| Source | Caption | Spoken (lead of the route element) |
|---|---|---|
| `near`, confirmed this visit | `NEAR YOU` | `Near you` |
| `near`, carried from an earlier visit (not yet confirmed) | none (`FROM` alone) | none |
| `near`, from an injected fix or a synthetic table | `DEMO LOCATION` | `Demo location` |
| `pick` | none (`FROM` alone: the rider chose it, and FROM and TO are the controls that change it) | none |
| `trip` | `ON YOUR WAY` | `On your way` |
| `return` (no location) | `YOUR WAY BACK` | `Your way back` |
| `recent`, `usual`, `timeOfDay` | none | none |
| Woodstock | `NEAR YOU` / `DEMO LOCATION` beside the switch when located and confirmed, else none | the same |

- Same in h12 and h24: no times.
- No screen shows `directionCaption`'s words (`MORNING`, `EVENING`,
  `BROWSING`, `· AUTOMATIC`, `· UNTIL 7:30`, `· OUTSIDE COMMUTE HOURS`) or
  the five `validateCommute` messages.
- `NEAR YOU` shows only when location decided and confirmed this visit. A
  located `return` still reads `NEAR YOU`: where the rider is explains the
  screen better than why TO was chosen.

### When fixes are taken

travel-time.md's moments are unchanged (the main screen becoming visible,
pull to refresh, the refresh before a band expires; one-shot, When In Use,
never in the background), with these changes:

- **The setup button and the picker's `Closest to me`** take a fix, as the
  toggle tap does today.
- A fix is taken whenever the switch is on, **whatever the way of getting
  there**. With `Custom time` only `nearestTerminal` runs, so
  those fixes are taken on show and pull to refresh only.
- **A confirming fix** 20 s after a fix whose band is precise but not yet
  agreeing, or whose terminal is waiting in `nearHold`: after any fix, at
  most two per trigger (a show, a tap, a re-fix).
- **The refresh** is pinned as `refixAt` (pace/cases.json): 45 s before the
  band the answer uses expires (beyond the walk table, the drive band whose
  floor it uses), and 75 s after a gate fix when the gate cell has no band,
  so `You're at the terminal` holds while the rider stands there. With
  `Custom time` only the gate is refreshed. A bike band (built
  2026-12-07) is refreshed 45 s after its fix, as a drive's (maxAge 90 s).
- **The first frame.** When the switch is on and nothing is held, rule 4's
  trip and its answer are drawn at once, without a caption, so a quick
  glance never reads a blank screen; the caption shows at the first fix or
  after 1 s, whichever comes first (unchecked tuning). A first fix that
  changes the trip is announced once ([Accessibility](#accessibility)).
- Never from a widget, the watch, an intent, background refresh or a
  reminder.

Order on each fix: `nearestTerminal` → `nearHold` → `settlePick` →
`chooseTrip` → resolve the board → `travelBand` to FROM → `holdBasis` → the
answer → after 10 s, `recordLook` and the decision.

## 3. Travel time: the estimate, your pace and the buffer

```
leave by = departure − travel − buffer
travel   = with an estimate: the estimate from where you are, scaled by your pace, never below the floor
           without one:      your usual time to that terminal
```

### Pace

**One choice for the whole app**, stored as a step id. It scales the
estimate's upper bound (`band.hi`, travel-time.md):

```
paced(b) = max(b.floorMinutes, ceilDiv(b.hi × percent, 100))          always rounded up
```

Three label sets for the owner to pick from (owner question 1). The study
page draws each one in Settings. **The steps and percentages are
recommended as shown; the labels are the choice.**

**Set A, plain (recommended).** Three steps.

| Step id | Label | Line under it | Percent |
|---|---|---|---|
| `quick` | `I'm quick` | `I get going and don't hang about.` | 80% |
| `usual` | `About right` | `WhenBoat's estimate suits me.` | 100% (default) |
| `unhurried` | `I need a few more minutes` | `Stairs, bags, kids or a slow elevator.` | 125% |

**Set B, nautical.** The same three steps.

| Step id | Label | Line under it | Percent |
|---|---|---|---|
| `quick` | `Full steam ahead` | `I'm fast. Red lights are a suggestion.` | 80% |
| `usual` | `Steady as she goes` | `WhenBoat's estimate suits me.` | 100% (default) |
| `unhurried` | `Slow boat` | `I usually need a few more minutes.` | 125% |

**Set C, a five-stop slider.** Finer, with the owner's own words at the
ends and only three labels printed.

| Step id | Label at the stop | Percent |
|---|---|---|
| `quick` | `I'm fast` (left end) | 70% |
| `brisk` | (no label) | 85% |
| `usual` | `About right` (middle) | 100% (default) |
| `easy` | (no label) | 115% |
| `unhurried` | `I need a few more minutes` (right end) | 135% |

Set C's two unlabelled stops still need names, because a screen reader has
to say where the slider is: `A bit quicker` (`brisk`) and `A bit slower`
(`easy`), heard but not printed ([Accessibility](#accessibility)).

- Under any set, the section's header is `Your pace` and its footer says
  what it does, with the estimate in hand when there is one: `How fast you
  get to the terminal. From here now: 21 min → 17 min.` When the floor
  wins: `From here now: 15 min → at least 14 min.` With no estimate in
  hand: `How fast you get to the terminal. WhenBoat scales its estimate
  from where you are.`
- **Why three steps (recommended):** it's a personality, not a number to
  tune, and each step moves a 20-minute walk by 4 or 5 minutes, enough to
  notice. Five stops give the rider something to fiddle with, which the
  owner's "no typed minutes" was getting away from.
- **Why 80% and 125%:** the estimate's upper bound is slow on purpose
  (travel-time.md), so 80% is a brisk walk and the floor still guards the
  bottom. The owner's own example, "it only takes me 10 minutes … we
  estimated 15", is 67%: Set A gives 12, Set C's `I'm fast` gives 11, and
  the floor for that band is 10. 125% turns 15 into 19 and 21 into 27:
  "a few more minutes".
- Set B's `Red lights are a suggestion` is the owner's joke. It's a joke
  about breaking the law in App Review's hands; Set A says the same thing
  safely (owner question 1).
- The pace applies to walk, bike and drive estimates alike. It never applies to
  a typed time, which is already the rider's own number, so the pace
  section is hidden when there's no estimate to scale.

Worked example: the office, band 11–21 walk, floor 14, firm; the 5:20 and
6:05 ferries; Mon 4:48 PM; buffer 0.

| Pace | `paced` | Headline | Detail | Next |
|---|---|---|---|---|
| `quick` 80% | max(14, 17) = 17 | `Leave here in 15 min` | `Leave here by 5:03 · 5:20 ferry` | `Next option: leave 5:48` |
| `usual` 100% | 21 | `Leave here in 11 min` | `Leave here by 4:59 · 5:20 ferry` | `Next option: leave 5:44` |
| `unhurried` 125% | 27 | `Leave here in 5 min` | `Leave here by 4:53 · 5:20 ferry` | `Next option: leave 5:38` |
| `usual`, buffer 5 | 21 + 5 | `Leave here in 6 min` | `Leave here by 4:54 · 5:20 ferry` | `Next option: leave 5:39` |
| Set C `quick` 70% | max(14, 15) = 15 | `Leave here in 17 min` | `Leave here by 5:05 · 5:20 ferry` | `Next option: leave 5:50` |

### The floor

`travelBand` (travel-time.md) gains one output, pinned in
`travel/cases.json` `lookup`:

```
walk:   floorMinutes = min(hi, lo + agePad + crossingDelayMinutes)
drive:  floorMinutes = min(hi, reach + parking + agePad + approachDelayMinutes)
```

The floor is everything a fast rider can't beat: the fix's age, the
crossing delay and, for a drive, parking. Walk `lo` is 6 km/h over the
shortest path from the accuracy disc, so the floor is a run, not a wish.
**However quick the pace, `paced` is never below it.**

| Case | Band | Floor | `quick` 80% | Set C 70% |
|---|---|---|---|---|
| walk, about 200 m from the gate | 2–7 | 5 | 6 | 5 |
| walk from the office | 11–21 | 14 | 17 | 15 |
| "15, really 10" | 7–15 | 10 | 12 | 11 |
| a short band where the floor wins | 11–15 | 14 | 14 (not 12) | 14 (not 11) |
| drive, parking 6 | 5–21 (reach 4) | 13 | 17 | 15 |

`travelBand` also exposes `precise` (accuracy ≤ 30 m) and `agrees` (an
agreeing previous band at least 20 s older, reach ±2), which it already
computes for `confident`.

### Getting there

```
gettingThereFor(settings, X) = terminals[X].gettingThere ?? gettingThere      per terminal
                               a value this build doesn't know (auto included) → walk, a terminal's own one too
gettingThere = walk (the default) | bike | drive | other              four explicit choices since 1.1
setting      = gettingThereFor(settings, FROM)                         what every rule below reads for a leg

mode(setting, walkBand, driveBand, bikeBand):
  walk   → walk when the walk band is usable; else none            however long the walk: never the drive
  bike   → bike when the bike band is usable; else none             (built, travel-time.md "Bike"; never the walk or drive figure)
  drive  → drive when the drive band is usable; else none           never the walk
  other  → none (the typed time)
  a value this build doesn't know → walk                            "auto" included (Walk or drive, removed in 1.1)

beyond the walk table (setting = walk, no usable walk band, a usable drive band):
  no estimate; the basis is max(usual(FROM), paced(driveBand))          the drive figure can only add time here
```

**`Walk or drive` was removed in 1.1**. It
walked while the walk estimate was at most 25 minutes and drove beyond
that, so a rider saw whichever figure it picked (often the longer one)
without being told which way was better, or that a ride-hail would do. The
owner: "Just be explict instead of being magical until we can actually be
magical and smart about it." Every rider now names their way, one tap away
on the mode row; the smarter version is an idea for later
([ideas.md](../ideas.md#smart-getting-there-removed-in-11-to-come-back-smarter)).
With it went the engine's `askMode` (the `Not walking?` question, unread
since the mode row) and the 25-minute line. `gettingThereAsked` is still
written by a tap or Settings, and read by nothing.

**Remembered per terminal ("Yes, per
terminal").** The owner's habit: "drive to ferry on my side and
then walk on the SF side". With one app-wide choice and no
`Walk or drive`, that rider would retap the mode every leg. So the way of
getting there is stored per terminal, `terminals[id].gettingThere`, and the
app-wide `gettingThere` is the **default** for a terminal with no choice of
its own (a new install: walk). The way for a leg is
`gettingThereFor(settings, FROM)` (pace/cases.json `gettingThereFor`), and
everything that reads the setting reads it for that leg's FROM: the answer
(`chooseMode`), the journey line and footnote, the travel estimate and the
drive floor beyond the walk table, `usualTakesLine` (read by the migration checks only: the boarding line adds no minutes),
`Your usual` (learned per terminal from that terminal's mode,
`usualMinutes`), `refixAt`, On my way (a running trip keeps the mode it
started with), the decision widgets, the Live Activity and the watch
follow, and the web board. Choosing a way, on the mode row or in Settings,
writes it **for the current FROM only**; Settings shows which terminal in
one short line, `From {terminal}` (the engine's `gettingThere.from`, all six
languages; pace/cases.json `gettingThereFrom`). Settings doesn't list other
terminals' choices. Reset clears every terminal's choice.

**Migration (once, every platform; migration/cases.json `gettingThere`).**
A stored **`auto`** becomes per-terminal choices: every terminal the rider
has **driven to** gets its own Drive (a migrated drive leg, `drove`, or any
trip-memory entry FROM it whose estimate was a drive's), and the default
becomes walk. A stored non-`auto` choice becomes the default with no
per-terminal entries, so nothing changes for that rider. A terminal with a
way of its own keeps it, so a second run changes nothing. Apple
`SettingsCodec` schema 6 (`toV6`), Android settings v10 (`toV10`), the
web's `wb:prefs` schema 9; the walk-only step the 1.1 branch first had
(Apple 5, Android 9, web 8) was never released, and a file of it runs the
same step. The web reads the trip memory beside the preferences and does it
all at once; Apple and Android migrate settings where the device file isn't
read, so their step sets the `drove` terminals and marks the memory's half
pending (`pendingGettingThereMigration`), which the app applies once on
launch (`AppModel.startTrips`, `AppGraph.settleTrips`). Until then, and for
any reader that meets an `auto` anyway (a widget reading a blob before the
app saved it, a rolled-back build's file), `auto` reads as walk, app-wide
or a terminal's own, so nothing crashes and nothing assumes a car.

**At a driven terminal the usual time and the boarding line are what
`Walk or drive` gave** (migration/cases.json `notLater`, run by all three
engines): the time used with no estimate from here (typed, learned or the
default) and whether the line applies don't change, so neither makes a
leave-by later. For example, five drives to Seaplane and three walks
from the Ferry Building become Drive at Seaplane (15 min, a drive's, with
the line) and Walk at the Ferry Building (13 min, no line), exactly what
1.0 gave. Three consequences: a terminal never
driven to loses the line a typed or default time had under `auto` (the
rider walks there, so no car line applies); a driven terminal whose memory
also held longer walk dates counts its drive dates only from now on (one
tap on Walk there gives them back); and near a driven terminal, where
1.0's `auto` used the walk estimate (a walk of 25 minutes or less), that
terminal is now Drive, so the answer uses the drive estimate plus parking
and the line, which can be shorter than that walk and so give a later
leave-by (one tap on Walk there gives the walk back).

A legacy commute that mixed walk and drive legs migrates to the default
`walk` (section 8), and a terminal whose walk and drive legs **all** drove
gets its own Drive; one walked to as well stays on the default, its line
kept through `drove`.

| Setting | Label | Line under it |
|---|---|---|
| `walk` | `Walk` | none |
| `drive` | `Drive` | none |
| `bike` | `Bike` (SF Symbol `bicycle`; Android draws the same bicycle in its own line-icon set, as it does a glyph for each choice) | none |
| `other` | `Custom time` (was `Bike, bus or another way`; the id is unchanged) | `You choose the time.` |

- **WhenBoat never assumes a car.** Every new rider starts at `Walk`. The
  walk estimate is the longest one the table has, so a rider on foot, on a
  bike or on a bus is never shown a leave time that only a driver could
  keep (invariant 4: round toward `Leave now`). A drive estimate is used
  only after the rider has said they drive: `Drive`.
- **The choice is always one tap away: the mode row** (built
  on iPhone, iPad, Android and the web board, WhenBoat and Woodstock;
  [design/mode-picker.md](../design/mode-picker.md)). Whenever Settings
  shows `Getting there` (location in use: the wish, the grant, Precise
  Location on Apple and Android), the main screen shows the same four
  choices as glyphs in one row between the `You` line and FROM, the current one in a
  capsule, each named with the engine's label for assistive technology.
  One tap on `Drive` and the answer becomes the drive estimate at once,
  here and from then on. A tap writes what Settings writes, FROM's own
  choice (`terminals[FROM].gettingThere`, not the app-wide `gettingThere`
  default) and `gettingThereAsked`, and, away from `Custom time`,
  also clears FROM's `ownTime` (Settings' `Getting there` keeps it; there
  that's `Use WhenBoat's estimate`); `Custom time` asks
  `Time to {FROM}` on every tap. It replaced `Not walking?`, the
  one-time text action that followed the footnote on a long walk (the
  engine's `askMode`, removed in 1.1).
  No sheet opens by itself, and nothing covers the answer.
- **Until the rider answers, everything is the walk's.** The leave time,
  the rows and the reach classes use the walk table, so `Can't walk to the
  7:15 ferry in time` is true for the rider the app is assuming.
- **Beyond the walk table** (a fix the walk grid doesn't cover) there is no
  walk estimate. Near departure the answer counts to the boat, with no leave
  time ([travel-time.md](travel-time.md#too-far-from-here)).
  Otherwise the basis is the usual time, raised to the drive estimate or
  the straight line when either is longer: here they can only add time,
  never remove it. Footnote `at least 18 min to the terminal`.
- The footnote always names what was assumed (`21 min walk from here`,
  `18 min drive from here`), and tapping it opens `Getting there`.
- Within a visit the mode doesn't flip back and forth: the travel hold's
  key includes the mode, and the mode changes only when the rider changes
  it.
- A drive uses the table's parking and walk to the gate for that terminal.
  The rider's own parking stepper (travel-time.md) goes: the buffer covers
  it (recommended; owner question 6).

### Without an estimate: your usual time

Every one of these has no estimate from here:

- location off, denied, approximate, still pending, or off for a reason
  (`stale`, `rough`, `moving`, `outOfArea`, `noRoute`, …);
- `Custom time`;
- `Bike` with no usable bike band (a table built before bike, `noRoute`, a
  stale fix…);
- other days, and today beyond the 90-minute horizon;
- widgets, the Lock Screen, the watch, the Mac and its menu bar, Siri and
  App Intents, Control Center, the Android tile, and the Live Activity
  before a trip;
- an armed alert's saved minutes.

Near departure a fresh, accurate fix with no estimate still bounds the
answer: the basis is never below the straight line at the way's fastest
pace, and a walk or bike that can't reach FROM gets no leave time at all
([travel-time.md "Too far from here"](travel-time.md#too-far-from-here)).
With location on, no fix to place the rider and no time of their own, the
default isn't used either
([travel-time.md "No way to place the rider"](travel-time.md#no-way-to-place-the-rider)).

```
typed(X)   = terminals[X].typedMinutes, else none        chosen by the rider in Settings, or carried over by migration
base(X)    = typed(X), else 10                           (10 is today's default)
dates(X)   = the most recent dates in memory, at most 5, that have an est from X in a mode X's setting (gettingThereFor) can give
             (walk: walk · drive: drive · bike: bike; any other value counts as walk)
learned(X) = paced over the largest est.hi among dates(X), with that entry's floor and mode

usual(X) = base(X)                        when terminals[X].ownTime, or X's setting = other     the rider's own way there
           base(X)                        when useLocation is off and typed(X) exists          the rider chose a number
           base(X)                        when dates(X) is empty
           max(base(X), learned(X))       when dates(X) has 1 to 4 dates                       an estimate may only add time
           learned(X)                     when dates(X) has 5 dates                            now it replaces the typed or default time

pastDate(X) = usual(X) is learned(X), and learned(X) worked out over the dates in dates(X)
              before today alone is the same number in the same mode
                                                        (today: the terminal-local date of now, as recordLook dates a look)
```

- **Usual time: learned looks are reset when the travel table changes.**
  Each look keeps the estimate it had, so after a table rebuild old looks
  would hold the old minutes for days. Every platform keeps the table
  version the estimates came from next to the trip memory and clears the
  estimates (not the trips) once when the loaded table's version differs
  ([travel-time.md "Usual time and the travel table"](travel-time.md#usual-time-and-the-travel-table)).
- **Learned, not asked.** A rider with location never types a time: their
  usual time to a terminal is the longest estimate WhenBoat used for them
  from there on their last five days, at their current pace.
- **It never shortens a time until five days agree.** One or two dates
  prove nothing: a single glance made halfway to the terminal (`hi` 6)
  would otherwise become the time that widgets, the watch, rows beyond 90
  minutes and other days use. So until five dates exist, a learned time can
  only **raise** the typed or default one. With five, the longest of them
  replaces it, which may be shorter than what the rider once typed.
- **A located rider with a typed time and no estimate yet** (a migrated
  rider on the day of the update) keeps the typed time: `usual` is
  `base`, never 10. It stays their time until an estimate is longer, or
  until five days replace it.
- **A terminal the rider reaches their own way** (`ownTime`, from a
  migrated bike or bus leg, or `Custom time`) never uses an
  estimate: its typed time is the usual time, at every pace.
- **With location off, nothing typed and nothing learned**, the 10 is never
  used for an answer on a device that can locate: it counts to the boat
  ([leave-time.md, "No time to the terminal"](leave-time.md#no-time-to-the-terminal)).
- **With location off and nothing typed**, five dates of earlier estimates
  still give the usual time (the rider's own history is better than 10);
  the `Time to the terminal` row shows that number, and choosing one
  replaces it.
- It's stored as the estimate's `hi`, `floor` and mode, so a change of pace
  applies to it at once.
- A typed time is in whole minutes from the short list. It's shown only
  where it's used.
- The footnote follows the source: `Your usual 21 min walk` only when the
  value is `learned` **and** `pastDate`; a typed or default value keeps `15
  min to the terminal`, and so does a learned value that rests on today's
  looks alone, with the same number (`49 min to the terminal`).
- **Pinned: today's looks count, but aren't yet a habit.** On a first run
  the main screen records a look after about 10 seconds; from then on the
  memory holds one date, today, with that look's estimate. The learned
  value still uses it (a rider 49 minutes away leaves 49 minutes early
  everywhere, never the default 10: widgets, other days and rows beyond the
  horizon read the usual time). Only the words wait for a date before
  today: `pastDate` is true when the dates before today alone give the same
  number in the same mode (cases `usual-first-run-today-only`,
  `usual-mixed-*`, `usual-five-dates-today-*`,
  `usual-yesterday-after-midnight`, `usual-today-in-the-terminal-zone`).
  This is stricter than "some date before today counts": today 49 and Dec 4
  21 is 49, and Dec 4 never gave 49, so it reads `49 min to the terminal`
  (`usual-mixed-today-longer`). Likewise a 21 drive today tied with a 21
  walk on Dec 4 isn't `Your usual 21 min drive`
  (`usual-mixed-tie-other-mode-today`).
- **Pinned: a look at the gate is never a date.**
  `lookEstimate({ atFrom, mode, band }) → { mode, hi, floor } | null` is
  what a look gives `recordLook`: null at the terminal, with no estimate
  mode and with no band; otherwise the band's own `hi` and `floor`,
  unscaled. Without it, five mornings of opening the app on the pier would
  make the usual time 4 minutes.
- **Pinned: five dates replace a typed time, shorter or not**, as written
  above (case `usual-five-low-dates-replace`: typed 25, five dates at 4,
  usual 4). It is the least conservative rule on this page, so it is owner
  question 18, and it is one line in each engine.
- **Pinned:** a `gettingThere` value this build doesn't know counts as
  `walk`, as in `chooseMode`.

### The candidate, the hold and the basis

`holdBasis` (travel-time.md) keeps its lifetime and its idempotence. Its
candidate uses the pace, its `T` is the usual time, its key gains the pace
and its held value gains a `source`.

```
T        = usual(FROM)
firm(b)  = b.precise AND b.agrees                     (a ≤ 30 m fix that agrees with one at least 20 s older)

holdCandidate(b, T, pace) → { minutes, source }
  minutes = firm(b) ? paced(b) : max(T, paced(b))
  source  = firm(b) OR paced(b) > T ? band : T        (an unfirm tie goes to T)

key  = { terminal, mode, T, pace }                    mode is the rider's way for FROM (none for Custom time),
                                                      also when no band is usable
held = { key, minutes, source: band | T, band }

fix, near departure, band b usable:
  1. none held                                   → { cand(b), b }
  1b. b.exact AND NOT held.band.exact            → { cand(b), b }      the router's answer narrowed it (travel-time.md)
  2. firm(b) AND b.hi < held.band.lo             → { cand(b), b }      plainly closer than the held band allows
  3. held.source = T AND cand(b).source = band   → { cand(b), b }      the usual time gives way to the first band-based value
  4. held.source = band:
       v = paced(b)                              an unfirm band is compared on its own value, never raised through T
       v > held.minutes → { v, band, b };  v = held.minutes → the held band renews to b;  else unchanged
  5. otherwise                                   → unchanged
fix, not near or no usable band                  → unchanged
show:  now > held.band.observedAt + 15 min      → none; otherwise unchanged

nowFirm      = here.band usable AND firm(here.band)
basis        = near AND held ? (held.minutes ≥ T OR nowFirm ? held.minutes : T) : T
rowBasis(s)  = basis < T AND s.effectiveDep > now + 90 min ? T : basis
fromBand     = near AND held AND held.source = band AND (held.minutes ≥ T OR nowFirm)

no usable band in the rider's way:
basis        = the longest of  T, the hold as above, the drive figure (walk only), the straight line (near only)
```

- **More time than the usual time needs a firm fix that is current.** One
  fix alone, however precise it says it is, never gives more time than
  `T`, and agreement alone never does either. A hold below `T` counts for
  nothing while the first fix is pending, after a failed fix, and once the
  band expires (walk 120 s, drive 90 s): the basis is `T`.
- **A hold from `T` up stays** through all three, so going indoors never
  moves a leave-by later. Its footnote says when: `30 min walk from where you
  were at 4:48`.
- **A newer fix with no band can only add time.** Its straight line, or the
  drive figure beyond the walk table, replaces the hold when it is longer,
  and the footnote reads `at least 45 min to the terminal`. A tie keeps the
  hold. [Too far](travel-time.md#too-far-from-here) still removes the leave
  time. Pinned by `pace/cases.json` `unbanded`.
- **A first-ever visit has no usual time**, so `T` is 10 and the first
  fix shows `max(10, paced)` until the confirming fix 20 s later.
- **Rule 2** answers "did I leave too late?" on the main screen: walking
  from the office, the held value would otherwise say `Past your leave
  time` to a rider who is on time.
- **Per sailing:** a below-`T` basis applies only to sailings within the
  90-minute horizon; later ones today, and other days, use `T`.
- **`fromBand` replaces every `basis > T` test** in the engines and the
  platforms (the place word `here`, which plan to evaluate with, rule 2's
  wording, the footnote's form, the reminder sheet's caption).
- Reach classes (`tight`, `cannot`) and their notes **never** use the
  pace: "can't" stays on the table's running bound.

### At the terminal

```
atFrom  = (here.band usable AND here.band.precise AND here.band.agrees
           AND ((mode = walk AND here.band.lo = 0) OR (mode = drive AND here.band.reach = 0)))
          OR here.atTerminal = FROM
                                  (a bike's band never counts: its reach 0 is anything within about
                                   500 m and may come from a cell across the water; a rider on a bike
                                   is at the terminal through atTerminal, the walk gates, only)
```

**Pinned:** the band must be firm (`precise` AND `agrees`), which is
stricter than `confident`: basis 0 is the least conservative state in the
model, and two agreeing 150 m fixes whose disc touches the gate aren't
proof of standing at it. With no estimate mode a band never counts.
`here.atTerminal` is `atTerminal`'s result, so it needs a precise grant. It
counts every operator's gates at the terminal, also for a pair that gets
[no estimate from here](leave-time.md#several-operators) (rule 9).

With `atFrom` and a usable sailing today departing after `now`, the answer
is the state **`atTerminal`**:

- `primary` = the first usable sailing today with `effectiveDep > now`;
  `next` = the one after it on the same service date. Basis 0 for today's
  rows; no pace; the travel hold is ignored for that terminal (kept in
  memory); no reach class for a boat that departs today (everything still in
  port is in the answer), and no note about a boat past its time.
- **Notes.** The answer says what [leave-time.md](leave-time.md)'s notes say
  about a boat cancelled or skipping the stop before this one, an estimate too
  old to use, and unknown timetable coverage. It never gives a leave time, so
  `Estimated 5:30 departure · still leave by 5:20` isn't there: the headline
  counts to the estimate. Heard, the notes come last and every time has its day
  period (`5:20 PM ferry cancelled`).
- **The buffer isn't applied at the gate** (recommended; boarding-close
  times are not checked; owner question 7).
- Text (engine strings, owner copy):

  | | h12 | h24 | Spoken |
  |---|---|---|---|
  | headline | `Departs in 8 min` (`Departs in 1 hr 5 min`; from 3 h `Departs at 9:10`; under a minute `Departing now`) | the same, `Departs at 21:10` | `Departs in 8 minutes.` |
  | detail | `You're at the terminal · 5:20 ferry` (Woodstock `You're at the dock · 5:20 ferry`) | `… 17:20 ferry` | `You're at the terminal for the 5:20 PM ferry.` |
  | next | `Then 6:05 ferry · arrives 6:30`, a boat past its own leave time too ([the day's last boat](leave-time.md#text-english-identical-on-every-platform)); else `Last boat of the day` | `Then 18:05 ferry · arrives 18:30` | `Then the 6:05 PM ferry arrives at 6:30 PM.` |
  | rows | a boat that departs today: the arrival only (`arrives 5:45`), or nothing when the timetable gives none; no leave-by | | `arrives at 5:45 PM`, or the ferry alone |
  | footnote | no travel segment and no boarding-line note; the operator and demo segments as usual | | |
  | track | no leave-by buoy; your boat says the headline, today's other boats their arrival ([track-continuum.md](../design/track-continuum.md#at-the-terminal)) | | `5:20 PM ferry. Your boat. Departs in 8 minutes.` |

- `nextChange`: the headline's minute boundaries, the primary's departure,
  and the band's expiry when `atFrom` came from a band.

**Today's boats follow the rider, not the answer.** The answer can be about
another boat while the rider is at the terminal: one they picked that departs
after midnight or on another day (`Leave at 6:41`), or the last boat, still in
port after its time (`Past your leave time`). Basis 0, the arrivals and the
missing leave times hold for today's rows and boats on the track all the same.
A boat that departs after midnight or on another day keeps its leave time, its
words and, when it is the answer's boat, its buoy. Past its leave time it says
`past leave time`. One on today's service, while an estimate from here is
usable, has the [reach class](travel-time.md#per-sailing) any such boat has,
`tight` at FROM: `leave now · might make it`, in its row and on the track, also
while the answer counts to a boat of today.

**The footnote follows the answer.** It has no travel segment only when the
answer is the at-the-terminal one. Any other answer there is about a boat with a
leave time, or one past it, and the footnote names those minutes: the usual time
and the buffer (`14 min to the terminal + 5 min early`). That holds for a picked
boat after midnight or on another day, for the last boat in port after its time,
and when every boat of the day has left. It is never the estimate from here,
which no leave time there uses.

### Other terminals

When `here.atTerminal` is a tabled terminal other than FROM (a pick shows
another terminal, or the same boats call where the rider stands), **reach
classes are suppressed**, and rule 2 uses its non-reach wording. Example: a
pick of Main Street Alameda → San Francisco while standing at the Oakland
gate: the walk band to Main Street through the tube is 44–83 (measured),
which would otherwise say `Can't walk to the 6:05 ferry in time` for a boat
that calls where the rider stands (stop order not checked).

### The buffer

One number for the app, `bufferMinutes`, default 5 (Woodstock 2). It's
added to every
leave-by, never scaled by the pace and never changed by location. On the
way it's what makes "be there by" earlier than departure. At the terminal
it isn't applied. It replaces every margin: the commute margins, the browse
margin and Woodstock's.

**Pinned:** a stored buffer that is null or negative counts as 0, in
`leaveBy` and in the footnote. (That's the engine's guard. The default
belongs to the settings: a new install, Reset, or a stored blob without
the key reads 5, or 2 in Woodstock, before the engine sees it.) One above 30 (the picker's top) is **not**
clamped: it can only make a leave-by earlier, so it passes through and the
footnote shows it.

### Bounds and invariant 4

Invariant 4 says round toward "Leave now" and never let a delay add time.
This page keeps every rounding rule and adds these bounds:

1. **The floor keeps every pad.** However quick the pace, the basis never
   drops below `floorMinutes`.
2. **The pace rounds up**, and so does every division.
3. **More time than the usual time only from a firm, current fix, within
   90 minutes.**
4. **The usual time is the longest of five days**, never the latest, and
   it never replaces a typed or default time until five days exist. Before
   that it can only add time.
5. **Within a visit, a band-based basis only rises, with two pinned
   exceptions**: the first band-based value replaces the usual time, and a
   firm band plainly closer than the held one replaces it.
6. **At the terminal** the basis is 0 only while the rider is shown to be
   at the gate, and the screen says so in words.
7. The reminder sheet never defaults below `T`; `reconcile` never moves an
   armed alert later; delays never add time; other days use `T`.
8. **A drive estimate needs the rider's word.** Until they've chosen
   `Drive` (or, before 1.1, `Walk or drive`), the estimate is the walk, or
   the usual time with the drive figure only as a floor under it.
9. **A buffer of 0 is the rider's choice** (the default is 5), and it's
   safe only because
   everything above it is padded: the upper bound is rounded up and padded
   (cell diagonal, fix age, crossing delay, worst gate). With the `quick`
   pace and no buffer, a rider is trusting the floor. That's the rider's
   own statement, like typing a smaller time today.

### Footnote (engine strings)

One number, the one the leave time used. (travel-time.md's `11–21 min walk
from here` range goes: a percentage of a range reads as arithmetic.)

| Basis | h12 display | Spoken |
|---|---|---|
| estimate, middle pace | `21 min walk from here` | `21 minutes' walk from here` |
| estimate, another pace | `17 min walk from here at your pace` | `17 minutes' walk from here at your pace` |
| the floor won | `at least 14 min walk from here` | `at least 14 minutes' walk from here` |
| a held estimate | `21 min walk from where you were at 4:40` (h24 `16:40`) | `… from where you were at 4:40 PM` |
| drive | `18 min drive from here`, `at least 13 min drive from here` | the same pattern |
| bike (built) | `9 min bike ride from here`, `8 min bike ride from here at your pace`, `at least 7 min bike ride from here` | `9 minutes' bike ride from here` |
| the usual time, when it is learned from estimates and a date before today gives it (`pastDate`) | `Your usual 21 min walk` (bike: `Your usual 10 min bike ride`) | `Your usual 21 minutes' walk` |
| the usual time, learned from today's looks alone | `49 min to the terminal` (Woodstock `to the dock`) | `49 minutes to the terminal` |
| beyond the walk table, the drive figure as a floor | `at least 18 min to the terminal` | `at least 18 minutes to the terminal` |
| a typed time | `15 min to the terminal` (Woodstock `to the dock`) | `15 minutes to the terminal` |
| the default | `10 min to the terminal` (unchanged) | unchanged |
| with a buffer | any of the above, then ` + 5 min early` | `…, plus 5 minutes early` |
| the at-the-terminal answer | no travel segment ([any other answer there](#at-the-terminal) names the usual time) | |

- A buffer of 0 is left out. `1 min early` is heard `1 minute early`.
- The place word: `Leave here by 4:59` when `fromBand` and the answer's own
  minutes came from the estimate, else `Leave by 5:00`. A picked boat beyond the
  estimate's horizon, or on another day, uses the usual minutes: `Leave by`, and
  the footnote names them. `home` and `work` go with the commute settings (owner
  question 8).
- An answer with no boat of its own (suspended, or a timetable that can't be
  used) names the minutes the rows use: the estimate while it holds one, else
  the usual time. At the terminal it is always the usual time.
- Attribution and demo segments are as travel-time.md. A usual time learned from
  estimates came from the travel table, so the footnote that names it has the
  attribution, whether or not it says `Your usual`. A typed time and the default
  don't. A reach class on the screen, in a row or in the panel, counts as a band
  label: it needs an estimate from the travel table, and this footnote has no
  label beside it.
- The footnote is the engine's string alone. The way of getting there is
  switched by the mode row in the route
  ([Getting there](#getting-there)), never by a control beside the
  footnote (`Not walking?` is gone).

### The journey line

Show, subtly and below the terminal, roughly how long it takes to get to
that terminal, without cluttering the screen. After the destination
terminal, a few dots fade out: the terminal isn't the end of the journey.
This is design option **A6 compact**.

**What it is.** The route grows into a journey: one quiet `ink2` line
**above** FROM, `You · 0.6 mi away · 15 min walk`, with a dimmed You dot
and a short dotted leg into the FROM dot. Then FROM, the ferry line and TO
as today. After the TO dot, a few small dots fade out below it: the trip
goes on past the ferry. No mode glyphs and no halos. Drawing:
[components.md "Route"](../design/components.md#route).

**Why it's allowed.** The time to a terminal otherwise lives in one place,
the footnote, so that no second location-derived number would
appear without a firmness rule ([The one-tap override](#the-one-tap-override)).
The journey line keeps that rule's purpose:

- **The minutes are the footnote's own number**, the one the leave time
  used (`legLabel` takes the footnote's basis). It never makes a second
  estimate, so the firmness and pace rules above still govern it.
- **The distance is exact**: a straight line from the fix the leave time
  used to the terminal's nearest walk point (near/cases.json `crow`),
  computed on the device, never stored, sent, or shown as an address or
  coordinates. A walk point 60 km or more away north–south or east–west
  gives no distance, so the line never says `2486 mi away` (the most it
  can say is about 53 mi, 85 km).
- **It's shown only while the fix counts and away from both ends**: a
  precise grant, and a fix the travel lookup the answer's number came from
  would still take (labels/cases.json `youLocations`: the lookup's own
  gates in its order). It never ticks down while the screen is open: the
  distance comes from the estimate's fix, not a newer one, and the screen
  is redrawn just after that fix stops counting, so the line goes with it.

The picker still shows names only.

| State | The line |
|---|---|
| Walk, drive, bike | `You · 0.6 mi away · 15 min walk`, `You · 2.8 mi away · 14 min drive` (the drive figure includes parking; the boarding-line note stays in the footnote), `You · 2.1 mi away · 13 min bike ride` (the footnote's own noun; a fix counts by the bike's limits, 600 m and 12 m/s) |
| The floor won | `You · 0.6 mi away · at least 14 min walk` |
| Another pace | `You · 0.6 mi away · 17 min walk` (no `at your pace`: the footnote says it) |
| Beyond the walk table | `You · 9.2 mi away · at least 18 min to the terminal` |
| The rider's own way (`Custom time`, a terminal's own time) | `You · 0.6 mi away · 15 min to the terminal` (Woodstock `to the dock`) |
| No estimate from here (far away, the usual or learned time) | `You · 41 mi away`: the distance and **no leg**, so nothing ties the rider to a usual walk the answer used. Near departure a walk or bike that can't reach FROM gets no leave time ([travel-time.md](travel-time.md#too-far-from-here)), and the directions button goes |
| Boats from another operator's gates ([leave-time.md](leave-time.md#several-operators) rule 9) | `You · 0.3 mi away`: no leg, as there is no estimate from here. The directions button stays. No `finding your location…` while a fix is on its way |
| The usual time kept over a band from the same fix (the band isn't firm yet, or the boat isn't near) | the footnote's own words without `Your usual`: `You · 1.1 mi away · 39 min walk` for a learned time with a date before today, `· 39 min to the terminal` for one learned from today's looks alone, `· 15 min to the terminal` for a typed one. So the leg never drops a few seconds after the first look is learned (`first-look`, `after-the-first-look`, `after-the-first-look-on-the-first-day`) |
| Past 60 km on either axis from every walk point | none: no distance |
| A walker moving faster than 3 m/s | as the leave time: with the drive floor from that fix, the drive's limits (`at least 18 min to the terminal`); with no drive floor the walk lookup turns the fix away, so none |
| Metric region | `You · 900 m away · 12 min walk`; `1 km` never `1.0 km` |
| No fix counts yet and one is on its way, also over a held estimate | `You · finding your location…`, so the line and the directions button keep their place |
| A first, rougher reading while a sharper one is on its way ([the first reading](travel-time.md#the-first-reading)) | `You · 0.6 mi away · about 15 min walk`; `at least 14 min walk` and `15 min to the terminal` stay as they are |
| A held estimate (`from where you were at 4:40`) or an old fix, with none on its way | none: today's route (`0.6 mi away at 4:40` reads as a time) |
| At the terminal (the answer's own `atFrom`) | none: the panel says `You're at the terminal`, so `under 0.1 mi away` never sits beside it |
| At the other end (`atTerminal` = TO) | none. An automatic trip is turned round at once ([rule 5](#never-towards-where-you-are-rule-5); the board's `journey.spec.ts` "at the other end"), so this is a pick's case: today's route until owner question 16 (a swap nudge) settles |
| Location off, denied, not asked, or approximate | none: today's route exactly |

Bike: the bike estimate gives the leg (`13 min bike ride`, row above;
[travel-time.md, "Bike"](travel-time.md#bike)). With Bike chosen and no bike band
from the fix (outside the bike layer, or a table built before bike), the
answer keeps the usual time, never a drive figure, so the fix counts by the
walk's limits, as for `Custom time`. A worked case (2026-12-08): a
rider on a bike at the West End library in Alameda, 10.6 km from the
Ferry Building, reads the distance alone (`You · 6.6 mi away`), with no
minutes and so no leg. The bike layer is a square of ±8 km round each
terminal (travel-time.md "Coverage and size"), and the library is 10.4 km
east of the Ferry Building, outside it. As built.

**Engine strings** (pinned in `labels/cases.json`; the same in 12 h and
24 h; UI code adds nothing, `You` included):

| Function | Display | Spoken |
|---|---|---|
| `distanceUnits(region)` | `mi` for US, GB, LR, MM and no region; else `km` | |
| `hereDistance(crowMm, units)` | `0.6 mi away`, `under 0.1 mi away`, `41 mi away`, `900 m away`, `1 km away`, `under 100 m away` | `0.6 miles away in a straight line`, `1 mile …`, `900 metres …`, `1 kilometre …` |
| `legLabel(basis, ownWay, hereBand, accessTo)` | `15 min walk`, `14 min drive`, `13 min bike ride`, `at least 14 min walk`, `15 min to the terminal`, `at least 18 min to the terminal`, `39 min walk` (a learned time with a date before today kept over a band from the same fix), `49 min to the terminal` (one learned from today's looks alone, as the footnote words it); null for a held band, a usual time with neither the rider's own way nor a band from the same fix, and at the terminal | `15 minutes' walk`, `15 minutes to the terminal` (one number, never `about`) |
| `youLocation({ grant, fix, mode, now })` | `{ location, until }`: `fresh` with the last instant the fix counts, or `old`, `approximate`, `off` | |
| `crowMm(table, terminal, fix)` (near/cases.json `crow`) | whole mm, or null past 60 km on either axis | |
| `youLine({ location, atFrom, atTo, crowMm, units, basis, ownWay, hereBand, accessTo, from })` | `{ line: { text, distance, leg, spoken } \| null, spokenFrom }`; `text` = `You · {distance}[ · {leg}]` | `spokenFrom` = `From San Francisco Ferry Building, 0.6 miles away in a straight line, 15 minutes' walk`, or `From {name}` with no line |

- **Distance rounding**, nearest and half up, in integers: miles to one
  decimal below 10 (no trailing `.0`), whole from 10, `under 0.1 mi`
  below 0.1; kilometres as metres to the nearest 100 below 1 km, one
  decimal below 10 km, whole from 10, `under 100 m` below 100 m.
- **Units follow the phone's region** (owner question J5; no app setting
  yet): Apple `Locale.current.measurementSystem` (`.us`, `.uk` → miles) or
  the region code; Android the locale's country (API 28+ may use
  `LocaleData.getMeasurementSystem`); web the `Intl.Locale` region of
  `navigator.language`. Each agrees with `distanceUnits`.
- `location` is `youLocation`'s, for the fix the leave time used, by the
  travel lookup's own gates in its order with the limits of the lookup the
  answer's number came from (`drive` for a drive estimate, a usual time
  kept over a drive band, or the drive floor; else `walk`): `fresh`, `old`
  (pending, no accuracy, from the future, stale, or a walk fix moving
  faster than 3 m/s), `approximate` (a reduced-accuracy grant, or `r`
  over the lookup's radius: 150 m accuracy on foot, 750 m driving), `off`.
  `until` is the last instant a fresh fix counts; each platform redraws
  just after it.
- `hereBand`: the same fix gave a band to FROM in the answer's mode, used
  or not. It keeps the leg when the answer keeps the usual time over that
  band, and is false far away, beyond the walk table, for the rider's own
  way, and with no fix the lookup took.
- **Accessibility.** The You line, its dot and leg, and the dots after TO
  are decorative and hidden from assistive tech. The distance and minutes
  become part of the FROM stop's spoken form (`spokenFrom`): on Apple the
  FROM button's accessibility label is `spokenFrom` (Woodstock's route
  element says it with its dock words), on Android it is inside the
  route's one element, and on the web the FROM picker is described
  (`aria-describedby`) by the spoken distance and minutes. Focus order
  stays FROM, TO, swap. A `Getting there` custom action is not built (not
  required).
- **Not on other surfaces.** Widgets, the watch, the Live Activity, the
  Mac menu bar, Siri and App Intents never show it (they have no fresh
  fix, and a distance there would be a location shown off-device): see
  [surfaces.md](../design/surfaces.md).
- **Column heads** on the rows: `Leave`, `Departs`, `Arrives` and `Likely boat` ([components.md](../design/components.md#rows)).

**Journey-line owner questions** (built on the recommendations; J1 and J7
are decided):

- J1. A6 compact, A6 minimal or A1? **Decided: A6 compact**, plus the
  fading dots after TO.
- J2. Keep the route caption (`NEAR YOU · FROM`; the study drew
  `EVENING · AUTOMATIC · FROM`, which the commute model removed) on the
  station (recommended, built), or lift it above the You line (+16 pt)?
- J3. `away` on screen and "in a straight line" heard (recommended,
  built), or "as the crow flies" somewhere, such as the Getting there
  sheet?
- J4. Far away: the distance without a leg (recommended, built), or hide
  the line?
- J5. Units from the device's region (recommended, built), or a setting?
- J6. Keep the footnote's travel segment unchanged (recommended, built: it
  is the arithmetic behind the leave time and carries the © line)?
- J7. Rows without column headers? **Decided: with heads**, as a table
  ([components.md](../design/components.md#rows)).
- J8. When the answer keeps the usual time over a band from the same fix
  (not firm yet, or the boat isn't near), the leg says the footnote's own
  words without `Your usual` (`39 min walk`; `15 min to the terminal` for
  a typed time) rather than dropping (recommended, built: the leg never
  vanishes seconds after a first look is learned), or drop the leg?
- J9. A walker moving faster than 3 m/s keeps the line only while the
  drive floor from that fix sets the leave time (built: the line follows
  the leave time's own lookup), or always hide it while moving?
- J10. Past 60 km on either axis from every walk point there is no line
  (built, so nobody sees `2486 mi away`), or a smaller limit?

### The reminder sheet

travel-time.md's rule is **kept exactly**: the estimate applies only when
it's above `T`. An alert is a future commitment: `reconcile` never sees
location, and the rider may move. So a held basis below `T` never lowers
the sheet's default. At FROM there is no held basis at all: the sheet opens with
the usual minutes, or the armed alert's own, and no caption. The sheet's own
steppers stay: they set one alert, not a setting.

## 4. The office glance: leave and arrive for each boat

"When should I leave if I wanted to make any one of these boats …", so the
rider can tell someone picking them up when to come.

Every main-screen row already gives the leave-by. It now also gives the
arrival at the destination terminal, and the boat you're on stays until it
arrives. The panel is unchanged except in the late-evening case below.

### Arrival

```
arrivalLabel(sailing, now, timeZone, clock, style) → { text, spoken } | null       style: row | line
  null when status ≠ scheduled, boarding = none, alighting = none,
       scheduledArrival is null, or scheduledArrival ≤ scheduledDeparture        (instants, never wall clocks)
  t      = scheduledArrival                                  (the timetable; realtime is ignored in v1)
  day    = t's terminal-local date ≠ the departure's AND ≠ now's ? the day label of t relative to now : none
           (`tomorrow`, `Wed`, `Mon Dec 14`, as `rowDay`)
  row:   text   "arrives " + main-screen time of t [+ " " + day]        h12 `arrives 5:45`, h24 `arrives 17:45`
         spoken "arrives at " + spoken time [+ " " + day]               `arrives at 5:45 PM`, `arrives at 12:10 AM tomorrow`
  line:  the same, capitalised: `Arrives 5:45`, `Arrives at 5:45 PM`    (live-activity.md's arrival, one family)
```

- **One family** for rows, this page's lines and live-activity.md's
  `Arrives 5:45` / `If you miss it: 6:05 ferry · arrives 6:30` (an
  amendment there: its spoken row form and its missing day rule).
- **Where the time comes from.** `scheduledArrival` is already on every
  board sailing: the GTFS `arrival_time` of the trip's stop at `to`, else
  its `departure_time` (`board.ts` `sailingFor`). A trip via other stops
  (SF → Main Street Alameda → Oakland) arrives when it reaches `to`. A
  stay-aboard through trip arrives at its joined `to` stop (Saturday SF 9:20
  → Oakland 9:55).
- **Timetable only.** v1 has no realtime (no production 511 key yet), and the realtime
  document carries departure predictions only. A fresh later estimate
  doesn't move the arrival. For a pickup, the earlier time is the safe one
  to pass on. An estimated arrival is [deferred](#deferred).
- **Fall-back night.** A 01:50 PDT departure arriving 01:15 PST is after its
  departure as instants: `arrives 1:15` (pinned).
- **Rows that show it:** every row the rider could still take, including
  `past leave time` and `leave now · might make it`, and the departed row
  below. **Not** on `cancelled`, `skips this stop`, `no boarding here`, `no
  drop-off at …` or a `cannot` row.
- **Where else:** the timetable's lines. Not in the panel (except below),
  the spoken answer, glanceable surfaces, notifications or the reminder
  sheet in v1. Woodstock rows leave it out by layout: its 7-minute ride
  makes it redundant (owner question 11).
- **A later boat that arrives first** (a direct boat overtaking one via
  Oakland; whether the real feed has any is not checked) shows both arrivals,
  pinned (`arrival-order-differs`). Marking it is owner question 11; it never
  changes the answer.

### The boat you're on

```
departedRow(board, now, clock) = the latest usable sailing on the shown pair with retainUntil ≤ now < scheduledArrival
                                 and a non-null arrivalLabel, latest by (effectiveDep, scheduledDep, id)
row: the departure time, status `departed`, arrival appended:  `5:20  departed · arrives 5:45`
     spoken `5:20 PM ferry, departed, arrives at 5:45 PM`
```

- **Built (engines, 2026-12-06):** `retainUntil ≤ now` (no longer in port)
  rather than `effectiveDep ≤ now`: a boat a fresh estimate keeps in port
  (later, or earlier until its timetable time) already has its own row, so
  it is never both a row and the departed row (pinned in labels
  `departedRows`). It is a separate field of the answer, `departed`, not one
  of `rows`, so the widgets, the watch, intents and Woodstock, which read
  `rows`, don't show it; the main screen and the web board put it above the
  rows. A spoken day word reuses the visible one (`arrives at 12:15 AM Wed`;
  pinned for the departed row by `departed-arrives-tomorrow`).
- **Built: when it goes.** Its timetable arrival is one of the answer's
  refresh instants (`refreshAt`, so `nextTextChange`), in all three
  engines: the screen redraws as it arrives (pinned, e.g. 20:30 →
  `nextChange` 20:35 in `no-more-boats-today`). Glance surfaces, which don't
  show the row, leave it out of their own refresh.
- **Built: the timetable (owner can revisit).** The boat you're on is also
  the first row of its date's section in every client's full timetable
  (Apple's, which on iPad and the Mac window is the rows column, Android's
  and the web's), with the same words and arrival, never a button. Any
  other boat that has left carries no arrival: Apple and Android don't list
  it, and the web timetable's earlier departed rows say just `departed`.
- One quiet row above today's rows, until the boat's timetable arrival. No
  leave-by, no reach class, no reminder, never "live" or a position. Sitting
  down at 5:22 to text a pickup time, the rider sees `5:20 departed · arrives
  5:45` without opening the timetable.
- It needs no location. If the trip on screen has already turned
  around, the row is about the shown pair only.
- Woodstock leaves it out by layout, as it does the arrival (a 7-minute
  ride). That rule is for the Woodstock apps only: on whenboat.app the
  water-shuttle pair is an ordinary pair and shows arrivals and the
  departed row like any other (`4:45 departed · arrives 4:52`), since the
  board has no Woodstock layout.
- Engine strings, owner copy (owner question 11).

### Row strings

`RowStatus` gains `arrival` and `arrivalSpoken`. The screens set the row out in
the timetable's columns ([components.md](../design/components.md#rows)). At
accessibility text sizes they join status, ` · ` and arrival, as below.

Board B0 (SF → Alameda Seaplane, Mon Dec 7: 16:35→17:00, 17:20→17:45,
18:05→18:30, 19:00→19:25, 20:10→20:35; Tue 07:10→07:35, 08:40→09:05),
Mon 16:48, from SF, a typed time of 15 min and a buffer of 5, no location:

| Departure | Status · arrival (h12) | h24 | Spoken (status, arrival) |
|---|---|---|---|
| `4:35` | `departed · arrives 5:00` | `departed · arrives 17:00` | `departed`, `arrives at 5:00 PM` |
| `5:20` | `leave 5:00 · arrives 5:45` | `leave 17:00 · arrives 17:45` | `leave by 5:00 PM`, `arrives at 5:45 PM` |
| `6:05` | `leave 5:45 · arrives 6:30` | `leave 17:45 · arrives 18:30` | `leave by 5:45 PM`, `arrives at 6:30 PM` |
| `7:00` | `leave 6:40 · arrives 7:25` | `leave 18:40 · arrives 19:25` | `leave by 6:40 PM`, `arrives at 7:25 PM` |
| `8:10` | `leave 7:50 · arrives 8:35` | `leave 19:50 · arrives 20:35` | `leave by 7:50 PM`, `arrives at 8:35 PM` |
| `7:10` (`tomorrow` under it) | `leave 6:50 · arrives 7:35` | `leave 06:50 · arrives 07:35` | `leave by 6:50 AM`, `arrives at 7:35 AM` |

The same rows at the office with location (band 11–21, firm, the middle
pace, buffer 0, usual time 21): `leave 4:59 · arrives 5:45`, `leave 5:44 ·
arrives 6:30`; the 7:00 and 8:10 are beyond the 90-minute horizon and use
the usual time, `leave 6:39 · arrives 7:25` and `leave 7:49 · arrives
8:35`; tomorrow's row says `leave 6:49`. The panel reads `Leave here in 11 min`
/ `Leave here by 4:59 · 5:20 ferry` / `Next option: leave 5:44`.

Other forms:

| Case | h12 | h24 | Spoken |
|---|---|---|---|
| after midnight | `leave 11:25 · arrives 12:10 tomorrow` | `leave 23:25 · arrives 00:10 tomorrow` | `arrives at 12:10 AM tomorrow` |
| departed before midnight, seen after | `departed · arrives 12:10` (no day: it's today now) | `departed · arrives 00:10` | `arrives at 12:10 AM` |
| past leave time | `past leave time · arrives 5:45` | `past leave time · arrives 17:45` | `past leave time`, `arrives at 5:45 PM` |
| tight | `leave now · might make it · arrives 5:45` | the same with `17:45` | `leave now, might make it`, `arrives at 5:45 PM` |
| cannot | `can't walk there in time` (no arrival) | the same | `can't walk there in time` |
| at the terminal | `arrives 5:45` | `arrives 17:45` | `arrives at 5:45 PM` |
| at the terminal, no arrival in the timetable | no words | no words | the ferry alone: `6:05 PM ferry` |


### With plan-ahead

Plan-ahead is a separate draft; these are amendments to it, pinned there
once it's approved:

- **Late evening.** When its block replaces tonight's rows (2 or fewer boats
  left), tonight's arrivals would be on no line of the main screen, at the
  moment a pickup time matters most. Then the panel carries them: detail
  `Leave by 8:45 · 9:05 ferry · arrives 9:30`, and the keep-going or break
  line `After this one, none until 10:35 · arrives 11:00` (board
  `break-late-evening` with B0's 25-minute ride assumed, not checked). Only
  when the block replaces the rows; pinned with plan-ahead's fixtures.
- Block rows carry the arrival too: `6:00 leave 5:43 · arrives 6:20`, heard
  `Tuesday 6:00 AM ferry, leave by 5:43 AM, arrives at 6:20 AM`.
- "Which trip" for the block: tomorrow's **first trip**
  ([Without a located terminal](#without-a-located-terminal)) with that
  terminal's usual time, when the trip on screen is its reverse; otherwise
  the trip on screen. This replaces its commute evening → morning rule one
  for one.
- **At home in the evening with location** (located at the first trip's
  FROM terminal after noon), the block shows tomorrow's first trip whatever
  the count, because the headline is tonight's outbound boat.
- Its evening hold is superseded by the time-of-day rule here (the 8 PM
  floor and the after-midnight carry).
- Its gap note and this page's break line share one rule, `breakAfter`, on
  **service dates** ([section 6](#6-woodstock-do-i-wrap-up-quickly)).

## 5. On the way

### When it applies

Only during a **trip**: the rider taps `On my way`
([live-activity.md](live-activity.md)). Before that, the panel is the leave
answer (`Leave here in 12 min`), with the hold rules above, which keep an
on-time walker from reading `Past your leave time` once a firm fix shows
them plainly closer.

- **Entry points:** live-activity.md's (the reminder sheet, the alert's
  action, the activity's button), plus a **main-screen `On my way`** in
  WhenBoat under the answer whenever a trip could run (the target departs
  today within 90 minutes, before its departure).
- **Built target.** The panel starts a trip for the primary sailing it
  shows. The rider can check the departure time before tapping. A sailing
  mentioned only in a note cannot take its place.
- **Proposed alternative.** An engine field `onMyWayTarget` could pick
  the rule-2 sailing when its reach class is `tight`, else the primary.
- A trip that runs is recorded in the trip memory like a pick, as setting an
  alert is.
- A trip pins FROM and TO ([While a trip runs](#while-a-trip-runs)).
- Automatic detection ("you seem to be walking to the terminal") is
  [deferred](#deferred).

### While a trip runs

FROM and TO are the trip's ([precedence](#precedence) rule 1), and nothing on
the main screen changes them.

- **The route** shows the trip's two terminals under `ON YOUR WAY`, also when
  the trip was started from an alert or a reminder sheet for another pair.
- **The controls go away.** There is no flip button and no chevron, and FROM and
  TO are plain text, so neither the picker nor `Closest to me` can open. An open
  picker closes when a trip starts. The keyboard shortcuts for the flip do
  nothing. `Not your trip? Tap to change.` doesn't show.
- **Nothing turns it:** not a located terminal, a fix, the clock, a new
  timetable or `Forget my trips`. Nothing is announced.
- **The rest stays:** `Stop`, the rows and picking another boat, the timetable,
  `Getting there`, directions, leaving from, arrive by and the reminder. A roll
  to the next boat keeps the pair, so the trip holds.
- **A trip opened from outside** (a link, an alert, a shortcut, a notice) never
  ends or moves it. iPhone and iPad show the other trip for a moment with
  `Back to my trip`. Android opens that boat's timetable or sheet and keeps the
  answer on the trip. A widget's flip turns the widgets only. A trip opened on
  Android, and a widget's flip on iPhone and iPad, is kept as the pick, and shows
  after the trip ends if it is [still live](#a-manual-pick).

**It ends** when the rider taps `Stop`, swipes the countdown away or resets the
app, when its boat leaves or is gone from a timetable that covers the day, or
when the system ends the countdown
([Ending a trip](live-activity.md#ending-a-trip)). Reaching the terminal, the end
of the 90 minutes of location, location turned off or a removed leave alert
don't end it.

Then the usual rules choose at once, the controls come back and nothing is
announced. A pick made before the trip is usually still live: it lasts two hours
after it was last shown, and a trip starts at most 90 minutes before its boat.

### The words

The headline is **`You have 14 min`**: the time until "be there by". One
line under it says how the rider is doing. This settles live-activity.md's
wording decisions 2 and 3; `Be there in 14 min` and a spare-only headline
are not built.

```
beThereBy = departure − buffer
have      = beThereBy − now                                  (live-activity.md's timer)
need      = paced(band) when a band is usable, else none      (the same pace and floor as the main screen)
spare     = whole minutes of (have − need), rounded down
claim     = live-activity.md's, in its order: arrived, cannot, onTrack, close, else none
```

| | h12 | h24 | Spoken |
|---|---|---|---|
| headline | `You have 14 min` (`You have 1 hr 5 min`; from 3 h `Be there by 8:05`; under a minute `You have under a minute`) | the same, `Be there by 20:05` | `You have 14 minutes.` |
| Lock Screen lead | `You have` before the OS timer (`You have 14:00`) | | |
| line, `onTrack` | `On track · 5 min to spare`; with `spare` 0, `On track` | | `On track, with 5 minutes to spare.` |
| line, `close` | `Might make the 5:20 ferry` | `… 17:20 ferry` | live-activity.md's |
| line, `cannot` | `Can't walk to the 5:20 ferry in time` (drive: `Can't drive to …`; bike: `Can't bike to …`) | | live-activity.md's |
| line, `arrived` | `You're at the terminal` | | live-activity.md's |
| line, no claim | `For the 5:20 ferry`; with a buffer of 5, `Be there by 5:15 · 5:20 ferry` | `For the 17:20 ferry` | `For the 5:20 PM ferry.` |
| second line, `close` | `If you miss it: 6:05 ferry · arrives 6:30` | | |
| second line, `cannot` (the trip has moved to the next boat, and the headline counts to it) | `6:05 ferry instead · arrives 6:30` | `18:05 ferry instead · arrives 18:30` | `The 6:05 PM ferry instead, arriving at 6:30 PM.` |
| arrival | `Arrives 5:45` | `Arrives 17:45` | `Arrives at 5:45 PM` |

- **The spare figure is new**, and amends live-activity.md's "Never shown"
  list (which forbids a pace or an ETA). It's safe to show because `need` is the padded upper bound at
  the rider's pace, so the real spare time is at least what's printed. It
  never counts up between fixes: it's recomputed only when a fix lands, and
  hidden (`On track`) when the band isn't usable.
- **One engine output for both surfaces.** The in-app panel on a trip draws
  live-activity.md's `liveContent` (headline or `minutesText`, `lines[0]`,
  `lines[1]`, `arrival.line`, `progress`), pinned once in its
  `live/cases.json`. This page adds no on-the-way engine function.
- **The track:** the buoy is "be there by" and the pier is departure, the
  same on the app screen and the Lock Screen (the motion draft's green and
  red lines). With a buffer of 0 the buoy sits at the pier.
- **Rows on a trip:** `be there by 6:05 · arrives 6:30`; the followed row
  is selected.
- **The pace on the way** is the main screen's: `hiA = paced(band)`
  ([live-activity.md "Claims"](live-activity.md#claims-engine-rules)).

Example: board B0, a trip for the 5:20, buffer 0, middle pace:

| Moment | Headline | Line | Second line | Arrival |
|---|---|---|---|---|
| 5:06, band 5–9 firm | `You have 14 min` | `On track · 5 min to spare` | | `Arrives 5:45` |
| 5:13, band 4–6 | `You have 7 min` | `On track · 1 min to spare` | | `Arrives 5:45` |
| 5:15, band 4–6, reach 3 | `You have 5 min` | `Might make the 5:20 ferry` | `If you miss it: 6:05 ferry · arrives 6:30` | `Arrives 5:45` |
| 5:15, band 11–21 (the trip moves to the 6:05) | `You have 50 min` | `Can't walk to the 5:20 ferry in time` | `6:05 ferry instead · arrives 6:30` | `Arrives 6:30` |
| no usable band | `You have 14 min` | `For the 5:20 ferry` | | `Arrives 5:45` |

Progress comes from GPS only, as live-activity.md ["Why GPS
only"](live-activity.md#why-gps-only): no motion, step or health sensors in
v1.

## 6. Woodstock: "do I wrap up quickly?"

"I'm shopping at Target and I want to walk over and catch the thing home.
Do I wrap up quickly?" The shuttle comes often, except across its break and
on Mondays, so the answer is "how long do I have, and is there one soon
after?".

- **Setup:** the same one ask, in Harbor night ([The first run](#the-first-run)).
  A rider who says no gets the main screen with `Towards Oakland`, as today.
- **Direction:** the same `chooseTrip`, over its two docks. With a good fix
  the switch shows the dock the rider is plainly nearer (two agreeing fixes
  on this close pair), with a small `NEAR YOU`. Without one, the trip they
  last looked at for two hours (or until its boat has left), then the way
  back, then time of day.
  Indoors in a large store the fix may be too coarse (not checked how often;
  acceptance probe), and then the way back is what makes the switch right.
  Before the second fix (or with an indoor one that never confirms), a
  fix that plainly puts the rider at one dock's end turns a trip towards
  that dock round, to leave from it ([rule 5](#never-towards-where-you-are-rule-5)).
  The docks
  are 254 m apart, so that holds only roughly in line with them (owner
  question 22).
- **A tap on the switch** is a pick: it wins at once, and it's remembered.
  A tap made before the second fix lands stays put when that fix arrives
  ([A manual pick](#a-manual-pick)).
- **Showing a direction never writes `settings.browseRoute`.** The switch's
  selected half is `chooseTrip`'s FROM; `FixedPair.choosing` and Android's
  `setBrowse` are for a rider's tap only.
- **How long you have:** `Leave here in 9 min`, `Leave here by 8:39 · 8:48
  ferry`, at the rider's pace.
- **At the dock:** `Departs in 8 min` / `You're at the dock · 8:48 ferry`.
- **Settings:** `Your timing` is the same `Your pace` and `Arrive early`.
  `Arrive early` defaults to 2 in Woodstock (WhenBoat's is 5; question
  21), the same as today's margin, and
  a rider who already has a margin keeps it. Without location, `Time to the
  dock` per dock, default 10 (today's 8 + 2, so nobody's leave time moves
  later; not checked).
- **Widgets** follow the [decision](#widgets-the-watch-and-the-mac), so
  they turn around for the way back. (Today they follow the last tap.)
- **On the way:** not in v1 (live-activity.md's decision 13b), so
  Woodstock's main screen has no `On my way` button. If it lands, it uses
  [section 5](#5-on-the-way)'s words.
- **The break (both apps):** when the primary is followed by a break, the
  next line says so:

  | | h12 | h24 | Spoken |
  |---|---|---|---|
  | next line | `After this one, none until 10:26` | `After this one, none until 10:26` | `After this one, no boats until 10:26 AM.` |

  ```
  breakAfter(board, s) = next exists                                   (next: the first usable sailing after s on the same pair
                         AND gapAfter ≥ 60 min                          and the same **service date**)
                         AND (s is the first usable sailing of its service date OR gapAfter ≥ gapBefore + 30 min)
  gapAfter  = next.scheduledDeparture − s.scheduledDeparture           (instants, so DST-safe)
  gapBefore = s.scheduledDeparture − the previous usable sailing's (same pair, same service date)
  the line prints next's effectiveDep                                   (a fresh earlier estimate moves it; a delay never does)
  ```

  `Last boat of the day` wins when no later usable sailing shares the
  primary's service date (so after midnight, a Monday-service 00:30 is the
  last boat, not a break before Tuesday's 06:00). It replaces either next
  line (today's or plan-ahead's) when it applies. A row that isn't usable
  inside the gap (`no drop-off at …`) doesn't end the break; its wording is
  owner question 12.

Example (synthetic shuttle board, Tue, Towards Oakland: 8:26, 8:48, then
10:26, 11:34; a 7-minute ride), 8:30, buffer 0, band 4–9 firm, floor 7,
usual time 9:

| | With location, middle pace | With location, `quick` | Location off |
|---|---|---|---|
| travel | 9 | max(7, 8) = 8 | 10 (the default) |
| headline | `Leave here in 9 min` | `Leave here in 10 min` | `Leave here in 8 min` |
| detail | `Leave here by 8:39 · 8:48 ferry` | `Leave here by 8:40 · 8:48 ferry` | `Leave by 8:38 · 8:48 ferry` |
| next | `After this one, none until 10:26` | the same | the same |
| rows | `8:48 leave 8:39`, `10:26 leave 10:17`, `11:34 leave 11:25` | `leave 8:40`, `10:18`, `11:26` | `leave 8:38`, `10:16`, `11:24` |
| footnote | `9 min walk from here` | `8 min walk from here at your pace` | `10 min to the dock` |
| spoken | `Leave here in 9 minutes. Leave here by 8:39 AM for the 8:48 AM ferry. After this one, no boats until 10:26 AM.` | | `Leave here in 8 minutes. Leave by 8:38 AM for the 8:48 AM ferry. After this one, no boats until 10:26 AM.` |

(The 10:26 and 11:34 rows are beyond the 90-minute horizon, so they use
the usual time: 9 at the middle pace, 8 at `quick`.) At 10:10 with the
10:26 as primary, `gapAfter` is 68 after a 98-minute gap, so there's no
break: `Next option: leave 11:25`.

## 7. Every other surface

### Widgets, the watch and the Mac

None of them has location. They **follow what the app last decided**,
through one small stored value:

```
decision = { madeAt, timeline: [{ at, from, to, minutes, mode }] }          at most 4 legs

built by the app: chooseTrip with located = null at madeAt, then again at each nextChange
minutes = usual(from)                    never a live estimate: an estimate is about where the rider was a minute ago
a surface shows the last leg whose `at` ≤ now; the last leg stays until the app decides again
```

- **Written** whenever a look is recorded, a pick is made or cleared,
  memory is forgotten, the pace or a typed time changes, and by background
  refresh (which never takes a fix: the rule needs only the memory and the
  clock).
- **Because a look is in the memory before the decision is built**, the
  first leg is the trip on the app's screen (rule 4's `recent`), even when
  location chose it. Two hours later, or when the boat the rider was shown
  has left if that's later, the widget turns to the way back on its own.
- **What it holds, said plainly.** Terminal ids, minutes and a mode: the
  trip the app would show. That trip may be one location chose, and the
  minutes may come from estimates made where the rider stood. No
  coordinates, no distance, no fix time.
- **Where it's stored: outside every backup.** Not in UserDefaults:
  `docs/privacy/inventory.md` records that App Group UserDefaults are in
  iCloud and device backups and can't be excluded key by key.
  - Apple: one file in the App Group container, marked
    `isExcludedFromBackup`, read by the widgets, the Lock Screen, Control
    Center and intents.
  - Android: one DataStore file under `noBackupFilesDir`, outside Auto
    Backup and device transfer, read by the widget and the tile.
  - The web board has no widgets and writes no decision.
- **The watch.** The decision is sent through `WatchBridge` to the rider's
  own paired Apple Watch, and to nothing else. The watch keeps it in a file
  excluded from backup too (whether a watch backup made through the phone
  honours that flag is not checked: acceptance). This is the one thing
  derived from location that leaves the phone, so the copy names the watch
  ([Trip memory](#trip-memory)) and never says "nothing leaves this
  phone". The memory behind the decision is never sent to the watch.
- **The buffer, the pace and the clock style** travel with settings, as
  today.
- **No decision yet** (a widget added before the app was ever opened, or
  after `Forget my trips`): the seed if there is one (the fallback list's
  pick, the migrated commute), else `Pick your terminal` / `Tap to choose
  where you catch the boat` with no answer. Glance surfaces never name the
  app, so not `Open WhenBoat` ([Cross-platform
  parity](#cross-platform-parity)). The watch app shows `Pick your terminal`
  as a button that opens its trip picker. Siri, Shortcuts and the control say
  so in words and set no alert ([siri.md](siri.md#no-trip-known)).
- **The Mac app** has no location in v1. Its setup is the
  [fallback](#the-fallback-pick-a-terminal) with no ask; it keeps its own
  memory from picks and looks, and its menu bar and widgets follow its own
  decision.
- **iPad** is the iPhone flow (it has location).
- **Timelines** wake at the legs' `at` instants.

Known disagreement, and why it's acceptable: the app can say `Leave here by
4:59` (an estimate from here) while the widget says `Leave by 4:59` or a
little earlier (the usual time, which is the longest of five days and
never below the typed or default time until five days exist, so it's
normally the same as the app's or earlier). The place word `here` explains
the difference.

### The web board (whenboat.app)

**The web version asks for location and does the same things**
([product.md §4](../product.md#4-principles)).

- **The board works the moment it loads**, for a visitor with a shared
  link as much as anyone. It opens on the shared or last trip, else the
  region's default pair. Nothing ever covers the answer, and no browser
  prompt appears without a tap (travel-time.md's web rule).
- **The ask (recommended: a card, once).** On a first visit with no shared
  link, one card sits under the route and above the answer: the headline
  `Where are you leaving from?`, the reason, a `Use my location` button and
  a quiet `Not now`. It is the apps' ask in the board's own layout. It's
  shown once per browser (`wb:asked`) and goes after either button. This is
  the reading that keeps the board usable at once.
- **With a shared link, or after the card:** no card. `Set where you're
  leaving from` sits above FROM until the rider sets it, and its sheet turns
  location on ([arrive-by.md](../design/arrive-by.md)); Settings keeps the
  switch. A page with no trip yet shows `Use my location` instead.
- **The alternative** (owner question 14): no card at all, only the quiet
  action. It is quieter, but it doesn't ask, which the web version should
  do.
- Denied, or dismissed: the card and the action go, and Settings keeps the
  switch. The board never asks again on its own.
- With a grant, the board runs the same engine: `nearestTerminal`,
  `nearHold`, `chooseTrip`, the pace and the buffer (TypeScript is the
  reference implementation).
- **Safari reports `prompt` on every visit** (travel-time.md, not checked on
  real devices). Then the board shows rule 4's trip and the line above FROM
  stays as the way in; the card isn't shown again, and nothing asks on
  its own.
- **Trip memory** is `localStorage` `wb:trips`; the pick is `wb:pick`; the
  record of having asked is `wb:asked`.
  Settings has the same `Trips WhenBoat remembers` and `Forget my trips`.
- **The URL never carries an auto-picked trip.** `history.replaceState`
  writes a pair only for a pick or a shared link, as today; a located trip
  leaves the address bar alone, so copying the URL never shares where the
  rider is.
- A shared link or `board?from&to` is a pick.
- whenboat.com never asks for location (unchanged).

### Other features

- **Reminders.** Never touched by a change of trip (keyed by sailing and
  origin). An alert the rider sets is a look that counts as a pick.
- **Siri, App Intents, Shortcuts, the Android tile and static shortcuts.**
  They read the decision. Android's `morning` and `evening` shortcuts are
  picks of the first trip (the seed) and its reverse, labelled `Your trip`
  and `Your way back`. With no seed they open the trip the app chooses.
- **Connections** ([connections.md](connections.md)). Display only and
  unchanged.
- **Advisories.** Banners only, unchanged; location never changes them.
- **Golden Gate Ferry** (a separate spec). The travel table has held its
  terminals (Larkspur, Sausalito, Tiburon, Angel Island,
  and its Ferry Building gates as `sf-ferry-building@goldengateferry`), so
  `nearestTerminal` can return them; before that those riders got rule 4
  and typed times.
- **Demo.** Demo mode never calls an OS location API and skips the ask. A
  debug-only injected fix labels the caption `DEMO LOCATION` (invariant 6).

### Privacy

- **In memory only, as today:** the fix, bands, the travel hold, the
  `atTerminal` result, `Nearest` and `NearHold`. Process death drops them;
  nothing restores them.
- **Stored on the device, never backed up or synced:** the
  [trip memory](#trip-memory), the pick (with the terminal the rider was at
  when they picked) and when setup was shown. One file.
- **Stored with settings (backed up as today):** the pace, the buffer,
  `Getting there` and whether the rider has chosen one, the
  switch (the rider's wish, never the OS grant) and typed times.
- **Stored for widgets and the watch, outside backups:** the
  [decision](#widgets-the-watch-and-the-mac). It is sent to the rider's own
  paired watch and nowhere else.
- **Stored by an explicit tap, as today:** an alert or a trip keeps its
  origin terminal and its minutes.
- **Never stored, logged or sent:** coordinates, accuracy, a distance, a
  speed, a fix's time, a band. The one exception is
  [`More exact times`](travel-time.md#more-exact-times), off until the rider
  turns it on: it sends points rounded to about 50 m and keeps them on the
  device with their answers. No log line, crash breadcrumb, URL, share
  link, `NSUserActivity`, Siri donation, Spotlight entry or telemetry field
  carries a located terminal either: the device file and the decision are
  the only two places one may be written, and the persistence source check
  allows exactly those two sinks.
- **What is derived from location and kept, in one list**, so the promise
  can be checked against it:

  | Kept | Where | Leaves the phone? |
  |---|---|---|
  | The trip location chose (`from`, `to`) | the device file; the decision | to the rider's own watch, in the decision |
  | The terminal the rider was nearest (`near`; the pick's `at`) | the device file | no |
  | The estimate's minutes and mode (`est`) | the device file | no |
  | The usual time worked out from those (`minutes`) | the decision | to the rider's own watch, in the decision |
  | With `More exact times` on: the points asked about, rounded to about 50 m, with the terminal, the travel times and when they came | `exact-times.json`, outside backups; `wb:ways` on the web board | the point, to the service to be timed, which keeps nothing; the answers, no |

  Each of the first four rows is shown to the rider in `Trips WhenBoat
  remembers` or on the widget itself. `Forget my trips` empties all five.
- **What this changes in the promise.** Today's "WhenBoat never sends or
  saves your location" becomes "your location stays on this phone, and
  WhenBoat keeps no coordinates". It does now save which terminals the
  rider travels between, roughly when, which terminal they were nearest and
  about how many minutes away; and it shows the next trip on their widgets
  and their own watch. That's the owner's decision to make; the copy has to
  say it plainly wherever the promise is made (owner question 4). "Never
  saves where you are" and "nothing leaves this phone" are not used.
- **Telemetry** (off in v1; if it returns): the route count counts the
  **unordered** pair and never whether location chose it.
- The trip memory, the pick and the decision add nothing to the App Store
  privacy label, the privacy manifests or Play Data safety: they stay on the
  rider's own devices. `More exact times` has its own row in
  [Play Data safety](../release/store-worksheet.md#google-play-data-safety).

### Permission strings

| Where | String |
|---|---|
| iOS `NSLocationWhenInUseUsageDescription`, WhenBoat (`apple/project.yml`) | "WhenBoat uses your location on this device to find your closest terminal, work out when you need to leave and, after you tap On my way, whether you'll make your boat. Your location stays on this device unless you turn on More exact times." |
| the same, Woodstock | "Woodstock uses your location on this device to tell which dock you're closer to and when you need to leave. Your location stays on this device unless you turn on More exact times." |
| Android's ask before the OS dialog | `trip_ask_reason` and `trip_ask_promise` (`res/values/strings.xml`, and the `woodstock` flavor's) |
| Android's Settings footer | `trip_privacy_footer`, then `trip_privacy_data` ("Travel times come from OpenStreetMap data.") |
| The switch, on every platform | `Use my location` (Android's `trip_ask_use`) |
| Android Play "precise location" declaration | to find the closest terminal and estimate the time to it |
| The web board's ask and Settings line | "Your location stays in this browser unless you turn on More exact times." (`ask.promise`, `settings.locationShort`) |

### Accessibility

Every new surface, for VoiceOver, TalkBack and a web screen reader alike.
Spoken strings in `code` are engine strings where the visible text is an
engine string, and owner copy otherwise. The study draws the ask and
Settings at the largest text size (frames 4a and 4b).

**Rules for all of them**

- **Text size.** Every label scales with Dynamic Type (to AX5), Android
  font scale (to 200%) and browser zoom (to 200% at a 320 px width, with no
  sideways scrolling). Nothing truncates and nothing is clipped: text
  wraps, rows grow, and each screen scrolls. At accessibility sizes a row
  with a value or a control on its right **stacks**: the label on its own
  lines, the value, stepper or switch under it.
- **Targets.** Every control is at least 44 × 44 pt (48 × 48 dp on
  Android), including the quiet text buttons, which look small: `Pick a
  terminal myself`, `I'll pick`, `Not now`, `Open
  Settings`, `Forget my trips`, `Done`, and the web board's `Use my
  location` action, and each of the mode row's four segments (44 pt, 48
  dp, 44 px). Two targets are never closer than 8 pt.
- **Names match the words.** A control's accessible name starts with its
  visible label, so Voice Control and Voice Access work by saying what's
  on screen.
- **Not by colour alone.** A selected pace or terminal has a check mark and
  the selected state, not only a weight or a colour. `ink2` text on the
  panel and on the background meets 4.5:1 in both designs (not checked:
  measure at build, with Increase Contrast and Bold Text on).
- **Reduce Motion** (and Android's "Remove animations", the web's
  `prefers-reduced-motion`). The ask's boat sits still on its wave. A trip
  that changes on its own swaps without a slide or a flip. `Finding your
  terminal…` shows the text and the system's own progress indicator, no
  moving boat.
- **When the trip changes on its own, say it once and never move focus.**
  This is the one new thing a screen-reader user can't see happen.

  | What happened | What is heard | Focus |
  |---|---|---|
  | The first frame drew rule 4's trip, then the first fix replaced it within the visit | one polite announcement, `tripAnnouncement`: `Now showing Alameda Seaplane Lagoon to San Francisco Ferry Building, near you.` | stays where it is |
  | `nearHold` confirmed a different terminal (about 20 s into a visit) | the same announcement, once | stays where it is |
  | The first fix agreed with what was already drawn | nothing; only the caption gains `Near you`, read when the route is next focused | stays |
  | The rider picked, flipped, or closed the picker | no announcement: the rider did it. Focus returns to the stop they tapped, which reads the new route | the tapped stop |
  | A clock rule turned the trip (the way back, noon) | nothing: it only applies the next time the screen is shown, and a new screen is read from the top | the top |

  At most one location announcement per visit; a second change in the same
  visit updates the screen silently. An announcement never interrupts
  speech (polite: `UIAccessibility` `.announcement` queued, Android
  `announceForAccessibility` or a polite live region, the web's
  `aria-live="polite"`), and it waits while a sheet is open, then is
  dropped if it's no longer true. `tripAnnouncement(previous, next)` is an
  engine string, pinned in `trip/cases.json`; it is null when FROM and TO
  are unchanged.

**Per surface**

| Surface | Element | Name, role and value | Notes |
|---|---|---|---|
| **The ask** | headline | `Where are you leaving from?`, a heading; focus starts here | The reason and the promise are read next, in order, as one paragraph each. |
| | `Continue` | button; hint `Asks for your location.` | The OS prompt takes focus; when it closes, focus goes to `Finding your terminal…`. |
| | what comes next | read before the button | |
| | the wave and the boat | hidden from assistive technology | Decoration. |
| | **largest text** | the headline, reason and promise scroll in one column; **`Continue` stays pinned at the bottom**; what comes next is the last thing in the column; the wave is dropped to make room | Frame 4a. Owner question 16. |
| **`Finding your terminal…`** | status | announced once when it appears; not repeated while it waits | When the main screen appears it is a new screen: focus goes to the route, which reads the caption, FROM and TO. After 15 s with no fix the fallback's line is read first. |
| **The fallback list** | title | `Where do you catch the boat?`, a heading | |
| | the line above the list (approximate, no fix, far away) | static text, read before the list | `Open Settings` is a button after it. |
| | each terminal | button, its name; `1 of 9` position from the platform's list semantics | One activation picks it and opens the main screen. |
| | the footer line | static text | |
| **The route** | FROM and TO stops | button; name `From Alameda Seaplane Lagoon Ferry Terminal`, led by the caption's spoken form (`Near you.`); hint `Changes where you're leaving from.` (TO: `Changes where you're going.`) | The caption is part of the stop, never a separate focus stop. |
| | the flip button | button, `Switch direction` | |
| | the hint `Not your trip? Tap to change.` | hidden: the stops' hints already say it | Never a focus stop. |
| | the mode row | one group named `Getting there`: Apple a segmented picker, Android a selectable group of radio buttons, the web a toolbar of pressed buttons; each segment named with the engine's label (`Walk`, `Bike`, `Drive`, `Custom time`), the current one selected; glyphs hidden | After the route (FROM, TO, swap), before the advisory and the panel; at accessibility sizes it follows the route below the panel. No announcement after a tap. |
| **The picker sheet** | title | `Leaving from` or `Going to`, a heading; focus starts on the selected row | The sheet traps focus. Escape, the back gesture or `Done` closes it without a pick; focus returns to the stop that opened it. |
| | `Closest to me` | button; value the located terminal's name, else `Not found yet`, else `Location is off`; selected when no pick is live | Activating it with location off or lapsed asks, as a tap does. |
| | `Near you`, `All terminals` | headings | So a rotor or heading navigation jumps between them. |
| | each terminal | button, its name; selected state on the current one | Names only: there are no minutes to read. |
| **`Your pace`, sets A and B** | the three options | a radio group named `Your pace`; each option's name is its label, its hint the line under it; one is selected | Arrow keys and swipes move between options as a group. |
| | the footer | static text; **re-announced, politely, when a choice changes it**: `From here now: 21 minutes, now 17 minutes.` | The arrow is read as `now`, never as "right arrow". With the floor: `at least 14 minutes`. |
| **`Your pace`, set C** | the slider | an adjustable (`UISlider` semantics, Android `SeekBar` with `stateDescription`, the web's `role="slider"` with `aria-valuetext`); name `Your pace`; five steps | **Value text is the step's name and its effect, never a number alone**: `I'm fast. From here now: 15 minutes.`, `A bit quicker. …`, `About right. …`, `A bit slower. …`, `I need a few more minutes. …`. Swipe up and down (or arrow keys) move one step; the value is read after each. |
| **`Arrive early`** | the stepper | an adjustable; name `Arrive early at the terminal`; value `5 minutes` (`None` at 0, `1 minute`); one step is one minute; it stops at 0 and 30 and says so | On Android the − and + are also buttons named `One minute less` and `One minute more`. The footer is read after the control. |
| **`Getting there`** | the row | button; name `Getting there`, value `Walk` | Opens a radio group of the four choices; `Custom time`'s hint is its line. |
| **`Time to the terminal`** | the row | button; name `Time to San Francisco Ferry Building`, value `10 minutes` | Opens a radio group: `5 minutes` … `60 minutes`; one is selected. |
| **`Use my location`** | the switch | a switch; value on or off; the status row under it (`Location is off for WhenBoat`) is part of its value | `Open Settings` is a separate button. |
| **`Trips WhenBoat remembers`** | each day | a heading (`Today`, `Friday, December 4`) | |
| | each entry | one element: `Alameda Seaplane Lagoon to San Francisco, around 6:45 AM, boat around 7:15 AM, nearest Alameda Seaplane Lagoon, 12 minute walk away, you picked this.` | The arrow is read as `to`. Not a button. |
| | `Forget my trips` | button, marked destructive; it asks once, `Forget every trip?` with `Forget` and `Cancel` | After it, the empty state `No trips remembered.` is announced. |
| **The web board's ask card** | the card | a region named `Use your location`; its heading, text, `Use my location` and `Not now` in that order | It never takes focus on load, and nothing is announced on load. After either button, focus goes to the route. |
| **Woodstock** | the switch | the existing two-option control; `Near you` is part of the selected half's name | The ask is the same screen with its own words. |

The platform tests are in fixture plan I.

### Checks by hand

On the simulator, the emulator and the web, with the recipes of
`whenboat-verify`:

- a fresh install answered each way: Allow While Using, Allow Once
  (then relaunch), Don't Allow, Precise off, Location Services off, no
  fix; then confirm no second prompt ever appears unasked;
- `xcrun simctl location … set` and `adb emu geo fix` at a home and a
  work terminal on the same day (the return), at a hub with no history,
  between Seaplane and Main Street (ambiguous), at both Woodstock
  docks, at a gate, on the water, and far away;
- a pick at home, then a fix at work (the pick ends; the return uses
  it); **a pick tapped in the first second, before any fix** (it stays
  when the fix lands), and a tap on Woodstock's switch inside the 20 s
  wait (it stays);
- **a restore:** back up, erase, restore (or `simctl` with a copied
  settings blob and no device file): the ask appears once;
- a first fix a 40-minute walk from the terminal: the walk estimate,
  never a drive; then `Drive` on the mode row (the drive at once);
- a look at 6:30 for a 9:00 boat with location off: the widget still
  shows the way out at 8:35 and turns at 9:00;
- each pace on the same fix; the floor; a buffer;
- process death (no located terminal comes back; the memory and the
  decision do);
- the device file and the decision file are absent from an iCloud and
  an Android backup, and from a backup of the watch; logs and
  containers hold no coordinates;
- **with VoiceOver and with TalkBack:** the ask, each answer, the
  fallback, the picker, every Settings control and the memory list,
  start to finish without sight of the screen; a located change 20 s
  into a visit is announced once and focus doesn't move;
- **at the largest text size** on each platform (AX5; font scale 2.0;
  the web at 200% and 320 px): every screen of this page, compared with
  frames 4a and 4b; Reduce Motion on; Voice Control by spoken label;
- widgets and the watch after a located visit, and two hours later;
- a TestFlight downgrade and re-upgrade.

## 8. Migration from today's commutes

A pure engine function, `tripFromCommutes(legacy) → { settings, seedEntries,
seed, dropped, notes }`, pinned by fixtures, so Apple, Android and the web
board migrate identically. Its input is one platform-neutral shape,
`LegacyCommuteSettings`: every commute with both legs (typed minutes, the
parking split, margin, mode, window times), the default id, the browse
settings, Woodstock's per-dock minutes and remembered direction, the
heads-up flag, the location switch and the feed's retired ids. Each platform calls it from
its settings migration (Apple schema 2 → 3, Android v6 → v7, the web's prefs
5 → 6). The older shapes stay in the code as this function's input only.

| Today | Becomes |
|---|---|
| the default commute (else the first) | `seed` = home → work, and two **seeded memory entries**: home → work at the middle of its morning window, work → home at the middle of its evening window. So the first trip, the way back and the widgets are right from the first launch, by the same rules as everyone else. |
| the web's `defaultCommuteId = null` | no seed; the board keeps showing the last trip |
| each leg's typed minutes (drive: parking included) | `terminals[id].typedMinutes`: that terminal's usual time until the rider has an estimate from there |
| a leg by bike, transit or another way | the same, and `terminals[id].ownTime = true`: no estimate for that terminal until the rider clears it (`Use WhenBoat's estimate` on its row). Unchanged by bike estimates (travel-time.md "Bike" B4): a bike commuter keeps their own minutes until they opt in (`migration` `bike-legs-keep-their-minutes`) |
| the legs' modes | `gettingThere`: `drive` when every walk or drive leg drove, else `walk` (a mix was `auto` until 1.1; WhenBoat never assumes a car, and the drive leg's terminal keeps its line through `drove`). With a mix, a terminal whose walk and drive legs all drove gets its own Drive (`terminals[id].gettingThere`, per terminal). `gettingThereAsked` is true whenever a walk or drive leg exists. |
| the margins (commute legs, browse, Woodstock) | `bufferMinutes` = the largest margin anywhere: every commute leg and the browse margin (every route that wasn't a commute used it), 0 included. **A rider who already has a margin keeps it; only new installs start at the default** (5, Woodstock 2; recommended; owner question 5). With no margin stored anywhere (a guard: every platform passes its browse margin), the default 5, in Woodstock too (the guard is variant-blind and unreachable; `no-margin-anywhere`). Pinned 2026-12-07 (Cross-platform parity). |
| `Estimate from my location` on | `useLocation` on, and setup counts as shown on this device (`askedAt` in the device file): no ask |
| `Estimate from my location` off | the ask is shown once, on the first launch after the update |
| other commutes | their legs write their terminals too: a terminal two legs leave from keeps the **longest** time (a tie keeps the seed commute's), with `drove` when any leg from it drove; the commutes themselves are dropped and listed |
| the browse pair and its minutes | with a seed commute and a pair that is neither of its directions: one seeded picked entry at 12:00 (it never becomes the first trip). With no commute: the seed alone, **no** entry, so the screen doesn't change until the first look. A browse time changed from 10 fills both ends when not set and is kept as `carriedMinutes` (none with Woodstock's dock times) |
| `Getting there when browsing` = Drive, no walk or drive leg, location on | `gettingThere` drive, asked (the rider had said they drive) |
| Woodstock's per-dock minutes and remembered direction | `terminals[id].typedMinutes`; the seed is the remembered direction |
| place labels (`home`, `work`, the web's free text) | dropped and listed ([Footnote](#footnote-engine-strings)) |
| per-terminal parking minutes | dropped; the table's value applies (owner question 6) |
| Apple walk samples, Android walk helpers | deleted and listed (the estimate replaces timing your walk) |
| commute `name`, `days`, window times | not kept; listed |
| `directionOverride` (Apple), `overrides` (Android), `wb:override` (web) | deleted; a pick is `pick` |
| the heads-up flag | deleted; a rider who had it on gets a one-time note |
| a terminal id the feed retired | followed to its replacement, here and whenever a stored terminal id is read (settings, memory, pick, decision) |

What a migrated rider sees change:

- **With location already on:** the app starts picking the terminal. Their
  typed times remain the usual time (`T`). Until five days of estimates
  exist, an estimate can only make the usual time longer, never shorter;
  with five, the longest of them replaces the typed time. So no leave time
  jumps later on the day of the update, or on any of the next four days
  ([Without an estimate](#without-an-estimate-your-usual-time)).
- **With location off:** one ask. If they say no, the screen is what it
  was, with their own minutes, and the direction now follows the seeded
  memory (noon and the last boat back, instead of their window times).
- **The buffer** is their old margin, so nothing moves later.
- **The footnote** changes form (`15 min to the terminal + 5 min early`
  for `Walk 15 min + 5 min margin`).
- **Riders with several commutes** keep their typed times; the second
  commute is one tap in the picker and is learned from then on.
- **The routine heads-up is retired**: it needs windows and days, which
  are gone. It was off by default, so every stored `true`
  was the rider's choice: they get a one-time note. Pending requests are
  removed at launch on Apple (`routine|` identifiers), and the alarm and
  the `heads_up` channel are removed on Android. One-off leave alerts are
  unchanged.

### The old copy is deleted

The first start of an app, on the phone, the Mac or the watch, or of the board's
page, deletes from the stored settings what an older version left there: the
saved commutes, which of them was the default, the old direction flips, timed
walks and the heads-up's switch. The rider doesn't have to change anything.

- **Moved first.** A rider coming straight from a version with commutes is moved
  before anything is deleted. The move reads the old copy once, into the times
  to each terminal, `Arrive early`, the way of getting there, the first trip and
  the remembered trips. Timed walks and the heads-up's switch only word its
  one-time note.
- **Stored before deleted.** What the move worked out is stored before the old
  copy goes, or in the same write. If anything can't be stored, what is still
  owed stays in the settings and the next start tries again. `Forget my trips`
  and Reset also delete remembered trips that are still owed.
- **The note's list** names the commutes that weren't kept. It stays only until
  the rider has closed the note.
- **It goes by what is stored,** never by a done-once flag or by the schema
  number alone. So an old copy that a backup, an older version or another device
  brings back goes at the next start.
- **Settings it can't read** lose nothing to this rule. What happens to them is
  each platform's own: Apple and the web keep them until something is saved, and
  Android replaces the file with the defaults. Settings from a newer version are
  left alone.

**Downgrades.** A version that already has trips reads the settings without
commutes and keeps the trip, the times and `Arrive early`. It may write empty old
fields back, which the next upgrade removes. A version from before trips finds no
commutes, and its first save drops the rider's times.

## 9. Engine API and fixture plan

### API (all three engines; TypeScript is the reference)

The older path's names sit beside these until
[the cleanup step](#the-cleanup-step), each pinned by its fixtures.

| Function | TypeScript (`web/src/lib/engine`) | Swift (`WhenBoatKit`) | Kotlin (`android/core` `engine`) |
|---|---|---|---|
| at a terminal | `atTerminal({ table, fix, grant, now })` in `near.ts` | `Travel.atTerminal(table:fix:grant:now:)` | `atTerminal(table, fix, grant, now)` |
| which of two | `nearerEnd({ table, a, b, fix, grant, now })` | `Travel.nearerEnd(table:a:b:fix:grant:now:)` | `nearerEnd(…)` |
| closest | `nearestTerminal({ table, fix, grant, now }): Nearest` | `Travel.nearestTerminal(table:fix:grant:now:)` | `nearestTerminal(…)` |
| hysteresis | `nearHold(held, call): NearHold \| null` | `NearHold.next(_:_:)` | `nearHold(held, call)` |
| the picker's `Near you` | `nearYou({ table, fix, grant, now, held, listed }): string[]` | `Travel.nearYou(table:fix:grant:now:held:listed:)` | `nearYou(table, fix, grant, now, held, listed)` |
| band floor | `travelBand` gains `floorMinutes`, `precise`, `agrees` | the same | the same |
| pace | `pacedMinutes(band, pace): number`; `PACES` (step id → percent) | `Pace.pacedMinutes(_:pace:)` | `pacedMinutes(band, pace)` |
| mode | `chooseMode(setting, walkBand, driveBand, bikeBand)` → `{ mode }` | `Pace.chooseMode(…)` | `chooseMode(…)` |
| usual time | `usualMinutes(terminal, settings, memory, pace, now, timeZone)` → `{ minutes, source, mode, pastDate }` | `Pace.usualMinutes(…)` | `usualMinutes(…)` |
| a look's estimate | `lookEstimate({ atFrom, mode, band })` | `Pace.lookEstimate(atFrom:mode:band:)` | `lookEstimate(atFrom, mode, band)` |
| at the gate | `atFrom({ mode, band, atTerminal, from })` | `Pace.atFrom(mode:band:atTerminal:from:)` | `atFrom(mode, band, atTerminal, from)` |
| basis candidate | `holdCandidate(band, T, pace)`; `HoldKey` gains `pace`, `Held` gains `source` | `PaceHold.candidate(band:usual:pace:)` | `holdCandidate(…)` |
| the trip | `chooseTrip(input): TripChoice` in `trip.ts` | `TripChooser.choose(_:)` in `TripChooser.swift` | `chooseTrip(input)` in `Trip.kt` |
| a pick | `pickTrip(input, choice)`; `settlePick(pick, located, now)` | `TripChooser.pick(_:choice:)`; `TripChooser.settle(_:located:now:)` | `pickTrip(input, choice)`; `settlePick(…)` |
| a change, spoken | `tripAnnouncement(previous, next, catalog)` | `TripChooser.announcement(previous:next:catalog:)` | `tripAnnouncement(previous, next, catalog)` |
| memory | `recordLook(memory, look, now, timeZone)`, `forgetTrips()` | `TripMemory.record(_:look:now:timeZone:)` | `recordLook(…)` |
| one end picked | `pickStop(catalog, boards, shown, stop, terminal, now, timeZone): TripPair \| null`, `stop` is `"from"` or `"to"` | `TripChooser.pickStop(catalog:boards:shown:stop:terminal:now:timeZone:)` | `pickStop(catalog, boards, shown, stop, terminal, now, timeZone)` |
| default destination | `defaultDestination(catalog, boards, terminal, now)` | `TripChooser.defaultDestination(…)` | `defaultDestination(…)` |
| last departure | `lastDeparture(board, serviceDate)` | `TripChooser.lastDeparture(…)` | `lastDeparture(…)` |
| decision | — (the board has no widgets) | `TripChooser.decision(_:)` in `TripDevice.swift` | `tripDecision(input)` in `TripDecision.kt` |
| migration | `tripFromCommutes(legacy)` | `TripSetup.migrate(_:)` | `tripFromCommutes(legacy)` |
| arrival (**built**) | `arrivalLabel(…)`, `RowStatus.arrival`, `arrivalSpoken` | `Labels.arrival(…)` | `arrivalLabel(…)` |
| departed row (**built**) | `departedRow(board, now, clock)`, the answer's `departed` | `Engine.departedRow(…)` | `departedRow(…)` |
| break | `breakAfter(board, sailing)`; the answer's `text.next` | `Engine.breakAfter(_:_:)` | `breakAfter(board, sailing)` |
| at the terminal | the answer's state `atTerminal`; `here` gains `atTerminal` | the same | the same |
| On my way on the answer panel | — | primary sailing on iPhone and iPad | primary sailing |
| on the way | live-activity.md's `liveContent`, with the `You have` forms and `spare` | `LiveContent.make` | `liveContent` |
| journey line (**built**) | `distanceUnits`, `hereDistance`, `legLabel`, `youLocation`, `youLine` in `journey.ts`; `journeyCrowMm` in `near.ts` | `Journey.distanceUnits(region:)`, `.hereDistance(crowMm:units:)`, `.legLabel(basis:ownWay:hereBand:accessTo:)`, `.youLocation(grant:fix:mode:now:)`, `.crowMm(table:terminal:fix:)`, `.youLine(…)` | `distanceUnits`, `hereDistance`, `legLabel`, `youLocation`, `youLine(YouLineInput)` in `Journey.kt`; `crowMm` in `Near.kt` |

**Built as pure functions (2026-12-07)**, in `near.ts`, `pace.ts` and
`trip.ts` and their Swift and Kotlin twins: every row above from "at a
terminal" to "last departure", except the band-floor row. **Built since
(checked 2026-12-08):** the band's `floorMinutes`, `precise` and `agrees`
(`travelBand` in `travel.ts` and `Travel.kt`; Swift's `Pace.bandFloor`
beside the band), `tripFromCommutes` (`commute.ts`), the answer at
the gate (`atTerminal` on the answer, not a separate state), the `You
have` forms (`liveContent`), and the decision on Apple and Android
(`TripDecision`; the web board writes none, so there is no TypeScript
`tripDecision`). **Not built:** `breakAfter` (the break line) and
`onMyWayTarget`.

### Fixtures (`service/fixtures/build.mjs` first, by hand)

> **This is the plan; the built ids differ (checked 2026-12-07).** Several
> ids below were never created under these names, for example
> `here-pace-quick`, `here-drive-auto`,
> `here-long-walk-never-assumes-a-car`, `here-long-walk-answered-drive` and
> `here-at-other-terminal-no-cannot`. The built cases are in
> `service/fixtures/commute-pace.mjs` (`mode`, `usual`, `footnote`; for
> example `mode-other`, `usual-mode-other`), `commute-near.mjs`,
> `commute-trip.mjs`, and the `here-*` files in
> `service/fixtures/scenarios/`. Search there by rule, not by the ids on
> this page.

Expectations are written from the rules above, never from an engine or the
research scripts. TypeScript, Swift and Kotlin pass every file. PT
throughout; `MON` = 2026-12-07. **Additive:** new keys and files sit beside
the old; existing cases keep their expected values.

#### A. `travel/cases.json`: `tables.direction`, `atTerminal`, `nearerEnd`, `nearestTerminal`, `nearHold`

A new synthetic table, so `tables.synthetic` and its cases stay
byte-identical:

- `n-dock` and `s-dock`, a close pair across an estuary. Both walk layers
  are 6 × 6 cells of 2250 × 2850 µ° from (37780000, −122300000): rows 0–1
  the south shore, rows 2–3 water (255), rows 4–5 the north shore.
  - `n-dock`: its gate at (37789500, −122293000) in cell (4,2), lo 0 hi 4
    there, rising along the north shore; the south shore lo 54–66, hi
    64–76 (the walk round through a tube).
  - `s-dock`: the mirror, its gate at (37784000, −122291000) in cell
    (1,3), whose own cell is **254** (a dock reached only by private ways,
    as at Bohol Circle).
  - (5,5) is 254 in both (fenced). (4,5) is the tube's mouth: lo 6, hi 12
    in both, so a disc there ties.
  - Drive layers: 4 × 4 cells of 4500 × 5700 µ° from (37777750,
    −122305700). Each end's own side is 0–3 lo, 3–7 hi, and the far side
    7–11 lo, 15–22 hi. Cell (2,0), west of the walk grids, is open water
    (255) in both.
- `x-far`, a cross-bay end about 25 km south: its gate at (37559000,
  −122291000), one walk cell of 4500 × 5700 µ° from (37557000, −122293000)
  (lo 0, hi 4), and a 3 × 2 drive grid of 200000 × 260000 µ° from
  (37359000, −122551000): rows 0–1 `[[30, 30], [30, 0]]` lo and `[[60,
  60], [60, 5]]` hi; row 2, over the docks, 255 west of −122291000 and
  **254** east of it (only across a listed bridge).
- `p-port` and `p-across`, the fenced-port trap: walk layers 4 × 10 cells of
  2250 × 2850 µ° from (37800000, −122300000), all 255 except each gate's
  cell (lo 0, hi 4) and cell (2,8), which is **254 in both**. `p-port`'s
  gate is at (37805000, −122299000), cell (2,0), on the north shore;
  `p-across`'s at (37801000, −122276500), cell (0,8), directly across the
  water from (2,8). Drive layers: one cell of 20000 × 40000 µ° from
  (37795000, −122305000), lo 2 hi 6, in both.

`atTerminal` cases (accuracy 30 m): at the n gate → `n-dock`; (37790948,
−122293000), 160 m north (m = 100) → `n-dock`; (37790949, …), 161 m → null;
the n gate at 31 m → null; at the `p-across` gate → `p-across`; stale or
moving → null.

`nearerEnd` cases (accuracy 15 m, speed null, grant precise, `observedAt` =
now unless stated; checked against a scratch implementation, see
[Sources](#sources)):

| id | pair · fix | expect |
|---|---|---|
| `at-north-gate` | n,s · (37789500, −122293000) | `n-dock` via at, close; at 31, 65 and 150 m via walk |
| `south-inland` | n,s · (37781000, −122296000) | `s-dock` via walk |
| `north-inland` | n,s · (37792000, −122299000) | `n-dock` via walk |
| `own-cell-254-at` | n,s · the s gate (37784000, −122291000) | `s-dock` via at |
| `own-cell-254-falls-to-drive` | the s gate at 40 m | `s-dock` via drive (n 10–20 vs s 0–3) |
| `fenced-both-falls-to-drive` | n,s · (37792000, −122285000) | `n-dock` via drive |
| `on-the-estuary` | n,s · (37786750, −122292000) | none `lineClose` |
| `water-gate` | n,s · (37788000, −122302000) | none `onWater` |
| `walk-tie-stops` | n,s · (37790125, −122284325) | none `walkTie` |
| `inland-600m` | n,s · (37783000, −122297800), about 600 m from the s gate, at 30, 65 and 150 m | `s-dock` via walk, walk, drive |
| `moving-boundary` | the n gate at 3.0 m/s; 3.01 m/s | `n-dock`; none `moving` |
| `stale-boundary` | age 120 s; 120.001 s | `n-dock`; none `stale` |
| `future-boundary` | 5 s ahead; 5.001 s | `n-dock` (observedAt = now); none `future` |
| `rough-boundary` | the n gate at 750 m; 750.5 m | none `lineClose`; none `rough` |
| `grant-approximate`, `grant-denied` | the n gate, grant approximate; denied | none `approximate`; none `denied` |
| `cross-bay-near` | n,x · the n gate at 40 m | `n-dock` via line, not close (at 15 m: via at) |
| `cross-bay-far-end` | n,x · the x gate at 40 m | `x-far` via line |
| `cross-bay-ratio` | n,x · (37604000, −122291000), 5 km north of x; (37640000, …), 9 km | `x-far` via line; none `lineClose` |
| `line-cap` | n,x · accuracy 0.5 m at (37379120, −122291000), crow exactly 20,000 m; (37379119, …), 20,001 m | `x-far` via line; none `far` (only x's drive grid holds the fix, and it fails the cap) |
| `winner-outside-its-box` | n,x · (37717500, −122291000) | none `lineClose` |
| `one-sided-bridge` | n,x · (37793000, −122289000) at 15 and 150 m; 150.5 m; 750 m | `n-dock` via bridge; via line (the bridge step needs ≤ 150 m); via line |
| `fenced-port-trap` | p-port,p-across · (37805000, −122276500), in cell (2,8) | none `lineClose` (the line favours `p-across` 1,946 m vs 475 m, but the fix is close and `p-port` has no walk value) |
| `at-other-terminal-undecided` | n,s · the `p-port` gate | none `atOther` |
| `far-city` | n,s · (40712800, −74006000) | none `outOfArea`, with no overflow |
| `demo-flags` | the n gate with `injected: true` | `demo { table: true, location: true }` |
| `no-table` | a terminal not in the table; `apiVersion` 2 | none `noTable` |

`nearestTerminal` cases, on the same table (all five terminals compete;
coordinates are written with the table in `build.mjs` and checked against a
scratch implementation before they're pinned, as the `nearerEnd` cases
were):

| id | fix | expect |
|---|---|---|
| `nearest-at-gate` | the n gate, 15 m | `n-dock`, candidates [`n-dock`], via at |
| `nearest-inland` | `north-inland`'s fix | `n-dock` (it beats all four others) |
| `nearest-cross-bay` | the x gate, 40 m | `x-far`, via line, not close |
| `nearest-ambiguous-pair` | the tube's mouth (`walk-tie-stops`' fix) | null `ambiguous`, candidates [`n-dock`, `s-dock`] in walk-hiMax order, close |
| `nearest-ambiguous-keeps-three` | a fix no terminal wins, four unbeaten | candidates capped at 3, the quickest first |
| `nearest-third-terminal-spoils` | a fix where n beats s but `p-port` ties n | null `ambiguous`, candidates [`n-dock`, `p-port`] |
| `nearest-on-water`, `nearest-moving`, `nearest-stale`, `nearest-rough` | as the `nearerEnd` gates | null with that `off`, candidates empty |
| `nearest-approximate`, `nearest-denied` | the n gate, by grant | null `approximate`; null `denied` |
| `nearest-far` | 20,001 m from the only terminal whose drive grid holds the fix | null `far` |
| `nearest-out-of-area` | `far-city`'s fix | null `outOfArea`, with no overflow |
| `nearest-demo` | the n gate, `injected: true` | `n-dock`, `demo { table: true, location: true }` |
| `nearest-no-table` | `apiVersion` 2 | null `noTable` |

`nearHold` sequences (n and s are close; x is far from both):

1. `far-first-fix-applies`: none + fix x @16:40:00 → x, confirmed.
2. `close-first-fix-waits`: none + fix n (precise, close) @16:40:00 →
   terminal null, challenger n; + n @16:40:19.999 → unchanged; + n
   @16:40:20.000 → n, confirmed.
3. `close-imprecise-ignored`: none + fix n at 45 m, close → none.
4. `ambiguous-keeps-a-candidate`: n + `ambiguous` [n, s] → n, candidates
   [n, s], challenger null.
5. `ambiguous-drops-a-stranger`: x + `ambiguous` [n, s] → none, candidates
   [n, s].
6. `no-position-keeps-challenger`: n, challenger s; + `stale` → unchanged;
   + s 20 s after the challenger → s.
7. `one-opposite-waits`: n + s @16:41:15 → n, challenger s @16:41:15.
   `second-opposite-switches`: + s @16:42:30 → s, lastAt 16:42:30.
   `spacing-boundary`: challenger s @16:41:15; s @16:41:34.999 →
   unchanged; s @16:41:35.000 → s. `same-fix-twice-counts-once`: s
   @16:41:15 twice → challenger only.
8. `on-water-resets-challenger`: n; s; `onWater`; s → n, challenger s.
9. `show-keeps-then-drops`: lastAt 16:40; show @16:55:00.000 → kept,
   confirmed false; @16:55:00.001 → none.
10. `new-visit-far-replaces`: held n; show; fix x → x at once.
11. `new-visit-close-waits`: held n; show; fix s → null, challenger s; s
    20 s later → s.
12. `carried-confirmed-by-fix`: held n; show; fix n → confirmed true.
    `confirming-fix-renews`: n @16:40, n @16:50; show @17:05:00.000 → kept.
    `demo-real-confirm-clears`: fix n injected → held demo location true;
    fix n real @16:41:15 → demo location false. `idempotent`: any call
    twice → the same hold.

#### B. `travel/cases.json`: the floor, the pace, the usual time and the hold

`lookup`: every band gains `floorMinutes`, `precise` and `agrees`
(expectation additions; every existing value unchanged). New:
`walk-floor-keeps-pads` (lo 2, hi 7 → floor 5) and
`drive-floor-includes-parking` (the existing `drive-rider-parking`, parking
5: floor = min(18, reach 4 + 5 + 3 + 1) = 13).

`pace` (`pacedMinutes`; percentages 80, 100, 125, and 70, 85, 115, 135 for
the five-stop set, whichever the owner picks):

| id | band (floor) | pace → minutes |
|---|---|---|
| `pace-office` | 11–21 (14) | 80 → 17 · 100 → 21 · 125 → 27 · 70 → 15 · 85 → 18 · 115 → 25 · 135 → 29 |
| `pace-ten-not-fifteen` | 7–15 (10) | 80 → 12 · 70 → 11 · 125 → 19 |
| `pace-floor-wins` | 11–15 (14) | 80 → 14 · 70 → 14 · 100 → 15 |
| `pace-near-the-gate` | 2–7 (5) | 80 → 6 · 70 → 5 · 125 → 9 |
| `pace-drive-keeps-parking` | 5–21, reach 4, parking 6 (13) | 80 → 17 · 70 → 15 |
| `pace-rounds-up` | 0–1 (1); 6–10 (8) | 80 → 1; 80 → 8 · 125 → 13 |
| `pace-unknown-step` | any, a step id this build doesn't know | 100% |

`mode` (`chooseMode`, with `askMode`; `gettingThereAsked` false unless
stated). **As planned; since 1.1 the built group pins the mode only**:
`askMode`, `gettingThereAsked` as an input and the `auto` rows are gone,
and every walk row is the walk however long (`pace/cases.json` `mode`):

| id | setting · bands | expect (mode · askMode) |
|---|---|---|
| `mode-default-short-walk` | walk · walk hi 25, drive usable | walk · false |
| `mode-default-long-walk-never-drives` | walk · walk hi 26, drive 9–18 | **walk** · true |
| `mode-default-long-walk-asked` | the same, `gettingThereAsked` true | walk · false |
| `mode-default-long-walk-no-drive` | walk · walk hi 62, no drive band | walk · false (there's nothing to offer) |
| `mode-default-beyond-walk-table` | walk · no walk band, drive 9–18 | none · true |
| `mode-stored-auto-is-walk` (since 1.1; the `mode-auto-*` rows went with `Walk or drive`, and `askMode` with them) | auto · walk hi 40, drive usable | walk |
| `mode-drive` | drive · both usable; no drive band | drive; none |
| `mode-other` | other · both usable | none · false |

`usual` (`usualMinutes`):

| id | input | expect |
|---|---|---|
| `usual-default` | nothing typed, no memory | 10 |
| `usual-typed` | typed 15, location off, memory with estimates on 5 dates | 15 |
| `usual-located-typed-no-estimate` | typed 25 from migration, location on, no estimate from there yet | 25 (never 10) |
| `usual-one-low-date-keeps-typed` | typed 15 from migration, location on, one date (`hi` 6: a glance halfway there) | **15** |
| `usual-one-low-date-keeps-default` | nothing typed, one date (`hi` 6) | **10** |
| `usual-one-high-date-raises` | typed 15, one date (`hi` 21) | 21 (an estimate may only add time) |
| `usual-four-dates-still-max` | typed 25, four dates, largest `hi` 21 | 25 |
| `usual-five-dates-replace` | typed 25, five dates, largest `hi` 21 with floor 14 | middle pace 21; `quick` 17 |
| `usual-longest-of-five` | nothing typed; walk `hi` on six dates, newest first: 20, 19, 6, 18, 21, 30 | middle pace 21 (the sixth date is out); `quick` 17 with that entry's floor 14 |
| `usual-own-time` | `ownTime: true`, typed 12, estimates on 5 dates | 12, at every pace |
| `usual-mode-other` | `gettingThere` other, typed 20, estimates on 5 dates | 20 |
| `usual-location-off-nothing-typed` | location off, nothing typed, five dates, largest `hi` 21 | 21 |
| `usual-wrong-mode-ignored` | setting walk; five dates, all with a drive `est` | 10 (no date counts) |
| `usual-other-terminal` | estimates only from another terminal | 10 |
| `usual-first-run-today-only` | nothing typed; one look today, 16:59, `hi` 49 floor 35 | 49, learned, `pastDate` false (footnote `49 min to the terminal`) |
| `usual-mixed-today-longer` · `usual-mixed-past-longer` | today 49 and Dec 4 21 · today 12 and Dec 4 21 | 49, `pastDate` false · 21, `pastDate` true |
| `usual-mixed-tie-larger-floor-today(-quick)` | today 21 floor 18, Dec 4 21 floor 14 | middle pace 21, `pastDate` true; `quick` 18 (today's floor), `pastDate` false |
| `usual-stored-auto-is-walk` (replaced the `auto` mixed-mode cases in 1.1) | `auto`; three walk dates and two drive dates | 21 walk (the drives don't count) |
| `usual-yesterday-after-midnight` · `usual-today-in-the-terminal-zone` | Dec 7's 49 at 12:05 AM Dec 8 · at 07:55 UTC Dec 8 (11:55 PM Dec 7 at the terminal) | `pastDate` true · false |

`hold`: every existing sequence keeps its values; its inputs gain `pace:
"usual"` in the key and `source` in the held value. New sequences (bands
`lo–hi`, floor, firm unless stated):

| id | T · pace · steps | held after each step |
|---|---|---|
| `office-quick` | 21 · quick · 11–21 floor 14 | 17 band |
| `office-usual` | 21 · usual · 11–21 floor 14 | 21 band (a firm tie is the band) |
| `office-unhurried` | 21 · unhurried · 11–21 floor 14 | 27 band |
| `stated-ten-not-fifteen` | 15 · quick · 7–15 floor 10 | 12 band |
| `floor-keeps-pads` | 15 · quick · 11–15 floor 14 | 14 band |
| `not-firm-never-more-time` | 15 · quick · 7–15 floor 10, precise, no agreeing previous | 15 T |
| `agrees-alone-never-more-time` | 15 · quick · 7–15 floor 10, at 45 m, agreeing | 15 T |
| `unfirm-farther` | 15 · usual · 22–38 floor 25, not firm | 38 band |
| `unfirm-tie-is-T` | 15 · usual · 8–15 floor 11, not firm | 15 T |
| `first-visit-default-T` | 10 · usual · 16:48 11–21 not firm; 16:48:20 the same band, firm | 21 band; 21 band |
| `unfirm-then-firm-same-visit` | 15 · quick · 16:48 7–15 floor 10 at 45 m; 16:49:15 the same band, firm; 16:50:30 6–14 floor 9 at 45 m | 15 T; 12 band; 12 band (compared on its own 12) |
| `jump-first-fix-no-more-time` | 20 · quick · 16:48 5–21 floor 8, 20 m, no previous; 16:48:20 9–27 floor 12, agreeing | 20 T; 22 band |
| `rises-only` | 15 · usual · held 21 band (11–21); 8–15 floor 11, overlapping | 21 band |
| `moved-closer-drops-the-hold` | 21 · usual · 16:45 11–21 floor 14; 16:56 4–8 floor 7 (8 < 11) | 21 band; 8 band |
| `changed-pace-drops` | the key's pace changes | a new hold |

#### C. `trip/cases.json` (new)

The fixture world: terminals `alameda-seaplane` (S), `sf-ferry-building`
(F), `main-street-alameda` (M), `vallejo` (V). From S the only destination
is F; from F the most sailings on `MON` go to V, then S, then M. Board F →
S is B0 (last departure Mon 20:10). Memory times are already rounded.

`chooseTrip`:

| id | now · input | expect (from → to · source · caption · nextChange) |
|---|---|---|
| `first-run-located` | Mon 08:00, located S confirmed, memory empty | S → F · near · `NEAR YOU` |
| `first-run-located-hub` | Mon 17:00, located F confirmed, memory empty | F → V · near · `NEAR YOU` (the default destination) |
| `located-habit` | located F; memory near F: F → S on 3 dates | F → S · near |
| `located-pick-outweighs-looks` | located S; memory near S: S → F twice (2), M → F picked once (3) | M → F · near |
| `located-habit-tie-most-recent` | near F: F → S and F → M, one each, F → M later | F → M |
| `located-guess-scores-nothing` | near F: F → V `guessed` on 4 dates; F → S looked at once, not guessed | F → S · near |
| `located-only-guesses-is-default` | near F: F → V `guessed` on 4 dates, nothing else | F → V · near (the default, not a habit: the score is 0) |
| `located-one-pick-against-long-habit` | near S: S → F looked at on 20 dates; M → F picked on one | S → F · near |
| `located-two-picks-are-a-new-habit` | the same, M → F picked on Dec 3 and Dec 4 | M → F · near |
| `located-two-picks-too-far-apart` | the same, the two picks 15 dates apart | S → F · near |
| `located-pick-back` | near S: Thu M → F picked, Fri S → F picked, Mon S → F looked at (the study's frame 1f) | S → F · near (4 against 3) |
| `located-return-beats-habit` | Mon 17:00, located F; today S → F 07:30; near F habit F → V on 5 dates | F → S · near |
| `located-return-most-recent` | today S → F 07:30 and V → F 12:00; located F | F → V |
| `located-carried` | located F, not confirmed | F → S · near · caption null |
| `located-demo` | located S, demo location | `DEMO LOCATION` |
| `ambiguous-habit` | located null, candidates [S, M]; memory near M: M → F twice | M → F · near · `NEAR YOU` |
| `ambiguous-no-history` | candidates [S, M], memory empty | S → F · near |
| `pick-beats-located` | Mon 17:00, located F; pick F → M set 16:58, at [F] | F → M · pick · no caption |
| `pick-ends-at-another-terminal` | pick M → F set 07:40 at [S] (and its entry); 08:30 located F confirmed | F → M · near (the return of the picked trip) |
| `pick-before-first-fix-stays` | pick M → F set 07:40:05 at [] (no fix yet); 07:40:20 located S confirmed | M → F · pick · no caption; the pick's `at` is now [S] |
| `pick-before-fix-then-elsewhere` | the same, then 08:30 located F confirmed | F → M · near (it ended at a different terminal from S) |
| `pick-while-ambiguous-stays` | pick M → F set 07:40 at [S, M] (candidates); 07:41 located S confirmed | M → F · pick; `at` is now [S] |
| `pick-ambiguous-other-candidate` | the same pick at [S, M]; 07:50 located M confirmed | M → F · pick; `at` is now [M] |
| `pick-ambiguous-then-elsewhere` | the same pick at [S, M]; 08:30 located F confirmed | F → M · near |
| `pick-grace-boundary` | pick M → F set 07:40:00.000 at [S]; located V confirmed at 07:54:59.999; at 07:55:00.000 | M → F · pick (location never ends a pick for 15 minutes); V → F · near (V's default) |
| `pick-never-located-filled-later` | pick M → F set 07:40 at [], no fix that visit; 08:30 located F confirmed | M → F · pick; `at` is now [F] (the documented cost) |
| `pick-keeps-at-its-own-from` | the same pick; located M confirmed | M → F · pick |
| `pick-unconfirmed-terminal-keeps` | the same pick; located F, not confirmed | M → F · pick |
| `pick-expiry-boundary` | located null; pick M → F lastShownAt 07:40; 09:39:59.999; 09:40:00.000 | pick; F → M · return · `YOUR WAY BACK` |
| `trip-pins` | trip F → S; located S; pick S → F | F → S · trip · `ON YOUR WAY` |
| `recent` | located null; today S → F lastAt 07:30; Mon 08:10 | S → F · recent · caption null · 09:30 |
| `return-boundary` | the same; 09:29:59.999; 09:30:00.000 | recent; F → S · return · `YOUR WAY BACK` · 20:10 |
| `return-waits-for-the-boat` | located null; today S → F lastAt 06:30, `boatAt` 09:00; 08:30; 08:59:59.999; 09:00:00.000 | S → F · recent · nextChange 09:00 (still at home, two hours after the look); recent; F → S · return |
| `return-boat-already-gone` | today S → F lastAt 07:30, `boatAt` 07:45; 09:29:59.999; 09:30:00.000 | recent; return (the two hours are the later of the two) |
| `return-no-boat-today` | today S → F lastAt 21:30, `boatAt` null (the boat shown was tomorrow's) | `keepUntil` 23:30 |
| `return-ends-after-last-boat` | the same; 20:09:59.999; 20:10:00.000 | return; S → F · timeOfDay · Tue 12:00 |
| `return-early-last-boat` | a holiday F → S ending 15:00; 15:00:00.001; 20:00:00.000 | return (until the 8 PM floor); S → F |
| `both-directions-today` | today S → F 07:30 and F → S 16:45; 19:00 | F → S · timeOfDay · 20:10 |
| `on-the-boat-no-fix` | today F → S lastAt 17:15; 17:30, located null (`moving`) | F → S · recent |
| `time-of-day-morning` | Tue 08:00, no entry today, memory mornings S → F | S → F · timeOfDay · Tue 12:00 |
| `noon-inclusive` | Tue 11:59:59.999; 12:00:00.000 | S → F; F → S |
| `first-from-evening-only` | memory holds only F → S at 17:00 (set up in the evening); Tue 08:00 | S → F · timeOfDay |
| `seed-only` | memory empty, seed S → F; Mon 08:00; 13:00 | S → F · timeOfDay at both (a seed alone never turns) |
| `last-back-exclusive` | Mon, memory mornings S → F, no entry today; 20:09:59.999; 20:10:00.000 | F → S (nextChange 20:10); S → F (nextChange Tue 12:00) |
| `early-last-boat-keeps-evening` | a holiday, last F → S 15:00, no entry today; 15:00:00.001; 19:59:59.999; 20:00:00.000 | F → S (nextChange 20:00); F → S; S → F |
| `no-service-back` | Sat Dec 12 15:00, F → S `none` today | S → F · timeOfDay · Sun 12:00 |
| `not-covered` | Mon 15:00, F → S `unknown` today; Tue 00:00, yesterday `unknown` | F → S · Tue 00:00; S → F |
| `after-midnight-carries` | Fri's last F → S departs Sat 00:05 (a through trip); Fri 23:59:59.999; Sat 00:00:00.000; Sat 00:05:00.000 | F → S · Sat 00:05; F → S · Sat 00:05; S → F · Sat 12:00 |
| `operator-time-zone` | `2026-12-07T15:00:00-05:00` (noon Pacific) | F → S |
| `dst-spring-forward` | Sat 2027-03-13 21:00 PST, after the last boat back | S → F · nextChange Sun 2027-03-14 12:00 PDT (19:00Z) |
| `dst-fall-back` | Sat 2026-10-31 21:00 PDT | S → F · nextChange Sun 2026-11-01 12:00 PST (20:00Z) |
| `far-uses-memory` | located null (`far`), today's entries as `recent` | as `recent` |
| `woodstock-located` | catalog of the two docks; located jls confirmed | jls → bohol · near · `NEAR YOU` |
| `woodstock-return` | today bohol → jls 13:00; 15:00, located null | jls → bohol · return |
| `woodstock-tap` | pick bohol → jls set 17:00 at [jls]; located jls confirmed | bohol → jls · pick |
| `woodstock-tap-before-second-fix` | 17:00:00 show, the first jls fix waits in `nearHold` (terminal null, no candidates); pick bohol → jls set 17:00:08 at []; 17:00:20 located jls confirmed | bohol → jls · pick · no caption; `at` is now [jls] |
| `woodstock-tap-then-other-dock` | the same; 17:30 located bohol confirmed | bohol → jls · pick (bohol is the pick's own FROM) |
| `woodstock-first-launch` | nothing | bohol → jls · timeOfDay (the seed) |
| `turn-seed-towards-here` | Mon 17:30, nothing located, seed F → S; fix 65 m indoors at the West End library in Alameda, F 10.6 km, S 2.3 km | S → F · near · none (rule 5) |
| `turn-time-of-day-towards-here` | Mon 17:30, S → F mornings; the same fix | S → F · near · none · 20:10 |
| `woodstock-turn-fresh-launch-afternoon` | Tue 17:00, bohol → jls mornings, nothing located; fix 65 m at the West End library, bohol 2,151 m, jls 2,380 m | bohol → jls · near · none · 20:00 |
| `no-turn-on-the-boat` | Mon 17:30 on the 17:20 F → S (recent); fix 10 m off land, F 7 km, S 4 km | F → S · recent · 19:15 (unchanged) |
| `no-turn-driving` | `turn-time-of-day-towards-here` at 13 m/s | F → S · timeOfDay · 20:10 (unchanged) |
| `woodstock-located-dock-outranks-the-line` | located jls; fix: bohol 300 m, jls 1 km across the water | jls → bohol · near · `NEAR YOU` · guessed |

`tripAnnouncement`: S → F then F → S near F → `Now showing San Francisco
Ferry Building to Alameda Seaplane Lagoon, near you.`; the same pair →
null; no previous trip (the first draw) → null; a change with no located
terminal → `Now showing … to ….` without `near you`; Woodstock's two docks
by their dock names. Spoken only: there is no visible form.

`settlePick`: unknown `at` and a confirmed terminal → [it]; unknown `at`
and an unconfirmed terminal → unchanged; several and a confirmed member →
[it]; several and a confirmed stranger → unchanged; one already → unchanged;
`located` null → unchanged; idempotent.

`pickTrip`: `pick-records-entry` (a picked entry with `near`);
`pick-records-where` (`at` is `nearHold`'s terminal; its candidates when
ambiguous; [] when it has neither);
`pick-same-as-auto-clears` (picking what `chooseTrip` gives → pick null,
the entry still recorded as picked); `pick-replaces-this-visits-look`;
`closest-to-me-clears`; `flip-is-a-pick`.

`recordLook`: the same (date, near, from, to) twice → one entry, `firstAt`
the earliest, `lastAt` the latest; 07:44 → 07:30; `est` keeps the larger
`hi`; a different `near` → a second entry; 57 days old → pruned, 56 kept;
121 entries → the oldest goes; seeded entries go when 5 real ones exist;
a look with `est: null` never clears a stored `est`; `guessed` stays true
only while every look was a guess (a guessed look then a pick → `guessed`
false, `picked` true); `boatAt` is the last look's, 08:50 → 09:00, and
null when the boat shown leaves on another date.

`defaultDestination`: the most sailings today; a tie → catalog order; no
service from the terminal today → its next service date; a terminal with
one destination.

`pickStop`: TO picked as FROM → the trip swaps, also on a day with no boats that
way; no way back → the likely destination; TO kept while the pair exists, else
the likely destination; a terminal with no boats to anywhere → null; TO changed
alone; FROM picked as TO → swapped, or null with no way back; nothing on screen;
retired ids; Woodstock's two docks.

`lastDeparture`: B0 Mon → 20:10; the 20:10 cancelled in realtime → 20:10;
the 20:10 with no drop-off at the far end → 19:00; a Mon-service sailing
departing Tue 00:30 → Tue 00:30; a stay-aboard through trip Fri 24:05 →
Sat 00:05; today `noService` → `none`; `service` with zero sailings on the
pair → `none`; `notCovered` → `unknown`; only tomorrow's → `none`.

`decision` (`tripDecision`, Apple and Android): Mon 07:40 after a look S → F (`boatAt`
08:00) with `est.hi` 12 on that one date and nothing typed, usual time at F
21 from five dates → `[{07:40, S → F, 12, walk}, {09:30, F → S, 21, walk},
{20:10, S → F, 12, walk}, {Tue 12:00, F → S, 21, walk}]` (12 is `max(10,
12)`); `decision-low-first-estimate`, the same with `est.hi` 6 → the S → F
legs carry **10**, mode none; `decision-keeps-a-typed-time`, typed 15 at
S and one date with `hi` 6 → 15; `decision-waits-for-the-boat`, a look at
06:30 with `boatAt` 09:00 → the second leg starts at 09:00, not 08:30; a
live pick → the pick first, then the legs after it expires; a step that
keeps the trip → no leg for it; empty memory and a seed → one leg with 10,
at any hour; nothing at all (`Forget my trips` with no seed) → no leg. The
minutes are `usualMinutes`', dated at the leg's start or at `now`: the date
moves only `pastDate`.

Entries in the `chooseTrip` cases above have a `boatAt` at or before
`lastAt + 2 h` unless a case says otherwise, so their boundaries are the
two-hour ones.

#### D. `labels/cases.json` `arrivals` (built)

B0's 17:20 (`arrives 5:45`, h24 `arrives 17:45`, spoken `arrives at 5:45
PM`; line style `Arrives 5:45`, `Arrives at 5:45 PM`); a 23:45 → 00:10 boat
seen Mon 23:00 (`arrives 12:10 tomorrow`, h24 `arrives 00:10 tomorrow`,
`arrives at 12:10 AM tomorrow`); the same boat departed, seen Tue 00:05
(`arrives 12:10`, no day); Tue 07:10 → 07:35 seen Mon (`arrives 7:35`, no
day: same date as its departure); Tue 23:50 → Wed 00:15 seen Mon (`arrives
12:15 Wed`); 2026-11-01 01:50 PDT → 01:15 PST (`arrives 1:15`: after as
instants); a fresh later estimate (17:28) → still `arrives 5:45`;
cancelled, skipped, no boarding, no drop-off, null arrival, arrival ≤
departure → null. `boards`: `multi-stop-trip-to-later-stop` asserts the
later stop's arrival; the stay-aboard Saturday SF → Oakland boat arrives
9:55.

#### E. Scenarios

Every scenario's `rows` gain `arrival` and `arrivalSpoken` (built). Every
existing `here-*` scenario keeps its expected values: their inputs gain
`pace: "usual"`, `bufferMinutes` (their old margin), `held.source` and the
band fields; **their footnotes change form** (the one change to existing
expectations, made by hand in `build.mjs`).

New (board B0, buffer 0, firm bands unless stated):

| id | input | expect |
|---|---|---|
| `here-pace-quick` | 16:48, T 21, quick, 11–21 floor 14, held 17 | `Leave here in 15 min` / `Leave here by 5:03 · 5:20 ferry` / `Next option: leave 5:48`; footnote `17 min walk from here at your pace` |
| `here-pace-usual` | the same, usual, held 21 | `Leave here in 11 min` / `Leave here by 4:59 · 5:20 ferry` / `Next option: leave 5:44`; footnote `21 min walk from here` |
| `here-pace-unhurried` | the same, unhurried, held 27 | `Leave here in 5 min` / `Leave here by 4:53 · 5:20 ferry` / `Next option: leave 5:38`; footnote `27 min walk from here at your pace` |
| `here-pace-floor` | 16:48, T 15, quick, 11–15 floor 14, held 14 | `Leave here in 18 min` / `Leave here by 5:06 · 5:20 ferry`; footnote `at least 14 min walk from here` |
| `here-buffer-five` | `here-pace-usual` with buffer 5 | `Leave here in 6 min` / `Leave here by 4:54 · 5:20 ferry`; footnote `21 min walk from here + 5 min early` |
| `here-not-firm-keeps-usual` | 16:48, T 15 (learned from five dates), quick, 7–15 precise, not agreeing, held 15 T | `Leave here in 17 min` / `Leave by 5:05 · 5:20 ferry`; footnote `Your usual 15 min walk` |
| `here-not-firm-keeps-typed` | the same with T 15 typed (migrated) | the same times; footnote `15 min to the terminal` |
| `here-first-visit` | 16:48, T 10 (no memory), usual, 11–21 not firm, held 21 band | as `here-pace-usual` |
| `here-below-T-band-expired` | 16:58, T 21, quick, the band expired, held 17 | basis 21: `Leave here in 46 min` / `Leave by 5:44 · 6:05 ferry`; note `Past your usual leave time for the 5:20 ferry` |
| `here-below-T-beyond-horizon` | 16:48, held 17 below T 21 | the 5:20 and 6:05 rows use 17; the 7:00 and 8:10 rows (after 6:18) say `leave 6:39` and `leave 7:49` |
| `usual-time-typed` | 16:48, location off, typed 15, buffer 5 | exactly today's `evening-12-min` times: `Leave here in 12 min` / `Leave by 5:00 · 5:20 ferry`; footnote `15 min to the terminal + 5 min early` |
| `usual-time-default` | location off, nothing typed, buffer 0 | `Leave here in 22 min` / `Leave by 5:10 · 5:20 ferry`; footnote `10 min to the terminal` |
| `usual-time-learned` | no band, T 21 from memory (a date before today) | `Leave by 4:59 · 5:20 ferry`; footnote `Your usual 21 min walk` |
| `usual-time-learned-today` | no band, T 21 from today's looks alone | the same times; footnote `21 min to the terminal` |
| `here-drive` | walk band 40–62, drive 9–18 floor 13, setting `drive`, usual | mode drive; footnote `18 min drive from here` |
| `here-long-walk-never-assumes-a-car` | 06:20, board S → F 07:15, 08:00, 08:45; setting `walk` (the default), walk band 24–38 floor 27 firm, drive 5–11, T 10 | mode walk: `Leave here in 17 min` / `Leave here by 6:37 · 7:15 ferry` / `Next option: leave 7:22`; rows `leave 6:37`, `leave 7:22`, `leave 8:07`; footnote `38 min walk from here`; `askMode` true |
| `here-long-walk-cannot` | the same at 06:58 (even the running bound, 24, misses the 7:15) | the 7:15 is `can't walk there in time`; note `Can't walk to the 7:15 ferry in time`; `askMode` true |
| `here-long-walk-answered-drive` | `here-long-walk-never-assumes-a-car` with setting `drive` | mode drive: footnote `11 min drive from here` |
| `here-beyond-walk-table` | setting `walk`, no walk band, drive 9–18, T 10 | no estimate; basis 18; `Leave by`, not `Leave here by`; footnote `at least 18 min to the terminal`; `askMode` true |
| `here-beyond-walk-table-typed-longer` | the same with T 25 typed | basis 25; footnote `25 min to the terminal` |
| `here-at-gate` | 17:12, at the SF gate, 0–12 r0 confident | state `atTerminal`: `Departs in 8 min` / `You're at the terminal · 5:20 ferry` / `Then 6:05 ferry · arrives 6:30`; rows arrival only |
| `here-at-gate-254` | the same with band off `noRoute` and `here.atTerminal` = sf | the same |
| `here-at-gate-with-held-office-basis` | as `here-at-gate`, held 27 from 16:50 | the same (the hold is ignored) |
| `here-at-other-terminal-no-cannot` | 17:15, a pick from SF, `here.atTerminal` = oakland, a confident band whose reach would say `cannot` | no reach class; rule 2's non-reach wording |
| `here-at-gate-ignores-buffer` | `here-at-gate` with buffer 10 | the same |
| `on-my-way-targets-rule-2` | 17:13, T 15, usual, 5–9 r3 @17:13, held 9 (leave-by 5:11 has passed) | `onMyWayTarget` = the 17:20; note `Might make the 5:20 ferry if you leave now` |
| `on-my-way-targets-primary` | `usual-time-typed` | `onMyWayTarget` = the 17:20 (the primary) |
| `break-late-evening` | board SF → Seaplane 20:10, 21:05, 22:35; 20:40; typed 15, buffer 5 | `Leave here in 5 min` / `Leave by 8:45 · 9:05 ferry` / `After this one, none until 10:35` (h24 `22:35`) |
| `break-first-of-day` | first sailing 05:00, next 07:00 | next `After this one, none until 7:00` |
| `break-boundaries` | gapAfter 60 vs 59; gapAfter = gapBefore + 30 vs + 29 | break; none; break; none |
| `break-after-midnight-is-last-boat` | 00:10 Tue, primary the Mon-service 00:30, next the Tue-service 06:00 | `Last boat of the day` |
| `break-earlier-estimate` | the next 10:26 estimated 10:20, fresh | `After this one, none until 10:20` |
| `break-with-unusable-row` | 8:48, a 9:30 with no drop-off, 10:26 | `After this one, none until 10:26` (wording: owner question 12) |
| `arrival-order-differs` | a later direct boat arrives before an earlier one via Oakland | both arrivals on their rows; the answer unchanged |
| `woodstock-break` | section 6, middle pace; `quick`; location off | as section 6's table |
| `woodstock-no-break` | 10:10, primary 10:26 | `Next option: leave 11:25` |

`usual-time-learned` and `usual-time-learned-today` aren't scenario files
yet. The engine side is pinned by pace `usual` and `footnote` on every
platform; the answer side by `web/test/commute-answer.test.ts`, Apple's
`TripAnswerTests.yourUsualNeedsADateBeforeToday` and Android's
`TripModelTest.yourUsualNeedsADateBeforeToday`.

#### F. `reminders/cases.json` `sheet`

`sheet-closer-keeps-T` is **unchanged**. New: `sheet-below-T-hold-keeps-T`
(held 17 below T 21 → 21, no caption) and `sheet-rearm-closer-keeps-armed`
(armed 21, held 8 → 21). The sheet's default buffer is `bufferMinutes`.

#### G. `live/cases.json` (live-activity.md's file; amendments there)

The `You have` forms: `you-have-14` (`You have 14 min`, lead `You have`),
`you-have-under-a-minute`, `you-have-179` (`You have 2 hr 59 min`) and
`you-have-180` (`Be there by 8:05`); `spare-5` (have 14, band 5–9 → `On
track · 5 min to spare`), `spare-0` (`On track`), `spare-hidden-without-band`,
`spare-uses-pace` (band 5–9, unhurried → need 12, `On track · 2 min to
spare`), `spare-floor` (quick on 11–15 floor 14 → need 14); `cannot-moves`
(`Can't walk to the 5:20 ferry in time` / `6:05 ferry instead · arrives
6:30`, the headline counting to the 6:05); `no-claim-line` with buffer 0
and 5. `glance` is unchanged.

#### H. `migration/cases.json` (new): `tripFromCommutes`

| id | input | expect |
|---|---|---|
| `single-commute` | the fixture commute (morning bike 12 + 5, 06:30–10:00; evening walk 18 + 5, 16:00–19:30), location off | seed S → F; seeded entries S → F at 08:15 and F → S at 17:45; terminals {S: 12, ownTime true; F: 18}; `gettingThere` walk; buffer 5; setup not shown; dropped name, days, windows, labels |
| `location-already-on` | the same with the switch on | `useLocation` true, setup shown |
| `margins-take-the-larger` | margins 2 and 5 | buffer 5 |
| `no-commute-browse-only` | browse pair F → V, 10 + 5 | seed F → V, one seeded entry, buffer 5, terminals {} |
| `drive-parking-included` | evening drive 18 + 7 parking | F: 25; `gettingThere` drive |
| `mixed-modes-are-walk` | morning drive, evening walk | `gettingThere` walk (was `auto` until 1.1) |
| `second-commute-fills-terminals` | default S ⇄ F; second oakland ⇄ F drive 25 | oakland: 25; F from the default; the second commute listed as dropped |
| `web-no-default` | two commutes, `defaultCommuteId: null` | seed null; terminals from both |
| `heads-up-on` | heads-up true | notes `headsUpRetired` |
| `retired-terminal` | morning home retired, `replacedBy` seaplane2 | the seed, the entries and the typed time under seaplane2 |
| `woodstock-dock-times` | `minutesToTerminal` {bohol 8, jls 6}, margin 2, remembered jls | terminals {bohol: 8, jls: 6}; buffer 2; seed jls → bohol |
| `idempotent` | a migrated blob | unchanged |

**Built** in `service/fixtures/commute-migration.mjs` with these
readings (Cross-platform parity): the longest time per terminal and `drove`
ORed (`second-commute-longer-at-shared-terminal`,
`drive-leg-beside-walk-leg-keeps-drove`, `tie-keeps-the-seed-commute`), the
largest margin anywhere (`second-commute-larger-margin`,
`zero-margins-browse-default`), a carried browse time (`browse-time-carried`,
`commute-with-other-browsed-pair`), no entry for a browse-only rider, the
browse mode (`browse-drive-with-location`), windows across midnight. Retired
ids are followed on read, not by this function, so `retired-terminal` isn't
a case; `idempotent` is each platform's own test. The dropped list's words
are each platform's copy.

#### I. Platform tests

The migration and the stored settings: Apple `AppLogicTests`
(`migratesV1SingleCommuteToV2List`, `roundTripsSettings`); Android
`SettingsMigrationTest`, `TripMigrationTest` and `DeepLinkTest`; the web's
`test/client.test.ts` and `e2e/settings.spec.ts`. Each platform also checks:

- the ask is shown once and never again after any answer; no OS prompt
  without a rider tap;
- **a restore:** settings with `useLocation: true` and an empty device
  file → the ask is shown once; the switch reads off until it's answered;
- the device file and the decision file are outside the backup set (Apple:
  both carry `isExcludedFromBackup`; Android: both are under
  `noBackupFilesDir` and absent from the extraction rules' includes), and
  neither is written to UserDefaults or the backed-up DataStore;
- `Forget my trips` empties the memory, the pick and the decision, on the
  watch too;
- a located visit changes nothing in settings (byte identical) and writes
  only the two allowed sinks; widgets and the watch read only the
  decision; the watch receives the decision and never the memory;
- a pick made before the first fix survives the fix that follows (the
  platform calls `settlePick` and stores its result);
- `Trips WhenBoat remembers` prints every stored field of an entry (a test
  that fails when a field is added to `Entry` without a word for it);
- **accessibility** ([Accessibility](#accessibility)): each new control's
  name, role and value (XCUITest and Compose semantics assertions; axe on
  the web board, with the slider's `aria-valuetext`); a trip that changes
  on its own posts exactly one announcement and leaves focus where it was;
  a rider's own pick posts none; the ask, the fallback, the picker and
  Settings at the largest text size (AX5, font scale 2.0, 200% zoom at
  320 px) with no truncated or clipped label and the primary button on
  screen; every new target at least 44 pt or 48 dp; Reduce Motion;
- downgrade, whole-chain and every-step migration tests;
- **the old copy goes** ([section 8](#the-old-copy-is-deleted)): one start with
  nothing changed deletes it from every stored version, and again after an older
  version wrote it back, and every other field stays as it was. A failed write
  keeps what is owed, and the next start stores it. `Forget my trips` drops what
  is owed. A newer version's settings don't change.

## Cross-platform parity

Where Apple, Android and the web board could disagree, the spec decides,
and all three follow it. Where it was silent, the most conservative and least surprising reading
was picked, built on all three and listed under the owner questions below.

**Pinned by shared fixtures** (TypeScript, Swift and Kotlin run each case):

- `migration/cases.json` (plan H): `tripFromCommutes` from one neutral
  shape. Each terminal keeps the longest time any leg had, with `drove` when
  any leg drove. The buffer is the largest margin anywhere. A changed browse
  time is carried (`carriedMinutes`). A browse-only rider gets the seed and
  no entry; a commuter's other browsed pair is one picked entry at 12:00.
  `Getting there when browsing` = Drive with location on counts. Windows are
  read across midnight. Entries are dated the day before.
- `pace/cases.json` `usualLine`: a typed or default time takes the boarding
  line under `Drive` (and `Walk or drive` until 1.1), or when `drove`; never for an
  own-way terminal unless `drove`; a learned time by its own mode.
- `pace/cases.json` `rowTravel`: rows on `T` (other days, past the horizon)
  keep the usual time's own line; rows on the basis take the basis's (the
  band's mode; true for the drive floor). The drive floor applies to every
  one of today's boats, at any hour, not only near departure.
- `pace/cases.json` `refixAt`: when the next fix is due (see When fixes are
  taken).

**Made the same on each platform** (platform tests, no shared fixture):

- The reminder sheet beyond the walk table defaults to the drive floor plus
  the line for every boat today, as the rows do.
- A manual pick is renewed once per visit, on the visit's first draw that
  shows it, and only while visible. A lapsed pick is erased and never comes
  back.
- While the screen stays visible the trip is chosen again only on a show, a
  tap, a newly held terminal, a change in memory, the seed or the switch, or
  a new timetable version. Never on a clock tick or a realtime poll. Only
  the located terminal alone turning the trip within a visit is announced,
  at most once; a new timetable is never announced.
- A tapped alert or Live Activity is a pick, even of the trip already shown.
- The fallback list's tap writes the seed (no caption, no lapse), not a
  pick. The ask, `Finding…` and the list show on the first run only.
- Automatic looks are never `picked`. Only the rider's own act (a pick, a
  flip, an alert) is. `near` is the held terminal, else the first candidate.
  A pick replaces this visit's automatic entry.
- The tile, the shortcut and `Remind me` read the decision unless the main
  screen is on screen.
- Woodstock locates only between its two docks (`nearerEnd`).
- Finding the terminal asks for the walk's accuracy whatever the trip's
  mode. Confirming fixes follow any fix, two per trigger.
- `Use my location` reads on only with the wish AND a precise grant
  (`setup`'s `granted`); approximate reads off with `Precise Location is
  off`, and the usual time keeps a typed time. On the web, a grant that
  lapsed to `prompt` across a show is no location; a dismissed prompt is not
  a refusal.
- Don't Allow keeps the wish, so Settings shows `Location is off for
  WhenBoat` with `Open Settings`.
- `Closest to me` takes a fix when location is on. After a refusal it opens
  the app's settings page (the web shows its one line, as it can't open
  browser settings). Its value is the located terminal's name, `Not found
  yet` or `Location is off`.
- Apple gives up `Finding your terminal…` when the attempt ends with no fix,
  not on a separate timer. A fix that lands while the first run's list shows
  still moves to the main screen.
- Settings with location off: Time to the terminal, Arrive early, Use my
  location. An own-way terminal keeps its row and `Use WhenBoat's estimate`.
  A stored buffer above 30 shows as stored, − steps down by one, + stops at
  30. Any `Getting there` choice in Settings sets `gettingThereAsked`.
- Remembered trips: the live pick is listed first under `Your choice now`,
  in the words `your choice at 8:02 AM · picked near … · kept for 2 hours
  after you last look`, and `Forget my trips` is on while a pick or an entry
  exists. Full terminal names. Headings `Today`, `Yesterday`, else `Friday,
  December 4`. One source label, picked > guessed > seeded. `around` only
  for a single time. 1440 reads as 12:00 AM.
- A widget's minutes are the longer of the decision leg's and the usual time
  now. The commute model's footnote has one number: no band range and no
  `no estimate from here` beside it.
- Apple keeps the migration's seeded entries pending until a timetable time
  zone exists.
- On Apple and the web the older name of the location switch,
  `estimateFromLocation`, mirrors `useLocation` on every change, so a downgrade
  shows the rider's last choice.

**The first run, widgets and the note after the move from commutes**
(platform tests, no shared fixture: none of it is engine behavior or
engine text):

- **No trip yet.** Every surface that can show an answer shows the region's
  default pair, San Francisco Ferry Building to Alameda Seaplane Lagoon
  (else San Francisco's first destination, else the catalog's first
  terminal with one), with no caption, never `Choose your route`. It is
  never a look and never takes an alert's pick: nobody chose it. The web
  board shows it on a first visit beside the ask card and while a fix
  runs (the spec's "else the region's default pair"); the apps show it
  after the first run (owner question F).
- **The first frame.** With location on and nothing located, all three draw
  the trip memory and the clock's trip at once (never a blank screen) and
  hold back its caption until the first fix or 1 s, whichever comes first
  ([When fixes are taken](#when-fixes-are-taken)). A first fix that then
  changes the trip is announced once, as the
  [accessibility table](#accessibility) says. Android no longer waits for
  the fix before drawing.
- **The announcement waits while anything covers the main screen** (a
  sheet, the picker, a dialog, another screen, setup) and is dropped if the
  trip it names is no longer the one on screen, on all three, as
  [Accessibility](#accessibility) says.
- **`Not your trip? Tap to change.`** is built on Apple too (WhenBoat only:
  Woodstock's switch has no stops to tap): only under a trip the app
  picked, by location or from what it learned; never under a pick or the
  seed; until the rider's first use of the picker or the third visit that
  shows it, and a counted visit keeps it to its end (owner question 3).
- **Widgets with no decision.** The decision's leg, else the seed (the
  fallback list's pick or the migrated commute; on Apple a migration the
  app hasn't run yet counts, as Android runs it in the widget's own
  process), else Woodstock's one route, else `Pick your terminal` / `Tap to
  choose where you catch the boat` with no answer. The watch app, Siri and
  the control follow the same rule. Never a pair nobody chose, and no app name
  on a glance surface (both platforms' rule), so not the older `Open WhenBoat`
  (owner question G).
- **Android's static shortcuts** keep their ids and links (`morning`,
  `evening`) and are picks of the first trip (the seed) and its reverse,
  labelled `Your trip` and `Your way back` (`Way back` when short). With no
  seed they open the trip the app chooses (owner question I).
- **When a look counts at once:** opening the full timetable (an unpicked
  look) and setting an alert (a picked look, memory only), on all three.
  Opening the alert sheet alone is no longer a look on Apple.
- **`Remind me to leave` never shows at the gate** (`atTerminal`): the rider
  is already there (owner question I).
- **The note after the move from commutes** has one set of words, shown
  once to every migrated rider with something to say (the apps' dialog
  after setup; the web board's quiet line under the route, which opens
  Settings, since nothing covers the board's answer): title `Commutes are
  now trips`; `WhenBoat now picks your trip for you, so saved commutes are
  gone. Your minutes to each terminal were kept (the longer one where you
  had two), and your largest boarding margin is now Arrive early.`
  (Woodstock: `Woodstock now picks your side for you, and your times are
  kept as your usual time to each dock.`); `The routine heads-up is
  retired. Leave alerts you set for a boat work as before.` when it was on;
  and `Not carried over: …` from `commute windows`, `commute days`, `place
  names`, `parking minutes`, `timed walks` and `your commute between A and
  B`, as far as the rider's old settings had them (owner question I).
- **Woodstock's memory footer** says `Never sent to WhenBoat or anyone
  else` on both platforms (WhenBoat makes Woodstock); the rest names
  Woodstock.
- **`Finding your terminal…`** ends at the first fix that names a terminal,
  confirmed or not. With no fix it waits at most 15 s (on Apple 30 s when the
  first fix gets the retry at best), then shows the list with `Couldn't find
  you just now`. The 55 s cap stays as a backstop on both apps. A first
  fix's terminal starts the trip only on a first run, with no trip
  remembered, picked or set up; every later visit keeps the remembered trip
  until the terminal is confirmed. The web board shows its default pair
  under the note while it waits, so it keeps waiting for the confirming fix.

**Reminders, glance surfaces and the location footer** (platform tests, no
shared fixture: none of it changes an engine rule or string; the trip-side
items are in live-activity.md "Built: one rule on both platforms"):

- **`Remind me to leave` on a day with no more boats.** The main screen's
  panel offers it (and its tap) whenever the engine has a primary: on `No
  more boats today` and `No boats today` that is the next day's boat, so a
  rider can plan ahead. Never at the gate, and never on Woodstock's quiet
  `noServiceToday` (woodstock.md "States"). Apple used to offer it only in
  `leave` and `leaveNow` (`Answer.offersReminder`; Android
  `MainUiState.remindable`, which already did). The rule names no states,
  so it also covers `Timetable unverified` when the engine names a next
  boat (`Next: tomorrow 7:10 AM ferry · leave by 6:50 AM`, scenario
  `unverified-next-boat-known`), and Woodstock's `No more boats today`
  (the next morning's shuttle, with its Lock Screen link on iPhone). Both
  are owner question J.
- **A widget's minutes** are the longer of the decision leg's and the
  usual time now for every leg, typed or learned (Apple took the typed
  time now for a typed leg, even when shorter). A lowered typed time shows
  on a widget once the app writes the decision again.
- **The zone note on glance surfaces.** Android's widgets (WhenBoat and
  Woodstock) and the reminder sheet's alert block show the engine's `Times
  in Pacific Time` when the device's zone isn't the timetable's, as Apple's
  do.
- **Woodstock's widget turns at the decision's next leg** on Android too
  (its next update includes it, as WhenBoat's and Apple's shared timeline).
- **The `Use my location` footer** ends with `Travel times come from
  OpenStreetMap data.` and `About this data` on Apple too, and Woodstock's
  says `which docks you travel between` on both (the owner copy's shape).
- **No fix before this device's setup ask is answered** (`askedAt`), on
  Android too: a restore brings `useLocation` back without the device
  file, and nothing runs behind the ask (`locationSwitchOn`).

**Deliberate platform idioms** (not differences in behavior):

- The web board has no blocking `Finding…` and no fallback list: nothing
  ever covers its answer, so it shows the default pair with the ask card or
  a quiet line under the route while a fix runs, and the migration note is
  a line that opens Settings rather than a dialog. Its one polite live
  region carries the announcement together with the answer's words.
- Copy names the device: `this phone` (Apple, also on iPad and the Mac),
  `this device` (Android), `this browser` (web); and
  Apple's copy adds `your Apple Watch` where Android and the web end at
  `your widgets`.
- The web board offers its remind action in `leave`, `leaveNow` and `untimed`
  (never at the gate, nor for a boat past its leave time). Its alert sounds
  only while the page is open. A next day's boat (`No more boats today`, `No
  boats today`, or an unverified timetable's `Next: …`) gets the action once
  the rider picks it.

**Owner questions on parity** (the built reading first):

- A. The line on a typed or default time under `Walk or drive`: built yes
  (conservative). The two apps had it only under `Drive`. Moot since 1.1:
  `Walk or drive` is gone.
- B. Migration buffer: the largest margin anywhere, browse included. It
  moves a 0/0 commuter 5 minutes earlier. The alternative is the default
  commute's margins only.
- C. A browsed pair beside a commute: one picked entry at noon. A
  browse-only rider: the seed and no entry. The spec table had one entry for
  both.
- D. A browse time is carried to every terminal. But a commute terminal
  keeps its own shorter time, so that pair can leave up to the difference
  later. Should the browse time also be a floor there?
- E. The re-fix at a gate with no band, and its cap. Also `Bike, bus or
  another way` at the gate.
- F. The cap on `Finding…` (built: the first fix ends it on both apps; with
  no fix, 15 s, or 30 s on Apple when the first fix gets its retry). A rider
  who [already has a trip](#a-trip-already-known) never sees it. Also which
  pair a no-trip visit shows (built: San Francisco Ferry Building to Alameda
  Seaplane Lagoon on all three, the web board included).
- G. The widget with no decision (built: the seed or the migrated commute,
  else `Pick your terminal`; the spec's older `Open WhenBoat` breaks the
  rule that glance surfaces never name the app).
- H. Re-showing a still-live pick no longer counts as picking it again.
- I. `Remind me to leave` at the gate (built: hidden), Android's shortcuts
  (built: `Your trip` and `Your way back`, picks of the seed and its
  reverse), the hint (built on all three), the privacy footer with location
  off, and the migration note's copy (built: the words above, on all
  three).
- J. `Remind me to leave` from `Timetable unverified` with a next boat,
  and on Woodstock's `No more boats today` (built: offered on both apps,
  as Android was; the alternative is leave, leaveNow and WhenBoat's no-boat
  days only). An alert armed from an unverified timetable is reconciled
  like any other: missing data never removes it (leave-time.md,
  Reconcile, rule 2).

## Arrive early defaults to 5

`Arrive early` starts at 5 minutes, because the line may be long. iPhone,
iPad, Mac, Apple Watch, Android and the web board read it from one
constant, `constants.buffer.default` = 5 in
[`pace/cases.json`](../../service/fixtures/pace/cases.json)
(`PaceConstants.bufferDefaultMinutes`, `PaceTuning.BUFFER_DEFAULT_MINUTES`,
`PACE.buffer.default`). A new rider's footnote reads `10 min to the
terminal + 5 min early`, and every leave-by is 5 minutes earlier than with
0 (conservative: never later).

**A 0 stored before this change becomes the default once.** The old
default was 0 and no platform could tell an untouched 0 from a chosen one,
so on the first load of the new build, a stored
`bufferMinutes` of exactly 0 from the earlier schema becomes the variant's
default (5; Woodstock 2, its own default, never WhenBoat's 5). Any other
stored value is kept. The marker is the settings schema version, bumped
for this step and written in the same save as the value, so the reset
never runs twice: a rider who chooses 0 afterwards keeps 0. Reading is
pure, so every reader of an old blob (the app, widgets, intents, the
Live Activity, the watch) reads the same default until the next save
writes it. A rider migrating from saved commutes at the same time skips
the reset: their buffer already follows today's rule, where a 0 is a
margin they chose (the old browse margin defaulted to 5).

| Case | Apple (`UserSettings`, schema 3 → 4, `SettingsCodec.toV4`) | Android (`AppSettings`, schema 7 → 8, `SettingsMigrations.v7ToV8`) | Web board (`wb:prefs`, schema 6 → 7, `migrate`) |
|---|---|---|---|
| A new install (nothing stored) | 5 (Woodstock 2) | 5 (Woodstock 2) | 5 |
| Reset (`Reset WhenBoat`, `Reset all data`, `Reset WhenBoat on this device`; `Forget my trips` erases the trip memory, never the settings) | 5 (Woodstock 2) | 5 (Woodstock 2) | 5 |
| A stored 0 at the earlier schema (build 3, or the board before 2026-12-08) | 5 (Woodstock 2), once | 5 (Woodstock 2), once | 5, once |
| A 0 the rider chose after the reset (stored at the new schema) | kept | kept | kept |
| A stored 3 or 45 | kept | kept | kept |
| A stored blob without the key | 5 (Woodstock 2) | 5 (Woodstock 2; `SettingsSerializer.withBufferDefault`) | 5 |
| A stored value that isn't a number (`"x"`) | the default, other settings kept (tolerant decode) | the default, but the whole file fails to decode and is replaced by `AppSettings.fresh()`, so every other setting is lost too (as before this change) | the default, other settings kept (`sanitize`) |
| A rider migrating from saved commutes in this build (Apple schema 1–2, Android v6 or earlier, web schema 5 or earlier) | their largest margin (unchanged), 0 included; no reset | the same | the same |
| A rider whose commutes were already migrated (build 3, or the board at schema 6) with a margin of 0 | 5 (Woodstock 2), once: the 0 is stored at the earlier schema, so the rule above applies | the same | the same |
| No margin stored anywhere (a migration guard; every platform passes its browse margin, so no rider reaches it) | 5, Woodstock too | 5, Woodstock too | 5 |

Settings migration is per platform (each has its own schema numbers and
storage), so it is outside the shared fixtures and pinned by unit tests:
`ArriveEarlyDefaultTests` (Apple), `TripMigrationTest` (Android) and
`test/location.test.ts` (web). A downgrade to a build with the earlier
schema that then saves a 0 is reset again on the next upgrade; that is
accepted. On Apple build 3 keeps a stored schema 4 when it saves, so only
Android (a side-loaded older build, `adb install -d`) and the web (a
rollback, or a tab left open from before the update that saves at schema 6)
can reach it. The engine's own guard is unchanged: `leaveBy` and
`travelFootnote` read a null or negative buffer as 0, because the settings
layer supplies the default before the engine sees it.

**Woodstock defaults to 2**, because its riders rarely need to arrive
early. It shares the setting and has its own constant,
`constants.buffer.woodstockDefault` = 2
(`PaceConstants.woodstockBufferDefaultMinutes`, read through
`UserSettings.newInstallBufferMinutes` from the bundle's `WBVariant`;
Android's `Variant.Woodstock.bufferDefaultMinutes`). It takes the same
cases as the table: a new install, Reset or a blob without the key reads 2
in Woodstock, and so does a 0 stored before the change (once); any other
stored value is kept.

Pinned by the constants (`default` 5, `woodstockDefault` 2); by migration
rule (6) (with no margin anywhere, the default) in `no-margin-anywhere` (5)
and `zero-margins-everywhere-kept` (0); and by `buffer-null-is-zero` and
`buffer-null-is-none`, which expect 0 and no segment. Every other case
passes its buffer.

## Owner questions

Only what changes what a rider sees. The study page shows 1 to 6, 9, 14
and 16.

1. **Pace.** Which label set: A plain (recommended), B nautical, or C the
   five-stop slider? Three steps at 80 / 100 / 125% (recommended)? And is
   Set B's `Red lights are a suggestion` a line you want in the app? If C:
   its two unlabelled stops are heard as `A bit quicker` and `A bit
   slower`.
2. **The ask.** `Where are you leaving from?` with `Use my location` and
   `Pick a terminal myself`, shown once, and once to existing riders who
   have location off (recommended)? After Allow Once lapses, wait for the
   rider to tap `Closest to me` rather than asking at the next launch
   (recommended)?
3. **The hint.** One quiet line, `Not your trip? Tap to change.`, until the
   first pick or the third visit (recommended), or nothing?
4. **Trip memory, and what the promise says.** You said "terminal pairs
   and times only". The draft keeps three more things, because they are
   what make the app right, and it says so in the copy and shows them in
   the list (frame 1f):
   - **the terminal you were nearest** when you looked (so "from home I
     take Main Street" is learned);
   - **the estimate's minutes** from where you stood (so widgets, the
     watch and later rows use your real time instead of 10 minutes, which
     would be later than the app's own answer);
   - the departure time of the boat you were shown (timetable data).

   The first two together are a rough ring around a terminal. Keep them and
   say so (recommended), or keep pairs and times only and accept what that
   costs ([Trip memory](#trip-memory))? Separately: **the next trip and its
   minutes go to your widgets and your own Apple Watch**, outside backups.
   Is `It keeps no coordinates and sends your location nowhere. The trip it
   picks is shown on your widgets and your Apple Watch.` the promise you
   want? "Never saves your location", "never saves where you are" and
   "nothing leaves this phone" can't stay under either choice. Kept for 8
   weeks, with `Forget my trips`.
5. **The buffer.** `Arrive early`, default 5 (Woodstock 2, question 21), and shown as ` + 5 min early` in the
   footnote. Riders who already have a margin keep it (recommended), or
   does everyone go to 0? (A stored 0 from before the change becomes the
   default once: question 20, decided.)
6. **Getting there, and never assuming a car.** New riders start at
   `Walk`. The first time the walk is over 25 minutes the answer still uses
   the walk, and one quiet `Not walking?` beside the footnote opens `Walk
   or drive`, `Drive` and `Bike, bus or another way` (recommended; frame
   4c; built, then replaced by the main screen's mode row,
   [design/mode-picker.md](../design/mode-picker.md)). Or: the first time it's a long walk, show a one-time `Walking or
   driving?` choice in the panel before any answer. Not recommended: an
   automatic mode that drives whenever the walk is long, which gives a
   rider on foot or on a bus a leave time only a car could keep. Is 25
   minutes the right line for `Walk or drive`? And the drive parking
   stepper goes, with the table's value and the buffer covering it
   (recommended)? **Decided: `Walk or drive` is removed in 1.1**; four explicit choices on the mode row (see
   [Getting there](#getting-there)).
7. **At the terminal.** `Departs in 8 min` / `You're at the terminal · 5:20
   ferry`, with no buffer at the gate (recommended)?
8. **Words.** `Leave by` and `Leave here by` only, with `home` and `work`
   retired (recommended, since there's no home setting to hang them on).
   Captions `NEAR YOU`, `YOUR WAY BACK`, `ON YOUR WAY` (a pick has none). The
   footnote as one number (`17 min walk from here at your pace`, `at least
   14 min walk from here`, `Your usual 21 min walk`).
9. **Location off.** `Time to the terminal` as one row with a short list
   of choices, default 10, only shown when there's no estimate
   (recommended)? The way back two hours after the rider last looked, and
   never before the boat they were shown has left; noon and the last boat
   back (at least 8 PM) for a rider who only uses the widget
   (recommended)?
10. **On the way.** `You have 14 min` and `On track · 5 min to spare` are
    decided. Under a minute: `You have under a minute` (recommended)? When
    the trip moves on: `Can't walk to the 5:20 ferry in time` / `6:05 ferry
    instead · arrives 6:30` (recommended)?
11. **Arrival** (built). Not on Woodstock rows (the ride is 7 minutes);
    mark a later boat that arrives first, or not (recommended: not)?
12. **The break line.** `After this one, none until 10:26` (recommended),
    or `After this one, none you can take until 10:26` when a row you can't
    use sits in the gap?
13. **The routine heads-up.** Retire it with a one-time note to riders who
    had it on (recommended)?
14. **The web board.** You said "the web version should ask for location
    permissions and do the same things". The board can't put a screen in
    front of a shared link, so: a one-time ask card under the route on a
    first visit with no shared link, and a quiet `Use my location` action
    otherwise (recommended; frame 4d)? Or only the quiet action, which is
    calmer but doesn't really ask?
15. **Widgets and the watch** follow the app's last decision, which
    includes a trip location chose (recommended). The alternative is
    widgets that never reflect location, which is today's "wrong until
    noon" at the office.
16. **The largest text size.** On the ask, `Use my location` stays pinned
    at the bottom and the rest scrolls, with the wave dropped to make room
    (recommended; frame 4a). In Settings, a row's value or control moves
    under its label (frame 4b). And when the trip changes on its own a
    screen reader says `Now showing … to …, near you.` once
    ([Accessibility](#accessibility)): are those the words?
17. **How quickly a habit changes.** One pick against a long habit changes
    nothing tomorrow; the same pick on a second day within two weeks wins
    from then on (recommended). Or the last pick from here always wins,
    which is simpler to explain and wrong the morning after every errand.
18. **May a learned time shorten one the rider typed?** As built, five
    dates of estimates replace a typed or default time even when they are
    shorter (typed 25, five mornings at 4 minutes: the usual time is 4).
    The safer rule is that a learned time only ever adds time to a typed
    one, and replaces only the default 10. One line in each engine
    (`usualMinutes`' last return).
19. **Riders with a long drive.** Beyond 20 km in a straight line the app
    says nothing about where you are, so a rider who drives 25 km to
    Vallejo gets their trip from memory and the time of day, never `NEAR
    YOU`, until they are closer. Raising the cap (`constants.line.capMeters`)
    widens "closest" for everyone.
20. **Riders who never touched `Arrive early` before the default became 5.**
    Decided: reset 0 to 5 once. A 0 stored before the change becomes the variant's default once (5;
    Woodstock 2) on Apple, Android and, for parity, the web board; any
    other stored value is kept, and a 0 chosen afterwards stays
    ([Arrive early defaults to 5](#arrive-early-defaults-to-5)).
    The accepted cost: a build 3 rider who had deliberately
    chosen 0 is moved to 5 once and has to choose 0 again.
21. **Woodstock's default too?** Decided: 2 minutes.
    WhenBoat's default is 5; Woodstock's own is 2
    (`constants.buffer.woodstockDefault`), its short shuttle's old margin.
    A 0 stored before the change becomes Woodstock's 2, never WhenBoat's
    5 (question 20). One unreachable path differs: migration rule (6)'s guard (no margin
    stored anywhere) is engine-level and variant-blind, so it reads
    WhenBoat's 5 in Woodstock too; every platform passes a browse margin,
    so no rider gets it.
22. **Woodstock in Alameda, away from the line of the docks** (rule 5). The straight-line rule turns `Towards Alameda`
    round at once only where the difference to the two docks, at most
    their 254 m, beats 3 × the fix's accuracy: south and south-west of
    Bohol Circle for an indoor 65 m fix, not east of it. Elsewhere the time
    of day still decides until two precise fixes confirm Bohol Circle
    (indoors that may be never). The fix in hand already says more: the
    walk table (`nearerEnd`, which knows the estuary) names Bohol Circle
    for it, and only the hold discards it as an imprecise fix between close
    docks. Should rule 5 also take that unconfirmed walk-table answer as
    the end the rider is at? Not built.

## Deferred

- Learning the rider's own walking speed (the pace is a choice, not a
  measurement).
- A noon that's learned from the rider's own times.
- Separate paces for walking and driving, or per terminal.
- A direction rule for approximate location.
- Detecting "on the way" without a tap; detecting a ride from the fixes.
- Estimated arrival from realtime.
- Arrivals on widgets, the Lock Screen (outside a Live Activity), the watch
  and notifications.
- A replacement for the routine heads-up ("every weekday, the 5:20").
- A held terminal that survives a show while every fix since is `moving`.
- A Siri answer that reads a running trip's claim.
- Location on the Mac.
- Syncing the trip memory between a rider's devices.
- Paid traffic data and school zones; motion, step or health sensors.

### The cleanup step

No app runs the older path. What is left of it stays until one change
removes it from every platform:

- the engines' `chooseDirection`, with `autoDirection`, `nextAutoChange` and
  `inWindow` behind it, `directionCaption` and `validateCommute`, and their
  fixtures (`direction/`);
- on Apple, `ClockState.make(settings:routeOverride:)`, which only tests use;
- the older versions' settings shapes and the steps that read them, which a
  rider updating from one of those versions still needs. Nothing they hold is
  kept once [the old copy is deleted](#the-old-copy-is-deleted);
- what clears an older build's heads-up requests, alarms and channel.

## Not built on purpose

So nobody builds them from the git history: `Your route` with a home
terminal and an other end; per-terminal `Usual time` and `Faster or slower`
steppers; the "unset adjustment" rule; `Make this my route`; the `BROWSING`
state (every pair is a trip the rider picked); the `MORNING` / `EVENING`
captions; the rule that a located terminal is never stored; an `Automatic`
way of getting there that drove whenever the walk was long; a learned usual
time that replaced a typed one after a single day; a decision kept in
backed-up preferences.

## Known issues found

- **254 at dock gates (travel-time.md's table).** Walk lookups at the Bohol
  Circle, Main Street Alameda, Mare Island and Oakland gates give `noRoute`
  at every accuracy, and Harbor Bay's **drive** cell at its own gate is 254
  too (measured): five of the eleven tabled terminals. `atTerminal` still
  decides there, but the estimate is off exactly at those docks. **Fix the
  254 gate cells before this ships.**
- **`nearerEnd` was researched for pairs with service**, not for all 55
  pairs.
- **Apple and Android differ on fixes for a bike leg.** Apple takes one on
  show, Android doesn't. This page makes it intended on both.
- **Android Woodstock's in-memory `browse` survives backgrounding.** The
  pick's two-hour rule replaces it.
- **Allow Once after a relaunch** reads as "not determined" on iOS
  (travel-time.md's known limitation). Under this page that's simply the
  no-location path until the rider taps `Closest to me`.
- **All three clients follow feed retirements** as settings are read. The
  memory, the pick and the decision must do the same, or a replaced
  terminal silently loses the rider's history.

## Tuning settled by fixtures and probes

Not owner questions; each is pinned by a fixture and checked by a probe or
the research grid (all unchecked):

- the nearer rule and `nearestTerminal`'s candidate cap of 3;
- hysteresis (two fixes 20 s apart, the confirming fix);
- `atTerminal`: 30 m and 100 m; the bridge step: 30 min and 150 m;
- the two-hour keep, noon, the 8 PM floor, the 15-minute hold;
- memory: 56 days, 120 entries, the 10-second look, 15-minute rounding,
  the pick's weight of 3, a guess's weight of 0, a new habit's two picks in
  14 dates, the usual time's five dates;
- a pick: the 15 minutes in which location can't end it;
- the first frame's 1 s (`Walk or drive`'s 25 minutes went with it in 1.1);
- the break's 60 and +30 minutes.

## Sources

- The earlier draft of this page (git history: `681408d`), whose geometry
  research, hold rules, arrival rules and migration mechanics are kept.
- The [requirements](#requirements) above.
- Repo (read 2026-12-06): `AGENTS.md`, `docs/product.md`, this folder's
  `leave-time.md`, `travel-time.md`, `live-activity.md`;
  `docs/design/README.md`, `tokens.md`, `woodstock.md`;
  `web/src/pages/privacy.md`; `apple/project.yml` and Android `strings.xml`
  (the permission strings); `web/public/data/sfbay-travel-table.json` (the
  eleven tabled terminals); `web/brand/studies/words/index.html` (the
  frames the setup study reuses).
- Worked numbers on this page (the pace tables, the examples in sections 3,
  5 and 6, the fixture expectations) were derived by hand from the rules
  here, before any engine implemented them. The fixtures built from them
  are in `service/fixtures/commute-*.mjs` (see the note under
  [Fixtures](#fixtures-servicefixturesbuildmjs-first-by-hand)).
- Platform permission behaviour (what iOS reports after Allow Once, Android
  "Only this time", Safari's `prompt`) is as travel-time.md records it,
  not checked for iOS 27 and Android 36 specifics.

<!-- files -->

## Code that follows this page

- **Apple:** [AppModel+Trip.swift](../../apple/WhenBoat/App/AppModel+Trip.swift), [ClockState.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/ClockState.swift), [CommuteRules.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/CommuteRules.swift), [EngineTrip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/EngineTrip.swift), [HeadsUp.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/HeadsUp.swift), [HereController+Trip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/HereController+Trip.swift), [Journey.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Journey.swift), [Near.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Near.swift), [NearHold.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/NearHold.swift), [NearRank.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/NearRank.swift), [Pace.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Pace.swift), [PaceHold.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/PaceHold.swift), [PaceText.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/PaceText.swift), [Settings.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Settings.swift), [TerminalChoice.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TerminalChoice.swift), [TimingSettingsSection.swift](../../apple/WhenBoat/Views/TimingSettingsSection.swift), [Trip.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Trip.swift), [TripChooser.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripChooser.swift), [TripDevice.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripDevice.swift), [TripMemory.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripMemory.swift), [TripMemoryText.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripMemoryText.swift), [TripSetup.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripSetup.swift), [TripSetupView.swift](../../apple/WhenBoat/Views/TripSetupView.swift), [TripSurface.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripSurface.swift), [TripVisit.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TripVisit.swift)
- **Android:** [AppSettings.kt](../../android/app/src/main/kotlin/dev/whenboat/app/settings/AppSettings.kt), [CarryOverNote.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/CarryOverNote.kt), [CommuteRules.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/CommuteRules.kt), [Journey.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Journey.kt), [JourneyModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/JourneyModel.kt), [LegacySettings.kt](../../android/app/src/main/kotlin/dev/whenboat/app/settings/LegacySettings.kt), [Migration.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Migration.kt), [Near.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Near.kt), [NearHold.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/NearHold.kt), [Pace.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Pace.kt), [PaceText.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/PaceText.kt), [RetiredTerminals.kt](../../android/app/src/main/kotlin/dev/whenboat/app/settings/RetiredTerminals.kt), [RoutePicker.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/RoutePicker.kt), [SettingsSerializer.kt](../../android/app/src/main/kotlin/dev/whenboat/app/settings/SettingsSerializer.kt), [Trip.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Trip.kt), [TripController.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripController.kt), [TripDecision.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TripDecision.kt), [TripMemory.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TripMemory.kt), [TripMemoryScreen.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripMemoryScreen.kt), [TripMigration.kt](../../android/app/src/main/kotlin/dev/whenboat/app/settings/TripMigration.kt), [TripSettings.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripSettings.kt), [TripSetup.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripSetup.kt), [TripStore.kt](../../android/app/src/main/kotlin/dev/whenboat/app/trips/TripStore.kt), [TripWorld.kt](../../android/app/src/main/kotlin/dev/whenboat/app/trips/TripWorld.kt), [TripsInputs.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TripsInputs.kt)
- **Web:** [commute.ts](../../web/src/lib/engine/commute.ts), [journey.ts](../../web/src/lib/engine/journey.ts), [main.ts](../../web/src/lib/client/main.ts), [near.ts](../../web/src/lib/engine/near.ts), [old-commutes.ts](../../web/src/lib/client/old-commutes.ts), [pace.ts](../../web/src/lib/engine/pace.ts), [prefs.ts](../../web/src/lib/client/prefs.ts), [settings-ui.ts](../../web/src/lib/client/settings-ui.ts), [trip.ts](../../web/src/lib/engine/trip.ts), [trips.ts](../../web/src/lib/client/trips.ts), [types.ts](../../web/src/lib/engine/types.ts)

<!-- /files -->
