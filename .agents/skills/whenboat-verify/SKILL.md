---
name: whenboat-verify
description: Test and verify WhenBoat across every app: golden fixtures, lint, unit/contract tests, builds for iOS/iPadOS/macOS/watchOS, Android and web, plus simulator/emulator acceptance runs and screenshots. Use this whenever you have changed anything in apple/, android/, web/, service/ or service/fixtures/, before committing or pushing, when CI fails, when asked "does it still work", "run the tests", "check both apps", or to prove a feature works on a simulator or emulator, even if the request only names one platform.
---

# Verify WhenBoat

WhenBoat ships the same behavior on four products from one spec, so "it works"
means *every* product that consumes the change still passes. CI on GitHub
Actions runs these checks and three more for Apple: every string translated
(`apple/scripts/check-localizations.sh`, worth running after changing app
strings), the `WhenBoatDirect` build, and no Sparkle in the App Store Mac
build. Running them locally first keeps `main` green.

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
tests, `npm run test:site`, as CI does), and prints a summary table. A
product whose toolchain is missing is reported `SKIPPED` with the fix. Say
so in your report; never call a skipped product verified.

Run it again after fixing anything: lint and formatting regressions are the
most common CI failures (formatters: `make format-apple`,
`cd web && npm run format`, `cd service && npm run format`,
`cd android && ./gradlew spotlessApply`).

### Running it as an agent

A full run takes a long time per product. These rules keep it from being
lost or wrong:

```bash
CI=1 mise exec -- .agents/skills/whenboat-verify/scripts/verify.sh fixtures service web
CI=1 mise exec -- .agents/skills/whenboat-verify/scripts/verify.sh apple
CI=1 mise exec -- .agents/skills/whenboat-verify/scripts/verify.sh android
```

- **Foreground, one product at a time**, as above. A sub-agent that ends
  its turn while a background command runs kills that command, and its
  result is lost.
- If it has to run in the background, log outside the repo and end the
  log with the exit code, then wait for that line before reporting:
  `(CI=1 mise exec -- …/verify.sh all > "$LOG" 2>&1; echo "exit $?" >> "$LOG") &`
  and `until grep -q '^exit ' "$LOG"; do sleep 30; done`.
- `CI=1` makes Playwright start its own server rather than reuse one
  already on the port (it may belong to another worktree) and retry once,
  as CI does. `mise exec` puts the pinned Node (root `mise.toml`) on the
  path; `verify.sh` finds the JDK pinned in `android/mise.toml` itself.
- The web e2e step runs Playwright's `e2e` (Chromium) and `webkit`
  (iPhone 15) projects, so a machine needs both browsers once:
  `cd web && npx playwright install chromium webkit` (CI installs them).
- While iterating, run the targeted tests or `FAST=1`; run the full set
  once at the end.
- A timeout under heavy load (several worktrees building at once): rerun
  that product once before debugging. A second failure is real.
- Never stage the scheme churn Xcode leaves behind
  (`git restore apple/WhenBoat.xcodeproj/xcshareddata/xcschemes/`).

The wider process (worktrees, the build, review, fix and verify stages,
integrating branches) is in
[docs/guides/agent-workflows.md](../../../docs/guides/agent-workflows.md).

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
`docs/design/`: layout regressions don't fail tests.

## 3. Report honestly

End with a short table: product → checks run → result → where it ran
(dev machine, simulator name, emulator image, CI). List anything you could not
run and why (missing SDK, needs a physical device, needs owner credentials).
Update `docs/testing.md` when you establish a new verified fact or a new gap.
That page is where gaps live: don't mark code or other docs as unverified
([`whenboat-writing`](../whenboat-writing/SKILL.md)).

## Reference

- [references/acceptance.md](references/acceptance.md): simulator, emulator,
  web and service acceptance recipes, including the "Catch this boat" reminder
  acceptance test and how to read the OS notification queue.
- `docs/testing.md`: the current verification matrix and known gaps.
- [docs/guides/agent-workflows.md](../../../docs/guides/agent-workflows.md):
  running verify in sub-agents, integrating many branches, the pitfalls.
- `.github/workflows/`: what CI runs per product.
