# Store releases from CI

**Status: drafted, never run.** Nothing here has uploaded a build yet. The
first run of each half is the test; expect to fix something in it.

[`.github/workflows/release.yml`](../../.github/workflows/release.yml)
builds, signs and uploads the apps:

| Job | Builds | Uploads to |
|---|---|---|
| `apple` | `WhenBoat` for iOS (watch app inside), `WhenBoat` for macOS, `Woodstock` for iOS | App Store Connect, so TestFlight's **Team** group gets it as soon as it processes |
| `android` | `bundleWhenboatRelease`, `bundleWoodstockRelease` (signed `.aab`, with the R8 mapping) | Google Play, the track you pick (default `internal`) |

It runs only by hand: **Actions → release → Run workflow**, choosing the
stores, the apps, the Play track and status, and optionally the build
number. It never runs on a push, a tag or a pull request.

It cannot release to Play's production track: `production` is not one of
the choices. A `completed` release to `alpha` or `beta` goes to Google's
review as Play does for any testing release; `internal` needs none, and a
`draft` waits for you in Play Console. Everything after the upload stays
outside the workflow, each step with your OK: TestFlight's Public beta,
Beta App Review and App Store review are done with the `asc.mjs` commands
as in [ship-a-build.md](ship-a-build.md#4-app-store-connect-testflight)
sections 4 and 5, and a Play production rollout is a step in Play Console
([ship-a-build.md](ship-a-build.md#6-google-play)).

## Build numbers

Each run uses one number for every upload: Apple's `CFBundleVersion`
(`CURRENT_PROJECT_VERSION`, set on the `xcodebuild` command line, so every
target in the archive agrees) and Android's `versionCode`
(`-Pwhenboat.versionCode`, read by `android/app/build.gradle.kts`; local
builds keep the checked-in value). The default is **the checked-in
number**: `CURRENT_PROJECT_VERSION` in `apple/project.yml`, which must
equal `versionCode` in `android/app/build.gradle.kts` (the run stops if
they differ). So CI and hand-made uploads share one sequence: bump both in
a commit and push it as the last commit of its push
([ship-a-build.md](ship-a-build.md#2-bump-the-build-numbers)).

`workflow_dispatch` takes a branch, not a commit: a run builds whatever
`main`'s head is when you start it. So start it while the bump commit is
still the head of `main`. If anything landed after it, the later commit
would be built under the bump's number; bump again instead.

Before building, the `prepare` job checks the commit as the hand-run
scripts do ([ship-a-build.md](ship-a-build.md#1-preconditions),
precondition 2), and the run stops if a check fails:

- every product workflow that ran on that exact commit from a push to
  `main` (or a manual run there) finished with success or was skipped:
  `apple`, `Android`, `web`, `service`, as the hand-run scripts check
  (the data jobs `ingest`, `feed-smoke` and `bundle-timetable`, and
  `release` itself, are ignored; the latest run of each workflow decides).
  Pull-request runs don't count: they test a merge commit, not this one.
- an `apple` run (for an Apple release) and an `Android` run (for a Play
  release) exist on that commit. Both are path-filtered and run only on
  the head of a push, so a commit that wasn't the head of its push has no
  run and is refused. Wait for CI to finish before you start the release;
  a cancelled run needs `gh run rerun <id>`.
- for an Apple release, `CURRENT_PROJECT_VERSION` in
  `apple/WhenBoat.xcodeproj/project.pbxproj` matches `apple/project.yml`
  (else run `(cd apple && mise exec -- xcodegen -q)` and commit).

Both stores refuse a number they have already seen, so a re-run of an
uploaded number fails at upload: bump again, or pass a higher
`build_number`.

The version the riders see (`MARKETING_VERSION` in `apple/project.yml`,
`versionName` in `android/app/build.gradle.kts`) still comes from the repo.
Bump both together before a new version.

## Signing, and why this way

**Apple.** Signing works as in the hand-run `apple-upload.sh` that
shipped builds 1 to 4: the project's automatic signing at archive, with
`-allowProvisioningUpdates` and the App Store Connect API key, then App
Store signing at export by cloud signing, which needs the key's **Admin**
role (as in [testflight.md](testflight.md#shipping-a-build)). No signing
identity is forced on the command line: with automatic signing that is a
"conflicting provisioning settings" error. The Apple Distribution `.p12`
is optional; when its secrets are set it goes into the run's temporary
keychain. No profiles are stored. fastlane and `match` are not used.

**Android.** The job decodes the upload keystore into the runner's
temp folder and deletes it at the end. `build.gradle.kts` takes its path
and the passwords from the environment (`ANDROID_UPLOAD_KEYSTORE_PATH` and
friends) instead of `keystore.properties`, so a password with a backslash
isn't mangled by properties-file escaping; locally, the gitignored
`keystore.properties` still works as before. Play
App Signing re-signs for riders, so CI only ever holds the **upload** key.
Both flavors use the one upload key, because `build.gradle.kts` has one
release signing config. If Woodstock's Play listing gets its own upload
key, that config has to grow a second one first.

Both jobs check every secret before building and fail with its name if
one is missing.

## The secrets

Put them in a GitHub **environment** named `release` (Settings →
Environments → New environment), not as repository secrets. Then set the
environment's protection: **Required reviewers** = you, and **Deployment
branches and tags** = `main` only. A run then waits for your click and
can't be started from a branch.

| Secret | What it is | How to get it |
|---|---|---|
| `ASC_KEY_ID` | App Store Connect API key ID (10 characters) | App Store Connect → Users and Access → Integrations → App Store Connect API → Team Keys. Reuse the Admin key you upload with today, or make one for CI with the **Admin** role. |
| `ASC_ISSUER_ID` | The issuer ID (a UUID) | The same page, above the key list |
| `ASC_KEY_P8_BASE64` | The key file, `AuthKey_<ID>.p8`, base64 | `base64 -i AuthKey_XXXX.p8 \| pbcopy`. Apple lets you download it only once. |
| `APPLE_DIST_CERT_P12_BASE64` | Optional. The Apple Distribution certificate **with its private key**, as a `.p12`, base64 | Keychain Access → My Certificates → "Apple Distribution: …" → Export → `.p12` with a password; `base64 -i dist.p12 \| pbcopy`. If the only distribution certificate is cloud-managed (its key never leaves Apple, so it can't be exported), make one in Xcode → Settings → Accounts → Manage Certificates → + → Apple Distribution. A team may hold several; adding one revokes nothing. |
| `APPLE_DIST_CERT_PASSWORD` | Optional, with the `.p12`. Its export password | You choose it at export |
| `ANDROID_UPLOAD_KEYSTORE_BASE64` | The upload keystore (`.jks`), base64 | `base64 -i upload.jks \| pbcopy`; the keystore named by your local `android/keystore.properties` |
| `ANDROID_UPLOAD_KEYSTORE_PASSWORD` | `storePassword` | Your `keystore.properties` |
| `ANDROID_UPLOAD_KEY_ALIAS` | `keyAlias` | Your `keystore.properties` |
| `ANDROID_UPLOAD_KEY_PASSWORD` | `keyPassword` | Your `keystore.properties` |
| `PLAY_SERVICE_ACCOUNT_JSON` | A Google Cloud service account's JSON key, pasted as is | Below |

The Team ID is not a secret: the job reads it from
`apple/Config/Base.xcconfig`.

With the GitHub CLI, from a folder outside the repo:

```bash
gh secret set ASC_KEY_ID --env release --repo zbowling/whenboat
gh secret set ASC_KEY_P8_BASE64 --env release --repo zbowling/whenboat < <(base64 -i AuthKey_XXXX.p8)
gh secret set PLAY_SERVICE_ACCOUNT_JSON --env release --repo zbowling/whenboat < play-service-account.json
# …one line per secret in the table
```

Keep the originals (keystore, `.p8`, `.p12`) somewhere safe outside the
repo as well, such as your password manager: GitHub secrets can't be read
back. Losing the Android upload key is recoverable (Play Console → App
signing → request an upload key reset), but it takes days.

### The Play service account

1. In Google Cloud (any project you own), enable the **Google Play Android
   Developer API**, then create a service account and a JSON key for it.
2. In Play Console → **Users and permissions** → Invite new users, invite
   the service account's email. Grant it, for **WhenBoat** and **Woodstock
   by WhenBoat** only (app permissions, not account-wide): View app
   information, Release to testing tracks and, if CI should ever reach
   production, Release to production.
3. Paste the JSON key into `PLAY_SERVICE_ACCOUNT_JSON`.

## Before the first run

- **Play:** both apps had their first upload by hand: `versionCode` 4 on
  each app's closed testing (**Alpha**) track, sent for review on
  2026-12-08 ([testflight.md](testflight.md#status),
  [../state.md](../state.md)). Until that first review is approved, Play
  accepts only **draft** releases, so leave `play_status` at `draft` and
  roll the draft out in Play Console; switch to `completed` after. The
  hand runbook releases to the Alpha track
  ([ship-a-build.md](ship-a-build.md#6-google-play)); the workflow
  defaults to `internal`, so pick `alpha` to follow it.
- **Apple:** the App IDs and capabilities in
  [checklist.md](checklist.md#apple-signing-app-ids-and-capabilities) must
  exist (the TestFlight builds already proved that).
- Run it once with `platforms: android, apps: whenboat` and once with
  `platforms: apple, apps: woodstock` (the smallest Apple archive) before
  a full run.

## What is not verified

- Automatic signing at archive on a fresh hosted runner, for all eight
  signed targets (two of them watchOS): on the owner's Mac it uses the
  development certificate already there; on a runner, Xcode has to get
  one through the API key, and a macOS development profile may register
  the runner as a device. If that fails, the fallbacks are importing the
  optional `.p12` and archiving with manual App Store profiles per target,
  or a self-hosted Mac runner.
- The Mac installer package signed by cloud signing at export.
- `r0adkll/upload-google-play` (v1, pinned to commit `e738b9d`) against
  this account.
- The `versionCode` override in a CI release build (the Android workflow
  compiles `build.gradle.kts` on the PR, but it builds debug only).
