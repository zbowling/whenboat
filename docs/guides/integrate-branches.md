# Integrating several feature branches into one beta

How the build 4 integration was done (2026-12-08: twelve branches, one at a
time, onto `main`), so the next one costs fewer guesses. Use it when
features were built in parallel and must ship together. Each feature
itself follows [add-a-feature.md](add-a-feature.md).

## Order and shape

- Work in a fresh worktree on a new integration branch cut from
  `origin/main`. Never change the source branches or their worktrees.
- `main` is linear (since 2026-12-08: GitHub refuses merge commits and
  pull requests merge by rebase only), so bring each branch in by rebasing
  its commits onto the integration branch, one branch at a time:
  `git rebase --onto integration origin/main <topic>` in the topic's own
  worktree copy, or `git cherry-pick origin/main..<topic>`. Never
  `git merge`. Put docs-only and small branches first, the branch based on
  the oldest `main` (the most conflicts) next, then the rest in the order
  they depend on each other. (Build 4 was integrated with `--no-ff` merges,
  before this rule.)
- After each branch: resolve conflicts commit by commit, regenerate, run
  the fast checks (below), and continue only when they pass. Fix what the
  combination broke right after it, in `Beta N integration: <what>`.
- Read both sides' commits (`git log origin/main..<branch>`, and the other
  side's) before resolving: the commit messages say what each line is for.

## Files you never hand-merge

