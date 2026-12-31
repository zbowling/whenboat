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

| Path                                                                                         | Source                                                                                                                    | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/` (and `/es`, `/zh-hant`, `/zh-hans`, `/tl`, `/vi`, [localization.md](../localization.md)) | `web/site/views/Home.astro` (words in `web/site/i18n/strings/`)                                                           | Static HTML apart from the hero clock (one React island, drawn as the app inside a phone), the horn button (a few lines of bundled JS) and the beta form's enhancement (`site/lib/beta-form.ts`; the form works without it). Eleven pictures from real screenshots of the built apps: the apps' screens in drawn devices (the Mac's window under a drawn menu bar, the web board in a drawn browser window), the widgets and the Live Activity as themselves (see "Screenshots on the home page"). There is no design page and no design history on the site. |
| `/privacy`, `/terms`, `/licenses`, `/support`                                                | `web/src/pages/*.md` via the `legal` content collection (`web/site/content.config.ts`) and `web/site/pages/[legal].astro` | The same Markdown files the board serves, rendered by the same Markdown pipeline. Typography comes from the board's `prose.css`. The content collection doesn't import the board's `Legal` layout or its CSS.                                                                                                                                                                                                                                                                                                                                                 |
| `/apps`                                                                                      | `web/site/public/_redirects`                                                                                              | 302 to `https://whenboat.app/apps`. The shared support page links there.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/third-party-notices.txt`                                                                   | Written by the build (`web/site/scripts/third-party.mjs`)                                                                 | The copyright notice and license text of every library the page ships. See "Third-party notices" below.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 404                                                                                          | `web/site/pages/404.astro`                                                                                                | Served via `not_found_handling: "404-page"`. It has no canonical link and asks not to be indexed (`noindex`).                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/beta/thanks`, `/beta/try-again`, `/beta/unsubscribed` (and under each language's prefix)   | `web/site/views/beta/*.astro`                                                                                             | Where the private-beta form and the unsubscribe button land without JavaScript. `noindex`, no canonical, `Cache-Control: no-store`. The thanks page shows the two public TestFlight links too.                                                                                                                                                                                                                                                                                                                                                                |
| `/api/beta`, `/api/beta/unsubscribe`                                                         | `web/site/worker/`                                                                                                        | The site's one Worker script, for `/api/*` only (`assets.run_worker_first`): the beta sign-up into D1, the welcome through Cloudflare Email Service, and unsubscribing (its confirm page is `web/site/views/beta/Unsubscribe.astro` with the token filled in). See [beta-signup.md](beta-signup.md).                                                                                                                                                                                                                                                          |

Every page's footer credits the operator in the board's own words,
`OPERATOR_ATTRIBUTION` from `web/src/lib/config.ts` ("Timetable data from
San Francisco Bay Ferry", the wording the service manifest publishes), linked
to the operator as the board's footer links it.

### Why I built WhenBoat

After "Free", the author's note (`home.whyH`, `home.whyHtml`): why WhenBoat
exists, in the first person, signed with the author's name linked to
https://zacbowling.com. `{source}` in it is `SOURCE_URL`. The footer's
`© 2026 Zac Bowling` links there too.

### Search and link previews

- Every page: `og:site_name`, `og:locale` (with the other languages as
  `og:locale:alternate` on pages that have copies), `og:image`
  (`/og-card.png`, 1200×630, the boat on paper; `twitter:card` is
  `summary_large_image`), `meta name="author"` and `link rel="author"` to
  https://zacbowling.com.
- The home page in each language carries schema.org JSON-LD
  (`site/lib/seo.ts`): the site, its author, WhenBoat and Woodstock with
  their store listings, and the web board. Names and URLs only: no prices
  or ratings. It is a `<script type="application/ld+json">` data block,
  which the CSP never runs; `site/e2e/csp.spec.ts` allows only that one
  kind of inline `<script>`.
- `/sitemap.xml` (`site/pages/sitemap.xml.ts`) lists each language's home
  page with its hreflang copies and the four legal and support pages;
  `robots.txt` names it. The beta pages and the 404s stay out (noindex).
- Icons: `favicon.ico` (16, 32 and 48 px), `favicon.svg`,
  `apple-touch-icon.png`, and `manifest.webmanifest` with 192, 512 and
  maskable 512 px icons. All but the manifest are the board's generated
  files (`brand/sync-assets.mjs`), copied at build (`SHARED` in
  `astro.site.config.mjs`). The CSP has `manifest-src 'self'` for it.

## Store links

WhenBoat (one record, `id6843750387`: iPhone, iPad, Mac and Apple Watch)
and Woodstock by WhenBoat (`id6843750368`: iPhone and iPad) are on the App
Store, and both are on Google Play (`com.whenboat.app`,
`com.whenboat.woodstock`). All four listings were checked on 2026-12-12;
WhenBoat's App Store listing names iPhone, iPad, Mac and Apple Watch.

- `web/site/lib/stores.ts` holds the listings (country-neutral App Store
  links, `https://apps.apple.com/app/…/id…`, so Apple sends each visitor to
  their own storefront; Google Play's `details?id=` links), the Smart App
  Banner (`SMART_BANNER`), the store names (`App Store`, `Google Play`:
  never translated) and `badges`, which builds one app's two badges. A
  badge's file is named by the page's language
  ([the table below](#store-badges)).
- `web/site/components/StoreBadges.astro` (props `app`, `lang`, `height`
  40 or 44) draws one app's badges, App Store first, each a link to its
  listing, the same height, 12 px apart (Google asks for a quarter of the
  height of clear space and for its badge to be no smaller than the
  others). The alt text names the link: `WhenBoat on the App Store`,
  `Woodstock by WhenBoat on Google Play`.
- Where, on the home page in every language (`views/Home.astro`): WhenBoat's
  badges in the hero beside `Open the web board`, with `For iPhone, iPad,
Mac, Apple Watch and Android.` under them; Woodstock's in the card under
  them (`Ride the Water Shuttle?`, on the first screen from 1280 × 720,
  linking to `#woodstock`) and in Woodstock's section; and both stores in
  the FAQ's "Is there an Android app?" answer.
- The words are each language's `site/i18n/strings/<lang>.ts`
  ([localization.md](../localization.md)): `stores.*` (where each app runs,
  each badge's alt text), `home.woodCard`, `home.wood`, the FAQ's apps
  answer (`{appStore}` and `{googlePlay}` are filled in by `rich`), and
  `beta.h` and `beta.intro`.
- Every page in every language carries the Smart App Banner for WhenBoat
  (`<meta name="apple-itunes-app" content="app-id=6843750387">`, in
  `layouts/Site.astro`); Safari on iPhone and iPad draws it, and nothing is
  requested.
- The board's `/apps` page (whenboat.app) reads
  `web/src/data/store-links.json`; `site/test/stores.test.ts` keeps the two
  in step.
- The beta section stays (its Worker, privacy section and
  [beta-signup.md](beta-signup.md) depend on it), as the beta for
  upcoming versions: "Get new versions first."

### Store badges

Apple's and Google's own artwork, served from this origin
(`web/site/public/badges/`, `Cache-Control: public, max-age=86400`), never
redrawn or recolored. Fetched on 2026-12-12:

| Page language | App Store (SVG, black and white) | Google Play (PNG) |
| ------------- | -------------------------------- | ----------------- |
| `en`          | `en-us`                          | `en`              |
| `es`          | `es-es`                          | `es`              |
| `zh-hant`     | `zh-tw`                          | `zh-tw`           |
| `zh-hans`     | `zh-cn`                          | `zh-cn`           |
| `tl`          | `tl-ph`                          | `fil`             |
| `vi`          | `vi-vn`                          | `vi`              |

- App Store: `https://toolbox.marketingtools.apple.com/api/v2/badges/download-on-the-app-store/{black|white}/{locale}`
  (Apple's App Store Marketing Tools), saved as
  `app-store-{lang}-{black|white}.svg` byte for byte. The black badge is
  shown on the light page and the white one on the dark page
  (`<picture>` with `prefers-color-scheme: dark`).
- Google Play: `https://play.google.com/intl/en_us/badges/static/images/badges/{locale}_badge_web_generic.png`,
  saved as `google-play-{lang}.png` with only the transparent margin around
  the badge cut off (English 564 × 168 from (41, 41); the others 646 × 192
  from (0, 29)), so the page sets the clear space. Google publishes no SVG
  at that address; its Partner Marketing Hub, which needs a sign-in, has
  the vector files.
- To refresh one, download it again from the same address, cut the Google
  file the same way, and check the sizes in `lib/stores.ts`
  (`APPLE_SIZE`, `GOOGLE_SIZE`).

## The hero clock

The clock is the real WhenBoat screen in the chosen calm v3 "Sky panel"
design (compare `docs/screenshots/ios/main-light.png` and `main-dark.png`),
inside a phone drawn in CSS: a status bar with the demo's time and generic
signal and battery glyphs, the masthead (mark, `WhenBoat`, gear), the route
with its flip, the answer panel with the wave and the boat, the rows,
"Full timetable" and the footnote. The status bar, masthead and gear are
decoration (`aria-hidden`); the gear does nothing here. The flip glyph is
up-then-down, as on the iOS screen it copies (the board's own is
mirrored). The engine's `·` lines (the detail and the footnote) break
at a middle dot, never inside a part that fits, as the apps'
`DotSeparatedText` does. Rows for another day put `tomorrow` or `Mon`
under the time and keep the leave label on the time's line, every row's
label in one column (as `ios/main-rows-other-days.png`). The demo's own
controls (the two steppers and the "Show a weekday" switch) sit under the
phone, because they aren't part of the app's screen. Above the phone,
"Try it. Pick your boat." and the clock it uses: `Now: Mon 4:48 PM`, or
`Example: Mon 5:53 PM` for the weekday example. A visitor in another zone
gets the zone after it (`Now: Mon 4:48 PM PT`; the engine's own zone note
stays in the panel), so the label never looks wrong next to their own
clock.

The screen is sized in app points: `--u` is one point of the 390-point
design at the drawn screen's width (the screen is a CSS size container),
with floors so nothing is too small on a 320 px page. Below 1024 px the
screen is at least a phone's height and grows if the engine's words need
more room. From 1024 px the hero is laid out for a laptop's first screen:

- The phone keeps a real phone's shape (the screen is 1206 × 2622, as the
  iPhone captures are), and under the status bar the app's content scrolls
  inside it, as the app does, when the engine's words need more room (at
  4:48 PM on a weekday the note pushes the footnote below the edge). Its
  height never changes, so nothing moves when the timetable comes in.
- It is sized by the window's height as well as its width,
  `min(372px, (100svh − 164px) × 0.473)`: the label (up to two lines) and
  the whole phone fit from 768 px tall (286 px wide at 1366 × 768, 348 at
  1440 × 900, 372 from about 950).
- The headline sits at the top of its column (`padding-top: clamp(16px,
4svh, 96px)`), never centred against the phone and its controls.
  Centred, it pushed the button below the fold on 1366 × 768 and moved
  when the answer grew. Under it, the store badges, the web board button,
  the platform line and the Woodstock card all fit on the first screen
  from 1280 × 720 (`clock.spec.ts` checks the badges and the card at five
  laptop sizes).

The steppers and the switch stay under the phone, below the first screen
on a laptop. See "Drawn devices" below for the frame.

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
   whose "Leave here in 12 min" moment comes after the previous boat has left. The
   engine must confirm that it reads `Leave here in 12 min` with no row
   mid-miss. For a build on 2026-12-07 the pin is Mon 5:53 PM, reading
   `Leave here in 12 min` · `Leave by 6:05 · 6:25 ferry` ·
   `Next option: leave 6:55`, the same as the study. The island is rendered
   to HTML at that instant. Its props, including the view, go into
   `data-props`.
2. **First paint and no-JS visitors** get that answer, labelled as the
   weekday example, because static HTML can't know the time: `Example: Mon
5:53 PM` above the phone, and the switch, on, reads "Show a weekday at
   5:53 PM / Off uses the real time." A `<noscript>` line says: "This is the
   answer for a weekday evening. Turn on JavaScript to try the clock, or
   open the web board." Until the timetable is in (and without JavaScript,
   or if it fails to load), the buttons and the switch are inert but drawn
   at full strength, not dimmed. The route `<select>`s are invisible
   overlays on the terminal names and stay invisible in every state, so
   each name is drawn once.
3. **Hydration.** `mount.tsx` is bundled by Vite to `/_astro/*.js` and
   loaded by a plain `<script>`. It calls `hydrateRoot` with the same props,
   so first paint and hydration agree. The island then fetches the snapshot,
   and from there every answer is computed in the browser. Each visitor
   action (route, flip, steppers, switch) recomputes from the engine.
4. **Clock: the real time by default.** Once the timetable is in, the clock
   runs on the visitor's real time (`realClock`) and the switch is off; the
   label reads `Now: Mon 4:48 PM` (in the terminal's zone). The weekday is
   opt-in: switching it on starts the clock at the pin and moves it in whole
   minutes (`pinnedClock`), labelled `Example: …`; off goes back to the real
   time. `site/lib/clock-provider.ts` is the only place that reads the
   system clock. One `setTimeout` waits for the next moment anything shown
   can change: the answer (`nextChange`), or, on the real time, the next
   minute, which the label and the status bar show even when the answer
   stays put (`No boats today` all day). One polite live region speaks the
   new answer, only after a visitor action. The answer fades only when it moves to another sailing
   after the clock has started, not when the real time replaces the
   example as the timetable comes in.
5. **Honesty.** At the real time the visitor gets whatever the engine says
   then, such as `No more boats today` late at night or `No boats today`
   for a route without service; the weekday example is never swapped in
   unlabelled. The default route, San Francisco Ferry Building → Alameda
   Seaplane, has no weekend service, so on Saturdays and Sundays (and after
   the last weekday boat) the hero reads `No boats today` or `No more boats
today` with the next boat under it, not a `Leave here in` figure; the switch
   shows the weekday's figure. Whether to default to a route with daily
   service instead is an open owner decision (below). A visitor outside
   Pacific time gets the engine's zone note (`Times in Pacific Time`) and
   `PT` in the label, in both modes. If the snapshot can't load, the clock
   stays on the labelled weekday example and says so.
6. **The bundled timetable runs out.** The hero runs on the real time, so
   it is only as current as the snapshot the site was built with. The
   snapshot built into this site covers service days up to **2027-02-28**
   (`coverageEnd` in `site/lib/clock.ts`). After that day every visitor
   reads `Timetable expired · Verified timetable ended Sun Feb 28 · Check
the operator for current times`, with no rows: honest, but no longer a
   demo. To refresh it, run `make bundle-timetable`, then rebuild and
   deploy the site (`npm run build:site`, then the deploy below). The site
   build warns in its log six weeks before the end (`LeaveClock.astro`),
   and `docs/release/checklist.md` lists it.

"Same timetable, same rules as the apps." sits under the clock, as the pitch
wrote it. It is true because of the two points above: the shared engine and
the real bundled timetable.

## Screenshots on the home page

The marketing pictures are the real app, in the chosen design: no design
iterations and no design page. Each picture comes from
a real screenshot or render of a built app in `docs/screenshots/`, with a
short caption that says first what the picture shows, and alt text saying
what the screen shows. The apps' screens sit inside generic devices drawn
in CSS; the Mac's window hangs from a drawn strip of menu bar. The
widgets and the Live Activity sit on the page as themselves, since they
live outside the app. Every picture is on the demo timetable except
Woodstock's iPhone shot and the Mac's (both on the real bundled timetable, with no
demo marker and no "demo" in their alt text), and says so: in the picture
(`Demo timetable`), and in its alt text; the alert sheet, the web board
and Woodstock on Android show no marker in the part that is drawn, so
their captions say "on the demo timetable" too. None of them is listed as stale in
[docs/testing.md](../testing.md#screenshots), and none comes from
`docs/design/studies/`.

| Where                                         | Shown as                                                 | Source (`docs/screenshots/…`)                                                                                    | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wherever you glance                           | themselves, beside the section's words                   | `ios/widget-small-render.png`, `ios/widget-small-dark-render.png`, `ios/live-activity-lock-screen.png` (cropped) | The small widget in light and dark (the app's own renders, transparent corners), and the Live Activity, cut out of its Lock Screen capture with its corners made transparent, so no wallpaper is in the files at all. Caption: "Widgets, light or dark, and a countdown once you set an alert." The home-screen captures aren't used: they show other companies' app icons.                                                                                                                                                                                                                                                                                                                                                   |
| Wherever you glance                           | phone                                                    | `android/main-dark.png`                                                                                          | Android, in dark mode, with a reminder set                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Wherever you glance                           | tablet                                                   | `ipad/main-light.png`, and `ipad/main-dark.png` for dark mode (both cropped)                                     | The clock next to the full timetable. Dark-mode visitors get the dark capture, so the brightest thing on the dark page is never a white screenshot.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Wherever you glance                           | watch                                                    | `watch/app.png` (cropped)                                                                                        | The answer on the wrist                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Wherever you glance, under the row of devices | the Mac's menu bar window, hanging from a drawn menu bar | `mac/menu-bar-popover.png`                                                                                       | A capture of the Mac, cropped to the window with its corners transparent: no other apps' menu bar icons and no wallpaper are in the file. Dark mode, on the real bundled timetable, Sun 12:35 PM: San Francisco Ferry Building → Alameda Seaplane Lagoon Ferry Terminal, `No more boats today`, `Next: tomorrow 6:55 AM ferry · leave by 6:40 AM`, rows 6:55 / 7:50 / 8:45, then `Open WhenBoat` and `Quit`. The drawn bar holds only what the app's label holds in that state (the mark alone: there's no time to leave for; `apple/WhenBoat/Mac/MenuBar.swift`) and the capture's time. Caption: "On the Mac, in the menu bar." There is no light capture, so it is dark on both of the page's modes (see "Drawn devices"). |
| Toot-toot                                     | phone                                                    | `ios/reminder-3-armed.png`                                                                                       | The alert sheet: sound `Boat horn`, `Boat horn set for 5:00 PM`, on the demo timetable. Light only: there is no dark capture of the sheet, so on the dark page it is the one light screen (a dark capture is wanted).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Wherever you glance, under the Mac            | a browser window (a bar holding only `whenboat.app`)     | `web/desktop-light.png`, and `web/desktop-dark.png` for dark mode                                                | The web board at 1280 × 800: the route, `Use my location` offered, `Leave here in 12 min`, and the timetable beside it, on the demo timetable (its marker is below the capture, so the caption says so). The board's screenshots project writes these two, so a board change can move them.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Woodstock                                     | phone                                                    | `woodstock/ios/main-dark.png`                                                                                    | Woodstock by WhenBoat as built (study D, "Harbor night"), on the real bundled timetable. It replaces the earlier crop of the study render.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Woodstock                                     | phone                                                    | `woodstock/android/main-dark.png`                                                                                | Woodstock on Android, dark, on the demo timetable (the caption says so).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

The hero shows the main answer itself, live, in the visitor's light or
dark mode, so there is no separate main-screen picture. Some captures'
status bars show the time they were taken (Android 1:08, the watch 1:18,
the alert sheet 3:30) rather than the demo's 4:48 PM; they can't be
pinned on those simulators.

**Pipeline.** The page imports each PNG from where it lives (no copies in
git; `astro.site.config.mjs` lets the dev server read
`docs/screenshots/`). Four are cut first, at build time, by
`web/site/scripts/crops.mjs`, which the site config runs before Astro
reads any page (build, `dev:site` and `check:site`), writing lossless PNGs
into `web/site/assets/crops/` (gitignored):

| Crop                              | From                                                 | Keeps                                                                                 |
| --------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `live-activity.png`               | `ios/live-activity-lock-screen.png` (1206 × 568)     | the activity, 1118 × 480 from (44, 44), corners (radius 66) transparent: no wallpaper |
| `ipad-light.png`, `ipad-dark.png` | `ipad/main-light.png`, `main-dark.png` (2064 × 2672) | the top 2608 rows: under the last timetable rule, above iPadOS's window-resize handle |
| `watch.png`                       | `watch/app.png` (416 × 496)                          | the top 478 rows: under "Next option", above the wave the watch cuts off              |

`web/site/components/Shot.astro` turns each picture into AVIF (quality 50)
with a WebP fallback (quality 75), at the drawn width and twice it, with
`width` and `height` set, `loading="lazy"` and `decoding="async"`; with
`srcDark` it adds `<source media="(prefers-color-scheme: dark)">` for the
dark capture. Every picture is below the fold. The images are served from
this origin (`img-src 'self'`).

**Changing a picture.** The thirteen source files are pinned by SHA-256 in
`web/site/e2e/screens.spec.ts`, because the alt text and captions state
exact values (`Leave here in 11:39`, `Boat horn set for 5:00 PM`, `Leave by
5:16 · 5:26 ferry`, the Mac's `No more boats today` and its rows) and
the crops are fixed rectangles. A recapture makes
that test fail until someone has looked at the new picture, re-checked
its alt text and caption in `site/i18n/strings/*.ts` (every language) and its rectangle in
`crops.mjs`, and updated the hash. CI's web workflow and `verify.sh` run
the site's checks when any of the thirteen changes.
`docs/screenshots/woodstock/` and `docs/screenshots/mac/` must be committed
with the site, since the build imports `woodstock/ios/main-dark.png` and
`mac/menu-bar-popover.png`. A new Mac capture keeps the bar's clock
honest only if the `macClock` in `site/i18n/strings/*.ts` is changed to
the new capture's time, alongside its alt text.

**Drawn devices** (`web/site/styles/site.css`, `components/Device.astro`):
a rounded body in the derived `--device` color (ink in light mode, ink2
toward the page in dark), a thin bezel, and the screen. The phone has a
camera dot and side keys, the tablet a slim even bezel, the watch a crown,
a short band in `rule`, and a border around its display in the watch
app's own background (`--watch-screen`, the dark-mode `bg` token: a watch
app is always dark), as a real watch's display has. Every measure is in
`cqi` of the device, so a device scales as one piece. They copy no real
product's outline, buttons, island or marks, and no product imagery or
trademark is drawn.

The Mac (`kind="menubar"`) is a strip from the right-hand end of a menu
bar, fading out to the left, in the same `--device` color. It holds only
WhenBoat's mark, inlined from the site's own `mark.svg` (the header's
`Mark` component) in one color, the speed dash too, as a menu bar draws a
template image, on a rounded highlight (an extra whose window is open),
and a plain Helvetica clock with the capture's time, `Sun 12:35 PM`. It
is `aria-hidden`: the window's alt text says where the window is and when.
The window hangs just under the bar, centred under the mark, at 64 % of
the strip's width. Its own corners are transparent in the capture, so it
gets no body: a hairline and a soft shadow follow its edge (`drop-shadow`
follows the alpha). The capture is a Mac in dark mode, so the strip is
dark on both of the page's modes (`--device` is ink in light mode and the
other devices' slate in dark; the mark and the clock are `--bar-ink`, the
page color in light mode and ink in dark). In dark mode the window's
color is the page's own (`#08172a`), so the hairline (`--window-edge`, the
slate) is what sets it apart; in light mode it is ink at 40 %, with a
shadow of ink at 30 %. The strip is 6.6 % of the device's width tall, at
least 26 px, so the clock stays readable at 320 px. No Apple menu, app
menus, status icons or wallpaper are drawn.

**Layout.** From 1024 px, "Wherever you glance" opens with its heading and
words on the left and the widgets on the right, then the phone, tablet and
watch in one row across the page (the watch ending under the widgets'
right edge), sized 100 : 173 : 72 so the phone and the tablet stand about
as tall, bottoms and captions aligned. From 640 px the row is the same,
narrower. Below 640 px the widgets take the full width, the phone and the
watch pair up, and the tablet follows at three quarters of the width.
Under that row comes the Mac: from 1024 px the words for the Mac and the
web sit on the left, as the section's opening does, and the menu bar
(at most 440 px wide) with its window on the right, ending under the
widgets' right edge. Below 1024 px the Mac comes first, then those words
(side by side from 640 px). The words keep the Mac's menu bar label
(`12 min`, or `Leave 5:00`), which the picture can't show: at the
capture's time there was no boat to leave for.

## CSP, with no inline code

The CSP is `script-src 'self'; style-src 'self'; connect-src 'self';
form-action 'self'` (see `web/site/public/_headers`). It carries the same
security headers as the board, and only the API origin differs, because
the site talks to no API but its own `/api/beta` (the beta form, which
posts to this origin; [beta-signup.md](beta-signup.md)). The Worker sets
the same CSP on the one HTML page it serves (the unsubscribe confirm page),
and `site/test/beta.test.ts` checks the two match.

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

The page sends open-source code to the browser, so each library's
copyright notice and license text travel with it.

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
- `/licenses` (`web/src/pages/licenses.md`) links to the file and doesn't
  repeat the list. `site/e2e/licenses.spec.ts` fails if a shipped package is
  missing from the file or the link is gone.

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
    track. It is defined in `src/styles/tokens.css`, shared with the
    board's fields and steppers (`docs/design/tokens.md`, "Derived roles").
- The components are Button (the CTA through `buttonVariants`, the steppers
  and the flip), Separator (hairlines, rendered at build time only, so no
  Separator code reaches the browser) and Switch (the pin). The FAQ is
  native `<details>` styled like shadcn's Accordion, so it needs no JS.
  Its answers may use `{source}` (`SOURCE_URL`), and `{author}` and
  `{coffee}` from `web/src/lib/author.ts`.
- `cn()` is `clsx` without `tailwind-merge`. Each Button size owns its own
  radius and weight, so no two classes on one element set the same property,
  and the merge step (about 8 KB gzipped) isn't shipped.
- Helvetica only. There are no web fonts.

## Size (measured 2026-12-06, `npm run build:site`; CSS, HTML and pictures again after the Mac picture)

| Asset                                                                         | Raw             | gzip    | brotli  |
| ----------------------------------------------------------------------------- | --------------- | ------- | ------- |
| React + react-dom client chunk (with its license banners)                     | 219.9 KB        | 67.7 KB | 58.4 KB |
| Clock island (engine, model, cache, snapshot loader, component, phone)        | 33.7 KB         | 12.2 KB | 11.1 KB |
| Horn button script                                                            | 0.2 KB          | 0.2 KB  | 0.1 KB  |
| Page CSS (tokens, preflight, utilities, clock, devices)                       | 30.2 KB         | 7.6 KB  | 6.7 KB  |
| `index.html`                                                                  | 41.9 KB         | 9.8 KB  | 8.4 KB  |
| `third-party-notices.txt` (not loaded by the page)                            | 21.8 KB         | 5.0 KB  | 3.8 KB  |
| Pictures, all 9 (AVIF, one color scheme; at 1x / at 2x; lazy, below the fold) | 56.4 / 126.2 KB |         |         |

JavaScript totals 80.0 KB gzip (69.6 KB brotli); React DOM 19.3 alone is
67.7 KB of it.
Keeping the license banners adds about 0.2 KB gzip. LCP is the h1 text.
HTML, CSS and JavaScript come to 84.7 KB brotli (97.5 KB gzip); with
every picture scrolled into view on a 2x screen, about 210 KB, plus the
timetable. The Mac's window is 10.3 KB at 1x and 20.3 KB at 2x.

The bundled timetable is 310 KB. It is fetched right after hydration, never
inlined, and served with `Cache-Control: public, max-age=86400`, so a
browser downloads it once a day, not on every visit (`csp.spec.ts` checks
the header). It is the whole file on purpose. A two-week slice (about
33 KB) was considered, but the hero, which runs on the real time, would
then read `Timetable expired` two weeks after each deploy, while the full
file lasts as long as the board's own copy (see "The bundled timetable runs
out" above). Loading it on idle or on first interaction would leave the
controls inert for longer. The privacy page describes the board's download
of this file. It doesn't say that the home page downloads it too (an
owner wording change, listed below).

## Flags and hosting

- The "Open source" block and the footer's "Source code" link are on by
  default and link `SOURCE_URL` (default
  `https://github.com/zbowling/whenboat`, the public repository).
  `SHOW_OSS=false` hides them. The author's note links `SOURCE_URL`
  either way, so the build always refuses one that isn't `https://`.
- `wrangler.site.jsonc` defines the `whenboat-site` Worker, serving
  `dist-site/` with Static Assets on custom domains `whenboat.com` and
  `www.whenboat.com`. The apex is canonical. Its script
  (`site/worker/index.ts`) runs only for `/api/*`; every page is still
  served straight from assets. The production environment binds the
  `whenboat-beta` D1 database, the `send_email` binding and a rate limiter;
  the default (local) environment has a local D1 and a simulated email
  binding. A push to main that passes the web workflow deploys it with the
  board (`.github/workflows/web-deploy.yml`,
  [checklist](../release/checklist.md#automatic-deploys)). By hand, from `web/`:

  ```bash
  npm run build:site && npx wrangler deploy -c wrangler.site.jsonc --env production
  ```

## Where the build differs from the study

- The dashed "Optional block" frame and its caption were study annotations
  and are gone. The open-source block is on (`SHOW_OSS=false` hides it).
- The footer link reads "Open WhenBoat on the web", as in the pitch's footer
  and the brief. The header and hero keep the study's "Open the web board".
- The Woodstock copy is the pitch's: "one little yellow boat: the Woodstock.
  So it gets its own little yellow app." The study's dropped "free" stays
  dropped until the owner confirms the fare (claim #41).
- "Same timetable, same rules as the apps." sits under the clock, because
  it runs the real engine on the real snapshot.
- The horn button appears only when its script runs, and it has the board's
  captions track.
- The study's pictures were renders. The page shows real screenshots of
  the built apps, each in a drawn device, and the clock is drawn inside a
  phone ("Screenshots on the home page"). The Woodstock section shows the
  built Woodstock app.
- The study's clock started on the pinned weekday. The built clock runs on
  the visitor's real time once the timetable is in; the weekday is the
  labelled static first paint and an opt-in example.
- The study centred the headline against the clock. The built hero puts
  it at the top, level with the phone's route, and sizes the phone to the
  window's height on a laptop, so the headline, the button and the whole
  phone are on the first screen.

## Tests

- `npm test` runs `web/site/test/`:
  - `clock.test.ts` checks that `pickPin` is a weekday evening reading
    `Leave here in 12 min` for every build day in and around the timetable
    (including a timetable cut to end on a Sunday), that the view equals
    `computeAnswer` for several routes and zones, that the label names the
    zone (`PT`) only when the visitor's differs, that `coverageEnd` is the
    snapshot's last service day and the engine reads `Timetable expired`
    after it, the route rules and the stepper bounds.
  - `scripts.test.ts` checks that the build scripts import only direct,
    exactly pinned dependencies, and how the notices scan names packages.
- `npm run test:site` runs the Playwright tests in `web/site/e2e/`, against
  `wrangler dev` (on 8792, or `SITE_PORT`):
  - **The island against the engine.** Expectations are computed in Node from
    the same snapshot. The tests cover first paint without JS (the labelled
    weekday example, switch on), clean hydration onto the real time (switch
    off, `Now: Mon 4:48 PM`), the drawn phone (status bar, masthead, route,
    panel, rows inside; steppers and switch outside; no images), the
    hero's first screen at 1280 × 720, 1366 × 768, 1280 × 800, 1440 × 900
    and 1536 × 864 (the headline, the button and the whole phone in view,
    a phone's shape, and neither the headline nor the phone moving when
    the timetable comes in and adds a note), route change, flip, steppers,
    the switch opting in to the weekday and back, a visitor in another
    zone (the zone note and `PT` in the label, both modes), the real clock
    following the time, the minute moving while the answer doesn't (Sunday
    10:15:50 → `Now: Sun 10:16 AM` and a `10:16` status bar after 15 s),
    rows for another day (`tomorrow` under the time, the label on the
    time's line, one label column), an honest late-night answer at the
    real time, whole-minute ticks of the weekday example, a failed load
    (stays on the labelled weekday), and the fade with reduced motion. The route `<select>`s must have
    opacity 0 without JS, while the timetable loads, after a failed load
    and once ready, with the buttons and switch undimmed.
  - **Screenshots** (`screens.spec.ts`): the thirteen source files match their
    pinned hashes; every picture loads from this origin as AVIF or WebP,
    with width, height and `loading="lazy"`, inside a drawn device (or, for
    the widgets and the Live Activity, the widgets figure) and a captioned
    figure; every alt text is a distinct sentence about the screen, every
    demo picture's says `Demo timetable` (all but Woodstock's and the
    Mac's, which mention no demo), and the
    alert's caption says it is the demo timetable; dark mode gets the dark
    iPad capture and light mode the light one; the crops keep only the
    app's pixels (the Live Activity 1118 × 408 with transparent corners,
    the iPad shots above the resize handle, the watch above its cut-off
    wave); captions put a space after their platform; no study renders, no
    "early design", no link to or page at `/design`; the devices are CSS
    only. The Mac's menu bar, in light and dark: `aria-hidden`, no
    picture in it, only the header's own mark (its speed dash in the
    strip's one color) and the clock `Sun 12:35 PM` at the strip's
    right-hand end, the strip in `--device`, and the window just under
    it (less than 12 px), centred under the mark (within 2 px), with the
    caption "On the Mac, in the menu bar." (Moving the window off centre,
    or dropping the one-color mark, fails it.)
  - **CSP,** and the timetable's cache header.
  - **Third-party notices:** banners kept, every shipped package's notice
    and full license text served, `/licenses` linking to them,
    and no script on the server that no page loads.
  - **Store links** (`pages.spec.ts` in English, `languages.spec.ts` in
    every language, and `site/test/stores.test.ts` without a build): the
    hero's, the Woodstock card's and Woodstock's section's badges, each
    link's address and alt text, the language's own artwork (white App
    Store badge in dark mode), both badges drawn the same height and Google
    Play no narrower, the files byte for byte Apple's SVG (no script, no
    link), the platform lines (Mac and Apple Watch on WhenBoat's only), the
    FAQ's answer with both stores, the Woodstock card's link to its
    section, none of the old "private beta", "early access" or "coming
    soon" words, and the Smart App Banner on every page of every language.
    The unit tests also pin the listings to `android/gradle.properties`
    and to the board's `store-links.json`, and `i18n.test.ts` keeps each
    language's `{app}`, `{appStore}`, `{googlePlay}` and the store names.
    A server already listening on the port is reused without a rebuild
    (outside CI): stop it first when the code changed.
  - **The beta** (`beta.spec.ts`): the section's words, the form without JavaScript
    (urlencoded, lands on `/beta/thanks`) and with it (JSON, a short thanks
    in the live region, the links below it with focus moved there, a
    refusal kept in place), both against a routed API and
    against the real Worker on a local D1 (`test:site` applies
    `web/migrations/` first; the email binding is simulated and sends
    nothing), the origin check, the unsubscribe confirm page and one-click
    POST, and axe on the beta pages. `npm test` runs the Worker's and the
    owner scripts' unit tests (`site/test/beta*.test.ts`).
  - **Shared legal pages,** the licenses list, the
    open-source block off, the footer's operator credit, canonical links,
    the horn, `/apps` and 404 (no canonical, `noindex`).
  - **axe** (WCAG 2.2 AA + best practice) in light and dark at 390 and 1440,
    plus the legal pages. Also heading order, keyboard order with a visible
    focus ring, and no horizontal scroll from 320 to 1440.
- `npm run screenshots:site` writes `docs/screenshots/site/`: the full page
  at 1440 and 390 in light and dark, the hero at 1440 × 900 (2x), a
  laptop's first screen at 1366 × 768 (`hero-laptop.png`) and the privacy
  page. It loads every lazy image before each full-page shot, and fails if
  one hasn't drawn.

## Open owner decisions

These carry over from [pitch.md](pitch.md#owner-decisions-this-page-depends-on):

- Woodstock: the name and the fare claim. Its section shows the built apps (`woodstock/ios/main-dark.png`, `woodstock/android/main-dark.png`).
- The hero's default route. San Francisco Ferry Building → Alameda
  Seaplane has no weekend service, so on the real time the hero reads `No
boats today` (with the next boat) on Saturdays and Sundays and `No more
boats today` after the last weekday boat, instead of a `Leave here in`
  figure. Options: keep it (honest, and the switch shows a weekday), or
  default to a route with daily service so the hero usually shows a
  figure. Not changed without your call.
- The Mac capture's headline. It reads `No more boats today` at 12:35 PM
  on a Sunday for San Francisco Ferry Building → Alameda Seaplane, a pair
  with no weekend service. The web engine on the same bundled timetable
  reads `No boats today` then (per-pair date status; checked with the
  site's `clockView`), as the iPhone's recaptured widget shots do
  (docs/testing.md). The picture is shown as captured; the cause on the
  Mac isn't investigated. If the Mac build is behind or has a bug, a
  recapture after the fix replaces it (its hash, alt text and the bar's
  clock change together). Its `leave by 6:40 AM` is 15 minutes before the
  boat, so the Mac had other minutes than the site's 15 + 5.
- A dark capture of the iPhone alert sheet (`ios/reminder-*`), so the
  horn section's picture follows dark mode like the iPad's. It is light in
  both.
- **Location copy**, deployed in `cc73ca4` with the privacy-policy change
  (your approval isn't recorded, [state.md](../state.md)). The home page's
  words (`site/i18n/strings/en.ts`) say, in "Private by design", `Your location is yours.` / `Location is
optional. Turn it on and WhenBoat finds your closest terminal and works
out when you need to leave, while it's open and during a trip you start
with On my way. It keeps no coordinates and sends your location nowhere,
unless you turn on More exact times.`, with the third item `Your settings stay on your device.` /
  `Your terminals, pace, the trips it remembers and your alerts are never
uploaded.` ([pitch.md](pitch.md#c-when-the-commute-model-ships) C5) and
  the open-source line `your trips never leave your phone`; and in the FAQ
  "What does WhenBoat know about me?", `Almost nothing. There's no
account. Location is optional: WhenBoat uses it on your device while
it's open and during a trip you start with On my way. Your location
stays on your device unless you turn on More exact times. The trips it
remembers and your alerts stay on your device too.` Both follow the
  Settings footer in [travel-time.md](../domain/travel-time.md)
  ([pitch.md](pitch.md#b-when-the-location-estimate-ships) B1 and B2).
  whenboat.com itself never asks for location (`geolocation=()`).
  The privacy policy, `web/src/pages/privacy.md` (served on both sites),
  has a "Your location (optional)" section for the iPhone, iPad and Android
  apps and the board (whenboat.app), plus matching lines in the short
  version, Backups and "What WhenBoat does not do". What is stored and sent
  is in [inventory.md](../privacy/inventory.md).
  Its "Last updated" is December 8, 2026, the day of its last change (the
  journey line's distance, shown on screen and never saved or sent).
- Merging to main: it deploys both Workers.
- **Store links**: the words in every language (`stores.*`, `home.woodCard`,
  `home.wood`, the FAQ's apps answer, `beta.h`, `beta.intro` in
  `site/i18n/strings/<lang>.ts`; the translations are machine translations,
  unreviewed), and Spain's Spanish badges (`es-es`, `es`) on `/es`: Apple
  also has `es-mx` and Google `es-419`.
- **The beta** ("Get new versions first."): the section's copy, the email's words
  (`web/site/worker/message.ts`), and showing the two public TestFlight
  links on the thanks page as well as in the email (they are public and
  shared freely, so nobody waits on an email that the open-beta sender
  might delay; drop `BetaLinks` from the thanks page and template to make
  the email the only way). Owner steps: [beta-signup.md](beta-signup.md).
- The privacy page (`web/src/pages/privacy.md`, shared with the board) says
  the board may download `/data/sfbay-snapshot.deflate`. It could add that
  the home page's clock downloads the same file from whenboat.com when the
  page opens (once a day per browser).

<!-- files -->

## Code that follows this page

- **Web:** [404.astro](../../web/site/pages/404.astro), [Chevron.astro](../../web/site/components/Chevron.astro), [Device.astro](../../web/site/components/Device.astro), [Home.astro](../../web/site/views/Home.astro), [LeaveClock.astro](../../web/site/components/clock/LeaveClock.astro), [LeaveClock.tsx](../../web/site/components/clock/LeaveClock.tsx), [Legal.astro](../../web/site/layouts/Legal.astro), [NotFound.astro](../../web/site/views/NotFound.astro), [Shot.astro](../../web/site/components/Shot.astro), [Site.astro](../../web/site/layouts/Site.astro), [StoreBadges.astro](../../web/site/components/StoreBadges.astro), [[legal].astro](../../web/site/pages/[legal].astro), [button.tsx](../../web/site/components/ui/button.tsx), [clock-provider.ts](../../web/site/lib/clock-provider.ts), [clock.ts](../../web/site/lib/clock.ts), [crops.mjs](../../web/site/scripts/crops.mjs), [flags.ts](../../web/site/lib/flags.ts), [index.astro](../../web/site/pages/index.astro), [mount.tsx](../../web/site/components/clock/mount.tsx), [seo.ts](../../web/site/lib/seo.ts), [separator.tsx](../../web/site/components/ui/separator.tsx), [sitemap.ts](../../web/src/lib/build/sitemap.ts), [sitemap.xml.ts](../../web/site/pages/sitemap.xml.ts), [snapshot-node.ts](../../web/site/lib/snapshot-node.ts), [stores.ts](../../web/site/lib/stores.ts), [switch.tsx](../../web/site/components/ui/switch.tsx), [third-party.mjs](../../web/site/scripts/third-party.mjs), [utils.ts](../../web/site/lib/utils.ts)

<!-- /files -->
