# WhenBoat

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
The API (`api.whenboat.com`) and the ingest cron aren't deployed yet, and
nothing is submitted to the stores.

## License

Source license: **not yet chosen** (placeholder [LICENSE](LICENSE)).
Third-party data and components: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
WhenBoat is independent and isn't affiliated with any ferry operator.
