# whenboat.com: the marketing site

The built version of study A, "Quiet billboard"
([renders](../design/studies/marketing/), source
`web/brand/studies/marketing/a-quiet-billboard.html`), with the copy from
[pitch.md](pitch.md). It lives in the web product as a second Astro build next
to the board. The board is whenboat.app (`web/astro.config.mjs`,
`web/wrangler.jsonc`) and the marketing site is whenboat.com
(`web/astro.site.config.mjs`, `web/wrangler.site.jsonc`).

Commands are in [`web/README.md`](../../web/README.md#whenboatcom-the-marketing-site).
Screenshots are in [`docs/screenshots/site/`](../screenshots/site/).

## Pages

| Path | Source | Notes |
|---|---|---|
| `/` | `web/site/pages/index.astro` | Static HTML apart from the hero clock (one React island) and the horn button (a few lines of bundled JS). |
| `/privacy`, `/terms`, `/licenses`, `/support` | `web/src/pages/*.md` via the `legal` content collection (`web/site/content.config.ts`) and `web/site/pages/[legal].astro` | The same Markdown files the board serves, rendered by the same Markdown pipeline. Typography comes from the board's `prose.css`. The content collection doesn't import the board's `Legal` layout or its CSS. |
| `/apps` | `web/site/public/_redirects` | 302 to `https://whenboat.app/apps`. The shared support page links there. |
| `/third-party-notices.txt` | Written by the build (`web/site/scripts/third-party.mjs`) | The copyright notice and license text of every library the page ships. See "Third-party notices" below. |
| 404 | `web/site/pages/404.astro` | Served via `not_found_handling: "404-page"`. It has no canonical link and asks not to be indexed (`noindex`). |

Every page's footer credits the operator in the board's own words,
`OPERATOR_ATTRIBUTION` from `web/src/lib/config.ts` ("Timetable data from
San Francisco Bay Ferry", the wording the service manifest publishes), linked
to the operator as the board's footer links it.

## The hero clock

`web/site/components/clock/` holds three pieces:

- `LeaveClock.tsx` is the island itself.
- `LeaveClock.astro` renders it on the server.
- `mount.tsx` hydrates it in the browser.

**Nothing is reimplemented.** `web/site/lib/clock.ts` builds the board with
`boardFromCache` (`src/lib/client/cache.ts`) over the bundled snapshot. It
uses `withSnapshot` (`src/lib/client/snapshot.ts`), the path whenboat.app
takes when it falls back to that file. `computeAnswer`
(`src/lib/engine/answer.ts`) gives the answer. `rowsFor`, `upcoming`,
`nextChange`, `caption`, `assumptions`, `headlineLayout`, `headlineParts`
and `splitDot` (`src/lib/client/model.ts`) do the rest.

`clock.ts` only turns those results into plain values for React. Every
string in the panel and rows is the engine's. The timetable is the real one:
`web/public/data/sfbay-snapshot.deflate`, served at
`/data/sfbay-snapshot.deflate` from this origin, fetched and inflated with
the board's own `loadSnapshot` (`DecompressionStream("deflate-raw")`).

1. **Build time.** The page reads the snapshot in Node
   (`site/lib/snapshot-node.ts`). It picks the pinned weekday with `pickPin`,
   as the study does. The pin falls on the first Monday–Friday in the
   timetable from the build day (`SITE_NOW`, default today). If no weekday
   follows (the timetable ends on a weekend, or the build day is past it),
   it falls on the nearest earlier weekday, so every build day gets a pin.
   `site/test/clock.test.ts` checks every day in and around the timetable,
   plus a copy cut to end on a Sunday. It is the first
   sailing after 5 PM on San Francisco Ferry Building → Alameda Seaplane
   whose "Leave in 12 min" moment comes after the previous boat has left. The
   engine must confirm that it really reads `Leave in 12 min` with no row
   mid-miss. For a build on 2026-12-07 the pin is Mon 5:53 PM, reading
   `Leave in 12 min` · `Leave by 6:05 · 6:25 ferry` ·
   `Next option: leave 6:55`, the same as the study. The island is rendered
   to HTML at that instant. Its props, including the view, go into
   `data-props`.
2. **First paint and no-JS visitors** get that answer, labelled. The time it
   uses ("Mon 5:53 PM") sits above the route. The switch reads "Show a weekday
   at 5:53 PM / Off uses the real time." A `<noscript>` line says: "Turn on
   JavaScript to try the clock, or open the web board." Until the timetable
   is in (and without JavaScript, or if it fails to load), the buttons and
   the switch are inert but drawn at full strength, not dimmed. The route
   `<select>`s are invisible overlays on the terminal names and stay
   invisible in every state, so each name is drawn once.
3. **Hydration.** `mount.tsx` is bundled by Vite to `/_astro/*.js` and
   loaded by a plain `<script>`. It calls `hydrateRoot` with the same props,
   so first paint and hydration agree. The island then fetches the snapshot,
   and from there every answer is computed in the browser. Each visitor
   action (route, flip, steppers, switch) recomputes from the engine.
4. **Clock.** `site/lib/clock-provider.ts` is the only place that reads the
   system clock. When pinned, the clock starts at the pin and moves in whole
   minutes. When off, it shows the real time. One `setTimeout` waits for the
   next moment anything shown can change. One polite live region speaks the
   new answer, only after a visitor action.
5. **Honesty.** A visitor outside Pacific time gets the engine's zone note.
   If the snapshot can't load, the clock stays on the labelled weekday and
   says so. If the timetable has run out at the real time, the engine says
   `Timetable expired`.

"Same timetable, same rules as the apps." sits under the clock, as the pitch
wrote it. It is true because of the two points above: the shared engine and
the real bundled timetable.

## CSP, with no inline code

The CSP is `script-src 'self'; style-src 'self'; connect-src 'self'` (see
`web/site/public/_headers`). It carries the same security headers as the
board, and only the API origin differs, because the site talks to no API.

- There are no `client:*` directives, because they inject an inline
  `<astro-island>` script and style. The island is mounted from a bundled
  script instead.
- `inlineStylesheets: "never"` and `assetsInlineLimit: 0` are set.
- shadcn's Switch is drawn on a native `role="switch"` button. When
  server-rendered, Radix's Switch adds a hidden checkbox with a `style`
  attribute, which the CSP blocks.
- `astro.site.config.mjs` fails the build if any page has an inline
  `<script>`, a `<style>`, a `style=` attribute or an `<astro-island>`.
  `site/e2e/csp.spec.ts` checks the same in the built files. It also checks
  the served header and that there are no violations while the clock runs.
  It checks that nothing third-party is requested, and that no cookies or
  storage are used.

## Third-party notices

The page sends open-source code to the browser, so the notices travel with
it. MIT asks for the copyright and permission notice in every copy, and
Apache-2.0 (class-variance-authority) asks for its license text.

- The libraries' own `/** @license … */` banners stay in the shipped
  JavaScript (`comments.legal` for the client build in
  `astro.site.config.mjs`). The minifier drops them by default.
- `web/site/scripts/third-party.mjs` writes `/third-party-notices.txt` at
  build time. A Vite plugin on the client build records which npm packages
  kept code in each chunk (Rolldown's module list, after tree-shaking). The
  build then follows each page's `<script src>` through its imports. Every
  package in a chunk a page loads goes in, plus Tailwind when its banner is
  in the CSS, and the shadcn/ui source copied into `site/components/ui/`
  (its MIT license is kept there as `LICENSE.txt`). For each one it writes
  the version, license, homepage, the files it ships in, and the package's
  own LICENSE text (and NOTICE, if any).
- Chunks no page loads are removed. Astro emits its React renderer for
  `client:*` islands, which this site never uses.
- Today the list is React, React DOM, Scheduler, Radix UI Slot and its
  Compose Refs helper, class-variance-authority, clsx, Tailwind CSS and
  shadcn/ui. Radix Separator isn't in it: it renders at build time and
  ships no code.
- `/licenses` (`web/src/pages/licenses.md`, "Code these websites send to
  your browser") names the same libraries and links to the file.
  `site/e2e/licenses.spec.ts` fails if a shipped package is missing from
  either, or if `/licenses` names one that doesn't ship.

## Tailwind v4 and shadcn/ui on calm v3

- `web/site/styles/site.css` imports Tailwind (`source(none)`, scanning
  `web/site` only) and the board's `src/styles/tokens.css`. It maps the
  tokens with `@theme inline`, both as WhenBoat names (`bg`, `panel`, `ink`,
  `ink2`, `blue`, `rule`) and as shadcn's semantic names (`primary`,
  `background`, `border`, `ring`, …). It switches Tailwind's default palette
  off (`--color-*: initial`), so no zinc and no other stray color exists. Two
  values are derived from tokens, like the board's `--scrim`:
  - `--on-blue` = `--bg`.
  - `--control` is ink2 mixed toward the page: #8490A1 light, #5B6D84 dark,
    3:1 or better. It colors the stepper outlines and the switch's off
    track.
- The components are Button (the CTA through `buttonVariants`, the steppers
  and the flip), Separator (hairlines, rendered at build time only, so no
  Separator code reaches the browser) and Switch (the pin). The FAQ is
  native `<details>` styled like shadcn's Accordion, so it needs no JS.
- `cn()` is `clsx` without `tailwind-merge`. Each Button size owns its own
  radius and weight, so no two classes on one element set the same property,
  and the merge step (about 8 KB gzipped) isn't shipped.
- Helvetica only. There are no web fonts.

## Size (measured 2026-12-06, `npm run build:site`)

| Asset | Raw | gzip | brotli |
|---|---|---|---|
| React + react-dom client chunk (with its license banners) | 219.9 KB | 67.7 KB | 58.4 KB |
| Clock island (engine, model, cache, snapshot loader, component) | 31.0 KB | 11.5 KB | 10.4 KB |
| Horn button script | 0.2 KB | 0.2 KB | 0.1 KB |
| Page CSS (tokens, preflight, utilities, clock) | 23.6 KB | 6.2 KB | 5.4 KB |
| `index.html` | 33.9 KB | 8.2 KB | 6.9 KB |
| `third-party-notices.txt` (not loaded by the page) | 21.8 KB | 5.0 KB | 3.8 KB |
| Woodstock image (AVIF 264 / 528 w) | 5.8 / 13.7 KB | | |

JavaScript totals 79.4 KB gzip (69.0 KB brotli). The build notes estimated
about 75 KB gzip or less, and React DOM 19.3 alone is 67.7 KB of it.
Keeping the license banners adds about 0.2 KB gzip. LCP is the h1 text.

The bundled timetable is 308 KB. It is fetched right after hydration, never
inlined, and served with `Cache-Control: public, max-age=86400`, so a
browser downloads it once a day, not on every visit (`csp.spec.ts` checks
the header). It is the whole file on purpose. A two-week slice (about
33 KB) was considered, but "Off uses the real time" would then read
`Timetable expired` two weeks after each deploy, while the full file lasts
as long as the board's own copy. Loading it on idle or on first interaction
would leave the controls inert for longer. The privacy page describes the
board's download of this file. It doesn't yet say that the home page
downloads it too (an owner wording change, listed below).

## Flags and hosting

- `SHOW_OSS=true SOURCE_URL=https://…` renders the "Open source" block and a
  footer "Source code" link. The flag is off by default, and the build
  refuses `SHOW_OSS` without a URL. LICENSE is all rights reserved until the
  owner chooses a license, so leave it off.
- `wrangler.site.jsonc` defines the `whenboat-site` Worker, serving
  `dist-site/` with Static Assets on custom domains `whenboat.com` and
  `www.whenboat.com`. The apex is canonical. It is config only. Deploying is
  an owner step:

  ```bash
  npm run build:site && npx wrangler deploy -c wrangler.site.jsonc --env production
  ```

## Where the build differs from the study

- The dashed "Optional block" frame and its caption were study annotations
  and are gone. The open-source block sits behind `SHOW_OSS`.
- The footer link reads "Open WhenBoat on the web", as in the pitch's footer
  and the brief. The header and hero keep the study's "Open the web board".
- The Woodstock copy is the pitch's: "one little yellow boat: the Woodstock.
  So it gets its own little yellow app." The study's dropped "free" stays
  dropped until the owner confirms the fare (claim #41).
- "Same timetable, same rules as the apps." is back under the clock now that
  it runs the real engine on the real snapshot.
- The horn button appears only when its script runs, and it has the board's
  captions track.
- The Woodstock crop is pre-cut by `web/site/scripts/crop-woodstock.mjs` from
  `docs/design/studies/woodstock/d-harbor-night-2.png` (source rows 125–1195).
  It is served as AVIF and WebP.

## Tests

- `npm test` runs `web/site/test/`:
  - `clock.test.ts` checks that `pickPin` is a weekday evening reading
    `Leave in 12 min` for every build day in and around the timetable
    (including a timetable cut to end on a Sunday), that the view equals
    `computeAnswer` for several routes and zones, the route rules and the
    stepper bounds.
  - `scripts.test.ts` checks that the build scripts import only direct,
    exactly pinned dependencies, and how the notices scan names packages.
- `npm run test:site` runs the Playwright tests in `web/site/e2e/`, against
  `wrangler dev` (on 8792, or `SITE_PORT`):
  - **The island against the engine.** Expectations are computed in Node from
    the same snapshot. The tests cover first paint without JS, clean
    hydration, route change, flip, steppers, the switch, a visitor in
    another zone, whole-minute ticks, a failed load, and the fade with
    reduced motion. The route `<select>`s must have opacity 0 without JS,
    while the timetable loads, after a failed load and once ready, with
    the buttons and switch undimmed.
  - **CSP,** and the timetable's cache header.
  - **Third-party notices:** banners kept, every shipped package's notice
    and full license text served, `/licenses` naming exactly what ships,
    and no script on the server that no page loads.
  - **Shared legal pages,** the licenses list, no store badges, the
    open-source block off, the footer's operator credit, canonical links,
    the horn, `/apps` and 404 (no canonical, `noindex`).
- `npm run screenshots:site` loads every lazy image before each full-page
  shot, and fails if one hasn't drawn.
  - **axe** (WCAG 2.2 AA + best practice) in light and dark at 390 and 1440,
    plus the legal pages. Also heading order, keyboard order with a visible
    focus ring, and no horizontal scroll from 320 to 1440.

## Open owner decisions

These carry over from [pitch.md](pitch.md#owner-decisions-this-page-depends-on):

- Woodstock: the name, a trademark check, the fare claim, and whether the
  crop should end above its yellow boat.
- The open-source license (`SHOW_OSS`).
- The publisher's name after "© 2026".
- Deploying both Workers.
- The privacy page (`web/src/pages/privacy.md`, shared with the board) says
  the board may download `/data/sfbay-snapshot.deflate`. It could add that
  the home page's clock downloads the same file from whenboat.com when the
  page opens (once a day per browser).
