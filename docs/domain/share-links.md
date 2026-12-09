# Share links and the App Clip

> **DRAFT, 2026-12-06, revised the same day after an engineering, privacy
> and design review. Nothing on this page is built or approved.** It
> answers the owner's request below. Sources: the installed Xcode 27.2 /
> iOS 27.2 SDK, Apple's developer documentation, App Store Connect Help,
> Apple Support and the HIG; Google's and Cloudflare's documentation; the
> Android 36 SDK; the repo; a local `wrangler dev`; and scratch builds.
> Choices marked **(recommended)** wait for the owner under
> [Owner decisions](#owner-decisions). Anything marked UNVERIFIED was not
> checked. [Review notes](#review-notes) lists every review point and what
> changed. When fixtures exist (`service/fixtures/links/cases.json`,
> [planned](#pinned-by-fixtures-plan)), they win over this prose.

> **The App Clip is deferred (owner, 2026-12-07): "lets put off app clips to
> future ideas. Not as important and lot of work".** It is not in beta 3 and
> is listed in [ideas.md](../ideas.md#the-app-clip-deferred). The
> link format, the app opening a link, and the web board for everyone without
> the app still apply; read every App Clip part below as future work.

The owner, verbatim (2026-12-06): "ohh app clips. that thing toast app does.
I would love to support that if possible. people can share a link to ferry
and the user can run it without doing a full app install".

## In one paragraph

One https link, `https://whenboat.app/from/oakland/to/sf-ferry-building`,
names a route, and optionally one sailing. Whoever taps it gets the best
thing their device allows. On an iPhone or iPad without the app, that's an
**App Clip**: a small part of WhenBoat that iOS runs without an install. It
opens on that route. When the link names a sailing, the clip leads with that
boat: when it leaves, when the reader should leave for it, and when it
arrives. Below that come the next boats, each with its leave time and
arrival, and the clip can set one leave alert. On an iPhone or Android phone
*with* the app, the link opens the app. Everyone else gets the
**whenboat.app web board**, which needs nothing installed, computes on the
device, and keeps working offline while the page stays open. Android has no
App Clip equivalent any more: Google shut down Instant Apps in December
2025. A link carries only what the sharer chose to share, which is a route
and at most one public sailing, and nothing from their settings, location or
device.

## Walkthroughs

What the person who receives a link does. The tap counts come from
Apple's documents and are **UNVERIFIED** until someone records them on a
device after the release with the clip. Record the real counts here.

The **first frame** is always, top to bottom: the route, the
[shared-boat block](#shared-boat-block-and-lines-engine) when the link names
a sailing, then the answer panel's headline. The worked example: a rider
at an office in San Francisco shares the 5:30 PM to Oakland with whoever is
picking them up there (the bundled timetable for Mon Dec 7: it leaves at
5:30 PM and arrives at 5:55 PM).

**The sharer (office glance).** Long-press the 5:30 row, tap `Share this
boat`, pick a contact, tap Send. The message holds the
[share text](#share-strings-engine) and the link. After the boat leaves the
sharer can still share it, until its scheduled arrival, from the timetable
view or from their armed alert's sheet ([Which boats can be shared](#which-boats-can-be-shared)).

| # | Who taps, and where | Taps | What happens | Test before release |
|---|---|---|---|---|
| i | iPhone without the app, iMessage, sender in Contacts, iOS 14+ | 2 | Messages shows an App Clip link bubble built from the **default** experience's metadata (WWDC20 session 10146), not the page's per-route card. Tap the bubble: the App Clip card (header image, title, subtitle, action, the 8-hour notification note). Tap the action: the clip opens on the route. | Local Experiences: Messages works when the sender is a contact on the test device ("Testing the launch experience of your App Clip"). |
| ii | The same over SMS, or a green bubble | 3 | One more tap to load the rich link first (Apple: "the recipient must opt to load the rich link"). | Local Experiences, sending as SMS |
| iii | Sender not in Contacts, or the link opened from WhatsApp, Slack or Mail into Safari | 2 + a page load | The board loads and the card covers it (iOS 15+, `app-clip-display=card`). Tap the action. Dismissing leaves the board, and Safari remembers. Which apps open Safari or `SFSafariViewController` rather than their own web view: UNVERIFIED. | Only after release (the card needs a released clip). |
| iv | Chrome on iOS, an in-app web view, Private Browsing, App Clips off in Screen Time or MDM | 1 | The board, prerendered for that route | Today, on the staging board |
| v | Android or desktop without the app | 1 | The chat app's preview card ([below](#the-preview-card)), then the board in the browser | Today, on the staging board |
| vi | iPhone, iPad or Android phone with the app | 1 | The app, on that route ([The installed app](#the-installed-app-universal-link-or-app-link)) | iOS: `-WBOpenURL` and the staging host in developer mode ([Testing](#testflight-and-testing)). Android: `adb` commands under [Android](#android). |
| vii | iPad without the app | as i–iii | The clip runs on iPadOS too. Its layout is [owner decision 11](#owner-decisions). | Local Experiences on an iPad |

- **First launch of a clip.** iOS shows its own app banner at the top of
  the clip the first time it runs (HIG, App Clips). The clip adds nothing
  on top of it ([Upgrade](#upgrade-to-the-full-app)).
- **Messages and the default browser.** Apple notes that a link "to a
  website that displays the Smart App Banner in the Messages app" opens
  "in the default browser" when it doesn't launch the clip. For a recipient
  whose default browser is Chrome, that means journey iv (the board), not
  iii. UNVERIFIED on a device.
- **Links shared from the apps.** If the app hands the share sheet its own
  preview metadata, Messages may never fetch the page, never see the
  banner tag, and open Safari instead of the clip
  ([Per platform](#per-platform)). UNVERIFIED; test both ways.

The person picking them up, at the Oakland terminal, taps the link at
three moments:

| When | First frame |
|---|---|
| 4:50 PM, before the sharer leaves | `Shared boat: 5:30 PM ferry · leave by 5:05 PM · arrives 5:55 PM`. The `leave by` is the *reader's* leave time from San Francisco, which they ignore; the arrival is what they need. [Owner decision 10](#owner-decisions) asks whom a sailing link is for. |
| 5:40 PM, boat underway | `Shared boat: 5:30 PM ferry has left · arrives 5:55 PM` |
| 6:10 PM, after arrival | `That shared boat was due at 5:55 PM` |

Woodstock: "meet me at the shuttle" is the direction link
`/woodstock/to-oakland` from the masthead share. The friend gets the next
boats in that direction, whichever comes.

## What exists today (checked 2026-12-06)

- **Web board.** It writes `https://whenboat.app/?from=<slug>&to=<slug>`
  (`shareUrl` in `web/src/lib/client/route.ts`). `parseShareParams`
  lowercases the slugs, checks `^[a-z0-9][a-z0-9-]{0,62}$`, and rejects
  `from == to` **before** the page follows `retired[].replacedBy`
  (`resolveRetired`, at most 4 hops, then `resolveId` in `main.ts`). So a
  retired id whose replacement is the other terminal opens a b→b route
  today. A page opened from a link is browse mode (`viaLink`), never saved
  as a commute. The share button, `Copy link to this route`, uses the
  clipboard only (`Link copied.`). There's no `navigator.share`. The static
  HTML of `index.astro` shows `Choose a terminal` and `Getting the
  timetable…` until the script runs. Its meta description says "Works
  offline once loaded", but the board has no service worker, so only an
  open page keeps working offline ([web.md](../platforms/web.md)).
- **whenboat.com writes links too.** The marketing site's live clock links
  `Full timetable` to `https://whenboat.app/?from=…&to=…` (`boardHref`,
  `web/site/lib/clock.ts`), pinned by `site/test/clock.test.ts` and
  `site/e2e/clock.spec.ts`.
- **whenboat.app hosting.** Workers Static Assets with no Worker script,
  `not_found_handling: "404-page"`, `html_handling: "auto-trailing-slash"`,
  Workers Logs off. No `og:*`, `twitter:*` or `apple-itunes-app` tags. No
  `/.well-known/apple-app-site-association` and no
  `/.well-known/assetlinks.json` (both 404). Apple's CDN has no entry for
  whenboat.app or whenboat.com. `/apps` said each store was "not yet
  available" (its visible `[OWNER: …]` placeholders were removed on
  2026-12-06); since 2026-12-08 it links the App Store, and Google Play
  is still "not yet available". The staging board is served on workers.dev
  (`env.staging`, `workers_dev: true`).
- **Apple.** WhenBoat has `.onOpenURL { model.open($0) }`
  (`apple/WhenBoat/App/WhenBoatApp.swift`), and `AppModel.open` starts
  with `guard url.scheme == "whenboat" else { return }`. Woodstock
  (`WoodstockApp.swift`) has no URL handler, no URL scheme and no
  associated domains. Neither app claims universal links
  ([platforms/apple.md](../platforms/apple.md#owner-inputs)).
  `Base.xcconfig` has `WB_SITE_BASE = https://whenboat.com`, no link-host
  setting, and a stale comment ("whenboat.app redirects to .com").
- **Android.** Until 2026-12-06 the manifest claimed
  `https://${webHost}/board` and `/sailing/` with `autoVerify` (`webHost =
  whenboat.com`). Those paths don't exist on whenboat.com, and on the
  emulator `pm get-app-links` reported verification failed (`1024`). On
  2026-12-06 the claim and the https branch of `DeepLink.parse`
  (`ui/Navigation.kt`) were removed: the app now claims and reads no
  https link until this page's [App Links](#app-links-recommended) are
  built, with `assetlinks.json` published first. Woodstock uses
  `woodstock://` in explicit intents only and claims no scheme or host.
  `:core` is pure JVM (`core/build.gradle.kts`): no `android.net.Uri`.
- **Specs.** [privacy/inventory.md](../privacy/inventory.md) says shared web
  links carry only `from` and `to`. [platforms/web.md](../platforms/web.md)
  says share links are exactly `/?from&to`, and that no app claims
  whenboat.app. The privacy policy's scope lists "iPhone, iPad, Mac, Apple
  Watch and Android" and (since 2026-12-06) Woodstock by WhenBoat, with no
  App Clips, and says share links carry only `/?from=…&to=…`.

Only the TypeScript board parses share links. No fixture pins the format, so
Swift and Kotlin have nothing to match. That's the first thing to fix
([Build order](#build-order)).

## The link

### Grammar (recommended)

```
https://whenboat.app/from/{from}/to/{to}
https://whenboat.app/from/{from}/to/{to}?at=YYYY-MM-DDTHHMM
https://whenboat.app/woodstock
https://whenboat.app/woodstock/to-oakland[?at=YYYY-MM-DDTHHMM]
https://whenboat.app/woodstock/to-alameda[?at=YYYY-MM-DDTHHMM]

Legacy, read forever and never written again:
https://whenboat.app/?from={from}&to={to}[&at=YYYY-MM-DDTHHMM]
```

The legacy form gets `at` because the board's 404 fallback rewrites
`/from/x/to/y?at=…` to `/?from=x&to=y&at=…` for ids the build doesn't know.

Examples: `https://whenboat.app/from/oakland/to/sf-ferry-building`
(54 characters; the longest pair, the shuttle's, is 75), `…?at=2026-12-07T1730`,
`https://whenboat.app/woodstock/to-oakland`.

**Fragment form (option, [owner decision 5](#owner-decisions)).**
`/from/x/to/y#at=2026-12-07T1730`. Browsers never send a fragment to the
server or to a preview fetcher, so Cloudflare and crawlers would see only
the route. The card is static anyway. Whether a fragment survives universal
links, App Clip invocation (`webpageURL`), Android App Links and Cloudflare's
301s is UNVERIFIED. If the owner prefers it, pin it in `links/cases.json`
and test it on devices before choosing it. Parsers then read `at` from the
fragment first and the query second.

Why paths instead of today's query string:

- **A preview card per route** for the apps that render one (WhatsApp,
  Slack, Google Messages, SMS to Android; not iMessage, see
  [The preview card](#the-preview-card)). Each ordered pair can be a
  prerendered static page with its own Open Graph tags. Preview fetchers
  don't run JavaScript or follow meta redirects (Apple TN3156), so a
  query-string route can only ever get the generic site card.
- **One prefix everywhere.** Android matches `pathPrefix="/from/"` on
  minSdk 29. Matching on query parameters needs
  `<uri-relative-filter-group>`, which is API 35+ (confirmed in the SDK 36
  `attrs_manifest.xml`). On Apple, the AASA pattern is `/from/*`, and App
  Clip advanced experiences are URL prefixes.
- **No collisions.** `/from/` and `/woodstock` never clash with `/apps`, the
  legal pages, `/data`, `/_astro`, `/sounds` or `/.well-known`.
- `from` and `to` keep the names the board already uses.

Keeping the query form is the alternative. It's less work on the web, but
it means no per-route card, and Android could claim legacy links only on
API 35+. It's [owner decision 1](#owner-decisions).

### What a link may carry

| Part | Rule |
|---|---|
| Host | `whenboat.app` (https; Android may also deliver `http`). Development and staging origins are passed to the parser as an input, never hard-coded. Apple reads it from `WBLinkOrigin`, Android from `whenboat.linkHost`, the web from its build config. |
| `from`, `to` | Terminal ids from the catalog, matched case-insensitively and written lowercase. Pattern `^[a-z0-9][a-z0-9-]{0,62}$`. `from ≠ to` after following `replacedBy`. |
| `at` | Optional. One scheduled departure from `from`, as [below](#at-one-sailing). |
| Woodstock alias | `to-oakland` = `alameda-bohol-circle` → `jack-london-water-shuttle`; `to-alameda` = the reverse. It's a fixed table pinned in the fixtures, not derived from GTFS. |
| Anything else | Ignored when parsing and dropped from the canonical form: `utm_*`, `fbclid`, a trailing slash. It never fails a link. |

A link carries **only what the sharer chose to share**: a route, and at most
one public sailing. It never carries anything from their settings, location
or device: no access or margin minutes, place labels (`work`, `home`),
commute ids or names, location or anything derived from it, the clock
setting, or a device or install identifier. Android's internal `commute=`
parameter stays inside `whenboat://` and is never written into an https
link. A sailing link does say which boat the sharer picked, which is often
their own trip ([Privacy](#what-a-link-carries)).

### `at`: one sailing

- **What it names.** The **scheduled** timetable departure from `from`, as
  local wall time in the region's time zone (`America/Los_Angeles` for
  `sfbay`), on the calendar date the boat *departs* (not the GTFS service
  date), in 24-hour `HHMM`. A GTFS `24:30` trip on Dec 7's service is
  `2026-12-08T0030`.
- **No colon,** on purpose: `URLSearchParams` and Android's `Uri`
  percent-encode `:` as `%3A`.
- **Format:** `^\d{4}-\d{2}-\d{2}T\d{4}$`, a real calendar date, hour 00–23,
  minute 00–59. Any other spelling, an empty `at=`, or `at` on a
  `/woodstock` link without a direction is dropped, and the link opens the
  route only.
- **Not a trip id or WhenBoat's sailing id.** Trip ids aren't stable
  between timetable versions ([leave-time.md, Reconcile](leave-time.md#reconcile-new-data-for-an-armed-reminder)).
  A scheduled departure time survives a trip rename. It isn't the same key
  reconcile uses: reconcile matches on the **service date** plus the
  scheduled departure, while `at` gives the **departure's calendar date**.
  So the resolver searches two service dates ([below](#resolving-a-shared-sailing)).
- **A link never arms a reminder,** on any surface.

### Parsing: one engine function

`parseShareLink(url: String, origins: [String], catalog) → ShareLink` is
pure, lives in each engine (proposed: `web/src/lib/engine/links.ts`, `:core`
`Links.kt`, WhenBoatKit `Links.swift`), and is pinned by fixtures. `catalog`
is the surface's terminal catalog with its `retired` list. Each surface
passes the **raw string**: `location.href` on the web, `intent.dataString`
on Android, `url.absoluteString` on Apple. Whether iOS normalizes a
universal-link URL before handing it over is UNVERIFIED; the fixtures cover
the forms that matter either way.

The three platforms' URL parsers disagree, so no engine uses one.
JavaScript's `URL.pathname` isn't percent-decoded, resolves `.` and `..`,
and treats `\` as `/`. Swift's `URL.pathComponents` decodes and drops empty
segments, so `/from/a//to/b` becomes a→b. `java.net.URI` throws on `%zz` and
on spaces that WHATWG accepts, and `getPath()` decodes. Instead, every
engine splits the string by hand, in this order:

1. **Scheme:** `https` or `http`, any case. Anything else is `notOurs`.
2. **Authority:** userinfo (an `@` before the host) is `notOurs`
   (`https://whenboat.app@example.com/from/…`). The host is lowercased and
   must equal the link host or one of `origins`; `www.whenboat.app` is
   `notOurs`. A port is accepted only if it's the scheme's default (443,
   80) or part of a passed origin (`localhost:4321`).
3. **Path:** the raw path, up to `?` or `#`, split on `/`. No percent
   decoding and no dot-segment resolution.
4. **Board path or not:** the first segment after the leading empty one
   must be empty (`/`), `from` or `woodstock`. Anything else is `notOurs`
   (`/apps`, `/privacy`, `/woodstockx`, `/FROM/…`). Literal segments
   (`from`, `to`, `woodstock`, `to-oakland`, `to-alameda`) match exact
   lowercase only, as AASA, Android `pathPrefix` and Cloudflare's assets
   do.
5. **Bad segments:** on a board path, any segment containing `%`, `.` or
   `\` gives `open` (`/from/oak%6Cand/to/x`, `/from/x/to/../../apps`).
6. **Shapes:** `["", "from", F, "to", T]`, with at most one trailing empty
   segment, is a route. `["", "woodstock"]` and `["", "woodstock", D]`
   (with `D` in the alias table) are Woodstock links. Every other board
   path is `open` (`/from`, `/from/x`, `/from/a//to/b`,
   `/woodstock/elsewhere`).
7. **Query:** split the raw query on `&`, then on the first `=`. Keys match
   exact lowercase. The **first** occurrence of a key wins. A value
   containing `%` is treated as absent. On `/`, `from` and `to` (and `at`)
   make a legacy route. **A path route beats query parameters**: on
   `/from/a/to/b?from=c&to=d`, the query's `from` and `to` are ignored.
8. **Ids:** lowercase, check the slug pattern (else `open`), then follow
   `replacedBy`: at most 4 hops, and a cycle counts as unknown. **Then**
   require `from ≠ to` (else `open`). Unknown ids give `unknownTerminal`.
9. **`at`:** checked last, as [above](#at-one-sailing). With `from == to`,
   the link is `open` and `at` is moot.

| Result | When | What the surface does |
|---|---|---|
| `route {from, to, at?}` | A `/from/…/to/…` path or the legacy query, both ids known after step 8 | Opens that pair in browse mode. With `at`, it runs [the sailing rules](#resolving-a-shared-sailing). |
| `woodstock {direction?, at?}` | `/woodstock`, `/woodstock/to-oakland`, `/woodstock/to-alameda` | Woodstock opens that direction, or its saved one. WhenBoat and the board open the shuttle pair. |
| `unknownTerminal {from, to}` | Well-formed ids that the catalog doesn't know, a retired id with no `replacedBy`, a cycle or more than 4 hops | Apps sync the catalog once if online and parse again. If it's still unknown: the normal view plus the line [`That link's terminal isn't in this timetable`](#shared-boat-block-and-lines-engine). The board's 404 fallback does the same against the live catalog. |
| `open` | A board path naming no usable route ([steps 5–8](#parsing-one-engine-function)) | The surface's normal view. No message. |
| `notOurs` | Another scheme or host, userinfo, a non-default port, or a non-board path | Apps hand it to the browser. It can only arrive by mistake, since nothing claims those paths. |

`shareUrl(link, origin) → String` writes the canonical form: lowercase ids,
no trailing slash, `at` only when present, nothing else. Round trip:
`parseShareLink(shareUrl(x)) == x` for every `build` fixture.

**Two canonical forms for the shuttle, never rewritten.** WhenBoat writes the
shuttle pair as `/from/alameda-bohol-circle/to/jack-london-water-shuttle`.
Woodstock writes `/woodstock/to-oakland`. Parsing returns `route` for the
first and `woodstock` for the second, never one rewritten into the other,
so each link opens the app that wrote it.

Which pairs a surface accepts is the surface's own check, as today
(Android's `BrowseRoute.inProduct`). Woodstock accepts a `/from/…` link for
its own pair and treats any other pair as `open`. WhenBoat accepts every
pair, the shuttle's included.

### Resolving a shared sailing

`resolveSharedSailing(boards, at, now) → Resolution` is pure. Let `D` be
`at`'s date. `boards` is the pair's board over service dates **D−1 through
D** (`BoardBuilder.Input.windowStart = D−1`, `windowDays = 2`), each with its
`DatedStatus`.

1. **Instants.** Turn `at` into the instants that local wall time can mean
   in the region's zone: none (the spring-forward gap), one, or two (the
   repeated fall-back hour).
2. **Matches.** The sailings on those boards whose scheduled departure from
   `from` equals one of those instants. A GTFS `24:30` trip on D−1's service
   matches `D T0030` this way.
3. **Effective departure** of a sailing: a fresh earlier estimate, else the
   timetable time. A delay never extends it.
4. **Arrival** of a sailing: its `arrivalLabel` time
   ([commute-model.md, Arrival](commute-model.md#arrival)): the timetable
   arrival at `to`, since v1 ignores realtime for arrivals. Null when that
   function returns null.

Evaluate in order. The first match wins.

| # | Condition | Result | The rider sees |
|---|---|---|---|
| 0 | No instants | `invalid` | the route only, no line |
| 1 | Exactly one match, and it's `cancelled` or `skipped`, at any time | `cancelled` | `Shared boat: 5:30 PM ferry cancelled` (or `… skips this stop`), plus up to two catchable sailings departing after it, each as `alternativeLabel`. A boat that never sailed is never "left". |
| 2 | Exactly one match, `now ≥` its effective departure, arrival known and `now <` arrival | `underway` | `Shared boat: 5:30 PM ferry has left · arrives 5:55 PM` |
| 3 | Exactly one match, `now ≥` its effective departure, arrival known and `now ≥` arrival | `arrived` | `That shared boat was due at 5:55 PM` |
| 4 | Exactly one match, `now ≥` its effective departure, no arrival | `departed` | `That shared boat has already left` |
| 5 | Exactly one match | `found` | the [shared-boat block](#shared-boat-block-and-lines-engine), the row pinned and marked |
| 6 | Several matches (two sailings at that minute, or one in each fall-back hour), `now ≥` the **latest** effective departure among the non-cancelled ones | `departed` | `That shared boat has already left` |
| 7 | Several matches otherwise | `ambiguous` | the route only, no line |
| 8 | No match, `now ≥` the latest instant `at` can mean | `departed` | `That shared boat has already left` |
| 9 | No match, and D isn't verified (`notCovered` or `unknown`) | `notCovered` | D's [`dateLine`](leave-time.md#timetable-lines-and-alternatives): `No verified timetable for Mon Dec 14 yet`. Never "no sailing": expired data is never no service. |
| 10 | No match, D verified, D−1 not verified, and `at`'s local time is before the region's overnight cutoff | `notCovered` | D−1's `dateLine` (the boat would belong to D−1's service) |
| 11 | No match otherwise | `notInTimetable` | `No 5:30 PM ferry tomorrow in the current timetable` (D `noService`: its `dateLine`, `No boats on Mon`), plus the two catchable sailings nearest to `at` on D, each as `alternativeLabel` |

- **Overnight cutoff.** A region constant, proposed `04:00` for `sfbay`:
  later than any after-midnight departure in the feed. It keeps rule 10
  from firing for an ordinary afternoon link on the first day of coverage.
  The value is UNVERIFIED against the feed; the fixtures pin it.
- **Coverage is checked only without a match.** A board lists sailings only
  for dates it verifies, so a match already proves its service date is
  covered.
- `found` covers a boat the recipient can no longer catch but that hasn't
  left. Its row shows the usual `past leave time`.
- `found` doesn't open the reminder sheet or arm anything: setting an alert
  stays an explicit tap.
- A sailing that doesn't board at `from` is still `found`. Its row says `no
  boarding here`, as today.
- The recipient's own minutes decide every leave time: their commute
  window, their location estimate if they turned it on, or the browsing
  default (`10 min to the terminal + 5 min margin`, adjusted as in
  [owner decision 8](#owner-decisions)). The sharer's minutes are never in
  the link.

### The cases the owner's request raises

| Case | Result |
|---|---|
| Unknown terminal (a new terminal this surface hasn't synced, a typo, a retired id with no replacement) | `unknownTerminal`: one catalog sync, then the line. The board's 404 page sends `/from/x/to/y?at=…` to the legacy `/?from=x&to=y&at=…`, which the board resolves against its live catalog. |
| A retired terminal with a replacement | Followed (`replacedBy`, at most 4 hops), then `from ≠ to` is checked. Once the bundled catalog (`web/src/data/sfbay-terminals.json`, which has no `retired` list today) carries one, the web build also writes `_redirects` 301s for it, so the prerendered page and its card are served. `?at=` is carried through (checked locally only). |
| A sailing that has already left | `underway` with its arrival until it's due, then `arrived`. `departed` only when the arrival is unknown or the match is ambiguous. |
| A sailing that was cancelled | `cancelled`, before and after its time |
| A sailing on another day | `found` with a day label (`Shared boat: 5:30 PM ferry tomorrow · leave by 5:05 PM · arrives 5:55 PM`). If D is past this surface's cached range, `notCovered` (its `dateLine`). |
| An old link after a timetable change | Same date and time: `found`, even if the trip id changed. Retimed, even by a minute: `notInTimetable` plus the two nearest boats that day. Date now `noService`: `notInTimetable` with `No boats on …`. |

## What each surface does with a link

| Who taps it | What opens |
|---|---|
| iPhone or iPad with WhenBoat (or Woodstock for `/woodstock…`) | The installed app, through a universal link |
| iPhone without the app, iOS 14+ for Messages and iOS 15+ for the Safari card | The **App Clip card**, then the clip. Without the card (Private Browsing, Chrome on iOS, an in-app browser, clips disabled by Screen Time or MDM), the web board. |
| iPad without the app | The same as an iPhone. App Clips run on iPadOS ("Multiple scenes on iPad" is the only iPad feature Apple reserves for the full app). Layout: [owner decision 11](#owner-decisions). |
| Android phone with the app | The app, through a verified App Link |
| Android phone without the app, a desktop, anything else | The **web board**, prerendered for that route |
| A chat app building a preview | The page's [preview card](#the-preview-card) |

### The App Clip (iPhone and iPad, no install)

- **From Messages.** A whenboat.app page that carries the Smart App Banner
  meta tag (with `app-clip-bundle-id`) turns a shared link into an App Clip
  launch. Apple documents this directly: adding the tag adds Messages
  support. It needs a recipient on iOS 14+ who has the sender in Contacts,
  an extra tap to load the rich link over SMS, and an `og:image` on the
  page. Messages then shows an **App Clip link bubble** built from the
  default experience's metadata, not the page's card
  ([The preview card](#the-preview-card)).
- **From Safari.** Safari or `SFSafariViewController` shows the App Clip
  card over the page on iOS 15+ (`app-clip-display=card`), except in
  Private Browsing. Dismissing it leaves the board underneath, and Safari
  remembers the choice.
- **Not before release.** The card, the banner and Apple's default clip
  links work only after an app version that contains the clip is approved
  and released. App Review gets in through the App Clip URLs in App Review
  Information ([Store and review](#store-and-review)). Testing before
  release uses `_XCAppClipURL`, Local Experiences and TestFlight
  ([Testing](#testflight-and-testing)).
- **The invocation URL** reaches the clip as an
  `NSUserActivityTypeBrowsingWeb` activity's `webpageURL`. Apple's
  "Responding to invocations" says to use
  `onContinueUserActivity(_:perform:)` in a SwiftUI clip. The clip attaches
  both modifiers, as the app does ([below](#the-installed-app-universal-link-or-app-link)),
  and runs the URL through the same `AppModel.open`.
- **Not used:**
  - App Clip Codes, NFC or QR codes at terminals;
  - Maps place cards (a place association needs the business owner's
    approval through Apple Business Connect, that is, the operator's);
  - Apple's `appclip.apple.com` default link: what it shows on Android and
    desktop is UNVERIFIED, and a whenboat.app link works everywhere.

  The first two involve the operator's own places and could read as
  endorsement.

### The installed app (universal link or App Link)

- **Apple (recommended).** Add `applinks:$(WB_LINK_HOST)` and
  `appclips:$(WB_LINK_HOST)` (Apple says the full app needs the `appclips`
  entry too) to the iOS entitlements of WhenBoat and Woodstock. This
  reverses "the Apple apps claim no universal links":
  [owner decision 2](#owner-decisions).
- **One entry point, two modifiers.** The installed iOS 27.2 SDK's SwiftUI
  documentation, on `onContinueUserActivity(_:perform:)`: "SwiftUI passes a
  Universal Link to your app directly as a URL. To receive a Universal
  Link, use the `onOpenURL(perform:)` modifier instead." Apple's App Clip
  page ("Responding to invocations") tells a SwiftUI clip to use
  `onContinueUserActivity(_:perform:)`. So:
  - `AppModel.open(_ url: URL)` is the only entry point. `whenboat://`
    goes to today's code; `https` and `http` go to `parseShareLink`, then
    `browse(from:to:)` (WhenBoat) or the direction (Woodstock), then
    `resolveSharedSailing`. Today's `guard url.scheme == "whenboat"` would
    silently drop every https link, so it must go.
  - WhenBoat, Woodstock and both clips attach `.onOpenURL { model.open($0) }`
    **and** `.onContinueUserActivity(NSUserActivityTypeBrowsingWeb) {
    $0.webpageURL.map(model.open) }`. Woodstock gains both; it has neither
    today.
  - The same URL arriving through both within a second is handled once.
  - A Debug-only launch argument, `-WBOpenURL <url>` (next to today's
    `-WBOpen`), calls the same entry point at launch. UI tests and the
    acceptance recipes use it to exercise https links before any AASA is
    deployed.
- **What the app does with a link.** A route opened from a link is browse
  mode and never becomes the launch view, the same rule as the web's
  `viaLink`. `Back to my commute` stays, and the app returns to the commute
  at the next launch or after the existing override timeout. Any open sheet
  is dismissed when a link arrives.
- `whenboat://` stays for widgets, notifications and intents.
- **The Mac** doesn't claim links in v1: no associated domains in
  `WhenBoat-macOS.entitlements`, so links open the board in the browser.
- **Same-domain taps.** A tap from one whenboat.app page to another stays
  in Safari (TN3155), so the board's own navigation never bounces into the
  app. A tap from **whenboat.com** is cross-domain, so the marketing
  clock's `Full timetable` link would open an installed app. The AASA
  excludes it ([Hosting](#hosting-aasa-assetlinks-and-headers),
  [owner decision 12](#owner-decisions)).
- **After install, the app takes over.** Once the full app is installed, it
  replaces the clip and receives every invocation, so the app and the clip
  must handle the same URLs: the bare `https://whenboat.app`, `/from/…`,
  `/woodstock…` and the legacy query. Apple requires this; see
  [Data handoff](#data-handoff-and-retention).
- **Android.** See [Android](#android).

### The web board (everyone else)

- **Prerendered pages (recommended).** Build
  `src/pages/from/[from]/to/[to].astro` over every ordered pair in
  `src/data/sfbay-terminals.json`: 13 × 12 = 156 pages of about 27 KB, plus
  `/woodstock`, `/woodstock/to-oakland` and `/woodstock/to-alameda`. Each
  renders the same board, with `index.astro` refactored into a component.
- **No empty flash.** Each page renders its route into the static HTML
  (the selected options, the route names), instead of `Choose a terminal`.
  `Getting the timetable…` stays only for the answer itself.
- **Reading the route.** The client passes `location.href` to
  `parseShareLink`, which handles the path and the legacy query.
- **Today's `viaLink` rules stay.** Browse mode, nothing saved, and
  `history.replaceState` to the canonical path when the rider flips or
  changes terminals.
- **With `at`,** the board runs `resolveSharedSailing`, shows the
  [shared-boat block](#shared-boat-block-and-lines-engine) above the answer,
  and pins the shared row. On the desktop layout it scrolls the timetable
  column to that row and highlights it.
- **The share button** says what it will do: `Share this route` where
  `navigator.share` exists on a touch device (`pointer: coarse`), otherwise
  `Copy link to this route` and `Link copied.`. Desktop uses the clipboard.
- **Offline** works as today, and only while the page stays open: the
  localStorage cache, then the bundled snapshot. There's no service worker,
  so reopening a link offline fails. Desktop keeps the two-column board.
- **Woodstock has no web board in v1**
  ([woodstock.md, Not in v1](../design/woodstock.md#not-in-v1)). So
  `/woodstock…` pages are WhenBoat's board for the shuttle pair. They carry
  Woodstock's banner tag and card ([owner decision 4](#owner-decisions)),
  Woodstock's `og:image`, `Woodstock by WhenBoat` as `og:title` and
  `og:site_name`, and a static subtitle in the dock labels (`Alameda Landing
  → Jack London Square`).
- **Rejected options:**
  - A `_redirects` 200 rewrite to one shell page. Redirects win over
    existing assets (checked locally), which leaves one generic card.
  - A Worker with `run_worker_first` and HTMLRewriter, which could put the
    sailing time in the card. Those requests are billed, and on the free
    plan they fail with 429 over the limit. That's a bad failure for a link
    that spreads. Keep it as a later option.

### The preview card

**iMessage mostly won't show it.** Messages builds the App Clip link bubble
from the default App Clip experience's metadata: "used in a Smart App
Banner in Safari, and in the app clip link bubble in Messages" (WWDC20
session 10146). The default experience has only a header image, a subtitle
and an action, with no title field (App Store Connect Help, "Offer a default
App Clip experience"). So every WhenBoat link sent to an iPhone without the
app looks the same. That's why the card subtitle must fit route and sailing
links alike ([Card copy](#app-clip-card-copy-draft-owner-copy)), and why the
share text carries the route and the time in iMessage. The per-route card
below is for WhatsApp, Slack, Google Messages, SMS to Android and desktop
chat apps, which is still a good reason for path links.

Set on each prerendered page at build time:

| Tag | Value |
|---|---|
| `og:title` | The engine's `shareTitle`, computed at build time with the TypeScript engine: `Oakland → San Francisco`. Woodstock pages: `Woodstock by WhenBoat`. |
| `og:site_name` | `WhenBoat`; Woodstock pages `Woodstock by WhenBoat` |
| `og:description` | Owner copy, one line, no operator name (so no disclaimer is needed in the card). Draft: `When to leave for the next boat. Free, no account, nothing to install.` Woodstock: `When to leave for the next water shuttle. Free, no account.` The attribution and the not-affiliated line stay on the page itself. |
| `og:url`, `<link rel="canonical">` | The canonical path |
| `og:image` | One image per product, with **no text**, 1200×630. WhenBoat: the boat on its wave. Woodstock: Harbor night with the yellow boat and no bird. Generated in `web/brand` by `make assets` (invariant 7), served at `/og/whenboat.png` and `/og/woodstock.png` with `Cross-Origin-Resource-Policy: cross-origin` (the site-wide header is `same-origin`). |
| `twitter:card` | `summary_large_image` (Slack reads Open Graph and X tags) |

- **Sizes.** Apple asks for at least 900 px wide images with no text,
  the main page at most 1 MB, and all resources at most 10 MB (TN3156).
  Meta recommends 1200×630 at most 8 MB. WhatsApp's own requirements are
  UNVERIFIED.
- **The card is static, so it never shows a sailing time.** The time goes
  in the [share text](#share-strings-engine).
- **Crawlers.** Preview crawlers, Apple's CDN and Google's verifier must get
  200 with no redirect. Slackbot, facebookexternalhit, WhatsApp and
  Twitterbot user agents all got 200 on 2026-12-06. Bot protection is in
  [Hosting](#hosting-aasa-assetlinks-and-headers).

## Sharing

### Where the share action lives

The placements below are proposals and go through the `whenboat-design`
skill. The rule: no new visible chrome for the sailing share, and one share
glyph in the same place on every app for the route share.

| Surface | Route share | Sailing share |
|---|---|---|
| WhenBoat on iPhone, iPad, Mac window | The standard share glyph in the masthead, next to the gear | (a) A long-press menu on every row: `Share this boat` and `Remind me to leave` (`.contextMenu` with a `ShareLink`). (b) The share glyph as a top-trailing toolbar item in the reminder sheet. |
| Woodstock (iPhone, iPad, Android) | The same masthead glyph, never next to the direction switch. It shares the direction link (`/woodstock/to-oakland`), Woodstock's main share, since riders catch whichever boat comes. | The same as WhenBoat |
| App Clips | The same as their app | The same as their app |
| WhenBoat on Android | The share icon in the top bar, next to settings (as already proposed) | A long-press menu on every row, and the sheet's toolbar glyph |
| Web board | The footer text button, labelled by what it does ([Web board](#the-web-board-everyone-else)) | A row menu, and `Share this boat` in the board's reminder dialog |

- **From the office glance, sharing a boat is:** long-press the row →
  `Share this boat` → pick a contact → Send.
- **Never on** widgets, the Lock Screen, Live Activities, the watch, the Mac
  menu bar, notifications or Android tiles.
- **Accessibility.** The row's long-press menu is also an accessibility
  action (VoiceOver and TalkBack custom actions), since a long press is
  hard to discover.
- **Fixed UI labels, not engine strings:** `Share`, `Share this boat`,
  `Share this route`, `Copy link to this route`, `Link copied.`.

### Which boats can be shared

- A sailing that's `scheduled`, from now until its **scheduled arrival**.
  So "made it, I'm on the 5:30" can be sent from the boat after it leaves:
  from the timetable view's rows for today, and from the sheet of an armed
  alert. Once a boat leaves, the main screen's rows no longer show it.
- Never a `cancelled` or `skipped` boat.
- Recipients see the [underway line](#shared-boat-block-and-lines-engine)
  for such a link.

### Per platform

- **Apple.** `ShareLink(item: url, subject: Text(title), message:
  Text(text))`, available from iOS 16 / macOS 13. **Open question:**
  whether to add `preview: SharePreview(title, image:)`. Apple's WWDC19
  session 262 says link metadata an app gives the share sheet is "passed
  directly" to Messages "with no unnecessary loading". If `SharePreview`
  supplies that metadata, Messages may never fetch the page, never see the
  `app-clip-bundle-id` tag, and open Safari instead of the clip.
  UNVERIFIED. After release, test on a device by sharing to a contact on
  iOS 18+, once with `SharePreview` and once with a plain URL item. Ship
  the plain URL item if the clip bubble doesn't appear with
  `SharePreview`.
- **Android.** `ACTION_SEND` with `text/plain`. `EXTRA_TEXT` holds the text,
  a newline and the URL, since many targets read only `EXTRA_TEXT`.
  `EXTRA_TITLE` holds the title, which is the preview title on Android 10+
  (= minSdk 29). Then `Intent.createChooser(send, null)`.
  - No `IntentSender` result callback: WhenBoat doesn't learn where a link
    went.
  - No `ClipData` thumbnail, which would need a FileProvider.
- **Web.**
  - `navigator.share({title, text, url})` needs a user gesture and HTTPS.
    The board's Permissions-Policy doesn't block it.
  - Ignore `AbortError`. Anything else falls back to the clipboard.
  - Support: Safari 12.1+ (macOS) and 12.2+ (iOS), Chrome desktop 128+,
    Edge 95+ and Samsung Internet; Firefox desktop has none (caniuse).
  - The e2e tests that assert `Link copied.` need a stub. Whether headless
    Chromium has `navigator.share` is UNVERIFIED.

### Share strings (engine)

These are new engine functions, pinned by `links/cases.json` before any UI.
The wording is a draft for [owner decision 6](#owner-decisions).

**Names.** Each function takes the surface's **label table**, the same one
the screen uses. WhenBoat passes none, so names are the catalog's short
names, as in the live countdown (`San Francisco → Alameda Seaplane`).
Woodstock passes its dock labels, so the friend reads in Messages the names
they'll see on screen (`Alameda Landing → Jack London Square`). That reverses
woodstock.md's "never in engine strings" for these new functions only, so
it's an owner decision.

**Draft (recommended): plain prose, arrival early, the date absolute and in
parentheses.**

| Function | Example (h12) | h24 |
|---|---|---|
| `shareTitle(from, to, labels)` | `Oakland → San Francisco` | the same |
| `shareText(route)` | = the title | the same |
| `shareText(sailing)` | `5:30 PM ferry, San Francisco → Oakland, scheduled to arrive 5:55 PM (Mon Dec 7)` | `17:30 ferry, San Francisco → Oakland, scheduled to arrive 17:55 (Mon Dec 7)` |
| arrival on a later date | `11:50 PM ferry, San Francisco → Oakland, scheduled to arrive 12:10 AM Sun Dec 13 (Sat Dec 12)` | `23:50 ferry, …, scheduled to arrive 00:10 Sun Dec 13 (Sat Dec 12)` |
| no scheduled arrival | `5:30 PM ferry, San Francisco → Oakland (Mon Dec 7)` | `17:30 ferry, … (Mon Dec 7)` |
| Woodstock, with dock labels | `3:30 PM ferry, Alameda Landing → Jack London Square, scheduled to arrive 3:37 PM (Tue Dec 8)` | `15:30 ferry, …` |

- **The arrival wording says it's the timetable.** The text is read later,
  often by the person doing the pickup, and WhenBoat can't update a sent
  message. Options for decision 6: `scheduled to arrive 5:55 PM`
  (recommended), `due 5:55 PM`, or `timetable arrival 5:55 PM`. The chosen
  form is pinned for h12 and h24.
- **The day is always absolute** (`Mon Dec 7`, the timetable's date form),
  never `today` or `tomorrow`, because the text is read later.
- **Times are scheduled.** The departure and arrival are timetable times,
  never an estimate.
- **Never in share text:** `Leave in…`, `Leave by…`, any minutes or margin,
  place labels, commute names, location, `I'm on…`. The sharer's leave time
  is personal, and it goes stale. The sharer adds their own words in the
  composer.
- **The URL is separate.** Each platform passes it as its own field (the
  `ShareLink` item, `navigator.share` `url`, the line after `EXTRA_TEXT`'s
  text). The engine strings never contain it.
- **`ferry`.** The noun stays in Woodstock's share text until the owner
  decides ([woodstock.md](../design/woodstock.md#pending-owner-decisions)).

### Shared-boat block and lines (engine)

With a `found` result, a **shared-boat block** sits directly under the route
and above the answer panel. It leads, because a sailing link is about that
boat, not about the next boat the reader could catch. It shows the
departure, the reader's own leave-by for that boat, and the arrival at `to`
(its `arrivalLabel` time). Tapping it opens that sailing's sheet. The
answer panel keeps its normal wording below it; whether it should instead
answer for the shared boat while it can be caught is
[owner decision 10](#owner-decisions).

The block's text is one engine line. The block may lay it out by its
` · ` parts, as rows do. Times carry the day period in 12-hour time, as
`alternativeLabel` does. Day labels use the departure date relative to
`now`: `today` is omitted, then `tomorrow`, `on Mon`, `on Mon Dec 14`.

| Result | Line (h12) |
|---|---|
| `found`, catchable | `Shared boat: 5:30 PM ferry · leave by 5:05 PM · arrives 5:55 PM` |
| `found`, past leave time | `Shared boat: 5:30 PM ferry · past leave time · arrives 5:55 PM` |
| `found`, another day | `Shared boat: 5:30 PM ferry tomorrow · leave by 5:05 PM · arrives 5:55 PM`, `… ferry on Mon · …`, `… ferry on Mon Dec 14 · …` |
| `found`, arrives on a later date | `Shared boat: 11:50 PM ferry · leave by 11:25 PM · arrives 12:10 AM tomorrow` |
| `found`, no arrival | `Shared boat: 5:30 PM ferry · leave by 5:05 PM` |
| `underway` | `Shared boat: 5:30 PM ferry has left · arrives 5:55 PM` |
| `arrived` | `That shared boat was due at 5:55 PM` |
| `departed` | `That shared boat has already left` |
| `cancelled` | `Shared boat: 5:30 PM ferry cancelled`, `Shared boat: 5:30 PM ferry skips this stop`, then `Use the 6:00 PM ferry` lines |
| `notInTimetable` | `No 5:30 PM ferry tomorrow in the current timetable`, or the date's `dateLine` when it's `noService`, then `Use the …` lines |
| `notCovered` | the date's `dateLine`: `No verified timetable for Mon Dec 14 yet` |
| `ambiguous`, `invalid`, no `at` | no line |
| `unknownTerminal` (from parsing) | `That link's terminal isn't in this timetable` |

- **Never live tracking.** `has left` and `was due` describe the
  timetable. No line mentions a position, `on board` or `arrived` as a
  fact.
- **Woodstock** passes its tone and labels. Drafts in its relaxed tone,
  which names the next boat: `That shared boat has left · next 4:00 PM`,
  `The 3:30 PM boat is cancelled · next 4:00 PM`. Its arrival follows
  [commute-model.md owner question 11](commute-model.md#arrival) (Woodstock
  rows leave the 7-minute ride's arrival out by layout).
- **The shared row is always visible.** With `found`, the shared sailing is
  pinned after the next rows (`rowsLimit: 3`) with its day label, even when
  it's later today, tomorrow or further out. Its marker has a VoiceOver and
  TalkBack label, `Shared boat`. On Woodstock's no-service day (no rows by
  design), the block alone carries it.
- **Spoken forms** follow the existing rule: ` · ` becomes `, `. The
  fixtures pin them.
- **Nothing else changes.** The answer, the other rows, `nextTextChange`,
  reminders and notifications are exactly what they'd be without the link.

## The App Clip

### What it shows

The clip is WhenBoat's main screen in browsing mode for the linked route,
built from the same code. It serves the office glance and Woodstock's "do I
wrap up quickly?" ([product.md §3](../product.md#3-the-core-moments)). Top
to bottom:

- **The route** from the link, with the same route block and pickers, so
  the rider can flip or change terminals.
- **The shared boat,** when the link has `at`: the
  [block](#shared-boat-block-and-lines-engine).
- **The answer:** the engine's headline, detail, next line, notes and zone
  note, unchanged. **Directly under the headline, the engine's assumption
  line** (`10 min to the terminal + 5 min margin`; Woodstock `8 min to the
  dock + 2 min margin`), so a first-time reader sees where `12 min` comes
  from. With [owner decision 8](#owner-decisions)'s recommended inline ±,
  that line is the control.
- **The next boats,** each with its leave time and its arrival
  ([commute-model.md, Arrival](commute-model.md#arrival)), in the same rows
  as the full app, with the shared row pinned.
- **Owner advisories:** the banner and list, unchanged
  ([advisories.md](advisories.md)).
- **Remind me** (recommended): the reminder sheet, using ephemeral
  notifications ([below](#remind-me-ephemeral-notifications)).
- **Share,** the same actions as the app ([Sharing](#sharing)).
- **The timetable view** for other days (recommended, because it's how you
  check tomorrow), the footnote and demo markers.
- **A quiet footer block.** It isn't a settings screen. In order: the
  timetable's attribution (the data's own wording), the app's independence
  line, then `Privacy policy`, `Terms` and `Licenses & data sources` links.
  The independence line reuses each app's approved About wording: WhenBoat
  `WhenBoat is independent and not affiliated with or endorsed by any ferry
  operator.`, Woodstock `Not affiliated with San Francisco Bay Ferry.`. All
  are fixed UI labels and owner copy. The clip shows the operator's name in
  its footnote, and a recipient who never saw the store listing must not
  read it as an official operator clip. Guideline 5.1.1(i) asks for a
  privacy-policy link "within the app in an easily accessible manner";
  whether App Review applies that to clips is UNVERIFIED, and the link
  costs almost nothing. A UI test launched through `_XCAppClipURL` pins
  the block.
- **A quiet `Get WhenBoat`** row at the foot (Woodstock: `Get Woodstock`)
  ([Upgrade](#upgrade-to-the-full-app)).

**Names.** Each clip's `CFBundleDisplayName` is its parent's: `WhenBoat`,
`Woodstock`. The card title (probably the display name; UNVERIFIED), the
card subtitle and the banner never name a route or the operator.

### First frame and weak signal

The HIG says to "never make people wait on launch". The clip is the latest
approved build, so its bundled timetable is as old as the last release.

- If the bundled or cached data covers today, render from it at once and
  refresh behind it.
- Otherwise show the neutral `Getting the timetable…` state for up to a
  time budget (2 s, as the web board uses), then the `dateLine` or the
  empty state with `Try again`.
- A CI check fails a release whose bundled snapshot covers fewer than
  21 days from the build date (proposed number, UNVERIFIED as enough).
- Test `_XCAppClipURL` launches with the Network Link Conditioner on a
  weak profile.

### Motion and delight

- The clip keeps the app's motion unchanged. Nothing motion-related goes
  behind a clip condition.
- The shared-boat block gets one small, calm signature: the mark sails in
  once on the first frame, under Reduce Motion a fade. It never implies a
  live position ([whenboat-design](../../.agents/skills/whenboat-design/SKILL.md)).
- The HIG rules out splash screens, so any delight lives in the screen
  itself.
- Whether the horn works as an ephemeral-notification sound is UNVERIFIED.
  Test it in a Local Experience early ([Remind me](#remind-me-ephemeral-notifications)).

### On iPad

The clip runs on iPadOS without multiple scenes. **(Recommended)** It uses
`WideClockScreen` (the full timetable beside the answer) at regular width,
as the app does, and is tested in the clip target on an iPad simulator.
[Owner decision 11](#owner-decisions).

### What it deliberately leaves out

| Left out | Why |
|---|---|
| Settings, commutes, commute windows, the default commute | The HIG says no settings in a clip, and a linear UI. Commutes are the full app's job. The footer block isn't settings. |
| Location ("From where you are") | See [Location](#location). |
| Live Activity and Dynamic Island, so the "on the way" moment | It needs a separate Live-Activity-only widget extension inside the clip, and the trip design is itself a draft ([live-activity.md](live-activity.md)). It's a later option for WhenBoat only (Woodstock has no Live Activity). |
| Home Screen and Lock Screen widgets, the watch, App Intents and Siri, Control Center controls, the Mac | Clips can't have them (Apple). |
| Background refresh and background reconcile | Clips get no background modes, no background URLSession, and no Background Tasks at runtime. |
| `whenboat://` | Clips can't have custom URL schemes. |
| iPad multiple windows, `requestReview`, In-App Purchase | Full app only. |
| Telemetry, ads, tracking | Invariant 5, and App Review 2.5.16(a) and 2.5.18 (no advertising in a clip). A clip's `identifierForVendor` is empty anyway. |

App Review guideline 2.5.16(a) requires every clip feature to exist in the
main app, and nothing here is clip-only. The clip is a strict subset. (The
footer block's content is in the app's Settings › About.)

### Location

Apple allows a clip When In Use location only. The grant lasts one day,
"and only while you are using the App Clip" (Apple Support 102093). There's
no continuous or Always access, and Core Motion has no function in a clip.
`NSAppClipRequestLocationConfirmation` works only for NFC and visual-code
invocations, so it stays `false`.

**(Recommended) No location in the v1 WhenBoat clip.**

- In the app, the only thing that can raise the location prompt is the
  Settings toggle ([travel-time.md](travel-time.md#opt-in-and-permissions)),
  and the clip has no Settings.
- A prompt on a clip's first screen would be exactly the launch nag the
  spec rules out.
- Every core moment must work with location off ([product.md
  §4](../product.md#4-principles)).

**Woodstock's clip is a separate question** ([owner decision 7](#owner-decisions)).
woodstock.md says "From here" fits best for "do I wrap up quickly?". A When
In Use request made only when the rider taps a `From where I am` control
isn't a launch nag. Recommended: v1 without it, and keep the decision open.

If either clip gets location later, the same rules apply:

- off by default, behind an explicit inline control with the same wording;
- When In Use only, held in memory;
- never written to the App Group, never sent anywhere;
- `NSLocationWhenInUseUsageDescription` in the clip's Info.plist;
- the travel table bundled (about 180 KB, ODbL, so its attribution must be
  reachable from the clip: the footer's `Licenses & data sources` covers
  it).

### Remind me (ephemeral notifications)

- Set `NSAppClip.NSAppClipRequestEphemeralUserNotification = true`. The
  clip can then schedule notifications for up to 8 hours after each launch.
  The App Clip card shows a notice that's on by default. The rider can turn
  it off on the card, or later in Settings › Notifications › App Clips
  (Apple Support 102093).
- **No permission prompt, ever.** Never call `requestAuthorization` in the
  clip: a denial overrides the ephemeral grant. Today
  `ReminderScheduler.requestPermission()` (`Shared/App/ReminderScheduler.swift`)
  calls `center.requestAuthorization` for every status other than
  `ephemeral`, `authorized`, `provisional` and `denied`, and `arm` calls it.
  So the clip build must compile a version that only reads the status
  ([Capability conditions](#capability-conditions-and-call-sites)). If
  ephemeral permission is off, the sheet shows the real state.
- Offer the alert only when its `fireAt` is within 8 hours of the clip's
  last launch. Further ahead, the sheet says `Alerts more than 8 hours
  ahead need the WhenBoat app` (Woodstock: `the Woodstock app`). What iOS
  does with a request past the window is UNVERIFIED, so don't arm one.
- The reminder rules don't change ([leave-time.md](leave-time.md#catch-this-boat-one-off-reminders)):
  the same key, `fireAt`, title and body, and the confirmation only after
  the OS accepted.
- **The limit, said to the rider.** The clip has no background reconcile,
  so a delay or cancellation reaches an armed alert only when the rider
  opens the clip again. Reconcile runs on every foreground, as in the app.
  The clip says so in fixed UI labels (owner copy, drafts):
  - the sheet's footer, replacing the app's ("asks for notification
    permission… work offline and with the app closed"): `Alerts from this
    App Clip work for up to 8 hours and don't update for delays or
    cancellations until you open it again.`
  - a caption under the sheet's confirmation: `Changes reach this alert
    only when you open it again. Get WhenBoat for automatic updates.`
    (Woodstock: `Get Woodstock …`)
  - `Show on Lock Screen` is hidden (no Live Activity).

  The clip UI test pins all three.
- **Sound and interruption level.** `ReminderScheduler.request` sets
  `.timeSensitive` and the horn unconditionally. Whether a clip may use the
  Time Sensitive entitlement or a custom sound is UNVERIFIED, so the clip
  build plans for the default sound and the `active` level until a Local
  Experience proves otherwise.

### Upgrade to the full app

- Prompts stack up already: the card offers the App Store page, and iOS
  shows its own app banner on the clip's first launch (HIG). So the clip
  adds only a quiet `Get WhenBoat` row at the foot. It presents the App
  Store overlay: `.appStoreOverlay(isPresented:configuration:)` with
  `SKOverlay.AppClipConfiguration` (StoreKit, iOS 14+).
- **(Recommended)** Never automatic in v1. If the owner wants the overlay
  after an alert is set ([owner decision 7](#owner-decisions), "a natural
  pause" in the HIG's words), it shows at most once per clip install, at
  the next foreground after the confirmation, never over the sheet or the
  confirmation.
- Shown only in the clip (`APPCLIP`).

### Data handoff and retention

The clip uses its parent's App Group: `group.com.whenboat.shared` for
WhenBoat and `group.com.whenboat.woodstock` for Woodstock. The existing
stores then carry over to the full app with no migration code, **provided
the clip's Info.plist has `WBAppGroup`** ([Info.plist](#infoplist-entitlements-and-build-settings)):

| Store | What the clip leaves for the full app |
|---|---|
| `whenboat.settings` | The last route, in browse mode (Woodstock: `browseRoute`), and the browse time to the terminal if decision 8 adds the inline ±. No commutes, no dock times, no first-run flags. The clip must not mark onboarding as done. |
| `whenboat.reminders` | Alerts the rider set. The full app reconciles them at first launch and resubmits an identical OS request if one is missing, which the reminder rules already allow. Whether requests the clip scheduled survive the install is UNVERIFIED. |
| `whenboat.advisories.dismissed` | Dismissals |
| Timetable cache | Saves the first download |

- **Nothing location-derived ever goes in the group.** That's an existing
  rule, and the v1 clip has no location anyway.
- **When the clip launches without a URL** (from a notification or the App
  Switcher), it restores the last route from the group. The bare
  `https://whenboat.app` does the same, or shows the route pickers if
  there's none.
- **Retention (Apple Support 102093).** "Data associated with an App Clip
  is deleted from your device after 10 days" of non-use, and "App clips are
  automatically removed from your device after 30 days of non-use."
  Installing the full app moves the data: "your data will be transferred to
  the app". Whether the App Group container follows the 10-day rule is
  UNVERIFIED.
- **Removing it.** Apple's page names Settings › Screen Time › Content &
  Privacy Restrictions › Content Restrictions › App Clips › Don't Allow,
  which deletes every clip. Removing one clip from Settings › App Clips is
  UNVERIFIED. The clip has no Reset of its own.
- **Permissions.** Whether location or notification permission carries over
  to the full app is UNVERIFIED. The app asks the normal way.

### Size

| | |
|---|---|
| Limits | App Store Connect Help ("Maximum build file sizes") and the developer doc ("Choosing the right functionality") give, for the uncompressed thinned variant by minimum target: **10 MB** before iOS 16, **15 MB** for iOS 16 and later, and **100 MB** for iOS 17 and later when the clip supports only digital invocations, people use it where "a reliable internet connection is likely, for example, at home", and it drops iOS 16. The developer doc also lists 25 MB for iOS 27.3 and later. |
| Budget (recommended) | Keep 15 MB as a deliberate, conservative budget. A ferry terminal isn't "at home", and the clip should start fast on weak signal. The CI check fails at 10 MB. |
| Upper bound, Woodstock | The scratch `WoodstockClip` was the full Woodstock app built as a clip, **with no gating**: it links CoreLocation, references `CLLocationManager`, has a location purpose string (`probe`) and bundles the ODbL travel table. Its binary is 5,363,144 bytes (Woodstock's is 5,349,744); both strip to 2,262,656 bytes. With the timetable (0.31 MB), travel table and sidecar (0.18 MB), horn (29 KB) and asset catalog (79 KB): **about 2.85 MB, an upper bound equal to the full app.** |
| Upper bound, WhenBoat | No WhenBoat source was ever compiled as a clip. The Release arm64 `WhenBoat.app` gives the bound: a 6.1 MB binary, 3.0 MB stripped (3,005,368 bytes), plus about 0.6 MB of resources: **about 3.6 MB.** |
| CI check | In the Apple workflow: `xcodebuild -project apple/WhenBoat.xcodeproj -scheme WhenBoat -configuration Release -destination generic/platform=iOS CODE_SIGNING_ALLOWED=NO build`, the same for `Woodstock`. Then copy `AppClips/*.app`, run `strip -x` on the copy's binary, and sum the bundle against 10 MB. The same step fails if `otool -L` lists CoreLocation, `nm -u` lists `_OBJC_CLASS_$_CLLocationManager`, or the bundle holds `sfbay-travel.*`. CI builds only Debug simulator products today, which can't be measured meaningfully. About 3–5 more minutes on a job that takes 8–10. |
| UNVERIFIED | The App Store's own figure, which needs an App Thinning report from a signed archive and export (owner), and whether a Live Activity extension inside the clip would count toward the limit |

### Targets, build settings and code sharing

**No copy of the app.**

#### Targets

- **Two targets.** `WhenBoatClip` and `WoodstockClip` in
  `apple/project.yml`, `type: application.on-demand-install-capable`,
  `platform: iOS`, `TARGETED_DEVICE_FAMILY: "1,2"`, each with WhenBoatKit
  and WhenBoatUI.
- **Sources, file by file (recommended).** List the clip's sources the way
  the `Woodstock` target already does. **Don't** use `- path: WhenBoat`:
  with XcodeGen 2.49.0 that puts the parent's `WhenBoat/Resources/Info.plist`,
  both `PrivacyInfo.xcprivacy` files and `sfbay-travel.*` into the clip's
  Copy Bundle Resources (reproduced in scratch). A build with
  Xcode 27.2 then fails with `Multiple commands produce
  '…/WhenBoatClip.app/Info.plist'` and `…/PrivacyInfo.xcprivacy`. The
  WhenBoat scheme builds the embedded clip as a dependency, so that would
  break CI's "Build iOS" and "Build UI tests", `make build-apple` and
  `verify.sh`. If a folder source is used instead, it needs `excludes:
  ["Resources/Info.plist", "Resources/PrivacyInfo.xcprivacy",
  "Resources/*.entitlements", "Resources/Travel/**", "Mac/**",
  "Intents/**", …]`, and each clip has exactly one privacy manifest.
- **The clip's own files** are its Info.plist, entitlements and
  `PrivacyInfo.xcprivacy`, and at most a thin entry point (`WhenBoatClipApp`
  with the clip's root view and the two link modifiers).
- **Embedding.** Each parent embeds its clip with `- target: WhenBoatClip`
  and `destinationFilters: [iOS]`, as it does the watch app. XcodeGen writes
  an "Embed App Clips" phase with `platformFilters = (ios)`, and the macOS
  build is unaffected (checked in a scratch build).
- **What the scratch builds proved.** The scratch `WhenBoatClip` was a
  one-file stub (`WhenBoatClipApp.swift` linking only WhenBoatKit): it
  proved embedding, not the clip. `WoodstockClip` compiled Woodstock's
  sources with no gating ([Size](#size)).
- **Bundle ids (proposed).** `$(WB_BUNDLE_PREFIX).app.Clip` and
  `$(WB_BUNDLE_PREFIX).woodstock.Clip`. Apple requires a clip's app
  identifier to start with its parent's ("Creating an App Clip with
  Xcode").
- **Schemes.** `WhenBoatClip` and `WoodstockClip` schemes with
  `run.environmentVariables: {_XCAppClipURL: https://whenboat.app/from/oakland/to/sf-ferry-building}`
  (Woodstock: `/woodstock/to-oakland`) launch the clip straight into a URL
  in Xcode, without the card. Regenerate right before staging, per
  [apple/AGENTS.md](../../apple/AGENTS.md).

#### Capability conditions and call sites

Today the shared files gate by product (`#if os(iOS) && !WOODSTOCK`). A clip
would add a third product to every check. Instead, each target sets
capability conditions in `SWIFT_ACTIVE_COMPILATION_CONDITIONS` in
`project.yml` (iOS SDK only where the Mac differs):

| Condition | WhenBoat iOS | Woodstock | Both clips |
|---|---|---|---|
| `WB_LIVE_ACTIVITY` | yes | no | no |
| `WB_WATCH` | yes | no | no |
| `WB_BG_REFRESH` | yes | yes | no |
| `WB_LOCATION` | yes | yes | no |
| `WB_ASK_NOTIFICATIONS` | yes | yes | no |
| `APPCLIP` | no | no | yes, only for clip-only UI: the `Get` row, the clip's sheet footer and confirmation caption, the 8-hour message |

`WOODSTOCK` stays for Woodstock's own UI. Every call site:

| File | What's gated | Condition |
|---|---|---|
| `WhenBoat/App/WhenBoatApp.swift` | `WatchBridge.shared.activate` in `init`; the `.backgroundTask(.appRefresh(…))` modifier; the `SettingsView` and `CommuteSetupView` sheets | `WB_WATCH`, `WB_BG_REFRESH`; settings by the clip's own root view |
| `Woodstock/App/WoodstockApp.swift` | `.backgroundTask(.appRefresh(…))`; `WoodstockSettingsView` | `WB_BG_REFRESH`; the clip's root view |
| `WhenBoat/App/AppModel.swift` | `WatchBridge.shared.push` (settings `didSet`); every `LiveActivities` use and `LiveActivityMoment` (about a dozen sites, `#if os(iOS) && !WOODSTOCK` today); `setRoutineHeadsUp`'s `requestPermission()`; `import BackgroundTasks` | `WB_WATCH`, `WB_LIVE_ACTIVITY`, `WB_ASK_NOTIFICATIONS`, `WB_BG_REFRESH` |
| `WhenBoat/App/AppModel+Notices.swift` | `turnOnNotifications`'s `requestPermission()` | `WB_ASK_NOTIFICATIONS` |
| `WhenBoat/App/AppModel+Background.swift` | `BGTaskScheduler.shared.submit`, `LiveActivities.nextDeparture` | `WB_BG_REFRESH`, `WB_LIVE_ACTIVITY` |
| `WhenBoat/App/AppModel+Location.swift` | `CoreLocationProvider(clock:)` | `WB_LOCATION` (the clip gets the no-location provider) |
| `Shared/App/ReminderScheduler.swift` | `requestPermission()`'s `center.requestAuthorization`; `.timeSensitive` and the horn sound in `request(_:trigger:)` | `WB_ASK_NOTIFICATIONS`; clip default until proven |
| `WhenBoat/Views/ReminderSheet.swift` | `Show on Lock Screen`; the footer copy | `WB_LIVE_ACTIVITY`; `APPCLIP` |
| Left out of the clip targets | `WhenBoat/Services/CoreLocationProvider.swift` (the only CoreLocation import), `WatchBridge.swift`, `Shared/App/LiveActivities.swift`, `SharedIntents.swift`, `WhenBoat/Intents`, `WhenBoat/Mac`, `SettingsView`, `CommuteSetupView`, `HereSettingsSection`, `WoodstockSettingsView` | by the source list |

Refactor the existing `!WOODSTOCK` checks to these conditions first, with
no behavior change in either app, then add the clips. Without the gating,
App Store Connect may flag linked location APIs with no purpose string
(ITMS-90683; UNVERIFIED for clips).

#### Info.plist, entitlements and build settings

**Each clip's Info.plist** must carry what `AppConfig.current` reads
(`Shared/App/AppConfig.swift`), or it fails silently:

| Key | Value | If missing |
|---|---|---|
| `WBAppGroup` | `$(WB_APP_GROUP)`, equal to the parent's (Woodstock's target sets `WB_APP_GROUP: group.$(WB_BUNDLE_PREFIX).woodstock`, as its parent does) | Settings go to `UserDefaults.standard` and `SnapshotStore` falls back to Application Support, so nothing reaches the full app |
| `WBAPIBase` | `$(WB_API_BASE)` | A Debug clip talks to production |
| `WBSiteBase` | `$(WB_SITE_BASE)` | The footer's legal links fall back silently |
| `WBLinkOrigin` | `https://$(WB_LINK_HOST)` (new) | `parseShareLink` and `shareUrl` have no origin |
| `WBVariant` | `woodstock` (WoodstockClip only) | `fixedPair` is nil and `Theme` shows WhenBoat's palette: Woodstock's clip becomes WhenBoat |
| `NSAppTransportSecurity` | none, as in the apps (a Debug build reaches `http://localhost:8787` without an exception; `docs/platforms/apple.md`) | |
| `NSAppClip` | ephemeral notifications `true`, location confirmation `false` | |
| `CFBundleDisplayName` | `WhenBoat` / `Woodstock` | |
| `CFBundleShortVersionString`, `CFBundleVersion`, `ITSAppUsesNonExemptEncryption`, `UILaunchScreen`, orientations | as the parent | |
| `UIApplicationSceneManifest.UIApplicationSupportsMultipleScenes` | `false` | |

**Never in a clip:** `UIBackgroundModes`, `BGTaskSchedulerPermittedIdentifiers`,
`CFBundleURLTypes`, `NSSupportsLiveActivities`, any `NSLocation*` key (v1).
Build setting: `ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon`, or the clip
has no icon.

**`Base.xcconfig`:**

```
WB_LINK_HOST = whenboat.app
// Debug only: the staging board on workers.dev, with its own AASA (owner-configurable).
WB_STAGING_LINK_HOST = <the staging board's workers.dev host>
```

and the stale comment becomes: `WB_SITE_BASE` is the legal and support
site; `WB_LINK_HOST` is where share links live (the board).

**Entitlements:**

- Parents (iOS only): `com.apple.developer.associated-domains:
  [applinks:$(WB_LINK_HOST), appclips:$(WB_LINK_HOST)]`. Debug signing uses
  its own file (`CODE_SIGN_ENTITLEMENTS[config=Debug][sdk=iphone*]`) that
  adds `applinks:$(WB_STAGING_LINK_HOST)?mode=developer`, so links can be
  tested before the production deploy ([Testing](#testflight-and-testing)).
- Clips: `com.apple.developer.parent-application-identifiers:
  [$(AppIdentifierPrefix)$(WB_BUNDLE_PREFIX).app]` (Woodstock:
  `….woodstock`, exactly one entry);
  `com.apple.developer.associated-domains: [appclips:$(WB_LINK_HOST)]`;
  `com.apple.security.application-groups: [$(WB_APP_GROUP)]`.
- Xcode adds `associated-appclip-app-identifiers` to the parent at archive
  time. Signed acceptance of all of these is UNVERIFIED: the probes were
  unsigned.

**Privacy manifest.** One `PrivacyInfo.xcprivacy` per clip: UserDefaults
`CA92.1` and `1C8F.1`, and nothing collected.

#### CI and checks

If a clip gets its own Swift file, three hard-coded lists skip it, and the
source checks don't know it exists:

- `.github/workflows/apple.yml`: the swift-format lint paths;
- `Makefile`: `SWIFT_SOURCES`;
- `apple/.swiftlint.yml`: `included:`;
- `HereChecksTests`: add the clip folders to `coreLocationOnlyInTheAdapter`'s
  directories, and the clip plists to `purposeStringsAndNoBackgroundLocation`
  (no `NSLocation*`, no background modes, `WBAppGroup` equal to the
  parent's, `WBVariant` present in Woodstock's clip);
- a new source check in the same style: the clip targets' source lists
  compile no `import CoreLocation`, no `BGTaskScheduler` and no
  `requestAuthorization` (it reads `project.yml`'s clip sources and the
  conditions);
- the size and linkage step under [Size](#size);
- an AASA drift check: the AASA's `appIDs` and `apps` equal
  `WB_TEAM_ID` plus the bundle ids in `project.yml` (a cross-product check
  like the service's `test/unit/config.test.ts`).

No new build step is needed for the clips themselves: the WhenBoat and
Woodstock schemes build the embedded clips, and the macOS step is
unaffected.

### Woodstock's clip

- **One clip per app.** An App Clip has exactly one parent, and an app has
  one clip. So Woodstock gets `WoodstockClip`
  (`com.whenboat.woodstock.Clip`, `group.com.whenboat.woodstock`) and its
  own default experience in Woodstock's App Store Connect record (Apple ID
  6843750368).
- **What it shows.** Woodstock's screen: the direction switch, the dock
  labels and the next boats, in its relaxed tone, plus the shared-boat
  block and the footer block. Dock times use the defaults (`8 min to the
  dock + 2 min margin`), with the inline ± if decision 8 adds it. On a
  Monday it shows `No boats today` and the next boat, with no rows and no
  `Remind me to leave`, as the app does.
- **Size.** The scratch probe is its upper bound ([Size](#size)).
- **One association.** The AASA's `appclips.apps` may list several clips,
  so both apps use `appclips:whenboat.app`.
- **One clip per page.** The banner tag names one clip per page, so
  `/woodstock…` pages name Woodstock's clip and `/from/…` pages name
  WhenBoat's.
- **WhenBoat links to the shuttle.**
  `/from/alameda-bohol-circle/to/jack-london-water-shuttle` is a WhenBoat
  link and opens WhenBoat or its clip. That's correct, because the shuttle
  works in WhenBoat too.
- **No Live Activity** in Woodstock's clip, as in its app. Location is a
  separate decision ([Location](#location)).

## Privacy

### What a link carries

Only what the sharer chose to share: a route (two terminal ids, or a fixed
Woodstock direction) and at most one scheduled departure. Nothing from their
settings, location or device. Every parser drops everything else, and every
writer writes nothing else. Fixtures pin both directions: a `build` case
with a place label, minutes and a commute in its input still produces the
bare canonical URL.

**The trade-off of a sailing link.** A sailing link plus its share text
tells anyone who sees the message, or a forward of it, the date, the boat
and the route the sharer picked, which is often their own trip and so where
they will be. In the query form, Cloudflare (as host) and every preview
crawler also receive `at` together with the requester's IP: public
timetable data on its own, but paired with an IP it hints at a person's
plan. The fragment form keeps `at` off the wire to servers. Both are part
of [owner decision 5](#owner-decisions).

### Who learns what

| Who | What they see | New? |
|---|---|---|
| whenboat.app (Cloudflare as host) | A link opened in a browser requests that page: the route is in the path, and `at` in the query form | The route isn't new: today's `/?from&to` already puts it in the URL. `at` is new (query form only). whenboat.app has no Worker script and Workers Logs is off, so WhenBoat keeps no request log. Cloudflare processes request metadata as the host, as the privacy policy already says. Whether zone analytics keep top paths on the owner's plan is UNVERIFIED. |
| The receiving chat app, when a link is shared | Something fetches the whenboat.app page, with the route and `at`, to build the preview: the service's servers (Slack, WhatsApp, Meta, X), or a device. Which device fetches for Messages (sender or recipient) isn't stated in TN3156: UNVERIFIED. | A request for a route page, from a bot or a device. Nothing about the sharer beyond what they chose to post. |
| The app or clip opening a link | The app parses the URL on the device and fetches nothing for it. The clip then makes the **same** region requests to `api.whenboat.com` as the app (manifest, catalog, day files, realtime, alerts), none of which names a route; Cloudflare sees their request metadata (IP, user agent) as it does for the app. | No |
| Apple, at launch | "When you launch an App Clip, your device sends to Apple information about which App Clip to retrieve and download to your device. This information does not reveal what link, tag, or code you interacted with to launch the App Clip." (Apple Support 102093) | Apple's platform behavior; the privacy policy says so. Whether rendering the card's metadata is a separate fetch that reveals the URL: UNVERIFIED. |
| Apple, App Clip analytics to the owner | App Store Connect's App Clip Usage report: aggregated card views, installs, sessions, crashes and source type (Messages, web referrer, app referrer…), from users who opted in to share with developers. Clips "share the same App Apple Identifier as their parent app". | Apple's own opt-in aggregate data, not WhenBoat telemetry. It doesn't change the label. The detailed report's `Source Info` contents are UNVERIFIED. |
| Google | Its verifier fetches `assetlinks.json` (not per rider) | No |
| WhenBoat (the share action) | Nothing. The OS share sheet hands the text to the app the rider picks, and no result callback is registered. | No |

**Rule:** never add per-route advanced App Clip experiences to
measure routes. That would turn Apple's aggregate report into a route
count, which is telemetry by another door (invariant 5).

### Changes to make when it's built

**[privacy/inventory.md](../privacy/inventory.md):**

- "Shared web links carry only `from` and `to`" becomes: the path form,
  optional `at` (in the query or the fragment, per decision 5), and the
  Woodstock directions.
- New rows: the App Clips (their stores in the parent's App Group,
  ephemeral notifications, no location, the same API requests as the app);
  the share action (it sends nothing; the receiving app fetches a preview);
  `/.well-known/apple-app-site-association` and `assetlinks.json` (public
  static files); the `apple-itunes-app` banner tag (whether Safari contacts
  Apple to render it is UNVERIFIED, so it's listed until checked); Apple's
  App Clip analytics (Apple's, opt-in, aggregate).
- Woodstock's "no associated domains" and "no link filters" rows flip.

**The privacy policy (`whenboat.com/privacy`, source
`web/src/pages/privacy.md`, owner copy).** Approve and deploy it **before**
the build with the clips goes to App Review. It needs:

- **Scope:** App Clips and Woodstock by WhenBoat, alongside iPhone, iPad,
  Mac, Apple Watch and Android.
- **Share links:** the new form with `at`, reworded: a link carries only
  what the sharer chose to share, a route and at most one public sailing,
  and nothing from their settings, location or device. Opening a link
  sends its address to whenboat.app's host like any web page, and apps that
  show previews fetch the page.
- **An App Clip paragraph:**
  - it makes the same requests to our API as the app, so Cloudflare
    processes their request metadata as our host; it collects nothing and
    has no location;
  - alerts are allowed for up to 8 hours after each launch, and can be
    turned off on the App Clip card or in Settings › Notifications › App
    Clips;
  - Apple's figures: its data is deleted after 10 days of non-use, and the
    clip is removed after 30 days of non-use; App Clips can be turned off
    (and removed) in Screen Time;
  - installing the full app moves its data to the app (Apple: "transferred
    to the app");
  - Apple's own App Clip handling and analytics are covered by Apple's
    privacy policy (link Apple Support 102093).

**Store privacy answers.** App Store Connect Help: "Responses are provided at
the app level and should accurately represent your app's data practices
across all platforms." Apple Support 102093 sends clip users to "the App
Store product page for the full app", and the analytics report says clips
share their parent's Apple ID. No separate clip label appears in any of
Apple's pages, so the parent's **Data Not Collected** covers the clip, still
conditional on Workers Logs staying off (as for the apps). The owner
confirms in the App Store Connect UI only that there's no clip-specific
question.

## Hosting: AASA, assetlinks and headers

These go in `web/public/.well-known/`. Vite copies dot-directories into
`dist`, and wrangler's deploy manifest includes them (checked with wrangler
4.171.0). **Deploying them, to staging or production, needs the owner's
approval**, as any public deploy does. Agents build and test them locally
only.

`apple-app-site-association` (recommended; validated JSON):

```json
{
  "applinks": {
    "details": [
      {
        "appIDs": ["TR92W3L8CQ.com.whenboat.app"],
        "components": [
          { "/": "/from/*", "?": { "via": "site" }, "exclude": true, "comment": "whenboat.com's Full timetable link stays in the browser." },
          { "/": "/from/*", "comment": "A route, optionally ?at=. WhenBoat." },
          { "/": "/", "?": { "from": "?*", "to": "?*" }, "comment": "Legacy /?from&to links. The bare / stays in Safari." }
        ]
      },
      {
        "appIDs": ["TR92W3L8CQ.com.whenboat.woodstock"],
        "components": [
          { "/": "/woodstock", "comment": "The shuttle, saved direction." },
          { "/": "/woodstock/*", "comment": "to-oakland / to-alameda, optionally ?at=." }
        ]
      }
    ]
  },
  "appclips": {
    "apps": ["TR92W3L8CQ.com.whenboat.app.Clip", "TR92W3L8CQ.com.whenboat.woodstock.Clip"]
  }
}
```

- **The marketing link.** whenboat.com's `boardHref` writes the path form
  with the same `shareUrl` rules plus the constant marker `?via=site`,
  which says nothing about the visitor. The first component excludes it, so
  `Full timetable` on whenboat.com opens the board, not an installed app.
  The parser ignores `via`. [Owner decision 12](#owner-decisions) can drop
  the marker if opening the app is wanted.
- **Disjoint paths.** The WhenBoat and Woodstock path sets are disjoint, so
  no URL can match both.
- **Checked by the fixtures, before any deploy.** A CI step (macOS runner)
  runs every `parse` fixture URL through `sudo swcutil verify -d
  whenboat.app -j web/public/.well-known/apple-app-site-association -u
  <url>` (TN3155: it checks a local JSON file) and expects a match exactly
  for the `route`/`woodstock` results the fixture names, and the right app
  for each. Pattern matching stays UNVERIFIED until that step has run;
  nobody has run it (it needs root).
- **Requirements.** The file is at
  `https://whenboat.app/.well-known/apple-app-site-association` over https
  with a valid certificate, no redirects, and no access policy blocking
  Apple. Apple asks servers to allow the `AASA-Bot` and `CFNetwork` user
  agents ("Associating your App Clip with your website"), and TN3155 says
  the server "should accept all user agent requests".
- **Bot protection.** Cloudflare's Bot Fight Mode can't be skipped by WAF
  custom rules or Page Rules ("You cannot bypass or skip Bot Fight Mode")
  and protects the whole domain. So it stays **off for the whole
  whenboat.app zone**. A later move to Super Bot Fight Mode needs a Skip
  rule for `/.well-known/*`, `/from/*`, `/woodstock*` and `/og/*`.
- **App ID prefix.** `appIDs` uses `TR92W3L8CQ`, assuming the App ID
  prefix equals the Team ID. The owner confirms it in the developer
  account; the drift check then holds it.
- **Timing.** Since iOS 14, Apple's CDN fetches it within about a day, and
  devices recheck about weekly. There's no CDN purge.
- **Before production: the staging board.** The staging board on
  workers.dev serves the same AASA file unchanged, since nothing in it
  names a host. Debug builds claim
  `applinks:$(WB_STAGING_LINK_HOST)?mode=developer`. Developer mode skips
  Apple's CDN, works only for development-signed apps, and needs Developer
  Mode and Settings › Developer › Associated Domains Development on the
  device (Associated Domains Entitlement doc, TN3155). Deploying the
  staging board is an owner-approved deploy.

`assetlinks.json` lists `com.whenboat.app` and `com.whenboat.woodstock`,
each with `delegate_permission/common.handle_all_urls` and its **Play app
signing** SHA-256.

- With Play App Signing, the local keystore fingerprint usually doesn't
  match, so the values come from Play Console. That's an owner step, and no
  Play app exists yet.
- Never publish placeholders or the debug fingerprint.

`_headers` additions (checked with `wrangler dev` 4.171.0: the AASA returns 200 with `application/json`, `assetlinks.json` is
JSON automatically, the `/og/*` override works, `/from/x/to/y/` gets a 307 to
the no-slash form; production is UNVERIFIED):

```
/.well-known/apple-app-site-association
  Content-Type: application/json
  Cache-Control: public, max-age=3600

/.well-known/assetlinks.json
  Cache-Control: public, max-age=3600

/og/*
  ! Cross-Origin-Resource-Policy
  Cross-Origin-Resource-Policy: cross-origin
  Cache-Control: public, max-age=86400
```

- Without the first rule, the extensionless AASA is served with no
  `Content-Type` at all. Apple's current pages don't name a required type,
  and apple.com serves its own AASA as `application/octet-stream`, so JSON
  is a precaution.

**The banner tag**, per page:

| Page | Tag |
|---|---|
| `/` (the board) | `app-id=6843750387, app-clip-bundle-id=com.whenboat.app.Clip`. No card: it would cover the board for every iPhone visitor. |
| `/from/*` | the same, plus `app-clip-display=card` |
| `/woodstock*` | `app-id=6843750368, app-clip-bundle-id=com.whenboat.woodstock.Clip, app-clip-display=card` |

- The tag must be in the static HTML.
- `app-argument` doesn't reach a clip, so it isn't used.
- The banner shows only for an app available in the rider's storefront,
  so it does nothing while the apps are TestFlight-only.
- **(Recommended)** Deploy the tags with the first public release that
  contains the clips, with the owner's approval. App Review doesn't need
  them: it uses the App Clip URLs in App Review Information.

## Store and review

### App Store Connect and the developer account (owner only)

1. **App IDs.** Confirm the App ID prefix is `TR92W3L8CQ`. Register
   `com.whenboat.app.Clip` and `com.whenboat.woodstock.Clip`, each with App
   Groups (its parent's group) and Associated Domains. Add Associated
   Domains to `com.whenboat.app` and `com.whenboat.woodstock`. Regenerate
   the profiles. Then add rows to [release/checklist.md](../release/checklist.md).
2. **Approve the staging board deploy** with its AASA, for developer-mode
   link tests.
3. **Approve the AASA deploy** to whenboat.app. Keep Bot Fight Mode off for
   the whole zone, and no challenge or rule blocking `AASA-Bot` or
   `CFNetwork` on `/.well-known/*`.
4. **Approve and deploy the updated privacy policy** on whenboat.com
   ([Changes](#changes-to-make-when-its-built)) before step 8.
5. **Upload a build with the clip.** On the iOS app version, open the App
   Clip section and set up the **default experience**: header image,
   subtitle and action ([Card copy](#app-clip-card-copy-draft-owner-copy)).
   Do the same in Woodstock's record.
6. **TestFlight experiences** (up to 3 per build) need the AASA
   association. Suggested:
   - `/from/oakland/to/sf-ferry-building`
   - `/from/sf-ferry-building/to/oakland?at=…` (a weekday
     within the published timetable)
   - `/woodstock/to-oakland` (in Woodstock's build)
7. **App Review Information › App Clip URLs.** App Store Connect Help
   ("Overview of App Clips"): at submission you can "provide up to three
   URLs that are representative of experiences your App Clip provides",
   in "the App Clips URLs section in App Review Information". Enter:
   - WhenBoat: `https://whenboat.app/from/oakland/to/sf-ferry-building`,
     the same with `?at=` on a weekday 2–3 weeks after submission inside
     the published timetable, and `https://whenboat.app/from/sf-ferry-building/to/alameda-seaplane`;
   - Woodstock: `https://whenboat.app/woodstock/to-oakland` and
     `https://whenboat.app/woodstock/to-alameda`.
8. **App Review submission** of each version with its clip, with the
   [reviewer notes](#reviewer-notes-draft-owner-copy), approved by the
   owner.
9. **After release:** approve the banner tags; record the walkthrough tap
   counts on a device; test `SharePreview` against a plain URL item; run
   App Clips Diagnostics; produce an App Thinning report from a signed
   archive.
10. **Notices.** Add App Clips to the places that carry the snapshot
    (`THIRD_PARTY_NOTICES.md` and `/licenses`).
11. **Advanced experiences** aren't needed in v1, and never for measuring
    routes ([Privacy](#who-learns-what)). They're only for App Clip Codes,
    Maps, iOS 16.3 and earlier, or a second card. Whether two apps can
    register advanced experiences on one domain with different prefixes is
    UNVERIFIED.

### App Clip card copy (draft, owner copy)

- **Limits** (HIG, App Clips; WWDC20 session 10146): a title of at most 30
  characters and a subtitle of at most 56. Which name the default card
  shows as its title is UNVERIFIED (probably the display name).
- **Header image** (HIG; App Store Connect Help): 1800×1200 px, 3:2, PNG or
  JPEG, **without transparency**. From `web/brand` through `make assets`,
  no text, the same artwork as the `og:image`.
- **Action.** The HIG: "Pick View for media, or if your App Clip provides
  informational or educational content." **(Recommended) `View`**, with
  `Open` as the alternative ([owner decision 9](#owner-decisions)).
- **Subtitle.** It must fit route and sailing links alike (iMessage shows
  it for every link), and must not name or suggest the operator.
  - WhenBoat: `Ferry times and when to leave` (29).
  - Woodstock: `Water shuttle times between Alameda and Oakland` (47; the
    noun is pending).

### Reviewer notes (draft, owner copy)

Guideline 2.3.1(a): "All new features, functionality, and product changes
must be described with specificity in the Notes for Review". These go into
[store-worksheet.md](../release/store-worksheet.md) in the docs step.

**WhenBoat:**

> New in this version: share links and an App Clip.
>
> App Clip. We entered App Clip URLs under App Review Information. Each opens
> the clip on a ferry route. The `?at=` link names one sailing: the clip
> leads with that boat (when it leaves, when to leave for it, and when it
> arrives). If that date has passed, the clip says the boat has left, which
> is expected. Opening whenboat.app links from Safari or Messages launches
> the clip only after this version is released, because the App Clip card
> appears only for released apps. In the clip you can flip the route, see
> the next boats with when to leave and when each arrives, open the full
> timetable, set one leave alert (ephemeral notifications, up to 8 hours
> ahead) and share. The clip collects nothing; it only downloads the public
> timetable from our API, like the app. No location, no account, no ads.
> Every clip feature is also in the app.
>
> Also new in the app:
> 1. Links open the app. With WhenBoat installed, paste
>    https://whenboat.app/from/oakland/to/sf-ferry-building into
>    Notes, long-press it and choose to open it in WhenBoat. The app opens
>    on that route in browse mode; your own commute is unchanged.
> 2. Share a route: tap the share button at the top of the main screen.
> 3. Share a boat: long-press any departure row and choose Share this boat.
> 4. A shared boat: open the App Clip `?at=` URL above with the app
>    installed. The shared boat appears above the answer, and its row is
>    marked.

**Woodstock by WhenBoat:**

> New in this version: share links and an App Clip for the water shuttle.
>
> App Clip. The App Clip URLs under App Review Information open the clip
> for one direction of the shuttle. Safari and Messages launch it only after
> release. The clip shows the next boats in that direction and when to
> leave, and can set one leave alert (ephemeral notifications, up to 8
> hours ahead). The shuttle doesn't run on Mondays: on a Monday the clip
> says `No boats today` and shows the next boat, with no list, as the app
> does. The clip collects nothing; it only downloads the public timetable
> from our API, like the app. No location, no account, no ads. Every clip
> feature is also in the app.
>
> Also new in the app: links to https://whenboat.app/woodstock/to-oakland
> open the app in that direction; the share button at the top shares the
> direction; long-press a departure row to share one boat.

The exact flow App Review uses to launch a clip from those URLs is
UNVERIFIED.

### TestFlight and testing

- **Xcode.** `_XCAppClipURL` launches the clip straight into a URL, with no
  card. The clip UI test runs through it.
- **`-WBOpenURL <url>`** (Debug) exercises the full app's https path in UI
  tests and acceptance scripts with no AASA at all.
- **Local Experiences.** Settings › Developer › Local Experiences: a URL
  prefix, the clip's bundle id, the card text. It launches Development, Ad
  Hoc or TestFlight-signed clips from QR codes, NFC tags or Messages, where
  the sender must be a contact. It takes precedence over App Store Connect
  experiences, so remove it afterwards. Use it to test the horn and the
  Time Sensitive level early.
- **TestFlight.** Testers launch the experiences from the TestFlight app.
  No card is shown.
- **Universal links in the full app.** Apple says to test the full-app path
  with universal links, not Local Experiences. Before the production
  deploy: a development-signed build with
  `applinks:$(WB_STAGING_LINK_HOST)?mode=developer`, Developer Mode and
  Associated Domains Development on, then Settings › Developer ›
  Diagnostics with the URL, or `xcrun simctl openurl booted <url>`.
- **The Smart App Banner and the card in Safari** work only after release,
  and never in the Simulator. Use Settings › Developer › App Clips
  Diagnostics and Clear Experience Cache on the released app.
- **The `whenboat-verify` skill** gains a clip recipe once the targets
  exist.

## Android

### No Instant App

Google Play Instant is gone. Google's page (read 2026-12-06) says Instant
Apps can't be published from December 2025 and the Instant APIs no longer
work: "Users will no longer be served Instant Apps by Play using any
mechanism." Google points developers to deep links into their regular app
instead. So on Android the no-install experience is **the web board**: a
full board computed on the device, which keeps working offline while the
page stays open.

### App Links (recommended)

- **Link host.** A new Gradle property `whenboat.linkHost=whenboat.app`
  (manifest placeholder `${linkHost}`). `webHost = whenboat.com` stays for
  the legal pages.
- **WhenBoat (`src/main`).** Replace the `/board` + `/sailing/` filter on
  whenboat.com with one `autoVerify` filter: `https` and `http` (Google
  recommends both), host `${linkHost}`, `pathPrefix="/from/"`. Nothing has
  shipped, so dropping the whenboat.com forms costs nothing.
- **Woodstock (`src/woodstock`).** Add its own filter after the
  `removeAll`: `path="/woodstock"` and `pathPrefix="/woodstock/"`.
  `Variant.webLinks` then means `/from/` for WhenBoat and `/woodstock` for
  Woodstock.
- **One host per app.** On Android 11 and lower, verification fails if any
  declared host fails (minSdk is 29).
- **Disjoint paths.** If two apps claim the same host and path, the one
  installed most recently wins.
- **Not needed:** `uri-relative-filter-group` and dynamic App Links, both
  API 35+. Legacy `/?from&to` links open the board in the browser on
  Android.
- **whenboat.com's link.** Its `/from/…?via=site` link matches
  `pathPrefix="/from/"`, and Android can't exclude by query below API 35,
  so on Android it opens an installed app ([owner decision 12](#owner-decisions)).
- **Parsing.** `DeepLink.parse` gets an https branch that passes
  `intent.dataString` to `:core`'s `parseShareLink`, which reads the same
  fixtures. `BrowseRoute.inProduct` stays the guard, since `MainActivity`
  is exported.
- **Filters agree with the parser.** A Robolectric unit test builds the
  manifest's filters and runs every `parse` fixture URL through
  `IntentFilter.match`, expecting a match exactly for the fixture's
  `route`/`woodstock` results in the right variant.
- **Testing debug builds**, whose signature never verifies:
  - `adb shell pm set-app-links --package com.whenboat.app 2 whenboat.app`
  - `adb shell pm get-app-links com.whenboat.app`
  - `adb shell am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d "https://whenboat.app/from/oakland/to/sf-ferry-building"`
- **Re-verification.** Android 15+ re-verifies in the background (up to 7
  days). Android 14 and lower verify only at install or update.
- **After a link,** the same rules as Apple: browse mode, never the launch
  view, open sheets dismissed.

### The web fallback

- **Android without the app:** Chrome opens the prerendered board page.
- **No PWA install prompt in v1.**
  - The board has no service worker, so an installed icon wouldn't open
    offline.
  - `beforeinstallprompt` is Chromium-only.
  - The native app is the real target.
- **Later:** `related_applications` with `prefer_related_applications`
  once a Play listing exists. A quiet "Get the app" line on the board is
  enough. Set the store URLs on `/apps` first, because share
  recipients without the app will land near it.

## Pinned by fixtures (plan)

A new `service/fixtures/links/cases.json`, written in
`service/fixtures/build.mjs` and generated with `make fixtures` **before**
any engine or UI change (invariant 1). Apple, Android and web pass it all.
The service passes nothing: it serves no link.

- **`build`:**
  - a route, a sailing (`at`) and both Woodstock directions, each to its
    canonical URL;
  - the shuttle pair from WhenBoat (`/from/alameda-bohol-circle/to/jack-london-water-shuttle`)
    and from Woodstock (`/woodstock/to-oakland`);
  - mixed-case ids written lowercase;
  - a GTFS `24:30` trip written as the next calendar date;
  - an input that also holds minutes, a place label, a commute id and a
    location still writes the bare URL (the privacy case);
  - round trip: `parse(shareUrl(x)) == x` for every case.
- **`parse`:** each case gives the result kind, the canonical URL and the
  ids.
  - the canonical path, a trailing slash, uppercase ids, the legacy query,
    the legacy query with `at`, and with `utm_*` and `fbclid`;
  - `http`; another host (`whenboat.com`, `example.com`); `www.whenboat.app`;
    host case (`WhenBoat.App`); a default port (`:443`) and another port;
    userinfo (`https://whenboat.app@example.com/from/…`, `notOurs`); a
    development origin passed in;
  - literal case: `/FROM/a/to/b` (`notOurs`), `/from/a/TO/b` (`open`);
  - non-board and partial paths: `/apps`, `/from`, `/from/oakland`,
    `/from/a//to/b`, `/woodstockx` (`notOurs`), `/woodstock/elsewhere`;
  - bad segments: `/from/oak%6Cand/to/x`, `/from/x/to/../../apps`, `%zz`,
    a backslash, a 64-character slug;
  - precedence: a path route with `from`/`to` in its query; duplicate
    query keys (first wins);
  - `from == to`, and `at` with `from == to`;
  - unknown ids; a retired id with a replacement; a retired id without
    one; a retired id whose replacement is the other terminal (`open`); a
    5-hop chain and a cycle (`unknownTerminal`);
  - `/woodstock` with each direction, an unknown direction, and `at`
    without a direction;
  - `at` well formed, empty (`at=`), and malformed: `T17:30`, `T1760`,
    `T2400`, `2026-02-30`, a missing `T`, extra digits;
  - if decision 5 picks the fragment form: `#at=` alone, and both forms
    together.
- **`resolve`,** on board fixtures in the `boards` style, over D−1..D:
  - `found` today, tomorrow and on a weekday and date further out, with
    the leave-by from the reader's minutes;
  - `found` for a boat past its leave time but still in port;
  - `found` after a trip-id rename at the same time;
  - `found` for an after-midnight sailing through the previous service
    date (`D T0030` on D−1's service);
  - `underway` at exactly the departure (inclusive) and through a fresh
    earlier estimate (`departed-but-not-arrived-keeps-arrival`);
  - `arrived` at exactly the scheduled arrival;
  - `departed` with no arrival, and with two same-minute matches (latest
    effective departure);
  - a delay that doesn't revive a departed boat;
  - `cancelled` and `skipped`, with alternatives, **before and after** the
    boat's time (`cancelled-past-is-not-departed`);
  - `notInTimetable` for a boat retimed by a minute, with the two nearest;
  - `notInTimetable` on the shuttle's Monday (`noService`), giving
    `No boats on Mon`;
  - `notCovered` past the cache, and on expired data (never "no sailing");
  - D covered and D−1 not: before the overnight cutoff (`notCovered`, D−1's
    `dateLine`) and after it (`notInTimetable`); D−1 covered and D not
    (`notCovered`);
  - `ambiguous` with two sailings at one minute;
  - the fall-back repeated hour (ambiguous, or found when only one
    instant has a sailing);
  - the spring-forward gap (`invalid`).

  Each case gives the line, its spoken form, the alternatives and the
  pinned sailing.
- **`text`:**
  - `shareTitle` and `shareText` for a route, a sailing (h12 and h24) in
    the chosen arrival wording, an arrival on the next date, no arrival,
    and the shuttle pair with and without Woodstock's labels;
  - every shared-boat line in h12 and h24, with spoken forms, and
    Woodstock's relaxed forms.
- **Must-know cases for the fixtures README:**
  - `renamed-trip-still-found`;
  - `retimed-by-a-minute-is-not-in-timetable`;
  - `expired-data-is-not-covered-never-no-sailing`;
  - `link-never-carries-preferences`;
  - `legacy-query-still-opens`;
  - `after-midnight-sailing-found-via-previous-service-date`;
  - `cancelled-past-is-not-departed`;
  - `departed-but-not-arrived-keeps-arrival`;
  - `retired-to-the-other-terminal-is-open`.
- **Outside the engines,** driven by the same `parse` cases: the AASA
  `swcutil` step and the Android `IntentFilter.match` test.

## Build order

1. **Owner decisions** below. Then mark this page approved.
2. **Fixtures:** `links/cases.json` through `build.mjs` and `make fixtures`.
   Then make the TypeScript, Kotlin and Swift engines pass:
   `parseShareLink`, `shareUrl`, `resolveSharedSailing`, `shareTitle`,
   `shareText` and the lines. Use the injected clock only.
3. **Web:**
   - the prerendered route and Woodstock pages, with the route in the
     static HTML, Open Graph tags and images (through `make assets`);
   - the parser on `location.href`, and the 404 fallback script
     (external, for the CSP);
   - `_redirects` for retired ids;
   - the share button labels, `navigator.share`, `Share this boat`, the
     shared-boat block and the pinned row;
   - **web/site:** `boardHref` writes the path form with `shareUrl`'s rules
     and `?via=site`; update `site/test/clock.test.ts` and
     `site/e2e/clock.spec.ts`;
   - the board's meta description: "works offline once loaded" becomes
     "keeps working offline while the page is open" (owner copy);
   - the `.well-known` files and `_headers`, built and tested locally, not
     deployed; the AASA drift check and the `swcutil` step.
4. **Apps open links:**
   - Apple: the capability-condition refactor (no behavior change); the
     single `AppModel.open` entry point; `.onOpenURL` and
     `.onContinueUserActivity` in WhenBoat and Woodstock; `-WBOpenURL`;
     `WB_LINK_HOST`, `WBLinkOrigin` and the entitlements on iOS;
   - Android: the filters, the `DeepLink` https branch and the
     `IntentFilter.match` test;
   - the shared-boat block and the pinned row on every main screen.
5. **Share actions** on Apple and Android: route and sailing, the row
   menus, the sheet toolbar and the masthead glyph.
6. **App Clips.**
   - First `WhenBoatClip`: the target (file-by-file sources), Info.plist
     keys, App Group, ephemeral alerts and the clip's sheet copy, the
     footer block, the store overlay row, the size and linkage check, the
     plist and source checks, the lint lists, and a UI test through
     `_XCAppClipURL`.
   - Then `WoodstockClip`.
7. **Docs** in the same changes:
   - privacy/inventory.md and the privacy policy;
   - platforms/web.md, android.md and apple.md (deep links, owner inputs,
     the offline wording);
   - release/checklist.md (App IDs and prefix, link host, assetlinks, Bot
     Fight Mode for the zone) and the notices (App Clips carry the snapshot), and
     store-worksheet.md (both reviewer notes, the App Clip URLs);
   - the AGENTS.md summaries (web: "URLs carry from/to only");
   - the `android/gradle.properties` and `Base.xcconfig` comments;
   - the `whenboat-design` skill: the shared-boat block, the share
     placements.
8. **Owner** ([Store and review](#app-store-connect-and-the-developer-account-owner-only)):
   App IDs and the prefix check; the staging deploy; the AASA and
   `assetlinks.json` (with Play fingerprints) deploys; the privacy policy
   before review; default experiences and App Clip URLs; submission and
   release; then the banner tags and the device checks.

## Owner decisions

1. **Link shape.** Switch to `/from/{from}/to/{to}` (and `/woodstock/…`),
   still reading `/?from&to` forever? **(Recommended.)** Or keep the query
   form: no per-route preview card, and Android could claim legacy links
   only on API 35+.
2. **Universal links.** Reverse "the Apple apps claim no universal links"
   and claim `applinks:whenboat.app` on iPhone and iPad? **(Recommended;**
   not the Mac in v1.)
3. **Android link host.** Move Android's verified links from whenboat.com
   `/board` and `/sailing/` to whenboat.app `/from/`? **(Recommended.)**
4. **Woodstock.** Give it a clip, `/woodstock` links and a share action?
   It claims no links today, by design. Its web fallback would be WhenBoat's
   board for the shuttle pair, with Woodstock's card, because Woodstock has
   no web board in v1.
5. **Sailing links** (`at`) in v1, or route links first? **(Recommended:**
   v1, because sharing one boat with its arrival is the pickup moment.)
   The trade-off: a sailing link tells whoever sees it, or a forward, which
   boat the sharer picked, which is often their own trip; and in the query
   form Cloudflare and preview crawlers receive it with an IP. And which
   form: the query (`?at=`, recommended until devices prove the fragment),
   or the fragment (`#at=`, never sent to servers; survival UNVERIFIED)?
6. **Wording.**
   - The share text: plain prose with the arrival early and the date in
     parentheses (recommended), or the earlier dotted form.
   - The arrival in it: `scheduled to arrive 5:55 PM` (recommended), `due
     5:55 PM`, or `timetable arrival 5:55 PM`.
   - The shared-boat lines, including `has left · arrives` and `was due at`.
   - `ferry` for the shuttle.
   - Woodstock's share title and text in its dock labels (recommended;
     this reverses "dock labels never in engine strings" for the share
     functions), or in catalog names.
7. **Clip scope.**
   - Remind me through ephemeral notifications? (Recommended.)
   - No location in WhenBoat's clip? (Recommended.)
   - Woodstock's clip: a `From where I am` control that asks When In Use
     only on tap? (Recommended: not in v1, decision kept open.)
   - No Live Activity? (Recommended.)
   - The store overlay only from the quiet row (recommended), or also once
     per install at the next foreground after an alert is set?
8. **Time to the terminal in the clip.** An inline ± on the assumption line
   under the headline (recommended): kept with the route in the App Group,
   it is the FROM terminal's typed time in [commute-model.md
   §3](commute-model.md#without-an-estimate-your-usual-time),
   and it prefills the reminder sheet's steppers so the headline and the
   alert agree. Or the browsing default only, with the sheet's steppers
   changing the alert alone.
9. **App Clip card copy:** the subtitles, the action (`View` recommended,
   or `Open`), the header images, and showing the card on share pages
   only.
10. **Whom is a sailing link for?** Someone riding along ("let's take the
    5:30", "meet me at the 3:30") or the person picking up? Recommended:
    both, with the shared-boat block leading (departure, the reader's
    leave-by, the arrival) and the answer panel unchanged below it. The
    alternative: the answer panel answers for the shared boat while it can
    still be caught, which needs new engine rules for choosing the answer.
    The result is pinned in `links/cases.json` and the `whenboat-design`
    skill, for Woodstock too.
11. **The clip on iPad:** `WideClockScreen` with the timetable beside the
    answer, as the app (recommended), or the compact screen.
12. **whenboat.com's `Full timetable` link:** stays in the browser through
    the `?via=site` exclusion (recommended), or opens an installed app.
13. **Approvals:**
    - the deploys: the staging board with its AASA, then production's
      `.well-known` files, `_headers`, Open Graph images and pages;
    - the Play App Signing fingerprints;
    - the privacy policy update, before the review;
    - the App Store submissions with the clips;
    - the banner tags after release.

## UNVERIFIED (collected)

**Size and limits**

- The clip's App Store size (no thinning report yet).
- Whether a Live Activity extension inside the clip counts toward the
  size limit.

**Notifications in the clip**

- Whether a clip may use the Time Sensitive entitlement.
- Whether a clip may use a custom notification sound (the horn).
- What iOS does with a notification scheduled past the 8-hour window.

**Handoff and retention**

- Whether the clip's scheduled notifications survive the full-app install.
- Whether the clip's permissions survive the full-app install.
- Whether the App Group container follows Apple's 10-day data rule.
- Removing one clip from Settings › App Clips.

**Link matching and launch**

- AASA pattern matching, until the `swcutil` step runs.
- Two apps' advanced experiences on one domain.
- Whether iOS normalizes a universal-link URL before `onOpenURL`.
- Whether a fragment survives universal links, App Clip invocation,
  Android App Links and 301s.
- Whether `SharePreview` stops Messages from showing the clip bubble.
- The walkthrough tap counts, and which apps open Safari or
  `SFSafariViewController` rather than their own web view.
- What a Messages tap does for a recipient whose default browser is
  Chrome.
- Two Android packages verified on one host.
- Android 12+ opening unverified links in the browser.
- The overnight cutoff value (`04:00` for `sfbay`).

**Hosting**

- Production Cloudflare behavior for `.well-known`, `_headers`,
  `_redirects` and the 404 status (all checked locally only).

**Privacy**

- Whether rendering the App Clip card is a separate Apple fetch that
  reveals the URL.
- Whether Safari contacts Apple to render the banner.
- Which device fetches Messages previews.
- The App Clip Usage report's `Source Info` contents.
- Whether App Review applies guideline 5.1.1(i)'s in-app privacy link to
  clips.
- ITMS-90683 for clips that link location APIs.

**Store and review**

- The exact flow App Review uses to launch a clip from the App Clip URLs.
- Which name the default card shows.
- Signed builds accepting the proposed entitlements.

**Other**

- WhatsApp's preview requirements.
- `navigator.share` in headless Chromium.
- Cloudflare zone analytics keeping top paths.
- Whether 21 days of bundled timetable is enough for the clip's first
  frame.

## Review notes

The 2026-12-06 review raised 43 points: 2 blockers, 15 major, 26 minor.
None were rejected. Where the change differs from the suggested fix, the
reason is given.

| # | Point (severity) | What changed |
|---|---|---|
| 1 | Universal links go to `onOpenURL`, not `onContinueUserActivity` (blocker) | Verified in the iOS 27.2 SDK's SwiftUI doc comments. One `AppModel.open` entry point, both modifiers everywhere, dedupe, `-WBOpenURL`. |
| 2 | A sailing link opens on the wrong boat (blocker) | The shared-boat block leads, with a new engine line (departure, leave-by, arrival); tapping opens the sheet; owner decision 10. |
| 3 | App Review can't launch the clip (major) | Owner step 7 with the App Clip URLs (verified in App Store Connect Help); notes rewritten; only the exact flow stays UNVERIFIED. |
| 4 | No independence line or privacy link in the clip (major) | The footer block, pinned by a UI test; display names. Adapted: each app's already-approved About wording is reused (WhenBoat's names no operator, which also fits Golden Gate data later). |
| 5 | Privacy policy step and content (major) | Owner step 4; the paragraph rewritten with Apple Support 102093's figures; the 30-day item closed. 102093 names the Screen Time path for removal; per-clip removal from Settings stays UNVERIFIED. |
| 6 | XcodeGen recipe breaks the build (major) | File-by-file sources recommended, excludes given; reproduced the resource duplication in scratch (Info.plist, both privacy manifests and the travel table land in the clip's resources). The scratch `WhenBoatClip` is stated to be a stub. |
| 7 | `#if APPCLIP` gating understated (major) | Capability conditions and the full call-site table, including `requestPermission`, the interruption level and `.backgroundTask`. Adapted: `APPCLIP` stays, only for clip-only UI, since that UI has no capability to name. |
| 8 | Clip Info.plist keys (major) | The required-key table, `WB_LINK_HOST`, `WBLinkOrigin`, `$(AppIdentifierPrefix)` parents, plist checks. |
| 9 | `at` resolution ambiguous (major) | D−1..D boards, instants, coverage only without a match, fixtures. Adapted: rule 10 adds an overnight cutoff so a link on the first day of coverage doesn't read `notCovered` for a past date. |
| 10 | URL grammar not defined closely enough (major) | The hand-split algorithm and every rule as fixtures. `/FROM/…` is `notOurs` (step 4) while uppercase ids still parse. |
| 11 | `departed` drops the arrival (major) | `underway` and `arrived` results. Adapted: `was due at` instead of `arrived at`, so no line asserts a live fact. |
| 12 | Can't share a boat after it leaves (major) | Shareable until its scheduled arrival, from the timetable view and an armed alert's sheet. |
| 13 | Share action placement (major) | Row long-press menus, the sheet toolbar glyph, the masthead glyph on every app; plus an accessibility action. |
| 14 | No walkthroughs (major) | The Walkthroughs section, near the top, with tap counts marked UNVERIFIED. |
| 15 | iMessage won't show the per-route card (major) | Stated; subtitle `Ferry times and when to leave`; share text carries the route and time. |
| 16 | Woodstock dock names (major) | Share functions take a label table (owner decision 6); Woodstock card, og tags and the direction link as its main share; relaxed-tone drafts. |
| 17 | Shared row often off screen (major) | Pinned after the next rows with its day label; accessible label; desktop scroll and highlight. |
| 18 | Time-to-terminal inconsistent and hidden (major) | Assumption line under the headline; decision 8 recommends the inline ± tied to commute-model.md's browse time, prefilling the steppers. |
| 19 | "Never carries anything about the sharer" overstated (minor) | Reworded everywhere; the trade-off in decision 5; the fragment form as an option, UNVERIFIED until devices prove it. |
| 20 | Server table incomplete (minor) | Preview fetch row, 102093 for the launch request, App Clip analytics, the no-measurement rule, the label item rewritten from Apple's pages. |
| 21 | Reviewer note says "sends nothing" (minor) | Both notes rewritten per guideline 2.3.1(a), with Woodstock's Monday case; added to store-worksheet.md in the docs step. |
| 22 | The size probe wasn't the v1 clip (minor) | Stated as an upper bound; the linkage check; App Clips added to the places that carry the snapshot. |
| 23 | Clip alerts go stale silently (minor) | The confirmation caption and the sheet footer, pinned in the clip UI test. |
| 24 | Arrival given as fact in share text (minor) | Three wordings under decision 6, `scheduled to arrive` recommended, pinned for h12 and h24. |
| 25 | `SharePreview` may stop the clip launch (minor) | UNVERIFIED with a device test; the plain URL item as the fallback. |
| 26 | Offline claim overstated (minor) | "While the page stays open" here; the board's meta description is listed for the web step. Other docs already say "after load" (web.md); the native apps' "works offline once it has one" is accurate. |
| 27 | Card copy accuracy (minor) | `View` recommended; "without transparency"; limits cited to the HIG and WWDC20. |
| 28 | Fixture plan gaps (minor) | `replacedBy` then `from ≠ to`, hop cap and cycles, every listed case, the `swcutil` and `IntentFilter.match` checks. Adapted: AASA matching stays UNVERIFIED until the `swcutil` step has actually run, since nobody has run it. |
| 29 | whenboat.com writes links too (minor) | web/site in the build order; decision 12 with the `?via=site` exclusion. On Android, which can't match queries below API 35, that link would open the app; noted. |
| 30 | Size section misread its sources (minor) | All three rows cited; 15 MB kept as a budget; upper bounds for both apps; the CI method. |
| 31 | CI, lint and test wiring (minor) | The CI and checks list. |
| 32 | Hosting details (minor) | Bot Fight Mode off for the zone (verified in Cloudflare's docs), the user agents (verified in Apple's App Clip doc), the prefix check, the staging host in developer mode. |
| 33 | `resolveSharedSailing` edge cases (minor) | Cancelled wins at any time; several matches use the latest effective departure. |
| 34 | Clip sheet copy wrong (minor) | Merged with 23: the clip footer, `Show on Lock Screen` hidden. |
| 35 | First frame on stale data or weak signal (minor) | Its own section, with a 2 s budget, a coverage check and a throttled test. |
| 36 | Nothing says the clip is fun (minor) | Motion unchanged; one calm signature on the block; the horn tested early. |
| 37 | Share text reads like a machine (minor) | Plain prose recommended under decision 6. |
| 38 | og:description long and cold (minor) | One line, no operator. Adapted: `nothing to install` instead of `works offline`, because of point 26. |
| 39 | Web gaps for Android and desktop (minor) | Route in static HTML; the button labelled by what it does. |
| 40 | Installed app after a link (minor) | Never the launch view; sheets dismissed; the override timeout. |
| 41 | iPad missing (minor) | iPad rows and decision 11. |
| 42 | Prompts stack up (minor) | Only the quiet row; the optional overlay at most once, never over the sheet. |
| 43 | Woodstock clip location (minor) | A separate item under decision 7. |

One more change came from the specs written since the first draft: the
arrival everywhere on this page is commute-model.md's `arrivalLabel`, the
timetable arrival, because v1 ignores realtime for arrivals. The review
suggested a fresh estimate where one exists; commute-model.md defers that.
