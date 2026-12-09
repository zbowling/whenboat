# Ship a build

How a WhenBoat build reaches TestFlight, the App Store and Google Play.
The runnable parts are in the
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
| App Store Connect | `CURRENT_PROJECT_VERSION` in `apple/project.yml`, then `(cd apple && mise exec -- xcodegen -q)` | Every upload needs a new number for the version. `MARKETING_VERSION` changes only when the owner names a new version. |
| Google Play | `versionCode` in `android/app/build.gradle.kts` | Higher than any `versionCode` Play has seen, ever. `versionName` follows `MARKETING_VERSION`. |

Keep the two numbers the same where you can.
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
4. **What to Test**: `node $S/asc.mjs what-to-test <buildId> "<note>"`,
   or type it on the build's page in App Store Connect (Test Details).
5. **Beta App Review** (owner OK): `node $S/asc.mjs submit-beta <buildId>`.
   The answer is `WAITING_FOR_REVIEW`.

Apple reviews one build per version at a time. To replace a build that is
still waiting, see [testflight.md](testflight.md#how-the-groups-work).

## 5. App Store: the version, screenshots and submission

Each product has its own App Store version, with release type `MANUAL`:
WhenBoat iOS, WhenBoat macOS and Woodstock iOS. Woodstock has no macOS
version, because it has no Mac app.

1. **Find the ids**: `node $S/asc.mjs versions <bundleId>`, then
   `node $S/asc.mjs localizations <versionId>` for the en-US localization.
2. **Listing copy** from [store-worksheet.md](store-worksheet.md), sent
   with raw calls:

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
   in name order. Sets used: `APP_IPHONE_67`, `APP_IPHONE_61`,
   `APP_IPAD_PRO_3GEN_129` and, for the Mac, `APP_DESKTOP`.
5. **App Privacy**: the answers are in
   [store-worksheet.md](store-worksheet.md#apple-app-privacy-nutrition-label);
   the owner presses **Publish** for each app.
6. **Submit** (owner OK): first check the attached build
   (`GET /v1/appStoreVersions/<id>/build`), then submit each version
   through the API: the calls and the pitfalls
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
   publish. Pass review on closed testing first, then promote to
   production.
5. **Testers** join the testing Google Group, then opt in through the
   track's opt-in link. The group's address stays out of the repo.

## 7. Screenshots

From 1.1 the store screenshots come from scripts, one set per language:
[`store-screenshots-apple.sh`, `store-screenshots-mac.sh` and
`store-screenshots-android.sh`](../../.agents/skills/whenboat-release/scripts/)
(commands in the [release skill](../../.agents/skills/whenboat-release/SKILL.md#store-screenshots-per-language)).
Build 4's were made by hand, with throwaway tooling these scripts replace;
its sets are listed in [store-worksheet.md](store-worksheet.md#screenshots).

**What they do.** Each language gets a fresh simulator (or, on Android, a
cleared app on the script's own emulator) on the **real bundled timetable**
(no Demo marker), with the device language and the app's language set
(`-AppleLanguages "(es)" -AppleLocale es_US`; Android's per-app locale and
system locale), the rider placed with the simulator's location
(CoreLocation, `emu geo fix`, so no `Demo location`), and a clean status
bar (the store minute, full battery). Every shot shows the same instant,
`STORE_NOW` (default Tuesday 2026-12-08 9:28 AM PT): on Apple the app's
clock runs from a minute before it and stops there (`-WBStartNow`,
`-WBStopAt`, Debug only), so the confirming location fix can land 20 s
after the first and then every language shows the same minute; on Android
each scene cold-starts the app three minutes early on the emulator's
running clock and takes the shot between 9:27:30 and 9:27:55, which shows
the same rounded-down minutes as 9:28:00 (the status bar says 9:28).
**The clock is each language's own, on every platform**: 12-hour in en,
es, zh-Hant and tl (`9:28`, `上午9:35`) and 24-hour in zh-Hans and vi
(`09:28`, `09:35`), whose regions default to it. One table says which
(`store-expect.py`'s `H24`; `store-expect.py <repo> <lang> clock`), the
figures are written on that clock, and every script sets it explicitly
(the app's `-WBClock` on iPhone and Mac, `time_12_24` on Android, whose
status bar follows it; the iPhone's status bar follows the simulator's
region), so a Mac or emulator set otherwise doesn't leak in (the Mac app
drew 12 hours in zh-Hans on a Mac set to 12, 2026-12-09). Chosen
2026-12-09: the iPhone's status bar follows the device's region (24 hours
in zh-Hans and vi), as a rider's phone there does, so both platforms and
the app follow it, rather than a 12-hour app under a 24-hour status bar
(the iPhone, forced to 12 hours in the app) or a 12-hour Android set
beside a 24-hour iPhone one.

**Every scene is checked twice, on both platforms**, with words from the
engine catalog in that language (`store-expect.py`): its `place` words on
the main screen before it acts (`NEAR YOU`, the journey line's leg `30 min
walk`, the answer `Leave in 7 min` and, on Apple, the footnote `30 min walk
from here`; a launch that settled elsewhere goes again), and its `shot`
words on the surface just before the screenshot: the reminder sheet's
ferry and alert time (`10:10 AM ferry`, `9:35 AM`), the Lock Screen's
Live Activity and Android's live countdown (`10:10 ferry`, `9:35`), the
timetable's row (`leave by 9:35`), the widget's leave time and ferry, and on Android
each main-screen scene's headline at the shot. Woodstock's scenes are
checked the same way, without `NEAR YOU` (Woodstock's route block has no
captions on either platform): `31 min walk` from Alameda Landing; at Jack
London Square, where the rider is at the dock, the iPhone's `Departs in`
and Android's `You're at the dock`; and the catalog's own words on the
sheet, the timetable and the widget.

**Nothing cut at an edge.** Before the shot, every main screen, sheet and
timetable is scrolled, in slow measured steps, to the nearest place where
no text or control straddles the top or the bottom of what shows: nothing
under the status bar, nothing under a sheet's bar (on iPhone the reminder
sheet shows `From` whole at the top, never a blurred ghost behind
`Close`), the sheet's last button whole above the home indicator or the
gesture bar, the notification footnote whole or wholly below the fold, no
row or `Full timetable` half off the bottom, no line across the bottom
of the timetable's own 28 pt fade (`BottomFade` ends just above the home
indicator while the rows go on, sharp, under it, so a line across it shows
half faded, half sharp; Woodstock's two-line notes did, 2026-12-09), and **no row half under a
pinned header**: the iPhone timetable's day header (`TODAY · TUE DEC 8`)
stays at the list's top while its rows pass under it, so its bottom is the
top edge there (a row may sit wholly under it). A header counts as pinned
when another row overlaps it at the list's top, or when it stayed put while
the content moved. On Apple the frames come from the accessibility
snapshot (`settleEdges`, `pinnedTop`); on Android from the UI dump, where a
node cut by its scrolling container either straddles the container's edge
or is clipped to it, shorter than its siblings, and a sticky header is that
container's top the same way, and on a main screen a control's own frame
counts (Woodstock's selected `Towards Oakland` pill, cut flat under the
status bar while its text showed whole, passed on 2026-12-09)
(`store-android-ui.py edges`; Android's timetable headers scroll with their
rows today; the moves are measured, and a main screen keeps its header
where any place allows it, searched in 8 px steps, else scrolls up until
the header is wholly gone). A row is judged by its whole box: its height
is its own from an earlier dump in the scene, else, in a list whose rows
share one height, that height; a row clipped at an edge whose height isn't
known is cut (Woodstock's timetable rows are one, two or three lines tall,
and a clipped three-line row can look like a whole one-line row), so the
timetable is first moved two screens down and back to see every row whole,
then back to its top (the title, the connections caveat and today's
header), and then moved straight to the nearest place where no row is cut,
worked out from one dump (`store-android-ui.py solve`): step by step,
Woodstock's zh-Hans timetable went 40 moves without meeting one. From the
top, the nearest clean place is the one nearest the top, so every language
shows today's header and the caveat whenever a clean place allows it (en,
es, vi and tl had scrolled them away while zh-Hant and zh-Hans showed them,
2026-12-09).
Up to 24 px of a list row's own padding may pass under the list's edge,
never its text (the text sits 30 px or more inside each row; with rows of
three heights no place showed every row to the last pixel). A sheet's last
button counts by its own box, which must end 6 px above the gesture bar's
inset. The status bar's bottom is read again before every scene (63 or 74
px, by the device language; read once at boot it once came out too large). Both check their rules on recorded
cases before a run (`StoreEdgeChecks`, from the 2026-12-09 timetable whose
`9:25 departed` row sat half under the header and passed;
`store-android-ui.py selftest`), and stop if one fails. Of the clean places the one nearest the content's top is taken, so a
drag that coasts past one comes back to it (Woodstock's sheet once coasted
43 pt for a 9 pt ask and hid its first card's top under the bar). On the
iPhone a sheet's cards (its form's cells, each with its own fill) count by
their own frame at the top: a card whose rounded top is under the sheet's
bar is cut even with its text whole below it (Woodstock's Spanish
reminder, 2026-12-09, passed on its text), with none of it allowed under
the bar (a card's fill has no leading: with a text's 3 pt its top met the
bar's divider and lost the start of its rounded corner). No timetable
row's text, and no text of a reminder sheet (its footnote), may end within
12 pt of the screen's bottom, 9 pt of it with its leading
(`10:26 leave 9:53`, whole, sat 4 pt from it and read as running off the
screen, and so did the Spanish sheet's footnote, `aplicando.`). The
iPhone sets are shot on an iPhone 17 Pro Max (1320×2868, the 6.9" size):
on an iPhone 16 Plus (1290×2796, 932 pt tall) Woodstock's Spanish
reminder sheet has no place with its first card under no bar and its
footnote 12 pt clear of the bottom (5 pt short), and on the 17 Pro Max's
956 pt it has one. That is as far as the tooling can go: the app draws its rows
sharp again under its fade, in the 34 pt above the screen's bottom, and
with the fade rule a 20 pt line fits there only in a 22 pt strip (none at
a 20 pt margin, tried 2026-12-09); a row clear of the home indicator
needs the app to end its list above it. A text's frame may
pass an edge by its leading (3 pt) with nothing showing, but not below a
pinned header at all: a descender reaches a frame's bottom (the `p` of
`podrías` peeked out under `HOY · MAR 8 DIC` with 3 pt allowed, and a
sliver of it with 1). The iPhone's solver
never shifts back past the first row its snapshot reports, and takes a
clean place within the rows it has seen before one past the last of them
(a list reports only the rows on screen, so a row beyond would come in
unseen: Woodstock's Spanish timetable went back and forth between two
places, then on into new rows, until its tries ran out). It plans with
every row it has seen in the scene, each where it sits in the content (the
moves are measured), not just the last snapshot's, and has eight tries. A scene with no
clean place is rejected (`cut-at-edge-<text>`).

**A scene that fails never goes in the set**: a missing word, any failed
step (on Apple, any XCTest failure while the scene runs: a missing button,
a tap that didn't land), or its edges. Its shot is written to
`rejected/<app>/<display>/<language>-NN-<scene>-<reason>.png` (the reason
is the first failure) and the script exits 1. **Every set is assembled from
the manifest**: each run (its id, the commit) records every scene's result
in `<out>/manifest.jsonl` (`pass` with its shot under `runs/<run id>/`,
`fail` with the reason, or `gap`), and `store-manifest.py assemble`
rebuilds `<out>/<app>/<display>/<language>/` from it: for each scene its
latest entry decides, only a pass puts a picture there, and anything else
in the folder is removed. So every picture in a set passed its checks in
the run that took it, and `set.tsv` says which run and commit. **A set is
whole, one run and one build**: `assemble` exits 1 (and writes
`<out>/NOT-FOR-UPLOAD.txt`) when a set is missing a story scene (never
shot, or its latest result a failure; a documented gap, the iPhone Lock
Screen's manual step, is the only stand-in, and a gap for any other scene
is refused), when its shots come from more than one run (the Lock Screen's
live run alone may be its own run, of the same commit), or from more than
one commit or a tree with local changes (`-dirty`, untracked files
included; ignored build output isn't). Each scene's commit is read before
and right after its shot, not once at the run's start (bash reads a
running script as it goes: an edit partway through a run changes what the
rest of it does); on the iPhone that's the test pass that shot it (light,
dark, Lock Screen: three passes, each scene recorded with its own pass's
reading), on Android and the Mac the scene itself. A shot from a tree with
local changes, after HEAD moved during the run, or with any file in the
checkout written while it was shot (an edit made and undone) is refused
(`dirty-tree`, `commit-changed`, `tree-touched`); a run doesn't start from
a dirty tree at all. `STORE_ALLOW_MIXED=1` makes all of that a
note for a test run, and the marker stays until a clean assemble
(`store-manifest.py selftest` checks these rules). Runs that share
`<out>` (the Lock Screen's six) take turns on `<out>/.manifest.lock`.
Rerun a failed scene with `--scenes <scene>` into the same `<out>` to see
it pass, then rerun the whole set in one run for upload: a scene keeps its number (NN is its place in the default story; a scene outside
the story numbers after it, by its place in the script's list of every
scene, so it never takes a story scene's number). The status bar's demo mode
(Android: the store minute, full battery, no notification icons) is set
again just before every shot. On iPhone the shot is the first screenshot
with no location arrow beside the clock, no fading ghost of it and the clock
in its own place (read from the pixels; the override can't hide the arrow,
which shows while the app's location request is open, and a standing
simulated location keeps it open: the test nudges the place by a metre
meanwhile), and is taken after a scroll's indicator has faded. On Android
the shot is taken again (up to three times, then rejected) when SystemUI
has dropped its Wi-Fi icon (`store-image blank` on the icon's place). Taps go by
accessibility identifier (Apple, `StoreScreenshots.swift`) or by the app's
own strings for that language (Android, `store-android-ui.py`; the mode
row's segments by the engine's labels), so every language runs the same
steps. Outputs are RGB PNGs with no alpha.

**The place**: Alameda Point on the Cross-Alameda Trail (37.7788,
-122.2863), 0.7 mi from Seaplane Lagoon: `0.7 mi away · 30 min walk`, 14
min by bike, for the 10:10 ferry: `Leave in 7 min`, leave by 9:35; by bike
`Leave in 23 min`, by 9:51. Apple's timetable and dark scenes stand the
same distance west of Golden Gate Ferry's Larkspur terminal (37.9443,
-122.5209): `0.7 mi away · 30 min walk`, the 10:10 ferry, `Leave in 7 min`.
Every figure holds for any fix within 15 m at 3 to 16 m accuracy, so the
simulator's metre-sized nudges never change it. The places were moved on
2026-12-08 because the old ones read oddly (`0.3 mi away · 20 min walk`,
`0.2 mi away · 19 min walk`): the journey line shows the travel band's
upper bound, which adds fixed allowances that dominate a short walk (see
[travel-time.md](../domain/travel-time.md#lookup-fix--band); the routed
walk from the old Alameda spot is 695 m, about 8 min). From 0.7 mi the same
allowances read as a slow but believable walk.

**The story** (numbered in this order; `--scenes` overrides it):

| # | WhenBoat iPhone (`APP_IPHONE_67`, 1320×2868) | WhenBoat Android phone (1080×2160) |
|---|---|---|
| 1 | `answer`: `Leave in 7 min` on foot, Walk chosen in the mode row, `NEAR YOU`, `You · 0.7 mi away · 30 min walk` | `answer`, the same |
| 2 | `mode-picker`: Bike tapped in the mode row at the same place: `Leave in 23 min`, `14 min bike ride`; Walk is tapped again after the shot (the way is remembered per departure terminal, so the scenes after it leave Seaplane Lagoon on foot) | `mode-picker`, the same |
| 3 | `reminder`: the reminder sheet (boat horn, alert time, On my way), `From` whole at the top and its last button above the home indicator | `reminder`: the sheet, `Set leave alert` above the gesture bar, the travel stepper in iPhone's words (`Travel to the terminal`, `Trayecto a la terminal`; it never names the way) |
| 4 | `lock-screen`: Show on Lock Screen, the Live Activity on the Lock Screen at 9:28 (`Leave by 9:35 · 10:10 ferry`), in dark appearance (the default wallpaper's dark, calm variant). **The manual step**: the automatic run leaves `04-lock-screen.GAP.txt` in every language (see below) | `live-update`: the alert set, the live countdown in the shade |
| 5 | `timetable`: Golden Gate Ferry, Larkspur to San Francisco | `widget`: the home-screen widget, `Leave 9:35`, on a plain night-sky wallpaper with no other apps in the dock |
| 6 | `dark`: Larkspur in dark mode | `timetable`: the full timetable, `leave 9:35` on the 10:10 |

Android's widget and full timetable follow the rider's own minutes (by
design, [surfaces.md](../surfaces.md)), so before the widget the script
answers `Bus or another way`'s `Time to` with 30 min, the walk's figure,
and taps Walk again: the widget, the main screen and the timetable then
all say 9:35. (`bike`, a ride a mile from Larkspur on Apple or from the
West End on Android, is still a scene, out of the default story.)

iPad (`APP_IPAD_PRO_3GEN_129`, 2048×2732) runs the iPhone story without the
Lock Screen; its timetable sits beside the answer. Woodstock (iPhone, iPad,
Android): `towards-oakland`, `towards-alameda`, `reminder`, `timetable`,
`dark` (Android adds `widget`). The Mac (`APP_DESKTOP`, 2880×1800): the menu
bar with its window open, the main window, and the window in dark mode,
drawn in-process by a Debug hook (`-WBStoreShot`, `StoreShot.swift`) from a
copy of the app with its own bundle id, so the owner's installed WhenBoat
is never touched.

**Check every image yourself** before uploading: the right language with
no English left in the app's chrome or answer (place and operator names
stay as they are, [localization.md](../localization.md#what-is-never-translated)),
nothing clipped, real times, the status bar's time matching the answer, and
no Demo marker. Then upload each language's folder with `asc.mjs
screenshots` (section 5) or in Play Console, after the owner's OK. Store
locales: `es` covers App Store es-MX and es-ES and Play es-419 and es-ES;
`zh-Hant` App Store zh-Hant and Play zh-TW; `zh-Hans` zh-Hans and zh-CN;
`vi` vi; `tl` Play fil only (App Store Connect has no Filipino), as in
[store-listing/](store-listing/README.md).

Known limits (2026-12-08):

- The dark `lock-screen` scene shows the Live Activity's dark palette (one
  palette for every color, on `main` since 2026-12-08).
- **The iPhone Lock Screen can't be pinned, so `lock-screen` is a manual
  step.** Its big clock and date follow `simctl status_bar --time` only
  with the device in English, and then with the weekday of the year 2000
  (`Fri Dec 8` for Tuesday 2026-12-08: no date the bundled timetable
  covers has the same weekday in 2000). In Spanish and Chinese it draws the
  real time and date whatever the override says, an ISO instant or a plain
  `9:28` (2026-12-08, iOS 27.2). So the automatic run takes no Lock Screen
  shot in any language and writes `04-lock-screen.GAP.txt` in its place,
  keeping the numbers the same in every set. **To fill it**, on a Tuesday
  morning (other weekdays have the same 10:10 boats; check the day isn't a
  holiday): shoot the whole set that day with `STORE_NOW=<that
  date>T09:28:00-08:00`, so every date agrees, then start one Lock Screen
  run per language a few minutes before 9:28, at the same time, into the
  same output folder (the set's build and manifest; no `APPLE_LOCK`, which
  would queue them past the minute):

  ```bash
  for l in en es zh-Hant zh-Hans vi tl; do
    STORE_NOW=<date>T09:28:00-08:00 STORE_LOCK_NOW=live $S/store-screenshots-apple.sh \
      --skip-build --apps whenboat --devices iphone --languages $l --scenes lock-screen $OUT &
  done; wait
  ```

  Each run starts on the real clock, so at launch the answer still reads
  more minutes than the shot will (`Leave in 11 min` at 9:24): the live
  run's place check is `NEAR YOU` and the journey line's `30 min walk`
  only, never the headline, and the figures are checked at the shot (the
  Live Activity's `10:10 ferry` and `9:35`). Starting early is right.
  Each test sets up the Live Activity, locks, and waits (up to 15 min,
  `WB_STORE_LOCK_WAIT`) until the Lock Screen reads 9:28, then checks that
  its weekday and date are `STORE_NOW`'s in the run's language (`Tuesday,
  December 8`, `martes, 8 de diciembre`, `12月8日 星期二`: a run on the
  wrong morning reads 9:28 too) and the Live Activity's words, and shoots.
  Each pass is recorded as `04-lock-screen` and replaces the GAP in its set
  when the run assembles it; nothing is copied by hand. A run that misses
  the minute or the date goes to `rejected/`. (The date check is written
  but hasn't met a live Lock Screen yet: UNVERIFIED.)
- Each Android language starts from a fresh install with location,
  notifications and **Alarms & reminders** allowed (`appops set …
  SCHEDULE_EXACT_ALARM allow`, as a rider who allowed it from the sheet's
  link). Without the last, a fresh install on Android 14+ sets an inexact
  leave alert whose window opens 10 minutes before the leave time (9:25 for
  9:35), and the system could deliver `Time to leave` right after the alert
  was set, in place of the live countdown: the es and zh-Hant `live-update`
  failures of 2026-12-08 (seen in `dumpsys alarm`: a LEAVE_ALERT at 9:25
  with a 10-minute window).
- The Android widget scene disables the emulator's own dock apps
  (Phone, Messages, Gmail, Chrome, Camera) and app suggestions, and
  clears the launcher, so the dock is empty; the launcher's search bar
  stays. The emulator is thrown away afterwards. Both apps' widgets are
  added from the launcher's widget picker by the picker's resource ids (a
  long press on the home screen, its second item, the app's entry scrolled
  to, the preview, Add), never through the picker's search, which goes
  through the keyboard (in Chinese, Pinyin took the typed name as a
  composition). The launcher puts it on its first free row, under the date
  (At a Glance); WhenBoat's own `Add the widget to your home screen` pinned
  it on the top row, right under the status bar and with no date
  (2026-12-09), and Woodstock has no such row. The scene checks the
  widget's own box starts 40 px or more below the status bar, finding the
  widget by any of its ferry check's words, case ignored (Spanish writes
  `Inicio de viaje a las 10:10` at the line's start, where the check's
  first form is lower-case).
- iPad hasn't been run with this story yet. WhenBoat on iPhone was shot
  in en, es, zh-Hant, zh-Hans and vi and Woodstock on iPhone in the same
  five, the iPhone Lock Screen excepted (the manual step above), and the
  Android phone in all six languages for WhenBoat and Woodstock
  (2026-12-09, every scene passing its words and edges, the sets assembled
  from the manifest). The Mac
  builds with no App Group (unsigned, it may not write the group's
  container: the bundled timetable didn't install and the window read
  `Couldn't download the timetable`) and names each look to the app. Its
  answer is the story's (`Leave in 7 min`: `-WBStoreShotTravel 30`, the
  rider's own 30 minutes to Seaplane Lagoon; the Mac has no location, and
  the default 10 minutes read `Leave in 27 min`). **The menu-bar window**:
  the label's click (an `NSStatusBarButton` press, what an accessibility
  press does too) opens no window in the headless launch on macOS 27, with
  the app activated first or not (2026-12-09), so `StoreShot` draws the
  very view `MenuBarExtra` shows (`MenuBarPopover` on the same model, 340
  pt wide) in a borderless window of its own, and the run's log says
  which it drew (`popover: stand-in` or `menu-bar-window`), and so do the
  manifest and `set.tsv` (`source` `stand-in`); the label,
  drawn white for the menu bar's vibrancy, is inked as a light menu bar
  draws it. The popover's screen is a 640 pt scroller, so its last row
  shows where the scroller ends, as a rider sees it on opening. The
  scratch home (`CFFIXED_USER_HOME`) doesn't move the app's settings:
  `UserDefaults` stay in the Mac's own `~/Library/Preferences` under the
  store build's bundle id, so the script deletes those domains
  (`dev.storeshots.app`, `group.dev.storeshots.shared`; never the
  installed WhenBoat's) before every launch and at the end, and a launch
  whose `-WBStoreShotTravel` found no trip to set fails its shots
  (`travel-not-applied`) instead of showing another answer. Run in en and
  zh-Hans on 2026-12-09, all three shots in each. The Mac checks no words
  or edges.
- Play phone screenshots stay 1080×2160 (2:1). Raw captures and every
  output folder live outside the repo. Commit only downscaled ones under
  `docs/screenshots/` ([open-source.md](open-source.md#keep-it-clean),
  rule 7).

## 8. Afterwards

- Add a row to the status table in [testflight.md](testflight.md#status):
  build, date, what was uploaded and submitted.
- Update [../state.md](../state.md): the "At a glance" table and the
  [build and beta history](../state.md#build-and-beta-history).
- Update [CHANGELOG.md](../../CHANGELOG.md) with each build: its build
  numbers under the version, and when a version reaches a store, move
  `[Unreleased]` under `[x.y.z] - date`
  ([whenboat-writing](../../.agents/skills/whenboat-writing/references/readme-and-changelog.md#changelog)).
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
  tried.
- **App Store version in review**: "Remove from review" on the version
  page (or `PATCH /v1/reviewSubmissions/<id>` with `canceled: true`; the
  version then shows `DEVELOPER_REJECTED`, your own withdrawal, not Apple's),
  attach the new build (`attach-build`), and submit again (the full
  replacement hasn't been done for this project).
- **Play release in review or live on a track**: create a new release on
  the same track with a higher `versionCode`; a `versionCode` is never
  reused (not done for this project).
- **A data or API problem** is not a build problem: see
  [../operations.md](../operations.md#roll-back) for the service.
