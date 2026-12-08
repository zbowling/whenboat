# How agents work on WhenBoat

How the work is organized when one or many agents change this repo: where
to work, the build, review, fix and verify shape that has worked, how
branches come together into one push to `main`, and the pitfalls that cost
the most time. Written 2026-12-08 from the sessions that built the commute
model, the track, Golden Gate Ferry and the parity passes.

This page is about *process*. What to change for a feature is in
[add-a-feature.md](add-a-feature.md); how to check it is the
[`whenboat-verify`](../../.agents/skills/whenboat-verify/SKILL.md) skill;
shipping a build is [release/ship-a-build.md](../release/ship-a-build.md)
and the `whenboat-release` skill.

## Before you start

- [ ] Read the map, not the tree: root `AGENTS.md`, then
      [docs/README.md](../README.md), [state.md](../state.md) and
      [surfaces.md](../surfaces.md). Then the nearest `AGENTS.md` for the
      product you'll edit.
- [ ] Check it belongs: [product.md](../product.md). If it serves no core
      moment, or §5 lists it as the owner's open question, ask; don't decide.
- [ ] Work in your own worktree from a fresh `origin/main` (below). Never
      edit the main checkout or another agent's worktree.
- [ ] Know your stopping point: what "done" means, which products you'll
      verify, and what needs the owner (deploys, stores, outward messages).
