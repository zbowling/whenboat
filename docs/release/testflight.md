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

1. Bump `CURRENT_PROJECT_VERSION` in `apple/project.yml` and regenerate the
   project.
2. Archive the three products from a clean checkout of `main` with green
   CI: `WhenBoat` for iOS, `WhenBoat` for macOS and `Woodstock` for iOS.
3. Upload each archive with `xcodebuild -exportArchive` (method
   `app-store-connect`, destination `upload`). Uploads sign in with an App
   Store Connect API key through `-authenticationKeyPath`,
   `-authenticationKeyID` and `-authenticationKeyIssuerID`. The key needs
   the Admin role, because cloud signing refuses lesser roles. The key
   lives outside the repo; never commit it.
4. In App Store Connect, add the build to Public beta with a short "What to
   Test" note and submit it for review.

## Status

| Build | Date | Notes |
|---|---|---|
| 1.0.0 (1) | 2026-12-06 | All three products; submitted for Beta App Review. |
| 1.0.0 (2) | 2026-12-06 | All three products; uploaded and submitted for Beta App Review. |
| 1.0.0 (3) | 2026-12-07 | `CURRENT_PROJECT_VERSION` 3 on `main` for TestFlight beta 3. Its upload and review status isn't recorded in the repo (UNVERIFIED). |

What each build added: [../state.md](../state.md#build-and-beta-history).
Update both tables when a build ships.
