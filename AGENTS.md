# AGENTS.md — WhenBoat

WhenBoat is a one-purpose ferry clock: "Leave in 12 min." Offline-first apps
compute the answer on-device from a published timetable. The service only
publishes data. Product name is exactly **WhenBoat**.

Before any user-visible change, read [docs/product.md](docs/product.md)
(who it's for, the moments it serves, the principles).

## Map (read the nearest AGENTS.md before editing)

| Dir | What | Toolchain | Start here |
|---|---|---|---|
| `apple/` | iPhone, iPad, Mac (+ menu bar), widgets, watch; `WhenBoatKit` Swift package | Xcode 27.2, XcodeGen (mise) | [apple/AGENTS.md](apple/AGENTS.md) |
| `android/` | Kotlin + Compose app, widget, reminders; `:core` engine | JDK 21 (mise), Android SDK 36 | [android/AGENTS.md](android/AGENTS.md) |
| `apple/Woodstock*`, `android/app/src/woodstock` | **Woodstock by WhenBoat**: the water-shuttle variant (iPhone, iPad, Android phone, widgets), built from the same engine, fixtures and shared code, never a copy | as `apple/`, `android/` | [docs/design/woodstock.md](docs/design/woodstock.md) |
| `service/` | Cloudflare Workers API + ingest, OpenAPI, **golden fixtures** | Node 24 (mise), wrangler | [service/AGENTS.md](service/AGENTS.md) |
| `web/` | Astro static site: departure board, legal pages, brand assets | Node 24 (mise) | [web/AGENTS.md](web/AGENTS.md) |
| `docs/` | Progressive-disclosure docs | — | [docs/README.md](docs/README.md) |

## Invariants (don't break these)

1. **Fixtures are the spec.** `service/fixtures/` holds hand-written cases
   that every client passes: Swift, Kotlin and TypeScript. To change
   behavior, edit `service/fixtures/build.mjs` first, run `make fixtures`,
   and then make all three pass. Never generate expectations from an
   implementation.
2. **Strings come from the engine.** UI code never rephrases
   "Leave in 12 min" and friends. Rules:
   [docs/domain/leave-time.md](docs/domain/leave-time.md). The one exception
   is owner-written advisory text, which is shown verbatim and always
   labelled "WhenBoat advisory", never as the operator's words.
   Advisories are banners only and never change an answer, row or reminder:
   [docs/domain/advisories.md](docs/domain/advisories.md) (built in the
   service, the owner CLI, the web board and both apps).
3. **Injected clock everywhere.** Nothing calls the system clock directly
   except the clock provider. Work in instants, and render in the terminal's
   time zone.
4. **Conservative.** Round down toward "Leave now". Delays never add time.
   A cancellation removes a sailing. Missing data is not a cancellation, and
   expired data is never "no service".
5. **Offline-first, no server state about riders.** No accounts, IDs,
   addresses or server-side profiles. v1 sends no telemetry (each platform's
   build flag is off). If it comes back, it is one anonymous route count per
   day and opt-in only: off until the rider turns it on. The apps stay
   account-free; whenboat.com's private-beta email list (D1) is separate
   and never joined with app data
   ([docs/marketing/beta-signup.md](docs/marketing/beta-signup.md)). See
   [docs/privacy/](docs/privacy/).
6. **Synthetic data is labelled.** `schedule.synthetic: true` always shows
   a visible "Demo" marker. Production never serves synthetic data.
7. **Brand assets are generated.** Edit `web/brand/*` and run `make assets`.
   Don't hand-edit icons in platform folders.
8. **No secrets in git.** Owner-only inputs are listed in
   [docs/release/checklist.md](docs/release/checklist.md).

**Open-source hygiene.** Never commit personal data, account or financial
identifiers, secrets, or absolute local paths. Owner-private notes go in
`.private/` (gitignored). Scan the staged diff before every commit:
[docs/release/open-source.md](docs/release/open-source.md#keep-it-clean).

## Skills (agent-neutral, `.agents/skills/`)

Read the matching `SKILL.md` before starting. Each one follows the open
SKILL.md format (frontmatter + instructions + `references/`), and nothing in
it is tied to a particular agent.

| Skill | Use it when |
|---|---|
| [`whenboat-feature`](.agents/skills/whenboat-feature/SKILL.md) | Any user-visible change: rules, strings, screens, settings, reminders, widgets, the API contract. It keeps Apple, Android and web in lockstep, starting from the spec and fixtures. |
| [`whenboat-verify`](.agents/skills/whenboat-verify/SKILL.md) | After any change, before committing or pushing, and when CI fails. It runs lint, tests and builds for whatever you touched, plus the simulator, emulator and web acceptance recipes. |
| [`whenboat-design`](.agents/skills/whenboat-design/SKILL.md) | Any visual or interaction work. It applies the design system (tokens, components, motifs, motion, accessibility) on each platform. |

## Commands

```bash
make help            # everything
make demo            # seed local API with synthetic demo data
make test-contracts  # fixtures in sync + service + web against fixtures/OpenAPI
make dev             # API :8787 + web board :4321
make test-apple      # Swift fixtures (Xcode)
make test-android    # Kotlin fixtures + unit tests
make verify          # lint + tests + builds for everything changed vs origin/main
```

## Conventions

- Each product owns its lockfile; there are no cross-product imports. Small
  duplicated logic is fine because the fixtures keep the copies honest.
- Record anything a rider or contributor would notice under **Unreleased**
  in [CHANGELOG.md](CHANGELOG.md) (Keep a Changelog). Contributor-facing
  rules (DCO sign-off, PR checklist) are in [CONTRIBUTING.md](CONTRIBUTING.md).
- CI lives in `.github/workflows/`, one workflow per product, path-filtered.
  GitHub Actions is the canonical build.
- Docs: put a short summary in the nearest AGENTS.md and the detail in
  `docs/`. Keep both accurate to what's built, and mark anything unverified.
