# Operating the WhenBoat service

Everything an operator does, on one page. Background: [data-pipeline.md](data-pipeline.md), [api.md](api.md).
All commands run from `service/`. Names marked **TODO-owner** in `wrangler.*.jsonc` (worker names, buckets, hostnames) must be set before the first deploy.

## Local preview

```sh
cd service && mise install && npm ci
npm run demo:seed      # synthetic demo feed → local R2 (.wrangler/state, gitignored)
npm run dev            # API on http://localhost:8787
npm run dev:ingest     # ingest Worker on :8788; trigger crons by URL:
curl "http://localhost:8788/__scheduled?cron=*/3+*+*+*+*"   # realtime (no-op without API_KEY_511 in .dev.vars)
curl "http://localhost:8788/__scheduled?cron=17+10+*+*+*"   # static import of the REAL feed into local R2
```

The local static cron replaces the demo pointer with real (non-synthetic) data. Reset with `rm -rf .wrangler/state && npm run demo:seed`. For local realtime, `cp .dev.vars.example .dev.vars` and add a 511 token (never commit `.dev.vars`).

## One-time setup (owner)

1. Cloudflare: R2 buckets `whenboat-data-staging` / `whenboat-data-production`; Analytics Engine datasets are created on first write. Decide the plan (see "Free plan" below).
2. DNS / custom domains for the API (placeholder `api.whenboat.example`, `api-staging.whenboat.example`).
3. R2 API token for GitHub Actions: *Object Read & Write*, **scoped to the one bucket**. Add repository secrets `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. Without them `ingest.yml` skips with a notice.
4. Optional, after MTC authorization (release blocker): `npx wrangler secret put API_KEY_511 -c wrangler.ingest.jsonc --env staging` (and `--env production`). The API Worker has no secrets.
5. Before trusting GitHub Actions publishing, run one manual import against staging and confirm conditional writes work on real R2 (`npm run import -- import --s3` twice: second run must say `notModified`/`unchanged`; tested only against a fake S3 so far).

## Deploy to staging

```sh
npm run deploy:staging                                        # prints the plan only
WHENBOAT_DEPLOY=staging npm run deploy:staging -- --execute   # typecheck, test, deploy both Workers
```

Seed staging data: run the **ingest** workflow (Actions → ingest → Run workflow) with staging credentials, or locally with the S3 env vars set: `npm run import -- import --s3`. Staging may serve synthetic data (`--synthetic --allow-synthetic`); production never does (API answers 503, publishing refuses).

## Roll back

**Bad snapshot** (wrong timetable published):

```sh
export R2_ACCOUNT_ID=… R2_BUCKET=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=…
npm run import -- status --s3                    # current, history, provenance, ingest failures
npm run import -- rollback --s3                  # previous version (or --to <version>)
```

The bad version is added to `blocked`, so tomorrow's import of the same bytes is skipped; a new upstream feed publishes normally. Clients and edge caches converge within 5 minutes (manifest `max-age=300`). After fixing the cause, `npm run import -- import --s3 --force` republishes regardless of blocks/order.

**Bad Worker deployment:**

```sh
npx wrangler deployments list -c wrangler.api.jsonc --env production
npx wrangler rollback [<version-id>] -c wrangler.api.jsonc --env production   # same for wrangler.ingest.jsonc
```

## Rotate credentials

- **511 token:** get a new token at 511.org → `npx wrangler secret put API_KEY_511 -c wrangler.ingest.jsonc --env <env>` (applies on the next cron tick) → stop using the old one. The budget file `state/realtime-511.json` is per provider, not per token; delete it if the new token has a fresh quota and you want the window reset.
- **R2 S3 credentials:** create a new bucket-scoped token → update the four GitHub secrets → run the ingest workflow manually and check it succeeds → delete the old token in the dashboard.
- Disabling realtime: `npx wrangler secret delete API_KEY_511 …`, then delete `regions/sfbay/realtime.json` so the manifest stops reporting `supported: true`.

## Diagnose stale coverage

1. `curl https://api.whenboat.example/health` → `coverageEnd` and `degraded`/`unavailable`.
2. `npm run import -- status --s3` → `ingest.consecutiveFailures`, `ingest.lastError`, `sources[].feedEnd`, `fetchedAt`.
3. GitHub → Actions → ingest: the failing run's log lists every validation issue (file, row, code).
4. `npm run test:feed` locally: is the **operator's** feed itself ending soon (`feed.feedEnd` in `.data/feed-smoke/provenance.json`)? If so, nothing to fix here; contact the operator.
5. `skipped (older)` in the log means upstream published an older `feed_version` than current; verify, then `import --force`.
6. GitHub disables scheduled workflows in public repositories after 60 days without activity — re-enable in the Actions tab.

