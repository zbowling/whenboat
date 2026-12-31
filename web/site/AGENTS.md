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

<!-- files -->

Up: [web](../AGENTS.md)

## Folders with their own guide

- [lib](lib/AGENTS.md): These files work out what whenboat.com's pages show, such as the hero clock's state, the store links and the facts for search engines
- [worker](worker/AGENTS.md): This Worker stores each beta sign-up from whenboat.com, sends the welcome and takes an unsubscribe

## Files, by the doc they follow

### [Localization](../../docs/localization.md)

- [components/LangMenu.astro](components/LangMenu.astro): The language menu in the header: a native disclosure (\<details\>), so it opens with Enter or Space and works without JavaScript
- [i18n/index.ts](i18n/index.ts): The site's words by language (./strings/\*.ts) and the helpers the pages use to put them on the page
- [i18n/locales.ts](i18n/locales.ts): whenboat.com's languages: English at the root, the others under their own prefix (/es, /zh-hant, …), each language named in itself in the language menu
- [i18n/strings/en.ts](i18n/strings/en.ts): whenboat.com's words in English: the source every other language (./es.ts, …) translates, key for key
- [i18n/strings/es.ts](i18n/strings/es.ts): whenboat.com in Spanish (Latin American, `tú`)
- [i18n/strings/tl.ts](i18n/strings/tl.ts): whenboat.com in Tagalog
- [i18n/strings/vi.ts](i18n/strings/vi.ts): whenboat.com in Vietnamese
- [i18n/strings/zh-hans.ts](i18n/strings/zh-hans.ts): whenboat.com in Chinese, Simplified script
- [i18n/strings/zh-hant.ts](i18n/strings/zh-hant.ts): whenboat.com in Chinese, Traditional script
- [pages/[lang]/404.astro](pages/[lang]/404.astro): The 404 page in each language but English, which Static Assets serves under /\<lang\>/
- [pages/[lang]/index.astro](pages/[lang]/index.astro): whenboat.com's home page in each language but English (/es, /zh-hant, …)

### [Private beta sign-up (whenboat.com)](../../docs/marketing/beta-signup.md)

