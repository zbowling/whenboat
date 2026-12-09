# WhenBoat: pitch and landing-page copy

**Revision 2, 2026-12-06 (afternoon): rebuilt around ferry-first commuters
(owner direction 2026-12-06). Draft for owner review.** Revision 1's copy has
been live on whenboat.com since 2026-12-06. Nothing in revision 2 is
published. [Site copy to change](#6-site-copy-to-change) lists each
whenboat.com string that should change, with its file and when. A later step
applies them, with the owner's approval to deploy. Every claim on the page
is in the [claims checklist](#5-claims-checklist), with the file that
supports it, or `OWNER TO CONFIRM`.

> **Status, 2026-12-08: this revision is a dated draft, and many of its
> "Coming", "draft" and "not built" labels are out of date.** WhenBoat and
> Woodstock are on the App Store (Google Play in review); the trip picked
> for you (the commute model, which replaced saved commutes), arrival times
> on WhenBoat's rows, On my way, the estimate from where you are (walk, bike
> and drive) and shuttle-to-ferry connections are built; Golden Gate Ferry
> is live, and two more operators are built; whenboat.com is in six
> languages; and the repository is public. [state.md](../state.md) is
> current: check it before reusing any line or status below.

- **whenboat.com** is this marketing page, with a small working clock in the hero.
- **whenboat.app** is the full web board (the existing `web/` app).

What changed from revision 1: the positioning starts from the rider the
owner described, the **ferry-first commuter**
([product.md](../product.md#1-the-problem-ferry-first-commuters)). There's a
new "Ferry first." section and new FAQ answers. Driving and parking and the
next few boats get named. Woodstock gets its "do I wrap up quickly?" line.
Everything that isn't built yet is labelled **Coming**
([Built and coming](#built-and-coming)).

## Ground rules for anyone editing this copy

- **Built, or labelled "Coming".** The page describes what the apps do
  today. Anything else appears only as "Coming", only if the owner approves
  that line, and only when it has a spec. Draft specs (the "On my way"
  trip, plan-ahead, connections) stay off the page.
- **No other apps by name.** Say "trip planners" or "transit apps". Describe
  what they tend to do, with hedges ("don't always", "many", "can"). Never
  say they're wrong, bad or broken. No comparison tables, no screenshots of
  other apps.
- **Ferry first, never against anything.** We don't knock buses, trains or
  the people who run them. Riders have already chosen the boat; WhenBoat
  helps that choice work.
- **No store badges** and no Apple or Google logos until the apps are live.
  Write "Coming soon" in plain text.
- **No operator branding.** Don't use SF Bay Ferry logos, colors, photos of
  its boats, or anything that reads as official. Name the operator only to
  say where the timetable comes from. The independence line appears in the
  footer and in the FAQ.
- **Engine strings are quoted exactly.** `Leave in 12 min`, `Leave 5:00`,
  `Leave work by 5:00 · 5:20 ferry`, `Next option: leave 5:45`,
  `Boat horn set for 5:00 PM`, `Timetable expired`,
  `San Francisco Bay Ferry timetable`.
  Don't rephrase them (see [leave-time.md](../domain/leave-time.md)). Inside
  the embedded clock, every string comes from the engine. Strings from draft
  specs (`On track for the 5:20 ferry`, `Or keep going until 6:05 · 6:25
  ferry`, `Leave tomorrow at 5:43 AM`) aren't engine strings yet. Don't quote
  them until they're pinned in the fixtures and built.
- **Arrival times are timetable times at the terminal.** When the page
  names them, say "when you'll arrive" or "when the boat gets in", never a time at your
  door. **Never imply live tracking**: there's no live boat data.
- **Don't promise "never miss a boat".** We can't keep that promise. Also
  avoid "real-time", "live", "smart", "AI", "seamless" and "revolutionary".
- **Don't say "Bay Area ferries" or "every ferry".** Only San Francisco Bay
  Ferry and Golden Gate Ferry routes are covered (Golden Gate Ferry since
  2026-12-07; see #8). Don't write "yet" or "coming" for any other operator
  until the owner says so.
- **No "notify me" email box** for the store launch. Collecting an email
  address would break "no accounts, nothing about you" and would need a
  privacy-policy change.

---

## 1. Positioning

**In one sentence (true today):** WhenBoat is a free, private ferry clock
for ferry-first commuters on San Francisco Bay Ferry. It tells you when to
leave for this boat and the next few, however you get to the terminal, on
your phone, wrist, Lock Screen or Mac, even offline.

**Once the commute model ships** ([commute-model.md](../domain/commute-model.md),
a draft spec): ... when to leave for each of the next boats, from where you
are, and when each one gets you there.

### The problem: ferry-first commuters

The owner's framing (2026-12-06), in calm words for the page:

- **Trip planners don't put the ferry first.** They look for the quickest
  trip door to door. A boat that comes every 30 to 60 minutes seldom wins
  that race, so the ferry is easy to lose.
- **They often leave out the drive.** Driving to the terminal, parking and
  walking to the gate is how many riders get to the boat. It's their
  commute, and many planners don't plan for it.
- **They're all or nothing about the bus.** When there's no good bus
  connection to the terminal, the ferry can drop out of the answer
  altogether.

So people who want the boat to be their commute, **ferry-first commuters**,
have no app made for them. They do the timetable math in their heads.
WhenBoat is that app. The owner: "people want to be ferry first commuters,
and that's the problem, is there's no app for them, and that's what we're
solving."

**The rhythm.** At commute times a boat comes every 30 to 60 minutes,
depending on the route. That's too seldom to just turn up, and often enough
that you shouldn't have to build your day around it. You plan around it "a
little bit, but not too much". WhenBoat does that little bit.

### Who it's for

1. **Ferry-first commuters.** People whose day has a boat at each end, to
   and from Alameda, Oakland, Harbor Bay, Richmond, Vallejo and South San
   Francisco. They walk, bike, or drive and park. They know the route; they
   want the math done for them, right now.
2. **Shuttle riders**, through Woodstock by WhenBoat. The little yellow
   water shuttle between Alameda and Jack London Square comes often, so
   riders catch whichever boat comes next. Not a commute, so no commute
   words.
3. **Occasional riders and visitors** who just need to know when to leave
   for the next boat from here. The web board serves them, with nothing to
   install.

### The questions it answers

| The rider asks | What WhenBoat shows | Status |
|---|---|---|
| "How much longer can I stay?" (twenty more minutes of work, or an hour?) | The next boats, each with its own leave time | Built |
| "When do I leave?" | `Leave in 12 min`, then `Leave work by 5:00 · 5:20 ferry` | Built |
| "When will I be home?" (the pickup time someone's waiting on) | Each boat's arrival time at the other side | **Coming** ([commute-model.md](../domain/commute-model.md), a draft spec) |
| "Am I still going to make it?" | From where you are: whether you can still make each boat | **Coming** with the location estimate ([travel-time.md](../domain/travel-time.md), approved; built in the apps, not in any store). The Lock Screen "On my way" trip is a draft ([live-activity.md](../domain/live-activity.md)): not on the page. |
| "When do I leave tomorrow?" | The first boat tomorrow and its leave time | Built. More of tomorrow in the evening is a draft (plan-ahead): not on the page. |
| Woodstock: "Do I wrap up quickly?" | The next shuttle, the one after, and when to leave for each | Built. From where you are: **Coming**, with the location estimate. |

**The one job:** know when to leave for the boat.

### Why it's different

- **It starts from the boat.** It assumes you're taking the ferry. It
  doesn't weigh the boat against the bus or the train, and it never routes
  you around it.
- **It gives you an answer, not a timetable.** Timetables and trip planners
  tell you when the boat leaves. WhenBoat takes off your time to the
  terminal and your margin and tells you when *you* leave: `Leave in 12 min`.
- **However you get there.** Walk, bike, or drive and park. A drive can
  count parking and the walk to the gate.
- **The next few boats at a glance.** Each one with its own leave time, so
  "twenty more minutes or an hour more?" is a glance, not a sum.
- **It's careful with your time.** It rounds down. A late boat never buys
  you extra minutes. If the timetable runs out, it says `Timetable expired`
  instead of guessing.
- **It works offline.** The timetable is built into the apps, so they answer
  from the first launch, with no signal. Alerts are scheduled on the phone
  itself.
- **It's private.** No account, no ads, no tracking. Location is
  optional: used on your device, only while the app is open, and never
  sent or saved.
- **It's free.**
- **It's wherever you already look:** the Lock Screen, a widget, the Dynamic
  Island, your watch, the Mac menu bar, an Android Quick Settings tile.

### Built and coming

As of 2026-12-06. "Built" means in the apps' code, not in any store: the
apps are "Coming soon" as a whole.

| Feature | Status | On the page |
|---|---|---|
| Leave time for this boat and the next few | Built | Yes |
| Walk, bike, or drive and park, with parking counted | Built (typed minutes; a commute's Drive asks about parking) | Yes |
| Commute: morning to work, evening home, by time of day; one tap flips it | Built | Yes, until the commute model replaces it |
| Time your walk once (apps) | Built | Yes |
| Leave alerts with the boat horn | Built (horn on real hardware untested, #14) | Yes |
| Widgets, Lock Screen, Live Activity countdown, watch, Mac menu bar, Android tile | Built | Yes |
| Estimate from where you are (location, on the device) | Built in the apps (When In Use only, behind `Estimate from my location`; [docs/testing.md](../testing.md), 2026-12-06) and on the web board (whenboat.app, [web.md](../platforms/web.md#from-where-you-are-location), the same day) | The privacy lines changed first (B1, B2, awaiting the owner's OK to deploy); "Coming", then a feature at release |
| Arrival time at the other side ("when will I be home?") | Not built on 2026-12-06. Built since (`arrives 5:45` on WhenBoat's rows, not Woodstock's: [leave-time.md](../domain/leave-time.md), "Arrival"; [state.md](../state.md)). | "Coming", OWNER TO CONFIRM |
| A minute more or less for your pace | Owner direction 2026-12-06; commute-model.md, a draft spec | "Coming", OWNER TO CONFIRM |
| Direction from where you are ("at work I see the work terminal") | Owner decision 2026-12-06; commute-model.md, a draft spec | "Coming", OWNER TO CONFIRM |
| "On my way" Lock Screen trip | Draft ([live-activity.md](../domain/live-activity.md)) | No |
| More of tomorrow in the evening | Draft ([plan-ahead](../design/studies/plan-ahead/spec-draft.md)) | No |
| Shuttle-to-ferry connections | Draft ([connections.md](../domain/connections.md)) | No |
| Golden Gate Ferry | Built; on in the config since 2026-12-07 (owner decision 2026-12-06) | Yes, once the turn-on commit is deployed |
| Live boat positions | Owner: "not now" | Never imply it |

**Why now:** phones finally have places for a glanceable answer (Lock Screen
widgets, Live Activities, watch complications, Android Live Updates), and the
operator publishes its timetable in a standard format. A ferry clock can now
be one calm number that is simply there when you glance.

**Voice:** calm, plain, a little playful. The one playful touch is the
boat-horn toot, the same way the app's one playful touch is the boat on the
wave. Short sentences. No exclamation marks except "Toot-toot". Warm about
the boat, never smug about anything else.

---

## 2. Headlines and subheads

**Headlines**

1. **Not when the boat leaves. When you do.** ← recommended, kept from
   revision 1. It's live, it names the difference in seven words, and the
   ferry-first framing sits right under it (subhead and the new section).
2. Ferry first. (Recommended as the new section's heading. Also the
   alternative hero headline, if the owner wants the framing louder.)
3. For people who'd rather take the boat.
4. Plan around the boat. A little.
5. Know when to leave for the boat. (Still the `<title>`.)
6. `Leave in 12 min.` (The answer as the headline. Use it only where the
   live clock isn't showing a different number right beside it.)

**Subheads**

1. **WhenBoat is for ferry-first commuters. It turns the San Francisco Bay
   Ferry timetable into when to leave, for this boat and the next few.
   Free, private, and it works offline.** ← recommended now (174 chars;
   revision 1's was 153).
2. *Once arrival times ship:* WhenBoat is for ferry-first commuters. It
   tells you when to leave for each of the next San Francisco Bay Ferry
   boats, and when you'll arrive. Free, private, and it works offline.
   (178 chars)
3. Most trip planners weigh the ferry against everything else. WhenBoat
   starts from it, and tells you when to leave for this boat and the next
   few. (Stronger; check it reads calm, not smug.)
4. Revision 1's: WhenBoat turns the San Francisco Bay Ferry timetable into
   one answer: how long you have before you need to head out. Free, private,
   and it works offline.

**Recommended:** headline 1 with subhead 1, then the "Ferry first." section
directly under the hero. The headline says what's different; the subhead
says who it's for, whose timetable it uses and the three reasons to trust
it; the section explains "ferry-first" in plain words. The live clock beside
them proves the point.

- `<title>`: `WhenBoat — know when to leave for the ferry` (43 chars,
  unchanged)
- Meta description: `For ferry-first commuters: WhenBoat tells you when
  to leave for the next San Francisco Bay Ferry boats. Free, private, and it
  works offline.` (140 chars)

---

## 3. Page copy, section by section

One calm page: Helvetica, blue and white, one sky panel, lots of space
([design](../design/README.md)). Sections are listed in order. New or
changed copy is marked **[new]** or **[changed]**; the exact edits are in
[section 6](#6-site-copy-to-change).

### Hero **[changed subhead]**

> # Not when the boat leaves. When you do.
>
> WhenBoat is for ferry-first commuters. It turns the San Francisco Bay
> Ferry timetable into when to leave, for this boat and the next few. Free,
> private, and it works offline.
>
> **[ Open the web board ]** → `https://whenboat.app`
>
> iPhone and Android: coming soon

**The clock in the hero.** This is the small working WhenBoat: route
pickers, a minutes stepper and the sky answer panel, all computed by the
engine on the real bundled timetable (claim #37).

- Caption above it: **Try it. Pick your boat.**
- Label under the pickers: **Minutes to the terminal.** It stays: the hero
  clock has typed minutes only, and whenboat.com never asks for location
  (`geolocation=()`, [travel-time.md](../domain/travel-time.md)). Only the
  apps and the board at whenboat.app can, and only once the rider turns it
  on.
- Line under the panel: **Same timetable, same rules as the apps.**
- Without JavaScript: **Turn on JavaScript to try the clock, or open the web
  board.**

"iPhone and Android: coming soon" is plain text, not a button and not a
badge.

### Ferry first **[new]**

Same layout as "Private by design": the heading in the left five columns,
the words in the right six. No picture, no icons.

> ## Ferry first.
>
> You'd rather take the boat. Trip planners don't always help. They look
> for the quickest trip door to door, and a boat every 30 to 60 minutes
> seldom wins that race. Many don't plan for driving to the terminal and
> parking. And when the bus connection is poor, the ferry can drop out of
> the answer altogether.
>
> WhenBoat starts from the boat. It doesn't weigh the ferry against the bus
> or the train: you've already chosen the ferry. It works out when you
> leave, however you get to the terminal.
>
> **The boat comes often enough that you don't build your day around it,
> and rarely enough that you can't just turn up. So you plan around it a
> little, but not too much. WhenBoat does that little bit.**

### How it works **[changed]**

> ## Three steps, then one number.
>
> **1. Pick your boat.** Where you get on, where you're going. Any San
> Francisco Bay Ferry route.
>
> **2. Say how you get there.** Walk, bike, or drive and park: your minutes
> to the terminal, plus a few minutes of margin. In the apps you can time
> your walk once and use that.
>
> **3. Leave when it says.** WhenBoat does the timetable math and counts down
> to the moment you need to go: `Leave in 12 min`. Underneath,
> `Leave work by 5:00 · 5:20 ferry` says why, and `Next option: leave 5:45`
> is there if you miss it. The boats after it are listed too, each with its
> own leave time, so twenty more minutes or an hour more is a glance, not a
> sum.
>
> Set it up as a commute and it points to work in the morning and home in
> the evening, on its own. One tap flips it.
>
> It rounds down, never up. A late boat never buys you extra time.

The "sum" picture beside it (`5:20 ferry − 15 min to the terminal − 5 min
margin = 5:00 you leave`) stays.

**Coming to the apps [new, OWNER TO CONFIRM each line].** A short list under
the separator, in `ink2`, headed in plain words, with no badge and no dates.
Show only the lines the owner approves (recommended: the first one now, the
other two once commute-model.md is approved).

> **Coming to the apps**
>
> - **From where you are.** Turn on location and the apps estimate your trip
>   to the terminal, on your phone. WhenBoat never sends or saves where you
>   are.
> - **When you'll arrive.** Each boat's arrival time next to its leave time,
>   so you can tell whoever's picking you up.
> - **The right way round.** At work it shows the boat home; at home, the
>   boat to work, from where you are.

Once the commute model ships, the "Set it up as a commute…" line and step 2
change ([section 6, part C](#c-when-the-commute-model-ships)), and the list
loses what shipped.

### What you get

Unchanged.

> ## Wherever you glance.
>
> **iPhone.** The clock, home-screen and Lock Screen widgets, and a countdown
> on your Lock Screen and in the Dynamic Island once you set an alert. Ask
> Siri, or tap "Remind me for the next boat" in Control Center.
>
> **Apple Watch.** The answer on your wrist, and on your watch face.
>
> **Mac.** A tiny clock in the menu bar: `12 min`, or `Leave 5:00`. Click it
> for the whole answer.
>
> **iPad.** The clock next to the full timetable, plus widgets.
>
> **Android.** A home-screen widget, a Quick Settings tile, shortcuts, and a
> countdown in your notifications.
>
> **Web.** The full board in any browser at whenboat.app. Nothing to install.
>
> Widgets show the time to leave, like `Leave 5:00`, so they're right even
> when they can't refresh every minute.

### Leave alerts, with the horn

Unchanged.

> ## Toot-toot. Time to go.
>
> Tap any sailing and choose **Remind me to leave**. At your leave time,
> your phone plays a short boat horn, a real recording: two friendly toots.
> Rather not? Pick Quiet.
>
> The alert is scheduled on your phone, so it goes off with the app closed
> and no signal. WhenBoat only says `Boat horn set for 5:00 PM` once your
> phone has actually accepted it. Your watch gets a tap.
>
> On the web board, alerts work while the page is open.

### Private by design **[location line changed; awaiting the owner's OK to deploy]**

> ## It doesn't need to know you.
>
> - **No account.** Nothing to sign up for.
> - **Location stays on your device.** Location is optional. Turn it on and
>   WhenBoat finds your closest terminal and works out when you need to
>   leave, while it's open and during a trip you start with On my way. It
>   keeps no coordinates and sends your location nowhere.
> - **Your settings stay on your device.** Your terminals, pace, the trips it
>   remembers and your alerts are never uploaded.
> - **No ads, no tracking, no third-party analytics.**
>
> Nothing is counted, either: WhenBoat sends no usage data, not even an
> anonymous count of the routes you check. If a later version ever offers
> that, it will be off unless you turn it on.
>
> [Read the privacy policy →](/privacy)

Revision 1's second item, `No location.` / `WhenBoat never asks where you
are. You tell it your minutes.`, stops being true once the apps ask for
location (owner decision 2026-12-06 made location part of the product). The
new item ([B1](#b-when-the-location-estimate-ships)) is in
`web/site/pages/index.astro` (the words now in
`web/site/i18n/strings/`), deployed 2026-12-08 with the privacy-policy
change (the owner's OK isn't recorded, [state.md](../state.md)). It matches the Settings footer
the owner approved in
[travel-time.md](../domain/travel-time.md#opt-in-and-permissions), and says
"WhenBoat" rather than "the apps" because the board at whenboat.app offers
it too. The "On my way" trip shipped in build 3 (2026-12-07), so "only
while it's open" must become "only while it's open, or during a trip you
start" in every line here and on whenboat.com (the apps already say so).
Done on whenboat.com, the privacy page and the apps page on 2026-12-08,
with the apps' words: "while it's open and during a trip you start with On
my way" (still unreleased site copy for the owner to approve). The commute-model variant of the third
item is in [section 6, part C](#c-when-the-commute-model-ships).

*Note: owner decision (2026-12-06): no telemetry in v1, opt-in later. No
v1 app or site sends route counts or shows a switch for them
([../privacy/telemetry.md](../privacy/telemetry.md#status-not-in-v1)). If a
later version adds the opt-in, this paragraph says what it sends and that
it's off unless you turn it on, and the privacy policy changes first.*

### Free **[small change]**

> ## Free. That's it.
>
> No price, no subscription, no ads. WhenBoat is a small, independent
> project for people who'd rather take the boat.

### Woodstock by WhenBoat (yellow aside) **[changed]**

A short aside in the Woodstock yellow, the only place on the page that isn't
blue and white. The app is built (not yet in any store), so the page shows
a screenshot of it on iPhone, captioned "Woodstock by WhenBoat on iPhone."
No commute words here: shuttle riders catch whichever boat comes next
([woodstock.md](../design/woodstock.md#how-riders-use-it-owner-2026-12-06)).

> ## Meet Woodstock by WhenBoat.
>
> The Oakland–Alameda Water Shuttle is one little yellow boat: the Woodstock.
> It comes often, Tuesday to Sunday, so you don't plan your day around it.
> You just want to know: do I wrap up quickly? Its own little yellow app
> shows the next shuttle, the one after, and when to leave for each. Coming
> soon.

"Out shopping near the dock" was considered as the setup for the question;
it's left out to keep the aside short. Don't name a store.

### OPTIONAL: open source

Unchanged.

> **OPTIONAL BLOCK. Leave it off the page until the owner approves it.**
> `LICENSE` is Apache-2.0, and the repository has been public since
> 2026-12-08 ([open-source.md](../release/open-source.md)).

> ## Open source, so you can check our work.
>
> WhenBoat's code is public. Read exactly how it works out your leave time,
> and see for yourself that your trips never leave your phone.
>
> The rules live in one set of hand-written test cases that the iPhone,
> Android and web versions all pass, so `Leave in 12 min` means the same
> thing everywhere. Each app is native: Swift, Kotlin and TypeScript. To
> help, start with the rules, then pick a platform.
>
> [See the code →]

What it would mean, in plain terms:

- **For riders:** you don't have to take our word on privacy or accuracy.
  Anyone can check the leave-time rules and the network calls.
- **For contributors:** the test cases are the spec, so a fix is easy to
  prove. Wrong-sailing reports can point at code, not just at email.

What it would *not* cover (for the owner):

- The timetable data: the operators' published timetables, with their
  attribution lines.
- The horn is our edit of a Pixabay sound (Pixabay Content License). Only
  our edit ships.
- The name, the mark and the icons, under a separate trademark note so
  that forks rename themselves (done: [TRADEMARKS.md](../../TRADEMARKS.md)).
- Before inviting contributors: add `CONTRIBUTING.md`, a code of conduct and
  a security contact (done: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
  `SECURITY.md`).

### FAQ **[two new answers; others change later]**

> ## Questions
>
> **Which ferries does it cover?**
> San Francisco Bay Ferry, every route in its published timetable. That
> includes the San Francisco Ferry Building, Alameda (Main Street and
> Seaplane Lagoon), Oakland, Harbor Bay, South San Francisco,
> Richmond, Vallejo and Mare Island, plus the Oakland–Alameda Water Shuttle.
> Other ferry operators aren't included.
>
> **Why not just use a trip planner? [new]**
> Do, for trips you don't know. WhenBoat is for the trip you make most days
> by boat. It doesn't weigh the ferry against the bus or the train: you've
> already chosen it. It counts how you get to the terminal, driving and
> parking included, and tells you when to leave for this boat and the next
> few.
>
> **I drive to the terminal. Does that work? [new]**
> Yes. Give it your minutes from door to gate. In the apps, set up a commute
> with Drive and WhenBoat asks whether your minutes include parking and the
> walk to the gate. If they don't, add those minutes and it counts them.
>
> **Is WhenBoat official?**
> No. WhenBoat is an independent project. It isn't affiliated with or
> endorsed by San Francisco Bay Ferry, WETA, MTC or 511. It uses the
> timetable San Francisco Bay Ferry publishes. For service notices, the
> operator always has the final word.
>
> **Where do the times come from, and how accurate are they?**
> From San Francisco Bay Ferry's published timetable, with no times changed.
> WhenBoat rounds down, so it never tells you that you have more time than
> you do. When it can't vouch for the data, it says `Timetable expired`
> instead of guessing. Your leave time is only as good as your minutes to
> the terminal, so time your walk once, and count parking if you drive.
> **[changed]**
>
> **Does it work offline?**
> Yes. The apps come with the timetable built in, so they answer from the
> first launch, even in airplane mode, and refresh it when they can. Alerts
> are scheduled on your phone, so they go off without signal. The web board
> keeps working once it has loaded and remembers about a week of timetable.
> If a device has been offline so long that its timetable runs out, it says
> so.
>
> **What does it cost?**
> Nothing. No price, no subscription, no ads.
>
> **What does WhenBoat know about me?**
> Almost nothing. There's no account. Location is optional: WhenBoat uses
> it on your device, only while it's open, and never sends or saves it. Your
> commute and alerts stay on your device too. Like any app or website, our
> host (Cloudflare) sees your IP address when the timetable downloads. WhenBoat sends no usage
> data, not even an anonymous count of the routes you use.
> [Privacy policy](/privacy).
>
> **Is there an Android app? Can I use it on the web?**
> Both. The apps for iPhone, iPad, Mac, Apple Watch and Android are coming
> soon to the App Store and Google Play. They need iOS 18, macOS 15,
> watchOS 11 or Android 10, or later. The web board works today in any
> current browser at whenboat.app.
>
> **What if a boat is late or cancelled?**
> Today, WhenBoat won't know. Live updates aren't switched on yet, so it
> shows timetable times, and the line under the answer says whose
> (`San Francisco Bay Ferry timetable`). Check the operator's notices,
> especially in bad weather, on holidays and for the last boat. When live
> updates arrive, a delay still won't give you extra time, and a cancelled
> boat will drop out of the answer, along with its alert.

(As whenboat.com words it, `web/site/i18n/strings/en.ts`, 2026-12-08:
the footnote names the operator's timetable, and the engine has no
`Timetable times only` string.)

The location answers are in
[section 6, part B](#b-when-the-location-estimate-ships): "What does
WhenBoat know about me?" (B2, above, awaiting the owner's OK to deploy) and
"Where do the times come from…" (B3, when the apps ship it).

### Footer

Unchanged.

> WhenBoat is independent. It isn't affiliated with or endorsed by San
> Francisco Bay Ferry, WETA, MTC or 511. Timetable data from San Francisco
> Bay Ferry. Check operator notices before you travel.
>
> Open WhenBoat on the web · Privacy · Terms · Licenses · Support
> *(· Source code, only with the optional block)*
>
> © 2026 [OWNER: publisher's legal name]

---

## 4. Store text drafts

Character counts include spaces and punctuation; curly quotes and the en
dash count as one character each. Limits: App Store subtitle 30, promotional
text 170, Google Play short description 80.

There's no "free" in store text. Apple's guideline 2.3.7 discourages pricing
in metadata, Play bans price wording in titles, and both stores already show
the price. App Store text doesn't mention Android or the web (guideline
2.3.10). Check both stores' current rules at submission. Store text, like
the page, describes only what the build does.

### WhenBoat

| Field | Text | Chars | Limit |
|---|---|---|---|
| App Store subtitle | When to leave for your ferry | 28 | 30 |
| App Store subtitle (alt) | A calm clock for your ferry | 27 | 30 |
| App Store subtitle (alt, ferry-first) **[new]** | For ferry-first commuters | 25 | 30 |
| App Store promotional text | Not when the boat leaves. When you do. One answer, like “Leave in 12 min”, on your Lock Screen, Apple Watch and Mac menu bar. Works offline, with a boat-horn alert. | 164 | 170 |
| App Store promotional text (ferry-first) **[new, recommended]** | For ferry-first commuters. When to leave for this boat and the next ones, whether you walk, bike or drive and park. On your Lock Screen, Apple Watch and Mac menu bar. | 166 | 170 |
| Google Play short description | When to leave for your ferry, worked out on your phone. Works offline. | 70 | 80 |
| Google Play short description (alt) | One answer for your ferry: when to leave. Widget, tile and boat-horn alerts. | 76 | 80 |
| Google Play short description (ferry-first) **[new]** | For ferry-first commuters: when to leave for the next boats. Works offline. | 75 | 80 |

Recommended: keep the subtitle "When to leave for your ferry" (it carries
the words people search for) and put "ferry-first" in the promotional text
and the Play short description.

The existing long description is in
[store-worksheet.md](../release/store-worksheet.md#listing-copy). It's
still accurate, but it predates the ferry-first framing; whoever owns that
file should align its first paragraph with [section 1](#1-positioning) once
the owner approves it. Its 34-character subtitle ("Know when to leave for
your ferry.") is over Apple's 30-character limit; use the one above.

### Woodstock by WhenBoat

No commute words ([woodstock.md](../design/woodstock.md#how-riders-use-it-owner-2026-12-06)).

| Field | Text | Chars | Limit |
|---|---|---|---|
| App Store subtitle | When to leave for the shuttle | 29 | 30 |
| App Store subtitle (alt) | The little yellow boat’s clock | 30 | 30 |
| App Store promotional text | One tap for your direction, one answer for when to leave. A clock for the little yellow boat between Alameda and Jack London Square. Offline, no account. | 153 | 170 |
| App Store promotional text (alt) **[new]** | Do I wrap up quickly? The next shuttle, the one after, and when to leave for each. For the little yellow boat between Alameda and Jack London Square. | 149 | 170 |
| Google Play short description | When to leave for the Oakland–Alameda Water Shuttle. One tap, offline. | 70 | 80 |
| Google Play short description (alt) **[new]** | Do I wrap up quickly? The next shuttles and when to leave for each. Offline. | 76 | 80 |

If [commute-model.md](../domain/commute-model.md) has Woodstock pick its
direction from where you are, "One tap for your direction" and "One tap"
change with it.

---

## 5. Claims checklist

The status column uses these values. **OK**: a repo file supports the claim.
**OK, caveat**: it's supported, but read the note. **OWNER TO CONFIRM**: no
repo file supports it, or a decision is still open. **COMING**: not built;
the page may say it only as "Coming", and only once the owner approves the
line.

| # | Claim on the page | Source | Status |
|---|---|---|---|
| 1 | One answer: `Leave in 12 min`, the leave-by time and ferry, the next option | [docs/domain/leave-time.md](../domain/leave-time.md) (Text); [README.md](../../README.md) | OK |
| 2 | It takes off your walk and margin (leaveBy = departure − access − margin) | docs/domain/leave-time.md (Per sailing) | OK |
| 3 | Rounds down; a late boat never adds time | docs/domain/leave-time.md; [AGENTS.md](../../AGENTS.md) invariant 4 | OK |
| 4 | Says `Timetable expired` instead of guessing | docs/domain/leave-time.md (Boards); [docs/architecture.md](../architecture.md) | OK |
| 5 | Computed on your device | docs/architecture.md (Principles) | OK |
| 6 | Times come from SF Bay Ferry's published timetable, unchanged | [docs/data-pipeline.md](../data-pipeline.md); `service/src/regions/sfbay.ts`; [web/src/pages/licenses.md](../../web/src/pages/licenses.md) | OK. The attribution is "Timetable data from San Francisco Bay Ferry." |
| 7 | Covers every SF Bay Ferry route, including the named terminals and the water shuttle | `service/src/regions/sfbay.ts` (terminal catalog) | OK |
| 8 | Other ferry operators aren't included | `service/src/regions/sfbay.ts` (two operators since 2026-12-07) | OK: the page names San Francisco Bay Ferry and Golden Gate Ferry, and no other. See #55. |
| 9 | Timetable built into the apps; answers from the first launch, offline | [docs/platforms/apple.md](../platforms/apple.md) (Data flow, step 0); [docs/platforms/android.md](../platforms/android.md) (Bundled snapshot) | OK, caveat: the watch carries 8 days and the phone the full bundle (87 days when written). Once it runs out, it says expired. |
| 10 | The web board keeps working after load and remembers about a week | [docs/platforms/web.md](../platforms/web.md) (Offline cache); [web/src/pages/support.md](../../web/src/pages/support.md) | OK, caveat: there's no service worker, so a reload with the site itself unreachable won't load the page. |
| 11 | Commute mode: morning points to work, evening points home, automatically; one tap flips it | docs/domain/leave-time.md (Direction) | OK on 2026-12-06; out of date since the commute model replaced saved commutes (TestFlight build 3, [commute-model.md](../domain/commute-model.md)): use [C1](#c-when-the-commute-model-ships) instead. |
| 12 | In the apps you can time your walk | [docs/privacy/inventory.md](../privacy/inventory.md) (Stopwatch samples); web/src/pages/apps.astro | OK. Re-check against commute-model.md when it's approved. |
| 13 | Leave alerts play a real boat-horn recording, "toot-toot"; Quiet option | [web/brand/horn/PROVENANCE.md](../../web/brand/horn/PROVENANCE.md); docs/domain/leave-time.md (Catch this boat) | OK |
| 14 | Alerts go off with the app closed and no signal | docs/platforms/apple.md (Reminders); docs/platforms/android.md (`RECEIVE_BOOT_COMPLETED`, exact alarms) | OWNER TO CONFIRM: built, but the audible horn on real hardware isn't tested yet ([docs/testing.md](../testing.md)). Test before launch. |
| 15 | Says `Boat horn set…` only after the phone accepted it | docs/domain/leave-time.md; docs/platforms/apple.md; docs/platforms/android.md | OK |
| 16 | Your watch gets a tap (not the horn) | docs/platforms/apple.md (the horn plays on the phone; the watch uses a haptic) | OK |
| 17 | On the web, alerts work while the page is open | docs/platforms/web.md (Foreground alert); [web/src/pages/privacy.md](../../web/src/pages/privacy.md) | OK |
| 18 | iPhone: widgets, Lock Screen, Live Activity and Dynamic Island countdown, Siri, Control Center button | docs/platforms/apple.md; [docs/design/surfaces.md](../design/surfaces.md) | OK, caveat: widgets haven't been placed on a simulator home screen by hand yet (docs/testing.md). |
| 19 | Apple Watch app and complications | docs/platforms/apple.md; docs/design/surfaces.md | OK |
| 20 | Mac menu bar shows `12 min` or `Leave 5:00`; click for the answer | docs/design/surfaces.md (Mac menu bar) | OK. The owner's capture of the menu bar window (2026-12-06) is on whenboat.com; caveat: the label with a time (`12 min`, `Leave 5:00`) hasn't been captured or checked yet (docs/testing.md). |
| 21 | iPad: clock beside the timetable, plus widgets | docs/platforms/apple.md (Structure) | OK |
| 22 | Android: widget, Quick Settings tile, shortcuts, notification countdown | docs/platforms/android.md; docs/design/surfaces.md | OK, caveat: the countdown is promoted to a Live Update chip only on Android 16 QPR2 and later. |
| 23 | Widgets show `Leave 5:00` so they stay right | docs/design/surfaces.md | OK |
| 24 | Needs iOS 18, macOS 15, watchOS 11 or Android 10 or later | docs/platforms/apple.md (Deployment targets); docs/platforms/android.md (minSdk 29) | OK |
| 25 | No account | docs/privacy/inventory.md; web/src/pages/privacy.md | OK |
| 26 | *Retired:* No location permission | docs/privacy/inventory.md (Permissions) | NOT TRUE ANY MORE: the apps ask for location (When In Use only, behind `Estimate from my location`; built 2026-12-06, [travel-time.md](../domain/travel-time.md)), and so does the board at whenboat.app (built the same day). Don't use it. The page's lines are replaced by #50 ([B1, B2](#b-when-the-location-estimate-ships)), awaiting the owner's OK to deploy with the privacy policy, before any store release with location. |
| 27 | Commute, times and alerts stay on your device | docs/privacy/inventory.md; web/src/pages/privacy.md | OK. The commute-model wording ("terminals, pace and alerts") waits for that spec ([C5](#c-when-the-commute-model-ships)). |
| 28 | No ads, no tracking, no third-party analytics | docs/privacy/inventory.md (SDKs); web/src/pages/privacy.md; `web/site/e2e/csp.spec.ts` | OK, caveat: the marketing page must keep this true. Built whenboat.com has no analytics, cookies, storage or third-party requests, and its tests check that ([site.md](site.md)). |
| 29 | No usage data, not even an anonymous route count; a later version may offer one, off unless you turn it on | [docs/privacy/telemetry.md](../privacy/telemetry.md#status-not-in-v1); [web/src/pages/privacy.md](../../web/src/pages/privacy.md) | OK: owner decision 2026-12-06, "No telemetry in v1; opt-in later" (checklist, Policy decisions). Every platform's build flag is off, so no v1 app or site sends a count or shows the switch. |
| 30 | The host (Cloudflare) sees your IP address | docs/privacy/inventory.md; web/src/pages/privacy.md | OK |
| 31 | Free, no subscription, no ads | Owner's brief. No repo file states a price or in-app purchases. | OWNER TO CONFIRM: set Free in both store consoles, with no in-app purchases. |
| 32 | WhenBoat on the App Store for iPhone, iPad and Apple Watch, Woodstock for iPhone and iPad; Android "coming soon to Google Play" | `web/site/lib/stores.ts` (the App Store listings, live 2026-12-08; Google Play behind `SHOW_PLAY`), the words in `web/site/i18n/strings/<lang>.ts` (`stores`); `web/src/data/store-links.json` | OK: both App Store listings load (2026-12-08). Flip `SHOW_PLAY` only once both Play listings load. "Mac" is left out of the store line until the native Mac app is confirmed on the App Store ([site.md](site.md#store-links)). |
| 33 | The full web board is at whenboat.app and works today | Owner decision (2026-12-06): board on whenboat.app; marketing, legal and support pages on whenboat.com; API on api.whenboat.com (`web/src/data/domains.json`, docs/platforms/web.md, the legal pages and the checklist all say so) | OK: the board was deployed at whenboat.app on 2026-12-06, from the bundled timetable. |
| 34 | Independent; not affiliated with or endorsed by SF Bay Ferry, WETA, MTC or 511 | [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md); [web/src/pages/terms.md](../../web/src/pages/terms.md) | OK |
| 35 | Live updates aren't on; the line under the answer says whose timetable it is (`San Francisco Bay Ferry timetable`) | web/src/pages/support.md; the engine's `operator.timetableOne`; checklist (511) | OK |
| 36 | When live updates arrive: no extra time for delays; cancelled boats and their alerts drop out | docs/domain/leave-time.md (Per sailing, Catch this boat); docs/platforms/apple.md (reconcile) | OWNER TO CONFIRM: built and tested on synthetic data only. Live updates are not enabled yet. |
| 37 | Same timetable and rules as the apps, in the hero clock | AGENTS.md invariant 1; docs/architecture.md (one spec, three engines); [site.md](site.md) (The hero clock) | OK: the built clock (`web/site/lib/clock.ts`) runs the shared engine on the real bundled timetable, `web/public/data/sfbay-snapshot.deflate`, and its tests compare it with `computeAnswer`. `web/brand/studies/marketing/demo-data.json` was a study-only slice. |
| 38 | `Leave in 12 min` means the same everywhere (test cases all three pass) | AGENTS.md invariant 1; [service/fixtures/README.md](../../service/fixtures/README.md) | OK |
| 39 | Woodstock by WhenBoat: a yellow app for the water shuttle, one tap for direction | Built (iOS and Android, study D "Harbor night"): [docs/design/woodstock.md](../design/woodstock.md), `docs/screenshots/woodstock/`; whenboat.com's aside shows `woodstock/ios/main-dark.png`; [docs/domain/advisories.md](../domain/advisories.md) | OK as built; on the App Store for iPhone and iPad since 2026-12-08, Android coming soon to Google Play. OWNER TO CONFIRM: the name (the studies called it "Where's Woodstock by WhenBoat"). Revision 2's aside drops "one tap for your direction"; the store text keeps it. |
| 40 | The shuttle is one boat, the Woodstock | docs/domain/advisories.md | OK |
| 41 | The water shuttle is free | Owner's brief | OWNER TO CONFIRM: no repo file says so, and fares can change. Still not on the page. |
| 42 | Open source (optional block) | [LICENSE](../../LICENSE) (Apache-2.0); README; checklist | License chosen (Apache-2.0, 2026-12-08); the repository is public since 2026-12-08. Publish the block only on the owner's word. |
| 43 | Footer attribution "Timetable data from San Francisco Bay Ferry" | `OPERATOR_ATTRIBUTION` in web/src/lib/config.ts (the service manifest's words, `service/src/regions/sfbay.ts`); web/src/pages/licenses.md; web/src/pages/terms.md (Attribution line) | OK. The built footer takes the board's constant, so the two sites can't drift. terms.md still gives "Schedule data: San Francisco Bay Ferry" as an example in its reuse rules. |
| 44 | Trip planners look for the quickest door-to-door trip; many don't plan for driving and parking; a poor bus connection can drop the ferry | The owner's experience ([product.md](../product.md#1-the-problem-ferry-first-commuters), owner direction 2026-12-06) | OK, caveat: an opinion, not a measured claim. Keep it general and hedged ("don't always", "many", "can"), and never name an app. |
| 45 | A boat every 30 to 60 minutes (at commute times, depending on the route) | Bundled timetable `sb-2026-12-04-e226a46c`, weekday Tue 2026-12-08: median gap between departures 6–10 AM and 4–8 PM. Seaplane → SF 30 / 42, SF → Seaplane 55 / 50, Oakland → SF 40 / 65, SF → Oakland 35 / 65, Harbor Bay → SF 60 / 60, Richmond → SF 58 / 60, Vallejo → SF 75 / 40. | OK, caveat: true of most routes at commute times. Vallejo's morning and some evening gaps are longer, and outside commute hours gaps reach 1.5 to 3 hours. Never write "every 30 minutes". Re-check when the timetable changes. |
| 46 | WhenBoat assumes you're taking the boat; it doesn't compare modes or route around the ferry | [product.md](../product.md#1-the-problem-ferry-first-commuters) ("What follows for the product"); the engine has no trip planner | OK |
| 47 | Walk, bike, or drive and park; a commute's Drive asks whether your minutes include parking and the walk to the gate, and counts them if not | docs/domain/leave-time.md (Inputs, Footnote `+ 6 min parking`, Access estimates "Drive"); `apple/WhenBoat/Views/CommuteSetupView.swift`; `android/app/src/main/kotlin/dev/whenboat/app/ui/CommuteEditor.kt` | OK. On the web board and while browsing it's typed minutes only, so the page says "your minutes", and the FAQ names the apps' commute setup. |
| 48 | The next boats are listed, each with its own leave time | docs/domain/leave-time.md (Row status: `leave 5:00`); the screenshots' alt text on whenboat.com; the hero clock's rows | OK |
| 49 | Woodstock: it comes often, Tuesday to Sunday; the app shows the next shuttle, the one after, and when to leave for each | Bundled timetable: no Monday trips (and none on Dec 25 and Jan 1); Tuesday (Tue 2026-12-08) 24 trips each way, mostly 22 or 36 min apart, with longer breaks (8:48 → 10:26 AM, 10:26 → 11:34 AM, 3:34 → 4:42 PM from Alameda); Saturday and Sunday 34 trips, 22 to 40 min apart. [woodstock.md](../design/woodstock.md) (rows); the Woodstock screenshot's alt text | OK, caveat: "often" is deliberate. Don't put a number on the page. Re-check when the timetable changes. |
| 50 | Location is optional, used on your device only while the app is open to estimate your trip to the terminal, never sent or saved | [travel-time.md](../domain/travel-time.md) (approved 2026-12-06; built in the apps and on the web board, [docs/testing.md](../testing.md)), its owner-approved Settings footer | OK for the privacy lines (B1, B2) once the privacy policy has changed in the same deploy; the feature itself stays "Coming" until the apps ship. Replaces #26. On my way shipped in build 3 (2026-12-07): add "or during a trip you start" before using it. |
| 51 | *Coming:* each boat's arrival time at the other side | Owner direction 2026-12-06 ([product.md](../product.md#at-the-office-how-much-longer-can-i-work)); [commute-model.md](../domain/commute-model.md). Built since this revision: the engine's `arrivalLabel` (`arrives 5:45`) on WhenBoat's rows in the apps and on the web board, not in Woodstock ([leave-time.md](../domain/leave-time.md), "Arrival"). | COMING, OWNER TO CONFIRM. It's the timetabled arrival at the terminal: never "home by", never live. |
| 52 | *Coming:* a minute more or less for your pace, on top of the estimate | Owner direction 2026-12-06; commute-model.md, a draft spec | COMING, OWNER TO CONFIRM |
| 53 | *Coming:* direction from where you are ("at work, the boat home") | Owner decision 2026-12-06 (reverses "Location never picks the direction" in travel-time.md); commute-model.md, a draft spec | COMING, OWNER TO CONFIRM |
| 54 | *Not on the page:* the "On my way" trip, more of tomorrow, connections | live-activity.md, plan-ahead spec draft, connections.md (all drafts) | Not claimed. |
| 55 | Golden Gate Ferry: the Ferry Building to and from Larkspur, Sausalito, Tiburon and Angel Island | [product.md](../product.md#7-coverage); `service/src/regions/sfbay.ts`; [data-pipeline.md](../data-pipeline.md) "Several operators in one region" | **On the page since 2026-12-07** (owner decision 2026-12-06: go). True once the owner deploys the turn-on commit; deploy the page with it, not before. |

### Owner decisions this page depends on

1. **Price:** Free in both stores, with no in-app purchases (#31).
2. **Domains:** decided 2026-12-06 and applied everywhere: the board on
   whenboat.app; this page and `/privacy`, `/terms`, `/licenses` and
   `/support` on whenboat.com; the API on api.whenboat.com. Buying the
   domains and setting up DNS still need your approval (#33).
3. **Deploy the board** at whenboat.app before this page goes live (#33).
   Done 2026-12-06.
4. **Telemetry** (#29): decided 2026-12-06, none in v1 and opt-in later.
5. **Open source and a license** (#42).
6. **Woodstock:** the name and the fare claim (#39, #41).
7. **Horn and alerts on real devices** (#14).
8. **The marketing page's own stack.** Adding React, shadcn or Tailwind
   makes `/licenses` wrong ("no third-party code", "no web fonts"). List the
   shipped libraries there and keep Helvetica, with no web fonts. Keep the
   page free of analytics and cookies so the privacy claims stay true
   (#28). If the hero clock sends route counts, the privacy policy already
   covers "the website", but the simplest choice is that it sends none.
   *Done in the build ([site.md](site.md)):* `/licenses` (the shared
   `web/src/pages/licenses.md`) lists React, React DOM and Scheduler,
   shadcn/ui, Radix UI Slot and its Compose Refs helper,
   class-variance-authority, clsx and Tailwind CSS, which is what the build
   finds in the browser bundle. It links to `/third-party-notices.txt`, the
   copyright notices and full license texts, written by the build. The
   page has no web fonts, analytics or cookies, and the hero clock sends no
   route counts.
9. **Ferry-first hero** (new): keep the headline and change the subhead
   (recommended), or make "Ferry first." the headline (D3 in section 6).
10. **The "Coming to the apps" list** (new): which lines appear. Recommended:
    "From where you are" now (its spec is approved); "When you'll arrive"
    and "The right way round" once commute-model.md is approved (#51–#53).
11. **Deploying the new location lines** (new): B1 and B2 went out on
    2026-12-08 with the privacy-policy update (`web/src/pages/privacy.md`,
    B6); your OK isn't recorded (#26, #50).
12. **Golden Gate Ferry on the page**: decided 2026-12-06 (go) and written
    into the page on 2026-12-07 with the turn-on (#55).
13. **Frequency words** (new): "every 30 to 60 minutes" for the ferry
    (#45) and "often" for the shuttle, with no number (#49).

---

## 6. Site copy to change

Every whenboat.com string that should change, grouped by when. Nothing here
is deployed. B1 and B2, and the privacy-policy change they go out with
(B6), are committed, awaiting the owner's OK to deploy; the rest isn't
applied: a later step edits the site with the owner's approval to deploy. Line numbers are `web/site/pages/index.astro` as of 2026-12-06
(revision 1, deployed); the quoted text is what renders, with the source's
line breaks joined. Engine strings in `<span class="str">` stay as they are.

### A. Ferry-first positioning (true today: apply on the owner's approval)

| # | File, place | Current (exact) | New |
|---|---|---|---|
| A1 | `web/site/pages/index.astro` L47, `<Site description>` (also `og:description`, through `web/site/layouts/Site.astro`) | `WhenBoat tells you when to leave for the next San Francisco Bay Ferry boat. Free, private, and it works offline.` | `For ferry-first commuters: WhenBoat tells you when to leave for the next San Francisco Bay Ferry boats. Free, private, and it works offline.` (140 chars) |
| A2 | index.astro L57–60, hero subhead `<p>` | `WhenBoat turns the San Francisco Bay Ferry timetable into one answer: how long you have before you need to head out. Free, private, and it works offline.` | `WhenBoat is for ferry-first commuters. It turns the San Francisco Bay Ferry timetable into when to leave, for this boat and the next few. Free, private, and it works offline.` |
| A3 | index.astro, a **new section** after the hero `</section>` (L84), before "How it works" | (none) | The "Ferry first." section in [section 3](#ferry-first-new): `<h2>` `Ferry first.`, then the three paragraphs, the last one `font-medium text-ink` like "It rounds down…". Layout as "Private by design" (`lg:col-span-5` heading, `lg:col-span-6 lg:col-start-7` words). |
| A4 | index.astro L129, step 2 `<h3>` | `2. Say how long it takes you.` | `2. Say how you get there.` |
| A5 | index.astro L132–133, step 2 `<p>` | `Your walk, ride or drive to the terminal, plus a few minutes of margin. In the apps you can time your walk once and use that.` | `Walk, bike, or drive and park: your minutes to the terminal, plus a few minutes of margin. In the apps you can time your walk once and use that.` |
| A6 | index.astro L141–144, step 3 `<p>` | `WhenBoat does the timetable math and counts down to the moment you need to go: Leave in 12 min. Underneath, Leave work by 5:00 · 5:20 ferry says why, and Next option: leave 5:45 is there if you miss it.` | Keep it, and add: ` The boats after it are listed too, each with its own leave time, so twenty more minutes or an hour more is a glance, not a sum.` |
| A7 | index.astro, after the `<Separator>` and the two lines at L149–155 (**new block**, only the approved lines) | (none) | `Coming to the apps` with `From where you are.` `Turn on location and the apps estimate your trip to the terminal, on your phone. WhenBoat never sends or saves where you are.` Add `When you'll arrive.` and `The right way round.` only on the owner's word ([section 3](#how-it-works-changed)). |
| A8 | index.astro L376, Free `<p>` | `No price, no subscription, no ads. WhenBoat is a small, independent project for people who ride the boat.` | `No price, no subscription, no ads. WhenBoat is a small, independent project for people who'd rather take the boat.` (optional) |
| A9 | index.astro L389–392, Woodstock aside `<p>` | `The Oakland–Alameda Water Shuttle is one little yellow boat: the Woodstock. So it gets its own little yellow app. One tap for your direction, one answer for when to leave. Coming soon.` | `The Oakland–Alameda Water Shuttle is one little yellow boat: the Woodstock. It comes often, Tuesday to Sunday, so you don't plan your day around it. You just want to know: do I wrap up quickly? Its own little yellow app shows the next shuttle, the one after, and when to leave for each. Coming soon.` |
| A10 | index.astro FAQ, a **new `<details>`** after "Which ferries does it cover?" (after L454) | (none) | Q `Why not just use a trip planner?` A `Do, for trips you don't know. WhenBoat is for the trip you make most days by boat. It doesn't weigh the ferry against the bus or the train: you've already chosen it. It counts how you get to the terminal, driving and parking included, and tells you when to leave for this boat and the next few.` |
| A11 | index.astro FAQ, a **new `<details>`** after A10 | (none) | Q `I drive to the terminal. Does that work?` A `Yes. Give it your minutes from door to gate. In the apps, set up a commute with Drive and WhenBoat asks whether your minutes include parking and the walk to the gate. If they don't, add those minutes and it counts them.` |
| A12 | index.astro L477–479, FAQ "Where do the times come from…", last sentence | `Your leave time is only as good as the minutes you give it, so time your walk once.` | `Your leave time is only as good as your minutes to the terminal, so time your walk once, and count parking if you drive.` |

Part A keeps the `<h1>` ("Not when the boat leaves. When you do."), so
`web/site/e2e/pages.spec.ts` L59 still passes. The new section is an `<h2>`
between the `<h1>` and the next `<h2>`, so the heading-order test in
`web/site/e2e/a11y.spec.ts` (L38) still holds. Re-run the site's screenshot
and layout tests: the hero subhead is 21 characters longer, and the page
gains a section (`docs/screenshots/site/` changes).

### B. When the location estimate ships

The apps and the web board ask for location now ("Estimate from my
location", [travel-time.md](../domain/travel-time.md), built 2026-12-06), so
B1 and B2, and the privacy-policy change (B6), were deployed together on
2026-12-08 (they go out in the same deploy as the privacy-policy change,
never before it). B3 to B5 wait for the apps
to ship it. Owner copy: confirm the wording.

| # | File, place | Current (exact) | New |
|---|---|---|---|
| B1 | index.astro L346–347, Private by design, second item | `No location.` / `WhenBoat never asks where you are. You tell it your minutes.` | `Location stays on your device.` / `Location is optional. Turn it on and WhenBoat estimates your trip to the terminal, only while it's open. WhenBoat never sends or saves where you are.` (committed, not deployed; awaiting the owner's OK to deploy) |
| B2 | index.astro L512, FAQ "What does WhenBoat know about me?", first two sentences | `Almost nothing. There's no account and no location, and your commute and alerts stay on your device.` | `Almost nothing. There's no account. Location is optional: WhenBoat uses it on your device, only while it's open, and never sends or saves it. Your commute and alerts stay on your device too.` (committed, not deployed; awaiting the owner's OK to deploy) |
| B3 | index.astro, FAQ "Where do the times come from…", last sentence (after A12) | `Your leave time is only as good as your minutes to the terminal, so time your walk once, and count parking if you drive.` | `Your leave time is only as good as your time to the terminal. Time your walk once, or turn on location and let the apps estimate it.` |
| B4 | index.astro, step 2 `<p>` (after A5) | `… In the apps you can time your walk once and use that.` | `… In the apps you can time your walk once, or turn on location and let them estimate it.` |
| B5 | index.astro, "Coming to the apps" (A7) | the `From where you are.` line | Remove it (it shipped). Remove the whole block if nothing else is in it. |
| B6 | `web/src/pages/privacy.md` (served at whenboat.com/privacy): the short version, the "Your location (optional)" section and "What WhenBoat does not do" | Revision 1's pre-location wording, which the deployed page still shows | Written and committed, not deployed: the wording [travel-time.md, "Privacy doc changes"](../domain/travel-time.md) owns. Listed here so the policy and the page go out in the same deploy. |

If the draft "On my way" trip ships ([live-activity.md](../domain/live-activity.md)),
B1 and B2 also need "or during a trip you start", and the privacy policy
changes first.

### C. When the commute model ships

Only when [commute-model.md](../domain/commute-model.md) (a draft spec) is
approved and built. Re-check each line against that spec: these are drafts
of the direction, not its wording.

| # | File, place | Current (exact) | New |
|---|---|---|---|
| C1 | index.astro L150–153 | `Set it up as a commute and it points to work in the morning and home in the evening, on its own. One tap flips it.` | `It picks your direction from where you are: at work, the boat home; at home, the boat to work. One tap flips it.` (keep "One tap flips it" only if the spec keeps a manual flip) |
| C2 | index.astro L57–60, hero subhead (after A2) | the A2 text | `WhenBoat is for ferry-first commuters. It tells you when to leave for each of the next San Francisco Bay Ferry boats, and when you'll arrive. Free, private, and it works offline.` |
| C3 | index.astro, step 2 (after A4, A5, B4) | `2. Say how you get there.` / the A5/B4 text | `2. It works out your trip.` / `From where you are, walking, or driving and parking. Add a minute or take one off to match your pace, or type your own minutes.` |
| C4 | index.astro, step 3 (after A6) | the A6 text | Add: ` Each boat also shows when it gets in, so you can tell whoever's picking you up.` |
| C5 | index.astro, Private by design, third item | `Your commute stays on your device.` / `Your terminals, times and alerts are never uploaded.` | **Applied and deployed 2026-12-08**, with one added phrase: `Your settings stay on your device.` / `Your terminals, pace, the trips it remembers and your alerts are never uploaded.` The open-source section's `your commute never leaves your phone` became `your trips never leave your phone` the same day (also deployed). |
| C6 | index.astro L97–98 (sr-only) and L100–114 (the `.sum` picture) | `For example: the 5:20 ferry, minus 15 minutes to the terminal, minus 5 minutes of margin, equals 5:00, when you leave.` | Unchanged if the spec keeps "minutes to the terminal + margin". If pace replaces margin, the picture and its sr-only text change together. |
| C7 | index.astro, "Coming to the apps" (A7) | the shipped lines | Remove them. |
| C8 | `web/src/pages/privacy.md` L14 and L23 (`Commutes: your home and work terminals, commute days, morning and evening windows.`) | as quoted | Owned by commute-model.md and the privacy docs. Listed so the policy and the page change together. |

### D. Only on the owner's word

| # | File, place | Current (exact) | New |
|---|---|---|---|
| D1 | index.astro, FAQ "Which ferries does it cover?" | `… plus the Oakland–Alameda Water Shuttle. Other ferry operators aren't included.` | **Done 2026-12-07** (owner decision 2026-12-06, Golden Gate Ferry is a go): `… plus the Oakland–Alameda Water Shuttle. And Golden Gate Ferry, between the Ferry Building and Larkspur, Sausalito, Tiburon and Angel Island. Other ferry operators aren't included.` The description, the hero lead, step 1 and three more answers name both operators too. |
| D2 | index.astro L53–56, `<h1>` | `Not when the boat leaves.` / `When you do.` | Only if the owner prefers it: `Ferry first.` Then the section A3 takes the heading `Not when the boat leaves. When you do.`, and `web/site/e2e/pages.spec.ts` L59 changes with it. |

### Unchanged on purpose

- `<title>` `WhenBoat — know when to leave for the ferry` (index.astro L46).
- The `<h1>` (unless D2), `Open the web board`, `iPhone and Android: coming
  soon`.
- The hero clock: `Try it. Pick your boat.` and `Minutes to the terminal`
  (`web/site/components/clock/LeaveClock.tsx` L145, L319). The hero clock
  keeps typed minutes, and whenboat.com keeps `geolocation=()`.
- `Same timetable, same rules as the apps.` (index.astro L72).
- "Wherever you glance.", "Toot-toot. Time to go.", every alt text, and the
  footer and its independence line (`web/site/layouts/Site.astro` L87–96).

Outside whenboat.com, for whoever owns those files once the owner approves
section 1: README.md's tagline ("how much longer can I stay here and still
catch my usual boat?"), the long description in
`docs/release/store-worksheet.md`, and `android/store/listing.md`.
