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

## 1. Classify the change

First check the change against [docs/product.md](../../../docs/product.md):
which core moment it serves, and whether it fits the principles. If it
serves no core moment, or conflicts with a principle or the "not now" list,
stop and raise it with the owner (or your orchestrator) instead of building
it.

| Kind | Examples | Starts at |
|---|---|---|
| **Rule** | how leave-by is computed, which sailing is chosen, a string the engine produces, direction logic, reminder planning | `docs/domain/leave-time.md` + `service/fixtures/build.mjs` |
| **Data contract** | a new field from the API, a new endpoint, telemetry shape | `service/contracts/openapi.yaml` + fixtures |
| **UI / design** | layout, component, motif, color, animation | `docs/design/` (use the `whenboat-design` skill) |
| **Platform integration** | widget, notification channel, menu bar, App Intent, Glance, deep link | the platform guide in `docs/platforms/` |

Most features are several kinds at once — do them in this order.

## 2. Spec first

- **Rules:** update the prose in `docs/domain/leave-time.md`, then add or edit
  cases in `service/fixtures/build.mjs`. Write expectations **by hand** from
  the spec — never paste an implementation's output, or the fixture stops
  being a check. Regenerate with `node service/fixtures/build.mjs`.
- **Strings:** user-facing text produced by the engine lives in the fixtures
  (`text.h12` / `text.h24`). UI code renders it verbatim and never rephrases.
- **Contract:** edit `openapi.yaml`; keep `apiVersion` compatible (additive
  fields only) unless you are deliberately versioning.

## 3. Implement on every platform

Make the same change in each place listed in
[references/platform-map.md](references/platform-map.md). The usual set for a
rule change is:

1. TypeScript reference — `web/src/lib/engine/*.ts` (fastest to iterate: `cd web && npm test`)
2. Swift — `apple/WhenBoatKit/Sources/WhenBoatKit/*.swift` (`make test-apple`)
3. Kotlin — `android/core/src/main/kotlin/…` (`cd android && ./gradlew :core:test`)
4. Service board builder if boards are affected — `service/src/lib/board.ts`

Then the UI on each platform (SwiftUI in `apple/WhenBoat` + `apple/Shared/Widgets`,
Compose in `android/app`, Astro in `web/src`). Keep views dumb: they render
`ClockState`/`Answer` and call the engine; they don't compute rules.

If a platform genuinely can't match (an OS limitation), implement the closest
honest behavior and record the difference in that platform's
`docs/platforms/*.md` under "Platform differences".

## 4. Invariants to re-check before you call it done

- Injected clock only; instants internally; render in the terminal's zone.
- Conservative: round toward "Leave now"; delays never add time; a
  cancellation removes a sailing; missing data ≠ cancelled; expired ≠ no service.
- Reminders: confirmation only after the OS accepted the schedule; keyed to
  dated sailing + boarding terminal; never arm a past deadline.
- Privacy: nothing private in URLs, telemetry or logs; no new network call,
  store, permission or SDK without updating `docs/privacy/inventory.md`
  (and the privacy manifests / Play Data safety notes if it changes them).
- Accessibility: one spoken summary for the answer, labels for icons, largest
  text size, reduced motion, contrast (see `docs/design/`).
- Synthetic data is always visibly marked.

## 5. Verify, document, commit

1. Run the `whenboat-verify` skill (`.agents/skills/whenboat-verify/scripts/verify.sh`)
   and the acceptance recipes for every surface you touched. Look at screenshots.
2. Update the nearest docs: `docs/domain/` for rules, `docs/design/` for UI,
   `docs/platforms/*.md` for platform behavior, `docs/testing.md` for what was
   verified where, the product's `AGENTS.md` if commands or invariants changed.
3. Commit per product (or one commit per feature touching all of them) with a
   message that says what changed for riders; CI must be green on every product.

## Reference

- [references/platform-map.md](references/platform-map.md) — where each concern
  lives on each platform (engine, board builder, storage, reminders, widgets,
  settings, telemetry, strings) and the test that guards it.
