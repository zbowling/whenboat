# Future feature ideas

A parking lot for ideas that aren't specified or scheduled. Nothing here is
built or promised. When an idea is picked up it gets a spec in
`docs/domain/` and fixtures first, like everything else
([product.md](product.md) says what the app is for).

Facts below were checked **2026-12-06** against official operator/city pages
(`sfbayferry.com`, `alamedaca.gov`, `harborbay.org`, `cityofvallejo.net`),
local reporting, and WhenBoat's bundled SF Bay Ferry timetable
(`2026-11-02` to `2027-02-28`). Items marked **community-reported** or
**rider-reported** come from local riders (e.g. `r/alameda`, `r/bayarea`) and
haven't been confirmed against an official source.

## Rider-life gotchas ("the friendliest ferry app")

The aim: tell riders the small local things a regular knows, just in time,
without nagging.

### Parking fills up

The service has the lots, prices and record rules, switched off in
production: [domain/parking.md](domain/parking.md).

- **Seaplane Lagoon (Alameda):** paid parking **Tuesday to Thursday, 6:00 AM–4:00 PM**
  ($0.75/hr or $3.00/day, ~$3.35 with app fee; free Mon, Fri and
  weekends; the City's page doesn't mention holidays, checked 2026-12-23). Pay via **ParkSmarter**
  (works *after* boarding), text-to-pay, or pay-by-plate kiosk (`alamedaca.gov`).
  - **When it fills (community-reported):** regularly fills well before the
    ~8:45 AM boat on Tue–Thu, especially after weekday Main Street service
    ended; `r/alameda` regulars recommend arriving by **8:30 AM** for a marked
    stall. Parking outside marked stalls (dirt, curbs, hatched areas) draws
    citations.
- **Weekday fallbacks when Seaplane is full:**
  - *Correction (checked 2026-12-06):* **Main Street Alameda no longer runs
    weekday San Francisco ferries** (eliminated in the **November 2, 2026**
    schedule; live timetable has 0 Mon–Fri `Main Street → SF` boats, only 2
    morning hops to Oakland and 2 trips to South SF). Main Street is now a
    **weekend-only** SF fallback (14 boats/day Sat–Sun).
  - Real weekday fallbacks: industrial street overflow (Pan Am Way, W. Midway
    Ave, Viking St — ~10–15 min walk; watch posted signs, community-reported),
    **Harbor Bay** (also $3 Tue–Thu), **Oakland Jack London Square** (101
    Washington St garage, free up to 12 hrs with ferry validation), or
    **Alameda Landing + Woodstock Water Shuttle → Oakland Ferry** (free
    shuttle Tue–Sun).
- **Harbor Bay (215 Adelphian Way, Alameda):** ~250 spaces; same City of
  Alameda paid-parking rule as Seaplane (**$0.75/hr or $3.00/day, Tue–Thu
  6:00 AM–4:00 PM** via ParkSmarter, text, or kiosk; free Mon/Fri/weekends; no
  overnight parking).
  - **Permit-parking boundary:** surrounding Bay Farm Island residential
    communities (**Columbia, The Headlands, Bay Colony, Freeport, Baywood
    Village**) enforce HOA-managed preferential residential permits and
    **2–4 hour weekday street limits** with Alameda PD (`harborbay.org`,
    `alamedaca.gov`). Neighborhood overflow is routinely ticketed.

Open design question: how to say this in the app at the right
moment. Starting points, none decided:

- A quiet per-terminal "good to know" line, shown only when it applies: the
  rider's way of getting there is Drive, it is a day and time the note
  covers, and the boat is one the note affects. Example: "Seaplane parking
  often fills by 8:30 on Tue–Thu".
- When the lot is likely full for the boat the rider is aiming at, show a
  working fallback next to it (e.g. Harbor Bay or Oakland, or Main Street on
  weekends), with its arrival time, so the trade-off is visible.
- Same rules as advisories: WhenBoat's words, labelled as ours, never the
  operator's; a note never changes the answer or a reminder. "Often" and
  "usually", never a claim that the lot is full right now (we have no live
  data).
