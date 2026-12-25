# Releases from GitHub

A GitHub Release is how a build ships. Publishing one starts
[`.github/workflows/release.yml`](../../.github/workflows/release.yml),
which builds, signs and uploads every app from the tagged commit. Nothing
in this workflow has uploaded a build yet:
[What is not verified](#what-is-not-verified) lists what the first runs
check.

| You publish | The workflow |
|---|---|
| A **pre-release** | Builds once and sends the build to testers (below) |
| A **release**, or marks a pre-release as a release | Waits for your approval in the `release-production` environment, then promotes the pre-release's own binaries to production. A release with no pre-release before it is built first |
| A draft | Nothing |

| Product | Pre-release | Release |
|---|---|---|
| WhenBoat iOS (watch app inside), WhenBoat macOS, Woodstock iOS | App Store Connect. TestFlight's **Team** group gets it when it processes; the workflow adds it to **Public beta** with the release notes as "What to Test" and submits it for Beta App Review | The same build goes into the App Store version, with the release notes as What's New where a localization has none, and to App Review (`asc.mjs submit-review`). The version is set to manual release, so releasing it after approval stays a button in App Store Connect |
| WhenBoat and Woodstock for Android | Signed `.aab` to Play's `alpha` track, with the release notes | The same versionCode promoted from `alpha` to `production` (`play-upload.mjs --promote`) |
| WhenBoat for Mac, direct download | Notarized DMG and its `.json` attached to the release. Not in the appcast | The DMG goes to `downloads.whenboat.com/mac/`, `WhenBoat.dmg` and the appcast (`mac-publish.sh`), so installed copies update ([mac-direct.md](mac-direct.md)) |

The workflow listens for `published` (any release or pre-release,
drafts included) and `released` (a pre-release marked as a release). A
release published outright fires both; runs for one tag wait for each
other, and each reads the release as it stands, so the second finds
nothing left to do. Two files attached to the release record progress:
`release-build.json` once the build stage finished for every product, and
`release-promoted.json` once the promote stage did. A release with the
first is promoted without building again; one with both is left alone.

If a build stage stops partway (one upload failed, say), use **Re-run
failed jobs** on that run. A new run for the same tag refuses to build
again, because the stores have already seen that build number. A product
that an earlier run built in full (a run by hand limited by `only`, say)
is skipped, and the rest are built.

Deleting a release undoes nothing in the stores. A bad build is replaced
by the next build number.

## Cutting a build

1. Make sure `main` has what ships, and that `MARKETING_VERSION` in
   `apple/project.yml` and `versionName` in `android/app/build.gradle.kts`
   are the version you mean. A new version number is a commit on `main`;
   a new build number isn't.
2. **Releases → Draft a new release.** Tag `v<version>-<build>`, such as
   `v1.2.0-9`, created on `main`. Title as you like. The body is the
   release notes: TestFlight "What to Test", Play's notes (en-US, cut to
   500 characters) and the Sparkle update window all use it.
3. Tick **Set as a pre-release** and publish. Testers get it.
4. When it's good, edit the release, untick pre-release (or tick **Set as
   the latest release**) and save. Approve the run in **Actions** when it
   asks. Production gets the same binaries.

From the command line:

```bash
gh release create v1.2.0-9 --target main --prerelease --title "WhenBoat 1.2.0 (9)" --notes-file notes.md
gh release edit v1.2.0-9 --prerelease=false --latest
```

## Tags and numbers

The tag is the only input. `prepare` refuses a run unless:

- the tag is `v<major>.<minor>.<patch>-<build>`;
- `<version>` equals `MARKETING_VERSION` and `versionName` at the tagged
  commit;
- the tagged commit is on `main`;
- `<build>` is higher than the build of every other `v*` tag.