| File | What to do |
|---|---|
| `apple/WhenBoat.xcodeproj/project.pbxproj` | Take either side, run `(cd apple && mise exec -- xcodegen -q)`, stage the result. Run it after a clean merge too: a three-way text merge isn't XcodeGen's output. |
| `apple/WhenBoat.xcodeproj/xcshareddata/xcschemes/WhenBoatWatch.xcscheme` | Never stage Xcode's local churn: `git restore` it after `xcodegen`. |
| `service/fixtures/*/cases.json` (generated) | Take either side, resolve the sources (`build.mjs` and its modules) by hand, run `make fixtures`, stage the outputs. |
| `apple/project.yml` | Keep both sides' files, including Woodstock's `sources` list, then run XcodeGen as above. |
| Golden screenshots (`android/app/src/test*/screenshots`, `docs/screenshots/`) | Take one side and list them; re-record all of them once every branch is in (step 10 of [the recipe](add-a-feature.md#the-recipe)) and open them. whenboat.com pins some app screenshots by hash (`web/site/e2e/screens.spec.ts`). |
| [state.md](../state.md), [testing.md](../testing.md), platform docs | Keep both entries; drop a line only if the other branch made it false. |

Prettier-formatted tables (`service/fixtures/README.md`) conflict on every
row when a column widens: take one side, add the other side's rows, run
`npx prettier --write` on the file.

## Resolving fixture sources

- Keep both sides' cases. Then make every case satisfy every rule that
  arrived from either side: a case written before a field existed gets it
  (when `pastDate` arrived, the bike `usual` cases gained it).
- Test files that pin case counts (`web/test/commute-*.test.ts`) take the
  counts from the regenerated JSON, not from either side.
- A feature built beside another may meet it nowhere in the fixtures.
  Look for the pairs below and add the missing cases first, then fix the
  engines.

## Cross-branch checks the merge won't show

Text merges cleanly while behavior doesn't compose. The build 4 cases,
each fixed in an integration commit with fixtures first:

| Met | What broke | Where to look next time |
|---|---|---|
| A new travel mode × a new surface that reads the mode | The journey line said `13 min bike` (web, Apple) and `13 min walk` (Android), and held a cyclist's fix to the walk's limits | Every `walk`/`drive` ternary in new code ([travel-mode.md](travel-mode.md#hard-coded-walkdrive-branches)) |
| A rule that changes footnote words × a surface that mirrors the footnote | `Your usual` needed a date before today, but the journey line still named the way there for a time learned today | Anything documented as "the footnote's own words" |
| A table-key rule × a new reader of the table | `slug@source` keys merged into their terminal in `near`, while the journey line's distance read one key | Every new function that indexes `table.terminals[id]` |
| A new stored field × other branches' constructors | `TripLeg(pastDate:)` was missing in Siri's `IntentAnswers` and the watch's `WatchTrip` (compiled, but `Your usual` would drop) | Default parameters hide it: grep the constructor after the merge |
| A new travel mode × a client-side flag the fixtures take as input | The web's `journey()` sent `hereBand: false` for a bike (a ternary ending `: false` meant only `none` before bike), and chose the drive's fix limits for Bike and `Bus or another way`; the engine passed its fixtures because the client chose the inputs. Found by review, not by the checks | Every client function that *derives* a fixture input (`hereBand`, the `youLocation` mode, `beyondWalkDrive`): compare it with the other two platforms line by line, and add a client test per mode |
| A new on-screen value × the privacy policy | The journey line shows the straight-line distance, while `privacy.md` still said it is "never shown" | Grep `privacy.md` and [../privacy/inventory.md](../privacy/inventory.md) for every value a merged feature puts on screen |
| A changed default × another branch's tests that assumed the old one | `Arrive early` became 5 (it was 0), and Android's `BikeTripTest`, written beside it on the old default, expected `Leave in 19 min` for a fresh install (now 14). The merge was clean | After a merge that changes a default or a settings schema, run both flavors' full unit tests and `swift test`, not only the tests of the conflicted files |
| A renamed engine signature × other branches' call sites | `usualTime(…, memory: [])` and `woodstockUiState(…, now)` | The compilers find these; build the tests too (`swift build --build-tests`, `compile…UnitTestKotlin`) |

## Fast checks after each merge

```bash
node service/fixtures/build.mjs --check
(cd apple/WhenBoatKit && swift build --build-tests)
(cd web && npx astro check && npx vitest run)
(cd service && npx vitest run --project unit)
(cd android && ./gradlew :core:test :app:compileWhenboatDebugKotlin \
  :app:compileWoodstockDebugKotlin :app:compileWhenboatDebugUnitTestKotlin \
  :app:compileWoodstockDebugUnitTestKotlin)
```

Prefix the tools with `mise exec --`; Android needs `ANDROID_HOME`, and
`swift` the full Xcode's `DEVELOPER_DIR`. A fresh worktree needs `npm ci`
in `web/` and `service/` first.

Also run, at least once after the riskiest merges and at the end:

- `swift test` in `apple/WhenBoatKit` (the fixture runners) and the
  Android unit tests of the classes the conflicts touched
  (`--tests '*TripModelTest'` and so on).
- Lint, which the fast checks skip: `make lint-apple`,
  `(cd android && ./gradlew spotlessCheck detekt)`, `npm run lint` in
  `web/` and `service/`. Detekt caught a complexity and a return-count
  limit that only the merged code crossed.
- `xcodebuild build` for the `WhenBoat` (iOS Simulator and macOS),
  `Woodstock` and `WhenBoatWatch` schemes and `build-for-testing` for
  `WhenBoatUITests`, with `CODE_SIGNING_ALLOWED=NO` and a scratch
  `-derivedDataPath`: app targets aren't in `swift build`.

Then the full [`whenboat-verify`](../../.agents/skills/whenboat-verify/SKILL.md)
pass before anything is pushed.

## After the last merge

1. Grep for copy the merged features made stale (`only while it's open`
   after On my way; `commute` after the commute model; `no distance` or
   `never shown` after the journey line; `bike` is `notEstimated` after
   bike), keeping code identifiers, links and assistant aliases. Update the
   records that quote that copy too ([../marketing/site.md](../marketing/site.md),
   [../marketing/pitch.md](../marketing/pitch.md)), and claims of "what
   only the apps do" against [state.md](../state.md)'s web column.
2. Update [state.md](../state.md) and [surfaces.md](../surfaces.md) once,
   for the merged state: each branch wrote its own lines without the
   others.
3. Re-record the goldens taken from one side and open them.
4. Have the merged branch reviewed per group of source branches (lost or
   reverted hunks, and where branches meet) and once for the integration
   commits alone; the build 4 reviews found the two client-flag bugs and
   the privacy line above after every check had passed.
5. `verify.sh all`, a hygiene scan of the whole diff
   (`git diff origin/main...HEAD`: [open-source.md](../release/open-source.md#keep-it-clean)),
   and a check that no commit message in `origin/main..HEAD` has an
   attribution line.
6. With the owner's go-ahead only: `git -C <main checkout> merge --ff-only
   <integration branch>`, push `main`, and watch CI on that commit until
   it's green.