- [pages/[lang]/beta/thanks.astro](pages/[lang]/beta/thanks.astro): The page after joining the beta without JavaScript, in each language but English (/\<lang\>/beta/thanks)
- [pages/[lang]/beta/try-again.astro](pages/[lang]/beta/try-again.astro): The page when a beta sign-up without JavaScript didn't go through, in each language but English (/\<lang\>/beta/try-again)
- [pages/[lang]/beta/unsubscribe.astro](pages/[lang]/beta/unsubscribe.astro): The page that asks before taking an address off the beta list, in each language but English (/\<lang\>/beta/unsubscribe)
- [pages/[lang]/beta/unsubscribed.astro](pages/[lang]/beta/unsubscribed.astro): The page after an address is off the beta list, in each language but English (/\<lang\>/beta/unsubscribed)
- [pages/beta/thanks.astro](pages/beta/thanks.astro): The page after joining the beta without JavaScript, in English (/beta/thanks)
- [pages/beta/try-again.astro](pages/beta/try-again.astro): The page when a beta sign-up without JavaScript didn't go through, in English (/beta/try-again)
- [pages/beta/unsubscribe.astro](pages/beta/unsubscribe.astro): The page that asks before taking an address off the beta list, in English (/beta/unsubscribe)
- [pages/beta/unsubscribed.astro](pages/beta/unsubscribed.astro): The page after an address is off the beta list, in English (/beta/unsubscribed)
- [scripts/beta-lib.mjs](scripts/beta-lib.mjs): Shared by the beta scripts (beta-send-update.mjs, beta-retry-welcomes.mjs): read the list from the production D1 with wrangler, and send one message to one…
- [scripts/beta-retry-welcomes.mjs](scripts/beta-retry-welcomes.mjs): Sends the welcome (the TestFlight links) to everyone on the beta list who never got it: welcome\_sent\_at IS NULL, not unsubscribed
- [scripts/beta-send-update.mjs](scripts/beta-send-update.mjs): The rare beta update: one email to each person on the list who ticked "Email me occasional updates" and hasn't unsubscribed
- [views/beta/Thanks.astro](views/beta/Thanks.astro): Where the beta form lands without JavaScript (POST /api/beta → 303, to /beta/thanks or /\<lang\>/beta/thanks by the form's ?lang=)
- [views/beta/TryAgain.astro](views/beta/TryAgain.astro): Where the beta form lands without JavaScript when the sign-up didn't go through (an address that doesn't look right, too many tries, or the list being…
- [views/beta/Unsubscribe.astro](views/beta/Unsubscribe.astro): The unsubscribe confirm page
- [views/beta/Unsubscribed.astro](views/beta/Unsubscribed.astro): Where the unsubscribe button lands (POST /api/beta/unsubscribe → 303)

### [whenboat.com: the marketing site](../../docs/marketing/site.md)

- [components/Chevron.astro](components/Chevron.astro): The FAQ's disclosure chevron (shadcn Accordion's), drawn in ink2
- [components/Device.astro](components/Device.astro): A real screenshot of the built app inside a generic device drawn in CSS (site.css, "Drawn devices"): a phone, a tablet or a watch, with no real product's…
- [components/Shot.astro](components/Shot.astro): Draws one screenshot through Astro's image pipeline: AVIF, with a WebP fallback, at the drawn width and twice it (never above the original), width and height…
- [components/StoreBadges.astro](components/StoreBadges.astro): Draws one app's store badges, Apple's App Store badge and Google's Google Play badge
- [components/clock/LeaveClock.astro](components/clock/LeaveClock.astro): The hero clock, server-rendered at the pinned weekday instant from the real bundled timetable, then hydrated by mount.tsx from the same props (in data-props)
- [components/clock/LeaveClock.tsx](components/clock/LeaveClock.tsx): The hero's working clock: the app's own calm v3 screen (status bar, masthead, route, sky answer panel, next sailings, footnote) inside a drawn phone, plus the…
- [components/clock/mount.tsx](components/clock/mount.tsx): Hydrates the server-rendered LeaveClock
- [components/ui/button.tsx](components/ui/button.tsx): The button of whenboat.com and the dashboard, shadcn/ui's Button on WhenBoat's tokens: blue, radius 10, no shadow, a 2px blue focus ring
- [components/ui/separator.tsx](components/ui/separator.tsx): The page's hairlines, shadcn/ui's Separator in the rule token
- [components/ui/switch.tsx](components/ui/switch.tsx): The switch of whenboat.com and the dashboard, with shadcn/ui Switch's API and look on WhenBoat's tokens
- [layouts/Legal.astro](layouts/Legal.astro): whenboat.com's frame for the shared legal and support pages
- [layouts/Site.astro](layouts/Site.astro): whenboat.com's page shell: header, main, footer
- [pages/404.astro](pages/404.astro): The English 404; views/NotFound.astro is the page, pages/\[lang\]/404.astro the other languages
- [pages/[legal].astro](pages/[legal].astro): whenboat.com's /privacy, /terms, /licenses and /support, from the Markdown the board serves too
- [pages/index.astro](pages/index.astro): whenboat.com's home page in English
- [pages/sitemap.xml.ts](pages/sitemap.xml.ts): Writes /sitemap.xml with every indexed page of whenboat.com
- [scripts/crops.mjs](scripts/crops.mjs): Cuts the home page's crops of app screenshots at build time
- [scripts/third-party.mjs](scripts/third-party.mjs): Lists the open-source code whenboat.com sends to browsers, with its licenses, in /third-party-notices.txt
- [views/Home.astro](views/Home.astro): whenboat.com's home page, in every language
- [views/NotFound.astro](views/NotFound.astro): The site's 404 in each language

### [Agents: the `whenboat` CLI, the agent skill and the MCP server](../../docs/platforms/agents.md)

- [pages/assistants.astro](pages/assistants.astro): /assistants on whenboat.com: WhenBoat for AI assistants

### [TestFlight beta](../../docs/release/testflight.md)

- [components/BetaLinks.astro](components/BetaLinks.astro): The two public TestFlight links, from the same constant the welcome email uses (site/worker/message.ts)

<!-- /files -->
