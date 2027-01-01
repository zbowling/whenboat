# Ship a build

How a WhenBoat build reaches TestFlight, the App Store and Google Play.
For a whole version on every channel, start at the
[release runbook](runbook.md); this page has the detail of its store steps.
The runnable parts are in the
[`whenboat-release`](../../.agents/skills/whenboat-release/SKILL.md)
skill. Related pages, not repeated here:

- [checklist.md](checklist.md): owner-only inputs and release blockers.
- [testflight.md](testflight.md): the public tester links, the groups and
  the build status table.
- [store-worksheet.md](store-worksheet.md): listing copy, privacy
  answers, reviewer notes and the screenshot recipe.
- [mac-direct.md](mac-direct.md): the Mac DMG outside the App Store,
  with Sparkle updates, from the same build number.
- [open-source.md](open-source.md#keep-it-clean): what may never be
  committed. Release work touches the most private values in the project.

## Ground rules

- **The owner approves every outward step**: merging to `main`, pushing a
  release branch, each upload, each review submission, Play's "Send for
  review", any public deploy and any message. Ask in chat, naming the build
  and the products, and wait for a yes.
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

1. Everything for the build is verified
   ([whenboat-verify](../../.agents/skills/whenboat-verify/SKILL.md)) and
   merged to `main`. When `main` holds work for a later version, release
   from a `release/<version>` branch instead: cut it from the last release's
   commit and cherry-pick the fixes from `main`. If that commit's
   workflows lack the `release/**` triggers, also cherry-pick the commit
   that added them, before the version bump. `apple`, `Android` and
   `flows` run on its pushes and the scripts accept its commits. `web`,
   `service` and the deploys run on `main` only, and so does the
   [tagged release](ci-release.md).
2. GitHub Actions is green on that exact commit: every workflow that ran,
   `apple` for an Apple build and `Android` for a Play build. The scripts
   check this and refuse to upload otherwise. Both workflows are
   path-filtered and run on the head commit of a push only (a merged pull
   request is one push), so release from the bump commit, the last one of
   its push (section 2). The scheduled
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
`WhenBoatWatch.xcscheme` churn. Make the bump the last commit of a pull
request and, with the owner's go-ahead, merge it by rebase. `apple` and
`Android` then run on exactly that commit of `main`; wait for them. The
rebase gives the commit a new id, so release from the one on `main`, not the
branch's. A `release/<version>` branch takes no pull request: push it with
the bump as its last commit. A newer push doesn't cancel their runs.
`gh workflow run apple.yml` runs on the head of `main`, so if `main` has moved
on, rerun the release commit's own run instead (`gh run rerun <id>`).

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
   A 409 `INVALID_TEXT` means a character it refuses, such as `✕`: write
   the word instead.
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
   **Through the API instead**, in the release worktree:
   `cd <scratch>/release-N && node $S/play-upload.mjs <app> <aab> --mapping <scratch>/android-N/<app>-N-mapping.txt --track <track>`
   uploads the bundle and its R8 mapping (`android-bundles.sh` copies it
   next to the bundle), sets the release with the notes from
   `docs/release/store-listing/play/<app>/`, and commits the edit, which
   sends a completed release to review. `--validate` runs every step and
   discards the edit; `--dry` sends nothing. An app whose first release
   hasn't passed review accepts only `--status draft`. It needs a service
   account with release rights in Play Console and its JSON key at
   `PLAY_SERVICE_ACCOUNT_JSON` (release env file, key kept outside the
   repo).
4. **Managed publishing** can't be turned on before an app's first
   publish. Pass review on closed testing first, then promote to
   production.
5. **Testers** join the testing Google Group, then opt in through the
   track's opt-in link. The group's address stays out of the repo.

### Symbols for crash reports

Without its symbols, a build's crash reports
([flows/sharing.md](../flows/sharing.md#send-crash-reports)) show Android
traces with R8's short names and Apple traces as addresses.
[`crash-symbols.sh`](../../.agents/skills/whenboat-release/scripts/crash-symbols.sh)
sends them to Firebase, and whatever ships a build runs it first:

| Build | Sent by |
|---|---|
| WhenBoat iOS (watch app inside), WhenBoat macOS, Woodstock iOS | `apple-upload.sh --upload`, all three before the first upload |
| WhenBoat and Woodstock for Android | `play-upload.mjs`, before it opens the Play edit |
| The Mac DMG | `mac-direct.sh --publish` |
| A GitHub Release | the same scripts, in [`release.yml`](ci-release.md) |

It goes with the build: the owner's yes to an upload covers its symbols.
Checks and dry runs (no `--upload`, `--validate`, `--dry`) read the symbols
and send none. It needs no account and no key, only the Firebase app id
that is in every copy of the app.

If sending fails three times, the script stops before the store has seen the
build, so the same command can run again. `SKIP_CRASH_SYMBOLS=1` ships
without them. To send them by hand, afterwards or for a bundle uploaded in
Play Console:

```bash
$S/crash-symbols.sh apple <scratch>/apple-N/WhenBoat-iOS.xcarchive   # each archive
$S/crash-symbols.sh android <scratch>/release-N whenboat <scratch>/android-N/whenboat-N.aab   # and woodstock
```

## 7. Screenshots

The store screenshots come from scripts, one set per language:
[`store-screenshots-apple.sh`, `store-screenshots-mac.sh` and
`store-screenshots-android.sh`](../../.agents/skills/whenboat-release/scripts/).
The commands are in the
[release skill](../../.agents/skills/whenboat-release/SKILL.md#store-screenshots-per-language).
Build 4's sets were made by hand and are listed in
[store-worksheet.md](store-worksheet.md#screenshots).

### Store graphics

[`web/brand/store`](../../web/brand/store) sets those screenshots in device
frames under a headline, with the app's 3D bay behind them. `pieces.mjs`
lists every picture: seven for iPhone, six for iPhone Duo (2007 × 2853),
three for iPad, four for Mac, the App
Store search result (3840 × 2560) and product page header (3840 × 1646),
and Google Play's feature graphic. The words are English only.
The `woodstock-` pictures are Woodstock's: six for iPhone, five for iPhone
Duo, three for iPad,
the search result, the header and the feature graphic, with the shuttle's
own 3D model on the estuary.

The search results, headers and iPhone Duo pictures draw the web map's own
tiles (`scan` in `pieces.mjs`). The finest ones come from the public API, so the script needs
a network. It prints each tile that isn't there: that picture is plainer
than it should be.

```bash
cd web && npm ci
node brand/store/shoot.mjs <shots dir> <out dir> [piece name prefix ...]
```

The shots dir has `iphone/`, `ipad/`, `mac/`, `watch/` and `android/`, with
the file names the scripts give (`iphone/01-answer.png`).
`iphone/07-live-boats.png`, the Live boats tab in 3D, is taken by hand.
So are `mac/04-map.png` (the map) and `mac/05-arrive-by.png` (Arrive by).
Woodstock's are under `woodstock/`. Its `iphone/05-live-boats.png` and
`iphone/06-widgets.png` are taken by hand too. So are both apps' iPhone Duo
shots, `duo/` and `woodstock/duo/`.

Apple's sizes and safe areas:
[creative assets](https://developer.apple.com/help/app-store-connect/reference/app-information/creative-assets-specifications/).
The search result and header are submitted from App Store Connect's Asset
Library, without an app version
([Apple's steps](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-assets-from-asset-library)).

### What a run sets up

Each language gets a fresh simulator, or a fresh install on the script's
own emulator, with:

- the real bundled timetable, so no Demo marker shows;
- the device language and the app's language
  (`-AppleLanguages "(es)" -AppleLocale es_US`; Android's per-app and
  system locale);
- the rider placed with the simulated location (CoreLocation,
  `emu geo fix`), so no `Demo location` shows;
- a clean status bar at the store minute with a full battery, set again
  before every shot;
- one instant for every shot of a set, on the first Tuesday the bundled
  timetable covers (`store-expect.py <repo> instant HH:MM`), after
  the ferry before the story's has arrived, so the tables start with a
  ferry still to come. The iPhone's reminder sheet is 2 minutes earlier, so
  its alert is 5 minutes before the leave time; Larkspur's table needs 4:20:

  | Set | Instant | Variable |
  |---|---|---|
  | WhenBoat, iPhone and Mac | 4:20 PM | `STORE_NOW` |
  | WhenBoat, iPhone's `reminder` | 4:18 PM | `STORE_NOW_REMINDER` |
  | WhenBoat, iPad | 4:42 PM | `STORE_NOW_IPAD` |
  | WhenBoat, Android | 4:18 PM | `STORE_NOW` |
  | Woodstock, all | 4:57 PM | `STORE_NOW_WOODSTOCK` |

On Apple the app's clock runs from a minute before the instant and stops
there (`-WBStartNow`, `-WBStopAt`, Debug only). The confirming location fix
lands about 20 s after the first, and then every language shows the same
minute. On Android each scene cold-starts the app three minutes early on
the emulator's running clock and shoots between 4:17:30 and 4:17:55, which
rounds to the same minutes as 4:18:00.

Each language shows its own clock on every platform: 12-hour in en, es,
zh-Hant and tl (`4:20`, `下午4:25`), 24-hour in zh-Hans and vi (`16:20`,
`16:25`), as those regions default. One table holds it (`store-expect.py`'s
`H24`; `store-expect.py <repo> <lang> clock`), and every script sets the
clock explicitly: `-WBClock` on iPhone and Mac, `time_12_24` on Android.
The iPhone's status bar follows the simulator's region, so the app follows
it too.

Taps go by accessibility identifier on Apple (`StoreScreenshots.swift`) and
by the app's own strings for that language on Android
(`store-android-ui.py`; the mode row by the engine's labels). Outputs are
RGB PNGs with no alpha.

### The checks before every shot

Every scene checks its words twice, from the engine catalog in the run's
language (`store-expect.py`):

- **`place`**, on the main screen before the scene acts: `NEAR YOU`, the
  journey line's `30 min walk` and, on Apple, the answer `Leave here in 5 min`
  and the footnote `30 min walk from here`. A launch that settled elsewhere
  goes again.
- **`shot`**, on the surface just before the screenshot: the reminder
  sheet's `5:00 PM ferry` and alert time, the Live Activity's `5:00 ferry`
  and `4:25`, the live countdown's whole line `Leave by 4:25 · 5:00 ferry`
  (the leave alert names the same ferry and leave time), the timetable
  row's leave time, the widget's leave time and ferry, and on Android the
  main screen's headline.

The alert time is 5 minutes before the leave time, or the leave time itself
when less than that is left
([leave-time.md](../domain/leave-time.md#catch-this-boat-one-off-reminders)):

| | Now | Leave by | `Alert at` |
|---|---|---|---|
| iPhone | 4:18 | 4:25 | 4:20 |
| iPad | 4:42 | 4:50 | 4:45 |
| Android | 4:18 | 4:25 | 4:20 |

Woodstock's scenes check the same way without `NEAR YOU`, which its route
block doesn't show: `31 min walk` from Alameda Landing, and at Jack London
Square the iPhone's `Departs in` and Android's `You're at the dock`.

Nothing may be cut at an edge. Before the shot, every main screen, sheet
and timetable scrolls in measured steps to the nearest place where no text
or control straddles the top or the bottom of the view:

- nothing under the status bar or a sheet's bar, so the iPhone reminder
  sheet shows `From` whole at the top;
- on iPhone, a sheet's card counts by its own rounded frame, none of it
  under the bar;
- a sheet's last button whole above the home indicator or the gesture bar
  (6 px clear on Android);
- no row or `Full timetable` half off the bottom, and no line across the
  timetable's 28 pt bottom fade, where it shows half faded, half sharp;
- no row half under a pinned header, such as the iPhone timetable's
  `TODAY · TUE DEC 8`, and no text below it at all, since a descender
  reaches its frame's bottom;
- no timetable or reminder-sheet text ending within 12 pt of the screen's
  bottom (9 pt with its leading), where it reads as running off the screen.
  One exception: the footnote of WhenBoat's iPhone reminder sheet in zh-Hans
  and zh-Hant, where no position shows both it and `From` whole.

A text's frame may pass any other edge by its 3 pt leading. On Android up
to 24 px of a row's padding may pass under the list's edge, never its
text. Of the clean places, the one nearest the content's top wins, so a
drag that coasts past it comes back, and the timetable keeps today's
header and the caveat whenever it can. A scene with no clean place is
rejected (`cut-at-edge-<text>`).

The two platforms find the edges differently:

- **Apple** reads frames from the accessibility snapshot (`settleEdges`,
  `pinnedTop`). A header counts as pinned when a row overlaps it at the
  list's top or when it stayed put while the content moved. The solver
  plans with every row it has seen in the scene at its place in the
  content, never shifts back past the first of them, prefers a clean place
  among them, and has eight tries.
- **Android** reads the UI dump (`store-android-ui.py edges` and `solve`).
  A node cut by its scrolling container straddles the edge or is clipped
  shorter than its siblings, and a main screen's controls count by their
  own frame. A row is judged by its whole box: its height from an earlier
  dump in the scene or, in a list of equal rows, that height; a clipped row
  of unknown height is cut. So the timetable first moves two screens down
  and back to see every row whole, then moves straight to the nearest
  clean place worked out from one dump. The status bar's bottom is read
  again before every scene.

Both test their rules on recorded cases before a run (`StoreEdgeChecks`,
`store-android-ui.py selftest`) and stop if one fails.

On iPhone the shot is the first screenshot with no location arrow beside
the clock, after any scroll indicator has faded. The status-bar override
can't hide the arrow while a location request is open, so the test nudges
the place by a metre to close the request. On Android the shot is taken
again, up to three times, when SystemUI has dropped its Wi-Fi icon
(`store-image blank`).

The iPhone sets are shot on an iPhone 17 Pro Max (1320×2868, the 6.9"
size). On an iPhone 16 Plus (932 pt tall) Woodstock's Spanish reminder
sheet has no clean place. The app draws its rows sharp again under the
timetable's fade, in the 34 pt above the screen's bottom, so a row clear of
the home indicator needs the app to end its list above it.

### Sets come from the manifest

A scene that fails never goes in a set: a missing word, any failed step (on
Apple, any XCTest failure during the scene) or a cut edge. Its shot goes to
`rejected/<app>/<display>/<language>-NN-<scene>-<reason>.png` and the
script exits 1.

Each run records every scene's result in `<out>/manifest.jsonl`: `pass`
with its shot under `runs/<run id>/`, `fail` with the reason, or `gap`.
`store-manifest.py assemble` rebuilds `<out>/<app>/<display>/<language>/`
from it. Each scene's latest entry decides, only a pass puts a picture
there, and `set.tsv` names each picture's run and commit.

A set is for upload only when it's whole, from one run and one clean
commit. `assemble` exits 1 and writes `<out>/NOT-FOR-UPLOAD.txt` when:

- a story scene is missing or failed (the iPhone Lock Screen's documented
  gap is the only stand-in);
- its shots come from more than one run (the Lock Screen's live run may be
  its own run of the same commit);
- its shots come from more than one commit, or from a tree with local
  changes, untracked files included.

Each scene's commit is read before and right after its shot, because bash
reads a running script as it goes. On the iPhone that's the test pass that
shot it (reminder, light, dark, Lock Screen). A shot is refused when the tree was
dirty (`dirty-tree`), HEAD moved (`commit-changed`) or a file in the
checkout was written during it (`tree-touched`), and a run doesn't start
from a dirty tree. `STORE_ALLOW_MIXED=1` turns these into notes for a test
run, and the marker stays until a clean assemble. `store-manifest.py
selftest` checks these rules. Runs that share `<out>` take turns on
`<out>/.manifest.lock`.

To fix one scene, rerun it with `--scenes <scene>` into the same `<out>`,
then rerun the whole set in one run for upload. NN is the scene's place in
the default story; a scene outside the story numbers after it.

### The place and the story

The rider stands at Alameda Point on the Cross-Alameda Trail (37.7788,
-122.2863), 0.7 mi from Seaplane Lagoon: `0.7 mi away · 30 min walk`, or 14
min by bike, for the 5:00 PM ferry: leave by 4:25 on foot, by 4:41 by bike.
That's `Leave here in 5 min` and `21 min` on iPhone, `7 min` and `23 min` on
Android. The iPad's is the 5:25: by 4:50 and 5:06, `8 min` and `24 min`. The
iPhone's timetable and dark scenes stand the same distance west of Golden Gate Ferry's Larkspur
terminal (37.9443, -122.5209). Every figure holds for any fix within 15 m
at 3 to 16 m accuracy. A place much closer reads slow
(`0.3 mi away · 20 min walk`): the journey line shows the travel band's
upper bound, whose fixed allowances dominate a short walk
([travel-time.md](../domain/travel-time.md#lookup-fix--band)).

The story, numbered in this order (`--scenes` overrides it):

| # | WhenBoat iPhone (`APP_IPHONE_67`, 1320×2868) | WhenBoat Android phone (1080×2160) |
|---|---|---|
| 1 | `answer`: `Leave here in 5 min` on foot, Walk chosen in the mode row, `NEAR YOU`, `You · 0.7 mi away · 30 min walk` | `answer`, the same with `7 min` |
| 2 | `mode-picker`: Bike tapped in the mode row at the same place: `Leave here in 21 min`, `14 min bike ride`. Walk is tapped again after the shot, because the way is remembered per departure terminal | `mode-picker`, the same with `23 min` |
| 3 | `reminder`: the reminder sheet (boat horn, alert time, On my way), `From` whole at the top and its last button above the home indicator | `reminder`: the sheet, `Set leave alert` above the gesture bar, the travel stepper in iPhone's words (`Travel to the terminal`) |
| 4 | `lock-screen`: Show on Lock Screen, the Live Activity on the Lock Screen at 4:20 (`Leave by 4:25 · 5:00 ferry`), in dark appearance. A manual step: the automatic run leaves `04-lock-screen.GAP.txt` (see below) | `live-update`: the alert set, the live countdown in the shade |
| 5 | `timetable`: Golden Gate Ferry, Larkspur to San Francisco | `widget`: the home-screen widget, `Leave 4:25`, on a plain night-sky wallpaper with an empty dock |
| 6 | `dark`: Larkspur in dark mode | `timetable`: the full timetable, `4:25` on the 5:00 |

Android's widget and full timetable follow the rider's own minutes
([surfaces.md](../surfaces.md)), so before the widget the script sets
`Bus or another way`'s `Time to` to 30 min, the walk's figure, and taps
Walk again. The widget, the main screen and the timetable then all say
4:25. `bike`, a ride a mile from Larkspur on Apple or from the West End on
Android, is a scene outside the default story.

iPad (`APP_IPAD_PRO_3GEN_129`, 2048×2732) runs `answer`, `mode-picker`,
`reminder` and `dark`, all at Seaplane Lagoon. Woodstock runs `towards-oakland`, `reminder`, `timetable` and `dark`
on iPhone, the same without `timetable` on iPad, and `towards-oakland`,
`later-boats`, `towards-alameda`, `reminder`, `widget`, `timetable` and
`dark` on Android. The Mac (`APP_DESKTOP`,
2880×1800) shows the menu bar with its window open, the main window, and
the window in dark mode. A Debug hook draws them in-process
(`-WBStoreShot`, `StoreShot.swift`) from a copy of the app with its own
bundle id, so an installed WhenBoat is never touched.

### Check every image

Retake a set whenever the UI it shows changes, and open every image
before uploading. Look for the right language with no
English left in the app's chrome or answer (place and operator names stay
as they are, [localization.md](../localization.md#what-is-never-translated)),
nothing clipped, real times, the status bar's time matching the answer,
and no Demo marker. Then upload each language's folder with
`asc.mjs screenshots` (section 5) or in Play Console, after the owner's OK.

Store locales: `es` covers App Store es-MX and es-ES and Play es-419 and
es-ES; `zh-Hant` App Store zh-Hant and Play zh-TW; `zh-Hans` zh-Hans and
zh-CN; `vi` vi; `tl` Play fil only (App Store Connect has no Filipino), as
in [store-listing/](store-listing/README.md).

### Platform notes

- **The iPhone Lock Screen is a manual step.** Its clock and date follow
  `simctl status_bar --time` only with the device in English, and then
  with the weekday of the year 2000. In Spanish and Chinese it draws the
  real time and date. So the automatic run writes `04-lock-screen.GAP.txt`
  in each set instead of a shot. To fill it, pick a Tuesday afternoon that
  isn't a holiday and shoot the whole set on that date: `STORE_NOW` at
  `<date>T16:20:00-08:00`, `STORE_NOW_REMINDER` at 16:18, `STORE_NOW_IPAD`
  at 16:42 and `STORE_NOW_WOODSTOCK` at 16:57. Then, a few minutes before
  4:20, start one Lock Screen run per language together, into the same
  output folder:

  ```bash
  for l in en es zh-Hant zh-Hans vi tl; do
    STORE_NOW=<date>T16:20:00-08:00 STORE_LOCK_NOW=live $S/store-screenshots-apple.sh \
      --skip-build --apps whenboat --devices iphone --languages $l --scenes lock-screen $OUT &
  done; wait
  ```

  Each run starts on the real clock, so its place check reads only
  `NEAR YOU` and `30 min walk`, never the headline. The test sets up the
  Live Activity, locks, waits up to 15 min (`WB_STORE_LOCK_WAIT`) for the
  Lock Screen to read 4:20, and checks the weekday and date in the run's
  language (`Tuesday, December 8`, `martes, 8 de diciembre`,
  `12月8日 星期二`) and the Live Activity's words before it shoots.
  Assembling the run replaces the gap. A run that misses the minute or the
  date goes to `rejected/`.
- **Android permissions.** Each language starts from a fresh install with
  location, notifications and `Alarms & reminders` allowed
  (`appops set … SCHEDULE_EXACT_ALARM allow`). Without exact alarms,
  Android 14+ sets an inexact leave alert whose window opens 10 minutes
  early, and `Time to leave` can arrive in place of the live countdown.
- **The Android widget.** The scene disables the emulator's dock apps and
  app suggestions and clears the launcher; the search bar stays. Both
  apps' widgets come from the launcher's widget picker by its resource ids,
  never its search, which goes through the keyboard (Pinyin composes the
  typed name). The launcher places the widget under the date. The scene
  checks the widget's box starts 40 px or more below the status bar,
  finding it by any of its ferry check's words, case ignored.
- **The Mac** builds with no App Group: an unsigned build can't write the
  group's container, and the bundled timetable wouldn't install. Its answer
  is the story's `Leave here in 5 min`, through `-WBStoreShotTravel 30`, the
  rider's own 30 minutes, since the Mac has no location. The menu-bar
  label's click opens no window in a headless launch, so `StoreShot` draws
  `MenuBarPopover`, the view `MenuBarExtra` shows, in a borderless 340 pt
  window of its own. The log, the manifest and `set.tsv` record it as
  `stand-in`, and the label is inked as a light menu bar draws it.
  `UserDefaults` stay in the Mac's own `~/Library/Preferences` under the
  store build's bundle id, so the script deletes those domains
  (`dev.storeshots.app`, `group.dev.storeshots.shared`) before every launch
  and at the end. A launch whose `-WBStoreShotTravel` found no trip fails
  its shots (`travel-not-applied`). The windows are shot active, so the Mac must be
  unlocked and left alone during a run; an inactive window gives no shot
  (`no-window`). The Mac checks no words or edges.
- **Sizes and storage.** Play phone screenshots stay 1080×2160 (2:1). Raw
  captures and every output folder live outside the repo. Commit only
  downscaled ones under `docs/screenshots/`
  ([open-source.md](open-source.md#keep-it-clean), rule 7).

What has run, and what hasn't, is in
[testing.md](../testing.md#screenshots).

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

<!-- files -->

## Code that follows this page

- **Apple:** [StoreShot.swift](../../apple/WhenBoat/Mac/StoreShot.swift)

<!-- /files -->