`<build>` becomes Apple's `CFBundleVersion` (`CURRENT_PROJECT_VERSION`
on the `xcodebuild` command line, so every target in an archive agrees)
and Android's `versionCode` (`-Pwhenboat.versionCode`). The checked-in
`CURRENT_PROJECT_VERSION` and `versionCode` are only used by local builds.
Pick a build number higher than anything either store has seen, including
hand-made uploads ([../state.md](../state.md#at-a-glance) records Play's
highest).

Releases act only for builds at or above the repository variable
`CI_RELEASE_FROM_BUILD` (Settings → Secrets and variables → Actions →
Variables). Unset, every release event stops at `prepare`; a run by hand
isn't held back by it. This keeps
releases made by the hand-run scripts (`mac-direct.sh --publish` creates
one) from starting the workflow, and `mac-direct.sh --publish` refuses a
build at or above it.

## The jobs

| Job | Runs on | Environment | Does |
|---|---|---|---|
| `prepare` | Linux | — | Checks the tag; decides build, promote or both |
| `ci-apple`, `ci-android` | as `apple.yml`, `android.yml` | — | The full CI of a push to `main`, called as reusable workflows on exactly the tagged commit |
| `apple-store` | `xcode-27` | `release` | Archive, send the crash symbols to Firebase, and upload WhenBoat iOS, WhenBoat macOS, Woodstock iOS |
| `testflight` | Linux | `release` | Waits for processing; What to Test, Public beta, Beta App Review |
| `mac-direct` | `xcode-27` | `release` | `mac-direct.sh` with `RELEASE_TAG`: Developer ID archive, notarized DMG, Sparkle signature; sends the crash symbols to Firebase and attaches both files to the release |
| `android` | Linux | `release` | Signed bundles; `play-upload.mjs` sends the crash symbols to Firebase and the bundle to `alpha` |
| `record` | Linux | — | Attaches `release-build.json` once every product is built, in this run or an earlier one (a run limited by `only` records nothing) |
| `app-review`, `play-production`, `mac-publish` | Linux | `release-production` | The promote stage. They wait on the environment together, so one approval starts all three |
| `promoted` | Linux | — | Attaches `release-promoted.json` once every product was promoted |

A failed job can be re-run from the run page (**Re-run failed jobs**);
`record` and the promote jobs follow it. Each promote job is safe to run
again: App Review, Play and the appcast leave a build that's already there
as it is, and `mac-publish` checks the files are served before it
reports success. `mac-publish` runs one release at a time, and so do the
Play jobs (`android` and `play-production`), since Play allows one open
edit at a time. GitHub keeps only one job waiting for each, so if a third
arrives, the waiting one is cancelled. Re-run that run's failed jobs.

### By hand

**Actions → release → Run workflow**, with **Use workflow from** set to
the tag (or `gh workflow run release.yml --ref v1.2.0-9 -f dry_run=true`):

- `stage`: `build`, `promote` or `both`.
- `only`: `all`, `apple`, `mac` or `android`.
- `dry_run` (on by default): Apple exports signed builds without
  uploading; Play uploads into an edit, validates it and discards it; the
  DMG is built, notarized and kept as a run artifact; the promote stage
  prints what it would send. Nothing reaches a store, the appcast or the
  release.

Run it once as a dry run on a new tag before the first real release.

### Repository variables

| Variable | Default | Use |
|---|---|---|
| `CI_RELEASE_FROM_BUILD` | unset (off) | Lowest build the workflow acts on |
| `TESTFLIGHT_GROUP` | `Public beta` | The external TestFlight group |
| `PLAY_TESTING_TRACK` | `alpha` | The testers' Play track, and the one promoted from |
| `PLAY_TESTING_STATUS` | `completed` | `draft` until an app's first testing release has been reviewed: Play takes only drafts until then |
| `SKIP_CRASH_SYMBOLS` | unset | `1` ships without sending [crash symbols](ship-a-build.md#symbols-for-crash-reports), for when Google's service is down. They need no secret |
| `PLAY_ROLLOUT` | unset (everyone) | A fraction such as `0.2` makes production a staged rollout; the current production release stays for everyone else |

## Signing

**App Store.** As in the hand-run `apple-upload.sh`: the project's
automatic signing at archive, with `-allowProvisioningUpdates` and the App
Store Connect API key, then App Store signing at export by cloud signing,
which needs the key's **Admin** role
([testflight.md](testflight.md#shipping-a-build)). The Apple Distribution
`.p12` is optional; when its secrets are set it goes into the run's
temporary keychain.

**Mac direct.** The Developer ID Application identity is imported from
`MAC_DEVELOPER_ID_P12_BASE64` into a temporary keychain and passed to
`mac-direct.sh` by its SHA-1 (`DEVELOPER_ID`). The two Developer ID
profiles named in `ExportOptions-DeveloperID.plist` are downloaded by name
with the API key (`asc.mjs profile`), so they aren't secrets. The same key
notarizes. Sparkle's EdDSA private key is written to a file for
`sign_update` (`SPARKLE_KEY_FILE`). The signature and length go in
`<dmg>.json` next to the DMG; they are public, since the appcast carries
them. So publishing needs only the Cloudflare token, not the Sparkle key.

**Android.** The upload keystore is decoded into the runner's temp folder.
`build.gradle.kts` takes its path and the passwords from the environment
(`ANDROID_UPLOAD_KEYSTORE_PATH` and friends), so a password with a
backslash isn't mangled by properties-file escaping. Play App Signing
re-signs for riders, so CI only holds the **upload** key, the one key both
flavors use.

Every job removes its keys and keychain at the end, and checks each secret
it needs before it starts.

## The secrets

All of them go in GitHub **environments** (Settings → Environments), not
repository secrets. Set both environments' **Deployment branches and tags**
to tags matching `v*`. Give `release-production` **Required reviewers** =
you. It is not the `production` environment that `web-deploy.yml` uses,
which deploys from `main` without a review.

The environment filter checks the tag's name, not who made it. Add a tag
ruleset too (Settings → Rules → Rulesets → New tag ruleset), targeting
`v*`, that restricts creation, updates and deletion, with only you on the
bypass list. Then only you can make or move a release tag.

| Secret | `release` | `release-production` | What it is | How to get it |
|---|---|---|---|---|
| `ASC_KEY_ID` | yes | yes | App Store Connect API key ID | App Store Connect → Users and Access → Integrations → Team Keys. The Admin key you upload with, or one made for CI with the **Admin** role |
| `ASC_ISSUER_ID` | yes | yes | Issuer ID (a UUID) | The same page |
| `ASC_KEY_P8_BASE64` | yes | yes | `AuthKey_<ID>.p8`, base64 | `base64 -i AuthKey_XXXX.p8` |
| `APPLE_DIST_CERT_P12_BASE64`, `APPLE_DIST_CERT_PASSWORD` | optional | — | Apple Distribution certificate with its key, `.p12`, and its password | Keychain Access → My Certificates → Export. Only if cloud signing fails on the runner |
| `MAC_DEVELOPER_ID_P12_BASE64`, `MAC_DEVELOPER_ID_P12_PASSWORD` | yes | — | "Developer ID Application" certificate with its key, `.p12`, and its password | Keychain Access → My Certificates → Export; `base64 -i devid.p12` |
| `SPARKLE_ED_PRIVATE_KEY` | yes | — | Sparkle's EdDSA private key, as `generate_keys -x` exports it | The exported backup ([mac-direct.md](mac-direct.md#keys-and-certificates)) |
| `ANDROID_UPLOAD_KEYSTORE_BASE64` | yes | — | The upload keystore (`.jks`), base64 | `base64 -i upload.jks` |
| `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD` | yes | — | `storePassword`, `keyAlias`, `keyPassword` | Your `android/keystore.properties` |
| `PLAY_SERVICE_ACCOUNT_JSON` | yes | yes | A Google Cloud service account's JSON key, as is | [Below](#the-play-service-account) |
| `CLOUDFLARE_API_TOKEN` | — | yes | A token with **Workers R2 Storage: Edit** on the account (scope it to the `whenboat-downloads` bucket where offered) | Cloudflare → My Profile → API Tokens |
| `CLOUDFLARE_ACCOUNT_ID` | — | yes | The account ID | Cloudflare dashboard, the account's overview |

The Team ID and bundle ids are not secrets: the workflow reads them from
the repo.

With the GitHub CLI, from a folder outside the repo:

```bash
gh secret set ASC_KEY_ID --env release --repo zbowling/whenboat
gh secret set ASC_KEY_P8_BASE64 --env release --repo zbowling/whenboat < <(base64 -i AuthKey_XXXX.p8)
gh secret set SPARKLE_ED_PRIVATE_KEY --env release --repo zbowling/whenboat < sparkle-private-key.txt
gh secret set CLOUDFLARE_API_TOKEN --env release-production --repo zbowling/whenboat
gh variable set CI_RELEASE_FROM_BUILD --body 9 --repo zbowling/whenboat
# …one line per secret and environment in the table
```

GitHub secrets can't be read back, so keep the originals (keystore,
`.p8`, `.p12`, Sparkle key) in your password manager or private storage
too.

### The Play service account

1. In Google Cloud (any project you own), enable the **Google Play Android
   Developer API**, then create a service account and a JSON key for it.
2. In Play Console → **Users and permissions**, invite the service
   account's email. Grant it, for **WhenBoat** and **Woodstock by
   WhenBoat** only: View app information, Release to testing tracks and
   Release to production.
3. Paste the JSON key into `PLAY_SERVICE_ACCOUNT_JSON` in both
   environments.

## Moving from the hand-run scripts

The scripts in the
[`whenboat-release`](../../.agents/skills/whenboat-release/SKILL.md) skill
stay as the fallback, and the workflow calls the same ones (`asc.mjs`,
`play-upload.mjs`, `mac-direct.sh`, `mac-publish.sh`).

1. Set the secrets, the environments and their protection rules.
2. Push a tag for the next build without a release
   (`git tag v1.2.0-9 origin/main && git push origin v1.2.0-9`) and run
   the workflow by hand on it as a dry run, `only` one product at a time:
   `android`, then `mac`, then `apple`.
3. Set `CI_RELEASE_FROM_BUILD` to that build number.
4. Publish a pre-release on that tag. Testers get the build.
5. When testers are happy, mark it a release and approve.

## What is not verified

- Automatic signing at archive on a fresh hosted runner, for all eight
  App Store targets (two of them watchOS), and for `WhenBoatDirect`. On a
  runner, Xcode has to get a development certificate through the API key,
  and a macOS development profile may register the runner as a device.
  Fallbacks: the optional Apple Distribution `.p12` with manual profiles,
  or a self-hosted runner on a Mac.
- The Mac installer package signed by cloud signing at export.
- `crash-symbols.sh` on the hosted runners.
- `dmgbuild` and notarization on the `xcode-27` hosted image.
- `asc.mjs submit-review` and `what-to-test`, and `play-upload.mjs
  --promote`, against these accounts.
- `prereleased` and `released` firing as described for releases made in
  the GitHub UI and with `gh`.
