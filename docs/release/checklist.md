# Release checklist: owner-only inputs

Everything here is a **release blocker that only the owner can resolve**.
Development values are marked in config and must not ship. What is
deployed where is in [../state.md](../state.md#deployed-where).

**Woodstock by WhenBoat** (`com.whenboat.woodstock`), the water-shuttle
variant built from the same code, has its own section:
[Woodstock by WhenBoat](#woodstock-by-whenboat). Everything else here
(identity, data sources, legal pages, Cloudflare, policy) applies to it too.

**Owner only, never an agent:** every production deploy (API, ingest,
board, site), enabling live 511, and store submission. Merging a change
to `web/` into main deploys the board and the site
([Automatic deploys](#automatic-deploys)). Staging deploys and the advisory CLI against staging
or production also need the owner's Cloudflare login.

## Identity, contact and legal pages

- [ ] **Publisher legal name, postal address and jurisdiction.** Used in the
  privacy, terms and support pages. All three are set and live: the name
  (provisional) on `/privacy`, `/terms` and the site footer, the postal
  address with its ZIP code on `/privacy`, and governing law on `/terms`
  (California, with Alameda County courts, subject to mandatory consumer
  law where the rider lives). Every legal page reads "Last updated:
  December 6, 2026".
- [x] **Support email address:** `hello@whenboat.com`, filled in on `/privacy`, `/terms` and `/support`. The apps link to
  `whenboat.com/support`.
- [x] **`hello@whenboat.com` delivers.** Cloudflare Email Routing is on for
  the whenboat.com zone: one literal
  rule forwards `hello@` to your verified personal inbox, and the catch-all
  drops. Cloudflare added the MX and SPF records.
- [x] **No draft markers on the public pages.** The draft note and every
  visible `[OWNER: …]` placeholder are gone from
  `/privacy`, `/terms`, `/licenses`, `/support` (both sites) and the
  board's `/apps`; `site/e2e/pages.spec.ts` and `e2e/a11y.spec.ts` fail if
  one comes back. Each placeholder became final text that states only what
  is true, and the open question behind it is an item here:
  - `/privacy`, "Your choices and rights": a plain paragraph (no account,
    no server-side profile, settings stay on the device, location never
    sent, `hello@whenboat.com`). Any change to it is yours.
  - `/privacy`, Workers Logs: "turned off in WhenBoat's production
    configuration. If that changes, this page will say so first, with how
    long the logs are kept." **Open:** the [log retention](#policy-decisions)
    item below.
  - `/terms`, 511: "Realtime from 511 is not enabled in this release."
    **Open:** the [511.org realtime](#data-sources-and-names) item below.
  - `/licenses`, the horn, the logo and the travel-time method: the
    Pixabay and logo lines state the source without a bracket. **Open:** the
    logo and travel-table items below.
  - `/apps`: the App Store and Google Play links are set
    (`web/src/data/store-links.json`); whenboat.com links both apps on both
    stores ([site.md](../marketing/site.md#store-links)). Deploy the board
    and the site together so both show the same stores.
  - A page shows "Last updated" only when its front matter sets one
    (`/apps` sets none).
- [ ] **The legal pages name Woodstock.** `/privacy`, `/terms` and
  `/licenses` cover Woodstock by WhenBoat (iPhone, iPad, Android);
  `/support` doesn't mention it, though Woodstock's settings link to all
  four (and its store listings do too). Decide whether `/support` should.
  Woodstock collects and sends the same data, so nothing else on the
  pages changes ([../privacy/inventory.md](../privacy/inventory.md#woodstock-by-whenboat)).
- [ ] **Any change to `/privacy` or `/terms`** is yours. `/licenses` and
  `/support` follow the public-files rule in `AGENTS.md` (data sources as
  plain facts). A change to any of the four needs a new "Last
  updated" date.

## Data sources and names

Two sources are the operator's own published GTFS feed:
San Francisco Bay Ferry's (`https://gtfs.sanfranciscobayferry.com/gtfs.zip`)
and Golden Gate Ferry's
(`https://realtime.goldengate.org/gtfsstatic/GTFSTransitData.zip`), fetched
by the daily import and bundled in each app and on both websites. Angel
Island Tiburon Ferry and Treasure Island Ferry publish no feed: their posted
schedules are transcribed by hand (`service/src/regions/transcribed/`;
[../data-pipeline.md](../data-pipeline.md), "Transcribed timetables").

- [x] **Attribution wording.** Everything rider-facing uses one wording per
  operator, **"Timetable data from San Francisco Bay Ferry."** and
  **"Timetable data from Golden Gate Ferry."** (the service manifest in
  `service/src/regions/sfbay.ts`, the board's footer, whenboat.com's
  footer, `/licenses`, `/terms` and the apps' snapshot sidecars). The two
  transcribed operators use **"Timetable data from Angel Island Tiburon
  Ferry."** and **"Timetable data from Treasure Island Ferry."** (`sfbay.ts`).
- [ ] **Golden Gate Ferry: what is still open.** The operator is in WhenBoat
  with a set schedule, the attribution "Timetable data from Golden Gate
  Ferry.", no logos and never 511's copy. It is enabled in one commit that
  can be reverted alone ("Golden Gate Ferry: on in staging and
  production"), live on the production API and bundled in the apps
  ([../state.md](../state.md#coverage)). Merging or deploying publishes
  no new operator: production's import is the GitHub Actions job on
  `main`, and its nightly run holds a new operator back until it is run by
  hand with `add_sources`
  ([../data-pipeline.md](../data-pipeline.md), "Sources a deployment sees",
  "A new operator waits for a deliberate run" and "Before production").
  What is yours:
  - **The old betas.** **TestFlight betas 1 and 2 misread a two-operator
    timetable** (there is no `/v2`). No crash and no wrong sailing time.
    But from Golden Gate's last date (2027-01-11) its pairs read "No boats
    today" instead of "Timetable expired", and with the location estimate
    on, "Leave here by" for a Golden Gate boat is worked out to San
    Francisco Bay Ferry's gates and can be minutes late. Accept that, or
    expire those builds. The full list is under "Before production", item
    1.
  - **Store listings:** paste the changed description and reviewer notes
    from [store-worksheet.md](store-worksheet.md#listing-copy).
  - **Before 2027-01-11:** look for the District's next feed, or read its
    current card and move `standingSchedule.through`
    ([../operations.md](../operations.md#operators-and-standing-schedules)).
    `/health` turns `degraded` a week before. Done in time, the old betas'
    "No boats today" never shows.
  - **To turn it off:** revert the commit on `main`. It takes effect at
    the next nightly import or a dispatch, with no deploy. Riders' saved
    Golden Gate routes are cleared and don't come back.
- [ ] **511.org realtime.** Off in production. Turning it on is your call.
  Staging polls 511 with the token in its
  `API_KEY_511_NONPROD` secret (no client reads staging). Production polls
  only with `API_KEY_511`, which isn't set. Before production polls, either
  give it a different token from staging's, or stop staging (delete its
  `API_KEY_511_NONPROD`) or lower staging's `REALTIME_MAX_CALLS_PER_HOUR`
  so the two caps add up to 60 or less: both polling on one token at
  40 calls/hour each is 80 calls/hour, over 511's 60 per token
  ([../data-pipeline.md](../data-pipeline.md#budget-arithmetic)). SF Bay
  Ferry's 511 operator ID is `SB` (511's own operator lists, checked
  2026-12-08). Realtime stays off until you turn it on.
  **Before enabling it**, every surface that shows a 511-derived value (an
  estimate, a cancellation or skip, an operator alert) needs the line
  "data provided by 511.org", linked to 511.org, next to it. No surface
  shows it, because none shows 511 data; it is an engine string
  on every platform ([../data-pipeline.md](../data-pipeline.md#511-requests)).
  **Before enabling it**, rename the apps' `live estimates` footnote: the
  answer panel draws boat progress, and the word `live` must never sit
  under a moving boat (motion spec §10.3, owner question 9; a WhenBoatKit
  source check, `TrackSourceChecks`, holds this line and that word together).
- [ ] **Swiftly.** Swiftly is used only for live boat positions (`/vessels`,
  `SWIFTLY_API_KEY` on the ingest Worker); live operator alerts reach
  riders only once 511 is on. Until then the only advisories are the ones you
  write with `npm run advisory` ([../domain/advisories.md](../domain/advisories.md)).
- [x] **Open Waters.** Golden Gate Ferry's boats in `/vessels` need
  `OPENWATERS_TOKEN` on the ingest Worker, per environment
  (`wrangler secret put OPENWATERS_TOKEN -c wrangler.ingest.jsonc --env <env>`).
  One token serves staging and production: each asks at most once a minute.
  AISHub, which hears the boats there, leaves Open Waters on January 1, 2027.
  From then the boats show only when another receiver hears them
  ([data-pipeline.md](../data-pipeline.md#boats-known-by-ais)).
- [ ] **Travel-time table: take it out of beta.** It shipped with
  `npm run travel -- ship --field-checks-open`: every automated check
  passed except one bike-route sample (`service/travel/graph-exceptions.json`
  holds it and its reason), and the field checks are open (the sidecar's
  `fieldChecksOpen` lists them). To finish it:
  - time at least 30 walks and 10 drives (half of the drives at peak),
    covering every terminal, into `service/travel/ground-truth.json`. That
    includes Larkspur, Sausalito, Tiburon, Angel Island (walks only:
    time one down from the summit, since the table knows no hills) and
    Golden Gate Ferry's Gates B and C at the Ferry Building;
  - place the five unplaced landmarks (the fifth is Larkspur Landing, over
    the footbridge), and set the two placeholder ranges
    marked `rangeToSet`, in `service/travel/landmarks.json`;
  - set the access minutes (drop-off, park and walk, approach and crossing
    delays; all placeholders), and confirm the choices beyond the spec
    listed in [../data-pipeline.md](../data-pipeline.md) "Travel-time
    table" (among them San Francisco's gate walks);
  - then run `npm run travel -- validate` and `npm run travel -- ship`
    without the flag.

  The method is public with the repository: the build script
  (`service/tools/travel-table.ts`), the GraphHopper configuration and the
  custom models (`service/travel/`). The whole table is offered at
  `/licenses#travel`.
- [ ] **Logo.** Record who made the mark (`web/brand/PROVENANCE.md`).
- [ ] **"Woodstock" name.** The store name is **"Woodstock by WhenBoat"**
  (home-screen name "Woodstock"). The name is the shuttle boat's (MV Woodstock); whenboat.com
  shows "Meet Woodstock by WhenBoat.", and the advisory example text uses
  it only as the boat's name. Still yours before submission: reserving the
  name in App Store Connect (app names must be unique there) and Play
  Console.
- [ ] **No operator endorsement.** Store text and the sites say WhenBoat is
  independent. Don't use operator logos. Woodstock's About says `Not
  affiliated with San Francisco Bay Ferry.` right next to the attribution.

## Apple: signing, App IDs and capabilities

- [x] **Team ID** (`WB_TEAM_ID = TR92W3L8CQ`) and **bundle prefix**
  (`WB_BUNDLE_PREFIX = com.whenboat`) are set in `apple/Config/Base.xcconfig`.
- [ ] **Register the App IDs and capabilities** on developer.apple.com →
  Identifiers (or Xcode → each target → Signing & Capabilities), then let
  Xcode regenerate the profiles. For the Mac, the Mac App Store and
  Developer ID profiles must include the same group.

  | App ID | Platforms | Capabilities |
  |---|---|---|
  | `com.whenboat.app` | iOS, iPadOS, macOS (one universal App ID) | **App Groups** `group.com.whenboat.shared` (iOS **and** macOS); **Time Sensitive Notifications** (iOS); **Push Notifications** (route alerts); on the Mac also App Sandbox + outgoing connections, Hardened Runtime on |
  | `com.whenboat.app.widgets` | iOS, iPadOS, **macOS** | **App Groups** `group.com.whenboat.shared` (iOS **and** macOS, so the Mac widgets read the app's store); App Sandbox on the Mac |
  | `com.whenboat.app.watchkitapp` | watchOS | **App Groups** `group.com.whenboat.watch` |
  | `com.whenboat.app.watchkitapp.complications` | watchOS | **App Groups** `group.com.whenboat.watch` |
  | `com.whenboat.uitests` | iOS (development only) | none |
  | `com.whenboat.woodstock` (Woodstock) | iOS, iPadOS | **App Groups** `group.com.whenboat.woodstock`; **Time Sensitive Notifications**; **Push Notifications** (route alerts) |
  | `com.whenboat.woodstock.widgets` (Woodstock) | iOS, iPadOS | **App Groups** `group.com.whenboat.woodstock` |
  | `com.whenboat.woodstock.uitests` (Woodstock) | iOS (development only) | none |

  Nothing else needs a capability: Live Activities are an Info.plist key,
  App Intents need no SiriKit entitlement, and background
  fetch is an Info.plist mode. Woodstock has no Live Activities key, no URL
  scheme and no associated domains; its background refresh
  (`com.whenboat.woodstock.refresh`) is an Info.plist entry. Details:
  [../platforms/apple.md](../platforms/apple.md#capabilities-the-owner-must-enable-release-checklist).
- [x] **Distribution signing**: an App Store Connect API key
  with the Admin role signs and uploads through Xcode's cloud signing
  ([ship-a-build.md](ship-a-build.md)). Its values live in
  `.private/release.env`, never in git.
- [ ] **Developer ID certificate**, only if the Mac app is ever
  distributed outside the store.
- [ ] **CI release signing**: for releases from GitHub, the API key goes
  in the `release` and `release-production` environments' secrets; the
  Developer ID `.p12`, the Sparkle key and the optional Apple Distribution
  `.p12` go in `release` only ([ci-release.md](ci-release.md#the-secrets)).

## Android: signing and Play

- [x] **`applicationId`** is `com.whenboat.app` (`android/gradle.properties`).
  Woodstock's flavor is `com.whenboat.woodstock`
  (`woodstock.applicationId` in the same file), label `Woodstock`.
- [x] **Upload keystore**, kept outside git: the gitignored
  `android/keystore.properties` names it, and its password is in the
  owner's Keychain. Bundles: [ship-a-build.md](ship-a-build.md#6-google-play).
  Play App Signing holds the app signing key (Play Console → App
  integrity shows it; the repo can't).
- [ ] **An offline backup of the upload key**, kept by the owner.
- [ ] **Play declarations:** the exact-alarm use (`SCHEDULE_EXACT_ALARM`,
  rider-requested leave alerts; the app falls back to inexact alarms and
  says so) and `POST_PROMOTED_NOTIFICATIONS` (Android 16 Live Updates, the
  leave countdown). Woodstock declares the exact-alarm use too, but not
  `POST_PROMOTED_NOTIFICATIONS`: its manifest removes it.
- [ ] **Verified app links (App Links), when share links ship.** v1 claims
  none: the manifest has no `autoVerify` filter, because no host serves
  `/.well-known/assetlinks.json` or the paths it used to claim. To bring
  them back ([share-links.md](../domain/share-links.md#app-links-recommended)):
  decide the link host (whenboat.app is recommended), publish its
  `assetlinks.json` with the upload and app-signing certificate
  fingerprints, then add the filter. `service/test/unit/config.test.ts`
  refuses the filter until that file is in the web sources. Woodstock
  claims no links, so it needs no entry there.

## Cloudflare: account, zones and routes

- [x] **Alternative domains**: `whenstheboat.com` and
  `whenistheboat.com`, the long form of the name, each with `www`. Both
  zones are on the owner's account and redirect permanently to
  `https://whenboat.com`, keeping the path, with a zone redirect rule (no
  Worker). They are not canonical and nothing links to them.

- [ ] **Domains.** API `api.whenboat.com`, departure
  board `whenboat.app`, marketing, legal and support pages `whenboat.com`
  (and `www.whenboat.com`). Both domains are registered through Cloudflare
  and their zones are on your account.
- [ ] **Production Workers.** The zones for `whenboat.com` and
  `whenboat.app` exist. The first production deploy of each Worker creates
  its custom domain from these routes:
  - `service/wrangler.api.jsonc` → `whenboat-api-production` on
    `api.whenboat.com` (`workers_dev: false`). **Deployed.**
  - `web/wrangler.jsonc` → `whenboat-web` on `whenboat.app`. **Deployed.**
  - `web/wrangler.site.jsonc` → `whenboat-site` on `whenboat.com` and
    `www.whenboat.com`. **Deployed.** Its home page clock runs on the visitor's real time from the bundled
    timetable, which covers service days up to **2027-02-28**. Before
    then, run `make bundle-timetable`, rebuild (`npm run build:site`) and
    redeploy, or from that day every visitor's hero reads `Timetable
    expired`. The site build warns six weeks ahead
    ([../marketing/site.md](../marketing/site.md)).
  - `service/wrangler.ingest.jsonc` → `whenboat-ingest-production` (cron
    only, no route). **Deployed.**
  - **The private beta sign-up.** **Deployed**: the D1
    migration applied to `whenboat-beta`, then whenboat.com and the board
    (`/privacy` is shared and gained a "Beta sign-up" section). Enabling
    Email Sending for whenboat.com and a real welcome email have not been
    checked ([../marketing/beta-signup.md](../marketing/beta-signup.md), "Owner
    steps").

  The values are set in `apple/Config/Base.xcconfig` (`WB_API_BASE`,
  `WB_SITE_BASE`), `android/gradle.properties` (`whenboat.apiBase.release`,
  `whenboat.webHost`), `web/src/data/domains.json` and the OpenAPI
  `servers`. Change them together: `service/test/unit/config.test.ts` fails
  when any of them drift apart.
- [ ] **Resources:** the production R2 bucket exists and is seeded with
  the real feed; the daily import's GitHub secrets are set and a run
  succeeded. The staging bucket is seeded from a local import of the real feeds (`sfbay-8a802553`, uploaded with
  `wrangler r2 object put`, pointer last); the staging ingest Worker is
  deployed and polls 511 with `API_KEY_511_NONPROD`, and the staging API
  Worker is deployed. The full list: R2 buckets `whenboat-data-staging` and
  `whenboat-data-production`, Analytics Engine datasets
  `whenboat_telemetry_staging` and `whenboat_telemetry_production`, and the
  staging Workers (on workers.dev).
- [ ] **Production R2 checks** (need your account): conditional writes
  (`onlyIf`) and the publish/rollback flow against real R2, which have run
  only in workerd and against a memory store.

## Store listings (needs your approval to submit)

- [ ] **Seller name, tax form:** owner-private, kept outside git (`.private/`).
- [x] **TestFlight.** Internal group "Team" (the owner) and an
  external group "Public beta" in both apps. Build 1 of WhenBoat iOS and
  macOS and Woodstock iOS went to Beta App Review; later builds followed
  ([testflight.md](testflight.md#status)). Public links, which work
  once a build is approved: WhenBoat
  https://testflight.apple.com/join/ZcWqUUXm, Woodstock
  https://testflight.apple.com/join/QN61Fvu9.

- [ ] **App Store Connect listing:** description, keywords and category
  from [store-worksheet.md](store-worksheet.md); privacy policy URL
  `https://whenboat.com/privacy`, support URL `https://whenboat.com/support`;
  Apple's Standard EULA.
- [ ] **Google Play listing:** the same copy, the privacy policy URL, the
  content rating questionnaire and the target audience.
- [ ] **App Privacy answers** and **Play Data safety answers**, per the
  worksheet.
- [ ] **Store screenshots.** The checked-in ones use demo data, show the
  `Demo timetable` marker and a few are stale
  ([../testing.md](../testing.md#screenshots)). Re-shoot on the production
  timetable before submission. There is no Mac screenshot (it needs
  Screen Recording permission on your Mac).
- [ ] **Reviewer notes**, including how to see data without a commute: the
  app opens straight into browsing.

## Checks only hardware or your accounts can do

Record each result in [../testing.md](../testing.md).

- [ ] **The horn on real devices:** iPhone, an Android phone and the Apple
  Watch haptic, with the device locked and the app in the background,
  silent mode off and on, and under Focus / Do Not Disturb.
- [ ] **Real Lock Screen placement:** the Lock Screen accessories and the
  Live Activity on an iPhone, the Android live countdown and its chip on a
  locked phone.
- [ ] **TalkBack and VoiceOver** used by a person on hardware.
- [ ] **Android Doze and a real reboot** on hardware: inexact alerts, the
  idle backup alarm, re-arming after `BOOT_COMPLETED`.
- [ ] **Live 511** against the real feed (once you turn 511 on).
- [ ] **The advisory CLI against staging and production**
  (`npm run advisory -- … --env staging|production`), which writes to
  remote R2 under your login. Only `--env local` and the directory store
  have been exercised.
- [ ] **Release builds against `https://api.whenboat.com`**. (Android
  claims no App Links in v1.)

## Policy decisions

- [x] **Telemetry default.** No telemetry in v1. No v1 app or site sends route counts or shows the switch;
  each platform keeps the code behind a build-time flag that is off
  ([../privacy/telemetry.md](../privacy/telemetry.md#status-not-in-v1)). The
  store answers are "Data Not Collected" / "No data collected"
  ([store-worksheet.md](store-worksheet.md#apple-app-privacy-nutrition-label)).
  If a version brings it back, it is opt-in only (off until the rider
  turns it on); before that build ships, update the privacy policy, the
  inventory and the store answers, and confirm the geo precision
  (`TELEMETRY_GEO_PRECISION=city|region|country`) then.
- [ ] **Log retention.** Decide whether Workers Logs are enabled and for
  how long, then state it in the privacy policy.
- [ ] **Analytics Engine retention.** Check Cloudflare's current documented
  retention and state it.
- [x] **License for this repository's source.** Apache-2.0: `LICENSE`, with the carve-outs in `NOTICE` and
  `TRADEMARKS.md` ([open-source.md](open-source.md#license-structure)).

## Product decisions still open

These are the owner's; the builds record what exists.

- [ ] **Driver defaults (provisional)**:
  [../domain/travel-time.md](../domain/travel-time.md#owner-questions-driver-defaults).
  Before release: all three platforms released together, with the
  rebuilt travel table (`TRAVEL_VERSION` 7). Open: time a trip at each
  terminal whose parking is provisional (D4), paid-parking days at
  Seaplane (D6), and a driver who only browses (D7).
- [ ] Route caption wording: `EVENING · AUTOMATIC` vs `EVENING · FROM`.
  The commute model's captions (`NEAR YOU · FROM` and the rest,
  [../domain/commute-model.md](../domain/commute-model.md#captions-engine-strings))
  replaced these on the main screen; the old ones remain only on the
  legacy commute path.
- [ ] Plan-ahead ([../design/studies/plan-ahead/spec-draft.md](../design/studies/plan-ahead/spec-draft.md) is a draft).
- [ ] Masthead: wordmark or icon only.
- [ ] Live Activity (iOS) and Live Update (Android) lifecycle differences:
  iOS starts within 8 hours and offers Show on Lock Screen without an
  alert; Android starts 3 hours before leave-by, for the soonest alert only.
- [ ] Demo-marker placement.
- [ ] Dropping `to …` from the widgets.
- [ ] Whether a `NO_SERVICE` advisory should affect answers (it is a
  banner only).
- [ ] The shared wording: alternatives `Use the 6:05 PM
  ferry` (`… tomorrow`, `… on Mon`, `… on Mon Dec 14`) and the timetable's
  date lines `No boats today|tomorrow|on Sat|on Mon Dec 14` and `No
  verified timetable for today|tomorrow|Thu|Fri Dec 25 yet`.
- [ ] A boat that leaves early (now at or past a fresh earlier estimate)
  ends its reminder silently, with no new message (the reconcile spec).
- [ ] Glanceable surfaces show no ferry line outside leave states, so the
  Lock Screen and small widget no longer show tomorrow's dayless `7:10
  ferry` under `No more boats today`.
- [ ] One-way pairs: with per-pair date status, Main Street Alameda → San
  Francisco reads `No boats today` every weekday, and Oakland → Main Street,
  Main Street ↔ South San Francisco and Oakland ↔ South San Francisco on
  weekends. All are offered in the terminal picker; hiding them on such
  days would be a separate decision.

## Woodstock by WhenBoat

The water-shuttle variant ([../design/woodstock.md](../design/woodstock.md)),
built for iPhone, iPad and Android phones from the same engine,
fixtures, timetable snapshot, API and shared code. What ran where:
[../testing.md](../testing.md#woodstock-by-whenboat).

- [x] **Identifiers in the builds.** Store name `Woodstock by WhenBoat`,
  home-screen name `Woodstock`. Apple: `com.whenboat.woodstock` and
  `com.whenboat.woodstock.widgets`, App Group `group.com.whenboat.woodstock`
  (its own, so nothing is shared with WhenBoat's store). Android:
  `com.whenboat.woodstock`. The name is accepted ([above](#data-sources-and-names)).
- [ ] **Register Woodstock's App IDs** (the Woodstock rows in the Apple
  table above) before any signed device or release build. Woodstock has
  run only on simulators and emulators.
- [ ] **Version numbers.** Woodstock uses WhenBoat's: Apple
  `MARKETING_VERSION` and Android `versionName`, with one build number
  shared by both stores (`CURRENT_PROJECT_VERSION` in `apple/project.yml`,
  `versionCode` in `android/app/build.gradle.kts`).
  [state.md](../state.md#at-a-glance) has the current values
  ([ship-a-build.md](ship-a-build.md#2-bump-the-build-numbers),
  [ci-release.md](ci-release.md#tags-and-numbers)).
  Decide whether it keeps them or gets its own.
- [ ] **Android signing.** Both flavors read the same
  `android/keystore.properties`. Decide whether Woodstock uses the same
  upload key, and enroll it in Play App Signing as its own app.
- [ ] **Store listings** for Woodstock as its own app in App Store Connect
  and Play Console: the name, subtitle, description and keywords,
  reviewer notes and the screenshots list in
  [store-worksheet.md](store-worksheet.md#woodstock-by-whenboat). The
  privacy answers are WhenBoat's. Play icon:
  `android/store/woodstock/play-icon-512.png` (generated by `make assets`).
- [ ] **Telemetry and the user agent** (only if route counts come back; v1
  sends none). Woodstock's anonymous route counts would look exactly like
  WhenBoat's (`platform` `ios` or `android`, `source` `browse`, or
  `reminder` on Android; the shuttle's two directions only), so the server
  couldn't tell the apps apart. Android sends WhenBoat's user agent
  (`WhenBoat-Android/<version>`); Apple sends the system's default. Decide
  whether Woodstock should identify itself (an additive change to the
  telemetry contract).

Product decisions that are the owner's (the builds keep the engine's
wording and the shared behaviour):

- [ ] The noun `ferry` for the shuttle, in engine strings (`5:26 ferry`,
  `Time to leave for the ferry`) and in the widget gallery copy (`Leave for
  the ferry`).
- [ ] Light or dark by default. Woodstock follows the system setting.
- [ ] Mondays and other no-service days. Woodstock (Apple and Android)
  shows tomorrow's first boats under `No boats today`, each with `tomorrow`
  under its time (the shared row rule; WhenBoat shows the shuttle the same
  way). Study D draws no rows.
- [ ] Default dock times and margin before the rider sets any: WhenBoat's
  browse defaults (10 min to each dock, 5 min margin). The study's
  8 + 2 appear only in demo mode.
- [ ] Attribution in About only (`Timetable data from San Francisco Bay
  Ferry.` next to `Not affiliated with San Francisco Bay Ferry.`): the
  approved footer drops WhenBoat's operator segment.
- [ ] Dock labels in notification bodies: **owner to approve the
  approach.** Built 2026-12-09 on branch `store-app-fixes`, app-side: both
  apps plan the reminder on a board whose terminals carry the dock labels
  as short names, so the alert card and the leave alert say `Alameda
  Landing` / `Jack London Square`. No fixture case and no engine change,
  which is not the route the store worksheet asked for (design/woodstock.md,
  "Dock labels" and "Pending owner decisions").
- [ ] Apple, from AX1 text sizes up: where the direction switch's halves
  stack, VoiceOver gets a tab row of the two halves instead of the
  segmented control (the spec allows either).
- [ ] Optional taste check on the icon: the iOS dark variant is the same
  opaque navy tile, and the tinted variant a white boat over a `#8C8C8C`
  sea.

Not built:

- [ ] **The ride line** (`7 min ride`, in study D's route block). It needs
  an engine ride label pinned in `service/fixtures` and implemented in
  TypeScript, Swift and Kotlin before either app can show it
  ([../design/woodstock.md](../design/woodstock.md#ride-line)). Woodstock
  leaves it out on both platforms until then.

On hardware (record each in [../testing.md](../testing.md)):

- [ ] The horn from a Woodstock leave alert on an iPhone and an Android
  phone (locked, silent mode off and on, under Focus / Do Not Disturb).
- [ ] VoiceOver on the direction switch at the default size and from AX1
  (`Selected`, `1 of 2`, `Tab`); TalkBack on a physical phone (it was run
  on the emulator only).
- [ ] The Lock Screen inline accessory (no test places it), Android 10–11
  widget sizing, and a release build of each app on a device.
- [ ] The widgets' big number on Android 10–14: on an API 29–34 emulator or
  phone, place the small and the medium widget and look at `4:05` and
  `10:45` at font scale 1.0 and at the largest font size. Every digit must
  be whole at both edges (these versions put half the tracking outside the
  first and last glyph; the fix widens TextView's clip with a transparent
  8 px shadow, which is modelled in `WidgetNumberClipTest` but has never
  been seen on such a runtime; `docs/platforms/android.md`). Record the
  device, API level and result here.
- [ ] Owner decision, all three platforms: the full timetable's times have
  no day period (`7:10, 8:40, 4:35, 5:20 …`), so a full-day list doesn't
  show where morning ends (screen readers do hear AM/PM). Accept it, or add
  an engine-provided cue (an AM/PM divider, or a day period on the first
  row after noon), defined in `service/fixtures/build.mjs` first. Nothing
  platform-only.

## Engineering blockers

Not owner inputs, but they block a release:

- [ ] **In-app third-party notices.** `/licenses` names the Android
  app's Apache-2.0 components and Arimo (OFL 1.1). The Android apps show
  both license texts in Settings → Open-source licenses, from the APK
  (`assets/licenses/`), and link to the page from there. Still open:
  `/licenses` says Android's row links to the page (it opens the texts
  first), and whether the Apple apps (no third-party code) show anything
  beyond their link.
- [ ] **Stale screenshots** listed in [../testing.md](../testing.md#screenshots).
- [ ] **Fixture gaps** that only some implementations check belong in
  `service/fixtures/build.mjs` so every client runs them. What's left is in
  [../testing.md](../testing.md#shared-spec-golden-fixtures). One is a
  decision first: the delivery `show` body when the board doesn't list the
  sailing, where the three engines differ.

## Secrets (set in CI or `wrangler secret put`; never in git)

| Secret | Where |
|---|---|
| `API_KEY_511` | `whenboat-ingest` production Worker (only once you turn 511 on) |
| `API_KEY_511_NONPROD` | `whenboat-ingest` staging and other environments (511's quota is per token) |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `R2_BUCKET` | GitHub Actions, for the import job if the fallback is used. Use a bucket-scoped token. |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub environment `production`, for `web-deploy.yml` ([Automatic deploys](#automatic-deploys)) |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (staging Workers only) | GitHub environment `preview`, for `preview.yml` and `preview-cleanup.yml` ([Pull request previews](#pull-request-previews)) |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_EMAIL_TOKEN` | Your own shell only, for the beta scripts (`web/site/scripts/beta-*.mjs`): an API token with **Email Sending Write**. Never in git or CI ([../marketing/beta-signup.md](../marketing/beta-signup.md)). The Worker's welcome needs no key (the `send_email` binding). |
| App Store Connect API key (key id, issuer id, `.p8`) | The owner's Mac: `.private/release.env` and `~/.appstoreconnect/private_keys/` ([ship-a-build.md](ship-a-build.md)). CI uploads use their own copies in the `release` environment (below). |
| Android upload keystore + passwords | The owner's Mac: the gitignored `android/keystore.properties` and the Keychain. CI uploads use their own copies in the `release` environment (below). |
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8_BASE64` | GitHub environments `release` and `release-production`, for the release workflow (not set; [ci-release.md](ci-release.md#the-secrets)) |
| `APPLE_DIST_CERT_P12_BASE64`, `APPLE_DIST_CERT_PASSWORD` | GitHub environment `release`, optional, for the release workflow (not set; [ci-release.md](ci-release.md#the-secrets)) |
| `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD`, `PLAY_SERVICE_ACCOUNT_JSON` | GitHub environment `release` (`PLAY_SERVICE_ACCOUNT_JSON` also in `release-production`), for the release workflow (not set; [ci-release.md](ci-release.md#the-secrets)) |
| `MAC_DEVELOPER_ID_P12_BASE64`, `MAC_DEVELOPER_ID_P12_PASSWORD`, `SPARKLE_ED_PRIVATE_KEY` | GitHub environment `release`, for the Mac direct build in the release workflow (not set; [ci-release.md](ci-release.md#the-secrets)) |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (R2 write on `whenboat-downloads`) | GitHub environment `release-production` (separate from `web-deploy.yml`'s token in `production`), for publishing the DMG and appcast (not set; [ci-release.md](ci-release.md#the-secrets)) |

## Automatic deploys

`.github/workflows/web-deploy.yml` deploys whenboat.app (`whenboat-web`)
and whenboat.com (`whenboat-site`) after the `web` workflow passes on a
push to main. A run deploys the commit `web` tested unless a later commit
on main changes the `web` workflow's push paths, in which case that
commit's run deploys. A change elsewhere in the repository deploys nothing
and never holds back an earlier web change. The comparison happens when
the run starts. If the later web change fails its checks, nothing new
deploys until main's web checks pass again. It builds
both sites before deploying either, deploys the board first, and runs one
deploy at a time. Actions → web-deploy → Run workflow on `main` deploys
main by hand, once a passing `web` run on main has tested the same web
files. The
job doesn't apply D1 migrations; run those yourself, from `web/`, before
merging a change that needs one:

```bash
npx wrangler d1 migrations apply whenboat-beta --remote -c wrangler.site.jsonc --env production
```

It reads two secrets from the GitHub environment `production`:

- `CLOUDFLARE_ACCOUNT_ID`: the account id from the Workers overview page.
- `CLOUDFLARE_API_TOKEN`: an account API token with **Workers Scripts:
  Edit**, limited to this account, plus **Workers Routes: Edit** on the
  `whenboat.app` and `whenboat.com` zones (the custom domains). Where the
  dashboard offers Worker-level scope, limit it to `whenboat-web` and
  `whenboat-site` with the Editor role.

In the environment's settings, limit deployment branches to `main`.
Without the secrets the job fails at "Deploy whenboat.app" before changing
anything. If the board deploys and the site doesn't, re-run the job; it
redeploys both while no newer web change is on main. If one is, that
change's passing `web` run deploys both, or roll the board back. Rolling back works as
for the API: `npx wrangler rollback -c wrangler.jsonc --env production` (or
`-c wrangler.site.jsonc`) from `web/`.

## Pull request previews

`.github/workflows/preview.yml` gives each pull request that touches the
board or the API a preview of both, linked from one comment on the pull
request and updated on every push:

- **API:** `pr-<number>-whenboat-api-staging.<subdomain>.workers.dev`, a
  [Worker Preview](https://developers.cloudflare.com/workers/previews/)
  of `whenboat-api-staging`. Its settings are the `previews` block of
  `env.staging` in `service/wrangler.api.jsonc`: staging's bucket
  (`whenboat-data-staging`) and staging's sources, no telemetry.
- **Board:** `pr-<number>-whenboat-web-staging.<subdomain>.workers.dev`, a
  Worker Preview of `whenboat-web-staging`, built with `PUBLIC_API_BASE`
  set to the API preview.

`preview-cleanup.yml` deletes both when the pull request closes, merged or
not. A pull request that closes with merge conflicts starts no
workflow: run `preview-cleanup` by hand with its number. Production Workers, production data and whenboat.com are never
touched; `test/unit/config.test.ts` in `service/` checks the bucket and
the Worker names. The first preview creates the `whenboat-api-staging`
Worker if it doesn't exist.

Only branches of this repository get previews. Pull requests from forks
and from Dependabot get none, because the token would run their code. To
preview a fork's change, read the diff, push its commits to a branch here
and open a pull request from that branch.

Preview URLs are public and carry `X-Robots-Tag: noindex`. A Worker keeps
at most 100 Previews on the free plan and 500 on a paid plan. Delete one by
hand from `service/`:

```bash
npx wrangler preview delete -c wrangler.api.jsonc --worker-name whenboat-web-staging --name pr-123 --skip-confirmation
```

### Set it up

1. Create a Cloudflare account API token limited to this account with
   **Workers Scripts: Edit**. Where the dashboard offers Worker-level
   scope, limit it to `whenboat-api-staging` and `whenboat-web-staging`.
   Don't reuse the `production` environment's token.
2. In GitHub, Settings → Environments, create the environment `preview`.
   Leave deployment branches unrestricted (pull request runs are not on a
   named branch) and add no required reviewers, or every push waits.
3. Add its secrets `CLOUDFLARE_API_TOKEN` (step 1) and
   `CLOUDFLARE_ACCOUNT_ID`.
4. Push a change under `web/` or `service/src/` on a branch and open a
   pull request. If the run fails with "no active Preview URLs", run
   `npm run deploy:staging` in `web/` once, which applies
   `preview_urls: true` to the staging Worker.

Without the secrets, both workflows pass with a warning and create no
preview.

### Secrets in previews

Worker secrets never go through GitHub. A Preview doesn't inherit the
staging Worker's secrets; it gets the Previews base config's, which apply
to Previews created after they are set. For the API's `SWIFTLY_API_KEY`
(`/vessels`), from `service/`:

```bash
npx wrangler preview base-config secret put SWIFTLY_API_KEY -c wrangler.api.jsonc --env staging
npx wrangler preview secret put SWIFTLY_API_KEY -c wrangler.api.jsonc --env staging --name pr-123   # an existing preview
```

Without it, `/vessels` in a preview answers `off`. Swiftly allows 180
requests per 15 minutes per key, and each preview fetches from Swiftly on
its own, so give previews a key other than production's.
