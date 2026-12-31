---
name: whenboat-feature
description: Build or change a WhenBoat feature so iPhone/iPad/Mac/Watch, Android and the web stay in lockstep — spec and golden fixtures first, then each platform, then docs and verification. Use this for ANY user-visible change in this repo (new screen or setting, changed rule or string, reminders, widgets, commute logic, timetable display, API/data contract changes, bug fixes that alter behavior), even when the request mentions only one platform ("add X to the iOS app") — parity is the default and any intentional platform difference must be written down.
---

# Cross-platform feature development

WhenBoat implements one product three times natively (Swift, Kotlin,
TypeScript) on purpose: there is no shared runtime library. What keeps the
three honest is a single written spec plus hand-written golden fixtures that
every implementation must pass. A change that lands on one platform only is a
bug the other riders will find, so the workflow always starts from the spec.

Before you start, read the four maps:

- [docs/state.md](../../../docs/state.md): what is built and shipped today.
- [docs/flows/](../../../docs/flows/README.md): the logic as steps, each with
  its rules and its code on every platform. A step's page, code and markers
  change together.
- [docs/surfaces.md](../../../docs/surfaces.md): every surface that shows or
  speaks an answer, the engine function behind it, its code, its tests, and
  the cross-surface rules (where advisories, location, arrivals, connections
  and the track may and may not appear).
- [docs/guides/add-a-feature.md](../../../docs/guides/add-a-feature.md): the
  full recipe, the copyable **parity checklist** and the pitfalls. This
  skill is its short form. A new way of getting there (bike, scooter) has
  its own worked case:
  [docs/guides/travel-mode.md](../../../docs/guides/travel-mode.md).

If several agents share the work (one per platform, reviewers, an
integration branch), follow
[docs/guides/agent-workflows.md](../../../docs/guides/agent-workflows.md):
one worktree per branch and the build, review, fix and verify stages.
Merging the branches into one beta is
[docs/guides/integrate-branches.md](../../../docs/guides/integrate-branches.md).

## 1. Classify the change

First check the change against [docs/product.md](../../../docs/product.md):
which core moment it serves, and whether it fits the principles. If it
serves no core moment, or conflicts with a principle or the "not now" list,
stop and raise it with the owner (or your orchestrator) instead of building
it.

| Kind | Examples | Starts at |
|---|---|---|
| **Rule** | how leave-by is computed, which sailing or trip is chosen, a string the engine produces, reminders, the live countdown, the track | the domain page for it (table in the recipe: `leave-time.md`, `commute-model.md`, `travel-time.md`, `live-activity.md`, `advisories.md`, `connections.md`) + `service/fixtures/` |
| **Data contract** | a new field from the API, a new endpoint, telemetry shape | `service/contracts/openapi.yaml` + fixtures |
| **UI / design** | layout, component, motif, color, animation | `docs/design/` (use the `whenboat-design` skill) |
| **Platform integration** | widget, notification channel, menu bar, App Intent, tile, Live Activity, deep link | `docs/surfaces.md` + the platform guide in `docs/platforms/` |

Most features are several kinds at once: do them in this order.

## 2. Spec first

- **Rules:** update the prose in the domain page, then add or edit cases in
  `service/fixtures/build.mjs` or its module (`commute-near.mjs`,
  `commute-pace.mjs`, `commute-trip.mjs`, `commute-migration.mjs`,
  `live-content.mjs`). Write expectations **by hand** from the spec — never
  paste an implementation's output, or the fixture stops being a check.
  Regenerate with `make fixtures`; `node service/fixtures/build.mjs --check`
  must pass.
- **Strings:** user-facing text produced by the engine lives in the fixtures
  (`text.h12` / `text.h24`), and every engine string is a template in each
  of the six catalogs in `service/fixtures/strings/`
  ([docs/localization.md](../../../docs/localization.md)). UI code renders
  it verbatim and never rephrases.
- **Contract:** edit `openapi.yaml`; keep `apiVersion` compatible (additive
  fields only) unless you are deliberately versioning.

## 3. Implement on every platform

Make the same change in each place listed in
[references/platform-map.md](references/platform-map.md). The usual set for a
rule change is:

1. TypeScript reference — `web/src/lib/engine/*.ts` (fastest to iterate: `cd web && npm test`)
2. Swift — `apple/WhenBoatKit/Sources/WhenBoatKit/*.swift` (`make test-apple`)
3. Kotlin — `android/core/src/main/kotlin/dev/whenboat/core/engine/` (`cd android && ./gradlew :core:test`)
4. Service board builder if boards are affected — `service/src/lib/board.ts`

