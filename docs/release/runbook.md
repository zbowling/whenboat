# Release runbook

One version, from merged features to live everywhere. Work down the page in
order. Each step says what to do and when it's done, and links the page with
the commands. **A version is finished when every row of
[the last table](#7-check-every-channel) shows it.**

`N` is the build number, `<version>` the version, such as `1.4.0`, and `S` the
scripts' folder, `.agents/skills/whenboat-release/scripts`. The
rules on every page apply here too: the owner approves each outward step, for
a named build and place ([ground rules](ship-a-build.md#ground-rules)).

## Where a version goes

| Channel | What ships | How |
|---|---|---|
| App Store and TestFlight | WhenBoat for iPhone and iPad (watch app inside), WhenBoat for Mac, Woodstock for iPhone and iPad: three separate versions | By script, then App Store Connect |
| Google Play | WhenBoat and Woodstock | By script, then Play Console |
| Mac direct download | The DMG, the GitHub Release and the update feed | By script |
| whenboat.app and whenboat.com | The web board and the marketing site | By themselves, when a web change merges to `main` |
| API, ingest, push, router and dashboard Workers | The service | By hand; never on a merge |
| Downloads for the apps | Content packs and the 3D map's finer models | By hand |
| AI assistants | The MCP server and the `whenboat` npm package | By hand |

A GitHub Release can build and send the three app channels instead of the
scripts, once its secrets are set: [ci-release.md](ci-release.md). The order
below stays the same.

## 1. Decide what ships

- [ ] Every feature for the version is on `main`, and nothing on `main` has to
  wait. If something does, release from a `release/<version>` branch
  ([preconditions](ship-a-build.md#1-preconditions)).
- [ ] List the channels this version touches. Skipping one is a decision:
  write it in [state.md](../state.md#at-a-glance).
- [ ] For each feature, note what it needs from the service, the content packs
  and the stores' privacy forms.

## 2. Put the service side live first

An app must never reach riders before what it asks for. Deploy to staging,
check, then production, in this order. Skip the lines the version doesn't
need. A web change deploys at its merge, so what it asks the API for goes live
before the merge.

- [ ] D1 migrations, before the Worker that needs them
  ([operations.md](../operations.md#sharing-totals)).
- [ ] The router ([operations.md](../operations.md#the-router)).
- [ ] Ingest, then the API, because the API binds a class that ingest exports.
  Staging has a [script](../operations.md#deploy-to-staging). For production,
  from `service/`:

  ```bash
  npx wrangler deploy -c wrangler.ingest.jsonc --env production
  npx wrangler deploy -c wrangler.api.jsonc --env production
  ```

- [ ] Push and the admin API
  ([operations.md](../operations.md#route-alert-pushes)), then the dashboard
  ([admin.md](../platforms/admin.md)).
- [ ] Content packs, and the finer models a build names
  ([operations.md](../operations.md#publishing-a-content-pack)).
- [ ] The web: check that `web-deploy` passed for the release's web changes
  ([automatic deploys](checklist.md#automatic-deploys)).

**Done when** the production API answers each request the build makes.

## 3. Cut the build

- [ ] Write the tester notes and, for a store release, What's New in every
  language ([store-listing/](store-listing/README.md)).
- [ ] Bump the build numbers ([numbers](ship-a-build.md#2-bump-the-build-numbers)):
  merge the bump as the last commit of its pull request or, on a
  `release/<version>` branch, push it there as the last commit.
- [ ] Wait for green CI on that commit.
- [ ] Make one clean worktree there. Build all three from it: the Apple
  archives ([section 3](ship-a-build.md#3-apple-archive-and-upload)), the
  Android bundles ([section 6](ship-a-build.md#6-google-play)) and the Mac DMG
  ([mac-direct.md](mac-direct.md#shipping-a-direct-build)). Building uploads
  nothing to a store, a tester or the update feed.
- [ ] Run the build on each platform, the Mac app included
  ([testing.md](../testing.md)).
- [ ] Test the DMG's self-update before it's published: an older direct build
  has to find `N` in a test feed and install it. Use a separate Mac or user
  account, because the direct app shares its bundle id and settings with the
  App Store one.

**Done when** the archives, both bundles and the notarized DMG all carry `N`.

## 4. Send it to testers

- [ ] If an answer changed, save Play's
  [Data safety](store-worksheet.md#google-play-data-safety) form for each app
  **before** the upload. It covers closed testing too.
- [ ] Read Play's Publishing overview for both apps. An upload by script also
  sends every unsent change there to review, a saved form included. If
  something is already in review, wait for it.
- [ ] Upload the Apple builds, add them to Public beta and submit them for
  Beta App Review ([section 4](ship-a-build.md#4-app-store-connect-testflight)).
- [ ] Upload both bundles to Play's closed testing track
  ([section 6](ship-a-build.md#6-google-play)). With managed publishing on,
  press **Publish changes** once Google approves. That button publishes every
  approved change, so read the list first.
- [ ] Add the build to the [status table](testflight.md#status) and the
  [build history](../state.md#build-and-beta-history).

The DMG has no testing track. Its update feed reaches every rider who has the
direct app, so it waits for step 6.

**Done when** testers have `N` on iPhone, iPad, Mac and Android. A problem
found here means a new build number: go back to step 3.

## 5. Submit to the stores

- [ ] Take the store pictures again where the screens they show changed
  ([section 7](ship-a-build.md#7-screenshots)).
- [ ] Update the listing text and the
  [review notes](store-worksheet.md#app-review-notes-for-14).
- [ ] Submit all three App Store versions, with manual release: WhenBoat iOS,
  WhenBoat macOS and Woodstock iOS. Check that each has build `N` attached
  ([section 5](ship-a-build.md#5-app-store-the-version-screenshots-and-submission)).
- [ ] In Play Console, promote both apps from closed testing to production. With
  managed publishing on, they wait for step 6 after Google approves; with it
  off, they go live at once.

**Done when** Apple shows all three versions approved and Google shows both.

## 6. Release

Release each platform when its review is done. None waits for another; write
down in [state.md](../state.md#at-a-glance) which one is behind.

- [ ] If an [App Privacy](store-worksheet.md#apple-app-privacy-nutrition-label)
  answer changed, the owner publishes it first.
- [ ] App Store Connect: release WhenBoat iOS, WhenBoat macOS and Woodstock.
- [ ] Play Console: **Publish changes** for WhenBoat and for Woodstock.
- [ ] **Publish the Mac DMG** from the same build. This makes the GitHub
  Release `v<version>-N`, replaces the download and updates the feed:

  ```bash
  SKIP_BUILD=1 $S/mac-direct.sh --publish <scratch>/release-N N <scratch>/mac-N
  ```

  Within a day, every copy of the direct app is offered the update.
  Creating the release also starts `release.yml`, which stops at its first job
  while `CI_RELEASE_FROM_BUILD` is unset
  ([tags and numbers](ci-release.md#tags-and-numbers)): check that variable
  first. Set `MAC_NOTES` to notes that cover everything since the last DMG, which can
  be older than the last store version
  ([mac-direct.md](mac-direct.md#shipping-a-direct-build)).
- [ ] If the assistant tools changed: from `web/`, run
  `npm run deploy:mcp:production`, then publish the npm package
  ([agents.md](../platforms/agents.md#distribution)).

## 7. Check every channel

Look at each channel itself, not at what a script printed. Store pages can lag
the release.

| Channel | Look at | Shows |
|---|---|---|
| App Store, WhenBoat iOS and macOS | `node $S/asc.mjs versions com.whenboat.app` | `<version>` on sale on both platforms |
| App Store, Woodstock | `node $S/asc.mjs versions com.whenboat.woodstock` | `<version>` on sale |
| Google Play, both apps | Play Console → Production | `versionCode` `N` |
| Mac update feed | `curl -s https://downloads.whenboat.com/mac/appcast.xml \| grep -m1 shortVersionString` | `<version>` |
| Mac download | `curl -sI https://downloads.whenboat.com/mac/WhenBoat.dmg` | A `last-modified` from this release |
| GitHub Releases | `gh release list --limit 3` | `v<version>-N` with its DMG |
| Web | <https://whenboat.app> and <https://whenboat.com> | The version's web changes |
| API | `https://api.whenboat.com/v1/regions/sfbay/…`, each path the version added | 200 |
| npm, if it changed | `npm view whenboat version` | The version in `web/agent/package.json` |

- [ ] Open the released app from each store.

## 8. Write it down

- [ ] [state.md](../state.md#at-a-glance): every channel's row, the DMG's
  included.
- [ ] [CHANGELOG.md](../../CHANGELOG.md): move `[Unreleased]` under the version
  and its date.
- [ ] The rest of [Afterwards](ship-a-build.md#8-afterwards), with the parity
  pass.

## If something goes wrong

| Problem | Do |
|---|---|
| A bad build, in testing or live | Ship `N+1`. No channel takes a lower number or reuses one ([replacing a build](ship-a-build.md#rollback-and-replacing-a-build)) |
| A bad feature the apps can switch off | Switch it off in the [dashboard](../platforms/admin.md); no build needed |
| A bad Worker or timetable | [Roll back](../operations.md#roll-back) |
| A bad web deploy | Roll back the Worker ([automatic deploys](checklist.md#automatic-deploys)) |
| One store is still in review | Release the others. Don't cancel a review to line them up |
