# Contributing to WhenBoat

Thanks for helping. WhenBoat is a small, opinionated ferry clock: one
answer, "Leave here in 12 min", computed on the device from a published
timetable. Before proposing a user-visible change, read
[docs/product.md](docs/product.md) for who it's for and the principles that
decide what goes in.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
Security problems go through [SECURITY.md](SECURITY.md), not public issues.

## Before you start

- **Bugs:** open an issue with the bug template. Say which app (iPhone,
  iPad, Mac, Watch, Android, web board), the terminal and route, and the
  exact answer you saw versus the one you expected.
- **Features and new routes or operators:** open an issue first so we can
  agree on the shape before you write code. Many good ideas are
  deliberately out of scope ([docs/product.md](docs/product.md)).
- **Small fixes** (typos, docs, an obvious bug) can go straight to a PR.

## Repository layout

| Dir | What | Toolchain |
|---|---|---|
| [`apple/`](apple/) | iPhone, iPad, Mac, widgets, watch; `WhenBoatKit` Swift package | Xcode 27.2, XcodeGen (mise) |
| [`android/`](android/) | Kotlin + Compose app, widget, reminders; `:core` engine | JDK 21 (mise), Android SDK 36 |
| [`service/`](service/) | Cloudflare Workers API and ingest, OpenAPI, **golden fixtures** | Node 24 (mise) |
| [`web/`](web/) | Astro departure board and whenboat.com | Node 24 (mise) |
| [`docs/`](docs/README.md) | Architecture, rules, design, platforms, privacy, release | — |

Each folder has an `AGENTS.md` with its conventions. They are written for
humans and coding agents alike; read the nearest one before editing.

## Setup

Toolchains are pinned per product with [mise](https://mise.jdx.dev). Run
`mise install` inside the folder you're working on; you don't need every
SDK to contribute to one product.

```bash
make help             # every target
(cd web && npm ci)    # the board's dependencies (make demo installs the service's)
make demo             # seed the local API with the synthetic demo timetable
make dev              # API on http://localhost:8787 + board on http://localhost:4321
```

No accounts, keys or Cloudflare login are needed for local development or
tests. The live-feed and deploy targets are for the maintainer.

## How changes are made

1. **Fixtures are the spec.** Behavior lives in hand-written cases in
   `service/fixtures/`, and the Swift, Kotlin and TypeScript engines must
   all pass them. To change behavior, edit `service/fixtures/build.mjs`
   first, run `make fixtures`, then make all three implementations pass.
   Never generate expectations from an implementation.
2. **Strings come from the engine.** UI code never rephrases "Leave here in
   12 min" and friends ([docs/domain/leave-time.md](docs/domain/leave-time.md)).
3. **Keep the platforms in lockstep.** A user-visible change lands on Apple,
   Android and web together, or the PR says which follow-up covers the
   rest. The [`whenboat-feature`](.agents/skills/whenboat-feature/SKILL.md)
   guide walks through it.
4. **Respect the invariants** in [AGENTS.md](AGENTS.md#invariants-dont-break-these):
   injected clock, conservative rounding, offline-first, no rider data on
   servers, synthetic data labelled "Demo", generated brand assets.
5. **Visual work** follows the design system
   ([`whenboat-design`](.agents/skills/whenboat-design/SKILL.md)). Attach
   before/after screenshots to the PR.

## Testing

```bash
make verify           # lint + tests + builds for every product you changed vs origin/main
make test-contracts   # fixtures in sync + service + web against fixtures/OpenAPI
make test-service     # service unit + contract tests
make test-web         # web engine tests + Playwright e2e
make test-apple       # WhenBoatKit vs fixtures (macOS + Xcode)
make test-android     # Kotlin fixtures + app unit tests (both flavors)
```

`make verify` skips products whose toolchain isn't installed and says so;
CI on GitHub Actions runs everything, one path-filtered workflow per
product. Formatters: `make format-apple`, `cd web && npm run format`,
`cd service && npm run format`, `cd android && ./gradlew spotlessApply`.

Acceptance recipes for simulators, emulators and the web board are in
[.agents/skills/whenboat-verify/references/acceptance.md](.agents/skills/whenboat-verify/references/acceptance.md).

## Pull requests

- Keep each PR to one change, and fill in the template.
- Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md) for
  anything a rider or a contributor would notice.
- Write commit messages that say what changed and why, in plain sentences.
- Stage files by path and scan the diff before committing: no personal data,
  secrets, account identifiers or absolute local paths
  ([docs/release/open-source.md](docs/release/open-source.md#keep-it-clean)).
- New third-party data, fonts, sounds or images need a line in
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [NOTICE](NOTICE).
  Never commit an operator ZIP, an OSM extract or an unaltered stock file.

## Sign your commits (DCO)

Contributions are accepted under the project's license, Apache-2.0
(inbound = outbound). To certify that you have the right to submit your
work under it, sign off every commit with the
[Developer Certificate of Origin](https://developercertificate.org):

```bash
git commit -s -m "Explain what changed"
```

This adds a `Signed-off-by: Your Name <you@example.com>` trailer. Use a
real name or a consistent public handle, and an address you're happy to
have in public history (a GitHub `noreply` address works).

## Licensing of contributions

Code, docs and fixtures you contribute are licensed under
[Apache-2.0](LICENSE). Data, fonts, the horn sound and the WhenBoat names
and icons aren't under Apache-2.0 ([NOTICE](NOTICE), [TRADEMARKS.md](TRADEMARKS.md));
don't mix new material into those paths without asking first.
Docs and comments state facts about data sources (where, how, when
checked) and never legal opinions ([AGENTS.md](AGENTS.md)).
