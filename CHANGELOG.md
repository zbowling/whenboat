# Changelog

All notable changes to WhenBoat are recorded here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the apps follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
The Apple and Android apps share one version number; the service and the
websites deploy continuously and are noted by date under the release they
shipped with.

## [Unreleased]

Version 1.0.0 (build 4) is in TestFlight and Google Play closed testing,
and in App Store review and Play closed-testing review. It isn't released
in the stores yet, so everything so far is unreleased.

### Added

- The ferry clock: "Leave in 12 min", the boat to catch and the next
  option, computed on the device from the published timetable, offline.
- San Francisco Bay Ferry and Golden Gate Ferry timetables, bundled as a
  snapshot so the apps work before reaching the service.
- iPhone, iPad and Mac apps (with a menu-bar extra), home-screen and Lock
  Screen widgets, a Live Activity, and an Apple Watch app with
  complications.
- Android app with a home-screen widget and local "Catch this boat" leave
  alerts.
- Woodstock by WhenBoat, the water-shuttle variant built from the same
  engine (iPhone, iPad, Android).
- Travel time from where you are, estimated on the device from an
  OpenStreetMap-derived table.
- WhenBoat advisories: owner-written banners that never change an answer.
- Web departure board at whenboat.app and the marketing site at
  whenboat.com with a private-beta sign-up (deployed 2026-12-06).
- Cloudflare Workers API and timetable ingest, with an OpenAPI contract
  and golden fixtures shared by the Swift, Kotlin and TypeScript engines
  (deployed at api.whenboat.com 2026-12-06).
- Open-source scaffolding: Apache-2.0 [LICENSE](LICENSE), [NOTICE](NOTICE)
  with the data, font, sound and brand carve-outs,
  [TRADEMARKS.md](TRADEMARKS.md), [CONTRIBUTING.md](CONTRIBUTING.md) with DCO
  sign-off, [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) (Contributor Covenant
  3.0), [SECURITY.md](SECURITY.md), and GitHub issue and pull request
  templates.

<!-- Release links (compare URLs) are added once the public repository
exists; see docs/release/open-source.md, D1. -->
