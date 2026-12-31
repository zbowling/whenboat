# The operator's dashboard

This is admin.whenboat.com, where the operator sees how the service and the stores are doing and switches features. It is a page
and a small Worker, and it is one client of the admin API. New data or a new action starts in that API, in `../../service/`. The
rules, the sign-in and the set-up are in [admin.md](../../docs/platforms/admin.md). Start with [`worker/proxy.ts`](worker/proxy.ts),
which says what the page may ask for, then [`app/App.tsx`](app/App.tsx).

`app/` is [the page](app/AGENTS.md), `lib/` turns the API's answers into words and numbers, `worker/` signs the operator in and
passes requests on, and `pages/` is the one HTML page they load in.

## Rules

- The dashboard gets everything from the admin API and has no other binding. `test/worker.test.ts` fails when
  `wrangler.admin.jsonc` gets one.
- The API's key stays on the Worker.
- The Worker passes on only the requests in `PASSED`. A page that reads something else needs its path there first.
- With any setting missing, every request is refused.
- React is mounted from a bundled script. No `client:*` directives and no inline styles, because the page's security policy blocks
  them.

## Commands

Run these in `web/`. What each needs is in [admin.md](../../docs/platforms/admin.md#work-on-it).

- `npm run preview:admin`: the built page and its Worker, on 8795.
- `npm run dev:admin`: the page alone, reloading as you edit, on 4323.
- `npm test`: the Worker's tests and `lib/`'s.
- `npm run test:admin`: Playwright on the page, with sample answers (`e2e/`). `ADMIN_PORT=…` moves its server off 8794.

<!-- files -->

Up: [web](../AGENTS.md)

## Folders with their own guide

- [app](app/AGENTS.md): These React components draw the operator's dashboard, one file for each page in its sidebar

## Files, by the doc they follow

### [Architecture](../../docs/architecture.md)

- [lib/time.ts](lib/time.ts): Times as the dashboard shows them, in the region's time zone

### [The router: travel times for a place a rider sets](../../docs/domain/travel-router.md)

- [lib/router.ts](lib/router.ts): The travel time router's numbers in words

### [Helping improve WhenBoat: what a rider can share](../../docs/flows/sharing.md)

- [lib/sharing.ts](lib/sharing.ts): What the counts by day say about the riders who share them

### [Operating the WhenBoat service](../../docs/operations.md)

- [lib/stores.ts](lib/stores.ts): What the stores' counts say

### [The dashboard: admin.whenboat.com](../../docs/platforms/admin.md)

- [lib/api.ts](lib/api.ts): What the dashboard reads and writes: the admin API's answers, through this site's Worker at /api
- [lib/health.ts](lib/health.ts): What the overview says about the service: one line per part, and the sentence at the top
- [pages/index.astro](pages/index.astro): The whole dashboard: a React app mounted by a bundled script
- [worker/auth.ts](worker/auth.ts): Who may open the dashboard: Better Auth with GitHub, and a list of email addresses
- [worker/index.ts](worker/index.ts): The dashboard's Worker
- [worker/proxy.ts](worker/proxy.ts): Signs the operator in at admin.whenboat.com's /api, and passes their requests to the admin API with this site's key

<!-- /files -->
