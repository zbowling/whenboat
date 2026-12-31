# The dashboard: admin.whenboat.com

A private web page for whoever runs WhenBoat: how the service is doing, which
features are on, how many devices use what, and what was sent to phones. It is
a client of the [admin API](../operations.md#admin-api) and nothing more.

```mermaid
flowchart LR
  P[The page, in a browser] -->|session cookie| W[Dashboard Worker]
  W -->|its own key| A[Admin API, whenboat-push]
  O[Another client, such as an MCP server] -->|its own key| A
  A --> D[(D1, R2, Analytics Engine)]
```

## Rules

1. **Only the admin API.** The Worker has no database, bucket, queue or service
   binding, and `web/admin/test/worker.test.ts` fails when
   `web/wrangler.admin.jsonc` gets one. Something new on the page starts as an
   endpoint in [`admin.yaml`](../../service/contracts/admin.yaml), so every
   other client can have it too.
2. **The key stays on the Worker.** It is a Cloudflare secret. The page never
   sees it, and nothing in the repository or the built files holds it.
3. **A list of requests, not a tunnel.** The Worker passes on the paths in
   `PASSED` (`web/admin/worker/proxy.ts`) and answers 404 to the rest. It can
   switch features and have the stores read again, and it can only read
   advisories.
4. **Nobody gets in by default.** With any setting missing, every request is
   refused.
5. **A change is asked about first**, with the API's own preview.

## Pages

![The overview, with sample data](../screenshots/admin/overview.png)

| Page | Shows | Reads |
|---|---|---|
| Overview | What needs a look, which features are off, how many devices share, about how many downloads that is, the week's use | `/regions/{region}/status`, `/flags`, `/usage`, `/stores` |
| Features | A switch or a number per [setting](../domain/content-packs.md#the-app-pack), and who changed what | `/flags` |
| Usage | Devices per day by feature, platform or app version | `/usage` |
| Downloads | Downloads and updates by store and version, and the releases on Google Play. Refresh reads both stores right away | `/stores` |
| Travel times | For each [router](../domain/travel-router.md#watching-it): questions, how long answers took, and the container's starts, time running and memory | `/router` |
| Alerts | Advisories, and what was pushed | `/regions/{region}/advisories`, `/pushes` |

![Travel times, with sample data](../screenshots/admin/travel-times.png)

An open page asks again every 15 seconds, and stops while it is out of view.

**Reading the counts.** Only riders who chose to share are counted, once a day
per feature and with no ID ([sharing.md](../flows/sharing.md)). Features and
days can't be added into a number of devices. The overview uses the counts of
app opens, and until there are any, says "at least" with the busiest feature.

Counts by day are close estimates; the monthly totals are exact.

**The sharing rate** is this month's sharing devices over every download both
stores have reported, WhenBoat and Woodstock together. It is an estimate, and
likely low: downloads include apps since deleted, versions before 1.3.0 and
riders under 18, who are never asked. It shows once app opens are counted and
both stores have reported ([setup](../operations.md#store-numbers)).

## Signing in

[Better Auth](https://better-auth.com) with GitHub, in
`web/admin/worker/auth.ts`. There is no database: the session is an encrypted
cookie that lasts a week. A GitHub account gets in when its verified primary
address is in `ADMIN_EMAILS`, which is read on every request, so taking an
address off ends its session. A new `BETTER_AUTH_SECRET` ends all of them.
GitHub's token is not kept. Signing out clears the cookie in that browser.

## Set it up

1. **Deploy the ingest Worker, then the push Worker** with this version's
   admin API, which is bound to it. The push Worker's migrations go first
   ([operations.md](../operations.md#route-alert-pushes)).
2. **Give the dashboard a key.** Run the lines in
   [Keys](../operations.md#keys) with `client=dashboard`. Put the key itself in
   `ADMIN_API_KEY` below.
3. **Make a GitHub OAuth app** per environment (GitHub, Settings, Developer
   settings). Its callback URL is `<the dashboard's address>/api/auth/callback/github`.
4. **Set the secrets,** from `web/`:

   ```sh
   for s in ADMIN_API_KEY ADMIN_EMAILS BETTER_AUTH_SECRET GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET; do
     npx wrangler secret put $s -c wrangler.admin.jsonc --env production
   done
   ```

   `openssl rand -hex 32` makes a `BETTER_AUTH_SECRET`.
5. **Deploy:** `npm run deploy:admin:production`. For staging, name the two
   Workers' addresses:

   ```sh
   npm run deploy:admin:staging -- --var SITE_URL:https://<dashboard> --var ADMIN_API:https://<push Worker>
   ```

Nothing deploys on a merge.

## Work on it

`npm run preview:admin` in `web/` serves the built page and its Worker on
`localhost:8795`, with the secrets above in `web/.dev.vars` and the push Worker
on 8789 (`npx wrangler dev -c wrangler.push.jsonc --port 8789` in `service/`).
`npm run dev:admin` beside it, on `localhost:4323`, reloads the page as you
edit. Signing in ends on 8795, and the session works on both.

- `npm test` runs the Worker's tests: Better Auth itself, with GitHub and the
  admin API faked.
- `npm run test:admin` runs the page in a browser on sample answers
  (`web/admin/e2e/`).

<!-- files -->

## Code that follows this page

- **Web:** [AlertsPage.tsx](../../web/admin/app/AlertsPage.tsx), [App.tsx](../../web/admin/app/App.tsx), [OverviewPage.tsx](../../web/admin/app/OverviewPage.tsx), [UsagePage.tsx](../../web/admin/app/UsagePage.tsx), [api.ts](../../web/admin/lib/api.ts), [auth.ts](../../web/admin/worker/auth.ts), [charts.tsx](../../web/admin/app/charts.tsx), [health.ts](../../web/admin/lib/health.ts), [index.astro](../../web/admin/pages/index.astro), [index.ts](../../web/admin/worker/index.ts), [mount.tsx](../../web/admin/app/mount.tsx), [parts.tsx](../../web/admin/app/parts.tsx), [proxy.ts](../../web/admin/worker/proxy.ts), [use-live.ts](../../web/admin/app/use-live.ts)

<!-- /files -->
