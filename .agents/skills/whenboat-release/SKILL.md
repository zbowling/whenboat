---
name: whenboat-release
description: Ship a WhenBoat build to TestFlight, the App Store and Google Play — bump the build numbers, archive and upload WhenBoat iOS, WhenBoat macOS and Woodstock iOS from a clean worktree at a pushed, CI-green commit, drive App Store Connect through its API (processing, beta groups, Beta App Review, the App Store version's build and screenshots), and build the signed Android bundles for both flavors. Use this when asked to "ship a build", "cut beta N", "upload to TestFlight", "submit for review", "push to Play", update store screenshots or listing copy, or replace a build in review. Every upload and submission needs the owner's explicit OK first.
---

# Ship a WhenBoat build

The runbook, with the why and the console steps, is
[docs/release/ship-a-build.md](../../../docs/release/ship-a-build.md).
This skill is the runnable part. Read the runbook's ground rules before
anything else: the owner approves every outward step (pushing `main`
included), agents never sign in, and no account value goes in git, docs,
commits, PR text or reports. Ids the scripts print are for the next command
in this session only.

## Setup (once per machine, by the owner)

Copy [scripts/release.env.example](scripts/release.env.example) to
`.private/release.env` in the main checkout (gitignored) and fill it in.
Every script, `asc.mjs` included, finds it from the main checkout or any
worktree of the repo; `RELEASE_ENV=<file>` overrides. Check with
`git check-ignore -v .private/release.env`. It holds no passwords.

## Steps

```bash
S=.agents/skills/whenboat-release/scripts
# 1. bump CURRENT_PROJECT_VERSION (apple/project.yml, then xcodegen) and versionCode;
#    commit; with the owner's go-ahead push main with the bump as the head of its push
git worktree add --detach <scratch>/release-N <bump-sha>       # outside the repo, at the bump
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
# 6. afterwards: testflight.md status, state.md, CHANGELOG.md, then a parity pass (runbook section 8)
```

## Store screenshots (per language)

Runbook section 7 has the story, the sizes and what to check. Output goes
outside the repo; nothing here touches App Store Connect or Play Console.

```bash
S=.agents/skills/whenboat-release/scripts
OUT=<scratch>/shots-1.1
# iPhone 6.7" (APP_IPHONE_67) and iPad 12.9" (APP_IPAD_PRO_3GEN_129), both apps;
# a new simulator per app, device and language, deleted afterwards
APPLE_LOCK=<scratch>/apple-verify.lock $S/store-screenshots-apple.sh --languages en,es $OUT
$S/store-screenshots-apple.sh --apps whenboat --devices iphone --languages es --skip-build $OUT
# Mac (APP_DESKTOP, 2880x1800), WhenBoat only (also run by the line above unless --devices leaves out mac)
$S/store-screenshots-mac.sh --languages en,es $OUT
# Play phone (1080x2160), both flavors, on a new emulator on a free port, deleted afterwards
$S/store-screenshots-android.sh --languages en,es --port 5610 $OUT
```

Every script defaults to all six languages (`en,es,zh-Hant,zh-Hans,vi,tl`)
and the 1.1 story (the answer, the mode row with Bike tapped, the reminder,
the Lock Screen or the live countdown, the widget, the timetable, dark);
`--scenes` overrides it. Every scene, on both platforms and in both apps,
checks words from the engine catalog in that language (`store-expect.py`):
the place's on the main screen before it acts (NEAR YOU, the journey line,
the answer, the footnote) and the surface's just before its shot (the
sheet's ferry and alert time, the Live Activity or live countdown, a
timetable row, the widget), at the same pinned minute (9:28, the 10:10
ferry). Before the shot each scene scrolls until nothing is cut at an edge
(no row or link half under a bar, half under a list's pinned header such
as the timetable's day header, or off the bottom; the edge rules check
themselves on recorded cases before a run). A scene that fails a
check, a step or its edges goes to `rejected/` with the reason in its file
name and the script exits 1. Every result goes into `<out>/manifest.jsonl`
(run id, commit, scene, language, pass/fail/gap) and the sets are rebuilt
from it (`store-manifest.py assemble`): each scene's latest result decides,
and only a pass, from the run whose checks it passed, puts a picture in the
set (`set.tsv` lists each file's run and commit). A set missing a story
scene (a failure; only a documented gap stands in), from more than one run
(the Lock Screen's live run excepted) or commit, or from a dirty tree makes
`assemble` exit 1 and leaves `<out>/NOT-FOR-UPLOAD.txt`; each scene's
commit is read before and right after its shot (on the iPhone, its test
pass), and a dirty tree, a moved HEAD or a file written meanwhile is
refused there
(`STORE_ALLOW_MIXED=1` for a test run). The iPhone Lock Screen
can't be pinned: the automatic run records a gap (`04-lock-screen.GAP.txt`)
and the shot is a manual step on the store morning (runbook section 7),
run into the same `<out>`. Then open every PNG.

Run them from the main checkout or any worktree; every script reads the
env file itself. `ASC_DRY_RUN=1` prints writes without sending them.
Output folders must be outside the repo: their logs hold the key id and
issuer id, and the scripts refuse a folder inside a checkout.

**CI gate.** The `apple` and `Android` workflows are path-filtered and run
on the head commit of a push only. Push the bump as the last commit of its
push and cut the release worktree at it, or the scripts stop with "no run
of apple". A run cancelled by a newer push needs `gh run rerun <id>`.

## What has been exercised

Store screenshots (2026-12-09): `store-screenshots-apple.sh` on iPhone 6.7"
(answer, mode-picker, reminder, timetable, dark) and
`store-screenshots-android.sh` on a 1080x2160 emulator (the whole story),
WhenBoat, en, es and zh-Hant: every scene passed its words and its edges,
and the sets were assembled from the manifest. That iPhone timetable had a
row half under its pinned day header, which the edge check of the day
missed; the check now counts the header as the top edge, and a list row
that is one button by its texts. Rerun on the iPhone timetable scene in en
and es (2026-12-09): the header was found pinned on the real accessibility
tree, and both shots passed with no row cut at either edge. Android, the
whole story for WhenBoat and Woodstock in all six languages (en, es,
zh-Hant, zh-Hans, vi, tl; 2026-12-09): every scene passed its words and
edges and every set is one commit's, assembled from the manifest; the run
added Woodstock's own place checks, its widget from the
launcher's picker, whole-box rows and the timetable's solver. Apple's
iPhone, WhenBoat and Woodstock in en, es, zh-Hant, zh-Hans and vi
(2026-12-09), the Lock Screen excepted. The Lock Screen's live run and the
iPad are written but not yet run with this story.

The scratch versions of these scripts shipped builds 1 to 3. Build 4's
What to Test note went in with `asc.mjs what-to-test` (2026-12-08,
runbook step 4). Otherwise the generalized versions here are recorded as
syntax-checked and run offline only (usage, missing env, dry-run writes,
the CI check against a real commit). Treat their first real run as
UNVERIFIED and watch it.
[references/asc-api.md](references/asc-api.md) lists each App Store
Connect call and whether it has been made against the real API.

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
`node $S/listing-check.mjs --play-notes
whenboat` prints Play's release notes in its `<locale>` tag form.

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