- Where the facts come from and how they stay current: owner-written notes
  per terminal with a checked date, like advisories, rather than anything
  scraped.

### Pay-for-parking (and validate) reminder

Remind riders who probably drove to pay or validate parking when they arrive
at a terminal where it's required. Possible triggers: the rider's mode is
Drive and they arrive at the terminal (location, on the device, only if they
have it on), or a line on the "On my way" Live Activity as they reach the
terminal.

Verified parking rules by terminal (checked 2026-12-06):

| Terminal | Fee & days | Hours | How to pay / validate | Overnight |
|---|---|---|---|---|
| **Alameda Seaplane** | $0.75/hr or $3/day, **Tue–Thu** (free Mon/Fri/wknd) | 6 AM–4 PM | ParkSmarter (can pay after boarding), text, or kiosk | No |
| **Harbor Bay** | $0.75/hr or $3/day, **Tue–Thu** (free Mon/Fri/wknd) | 6 AM–4 PM | ParkSmarter (can pay after boarding), text, or kiosk | No |
| **Oakland (Jack London Sq.)** | **Free up to 12 hrs** with validation (101 Washington St Garage) | Daily | Validate on dock or onboard (near bar/bow); typing the **last 6 digits** works if the barcode scanner balks ($20 lost ticket) | No |
| **Vallejo** | **~$8 / 24 hrs** (~$50/mo) | **24/7/365** | City of Vallejo waterfront garage & surface lots | Yes (up to 5 days) |
| **Main Street Alameda** | Free (~324+ spaces) | — | — | No |
| **Richmond** | Free | — | — | No |
| **South SF (Oyster Point)** | Free | — | — | No |
| **Mare Island** | Free | — | — | No |

### Bikes

**Built: bike timing to the terminal.** `Bike` in `Getting
there` is estimated from where you are like walk and drive (the travel
table's bike layer, the pace, On my way, the widgets' usual time and the
web board): [travel-time.md "Bike"](domain/travel-time.md#bike). What
follows stays an idea: nothing models bike capacity or full racks.

Some sailings can't take any more bikes (first-come, first-served; crew cut
off bike boarding once designated stowage is full for egress safety). No live
count exists, so any note can only say "often full", never a count.

Verified rules & vessel capacities (`sfbayferry.com`, `alamedaca.gov`, checked 2026-12-06):

- **Vessel bike capacity:**
  - *Hydrus* class (*Hydrus, Cetus, Carina, Argo*): **50 bikes** (lower aft deck)
  - *Gemini* class (*Gemini, Pisces, Scorpio, Taurus*): **34 bikes** (bow)
  - *Dorado* class (*Dorado, Delphinus, Karl, Zalophus*): **25 bikes** (some sources cite 25–35+)
  - *Pyxis* class (*Pyxis, Lyra, Vela*): **24 bikes** (sometimes cited as 25; lower aft deck)
  - *Peralta*: **20 bikes**
  - *Bay Breeze*: smallest bike capacity in the fleet (community-reported; exact official number unverified)
  - *MV Woodstock* (Oakland–Alameda Water Shuttle): **14 bikes** (+ 31 passengers; exterior racks, cargo bikes & strollers welcome)
- **E-bikes & cargo bikes:** Class 1–3 e-bikes (≤ 750W) and compact cargo /
  recumbent bikes **≤ 7 ft** long are allowed. **Must be powered off** in
  terminals and onboard; **no onboard charging**. Oversized cargo bikes
  (> 7 ft), trailers, and tricycles are prohibited. Stricter enforcement on
  bulky setups during weekday peaks (**7:00–9:00 AM**, **4:30–6:30 PM**).
- **Saltwater spray (community-reported):** outer-deck racks expose bikes and
  e-bike displays/batteries to bay spray on choppy crossings.

### Service cuts

