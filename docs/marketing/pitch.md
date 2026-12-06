# WhenBoat: pitch and landing-page copy

**Draft for owner review, 2026-12-06. Nothing here is published.**
Every claim on the page is listed in the [claims checklist](#5-claims-checklist)
with the file that supports it, or `OWNER TO CONFIRM`.

- **whenboat.com** is this marketing page, with a small working clock in the hero.
- **whenboat.app** is the full web board (the existing `web/` app).

## Ground rules for anyone editing this copy

- **No store badges** and no Apple or Google logos until the apps are live.
  Write "Coming soon" in plain text.
- **No operator branding.** Don't use SF Bay Ferry logos, colors, photos of
  its boats, or anything that reads as official. Name the operator only to
  say where the timetable comes from. The independence line appears in the
  footer and in the FAQ.
- **Engine strings are quoted exactly.** `Leave in 12 min`, `Leave 5:00`,
  `Leave work by 5:00 · 5:20 ferry`, `Next option: leave 5:45`,
  `Boat horn set for 5:00 PM`, `Timetable expired`, `Timetable times only`.
  Don't rephrase them (see [leave-time.md](../domain/leave-time.md)). Inside
  the embedded clock, every string comes from the engine.
- **Don't promise "never miss a boat".** We can't keep that promise. Also
  avoid "real-time", "live", "smart", "AI", "seamless" and "revolutionary".
- **Don't say "Bay Area ferries" on its own.** Only San Francisco Bay Ferry
  routes are covered. Other operators aren't.
- **No "notify me" email box** for the store launch. Collecting an email
  address would break "no accounts, nothing about you" and would need a
  privacy-policy change.

---

## 1. Positioning

**In one sentence:** WhenBoat is a free, private ferry clock that tells
San Francisco Bay Ferry riders one thing, when to leave to catch the next
boat, on their phone, wrist, Lock Screen or Mac, even offline.

**Who it's for**

1. **Commuters first.** People who take the same boat most weekdays (to and
   from Alameda, Oakland, Harbor Bay, Richmond, Vallejo and South San
   Francisco) and want to use the last useful minutes at their desk or
   kitchen table, not wait at the terminal.
2. **Occasional riders and visitors** who just need to know when the next
   boat leaves from here. The web board serves them, with nothing to install.
3. **Water shuttle riders** between Alameda and Jack London Square, through
   the spin-off, Woodstock by WhenBoat.

**The one job:** know when to leave for the next boat.

**Why it's different**

- **It gives you an answer, not a timetable.** Timetables and trip planners
  tell you when the boat leaves. WhenBoat takes off your walk and your margin
  and tells you when *you* leave: `Leave in 12 min`.
- **It's careful with your time.** It rounds down. A late boat never buys you
  extra minutes. If the timetable runs out it says `Timetable expired`
  instead of guessing.
- **It works offline.** The timetable is built into the apps, so they answer
  from the first launch, with no signal. Alerts are scheduled on the phone
  itself.
- **It's private.** No account, no location permission, no ads, no tracking.
- **It's free.**
- **It's wherever you already look:** the Lock Screen, a widget, the Dynamic
  Island, your watch, the Mac menu bar, an Android Quick Settings tile.

**Why now:** phones finally have places for a glanceable answer (Lock Screen
widgets, Live Activities, watch complications, Android Live Updates), and the
operator publishes its timetable in a standard format. A ferry clock can now
be one calm number that is simply there when you glance.

**Voice:** calm, plain, a little playful. The one playful touch is the
boat-horn toot, the same way the app's one playful touch is the boat on the
wave. Short sentences. No exclamation marks except "Toot-toot".

---

## 2. Headlines and subheads

**Headlines**

1. Know when to leave for the boat.
2. **Not when the boat leaves. When you do.** ← recommended
3. One more coffee. Then go.
4. A small ferry clock for your pocket.
5. `Leave in 12 min.` (The answer as the headline. Use it only where the
   live clock isn't showing a different number right beside it.)

**Subheads**

1. **WhenBoat turns the San Francisco Bay Ferry timetable into one answer:
   how long you have before you need to head out. Free, private, and it
   works offline.** ← recommended
2. Tell it where you board and how long it takes you to get there. It does
   the timetable math and counts down to your leave time.
3. On your Lock Screen, your wrist, your Mac menu bar, or right here in the
   browser. No account, no ads, no signal needed.
4. Set your commute once. Mornings point to work, evenings point home, and a
   real boat horn toots when it's time to go.
5. An answer instead of a timetable, worked out on your phone from the
   published schedule. It never asks who you are.

**Recommended pair:** headline 2 with subhead 1. The headline names the
difference in seven words. The subhead says what it is, whose timetable it
uses, and the three reasons to trust it. The live clock beside them proves
the point. Use headline 1 for the `<title>`, the Open Graph title and
search, where plain words do better:

- `<title>`: `WhenBoat — know when to leave for the ferry` (43 chars)
- Meta description: `WhenBoat tells you when to leave for the next San
  Francisco Bay Ferry boat. Free, private, and it works offline.` (112 chars)

---

## 3. Page copy, section by section

One calm page: Helvetica, blue and white, one sky panel, lots of space
([design](../design/README.md)). Sections are listed in order.

### Hero

> # Not when the boat leaves. When you do.
>
> WhenBoat turns the San Francisco Bay Ferry timetable into one answer: how
> long you have before you need to head out. Free, private, and it works
> offline.
>
> **[ Open the web board ]** → `https://whenboat.app`
>
> iPhone and Android: coming soon

**The clock in the hero.** This is the small working WhenBoat: route
pickers, a minutes stepper and the sky answer panel, all computed by the
engine.

- Caption above it: **Try it. Pick your boat.**
- Label under the pickers: **Minutes to the terminal**
- Line under the panel: **Same timetable, same rules as the apps.**
  `OWNER TO CONFIRM`: only true if the clock uses the real bundled
  timetable and the shared engine. If it runs on synthetic data, it must
  show the `Demo` marker (AGENTS.md invariant 6) and this line changes to
  **A demo of the real thing.**
- Without JavaScript: **Turn on JavaScript to try the clock, or open the web
  board.**

"iPhone and Android: coming soon" is plain text, not a button and not a
badge.

### How it works

> ## Three steps, then one number.
>
> **1. Pick your boat.** Where you get on, where you're going. Any San
> Francisco Bay Ferry route.
>
> **2. Say how long it takes you.** Your walk, ride or drive to the
> terminal, plus a few minutes of margin. In the apps you can time your walk
> once and use that.
>
> **3. Leave when it says.** WhenBoat does the timetable math and counts down
> to the moment you need to go: `Leave in 12 min`, then
> `Leave work by 5:00 · 5:20 ferry`, then `Next option: leave 5:45`.
>
> Set it up as a commute and it points to work in the morning and home in
> the evening, on its own. One tap flips it.
>
> It rounds down, never up. A late boat never buys you extra time.

### What you get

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

### Private by design

> ## It doesn't need to know you.
>
> - **No account.** Nothing to sign up for.
> - **No location.** WhenBoat never asks where you are. You tell it your
>   minutes.
> - **Your commute stays on your device.** Your terminals, times and alerts
>   are never uploaded.
> - **No ads, no tracking, no third-party analytics.**
>
> Nothing is counted, either: WhenBoat sends no usage data, not even an
> anonymous count of the routes you check. If a later version ever offers
> that, it will be off unless you turn it on.
>
> [Read the privacy policy →](/privacy)

*Note: owner decision (2026-12-06): no telemetry in v1, opt-in later. No
v1 app or site sends route counts or shows a switch for them
([../privacy/telemetry.md](../privacy/telemetry.md#status-not-in-v1)). If a
later version adds the opt-in, this paragraph says what it sends and that
it's off unless you turn it on, and the privacy policy changes first.*

### Free

> ## Free. That's it.
>
> No price, no subscription, no ads. WhenBoat is a small, independent
> project for people who ride the boat.

### Woodstock by WhenBoat (yellow aside)

A short aside in the Woodstock yellow, the only place on the page that isn't
blue and white. The app is built (not yet in any store), so the page shows
a screenshot of it on iPhone, captioned "Woodstock by WhenBoat on iPhone."

> ## Meet Woodstock by WhenBoat.
>
> The free Oakland–Alameda Water Shuttle is one little yellow boat: the
> Woodstock. So it gets its own little yellow app. One tap for your
> direction, one answer for when to leave. Coming soon.

### OPTIONAL: open source

> **OPTIONAL BLOCK. Leave it off the page unless the owner publishes the
> source under an open-source license.** Today `LICENSE` is "all rights
> reserved" and README says the license is not chosen. Don't name a license
> here, and don't say "open source" until a license approved by the Open
> Source Initiative is in the repo.

> ## Open source, so you can check our work.
>
> WhenBoat's code is public. Read exactly how it works out your leave time,
> and see for yourself that your commute never leaves your phone.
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

- The timetable stays under the operator's terms, which aren't verified yet.
- The horn is our edit of a Pixabay sound. Its license doesn't allow
  redistributing the unaltered sound. Only our edit ships.
- The name, the mark and the icons. Consider keeping them under a separate
  trademark note so that forks rename themselves.
- Before inviting contributors: add `CONTRIBUTING.md`, a code of conduct and
  a security contact.

### FAQ

> ## Questions
>
> **Which ferries does it cover?**
> San Francisco Bay Ferry, every route in its published timetable. That
> includes San Francisco (the Ferry Building and Pier 41), Alameda (Main
> Street and Seaplane Lagoon), Oakland, Harbor Bay, South San Francisco,
> Richmond, Vallejo and Mare Island, plus the Oakland–Alameda Water Shuttle.
> Other ferry operators aren't included.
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
> instead of guessing. Your leave time is only as good as the minutes you
> give it, so time your walk once.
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
> Almost nothing. There's no account and no location, and your commute and
> alerts stay on your device. Like any app or website, our host (Cloudflare)
> sees your IP address when the timetable downloads. WhenBoat sends no usage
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
> shows timetable times and says so (`Timetable times only`). Check San
> Francisco Bay Ferry's notices, especially in bad weather, on holidays and
> for the last boat. When live updates arrive, a delay still won't give you
> extra time, and a cancelled boat will drop out of the answer, along with
> its alert.

### Footer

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
2.3.10). Check both stores' current rules at submission.

### WhenBoat

| Field | Text | Chars | Limit |
|---|---|---|---|
| App Store subtitle | When to leave for your ferry | 28 | 30 |
| App Store subtitle (alt) | A calm clock for your ferry | 27 | 30 |
| App Store promotional text | Not when the boat leaves. When you do. One answer, like “Leave in 12 min”, on your Lock Screen, Apple Watch and Mac menu bar. Works offline, with a boat-horn alert. | 164 | 170 |
| Google Play short description | When to leave for your ferry, worked out on your phone. Works offline. | 70 | 80 |
| Google Play short description (alt) | One answer for your ferry: when to leave. Widget, tile and boat-horn alerts. | 76 | 80 |

The existing long description is in
[store-worksheet.md](../release/store-worksheet.md#listing-copy). It's
still accurate. Its 34-character subtitle ("Know when to leave for your
ferry.") is over Apple's 30-character limit; use the one above.

### Woodstock by WhenBoat

| Field | Text | Chars | Limit |
|---|---|---|---|
| App Store subtitle | When to leave for the shuttle | 29 | 30 |
| App Store subtitle (alt) | The little yellow boat’s clock | 30 | 30 |
| App Store promotional text | One tap for your direction, one answer for when to leave. A clock for the little yellow boat between Alameda and Jack London Square. Offline, no account. | 153 | 170 |
| Google Play short description | When to leave for the Oakland–Alameda Water Shuttle. One tap, offline. | 70 | 80 |

---

## 5. Claims checklist

The status column uses three values. **OK**: a repo file supports the claim.
**OK, caveat**: it's supported, but read the note. **OWNER TO CONFIRM**: no
repo file supports it, or a decision is still open.

| # | Claim on the page | Source | Status |
|---|---|---|---|
| 1 | One answer: `Leave in 12 min`, the leave-by time and ferry, the next option | [docs/domain/leave-time.md](../domain/leave-time.md) (Text); [README.md](../../README.md) | OK |
| 2 | It takes off your walk and margin (leaveBy = departure − access − margin) | docs/domain/leave-time.md (Per sailing) | OK |
| 3 | Rounds down; a late boat never adds time | docs/domain/leave-time.md; [AGENTS.md](../../AGENTS.md) invariant 4 | OK |
| 4 | Says `Timetable expired` instead of guessing | docs/domain/leave-time.md (Boards); [docs/architecture.md](../architecture.md) | OK |
| 5 | Computed on your device | docs/architecture.md (Principles) | OK |
| 6 | Times come from SF Bay Ferry's published timetable, unchanged | [docs/data-pipeline.md](../data-pipeline.md); `service/src/regions/sfbay.ts`; [web/src/pages/licenses.md](../../web/src/pages/licenses.md) | OK, caveat: the data license is unverified ([checklist](../release/checklist.md), Data rights). Confirm the attribution wording. |
| 7 | Covers every SF Bay Ferry route, including the named terminals and the water shuttle | `service/src/regions/sfbay.ts` (terminal catalog) | OK |
| 8 | Other ferry operators aren't included | `service/src/regions/sfbay.ts` (one operator) | OK |
| 9 | Timetable built into the apps; answers from the first launch, offline | [docs/platforms/apple.md](../platforms/apple.md) (Data flow, step 0); [docs/platforms/android.md](../platforms/android.md) (Bundled snapshot) | OK, caveat: the watch carries 8 days and the phone the full bundle (87 days when written). Once it runs out, it says expired. |
| 10 | The web board keeps working after load and remembers about a week | [docs/platforms/web.md](../platforms/web.md) (Offline cache); [web/src/pages/support.md](../../web/src/pages/support.md) | OK, caveat: there's no service worker, so a reload with the site itself unreachable won't load the page. |
| 11 | Commute mode: morning points to work, evening points home, automatically; one tap flips it | docs/domain/leave-time.md (Direction) | OK |
| 12 | In the apps you can time your walk | [docs/privacy/inventory.md](../privacy/inventory.md) (Stopwatch samples); web/src/pages/apps.astro | OK |
| 13 | Leave alerts play a real boat-horn recording, "toot-toot"; Quiet option | [web/brand/horn/PROVENANCE.md](../../web/brand/horn/PROVENANCE.md); docs/domain/leave-time.md (Catch this boat) | OK, caveat: confirm the Pixabay license at publication. |
| 14 | Alerts go off with the app closed and no signal | docs/platforms/apple.md (Reminders); docs/platforms/android.md (`RECEIVE_BOOT_COMPLETED`, exact alarms) | OWNER TO CONFIRM: built, but the audible horn on real hardware isn't tested yet ([docs/testing.md](../testing.md)). Test before launch. |
| 15 | Says `Boat horn set…` only after the phone accepted it | docs/domain/leave-time.md; docs/platforms/apple.md; docs/platforms/android.md | OK |
| 16 | Your watch gets a tap (not the horn) | docs/platforms/apple.md (the horn plays on the phone; the watch uses a haptic) | OK |
| 17 | On the web, alerts work while the page is open | docs/platforms/web.md (Foreground alert); [web/src/pages/privacy.md](../../web/src/pages/privacy.md) | OK |
| 18 | iPhone: widgets, Lock Screen, Live Activity and Dynamic Island countdown, Siri, Control Center button | docs/platforms/apple.md; [docs/design/surfaces.md](../design/surfaces.md) | OK, caveat: widgets haven't been placed on a simulator home screen by hand yet (docs/testing.md). |
| 19 | Apple Watch app and complications | docs/platforms/apple.md; docs/design/surfaces.md | OK |
| 20 | Mac menu bar shows `12 min` or `Leave 5:00`; click for the answer | docs/design/surfaces.md (Mac menu bar) | OK, caveat: there's no Mac screenshot or visual check yet (docs/testing.md). |
| 21 | iPad: clock beside the timetable, plus widgets | docs/platforms/apple.md (Structure) | OK |
| 22 | Android: widget, Quick Settings tile, shortcuts, notification countdown | docs/platforms/android.md; docs/design/surfaces.md | OK, caveat: the countdown is promoted to a Live Update chip only on Android 16 QPR2 and later. |
| 23 | Widgets show `Leave 5:00` so they stay right | docs/design/surfaces.md | OK |
| 24 | Needs iOS 18, macOS 15, watchOS 11 or Android 10 or later | docs/platforms/apple.md (Deployment targets); docs/platforms/android.md (minSdk 29) | OK |
| 25 | No account | docs/privacy/inventory.md; web/src/pages/privacy.md | OK |
| 26 | No location permission | docs/privacy/inventory.md (Permissions) | OK |
| 27 | Commute, times and alerts stay on your device | docs/privacy/inventory.md; web/src/pages/privacy.md | OK |
| 28 | No ads, no tracking, no third-party analytics | docs/privacy/inventory.md (SDKs); web/src/pages/privacy.md; `web/site/e2e/csp.spec.ts` | OK, caveat: the marketing page must keep this true. Built whenboat.com has no analytics, cookies, storage or third-party requests, and its tests check that ([site.md](site.md)). |
| 29 | No usage data, not even an anonymous route count; a later version may offer one, off unless you turn it on | [docs/privacy/telemetry.md](../privacy/telemetry.md#status-not-in-v1); [web/src/pages/privacy.md](../../web/src/pages/privacy.md) | OK: owner decision 2026-12-06, "No telemetry in v1; opt-in later" (checklist, Policy decisions). Every platform's build flag is off, so no v1 app or site sends a count or shows the switch. |
| 30 | The host (Cloudflare) sees your IP address | docs/privacy/inventory.md; web/src/pages/privacy.md | OK |
| 31 | Free, no subscription, no ads | Owner's brief. No repo file states a price or in-app purchases. | OWNER TO CONFIRM: set Free in both store consoles, with no in-app purchases. |
| 32 | iPhone and Android apps "coming soon"; not in the stores yet | `web/src/data/store-links.json` (URLs null); README (Status: nothing submitted) | OK |
| 33 | The full web board is at whenboat.app and works today | Owner decision (2026-12-06): board on whenboat.app; marketing, legal and support pages on whenboat.com; API on api.whenboat.com (`web/src/data/domains.json`, docs/platforms/web.md, the legal pages and the checklist all say so) | OK: the board was deployed at whenboat.app on 2026-12-06, from the bundled timetable. |
| 34 | Independent; not affiliated with or endorsed by SF Bay Ferry, WETA, MTC or 511 | [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md); [web/src/pages/terms.md](../../web/src/pages/terms.md) | OK |
| 35 | Live updates aren't on; the board says `Timetable times only` | web/src/pages/support.md; docs/platforms/web.md; checklist (511) | OK |
| 36 | When live updates arrive: no extra time for delays; cancelled boats and their alerts drop out | docs/domain/leave-time.md (Per sailing, Catch this boat); docs/platforms/apple.md (reconcile) | OWNER TO CONFIRM: built and tested on synthetic data only. Live data needs written MTC authorization. |
| 37 | Same timetable and rules as the apps, in the hero clock | AGENTS.md invariant 1; docs/architecture.md (one spec, three engines); [site.md](site.md) (The hero clock) | OK: the built clock (`web/site/lib/clock.ts`) runs the shared engine on the real bundled timetable, `web/public/data/sfbay-snapshot.deflate`, and its tests compare it with `computeAnswer`. `web/brand/studies/marketing/demo-data.json` was a study-only slice. |
| 38 | `Leave in 12 min` means the same everywhere (test cases all three pass) | AGENTS.md invariant 1; [service/fixtures/README.md](../../service/fixtures/README.md) | OK |
| 39 | Woodstock by WhenBoat: a yellow app for the water shuttle, one tap for direction | Built (iOS and Android, study D "Harbor night"): [docs/design/woodstock.md](../design/woodstock.md), `docs/screenshots/woodstock/`; whenboat.com's aside shows `woodstock/ios/main-dark.png`; [docs/domain/advisories.md](../domain/advisories.md) | OK as built and "Coming soon" (not in any store). OWNER TO CONFIRM: the name (the studies called it "Where's Woodstock by WhenBoat"), and clear "Woodstock" for trademark (it's also a well-known cartoon character and a festival). |
| 40 | The shuttle is one boat, the Woodstock | docs/domain/advisories.md | OK |
| 41 | The water shuttle is free | Owner's brief | OWNER TO CONFIRM: no repo file says so, and fares can change. |
| 42 | Open source (optional block) | [LICENSE](../../LICENSE) (all rights reserved); README; checklist | OWNER TO CONFIRM: undecided. Publish the block only with a chosen license. |
| 43 | Footer attribution "Timetable data from San Francisco Bay Ferry" | `OPERATOR_ATTRIBUTION` in web/src/lib/config.ts (the service manifest's words, `service/src/regions/sfbay.ts`); web/src/pages/licenses.md; web/src/pages/terms.md (Attribution line) | OK, caveat: wording depends on the unverified data license (#6). The built footer takes the board's constant, so the two sites can't drift. terms.md still gives "Schedule data: San Francisco Bay Ferry" as an example in its reuse rules. |

### Owner decisions this page depends on

1. **Price:** Free in both stores, with no in-app purchases (#31).
2. **Domains:** decided 2026-12-06 and applied everywhere: the board on
   whenboat.app; this page and `/privacy`, `/terms`, `/licenses` and
   `/support` on whenboat.com; the API on api.whenboat.com. Buying the
   domains and setting up DNS still need your approval (#33).
3. **Deploy the board** at whenboat.app before this page goes live (#33).
4. **Telemetry** (#29): decided 2026-12-06, none in v1 and opt-in later.
5. **Open source and a license** (#42).
6. **Woodstock:** the name, a trademark check, and the fare claim (#39, #41).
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
