# Operating the WhenBoat service

Everything an operator does, on one page. Background: [data-pipeline.md](data-pipeline.md), [api.md](api.md).
All commands run from `service/`. The Worker and bucket names are the ones in `wrangler.*.jsonc`; production runs with them, and whether they stay is open (Release blockers, item 3). The production API host is `api.whenboat.com` (site `whenboat.com`).

Production is deployed: the API Worker on `api.whenboat.com`, the ingest Worker and the production R2 bucket, seeded with the real feed, with the daily import's GitHub secrets set. What is deployed, and from which commit, is in [state.md](state.md).

## Local preview

```sh
cd service && mise install && npm ci
npm run demo:seed      # synthetic demo feed → local R2 (.wrangler/state, gitignored)
npm run dev            # API on http://localhost:8787
npm run dev:ingest     # ingest Worker on :8788; trigger crons by URL:
curl "http://localhost:8788/__scheduled?cron=*/3+*+*+*+*"   # realtime (no-op without API_KEY_511_NONPROD in .dev.vars)
curl "http://localhost:8788/__scheduled?cron=17+10+*+*+*"   # static import of the REAL feed into local R2
```

The local static cron replaces the demo pointer with real (non-synthetic) data. Reset with `rm -rf .wrangler/state && npm run demo:seed`. For local realtime, `cp .dev.vars.example .dev.vars` and set `API_KEY_511_NONPROD` to **your own** 511 token, never production's (never commit `.dev.vars`). Outside production the Worker ignores `API_KEY_511`.

## One-time setup (owner)

1. Cloudflare: R2 buckets `whenboat-data-staging` / `whenboat-data-production`; Analytics Engine datasets are created on first write. Decide the plan (see "Free plan" below).
2. Custom domain for the production API: `api.whenboat.com`, the route in `wrangler.api.jsonc` (`env.production`, `custom_domain: true`, `workers_dev: false`). The `whenboat.com` zone must be on your Cloudflare account; wrangler creates the DNS record on the first production deploy. Every release client already points there (`apple/Config/Base.xcconfig` `WB_API_BASE`, `android/gradle.properties` `whenboat.apiBase.release`, `web/src/data/domains.json` `apiBase`), and `test/unit/config.test.ts` fails if the route, the contract's `servers` or any of those drift apart: change them together. Staging has no custom domain yet and is served on its workers.dev URL (`workers_dev: true`), like the web's staging; add a route there once you pick a staging host.
3. R2 API token for GitHub Actions: *Object Read & Write*, **scoped to the one bucket**. Add repository secrets `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. Without them `ingest.yml` skips with a notice.
4. For service alerts, delays and cancellations: one 511 token **per environment**, because 511's 60 calls/hour quota is per token while each environment keeps its own call budget (arithmetic in [data-pipeline.md](data-pipeline.md#budget-arithmetic)).
   - Production: deploy the push Worker first ([Route alert pushes](#route-alert-pushes)), so its rule for long-running news is in place, then `npx wrangler secret put API_KEY_511 -c wrangler.ingest.jsonc --env production`.
   - Staging (optional): a **different** token, `npx wrangler secret put API_KEY_511_NONPROD -c wrangler.ingest.jsonc --env staging`. Without it staging never polls; it ignores `API_KEY_511`, so the production token can't end up spending staging's budget too.
   The API Worker has no secrets.
5. Before trusting GitHub Actions publishing, run one manual import against staging and confirm conditional writes work on real R2 (`npm run import -- import --s3 --env staging` twice: second run must say `notModified`/`unchanged`; tested only against a fake S3 so far).

## Deploy to staging

```sh
npm run deploy:staging                                        # prints the plan only
WHENBOAT_DEPLOY=staging npm run deploy:staging -- --execute   # typecheck, lint, test, deploy ingest, then the API
```

Seed staging data: run the **ingest** workflow (Actions → ingest → Run workflow) with staging credentials, or locally with the S3 env vars set: `npm run import -- import --s3 --env staging`. Every `import --s3` must say `--env staging` or `--env production`.

Staging may serve synthetic data: `npm run import -- import --s3 --env staging --dir fixtures/feeds/demo --synthetic --allow-synthetic`. Production never does:

- the CLI refuses synthetic data (flagged, or detected from a feed publisher containing "synthetic") with `--env production` **or** when `R2_BUCKET` contains `prod`, whatever `--env` says, and exits 1;
- the ingest workflow always runs `import --s3 --env production`;
- the ingest Worker refuses it when `ENVIRONMENT=production`;
- the API answers 503 if a synthetic pointer is ever there anyway.

## Roll back

**Bad snapshot** (wrong timetable published):

```sh
export R2_ACCOUNT_ID=… R2_BUCKET=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=…
npm run import -- status --s3                    # current, history, provenance, ingest failures
npm run import -- rollback --s3                  # previous version (or --to <version>)
```

The bad version is added to `blocked`, so tomorrow's import of the same bytes is skipped; a new upstream feed publishes normally. Clients and edge caches converge within 5 minutes (manifest `max-age=300`). After fixing the cause, `npm run import -- import --s3 --env production --force` republishes regardless of blocks/order.

**Bad Worker deployment:**

```sh
npx wrangler deployments list -c wrangler.api.jsonc --env production
npx wrangler rollback [<version-id>] -c wrangler.api.jsonc --env production   # same for wrangler.ingest.jsonc
```

Rolling the ingest Worker back doesn't change the timetable in staging or production: neither imports in a Worker (`STATIC_IMPORT_IN_WORKER` is `"false"`). Where a Worker does import, see "Run one importer version on a bucket" under [Operators and standing schedules](#operators-and-standing-schedules).

**Damaged version** (the current version has lost objects): the API answers 503 "version … is incomplete" for the manifest, terminals or departures, or 404 `not_covered` for a date inside the coverage. The only known cause is the narrow cleanup race left on R2 ([data-pipeline.md](data-pipeline.md) "Publishing", residual risk). The scheduled ingest doesn't repair it while the feed bytes are unchanged, because it stops at "not modified" before it publishes. Republishing does:

```sh
npm run import -- status --s3                                   # upstream still serves the current version's feed?
npm run import -- import --s3 --env production --force          # lists the version's folder, writes what's missing
```

`--force` downloads without validators and republishes. When the content still makes the current version, the result is `published` with `publish.previous: null`, and `publish.writes` counts the objects it restored (`unchanged` means nothing was missing). `--force` also overrides the blocked and older-data checks, so check `status` first: if upstream has moved on, this publishes its feed instead, as a complete new version.

**Correcting a retired terminal's replacement** (`retired[].replacedBy` in the live `terminals.json` names the wrong terminal, or none): riders' apps follow that entry from a terminal that's gone to the one that replaced it, so a wrong one sends riders' trips to the wrong place. The map is `replacements` in the region config (`service/src/regions/sfbay.ts`), not part of the feed, so the fix is a config change and a forced republish of the same feed:

```sh
# 1. correct `replacements` in service/src/regions/<region>.ts, deploy the ingest Worker with it
npm run import -- status --s3                                   # upstream still serves the current version's feed?
npm run import -- import --s3 --env production --force          # merges the corrected map into the current version's catalog
```

The result is `published` with `publish.previous: null` and one write (`terminals.json`); the pointer doesn't move. Only a forced run changes a replacement that is already stored: the scheduled ingest never does, with either config, so it can't undo the correction. Two forced runs with different configs are last writer wins, so deploy the corrected config before forcing. A map that no longer names a live terminal never removes a stored replacement. The API serves terminals with `max-age=3600`, so allow an hour at the edge. Unverified: whether each app fetches terminals again while the version is unchanged; one that only refetches on a new version follows the corrected entry from the next published version, which carries the retired list forward.

## Posting an advisory

An advisory is a banner you write for an outage the timetable can't show. The usual case is the water shuttle's only boat (MV Woodstock, route `77075`, terminals `alameda-bohol-circle` and `jack-london-water-shuttle`) being out. Apps show it above the answer when a rider views an affected route. The text is shown word for word and labelled "WhenBoat advisory". It never changes the answer, the rows or reminders. Rules: [domain/advisories.md](domain/advisories.md).

There are two ways to post one: this command, and the [admin API](#admin-api). `npm run advisory` (or `make advisory ARGS='…'` from the repo root) edits one JSON document per region, `regions/sfbay/advisories.json` in the API's bucket. For staging and production it goes through `wrangler r2 object get/put --remote`, using **your** Cloudflare login (`npx wrangler login` once). The default target is local.

```sh
cd service

