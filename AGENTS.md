# AGENTS.md — WhenBoat

WhenBoat is a one-purpose ferry clock: "Leave here in 12 min." Offline-first apps
compute the answer on-device from a published timetable. The service only
publishes data. Product name is exactly **WhenBoat**.

Before any user-visible change, read [docs/product.md](docs/product.md)
(who it's for, the moments it serves, the principles). Then:

- [docs/state.md](docs/state.md): what's built, shipped and deployed today.
- [docs/surfaces.md](docs/surfaces.md): every surface that shows or speaks
  an answer, its engine inputs, code and tests, and the cross-surface rules.
- [docs/flows/](docs/flows/README.md): the logic as short flows, one rider
  question per page. Each step links to its rules and its code on every
  platform, and the code links back with a `Flow:` comment.
- [docs/code-map/](docs/code-map/README.md): how to find the code. Read down
  from here: the product's `AGENTS.md`, the folder's, then the file. A
  folder's guide holds the rules that matter only there.
- [docs/guides/add-a-feature.md](docs/guides/add-a-feature.md): the recipe
  and parity checklist for changing behavior on every surface.

## Map (read the nearest AGENTS.md before editing)

| Dir | What | Toolchain | Start here |
|---|---|---|---|
| `apple/` | iPhone, iPad, Mac (+ menu bar), widgets, Live Activity, Siri, watch; `WhenBoatKit` Swift package (engine + `WhenBoatUI`) | Xcode 27.2, XcodeGen (mise) | [apple/AGENTS.md](apple/AGENTS.md) |
| `android/` | Kotlin + Compose app, widget, tile, shortcuts, live countdown, reminders; `:core` engine | JDK 21 (mise), Android SDK 37 | [android/AGENTS.md](android/AGENTS.md) |
| `apple/Woodstock*`, `android/app/src/woodstock` | **Woodstock by WhenBoat**: the water-shuttle variant (iPhone, iPad, Android phone, widgets), built from the same engine, fixtures and shared code, never a copy | as `apple/`, `android/` | [docs/design/woodstock.md](docs/design/woodstock.md) |
| `service/` | Cloudflare Workers API + ingest, OpenAPI, **golden fixtures**, owner CLIs (import, advisory, bundle, travel table) | Node 24 (mise), wrangler | [service/AGENTS.md](service/AGENTS.md) |
| `web/` | Astro: the departure board (whenboat.app, TypeScript reference engine), whenboat.com (`web/site`: hero clock, beta sign-up Worker + D1), the agent package (`web/agent`: the `whenboat` CLI, skill and MCP server Worker), the operator's dashboard (`web/admin`, a client of the admin API), legal pages, brand assets | Node 24 (mise) | [web/AGENTS.md](web/AGENTS.md) |
| `docs/` | Progressive-disclosure docs | — | [docs/README.md](docs/README.md) |

## Invariants (don't break these)

1. **Fixtures are the spec.** `service/fixtures/` holds hand-written cases
   that every client passes: Swift, Kotlin and TypeScript. To change
   behavior, edit `service/fixtures/build.mjs` first, run `make fixtures`,
   and then make all three pass. Never generate expectations from an
   implementation. A step's logic, its page in
   [docs/flows/](docs/flows/README.md) and its `Flow:` markers change
   together; `make flows` updates the links.
2. **Strings come from the engine.** UI code never rephrases
   "Leave here in 12 min" and friends. Rules:
   [docs/domain/leave-time.md](docs/domain/leave-time.md). The one exception
   is owner-written advisory text, which is shown verbatim and always
   labelled "WhenBoat advisory", never as the operator's words.
   Advisories are banners only and never change an answer, row or reminder;
   only the operator's own alert can mark boats
   ([docs/domain/suspensions.md](docs/domain/suspensions.md)):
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
   ([docs/marketing/beta-signup.md](docs/marketing/beta-signup.md)). The
   exceptions are off until the rider turns them on. More exact times: where
   they are, rounded to about 50 m, asked about and never kept by the service
   ([docs/domain/travel-time.md](docs/domain/travel-time.md#more-exact-times)). Route alerts: an Apple
   device's push token and route ids on WhenBoat's server, or an Android
   phone's topics at Google
   ([docs/domain/route-alerts.md](docs/domain/route-alerts.md)). Helping
   improve WhenBoat, never offered to a rider the store says is under 18:
   crash reports to Google, and feature counts and a rough distance with no
   ID ([docs/flows/sharing.md](docs/flows/sharing.md)). See
   [docs/privacy/](docs/privacy/).
6. **Synthetic data is labelled.** `schedule.synthetic: true` always shows
   a visible "Demo" marker. Production never serves synthetic data.
7. **Brand assets are generated.** Edit `web/brand/*` and run `make assets`.
   Don't hand-edit icons in platform folders.
8. **No secrets in git.** Owner-only inputs are listed in
   [docs/release/checklist.md](docs/release/checklist.md).

**Open-source hygiene.** Never commit personal data, account or financial
identifiers, secrets, or absolute local paths. Owner-private notes go in
`.private/`, which is gitignored here and is the owner's separate private
repo (hand-off notes, project memory, account notes; never secrets). Its
own AGENTS.md covers setting it up and keeping the two in step. Scan the
staged diff before every commit:
[docs/release/open-source.md](docs/release/open-source.md#keep-it-clean).

**No legal analysis in public files.** The repository is public. In any
tracked file (docs, code comments, data notes, fixtures, store copy) and in
commit messages and PR text, never write legal opinions or speculation:
nothing on whether data or content is licensed, copyrightable, permitted or
risky; no "no-go", "gate" or "needs written permission" calls; no App Review
or Play policy predictions about data rights; no drafted permission requests
or letters; no summaries or readings of another party's terms. Write plain
facts instead: where data comes from (the feed or page URL), how it is
fetched, when it was checked, and the attribution line the apps show. Real license texts and notices for
third-party software, fonts and OpenStreetMap-derived data stay (`LICENSE`,
`NOTICE`, `THIRD_PARTY_NOTICES.md`, the licenses pages), and the published
terms and privacy pages are the owner's: only the owner changes them.
Anything else about terms, rights or risk goes in `.private/` or to the
owner directly.

**Code says what it does, not who decided it.** Comments, config and
fixtures never mention the owner, agents, sign-offs or who still has to act.
Decisions and open questions go in `docs/`.

**History.** The repository is public, and `main` is linear: no merge
commits (GitHub refuses them; pull requests merge by rebase only, and
branches delete themselves on merge). Bring a branch up to date with
`git rebase origin/main`, never `git merge`. Commits carry no AI
attribution: no Co-Authored-By or session trailers, no "Generated with"
lines, no AI author identity. A branch whose commits do (for example from
another agent harness) lands as new clean commits, not as is. The
`no-ai-check` workflow fails a pull request whose commits, title or
description carry any; `.github/scripts/no-ai-check.sh` runs it locally.

## Skills (agent-neutral, `.agents/skills/`)

Read the matching `SKILL.md` before starting. Each one follows the open
SKILL.md format (frontmatter + instructions + `references/`), and nothing in
it is tied to a particular agent.

| Skill | Use it when |
|---|---|
| [`whenboat-feature`](.agents/skills/whenboat-feature/SKILL.md) | Any user-visible change: rules, strings, screens, settings, reminders, widgets, the API contract. It keeps Apple, Android and web in lockstep, starting from the spec and fixtures. |
| [`whenboat-verify`](.agents/skills/whenboat-verify/SKILL.md) | After any change, before committing or pushing, and when CI fails. It runs lint, tests and builds for whatever you touched, plus the simulator, emulator and web acceptance recipes. |
| [`whenboat-design`](.agents/skills/whenboat-design/SKILL.md) | Any visual or interaction work. It applies the design system (tokens, components, motifs, motion, accessibility) on each platform. |
| [`whenboat-writing`](.agents/skills/whenboat-writing/SKILL.md) | Any text written into the repo: README, docs, AGENTS.md, code comments, commit messages, PR text, the changelog and store copy. It keeps text short, timeless and factual, and its scanner catches process residue, dated status and legal speculation. |
| [`whenboat-release`](.agents/skills/whenboat-release/SKILL.md) | Shipping a build to TestFlight, the App Store or Google Play, with the owner's OK: build numbers, archive and upload, App Store Connect API steps, signed Android bundles. Runbook for a whole version, every channel in order: [docs/release/runbook.md](docs/release/runbook.md). |
| [`whenboat-bay-map`](.agents/skills/whenboat-bay-map/SKILL.md) | Start here to make the 3D Bay look more like the real place: the goal, how much detail each kind of building gets, which skill does what, and known mistakes. |
| [`whenboat-bay-homes`](.agents/skills/whenboat-bay-homes/SKILL.md) | Ordinary homes along a 360 drive, for about 1,100 tokens each and with any vision model: code flattens the photos, a model fills in a short form, code draws the fronts. |
| [`whenboat-bay-street`](.agents/skills/whenboat-bay-street/SKILL.md) | Street corners, and homes where there is no 360 footage, from public street photos: styles, doors and garages for the shader, signals and stop signs for the generator. |
| [`whenboat-bay-footage`](.agents/skills/whenboat-bay-footage/SKILL.md) | Someone filmed a drive with a 360 camera: cut photos of single buildings from it, with people and vehicles blurred, and open jobs for them. |
| [`whenboat-bay-building`](.agents/skills/whenboat-bay-building/SKILL.md) | Drawing or improving one building of the 3D Bay from photos, as a job from the queue. No simulator, no map build. |
| [`whenboat-bay-tester`](.agents/skills/whenboat-bay-tester/SKILL.md) | Testing a group of submitted buildings together, sending back the bad ones, and putting the rest on the map once. |

**How we work:** one worktree per branch, then build, review, fix and
verify, then one integration branch:
[docs/guides/agent-workflows.md](docs/guides/agent-workflows.md).

## Commands

```bash
make help            # everything
make fixtures        # regenerate fixture JSON from service/fixtures/build.mjs
make flows           # update and check the links between docs/flows and the code
make code-map        # rewrite each folder guide's file list and each docs page's code list, then check them
make demo            # seed local API with synthetic demo data
make test-contracts  # fixtures in sync + service + web against fixtures/OpenAPI
make dev             # API :8787 + web board :4321
make test-apple      # Swift fixtures (Xcode)
make test-android    # Kotlin fixtures + unit tests
make verify          # lint + tests + builds for everything changed vs origin/main
                     # agents: CI=1 mise exec -- make verify VERIFY_ARGS=<product>, one at a time (whenboat-verify)
make apple-project   # regenerate the Xcode project after any new Swift file or resource
make assets          # brand assets from web/brand into every platform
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
  `docs/`. Keep both accurate to what's built, and list what is unverified
  in `docs/testing.md` or `docs/state.md`.
- Every source file opens with a sentence that says what it does and names the
  docs page it follows. Run `make code-map` after you add, move or rename one;
  CI fails on a file, folder or page that isn't linked.
- Writing: follow [`whenboat-writing`](.agents/skills/whenboat-writing/SKILL.md)
  for every README, doc, comment, commit message and changelog entry, and
  run its `slop-scan.py` on what you touched.
