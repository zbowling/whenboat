---
name: whenboat-verify
description: Test and verify WhenBoat across every app — golden fixtures, lint, unit/contract tests, builds for iOS/iPadOS/macOS/watchOS, Android and web, plus simulator/emulator acceptance runs and screenshots. Use this whenever you have changed anything in apple/, android/, web/, service/ or service/fixtures/, before committing or pushing, when CI fails, when asked "does it still work", "run the tests", "check both apps", or to prove a feature works on a simulator or emulator — even if the request only names one platform.
---

# Verify WhenBoat

WhenBoat ships the same behavior on four products from one spec, so "it works"
means *every* product that consumes the change still passes. CI on GitHub
Actions runs these same checks; running them locally first keeps `main` green.

## 1. Run the checks for what you touched

```bash
.agents/skills/whenboat-verify/scripts/verify.sh          # products changed vs origin/main (+ uncommitted)
.agents/skills/whenboat-verify/scripts/verify.sh all      # everything this machine can run
FAST=1 .agents/skills/whenboat-verify/scripts/verify.sh   # skip builds/e2e while iterating
```

The script maps paths to products the way CI's path filters do (a change
under `service/fixtures/` or `service/contracts/` verifies **every** client;
`docs/privacy/inventory.md` verifies web, whose privacy e2e reads it), runs
lint → tests → builds (for web also the board e2e and the whenboat.com site
tests, `npm run test:site`, as CI does), and prints a summary table. A product whose toolchain is missing is reported
`SKIPPED` with the fix — say so in your report; never call a skipped product
verified.

Run it again after fixing anything — lint and formatting regressions are the
most common CI failures (formatters: `make format-apple`,
`cd web && npm run format`, `cd service && npm run format`,
`cd android && ./gradlew spotlessApply`).

## 2. Prove user-visible changes on a device surface

Unit tests prove rules; a feature isn't verified until you've looked at it.
Pick the surfaces your change affects and follow the recipe in
[references/acceptance.md](references/acceptance.md):

| Surface | How |
|---|---|
| iPhone / iPad / Watch | simulator in demo mode at the fixed instant; XCUITest for flows |
| Mac window + menu bar | build and run the `WhenBoat` scheme on macOS |
| Android phone + widget | emulator with `whenboat.demo` / `whenboat.fixedNow` extras; `adb` + `dumpsys` |
| Web board | `cd web && npm run test:e2e` / `npm run screenshots` (a Playwright project with its own assertions, which CI runs; `verify.sh web` runs it too, writing its PNGs to a temp folder) |
| whenboat.com site | `cd web && npm run test:site` / `npm run screenshots:site` |
| Service | `cd service && npm run demo:seed && npm run dev`, then curl |

Always look at the screenshots you take (open the PNGs) and compare them with
`docs/design/` — layout regressions don't fail tests.

## 3. Report honestly

End with a short table: product → checks run → result → where it ran
(dev machine, simulator name, emulator image, CI). List anything you could not
run and why (missing SDK, needs a physical device, needs owner credentials).
Update `docs/testing.md` when you establish a new verified fact or a new gap.

## Reference

- [references/acceptance.md](references/acceptance.md) — simulator, emulator,
  web and service acceptance recipes, including the "Catch this boat" reminder
  acceptance test and how to read the OS notification queue.
- `docs/testing.md` — the current verification matrix and known gaps.
- `.github/workflows/` — what CI runs per product.