# Try it locally first, in the state `npm run dev` reads. Local demo data has routes OA, SEA and HB, not 77075.
npm run advisory -- add --route OA --effect NO_SERVICE --header "Test: the Oakland boat is out." --end +2h
curl -s localhost:8787/v1/regions/sfbay/alerts
npm run advisory -- remove <id printed by add>

# Production. Every write needs --yes; reads don't.
npm run advisory -- add --env production --yes \
  --route 77075 --effect NO_SERVICE \
  --header "Woodstock is out of service today. SF Bay Ferry expects it back Thursday." \
  --url https://sanfranciscobayferry.com --end 2026-12-10
npm run advisory -- list --env production                                   # what's showing or coming up (--all adds ended ones)
npm run advisory -- edit <id> --env production --yes --header "Woodstock is back Friday." --end 2026-12-12
npm run advisory -- end <id> --env production --yes                         # stop showing it now (--at +2h for later)
npm run advisory -- remove <id> --env production --yes                      # delete it from the document
```

| Option | Meaning |
|---|---|
| `--route <id>` (repeatable) | GTFS `route_id`, as in day files. It must have trips in the target's current version. The CLI reads day files from yesterday on, up to 15, until it finds it. |
| `--terminal <slug>` (repeatable) | Matches a pair starting or ending there. It must be a current terminal, not a retired one. |
| `--region-wide` | Every route. It can't be combined with `--route` or `--terminal`. |
| `--effect` | `NO_SERVICE` (no-service glyph, sorts first), `REDUCED_SERVICE`, `SIGNIFICANT_DELAYS`, `DETOUR`, `MODIFIED_SERVICE`, `OTHER_EFFECT` (default), `ADDITIONAL_SERVICE`, `STOP_MOVED`, `ACCESSIBILITY_ISSUE`. `no-service` works too. |
| `--header` | Required. One line of 1–140 characters, shown verbatim (the CLI trims spaces at either end). |
| `--description`, `--url` | Optional. The description is up to 600 characters and may include newlines. The URL must start with `https://` and the host, typed exactly: `https:/…`, `https:…`, `https:///…` and `https:\\…` are refused, because a browser repairs them but iPhone and Mac find no host and the `Details` link would open nothing. `none` clears either one in `edit`. |
| `--start`, `--end` | Start defaults to `now`. With no `--end` it's open-ended and shows until you `end` it. Accepted forms: `now`, `+30m`, `+2h`, `+3d` (same local time), `2026-12-10` (local midnight), `2026-12-10T06:00` (local), or RFC 3339. |
| `--id` | Defaults to `wb-<first words>-<start date>`, e.g. `wb-woodstock-is-out-of-20261207`. |
| `--allow-unknown` | Posts a route or terminal the current version doesn't list, with a warning. |

- **Timing.** Riders see a change the next time they open the route. `/alerts` is cached for up to 30 s, and open screens refresh every 5 minutes. Apps keep the last list offline for 48 h.
- **Dismissals.** Editing the header or description shows the banner again to riders who dismissed it. Other edits (end time, URL, effect, scope) don't.
- **Validation and output.** Every write validates the whole document first and prints `{target, key, before, after}` as JSON. Writes are read-modify-write and the last write wins, so don't run two at once. Whether `wrangler r2 object put` supports conditional writes is not checked.
- **Cleanup.** Ended advisories stay stored until you `remove` them; the API stops serving them by itself. A region holds at most 20.
- **If `/alerts` answers 503**, the stored document is broken, and the log says `advisories (sfbay): …; answering 503`. `npm run advisory -- list --env production` tells you why. Inspect it with `npx wrangler r2 object get whenboat-data-production/regions/sfbay/advisories.json --remote --pipe`. Then either fix it and put it back, or `npx wrangler r2 object delete … --remote` to clear every advisory. Apps keep showing their last good list in the meantime. A hand-edited document is held to the CLI's rules on every read, and an item that breaks one is dropped (its id is logged): a header with spaces at either end, a URL that isn't `https://` plus the host, or a `\ud800`-style escape (an unpaired surrogate, which would make the whole list unreadable on Apple). After a hand edit, `npm run advisory -- list` shows any item as `invalid` with the rule it breaks.
- **Not checked.** Only the local path has been run end to end. Staging and production use the same `wrangler r2 object` commands with `--remote` instead of `--local`. "Missing object" is detected by wrangler's `The specified key does not exist` message, which has been confirmed locally only. Bucket names come from `wrangler.api.jsonc`.

## Publishing a content pack

The apps download the 3D map's models and tables, the travel times, the
shuttle connections, words, settings and rules from the API's bucket
([content-packs.md](domain/content-packs.md); how it works end to end:
[architecture-downloads.md](architecture-downloads.md)). The API has to be deployed with
the `/v1/content/` routes first. From `service/`:

