# Release checklist: owner-only inputs

Everything here is a **release blocker that only the owner can resolve**.
Development values are clearly marked in config and must not ship. Last
reviewed 2026-12-06 against the builds and
[../testing.md](../testing.md).

**Still pending owner authorization, and not done by any agent:**
production deploys (API, ingest, board, site), enabling live 511, and
store submission. Staging deploys and the advisory CLI against staging or
production also need the owner's Cloudflare login.

## Identity, contact and legal pages

- [ ] **Publisher legal name, postal address and jurisdiction.** Used in the
  privacy, terms and support pages.
- [ ] **Support email address.** Used on `/privacy`, `/terms` and
  `/support`; the apps link to `whenboat.com/support`.
- [ ] **Fill every `[OWNER: …]` placeholder** in the legal and support
  pages (they ship to riders as written):
  - `web/src/pages/privacy.md`: legal name, postal address, support email
    (twice), the GDPR / US state-law paragraph, the Workers Logs sentence,
    the publication date
  - `web/src/pages/terms.md`: legal name, governing law and jurisdiction,
    support email, the data-license confirmation, 511 authorization, the
    publication date
  - `web/src/pages/licenses.md`: the SF Bay Ferry license, the Pixabay
    horn license, ownership of (or the license for) the logo, the
    publication date
  - `web/src/pages/support.md`: support email, publication date
  - `web/src/pages/apps.astro`: the store URLs (in
    `web/src/data/store-links.json`)
  - `web/src/layouts/Legal.astro` and `web/site/layouts/Legal.astro`: the
    "Last updated" date
- [ ] **Effective dates** for the privacy and terms pages. No date is
  invented in the drafts.
- [ ] **Legal review** of every page marked "Draft — requires owner review".

## Data rights (verify before any public release)

- [ ] **SF Bay Ferry GTFS license.** Mobility Database lists it as Open
  Data Commons Attribution (ODC-By). This was **not verified on
  sfbayferry.com**, because the site blocks automated reads. Confirm the
  terms with the operator, including that the timetable snapshot may ship
  inside each app and on both websites.
- [ ] **Attribution wording.** Everything rider-facing uses one wording,
  **"Timetable data from San Francisco Bay Ferry."** (the service manifest
  in `service/src/regions/sfbay.ts`, the board's footer, whenboat.com's
  footer, `/licenses`, `/terms` and the apps' snapshot sidecars). Confirm
  that wording satisfies the license, or give the required one.
- [ ] **511.org realtime.** 511's terms allow non-commercial, non-automated
  personal use; redistribution needs **written MTC authorization**. Get it,
  then a token (`API_KEY_511`, and `API_KEY_511_NONPROD` for staging), and
  confirm SF Bay Ferry's 511 operator ID (Transitland says `SB`,
  unconfirmed). Realtime stays off until then; enabling it is your call.
- [ ] **Swiftly.** There is no Swiftly key and no Swiftly integration; live
  operator alerts reach riders only after 511 is authorized (or a Swiftly
  agreement and key exist). Until then the only advisories are the ones you
  write with `npm run advisory` ([../domain/advisories.md](../domain/advisories.md)).
- [ ] **Horn sound.** Confirm the Pixabay Content License on the item's page
  (ID 103003) at publication.
- [ ] **Logo.** Confirm ownership of, or the license for, the mark.
- [ ] **"Woodstock" name and trademark.** whenboat.com shows "Meet Woodstock
  by WhenBoat." and the design studies propose a Woodstock app (not built).
  Pick the name and clear "Woodstock" for trademark (it is also a
  well-known cartoon character and a festival). The advisory example text
  uses it only as the shuttle boat's name.
- [ ] **No operator endorsement.** Store text and the sites say WhenBoat is
  independent. Don't use operator logos.

## Apple: signing, App IDs and capabilities

