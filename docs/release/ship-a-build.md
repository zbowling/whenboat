# Ship a build

How a WhenBoat build reaches TestFlight, the App Store and Google Play, as
it was done for builds 1 to 4 (2026-12-06 to 2026-12-08). The runnable
parts are in the
[`whenboat-release`](../../.agents/skills/whenboat-release/SKILL.md)
skill. Related pages, not repeated here:

- [checklist.md](checklist.md): owner-only inputs and release blockers.
- [testflight.md](testflight.md): the public tester links, the groups and
  the build status table.
- [store-worksheet.md](store-worksheet.md): listing copy, privacy
  answers, reviewer notes and the screenshot recipe.
- [open-source.md](open-source.md#keep-it-clean): what may never be
  committed. Release work touches the most private values in the project.

## Ground rules

- **The owner approves every outward step**: pushing `main`, each upload,
  each review submission, Play's "Send for review", any public deploy and
  any message. Ask in chat, naming the build and the products, and wait
  for a yes.
- **Account values stay private.** The App Store Connect key id, issuer id
  and key file, the numeric app ids, the Play track details, tester
  addresses and the upload key's password never go in git, docs, commit
  messages, PR text or reports. `asc.mjs` prints build, group and version
  ids because the next command needs them; use them in the session and
  don't copy them anywhere. The scripts read the API key settings from
  `.private/release.env` (gitignored) in the main checkout, whose template
  is
  [`release.env.example`](../../.agents/skills/whenboat-release/scripts/release.env.example),
  and the upload key from the gitignored `android/keystore.properties`.
  The scripts look apps up by their public bundle ids, so no app id has to
  be written down.
- **Output folders stay outside the repo.** xcodebuild writes the key id
  and issuer id into its logs, and the export names the team and the
  certificate. The scripts refuse a folder inside a checkout and make it
  private; don't quote those logs.
- **Agents never sign in.** Passwords, two-factor codes and the consoles'
  sign-in belong to the owner. Some console buttons (App Privacy
  "Publish", for one) refuse automated clicks; the owner presses them.

## 1. Preconditions

1. Everything for the build is merged to `main`, verified
   ([whenboat-verify](../../.agents/skills/whenboat-verify/SKILL.md)) and
   pushed.
2. GitHub Actions is green on that exact commit: every workflow that ran,
   `apple` for an Apple build and `Android` for a Play build. The scripts
   check this and refuse to upload otherwise. Both workflows are
   path-filtered and run on the head commit of a push only, so release
   from the bump commit, pushed as the last commit of its push
   (section 2). The scheduled
   workflows (`ingest`, `feed-smoke`, `bundle-timetable`) test the feeds,
   not the commit, and are left out (`CI_IGNORE`).
3. The owner has said to ship, and has approved the tester notes ("What to
   Test", Play release notes), drafted from [../state.md](../state.md).

## 2. Bump the build numbers

| Store | Where | Rule |
|---|---|---|
| App Store Connect | `CURRENT_PROJECT_VERSION` in `apple/project.yml`, then `(cd apple && mise exec -- xcodegen -q)` | Every upload needs a new number for the version. `MARKETING_VERSION` (`1.1.0` on `main`) changes only when the owner names a new version. |
| Google Play | `versionCode` in `android/app/build.gradle.kts` | Higher than any `versionCode` Play has seen, ever. `versionName` follows `MARKETING_VERSION`. |

Keep the two numbers the same where you can (build 3 was 3 on both).
Before picking them, read the Android row of
[../state.md](../state.md#at-a-glance): it records the highest
`versionCode` Play has seen when `main` is behind it.
Commit `apple/project.yml`, `apple/WhenBoat.xcodeproj/project.pbxproj` and
`android/app/build.gradle.kts` together, never the
`WhenBoatWatch.xcscheme` churn. With the owner's go-ahead, push `main` with
the bump as the last commit of the push, so `apple` and `Android` run on
exactly that commit, and wait for CI. A run cancelled by a newer push
needs `gh run rerun <id>` (`apple` can also be started with
`gh workflow run apple.yml`; `Android` has no manual trigger).

## 3. Apple: archive and upload

Work in a fresh worktree at the pushed bump commit (not whatever
`origin/main` has moved to since), outside the repo, so local edits can't
leak into a build. The scripts refuse a tree with changes or untracked
files.

```bash
git fetch origin && git worktree add --detach <scratch>/release-N <bump-sha>
S=.agents/skills/whenboat-release/scripts
$S/apple-upload.sh <scratch>/release-N N <scratch>/apple-N            # archive + checks
SKIP_ARCHIVE=1 $S/apple-upload.sh --upload <scratch>/release-N N <scratch>/apple-N   # owner OK first
```

It archives three products from two schemes: `WhenBoat` for
`generic/platform=iOS` (with the watch app), `WhenBoat` for
`generic/platform=macOS`, and `Woodstock` for `generic/platform=iOS`. It
checks the build number in `project.yml`, the generated project and each
archive, waits for green CI, then uploads with `xcodebuild -exportArchive`
and [`ExportOptions.plist`](../../.agents/skills/whenboat-release/scripts/ExportOptions.plist)
(method `app-store-connect`, destination `upload`).

- Signing is automatic with `-allowProvisioningUpdates` and the API key
  (`-authenticationKeyPath`, `-authenticationKeyID`,
  `-authenticationKeyIssuerID`). The key needs the **Admin** role; cloud
  signing refuses lesser roles.
- Export compliance is answered in the app: `ITSAppUsesNonExemptEncryption`
  is `false` in `apple/project.yml` for `WhenBoat` and `Woodstock`, so App
  Store Connect asks nothing. `asc.mjs builds` shows it as `false`.

## 4. App Store Connect: TestFlight

With [`asc.mjs`](../../.agents/skills/whenboat-release/scripts/asc.mjs),
from the repo root with `S=.agents/skills/whenboat-release/scripts` as in
section 3 (`node $S/asc.mjs` lists its commands; `ASC_DRY_RUN=1` prints
writes without sending them). It reads `.private/release.env` from the
main checkout itself. Bundle ids: `com.whenboat.app` (iOS and macOS) and
`com.whenboat.woodstock` (iOS).

1. **Wait for processing**:
   `node $S/asc.mjs wait-build com.whenboat.app N IOS` (and `MAC_OS`, and
   `com.whenboat.woodstock N IOS`). It prints the build's id.
2. **Team** (internal) gets each build by itself. Adding a build to an
   internal group through the API fails with 422 "Cannot add internal
   group to a build".
3. **Public beta** (external): `node $S/asc.mjs groups <bundleId>`, then
   `node $S/asc.mjs add-to-group <groupId> <buildId>`.
4. **What to Test**: builds 1 and 2 had it typed on the build's page in
   App Store Connect (Test Details). Build 4's notes went in with
   `asc.mjs what-to-test` (2026-12-08). Whether build 3 got a note isn't
   recorded (UNVERIFIED).
5. **Beta App Review** (owner OK): `node $S/asc.mjs submit-beta <buildId>`.
   The answer is `WAITING_FOR_REVIEW`. Done this way for all three
   products of build 3 on 2026-12-07.

Apple reviews one build per version at a time. To replace a build that is
still waiting, see [testflight.md](testflight.md#how-the-groups-work).

## 5. App Store: the version, screenshots and submission

State on 2026-12-07: version 1.0 exists for WhenBoat iOS, WhenBoat macOS
and Woodstock iOS, each with build 3 attached and release type `MANUAL`.
Woodstock's empty macOS version was deleted, because Woodstock has no Mac
app.

1. **Find the ids**: `node $S/asc.mjs versions <bundleId>`, then
   `node $S/asc.mjs localizations <versionId>` for the en-US localization.
2. **Listing copy** from [store-worksheet.md](store-worksheet.md), sent
   with raw calls. These ran on 2026-12-07:

   ```bash
   node $S/asc.mjs PATCH /v1/appStoreVersionLocalizations/<locId> \
     '{"data":{"type":"appStoreVersionLocalizations","id":"<locId>","attributes":{"description":"…","keywords":"…","promotionalText":"…"}}}'
   node $S/asc.mjs GET /v1/appStoreVersions/<versionId>/appStoreReviewDetail   # its id
   node $S/asc.mjs PATCH /v1/appStoreReviewDetails/<id> \
     '{"data":{"type":"appStoreReviewDetails","id":"<id>","attributes":{"notes":"…"}}}'
   node $S/asc.mjs PATCH /v1/appStoreVersions/<versionId> \
     '{"data":{"type":"appStoreVersions","id":"<versionId>","attributes":{"releaseType":"MANUAL"}}}'
   ```

3. **Attach the build**: `node $S/asc.mjs attach-build <versionId> <buildId>`.
4. **Screenshots** (section 7):
   `node $S/asc.mjs screenshots <locId> <DISPLAY_TYPE> <dir> --dry`, then
   again without `--dry`. It replaces the whole set with the folder's PNGs
   in name order. Sets uploaded so far: `APP_IPHONE_67`, `APP_IPHONE_61`,
   `APP_IPAD_PRO_3GEN_129` and, for the Mac, `APP_DESKTOP`.
5. **App Privacy**: the answers are in
   [store-worksheet.md](store-worksheet.md#apple-app-privacy-nutrition-label);
   the owner presses **Publish** for each app.
6. **Submit** (owner OK): first check the attached build
   (`GET /v1/appStoreVersions/<id>/build`), then submit each version
   through the API, as for build 4 (2026-12-08): the calls and the pitfalls
   are in the skill's
   [references/asc-api.md](../../.agents/skills/whenboat-release/references/asc-api.md).
   Or **Add for Review**, then **Submit**, in App Store Connect.
7. **Release**: the type is manual, so an approved version waits for the
   owner to release it.

## 6. Google Play

1. **Bundles**:
   `$S/android-bundles.sh <scratch>/release-N N <scratch>/android-N`.
   It checks the `versionCode` and CI, builds `bundleWhenboatRelease` and
   `bundleWoodstockRelease`, and checks that each AAB is signed, printing
   the upload certificate's SHA-256 to compare with Play Console → App
   integrity.
2. **Signing**: the upload key was made on the owner's Mac; its password
   is in the macOS Keychain and in the gitignored
   `android/keystore.properties` (`storeFile`, `storePassword`,
   `keyAlias`, `keyPassword`). Play App Signing holds the app signing key.
   Keep an offline backup of the upload key; that is the owner's job.
3. **Play Console** (owner signed in), for each app: Testing → Closed
   testing → the **Alpha** track → Create new release → upload the AAB →
   release notes → save, then Publishing overview → **Send for review**.
   The owner does it, or an agent drives the Console in the owner's
   signed-in browser. Either way the upload and Send for review each need
   the owner's yes for that `versionCode`.
4. **Managed publishing** can't be turned on before an app's first
   publish. The plan is review on closed testing first, then promote to
   production.
5. **Testers** join the testing Google Group, then opt in through the
   track's opt-in link. The group's address stays out of the repo.

## 7. Screenshots

The recipe is [store-worksheet.md](store-worksheet.md#screenshot-recipe)
(and Woodstock's list at the end of that page). Rules learned so far:

- Use the real production timetable. Demo mode shows `Demo timetable`, and
  those shots can't go to a store.
- Retake them whenever the UI they show changes, and open every PNG before
  uploading it.
- Play phone screenshots were 1080×2160. Apple's sizes are the display
  types in section 5.
- Raw store captures live outside the repo. Commit only downscaled ones
  under `docs/screenshots/` ([open-source.md](open-source.md#keep-it-clean),
  rule 7).

## 8. Afterwards

- Add a row to the status table in [testflight.md](testflight.md#status):
  build, date, what was uploaded and submitted.
- Update [../state.md](../state.md): the "At a glance" table and the
  [build and beta history](../state.md#build-and-beta-history).
- Tick what's done in [checklist.md](checklist.md).
- When a store version is released, add its link to
  `web/src/data/store-links.json` (public content: the owner's OK first).
- **Parity pass**, after each Apple beta:
  [agent-workflows.md](../guides/agent-workflows.md#parity-passes).
- Keep account details and review correspondence in `.private/` only.

## Rollback and replacing a build

- **TestFlight build waiting for review**: remove it from review on its
  build page, then add the new build to Public beta
  ([testflight.md](testflight.md#how-the-groups-work)).
- **A bad TestFlight build already out**: expire it on its build page in
  App Store Connect and ship N+1. Build numbers are never reused. The API
  equivalent (`PATCH /v1/builds/<id>` with `expired: true`) hasn't been
  tried (UNVERIFIED).
- **App Store version in review**: "Remove from review" on the version
  page (or `PATCH /v1/reviewSubmissions/<id>` with `canceled: true`; the
  version then shows `DEVELOPER_REJECTED`, your own withdrawal, not Apple's),
  attach the new build (`attach-build`), and submit again
  (UNVERIFIED for this project).
- **Play release in review or live on a track**: create a new release on
  the same track with a higher `versionCode`; a `versionCode` is never
  reused (UNVERIFIED for this project).
- **A data or API problem** is not a build problem: see
  [../operations.md](../operations.md#roll-back) for the service.
