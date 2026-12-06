# service/ — WhenBoat data service

Publishes ferry timetable data; never computes a rider's answer. Two Cloudflare
Workers plus a CLI, all sharing one runtime-neutral library.

## Map

- `contracts/openapi.yaml` — public API contract (source of truth). `fixtures/` — golden fixtures (`build.mjs` + JSON are hand-owned: don't edit), synthetic GTFS feeds (`feeds/`), GTFS-RT scenarios (`realtime/`).
- Advisories (service, CLI and web built; Apple and Android not yet): owner-written banners in `regions/{r}/advisories.json`. `src/lib/advisories.ts` validates the document (the CLI on write, the API on read) and merges it into `/alerts` with `source: whenboat`. The authoring CLI is `tools/advisory.ts` (`npm run advisory`, `make advisory`). It's local by default and goes through `wrangler r2 object` with the owner's login (`lib/wrangler-r2.ts`); production writes need `--yes`. Rules: `../docs/domain/advisories.md`. `test/unit/advisories.test.ts` runs `fixtures/advisories` `serve`. Runbook: `../docs/operations.md` "Posting an advisory".
- `src/regions/` — region + operator config (terminal slug mapping, feed URL, 511 id, stay-aboard junctions). Adding an operator = config only.
- `src/lib/gtfs/` — fetch, unzip, parse, validate, expand → `Snapshot`, plus stay-aboard through trips (importer 3: two-stop trips joining consecutive trips of one block at a configured junction; `src/lib/through.ts` names them and finds their parts again in a day file). `src/lib/publish/` — R2 layout, versioned publish, pointer CAS, GC, rollback.
- `src/lib/realtime/` — protobuf decoder, normalizer (incl. the through-trip fan-out), 511 budget/backoff, poller. `src/lib/board.ts` — board algorithm (copy of web's; pinned by `fixtures/boards`). `/departures` date status is per pair (a `service` day with no trip for the pair is `noService`; realtime never changes it); day files keep the region's status.
- `src/lib/store/` — `ObjectStore` over R2 binding, S3 API (SigV4), memory; `tools/lib/fs-store.ts` for local dirs.
- `src/api/` — `whenboat-api` (`app.ts` is runtime-neutral; `index.ts` is the Worker). `src/ingest/` — `whenboat-ingest` (scheduled).
- `tools/` — `import.ts` (CLI: import/rollback/status), `advisory.ts` (CLI: add/edit/end/remove/list owner advisories; `lib/advisory-edit.ts`), `bundle-snapshot.ts` (+ `lib/bundle.ts`: the timetable every app bundles), `measure-import.ts`, `deploy-staging.ts`.

## Commands (Node 24.22.3 via `mise install`; `npm ci` first)

- `npm test` — unit (Node) + workers (workerd) suites. `npm run typecheck`. `npm run fixtures:check`.
- `npm run lint` (ESLint strictTypeChecked + stylistic, then `prettier --check`); `npm run format` to fix. `fixtures/build.mjs` and fixture JSON are never reformatted.
- `npm run test:feed` — live-feed smoke + workerd timing (network; not in `npm test`).
- `npm run demo:seed` then `npm run dev` (API :8787); `npm run dev:ingest` (:8788, `/__scheduled?cron=…`).
- `npm run advisory -- <add|edit|end|remove|list> […]` — owner advisories; `--env local` (default, `--persist-to` to change), `staging`, `production --yes`; `--out DIR` for a directory store (tests).
- `npm run import -- <import|rollback|status> [--dir|--file] [--out DIR | --local-r2 | --s3]`; `import --s3` also needs `--env staging|production`.
- `npm run measure` — real-feed import/realtime/API cost numbers (see docs/data-pipeline.md).
- `npm run bundle` (`make bundle-timetable`) — LIVE feed → `sfbay-snapshot.deflate` + `.json` sidecar in `apple/WhenBoat/Resources/Timetable/`, `apple/WhenBoatWatch/Timetable/`, `android/app/src/main/assets/timetable/`, `web/public/data/` (network). CI: `bundle-timetable.yml` (weekly + manual) uploads an artifact; it never commits.
- `npm run deploy:staging` — prints the plan; executes only with `WHENBOAT_DEPLOY=staging … -- --execute`. Never deploy from an agent run.

## Invariants (tests enforce these)

- The API reads R2 only: no upstream fetch, no unzip, no secrets (`test/unit/api.test.ts` checks imports and spies on fetch).
- Every API response matches `contracts/openapi.yaml`; change the contract first, minimally.
- Imports are all-or-nothing; `current.json` changes only by CAS after version objects (and `version.json` last) exist.
- Versions are content-derived; identical input = zero writes. Bump `IMPORTER_VERSION` when output changes for the same input.
- An older/delayed run never replaces a newer pointer; rolled-back versions are blocked.
- Production never serves or publishes `synthetic: true` data (API 503; Worker and CLI refuse it with `--env production` or a `*prod*` bucket).
- Imports verify each table's CRC-32; a corrupt or size-understated ZIP is rejected, never truncated.
- Imports refuse frequency-based trips: any `frequencies.txt` row rejects the import (`unsupported`), since a template trip would otherwise publish as one invented departure.
- Stay-aboard junctions are config only, never inferred from block data; each needs a published table showing the run as one boat (date + evidence in the config). `fixtures/stay-aboard` `config` pins sfbay's list exactly. A through trip needs a timed boarding and alighting stop (the check every feed trip's first and last stop passes). Through trips derive their realtime from their two parts after late updates merge; upstream never names one (such an update is unknown); in an outage they're kept like any trip, until their own last call.
- Realtime: production polls only with `API_KEY_511`, every other environment only with its own `API_KEY_511_NONPROD` (511's quota is per token, the budget per bucket); ≤ 40 calls/hour incl. retries; `REALTIME_MAX_CALLS_PER_HOUR=0` disables; header timestamps > 60 s in the future are rejected; `fresh` only from upstream timestamps 60 s ahead to 600 s behind; stop updates match by stop_sequence, else stop_id forward; unknown/ambiguous trips change nothing; an outage (failed poll, last observation > 600 s old) publishes `unavailable`, drops predictions and keeps explicit cancellations/skipped stops until the first poll after their dated sailing's last scheduled call (none runs in backoff or overnight) or the next accepted feed; the token never appears in logs or R2.
- API: unexpected errors answer the contract's 503 (CORS, `Retry-After`), logging only the message.
- Advisories are banners only. They never reach `/realtime`, `/departures` or `alertIds`. `/alerts` works without realtime or a snapshot. An unusable advisories document answers 503 (never an empty 200), an invalid item is dropped with only its id logged, and advisories that have ended are dropped at serve time. Agents never run `npm run advisory` with `--env staging` or `--env production`.
- Production host: the `env.production` route in `wrangler.api.jsonc` (`api.whenboat.com`), the contract's Production server and every release client's API base agree, and so do the site hosts (terms link, ingest User-Agent, each client's legal/support links, followed through `android/app/build.gradle.kts` to whichever Gradle property feeds them). The board (`domains.json` `board`) and the site must match `web/wrangler.jsonc` and `web/wrangler.site.jsonc` production routes, and Android's verified app-link host must be one of those two (which one is still open). `test/unit/config.test.ts` reads the client files (never imports them) and fails on drift. `test/unit/notices.test.ts` checks `THIRD_PARTY_NOTICES.md` names every app folder and website that ships the snapshot, and every bundled font with the copyright record the font file carries. Staging stays on workers.dev until the owner picks a host.
- Workers Logs: off in production by default for both Workers (owner may enable; see docs/operations.md "Logs").
- Telemetry: strict schema, ≤ 4 KiB, `Sec-GPC: 1` dropped, never log body or IP.
- Never commit the real feed ZIP or data derived from it, except the bundled timetable snapshot (owner decision: apps ship a real precached timetable; attribution required; license UNVERIFIED). Never commit `.dev.vars` or anything under `.data/`/`.wrangler/`.
- Bundled snapshot: one raw-DEFLATE (no zlib/gzip header) JSON `{apiVersion, region, generatedAt, manifest, terminals, days}`; `synthetic: false` only (the CLI refuses synthetic feeds); `manifest`/`terminals` come from the API handlers over an in-memory publish, `days` holds every DayFile from yesterday to coverage end. Format change = bump `BUNDLE_API_VERSION` and update every reader.

## Tests

- `test/unit/` (Node): advisories (`serve` fixtures, validation, CLI against a directory store, wrangler args), import (+ ZIP CRC, `fixtures/stay-aboard` `config`/`import`, plus hand-written stay-aboard variants: the layover from A's arrival to B's departure, 0 to 15 min; sorting by the boarding departure; untimed stops), publish/CAS/rollback/GC, realtime + budget + stop matching (+ `fixtures/stay-aboard` `realtime`, and through-trip `observedAt` when both parts are cancelled or only B gives a stop), ingest token per environment, API contract (ajv on openapi.yaml; through trips at every endpoint), stores + CLI, board fixture (every case, incl. every sailing cancelled, one-way days and an uncovered day file in hand; plus hand-written variants it doesn't pin: skips, `unavailable`, pickup/drop-off-only, coverage ending), deployment config (Workers Logs defaults, ingest workflow secrets, production API/site hosts across the Worker, contract and clients), bundled snapshot (`bundle.test.ts`: demo round trip + the committed files in all four apps).
- `test/workers/` (workerd): R2 `onlyIf` semantics, Cache API, Worker fetch/scheduled handlers.
- `test/feed/` (Node) and `test/feed-workerd/`: live feed only, via `npm run test:feed`. The Node one also checks the real feed's through trips (each found again by the realtime side, none repeating a row A or B serves) and records their count per pair in the provenance.
- `test/shared/`: deterministic ZIP builder, the test-only GTFS-RT encoder, and `through-rows.ts` (the through-trip checks the live-feed test runs; unit-tested on fixtures).

Docs: `../docs/api.md`, `../docs/data-pipeline.md`, `../docs/operations.md`.