Give the code for a new or moved step its marker,
`Flow: docs/flows/<page>.md#<step>`, on each platform and run `make flows`.
`make flows-drift` lists the steps you changed on some platforms only.
A new file opens with what it does and the page it follows; then run
`make code-map` ([code map](../../../docs/code-map/README.md)).

Then every surface in [docs/surfaces.md](../../../docs/surfaces.md). On
Apple that is more than `apple/WhenBoat`: `apple/Shared/App` (intents, Live
Activity, reminder scheduler), `apple/Shared/Widgets` (widgets,
complications, control, Live Activity views), `apple/WhenBoat/Mac`,
`apple/WhenBoat/Intents`, `apple/WhenBoatWatch`, `WhenBoatUI`, and
Woodstock (`apple/Woodstock*`, plus its `sources` list in
`apple/project.yml`). On Android: `android/app/src/main`, the flavor
folders `src/whenboat` and `src/woodstock` (`variant/VariantUi.kt`). On the
web: the board (`web/src`) and, if the answer's words change, whenboat.com's
hero clock (`web/site`). The answer panel is one shared view per
platform (`AnswerText` in `WhenBoatUI/Components.swift`, the private
`AnswerText` in Android's `ui/MainScreen.kt`, `drawAnswer` on the web);
change it there, not surface by surface. A new answer field also needs
each scenario runner updated (they compare `text` field by field). Keep
views dumb: they render `ClockState`/`Answer` and call the engine; they
don't compute rules.

Decide Woodstock explicitly (same, gated, or not at all) and write the
difference down. If a platform can't match (an OS limitation),
implement the closest honest behavior and record the difference in
`docs/surfaces.md` and that platform's `docs/platforms/*.md`.

## 4. Invariants to re-check before you call it done

- Injected clock only; instants internally; render in the terminal's zone.
- Conservative: round toward "Leave now"; delays never add time; a
  cancellation removes a sailing; missing data ≠ cancelled; expired ≠ no service.
- Reminders: confirmation only after the OS accepted the schedule; keyed to
  dated sailing + boarding terminal; never arm a past deadline.
- Privacy: nothing private in URLs, telemetry or logs; location stays in
  memory; no new network call, store, permission, background mode or SDK
  without updating `docs/privacy/inventory.md`, the privacy page, the
  privacy manifests, and the store worksheet (Play Data safety, App
  Privacy, permission declarations) for the owner.
- Accessibility: one spoken summary for the answer, labels for icons, largest
  text size, reduced motion, contrast (see `docs/design/`).
- Synthetic data is always visibly marked.
- Public repo: docs, comments and commit messages state facts about data
  (source URL, how it's fetched, when checked, the attribution line) and
  never legal analysis (whether something is licensed, permitted or risky).
  See root `AGENTS.md`, "No legal analysis in public files".

## 5. Verify, document, commit

1. Run the `whenboat-verify` skill (`.agents/skills/whenboat-verify/scripts/verify.sh`)
   and the acceptance recipes for every surface you touched. Re-record
   Roborazzi goldens if visuals changed, and open every changed PNG.
2. Walk the parity checklist in the recipe.
3. Update the nearest docs: `docs/domain/` for rules, `docs/design/` for UI,
   `docs/platforms/*.md` for platform behavior, `docs/surfaces.md` for a new
   or changed surface, `docs/state.md` for what's built, `docs/testing.md`
   for what was verified where, the product's `AGENTS.md` if commands or
   invariants changed.
4. Commit per product (or one commit per feature touching all of them) with a
   message that says what changed for riders; CI must be green on every product.
5. Write the docs, comments, commit message and the `CHANGELOG.md` line under
   Unreleased with the [`whenboat-writing`](../whenboat-writing/SKILL.md) skill.

## Reference

- [docs/guides/add-a-feature.md](../../../docs/guides/add-a-feature.md) — the
  recipe, parity checklist and pitfalls.
- [docs/surfaces.md](../../../docs/surfaces.md) — every surface, its engine
  inputs, code, tests and intentional differences.
- [references/platform-map.md](references/platform-map.md) — where each concern
  lives on each platform (engine, board builder, storage, reminders, widgets,
  settings, telemetry, strings) and the test that guards it.