## Alerts to configure

| Alert | How | Action |
|---|---|---|
| No valid future timetable | External uptime check on `/health`: page on HTTP 503; warn on `degraded` for > 24 h or `coverageEnd` < 14 days away. | Diagnose stale coverage. |
| Repeated import failures | GitHub Actions failure e-mails for `ingest.yml` (it exits 1 on rejection); `/health` is `degraded` while `consecutiveFailures > 0`. | Read the run log; fix config (e.g. unmapped stop) or wait for the operator. |
| Sustained live-data degradation (once realtime is on) | Uptime check on `/v1/regions/sfbay/realtime`: `status` not `fresh` for > 15 min between 06:00 and 22:00 local. | Check ingest Worker logs for `realtime: failed`/`backoff`; 429 means quota. |
| Unexpected cost/usage | Cloudflare dashboard billing/usage notifications (exact notification names UNVERIFIED); weekly glance at Workers requests, R2 operations, Analytics Engine writes against the table below. | Look for a client polling bug or abuse; tighten cache TTLs. |

## Free plan assumptions and monthly usage

Assumptions: each rider's app fetches the manifest ~4×/day with `If-None-Match` (still one Worker request each), downloads each day file once per version (~2 requests/day including roll-forward and ~4 new feed versions/month), sends ≤ 1 telemetry event/day, and builds boards on the device (no `/departures`). Riders hit ≤ 3 Bay Area data centers, so edge caches cap storage reads. Health checked every 5 min by one monitor. Realtime polling by the ingest Worker only counts once a 511 token is configured. Estimates, not measurements.

| Daily riders | 100 | 1,000 | 10,000 |
|---|---|---|---|
| API Worker requests | ~700/day (21k/mo) | ~7k/day (210k/mo) | ~70k/day (2.1M/mo) |
| Ingest cron invocations¹ | 481/day (14.4k/mo) | same | same |
| — of Free 100k requests/day | ~1% | ~7.5% | ~70% |
| R2 Class B (reads), cache misses | ~65k/mo | ~110k/mo (manifest misses capped by 5-min TTL × colos) | ~110k/mo |
| R2 Class B, realtime ingest (token only) | +82k/mo | same | same |
| R2 Class A (writes): static import | ~0.5k/mo (122 per new version; zero on unchanged days) | same | same |
| R2 Class A: realtime ingest (token only) | +35k/mo | same | same |
| Analytics Engine data points | ~3k/mo | ~30k/mo | ~300k/mo (~10k/day) |
| R2 storage | ~45 MB (5 versions × ~8.5 MB) | same | same |
| GitHub Actions minutes | ~45/mo ingest + ~12/mo feed smoke | same | same |

¹ Every 3 minutes all day (the handler exits immediately outside service hours or without a token) plus the daily static cron. Cloudflare's docs don't say whether cron invocations count toward the Free plan's 100k requests/day; counted here to be safe.

Free allowances (checked 2026-12-05): Workers 100k requests/day, 10 ms CPU/invocation; R2 10 GB-month, 1M Class A, 10M Class B per month, free egress, deletes free; Analytics Engine 100k data points/day. Everything above fits the Free plan. Watch-outs:

- At 10,000 riders, if apps also poll `/realtime` (e.g. 10×/day each) requests reach ~170k/day — over the Free limit. Move to Workers Paid before enabling realtime at that scale.
- API cache-miss CPU measured at ≤ 1.6 ms (`/departures?days=8`), within 10 ms; the static import (20–90 ms CPU, ~125 R2 calls) is not, which is why it runs in GitHub Actions on Free.

## Release blockers (owner input needed)

1. **511 redistribution**: written MTC authorization before serving 511-derived realtime publicly; a 511 token; confirm SF Bay Ferry's 511 operator id (`SB`, UNVERIFIED) and that `https://api.511.org/transit` works (UNVERIFIED; docs show http).
2. **GTFS license**: confirm ODC-By (UNVERIFIED) and attribution text; the manifest publishes `license: null` until `verified: true` in `src/regions/sfbay.ts`.
3. **Names and domains**: worker/bucket names and hostnames (TODO-owner), `https://whenboat.example/terms` referenced by the contract.
4. **Plan choice** (Free + GitHub Actions import, or Paid + in-Worker import) and the R2/GitHub secrets above.
5. **Verify R2 S3 conditional PUT** on a real bucket (step 5 of setup).