- [ ] Rules first: the domain page, then `service/fixtures/` by hand
      ([invariant 1](../../AGENTS.md#invariants-dont-break-these)).
- [ ] No absolute local paths, personal data, account IDs or secrets in
      anything you write, and no AI attribution lines in commits
      ([open-source.md](../release/open-source.md#keep-it-clean)).

## Worktrees and branches

One branch per piece of work, each in its own git worktree, created from
`origin/main` in a scratch directory **outside** the repo. The main
checkout stays on `main`, so several branches can be built and tested at
once without stepping on each other.

```bash
git fetch -q origin
git worktree add -q -b <branch> <scratch>/wt-<name> origin/main
cd <scratch>/wt-<name>
# … work, verify, commit …
git worktree remove <scratch>/wt-<name>   # when merged
```

- A new worktree has no `node_modules`, no Gradle or Xcode build output and
  no gitignored files (`android/keystore.properties`, `.private/`). The
  first verify there is a cold build; `verify.sh` runs `npm ci` itself.
- Each branch ends **verified and committed**, never half-done. Don't push
  a branch unless told to; the owner's flow is one push of `main`.
- Keep scratch files (logs, notes, test output) in the scratch directory.
  An untracked file inside the repo is picked up by `verify.sh`'s change
  detection and by `git add -A`.

## The workflow: build, review, fix, verify

For anything bigger than a one-file fix, four stages, each its own agent
(or set of agents) with a fresh context. Every prompt names the worktree
path, the docs to read first, the files in scope and what to return.

| Stage | Agents | Returns |
|---|---|---|
| Build | 1, or 1 per platform for a big change (spec and fixtures land first, alone) | commits, what was verified, what wasn't |
| Review | 2–3, each with ONE lens | findings with `path:line` and a failure scenario; no edits |
| Fix | 1 | each finding: fixed (how) or rejected (why) |
| Verify | 1 | `verify.sh` table per product; fixes what breaks |

**Build.** For a cross-platform change, one agent writes the domain prose
and the fixtures and commits them; then one agent per platform makes its
engine and surfaces pass, each in its own worktree from that commit.

```text
Work only in <worktree> (branch <b>). Read AGENTS.md, docs/guides/add-a-feature.md
and <domain page>. Change: <what riders see, word for word>. Fixtures first
(service/fixtures/build.mjs, by hand), then <platform>. Run the targeted tests
while iterating and verify.sh <products> once at the end. Commit with a plain
message. Return: commits, checks run and results, anything not verified.
```

**Review.** Each reviewer gets one lens, because a reviewer told to look
at everything finds the same easy things as the others. The lenses that
have paid off, and what each one caught here:

- *Correctness:* races, timeouts, once-only semantics, merge rules,
  untested branches. Caught a timeout racing a precise reading, a merge rule
  that dropped data, and wrong worst-case numbers in a doc.
- *Parity and spec:* the three engines against each other and the domain
  page; docs honesty. Caught docs claiming parity that wasn't built.
- *Hygiene and rules:* the `AGENTS.md` invariants, privacy, open-source
  hygiene, Woodstock gating, generated files.

```text
Review <branch> in <worktree> (diff origin/main...HEAD). Your lens: <lens>.
Fixtures in service/fixtures/ are the spec: behavior they pin is correct.
Don't edit files. Return findings: path:line, the defect, a concrete
failure scenario (input → wrong output), severity. Return none rather than
guess.
```

**Fix.** One agent takes every finding and checks it before changing
anything: is the evidence right, is the input reachable, is it handled
elsewhere, is it pinned as intended by fixtures or the domain page? Many
findings are wrong; fixing them makes things worse. For a large review a
separate skeptic agent can try to refute each finding first.

```text
In <worktree>, here are review findings: <list>. For each, open the code and
confirm or refute it yourself. Fix the real ones with a test that fails
without the fix. Return each finding: fixed (commit, test) or rejected (why).
```

**Verify.** One agent runs the verify skill product by product, fixes what
breaks (formatting, goldens, lint), re-records and opens changed goldens,
and updates [testing.md](../testing.md). See the next section.

## Running verify

`verify.sh` is the same set of checks CI runs, and the slow part of every
session. The rules (also in the
[verify skill](../../.agents/skills/whenboat-verify/SKILL.md#running-it-as-an-agent)):

```bash
CI=1 mise exec -- .agents/skills/whenboat-verify/scripts/verify.sh <products>
```

- `CI=1` makes Playwright start its own server instead of reusing one
  already on the port (which may be another worktree's, serving other
  code) and retry a failed test once, as CI does.
- Run it in the **foreground**, one product at a time (`fixtures service
  web`, then `apple`, then `android`). A sub-agent that ends its turn while
  a background command runs kills that command.
- If it must run in the background, log to the scratch directory and end
  the log with the exit code, then wait for that line before reporting:
  `(… verify.sh all > <log> 2>&1; echo "exit $?" >> <log>) &`.
- While iterating use the targeted tests (`cd web && npm test`,
  `cd apple/WhenBoatKit && swift test --filter <Suite>`,
  `cd android && ./gradlew :core:test --tests '<Class>'`) or `FAST=1`.
  Run the full verify once, at the end.
- A test that times out on a busy machine (several worktrees building at
  once): rerun it once before debugging. If it fails again, it's real.
- `SKIPPED` is not verified. Say so in your report.

## Integrating many branches

When several branches are ready, one agent merges them into one
integration branch, verifies the whole, and only then is `main` moved.

1. `git worktree add -b <int> <scratch>/wt-<int> origin/main`.
2. Merge in dependency order: the spec and fixtures branch, then the
   engines, then each platform, then docs-only branches.
   `git merge --no-ff <branch> -m "Merge <branch>: <what it does for riders>"`.
3. Resolve conflicts by regenerating, not hand-merging, wherever a file is
   generated (table below).
4. For every file both sides changed, check the result keeps both sides'
   behavior. Rerun each branch's own regression tests.
5. Re-record goldens once, on the merged tree, and open them.
6. `verify.sh all` (as above), a hygiene scan of the whole diff
   (`git diff origin/main...HEAD`), and a check that no commit message in
   `origin/main..HEAD` has an attribution line.
7. With the owner's go-ahead: `git -C <main checkout> merge --ff-only <int>`,
   push `main`, and watch CI on that commit until it's green.

| Hot spot | How to resolve |
|---|---|
| `service/fixtures/**/*.json` | Merge `build.mjs` and its modules by hand, then `make fixtures`; never hand-merge the JSON |
| `apple/WhenBoat.xcodeproj/project.pbxproj` | Take either side, then `cd apple && mise exec -- xcodegen -q` from the merged `project.yml` |
| `apple/project.yml` | Keep both sides' files, including Woodstock's `sources` list |
| Goldens (`android/app/src/test*/screenshots`, `docs/screenshots/`) | Re-record on the merged tree and look; the site pins some app screenshots by hash (`web/site/e2e/screens.spec.ts`) |
| [state.md](../state.md), [testing.md](../testing.md), platform docs | Keep both entries; re-date; drop a line only if the other branch made it false |
| `*.xcscheme` | Never staged (pitfalls below) |

## Recording owner decisions

Decisions live in the docs, not in chat. When the owner decides or asks:

- Write their words, quoted, with the date, where the rule lives: the
  domain page's "The owner's direction" or "Owner questions" (see
  [commute-model.md](../domain/commute-model.md)), or
  [product.md §5](../product.md#5-decisions-still-open) while it's open.
- Mark what is your recommendation and not theirs: `(recommended)`.
- Present options for an open question; don't pick one and build it.
- Keep in-flight state (what's running, what's next) in a private
  handoff note under `.private/` (gitignored), never in a committed doc.
- Every store upload or submission, public deploy and outward message
  needs the owner's approval each time
  ([release/checklist.md](../release/checklist.md)).

## Pitfalls

The feature-level ones (Woodstock sources, flavors, the five widget lines,
settings schemas) are in
[add-a-feature.md](add-a-feature.md#pitfalls-we-have-hit). The process
ones:

- **Scheme churn.** Xcode rewrites `WhenBoatWatch.xcscheme` (sometimes
  `Woodstock.xcscheme`) locally. Never stage it:
  `git restore apple/WhenBoat.xcodeproj/xcshareddata/xcschemes/`.
- **New Swift file or resource:** `cd apple && mise exec -- xcodegen -q`
  (or `make apple-project`) and stage the pbxproj.
- **Formatting is the top CI failure.** `make format-apple`,
  `cd android && ./gradlew spotlessApply`, `npm run format` in `web/` and
  `service/`, before the last verify.
- **SwiftLint is strict.** A file past 600 lines fails lint
  (`apple/.swiftlint.yml`); put new tests in a new file.
- **Goldens are looked at, never blindly accepted.** Android Roborazzi
  (`./gradlew :app:recordRoborazziWhenboatDebug` and `…WoodstockDebug`;
  Woodstock has its own), web `npm run screenshots` /
  `screenshots:site`, Apple `apple/scripts/*-screenshots.sh`. Open every
  changed PNG.
- **Simulators and emulators.** Sub-agents never use the simulator panel
  tool: each new device there needs the owner's approval and stalls the run.
  Use `xcodebuild` and `simctl` on simulators you create and delete (the
  `apple/scripts/*.sh` recipes do). On Android, create your own AVD on an
  unused port and delete it; never touch the owner's emulator.
- **Platform quirks go in `docs/platforms/`.** For example, a location call
  that can hand back a reading taken before you asked: code and tests must
  demand a reading newer than the ask. Write each one down where the next
  agent will look.
- **Fixtures are the spec.** Never paste an implementation's output into a
  fixture; a review that "fixes" a fixture to match code is wrong.
- **Which products get verified.** `verify.sh` with no arguments picks
  products from the diff against `origin/main` plus uncommitted and
  untracked files. Name the products explicitly when in doubt, and keep
  stray files out of the worktree.

## What costs the most, and how to spend less

| Cost | Instead |
|---|---|
| Grepping the whole repo to find where something lives | The map: `AGENTS.md` → [docs/README.md](../README.md) → [surfaces.md](../surfaces.md) and the platform map in the feature skill |
| Reading huge docs whole (`domain/commute-model.md` and `platforms/android.md` run past 3,000 lines; `testing.md` has very long table rows) | `grep -n '^#'` for the headings, then read the section |
| Full `verify.sh all` after every edit | Targeted tests while iterating; one full verify per product at the end |
| Re-deriving a rule from code | The domain page and the fixture case; they are the spec |
| A reviewer that re-reads everything | One lens, a diff range and the files in scope |
| Fixing review findings unchecked | Confirm each one first; reject with a reason |
| Re-running a long command because its output was lost | Log to a file in the scratch directory; read the tail |
| Long chat reports | Return the table, the commits and what wasn't verified |
