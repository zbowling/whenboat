# Release checklist: owner-only inputs

Everything here is a **release blocker that only the owner can resolve**.
Development values are clearly marked in config and must not ship.

## Identity and accounts

- [ ] **Publisher legal name, address and jurisdiction.** Used in the
  privacy, terms and support pages (`[OWNER: …]` placeholders in
  `web/src/pages/*`).
- [ ] **Support email address.** Placeholder in the web pages and app links.
- [ ] **Production domains.** Decided (2026-12-06): API `api.whenboat.com`,
  departure board `whenboat.app`, marketing, legal and support pages
  `whenboat.com`. They are set in:
  - `apple/Config/Base.xcconfig`: `WB_API_BASE` (Release) and `WB_SITE_BASE`
  - `android/gradle.properties`: `whenboat.apiBase.release`, and
    `whenboat.webHost` (the legal and support links, and the verified
    app-link host; which web host should own the app links is still open)
  - `web/src/data/domains.json`: `apiBase`, `board` and `site`
    (`PUBLIC_API_BASE`, `PUBLIC_SITE_URL` and `PUBLIC_LEGAL_BASE` override
    them at build time)
  - routes: `service/wrangler.api.jsonc` (API), `web/wrangler.jsonc`
    (board) and `web/wrangler.site.jsonc` (site)
  - the OpenAPI `servers` and `info.license.url`

  Change them together: `service/test/unit/config.test.ts` fails when any of
  them drift apart. Still to do: both zones on your Cloudflare account (the
  first production deploy of each Worker creates its custom domain).
- [ ] **Domain purchase and DNS.** Not done; needs your approval.
- [x] **Apple Developer Team ID** (`WB_TEAM_ID = TR92W3L8CQ`) and **bundle
  prefix** (`WB_BUNDLE_PREFIX = com.whenboat`) are set in
  `apple/Config/Base.xcconfig`.
- [ ] Register these once. In Xcode: each target → Signing & Capabilities
  → + Capability. Or on developer.apple.com → Identifiers.
  - App IDs: `.app`, `.app.widgets`, `.app.watchkitapp` and
    `.app.watchkitapp.complications`
  - App Groups: `group.<prefix>.shared` and `group.<prefix>.watch`
  - the Time Sensitive Notifications capability
- [ ] **Android `applicationId`** (DEV placeholder in Gradle properties) and
  an upload keystore, kept outside git (`android/keystore.properties`).
  Play App Signing enrollment.
- [ ] **Cloudflare account**, a staging and production Worker, and the
  names and bindings for the R2 bucket and the Analytics Engine dataset.

## Data rights (verify before any public release)

- [ ] **SF Bay Ferry GTFS license.** Mobility Database lists it as Open
  Data Commons Attribution (ODC-By). This was **not verified on
  sfbayferry.com**, because the site blocks automated reads. Confirm the
  terms and the attribution wording, and update the Licenses page.
- [ ] **511.org realtime.** 511's terms allow non-commercial, non-automated
  personal use; redistribution needs **written MTC authorization**. Get a
  token, confirm SF Bay Ferry's 511 operator ID (Transitland says `SB`,
  unconfirmed), and obtain written permission before enabling the poller.
  Realtime is off by default.
- [ ] **No operator endorsement.** Store text and the site say WhenBoat is
  independent. Don't use operator logos.

## Policy decisions

- [ ] **Telemetry default.** Currently *on*, with a toggle; GPC is honored
  on the web. Confirm, or switch to opt-in. Confirm the geo precision
  (`TELEMETRY_GEO_PRECISION=city|region|country`).
- [ ] **Log retention.** Decide whether Workers Logs are enabled and for
  how long, then state it in the privacy policy.
- [ ] **Analytics Engine retention.** Check Cloudflare's current documented
  retention and state it.
- [ ] **Effective dates** for the privacy and terms pages. No date is
  invented in the drafts.
- [ ] **Legal review** of every page marked "Draft — requires owner review".
- [ ] **License for this repository's source.** `LICENSE` is a placeholder
  ("all rights reserved") until you choose.

## Store submission (needs your approval to submit)

- [ ] App Store Connect listing: take the description, keywords and
  screenshots from [store-worksheet.md](store-worksheet.md). Use Apple's
  Standard EULA.
- [ ] App Privacy answers and Play Data safety answers, per the worksheet.
- [ ] Reviewer notes, including how to see data without a commute: the app
  opens straight into browsing.
- [ ] An audible horn check on real devices (iPhone, Android phone, Apple
  Watch), with the device locked and the app in the background. Record the
  result in [../testing.md](../testing.md).

## Secrets (set in CI or `wrangler secret put`; never in git)

| Secret | Where |
|---|---|
| `API_KEY_511` | `whenboat-ingest` Worker (only after MTC authorization) |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `R2_BUCKET` | GitHub Actions, for the import job if the fallback is used. Use a bucket-scoped token. |
| `CLOUDFLARE_API_TOKEN` | GitHub Actions deploy job (not created; deploys need your approval) |
| Apple signing / App Store Connect API key | Xcode Cloud or GitHub secrets at release time |
| Android upload keystore + passwords | GitHub secrets at release time |
