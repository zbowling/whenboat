# web/ — agent notes

Astro static site + offline-first departure board, deployed to Cloudflare
Workers Static Assets. Architecture: `../docs/platforms/web.md`.

## Commands (Node 24.22.3 via mise; run inside `web/`)

- `npm ci` — install (npm 11 `allowScripts` gates install scripts; approve
  new ones with `npm install-scripts approve <pkg>` only if truly needed).
- `npm run lint` — ESLint (type-aware typescript-eslint, astro, jsx-a11y)
  and `prettier --check`. `npm run format` fixes both. CI runs lint first.
- `npm run check` — `astro check` (types for .astro and .ts).
- `npm test` — vitest: engine golden fixtures (`../service/fixtures`) +
  client modules.
- `npm run build` — static site in `dist/`. `npm run size` reports JS/CSS.
- `npm run test:e2e` — Playwright; builds with a fake API host and serves
  `dist/` through `wrangler dev` (real `_headers`/404). API is mocked.
- `npm run screenshots` — writes `../docs/screenshots/web/*.png`.
- `npm run dev` — against the service dev server (`PUBLIC_API_BASE`).

## Rules

- Rider-facing answer strings come only from `src/lib/engine`. Don't
  rephrase them in UI code. Engine behavior is pinned by the golden
  fixtures; formatting-only edits are fine, semantic edits are not.
- Never invent data. Expired / unverified / offline states must stay honest.
- Preferences live only in localStorage. URLs carry `from`/`to` only.
- No inline scripts or styles (CSP is `'self'`); Astro is set to emit
  external files. No third-party runtime code, fonts or CDNs.
- No per-second timers: recompute at `nextTextChange` (one setTimeout).
- Text via `textContent` only; DOM lookups via `$(id, Type)` in `dom.ts`.
- Don't hand-edit `public/{favicon.svg,mark.svg,*.png,sounds/}` or
  `brand/` outputs; run `node brand/sync-assets.mjs`.
- `src/data/sfbay-terminals.json` must match `../service/src/regions/sfbay.ts`.
- Pin new dependencies exactly and keep `package-lock.json`.

## Layout

- `src/pages/` — `index.astro` (board), legal/help `.md` pages, `apps`, `404`.
- `src/lib/engine/` — shared leave-time engine (pure).
- `src/lib/client/` — board runtime: `main.ts` (orchestration, scheduler),
  `cache.ts` (offline cache), `api.ts`, `prefs.ts` (schema + migration),
  `route.ts` (share links), `alert.ts` + `reminder-ui.ts` (foreground
  alert), `settings-ui.ts`, `telemetry.ts`, `model.ts` (view model).
- `src/lib/build/terminals.ts` — build-time route pickers.
- `e2e/support/` — mock API + synthetic data derived from service fixtures.
- `public/_headers` — CSP and security headers (`__API_ORIGIN__` is
  substituted at build). `wrangler.jsonc` — deploy config.

## Gotchas

- Tests pause the fake clock at exactly 16:48:00.000; one millisecond later
  the board correctly reads "Leave in 11 min" (the count floors).
- axe needs real timers: call `page.clock.resume()` before analyzing.
- Headless Chromium reports `Notification.permission` as "denied"; tests stub it.
