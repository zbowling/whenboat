# How agents work on WhenBoat

How the work is organized when one or many agents change this repo: where
to work, the build, review, fix and verify stages, how branches come
together into one pull request to `main`, and the pitfalls that cost the
most time.

This page is about *process*. What to change for a feature is in
[add-a-feature.md](add-a-feature.md); how to check it is the
[`whenboat-verify`](../../.agents/skills/whenboat-verify/SKILL.md) skill;
shipping a build is [release/ship-a-build.md](../release/ship-a-build.md)
and the `whenboat-release` skill; text written into the repo follows the
[`whenboat-writing`](../../.agents/skills/whenboat-writing/SKILL.md) skill.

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
- [ ] No legal analysis in any tracked file, commit or PR: the repo is
      public. State facts about data (source URL, how it's fetched, when
      checked, the attribution line), never whether something is licensed,
      permitted or risky. Questions of terms, rights or risk go to the owner
      or `.private/` ([root `AGENTS.md`](../../AGENTS.md)).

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
- Each branch ends **verified and committed**, never half-done. Changes
  reach `main` through a pull request, opened ready for review and merged
  by rebase ([integrate-branches.md](integrate-branches.md)); `main` is
  never pushed to directly.
- Keep scratch files (logs, notes, test output) in the scratch directory.
  An untracked file inside the repo is picked up by `verify.sh`'s change
  detection and by `git add -A`.

## The workflow: build, review, fix, verify

For anything bigger than a one-file fix, four stages, each its own agent
(or set of agents) with a fresh context. Every prompt names the worktree
path, the docs to read first, the files in scope and what to return, and
says that the repo is public: no legal opinions or speculation in anything
the agent writes (root `AGENTS.md`, "No legal analysis in public files").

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
while iterating and verify.sh <products> once at the end. The repo is public:
write facts only, no legal analysis (licensing, permission, risk) in any file,
comment or commit. Commit with a plain message. Return: commits, checks run and
results, anything not verified.
```

**Review.** Each reviewer gets one lens, because a reviewer told to look
at everything finds the same easy things as the others. The lenses that
have paid off, and what each one has caught:

- *Correctness:* races, timeouts, once-only semantics, merge rules,
  untested branches. Caught a timeout racing a precise reading, a merge rule
  that dropped data, and wrong worst-case numbers in a doc.
- *Parity and spec:* the three engines against each other and the domain
  page; docs honesty. Caught docs claiming parity that wasn't built.
- *Hygiene and rules:* the `AGENTS.md` invariants, privacy, open-source
  hygiene (including no legal analysis in tracked files), Woodstock gating,
  generated files.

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
session. How an agent runs it (`CI=1`, foreground, one product at a time,
the background-log fallback, the rerun-once rule) is in the
[verify skill](../../.agents/skills/whenboat-verify/SKILL.md#running-it-as-an-agent):

```bash
CI=1 mise exec -- .agents/skills/whenboat-verify/scripts/verify.sh <products>
```

- While iterating use the targeted tests (`cd web && npm test`,
  `cd apple/WhenBoatKit && swift test --filter <Suite>`,
  `cd android && ./gradlew :core:test --tests '<Class>'`) or `FAST=1`.
  Run the full verify once, at the end.
- `SKIPPED` is not verified. Say so in your report.

## Integrating many branches

When several branches are ready, one agent merges them into one
integration branch, verifies the whole, and only then opens its pull request
to `main`. The procedure is
[integrate-branches.md](integrate-branches.md): the merge order, the files
never hand-merged (pbxproj, fixture JSON, goldens, `*.xcscheme`), the
cross-branch checks a clean merge hides, the checks after each merge, and
the last steps (re-record goldens, `verify.sh all`, the hygiene scan,
merging to `main` with the owner's go-ahead). With one branch, skip the
merging: verify it, then take those last steps with the branch itself.

## Parity passes

A parity pass brings Android's logic in line with Apple and web, because
features often land on Apple first. Run one after each Apple beta upload
([ship-a-build.md](../release/ship-a-build.md#8-afterwards)), covering
everything merged since the last pass:

1. List what changed since the last pass (`git log` on `apple/`, `web/`
   and `service/fixtures/`), and check each item against
   [surfaces.md](../surfaces.md) and the
   [parity checklist](add-a-feature.md#parity-checklist-copy-into-your-pr-or-report).
2. Fix each gap through the normal build, review, fix and verify stages.
   A rule that only one engine follows needs a fixture case first.
3. Record the pass in [testing.md](../testing.md) and
   [state.md](../state.md#build-and-beta-history).

## Recording decisions

Decisions live in the docs, not in chat. When the owner decides:

- Write the rule the decision sets where the rule lives (the domain page),
  with no who or when; the commit message carries that history. An open
  question goes once under
  [Open owner decisions](../state.md#open-owner-decisions) in state.md, or
  in [product.md §5](../product.md#5-decisions-still-open), until it's
  decided.
- Mark a recommendation that isn't decided: `(recommended)`.
- Present options for an open question; don't pick one and build it.
- Keep in-flight state (what's running, what's next) in the private
  handoff note, `.private/HANDOFF.md`, never in a committed doc.
  `.private/` is the owner's private repo checked out inside this one
  (gitignored here); commit and push it there as the work moves.
- Every store upload or submission, public deploy and outward message
  needs the owner's approval each time
  ([release/checklist.md](../release/checklist.md)).

## Pitfalls

The feature and platform ones (XcodeGen for a new file, scheme churn,
Woodstock sources, flavors, Roborazzi goldens, the five widget lines,
settings schemas, your own simulators and emulators) are in
[add-a-feature.md](add-a-feature.md#pitfalls-we-have-hit); formatters and
the verify rules are in the
[verify skill](../../.agents/skills/whenboat-verify/SKILL.md). The process
ones:

- **The simulator panel tool is off limits to sub-agents**: each new
  device there needs the owner's approval and stalls the run. Use
  `xcodebuild` and `simctl` through the `apple/scripts/*.sh` recipes.
- **Delete every simulator and emulator you boot before you report**
  (`xcrun simctl shutdown <id> && xcrun simctl delete <id>`; `avdmanager
  delete avd`). Give them a recognizable name (`wb-<task>-…`). A booted
  simulator left behind shows up in the owner's Simulator panel waiting to
  be attached. The coordinator
  checks `xcrun simctl list devices booted` after each workflow and deletes
  agent-made leftovers; default-named devices may be the owner's, so leave
  them. Anything that waits on the owner (an access prompt, an attach, a
  permission) gets reported to them at once.
- **SwiftLint is strict.** A file past 600 lines fails lint
  (`apple/.swiftlint.yml`); put new tests in a new file.
- **Goldens are looked at, never blindly accepted.** Besides Roborazzi:
  web `npm run screenshots` / `screenshots:site` and Apple
  `apple/scripts/*-screenshots.sh`. Open every changed PNG.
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
