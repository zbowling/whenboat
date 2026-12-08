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
- [ ] `make verify` passes locally, or I've listed what I couldn't run and why.
- [ ] Screenshots attached for visual changes (before and after).
- [ ] `CHANGELOG.md` has a line under **Unreleased**, if anyone would notice.
- [ ] No personal data, secrets, account identifiers or absolute local paths in the diff ([Keep it clean](https://github.com/zbowling/whenboat/blob/main/docs/release/open-source.md#keep-it-clean)).
- [ ] New third-party material is listed in `THIRD_PARTY_NOTICES.md` and `NOTICE`.
- [ ] Commits are signed off (`git commit -s`, [DCO](https://github.com/zbowling/whenboat/blob/main/CONTRIBUTING.md#sign-your-commits-dco)).

## How I tested

<!-- Commands run, simulators or emulators used, and what you looked at. -->
