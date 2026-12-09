# Open-source readiness

**Public since 2026-12-08.** The owner made this repository public as it
is, with its full history, to use GitHub Actions' free minutes for public
repositories, rather than through D1's fresh-history repo. So everything
tracked, the whole history and the GitHub-side material (Actions run logs,
artifacts and caches; issues, PRs, releases and branches, including the
agents' `claude/project-thread-*` branches) is public now. The Apache-2.0
license, NOTICE and TRADEMARKS.md went in the same day.

What publishing as is left open (each is the owner's call):

- D1 is moot unless the owner later moves to a fresh public repo; the
  history items that D1 would have dropped (M1, L1, M14) are public.
- D4 (M5, the operators' timetable terms) and D10 (L5, the test and demo
  coordinates, still to check on a map) were listed as blocking a public
  push.
- GitHub-side settings, turned on 2026-12-08 with the owner's OK: secret
  scanning, push protection, private vulnerability reporting (SECURITY.md's
  preferred route), Dependabot alerts (alerts only, no automatic PRs), and
  `main` protected against force pushes and deletion (no required reviews
  or checks, so direct pushes to `main` still work). The closed PRs' agent
  branches (#1, #2) were deleted.
- A scan of every commit on 2026-12-08 found no key-shaped strings and no
  signing or `.env` files in any version of any file.

The rest of this page is the readiness draft of 2026-12-06, kept for the
record. This page lists what a sweep of all of that
found, what was already fixed, and the decisions and steps that are left.

It never repeats a personal value. Each item says where the data is and what
kind it is; the values themselves stay where they are or in `.private/`.
The owner's own notes on the account items (C1, H1, M1, L1) are in
`.private/open-source-notes.md`, which never goes into git.

**Public by design (not findings):** the publisher name and PO box on the
legal pages, `hello@whenboat.com`, the App Store app ids and the TestFlight
public links.

**Done in the repo** (as of the 2026-12-06 commit that adds this page):

- C1 and H1: the owner-private account and tax notes moved out of
  `docs/release/checklist.md` into `.private/release-notes.md`. The root
  `.gitignore` ignores `/.private/`, and `.git/info/exclude` does too, as a
  second guard. The checklist keeps a neutral pointer.
- M1: the `WB_TEAM_ID` comment in `apple/Config/Base.xcconfig` is reworded.
- M2: the verification log in `docs/domain/live-activity.md` has no
  absolute local path.
- M3: the worked example in `docs/domain/share-links.md` uses another
  terminal (Oakland) with times from the bundled timetable. The Golden Gate
  draft, which also had one, stays out of git ([L14](#low)), and no tracked
  doc links to it any more.
- M4: the voice-message transcript and its follow-up moved word for word
  out of `docs/product.md` into `.private/` before they were committed.
  The page keeps the distilled guidance, the short quotes the owner
  approved and a neutral note.
- M11 and L7: the root `.gitignore` covers signing material, local tool
  configs and downloads.
- Most of L4: machine wording is now "a local macOS arm64 machine", and the
  scratch-path and session notes are gone. What's left is under
  [L4](#low).
- An "Open-source hygiene" rule in the root `AGENTS.md`.
- This page.

**Still needs the fresh-history publish (D1):** M1 and L1, which older
commits still carry, and the rest of M14 (the history itself). The C1/H1
blob and the earlier staged copies of `docs/product.md` (M4) are local only:
[Local cleanup](#local-cleanup) removes them.

## Decisions for the owner

| # | Decision | Recommendation | Blocks the first public push? |
|---|---|---|---|
| D1 | How to publish | **Overtaken 2026-12-08:** the owner made this repo public with its full history. (The draft recommended a new public repo with one squashed commit; see [History](#history-fresh-squashed-history-or-git-filter-repo).) | Done |
| D2 | Source license | **Decided 2026-12-08: Apache-2.0**, with NOTICE and TRADEMARKS.md carve-outs (REUSE.toml still to add). See [License structure](#license-structure). | Done |
| D3 | Inbound contributions | DCO sign-off (inbound = outbound), as written in `CONTRIBUTING.md` (2026-12-08). Switch to a CLA only if you want to keep the option to relicense. | Before accepting PRs |
| D4 | Timetable snapshot ([M5](#medium)) | Confirm the operator's terms in a form you can cite. If you can't, publish without the snapshot copies. | Yes |
| D5 | Personal material in docs ([M3, M4](#medium), [L2, L3](#low)) | Keep the approved one-liner (L2) only if you still want it public. The transcript is out of the repo (M4, done) and the worked examples are generic (M3, done). | No; decide L2 and L3 before the first push |
| D6 | A personal detail in a committed comment ([M1](#medium)) | Reworded in the 2026-12-06 commit; older commits still carry it, and a fresh-history publish drops it. | Yes, if it should stay private (D1 covers it) |
| D7 | Commit identity ([L1](#low)) | Publish under a GitHub noreply address or `hello@whenboat.com`. | Decide before the first push |
| D8 | Horn sound ([M6](#medium)) | Keep the edit under a Pixabay carve-out, or replace it with an original recording. | Carve-out at minimum |
| D9 | Logo provenance and the Woodstock name ([L18](#low)) | Record who made the mark; finish the name clearance. | Before promoting the repo |
| D10 | Test and demo coordinates ([L5](#low)) | Look at them on a map; move any that are a home, an office or a neighbour's house. | Yes, if any are |
| D11 | Daily ingest in a public repo ([M15](#medium)) | Move the daily import to the Worker cron, or add a data-age alert outside GitHub. | Before relying on it |

## Recommended order

1. Settle the remaining personal items. M1 to M4 are done; L2, L3 and L5
   are left, as you decide.
2. Clear the data gates: M5 (operator terms), M8 (ODbL carve-out), M6
   (horn).
3. Add the license files ([License structure](#license-structure)) and fix
   the EULA sentence (M9).
4. Slim the binaries ([Size plan](#size-plan)).
5. Harden the workflows (L8). `.gitignore` is done (M11, L7).
6. Publish with a fresh history to a new public repo (D1), then apply the
   [GitHub settings](#github-side-cleanup-and-settings).
7. Clean the local clone ([Local cleanup](#local-cleanup)) once no agent is
   working in it.

## Findings

Severity runs critical > high > medium > low. Scope tags:

- **WT**: working tree, including untracked files
- **IDX**: index (staged for the prepared commit)
- **HIST**: commit history (39 commits on `main`)
- **GH**: GitHub-side (repo settings, Actions)
- **LOCAL**: this clone's `.git` only (refs, worktrees, dangling objects);
  not on GitHub
- **PREV**: preventive; nothing has leaked

| Scope | Items |
|---|---|
| WT or IDX only, never committed | C1, H1, M2, M3, M4 (all done), L14 (kept out of git) |
| In history (private repo) from the 2026-12-06 commit; what's fixed before publishing drops out with the fresh-history publish (D1) | M8, parts of L2 to L5 and L19 |
| HIST (older commits) | M1 (fixed in the 2026-12-06 commit, still in older commits), M5, M6, M7, M9, M12, M13, M14, L1, L15 to L18, L20 |
| GH | M10, M15, L9 to L12 |
| LOCAL | L13, plus the dangling blobs from C1, H1 and M4 |
| PREV | M11 and L7 (done), L6, L8 |

### Critical

**C1. Tax and account notes in the release checklist.** Status: **done**.

- Where: `docs/release/checklist.md`, "Store listings", a U.S. tax-form
  item in an unstaged working-tree hunk.
- What: owner-private account and tax notes
  (`.private/open-source-notes.md` has the detail).
- Scope: WT only. It was never in the index (index blob `ea90e94` is
  clean), any commit, any commit message, the Codex checkpoint tree or
  GitHub (all 2,320 ref-reachable blobs were grepped). LOCAL: one copy
  remains in the dangling loose blob `2914cfa`, written when a tool hashed
  the edited file. A normal push never sends it.
- Fix: moved verbatim to `.private/release-notes.md` on 2026-12-06; the
  checklist now has a neutral one-line pointer. Left for the owner: once no
  agent is working in this clone, drop the blob with `git prune
  --expire=now` ([Local cleanup](#local-cleanup)), or let `git gc` expire
  it.

### High

**H1. Seller-name account details in the release checklist.** Status:
**done**.

- Where: the same checklist hunk, a "Developer (seller) name" item.
- What: owner-private account details (`.private/open-source-notes.md`
  has the detail).
- Scope: as C1 (WT only, plus the same dangling blob).
- Fix: moved verbatim to `.private/release-notes.md` with C1. The moved
  note also says what to update if the store listing ever needs to change.

### Medium

**M1. A personal detail in a committed comment.** Status: **fixed** in
the 2026-12-06 commit; older commits keep it until the fresh-history
publish.

- Where: `apple/Config/Base.xcconfig:4`, the comment on `WB_TEAM_ID`.
- What: owner-private; `.private/open-source-notes.md` has the detail.
- Scope: HIST (from `ad58f93` through `d87fc71`), GH (private). The
  current tree no longer has it.
- Fix: the comment now reads "Apple Developer Team ID of the signing
  account (individual)". Removing it from history needs the fresh-history
  publish (it disappears) or `git filter-repo --replace-text`
  ([History](#history-fresh-squashed-history-or-git-filter-repo)). The Team
  ID itself can stay: every signed build and the AASA file show it, and
  `docs/release/checklist.md` and `docs/platforms/apple.md` mention it too.
  Optional: move `WB_TEAM_ID` to the gitignored `Config/Local.xcconfig` or a
  CI variable.

**M2. Absolute local path with the macOS username and an agent session id.**
Status: **done**.

- Where: `docs/domain/live-activity.md`, the verification log.
- Scope: WT only: the file was untracked, and was fixed before it was
  committed. It was the only absolute local path anywhere:
  none in HEAD, the index, any history blob or the Actions logs, which show
  only runner paths.
- Fix: the log now says it ran on "a local macOS arm64 machine, with
  scratch scripts and a throwaway app (not in the repo)", as
  `docs/domain/commute-model.md` and `docs/domain/connections.md` describe
  theirs.

**M3. The owner's home and work routine in worked examples.** Status:
**done** for every file that goes into git.

- Where: `docs/domain/share-links.md`, the worked example and the strings
  built from it (a terminal, a pickup and its times that matched the
  owner's own routine); `docs/data/golden-gate-ferry.md:1038` (the
  direction of the owner's own commute).
- Scope: WT only: fixed before share-links.md was committed.
- Fix: share-links.md now uses another terminal, Oakland, with the 5:30 PM
  from San Francisco and its 5:55 PM arrival from the bundled timetable,
  everywhere the example appears (walkthrough, resolve rules, preview
  card, share strings, shared-boat lines, test URLs and decision 6). The
  Golden Gate draft stays out of git (L14); if it's ever committed, write
  "for riders coming from the south" there.

**M4. A private voice-message transcript in `docs/product.md`.** Status:
**done**.

- Where: `docs/product.md`, its appendix.
- What: a verbatim transcript of a private voice message, with workplace
  building details, family, errands and business plans, plus quoted
  follow-up chat.
- Scope: IDX only, never committed: it was staged for the 2026-12-06
  commit and moved out before that commit. LOCAL: the earlier staged
  copies of `docs/product.md` stay as unreachable objects until
  [Local cleanup](#local-cleanup).
- Fix: the raw transcript now lives in `.private/` (gitignored), moved word
  for word on 2026-12-06. `docs/product.md` keeps the distilled guidance,
  the short attributed quotes the owner approved, and a neutral note that
  the transcript is kept privately.

**M5. The operator timetable snapshot's redistribution license is
unverified.**

- Where: `**/sfbay-snapshot.{deflate,json}` in
  `apple/WhenBoat/Resources/Timetable/`, `apple/WhenBoatWatch/Timetable/`,
  `android/app/src/main/assets/timetable/` and `web/public/data/`; the
  study slices `web/brand/studies/marketing/demo-data.json` and the inline
  JSON in `a-quiet-billboard.html`, `b-app-first.html` and
  `c-every-surface.html`. History: commits `a8a156e` and `17c1e2e`.
- What: the snapshot sidecars and `web/src/pages/terms.md` say the
  Mobility Database lists the feed as ODC-By (the sidecars' own "owner to
  verify" note was reworded on 2026-12-06, since they are published at
  `/data/` and linked from `/licenses`; the license itself is still
  unconfirmed on the operator's site). A public repo adds a source-code redistribution channel that
  can't be taken back. If the terms don't allow redistribution, this
  becomes a high-severity problem that needs a history rewrite. Lead: the
  untracked `docs/data/golden-gate-ferry.md` (around lines 184 and 1609)
  records that the owner read the operator's developer page on 2026-12-05
  and that it states ODC-BY. An automated re-fetch got HTTP 403, so it is
  still **UNVERIFIED**. The hand-written fixture feeds are synthetic,
  except the connections fixtures' real times: the operator-validation
  block in `service/fixtures/build.mjs` (copied from San Francisco Bay
  Ferry's feed and the water shuttle's printed schedule), the cases built
  from it and those marked "Real times" in
  `service/fixtures/connections/cases.json`, and the tables under
  "Against the operator's marks" in `docs/domain/connections.md`. NOTICE
  carves these out with the snapshot; replacing them with synthetic times
  would remove them from the gate.
- Scope: WT, IDX, HIST, GH (inside the debug-APK artifacts).
- Fix (gate): open the operator's developer page in a browser and save a
  dated copy outside the repo. Then replace the "Mobility Database lists"
  wording with the confirmed wording and attribution in `THIRD_PARTY_NOTICES.md`,
  `web/src/pages/terms.md` and the bundle tool that writes the sidecar
  `license` string, and carve the paths out in NOTICE/REUSE.toml. If it
  can't be confirmed, stop committing the snapshot, build it in CI
  (`bundle-timetable.yml` exists) and publish without these paths.

**M6. The Pixabay horn edit can't go under the code license.**

- Where: `web/brand/horn/horn.{wav,m4a,caf}`,
  `web/public/sounds/horn.{wav,m4a}`,
  `android/app/src/main/res/raw/whenboat_horn.wav`,
  `apple/WhenBoat/Resources/horn.caf` (in history since `0233f44`).
- What: the unaltered download is not in the repo or history (all 2,586
  blobs checked by magic bytes; no MP3 at all). The edit (two cuts with
  fades) becomes a standalone download in 4 places. MIT or Apache-2.0 would
  grant rights WhenBoat doesn't hold, and Pixabay's terms forbid use in a
  trademark or service mark.
- Scope: WT, IDX, HIST, GH (inside the APKs).
- Fix: list the horn files in NOTICE/REUSE.toml as "Pixabay Content
  License (item 103003); not covered by LICENSE; not for reuse outside
  WhenBoat builds". Keep `edit.py` and `PROVENANCE.md` under LICENSE. Don't
  list the horn as a trademark. Add `*.mp3` to `.gitignore`. Optional:
  check whether the item is a CC0 Freesound import (**UNVERIFIED**), or
  replace it with an original recording. The synthesized horns in early
  history need nothing.

**M7. `LICENSE` is an all-rights-reserved placeholder.** Status: **done**
2026-12-08: `LICENSE` is the Apache-2.0 text, with the carve-outs in
`NOTICE` and `TRADEMARKS.md`. Still open: `REUSE.toml`, `LICENSE-DATA.md`
and the logo line in `web/src/pages/licenses.md`.

- Where: `LICENSE`, `README.md` (License section), the checklist item
  "License for this repository's source"; GitHub reports the license as
  "Other".
- What: published as is, the repo is visible but not open source, and
  contributions have no terms. Nothing separates code from data, fonts,
  third-party snippets, the horn and brand assets, so a blanket permissive
  LICENSE added later would look like it relicenses ODbL, OFL and Pixabay
  material. The logo line in `web/src/pages/licenses.md` is also still
  open.
- Scope: WT, IDX, HIST, GH.
- Fix: [License structure](#license-structure).

**M8. The OpenStreetMap-derived travel table (ODbL) has no carve-out
yet.**

- Where: `**/sfbay-travel*` (Android `assets/travel/`, Apple
  `Resources/Travel/`, `web/public/data/`), `service/travel/sfbay-travel.json`,
  and the points marked `osm` in `service/travel/landmarks.json`.
- What: ODbL 1.0 is share-alike, so the derived database must stay under
  ODbL. The JSON carries its own license fields, but no license file sits
  next to the copies.
- Scope: in history (private repo) from the 2026-12-06 commit.
- Fix: before publishing, add the carve-out files: the paths as ODbL-1.0
  with "© OpenStreetMap contributors" in NOTICE/REUSE.toml and
  LICENSE-DATA.md.
  Say in `THIRD_PARTY_NOTICES.md` that the public repo is also the ODbL
  §4.6 offer. Publishing `service/tools/travel-table.ts` and
  `service/travel/*` closes the open owner item about publishing the build
  script and routing configuration.

**M9. The Android EULA contradicts an open-source license.**

- Where: `web/src/pages/terms.md:54` (Restrictions: no reverse engineering,
  no sublicensing). Also deployed on whenboat.com.
- Scope: WT, IDX, HIST, the live site.
- Fix: once the license is chosen, add "The source code is available under
  Apache-2.0 at <repo URL>; nothing in this EULA limits your rights under
  that license." Keep the restrictions for the store binary and the brand
  only. Include it in the legal review.

**M10. Actions artifacts become public with the repo.**

- What: 36 unexpired artifacts, 180.8 MB: 7 `whenboat-debug-apk` (88.7
  MB), 2 `woodstock-debug-apk` (25.8 MB), 13 `web-screenshots` (57.1 MB),
  11 `android-reports`, 3 `playwright-report`. The APKs redistribute the
  snapshot (M5), the horn edit (M6), Arimo and AndroidX as unreviewed debug
  builds. Contents were not downloaded or scanned (**UNVERIFIED**; they are
  built from the committed tree). The `android.yml` and `web.yml` uploads
  set no `retention-days`.
- Scope: GH.
- Fix: a new public repo doesn't carry them over. If you flip this repo
  instead, delete them first ([GitHub](#github-side-cleanup-and-settings)).
  Add `retention-days` to those upload steps, or upload APKs only on
  `workflow_dispatch`.

**M11. Signing material is not fully gitignored.** Status: **done** (the
root `.gitignore`).

- What: `git check-ignore --no-index` showed these would be committable:
  `*.provisionprofile` (macOS profiles; the repo ships a Mac app), `*.pem`,
  `*.key`, `*.cer`, `*.certSigningRequest`, `ExportOptions*.plist`,
  `*.xcarchive/`, `*.ipa`, `*.aab`, and `*.apk` outside build directories.
  None exist anywhere today, but the checklist's "Distribution signing" and
  "Upload keystore" items will create them. Already covered: `*.p8`,
  `*.p12`, `*.mobileprovision`, `*.jks`, `*.keystore`,
  `keystore.properties`, `.dev.vars*`, `.env*`, `Local.xcconfig`,
  `local.properties`.
- Scope: PREV.
- Fix: added to the "Secrets — never commit" block of `.gitignore`.

**M12. Screenshots are most of the history's weight.** See
[Size plan](#size-plan).

- What: `docs/screenshots/` is 130 MB of the 168 MB that `main`'s history
  takes on disk; PNGs are 97% of it. Most are full-resolution simulator
  captures with photographic wallpaper (the largest single files are 2.5 to
  3.6 MB).
- Scope: HIST, IDX.

**M13. Design-study renders.** See [Size plan](#size-plan).

- What: `docs/design/studies/` is 25 MB in HEAD. Not yet tracked: about 22
  MB of motion-study PNGs and two brand-study boards (6 MB). About 151 PNGs
  (about 46 MB) are referenced by no text file, and all of them can be
  regenerated from the committed study HTML and `build-*.mjs` scripts.
- Scope: HIST, WT.
- Status: the motion study's per-frame PNGs stay out of git; only its
  three overview boards (`a-all.png`, `b-all.png`, `c-all.png`, about 4.3
  MB together) go in with `spec-draft.md`. The two brand-study boards
  (`index-all.png` in `web/brand/studies/live-activity/` and `words/`)
  stay out too; `web/brand/studies/shoot-file.mjs` renders them.

**M14. The history itself.**

- What: 39 commits over about 15 hours. It carries the M1 detail, 53.5 MB of
  superseded screenshots, and agent-generated metadata in local-only refs
  (L13). It holds no secrets and nothing deleted for a reason: the only 5
  deletions ever are a design image, a crop script, a widget render, a
  Swift file and the horn synthesizer. No zip, pbf, gz, sqlite, har, apk or
  log file was ever committed. Commit messages are clean apart from the
  author email (L1). PNG metadata holds only "Screenshot" XMP and EXIF
  dimensions: no GPS, device or user fields.
- Scope: HIST, GH.
- Fix: D1, the fresh-history publish
  ([History](#history-fresh-squashed-history-or-git-filter-repo)).

**M15. Scheduled workflows stop in a quiet public repo.**

- Where: `.github/workflows/ingest.yml` (daily cron),
  `bundle-timetable.yml`, `feed-smoke.yml`; `docs/data-pipeline.md` (Free
  plan: the static import runs in GitHub Actions).
- What: GitHub disables `schedule` triggers in a public repo after 60 days
  without activity. `ingest.yml` is the only daily path from the operator
  feed to R2, so after a quiet stretch the published data would silently
  age into "Timetable expired". Nothing breaks today: there are no Actions
  secrets yet.
- Scope: GH (after the visibility change), workflows.
- Fix (D11): move the daily import to the Worker cron (paid plan), add a
  data-age monitor outside GitHub (for example on the manifest's
  `generatedAt`), or keep ingest in a small private ops repo. At minimum,
  document the 60-day rule in `docs/data-pipeline.md`.

### Low

**L1. Commit identity.** Every commit carries the owner's personal author
and committer identity and its timestamps (`.private/open-source-notes.md`
has the detail). Metadata, and the owner's call. Scope: HIST, GH. Fix (D7,
then D1): commit the fresh
publish under a GitHub noreply address or `hello@whenboat.com`, or rewrite
with `git filter-repo --mailmap`. Then set `user.email` for this repo and
turn on GitHub's "Keep my email addresses private" and "Block command line
pushes that expose my email".

**L2. The owner-approved family quote.** `docs/product.md:100-102` quotes
the owner on telling a family member when to pick them up (the full
transcript is in `.private/`, M4). Approved by the owner; listed so they can reconsider before
going public. Paraphrases: `docs/domain/commute-model.md` (47-49, a quoted
chat line about which terminal they see at work and at home; 56-58, the
pickup quote; 90, 92 and 1089), `docs/domain/live-activity.md` (41-43 and
513), `docs/data/golden-gate-ferry.md:1516`,
`web/brand/studies/words/index.html` (179, 292-293 and 385). Scope: in history (private repo)
from the 2026-12-06 commit, except the Golden Gate draft (WT, L14). Fix:
keep as approved, or paraphrase ("someone picking them up") and align the
copies; the fresh-history publish then drops the old wording.

**L3. Private chat messages quoted verbatim.** "The owner, verbatim: …"
quotes with informal phrasing in `docs/design/woodstock.md:62`,
`docs/domain/connections.md:12`, `docs/domain/live-activity.md:27-30`,
`docs/domain/share-links.md:15`,
`docs/design/studies/motion/spec-draft.md:11-20` and
`docs/design/history.md:6`, all in history (private repo) as of the
2026-12-06 commit. Harmless content. Fix: keep as dated direction,
or paraphrase as "Owner direction (2026-12-06): …".

**L4. Agent-process residue.** Status: **mostly done**. The session
scratchpad notes, "the orchestrator's …", "on this Mac", "the owner's Mac"
and "the owner's macOS arm64 dev machine" are gone from every file that
goes into git; the machine is now "a local macOS arm64 machine"
(`docs/testing.md`, `docs/data-pipeline.md`, `docs/domain/travel-time.md`,
`docs/domain/live-activity.md`, `THIRD_PARTY_NOTICES.md`). Left:
`docs/domain/connections.md` (around 1298) and
`docs/domain/commute-model.md` (around 2231) name scratch scripts that
aren't in the repo; `.agents/skills/whenboat-feature/SKILL.md:19` says "(or
your orchestrator)", which is guidance for agents; the result tables in
`docs/testing.md` say "dev machine". The Golden Gate draft (L14) stays out
of git. Scope: WT, IDX, HIST by file. Fix for what's left: commit the small
check scripts or describe them as reproducible steps.

**L5. Test and demo coordinates to check by eye.** These are the only
points in the repo that aren't terminals, landmarks, region boxes or the
fixture grid: `apple/WoodstockUITests/WoodstockLocationTests.swift:11` and
`:34` (residential Alameda), `apple/WhenBoatUITests/LocationTests.swift:13`,
`android/app/src/main/kotlin/dev/whenboat/app/data/DemoConfig.kt:28`,
`android/app/src/main/kotlin/dev/whenboat/app/MainActivity.kt:147`,
`android/AGENTS.md:82`, `docs/testing.md:209`,
`apple/scripts/location-acceptance.sh:26` and three Android `here/*Test.kt`
files. All look agent-chosen (offsets from demo terminals, one is a digit
sequence), but some fall in residential Alameda and SF office districts.
They were deliberately not reverse-geocoded, because that would send them
to a third party (**UNVERIFIED**). Scope: WT, IDX, HIST. Fix (D10): look
at them on a map; move any that is a home, an office or a neighbour's
house to a public corner or park at a similar distance, and update the
expected strings in the tests.

**L6. Future survey points.** The checklist asks for 30 walks and 10
drives recorded "door to gate" for `service/travel/ground-truth.json`
(empty today; every landmark is from OSM or GTFS). Recording from home or
the office would commit those points. Scope: PREV. Fix: in the
ground-truth comment and `docs/domain/travel-time.md` (Validation): never
start from a home, a workplace or anyone's residence; round to a nearby
public corner.

**L7. Local tool configs and downloads not ignored.** Status: **done**
(the root `.gitignore`). `.npmrc`, `.netrc`,
`.claude/settings.local.json`, `.codex/` (Codex is used here), `*.xcresult/`,
`*.osm.pbf`/`*.pbf`, `gtfs*.zip` (the operator ZIP and OSM extract are
downloaded by tools) and top-level `*.log`. None exist in the repo; the
2.1 GB `service/.data/`, build directories and test results are already
ignored. Scope: PREV. Fix: added to `.gitignore`.

**L8. Workflow hardening.** In `android.yml`, `apple.yml` and `web.yml`,
`actions/checkout` runs without `persist-credentials: false`, and actions
are pinned by mutable tags. Risk is low: those jobs get no secrets, the
token is read-only, fork PRs get a read-only token and no upload includes
`.git`. `service.yml`, `ingest.yml`, `bundle-timetable.yml` and
`feed-smoke.yml` already pin SHAs and drop credentials; `ingest.yml` has
no `pull_request` trigger. Scope: WT, HIST, GH. Fix: add
`persist-credentials: false` and pin by commit SHA; optionally turn on the
"require SHA pinning" Actions policy.

**L9. GitHub security settings.** Secret scanning and push protection are
off (a private repo without GHAS), `main` has no protection or rulesets,
and Wiki and Projects are enabled but unused. `apple.yml` runs on the
`xcode-27` label on `pull_request`, so fork PRs could use that runner
(confirm it is a GitHub-hosted image and how it is billed:
**UNVERIFIED**). Scope: GH. Fix: [GitHub](#github-side-cleanup-and-settings).

**L10. Actions run logs.** All 53 run logs were scanned and are clean: the
repo URL, runner paths, masked tokens and an empty R2 secret variable
only. Scope: GH. Fix: a new repo doesn't carry them; if you flip this one,
deleting old runs is optional.

**L11. Actions caches.** 42 entries, 5.24 GB, all on `main` (Gradle and
npm). They can't be downloaded from the web UI but can be restored by
workflow runs, including approved fork PRs. By their keys they hold only
dependencies and build outputs; no job with secrets writes a cache. Scope:
GH. Fix: optional `gh cache delete --all` before a flip.

**L12. Future snapshot artifacts.** In a public repo,
`bundle-timetable.yml` (artifact `bundled-timetable`, 30 days, weekly)
would publish a new downloadable copy of the operator-derived snapshot
every week; `feed-smoke.yml` (`feed-provenance`, 90 days) holds only small
provenance JSON. Neither has run yet. Scope: GH, workflows. Fix: under the
M5 gate, upload only on `workflow_dispatch` or set `retention-days` to 1-7.

**L13. Local-only refs, worktrees and dangling objects.** Two Codex
checkpoint refs (one live under `refs/codex/`, one deleted but still named
in the stale `.git/info/refs` with its tree still present), three scratch
worktrees outside the repo (one holds a "QA snapshot" commit authored as
`qa@localhost`), dropped stash commits and about 154 unreachable objects.
All were scanned and are clean apart from the C1/H1 blob (and, since
M4, the earlier staged copies of `docs/product.md`). `git ls-remote
origin` shows only `main`, and it equals local `main`. Scope: LOCAL. Fix:
push only `main`; never `--mirror` or `--all`; never publish by copying or
tarring `.git` or serving it over dumb HTTP. Then [Local
cleanup](#local-cleanup).

**L14. Untracked Golden Gate draft.** Status: kept out of git, and no
tracked doc links to it (`docs/README.md`, `docs/product.md` and
`docs/marketing/pitch.md` name the plan in plain text).
`docs/data/golden-gate-ferry.md`
(111 KB) holds stop IDs, names and coordinates extracted from that
operator's feed, which records "no data license or developer terms found"
and "All rights reserved", plus verbatim owner quotes. A `git add -A` would
publish it. Scope: WT. Fix: keep it out of git until the operator gives
written permission (store it privately, or add it to `.git/info/exclude`).
If it is committed later, drop the feed-extracted tables and the owner
quotes.

**L15. Screenshots show Apple and Google system UI.** Home-screen, Lock
Screen, Control Center and quick-settings shots in `docs/screenshots/ios/`
and `docs/screenshots/android/` include system UI, default wallpapers and
third-party app icons. No operator logos, colours or typefaces appear in
any screenshot or study. Scope: WT, IDX, HIST. Fix: mark
`docs/screenshots/**` in REUSE.toml ("system UI, wallpapers and icons ©
their owners"), or crop to the widget.

**L16. Third-party pieces not mapped in a license file.** Arimo
(`android/app/src/main/res/font/arimo_variable.ttf`, OFL-1.1, text in
`android/app/src/main/assets/licenses/arimo-OFL.txt`, no Reserved Font
Name), the shadcn components in `web/site/components/ui/` (MIT, with their
LICENSE.txt) and the `cn` helper in `web/site/lib/utils.ts`, and the Gradle
wrapper (Apache-2.0). No other copied code was found. Fix: list them in
NOTICE/REUSE.toml.

**L17. Dependency licenses are compatible.** Runtime dependencies are MIT,
Apache-2.0, ISC or BSD (service: fflate only; web: React, Radix, cva, clsx;
Android: AndroidX and Kotlin; Apple: none). MPL-2.0, LGPL, CC-BY-4.0,
BlueOak and EPL appear only in dev and build tools that are neither
vendored nor shipped. Fix: add `"license"` to `service/package.json` and
`web/package.json`, keeping `"private": true`.

**L18. Logo provenance and the Woodstock name.** `web/brand/whenboat-wake.svg`
(and everything `sync-assets.mjs` generates from it) and
`web/brand/woodstock-harbor.svg` are described only as "supplied by the
owner"; the SVGs themselves are clean. The Woodstock name clearance is
still open (`docs/release/store-worksheet.md`), and "Woodstock" is a
well-known mark held by others. Fix (D9): add `web/brand/PROVENANCE.md`
saying who drew the mark and when (keep an assignment if someone else
did), list the marks in TRADEMARKS.md, and finish the clearance before the
store listing and before the repo promotes the name.

**L19. Generated, non-deterministic screenshots are tracked.**
`docs/screenshots/site/*.png` and `docs/screenshots/web/*.png` come from
`npm run screenshots:site` and `npm run screenshots`; the site's hero clock
runs on real time, so every re-shoot is a new blob. History holds 1,156
superseded blobs (53.5 MB); one file has 5 versions. The 2026-12-06
commit leaves out the re-shot site captures (6.3 MB, two full-page
captures of about 2.1 MB each), so the tracked ones predate that day's
site changes; the re-shoots stay uncommitted. Fix: see
[Size plan](#size-plan).

**L20. Byte-identical screenshots at two paths.** In `docs/screenshots/ios/`:
`widget-medium-flip-0-before.png` = `widget-medium-installed-by-widget.png`
(2.57 MB), `reminder-2-permission-prompt.png` =
`reminder-denied-0-prompt.png`, `reminder-0-main-1530.png` =
`reminder-9-late-delivery-gone.png`. Fix: reference one file from both
places. (The 4 copies of the snapshot, travel table, horn and icons are
identical by design.)

## License structure

**Decided 2026-12-08 (D2): Apache-2.0** for code, docs, scripts and the
hand-written fixtures, for its patent grant and NOTICE mechanism. These
paths are carved out (`NOTICE` and `TRADEMARKS.md` say so):

| Paths | Terms | Notes |
|---|---|---|
| Everything not listed below, including `service/fixtures/**` except the real times in the next row | `LICENSE` (Apache-2.0) | |
| `**/sfbay-snapshot.*` (4 copies); the marketing-study slices (`web/brand/studies/marketing/demo-data.json` and the inline JSON in `a-quiet-billboard.html`, `b-app-first.html`, `c-every-surface.html`); the connections fixtures' real times (M5) | Not Apache-2.0. San Francisco Bay Ferry: ODC-By 1.0 as listed by the Mobility Database (**UNVERIFIED** on the operator's site, M5). Golden Gate Ferry (in the snapshot): no published license; used with attribution only (owner decision 2026-12-06) | Attribution: "Timetable data from San Francisco Bay Ferry." and "Timetable data from Golden Gate Ferry." |
| `**/sfbay-travel*`, `service/travel/sfbay-travel.json`, `service/travel/landmarks.json` | ODbL-1.0, © OpenStreetMap contributors | Share-alike; never under the code license (M8) |
| `android/app/src/main/res/font/arimo_variable.ttf` | OFL-1.1 | Never relicensed |
| `web/site/components/ui/*`, `web/site/lib/utils.ts` | MIT © shadcn | |
| `web/site/worker/worker-configuration.d.ts` | Apache-2.0 © Cloudflare, Inc. and Microsoft Corporation | Generated by `wrangler types`; the headers stay in the file |
| `android/gradlew`, `android/gradlew.bat`, `android/gradle/wrapper/gradle-wrapper.jar` | Apache-2.0 © Gradle | |
| Horn files (M6) | Pixabay Content License, item 103003 | Excluded from LICENSE; not for reuse outside WhenBoat builds. TRADEMARKS.md tells forks to replace it |
| Brand: the names WhenBoat and "Woodstock by WhenBoat"; `web/brand/whenboat-wake.svg`, `mark.svg`, `woodstock-harbor.svg`, `web/brand/icons/*`; `web/public/{favicon.svg,mark.svg,icon-*.png,apple-touch-icon.png}`; `apple/**/Assets.xcassets/AppIcon.appiconset/*` and `apple/**/Mark.imageset/*`; Android `ic_launcher*` (main and woodstock), `whenboat_mark.xml`, `ic_stat_whenboat.xml`; `android/store/**/play-icon-512.png`; `docs/design/icon-1024.png` | All rights reserved (TRADEMARKS.md) | Forks rename and replace the icons. Apache §6 withholds trademark rights; the artwork's copyright needs this explicit carve-out. |
| `CODE_OF_CONDUCT.md` | CC BY-SA 4.0 (Contributor Covenant 3.0, adapted) | Keeps its license and attribution; not under the code license |
| `docs/screenshots/**` | Screenshots of WhenBoat under LICENSE | System UI, wallpapers and third-party icons © their owners (L15) |

Files to add (1, 2, 5 to 8 were added on 2026-12-08, with `CHANGELOG.md`
and the GitHub issue and PR templates):

1. `LICENSE`: the full Apache-2.0 (or MIT) text, replacing the placeholder.
2. `NOTICE`: "WhenBoat, Copyright 2026 Zac Bowling" and the carve-outs
   above.
3. `REUSE.toml` (REUSE spec) annotating the binary and data paths, with
   `reuse lint` in CI.
4. `LICENSE-DATA.md`, or a short README next to each data copy.
5. `TRADEMARKS.md`: the names, the marks and icons listed above, and what
   forks must change.
6. `CONTRIBUTING.md`: inbound = outbound with DCO sign-off (or a CLA, D3),
   and a pointer to the fixtures-first workflow in `AGENTS.md`.
7. `SECURITY.md`: GitHub private vulnerability reporting or
   `hello@whenboat.com`; scope is the service and the web.
8. `CODE_OF_CONDUCT.md`.
9. `web/brand/PROVENANCE.md` (L18).

Files to change at the same time (done 2026-12-08: the README License
section, the `"license"` fields and the checklist item; still open: the
flag, the EULA sentence and `THIRD_PARTY_NOTICES.md`): the `README.md` License section;
`SHOW_OSS=true` and `SOURCE_URL` in `web/site/lib/flags.ts`; `"license"` in
`service/package.json` and `web/package.json`; the EULA sentence (M9);
`THIRD_PARTY_NOTICES.md` (M5, M8); and close the checklist's "License for
this repository's source" item.

## History: fresh squashed history or git filter-repo

**Recommendation: a fresh squashed history in a new public repo** (option
A). The existing history is short (39 commits in about 15 hours) and holds
nothing worth keeping that the tree doesn't. A fresh history drops the M1
detail, the 53.5 MB of superseded screenshots, the commit email (if D7 says
so) and every old SHA, and none of this repo's Actions logs, artifacts or
caches come along. Option B (filter-repo plus a force-push) is only worth
it to keep the 39-commit log.

**Who approves:** the owner, explicitly and separately, for creating the
public repo, any force-push, the visibility change and deleting Actions
data. Agents prepare and verify; they never run `gh repo create`, `git push
--force`, `gh repo edit --visibility` or the deletions below.

**Before either option:** the remaining fixes, the license files and the
size work are committed on `main` in the private repo, and no agent has
work in progress.

**Repository URLs.** Nothing tracked hardcodes this private repo's URL, so
no link points at the archive after a D1 publish. Docs link by relative
path, and the PR template and the feature-request form name files as plain
paths (relative links don't resolve in an issue or PR body). The one
absolute URL GitHub requires, the security-advisory contact link in
`.github/ISSUE_TEMPLATE/config.yml`, carries the placeholder `OWNER/REPO`.
Either option replaces it with the public repository's path before the
first public push (option A shows the command), and `CHANGELOG.md` gets
its compare links then too. GitHub private vulnerability reporting, which
`SECURITY.md` prefers, works only once the repo is public and the setting
is on ([GitHub-side cleanup and settings](#github-side-cleanup-and-settings)).

### Option A: fresh squashed history (recommended)

Run from a scratch directory outside any clone. Nothing here touches the
private repo.

```sh
SRC=git@github.com:<owner>/whenboat.git        # private repo, kept as the archive
DST=git@github.com:<owner>/<public-repo>.git   # new, empty public repo

git clone --single-branch --branch main --no-tags "$SRC" whenboat-public
cd whenboat-public
git config user.name "Zac Bowling"
git config user.email "<public address>"   # GitHub noreply or hello@whenboat.com (D7)

git checkout --orphan public               # index and files = main's tree, no history
# Only if the M5 gate isn't cleared: drop the snapshot copies before committing.
#   git rm -r --cached -- ':(glob)**/sfbay-snapshot.*' <study slices>
# Point the GitHub templates at the public repo (they carry an OWNER/REPO placeholder).
git grep -l 'OWNER/REPO' -- .github | xargs sed -i.bak 's|OWNER/REPO|<owner>/<public-repo>|g'
find .github -name '*.bak' -delete && git add .github
git commit -m "Initial public release"

# Checks before pushing
git grep -n 'OWNER/REPO' public -- .github || echo "no template placeholders"
git log --format='%an <%ae> | %cn <%ce>' public | sort -u   # one line: the public identity
git grep -nIE '/Users/|/private/tmp/|/var/folders/' public || echo "no local paths"
git ls-tree -r -l public | sort -k4 -n -r | head -20          # largest files
git rev-list --objects public | wc -l

gh repo create <owner>/<public-repo> --public   # owner only
git remote add public "$DST"
git push -u public public:main                  # only this branch; never --mirror or --all
```

Afterwards: develop from a fresh clone of the public repo, and archive the
private one (`gh repo archive <owner>/whenboat`) or keep it for its history.
The two histories are unrelated, so never merge or pull one into the other;
carry any later private-only work across as patches (`git format-patch` /
`git am`).

### Option B: git filter-repo, then force-push

Needs `git-filter-repo` (for example `brew install git-filter-repo`). The
two map files contain the values being removed, so they live in `.private/`
and never in a repo.

```sh
SRC=git@github.com:<owner>/whenboat.git
git clone --mirror "$SRC" whenboat-filter.git
cd whenboat-filter.git

# .private/replacements.txt, one rule per line:  <exact text>==>the owner
# .private/mailmap.txt:  Zac Bowling <public address> <current commit address>
git filter-repo --replace-text ../WhenBoat/.private/replacements.txt \
                --mailmap ../WhenBoat/.private/mailmap.txt

# Optional: strip superseded large blobs (anything over 500 KB not in main's current tree)
git rev-list --objects --all \
  | git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize)' \
  | awk '$1=="blob" && $3>500000 {print $2}' | sort > ../big.txt
git ls-tree -r main | awk '{print $3}' | sort -u > ../keep.txt
comm -23 ../big.txt ../keep.txt > ../strip.txt
git filter-repo --force --strip-blobs-with-ids ../strip.txt

git remote add origin "$SRC"     # filter-repo removes origin on purpose
git push --force origin main     # owner only; only main
```

Adjust the relative paths to wherever the clone and `.private/` are.

**What a force-push does:**

- Every commit SHA changes from the first rewritten commit on: `ad58f93`
  for M1, the root commit for an email rewrite.
- Every existing clone, including this one, its scratch worktrees and any
  agent's worktree, no longer shares history with `origin`. A `git pull`
  would merge the old history back in, name included. Re-clone, and move
  in-flight work across as a patch (`git diff --cached --binary >
  ../wip.patch` before, `git apply --index ../wip.patch` after).
- GitHub can keep serving old commits by SHA, in cached views and from
  Actions runs that reference them, until it garbage-collects them. For
  sensitive data, ask GitHub Support to purge cached views. No forks exist
  yet because the repo is private.
- Old Actions runs, artifacts and caches stay and point at SHAs that no
  longer exist on a branch; delete them before a flip.
- Branch protection, once added, must allow the force-push temporarily.
- After the repo is public, a rewrite can't take anything back: forks and
  clones keep the old history.

## GitHub-side cleanup and settings

With option A, the private repo's Actions logs, artifacts and caches never
become public, and the cleanup below is optional. With option B (flipping
this repo), do all of it before the flip. Owner only.

```sh
REPO=<owner>/whenboat

# Inventory
gh api --paginate "repos/$REPO/actions/artifacts?per_page=100" \
  --jq '.artifacts[] | [.id, .name, .size_in_bytes, .created_at] | @tsv'
gh cache list -R "$REPO" --limit 100
gh run list -R "$REPO" --limit 200

# Delete every artifact (collect ids first so paging doesn't shift)
gh api --paginate "repos/$REPO/actions/artifacts?per_page=100" --jq '.artifacts[].id' > artifact-ids.txt
while read -r id; do gh api -X DELETE "repos/$REPO/actions/artifacts/$id"; done < artifact-ids.txt

# Delete every cache
gh cache delete --all -R "$REPO"

# Optional: delete every run and its log (all 53 logs scanned clean)
gh api --paginate "repos/$REPO/actions/runs?per_page=100" --jq '.workflow_runs[].id' > run-ids.txt
while read -r id; do gh api -X DELETE "repos/$REPO/actions/runs/$id"; done < run-ids.txt
```

Settings for the public repo (`PUB` is the new repo, or `$REPO` after a
flip). Secret scanning and push protection are free on public repos:

```sh
PUB=<owner>/<public-repo>
gh api -X PATCH "repos/$PUB" \
  -f 'security_and_analysis[secret_scanning][status]=enabled' \
  -f 'security_and_analysis[secret_scanning_push_protection][status]=enabled'
gh api -X PUT "repos/$PUB/private-vulnerability-reporting"
gh repo edit "$PUB" --enable-wiki=false --enable-projects=false
# Option B only, last step:
#   gh repo edit "$REPO" --visibility public --accept-visibility-change-consequences
```

In the web UI:

- Settings → Actions → General → fork pull request workflows: require
  approval for all outside collaborators (at minimum first-time
  contributors).
- Settings → Rules → Rulesets: protect `main` (block force pushes and
  deletion; require a PR and the status checks).
- Settings → Actions → General: "Require actions to be pinned to a
  full-length commit SHA", once L8 is done.
- Your account → Emails: "Keep my email addresses private" and "Block
  command line pushes that expose my email" (L1).
- Before setting the R2 secrets in the public repo, settle D11 (M15).

## Local cleanup

This clone holds local-only material (L13, and the dangling blobs from C1,
H1 and M4).
None of it is on GitHub, and a fresh-history publish never reads it. Run
this only when no agent is working in the clone: `git prune` would also
drop objects another agent might still want.

```sh
git worktree list                        # the main clone plus the scratch worktrees
git worktree remove <path>               # each scratch worktree; refuses if it has changes
git worktree prune
git for-each-ref --format='%(refname)' refs/codex   # Codex checkpoint refs
git for-each-ref --format='%(refname)' refs/codex | while read -r ref; do git update-ref -d "$ref"; done
git reflog expire --expire-unreachable=now --all
git prune --expire=now
git count-objects -vH
```

## Size plan

Today, history reachable from `main` is 2,284 blobs: 194 MB raw, 168 MB on
disk. PNGs are 163 MB (97%): `docs/screenshots` 130 MB,
`docs/design/studies` 24 MB, Android Roborazzi goldens 8.9 MB. All code and
docs together are about 5.2 MB. HEAD's screenshots are about 88 MB raw. The
local `.git` is 191 MB, of which 64 MB are loose and dangling objects that
are never pushed.

| Step | Saves | Notes |
|---|---|---|
| Fresh-history publish (D1) | ~53.5 MB of superseded versions | The biggest single win |
| Downscale `docs/screenshots/ios`, `ipad`, `woodstock/ios` to ~50% or crop to the relevant region; JPEG or WebP for wallpaper shots | ~88 MB → ~25 MB in HEAD | A 50% resize took one 3.8 MB shot to 1.1 MB; JPEG q85 took it to 0.59 MB. Keep full resolution only where the site and `crops.mjs` need it (6 used by `index.astro`, 4 by `crops.mjs`). |
| Design studies: keep the HTML, `build-*.mjs` scripts and spec drafts plus one downscaled thumbnail per chosen direction; move full boards to a GitHub Release asset or a private design archive | ~45 MB | Don't add the untracked motion renders (~22 MB) or the brand-study boards (6 MB) |
| Stop tracking full-page site captures (keep them as CI artifacts), or pin the clock so re-shoots are byte-stable; re-shoot docs screenshots only on release | ~4 MB now, and stops the growth | L19 |
| Dedupe the 3 byte-identical screenshot pairs | 3.1 MB per checkout | L20 |

Expected result: a public repo of about 35 to 45 MB instead of 168 MB.
Don't use Git LFS for a public repo: forks and bandwidth quotas make it
awkward. Check with `git count-objects -vH` and `git ls-tree -r -l HEAD |
sort -k4 -n -r | head -20`.

## Keep it clean

Rules for every commit, by anyone, human or agent. The short form lives in
the root `AGENTS.md`.

1. **No personal data.** Nothing beyond the public publisher details: no
   personal email addresses, phone numbers, home or work addresses or
   coordinates, family details, or private conversations and transcripts.
   Paraphrase owner direction ("Owner direction (date): …") instead of
   pasting chat or voice messages.
2. **No account or financial identifiers.** Tax IDs and tax forms, vendor
   numbers, support case numbers, bank or payment details, account
   emails: these go in `.private/` (gitignored), with a neutral one-line
   pointer in the tracked doc.
3. **No secrets.** Keys, certificates, profiles, keystores, tokens,
   `.dev.vars`, `.env`. Check new file types with `git check-ignore -v
   --no-index <path>` (M11 and L7 closed the known gaps).
4. **No absolute local paths or machine details.** No `/Users/…`,
   `/private/tmp/…`, `/var/folders/…`, usernames, session ids or
   "scratchpad" references. Write "a scratch directory outside the repo",
   or commit the small script instead.
5. **Public places only.** Test, demo and survey coordinates are terminal
   gates, parks or public corners, never a residence or workplace.
6. **Third-party material is listed.** No new data, font, sound or image
   without a line in `THIRD_PARTY_NOTICES.md` (and NOTICE/REUSE.toml
   once they exist). Never commit an unaltered stock download, an operator
   ZIP or an OSM extract.
7. **No legal analysis.** The repository is public, so no tracked file,
   commit message or PR text gives a legal opinion or speculates: not on
   whether data or content is licensed, copyrightable, permitted or risky;
   no "no-go", "gate" or "needs written permission" calls; no App Review or
   Play policy predictions about data rights; no drafted permission
   requests or letters; no summaries or readings of another party's terms.
   The owner's position, recorded as fact: timetables are published facts,
   and the operators are public agencies.
   - **Write instead:** where the data comes from (the feed or page URL),
     how it is fetched, when it was checked, and the attribution line the
     apps show ("Timetable data from San Francisco Bay Ferry.", "Timetable
     data from Golden Gate Ferry.").
   - **Stays:** real license texts and notices for third-party software,
     fonts and OpenStreetMap-derived data (`LICENSE`, `NOTICE`,
     `THIRD_PARTY_NOTICES.md`, `/licenses`, the Android license texts), and
     the published terms and privacy pages (`web/src/pages/terms.md`,
     `privacy.md`), which only the owner changes.
   - **Goes elsewhere:** anything else about terms, rights or risk goes in
     `.private/` (gitignored) or to the owner directly.
8. **Binaries earn their place.** Downscale screenshots; don't commit
   renders a script can regenerate; explain any new file over 1 MB in the
   commit message.
9. **Stage by path.** Never `git add -A` or `git add .` blindly; look at
   `git status` for untracked drafts (L14).
10. **Scan the staged diff before every commit**, and the commit message and
    PR text too:

    ```sh
    # Personal paths, IDs and secret shapes in added lines
    git diff --cached -U0 --no-color | grep -E '^\+[^+]' | grep -nEi \
      '/Users/|/home/[a-z]|/private/(tmp|var)/|/var/folders/|scratchpad|[0-9]{3}-[0-9]{2}-[0-9]{4}|\bSSN\b|W-9|vendor (no|number|id)|case (no|number|#)|routing number|IBAN|BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|xox[abprs]-'
    # Legal analysis (rule 7): read every hit; software, font and OSM notices are fine
    git diff --cached -U0 --no-color | grep -E '^\+[^+]' | grep -nEi \
      'copyrightab|no-go|written (permission|authori)|permission from|redistribut|legal (risk|review)|infring|fair use|guideline 5\.2|terms (allow|forbid|restrict|require)'
    # Any email address that isn't public by design
    git diff --cached -U0 --no-color | grep -E '^\+[^+]' \
      | grep -oEi '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' \
      | grep -viE '@(whenboat\.com|example\.(com|org|net)|users\.noreply\.github\.com|localhost)$' | sort -u
    # New files over 1 MB
    git diff --cached --name-only --diff-filter=A -z | xargs -0 -I{} sh -c '[ $(wc -c < "{}") -gt 1000000 ] && echo "large: {}"'
    # The identity this commit will carry
    git config user.email
    ```

    The scan is a net, not a proof: it matches this page's own patterns, and
    it can't recognise a name or a coordinate. Read the diff as well.
11. **Push only `main`.** Never `--mirror` or `--all`, and never publish a
    copy of `.git`.
