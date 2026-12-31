# The web product

The web product is three Astro sites, the TypeScript engine that Swift's and Kotlin's follow, and the `whenboat` package for AI
assistants. Read this page, then the guide of the folder you are changing. Where the board and whenboat.com show an answer, with
the engine inputs and tests, is in [surfaces.md](../docs/surfaces.md). To change behavior on every platform, follow
[add-a-feature.md](../docs/guides/add-a-feature.md).

## What is built here

| What                                         | Source                                   | Built and served by                              | Detail                                   |
| -------------------------------------------- | ---------------------------------------- | ------------------------------------------------ | ---------------------------------------- |
| whenboat.app, the departure board            | `src/`, `public/`, `worker/`             | `astro.config.mjs`, `wrangler.jsonc`             | [web.md](../docs/platforms/web.md)       |
| whenboat.com, the marketing site             | [`site/`](site/AGENTS.md), `migrations/` | `astro.site.config.mjs`, `wrangler.site.jsonc`   | [site.md](../docs/marketing/site.md)     |
| admin.whenboat.com, the operator's dashboard | [`admin/`](admin/AGENTS.md)              | `astro.admin.config.mjs`, `wrangler.admin.jsonc` | [admin.md](../docs/platforms/admin.md)   |
| The `whenboat` command and mcp.whenboat.app  | [`agent/`](agent/AGENTS.md)              | `agent/build.mjs`, `wrangler.mcp.jsonc`          | [agents.md](../docs/platforms/agents.md) |

Each site is static files on Cloudflare Workers Static Assets. A Worker runs for a few paths only: `/tiles/*` on the board,
`/api/*` on whenboat.com and the dashboard.

## Where things are

The board is spread over `src/`. Its HTML is in [`src/components/`](src/components/AGENTS.md), what runs in the browser in
[`src/lib/client/`](src/lib/client/AGENTS.md), and every answer and its words in
[`src/lib/engine/`](src/lib/engine/AGENTS.md). Browser tests are in [`e2e/`](e2e/AGENTS.md). These folders have no guide of
their own:

- `src/pages/`: the addresses of whenboat.app, with the legal and help pages in Markdown. Astro publishes every Markdown file
  there as a page, so a guide never goes in it, in `site/pages/` or in `admin/pages/`.
