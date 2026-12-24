# WhenBoat

<p align="center"><img src="docs/design/icon-1024.png" width="128" alt="WhenBoat icon"></p>

WhenBoat is a ferry clock. It answers one question: how much longer can I
stay here and still catch my boat?

> Leave here in 12 min
> Leave work by 5:00 · 5:20 ferry
> Next option: leave 5:45

It runs on iPhone, iPad, Mac (window and menu bar), Apple Watch, Android and
the web, with home-screen and Lock Screen widgets. It covers the San
Francisco Bay ferries. Woodstock by WhenBoat is its version for the
Oakland–Alameda Water Shuttle. Get it at [whenboat.com](https://whenboat.com).

## How it works

The service publishes each operator's timetable. The apps bundle a copy,
refresh it when they can, and compute every answer on the device, so they
work offline and send nothing about the rider. One spec and a set of
hand-written fixtures keep the Swift, Kotlin and TypeScript engines in
agreement.

## Repository

| Dir | What |
|---|---|
| [`apple/`](apple/) | iPhone, iPad, Mac, Apple Watch, widgets and the Live Activity; the `WhenBoatKit` Swift package |
| [`android/`](android/) | The Kotlin and Jetpack Compose app, widget, tile and leave alerts |
| [`service/`](service/) | The Cloudflare Workers API and timetable import, the OpenAPI contract, and the golden fixtures |
| [`web/`](web/) | The web board (whenboat.app), the marketing site (whenboat.com) and the brand sources |
| [`docs/`](docs/README.md) | Product, rules, design, platform guides, privacy, operations and release |

Start with [AGENTS.md](AGENTS.md), then [docs/README.md](docs/README.md).

## Quick start

Each product pins its toolchain with [mise](https://mise.jdx.dev). Run
`mise install` in the folder you work on.

```bash
make demo             # seed the local API with a synthetic timetable
make test-contracts   # fixtures in sync; service and web against the fixtures
make dev              # API on :8787, web board on :4321

make test-apple       # Swift engine against the fixtures (Xcode)
make run-ios          # the iPhone app in demo mode in the simulator
make test-android     # Kotlin engine against the fixtures, and app unit tests
```

`make help` lists every target. CI runs on GitHub Actions
([`.github/workflows/`](.github/workflows/)).

## Support my work

<img src="web/src/assets/author.jpg" width="96" align="right" alt="Zac Bowling, drinking coffee">

Built with love in Alameda, CA by [Zac Bowling](https://zacbowling.com).
Support my work by [buying me a coffee](https://buymeacoffee.com/zbowling).
[GitHub Sponsors](https://github.com/sponsors/zbowling) and
[thanks.dev](https://thanks.dev/u/gh/zbowling) work too.

Find me on [GitHub](https://github.com/zbowling),
[LinkedIn](https://www.linkedin.com/in/zbowling/),
[Bluesky](https://bsky.app/profile/zacbowling.com),
[Mastodon](https://sfba.social/@zbowling),
[Threads](https://www.threads.net/@zbowling),
[X](https://twitter.com/zbowling),
[Instagram](https://www.instagram.com/zbowling),
[Facebook](https://www.facebook.com/zbowling),
[TikTok](https://tiktok.com/@YesInMyBackyard) and
[YouTube](https://www.youtube.com/@YesInMyBackyard).

## License

The source code is under the [Apache License 2.0](LICENSE). Some files
aren't, including the timetable data, the travel-time table, fonts, sounds
and the WhenBoat names and icons: see [NOTICE](NOTICE),
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and
[TRADEMARKS.md](TRADEMARKS.md). WhenBoat is independent and isn't
affiliated with any ferry operator.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) (commits need a DCO sign-off) and
the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems
privately ([SECURITY.md](SECURITY.md)). Releases are in
[CHANGELOG.md](CHANGELOG.md).
