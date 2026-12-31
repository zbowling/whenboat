# web/ — agent notes

Astro static site + offline-first departure board, deployed to Cloudflare
Workers Static Assets. Architecture: `../docs/platforms/web.md`.

The board's and whenboat.com's surfaces (engine inputs, code, tests) are in `../docs/surfaces.md`; the TypeScript engine here is the
reference the Swift and Kotlin engines follow. Cross-surface recipe: `../docs/guides/add-a-feature.md`.

Live boats opens the [3D Bay](../docs/design/studies/bay/README.md)
when live reports arrive. Coordinate links, the 2D button and a failed
model load open MapLibre. Both maps share the tab's vessel reports.
Regenerate the models in `brand/bay`, raise `revision` in `tables.json` there
and run `make assets` at the root. The docks, headings and boat models in
`tables.json` are the board's and the apps'
([content packs](../docs/domain/content-packs.md)).

## Commands (Node 24.22.3 via mise; run inside `web/`)

- `npm ci` — install (npm 11 `allowScripts` gates install scripts; approve
  new ones with `npm install-scripts approve <pkg>` only if needed).
- `npm run lint` — ESLint (type-aware typescript-eslint, astro, jsx-a11y)
  and `prettier --check`. `npm run format` fixes both. CI runs lint first.
- `npm run check` — `astro check` (types for .astro and .ts).
- `npm test` — vitest: engine golden fixtures (`../service/fixtures`) +
  client modules.
- `npm run build` — static site in `dist/`. `npm run size` reports JS/CSS.
- `npm run rules` — bundles `src/lib/rules` into `service/content/rules.js`, the
  rules the apps can download; run it after a change to one of them.
- `npm run test:e2e` — Playwright; builds with a fake API host and serves
  `dist/` through `wrangler dev` (real `_headers`/404). API is mocked.
  Two projects: `e2e` (Chromium, every spec) and `webkit` (mobile WebKit,
  `iPhone 15`, `e2e/row-tap.spec.ts`: row taps, which can break in WebKit
  alone; rows don't use a button stretched with `::after`, as WebKit
  doesn't position against a `<tbody>`). Install both browsers first:
  `npx playwright install chromium webkit`.
- `npm run screenshots` — writes `../docs/screenshots/web/*.png`. It is a
  Playwright project with its own assertions and CI runs it, so run it (or
  `verify.sh web`, which does, with `SCREENSHOT_DIR` set to a temp folder so
  the checked-in PNGs stay as they are) after any board change.
- `npm run test:admin` — Playwright on the operator's dashboard (`admin/`,
  [docs](../docs/platforms/admin.md)): its page on sample answers. Its Worker
  is tested by `npm test`. It gets everything from the admin API and has no
  other binding. `ADMIN_PORT=…` moves its server.
- `npm run dev` — against the service dev server (`PUBLIC_API_BASE`).
- `../.agents/skills/whenboat-verify/scripts/verify.sh web` runs what CI
  runs: lint, check, `npm test`, build, `test:e2e`, the screenshots project
  and the whenboat.com `test:site` (`FAST=1` skips the build and the
  Playwright runs). CI runs on Linux, where Helvetica resolves to another
  font with other widths: a spec never pins a count of wrapped lines that
  the font decides.
  `BOARD_PORT=…` and `SITE_PORT=…` move the two Playwright servers.

## Rules

- Language (`../docs/localization.md`, "App and page chrome"): every engine call
  passes `uiLang()` (`src/lib/client/i18n.ts`), and the board's own words
  come from `src/lib/client/ui-strings.ts` through `ui()` (static HTML:
  English plus a `data-i18n`/`data-i18n-{attr}` key; `engine:` keys name
  an engine string). A new word goes into every language's table
  (`test/ui-strings.test.ts` checks keys and placeholders). The choice is
  `wb:lang` in localStorage only. Legal pages stay English.
- Rider-facing answer strings come only from `src/lib/engine`. Don't
  rephrase them in UI code. The one exception is advisory text (header,
  description): owner-written text, shown verbatim and always attributed
  `WhenBoat advisory`. Advisories are a banner only, never an input to
  the answer, rows or alert. Engine behavior is pinned by the golden
  fixtures; formatting-only edits are fine, semantic edits are not.
