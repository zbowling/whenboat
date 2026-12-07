# The commute model: your route, the direction and your time to the terminal

> **Owner decision 2026-12-06 (settings, supersedes section 3's per-terminal
> minute adjustment):** the "Your timing" settings become two things, in
> friendly words.
> 1. **A pace choice** that scales the time WhenBoat works out, as a
>    percentage of the travel time, not minutes. It must read as "how fast
>    you get to the terminal". The owner's examples: "I usually need a few
>    more minutes (be conservative)" and "I'm fast (I'm a fast runner or
>    will ignore red lights)", "or something fun". Exact labels, the number
>    of steps and the percentages are to be proposed for the owner to pick.
> 2. **An explicit buffer** below it: extra minutes to arrive early
>    ("because maybe the line gets long"). **Default 0.**
>
> **Location (owner, same day): "We should just ask for location."** The
> app asks for location as part of setup (one clear ask with the reason),
> rather than hiding it behind a Settings switch with typed minutes as the
> normal path. This reverses travel-time.md's "off by default, the toggle
> is the only thing that prompts". If the rider declines, the app still
> works on a plain default time to the terminal, changeable in Settings,
> and never nags.
>
> **Be automatically smart (owner, same day):** "Just be automatically
> smart and try to do the right thing every time." With location:
> - pick the **closest terminal** as where you're leaving from, across all
>   terminals and not only the two ends of one saved route (this moves
>   "several routes, location choosing the route" from Deferred into scope);
> - **assume the likely destination** for that terminal;
> - **remember earlier trips on the device** and assume the return journey
>   later the same day (out in the morning from A to B means B to A in the
>   evening).
> A manual pick always wins and is one tap. What is remembered is terminal
> pairs and times only, never coordinates, on the device only. The typed
> screen is only the fallback for a rider who refuses location.
>
> The typed "Time to {terminal}: 10 min" steppers go away as the main
> control. Still to settle in the revision: what a rider without location
> sets (a typed time is the only basis there), how the faster choice is
> floored so it stays conservative, and that the default margin changes
> from today's 5 minutes (2 in Woodstock) to 0.
>
> **Owner decision 2026-12-06 (wording):** on the way the headline is
> option A, `You have 14 min` (owner: "A: You have 14 min"), with one line
> under it such as `On track · 5 min to spare` or the `Can't walk to the
> 5:20 ferry in time` note and the next boat. This settles owner question
> 10 and live-activity.md's wording decisions 2 and 3 together; B
> (`Be there by`) and C (`5 min to spare`) are not built. On the track the
> buoy is "be there by" (the green line) and the pier is departure (the
> red line), the same on the app screen and the Lock Screen.
>
> **DRAFT, revision 2, 2026-12-06. Nothing on this page is built or
> approved.** It turns the owner's direction of 2026-12-06 into a spec to
> build from, fixtures first ([Fixture plan](#fixtures-servicefixturesbuildmjs-first-by-hand)).
> It replaces the planned `auto-direction.md`: automatic direction is
> [section 2](#2-direction) here. Choices marked **(recommended)** wait for
> the owner under [Owner questions](#owner-questions). Every tuning number
> is UNVERIFIED until fixtures pin it and real use confirms it. Numbers from
> the geometry research were run on the beta travel table
> `tt-261205-b30d9b2a` and are UNVERIFIED in the field.
>
> Revision 2 answers a review of revision 1 (3 blockers, 29 major and 23
> minor points). Every blocker and major point is fixed; the few that were
> narrowed or rejected say why under [Review notes](#review-notes). The
> biggest changes:
> - an **unset adjustment keeps travel-time.md's approved rule** (location
>   never makes a leave-by later than the typed one), so migrated riders'
>   answers don't move until they opt in;
> - more time than your usual time needs a **firm** band (a ≤ 30 m fix that
>   agrees with one at least 20 s older), only **while it's current**, and
>   never below a floor that keeps the fix-age pad and your parking;
> - **at the terminal** the boat in front of you is the answer;
> - close pairs (Woodstock) need **two picks** before location shows a dock;
> - on the way, the app draws **live-activity.md's `liveContent`**, so the
>   phone and the Lock Screen say the same words;
> - the migration **dual-writes** the old keys, never reuses a key with a
>   new shape, and is pinned by fixtures;
> - the build order is **additive**, one platform at a time.

Rules on this page follow [leave-time.md](leave-time.md) and
[travel-time.md](travel-time.md): instants, the injected clock, the board's
time zone, engine strings pinned by [`service/fixtures/`](../../service/fixtures/README.md).
If prose and fixtures disagree, the fixtures win.

The owner, 2026-12-06:

1. "i want the apps to auto pick the correct direction towards based on the
   current GPS based on which terminal I'm closest too. so if I'm at work I
   see the ferry terminal and if I'm at home I see my local terminal."
2. Later the same day (summarised from a voice note): no "name your
   commute" setting, because it "needs to be a little bit more dynamic".
   The app estimates the time to the terminal from where you are, and the
   setting becomes a personal adjustment of a minute or a few, plus for
   what the estimate can't see (the office elevator, security), minus when
   the conservative estimate is too long ("it only takes me 10 minutes to
   walk to the ferry, but we're conservative and estimated 15"). At the
   office he wants to glance at the next boats, with when to leave for each
   and when he'd arrive, so they can tell someone picking them up when to come. On
   the way the words may flip: "you have this many minutes to get to the
   ferry", ahead of or behind the estimate. "Keep this simple for this
   initial release."

## In one paragraph

A rider sets up **one route**: their home terminal and the other end. There
are no names, days or windows. Each terminal has a way of getting there, a
usual time (used whenever there's no estimate) and an optional
**adjustment**. With location on, the app shows the route from the end the
rider is **plainly nearer** (a pure rule over the bundled travel table, held
in memory, two picks before a close pair changes), and at a terminal it
shows the boats leaving from right there. Without a decision it falls back
to time of day: from home before noon, towards home from noon until the last
boat home has left (and at least until 8 PM). A flip wins for the visit and,
below location, until time of day would change. Once the rider sets an
adjustment, the leave-by comes from the estimate from here plus the
adjustment, floored so it keeps every pad; until then location only ever
moves a leave-by earlier, as approved. Every row also shows when the boat
**arrives** (`leave 5:00 · arrives 5:45`). On the way (a trip the rider
starts), the app shows the same words as the Live Activity (`On track for
the 5:20 ferry`, `Arrives 5:45`). Nothing about where the rider is is stored
or sent.

## The v1 cut, by use case

The owner asked to "keep this simple for this initial release". v1 is four
pieces, each tied to one of the owner's use cases, built in this order:

| | Piece | Use case it serves | Depends on |
|---|---|---|---|
| a | **Arrival** on every row, and the boat you're on until it arrives ([section 4](#4-the-office-glance-leave-and-arrive-for-each-boat)) | at the office, telling someone picking them up when to come | nothing; ships first |
| b | **Your route**, the **location-picked direction** (and "at the terminal"), and the **adjustment** ([sections 1–3](#1-the-rider-model)) | the original request; "it only takes me 10 minutes"; the office elevator | travel-time.md's table and location UI |
| c | **On the way**, only through live-activity.md's one engine function ([section 5](#5-on-the-way)) | "did I leave too late?", and whether to let the person picking them up know | live-activity.md |
| d | **The break line** (`After this one, none until 10:26`) ([section 6](#6-woodstock-do-i-wrap-up-quickly)) | Woodstock: "do I wrap up quickly?" | nothing |

Moved out of this page, to where they belong:

- the in-app track's marks on the way: the in-app panel draws live-activity.md's
  `progress`, exactly as its Lock Screen bar does (its owner decision 4);
- on-the-way wording options: one joint question with live-activity.md
  ([owner question 10](#owner-questions));
- arrivals inside plan-ahead's block, its captions and its composition
  rules: amendments to the plan-ahead draft ([Docs to amend](#docs-to-amend-at-build-time));
- engine tuning (the nearer rule, hysteresis, thresholds): settled by
  fixtures and probes, not owner questions ([Tuning](#tuning-settled-by-fixtures-and-probes)).

## What changes, in one table

| # | Change | Where |
|---|---|---|
| 1 | Commutes (name, days, two windows, per-window minutes) become **your route** (a home terminal and the other end) and settings **per terminal** | settings, migration |
| 2 | Location picks the direction: the route's nearer end is FROM, and a terminal the rider stands at decides at once (two picks on a close pair) | engine (`atTerminal`, `nearerEnd`, `endHold`, `chooseRouteDirection`) |
| 3 | Without location: time of day, split at noon and at the last homeward departure (at least 8 PM) | engine |
| 4 | A manual flip wins for the visit, then stays below location until time of day would change | engine |
| 5 | A set adjustment: basis = estimate + adjustment, floored with every pad; below your usual time only from a firm, current band | engine (`holdCandidate`, `holdBasis`) |
| 6 | At the terminal: `Departs in 8 min` / `You're at the terminal · 5:20 ferry` | engine (new answer state `atTerminal`) |
| 7 | Rows and the timetable show `arrives 5:45`; the boat you're on stays as `departed · arrives 5:45` until it arrives | engine (`arrivalLabel`, rows) |
| 8 | A primary followed by a break says `After this one, none until 10:26` | engine (`breakAfter`, `text.next`) |
| 9 | On the way, the in-app panel draws live-activity.md's `liveContent`; a main-screen `On my way` in WhenBoat | engine (live-activity.md), platforms |
| 10 | The routine heads-up is retired | platforms |

## Owner decisions this page applies (owner decision 2026-12-06)

Every doc changed by this page carries the label **"owner decision
2026-12-06"**. Each reversal is kept as narrow as it can be.

| Approved rule today | Where | Now |
|---|---|---|
| "Location never picks the direction" / "never flips the direction and never changes captions or `inWindow`" | travel-time.md "Other end" and "Interactions: Commutes" | Location picks the FROM end of **your route** and of Woodstock's pair, in memory only. Never for a browsed pair, never during a trip, never on the web board in v1. |
| "Location **never makes a leave-by later than the typed one**" | travel-time.md "Goal", "The basis and the hold", "Why this is conservative", decision 8 | Unchanged while a terminal's adjustment is **unset** (every migrated terminal). Once the rider sets one, a **firm, current** band may give a leave-by later than the usual time, for sailings within the 90-minute horizon, never below the floor. At the terminal the answer has no leave-by (`Departs in 8 min`). |
| The hold: "within a visit a sailing's leave-by only moves earlier" | travel-time.md "The basis and the hold" | Two pinned exceptions: the first band-based value replaces the typed fallback, and a firm band **plainly closer** than the held one replaces it (all riders). |
| The other-end rule: reach classes suppressed at the route's other terminal | travel-time.md "Per sailing" | Generalised to **any other terminal** the rider stands at, and at the FROM terminal itself the answer becomes "at the terminal". |
| "Commute: home and work terminals, ISO days, morning and evening windows" | leave-time.md "Direction" | No windows or days. One route with a home end. |
| The routine heads-up (one per window, in window) | leave-time.md "Direction"; `HeadsUp.swift`, `HeadsUp.kt` | Retired in v1 ([Routine heads-up](#routine-heads-up-retired-in-v1)). |
| Woodstock: the remembered direction is what shows | woodstock.md "Direction switch" | Still remembered from taps; location shows the dock you're plainly nearer, in memory, with a small `NEAR YOU` (owner question 6). |

Everything else in travel-time.md stays as approved: the table, the lookup
(it gains three output fields), the constants, reach classes and "can't",
the horizon, the hold's lifetime, the reminder sheet's rule, the
typed-only surfaces, and what is stored.

## 1. The rider model

### What the rider sets up

WhenBoat Settings, `Your route` (replaces `Commutes`). Labels are UI labels
(owner copy):

| Setting | Stored | Default | Used for |
|---|---|---|---|
| `Home terminal` | `route.home` (terminal id) | none | time-of-day fallback, the place word `home`, plan-ahead's "from home" |
| `Other end` | `route.other` (terminal id) | none | the route's other end; place word `work` |
| per terminal: `Getting there` | `terminals[id].mode`: `walk`, `drive`, `bike`, `transit`, `other` | `walk` | which travel table, the footnote's mode word |
| per terminal: `Usual time` (label owner copy, for example `Without location`) | `terminals[id].usualMinutes` (drive: parking included) | 10 | `T`: every surface and moment with no estimate ([Without a band](#without-a-band-your-usual-time)) |
| per drive terminal: `Parking and walk to the gate` | `terminals[id].parkingMinutes` (the part of `usualMinutes` that is parking), null = the table's | null | the footnote's parking segment, the band's parking and the floor. One number: travel-time.md's global row stays only as the browse default |
| per terminal: `Faster or slower` (the adjustment) | `terminals[id].adjustMinutes`: null (**not set**) or −15…+30 (UNVERIFIED range; the engine clamps) | **null** | with location on, `walk` and `drive` only ([The adjustment](#the-adjustment)) |
| `Margin` | `routeMarginMinutes` | 5 | your route's leave-bys and "be there by" on the way |
| `Estimate from my location` | the existing switch | off | estimates and the direction (rename: owner question 12) |

- A rider who never opens the per-terminal rows gets walk, 10 min, no
  adjustment and 5 min margin: today's browsing default.
- **Per-terminal entries apply to every route from that terminal**, your
  route and browsed pairs alike: its mode, usual time, parking and
  adjustment. Never its margin or place word: a browsed pair keeps today's
  browse margin and `Leave by` (owner question 13). A terminal without an
  entry uses the browse settings, as today (`10 min to the terminal + 5 min
  margin`). Woodstock's dock times are exactly such entries.
- `ownMinutes` (travel-time.md's plan flag) now means "the FROM terminal
  has its own entry".
- **How the two numbers read** (the review found them confusing):
  - `Usual time` says what it's for: its footer names the surfaces that use
    it (no location, widgets, the watch, Siri, other days, an armed alert).
  - The adjustment row shows its effect when a band is held, from the same
    engine numbers: `From here now: 21 min → 12 min` (floored: `21 min →
    14 min, at least 14 min walk`). Without a band, one plain sentence: "Adds
    to WhenBoat's estimate from where you are. Faster: take minutes off.
    Slower, or an elevator: add them." (owner copy; written for pace, the
    common case).
  - The band footnote, and the reminder sheet's band caption, open that
    stepper (`Faster or slower than this?`, a UI label).
  - Until the rider sets it, the row reads `Not set` and its footer says
    WhenBoat never gives less time than the usual time.
- Validation (engine, pinned): `Pick two different terminals` when home and
  the other end are the same. The pickers offer only pairs with service.

### Getting started

- **No route set** (a fresh install): exactly today's browsing (the
  persisted browse pair, `BROWSING`, 10 + 5). The route block offers `Make
  this my route` (UI label, owner copy), which asks which end is home.
- `Make this my route` ends with **one** choice, never a main-screen nag
  (owner copy):
  - `Use my location`: turns the switch on (the When In Use prompt comes
    from this tap) and sets both route terminals' adjustment to 0 where
    unset, so the estimate leads;
  - `Set how I get there`: opens the two terminal rows (way of getting
    there and usual time); the adjustment stays unset.
- `Make this my route` is an **explicit open** of the direction on screen
  ([precedence](#precedence)), so setting the route after noon doesn't flip
  the screen (`make-route-after-noon-keeps-shown`).

### Home

Home stays, as a mark on one end and nothing more. It drives:

- the time-of-day fallback ([Time of day](#time-of-day-no-location));
- the place words: from the home terminal `Leave home by …`, from the other
  end `Leave work by …`, from a band `Leave here by …`. A web rider's custom
  place label is kept per end (`route.homeLabel`, `route.otherLabel`;
  empty means `Leave by`, as today);
- plan-ahead's block header (`Tomorrow morning · from home`).

There is no `work` setting. `work` is only the default place word for the
other end.

### One route in v1

- v1 has exactly one route. Another pair is browsed, as today, and `Back to
  your route` returns to it (UI label).
- Several routes, with location choosing among them, are
  [deferred](#deferred). The single route is what makes "the nearer end"
  well defined.

### Stored shape (new keys only)

A changed shape never reuses an old key: an older build decoding a new
shape under an old key throws, and both apps then start over (Apple
`SettingsCodec.decode` returns `UserSettings()`; Android's
`ReplaceFileCorruptionHandler { AppSettings() }` rewrites the file with
defaults). New keys are decoded tolerantly (`try?` on Apple, as
`browseTravelMode` already is; optional with defaults on Android and the
web).

```
route              = { region, operatorId | null, home, other, homeLabel | null, otherLabel | null } | null
terminals          = { [terminalId]: { mode, usualMinutes, parkingMinutes | null, adjustMinutes | null,
                                       walk: { samplesSeconds[], pathMeters | null, paceKmh | null } | null } }
routeMarginMinutes = whole minutes
manualPick         = { from, setAt, until | null } | null          (the stored flip; never the old override keys)
legacy (passthrough, one release): commutes, defaultCommuteId, the heads-up flag
```

`region` and `operatorId` carry Apple's `Route.region` and Android's
`CommuteSettings.region`/`operatorId`, which Golden Gate Ferry will need.

### Migration from commutes

A pure engine function, `routeFromCommutes(legacy) → { route, terminals,
routeMarginMinutes, dropped, notes }`, pinned by fixtures
([fixture C](#c-direction-and-migration-new-files)), so Apple, Android and
the web board migrate identically. Its input is one platform-neutral shape,
`LegacyCommuteSettings`: every commute with both legs (typed minutes, the
parking split, place label, margin, mode, walk helpers), the default id
(absent on Apple and Android, nullable on the web), the browse settings,
Woodstock's per-dock minutes, Apple's direction-tagged walk samples, the
heads-up flag and the feed's retired ids. No time zone.

Each platform calls it from its settings migration, numbered **on top of
travel-time.md's** steps (Android's v5 and the web's `PREFS_SCHEMA` 4, in
the repo since the location estimate of 2026-12-06): Apple schema 2 → 3,
Android v5 → v6, the web's prefs 4 → 5.

| Today | Becomes |
|---|---|
| the default commute (Apple and Android: `defaultCommuteId`, else the first) | `route`: `home` = `commute.home`, `other` = `commute.work`, `region`, `operatorId` |
| web `defaultCommuteId = null` (commutes saved, none default) | no route (the board keeps showing the last route); terminals still migrate |
| morning leg: mode, total minutes, parking split | `terminals[home]`: `mode`, `usualMinutes` = the total (Android `WindowSettings.totalAccessMinutes`), `parkingMinutes` = the parking part when the leg stored one (Android `includesParkingAndWalk = false` with `parkingAndWalkMinutes`; web `parkingAndWalkMinutes`), else null. So the footnote keeps ` + 7 min parking` and the band keeps the rider's parking |
| evening leg | `terminals[other]`, the same way |
| the two legs' margins | `routeMarginMinutes` = the larger (no route leave-by gets later) |
| `placeLabel` per leg (web: free text, up to 24 characters) | `route.homeLabel`, `route.otherLabel` |
| adjustment | **null** for every terminal (not set: the approved rule keeps applying) |
| Android `walkSamplesSeconds`, `walkPathMeters`, `walkPaceKmh` (per leg) | `terminals[id].walk` for that leg's terminal |
| Apple `walkSamples` (tagged by `Direction`, not by commute) | the home or other terminal's `walk` **only when there is exactly one commute**; otherwise dropped and listed |
| other commutes, in list order | each leg fills `terminals[id]` for a terminal not set yet (the default commute first), so a second commute's 25-minute drive to Oakland still applies when that pair is browsed |
| Woodstock `accessMinutesByTerminal` (Apple), `minutesToTerminal` (Android) | `terminals[id]`: `usualMinutes`, mode from `browseTravelMode`, adjustment null |
| a terminal id the feed retired (`retired[].replacedBy`) | followed to its replacement, here and whenever per-terminal settings are read (the web already does this with `resolveRetired`) |
| commute `name`, `days`, window `start`/`end` | not read; kept in the legacy passthrough (below) and listed as dropped |
| `directionOverride` (Apple), `overrides` (Android), `wb:override` (web) | **deleted** by the migration; the new flip is `manualPick` |
| the heads-up flag (`routineHeadsUp`, `headsUp`) | kept stored but unused for one release; a rider who had it on gets a one-time note |
| `browseRoute`, `browsing`, browse minutes, mode, margin, parking; web `wb:route` | unchanged |

What riders see change after migration, with location **off**:

- **The direction rule changes**, because the windows are gone. With the
  default windows (morning ends 10:00, evening ends 19:30), the app showed
  EVENING from 10:00 to 11:59 and now shows MORNING; from 19:30 until the
  last boat home (20:10 on board B0) it showed MORNING and now shows
  EVENING. A rider with a late morning window (for example 11:00–14:00)
  now sees towards home at 13:00. Owner question 1: accept it with a
  one-time note (recommended), or derive a hidden split from the old windows
  (pinned at the old boundaries either way: `migrated-old-window-boundaries`).
- A smaller route margin rises to the larger one.
- **Browsed pairs from a route terminal** now use that terminal's usual
  time, mode and parking (the rider's own number for that terminal), not
  the browse minutes: browsing Seaplane → Oakland with a 5-minute walk to
  Seaplane and browse 10 + 8 goes from 10 + 8 to 5 + 8 (the browse margin
  stays). Pinned (`migration-browse-from-route-terminal`); owner question 13.
- Riders with several commutes keep one route. Few can have more: the first
  TestFlight builds went to Beta App Review on 2026-12-06 ([release
  checklist](../release/checklist.md)), but the **web board** has been
  public since 2026-12-06 and allows up to 8 commutes, so the note applies
  there too.

With location **on**, a migrated rider's estimates follow the approved rule:
every terminal's adjustment is unset, so no leave-by is later than the typed
one (`commute-own-minutes-fit` still gives 15). What does change for every
rider with location on: the direction, the answer at the terminal (which has
no leave-by), a firm band plainly closer than the held one replacing it (never
below `T` while unset), and no reach classes at another terminal.

**Dual write and downgrades.** All three stores rewrite the whole object
from their typed model, so a key the model doesn't know disappears at the
first save. "Old keys stay for one release" therefore needs code:

- Each model keeps `commutes` and `defaultCommuteId` as a **legacy
  passthrough** for at least one release. On every save, the default (or
  first) commute is rewritten from the route: its ends, each leg's mode,
  minutes, parking split, margin and place label. Its name, days and
  windows stay as migrated; other commutes are untouched. A route made
  fresh writes a one-element commute with today's default windows.
- The migration is triggered by **content**, not only by the schema
  number: "no `route` AND a legacy commute present" migrates, and running
  it twice changes nothing. So downgrade → save → upgrade migrates again
  even though an old Apple build re-encodes `schemaVersion: 3`.
- A web tab opened before a deploy (or a `wrangler rollback`) reloads
  prefs through the old `sanitize` on its `storage` event and drops the
  route keys, but keeps `commutes`, so the redeployed step migrates again.
- A later step ([build order](#9-build-order) step 9) deletes the legacy
  keys after the grace release.
- Tests on each platform, both directions: a new build reading old shapes
  (including an old-shape override), and the previous build's decoder
  reading a new blob, with every other setting intact. Extend Android's
  `aNewerFileKeepsWhatThisBuildUnderstands`, the web's "a newer schema is
  read best-effort", and add an Apple schema-2 decoder test on a schema-3
  blob. Plus a whole-chain test (v1 → current) and a test that every
  version from 1 to current has a step (a missing Android step calls
  `error(...)`, which becomes a `CorruptionException` and wipes the file;
  a missing web step returns `defaultPrefs()`).

**References the OS holds** (outside the settings blob, so the migration
can't reach them):

| Reference | Today | v1 |
|---|---|---|
| Apple `WhenToLeaveIntent` `@Parameter commute: CommuteEntity?`, resolved by `CommuteQuery` | a commute id in saved Shortcuts | kept one release, deprecated: any id (stale included) resolves to your route; then removed |
| App Shortcuts phrase "Flip my commute in WhenBoat"; `SwitchDirectionIntent` "until the current commute window ends" | commute words | new phrases and description (owner copy); the old phrase kept one release where the platform allows (UNVERIFIED) |
| Android static shortcuts `morning` / `evening` → `whenboat://commute/{morning,evening}`, with Assistant `OPEN_APP_FEATURE` names | pinned copies are disabled if the ids go | **ids and links kept**, redefined as manual picks "from home" / "towards home"; only the labels change |
| Android widget link `whenboat://board?from&to&commute=<id>` (`isAutomaticCommuteRoute`); Apple widget link `whenboat://commute` | open the automatic commute | open **your route**, not a manual pick, so location still decides; the new widget link carries `route=1` |
| a plain `board?from&to` or share link naming your route's pair | browse | a manual pick of that direction (an explicit open) |

Covered by `DeepLinkTest`, `ShortcutsTest` and an intent test with a stale
commute id.

### Routine heads-up: retired in v1

The routine heads-up (`HeadsUpPlanner`, `HeadsUp.kt`) fires ten minutes
before the first catchable boat once a commute window opens, on commute
days, only in window. Without windows and days it has nothing to plan from.

- **v1 (recommended): retire it.** It was off by default, so every stored
  `true` was the rider's choice: they get a one-time note. One-off leave
  alerts (`Remind me to leave`) are unchanged and cover a chosen boat.
- **A shim for one release:**
  - Apple: keep the `routine|` identifier prefix as a constant (today it
    lives on `HeadsUpPlanner`, which goes; `ReminderScheduler.deliver` and
    `removeAll` use it too) and remove pending `routine|` requests at
    launch, on scene activation and in background refresh. Pending requests
    are planned up to two days ahead (`lookaheadDays = 2`), so a rider who
    updates and doesn't open the app would otherwise still get them.
  - Android: the heads-up is one `AlarmManager` alarm
    (`setAndAllowWhileIdle`, requestCode 1, action
    `dev.whenboat.app.action.HEADS_UP`, data `whenboat-headsup://live|demo`),
    not scheduled work. Cancel it with an identical `PendingIntent` from
    `SystemEventsReceiver` (`MY_PACKAGE_REPLACED`) and at app start, keep
    `ACTION_HEADS_UP` as a no-op, and `deleteNotificationChannel("heads_up")`
    (Channels.kt today says "never deleted": amend it).
  - Both: keep handling taps on heads-ups already delivered (Apple's
    `sailingId` userInfo, Android's sailing link).
  - Replace `HeadsUpTest` with a test that the cleanup cancels everything.
- The alternative (keep it with hidden windows) keeps the settings the owner
  asked to remove. A replacement, "every weekday, alert me for the 5:20", is
  [deferred](#deferred).
- `web/src/pages/apps.astro` still advertises "Commute notifications …
  inside your morning and evening windows": change it in the same release.

## 2. Direction

### Precedence

The direction is one pure engine function, `chooseRouteDirection(input)`.
The first rule that applies wins:

1. **Trip.** While a trip is active ([live-activity.md](live-activity.md)),
   the route runs from the trip's terminal. Location never changes the
   direction during a trip.
2. **Manual, this visit.** A flip, a Woodstock tap, or an explicit open of a
   direction (the route picker, a share link or plain `board?from&to` naming
   your route's pair, a notification for a sailing, Android's `morning` /
   `evening` shortcuts, `Make this my route`), made during this visit.
3. **Located.** The end from `atTerminal` / `nearerEnd` through `endHold`
   (in memory). Your route and Woodstock's pair only.
4. **Manual, an earlier visit,** until its `until`. So with location off,
   or where location can't decide (a home between two terminals), a flip
   lasts until time of day would change, as today's lasted until the window
   end; a real relocation still wins.
5. **Fallback.** Your route: time of day. Woodstock: the remembered
   direction (taps only), else `Towards Oakland`.

A widget tap, `whenboat://commute` and `board?…&commute=…` open **your
route** and are not manual picks. A browsed pair never goes through this
function: it shows as picked, with `BROWSING`, and its flip swaps it as
today (owner question 13).

### The function

```
chooseRouteDirection({
  ends:           [first, second]            your route: [home, other]; Woodstock: [alameda-bohol-circle, jack-london-water-shuttle]
  home:           terminal id | null         null for Woodstock
  remembered:     terminal id | null         Woodstock's remembered FROM (taps only); null for your route
  timeZone, now
  homeward:       { today: Homeward, previous: Homeward } | null       null for Woodstock
                  Homeward = { at: instant } | "none" | "unknown"      lastHomewardDeparture for today's and yesterday's service dates
  visitStartedAt: instant | null             when the main screen last became visible; null on surfaces with no visit
  trip:           { from } | null
  manual:         { from, setAt, until | null } | null
  located:        { end, confirmed, demo: { table, location } } | null     endHold's end, when its pair is this route's
}) → {
  from, to,
  source:          trip | manual | located | timeOfDay | remembered
  caption, spokenCaption                     engine strings (null for none)
  timeOfDay:       terminal id | null        what time of day alone would pick (your route only)
  manualExpiresAt: instant | null
  nextChange:      instant | null            the next instant the time-of-day fallback or a manual pick may change
}
```

- Pure, with the injected `now`. Operator time zone throughout, so a phone
  in New York still splits at noon Pacific. Noon, midnight and `until` come
  from terminal-local **dates**, never "+ 24 h" (pinned across both DST
  changes).
- `to` is the other end. `from` is always one of `ends`; a `located.end`,
  `manual.from` or `trip.from` that isn't one of them is ignored.
- The platform runs it **before** it resolves the route, so the travel band
  is looked up to the chosen FROM terminal.
- The old `chooseDirection(commute, now, override)` stays beside it until
  the cleanup step ([build order](#9-build-order)).

### Time of day (no location)

For your route:

```
lastHomewardDeparture(board(other → home), serviceDate) → Homeward
  "unknown"  the date's status is notCovered or unknown (expired, not yet synced): missing data is never "no boat"
  "none"     the date's status is noService, or service with zero usable homeward sailings
  { at }     the latest scheduledDeparture among sailings with that serviceDate whose boarding and alighting aren't none
             (status and predictions are ignored, so realtime never moves the direction; a stay-aboard
             through trip and an after-midnight trip on that service date count)

noon         = 12:00 on today's terminal-local date                         (UNVERIFIED tuning)
eveningFloor = 20:00 on today's terminal-local date                         (UNVERIFIED tuning; owner question 3)
H            = homeward.today = "unknown" → the next terminal-local midnight
               homeward.today = "none"    → noon                            (towards home never applies today)
               { at }                     → max(at, eveningFloor)            (no midnight cap)
carry        = homeward.previous = { at } AND now < at ? at : none          (yesterday's service date's last boat, after midnight)
towardsHome  = (noon ≤ now < H) OR carry ≠ none
timeOfDay    = towardsHome ? other : home                                   (as the FROM terminal)
nextChange   = the first of carry, noon, H, tomorrow's noon that is after now
```

- At midday at the office, and through a late evening of work, the screen
  shows the trip home. After the last boat home has left (and from 8 PM),
  it shows tomorrow morning's trip from home.
- **After midnight**, the last boat home of yesterday's service date still
  shows: a Friday-service through trip SF 00:05 (GTFS 24:05) → Main Street
  Alameda 00:40 keeps `EVENING` until 00:05:00.000, on the screen and on
  every typed surface (`homeward-after-midnight-carries`).
- **An early last boat** (a holiday timetable ending at 3:00 PM) keeps the
  evening view until 8 PM, where `No more boats today · Last boat today was
  3:00 PM` is the stranded signal (`early-last-boat-keeps-evening`).
- **Missing data** (today `notCovered` or `unknown`) shows towards home from
  noon to midnight, never "no boat today" (`homeward-not-covered`).
- At 9 AM at the office without location, the screen and every widget show
  `MORNING` from home until noon: the noon split is what typed-only surfaces
  can do (owner question 3).
- This replaces today's `autoDirection` (evening when `morning.end ≤ t <
  evening.end`) and plan-ahead's draft evening hold, which this generalises
  (the same "until the last evening boat" idea, with departure instead of
  leave-by so it needs no minutes).

### A manual pick

```
until   (set at flip time) = timeOfDay's nextChange at setAt     your route
                           = null                                Woodstock
live    ⇔ until = null OR now < until
thisVisit ⇔ live AND (visitStartedAt = null OR visitStartedAt ≤ setAt + 15 min)
```

- **This visit** beats location (precedence 2); an **earlier visit** sits
  below location but above time of day (precedence 4). A quick hide and show
  within 15 minutes of the pick (`HOLD_KEEP_MINUTES`, as travel-time's hold)
  is still this visit.
- **Flipping back** to what would show without a manual pick clears it.
- `flipDirection(input, { from }) → { manual, store, remember }` is pure,
  and covers an explicit open too:
  - `manual` = `{ from, setAt: now, until }`, or null when the flip returns
    to the non-manual direction;
  - `store` (your route) is true only when the new `from` differs from
    `timeOfDay`. After **every** flip the platform sets `manualPick :=
    store ? manual : null`. So `store: false` always means "no stored flip":
    either the flip was cleared, or it lives in memory only because storing
    it would record which end location had picked;
  - `remember` (Woodstock) is the tapped FROM, written to the remembered
    direction as today. It records a tap, never a position.
- `manualPick` carries `setAt`, so after a relaunch the app can tell it's
  from an earlier visit. Widgets, the watch and intents read it until its
  `until`; when it expires, the app clears it.
- Caption: `YOUR CHOICE`. There's no time in it.

### At a terminal: `atTerminal`

The beta table has 254 (no estimate) at the gate cells of five of its eleven
terminals (walk: Bohol Circle, Main Street Alameda, Mare Island, Oakland;
drive: Harbor Bay), so "at the terminal" can't rest on bands alone. A pure,
cell-free test, run on every fix:

```
atTerminal(table, fix, now) → terminal id | null
  null unless the fix passes nearerEnd's gates (noFix, future, stale, moving) and accuracyMeters ≤ 30
  for each terminal t in the table:  m(t) = max(0, floorDiv(crowMm(t), 1000) − r)     crowMm to t's nearest walk point, as travelBand
  the one terminal with the smallest m(t) ≤ 100 (UNVERIFIED tuning); a tie → null
```

- At ≤ 30 m that's within about 160 m of a gate. Its effect on the
  research's measured pick rates is UNVERIFIED: re-run the research grid
  with it before build.
- At the route's FROM terminal it feeds "at the terminal" in the answer
  ([section 3](#at-the-terminal)); at a route end it decides the direction;
  at **any other** terminal it makes the direction undecided and suppresses
  reach classes ([Other terminals](#other-terminals)).

### From location: `nearerEnd`

The geometry research compared five rules over 1.76 million land fixes on
the beta table and recommends this one (`FINAL`): 0 disagreements with the
walk table, 90.1% of land fixes inside the walk grids decided over all 12
pairs, and abstention where the answer is genuinely unclear (UNVERIFIED in
the field). Revision 2 adds the grant, the terminal step (0), the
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
  Richmond still abstains (31 > 30). All UNVERIFIED in the field.
- **254 at the docks.** Skipping 254 unless it's the fix's own cell lets the
  walk step decide near those docks; at a 254 gate cell the terminal step,
  the drive step or the line decides.
- **Integer arithmetic only**, as in travel-time.md. The line step runs only
  inside a drive grid, which keeps `dx² + dy²` below about 7.2 × 10¹⁵ for
  the region's longest pair (35.7 km) plus 20 km: under 2^53. If drive
  coverage grows past ±25 km (travel-time owner decision 6), revisit this.
- **Mode-independent.** It never uses the shown terminal's mode, parking or
  plan. A bike or transit rider gets a direction too.
- **Approximate location never picks a direction**, by grant, not by the
  reported accuracy (an obfuscated position could report ≤ 750 m;
  UNVERIFIED on Android). The Settings footer says direction needs Precise
  Location (owner copy). With 1–3 km accuracy the 2× line test can't pass
  for 10–14 km cross-bay pairs anyway; a different rule for that is
  [deferred](#deferred).

What the research measured with `FINAL` (beta table, UNVERIFIED; steps 0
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
on both platforms is UNVERIFIED. The research simulated only "30 m reported,
3× worse" jumps (0 wrong first picks for Woodstock, 10 of 2,806 for Main
Street–Oakland); bigger jumps are UNVERIFIED, which is why close pairs need
two picks (below).

### Hysteresis: `endHold`

One-shot fixes jitter. Without a hold, the research saw the screen change in
up to 22.7% of visits on close pairs; with the hold, 0–0.47%. Revision 2
adds the close-pair wait, per-visit confirmation and the demo split.

```
EndHold = { pair: {a, b} (unordered), end: id | null, lastAt, confirmed, challenger: { end, at } | null,
            demo: { table, location } }
          end = null with a challenger means a close-pair pick waiting for its second

endHold(held, call) → EndHold | null          call = { event: "show", now } | { event: "pick", pair, result: NearerEnd }
  current = held when held.pair is call's pair, else null
```

| held | event | condition | new held |
|---|---|---|---|
| any | show | `now > current.lastAt + 15 min`, or the end is null | none |
| any | show | otherwise | `confirmed := false`, `challenger := null` |
| any | pick | `result.end = null` and `off` says nothing about where you are (`noFix`, `future`, `stale`, `moving`, `rough`, `approximate`, `denied`, `noTable`) | unchanged, challenger included |
| any | pick | `result.end = null`, `off` about where you are (`outOfArea`, `onWater`, `walkTie`, `lineClose`, `far`, `atOther`) | end kept, `challenger := null` |
| any | pick | `result.close` and not `result.precise` | unchanged (an imprecise close-pair pick counts for nothing) |
| none | pick e | not close | `{ e, lastAt: obs, confirmed: true }` (applies at once) |
| none | pick e | close | `{ end: null, challenger: { e, obs } }` (waits) |
| end null, challenger c | pick e | `e = c.end` and `obs ≥ c.at + 20 s` | `{ e, lastAt: obs, confirmed: true }` |
| end null, challenger c | pick e | otherwise | challenger `{ e, obs }` (the same end too soon: unchanged) |
| end x | pick x | | `lastAt = max(lastAt, obs)`, `confirmed: true`, `challenger := null` |
| end x, not confirmed | pick e ≠ x | not close | `{ e, lastAt: obs, confirmed: true }` (a carried end gives way at once) |
| end x, not confirmed | pick e ≠ x | close | `{ end: null, challenger: { e, obs } }` (the carried end is dropped; the new one waits) |
| end x, confirmed | pick e ≠ x | no challenger for e | challenger `{ e, obs }` |
| end x, confirmed | pick e ≠ x | challenger for e, `obs < c.at + 20 s` | unchanged (the same or a too-close fix counts once) |
| end x, confirmed | pick e ≠ x | challenger for e, `obs ≥ c.at + 20 s` | `{ e, lastAt: obs, confirmed: true }` (switch) |

- `demo` is taken from the latest pick that has an end, on every such pick,
  so a demo hold confirmed by a real fix shows no demo marker.
- **Cross-bay pairs** keep "the first pick of a visit applies at once": the
  ends are at least 8.6 km apart and the line needs 2×.
- **Close pairs** (`close`: inside both walk grids) need two precise picks
  of the same end at least 20 s apart before location shows a dock, and
  again to switch. A Wi-Fi fix at the water's edge can be confidently
  wrong: a rider at the Jack London dock with a fix reported at 20 m on the
  Alameda shore (the estuary is about 300 m wide) would otherwise see
  `Towards Oakland` for a boat from the far side.
- **A new visit** marks the held end unconfirmed. The first decisive pick of
  the new visit confirms it or replaces it (two picks on a close pair), and
  a `none` keeps it. So a rider who rode from Jack London to Alameda Landing
  and reopens at 14:14 sees the Bohol dock after that fix, not after 75 s.
- In memory only, with the travel hold's lifetime: dropped by a show more
  than 15 minutes after its last confirming fix, the switch going off,
  Reset, a change of pair, and process death. Never restored.
- `located` for `chooseRouteDirection` is `{ end, confirmed, demo }` when
  `end ≠ null`, else null.
- **A confirming fix.** When a pick is waiting (a close-pair first pick or a
  challenger), the platform takes one more one-shot fix 20 s later while the
  main screen is visible, so a switch takes about 20 s, not the 75 s
  refresh. Still When In Use, still one-shot.

### Woodstock's switch

- The switch's selected half is `chooseRouteDirection`'s `from`
  (`alameda-bohol-circle` is `Towards Oakland`).
- With location on and a good fix, it shows the dock you're plainly nearer:
  shopping near Alameda Landing **outdoors** shows `Towards Oakland`.
  Indoors in a large store the fix may be too coarse (the research decides
  84–89% of fixes within 1 km only at 5–65 m; indoor accuracy in a big store
  is UNVERIFIED), and then the switch shows the remembered direction,
  which is usually the trip out. Acceptance probe below.
- A small `NEAR YOU` label beside the switch when location picked the dock
  and confirmed it this visit (recommended, owner question 6), so a
  remembered pick reads differently from a located one. `DEMO LOCATION`
  for a demo fix or table.
- A tap wins for the visit and is remembered, as today. Widgets keep
  following the remembered direction (taps only).
- This also settles Android Woodstock's in-memory `browse`, which today
  survives backgrounding: a tap is now a manual pick with the visit rule.

### Showing a located direction (what must never persist)

A located FROM is shown **only through an in-memory route override**, never
by writing the route:

- Woodstock: `FixedPair.showing` (in memory), **never** `FixedPair.choosing`,
  which writes `settings.browseRoute` and `browseAccessMinutes` (App Group,
  iCloud and device backup) and would take the remembered dock's minutes as
  `T`. Android Woodstock: the same, never `setBrowse`.
- WhenBoat: a `transientRoute`-style override in the view model.
- Forbidden sinks for a located pair (the persistence source check scans
  for them, not only the `here` packages): `browseRoute`,
  `browseAccessMinutes`, `manualPick`, the web's `wb:route` and
  `history.replaceState(shareUrl)`, Android `SavedUi`, `SavedSheet` and
  `Screen.Timetable(from, to)` in `SavedStateHandle`, `NSUserActivity` /
  Handoff, Siri and Shortcuts donations, `Shortcuts.reportUsed`, recent-route
  lists and Spotlight.
- Android's `chosenByLocation` now means "**the direction or the sailing**
  was chosen by location": a sheet or `Screen.Timetable` opened on a located
  direction is dropped from `SavedUi` like a location-chosen sailing.
- Tests: after a located hold, settings and `SavedUi` are byte-identical to
  before (Apple, Android); the web board never runs `nearerEnd` in v1.

### When fixes are taken

travel-time.md's moments are unchanged (the toggle tap, the main screen
becoming visible, pull to refresh, the refresh before a band expires),
with these changes:

- A fix is taken whenever the switch is on and the shown route is your
  route or Woodstock's pair, **whatever the terminal's mode**. With `bike`,
  `transit` or `other`, only `atTerminal` and `nearerEnd` run, so those fixes
  are taken on show and pull to refresh only, never on the 75 s refresh.
  (Apple already takes a fix on show in a bike window; Android doesn't. This
  makes both the same.)
- **A confirming fix** 20 s after a fix whose band is precise but not yet
  agreeing and would lower the basis, or whose pick is waiting (above).
- **The first frame.** When the switch is on and no end is held, the route
  block is drawn after the first fix or 1 s, whichever comes first
  (UNVERIFIED tuning), so a quick glance doesn't read the wrong direction
  and then watch it cross-fade.
- A browsed pair takes fixes only for its band, as today.

Order on each fix: `atTerminal` and `nearerEnd` → `endHold` →
`chooseRouteDirection` → resolve the route → `travelBand` to FROM (and
`other`) → `holdBasis` → the answer.

### Captions (engine strings)

Above the route, joined with `FROM` by the existing layout
(`NEAR YOU · FROM`):

| Source | Caption | Spoken (lead of the route element) |
|---|---|---|
| located, confirmed this visit | `NEAR YOU` | `Near you` |
| located, carried from an earlier visit (not yet confirmed) | none (the route reads `FROM` alone) | none |
| located, from an injected fix or a synthetic table | `DEMO LOCATION` | `Demo location` |
| manual (either visit) | `YOUR CHOICE` | `Your choice` |
| trip | `ON YOUR WAY` | `On your way` |
| time of day, from home | `MORNING` | `Morning` |
| time of day, towards home | `EVENING` | `Evening` |
| browsed pair (unchanged constant) | `BROWSING` | `Browsing` |
| Woodstock | `NEAR YOU` / `DEMO LOCATION` beside the switch when located and confirmed (owner question 6), else none | the same |

- Same in h12 and h24: no times.
- Removed: `· AUTOMATIC`, `· UNTIL 7:30`, `· OUTSIDE COMMUTE HOURS`, and
  all five `validateCommute` messages.
- `NEAR YOU` shows whenever location decided and confirmed, even when time
  of day agrees, so the rider can tell location is working. It's never
  shown for an end the rider isn't plainly nearer now.

## 3. Travel time: WhenBoat's estimate plus your adjustment

### The adjustment

**One signed number per terminal**, in whole minutes, keyed by the FROM
terminal. It's the simplest choice that solves both examples in the
owner's direction:

- a rider whose office is near the SF terminal: `+3` on the SF terminal
  (elevator, security);
- "I'm faster than your 15": `−5` on whichever terminal that walk goes to.

One global number would add the office elevator at home. Per mode isn't
needed for either example. Per terminal also matches Woodstock's per-dock
times. Separate "overhead" and "pace" numbers are [deferred](#deferred):
one number mixes them, so the elevator's +3 still counts on the street
during a trip (owner question 5 has the example).

**Unset is not zero.** `adjustMinutes` is null until the rider sets it,
and every migrated terminal starts null:

- **null**: the approved rule. Location never makes the leave-by later than
  the usual time (`T` stays a floor). A rider who typed 15 because of the
  elevator keeps 15.
- **any number, 0 included**: estimate first. The basis is the estimate
  plus the adjustment, and a firm band may go below `T`.
- `Use my location` in [Getting started](#getting-started) sets 0 for both
  route terminals; otherwise only the rider's own edit sets it.
- The engine clamps a set value to −15…+30 (UNVERIFIED range), so a bad
  stored value can't erase the floor's meaning.

### The floor

`travelBand` (travel-time.md) gains one output, pinned in
`travel/cases.json` `lookup`:

```
walk:   floorMinutes = min(hi, lo + agePad + crossingDelayMinutes)
drive:  floorMinutes = min(hi, reach + parking + agePad + approachDelayMinutes)
```

The floor is everything the adjustment can't speak to: the fix's age, the
crossing delay and, for drive, the rider's own parking (drop-off is only in
`lo`, and `lo` alone has no parking). The adjustment only shortens the moving
part. Walk `lo` is 6 km/h over the shortest path from the accuracy disc.

| Case | Band | Old floor (`lo`) | Floor |
|---|---|---|---|
| walk, about 200 m from the gate, accuracy 10 m | 2–7 | 2 | 5 (a 200–250 m walk is about 3 min at 5 km/h) |
| walk from the office | 11–21 | 11 | 14 |
| "15, really 10" (estimate 15, real walk 10) | 7–15 | 7 | 10 |
| drive from a Park Street Alameda sample point, accuracy 20 m, parking 6 | 5–21 (reach 4) | 5 | 13 |

`travelBand` also exposes `precise` (accuracy ≤ 30 m) and `agrees` (an
agreeing previous band at least 20 s older, reach ±2), which it already
computes for `confident`.

### The candidate

```
T          = the FROM terminal's usual time (its entry, else the browse minutes; drive includes parking)
ownMinutes = the FROM terminal has its own entry
adj        = the FROM terminal's adjustment: null, or clamp(adjustMinutes, −15, +30)     (walk and drive; null otherwise)
firm(b)    = b.precise AND b.agrees                     (a ≤ 30 m fix that agrees with one at least 20 s older)
raw(b)     = adj = null ? b.hi : max(b.floorMinutes, b.hi + adj)

holdCandidate(b, T, adj, ownMinutes) → { minutes, source }
  adj = null:   minutes = (ownMinutes AND b.lo ≤ T ≤ b.hi) ? T : max(T, b.hi)        (travel-time.md's rule, unchanged)
                source  = minutes > T ? band : T
  adj ≠ null:   minutes = firm(b) ? raw(b) : max(T, raw(b))
                source  = firm(b) OR raw(b) > T ? band : T                        (an unfirm tie goes to T, as basis > T does today)
```

- `firm` replaces travel-time's `confident` for going below `T`.
  `confident` was designed for "can't": `agrees` alone makes a band
  confident, so two consistently wrong Wi-Fi fixes would give more time. A
  multipath jump in a downtown canyon that reports itself at 20 m is precise
  but alone, so it never gives more time either (`jump-first-fix-no-more-time`).
- Reach classes (`tight`, `cannot`) and their notes don't change and
  **never** use the adjustment: "can't" stays on the table's running bound.

### The hold

`holdBasis` (travel-time.md) keeps its lifetime and its idempotence. Its key
gains `adjust`, and the held value gains its `source`:

```
key  = { terminal, mode, T, adjust }
held = { key, minutes, source: band | T, band }

lookup, near, band b usable:
  1. none held                                   → { cand(b), b }
  2. firm(b) AND b.hi < held.band.lo             → { cand(b), b }      plainly closer than the held band allows (all riders)
  3. held.source = T AND cand(b).source = band   → { cand(b), b }      the typed fallback gives way to the first band-based value
  4. held.source = band:
       v = adj = null ? cand(b).minutes : raw(b)                       an unfirm band is compared on its own value, never raised through T
       v > held.minutes → { v, band, b };  v = held.minutes → the held band renews to b;  else unchanged
  5. otherwise                                   → unchanged
lookup, not near or no usable band               → unchanged
show:  now > held.band.observedAt + 15 min      → none; otherwise unchanged                     (as approved)
```

- Rule 2 answers "did I leave too late?" on the main screen: walking from
  the office, the held 24 would otherwise say `Past your leave time` to a
  rider who is on time. Jitter (21 → 15 → 21) has overlapping bands and
  stays held. A single jumped fix can't trigger it (it isn't firm).
- Rule 3 is what makes the "15, really 10" example work at a desk: a first
  indoor fix at 45 m holds `T` (15), and the firm band 75 s (or, with the
  confirming fix, 20 s) later replaces it with 10
  (`unconfident-then-firm-same-visit`).
- With `adj = null`, rules 1, 4 and 5 are exactly today's, and rules 2 and 3
  never go below `T`.

### The basis

```
nowFirm      = here.band usable AND firm(here.band)
basis        = near AND held ? (held.minutes ≥ T OR nowFirm ? held.minutes : T) : T
rowBasis(s)  = basis < T AND s.effectiveDep > now + 90 min ? T : basis       (per sailing; other days use T, as approved)
fromBand     = near AND held AND held.source = band AND (held.minutes ≥ T OR nowFirm)
```

- **More time than `T` needs a firm band that is current.** A held value
  below `T` counts only while the current band is usable and firm. On a
  show, while the first fix is pending (up to 15 s), after a failed fix
  (`noFix` indoors), and when the band expires (walk 120 s, drive 90 s), the
  basis is `T`. A held value at or above `T` keeps the approved 15-minute
  life. So a reading taken at a café 300 m from the gate never lowers the
  leave-by after the rider has walked back to the office
  (`here-below-T-band-expired`).
- **Per sailing:** a below-`T` basis applies only to sailings within the
  90-minute horizon; later ones today use `T`. A reading at one spot
  doesn't set leave-bys for boats hours away.
- **`fromBand` replaces every `basis > T` test** (they no longer work once
  the basis can be lower):
  - the place word `here` (`answer.ts` `fromHere`);
  - `evaluateAll`'s choice to evaluate with the located plan (`answer.ts`);
  - rule 2's `Past your leave time` vs `Past your usual leave time`
    (`answer.ts`);
  - the footnote's band label and the reminder sheet's caption;
  - `hereBasis`'s clamp `Math.max(T, held.basisMinutes)` (removed; the
    rules above decide);
  - the platforms' copies: `web/src/lib/client/model.ts` (`hb.basis >
    hb.T`), Apple `Reminders.swift`, Kotlin `Here.kt`.

### At the terminal

```
atFrom  = (here.band usable AND here.band.confident AND (mode = walk ? here.band.lo = 0 : here.band.reach = 0))
          OR here.atTerminal = FROM
```

With `atFrom` and a usable sailing today departing after `now`, the answer
is the new state **`atTerminal`**:

- `primary` = the first usable sailing today with `effectiveDep > now`;
  `next` = the one after it on the same service date. Basis 0 for today's
  rows; no adjustment; the travel hold is ignored for that terminal (kept in
  memory); no reach classes (everything still in port is in the answer);
  the place word is never `home` or `work`.
- The margin isn't applied at the gate (recommended; boarding-close times
  are UNVERIFIED; owner question 7).
- Text (engine strings, owner copy, reusing live-activity.md's drafted
  words):

  | | h12 | h24 | Spoken |
  |---|---|---|---|
  | headline | `Departs in 8 min` (`Departs in 1 hr 5 min`; from 3 h `Departs at 9:10`; under a minute `Departing now`) | the same, `Departs at 21:10` | `Departs in 8 minutes.` |
  | detail | `You're at the terminal · 5:20 ferry` (Woodstock `You're at the dock · 5:20 ferry`) | `… 17:20 ferry` | `You're at the terminal for the 5:20 PM ferry.` |
  | next | `Then 6:05 ferry · arrives 6:30`, else `Last boat of the day` | `Then 18:05 ferry · arrives 18:30` | `Then the 6:05 PM ferry arrives at 6:30 PM.` |
  | rows | the arrival only (`arrives 5:45`); no leave-by | | `arrives at 5:45 PM` |
  | footnote | no plan segment; the operator and demo segments as usual | | |

- It fixes three cases the review found: the boat boarding in front of the
  rider dropping out of the headline (at the gate the band is still 0–11 or
  0–12, so a 6:15 boat at 6:00 read as not catchable); the office basis held
  while walking to the gate (`Leave in 37 min` for the 6:05 while the 5:20
  boards); and the 254 gates, where `NEAR YOU · FROM Oakland` sat over the
  house-to-terminal usual time.
- `nextChange`: the headline's minute boundaries, the primary's departure,
  and the band's expiry when `atFrom` came from a band.

### Other terminals

travel-time.md's other-end rule, generalised: when `here.atTerminal` is a
tabled terminal other than FROM (the route's other end, or any terminal the
same boats may call at), **reach classes are suppressed**, and rule 2 uses
its non-reach wording. The direction treats it as undecided (`atOther`), and
it's never labelled `NEAR YOU`. Example: route Main Street Alameda ↔ SF,
standing at the Oakland gate, the walk band to Main Street through the tube
is 44–83 (measured), which would otherwise say `Can't walk to the 6:05
ferry in time` for a boat that calls where the rider stands (stop order
UNVERIFIED).

### Bounds and invariant 4

Invariant 4 says round toward "Leave now" and never let a delay add time.
This change keeps every rounding rule and adds these bounds:

1. **An unset adjustment keeps the approved rule.** Until the rider sets it,
   location never makes a leave-by later than the typed one (travel-time.md,
   as approved); a plainly-closer band can lower a held basis, but never
   below `T`. Every migrated terminal starts unset. At the terminal the
   answer has no leave-by: it says the rider is there.
2. **The floor keeps every pad.** However negative the adjustment, the basis
   never drops below `floorMinutes`. Examples: walk 11–21 with −15 → 14, not
   6; drive 5–21 with 6 min parking and −15 → 13, not 6.
3. **Below `T` only from a firm, current band, within 90 minutes.** One fix
   alone, however precise it reports itself, never gives more time than `T`;
   agreement alone never does either.
4. **Within a visit, a band-based basis only rises, with two pinned
   exceptions**: the first band-based value of a visit replaces the typed
   fallback (`pending → band`, or an unfirm first fix followed by a firm
   one), and a firm band plainly closer than the held one replaces it. Both
   can move today's leave-bys later, and so can the instant `near` turns on
   over an existing hold; all three are pinned scenarios.
5. **At the terminal** the basis is 0 only while the rider is shown to be at
   the gate (a confident band at the gate, or a ≤ 30 m fix within about
   160 m), and the screen says so in words.
6. The reminder sheet never defaults below `T`; `reconcile` never moves an
   armed alert later; delays never add time; other days use `T`.

A negative adjustment is the rider's own statement, like typing a smaller
usual time today. Everything else stays conservative: the upper bound is
rounded up and padded (cell diagonal, fix age, crossing delay, worst gate),
the floor keeps the fix-age pad, the crossing or approach delay and the
rider's parking, the horizon is 90 minutes, and typed-only surfaces use `T`.

### Without a band: your usual time

The typed number stays, one per terminal, because every one of these has no
estimate:

- location off, denied, approximate, still pending, or off for a reason
  (`stale`, `rough`, `moving`, `outOfArea`, `noRoute`, …);
- a held value below `T` whose band is no longer current and firm;
- `bike`, `transit` and `other` (no table);
- other days, today beyond the 90-minute horizon, and (below `T`) any
  sailing beyond it;
- widgets, Lock Screen, watch, Mac and menu bar, Siri and App Intents,
  Control Center, the Android tile, and the Live Activity before a trip;
- an armed alert's saved minutes.

The adjustment never applies to `T`: the usual time is already the rider's
own number. (The web board has location: see [section 7](#7-interactions).)

### Margin

One margin for your route (WhenBoat; browsed pairs keep the browse margin;
Woodstock keeps its own). It's added to every leave-by, never adjusted by
location, and on the way it's what makes "be there by" earlier than
departure. Migration takes the larger of the two windows' margins. At the
terminal it isn't applied (owner question 7).

### Footnote (engine strings)

| Basis | h12 display | Spoken |
|---|---|---|
| band, adjustment unset or 0 (unchanged) | `11–21 min walk from here + 5 min margin` | `11 to 21 minutes' walk from here, plus 5 minutes' margin` |
| band, adjustment +3 | `11–21 min walk from here + 3 min adjustment + 5 min margin` | `11 to 21 minutes' walk from here, plus 3 minutes' adjustment, plus 5 minutes' margin` |
| band, adjustment −5 | `11–21 min walk from here − 5 min adjustment + 5 min margin` | `…, minus 5 minutes' adjustment, plus 5 minutes' margin` |
| band, the floor won (11–21, setting −15) | `at least 14 min walk from here + 5 min margin` | `at least 14 minutes' walk from here, plus 5 minutes' margin` |
| held band | `11–21 min walk from where you were at 4:40 + 3 min adjustment + 5 min margin` (h24 `16:40`) | `… from where you were at 4:40 PM, plus 3 minutes' adjustment, …` |
| drive | `11–21 min drive from here + 3 min adjustment + 5 min margin`; floored `at least 13 min drive from here + 5 min margin` | the same pattern |
| a terminal with its own usual time | `Walk 15 min + 5 min margin`, `Drive 18 min + 7 min parking + 5 min margin` (unchanged form) | unchanged |
| a terminal with none | `10 min to the terminal + 5 min margin` (unchanged) | unchanged |
| at the terminal | no plan segment | |

- The adjustment shown is the setting. When the floor wins, the plan segment
  says `at least {floor} min …` instead of showing an adjustment the rider
  didn't type. A 0 adjustment is left out.
- The minus sign is U+2212 (`−`); the band's dash stays U+2013 (`–`).
  `1 min adjustment` is heard `1 minute's adjustment`.
- Attribution and demo segments are as travel-time.md.

### The reminder sheet

travel-time.md's rule is **kept exactly**: `B` applies only when `B > T`,
and `minutes = B ≠ none ? max(base, B) : base`. An alert is a future
commitment: `reconcile` never sees location, and the rider may move. So a
held basis below `T` never lowers the sheet's default (`sheet-closer-keeps-T`
stays; new `sheet-below-T-hold-keeps-T`). The row can say `leave 5:08` while
the sheet defaults to `T`; the rider can step it down, as their own choice.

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
- **Timetable only.** v1 has no realtime (no 511 key yet), and the realtime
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
  makes it redundant (owner question 9).
- **A later boat that arrives first** (a direct boat overtaking one via
  Oakland; whether the real feed has any is UNVERIFIED) shows both arrivals,
  pinned (`arrival-order-differs`). Marking it is owner question 9; it never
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
- It needs no location. If location or time of day has already turned the
  screen around, the row is about the shown pair only.
- Woodstock leaves it out by layout, as it does the arrival (a 7-minute
  ride). That rule is for the Woodstock apps only: on whenboat.app the
  water-shuttle pair is an ordinary pair and shows arrivals and the
  departed row like any other (`4:45 departed · arrives 4:52`), since the
  board has no Woodstock layout.
- Engine strings, owner copy (owner question 9).

### Row strings

`RowStatus` gains `arrival` and `arrivalSpoken`. The join is layout and not
pinned: status, ` · `, arrival.

Board B0 (SF → Alameda Seaplane, Mon Dec 7: 16:35→17:00, 17:20→17:45,
18:05→18:30, 19:00→19:25, 20:10→20:35; Tue 07:10→07:35, 08:40→09:05),
Mon 16:48, your route from SF, usual time 15 walk, margin 5, no location:

| Departure | Status · arrival (h12) | h24 | Spoken (status, arrival) |
|---|---|---|---|
| `4:35` | `departed · arrives 5:00` | `departed · arrives 17:00` | `departed`, `arrives at 5:00 PM` |
| `5:20` | `leave 5:00 · arrives 5:45` | `leave 17:00 · arrives 17:45` | `leave by 5:00 PM`, `arrives at 5:45 PM` |
| `6:05` | `leave 5:45 · arrives 6:30` | `leave 17:45 · arrives 18:30` | `leave by 5:45 PM`, `arrives at 6:30 PM` |
| `7:00` | `leave 6:40 · arrives 7:25` | `leave 18:40 · arrives 19:25` | `leave by 6:40 PM`, `arrives at 7:25 PM` |
| `8:10` | `leave 7:50 · arrives 8:35` | `leave 19:50 · arrives 20:35` | `leave by 7:50 PM`, `arrives at 8:35 PM` |
| `7:10` (`tomorrow` under it) | `leave 6:50 · arrives 7:35` | `leave 06:50 · arrives 07:35` | `leave by 6:50 AM`, `arrives at 7:35 AM` |

The same rows at the office with location (band 11–21, firm, adjustment
+3, so basis 24): `leave 4:51 · arrives 5:45`, `leave 5:36 · arrives 6:30`,
`leave 6:31 · arrives 7:25`, `leave 7:41 · arrives 8:35`; tomorrow's row
keeps `leave 6:50` (other days use `T`). The panel reads `Leave in 3 min` /
`Leave here by 4:51 · 5:20 ferry` / `Next option: leave 5:36`.

Other forms:

| Case | h12 | h24 | Spoken |
|---|---|---|---|
| after midnight | `leave 11:25 · arrives 12:10 tomorrow` | `leave 23:25 · arrives 00:10 tomorrow` | `arrives at 12:10 AM tomorrow` |
| departed before midnight, seen after | `departed · arrives 12:10` (no day: it's today now) | `departed · arrives 00:10` | `arrives at 12:10 AM` |
| past leave time | `past leave time · arrives 5:45` | `past leave time · arrives 17:45` | `past leave time`, `arrives at 5:45 PM` |
| tight | `leave now · might make it · arrives 5:45` | the same with `17:45` | `leave now, might make it`, `arrives at 5:45 PM` |
| cannot | `can't walk there in time` (no arrival) | the same | `can't walk there in time` |
| at the terminal | `arrives 5:45` | `arrives 17:45` | `arrives at 5:45 PM` |

### With plan-ahead

Plan-ahead is a separate draft; these are amendments to it, pinned there
once it's approved:

- **Late evening.** When its block replaces tonight's rows (2 or fewer boats
  left), tonight's arrivals would be on no line of the main screen, at the
  moment a pickup time matters most. Then the panel carries them: detail
  `Leave work by 8:45 · 9:05 ferry · arrives 9:30`, and the keep-going or
  break line `After this one, none until 10:35 · arrives 11:00` (board
  `break-late-evening` with B0's 25-minute ride assumed, UNVERIFIED). Only
  when the block replaces the rows; pinned with plan-ahead's fixtures.
- Block rows carry the arrival too: `6:00 leave 5:43 · arrives 6:20`, heard
  `Tuesday 6:00 AM ferry, leave by 5:43 AM, arrives at 6:20 AM`.
- "Which trip" for the block: with your route showing **towards home**, the
  block is tomorrow's trip **from home** with the home terminal's usual
  time; otherwise the shown pair. This replaces its commute evening →
  morning rule one for one.
- **At home in the evening with location** (located at the home end while
  time of day says towards home), the block shows tomorrow's trip from
  home whatever the count, because the headline is tonight's outbound boat.
- Its evening hold is superseded by `homeward` above; its captions
  (`TONIGHT`, `TOMORROW MORNING`) replace `EVENING` / `MORNING` for the
  time-of-day source only, if the owner picks them there.
- Its gap note and this page's break line share one rule, `breakAfter`, on
  **service dates** ([section 6](#6-woodstock-do-i-wrap-up-quickly)).

## 5. On the way

### When it applies

Only during a **trip**: the rider taps `On my way`
([live-activity.md](live-activity.md)). Before that, the panel is today's
leave answer (`Leave in 12 min`), with the hold rules above, which keep an
on-time walker from reading `Past your leave time` once a firm band shows
them plainly closer.

- **Entry points:** live-activity.md's (the reminder sheet, the alert's
  action, the activity's button), plus a **main-screen `On my way`** in
  WhenBoat (recommended) under the answer whenever a trip could run (the
  target departs today within 90 minutes, before its departure).
- **Its target** is pinned in the answer as `onMyWayTarget`: the rule-2
  sailing when its reach class is `tight` (location says it might still be
  made), else the primary. When the rule-2 note is `tight`, the button sits
  on that note (`Might make the 5:20 ferry if you leave now` · `On my way`),
  so the tap is where the question is. Without a reach class the rule-2
  boat can't be judged, so the target is the primary
  (`on-my-way-targets-rule-2`, `on-my-way-targets-primary`).
- On Android, and on iPad without location trips, the in-app panel works
  the same while the app is visible, with the screen's own fixes.
  Background updates follow live-activity.md.
- Automatic detection ("you seem to be walking to the terminal") is
  [deferred](#deferred).

### One engine output for both surfaces

The in-app panel on a trip draws **live-activity.md's `liveContent`**,
pinned once in its `live/cases.json`. This page adds no on-the-way engine
function and no `trip/cases.json`:

| Panel part | From `liveContent` |
|---|---|
| big row | `headline` when there is one; else the timer as whole-minute text, `minutesText` (an amendment there, below) |
| line 1, line 2 | `lines[0]`, `lines[1]` (the claim line, the caption, the next line or the note, in the engine's order) |
| arrival | `arrival.line` (`Arrives 5:45`) |
| the track | `progress` (the boat, the be-there-by tick, the hollow "you" buoy), exactly as the Lock Screen's boat bar (its owner decision 4) |
| spoken | `minutesText.spoken` + `. ` + `spoken` |

- **Claims are live-activity.md's, verbatim:** the enum `arrived`,
  `cannot`, `onTrack`, `close` (else `none`), evaluated in that order, with
  its strings (`You're at the terminal`, `Can't walk to the 5:20 ferry in
  time`, `On track for the 5:20 ferry`, `Might make the 5:20 ferry`).
- **The adjustment on the way:** `hiA = max(band.floorMinutes, band.hi +
  A)`, with `A = adjustMinutes ?? 0`, the same floor as the main screen (an
  amendment: live-activity.md has `max(band.lo, …)`). `T` never includes the
  adjustment, and the trip adds it to the band only (an amendment to its
  "What this page assumes", which says `plan.accessMinutes` is "adjustment
  included").
- **No spare-minutes figure.** live-activity.md's "Never shown" list
  forbids an ETA or a pace, and `5 min to spare` from a padded upper bound
  reads like a promise. The claim says ahead or behind; the arrival and
  `If you miss it: 6:05 ferry · arrives 6:30` answer "do I need to call
  her?".
- **`minutesText`** (amendment to `liveContent`, pinned in `live/cases.json`):
  the timer's lead and the main screen's minute forms, for surfaces that draw
  text instead of an OS timer.

  | Timer | Under a minute | Under 60 min | Under 3 h | From 3 h |
  |---|---|---|---|---|
  | `Be there in` → beThereBy | `Be there now` | `Be there in 14 min` | `Be there in 1 hr 5 min`, `Be there in 2 hr` | `Be there by 8:05` |
  | `Departs in` → departure | `Departing now` | `Departs in 3 min` | `Departs in 1 hr 5 min` | `Departs at 8:10` |

  Spoken `Be there in 14 minutes`, `Be there by 8:05 PM`. Pinned at 179
  and 180 minutes (`minutes-text-179`, `minutes-text-180`). With owner
  question 10's option B, the lead is `You have` (`You have 14 min`, `You
  have 2 hr 59 min`, from 3 h `Be there by 8:05`).
- **Rows on a trip:** `be there by 6:00 · arrives 6:30` (heard `be there by
  6:00 PM, arrives at 6:30 PM`); the followed row is selected; a sailing
  the trip moved past keeps its row status (`can't walk there in time`).
- **Footnote on a trip:** the band forms of [section 3](#footnote-engine-strings)
  while a band is usable, else the typed plan segment.

Example: board B0, a trip for the 5:20 (be there by 5:15), margin 5,
adjustment +3:

| Moment | Big row | Line 1 | Line 2 | Arrival |
|---|---|---|---|---|
| 17:01, band 3–6 firm @17:01 (there by 17:10) | `Be there in 14 min` | `On track for the 5:20 ferry` | `Be there by 5:15 · 5:20 ferry` | `Arrives 5:45` |
| 17:07, band 4–6 r3 @17:07 (there by 17:16) | `Be there in 8 min` | `Might make the 5:20 ferry` | `If you miss it: 6:05 ferry · arrives 6:30` | `Arrives 5:45` |
| 17:15, band 11–21 r6 @17:15 (the trip moves to the 6:05) | `Be there in 45 min` | `On track for the 6:05 ferry` | `Can't walk to the 5:20 ferry in time` | `Arrives 6:30` |
| no usable band | `Be there in 14 min` | `Be there by 5:15 · 5:20 ferry` | `If you miss it: 6:05 ferry · arrives 6:30` | `Arrives 5:45` |

At 17:07 the elevator's +3 still counts on the street: without it, 17:13 is
on track. That's owner question 5's "applied on the way" choice, pinned by
live-activity.md's `trip-adjust-slower` and a new `trip-adjust-elevator`
(+3, band 4–6 r3 @17:07 → `close`).

### Progress from GPS only

As live-activity.md ["Why GPS only"](live-activity.md#why-gps-only): no
motion, step or health sensors in v1 (another permission and prompt, steps
say "walking" but not "towards which terminal", a push towards background
sensing, not pure, and Android activity recognition usually means Google
Play services).

### The wording: one joint question

live-activity.md's open decisions 2 and 3 and this page's former question
11 are one question (owner question 10): **one** wording for the Lock
Screen and the in-app panel.

- **A (recommended):** `Be there in 14 min` in the app, `Be there in 14:00`
  on the Lock Screen (live-activity.md's recommendation). The lead reads
  naturally before an OS timer.
- **B:** `You have 14 min` / `You have 14:00`: the owner's own words ("you
  have this many minutes to get to the ferry"), but odd before a ticking
  `mm:ss`.
- Both use live-activity.md's claims. A spare-minutes figure (`On track · 5
  min to spare`) would amend its "Never shown" list; not recommended.

The study page, [`web/brand/studies/words/index.html`](../../web/brand/studies/words/index.html)
(render it to `index-all.png` with `web/brand/studies/shoot-file.mjs`;
the render isn't committed), draws A and B side by side with the same
lines, the arrival and the track, in five moments: before you go, leave
now, on track, might make it, and can't make it.

## 6. Woodstock: "do I wrap up quickly?"

"I'm shopping at Target and I want to walk over and catch the thing home.
Do I wrap up quickly?" The shuttle comes often, except across its break and
on Mondays, so the answer is "how long do I have, and is there one soon
after?".

- **Direction:** location picks the dock you're plainly nearer when the fix
  is good enough ([Woodstock's switch](#woodstocks-switch)), after two picks
  on this close pair, with a small `NEAR YOU`. Indoors the switch may show
  the remembered direction (UNVERIFIED how often; acceptance probe).
- **How long you have:** the headline from here, with your dock's
  adjustment once set: `Leave in 7 min`, `Leave here by 8:37 · 8:48 ferry`.
- **At the dock:** `Departs in 8 min` / `You're at the dock · 8:48 ferry`.
- **The one after:** the next line (`Next option: leave …`, or plan-ahead's
  keep-going line if it lands) and the rows.
- **The break (new, both apps):** when the primary is followed by a break,
  the next line says so:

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
  owner question 11. If plan-ahead lands, its row note (`then none until
  10:26`) uses this rule, on service dates.

Example (synthetic shuttle board, Tue, Towards Oakland: 8:26, 8:48, then
10:26, 11:34; a 7-minute ride), 8:30, dock usual time 8, margin 2, band 4–9
firm:

| | Adjustment set (0) | Adjustment unset |
|---|---|---|
| basis | floor 7, raw 9 → 9 (band) | own time fits 4–9 → 8 (T) |
| headline | `Leave in 7 min` | `Leave in 8 min` |
| detail | `Leave here by 8:37 · 8:48 ferry` | `Leave by 8:38 · 8:48 ferry` |
| next | `After this one, none until 10:26` | the same |
| rows | `8:48 leave 8:37`, `10:26 leave 10:15`, `11:34 leave 11:23` | `leave 8:38`, `10:16`, `11:24` |
| footnote | `4–9 min walk from here + 2 min margin` | `8 min to the dock + 2 min margin` |
| spoken | `Leave in 7 minutes. Leave here by 8:37 AM for the 8:48 AM ferry. After this one, no boats until 10:26 AM.` | `Leave in 8 minutes. Leave by 8:38 AM for the 8:48 AM ferry. After this one, no boats until 10:26 AM.` |

At 10:10 with the 10:26 as primary, `gapAfter` is 68 after a 98-minute gap,
so there's no break: `Next option: leave 11:23`.

- **On the way** (only if live-activity.md's **decision 13** brings trips to
  Woodstock): the same `liveContent` panel, with the target always the next
  catchable shuttle, no `Can't …` note, and live-activity.md's Woodstock
  next line in the arrival form (`On track for the 8:48 ferry` / `Then 10:26
  ferry · arrives 10:33`), which answers "do I hurry?" across the break.
- **Settings:** `Your timing` gains `Faster or slower` per dock, shown with
  location on.
- **Widgets** keep the remembered direction. A widget with the next shuttle
  in both directions (no location, and no disagreement) is
  [deferred](#deferred).

## 7. Interactions

| Surface | Direction | Minutes | New here |
|---|---|---|---|
| Main screen (iPhone, iPad, Android phones) | `chooseRouteDirection` with `located` | basis from here + adjustment (section 3), at the terminal 0, else `T` | captions, arrival and departed row, at the terminal, break line, on-the-way panel, `On my way` |
| Widgets, Lock Screen (WhenBoat) | time of day + `manualPick` (`visitStartedAt` null, `located` null) | `T` | the direction rule; `nextChange` replaces `nextAutoChange` in timelines; link opens your route |
| Woodstock widgets | the remembered direction (taps only) | `T` | none |
| Apple Watch, complications | as widgets (WatchBridge pushes the route, terminals and `manualPick`) | `T` | none |
| Mac app and menu bar | time of day + manual (no location on the Mac) | `T` | arrival on rows |
| Siri, App Intents, Control Center, Shortcuts, Android tile | as widgets | `T` | deprecated `CommuteEntity` resolves to your route; new phrases |
| Live Activity / Android live countdown | before a trip: the alert's sailing; during a trip: pinned to the trip | alert's saved minutes; the trip's `hiA` | the in-app panel draws the same `liveContent` |
| **Web board (whenboat.app)** | time of day + manual (its own `wb:` storage; `visitStartedAt` = page shown). **No `nearerEnd` on the web in v1** (owner question 13) | with the switch on: basis from here + adjustment, else `T` (the same engine; travel-time.md's web rules, owner decision 2026-12-06) | arrival on rows; the migration (prefs 4 → 5) |
| Reminders | never touched by a direction change (keyed by sailing and origin) | sheet default as travel-time.md | none |

### Known disagreement

Typed-only surfaces can't hold the in-memory state. The caption or the
place word is the explanation, as `Leave here by` is today:

- **Direction, morning at work.** At 9:00 at the office the app says `NEAR
  YOU · FROM San Francisco` while a widget says `MORNING` from home until
  noon (owner question 3).
- **Minutes.** The app says `Leave here by 4:54` (or `5:03` with an
  adjustment) while the widget says `Leave by 5:00` (the usual time).
- **Woodstock.** The app can show `Towards Alameda` while its widget shows
  the remembered `Towards Oakland`.
- **Driving to the home terminal in the afternoon.** A moving phone never
  decides, so once the 15-minute end hold lapses the screen falls back to
  time of day (`EVENING · FROM San Francisco` at 13:10 in the car). A flip
  fixes it. An end hold that survives a show while every fix since is
  `moving`, and a Siri answer that reads a running trip's claim, are
  [deferred](#deferred).

### Other features

- **Live Activity.** A trip pins the direction to its terminal; location
  never changes it during a trip. Starting a trip from a located direction
  puts that terminal on the Lock Screen: an explicit tap, as live-activity.md
  already accepts for the trip line.
- **Connections** ([connections.md](connections.md)). Display only and
  unchanged. They never read `here`; when location picks Woodstock's
  direction, the labels follow the shown direction exactly as for a tap.
  Woodstock rows show connections, not arrivals.
- **Plan-ahead.** Composes as in [section 4](#with-plan-ahead).
- **Advisories.** Banners only, unchanged; location never changes them.
- **Golden Gate Ferry** (a separate spec). The route model is
  region-agnostic (`route.region`, `operatorId`). Until the travel table has
  its terminals, `nearerEnd` returns `noTable` there and the direction
  falls back to time of day.
- **Demo.** Demo mode never calls an OS location API. A debug-only injected
  fix labels the caption `DEMO LOCATION` and the footnote as travel-time.md
  says (invariant 6).

### Privacy

- **In memory only:** the fix, bands, the travel hold, the `atTerminal`
  result, `NearerEnd`, `EndHold` (the located end and its challenger),
  `visitStartedAt` and an unstored manual pick. Process death drops them;
  nothing restores them.
- **Stored, backed up like settings:** your route (ends, region, labels),
  per terminal mode, usual time, parking and adjustment, the margin, the
  switch, `manualPick` only when it differs from time of day, and
  Woodstock's remembered direction from taps. All typed or tapped; none
  derived from location.
- **Stored by an explicit tap:** an alert or a trip the rider arms keeps its
  origin terminal and its minutes (App Group, DataStore, Live Activity
  attributes), even when location had picked that direction or the minutes
  came from a band, as travel-time.md already accepts for the minutes.
- **Never** holds the located end or anything derived from it: settings,
  the App Group, DataStore, widget timelines, watch payloads, backups,
  logs, crash breadcrumbs, URLs and share links, `SavedStateHandle`,
  `NSUserActivity`, Siri or Shortcuts donations, `Shortcuts.reportUsed`,
  recent-route lists, Spotlight, web storage (`wb:route`, prefs) and
  `history.replaceState`, and telemetry. The sinks are listed under
  [Showing a located direction](#showing-a-located-direction-what-must-never-persist).
- **Redacted types:** `NearerEnd`, `EndHold` and the `atTerminal` result
  print `…(redacted)`, like `HereFix`. A `DirectionChoice` whose source is
  `located` is never logged.
- **Telemetry** (off in v1; if it returns): the route count counts the
  **unordered** pair, never the shown direction. That's a contract change
  (`service/contracts/openapi.yaml` and `service/src/api/telemetry.ts` take
  `source: commute` with an ordered from/to), deferred until telemetry
  comes back.
- **Purpose strings and the Settings footer:** one combined draft with
  live-activity.md, referenced from both specs (owner copy):
  - purpose string: "WhenBoat uses your location on this device to show
    boats from the terminal you're nearer, to estimate how long it takes you
    to get there and, after you tap On my way, whether you'll make your
    boat. WhenBoat never sends or saves your location." Woodstock: "dock",
    "shuttle" or "boat" per its noun decision;
  - Settings footer: "WhenBoat uses your location on this device while it's
    open, and during a trip you start with On my way, to show your route
    from the end you're nearer and estimate how long it takes you to get
    there. Picking the direction needs Precise Location. WhenBoat never
    sends or saves your location."
- The App Store label, privacy manifests and Play Data safety are
  unchanged: the processing stays on the device.

## 8. Engine API and fixture plan

### API (all three engines; TypeScript is the reference)

New names sit **beside** the old ones until the cleanup step, so every
existing fixture keeps passing while platforms move one at a time.

| Function | TypeScript (`web/src/lib/engine`) | Swift (`WhenBoatKit`) | Kotlin (`android/core` `engine`) |
|---|---|---|---|
| at a terminal | `atTerminal({ table, fix, now }): string \| null` in `travel.ts` | `TravelEngine.atTerminal(table:fix:now:)` | `atTerminal(table, fix, now)` |
| nearer end | `nearerEnd({ table, a, b, fix, grant, now }): NearerEnd` | `TravelEngine.nearerEnd(table:a:b:fix:grant:now:)` | `nearerEnd(table, a, b, fix, grant, now)` |
| hysteresis | `endHold(held, call): EndHold \| null` | `EndHold.next(_:_:) -> EndHold?` | `endHold(held, call): EndHold?` |
| band floor | `travelBand` gains `floorMinutes`, `precise`, `agrees` | the same | the same |
| basis candidate | `holdCandidate(band, T, adjust, ownMinutes): { minutes, source }`; `HoldKey` gains `adjust`, `Held` gains `source` (both optional, defaulting to today's) | `TravelEngine.holdCandidate(band:usual:adjust:ownMinutes:)` | `holdCandidate(band, usual, adjust, ownMinutes)` |
| direction | `chooseRouteDirection(input): DirectionChoice` in `direction.ts` | `DirectionChooser.chooseRoute(_:)` in `Direction.swift` | `chooseRouteDirection(input)` in `Direction.kt` |
| flip | `flipDirection(input, { from }): DirectionFlip` | `DirectionChooser.flip(_:from:)` | `flipDirection(input, from)` |
| last homeward | `lastHomewardDeparture(board, serviceDate): Homeward` | `DirectionChooser.lastHomewardDeparture(_:serviceDate:)` | `lastHomewardDeparture(board, serviceDate)` |
| validation | `validateRoute({ home, other }): string[]` | `RouteSetup.validate(home:other:)` | `validateRoute(home, other)` |
| migration | `routeFromCommutes(legacy): MigratedRoute` | `RouteSetup.migrate(_:)` | `routeFromCommutes(legacy)` |
| arrival | `arrivalLabel(sailing, now, timeZone, clock, style)` in `labels.ts`; `RowStatus.arrival`, `arrivalSpoken` | `Labels.arrival(_:now:timeZone:clock:style:)` | `arrivalLabel(sailing, now, timeZone, clock, style)` in `Labels.kt` |
| departed row | `departedRow(board, now, clock)` in `answer.ts`; the answer's `departed: RowStatus \| null` (`status: departed`; beside `rows`, not in them) | `Engine.departedRow(board:now:style:)`, `RowStatus.Kind.departed` | `departedRow(board, now, clock)`, `Answer.departed`, `RowKind.Departed` |
| break | `breakAfter(board, sailing): boolean`; the answer's `text.next` | `Engine.breakAfter(_:_:)` | `breakAfter(board, sailing)` |
| at the terminal | the answer's new state `atTerminal`; `here` gains `atTerminal` | the same | the same |
| On my way | the answer's `onMyWayTarget: sailingId \| null` | the same | the same |
| on the way | live-activity.md's `liveContent`, plus `minutesText` | `LiveContent.make` | `liveContent` |

Shapes, shared:

```
NearerEnd       = { end: string | null, via: "at" | "walk" | "drive" | "bridge" | "line" | null,
                    off: noTable | denied | approximate | noFix | future | stale | moving | atOther | rough | outOfArea
                         | onWater | walkTie | lineClose | far | null,
                    close: boolean, precise: boolean, observedAt: instant | null, demo: { table, location } }
EndHold         = { pair: [a, b], end: string | null, lastAt, confirmed: boolean, challenger: { end, at } | null, demo: { table, location } }
EndHoldCall     = { event: "pick", pair: [a, b], result: NearerEnd } | { event: "show", now }
Band            gains floorMinutes, precise, agrees
here            gains atTerminal: string | null
DirectionChoice = { from, to, source, caption, spokenCaption, timeOfDay, manualExpiresAt, nextChange }
DirectionFlip   = { manual: { from, setAt, until } | null, store: boolean, remember: string | null }
Homeward        = { at: instant } | "none" | "unknown"
Plan            gains adjustMinutes (null when unset); placeLabel from the route's end; ownMinutes = the terminal has an entry
MigratedRoute   = { route, terminals, routeMarginMinutes, dropped: string[], notes: ("multipleCommutes" | "headsUpRetired" | "windowsRetired")[] }
```

Removed **at the cleanup step only**: `autoDirection`, `nextAutoChange`,
`inWindow`, `validateCommute`, the old `chooseDirection(commute, now,
override)` and `directionCaption`, and `HeadsUpPlanner` / `HeadsUp.kt`'s
planner.

### Fixtures (`service/fixtures/build.mjs` first, by hand)

Expectations are written from the rules above, never from an engine or the
research scripts. TypeScript, Swift and Kotlin pass every file. PT
throughout; `MON` = 2026-12-07. **Additive:** new keys and files sit beside
the old; existing cases keep their expected values (see the per-file
"unchanged" lists).

#### A. `travel/cases.json`: `tables.direction`, `atTerminal`, `nearerEnd`, `endHold`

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
now unless stated; checked against the scratch implementation
`commute-model/nearer2.mjs`, see [Sources](#sources)):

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

`endHold` sequences (pair n|s is close; n|x is cross-bay):

1. `cross-bay-first-pick-applies`: none + pick n (n|x) @16:40:00 → n,
   lastAt 16:40:00, confirmed.
2. `close-pair-first-pick-waits`: none + pick n (precise) @16:40:00 → end
   null, challenger n @16:40:00; + pick n @16:40:19.999 → unchanged; + pick
   n @16:40:20.000 → n, confirmed.
3. `close-pair-imprecise-ignored`: none + pick n at 45 m → none.
4. `none-keeps`: n + `lineClose` @16:41:15 → n, challenger null.
5. `no-position-keeps-challenger`: n, challenger s @16:41:15; + `stale`
   @16:41:30 → unchanged; + s @16:41:35 → s.
6. `one-opposite-waits`: n + s @16:41:15 → n, challenger s @16:41:15.
7. `second-opposite-switches`: + s @16:42:30 → s, lastAt 16:42:30.
8. `spacing-boundary`: challenger s @16:41:15; s @16:41:34.999 → unchanged;
   s @16:41:35.000 → s.
9. `position-none-resets-challenger`: n; s @16:41:15; `lineClose`
   @16:42:30; s @16:43:45 → n, challenger s @16:43:45.
10. `same-fix-twice-counts-once`: s @16:41:15 twice → challenger only.
11. `show-keeps-then-drops`: lastAt 16:40; show @16:55:00.000 → kept,
    confirmed false; @16:55:00.001 → none.
12. `new-visit-pick-replaces`: n|x held n @16:40; show @16:50; pick x
    @16:50 → x at once. n|s held n @16:40; show @16:50; pick s @16:50 → end
    null, challenger s; pick s @16:50:20 → s.
13. `carried-confirmed-by-pick`: held n; show; pick n → confirmed true.
14. `confirming-pick-renews`: n @16:40, n @16:50; show @17:05:00.000 → kept.
15. `demo-real-confirm-clears`: pick n injected (demo location true) →
    held demo location true; pick n real @16:41:15 → demo location false.
16. `other-pair-is-none`: held n|s; pick for n|x → a new hold for n|x.
17. `idempotent`: any call twice → the same hold.

#### B. `travel/cases.json`: the floor, the candidate and the hold

`lookup`: every band gains `floorMinutes`, `precise` and `agrees`
(expectation additions; every existing value unchanged). New:
`walk-floor-keeps-pads` (a lookup giving lo 2, hi 7 → floor 5) and
`drive-floor-includes-parking` (the existing `drive-rider-parking`, parking
5: floor = min(18, reach 4 + 5 + 3 + 1) = 13).

`hold`: every existing sequence keeps its values. Its inputs and
expectations gain `adjust: null` in the key and `source` in the held value
(band exactly when the value is above `T`), and its bands the three fields
above. That includes `changed-terminal-drops-the-hold` (browse `T` 10,
confident 2–6 → 10, `source: T`) and `commute-own-minutes-fit` (15, `T`).
New sequences (bands `lo–hi`, floor, firm unless stated):

| id | T · adj · steps | held after each step |
|---|---|---|
| `owner-ten-not-fifteen` | 15 · −5 · 7–15 floor 10 | 10 band |
| `office-elevator` | 15 · +3 · 11–21 floor 14 | 24 band |
| `floor-keeps-pads` | 15 · −5 · 8–15 floor 11 | 11 band |
| `adjust-clamped` | 15 · −40 (clamped −15) · 11–21 floor 14 | 14 band |
| `unset-adjust-keeps-T-floor` | 15 · null · 7–15, own minutes | 15 T |
| `set-zero-adjust-uses-band` | 15 · 0 · 7–12 floor 10 | 12 band |
| `not-firm-never-more-time` | 15 · −5 · 7–15 floor 10, precise, no agreeing previous | 15 T |
| `agrees-alone-never-more-time` | 15 · −5 · 7–15 floor 10, at 45 m, agreeing | 15 T |
| `unconfident-farther` | 15 · 0 · 22–38 floor 25, not firm | 38 band |
| `closer-firm` | 15 · 0 · 2–6 floor 5 | 6 band |
| `unconfident-tie-is-T` | 15 · 0 · 8–15 floor 11, not firm | 15 T |
| `firm-tie-is-band` | 15 · 0 · 8–15 floor 11 | 15 band |
| `unconfident-then-firm-same-visit` | 15 · −5 · 16:48 7–15 floor 10 at 45 m; 16:49:15 the same band, firm; 16:50:30 6–14 floor 9 at 45 m | 15 T; 10 band; 10 band (compared on raw 9, never raised through T) |
| `jump-first-fix-no-more-time` | 20 · −5 · 16:48 5–21 floor 8, 20 m, no previous; 16:48:20 9–27 floor 12, agreeing | 20 T; 22 band |
| `rises-only` | 15 · +3 · 24 held; 8–15 floor 11 overlapping | 24 band |
| `moved-closer-drops-the-hold` | 15 · +3 · 16:45 11–21 floor 14; 16:56 4–8 floor 7 (8 < 11) | 24 band; 11 band |
| `moved-closer-unset` | 10 · null · 16:45 11–21; 16:56 2–6 | 21 band; 10 T |
| `below-T-hold-then-office` | 20 · −10 · 16:45 1–17 floor 4; show 16:58; 16:58:10 9–27 floor 12, not firm | 7 band; 7 band; 17 band |
| `changed-adjustment-drops` | key `{terminal, mode, T, adjust}` changes | a new hold |

#### C. `direction/` and migration: new files

`direction/route-cases.json` (new; `direction/cases.json` stays until the
cleanup). The fixture route: home `alameda-seaplane`, other
`sf-ferry-building`; B0's homeward last departure Mon 20:10; eveningFloor
20:00.

| id | now · input | expect (from · source · caption · nextChange) |
|---|---|---|
| `morning-by-time` | Mon 08:00 | seaplane · timeOfDay · `MORNING` · Mon 12:00 |
| `just-before-noon` | 11:59:59.999 | seaplane · `MORNING` · 12:00 |
| `noon-inclusive` | 12:00:00.000 | sf · timeOfDay · `EVENING` · 20:10 |
| `last-homeward-exclusive` | 20:09:59.999; 20:10:00.000 | sf `EVENING`; seaplane `MORNING`, nextChange Tue 12:00 |
| `early-last-boat-keeps-evening` | holiday, last homeward 15:00; 15:00:00.001; 19:59:59.999; 20:00:00.000 | sf `EVENING` (nextChange 20:00); sf; seaplane |
| `homeward-no-service` | Sat Dec 12 15:00, today `none` | seaplane `MORNING` · Sun 12:00 |
| `homeward-not-covered` | Mon 15:00, today `unknown`; Tue 00:00, yesterday `unknown` | sf `EVENING` · Tue 00:00; seaplane `MORNING` |
| `homeward-after-midnight-carries` | Fri's last homeward Sat 00:05 (a through trip); Fri 23:59:59.999; Sat 00:00:00.000; Sat 00:05:00.000 | sf `EVENING` · Sat 00:05; sf `EVENING` · Sat 00:05; seaplane `MORNING` · Sat 12:00 |
| `operator-time-zone` | `2026-12-07T15:00:00-05:00` | sf `EVENING` |
| `dst-spring-forward` | Sat 2027-03-13 21:00 PST, after the last homeward | seaplane · nextChange Sun 2027-03-14 12:00 PDT (19:00Z, not 13:00 PDT) |
| `dst-fall-back` | Sat 2026-10-31 21:00 PDT | seaplane · nextChange Sun 2026-11-01 12:00 PST (20:00Z, not 11:00 PST) |
| `migrated-old-window-boundaries` | 10:30; 19:45 (old windows 06:30–10:00 and 16:00–19:30) | seaplane `MORNING` (was EVENING); sf `EVENING` (was MORNING) |
| `located-at-office-early` | 08:00, located sf confirmed | sf · located · `NEAR YOU` · timeOfDay seaplane |
| `located-agrees` | 17:00, located sf confirmed | sf · located · `NEAR YOU` |
| `located-carried` | 17:00, located sf, not confirmed | sf · located · caption null |
| `located-demo` | 08:00, located sf, demo location; demo table | `DEMO LOCATION`; `DEMO LOCATION` |
| `manual-this-visit-beats-located` | 17:00, located sf, manual {seaplane, 16:58, until 20:10}, visit 16:57 | seaplane · manual · `YOUR CHOICE` · manualExpiresAt 20:10 |
| `manual-visit-boundary` | as above, visit 17:13:00.000; 17:13:00.001 | manual; sf located |
| `earlier-manual-beats-time-of-day` | located null, manual {seaplane, 16:58, until 20:10}, visit 17:30 | seaplane · manual · `YOUR CHOICE` (the location-off case) |
| `manual-until-exclusive` | located null, the same manual; 20:09:59.999; 20:10:00.000 | manual; timeOfDay `MORNING` |
| `trip-pins` | 08:00, trip sf, located seaplane, manual seaplane | sf · trip · `ON YOUR WAY` |
| `woodstock-remembered` | ends [bohol, jls], remembered jls | jls · remembered · caption null |
| `woodstock-first-launch` | remembered null | bohol · remembered |
| `woodstock-located` | remembered bohol, located jls confirmed | jls · located · `NEAR YOU` |
| `woodstock-tap-this-visit` | manual {bohol, 17:00, null}, visit 16:59, located jls | bohol · manual |
| `woodstock-tap-next-visit` | the same, visit 17:15:00.001 | jls · located |
| `woodstock-tap-earlier-visit-no-location` | the same, located null | bohol · manual |

`flip` (each also pins `manualPick := store ? manual : null`):

| id | before | expect |
|---|---|---|
| `flip-against-time-stores` | 08:00, time of day (seaplane) | manual {sf, 08:00, until 12:00}, store true |
| `flip-against-located-memory-only` | 08:00, located sf | manual {seaplane, 08:00, until 12:00}, store false |
| `flip-back-clears` | manual seaplane over located sf | manual null, store false |
| `flip-dst` | Sat 2027-03-13 21:00, time of day seaplane | manual {sf, …, until Sun 2027-03-14 12:00 PDT}, store true |
| `make-route-after-noon-keeps-shown` | Mon 13:00, an explicit open of seaplane → sf (time of day says sf) | manual {seaplane, 13:00, until 20:10}, store true; the screen stays on seaplane |
| `woodstock-flip-remembers` | located jls | manual {bohol, now, null}, store false, remember bohol |

`lastHomeward`: B0 Mon → 20:10; the 20:10 cancelled in realtime → 20:10;
the 20:10 with no drop-off at home → 19:00; a Mon-service sailing departing
Tue 00:30 → Tue 00:30; a stay-aboard through trip Fri 24:05 → Sat 00:05;
today `noService` → `none`; `service` with zero homeward trips → `none`;
`notCovered` → `unknown`; only tomorrow's → `none`.

`validation`: same terminal → `["Pick two different terminals"]`;
different → `[]`.

`migration/cases.json` (new): `routeFromCommutes(LegacyCommuteSettings)`:

| id | input | expect |
|---|---|---|
| `single-commute` | the fixture commute (morning bike 12 + 5 `home`, evening walk 18 + 5 `work`) | route seaplane → sf; terminals {seaplane: bike 12, sf: walk 18}, adjust null; margin 5; dropped name, days, windows |
| `margins-take-the-larger` | margins 2 and 5 | 5 |
| `drive-parking-split` | evening drive 18 with 7 parking (not included) | sf: usualMinutes 25, parkingMinutes 7 |
| `drive-parking-included` | drive 14 that includes parking | usualMinutes 14, parkingMinutes null |
| `web-custom-label` | evening label `the office` | otherLabel `the office` |
| `second-commute-fills-terminals` | default seaplane ⇄ sf; second oakland ⇄ sf drive 25 | oakland: drive 25; sf from the default |
| `migration-browse-from-route-terminal` | browse 10 + 8; morning walk 5 | seaplane: walk 5 (browsed pairs from Seaplane use it); browse margin 8 kept |
| `web-no-default` | two commutes, `defaultCommuteId: null` | route null; terminals from both, in list order |
| `apple-samples-one-commute`, `apple-samples-two-commutes` | direction-tagged samples | moved to the terminals; dropped and listed |
| `heads-up-on` | heads-up true | notes `headsUpRetired` (the flag stays stored) |
| `retired-terminal` | morning home retired, `replacedBy` seaplane2 | route home seaplane2, its entry under seaplane2 |
| `woodstock-dock-times` | `minutesToTerminal` {bohol 8, jls 6}, browse mode walk | terminals {bohol: walk 8, jls: walk 6} |
| `idempotent` | a migrated blob with a route | unchanged |

#### D. `labels/cases.json` `arrivals`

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

Every scenario's `rows` gain `arrival` and `arrivalSpoken` (null where the
rules say), and a departed row where one applies. **Every existing `here-*`
scenario keeps its expected values**: their inputs gain
`plan.adjustMinutes: null`, `held.key.adjust: null`, `held.source` (band
exactly when `basisMinutes > T`), the band fields above and
`here.atTerminal: null`. That includes the held values `build.mjs`
precomputes (`evening15` holds 15 with `source: T`; `here-browse-closer`
holds 10 with `source: T`).

New (board B0, margin 5, firm bands unless stated):

| id | input | expect |
|---|---|---|
| `here-adjust-elevator` | 16:48, T 15, +3, 11–21 r6, held 24 | `Leave in 3 min` / `Leave here by 4:51 · 5:20 ferry` / `Next option: leave 5:36`; footnote `11–21 min walk from here + 3 min adjustment + 5 min margin` |
| `here-adjust-back-to-usual` | 16:48, T 15, −6, 11–21, held 15 band | `Leave in 12 min` / `Leave here by 5:00 · 5:20 ferry` / `Next option: leave 5:45`; footnote `… − 6 min adjustment + 5 min margin` |
| `here-adjust-floor` | 16:48, T 15, −15, 11–21 floor 14, held 14 | `Leave in 13 min` / `Leave here by 5:01 · 5:20 ferry` / `Next option: leave 5:46`; footnote `at least 14 min walk from here + 5 min margin` |
| `here-not-firm-keeps-usual` | 16:48, T 15, −5, 7–15 precise, not agreeing, held 15 T | exactly `evening-12-min`, footnote `Walk 15 min + 5 min margin` |
| `margin-zero-negative-adjust` | 16:48, T 10, −5, margin 0, 2–7 floor 5, held 5 | `Leave in 27 min` / `Leave here by 5:15 · 5:20 ferry` (basis 5, not 2) |
| `here-firm-after-pending` | 16:48:20, T 15, 0, 7–10 floor 10, held 10 | `Leave in 16 min` / `Leave here by 5:05 · 5:20 ferry` / `Next option: leave 5:50` (`here-pending` at 16:48 said `Leave work by 5:00`: later on purpose) |
| `here-below-T-band-usable` | 16:46:30, T 20, −10, 1–17 floor 4 @16:45, held 7 | `Leave in 21 min` / `Leave here by 5:08 · 5:20 ferry` / `Next option: leave 5:53`; footnote `1–17 min walk from here − 10 min adjustment + 5 min margin` |
| `here-below-T-band-expired` | 16:58, pending, the same hold and band | basis 20: `Leave in 42 min` / `Leave work by 5:40 · 6:05 ferry` / note `Past your usual leave time for the 5:20 ferry`; typed footnote |
| `here-below-T-keeps-the-5-20` | 17:02, T 15, −5, 7–15 floor 10 @17:02, held 10 | `Leave in 3 min` / `Leave here by 5:05 · 5:20 ferry` / `Next option: leave 5:50` |
| `here-below-T-rule-2` | 17:08, T 15, −5, 7–15 r4 floor 10 @17:08, held 10 | `Leave in 42 min` / `Leave here by 5:50 · 6:05 ferry`; note `Might make the 5:20 ferry if you leave now`; row `leave now · might make it · arrives 5:45` |
| `here-below-T-beyond-horizon` | 16:48, held 10 below T 15 | rows within 90 min use 10; the 8:10 row (after 18:18) says `leave 7:50` (T), not `7:55` |
| `here-horizon-instant` | a hold of 10 below T 15 from earlier; 15:04:59.999; 15:05:00.000 (the 4:35 comes near) | typed `Leave work by 4:15 · 4:35 ferry`; `Leave here by 4:20 · 4:35 ferry` |
| `here-moved-closer-keeps-the-5-20` | 16:56, T 15, +3, 4–8 r2 floor 7, held 11 (after `moved-closer-drops-the-hold`) | `Leave in 8 min` / `Leave here by 5:04 · 5:20 ferry` / `Next option: leave 5:49` |
| `here-at-gate` | 17:12, at the SF gate, 0–12 r0 confident | state `atTerminal`: `Departs in 8 min` / `You're at the terminal · 5:20 ferry` / `Then 6:05 ferry · arrives 6:30`; rows arrival only |
| `here-at-gate-254` | the same with band off `noRoute` and `here.atTerminal` = sf | the same |
| `here-at-gate-with-held-office-basis` | as `here-at-gate`, held 27 from 16:50 | the same (the hold is ignored) |
| `here-at-other-terminal-no-cannot` | 17:15, route from SF, `here.atTerminal` = oakland, a confident band whose reach would say `cannot` | no reach class; rule 2's non-reach wording |
| `on-my-way-targets-rule-2` | 17:06, T 15, +3, 5–9 r3 @17:06, held 12 | `onMyWayTarget` = the 17:20; note `Might make the 5:20 ferry if you leave now` |
| `on-my-way-targets-primary` | `evening-12-min` | `onMyWayTarget` = the 17:20 (the primary) |
| `break-late-evening` | board SF → Seaplane 20:10, 21:05, 22:35; 20:40; T 15 | `Leave in 5 min` / `Leave work by 8:45 · 9:05 ferry` / `After this one, none until 10:35` (h24 `22:35`); spoken `… After this one, no boats until 10:35 PM.` |
| `break-first-of-day` | first sailing 05:00, next 07:00 | next `After this one, none until 7:00` |
| `break-boundaries` | gapAfter 60 vs 59; gapAfter = gapBefore + 30 vs + 29 | break; none; break; none |
| `break-after-midnight-is-last-boat` | 00:10 Tue, primary the Mon-service 00:30, next the Tue-service 06:00 | `Last boat of the day` |
| `break-earlier-estimate` | the next 10:26 estimated 10:20, fresh | `After this one, none until 10:20` |
| `break-with-unusable-row` | 8:48, a 9:30 with no drop-off, 10:26 | `After this one, none until 10:26` (wording: owner question 11) |
| `arrival-order-differs` | a later direct boat arrives before an earlier one via Oakland | both arrivals on their rows; the answer unchanged |
| `woodstock-break` | section 6, adjustment 0 | as section 6 |
| `woodstock-break-unset` | section 6, adjustment unset | as section 6 |
| `woodstock-no-break` | 10:10, primary 10:26 | `Next option: leave 11:23` |

#### F. `reminders/cases.json` `sheet`

`sheet-closer-keeps-T` is **unchanged**. New: `sheet-below-T-hold-keeps-T`
(held 7 below T 20 → 20, no caption) and `sheet-rearm-closer-keeps-armed`
(armed 15, held 6 → 15). The rest are unchanged.

#### G. `live/cases.json` (live-activity.md's file; amendments there)

`minutes-text-179` and `minutes-text-180` (`Be there in 2 hr 59 min`, `Be
there by 8:05`); `trip-adjust-elevator` (+3, band 4–6 r3 @17:07 → `close`);
`trip-floor-keeps-pads` (the floor in `hiA`: −15 on 11–21 floor 14 → 14,
not 11); the row and line arrival family (`Arrives at 5:45 PM`). `glance`
is unchanged: no arrival, captions or location there.

#### H. Platform tests to rewrite (step 6)

Apple `AppLogicTests` (`migratesV1SingleCommuteToV2List` asserts
`routineHeadsUp`; `roundTripsSettings` uses `directionOverride`); Android
`SettingsMigrationTest` (`v1MigratesToCurrent`;
`dataStoreMigratesAV1FileOnDiskAndRewritesIt` sets `headsUp = true`),
`HeadsUpTest.kt`, `DeepLinkTest.kt`, `ShortcutsTest`, the typed-surface
tests and the screenshot `settings.png`; the web's `test/client.test.ts`
and `e2e/settings.spec.ts` ("an invalid commute can't be saved"). Plus the
downgrade, whole-chain, every-step and byte-identical tests above.

## 9. Build order

Additive: every step can ship on its own, and every existing fixture passes
after each step.

1. **Owner decisions** ([below](#owner-questions)), and the joint wording
   pick from the study page.
2. **Commit travel-time.md's own schema steps** (Android v5, the web's
   `PREFS_SCHEMA` 4) before this page's are numbered on top of them, and add
   the "every version has a step" tests.
3. **Arrival** (independent, display only): fixtures D, the row fields and
   the departed row in E, the three engines, then rows and the timetable on
   every platform and the web board. It can ship before everything else.
4. **Fixtures A, B, C, E, F as new keys and files** in `build.mjs`, then
   `make fixtures`. Old files and expectations stay. Amend leave-time.md and
   travel-time.md in the same change.
5. **Engines:** TypeScript, Kotlin, Swift pass every file, old and new. The
   new names sit beside the old ones.
6. **Platforms, one at a time, the web board first** (it's the reference and
   deploys on its own), then Android, then Apple. Each platform's release
   carries the code that uses `held.source = band` (fixtures B, E and F
   take effect there and nowhere earlier):
   - the settings keys, the migration (`routeFromCommutes`), dual write and
     the content trigger, the `Your route` editor replacing the commute
     editor, `Getting started`, Woodstock's `Faster or slower`;
   - the main screen: fixes whatever the mode, the confirming fix,
     `atTerminal`, `nearerEnd` and `endHold` in `HereController` /
     `HereState`, `visitStartedAt`, `chooseRouteDirection` before route
     resolution, the in-memory route override, captions, the flip and
     `manualPick`, at the terminal, the break line;
   - the heads-up shim;
   - widgets, watch, intents, tile and Mac on the new rule (typed only),
     with the typed-only test extended: a located hold in the app model never
     changes their direction; the OS-held references;
   - redaction, the persistence source check extended to the forbidden
     sinks, and the byte-identical tests;
   - the platform tests in fixture H.
7. **Privacy, purpose strings, store, review and site copy**, in the same
   release as step 6 on each platform ([Docs to amend](#docs-to-amend-at-build-time)).
8. **On the way,** with live-activity.md's trip: fixture G, the in-app panel
   from `liveContent`, the main-screen `On my way`.
9. **Cleanup,** after the grace release: delete the old fixtures and
   engine functions, the legacy keys (a migration step that removes
   `commutes`, `defaultCommuteId` and the heads-up flag), the heads-up shim
   and `CommuteEntity`.
10. **Acceptance** (simulator, emulator and the web recipes of
    `whenboat-verify`):
    - `xcrun simctl location … set` and `adb emu geo fix` at each end of a
      cross-bay route, at both Woodstock docks, at a dock gate (at the
      terminal), and at the Oakland gate for a Main Street route (another
      terminal);
    - a generic inland point 500–800 m from the Bohol Circle dock at 30, 65
      and 150 m (simulator, emulator, and a device indoors in a large store);
    - a fix on the water; a close-pair jump (two fixes on opposite shores);
    - an injected fix showing `DEMO LOCATION`;
    - process death (no located end comes back);
    - the in-memory checks of travel-time.md (logs, containers, backups,
      network) and the byte-identical settings check;
    - a TestFlight downgrade and re-upgrade, and a watch on the previous
      build receiving the new settings blob.

## Known issues found

- **254 at dock gates (travel-time.md's table).** Walk lookups at the Bohol
  Circle, Main Street Alameda, Mare Island and Oakland gates give `noRoute`
  at every accuracy, and Harbor Bay's **drive** cell at its own gate is 254
  too (measured): five of the eleven tabled terminals. So the from-here
  estimate is off exactly at those docks (UNVERIFIED whether intended).
  `atTerminal` and `nearerEnd` still decide there. **Ask the travel-time
  owner to fix the 254 gate cells before auto direction ships.**
- **Apple and Android differ on fixes in bike windows.** Apple takes one on
  show, Android doesn't. This page makes it intended on both.
- **Android Woodstock's in-memory `browse` survives backgrounding.** The
  visit rule replaces it.
- **All three follow feed retirements** as settings are read, never by
  rewriting them (the web's `resolveRetired`/`resolveSaved`; Android's
  `settings/RetiredTerminals.kt` through `Profile.settingsNow`; Apple's
  `UserSettings.following`), and an armed reminder's terminals too (the
  web's `followTerminals`, Android's `boardFor`, Apple's
  `ReminderPlanner.reconcile(_:following:…)`), so its alert keeps tracking
  the boat and its bell shows on the row under the new id. Only the web
  resolves backwards (an id newer than the catalog that answers). There is
  still no shared fixture for the rule (forward, 4 hops, gone, merge,
  backward): each client has its own tests of the same cases. Per-terminal settings must follow `replacedBy` on all three,
  or a replaced terminal silently loses the rider's usual time.

## Deferred

- Several routes, with location choosing the route as well as the end.
- Learning the rider's own travel times (background processing).
- Paid traffic data and school zones.
- Motion, step or health sensors for progress.
- Detecting "on the way" without a tap (an automatic trip).
- Estimated arrival from realtime (shifting by a fresh departure estimate).
- Arrivals on widgets, the Lock Screen (outside a Live Activity), the watch
  and notifications.
- A replacement for the routine heads-up ("every weekday, the 5:20").
- Location picking the direction of a browsed pair.
- Location-picked direction on the web board (owner question 13).
- A direction rule for approximate location on cross-bay pairs (the 2× line
  test can't pass at 1–3 km accuracy, so lifting the cap isn't enough).
- An end hold that survives a show while every fix since is `moving`
  (driving to the home terminal), pinned in `endHold` fixtures if adopted.
- A Siri answer that reads a running trip's claim (no location in the
  intent): for live-activity.md's Later list.
- Separate "overhead" and "pace" adjustments, or per mode.
- A Woodstock widget with the next shuttle in both directions.
- Renaming the place word `work`.

## Owner questions

Only what changes what a rider sees. Tuning is settled by fixtures and
probes ([below](#tuning-settled-by-fixtures-and-probes)).

1. **The model.** One route (home terminal and the other end), settings
   per terminal (way of getting there, usual time, parking for drive,
   adjustment) and one route margin (recommended). Migrated riders: a
   one-time note covering a dropped second commute, the retired heads-up and
   the new time-of-day split (recommended), or derive a hidden split from
   their old windows?
2. **Routine heads-up.** Retire it in v1 with a one-time note to riders who
   had it on (recommended), or keep it on hidden windows?
3. **Time of day without location.** From home before noon; towards home
   from noon until the last homeward boat leaves, and at least until 8 PM
   (recommended). Note: at 9 AM at work, widgets and the watch show the
   trip from home until noon.
4. **Manual flip.** It wins for the visit (until shown again more than 15
   minutes later), then stays below location until time of day would change
   (recommended)?
5. **Adjustment.** Per terminal, −15…+30, unset until the rider sets it
   (an unset terminal keeps the usual time as a floor), floored so it keeps
   the fix-age pad and parking, applied on the way too (recommended)? On the
   way the office elevator's +3 still counts on the street: at 5:07 with a
   4–6 band it says `Might make the 5:20 ferry`, where without it the rider
   is on track. And: `Make this my route` ends with `Use my location` (which
   sets the adjustment to 0, estimate first) or `Set how I get there`
   (recommended)?
6. **More time than your usual time.** Only from a firm fix (precise and
   agreeing, about 20 s apart), only while it's current, and only for boats
   within 90 minutes; the reminder sheet keeps your usual time
   (recommended)? And Woodstock: a small `NEAR YOU` beside the switch when
   location picked the dock (recommended), or none?
7. **At the terminal.** `Departs in 8 min` / `You're at the terminal · 5:20
   ferry`, with every boat still in port in the answer and no margin at the
   gate (recommended), or keep the margin?
8. **Close pairs.** Woodstock waits for two fixes (about 20 s) before
   showing the dock you're nearer (recommended), rather than showing the
   first fix at once?
9. **Arrival.** On rows and the timetable (recommended); the boat you're on
   as `departed · arrives 5:45` until it arrives (recommended); not on
   widgets in v1; timetable times only; not on Woodstock rows (the ride is 7
   minutes). Mark a later boat that arrives first, or not (recommended: not)?
10. **On the way** (joint with live-activity.md's decisions 2 and 3): A `Be
    there in 14 min` / `Be there in 14:00` (recommended) or B `You have 14
    min` / `You have 14:00`, with live-activity.md's claims and no spare
    figure; and a main-screen `On my way` that follows the boat you might
    still make (recommended)?
11. **The break line.** `After this one, none until 10:26` (recommended),
    or `After this one, none you can take until 10:26` when a row you can't
    use sits in the gap?
12. **Copy:** rename `Estimate from my location` to `Use my location`
    (recommended, since it now also picks the direction); the combined
    purpose strings and Settings footer; `Your route`, `Other end`, `Usual
    time` (or `Without location`), `Faster or slower`, `Not set`, `Make this
    my route`, `Use my location`, `Set how I get there`, `Back to your
    route`; `NEAR YOU`, `YOUR CHOICE`, `ON YOUR WAY`, `MORNING`, `EVENING`,
    `DEMO LOCATION`; `departed`, `at least 14 min walk`, `You're at the
    terminal`, `Departs in`.
13. **Browsing and the web.** Location never flips a browsed pair
    (recommended); a terminal's own usual time also applies when browsing
    from it (recommended); the web board keeps time-of-day direction in v1,
    with estimates (recommended)?

## Tuning settled by fixtures and probes

Not owner questions; each is pinned by a fixture and checked by a probe or
the research grid (all UNVERIFIED):

- the nearer rule (`FINAL` with the terminal and bridge steps; the
  research's stricter other-end and looser `hi < hi` variants rejected);
- hysteresis (two picks 20 s apart, applied while visible, the confirming
  fix);
- `atTerminal`: 30 m and 100 m; the bridge step: 30 min and 150 m;
- noon, the 8 PM evening floor, the 15-minute visit;
- the first frame's 1 s;
- the adjustment range −15…+30;
- the break's 60 and +30 minutes.

## Docs to amend at build time

Each with the label "owner decision 2026-12-06":

- **[leave-time.md](leave-time.md):**
  - "Inputs": the plan's `placeLabel` comes from the route's end, the plan
    gains `adjustMinutes`, `ownMinutes` means "the terminal has an entry".
  - "Text": the footnote forms per terminal, the floor form.
  - Row status: the arrival, the departed row.
  - Answer states: `atTerminal`.
  - Choosing the answer: the break next line; `onMyWayTarget`.
  - "Direction": replaced by a summary of section 2 and
    `direction/route-cases.json`.
  - "Access estimates": "Location only ever moves a leave-by earlier"
    becomes the unset/set rule.
  - "Widgets": `nextAutoChange` becomes `DirectionChoice.nextChange`.
- **[travel-time.md](travel-time.md):**
  - Header, "Goal" and decision 8: "never makes a leave-by later than the
    typed one" holds while the adjustment is unset.
  - "Lookup": `floorMinutes`, `precise`, `agrees` on the band.
  - "The basis and the hold": the candidate, the key, `source`, rules 2–4,
    the below-`T` current rule, the per-row horizon, `fromBand` replacing
    `basis > T` everywhere.
  - "Per sailing" and "Other end": generalised to `atTerminal`; "Location
    still never picks the direction" reversed for your route and Woodstock.
  - "Choosing the answer": the rule-2 wording uses `fromBand`.
  - "Interactions: Commutes" becomes "Your route".
  - "Why this is conservative" and "Off and fallbacks".
  - "The reminder sheet": unchanged, and says so.
  - "When a fix is taken": any mode on your route and Woodstock, the
    confirming fix, the first frame.
  - The Settings footer (the combined draft) and the per-terminal `Parking
    and walk to the gate`.
  - "In memory only": `atTerminal`, `NearerEnd`, `EndHold`; the persistence
    source check's sinks.
  - Fixture plan B and C: the shape changes.
  - Owner decisions 8 and 16: superseded where set adjustments apply.
  - The 254 gate cells (walk four, Harbor Bay drive).
- **[woodstock.md](../design/woodstock.md):**
  - "Direction switch": location picks the dock (two picks), `NEAR YOU`, a
    tap wins for the visit and is remembered, `FixedPair.showing` only.
  - "What's identical and what differs".
  - Settings `Your timing`: `Faster or slower`.
  - The footer's adjustment and floor segments.
  - States: the break line, at the dock.
- **[live-activity.md](live-activity.md)** (not edited by this page):
  - "What this page assumes": `plan.accessMinutes` is `T` and never includes
    the adjustment; `adjustMinutes` (null → 0 on a trip) is added to the
    band only.
  - "Claims": `hiA = max(band.floorMinutes, band.hi + A)` (owner decision
    20's floor).
  - `liveContent` gains `minutesText`; the in-app on-the-way panel draws
    `liveContent` (owner decisions 2 and 3 merged with this page's into one
    question).
  - "Starting a trip": the main-screen `On my way` in WhenBoat and its
    target.
  - Text: the arrival's day rule and the shared family.
  - A trip pins the direction.
  - `arrived` may also use `atTerminal` at the FROM terminal (254 gates).
  - Later: a Siri answer that reads a running trip's claim.
  - The combined purpose strings and Settings footer.
- **Plan-ahead draft** (`docs/design/studies/plan-ahead/spec-draft.md`):
  - "Which trip" uses your route; at home in the evening with location, the
    block is tomorrow's from home whatever the count.
  - The evening hold is superseded by `homeward` (the 8 PM floor and the
    after-midnight carry).
  - Captions for the time-of-day source only.
  - Block rows, and the panel when the block replaces tonight's rows,
    carry the arrival.
  - Its gap note uses `breakAfter` on service dates.
- **Motion draft:** none (the in-app track on the way is live-activity.md's
  bar).
- **Privacy:**
  - `docs/privacy/inventory.md`: the Stored rows (route, terminals,
    `manualPick`), location now picks the direction, the in-memory list,
    alert and trip origins stored by an explicit tap.
  - `docs/privacy/telemetry.md`: the unordered pair (a deferred contract
    change).
  - `web/src/pages/privacy.md`.
  - The purpose strings: both `Info.plist`s, `project.yml`, and Android
    `here_footer`.
- **Store, review and site copy** (same release as each platform):
  - `android/store/listing.md` and `docs/release/store-worksheet.md` ("Set
    up your commute once … your days, and your morning and evening windows";
    "You always confirm the minutes", which a firm band now contradicts once
    the adjustment is set);
  - the reviewer notes in `docs/release/store-worksheet.md` ("tap the gear →
    \"Set up my commute\"") and `docs/release/checklist.md`;
  - `web/src/pages/apps.astro` (the commute notifications) and
    `web/site/pages/index.astro` ("points to work in the morning and home
    in the evening, on its own"; "There's no account and no location").
- **Elsewhere:**
  - `docs/platforms/apple.md`, `android.md` and `web.md`: the route editor,
    the heads-up removed, the direction, the OS-held references.
  - `docs/design/surfaces.md` (the "Evening commute" / "Morning commute"
    shortcuts; the deep link opens the commute), `docs/design/components.md`,
    `docs/architecture.md`, `docs/testing.md` ("11 direction cases… 5
    commute validations" and the acceptance rows).
  - `README.md`, `android/README.md`, `apple/AGENTS.md`, `android/AGENTS.md`.
  - `.agents/skills/whenboat-feature/SKILL.md` and its
    `references/platform-map.md` (`CommuteSetupView`, `CommuteEditor`).
  - The `docs/README.md` index.
  - connections.md needs no change.

## Review notes

Revision 2 fixes every point of the review. Where a fix was chosen between
two suggestions, narrowed, or rejected, this says why:

- **The walk floor.** Two points suggested different floors: `ceilDiv(hiC,
  2) + agePad + crossingDelay` (6 km/h over the disc's longest path) and
  `min(hi, lo + agePad + crossingDelay)` (6 km/h over the shortest path).
  This page takes the second: it keeps the same pads, the drive floor is
  identical in both, and only the second lets the "15, really 10" example
  (an estimate of 15, a real walk of 10) give 10. With a firm band (≤ 30 m) the
  two differ by about one or two minutes (UNVERIFIED).
- **`firm` instead of `precise AND (NOT barrierDominated OR agrees)`.** One
  point proposed that; another proposed `precise AND agrees` with a
  confirming fix. The stricter one covers both: agreement alone never
  qualifies, and a single jumped fix never does either.
- **Movement needs `firm`, not `confident`.** The suggestion said
  "confident". Movement gives more time than the hold, so it takes the same
  test as going below `T`.
- **Folding drive parking into the adjustment: rejected.** The floor needs
  the rider's own parking. Instead there's one parking number per drive
  terminal, used by the usual time, the band and the floor, so there's no
  second parking setting.
- **`On my way`'s target: narrowed.** "The earliest sailing whose class
  isn't `cannot`" would, without a band, follow a rule-2 boat nobody can
  judge. The target is the rule-2 sailing only when it's `tight`.
- **The break line on WhenBoat: kept.** One review point would move it out
  of v1 (its motivation is Woodstock's break). It's one engine rule; limiting
  it to Woodstock would need a variant flag in the answer, which is more
  code, and `break-late-evening` shows WhenBoat benefits too.
- **Migrated windows: recommended "accept with a note"** rather than a
  derived hidden split, which would bring back a hidden version of the
  setting the owner asked to remove. Both are in owner question 1, and the
  old boundaries are pinned either way.
- **Browsed pairs: "apply the terminal's entry and state the change"**
  rather than "browse minutes until edited", because that keeps a second
  commute's minutes working when its pair is browsed. Pinned, and in owner
  question 13.
- **The web board and `nearerEnd`: not in v1.** The other suggestion (gate
  estimates on "FROM is the nearer end") needs `nearerEnd` on the web anyway;
  the web keeps travel-time.md's approved web rules, including its
  other-end rule.
- **Spare minutes and `spareSec`.** Dropped with the spare figure, so no
  definition is needed; the `≥ 180 min` form is defined through
  `minutesText`.
- **The departed row** answers two points (the boat you're on, and texting
  from the boat); both suggested it or a deferral, and it's small, so it's
  in v1 under owner question 9.
- **Deferred rather than built:** the end hold surviving a show while
  moving, a Siri answer from a running trip, and the two-direction Woodstock
  widget. Each is listed under Deferred, as the review allowed.
- **Wording options B and C** of revision 1 are gone from this page; one
  joint question remains, and the study page was redrawn to match.
- **A flip with location off: precedence, not a `locationOn` input.** The
  review suggested passing `locationOn` into the direction function. Ranking
  an earlier visit's flip below location and above time of day gives the
  same result with location off (the flip lasts until `until`), and also
  covers a home where location can't decide, with one fewer input.
- **The below-`T` expiry is pinned in scenarios, not hold sequences.** The
  review named two `hold` sequences for it. The rule lives in the basis (a
  held value below `T` counts only while the current band is firm), not in
  `holdBasis`, so `here-below-T-band-usable` and `here-below-T-band-expired`
  pin it, and `below-T-hold-then-office` pins what the hold does meanwhile.
- **The `line-cap` case and the scratch implementation disagreed** (the
  scratch never returned `far`). The precedence is now stated, and the
  revised scratch (`nearer2.mjs`) returns `far` at 20,001 m.

## Sources

- Repo (read 2026-12-06; line numbers drift while other agents edit):
  - `AGENTS.md`; this folder's `leave-time.md`, `travel-time.md`,
    `live-activity.md` (revision 3) and `connections.md`;
  - `docs/design/woodstock.md`;
  - `docs/design/studies/plan-ahead/spec-draft.md` and
    `docs/design/studies/motion/spec-draft.md`;
  - `docs/release/checklist.md`;
  - `web/src/lib/engine/{direction,travel,board,types,labels,answer}.ts`,
    `web/src/lib/client/{model,prefs,route,here-session,settings-ui,main}.ts`;
  - `apple/WhenBoatKit/Sources/WhenBoatKit/{Direction,Settings,HeadsUp,FixedPair,ClockState}.swift`;
  - `android/app/src/main/kotlin/dev/whenboat/app/settings/{AppSettings,SettingsSerializer,SettingsStore}.kt`,
    `ui/{AppViewModel,Navigation,ReminderSheetController}.kt`,
    `res/xml/shortcuts.xml`;
  - `service/fixtures/build.mjs` (direction, travel, hold sequences,
    `here-*` scenarios, `baseBoard`) and the generated `travel`,
    `reminders`, `boards` and scenario files.
- The two research passes behind section 2:
  - the code paths: direction engines, how each app chooses and shows the
    direction, the location code, and the state that must not be touched;
  - the geometry, with scratch scripts (not in the repo)
    (`auto-direction/rules.mjs` `FINAL` and its one-sided option,
    `grid.mjs`, `sims.mjs`, and summaries) run on the beta table
    `tt-261205-b30d9b2a` and the snapshot `sb-2026-12-04-e226a46c`;
    adversarial points (`commute-model/adversarial*.mjs`) for the café,
    FiDi, Park Street, Alameda Landing and Oakland-gate cases.
- The fixture plan's `atTerminal` and `nearerEnd` cases were checked against
  a scratch implementation of the revised rule (`commute-model/nearer2.mjs`;
  revision 1's `nearer.mjs` and `dirtable.mjs` are superseded);
  `build.mjs` expectations are still to be written by hand.
- Platform permission facts for sensors (Core Motion's
  `NSMotionUsageDescription`, Android `ACTIVITY_RECOGNITION`) are from the
  platform documentation as generally known, not re-read for this draft
  (UNVERIFIED for iOS 27 and Android 36 specifics).
