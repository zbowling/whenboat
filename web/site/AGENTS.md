# whenboat.com

whenboat.com is the marketing site, with a working clock, the beta sign-up and the published legal pages. It is a second Astro
build beside the board, with its own Worker. The board, and every rule about boats, stays in `../src/`. Detail is in
[site.md](../../docs/marketing/site.md). Start with [`views/Home.astro`](views/Home.astro), then
[`lib/clock.ts`](lib/clock.ts) for the clock and [`worker/beta.ts`](worker/beta.ts) for the sign-up.

`views/` holds each translated page once, and `pages/` gives it an address in every language. The pages in English only,
`/assistants` and the legal ones, are in `pages/` alone. `components/` holds the pieces, with shadcn/ui's in `components/ui/`.
`scripts/` has two steps of the build (`crops.mjs`, `third-party.mjs`) and the commands that send beta emails (`beta-*.mjs`).

## Commands

Run these in `web/`.

- `npm run dev:site`: Astro's dev server, on 4322. It has no `/api`.
- `npm run preview:site`: the built `dist-site/` with the real Worker, after applying the local migration. Run
  `npm run build:site` first.
- `npm run check:site`: types, including the Worker's bindings.
- `npm run test:site`: Playwright (`e2e/`). `SITE_PORT=…` moves it off 8792. `npm test` runs `test/`.
- `npm run screenshots:site`: writes `../../docs/screenshots/site/`.

## The hero clock

[site.md](../../docs/marketing/site.md#the-hero-clock)

- `components/clock/` is the site's one React island. It runs the real engine and the board's own `model`, `cache` and
  `snapshot` through `lib/clock.ts`. Never reimplement a rule here.
- It is server-rendered at a weekday picked from the bundled timetable (`pickPin`) and labelled `Example: …`. `mount.tsx`
  hydrates it from a bundled script. With the timetable in, it runs on the visitor's real time, and the weekday is a switch.
- Its buttons and switch are inert, but not dimmed, until the timetable is in.
- The route `<select>`s are invisible overlays on the names and must stay `opacity: 0` in every state. `e2e/clock.spec.ts` checks
  them with no JavaScript, loading, failed and ready.

## Code and style

- No `client:*` directives, because they emit inline code. The build fails on any inline script, `<style>` or `style=`
  ([why](../../docs/marketing/site.md#csp-with-no-inline-code)).
- Tailwind v4, React and shadcn/ui (Button, Separator and a native Switch) load here. Colors come from
  `../src/styles/tokens.css` through `@theme inline`, and Tailwind's own palette is off.
- Keep the site free of analytics, cookies and third-party requests (`e2e/csp.spec.ts` checks).

## Pictures

[site.md](../../docs/marketing/site.md#screenshots-on-the-home-page)

- The pictures are real app screenshots, imported from `../../docs/screenshots/` and never copied into `web/`. A few are cut at
  build time by `scripts/crops.mjs`, into the gitignored `assets/crops/`.
- Show only the chosen design. Never use `docs/design/studies/`, and never add a design page.
- `components/Device.astro` draws the devices in CSS, and `components/Shot.astro` makes each picture's formats, with a dark capture
  for dark mode where there is one. The Mac's window hangs from a drawn menu bar that holds only the site's mark and the
  capture's clock. The widgets and the Live Activity sit on the page as themselves.
- `e2e/screens.spec.ts` pins each source by hash. After a recapture, check each alt text, caption and crop again, then update the
  hash.

## Pages and notices

- `/privacy`, `/terms`, `/licenses` and `/support` render `../src/pages/*.md` (`content.config.ts`). Edit the Markdown once, and
  both sites change.
- `/assistants` is English only, and the footer links to it. In `lib/assistants.ts`, its tool list is the
  agent's own `TOOLS` and its server address is `MCP_URL`. Its card pictures are in `../../docs/screenshots/agents/`.
- What search engines and link previews read is in `lib/seo.ts`
  ([site.md](../../docs/marketing/site.md#search-and-link-previews)).
- The open-source block and the author's note link `SOURCE_URL`, the public repository unless the build is told otherwise
  ([flags](../../docs/marketing/site.md#flags-and-hosting)). `SHOW_OSS=false` hides the block and the footer's
  `Source code` link, not the note's.
- The store badges are Apple's and Google's own artwork in the page's language (`public/badges/`), never redrawn or recolored
  ([where each file comes from](../../docs/marketing/site.md#store-badges)). Both apps are linked on both stores, and the words
  are each language's `stores` section. `SMART_BANNER` is Safari's app banner, in `layouts/Site.astro`.
- The build lists the third-party code the site ships, never a person. `scripts/third-party.mjs` writes
  `/third-party-notices.txt`, and the libraries' `@license` comments stay in the JavaScript. `../src/pages/licenses.md` links to
  that file and doesn't repeat the list.
- The copied shadcn/ui code keeps its license in `components/ui/LICENSE.txt`.

## Languages

[localization.md](../../docs/localization.md#app-and-page-chrome)

- The home page, the beta pages and the 404 are in English at the root, and under `/es`, `/zh-hant`, `/zh-hans`, `/tl` and `/vi`.
  Each is a view that takes `lang`, with a thin English page in `pages/` and its twin in `pages/[lang]/`.
- Words live only in `i18n/strings/<lang>.ts`. Add a key to English first, then to every language. `test/i18n.test.ts` checks the
  keys, the links and the names that stay untranslated.
- The list of languages is `LOCALIZED` in `worker/beta.ts`.
- The legal pages and the emails stay English.

## A trap in the tests

`test/ci.test.ts` reads the tests, `pages/` and `views/` for quoted paths to other products' files, and expects CI to run on each.
Quote such a path only where the code reads the file.
