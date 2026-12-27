# TestFlight beta

Public sign-up links. Anyone with an iPhone, iPad or Mac can join; share
them freely.

| App | Join the beta |
|---|---|
| **WhenBoat** (iPhone, iPad, Mac) | <https://testflight.apple.com/join/ZcWqUUXm> |
| **Woodstock by WhenBoat** (iPhone, iPad) | <https://testflight.apple.com/join/QN61Fvu9> |

A friend taps the link, installs Apple's TestFlight app if they don't have
it, and then installs the beta from there. Updates arrive through
TestFlight.

## How the groups work

Each app has two tester groups in App Store Connect:

- **Team** (internal): gets every build as soon as it finishes processing.
- **Public beta** (external): the group behind the links above. A new build
  reaches it only after Apple's Beta App Review approves it.

Apple reviews one build per version at a time. To replace a build that is
still waiting, remove it from review on its build page and add the new
build to Public beta.

## Shipping a build

The runbook is [ship-a-build.md](ship-a-build.md): bump
`CURRENT_PROJECT_VERSION`, archive `WhenBoat` (iOS and macOS) and
`Woodstock` (iOS) from a clean worktree at a pushed, CI-green commit,
upload with an Admin App Store Connect API key, add the build to Public
beta and submit it for Beta App Review. The scripts are in the
[`whenboat-release`](../../.agents/skills/whenboat-release/SKILL.md) skill.

From CI: publish a GitHub pre-release tagged `v<version>-<build>`
([ci-release.md](ci-release.md)). The workflow uploads every app, adds the
builds to Public beta with the release notes as What to Test, and submits
them for Beta App Review.

## Status

| Build | Date | Notes |
|---|---|---|
| 1.0.0 (1) | 2026-12-06 | All three products; submitted for Beta App Review. |
| 1.0.0 (2) | 2026-12-06 | All three products; uploaded and submitted for Beta App Review. |
| 1.0.0 (3) | 2026-12-07 | All three products; uploaded, added to Public beta and submitted for Beta App Review through the API (`WAITING_FOR_REVIEW`), and attached to each App Store version 1.0. |
| 1.0.0 (4) | 2026-12-08 | All three products from `main` at `24c8cfa` (the bump `f6ed5c1` plus a CI-only test fix); uploaded, added to Public beta with What to Test notes, submitted for Beta App Review (`WAITING_FOR_REVIEW`), attached to each App Store version 1.0 and submitted for **App Store review** through the API (`reviewSubmissions`), release MANUAL. Android `versionCode` 4 (from `f6ed5c1`) on both apps' closed testing (Alpha) track, sent for review. Play's closed-testing review passed the same day; then `versionCode` 4 went to each app's **production** track (United States, full rollout, managed publishing off: live as soon as Google approves), sent for review 2026-12-08. |
| 1.2.0 (8) | 2026-12-20 | All three products from `main` at `77972f0` (the build bump `76c5e2c` and the version bump to 1.2.0; 1.1.0 was already on the App Store, so its train took no new builds). Uploaded, added to Public beta with What to Test notes (Woodstock's without the Live boats sentence), submitted for Beta App Review (`WAITING_FOR_REVIEW`, as App Store Connect showed it on 2026-12-20); in beta testing for Public beta on 2026-12-21. |
| 1.2.0 (9), (10) | 2026-12-20, 2026-12-21 | All three products, for the Team group only. |
| 1.2.0 (11) | 2026-12-21 | All three products from `main` at `edebe3e`. Uploaded for the Team group, with What to Test notes. Not submitted for Beta App Review. |
| 1.2.0 (12) | 2026-12-21 | All three products from `main` at `8ce0f63c`. Uploaded for the Team group, with What to Test notes for each app. Android `versionCode` 12 (from `ab41f6c8`) is on both apps' closed testing track. |
| 1.3.0 (17) | 2026-12-24 | All three products from `main` at `0e6b7ca1`, with What to Test notes for each app. The Mac app and Woodstock are approved and in the Public beta. WhenBoat for iPhone and iPad is for the Team group only: its upload has provisioning profiles and a signature list that only their owner can read. Android `versionCode` 17 was sent to both apps' closed testing track. |
| 1.3.0 (18) | 2026-12-24 | All three products from `main` at `7145d39b`, with What to Test notes for each app. WhenBoat for iPhone and iPad is approved and in the Public beta. The Mac app and Woodstock are for the Team group only. Android `versionCode` 18 was sent to both apps' closed testing track. |
| 1.3.0 (19) | 2026-12-25 | All three products from `main` at `7d84797f`, with What to Test notes for each app. WhenBoat for iPhone and iPad and Woodstock are approved and in the Public beta. The Mac app is submitted for Beta App Review (`WAITING_FOR_REVIEW`), so public testers on the Mac still have build 17. Android `versionCode` 19 was sent to both apps' closed testing track. |
| 1.3.0 (20) | 2026-12-25 | All three products from `main` at `faf789c1`, with What to Test notes for each app. WhenBoat for iPhone and iPad and Woodstock are approved and in the Public beta. The Mac app is for the Team group while its build 19 is in review. Android `versionCode` 20 is on both apps' closed testing track. |
| 1.3.0 (21) | 2026-12-26 | All three products from `main` at `919b0ea6`, with What to Test notes for each app. WhenBoat for iPhone and iPad and Woodstock are approved and in the Public beta. The Mac app is for the Team group while its build 19 is in review. Android `versionCode` 21 is sent to both apps' closed testing track. |

What each build added: [../state.md](../state.md#build-and-beta-history).
Update both tables when a build ships.
