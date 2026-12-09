# WhenBoat

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

A small, beautiful ferry clock. One answer: **how much longer can I stay
here and still catch my usual boat?**

> Leave in 12 min
> Leave work by 5:00 · 5:20 ferry
> Next option: leave 5:45

WhenBoat runs on iPhone, iPad, Mac (window and menu bar), Apple Watch,
Android, and the web, with home-screen and Lock Screen widgets. It's
offline-first: the apps download the published timetable once and compute
every answer on the device. It starts with San Francisco Bay Ferry and the
Alameda commute.

<p align="center"><img src="docs/design/icon-1024.png" width="128" alt="WhenBoat icon"></p>

## Repository

| Dir | Product |
|---|---|
| [`apple/`](apple/) | Xcode project: iOS/iPadOS/macOS app, Mac menu-bar extra, WidgetKit widgets, watch app and complications; `WhenBoatKit` Swift package |
| [`android/`](android/) | Kotlin + Jetpack Compose app, home widget, local leave alerts |
| [`service/`](service/) | Cloudflare Workers API and importer, R2 snapshots, OpenAPI contract, **golden fixtures** |
| [`web/`](web/) | Astro static site: departure board, legal and support pages, brand sources |
| [`docs/`](docs/README.md) | Architecture, rules, design, platform guides, privacy, operations, release |

Agents and humans: start with [AGENTS.md](AGENTS.md).

## Quick start

Each product pins its own toolchain with [mise](https://mise.jdx.dev). Run
`mise install` inside the folder you're working on; there's no need to
install every SDK.

```bash
make demo             # fixtures/demo setup: seed the local API with a synthetic timetable
make test-contracts   # contract tests: fixtures in sync + service + web against the shared fixtures
make dev              # web + service dev loop: API http://localhost:8787, board http://localhost:4321
```

Native:

```bash
make test-apple       # Swift engine vs. fixtures (Xcode 27.2)
make run-ios          # build + launch the iPhone app in demo mode at the screenshot instant
open apple/WhenBoat.xcodeproj       # IDE entry point (schemes: WhenBoat, WhenBoatWatch)

make test-android     # Kotlin engine vs. fixtures + app unit tests (JDK 21, Android SDK 36)
cd android && ./gradlew :app:installDebug   # or open android/ in Android Studio
```

CI runs on GitHub Actions: Linux for service, web and Android, macOS for
Apple. See [`.github/workflows/`](.github/workflows/).

## Status

See [docs/testing.md](docs/testing.md) for exactly what was built and run on
which machine, simulator or device, and what still needs a runner or a
human. Owner-only release inputs are in
[docs/release/checklist.md](docs/release/checklist.md).

Deployed (2026-12-06, on the owner's go-ahead): the marketing site at
[whenboat.com](https://whenboat.com) (and www) and the web departure board at
[whenboat.app](https://whenboat.app). Both run from the bundled timetable.
The API (`api.whenboat.com`) and the timetable
ingest have been live since 2026-12-06. Version 1.0.0 (build 4) is in
TestFlight and Google Play closed testing, and in App Store review and Play
closed-testing review; it isn't released in the stores yet. What's shipped
where: [docs/state.md](docs/state.md).

## License

WhenBoat's source code is licensed under the
[Apache License, Version 2.0](LICENSE). It is provided "as is", without
warranties or conditions of any kind; see sections 7 and 8 of the license.
A departure time from WhenBoat is an estimate from a published timetable:
always check the operator's own notices before you rely on it.

Some files aren't covered by Apache-2.0: the timetable data (the
operators' published timetables), the OpenStreetMap travel-time table
(ODbL 1.0), the Arimo font (OFL 1.1), the horn sound, and the WhenBoat
names, mark and icons. [NOTICE](NOTICE) lists them,
[TRADEMARKS.md](TRADEMARKS.md) says what forks must change, and
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) has the sources and
attributions. WhenBoat is independent and isn't affiliated with any ferry
operator.

## Contributing

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) (commits
need a DCO sign-off) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report
security problems privately ([SECURITY.md](SECURITY.md)). Changes are
recorded in [CHANGELOG.md](CHANGELOG.md).