```bash
npm run content -- check                               # the committed packs are whole
npm run content -- publish --env staging
npm run content -- publish --env production --dry      # lists what would be written
npm run content -- publish --env production --yes
```

It writes the files first and the index last, so a reader never sees an index
without its files. It publishes every pack, skips one that hasn't changed, and
refuses a change whose revision isn't above the published one. The server
keeps an index for 5 minutes, and so can an iPhone, iPad or Mac. An app looks for a new one after
its next timetable sync (the Bay pack: when the 3D map opens) and uses it the
next time it starts.

The 3D map's [finer models](domain/content-packs.md#finer-models) are published on their own, with no index, since the apps
have their names. Publish
them before a build that asks for them reaches riders. Until then its map draws
the far models. Files of older builds stay in the bucket.

```bash
node ../web/brand/bay/city.mjs                         # packs them; needs web's packages
npm run content -- detail --env production --dry
npm run content -- detail --env production --yes
```

To go back, restore the old contents, raise `revision` above the published one,
run `make assets` (Bay pack) or `npm run content -- build` (the others), and
publish.

To switch a feature off in the apps, use the [admin API](#admin-api) or the
[dashboard](platforms/admin.md). Publishing a pack keeps the switches set there
([how](domain/content-packs.md#switching-a-setting)). Don't switch one while a
publish is running: the publish would undo it.

## Route alert pushes

The `whenboat-push` Worker ([domain/route-alerts.md](domain/route-alerts.md)) is deployed by hand and sends nothing until `PUSH_ENABLED` is `"true"` for its environment. It needs the Workers Paid plan: one queued message makes up to 100 requests, and the free plan allows 50 per run. For staging, from `service/`:

```bash
npx wrangler d1 create whenboat-push-staging      # put the id it prints in wrangler.push.jsonc
npx wrangler queues create whenboat-push-staging
npx wrangler d1 migrations apply DB --remote -c wrangler.push.jsonc --env staging
for s in APNS_TEAM_ID APNS_KEY_ID_SANDBOX APNS_KEY_SANDBOX FCM_SERVICE_ACCOUNT; do   # ADMIN_TOKEN_SHA256: see Admin API
  npx wrangler secret put $s -c wrangler.push.jsonc --env staging
done
npx wrangler deploy -c wrangler.push.jsonc --env staging
```

`APNS_KEY_SANDBOX` is the text of the `.p8` file, and `FCM_SERVICE_ACCOUNT` the service account's JSON. Production is the same with `whenboat-push`, `--env production` and the `APNS_…_PRODUCTION` pair, and has `PUSH_ENABLED` on. The first check of a new database only notes which alerts are up, so a first deploy pushes nothing.

The apps show the Route alerts switch only when their build knows where to register:

- **Apple:** `WB_PUSH_BASE` in `apple/Config/Base.xcconfig`, the Worker's origin. Release builds have production's; Debug builds have none. For a local build against staging, set it in `Config/Local.xcconfig`; a Debug build registers with APNs' sandbox. The App IDs `com.whenboat.app` and `com.whenboat.woodstock` need the Push Notifications capability. `WhenBoatDirect` has no key for it until its Developer ID profile includes push.
- **Android:** `whenboat.firebase.project`, `whenboat.firebase.sender`, `whenboat.firebase.apiKey` and `whenboat.firebase.app`, and `woodstock.firebase.app`, in `android/gradle.properties`, from the Firebase project's settings. They identify the project and ship in every APK, debug builds included.

The privacy manifests (`PrivacyInfo.xcprivacy`), both stores' privacy answers ([store-worksheet.md](release/store-worksheet.md)) and the privacy page describe what they send: change all three with it.

- **Stop all sending:** set `PUSH_ENABLED` to `"false"` and deploy. The Worker keeps up with the feed, so turning it back on sends no backlog.
- **`held N pushes from one check`** in the log: more than 10 alerts appeared at once, which is usually a feed fault. They go out by themselves once a check finds 10 or fewer.
- **`InvalidProviderToken`:** the key, its id or the team id is wrong, or the key is for the other APNs environment.

## The router

`whenboat-router` answers `/travel` ([domain/travel-router.md](domain/travel-router.md)): a Worker with no public address, whose Durable Object runs a Valhalla container. Config: `service/wrangler.router.jsonc`. It needs the Workers Paid plan (Containers) and Docker on the machine that deploys.

1. Deploy the router: `npx wrangler deploy -c wrangler.router.jsonc --env staging`. Wrangler builds `router/Dockerfile` (it downloads Geofabrik's Northern California extract and builds the Bay's network) and pushes the image. To build from another extract, set `OSM_URL` in the image's `build_vars`.
2. Deploy the API: `npx wrangler deploy -c wrangler.api.jsonc --env staging`. Staging and production each bind their own router as `ROUTER`, so an environment's router is deployed before its API. `previews`, for pull request previews, has no binding, and `/travel` answers 404 there.
3. Check it: `curl -H "Content-Type: application/json" -d '{"terminal":"sf-ferry-building","direction":"to","point":"37.7895,-122.3965"}' "https://<api host>/v1/regions/sfbay/travel"`. The first question after a stop waits for the container to start.

The container is a `basic` instance (a quarter of a vCPU, 1 GiB of memory, 4 GB of disk), set in `src/router/index.ts`. It stops about two minutes after its last question and is billed only while it runs. A question that has to start it takes 2 to 3 s; the first one after a new image can take 15 s. Before a deploy, run `npm run router:check` against the image on this machine: `docker build -t router router && docker run -p 8002:8002 router`, from `service/`.

The router and API Workers count its use in the dataset `whenboat_router_<environment>` (`ROUTER_USE`), which the admin API reads for each router in the push Worker's `ROUTER_DATASETS`. Production's admin API reads both routers; staging's reads its own. Cloudflare creates a dataset on its first count, and until then `GET /admin/v1/router` answers 503: deploy the router and the API, ask one question, then deploy the push Worker.

To take a newer map, set `MAP_DATE` in `router/Dockerfile` to today and deploy the router again: with the date unchanged, Docker can reuse the map it downloaded before. To turn it off, remove the API's `ROUTER` and `ROUTER_USE` bindings and the environment's entry in every `ROUTER_DATASETS`, then deploy the API and the push Worker.

## Sharing totals

`POST /v1/sharing` ([flows/sharing.md](flows/sharing.md#send-what-was-shared)) adds to monthly totals in the API Worker's `SHARING` database. Apply the migrations before deploying an API that needs them, from `service/`:

```bash
npx wrangler d1 migrations apply SHARING --remote -c wrangler.api.jsonc --env staging   # then --env production
npx wrangler d1 execute SHARING --remote -c wrangler.api.jsonc --env production --command "SELECT * FROM shared_totals"
```

Feature counts are also kept by day where the API Worker has a `USAGE` binding (Analytics Engine; staging and production). Cloudflare creates the dataset on the first count and keeps each one three months. The admin API reads both: `GET /admin/v1/usage` by day, through the push Worker's `ANALYTICS` binding (Analytics SQL, no token) and the dataset named in `USAGE_DATASET`, and `GET /admin/v1/usage/months` for the totals. The privacy page says how long counts are kept. Deploy the API first: until the first count there is no dataset to read, and `/usage` may answer 503.

To stop counting, remove the `SHARING` and `USAGE` bindings from the environment and deploy: the route still answers, and stores nothing more. The totals already there stay until you delete them (`DELETE FROM shared_totals`).

## The address search index

`/search` answers from two objects in the API's bucket under `search/`
([domain/address-search.md](domain/address-search.md)). Without the
directory (`search/sfbay.json`) it answers 404, and with a directory whose
index is missing 503. To build them, with [`osmium`](https://osmcode.org/osmium-tool/)
and [`duckdb`](https://duckdb.org) on PATH:

1. Download an OpenStreetMap extract that covers the Bay, such as Geofabrik's Northern California (`.osm.pbf`).
2. `npm run search -- fetch --map <extract> --map-date <its day> --overture <release>` cuts the map and downloads the address lists. Overture's releases are listed at [docs.overturemaps.org](https://docs.overturemaps.org/release-calendar/).
3. `npm run search -- build` makes the index in `service/.data/search`, in about a minute.
4. `npm run search -- ask "1355 market st" "sfo"` answers from the files just built.
5. `npm run search -- upload --env staging`, then `--env production --yes`. The index goes first, under a name of its own, and the directory that names it last, so a search never reads two builds. The API takes the new one within ten minutes.

To be able to go back, keep a copy of `service/.data/search` before `build`,
which replaces it. To go back, put the copy in its place and `upload`.
To turn the search off, delete `search/sfbay.json`.

## Admin API

`whenboat-push` also takes requests from an operator with a private key: post, preview and remove advisories, switch features, see recent pushes and how the service is doing, and read usage counts and the router's. The contract is [`service/contracts/admin.yaml`](../service/contracts/admin.yaml). The [dashboard](platforms/admin.md) is one client of it.

| Request, under `/admin/v1/regions/sfbay` | What it does |
|---|---|
| `PUT /advisories/{id}?preview=true` | Checks the advisory and says which routes, how many Apple devices, and whether it makes a sound. Posts nothing |
| `PUT /advisories/{id}` | Posts it, or replaces the one with that id. The same request twice pushes once |
| `DELETE /advisories/{id}` | Takes it down. A notification already sent stays sent |
| `GET /advisories` | Everything stored, ended ones included |
| `GET /pushes` | The last 50 pushes, with how many Apple and Google accepted or refused |
| `GET /status` | What is published and until when, whether the imports and live times work, and how many Apple devices follow a route |

| Request, under `/admin/v1` | What it does |
|---|---|
| `GET /stores?days=28` | Downloads and updates by app version, and the releases on Google Play ([setup](#store-numbers)) |
| `POST /stores?days=28` | Reads both stores now, then answers the same way |
| `GET /flags` | Every feature flag, what set its value, and the last 20 changes |
| `PUT /flags/{name}?preview=true` | Checks a change and says what the value would be. Changes nothing |
| `PUT /flags/{name}` | `{"value": false}` switches it in the apps, and `{"value": null}` takes the switch off ([how](domain/content-packs.md#switching-a-setting)) |

Three more are not under a region ([usage counts](flows/sharing.md#read-the-counts), [the router](domain/travel-router.md#watching-it)):

| Request, under `/admin/v1` | What it does |
|---|---|
| `GET /usage?days=28&by=feature` | How often each feature was used on each day, up to 90 days. `by` is `feature`, `platform` or `version`; `feature=live-boats` keeps to one |
| `GET /usage/months` | Every monthly total, rough distances included |
| `GET /router?days=28` | How each travel time router was used on each day, how fast it answered, and how its container is doing |

```sh
base=https://push.whenboat.com/admin/v1/regions/sfbay
token=$(security find-generic-password -s whenboat-admin-production -w)   # macOS Keychain
ask() { printf 'header = "Authorization: Bearer %s"' "$token" | curl -sS -K - "$@"; }

ask -X PUT "$base/advisories/wb-woodstock-out?preview=true" -d '{
  "header": "Woodstock is out of service today. SF Bay Ferry expects it back Thursday.",
  "effect": "NO_SERVICE", "routes": ["77075"], "end": "2026-12-10" }'
```

Run it again without `?preview=true` to post. `end` is required, and `null` means until it is removed. `start` defaults to now. Both take the forms `npm run advisory` does. An advisory for every route needs `"regionWide": true`. `effect` decides the sound ([rules](domain/route-alerts.md#the-notification)). Android phones can't be counted, because Google holds those subscriptions.

A post reaches phones within about a minute, or in the morning when it starts overnight. Deleting it inside that minute usually stops the push.

### Keys

Each client has its own key, so one can be replaced or turned off without the others, and the list of flag changes says which one made each.

- **What one opens.** All of the admin API. Anyone holding a key can send a notification to every rider with Route alerts on, and switch features in every app. It can't read device tokens, change the timetable or reach the rest of the account.
- **Stored.** The Worker holds only each key's SHA-256, so nothing on it can be used as a key. The operator's is the secret `ADMIN_TOKEN_SHA256`, and the key itself stays in a keychain or password manager. Another client's is `ADMIN_TOKEN_SHA256_<NAME>`: `ADMIN_TOKEN_SHA256_DASHBOARD` is the key named `dashboard`.
- **Checked.** On every request, from the `Authorization: Bearer` header only, never from the URL. A missing and a wrong key get the same 401. Each address gets 20 requests a minute (60 on staging), wrong ones included; WhenBoat's own Workers in production aren't counted. A key is never logged.
- **Set or replace.** The old key stops working as soon as the new secret is live. Use a different one for each environment. From `service/`:

```sh
env=staging client=dashboard     # client= for the operator's own
key=$(openssl rand -hex 32)
printf 'add-generic-password -U -a whenboat -s "whenboat-admin-%s" -w %s\n' "$env${client:+-$client}" "$key" | security -i
printf %s "$key" | shasum -a 256 | cut -d' ' -f1 |
  npx wrangler secret put "ADMIN_TOKEN_SHA256${client:+_$(printf %s "$client" | tr a-z A-Z)}" -c wrangler.push.jsonc --env "$env"
unset key
```

- **Turn one off.** `npx wrangler secret delete <its secret> -c wrangler.push.jsonc --env <env>`. With no key left, every admin path answers 404. Do this first if a key may have leaked, then check `GET /pushes` and `GET /flags` with another.

Agents never call it on staging or production.

## Store numbers

Once a day at 17:40 UTC the ingest Worker reads both stores' reports and writes the totals to `state/stores.json` in the data bucket, where the admin API's `GET /stores` reads them. `POST /stores`, the dashboard's Refresh button, has it read them right away, over the push Worker's `STORES` binding. The reports are totals by day and app version, with nothing about a person. A store without its keys is skipped, and one store's fault leaves the other's numbers alone.

| | App Store | Google Play |
|---|---|---|
| Source | [Daily sales summary](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-salesreports) | [Monthly install reports](https://support.google.com/googleplay/android-developer/answer/6135870), and each track's releases |
| Arrives | The next day | 3 to 7 days later |
| First run | The last 60 days | The months of the last 60 days |
| Download | Product types 1, 1F, 1T and F1 | Daily Device Installs |
| Update | Types 7, 7F, 7T and F7 | Update events |
| Access | A team key with only the Sales and Reports role | A service account with only "View app information and download bulk reports" |

Production only, from `service/`. The key files stay out of the repository:

```sh
put() { npx wrangler secret put "$1" -c wrangler.ingest.jsonc --env production; }
put APPLE_REPORTS_KEY < AuthKey_XXXXXXXXXX.p8
put APPLE_REPORTS_KEY_ID        # beside the key in App Store Connect
put APPLE_REPORTS_ISSUER        # the issuer ID above the list of keys
put APPLE_VENDOR_NUMBER         # App Store Connect, Payments and Financial Reports
put PLAY_REPORTS_ACCOUNT < service-account.json
put PLAY_REPORTS_BUCKET         # pubsite_prod_rev_…, from Play Console, Download reports, without gs://
```

The service account's Google Cloud project needs the Google Play Android Developer API turned on.

- **A failed read** is in the answer's `error` and on the dashboard. The days read before stay, and the next run or refresh tries again.
- **Stop:** delete the store's secrets. Delete `state/stores.json` to forget the numbers.
- **TestFlight versions** aren't included: the Sales and Reports role can't read them.

## Rotate credentials

- **Admin API keys:** [Keys](#keys). The dashboard's goes in its Worker too ([admin.md](platforms/admin.md#set-it-up)).

- **Store report keys:** make the new key, `secret put` it as in [Store numbers](#store-numbers), then revoke the old one.
- **511 token:** get a new token at 511.org → `npx wrangler secret put API_KEY_511 -c wrangler.ingest.jsonc --env production` (staging: `API_KEY_511_NONPROD … --env staging`, with a different token) → applies on the next cron tick → stop using the old one. After 511 refused the old key (`keyRejected` in the budget file, below), the new one is tried on the next tick: the poller keeps only a fingerprint of the refused key and any other key clears the stop. The budget file `state/realtime-511.json` lives in each environment's bucket and is per provider, not per token; delete it if the new token has a fresh quota and you want the window reset. It also holds the newest header seen per feed, for the regression and duplicate checks. Deleting it is still safe: `realtime.json` records, per feed, the newest header it reflects (`feedHeaders`), and an older feed is never published.
- **R2 S3 credentials:** create a new bucket-scoped token → update the four GitHub secrets → run the ingest workflow manually and check it succeeds → delete the old token in the dashboard. The workflow hands these secrets only to its "Check configuration" and "Import and publish" steps and installs dependencies with `npm ci --omit=dev --ignore-scripts`, so no package install script sees them.
- Disabling realtime: `npx wrangler secret delete API_KEY_511 -c wrangler.ingest.jsonc --env production` (or set `REALTIME_MAX_CALLS_PER_HOUR = "0"` and redeploy), then delete `regions/sfbay/realtime.json` so the manifest stops reporting `supported: true`.

## Logs

**Workers Logs is off in production by default** for all four Workers (`observability.enabled: false` under `env.production` in each `wrangler.*.jsonc`); local and staging keep it on. Enabling it is the owner's decision:

- **API Worker:** Workers Logs would store request metadata for every rider request (URL, headers such as User-Agent, Cloudflare's request properties). Decide retention and update the privacy inventory and policy (`docs/privacy/`) **before** setting `"observability": { "enabled": true }` under `env.production` and redeploying. The API itself never logs request bodies or addresses; on an unexpected error it logs only the error message (and answers 503).
- **Ingest Worker:** scheduled only, so its logs hold no rider data (poll/import status lines like `sfbay realtime: failed calls=1 …`). Turning them on there is a cost/retention choice, not a privacy one.

Without stored logs:

- `npx wrangler tail -c wrangler.ingest.jsonc --env production` streams live logs while it runs (nothing is kept; on the API Worker it would show live request metadata, so use it there only for active debugging).
- The realtime poller's state file shows the last problem: `npx wrangler r2 object get whenboat-data-production/state/realtime-511.json --remote --pipe`. Its fields:
  - `lastError`: the last problem, in words (`HTTP 503`, `SB:tripupdates rejected: …`, a refusal below). Never holds the key.
  - `backoffUntil`, `consecutiveFailures`: the outage backoff (429, 5xx, network and decode errors). Epoch ms.
  - `keyRejected`: 511 answered 401 or 403 (an invalid or revoked key). `{status, at, recheckAt, key}`: no request at all until a different key is set (`key` is the first 16 hex digits of the refused key's SHA-256, never the key) or `recheckAt`, when one request a day checks again. Fix: set a working key (Rotate credentials, above).
  - `missing`: per feed (`SB:servicealerts`), 511 answered 404 (no such feed or agency). `{status, at, recheckAt}`: that feed isn't requested until `recheckAt` (one request a day); the others go on. Fix: the 511 operator id in `src/regions/` (a new id is a new feed and is requested at once), or wait for 511.
  - `lastFetched`: when each feed was last requested (its schedule). `calls`: every request of the last hour.
  - `lastHeader`: the newest header timestamp accepted per feed. `routes`: 511's route ids learned from trip updates (`SB:OA` → `11114`).
  - Deleting the file is safe: the window, the schedule and the stops start over, and `routes` is learned again from the next trip updates.
- Each poll logs one status line on the ingest Worker (`sfbay realtime: stopped calls=0 writes=0 (511 refused the API key (HTTP 401); no requests until …)`). A poll that read trip updates adds the join counts: `trips` placed on the timetable, and updates that weren't (`unknown`: trip id or service date not in the day files; `ambiguous`: no start date and two service dates run the trip; `unsupported`: added, unscheduled or duplicated trips), as in `sfbay realtime: updated calls=2 writes=3 trips=29 unknown=0 ambiguous=0 unsupported=0`. A refusal also logs `sfbay realtime stopped: …` once, when it happens.
- `/health` and `npm run import -- status --s3` (below) cover the static pipeline.

## Diagnose stale coverage

1. `curl https://api.whenboat.com/health` → `coverageEnd` and `degraded`/`unavailable`.
2. `npm run import -- status --s3` → `ingest.consecutiveFailures`, `ingest.lastError`, `ingest.sources` (one record per operator whose own feed is failing: see "One operator's feed is failing"), `sources[].feedEnd`, `fetchedAt`.
3. GitHub → Actions → ingest: the failing run's log lists every validation issue (file, row, code).
4. `npm run test:feed` locally: is the **operator's** feed itself ending soon (`feed.feedEnd` in `.data/feed-smoke/provenance.json`)? If so, nothing to fix here; contact the operator.
5. `skipped (older)` in the log means upstream published an older `feed_version` than current; verify, then `import --force`.
   `is being deleted by a cleanup run … retry once that has finished` means another publish's cleanup was deleting this very version (two runs overlapped). Nothing was changed. Re-run the import, or let the next scheduled run retry. A claim left by a run that died lapses after an hour; `npm run import -- status --s3` shows it under `pointer.retiring` (`since` is the wall-clock time of the claim, even for a run with `--now`).
6. GitHub disables scheduled workflows in public repositories after 60 days without activity. Re-enable them in the Actions tab.

## One operator's feed is failing

A run in which one operator's feed can't be fetched or doesn't validate still imports the others, with that operator's **last good copy** in its place ([data-pipeline.md](data-pipeline.md) "Last good copies"). The run is reported as failed all the same, so it isn't missed:

- the ingest workflow goes red and its JSON has `status: "failed"`, `sources` (`{ "<source id>": "<error>" }`) and, when anything was imported, `published` (the version and whether it is new or `unchanged`);
- `/health` is `degraded`, because `status/ingest.json` counts the run;
- `npm run import -- status --s3` → `ingest.sources.<source id>`: how many runs in a row, since when (`firstFailureAt`), and the last error. `sources[].fetchedAt` in the same output is when the copy now published was downloaded.

What to do:

1. Read `lastError`. `fetch … failed` or `HTTP 5xx`: the operator's server; wait, the next run asks again. `GTFS import rejected`: the feed itself; the run log lists every issue with file and row. Nothing bad was published and nothing was kept of the rejected bytes.
2. Riders see that operator's timetable as last published, without a warning. It is correct until the operator changes something, so if the failure lasts, compare with the operator's site and post an advisory if they differ. A standing schedule still ends at its `through` date, and `/health` warns a week before.
3. It clears by itself: the first run that fetches and reads every source resets the count and removes the record. An overlapping run's success doesn't clear a failure recorded after it started.
4. **A run that fails whole** with `…'s last good copy is not in the store`, or a first run with a source down: nothing was published and the live version is untouched. Re-run when the operator is back. Don't import the other operator alone with `--file` to get its update out: a run given files reads only the sources named, so the version it publishes would drop the operator that is down.

The copies are `regions/<region>/sources/<source id>/<sha256>.zip` in the data bucket: at most two per source that the state names (`state/static-fetch.json` `good` and `previous`), plus any younger than 24 hours. A source that is turned off loses its state entry and its copies at the first run after. They are the operators' ZIPs as downloaded. They are never served, and nothing reads them but the import.

**A feed that starts tomorrow** needs nothing from you: a run that finds one keeps today's and earlier dates from the copy before it, and says so in the run's `warnings` (`… are kept from the previous copy …`). If instead the warning reads `the previous copy covers …, which doesn't reach it` or `can't be read any more`, that operator's remaining boats today read "Timetable expired" until midnight; post an advisory if it matters.

## Operators and standing schedules

`service/src/regions/sfbay.ts` lists each operator's source, and `enabledIn` the deployments it is on in. **A source reaches riders at an import run with `add_sources`, not at the merge and not at a deploy** ([data-pipeline.md](data-pipeline.md) "Sources a deployment sees" has the order and the rules). Which operators are live is in [state.md](state.md#coverage).

- **Turn an operator on.** Merge the commit that enables it to `main`, and deploy the board, whenboat.com and both Workers. Then import once into each store. Staging: `npm run import -- import --s3 --env staging --add-sources`. Production: run the `ingest` workflow by hand with **add_sources** ticked. Without that run, scheduled runs go on publishing the other operators and warn that the new one is held. It doesn't need `--force`. It does need the new operator's feed reachable: a source with no last good copy fails the whole run, and the published version stays as it is. `/health` then lists the operator, and scheduled runs keep it.
- **Turn one off.** Revert that commit on `main`. The next scheduled run (or a dispatch, no flag needed) publishes the others; no Worker deploy gates that. That version lists the terminals only it serves as `retired`, so the apps stop choosing trips to them ([data-pipeline.md](data-pipeline.md) "To turn a source off"). Deploy the Workers, the board and the site afterwards so they match. Turning it on again takes another run with `add_sources`.
- **SF Bay Ferry alone keeps its version id.** A store with that one source publishes `sb-…` ids, whatever importer version the code has ([data-pipeline.md](data-pipeline.md#versions-are-content-derived)). If a single-source run reports `published` with a new `sb-…` id for an unchanged feed, stop and look: the version hash changed, which it must not.
- **Run one importer version on a bucket.** With several operators the importer version is part of the version hash, so a Worker import on an older build beside the Actions job would each publish its own version over the other's. For SF Bay Ferry alone the id is the same under both, and each switch costs one more fetch and import and one state write.
- **Local:** `npm run import -- import --local-r2` downloads the real feeds and builds the transcribed timetables. `npm run demo:seed` seeds only the demo operator. Two local folders: `npm run import -- import --dir sfbayferry=fixtures/feeds/demo --dir goldengateferry=fixtures/feeds/golden-gate --local-r2`.
- **`/health` says `degraded` and an operator's `coverageEnd` is within 7 days:** for Golden Gate that is its standing schedule's `through` date. Look for a newer feed first (the District overwrites its ZIP in place). If there is none, read the District's current printed card and holiday page, then set `checked`, move `through` (at most 45 days past `checked`) and list every holiday up to the new date, including those that run the normal weekday schedule (`runs: "weekday"`). A unit test fails on a longer reach or an unlisted weekday holiday, and the import warns about one. The next import publishes it.
- **Read the import warnings after a Golden Gate feed swap.** `version.json` `warnings` names each `service_id` carried forward and each last-week row not carried (an event or a special week). A regular service missing from the first list, or an event in it, means the three-week rule misjudged the feed: add a coverage cap.
- **The District announces a change the feed doesn't have:** if any boat leaves earlier or stops running, add a `coverageCaps` entry at the change date with the notice's URL, and remove it when a corrected feed is out. An advisory can tell riders, but never changes an answer.
- **Check the real feed locally:** save the ZIP as `service/.data/golden-gate/GTFSTransitData.zip` (git-ignored) or point `GOLDEN_GATE_FEED_ZIP` at it, and run `npm test`. A copy other than the one whose SHA-256 the test names runs the structural checks only.

### Transcribed operators (Angel Island Tiburon Ferry, Treasure Island Ferry)

Their timetables are typed into the region config from each operator's page ([data-pipeline.md](data-pipeline.md#transcribed-timetables)). Turning one on or off is the same as for any operator, above.

- **Keeping one current:** nothing downloads anything, so nothing changes until someone edits the transcription (`service/src/regions/transcribed/`): its rows, `checked`, `through` and holidays. `/health` turns `degraded` a week before `through`. The Angel Island ferry posts each month's schedule when it's ready, so `through` is at most the last date it has posted. The Treasure Island page has no dates, so `through` may be at most 45 days past `checked`, and a test fails beyond that.
- **A weather cancellation** (the Angel Island ferry posts them on its page): an advisory, never an edit.
- **If San Francisco Bay Ferry's feed carries the Treasure Island route:** map its Treasure Island stop to `treasure-island`, and remove the transcribed source in the same commit.

## Abuse and rate limits

Three layers stand between automation and the bill. The first two are in the repository; the third is a zone setting.

1. **Edge cache.** Every cacheable GET route keeps a Cache API copy per data center under its normalized key, and `/v1/basemap/` and `/v1/content/` keep each file and byte range ([api.md](api.md#caching-and-validators)). A client repeating a request gets the cached answer: no storage read, no poller call. Busting the cache takes distinct valid requests (dates, pairs, ranges), since unknown parameters answer 400 before any work. `/health` and the posts (`/telemetry`, `/sharing`, `/travel`, `/search`) are never cached, and each one counts against layer 2.
2. **Per-client limit on uncached work** (`API_LIMIT`, [api.md](api.md#rate-limit)): 200 cache misses per minute per client and location, then `429`. Change the number in `service/wrangler.api.jsonc` (`ratelimits`, period 10 or 60 s) and redeploy. `/travel` has its own, smaller one (`TRAVEL_LIMIT`, 20 per minute), and the router stops at 5,000 questions a day for everyone (`DAILY_QUESTIONS` in `service/src/lib/router/cap.ts`; redeploy the router to change it). One `basic` container serves the region, so a flood slows answers and never adds containers.
3. **Zone rate limiting rule** (Cloudflare dashboard, zone `whenboat.com` → Security → WAF → Rate limiting rules). It runs before the Worker, so a blocked request costs no Worker invocation. Cached answers still count as Worker requests, so only this layer caps raw volume. A rule for the API host:
   - Expression: `(http.request.uri.path eq "/health" or http.request.uri.path contains "/v1/")`. On the Free plan a rate limiting rule can match only the path (Pro adds the host), and whenboat.com's own pages have no such paths.
   - Workers: every Worker's request from another zone, the MCP server's included, reaches the zone from Cloudflare's one Workers address, so this rule counts them together, per data center. Below Enterprise no rate limiting rule can tell them apart (`cf.worker.upstream_zone` isn't offered). Calling the API over a service binding instead of its public URL takes the MCP server out of both this rule and `API_LIMIT`.
   - Characteristics: IP (the Free plan's only choice), with the data center (`cf.colo.id`) always included.
   - Rate: 300 requests per 10 s, block for 10 s (the Free plan allows one rule with a 10 s period and a 10 s block). A whole boat on one Wi-Fi address opening the app stays far below it; a script looping without pause does not.
   - The response: leave Cloudflare's default block page. Clients see a non-200 and keep their cached data.

Leave Bot Fight Mode off on the `whenboat.com` zone while it serves the API: it challenges requests that match known bot patterns, the apps can't answer a challenge, and custom rules can't skip it for one host. Cloudflare's always-on DDoS protection covers floods with no setting.

Workers Caching (`"cache": { "enabled": true }` in Wrangler, a cache in front of the Worker) isn't used. Each cache hit is still billed as a Worker request, the Worker's own Cache API copy already spares storage and nearly all CPU, and `/departures` needs the normalized key the Worker computes. It also skips the Worker on a hit, so `/vessels` would stop telling the poller that someone is watching.

Watch for abuse in the dashboard: Workers → `whenboat-api` → Metrics (requests and the share of `429`s), R2 → bucket metrics (Class B operations), and Security → Events for the zone rule.

## Alerts to configure

| Alert | How | Action |
|---|---|---|
| No valid future timetable | External uptime check on `/health`: page on HTTP 503; warn on `degraded` for > 24 h or `coverageEnd` < 14 days away. | Diagnose stale coverage. |
| Repeated import failures | GitHub Actions failure e-mails for `ingest.yml` (it exits 1 on rejection, and also when one operator's feed failed and the rest was published with its last good copy); `/health` is `degraded` while `consecutiveFailures > 0`. A failure is cleared only by a run that started after it was recorded, so an overlapping run's success (an owner's `npm run import` during the scheduled one) never hides it. Times in `status/ingest.json` are the wall clock even under `import --now`; a `lastFailureAt` more than an hour in the future (a machine with a wrong clock) is replaced by the next failure and cleared by the next success. | Read the run log; fix config (e.g. unmapped stop) or wait for the operator. |
| Sustained live-data degradation | Uptime check on `/v1/regions/sfbay/realtime`: `status` not `fresh` for > 15 min between 06:00 and 22:00 local. | Read `lastError`/`backoffUntil` in `state/realtime-511.json` or `wrangler tail` the ingest Worker (see Logs): `HTTP 429` means quota (is another environment polling with the production token?); `rejected: … in the future` means upstream sends bad timestamps; `511 refused the API key` (`keyRejected`) means the token is invalid or revoked, and polling has stopped until a new one is set; `no such 511 feed` (`missing`) means the operator id or endpoint is wrong. A refused key or trip-updates feed turns realtime `unavailable` after 10 minutes, so `/health` reads `degraded`. While it's `unavailable`, predictions are gone but explicit cancellations and skipped stops stay until the first poll after their sailing passes (data-pipeline.md, Realtime step 5), so nothing needs clearing by hand. |
| Unexpected cost/usage | Cloudflare dashboard billing/usage notifications (exact notification names not checked); weekly glance at Workers requests, R2 operations, Analytics Engine writes against the table below. | Look for a client polling bug or abuse; tighten cache TTLs, `API_LIMIT` or the zone rule ([Abuse and rate limits](#abuse-and-rate-limits)). |

## Free plan assumptions and monthly usage

Assumptions: each rider's app fetches the manifest ~4×/day with `If-None-Match` (still one Worker request each), downloads each day file once per version (~2 requests/day including roll-forward and ~4 new feed versions/month), sends ≤ 1 telemetry event/day, and builds boards on the device (no `/departures`). Riders hit ≤ 3 Bay Area data centers, so edge caches cap storage reads. Health checked every 5 min by one monitor. The realtime rows count one environment that polls 511. Production polls with `API_KEY_511`, and staging only with a token of its own, `API_KEY_511_NONPROD`, into its own bucket. Estimates, not measurements, except the realtime poll's CPU below.

| Daily riders | 100 | 1,000 | 10,000 |
|---|---|---|---|
| API Worker requests | ~700/day (21k/mo) | ~7k/day (210k/mo) | ~70k/day (2.1M/mo) |
| Ingest cron invocations¹ | 482/day (14.5k/mo) | same | same |
| — of Free 100k requests/day | ~1% | ~7.5% | ~70% |
| R2 Class B (reads), cache misses | ~65k/mo | ~110k/mo (manifest misses capped by 5-min TTL × colos) | ~110k/mo |
| R2 Class B, realtime ingest | +82k/mo | same | same |
| R2 Class A (writes): static import | ~0.5k/mo (122 per new version; zero on unchanged days) | same | same |
| R2 Class A: realtime ingest | +35k/mo | same | same |
| Analytics Engine data points | ~3k/mo | ~30k/mo | ~300k/mo (~10k/day) |
| R2 storage | ~45 MB (5 versions × ~8.5 MB) | same | same |
| GitHub Actions minutes | ~45/mo ingest + ~12/mo feed smoke | same | same |

¹ Every 3 minutes all day (the handler exits immediately outside service hours or without a token) plus two daily crons, the static import's and the store reports'. Cloudflare's docs don't say whether cron invocations count toward the Free plan's 100k requests/day; counted here to be safe.

Free allowances (checked 2026-12-05): Workers 100k requests/day, 10 ms CPU/invocation; R2 10 GB-month, 1M Class A, 10M Class B per month, free egress, deletes free; Analytics Engine 100k data points/day. The requests, storage and data points above fit the Free plan. The realtime poll's CPU does not: on staging (2026-12-08) `wrangler tail` reported 16–30 ms CPU per poll, above Free's 10 ms per invocation ([data-pipeline.md](data-pipeline.md#where-the-static-import-runs--measured-then-decided)). Watch-outs:

- At 10,000 riders, if apps also poll `/realtime` (e.g. 10×/day each) requests reach ~170k/day, over the Free limit. That scale needs Workers Paid.
- `/alerts` (advisories): apps fetch it when a route view opens (at most once a minute) and every 5 minutes while one stays open. That's roughly 1–3 extra Worker requests per rider per day, plus 2 R2 reads (`realtime.json`, `advisories.json`) per cache miss, with at most one miss per data center every 30 s. This is an estimate, not a measurement.
- API cache-miss CPU measured at ≤ 1.6 ms (`/departures?days=8`), within 10 ms; the static import (20–90 ms CPU, ~125 R2 calls) is not, which is why it runs in GitHub Actions on Free. The realtime poll, measured on staging at 16–30 ms CPU per poll, is not either, and it runs in the ingest Worker on either plan.

## Release blockers (owner input needed)

1. **511 realtime**: production serves the service alerts, delays and cancellations; `REALTIME_TRIPS` `"false"` on the API turns the last two off ([data-pipeline.md](data-pipeline.md)). Production polls with `API_KEY_511`, which must be a different token from staging's, unless staging stops polling or its `REALTIME_MAX_CALLS_PER_HOUR` is lowered so both caps add up to 60 or less: both on one token at 40 calls/hour each is 80 calls/hour, over 511's 60 per token ([data-pipeline.md](data-pipeline.md#budget-arithmetic)). Checked 2026-12-08: 511's `gtfsoperators` and `operators` lists name `SB` as San Francisco Bay Ferry (`Monitored: true`), and `https://api.511.org/transit` answers. Each surface that shows a 511-derived value needs the line "data provided by 511.org", linked to 511.org, next to it ([data-pipeline.md](data-pipeline.md#511-requests)).
2. **Attribution text**: "Timetable data from" and the operator's name, one line for each of the four (`src/regions/sfbay.ts`). The manifest publishes `license: null` while a source's `verified` is `false` there.
3. **Names and domains**: worker/bucket names (TODO) and a staging API host (none yet; staging uses workers.dev). Production hosts are decided (`whenboat.com`, `api.whenboat.com`, the contract's terms link `https://whenboat.com/terms`); the zones exist, the first production deploy was made on 2026-12-06 and `/terms` is live (its Woodstock and ZIP additions since then still need a site redeploy).
4. **Plan choice** (Free + GitHub Actions import, or Paid + in-Worker import) and the R2/GitHub secrets above. The push Worker and the router need Paid ([Route alert pushes](#route-alert-pushes), [The router](#the-router)). The realtime poll measured 16–30 ms CPU per poll on staging (2026-12-08), above the Free plan's 10 ms per invocation; the static import needs 20–90 ms.
5. **Verify R2 S3 conditional PUT** on a real bucket (step 5 of setup).
6. **Workers Logs in production** (off by default): whether to enable it for the API Worker, with what retention, and the matching privacy-policy text (see Logs).

<!-- files -->

## Code that follows this page

- **Web:** [DownloadsPage.tsx](../web/admin/app/DownloadsPage.tsx), [stores.ts](../web/admin/lib/stores.ts)
- **Service:** [admin-query.ts](../service/src/push/admin-query.ts), [admin-status.ts](../service/src/push/admin-status.ts), [admin-stores.ts](../service/src/push/admin-stores.ts), [admin.ts](../service/src/push/admin.ts), [apple.ts](../service/src/lib/stores/apple.ts), [deploy-staging.ts](../service/tools/deploy-staging.ts), [doc.ts](../service/src/lib/stores/doc.ts), [errors.ts](../service/src/lib/errors.ts), [google-auth.ts](../service/src/lib/google-auth.ts), [google.ts](../service/src/lib/stores/google.ts), [index.ts](../service/src/push/index.ts), [jwt.ts](../service/src/lib/jwt.ts), [local-r2.ts](../service/tools/lib/local-r2.ts), [paths.ts](../service/tools/lib/paths.ts), [sigv4.ts](../service/src/lib/store/sigv4.ts), [stores.ts](../service/src/ingest/stores.ts), [when.ts](../service/src/lib/when.ts), [wrangler-r2.ts](../service/tools/lib/wrangler-r2.ts)

<!-- /files -->