- [x] **Team ID** (`WB_TEAM_ID = TR92W3L8CQ`) and **bundle prefix**
  (`WB_BUNDLE_PREFIX = com.whenboat`) are set in `apple/Config/Base.xcconfig`.
- [ ] **Register the App IDs and capabilities** on developer.apple.com →
  Identifiers (or Xcode → each target → Signing & Capabilities), then let
  Xcode regenerate the profiles. For the Mac, the Mac App Store and
  Developer ID profiles must include the same group.

  | App ID | Platforms | Capabilities |
  |---|---|---|
  | `com.whenboat.app` | iOS, iPadOS, macOS (one universal App ID) | **App Groups** `group.com.whenboat.shared` (iOS **and** macOS); **Time Sensitive Notifications** (iOS); on the Mac also App Sandbox + outgoing connections, Hardened Runtime on |
  | `com.whenboat.app.widgets` | iOS, iPadOS, **macOS** | **App Groups** `group.com.whenboat.shared` (iOS **and** macOS, so the Mac widgets read the app's store); App Sandbox on the Mac |
  | `com.whenboat.app.watchkitapp` | watchOS | **App Groups** `group.com.whenboat.watch` |
  | `com.whenboat.app.watchkitapp.complications` | watchOS | **App Groups** `group.com.whenboat.watch` |
  | `com.whenboat.uitests` | iOS (development only) | none |

  Nothing else needs a capability: Live Activities are an Info.plist key,
  there is no push, App Intents need no SiriKit entitlement, and background
  fetch is an Info.plist mode. Details:
  [../platforms/apple.md](../platforms/apple.md#capabilities-the-owner-must-enable-release-checklist).
- [ ] **Distribution signing**: an App Store Connect API key (or Xcode
  Cloud) for upload, and a Developer ID certificate if the Mac app is also
  distributed outside the store. Kept out of git.

## Android: signing and Play

- [x] **`applicationId`** is `com.whenboat.app` (`android/gradle.properties`,
  owner decision).
- [ ] **Upload keystore**, kept outside git (`android/keystore.properties`),
  and **Play App Signing** enrollment.
- [ ] **Play declarations:** the exact-alarm use (`SCHEDULE_EXACT_ALARM`,
  rider-requested leave alerts; the app falls back to inexact alarms and
  says so) and `POST_PROMOTED_NOTIFICATIONS` (Android 16 Live Updates, the
  leave countdown).
- [ ] **Which web host owns the verified app links** (`whenboat.webHost`,
  currently `whenboat.com`), and publish its `/.well-known/assetlinks.json`
  with the upload and app-signing certificate fingerprints.

## Cloudflare: account, zones and routes

- [ ] **Domains.** Decided (2026-12-06): API `api.whenboat.com`, departure
  board `whenboat.app`, marketing, legal and support pages `whenboat.com`
  (and `www.whenboat.com`). Buying the domains and setting up DNS is not
  done and needs your approval.
- [ ] **Zones on your Cloudflare account** for `whenboat.com` and
  `whenboat.app`. The first production deploy of each Worker creates its
  custom domain from these routes:
  - `service/wrangler.api.jsonc` → `whenboat-api-production` on
    `api.whenboat.com` (`workers_dev: false`)
  - `web/wrangler.jsonc` → `whenboat-web` on `whenboat.app`
  - `web/wrangler.site.jsonc` → `whenboat-site` on `whenboat.com` and
    `www.whenboat.com`
  - `service/wrangler.ingest.jsonc` → `whenboat-ingest-production` (cron
    only, no route)

  The values are set in `apple/Config/Base.xcconfig` (`WB_API_BASE`,
  `WB_SITE_BASE`), `android/gradle.properties` (`whenboat.apiBase.release`,
  `whenboat.webHost`), `web/src/data/domains.json` and the OpenAPI
  `servers`. Change them together: `service/test/unit/config.test.ts` fails
  when any of them drift apart.
- [ ] **Resources:** R2 buckets `whenboat-data-staging` and
  `whenboat-data-production`, Analytics Engine datasets
  `whenboat_telemetry_staging` and `whenboat_telemetry_production`, and the
  staging Workers (on workers.dev).
- [ ] **Production R2 checks** (need your account): conditional writes
  (`onlyIf`) and the publish/rollback flow against real R2, which so far
  ran only in workerd and against a memory store.

## Store listings (needs your approval to submit)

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
  timetable before submission. There is no Mac screenshot yet (it needs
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
- [ ] **Live 511** against the real feed (after MTC authorization).
- [ ] **The advisory CLI against staging and production**
  (`npm run advisory -- … --env staging|production`), which writes to
  remote R2 under your login. Only `--env local` and the directory store
  have been exercised.
- [ ] **Release builds against `https://api.whenboat.com`** once it is
  deployed, and App Links on `whenboat.com`.

## Policy decisions

- [ ] **Telemetry default.** Currently *on*, with a toggle; GPC is honored
  on the web. Confirm, or switch to opt-in. Confirm the geo precision
  (`TELEMETRY_GEO_PRECISION=city|region|country`).
- [ ] **Log retention.** Decide whether Workers Logs are enabled and for
  how long, then state it in the privacy policy.
- [ ] **Analytics Engine retention.** Check Cloudflare's current documented
  retention and state it.
- [ ] **License for this repository's source** (open source or not).
  `LICENSE` is a placeholder ("all rights reserved") until you choose.

## Product decisions still open

These are yours; the builds record what exists today and nothing here was
decided by an agent.

- [ ] Route caption wording: `EVENING · AUTOMATIC` vs `EVENING · FROM`.
- [ ] Plan-ahead ([../design/studies/plan-ahead/spec-draft.md](../design/studies/plan-ahead/spec-draft.md) is a draft).
- [ ] Masthead: wordmark or icon only.
- [ ] Live Activity (iOS) and Live Update (Android) lifecycle differences:
  iOS starts within 8 hours and offers Show on Lock Screen without an
  alert; Android starts 3 hours before leave-by, for the soonest alert only.
- [ ] Demo-marker placement.
- [ ] Dropping `to …` from the widgets.
- [ ] Whether a `NO_SERVICE` advisory should affect answers (today it is a
  banner only).
- [ ] The shared wording chosen on 2026-12-06: alternatives `Use the 6:05 PM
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

## Engineering blockers found while compiling this list

Not owner inputs, but they block a release:

- [ ] **In-app third-party notices.** `/licenses` says the apps list their
  own notices, but neither does: both apps link to `/licenses`, which
  doesn't list Android's Apache-2.0 components or Arimo (OFL 1.1), and the
  OFL text in the APK (`assets/licenses/arimo-OFL.txt`) is never shown.
- [ ] **Stale screenshots** listed in [../testing.md](../testing.md#screenshots).
- [ ] **CI has not run on the 2026-12-06 changes** (nothing is pushed).
- [ ] **Fixture gaps** that only some implementations check today (the
  reconcile edges and the per-pair board cases in
  [../testing.md](../testing.md#shared-spec-golden-fixtures)) belong in
  `service/fixtures/build.mjs` so every client runs them.

## Secrets (set in CI or `wrangler secret put`; never in git)

| Secret | Where |
|---|---|
| `API_KEY_511` | `whenboat-ingest` production Worker (only after MTC authorization) |
| `API_KEY_511_NONPROD` | `whenboat-ingest` staging and other environments (511's quota is per token) |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `R2_BUCKET` | GitHub Actions, for the import job if the fallback is used. Use a bucket-scoped token. |
| `CLOUDFLARE_API_TOKEN` | GitHub Actions deploy job (not created; deploys need your approval) |
| Apple signing / App Store Connect API key | Xcode Cloud or GitHub secrets at release time |
| Android upload keystore + passwords | GitHub secrets at release time |
