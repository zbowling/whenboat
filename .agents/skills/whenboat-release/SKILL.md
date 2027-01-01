---
name: whenboat-release
description: Ship a WhenBoat build to TestFlight, the App Store and Google Play — bump the build numbers, archive and upload WhenBoat iOS, WhenBoat macOS and Woodstock iOS from a clean worktree at a pushed, CI-green commit, drive App Store Connect through its API (processing, beta groups, Beta App Review, the App Store version's build and screenshots), and build the signed Android bundles for both flavors. Use this when asked to "ship a build", "cut beta N", "upload to TestFlight", "submit for review", "push to Play", update store screenshots or listing copy, or replace a build in review. Every upload and submission needs the owner's explicit OK first.
---

# Ship a WhenBoat build

A GitHub Release is the normal way to ship: publishing a pre-release
tagged `v<version>-<build>` sends every app to testers, and marking it a
release promotes the same binaries to production after the owner approves
the run ([docs/release/ci-release.md](../../../docs/release/ci-release.md)).
Cutting a release is an outward step like any upload: only with the
owner's OK. The scripts below are what the workflow runs, and the fallback
when it can't.

For a whole version, follow
[docs/release/runbook.md](../../../docs/release/runbook.md) in order: it covers
every channel, the Mac DMG and the service included. The
store steps, with the why and the console steps, are in
[docs/release/ship-a-build.md](../../../docs/release/ship-a-build.md).
This skill is the runnable part. Read its ground rules before
anything else: the owner approves every outward step (merging to `main`
included), agents never sign in, and no account value goes in git, docs,
commits, PR text or reports. Ids the scripts print are for the next command
in this session only.

## Setup (once per machine, by the owner)

Copy [scripts/release.env.example](scripts/release.env.example) to
`.private/release.env` in the main checkout (gitignored) and fill it in.
Every script, `asc.mjs` included, finds it from the main checkout or any
worktree of the repo; `RELEASE_ENV=<file>` overrides. Check with
`git check-ignore -v .private`. It holds no passwords.

## Steps

```bash
S=.agents/skills/whenboat-release/scripts
# 1. bump CURRENT_PROJECT_VERSION (apple/project.yml, then xcodegen) and versionCode;
#    commit it last on a branch, open its pull request and, with the owner's go-ahead, merge
#    it by rebase (or push release/<version>, for a release without main's newer work)
git fetch origin && git worktree add --detach <scratch>/release-N <bump-sha>   # outside the repo, at the bump's commit on main or release/<version>
# 2. Apple: archive and check (CI must be green), then upload with the owner's OK
$S/apple-upload.sh <scratch>/release-N N <scratch>/apple-N
SKIP_ARCHIVE=1 $S/apple-upload.sh --upload <scratch>/release-N N <scratch>/apple-N
# 3. TestFlight (owner OK for the note and for submit-beta)
node $S/asc.mjs wait-build com.whenboat.app N IOS              # also MAC_OS; com.whenboat.woodstock N IOS
node $S/asc.mjs groups com.whenboat.app
node $S/asc.mjs add-to-group <publicBetaGroupId> <buildId>
node $S/asc.mjs what-to-test <buildId> "<owner-approved note>" # or type it in Test Details
node $S/asc.mjs submit-beta <buildId>
# 4. App Store version: attach the build, screenshots (owner submits in App Store Connect)
node $S/asc.mjs versions com.whenboat.app
node $S/asc.mjs attach-build <versionId> <buildId>
node $S/asc.mjs screenshots <locId> APP_IPHONE_67 <dir> --dry
# 5. Play: signed bundles for both flavors; upload and Send for review only after the owner's yes
$S/android-bundles.sh <scratch>/release-N N <scratch>/android-N
#    then, in the release worktree, each app: --validate first, then the same command without it
#    (an app whose first release hasn't passed review takes only --status draft: add it for that app)
(for app in whenboat woodstock; do
  m=<scratch>/android-N/$app-N-mapping.txt; map=(); [ -f "$m" ] && map=(--mapping "$m")
  (cd <scratch>/release-N && node $S/play-upload.mjs $app <scratch>/android-N/$app-N.aab "${map[@]}" --track production --validate) || { echo "$app failed; stop here"; exit 1; }
done)
# 5b. Mac DMG (Developer ID, Sparkle; docs/release/mac-direct.md): build, then publish with the owner's OK
$S/mac-direct.sh <scratch>/release-N N <scratch>/mac-N
SKIP_BUILD=1 $S/mac-direct.sh --publish <scratch>/release-N N <scratch>/mac-N
# 6. afterwards: testflight.md status, state.md, CHANGELOG.md, then a parity pass (runbook section 8)
```

Every upload above sends the build's crash symbols to Firebase first
(`crash-symbols.sh`; the same yes covers them). A bundle uploaded in Play
Console by hand needs it run by hand:
[runbook](../../../docs/release/ship-a-build.md#symbols-for-crash-reports).

## Store screenshots (per language)

Runbook section 7 has the story, the sizes and what to check. Output goes
outside the repo; nothing here touches App Store Connect or Play Console.

```bash
S=.agents/skills/whenboat-release/scripts
OUT=<scratch>/shots-1.1
# iPhone 6.9" (APP_IPHONE_67, shot on an iPhone 17 Pro Max) and iPad 12.9" (APP_IPAD_PRO_3GEN_129), both apps;
# a new simulator per app, device and language, deleted afterwards
$S/store-screenshots-apple.sh --languages en,es $OUT
$S/store-screenshots-apple.sh --apps whenboat --devices iphone --languages es --skip-build $OUT
# Mac (APP_DESKTOP, 2880x1800), WhenBoat only (also run by the line above unless --devices leaves out mac)
$S/store-screenshots-mac.sh --languages en,es $OUT
# Play phone (1080x2160), both flavors, on a new emulator on a free port, deleted afterwards
$S/store-screenshots-android.sh --languages en,es --port 5610 $OUT
```

Every script defaults to all six languages (`en,es,zh-Hant,zh-Hans,vi,tl`)
and the 1.1 story; `--scenes` overrides it. Then:

1. Read the result. A scene that fails a word check, a step or its edges
   goes to `rejected/` with the reason in its file name, and the script
   exits 1. Rerun that scene with `--scenes <scene>` into the same `<out>`.
2. Rerun the whole set in one run from a clean tree for upload.
   `store-manifest.py assemble` rebuilds the sets from
   `<out>/manifest.jsonl` and writes `<out>/NOT-FOR-UPLOAD.txt` when a set
   is missing a scene or mixes runs, commits or a dirty tree.
3. Shoot the iPhone Lock Screen by hand on the store afternoon, into the
   same `<out>`. The automatic run leaves `04-lock-screen.GAP.txt` for it.
4. Open every PNG.

Runbook section 7 has the story, the checks and the rules behind them.

Run them from the main checkout or any worktree; every script reads the
env file itself. `ASC_DRY_RUN=1` prints writes without sending them.
Output folders must be outside the repo: their logs hold the key id and
issuer id, and the scripts refuse a folder inside a checkout.

**CI gate.** The `apple` and `Android` workflows are path-filtered and run
on the head commit of a push only; a merged pull request is one push. Make
the bump the last commit of its pull request, or of its push to a release
branch. Cut the release worktree at the commit the run is on: the merge gives
it a new id, so that is the one on `main`, or the one pushed to the release
branch. At any other the scripts stop with "no run of apple". A newer push
doesn't cancel these runs. On `main` it can still cancel `service` or `web`;
rerun a cancelled one with `gh run rerun <id>`.

## What has been exercised

The store screenshot scripts have shot every set but the iPhone Lock
Screen; [testing.md](../../../docs/testing.md#screenshots)
lists the runs. Of the upload scripts, only `asc.mjs what-to-test` has
made a real write. The rest have run offline (usage, missing env, dry-run
writes, the CI check against a real commit; for `play-upload.mjs`, dry
runs and a token request with a throwaway key), so watch the first real
run of each. [references/asc-api.md](references/asc-api.md) lists each App
Store Connect call and whether it has been made against the real API.

## Listing text in every language

The store listings (App Store name, subtitle, promotional text,
description, keywords, What's New; Play title, short and full description,
release notes) live as one JSON per app and locale in
[docs/release/store-listing/](../../../docs/release/store-listing/README.md),
which also says how to apply them. After any edit, run
`node $S/listing-check.mjs`: it fails on any field over its store's limit
(Apple keywords in UTF-8 bytes), a missing locale or field, a wrong app
name, markup or a bad keyword list, and on the words in every language:
`Walk or drive` or a translation of it, a terminal the bundled timetable's
catalog doesn't have (Pier 41, any `Pier <n>`), a WhenBoat description that
doesn't name all four operators twice, or a Woodstock field naming any
operator but San Francisco Bay Ferry (the full list:
[store-listing/README.md](../../../docs/release/store-listing/README.md)).
`node $S/listing-check.mjs --play-notes whenboat` prints Play's release notes in its `<locale>` tag form.

## Don't

- Don't upload, submit or press "Send for review" without the owner's yes
  for that build.
- Don't build from a dirty tree or an unpushed commit (the scripts refuse;
  `ALLOW_UNPUSHED=1` exists for dry runs only).
- Don't reuse a build number or `versionCode`. Don't let Xcode change the
  build number (`manageAppVersionAndBuildNumber` is false).
- Don't paste key ids, issuer ids, app ids, group ids or tester addresses
  into docs, commits or reports, and don't quote the output folders' logs.
  Run the [hygiene scan](../../../docs/release/open-source.md#keep-it-clean)
  before committing release notes. Release notes, store copy and reviewer
  notes state facts about data sources and never legal analysis (root
  `AGENTS.md`).
