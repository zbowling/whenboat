# READMEs and the changelog

## README

A README answers four questions for someone who just arrived: what is
this, how do I run it, where do things live, and where do I read more.

**It contains:**

- One or two sentences on what WhenBoat is and does, and the one example
  (`Leave here in 12 min`).
- The platforms, as a plain list.
- How it works, in one paragraph: offline-first, with the answer computed
  on the device from the published timetable.
- A short map of the folders, linking each one's own README or AGENTS.md.
- A quick start with commands you can copy.
- Links: AGENTS.md, docs/README.md, CONTRIBUTING.md, SECURITY.md and
  CHANGELOG.md.
- The license, in two or three plain sentences: the source code is
  Apache-2.0, the other files are listed in NOTICE, and WhenBoat is
  independent of the operators.

**It never contains:**

- Status, Deployed, Roadmap, "Coming soon" or "What's next" sections.
- Dates, build numbers, store review states or the owner's approvals.
  These go stale the day after they are written. Releases go in
  `CHANGELOG.md`, and the current state goes in `docs/state.md`.
- Test logs ("built and run on which machine"). Those go in
  `docs/testing.md`.
- Legal analysis, warranty paraphrases or data-rights reasoning. Link
  `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md`, and stop.
- Badge walls, emoji headings, marketing tone, or how the project began.

A product README (`android/`, `service/`, `web/`) follows the same rules
for its own folder: what it is, its requirements, build, test and run
commands, its configuration, and links.

## Changelog

`CHANGELOG.md` follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/).

- **One section per shipped app version,** newest first:
  `## [1.1.0] - YYYY-MM-DD`, dated the day it reached a store. The Apple
  and Android apps share one version number.
- **Builds inside a version:** say which TestFlight and Play builds carried
  it, in one line under the version heading. Don't give each build its own
  section.
- **The service and the websites deploy continuously.** Record a deploy a
  rider would notice as an entry under the release it shipped with, or
  under `[Unreleased]`. Don't add a deploy log.
- **`[Unreleased]` at the top** collects what `main` has that no store build
  has yet. When a version ships, rename the heading to the version and
  date, and start a new empty `[Unreleased]`.
- **Groups:** use Added, Changed, Removed, Fixed and Security, and only the
  groups that apply. Call out anything that changes a stored setting under
  Changed.
- **Entries:** write one plain line per change, describing the effect on a
  rider ("Getting there remembers your choice for each terminal"), not the
  implementation ("per-terminal `gettingThere` key"). Leave out docs, CI,
  refactors, tests and review fixes unless a contributor would notice them.
  The prose rules apply: no puffery, no "seamless", no process.
- **Fixes:** list a fix only if the bug shipped in an earlier version. A bug
  that was found and fixed between two builds of the same version isn't a
  change for riders.
- **Facts only.** If you can't confirm something (which build a store
  listing carries, the date a review passed), leave it out and note it in
  `docs/state.md`.

Update it in the same change that a rider would notice, under
`[Unreleased]`, and again when a build ships
([ship-a-build.md](../../../../docs/release/ship-a-build.md), "Afterwards").
