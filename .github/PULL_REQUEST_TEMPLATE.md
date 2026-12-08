## What and why

<!-- One change per PR. What does a rider or contributor notice? Link the issue. -->

## Products touched

- [ ] Fixtures / spec (`service/fixtures/`)
- [ ] Service
- [ ] Web
- [ ] Apple
- [ ] Android
- [ ] Docs only

## Checklist

- [ ] Behavior changes start in `service/fixtures/build.mjs` (`make fixtures`), and Swift, Kotlin and TypeScript all pass.
- [ ] User-visible strings come from the engine; Apple, Android and web change together, or the follow-up is named here.
- [ ] Respects the other invariants in `AGENTS.md`: injected clock, conservative rounding (delays never add time), offline-first with no rider data or telemetry, the Demo label on synthetic data, and brand assets only via `make assets`.
- [ ] `make verify` passes locally, or I've listed what I couldn't run and why.
- [ ] Screenshots attached for visual changes (before and after).
- [ ] `CHANGELOG.md` has a line under **Unreleased**, if anyone would notice.
- [ ] No personal data, secrets, account identifiers or absolute local paths in the diff (`docs/release/open-source.md`, "Keep it clean").
- [ ] New third-party material is listed in `THIRD_PARTY_NOTICES.md` and `NOTICE`.
- [ ] Commits are signed off (`git commit -s`; see "Sign your commits (DCO)" in `CONTRIBUTING.md`).

## How I tested

<!-- Commands run, simulators or emulators used, and what you looked at. -->