- **Verified (November 2, 2026 schedule, `sfbayferry.com` / `ktvu.com`):**
  WETA enacted targeted cuts and route shifts driven by surging diesel fuel
  costs and operating efficiency:
  - **Vallejo:** permanently eliminated the weekday **11:30 AM** northbound
    SF → Vallejo departure (11:05 AM and 12:10 PM remain).
  - **Main Street Alameda:** eliminated weekday Oakland ↔ SF stops at Main
    Street, consolidating weekday Alameda–SF commuters onto expanded
    **Alameda Seaplane** and **Harbor Bay** schedules.
  - **South San Francisco:** separate temporary dredging suspension ran
    Nov 1–30, 2026 (reopened Nov 30 / Dec 1).
  - **Fares:** WETA shifted to route-specific fare adjustments (~4% on select
    routes) to offset fuel/operating inflation.
- **Feature idea:** the timetable import picks up new schedules by itself; the
  value here is warning riders *ahead of time* when a newly published future
  timetable drops a sailing they regularly catch (an advisory, or a "this
  sailing ends after …" note computed from the schedule diff).

### Other gotchas regulars know (checked 2026-12-06)

- **SF Ferry Building gates (`sfbayferry.com`).** The apps name the gate from
  the timetable ([data-pipeline.md](data-pipeline.md#gates)), which can differ
  by sailing:
  - **Gate E:** Vallejo (+ Ballpark Short Hop)
  - **Gate F:** Richmond & Alameda Seaplane (plus some Harbor Bay)
  - **Gate G:** Oakland & Main Street Alameda
  - **Gate B (north side):** Golden Gate Ferry & Treasure Island Ferry — easy
    for visitors to line up at the wrong operator's gate.
  - **Boarding:** gates typically open **~10 min** before departure; official
    guidance is **10–15 min** early (**5 min** minimum), no hard minute
    cutoff, but crew close the gate once the line finishes boarding. Arrive
    20–30 min early on sunny weekends or game days. Everyone must disembark at
    the end of a trip (no continuous round-trips).
- **Last-boat & day-of-week traps (verified in live timetable `2026-11-02..2027-02-28`):**
  - **No weekend service:** Alameda Seaplane, Harbor Bay, South SF. (Weekday
    Seaplane riders going to SF on Sat/Sun must switch to **Main Street
    Alameda**.)
  - **No weekday SF service:** Main Street Alameda (`Main Street → SF` is
    Sat/Sun only).
  - **Woodstock (Water Shuttle):** **no Monday service**, **1–2.5 hr midday
    crew/lunch breaks**, and **Tue–Thu ends 2 hours earlier** (last boat
    7:30 / 7:41 PM) than **Fri–Sun** (9:36 / 9:25 PM).
  - **Early weekday last boats:** South SF → East Bay **5:30 PM**; SF → Harbor
    Bay **8:10 PM**; SF → Vallejo/Mare Island **8:10 PM** (8:40 PM wknd);
    SF → Richmond **8:15 PM** (8:50 PM wknd); SF → Oakland **9:35 PM**
    (10:15 PM wknd); SF → Seaplane **10:35 PM** (while outbound Seaplane → SF
    stops at **7:50 PM**).
- **Event days — Oracle Park & Chase Center (`sfbayferry.com`):**
  - **Clipper is NOT valid on direct event ferries.** Riders must pre-buy
    event tickets in the SF Bay Ferry app/portal, and they frequently sell
    out.
  - Return boats leave strictly **30 min** after the final out/buzzer (allow
    15–20 min to walk from Chase Center to Pier 48).
  - Fallback: regular commuter ferries into the Ferry Building *do* take
    Clipper; a Chase Center event ticket includes free Muni.
- **Fare & Clipper 2.0 quirks (`sfbayferry.com`, live since Dec 10, 2025):**
  - **Tag on AND tag off:** SF Bay Ferry charges max route fare on tag-on and
    refunds the difference on tag-off; forgetting to tag off bills the max
    fare (unlike Golden Gate Ferry, which is generally tag-on only).
  - **Contactless bank cards & Apple/Google Pay:** accepted for **full adult
    fares only** (same tag-on/tag-off rule; beware card clash in wallets).
    Youth, Senior, RTC/Clipper Access, and Clipper START discounts still
    require a Clipper card.
  - **1 card/device per rider:** groups and families must use the SF Bay Ferry
    mobile app.
  - **Transfers:** up to **$2.85** automatic inter-agency discount within
    2 hours using the same Clipper or contactless card.
  - **BayPass:** valid on SF Bay Ferry, still requires tagging on and off.
  - **Woodstock Water Shuttle:** **free** — no Clipper or ticket needed.
- **Weather (community-reported):** upper decks get cold and windy once
  underway even on warm East Bay days.

### Remaining research / verification

- Confirm exact `Bay Breeze` bike capacity and whether specific sailings
  publish assigned vessel classes in GTFS/realtime.
- Ground-truth exact overflow tow/ticket zones near Seaplane Lagoon and
  typical fill times at Harbor Bay.
- Track any future WETA fuel/budget schedule cuts beyond the Nov 2, 2026
  timetable.

## Live vessel awareness via AIS (post-v1)

Deferred on purpose for v1 ([product.md](product.md) §6: ship the timetable
first). Researched **2026-12-06**.

Using VHF Automatic Identification System (AIS) broadcasts could give
WhenBoat independent vessel awareness without 511 or Swiftly:

- **Assigned vessel → bike capacity:** identify which boat is inbound (e.g.
  *Hydrus*, 50 bikes, vs *Peralta*, 20 bikes) for bike commuters.
- **Boarding & departure confirmation:** confirm a vessel is actually at the
  pier or pulling away (upgrading timetable-only `likely boarding` /
  `departed` cues).
- **Independent delay detection:** surface late-running boats and updated
  arrival/pickup times while still keeping Invariant 4 (a late boat never
  adds time to leave-by).

### Data sources & exchanges (checked 2026-12-06)

| Source | Access model | Access terms (see each site) | Notes |
|---|---|---|---|
| **Own SDR station (`AIS-catcher`)** | Passive receive-only VHF on **161.975 / 162.025 MHz** | WhenBoat's own receiver; receive only, never transmit | One TCXO RTL-SDR monitors both AIS channels simultaneously and HTTP-POSTs filtered JSON to a Cloudflare Worker (~2–10 s latency, no rate limits). Indoor/attic 162 MHz dipole: ~5–15 NM LOS; rooftop marine whip: ~30–50+ NM LOS. |
| **AISHub (`aishub.net`)** | **Free barter exchange** (contribute a local SDR feed → receive aggregated REST JSON/XML/CSV or NMEA) | Members contribute a feed; attribution line `Data: AISHub contributors` with a link to `https://www.aishub.net` | ~1 req/min API polling. Pairs well with an own SDR for redundancy and North Bay / Vallejo coverage behind terrain. |
| **Open Waters AIS (`openwaters.io`)** | Open replacement for AISStream (`wss://ais.openwaters.io/v1/stream`, GeoJSON bbox API; `aiscast` is AGPL-3.0) | Free tier, contributor tier and paid plans (openwaters.io) | SF Bay coverage depends on active local feeders. |
| **AISStream (`aisstream.io`)** | Previously free WebSocket | **Do not use** — shutting down permanently **2026-12-31**; new signups and API keys already disabled | — |
| **MarineTraffic / VesselFinder / Spire** | Commercial paid APIs | Paid plans | — |
| **Digitraffic / NOAA MarineCadastre** | Open government data | Free, published under CC-BY | Digitraffic is Northern Europe only; MarineCadastre is historical only (USCG NAIS has no public live stream). |

### What SF Bay ferries broadcast & technical catches

- **Mainline SF Bay Ferry & Golden Gate Ferry vessels:** under
  **33 CFR § 164.46**, passenger vessels certificated for > 150 passengers or
  ≥ 65 ft must broadcast **Class A AIS** (e.g. *Hydrus* MMSI `367765240`).
  ITU-R M.1371 reporting intervals: **2 s** cruising (> 23 kn), **6 s** at
  14–23 kn (2 s turning), **10 s** at 0–14 kn (3.3 s turning), and **3 min**
  when moored (< 3 kn).
- ***MV Woodstock* (45 ft, 31 passengers):** below the mandatory Class A
  threshold; may run Class B (~30 s underway / 3 min stopped, lower power) or
  no transponder. Needs an over-the-air SDR check during shuttle hours.
- **Trip matching is the hard part:** AIS broadcasts MMSI, position, speed,
  heading and nav status—not GTFS trip IDs. Mapping vessels to scheduled
  sailings requires pier geofences, corridor/heading matching, and careful
  handling of deadhead runs, multi-stop trips, vessel swaps, and spare boats
  moored near active berths.

### Open verification before a spec

- Catalogue exact MMSIs for the active SF Bay Ferry, Golden Gate Ferry, and
  (if equipped) *MV Woodstock* fleets via SDR capture.
- Measure actual Bay-wide line-of-sight reception (Central Bay vs Richmond,
  South SF, Vallejo/Mare Island) and confirm AISHub contributor density in
  the North Bay.

## Calibrating "when to leave" from real trips

From a real morning: a rider driving to Alameda Seaplane
for the 7:25 AM boat set off 29 minutes before departure; the app's plan
at that moment worked out to 17 minutes door to boat ("Leave here in 12 min").
The rider's own judgment was that the app's time was far too late: it has
to cover finding a parking space, the walk from the lot and standing in the
boarding line, not only the drive.

What this says about the model:

- **Driving needs three parts, not one:** the drive, then parking and the
  walk from the lot, then the line. Today a drive plan is the rider's typed
  minutes (or the drive estimate) plus one "parking and walk" number per
  terminal. There is no allowance for the line at all.
- **The line is a per-terminal, per-time-of-day fact.** Commute-hour boats
  at busy terminals have one; midday boats mostly don't. Boarding usually
  starts about ten minutes before departure, so "be in line by" is earlier
  than "the boat leaves".
- **The defaults should start cautious for drivers** and let "I'm quick"
  pull them in, rather than start tight and rely on riders to add a buffer.
- **Learn from what riders do.** The commute-model spec already proposes
  remembering trips on the device; the time a rider actually leaves for a
  boat is the best evidence of their real door-to-boat time, and should
  raise the app's time for that terminal quickly.
- **It's a curve, not a number:** at commute hours it
  takes longer to park and the lines get long; off-peak both shrink. The
  allowance should follow the time of day at each terminal.
- **San Francisco Ferry Building:** there is no parking, but the boarding
  lines get very long at specific hours (rider-reported; hours to be
  pinned down). The line allowance there applies to everyone, whatever way
  they arrived.
- **How people reach the Ferry Building:** some take a ride-hail or
  robotaxi, and some connect from the Muni streetcar lines. Neither is
  "walk" or "drive and park": a drop-off has no parking time, and a
  streetcar connection has its own wait. Worth a "dropped off" way of
  getting there, and later a transit connection.
- Collect a handful of real door-to-lot, lot-to-line and line-to-boat
  times at Seaplane, Harbor Bay and Main Street before changing numbers.
- **Decided:** raise the driver defaults, marked provisional, rather than
  wait for more trips: Seaplane's parking and
  walk 12 min (was 6) and an 8-minute line allowance on its weekday
  commute-hour boats. The rule, what is built and the open questions are
  in [domain/travel-time.md](domain/travel-time.md#driver-defaults-provisional).
  The timed trips are still wanted, to replace both numbers.

### Short walks read slow (not a bug)

A place at Alameda Point 0.3 mi from Seaplane Lagoon reads
`0.3 mi away · 20 min walk`, and one 0.2 mi from Larkspur reads
`0.2 mi away · 19 min walk`. Neither is a routing or table error.
GraphHopper's own `foot` route from the Alameda spot is 695 m, 8.3 min (via
Orion and Viking Streets, no lagoon detour), and from the Larkspur spot
493 m, 5.9 min. The journey line shows the walk band's upper bound, built as specified
([travel-time.md](domain/travel-time.md#lookup-fix--band)):

- the worst path from anywhere in the fix's 125 m cell (and in any cell the
  accuracy disc touches), not from the fix, plus the cell's 180 m diagonal
  pad, in units of 50 m: the Alameda cell holds `hi` = 22 units
  (`ceil((worst path + 180 m) / 50)`, so a worst path of 871–920 m; the
  points sampled across the cell routed 600–850 m, so the table's worst
  corner is longer still);
- at 4 km/h, 3/4 min per unit: ⌈22 × 3 / 4⌉ = ⌈16.5⌉ = 17 min;
- plus the age pad, ⌈1.5 × 120 s / 60⌉ = 3 min: 20 min.

At Larkspur the accuracy disc crosses into the next cell (21 units, not the
fix's own 16), giving 16 + 3 = 19. The fixed parts (the pad, the cell's
spread and the age pad, about 7 min) dominate a short walk, so under half
a mile the label runs two to three times the routed walk. From about 0.7
mi it reads like a slow walk (Alameda Point at 0.7 mi: 30 min for a
1,482 m route), which is where the store screenshots stand. The idea: a
separate, tighter label for the journey line, such as the routed time of
the fix's own cell, while the leave time keeps the conservative bound.

## Rider feedback and crowd-sourced terminal data

The curves for parking, lines and travel time
should be fitted to what really happens, and riders are the only source.

- **"Did you make it?"** After a boat the rider was aiming for, ask once,
  gently: made it, missed it, or took a different boat. With opt-in, also
  keep how long it really took them door to boat.
- **Quick questions now and then,** one tap each and easy to ignore: is the
  line long today? is there still bike parking? how full is the boat? how
  full is the parking lot?
- **What it feeds:** the per-terminal, per-hour allowances for parking and
  the line, the "often full by" notes, bike-space warnings, and the rider's
  own usual time.

**This stays inside the rules and goals.**
The responses are opt-in, entirely optional and anonymized, and the data is
used to improve the estimates for everyone. That is the same footing
AGENTS.md invariant 5 already gives any future reporting: nothing is sent
until the rider turns it on, there are no accounts or identifiers, and the
service keeps no profile of a rider. What changes is only what an opt-in
report may contain (an answer about a terminal and a boat, not just a route
count), which the spec for this feature must spell out and the privacy page
must say in plain words.

The shape:

- **Two tiers.** On the device only, with no sharing: the rider's own
  answers tune their own estimates (this needs no server and could ship
  first). Shared, opt-in only: an answer leaves the phone as an anonymous
  report.
- **What a shared report holds:** the terminal, the boat or a coarse time
  bucket, the question and the answer. No account, no device or install
  identifier, no location, no free text. Whether the rider "made it" is
  shared only as a count.
- **Off until the rider turns it on,** with plain words about what is sent,
  and a list in Settings of what was sent. The privacy page, the App Store
  privacy label and Play's data safety form all change when this ships.
- **Never nag:** at most one question per trip, rare random ones, none
  while the rider is rushing for a boat, and a "don't ask me" switch.
- **Honest use:** crowd answers set "often" and "usually" wording and
  defaults; they are never shown as live conditions unless enough recent
  reports exist, and then labelled as riders' reports.
- Abuse and noise: rate limits, sanity ranges, and a minimum number of
  reports before anything changes for other riders.

## Playful touches (easter eggs)

Small, optional delights on the track that make the app feel human. None of them carries information, so none may change what the track
says about the timetable.

**Specified** in the motion spec's
[§17](design/studies/motion/spec-draft.md#17-playful-touches).
**Built** on Apple and Android in both apps (the tap's wobble, the haptic,
the synthesized splash); the web board has the wobble only (no haptic, no
sound). The track continuum ([design/track-continuum.md](design/track-continuum.md),
built on every panel) changed two of them: a tap now also shows the
engine's caption for that boat or the buoy, and the boat that left no
longer lingers as a mirrored outline but glides on under the pier at 55 %,
then 32 %, for its 2 minutes and fades. **Not checked:**
nobody has heard the splash or felt the haptic on a device, the Mac click
has not been driven, and Reduce Motion has not been checked on a device.

- **Tap the boat:** it bobs faster for a moment and rocks a little side to
  side, then settles.
- **Tap the buoy:** the same, a quick wobble.
- **A subtle splash sound** on the tap. It should follow the phone's silent
  switch and the app's sound setting, and stay out of the way of the horn.
- **A missed boat lingers:** after its departure time the boat turns away
  from the dock, stays for a minute or three as it heads out, then slowly
  fades. First built as a dimmed, mirrored outline that pulled clear of the
  pier; the track continuum replaced it with the boat going on under the
  pier.

Settled in §17: how the linger stays honest (a dimmed, mirrored outline
with no label, clear of the pier within seconds, never one of the track's
boats),
haptics, Reduce Motion (no wobble, no linger animation), VoiceOver and
TalkBack (decorative, not announced, not focusable; the track continuum
has since made each drawn glyph an element that speaks the engine's
sentence). Still open:
whether 2 minutes is right, which way the boat heads, whether the dimmed
pull-away and the quiet turn read right, whether the wobble is big enough,
and how the splash sounds (it must not ship unheard).

## Languages

Built: Spanish, Chinese (Traditional and Simplified), Tagalog and
Vietnamese on every surface ([localization.md](localization.md)). Spanish
has had a first native speaker's review; the rest of Spanish and every
other language are machine-translated. Still open: a
native-speaker review of each language, and more languages if riders ask.

## Smart getting there (removed in 1.1; to come back smarter)

`Walk or drive` (`auto`) was the one `Getting there` choice that decided for
the rider: it walked while the walk estimate was at most 25 minutes and
drove beyond that. It was removed from every platform for 1.1
([commute-model.md "Getting
there"](domain/commute-model.md#getting-there),
[design/mode-picker.md](design/mode-picker.md#four-segments-why-walk-or-drive-went)).
It always showed the upper-bound time of whichever mode it picked, and
never said which way was better. Being explicit beats a guess the rider
can't see.

The idea, for when it can be done well: instead of silently showing the
upper-bound time of whichever mode a rule picked, **say which way is better
for this boat and why**, from what WhenBoat already knows on the device:

- the walk, bike and drive estimates from here (the travel table), and how
  far it is;
- parking at the terminal (the driver defaults' `parkAndWalkMinutes`, and
  the boarding line where there is one, such as Seaplane's weekday mornings);
- a ride-hail (Uber, Lyft, Waymo) as its own option: a drive without
  parking, but with a pickup wait. WhenBoat has no data on pickup waits today
  and must never call a service or send a location to find one, so any wait
  would be a stated assumption, not a live figure;
- the boats: whether walking still makes this boat, and what a faster way
  buys (`Walk: the 5:20 if you leave now. Drive or a ride: the 5:20 with 10
  minutes to spare.`).

It would be a suggestion beside the rider's own choice, never a silent
switch: the answer stays the way the rider picked, one tap on the mode row
changes it, and the conservative rules hold (round toward `Leave now`; a
suggestion never makes a leave time later than the chosen way's). Open
questions before it is specced: where it shows (the answer
panel, the journey line, a note under the row), how often (only when the
chosen way can't make the next boat, or always), whether naming ride-hail
brands is wanted, and the copy in six languages. It is a rule change, so it
starts in the fixtures on all three engines.

## The App Clip (deferred)

Running WhenBoat from a shared link on an iPhone without installing it.
Deferred: less important than the work it takes. The draft spec stays in
[share-links.md](domain/share-links.md), "The App Clip". Share links
themselves are not deferred: on a device without the app they open the
whenboat.app board for that route.

## Accessibility

A full accessibility pass of both apps (WhenBoat and Woodstock) on both
platforms (iOS and Android): VoiceOver and TalkBack on real devices, Dynamic
Type and font scale at the largest sizes, contrast, Reduce Motion, Switch
Control and keyboard access, and the motion track.
Build 4 ran automated audits of every screen (XCUITest on Apple, ATF on
Android, light and dark, default and largest text) and an axe pass on the
web board; the pass by a person on real devices is still the idea.

## Already specified, not built

See [README.md](README.md): share links (the apps open them but have no
share button) and connections beyond the timetable. The commute model and
the Live Activity's "On my way" were built in build 3 on their recommended
options ([state.md](state.md)). Bike timing to the terminal is built
(above under Bikes). The App Clip is
deferred (above). Golden Gate Ferry is live in production
([data-pipeline.md](data-pipeline.md), "Several operators in one
region").
