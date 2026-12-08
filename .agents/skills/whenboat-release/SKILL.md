---
name: whenboat-release
description: Ship a WhenBoat build to TestFlight, the App Store and Google Play — bump the build numbers, archive and upload WhenBoat iOS, WhenBoat macOS and Woodstock iOS from a clean worktree at a pushed, CI-green commit, drive App Store Connect through its API (processing, beta groups, Beta App Review, the App Store version's build and screenshots), and build the signed Android bundles for both flavors. Use this when asked to "ship a build", "cut beta N", "upload to TestFlight", "submit for review", "push to Play", update store screenshots or listing copy, or replace a build in review. Every upload and submission needs the owner's explicit OK first.
---

# Ship a WhenBoat build

The runbook, with the why and the console steps, is
[docs/release/ship-a-build.md](../../../docs/release/ship-a-build.md).
This skill is the runnable part. Read the runbook's ground rules before
anything else: the owner approves every outward step, agents never sign
in, and no account value goes in git, docs, commits or chat.

## Setup (once per machine, by the owner)

Copy [scripts/release.env.example](scripts/release.env.example) to
`.private/release.env` in the main checkout (gitignored) and fill it in.
The scripts find it from any worktree of the repo; `RELEASE_ENV=<file>`
overrides. Check with `git check-ignore -v .private/release.env`.

## Steps

```bash
S=.agents/skills/whenboat-release/scripts
# 1. bump CURRENT_PROJECT_VERSION (apple/project.yml, then xcodegen) and versionCode; commit, push main
git worktree add --detach <scratch>/release-N origin/main      # outside the repo
# 2. Apple: archive and check (CI must be green), then upload with the owner's OK
$S/apple-upload.sh <scratch>/release-N N <scratch>/apple-N
SKIP_ARCHIVE=1 $S/apple-upload.sh --upload <scratch>/release-N N <scratch>/apple-N
# 3. TestFlight (owner OK for submit-beta)
node $S/asc.mjs wait-build com.whenboat.app N IOS              # also MAC_OS; com.whenboat.woodstock N IOS
node $S/asc.mjs groups com.whenboat.app
node $S/asc.mjs add-to-group <publicBetaGroupId> <buildId>
node $S/asc.mjs submit-beta <buildId>
# 4. App Store version: attach the build, screenshots (owner submits in App Store Connect)
node $S/asc.mjs versions com.whenboat.app
node $S/asc.mjs attach-build <versionId> <buildId>
node $S/asc.mjs screenshots <locId> APP_IPHONE_67 <dir> --dry
# 5. Play: signed bundles for both flavors; the owner uploads them in the Play Console
$S/android-bundles.sh <scratch>/release-N N <scratch>/android-N
# 6. update docs/release/testflight.md (status) and docs/state.md
```

`asc.mjs` needs `ASC_KEY_ID` and `ASC_ISSUER_ID` in the environment
(`set -a; . .private/release.env; set +a`); the shell scripts load the
file themselves. `ASC_DRY_RUN=1` prints writes without sending them. Run
the scripts from the main checkout or the release worktree; both work.

## What has been exercised

The scratch versions of these scripts shipped builds 1 to 3. The
generalized versions here have only been syntax-checked and run offline
(usage, missing env, dry-run writes, the CI check against a real commit).
Treat their first real run as UNVERIFIED and watch it.
[references/asc-api.md](references/asc-api.md) lists each App Store
Connect call and whether it has really been made.

## Don't

- Don't upload, submit or press "Send for review" without the owner's yes
  for that build.
- Don't build from a dirty tree or an unpushed commit (the scripts refuse;
  `ALLOW_UNPUSHED=1` exists for dry runs only).
- Don't reuse a build number or `versionCode`. Don't let Xcode change the
  build number (`manageAppVersionAndBuildNumber` is false).
- Don't paste key ids, issuer ids, app ids, group ids or tester addresses
  into docs or commits. Run the
  [hygiene scan](../../../docs/release/open-source.md#keep-it-clean)
  before committing release notes.