- Never invent data. Expired / unverified / offline states must stay honest.
- Preferences live only in localStorage. URLs carry `from`/`to`, or a
  boat with `to`/`due` (docs/flows/share-a-boat.md), and nothing else.
  Saved terminal ids are read through `retired[].replacedBy`
  (`resolveId` in `main.ts`) everywhere, `planFor`, the armed alert's
  own terminals and an open reminder sheet's (re-read before each
  `compute()`) included.
- `render()` also redraws an open reminder sheet (`sheet.update()`): it
  is worked out from the live clock, data and fix, never once when it
  opens. Anything new the sheet shows must come from `update()`. A redraw
  that disables the focused `Set leave alert` moves the focus to the first
  offered boat (else Close), and a delivered alert clears the sheet's
  `Boat horn set for …` line (`alertChanged` on every delivery).
- The commute model (`../docs/domain/commute-model.md`;
  `../docs/platforms/web.md` "Preferences and URLs"; not checked on real
  devices): no saved commutes. The trip on screen is the
  engine's `chooseTrip` (run on a show, a tap, a new located terminal or
  new data, never on a tick or a setting), its caption and `tripAnnouncement` are the
  engine's, and a flip, a picker, a share link or a notification click is
  a pick that always wins (`wb:pick`). Every plan is the engine's
  `commutePlan` (usual time, pace, `Arrive early`, the line, location);
  never add minutes in UI code, and never show a later leave-by than the
  usual time gives. Settings acts and saves at once (no Save or Cancel).
  Device data is `wb:trips`, `wb:pick`, `wb:asked`, `wb:hint` (`client/trips.ts`)
  and `wb:route`, the last trip picked (`client/route.ts`): tolerant reads,
  never in a URL or request. `Trips WhenBoat remembers` shows the trips and
  the pick in words, and `Forget my trips` erases them and the last trip. Old
  preferences migrate once through `tripFromCommutes`
  (`loadMigrated`/`applyMigration`); the old `commutes` stay in `wb:prefs`
  untouched for one release. Nothing is written at load (`prefsFirst`).
- Location (`Use my location`; `../docs/platforms/web.md` "From where you
  are"): the position, bands and holds live only in `HereSession`'s memory
  (`here-session.ts`, `here.ts`), never in storage, a cache, a cookie, the
  URL, the history, the console or a request, and no request is made or
  chosen by position (`test/location.test.ts` source check,
  `e2e/privacy.spec.ts`). What is kept from location is only what the
  memory list shows (`near`, the pick's `at`, `est`). Two exceptions, both in
  the inventory: `More exact times`, off until the rider says yes, sends and
  keeps points rounded to about 50 m (`router.ts`, `exact.ts`), and the Live
  boats maps load the tiles around the closest dock. Only a tap (the ask
  card, the quiet `Use my location`, the Settings switch or button,
  `Closest to me`) may raise the browser's prompt (call
  `getCurrentPosition` synchronously in the tap); every other fix needs
  the board visible, the ask answered and the Permissions API `granted`,
  read again just before it asks. `render()` only reads the state;
  `here.settle()` after drawing starts fixes; call `here.quiet()` before a
  render that mustn't be a trigger (another tab's `storage` event, a
  notification click). A refusal is never commented on; the fallback line
  (`#loc-note`) shows only after the rider's own tap. Screen readers hear
  the engine's spoken forms (`#foot-heard`, the sheet caption, row
  buttons), never the shown `·`, `+` or `©`. All browser location goes
  through the `LocationProvider` in `location.ts`. No fix when the loaded
  table lists no terminals, except the tap's one call while the grant
  isn't `granted` (the only way a browser asks).
  whenboat.com never asks (`geolocation=()`); the board's
  `_headers` say `geolocation=(self)`. Bike (`Getting there` → Bike) is the
  same estimate from the table's optional bike layer: the engine picks the
  band and words it (`16 min bike ride from here`,
  `can't bike there in time`); no bike layer means the usual time, never a
  walk or drive figure.
