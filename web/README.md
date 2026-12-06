# WhenBoat web

The public site and a real departure board: "Leave in 12 min", from the
official timetable, offline once loaded. Astro (static), no UI framework,
deployed to Cloudflare Workers Static Assets.

Architecture, caching, alerts and telemetry: [`../docs/platforms/web.md`](../docs/platforms/web.md).

## Setup

```bash
cd web
mise install          # Node 24.22.3
npm ci
cp .env.example .env  # optional: PUBLIC_API_BASE, PUBLIC_SITE_URL
```

## Develop against the local API

In one terminal, start the service with the synthetic demo timetable:

```bash
cd service && npm run demo:seed && npm run dev   # http://localhost:8787
```

In another:

```bash
cd web && npm run dev                            # http://localhost:4321
```

`PUBLIC_API_BASE` defaults to `http://localhost:8787`. From the repo root,
`make dev` runs both.

## Commands

| Command                           | What it does                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`                     | Astro dev server                                                                                                                     |
| `npm run build`                   | Static build into `dist/` (fetches the terminal list from `PUBLIC_API_BASE` if reachable, else uses `src/data/sfbay-terminals.json`) |
| `npm run preview`                 | Serve `dist/` with `wrangler dev`, including `_headers` and the 404 page                                                             |
| `npm run lint` / `npm run format` | ESLint + Prettier check / fix                                                                                                        |
| `npm run check`                   | `astro check`                                                                                                                        |
| `npm test`                        | Vitest: shared golden fixtures + client modules                                                                                      |
| `npm run test:e2e`                | Playwright (Chromium), mocked API, fixed clock                                                                                       |
| `npm run screenshots`             | Regenerate `docs/screenshots/web/` (16:48 PT, Mon 2026-12-07)                                                                        |
| `npm run size`                    | Client JS/CSS sizes (raw, gzip, brotli) after a build                                                                                |

First time with Playwright: `npx playwright install chromium`.

`test:e2e` and `screenshots` rebuild `dist/` with
`PUBLIC_API_BASE=https://api.whenboat.test`; run `npm run build` again
before previewing or deploying.

## Deploy (owner)

`wrangler.jsonc` defines `staging` and `production` environments; the
Worker names and the production custom domain are placeholders to set.
Build with the target API first:

```bash
PUBLIC_API_BASE=https://api.whenboat.example PUBLIC_SITE_URL=https://whenboat.example npm run deploy:production
```

The CSP's `connect-src` is generated from `PUBLIC_API_BASE` at build time.
