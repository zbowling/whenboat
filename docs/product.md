# What WhenBoat is for

> **Guidance, not a spec.** Why WhenBoat exists and what it's trying to get
> right, in the owner's own words where possible: short quotes from their
> voice message of 2026-12-06 and earlier direction
> ([Appendix](#appendix-sources)). *Our reading* marks inferences that
> aren't the owner's words.
>
> Rules and strings live in [domain/](domain/leave-time.md) and the
> [golden fixtures](../service/fixtures/README.md), and they decide what the
> apps do. The exception is a later, dated owner decision recorded here that
> a spec hasn't caught up with: don't defend or build on the stale rule.
> Change it the normal way (spec, then fixtures, then every engine:
> [AGENTS.md](../AGENTS.md) invariant 1); until that lands, the built
> behavior stays. Raise any other conflict with the owner rather than
> quietly "fixing" either side.

## In one paragraph

WhenBoat is for **ferry-first commuters**: people who want the boat to be
their commute, and who plan around it "a little bit, but not too much".
General transit apps don't serve them. WhenBoat starts from the ferry and
answers the questions a rider asks around it: *how much longer can I stay?
When do I leave? When will I get there? Am I still going to make it?* It
answers at a glance and honestly, on the rider's own device, with no
account and no signal needed, and it should feel **fun and animated, but
calm**. It covers San Francisco Bay Ferry and Golden Gate Ferry, plus
Angel Island Tiburon Ferry and Treasure Island Ferry
([§7](#7-coverage)). **Woodstock by WhenBoat** uses the same engine for a different
rhythm: a frequent little shuttle where you catch whichever boat comes
next.

## Before any user-visible change

- **Name the core moment** ([§3](#3-the-core-moments)) it makes faster or
  clearer. If there's none, ask why it's there. If it makes one slower (an
  extra tap, a busier screen, another setting), it needs a strong reason.
- **Check it for Woodstock too:** does it still read right for someone
  catching whichever boat comes next?
- **When unsure, pick the simpler option:** fewer settings, fewer words, no
  new permission. Simple doesn't mean dull; fun motion is wanted
  ([§4](#4-principles)).
- **Bring choices to the owner** for product wording and anything in
  [§5](#5-decisions-still-open): studies first, the owner picks, then
  fixtures and code.
- **Keep this page current.** When the owner changes the *why*, add a dated
  line here. The *how* goes in the spec.

## 1. The problem: ferry-first commuters

The owner, on what's wrong today:

- Transit apps "do not prefer the ferry because it doesn't come as
  frequent."
- They "don't consider you driving to the ferry terminal and parking ...
  And then that's your commute."
- They're all-or-nothing about buses: if "there's no good bus transfer, ...
  it just never recommends the ferry."
- So: "people want to be ferry first commuters, and that's the problem, is
  there's no app for them, and that's what we're solving."

**The rhythm.** A boat comes "every 30 minutes or every hour or whatever,
depending on the ferry route": not often enough to just turn up, but you
plan around it only "a little bit, but not too much because it does come
frequently enough." WhenBoat lives in that gap.

*Our reading:* WhenBoat assumes you're taking the boat; it doesn't compare
modes or plan door to door. Driving and parking are first-class: the
from-here estimate covers walking, biking and driving, with drop-off and
the park-and-walk to the gate (bus and other ways aren't estimated;
[travel-time.md](domain/travel-time.md)). The value is in the time *around*
the sailing: before you leave, on the way, and the evening before.

## 2. Who it's for

**WhenBoat: the commuter**, whose day has a boat at each end. They know the
route; what they lack is the mental math done for them, right now.
Occasional riders and visitors are welcome (the web board needs nothing
installed). *Our reading:* when their needs pull apart, design for the
commuter.

**Woodstock by WhenBoat: the shuttle rider.** The Oakland–Alameda Water
Shuttle comes "incredibly frequent" ("one basically every 30 minutes most of
the time, except during the break"; the timetable is the source of truth,
and [woodstock.md](design/woodstock.md) measures about 20–22 min), but "it
doesn't come every day of the week" (no Monday service). So "it can't really be a commuter
thing", and "you don't have to live by the timetable as much". Riders catch
whichever boat comes next, and missing one is low-stakes
([woodstock.md, "How riders use it"](design/woodstock.md#how-riders-use-it)).

**Same engine, two mindsets.** What's right for the commuter (a "usual
boat", a tense missed-boat moment) can be wrong for the shuttle rider, and
the other way round. Check both.

## 3. The core moments

The moments the apps exist for, from the owner's own days.

### At the office: "how much longer can I work?"

The owner's routine: at the office, someone picking them up wants to know
when they'll be home. They could work 20, 40 or 60 more minutes, and want
to glance at when to leave for each boat so they can say when to be picked
up.

So the rider needs the next few boats, each with **when to leave** and
**when it arrives** on the other side. The arrival is part of the answer:
it's the pickup time the rider passes on
([commute-model.md](domain/commute-model.md)).

### On the way: "did I leave too late? Do I need to call?"

Once moving, the question isn't *when to leave* any more: "you're either
beating or not beating that estimate", and "ideally, you just stay above the
green line. You may fall below the red line there." If the rider won't make
this boat, show the next one they can, in a fun way, and its arrival, the new time for the call. It has to be a glance:
the Lock Screen or the Dynamic Island.

[live-activity.md](domain/live-activity.md) has three meanings, *on track*,
*might make it* and *can't make it*; the words come from the engine and
fixtures, not from this list. The lead was settled on 2026-12-06 (`You have 14 min`, [§4](#4-principles)); whether to detect
progress at all is open ([§5](#5-decisions-still-open)).

### In the evening: planning tomorrow

Riders "live backward from the next boat". Late in the
evening the question becomes when to leave tomorrow and when to set the
alarm; one "first boat tomorrow" isn't enough. Through the day it's the
smaller version: wrap up now, or keep going and catch the next one?
([plan-ahead draft](design/studies/plan-ahead/spec-draft.md).)

### Woodstock: "do I wrap up quickly?"

"I'm shopping at Target and I want to walk over and catch the thing home. Do
I wrap up quickly?" The rider needs the next shuttle and the one after, from
where they are, in a relaxed tone. Miss this one and the next is simply
there.

## 4. Principles

**A heads-up display for quick mental math.** It should "give you that
heads-up display so you can do that quick math in your head." The
headline is the engine's answer for the next boat you can catch, chosen by
fixed rules ([leave-time.md](domain/leave-time.md#choosing-the-answer)).
Beyond it, lay the options out (leave time and arrival for each) and let
the rider do the math. A highlight with a reason the rider can see, such as
a connection ([connections.md](domain/connections.md), built in the
timetables), is fine; "best boat for you" logic outside the engine and
fixtures isn't. The glanceable surfaces (widgets, Lock Screen, watch, Mac
menu bar) matter as much as the app.

**Fun and animated, but calm.** "I want this app to be fun and be animated."
Fun is a goal in itself: "little fun animations in the app. Especially
iOS/Mac", in and out, while loading and when boats leave, and a fun way to
show "I won't make it for the next boat but I can make the one after it".
Keep it gentle, and fully off under Reduce Motion. Calm is about layout: a
busy design was rejected as "sooo busy… an AI slop poster" (2026-12-05),
and the calm v3 "Sky panel" keeps one playful element in its static layout
(the boat on the wave). That's layout restraint, not a cap on motion.
Motion shows that the clock is live, never where the boat is. See
[design/](design/README.md), [history.md](design/history.md) and the
[motion spec](design/studies/motion/spec-draft.md), which is built and
amended by [track-continuum.md](design/track-continuum.md).

**Dynamic, not hard-coded.** Firm: no "name your
commute" setting and no hard per-commute values ("I don't want the user
just to like set all of their commutes as a hard value in the app"). The
app works out the time to the terminal from where the rider is.

Earlier leaning (2026-12-06): "maybe the setting is more to add a fudge
factor to your typical commute": "add a minute, subtract a minute, based on
your typical pace." Plus for the office elevator and security; minus for
"it only takes me 10 minutes to walk to the ferry, but we're conservative
and estimated 15."

**Pace and buffer** ([commute-model.md](domain/commute-model.md), built on
its recommended options):

- The setting is a friendly **pace** choice, a percentage on the time
  WhenBoat works out ("I usually need a few more minutes", "I'm fast", "or
  something fun"), plus an explicit **buffer** to arrive early ("because
  maybe the line gets long"), default 0. No typed-minute steppers as the
  normal control. (The default is 5, Woodstock's 2; a 0
  stored before that becomes the default once; see
  [Arrive early defaults to 5](domain/commute-model.md#arrive-early-defaults-to-5).)
- "We should just ask for location": one clear ask in setup, with the
  reason. The typed screen is only the fallback for a rider who refuses,
  with no nagging.
- "Just be automatically smart and try to do the right thing every time":
  the closest terminal across all terminals, the likely destination, and
  earlier trips remembered on the device (terminal pairs and times only) so
  the return journey is assumed later the same day. A manual pick always
  wins with one tap. The draft keeps a little more than pairs and times
  (the terminal the rider was nearest and the estimate's minutes), says so
  in its copy, and asks whether to
  ([commute-model.md](domain/commute-model.md#trip-memory), question 4).
- On the way the headline is `You have 14 min`.
- **2026-12-07, the journey line**: "show roughly how long we think it
  takes to travel to that terminal somewhere subtle … don't clutter the UI
  too much", then "yeah lets try the journey line thing. then after the
  destination terminal we can have a dots fade out after to imply it's not
  the end of your journey". One quiet line above FROM, `You · 0.6 mi away ·
  15 min walk`, and fading dots after TO.
  Built in the engines and on the screens (build 4)
  ([commute-model.md](domain/commute-model.md#the-journey-line)).
- **The timetable is a table**: "We almost need column headers to tell us
  what that column is … maybe we just make it look like an actual tabular
  thing." Leave, Departs and Arrives have heads, and a fourth column names
  the likely boat and how many people and bikes it carries
  ([likely-boat.md](flows/likely-boat.md)). The answer names its boat too,
  and a tap there finds it in Live boats.
- **A boat still in port**: "No more boats isn't correct.
  It's just that I couldn't walk to the boat in time. I could get there if
  I biked or drove." While the last boat today is still at the dock, the
  answer talks about that boat: `Leave now` when it is tight, `Too late to
  walk` with the faster way that would make it, or `Past your leave time`.
  `No more boats today` is only for after it has gone
  ([leave-time.md](domain/leave-time.md#a-boat-still-in-port)).

- **Location is still the rider's choice**, and every moment in §3 must
  work with it off, denied or approximate. It is off by default. Since
  build 3 the first run asks once (`Use my location` or `Pick a terminal
  myself`, the only control that raises the OS prompt), and nothing else
  prompts at launch
  ([commute-model.md](domain/commute-model.md#the-first-run),
  [travel-time.md](domain/travel-time.md#opt-in-and-permissions)).
- **Built on the specs' recommended options**
  ([commute-model.md](domain/commute-model.md),
  [live-activity.md](domain/live-activity.md)); the share link is not
  built.
  - Pick the direction from location: "at work I see the work terminal, at
    home my local terminal". Reverses travel-time.md's "Location still
    never picks the direction"
    ([commute-model.md](domain/commute-model.md)).
  - Keep reading location on the device during a Live Activity trip the
    rider starts, to say whether they'll make the boat. Reverses
    travel-time.md's "one-shot fixes only" and "never in v1" for the Live
    Activity, for that trip only ([live-activity.md](domain/live-activity.md)).
  - Share a ferry as a link that opens without installing the app: "people
    can share a link to ferry and the user can run it without doing a full
    app install" (an iOS App Clip, deferred to
    [ideas.md](ideas.md#the-app-clip-deferred); the web board for everyone
    else; draft spec [share-links.md](domain/share-links.md)).
- **The web board asks too**: "the web version
  should ask for location permissions and do the same things".
  travel-time.md's platform table says yes for the web board
  (whenboat.app), and it's built; whenboat.com stays location-free.
- The opt-in location estimate (`Estimate from my
  location`, `Use my location` since the commute model) is built in the apps on iPhone, iPad and Android phones and on
  the web board; with it off, they use the rider's typed minutes. The
  commute model replaced the commute windows (morning to work, evening
  home) in build 3, with a one-time migration of saved commutes.

**Honest and conservative.** When unsure, tell the rider to leave earlier;
a late boat never buys time (invariant 4). A rider's own minus is the one
open question ([§5](#5-decisions-still-open)). **Never imply live boat
tracking**: the boat on screen is the timetable counting down. **Never
promise a connection**: WhenBoat works it out from the timetable. Say "you
can't make it" only when that's certain, and never present data that has
run out as "no service".

**On-device, private, offline-first.** No accounts or server-side
profiles, location never leaves the device unless the rider turns on `More exact times`, and v1 sends no telemetry
([privacy/inventory.md](privacy/inventory.md)). The apps answer from the
first launch with no signal ([architecture.md](architecture.md)).

**Keep v1 simple; decide scope creep on purpose.** "I do want to keep this
simple for this initial release. And then we can decide what features make
sense to scope creep into this." The same message ends "crunch on all this,
and let's just do everything." They fit together: work every point here
through as specs and studies (the commute model, the wording options) and
add Golden Gate Ferry, while the scope creep the owner named
([§6](#6-not-now-on-purpose)) stays out of v1. Ask before building any new
big idea.

## 5. Decisions still open

The owner's open questions from 2026-12-06. **Present options; don't
decide.** The owner picks.

1. **The wording on the way.** Before you leave, the answer counts down to
   the leave-by; once you're moving, "it's less about leave by time because
   you are leaving." Maybe "our terminology needs to change and flip around
   this a bit": "you have this many minutes to get to the ferry, you could
   make it." On the motion concept's buoy (it marks the leave-by on the
   boat's track): "that's why I like that buoy metaphor that you came up
   with almost, but we just need to be clear." Don't change today's leave
   wording on your own; bring studies with options, and strings go through
   the fixtures once chosen. (The on-the-way lead was settled later that
   day: option A, `You have 14 min`,
   [live-activity.md](domain/live-activity.md).)
2. **Whether, and how, to detect progress.** "Should we detect you're
   progressing or not?" The owner listed motion or health sensors, GPS, or
   neither ("just go with simpler terminology"), and doubted the whole idea
   in the same breath: "Or if that is just overcomplicating the whole
   thing". Also: "I don't know if we should be like live tracking their
   location." Working direction: GPS only, in a trip the rider starts
   ([live-activity.md](domain/live-activity.md)). Built that way on the
   recommended default; the owner's pick is still open. Our
   recommendation, not the owner's: no motion or health sensors in v1,
   because they'd add a permission and a privacy story for a small gain.
3. **How far a faster pace may go.** A quick pace moves leave-by later
   than the conservative estimate. That relaxes invariant 4, by the rider's
   own choice. A firm, current fix may give more time than the rider's usual
   time, only for today's boats within 90 minutes and never below the band's
   floor; any other estimate only moves a leave-by earlier
   ([leave-time.md](domain/leave-time.md#inputs)). Built with a floor that
   keeps every pad ([commute-model.md](domain/commute-model.md#the-floor)),
   on the recommended default. The owner's pick is still open, along with the
   pace labels and percentages.
4. **The no-location case.** Built for location off, denied or approximate
   with a terminal picked once, a plain time to the terminal
   chosen from a short list, and the direction from the trips the rider
   looked at ([commute-model.md](domain/commute-model.md#without-a-located-terminal)),
   on the recommended default. The owner's pick is still open, from the
   [setup study](../web/brand/studies/setup/index.html).

## 6. Not now, on purpose

These came up and were put off. Don't build them without asking; "let's
just do everything" didn't cover them ([§4](#4-principles)).

- **Paid traffic data**, "someday in like maybe a V2 or V3", to catch
  traffic or a school zone on the way to the terminal.
- **Learned personal travel times**, and with them any background or
  passive tracking: "that's background processing, really makes the app way
  more complicated. So we keep it simple." Put off for complexity, not
  ruled out. If it comes back, it stays on the device (invariant 5).
- **Live boat positions in the answer.** The `Live boats` tab (web board,
  Android, iPhone, iPad and Mac; `/vessels`, Swiftly vehicle positions for
  San Francisco Bay Ferry) shows where boats are. Positions never
  change the answer, rows or reminders.

## 7. Coverage

- **San Francisco Bay Ferry, today:** every route in its published
  timetable ([data-pipeline.md](data-pipeline.md)), including the
  Oakland–Alameda Water Shuttle, which works in WhenBoat as well as in
  Woodstock by WhenBoat.
- **Golden Gate Ferry** (in the bundled timetable from build 3, and live on
  the API): the Ferry
  Building to and from Larkspur, Sausalito, Tiburon and Angel Island, from
  the District's own feed, credited "Timetable data from Golden Gate
  Ferry." ([data-pipeline.md](data-pipeline.md), "Several operators in one
  region"). San Francisco Bay Ferry alone left out a whole other set of
  Bay Area ferries. Copy names the two operators and still mustn't suggest WhenBoat covers
  every Bay Area ferry ([marketing/pitch.md](marketing/pitch.md)).
- **Angel Island Tiburon Ferry and Treasure Island Ferry, built
  2026-12-08**: Tiburon (21 Main Street) ↔ Angel
  Island, and the Ferry Building (Gate B) ↔ Treasure Island. Neither
  publishes GTFS, so their timetables are transcribed from the schedules
  on the operators' pages, credited "Timetable data from Angel Island
  Tiburon Ferry." and "Timetable data from Treasure Island Ferry."
  ([data-pipeline.md](data-pipeline.md), "Transcribed timetables"). On in
  the config, the bundled timetable and the API.

## 8. Where the specs live

Read each page's status banner before relying on it. Link new pages here
and in [README.md](README.md) when they land. What is built and shipped
today: [state.md](state.md).

| Spec | Covers |
|---|---|
| [domain/leave-time.md](domain/leave-time.md) | the rules and strings |
| [domain/travel-time.md](domain/travel-time.md) | the estimate from where you are. Three of its rules (direction from location, one-shot fixes, Live Activity never in v1) are superseded by commute-model.md and live-activity.md ([§4](#4-principles)) |
| [domain/commute-model.md](domain/commute-model.md) | the ask for location, the trip picked for you (closest terminal, likely destination, trip memory), pace and buffer, arrival times. Built in every client on its recommended options; its open choices are listed in it |
| [domain/live-activity.md](domain/live-activity.md) | the Lock Screen countdown and an "On my way" trip. Built on its recommended options |
| [domain/connections.md](domain/connections.md) | the shuttle-to-Oakland-ferry highlight. Built |
| [design/studies/motion/spec-draft.md](design/studies/motion/spec-draft.md) | boat-to-dock progress, the buoy |
| [design/studies/plan-ahead/spec-draft.md](design/studies/plan-ahead/spec-draft.md) | keep going or wrap up; tomorrow |
| [data-pipeline.md](data-pipeline.md), "Several operators in one region" | Golden Gate Ferry data. Built and live |
| [domain/share-links.md](domain/share-links.md) | shared ferry links, the iOS App Clip, the web fallback. Partly built: boat links, and `?from=&to=` on the web |

---

## Appendix: sources

The product direction is captured in the sections above, with short
quotes. The raw notes are kept privately, outside the repo.

### Earlier direction not covered above

One line each; the full context is in the linked pages.

- **2026-12-05, design.** Wanted "crisp modern but slightly fun nautical".
  The v2 studies were "more fun", but the owner hated the fonts, so UI type
  stays Helvetica ([design/history.md](design/history.md)).
- **2026-12-05, sound.** Synthesized horns sounded like a "90s synth
  keyboard"; a real recording, "toot-toot", was chosen
  ([web/brand/horn/PROVENANCE.md](../web/brand/horn/PROVENANCE.md)).
- **2026-12-06, Live Activity.** The owner's request, verbatim, opens
  [live-activity.md](domain/live-activity.md).
- **2026-12-06, marketing.** The original pitch was "know when the next
  boat is", with free apps. Positioning is now ferry-first commuters;
  revision 2 of [marketing/pitch.md](marketing/pitch.md) is built around it.
- **2026-12-20, watch countdown.** A tap on the boat complication turns
  it into a countdown that alerts when it's time to go: the horn with the
  watch app on screen, the system sound otherwise, nothing when
  notifications are off ([surfaces.md](surfaces.md#watch-countdown)).