- The journey line (`../docs/platforms/web.md` "The journey line"): the
  engine's `youLine` above FROM, drawn by `drawJourney` from the answer's
  `travelBasis` and `TripHere.journey` (`HereState.journey`: journey.ts
  `youLocation` on the current fix, near.ts `journeyCrowMm` to FROM,
  `hereBand`, `atTo`, and the last instant it counts).
  Never compute a distance or a leg in UI code. `#you` and the dots fading
  out after TO are `aria-hidden`; FROM is described by `#you-heard`.
- The mode row (`#modes`, `../docs/design/mode-picker.md`; web.md "The
  mode row"): Settings' `Getting there` as four glyphs between the journey line and FROM
  (Walk, Bike, Drive, Custom time; `Walk or drive` was removed in
  1.1 and `wb:prefs` schema 9 turns a stored `auto` into Drive at each
  terminal the rider drove to and the default walk), remembered per
  terminal (`terminals[FROM].gettingThere`, read through `terminalSide` →
  the engine's `gettingThereFor`),
  shown exactly when `locationInUse` (`settings-ui.ts`) says Settings shows
  it. A tap is Settings' own write for the trip's FROM (`chooseMode` → `setWay`); never a
  separate setting, never words of its own (the engine's labels, visually
  hidden, with `data-i18n="engine:gettingThere.{id}.label"`; the toolbar's
  name is `settings.gettingThere` through `data-i18n-aria-label`). A new `GETTING_THERE` choice needs a glyph in `GLYPHS`
  (`src/lib/build/mode-glyphs.ts`).
- Directions to the FROM terminal (`../docs/design/directions.md`, "Web
  board"; `../docs/platforms/web.md` "Directions to the terminal"): one
  `<a id="directions">` moved by `drawDirections` between the end of the
  journey line and the FROM name, its `href` always the engine's
  `directionsLink` (`directions-ui.ts` `directionsTarget`), `target="_blank"`
  and `rel="noopener noreferrer"`, no script on the click. The app is the
  engine's `webDirectionsApp` from `prefs.directionsApp` and the user agent,
  read in the page and never sent. No point in the travel table: no link,
  and nothing says why. Never on the answer panel, the rows, the sheet or
  an alert.
- No route counts in v1: `TELEMETRY_AVAILABLE` (`src/lib/config.ts`) is
  off, so the board never calls `/v1/telemetry`, keeps no once-a-day log
  and builds no Settings switch or copy about them (`test/client.test.ts`
  pins the flag; `e2e/data.spec.ts` checks no request and no switch). If
  they come back they are opt-in only (`Prefs.telemetry` defaults off;
  `wb:prefs` schema 3 turned every earlier value off), and the privacy
  policy, the inventory and the store answers change first.
- Connections (`../docs/domain/connections.md`, the water shuttle towards
  Oakland): the engine's line and note go in the full timetable only
  (`timetableConnections` in `model.ts`). The rules are `CONNECTION_RULES`
  in `src/lib/config.ts`, pinned to the
  fixtures' `config`. They never appear on `#rows`, the answer, the
  reminder sheet or an alert. The shown line is `aria-hidden`; it is heard
  in the row button's label, or from a `.vh` span in a row with no button
  (`../docs/platforms/web.md` "Connections in the timetable").
- The timetable beside the answer (from 720 px, `client/tt-scroll.ts`) is
  its own scroll area. It opens with the next boat centred and keeps it
  there until the rider scrolls; only a new trip moves it after that, and
  a tick never does. On a phone, `Full timetable` lands on the next boat.
  It is display only. Rules and tests: `../docs/platforms/web.md` "The
  timetable beside the answer".
- Arrivals (`../docs/domain/commute-model.md` section 4): each row shows
  the engine's `tableCells` in a table with column heads
  (`../docs/design/components.md` "Rows"), with the arrival heard
  as `arrivalSpoken` in the row button or a `.vh` span straight after the
  words. The
  answer's `departed` is one row above the main rows until its timetable
  arrival (`departedRow` in `model.ts`). Never in the panel, the sheet or
  an alert (`../docs/platforms/web.md` "Arrivals on the rows and the
  timetable").
- Driver defaults (`../docs/domain/travel-time.md` "Driver defaults";
  `../docs/platforms/web.md` "Driver defaults"): every plan
  is the engine's `commutePlan`, which `main.ts` gives the from-terminal's
  boarding-line windows (`planLine`); the engine alone decides whether the
  answer's sailing is in one and words the footnote's note (`boarding line
may be long at this time`). A window adds no minutes. Never add or word
  the line in UI code, and never give it a control.
  `src/data/sfbay-driver-defaults.json` must match
  `../service/src/regions/sfbay.ts` (the service's
  `test/unit/driver-defaults.test.ts`); it is why a typed drive has the
  line with the location switch off, and it must not deploy ahead of the
  apps' release. There is no parking control.
- Every network call the board makes has a row in
  `../docs/privacy/inventory.md`; `e2e/privacy.spec.ts` fails on any that
  doesn't. Rider pages (`/support`) quote only what the board shows.
- No inline scripts or styles (CSP is `'self'`); Astro is set to emit
  external files. No third-party runtime code, fonts or CDNs.
- No per-second timers: recompute at `nextTextChange` (one setTimeout).
  The track's `requestAnimationFrame` loop is the one exception: it never
  feeds a decision and runs only while something moves (under Reduce
  Motion, in a hidden tab and with Wave motion off, only for a step, a
  fade or a slide, never for the ambient).
- The track is SVG attributes and classes only (no `style=`, no
  `el.style`). Its drawing, caption and label are `aria-hidden`; its boats
  and buoy are the engine's group (`groupLabel`) of `rect role="button"`
  elements labelled with the marks' `spoken` sentences, one tab stop. Every
  word on it (captions, sentences, the group's name, `Likely boarding`) is
  the engine's; never rephrase or join them beyond the layout's dot.
- Text via `textContent` only; DOM lookups via `$(id, Type)` in `dom.ts`.
- Don't hand-edit `public/{favicon.svg,mark.svg,*.png,sounds/}` or
  `brand/` outputs; run `node brand/sync-assets.mjs`.
- `src/data/sfbay-terminals.json` must match `../service/src/regions/sfbay.ts`.
- `public/data/sfbay-snapshot.{deflate,json}` is the bundled real timetable,
  generated by `make bundle-timetable` (identical in every app). Never edit
  it; it is only read when the cache can't cover today and the API failed
  or hasn't answered within 2 s.
- Design is calm v3 (`../docs/design/`, `whenboat-design` skill): use the
  tokens in `src/styles/tokens.css`, never literal colors.
- Pin new dependencies exactly and keep `package-lock.json`.

## Layout

- On the board, `main.ts` shows short terminal names in the route.
  The native selects keep the full names. In `board.css`, captions and
  narrow layouts put the labels above the names.

- `src/pages/` — `index.astro` (board), legal/help `.md` pages, `apps`, `404`.
- `src/lib/engine/` — shared leave-time engine (pure). `computeAnswer`
  also returns the spoken sentence, the footnote segments and the row
  status words (pinned by every scenario); `model.ts` takes the row words
  (`rowStatus`) and the footnote plan (`footnotePlan`) from it. It takes an
  optional `here` (location), which the board passes from page memory
  while `Use my location` is on; `commute.ts` builds the commute model's
  plan (`commutePlan`) and the move from saved commutes
  (`tripFromCommutes`) on `trip.ts`, `near.ts` and `pace.ts` (pinned by
  the `commute-*` fixture tests; `commute.ts` itself by hand-worked tests
  only, see web.md "Not verified");
  `travel.ts` is the travel table lookup, band labels and hold (pinned by
  `../service/fixtures/travel/cases.json`). `track.ts` is the answer panel's
  track: `continuum()` and `continuumLayout()`, the stable rail
  (`docs/design/track-continuum.md`, owner-approved; pinned by
  `../service/fixtures/track/continuum.json` in
  `test/track-continuum.test.ts`), and today's `track()` (pinned by
  `track/cases.json`), which still gives the boarding label and its
  sentence. The rail is drawn on the panel's foot by `client/track-foot.ts`
  from the pure motion model `client/track-motion.ts` (`RailScene`, pinned
  to `continuum.json` `motion` in `test/track-motion.test.ts`;
  `../docs/platforms/web.md` "The track"). `live.ts` is the Live Activity's content (`liveContent`,
  spec `docs/domain/live-activity.md`; pinned by
  `../service/fixtures/live/cases.json` in `test/live.test.ts`): the
  reference the apps' engines follow; the web shows nothing from it. Also
  `labels.ts` (`dateLine`, `alternativeLabel`, `rowDay`: a date with
  nothing to list, an offered sailing, the day under another day's row;
  pinned by `../service/fixtures/labels/cases.json`), `reminder.ts`
  (`planReminder`, `reconcile` with a renamed trip's `rekey`, `deliver`,
  pinned by `../service/fixtures/reminders/cases.json`, with the sheet's
  `sheetAccessMinutes` and `remindTarget`; `sameSailing` and
  `sheetUnlisted` for an open sheet, `removalHolds` for a removal notice,
  and `sheetCannotLine`, the sheet's line for a boat the board
  says can't be reached, checked by `test/engine.test.ts`) and `advisory.ts` (which
  advisory banner a view shows; pinned by
  `../service/fixtures/advisories/cases.json`) and `connections.ts`
  (`connections`, `connectionText`, `CONNECTIONS_NOTE`; pinned by
  `../service/fixtures/connections/cases.json`).
- `src/lib/client/` — board runtime: `main.ts` (orchestration, scheduler),
  `sync.ts` (the timetable sync: which day files to ask for, what a 404
  means, retry backoff and `Retry-After`; `test/sync.test.ts`),
  `cache.ts` (offline cache; `activeCatalog`: the terminal catalog of the
  version that answers today, read before every render), `snapshot.ts`
  (bundled-timetable fallback),
  `api.ts`, `prefs.ts` (schema 9 + migration), `trips.ts` (the trip
  memory, the pick, the ask, and the memory list's words),
  `route.ts` (share links), `alert.ts` + `reminder-ui.ts` (foreground
  alert), `settings-ui.ts`, `telemetry.ts` (route counts, behind
  `TELEMETRY_AVAILABLE`: off in v1), `model.ts` (view model),
  `rows-ui.ts` (the main table's and the timetable's rows, from it),
  `advisories.ts` (the `/alerts` feed and device-only dismissals),
  `notices-ui.ts` (the advisory banner and the notices sheet),
  `driver-defaults.ts` (each terminal's usual parking and boarding-line
  windows, bundled),
  `location.ts` (the `LocationProvider` interface, the browser's
  Geolocation API and the adapter to the engine's Fix), `here.ts` (the
  immutable in-memory location state), `here-session.ts` (when a fix is
  taken; the table; the re-fix timer), `travel-table.ts`
  (`/data/sfbay-travel.deflate`: with the switch on, and once per page load
  for the directions link, one shared load, `loadTravel` in `main.ts`),
  `directions-ui.ts` (the directions link's markup and Settings' Automatic,
  from the engine's `directions.ts`), `journey-ui.ts` (the journey line above
  FROM, and where the directions link sits).
- `src/lib/build/terminals.ts` — build-time route pickers.
- `e2e/support/` — mock API + synthetic data derived from service fixtures.
- `public/_headers` — CSP and security headers (`__API_ORIGIN__` is
  substituted at build). `wrangler.jsonc` — deploy config. Merging a
  change under web.yml's paths into main deploys both whenboat.app and
  whenboat.com once web CI passes (`.github/workflows/web-deploy.yml`,
  [checklist](../docs/release/checklist.md#automatic-deploys)).
  `src/data/domains.json` — production domains: the board (`board`,
  whenboat.app), the marketing/legal site (`site`, whenboat.com; the board's
  legal links go there via `legalUrl()`), the API.

## whenboat.com: the marketing site (`site/`)

A second Astro build in this product (`astro.site.config.mjs`, srcDir
`site/`, output `dist-site/`, Worker `wrangler.site.jsonc`). Detail:
`../docs/marketing/site.md`.

- Commands: `npm run dev:site` (:4322), `build:site`, `preview:site`,
  `check:site`, `test:site` (Playwright, `site/e2e`; `SITE_PORT=…` moves it
  off 8792), `screenshots:site` (`../docs/screenshots/site/`).
  `npm run build` and `npm run check` run both builds; `npm test` includes
  `site/test`.
- Tailwind v4, React and shadcn/ui (Button, Separator, a native Switch) load
  in this build only. Colors come from `src/styles/tokens.css` via
  `@theme inline`; Tailwind's default palette is switched off. The board's
  CSS and JS never see them.
- The hero clock (`site/components/clock/`) is the one React island. It
  imports the real engine and `src/lib/client/{model,cache,snapshot}.ts`
  through `site/lib/clock.ts`; never reimplement a rule there. It is drawn
  as the app's screen inside a CSS phone (steppers and switch under it). It
  is server-rendered at a pinned weekday derived from the bundled snapshot
  (`pickPin`), labelled `Example: …`, and hydrated by `mount.tsx` from a
  bundled `<script>`; once the timetable is in it runs on the visitor's
  real time (`realClock`, switch off). The weekday is opt-in. No
  `client:*` directives: they emit inline code, and the build fails on any
  inline script, `<style>` or `style=` (the CSP is `'self'`).
- The home page's pictures are real app screenshots imported from
  `../docs/screenshots/` (never copied into `web/`; a few are cut at build
  time by `site/scripts/crops.mjs` into the gitignored `site/assets/crops/`),
  drawn in CSS devices (`site/components/Device.astro`, `Shot.astro`: AVIF +
  WebP, lazy, a dark capture for dark mode where there is one). The Mac's
  window (`docs/screenshots/mac/`, a real capture) hangs from a drawn
  menu bar (`kind="menubar"`: only the site's mark and the capture's clock). The widgets
  and the Live Activity sit on the page as themselves. Only the chosen
  design, never `docs/design/studies/`; no design page. The sources are
  pinned by hash in `site/e2e/screens.spec.ts`: after a recapture, re-check
  each alt text, caption and crop, then update the hash.
- `/privacy`, `/terms`, `/licenses`, `/support` render `src/pages/*.md`
  through the `legal` content collection (`site/content.config.ts`): edit
  the Markdown once, both sites change.
- `/assistants` (`site/pages/assistants.astro`, English only, linked from
  the footer) describes the MCP server and the npm package. Its server URL
  and tool list come from `site/lib/assistants.ts`, which reads the agent's
  own `TOOLS`; the card images are `docs/screenshots/agents/`.
- The open-source block and the author's note link `SOURCE_URL` (default:
  the public GitHub repository); `SHOW_OSS=false` hides the block. SEO
  (Open Graph card, JSON-LD on the home page, `/sitemap.xml`, the icon
  set): `site/lib/seo.ts`, `../docs/marketing/site.md`. Keep the site free of analytics, cookies and
  third-party requests (`site/e2e/csp.spec.ts` checks).
- Store links (`site/lib/stores.ts`, `site/components/StoreBadges.astro`,
  words in `site/i18n/strings/<lang>.ts` `stores`): Apple's and Google's
  own badges in the page's language (`site/public/badges/`, never redrawn
  or recolored), linking both apps on both stores; the Smart App Banner
  in `layouts/Site.astro` (`SMART_BANNER`). Where each file comes from:
  `../docs/marketing/site.md#store-badges`.
- Third-party code the site ships is listed by the build, never by hand:
  `site/scripts/third-party.mjs` writes `/third-party-notices.txt` (each
  package's notice and license text) from Rolldown's module list, and the
  libraries' `@license` banners stay in the JS. `src/pages/licenses.md`
  links to that file and doesn't repeat the list. The board has no such file:
  name a library it ships in `src/pages/licenses.md`. Copied shadcn/ui code keeps its license in
  `site/components/ui/LICENSE.txt`.
- The private beta sign-up (`../docs/marketing/beta-signup.md`): the
  site's one Worker script, `site/worker/` (`index.ts` wiring, `beta.ts`
  routes, `store.ts` D1, `email.ts` the only sender, `message.ts` the
  emails, also imported by the `site/scripts/beta-*.mjs` CLIs, so it
  stays import-free and uses `.ts` import paths). It runs only for `/api/*`
  (`run_worker_first`); pages stay static. The form works without JS
  (`site/lib/beta-form.ts` enhances it); CSP `form-action 'self'`. Store
  only the form's fields, never an IP, user agent or referrer, and log no
  address. A missing or failing email binding still stores the sign-up.
  A repeat sign-up never clears an unsubscribe or turns updates on (the
  form proves nothing about who typed the address). `BETA_FROM` and
  `allowed_sender_addresses` change together. `preview:site` applies the
  local migration; `dev:site` has no `/api`.
  Bindings change in `wrangler.site.jsonc`, then `npm run types:site`
  (`site/worker/worker-configuration.d.ts`, checked by `tsc -p
site/worker` in `check:site`). `test:site` applies `web/migrations/` to a
  local D1 and runs the real Worker (the email binding is simulated
  locally and sends nothing). The privacy policy's "Beta sign-up" section
  and `../docs/privacy/inventory.md` change with it.
- Languages (`../docs/localization.md`): the home page, the beta pages and
  the 404 exist in English at the root and under `/es`, `/zh-hant`,
  `/zh-hans`, `/tl`, `/vi`. Each page is a view in `site/views/` taking
  `lang`; `site/pages/` holds a thin English page and its
  `site/pages/[lang]/` twin. Words live only in `site/i18n/strings/<lang>.ts`
  (English is the source; add a key there first, then in every language;
  `site/test/i18n.test.ts` checks the keys, links and untranslated names).
  The language list is `LOCALIZED` in `site/worker/beta.ts`. Legal pages
  stay English. The beta forms carry `?lang=` in their action (never
  stored); the emails stay English.
- The clock's buttons and switch are inert but undimmed until the timetable
  is in; the route `<select>`s are invisible overlays on the names and must
  stay `opacity: 0` in every state (`clock.spec.ts` checks no-JS, loading,
  failed and ready).

## Agents: the CLI, skill and MCP server (`agent/`)

The `whenboat` npm package and the hosted MCP server (Worker
`wrangler.mcp.jsonc`, `mcp.whenboat.app`) for AI assistants. Detail:
`../docs/platforms/agents.md`.

- Commands: `npm run build:agent` (esbuild → `agent/dist/`, bundled
  snapshot beside it; released by `npm-release.yml`,
  `../docs/release/npm.md`), `npm run dev:mcp`
  (`wrangler dev`, production API by default). Tests: `test/agent.test.ts`
  in `npm test`.
- `agent/src/core.ts` runs the board's engine and view model only; every
  answer word is the engine's. `render.ts` adds layout, never words. A new
  field comes from an engine or model function, never from agent code.
- Stateless and silent: no session, no storage, no logging of arguments.
  Its requests are rows in `../docs/privacy/inventory.md`.
- The answer card (`agent/src/ui.ts`) has no network and draws with
  `textContent` only; it links only to `https://whenboat.app/`, and asks
  again only through the host (`tools/call`), never by itself.
- Every tool keeps `title`, `readOnlyHint`, `destructiveHint`,
  `idempotentHint` and `openWorldHint` (the connector directories check
  them; the test does too).
- `agent/package.json`'s version and `agent/src/version.ts` change together.

## Gotchas

- Tests pause the fake clock at exactly 16:48:00.000; one millisecond later
  the board correctly reads "Leave here in 11 min" (the count floors).
- axe needs real timers: call `page.clock.resume()` before analyzing.
- Headless Chromium reports `Notification.permission` as "denied"; tests stub it.

## Several operators

One region can hold several operators' boats (Golden Gate Ferry beside San
Francisco Bay Ferry). The rules are the engine's, pinned by
`service/fixtures/operators/cases.json`
([leave-time.md](../docs/domain/leave-time.md#several-operators)): the board
builder takes the catalog's terminals (their `operators` and `destinations`)
and the manifest's `schedule.operators`; the footnote's operator words are
`operatorLine` (`Golden Gate Ferry timetable`, `… usual schedule` on a
carried-forward date); operator alerts show only on a pair with a realtime
operator (`operatorAlerts`); a location estimate is used only to the gates
the travel table holds (`locationApplies`; otherwise the usual time, as
for a terminal with no table). UI code never names an operator
itself. Settings → About lists each operator's last date with
`operatorRanges`. The static credits (footer, About, noscript, whenboat.com's
footer) come from the bundled manifest (`src/lib/build/operators.ts`); the
live manifest replaces them. UI tests on real two-operator data:
`e2e/operators.spec.ts` (`e2e/support/two-operators.ts`).