- `src/layouts/` and `src/styles/`: the frame of a page, and the CSS. `tokens.css` has the colors.
- `src/lib/build/`: what the static HTML needs at build time, such as the terminals in the pickers and the operators' credits.
- `src/lib/rules/`: the rules the apps can download, bundled from the engine ([content packs](../docs/domain/content-packs.md#the-rules)).
- `src/data/`: small JSON files kept equal to the service's (below), the domains and the store links.
- `worker/`: serves the 3D map's closest tiles from R2.
- `test/`: Vitest for the engine, the client modules, the agent package and the board's Worker.
- `brand/`: the source of the icons, the sound, the boats and the 3D Bay.

## Commands

Node 24.22.3 comes from mise. Run these inside `web/`. More are in [README.md](README.md).

- `npm ci`: install. npm 11 runs only the install scripts `allowScripts` lists; approve a new one with
  `npm install-scripts approve <pkg>`, and only if it is needed.
- `npm run dev`: the board against the service's dev server (`PUBLIC_API_BASE`).
- `npm run lint`: ESLint (type-aware typescript-eslint, astro, jsx-a11y) and `prettier --check`. `npm run format` fixes both.
  CI runs lint first.
- `npm run check`: `astro check`, the types of `.astro` and `.ts` files, for all three sites.
- `npm test`: Vitest on the engine's golden fixtures (`../service/fixtures`), the client modules, the agent package, and the
  tests in `site/test` and `admin/test`.
- `npm run build`: all three sites, into `dist/`, `dist-site/` and `dist-admin/`. `npm run size` reports the board's JS and CSS.
- `npm run rules`: bundles `src/lib/rules` into `service/content/rules.js`. Run it after a change to one of those rules.
- `npm run test:e2e`, `test:site`, `test:admin`: Playwright on each site. `BOARD_PORT=…`, `SITE_PORT=…` and `ADMIN_PORT=…`
  move their servers.
- `npm run screenshots`: writes `../docs/screenshots/web/*.png`. It is a Playwright project with its own assertions and CI
  runs it, so run it after any board change ([how](e2e/AGENTS.md#screenshots)).
- `../.agents/skills/whenboat-verify/scripts/verify.sh web` runs what CI runs: lint, check, `npm test`, build, `test:e2e`, the
  screenshots project, `test:site` and `test:admin`. `FAST=1` skips the build and the Playwright runs.

## Words

- Every answer a rider reads comes from `src/lib/engine`. Never rephrase one in UI code.
- The one exception is advisory text (header and description). It is the owner's, shown verbatim and always attributed
  `WhenBoat advisory`.
- Advisories are a banner only, never an input to the answer, the rows or the alert.
- UI code never names an operator itself. The names come from the timetable
  ([several operators](src/lib/engine/AGENTS.md#several-operators)).
- Never invent data. Expired, unverified and offline states stay honest.
- The board's own words are in `src/lib/client/ui-strings.ts` and whenboat.com's in `site/i18n/strings/`, each in every
  language. The legal and support pages stay English ([localization.md](../docs/localization.md)).
- Pages for riders, such as `/support`, quote only what the board shows.

## Privacy and network

- Every network call the board makes has a row in [inventory.md](../docs/privacy/inventory.md). `e2e/privacy.spec.ts` fails on
  any that doesn't.
- Nothing about a rider goes in a URL ([what a link carries](src/lib/client/AGENTS.md#storage-and-links)).
- Nothing loads from another party's origin at run time: no scripts, fonts or CDNs. The board's libraries (Three.js, 3D Tiles
  Renderer, MapLibre and PMTiles) are bundled, served from its own origin and loaded with the maps.
- No inline scripts, `<style>` or `style=` attributes: each site's Content Security Policy blocks them. Astro is set to
  emit external files. The board's policy also allows `'wasm-unsafe-eval'`, for the 3D map's tiles.
- Only the board may ask for location (`geolocation=(self)`). whenboat.com and the dashboard send `geolocation=()`.
- `public/_headers` holds the board's policy and security headers. The build puts the API's origin in place of
  `__API_ORIGIN__`. The other two sites have their own `_headers`.

## Generated and copied files

- Don't hand-edit `public/{favicon.svg,mark.svg,*.png,sounds/}` or the outputs in `brand/`. Run `node brand/sync-assets.mjs`.
- To change the 3D Bay, regenerate the models in `brand/bay`, raise `revision` in `tables.json` there and run `make assets`
  at the root. The docks, headings and boat models in `tables.json` are the board's and the apps'
  ([content packs](../docs/domain/content-packs.md)).
- `public/data/sfbay-snapshot.{deflate,json}` is the bundled real timetable, the same in every app. `make bundle-timetable`
  writes it. Never edit it. The board reads it only as a
  [last fallback](src/lib/client/AGENTS.md#storage-and-links).
- `src/data/sfbay-terminals.json` and `src/data/sfbay-driver-defaults.json` must match `../service/src/regions/sfbay.ts`. The
  service's `test/unit/driver-defaults.test.ts` checks the second, which must not deploy ahead of the apps' release.

## Look

- The design is calm v3 ([design](../docs/design/README.md), and the `whenboat-design` skill). Use the tokens in
  `src/styles/tokens.css`, never literal colors.
- Tailwind, React and shadcn/ui are for whenboat.com and the dashboard. The board's CSS and JavaScript never see them.

## Dependencies

- Pin new dependencies exactly, and keep `package-lock.json`.
- Name a library the board ships in `src/pages/licenses.md`. whenboat.com's build lists its own
  ([third-party notices](site/AGENTS.md#pages-and-notices)).

## Deploys

- `src/data/domains.json` holds the production addresses: `board` (whenboat.app), `site` (whenboat.com, where the board's
  legal links go through `legalUrl()`) and the API's.
- Merging a change under web.yml's paths into main deploys whenboat.app and whenboat.com once web CI passes
  (`.github/workflows/web-deploy.yml`, [checklist](../docs/release/checklist.md#automatic-deploys)). The dashboard isn't
  deployed by a merge.
