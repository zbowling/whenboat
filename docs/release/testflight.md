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

From CI: run the `release` workflow by hand
([ci-release.md](ci-release.md)); it does steps 1 to 3 for all three
products, then do step 4. By hand:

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

Build 1.0.0 (2) was uploaded and submitted for Beta App Review on
2026-12-06 for all three products.
