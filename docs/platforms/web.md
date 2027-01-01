# Web: the departure board and the public site

`web/` is an Astro static site (TypeScript, `.astro` components, plain
`<script>` modules, no UI framework) served by Cloudflare Workers Static
Assets. The board at `/` is a real departure board, usable without
installing an app. It lives at **whenboat.app**; the marketing page and the
legal and support pages are the separate **whenboat.com** site
(`web/site`, see [Domains and deployment](#domains-and-deployment)).
Commands: [`web/README.md`](../../web/README.md).

## Pages

| Path                                          | Source                                   | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                           | `src/components/Board.astro`             | Board. Route pickers and `<noscript>` are in the static HTML.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `/privacy`, `/terms`, `/licenses`, `/support` | `src/pages/*.md` + `layouts/Legal.astro` | Final public text: no draft note and no `[OWNER: …]` placeholders (`e2e/a11y.spec.ts`, `site/e2e/pages.spec.ts`); the questions still open for the owner are in [release/checklist.md](../release/checklist.md). "Last updated" comes from each page's front matter. One source: whenboat.com renders the same Markdown (`web/site/content.config.ts`). In production the board links to `https://whenboat.com/<page>`, and this build's own copies name that URL as canonical. |
| `/apps`                                       | `src/pages/apps.astro`                   | Store links from `src/data/store-links.json` (owner-configurable): the App Store and Google Play; a `null` URL reads "not yet available on the …".                                                                                                                                                                                                                                                                                                                              |
| `/boat/<boat>`                                | `src/pages/boat/[boat].astro`            | The board, open on that boat in Live boats, with its own link preview: one page per boat in `brand/bay/tables.json`. Not in the sitemap.                                                                                                                                                                                                                                                                                                                                        |
| `/map/sf`                                     | `src/pages/map/sf.astro`                 | The 3D Bay on its own (`bay-page.ts`): the scene and files Live boats draws, always in `day` light, without boats. `?at=` opens it on a place. No API request. Not in the sitemap, and nothing links to it.                                                                                                                                                                                                                                                                                                 |
| 404                                           | `src/pages/404.astro`                    | Served by `not_found_handling: "404-page"`.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/sitemap.xml`                                | `src/pages/sitemap.xml.ts`               | `/` and `/apps` (the legal pages are in whenboat.com's sitemap, where their canonical is); `public/robots.txt` names it.                                                                                                                                                                                                                                                                                                                                                        |

Every page's head (`layouts/Base.astro`) also carries the Smart App Banner
(`apple-itunes-app`, the App Store id from `store-links.json`), Open Graph
and `twitter:card` tags with `/og-card.png` (1200×630, generated by
`brand/sync-assets.mjs` with `favicon.ico` and `icon-maskable-512.png`;
a boat's page shows `/boats/<hull>.jpg` instead), and the author link to
https://zacbowling.com.

## How the board works

```
static HTML (pickers, "Getting the timetable…", noscript)
   └─ one module script (src/lib/client/main.ts)
        ├─ localStorage cache ─┐
        ├─ bundled snapshot* ──┴─► engine buildBoard ──► computeAnswer ──► DOM
        ├─ background sync: manifest (ETag) → terminals → day files → realtime
        ├─ alerts (ETag, every 5 min while visible) ──► advisory banner
        ├─ location** (page memory) ──► computeAnswer's `here`
        └─ one setTimeout at the next instant the screen can change
   * only when nothing cached covers today and the API failed or hasn't
     answered within 2 s
   ** only with `Use my location` on (see "From where you are")
```

1. **First paint.** The HTML already holds the route pickers (fetched from
   `PUBLIC_API_BASE` at build time, else `src/data/sfbay-terminals.json`,
   which must match `service/src/regions/sfbay.ts`), the noscript fallback
   and the answer panel reading `Getting the timetable…` (no wave, no
   skeleton: nothing on the board animates). No web fonts: the stack is
   `"Helvetica Neue", Helvetica, Arial, sans-serif`.
2. **Answer from cache first.** On start the script builds the board from
   localStorage synchronously, before any network request, so a returning
   rider sees the answer at once and keeps seeing it offline.
3. **Sync in the background**, then re-render.
4. **Boards are built locally** with the shared engine's `buildBoard` for
   any terminal pair, over a window from yesterday (for after-midnight
   trips) to today + 7. Date status is per pair: a covered service day on
   which no trip runs from → to is `noService` for that pair, so a pair
   with no boats today says `No boats today`, never `No more boats today`.
   The engine's `computeAnswer` produces every rider-facing string,
   including the row status words (`rowStatus`) and the footnote's plan
   (`10 min to the terminal + 5 min early`); UI code only lays them
   out and adds captions and the operator's `… timetable` segment. The
   answer also carries the engine's spoken sentence (`spoken`), footnote
   segments and row statuses, pinned by every scenario. The board draws
   its rows' words and its footnote from them (`rowsFor`, `footnoteParts`
   in `model.ts`), with or without location; it doesn't use the spoken
   sentence yet (see Platform differences).

### Offline cache and invalidation

Keys (all prefixed `wb:` so Reset can remove exactly ours):

| Key                             | Content                                                                                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wb:cache:schema`               | Cache format version. A mismatch drops every `wb:cache:*` key.                                                                                       |
| `wb:cache:manifest`             | Manifest body, ETag, saved-at.                                                                                                                       |
| `wb:cache:terminals`            | The latest terminal catalog (refetched when its `scheduleVersion` differs from the manifest's, or daily).                                            |
| `wb:cache:terminals:{version}`  | A catalog a newer one replaced, kept while its version's day files are cached (see below).                                                           |
| `wb:cache:day:{version}:{date}` | Immutable day files, keyed by schedule version.                                                                                                      |
| `wb:cache:realtime`             | Latest realtime document, used at any age (see below).                                                                                               |
| `wb:cache:alerts`               | Latest `GET /alerts` body (advisories and operator alerts), ETag, and when a 200 or 304 last confirmed it (see [Advisory banner](#advisory-banner)). |
| `wb:advisories:dismissed`       | Dismissed advisory keys (`{region}\|{source}\|{id}\|{hash}`), oldest first, at most 50. Never sent anywhere.                                         |

- **Invalidation is by schedule version.** Day files never change within a
  version. A new manifest version triggers downloads of today..+7 for that
  version; the old version's files keep answering until the new version has
  today's file, then they are pruned. Days before yesterday are always pruned.
- **A full quota never loses a catalog** (`setCatalog` returns false and
  replaces nothing when the copy it keeps, or the new catalog, can't be
  written): the old catalog stays the latest while its day files answer,
  `catalogOf` has none for the new version, and the sync fails and retries.
- **The terminal catalog goes with the timetable that answers**
  (`DataCache.activeCatalog`). The board reads
  the catalog published with the version `boardFromCache` reads (the
  bundled timetable's own catalog when it answers), and reads it again
  before every render. So a new catalog that renames or retires a terminal
  waits, like its day files, until its version has today's file: a new
  timetable whose day files 404 never turns `Leave here in 12 min` into `Choose
your route` (or into `No boats today` for day files that don't know the
  new id). The replaced catalog is kept under `wb:cache:terminals:{version}`
  while that version's day files are cached and pruned with them. A
  version's day files are stored only beside its own catalog: when GET
  /terminals fails for a new version, the sync stores none of its day
  files, prunes nothing and reports `error` (retried soon), so the cached
  version keeps answering with its own catalog, never `No boats today`
  over ids no catalog names (`sync.test.ts`, `e2e/terminals.spec.ts`).
- **Coverage is computed honestly.** Board coverage = feed coverage ∩ the
  contiguous run of dates the device can vouch for (a cached day file, or a
  date at/after the feed's end per the manifest). A device offline for two
  weeks (and without the bundled timetable, below) therefore reads
  **Timetable expired · Verified timetable ended Mon Dec 14**, never "No
  boats today". No manifest, no files and no bundled timetable reads
  **Timetable unverified**, with "Can't reach the WhenBoat timetable service
  right now." and a `Try again` link inside the panel (`data-state="nodata"`,
  no wave). Nothing is ever fabricated.
- **Realtime at any age, like the native apps.** The cached realtime
  document is never dropped for being old. `buildBoard` recomputes its
  freshness from `observedAt` at every render: older than 10 minutes it is
  "stale", so its estimates never move a leave time and the status line
  says "Live updates are delayed (last Mon Dec 7 9:00). Using the
  timetable." Its cancellations and
  skipped stops still apply, only to trips on their own service dates.
- **Quota.** If localStorage is full, the farthest-out days are evicted first.
  Full storage is still read, and what the rider deletes goes. If storage is
  unavailable (private modes), an in-memory store is used (`openStorage`).

### The bundled timetable (last fallback)

`public/data/sfbay-snapshot.deflate` is the precached real timetable that
every app ships (built by `make bundle-timetable`, `service/tools/bundle-snapshot.ts`;
never edit it by hand). It is raw DEFLATE of
`{apiVersion: 1, region, generatedAt, manifest, terminals, days}`, about
300 KB on the wire and 7 MB of JSON; the manifest, catalog and day files are
exactly what `/v1` serves for that schedule version. A sidecar,
`sfbay-snapshot.json`, records version, coverage, feed provenance and the
file's SHA-256.

- **When.** Only when no cached version has a day file for today _and_
  either a sync failed (`net` is `error` or `offline`; a 404 for a day
  file the manifest covers is a failure, see [Network](#network)) or the
  sync in flight hasn't finished within `SNAPSHOT_GRACE_MS` (2 s). So a first visit
  with a stalled API answers in about two seconds instead of showing
  `Getting the timetable…` until the API's 15 s timeout (measured before:
  15.1 s), and an API that answers within the grace never fetches it
  (both e2e-tested). The API's answer replaces it as soon as it arrives. It
  is fetched once from the site itself (`connect-src 'self'`,
  `Cache-Control: public, max-age=86400`), inflated with
  `DecompressionStream("deflate-raw")` and shape-checked
  (`src/lib/client/snapshot.ts`). Browsers without `deflate-raw` don't get
  the fallback.
- **Not for an offline reload.** Because a healthy API means the file is
  never downloaded, it isn't in the HTTP cache. That doesn't matter today:
  without a service worker an offline reload can't load the page itself
  (see [Why no service worker](#why-no-service-worker-or-web-push-in-v1)).
  The open page keeps answering from localStorage instead.
- **How.** It is a read-only layer under the cache (`withSnapshot`): the
  cache's manifest and day files always win, and the snapshot only adds its
  own schedule version, the same rule that lets an older cached version
  answer until the new one has today's file. Its manifest and terminal
  catalog fill in only when the cache has none. Nothing from it is written
  to localStorage.
- **Honest labels.** The status line says `Can't reach WhenBoat. Using the
timetable built into this site on Sat Dec 5.` (`Offline.` when offline,
  `WhenBoat's timetable is incomplete.` when the API answered but day files
  its manifest covers 404'd, nothing before "Using" while the first sync is
  still trying). Internal
  version ids are never shown. Its manifest says realtime isn't supported,
  so no live-updates line appears for it. After its coverage ends it reads
  **Timetable expired**, like any other data.
- The snapshot is real data (`schedule.synthetic: false`); the bundler
  refuses synthetic feeds, and a synthetic one would still show the Demo
  marker.

### Network

- Manifest: `If-None-Match` with the stored ETag (304 → keep cache). The
  service's CORS allows `If-None-Match` and exposes `ETag`; if a deployment's
  preflight ever refuses the header, the client falls back to plain GETs for
  the session instead of going dark.
- Day files: the versioned, immutable URL from `links.day`, today..+7
  (and yesterday before 04:00) inside the manifest's coverage, each asked
  for until it is cached. `src/lib/client/sync.ts` holds these rules;
  `main.ts` runs it and draws the result.
  - **A 404 inside coverage is a failed download**, like a 503: the
    manifest promised that day, so it's an incomplete publish or a store
    miss (the service answers `404 not_covered` for a day missing from its
    store). It is never "no boats", never remembered: the board reports
    `error`, the bundled timetable answers if nothing cached covers today,
    and every later sync asks for the day again. When 404s like these were
    the only failures, the status line says
    `WhenBoat's timetable is incomplete.`, not `Can't reach WhenBoat.`
  - Only a `404 not_covered` while the manifest gives no coverage at all
    is taken as the service's answer; that date isn't asked for again
    until the schedule version changes. Any other 404 there (an unknown
    version, a bare 404) is a failure.
- **Retry after a failure.** A sync that fails (no manifest, a day file
  that doesn't arrive, a request that can't be made) is retried 30 s after
  it ends, doubling with each failure in a row (1, 2, 4 min) up to every
  5 minutes, until one completes; then the normal schedule resumes.
  Offline (`navigator.onLine` false) waits for the `online` event instead.
  A sync for any other reason (`online`, `Try again`, becoming visible
  when one is due) asks for every missing day file too.
  - **`Retry-After` is a floor.** The contract's 503 says "Retry after
    `Retry-After` seconds; keep using cached data meanwhile", and the
    service sends `Retry-After: 300` with every 503 (its CORS exposes the
    header). The retry after such a failure waits the longer of the
    backoff and the longest `Retry-After` in that sync (seconds or an HTTP
    date), at most 15 minutes, the poll the board would make anyway; until
    then nothing is asked for on schedule, realtime and becoming visible
    included. `online`, `Try again` and a page restored from the
    back/forward cache aren't held. A 404 or a network
    failure has no `Retry-After`, so it keeps the 30 s backoff.
  - **Between retries the board stays `error`.** A realtime refresh while
    the last full sync failed keeps `error` (and the status line) however
    realtime answers; only a completed full sync reports `online`.
- Realtime: only if `manifest.realtime.supported`, every
  `realtime.pollSeconds` while the page is visible (60 when the manifest gives
  none), never faster than every 15 seconds. Behind Live boats it is read only
  while a leave alert is set or its notice is up. While the manifest says realtime
  isn't supported there is no live-updates line at all: the footnote names the
  timetable (`San Francisco Bay Ferry timetable`), and `/support` says so (it
  quotes only what the board shows; `e2e/board.spec.ts` checks every quote on
  it against the board and Settings).
- Every call the board makes is listed in `docs/privacy/inventory.md`,
  including the same-origin `GET /data/sfbay-snapshot.deflate` and
  `GET /data/sfbay-travel.deflate` (for `Use my location`, and once per
  page load for the directions link, switch on or off);
  `e2e/privacy.spec.ts` fails on any request the inventory doesn't name.
  Two kinds of request depend on where the rider is, and no others: with
  [`More exact times`](../domain/travel-time.md#more-exact-times) on, their
  rounded point goes to the router, and with location on, the Live boats maps
  load the tiles around their closest dock, or around them after a tap on
  `My location`.
- A full sync runs at most every 5 minutes while visible (manifest polling
  every 15 minutes otherwise), on `online` (once, in a hidden tab too), and on
  becoming visible, and sooner only to retry a failed one (above).
- Alerts (`manifest.links.alerts`, else `/v1/regions/{region}/alerts`):
  fetched whether or not realtime is supported, on load, when the page
  becomes visible or comes back online if the last attempt was at least
  60 s ago, then every 5 minutes while visible, with `If-None-Match`. A
  200 with a valid document replaces the cache; a 304 confirms it; anything
  else keeps it. It never renders a half-written timetable sync: if a sync
  is in flight, that sync's own render shows the result.

### Advisory banner

[domain/advisories.md](../domain/advisories.md), pinned by
`service/fixtures/advisories/cases.json` (`test/advisory.test.ts`).
`src/lib/engine/advisory.ts` is the pure selection (validation, scope,
order, attribution, dismissal key, `nextChange`); `src/lib/client/advisories.ts`
feeds it and keeps the dismissal keys; `src/lib/client/notices-ui.ts`
draws it.

- **Banner only.** It never changes the answer, the rows or the alert.
  `board.alerts` are no longer drawn as notes: operator alerts reach the
  rider only through this banner.
- **Route ids** of the viewed pair come from every cached day file of every
  cached version (and the bundled timetable when it's loaded), so a route
  with no trips today still matches.
- **The list** the engine selects from is the cached `/alerts` body exactly
  as received, confirmed (`fetchedAt`) by the last 200 or 304, as the spec's
  Inputs say. The realtime document's alerts never join it, so a server
  whose `/alerts` has never answered shows no banner, the same as Apple and
  Android would. Operator alerts arrive inside `/alerts`.
- **Layout.** `#advisory` is a `<section>` labelled "Notices for this
  route", in the DOM between the route and the answer panel and sharing the
  panel's flex order, so it sits directly above the panel at every size
  (first on the page at very large text, with the panel). Its columns match
  the route's (18 + 12 px): the glyph is centred on the route line's dots and
  the header lines up with the stop names. ⓘ for info, a circle with a slash
  (announced "No service") for `NO_SERVICE`, both in `blue`; the header in
  `ink`, 15 px; `Details` and `N other notices` in `blue`; the attribution in `ink2`,
  13 px; ✕ (`Dismiss`) in `ink2`. No surface and no other color. The header
  button's `aria-describedby` names the `No service` glyph (when shown) and
  the attribution, so tabbing to it announces who wrote it.
- **Timetable.** Under 720 px the timetable is further down the page, so a
  copy of the same banner (`#tt-advisory`, its own ids) sits above its list,
  under the heading. From 720 px (the `45em` breakpoint at the default text
  size) the timetable is beside the answer and the copy is switched off in
  CSS: the banner above the answer serves both.
- **The list.** The header (a button) and `N other notices` open the
  `Notices for this route` dialog (`src/components/NoticesSheet.astro`),
  a bottom sheet like the reminder sheet, with every visible item, its
  description (line breaks kept), `Details`, attribution and ✕. Each ✕ is
  described by its item's header, glyph label and attribution. Clicking the
  banner's empty space opens it too.
- **Dismissal** stores the key and re-renders; focus moves to the promoted
  banner's header, or to the answer's headline when none is left. In the
  list, focus moves to the ✕ of the item that took its place; dismissing
  the last one closes the list. Closing the list (✕, Escape, or the last
  dismissal) returns focus to the control that opened it. When a dismissal
  redrew the banner and removed that control, focus goes to the header of
  the banner the list was opened from (or the main one), else the headline,
  never to a control inside the closed dialog.
- **Scheduling.** The selection's `nextChange` joins the render timer, so a
  banner appears and disappears on time without polling, offline too.

### Connections in the timetable

Built from [connections.md](../domain/connections.md), with its
defaults: towards Oakland only, T 7, M 25, San Francisco and South San
Francisco. It's display only, like an advisory. Nothing here feeds the
answer, a row's words, the reminder sheet, an alert or a notification.

- **Where.** Only in the full timetable (`#timetable`), and only for a pair
  with a rule: Alameda Bohol Circle → Jack London Water Shuttle. It never
  shows in the main rows (`#rows`), the answer panel, the footnote, the
  reminder sheet or the alert. Towards Alameda has no rule in v1, so Jack
  London → Alameda Bohol Circle shows nothing.
- **The rule.** `CONNECTION_RULES` in `src/lib/config.ts` holds the six
  catalog fields. The terminal catalog doesn't publish `connections`
  ([not built](../domain/connections.md#not-built)), so the board carries
  this copy.
  `test/timetable-connections.test.ts` keeps it equal to the fixtures'
  `config`. Once the catalog publishes the field, the board should read it
  from there instead, and a catalog without the field then gives no lines.
- **How it's worked out.** `timetableConnections()` (`model.ts`) calls the
  engine's `connections()` once for the shown board. It passes one ferry
  board per ferry terminal (Oakland → San Francisco, Oakland → South San
  Francisco), each built by the same `boardFromCache` from the same saved
  day files or the bundled timetable. So it works offline, and the versions
  match. There's no new request, store or permission. It runs on every
  render, so new day files, a realtime document or a status change redraw
  the lines. It reads no clock and adds no timer.
- **The line.** The engine's `label`, verbatim, sits on its own table row
  under the sailing's row (`tr.conn`). That row is a `colspan=2` cell from
  the time's leading edge to the bell column, in 12 px `ink2` (`.sub`,
  rowDay's size), and the row's rule moves under it.
  - `text-wrap: pretty` stops a last word ending up alone on a line.
  - The text has `contain: inline-size`, so it never widens the time
    column.
  - There's no glyph (owner question Q15 is open) and no colour.
  - A two-ferry line takes two lines on a phone.
  - Each sailing is its own `<tbody>`, so a tap on either line is the row
    button's and the focus ring is drawn around both. Clicking the line
    of a row with a button shows that sailing in the panel.
- **The note.** `#tt-conn-note` holds `WhenBoat's connections, from the
timetable. Not guaranteed.` (`CONNECTIONS_NOTE`) in 12 px `ink2`, shown
  once. It sits under the subtitle and the timetable's banner copy, before
  the first day, whenever a listed row has a line.
- **Realtime** goes through the engine. A cancelled or skipped boat, a late
  shuttle or an early ferry estimate takes a line away, or one ferry of a
  two-ferry line. Nothing moves to another boat.
- **What a screen reader gets,** as recorded from Chromium's accessibility
  tree (2026-12-06, `e2e/connections.spec.ts`):
  - **A row with a button:** `5:15 PM ferry, leave by 5:00 PM, arrives at
5:22 PM. For the 5:30 PM ferry to San Francisco and the 5:40 PM to
South San Francisco. Show this ferry`. When a reminder is set: `…,
reminder set for 5:00 PM. Show this ferry`. That's the row words and
    the arrival ([Arrivals](#arrivals-on-the-rows-and-the-timetable)), then
    the connection, then the reminder state, in the spec's order. The same
    sailing on the main screen keeps `5:15 PM ferry, leave by 5:00 PM,
arrives at 5:22 PM. Show this ferry`.
  - **A row with no button** (departed, cancelled, suspended or out of
    reach) is heard cell by cell: `5:15 PM`, `arrives at 5:22 PM`,
    `departed`, then the connection from a visually hidden span, its shown
    line `aria-hidden`: `For the 5:30 PM ferry to San Francisco and the
5:40 PM to South San Francisco`.
  - The note is a paragraph, read before the first day's heading. A
    connection is never a focus stop of its own.
  - Real screen readers (VoiceOver, NVDA, TalkBack on Chrome) aren't checked.

### Arrivals on the rows and the timetable

Built from [commute-model.md](../domain/commute-model.md)
section 4 with owner question 9's recommended answers (the v1 cut's item
a): the timetable's arrival at the destination terminal, next to each
row's words. Display only: it never changes the answer, a leave-by, a
reach class, the reminder sheet or an alert.

- **The words are the engine's.** A row the answer words takes its
  `RowStatus.arrival` / `arrivalSpoken` (`arrives 5:45`, h24 `arrives
17:45`, `arrives 12:10 tomorrow`, heard `arrives at 5:45 PM`); any other
  row (another day) asks `arrivalLabel(…, "row")`; a departed row takes
  the answer's `departed` when it is the boat you're on, else has none. `rowsFor` (`model.ts`) carries them as `RowVM.arrival` and
  `spoken.arrival`. There's none on `cancelled`, `skips this stop`, `no
boarding here`, `no drop-off at …` or `can't walk there in time` (the
  engine returns null), and estimates never move it (`est. 5:28` stays
  under the words; the arrival stays `arrives 5:45`).
- **Where.** The main rows (`#rows`) and every full-timetable row the
  rider could take, plus the boat you're on (its timetable row reads
  `departed · arrives 5:45`, as on Apple and Android); an earlier departed
  boat reads just `departed` (it keeps its connection line, a timetable
  fact). Not in
  the answer panel, the footnote, the reminder sheet, the alert or its
  notification. Plan-ahead's panel forms (`… · arrives 9:30` in the late
  evening) aren't built: plan-ahead isn't. The water shuttle pair
  (Alameda Bohol Circle ↔ Jack London) is an ordinary pair on
  whenboat.app and shows arrivals like any other; only the Woodstock apps
  leave them out (the board has no Woodstock layout).
- **The boat you're on.** The answer's `departed` (the latest usable
  sailing that has left port and hasn't reached its timetable arrival) is
  one quiet row above the next three: `5:20  departed · arrives 5:45`
  (`departedRow` in `model.ts`, the engine's words). Time in `ink2` like
  any row that isn't catchable, no button, no bell, no leave-by, no reach
  class. The board's one timer also wakes at its arrival (the engine's
  `refreshAt`, so `nextTextChange`), so it leaves the
  screen at 5:45:00 by the timetable. A later boat that arrives first is
  not marked (owner question 9).
- **The join is layout** (the spec doesn't pin it): the words, `·`, the
  arrival, in the row's own ink and size, no glyph or colour. The row
  words cell holds `.lw > .lw-in` (a wrapping flex line) with the words and
  the `aria-hidden` arrival as two pieces. The dot sits in a 0.85 em gutter
  at the start of the arrival, and the line starts 0.85 em before the
  cell, clipped. So where the arrival doesn't fit beside the words it takes
  the next line whole, and its dot is clipped off: no line starts or ends
  with `·`. That happens in the timetable's 280 px column at 720–834 px
  (`leave 5:00` / `arrives 5:45`), and on a phone for `leave now · might
make it · arrives 5:45` or `… arrives 12:10 tomorrow`. At 200 % zoom the
  arrival can still wrap inside itself rather than scroll sideways; its
  own text starts where the words do (`.arr` is padded by the gutter and
  the dot hangs back into it), so a second line (`arrives` / `5:45`)
  starts at the row's edge, never under the clipped gutter (it once read
  `arrives` / `45`; `e2e/layout.spec.ts`).
  The selected row emphasises its words only: its arrival keeps `ink2`
  at regular weight like every other row's, as in the apps.
- **What a screen reader gets** (Chromium's accessibility tree,
  2026-12-06): a row button says `5:20 PM ferry, leave by 5:00 PM, arrives
at 5:45 PM. Show this ferry` (`…, arrives at 5:45 PM, reminder set
for 4:58 PM. Show this ferry` once set), with a fresh estimate after the
  status (`leave by 5:00 PM, estimated 5:28 PM, arrives at 5:45 PM`). With no
  leave time the arrival is the status, and the estimate comes before it. The
  whole order is in [components.md](../design/components.md#rows). A row with
  no button is heard cell by cell: the departure with its `est. 5:28`, the
  arrival, the words, then in the timetable the connection's heard line from
  its own hidden span. The shown `·` and the time without a day period are
  never heard. Real screen readers aren't checked.

### The timetable beside the answer

Built so the timetable doesn't mean scrolling through days of schedules
(`client/tt-scroll.ts`, `board.css`). Real devices and screen readers
aren't checked.

- **Two columns (from 720 px, `45em`).** `#tt-days` is its own scroll area
  inside `#tt-frame`. The column is sticky, at most the window's height
  less the masthead, so days of rows never lengthen the page.
- **Which row.** `centerTarget(rows)`: the answer's row, else the first row
  not `departed` (today's, then the next days'). `centerTop` puts its row
  group (the row and any connection line) in the middle, clamped to what
  can scroll, so near the top of the list it sits as near the middle as the
  list allows.
- **When it moves (`CenterPolicy`, the same rule as the apps'
  `TimetableCentering`).** On open (a jump) and on every new trip
  (`from|to`; a glide). Until the rider scrolls it, it keeps that boat
  centred: when the boat changes (it sailed) it glides on, and when the
  list's height or its content's height changes (the window, the
  connections note, a row's line) it jumps back to centre at once, from the
  `ResizeObserver` or the redraw that changed it. A redraw with the same
  boat and size, a minute tick, never moves it. Under Reduce Motion every
  move is a jump.
- **The rider's scroll** ends that until the trip changes: a wheel, a
  touch drag, a scroll key (arrows, Page Up/Down, Home, End; Space on the
  area itself), a press on the scrollbar, or a Tab onto a row. A click on a
  row and Enter or Space on a row are not scrolling, so looking at a boat
  and setting its reminder leave the list following.
- **A notification's day.** A tapped alert's `serviceDate` puts that day's
  heading at the top of the list in one jump and holds the list there (no
  glide to fight it, and the page itself doesn't move).
- **Look.** Day headings are sticky with the page's background. A fade sits
  under the pinned heading once rows are above it (`data-stuck`,
  `data-above`) and at the bottom while there is more (`data-below`); none
  in forced colours. No overscroll containment: at either end a wheel goes
  on to the page.
- **Keyboard and screen readers.** The area is a focusable `group` named by
  `#tt-sub` (the trip, `San Francisco → Alameda Seaplane`), inside the
  region named `Timetable`, so the name isn't said twice. It comes after
  the heading, Tab goes on into the rows, and rows keep their action (`Show
this ferry`).
- **Phones (under 720 px).** The timetable stays part of the page with no
  tab stop or role. `Full timetable` scrolls the page so the next boat is in
  the middle of the window, never past the timetable's heading (with no
  boat gone yet it lands on the heading as the link did), and focuses the
  section. It is centred on that open only.
- **Display only.** Never an input to the answer, a row's words or an
  alert. Pinned by `test/tt-scroll.test.ts`, `e2e/timetable-scroll.spec.ts`
  and the wide notification case in `e2e/alert.spec.ts`.
- **Differs from the apps.** The web lists today's departed rows above the
  next boat, so centring does visible work there. The apps list no boat
  that has left (except the boat you're on), so for the answer's boat their
  list stays at the top.

### The track (the stable rail, on the panel's foot)

Built on the track continuum
([../design/track-continuum.md](../design/track-continuum.md); its
questions B to J are built with the spec's defaults). It replaces the motion
draft's track: its piecewise poses, the rescale cross-fade, the mirrored
lingering boat and the sail-off are gone from the board. The panel's foot draws the
engine's `continuum()` and `continuumLayout()` (`src/lib/engine/track.ts`,
pinned by `service/fixtures/track/continuum.json`): the wave, **every
boat on the timetable within the window W at its own time**, the lamp buoy
(your cut-off for the way you're getting there), the plank pier to shore,
and the lane under the wave for captions and the boarding label.

- **Where the code is.** `src/lib/client/track-motion.ts` is the motion
  model, pure and DOM-free: `RailScene` turns successive rails into tweens
  (the minute step, the buoy's slide with each crossing's look change and
  the light's hop, the departure under the pier, fades, the tap's wobble,
  the caption's fade and its tie), plus the ambient (`AmbientWave`), the
  caption's line breaking (`wrapCaption`, CJK between characters), its
  place (`captionLeft`) and the tap's target (`nearestTarget`,
  `railTargets`). The view numbers it shares with the apps are the
  fixtures' `motion` block (`test/track-motion.test.ts`).
  `src/lib/client/track-foot.ts` draws a frame into one inline SVG inside
  `#sea` by setting attributes only (no inline styles: the CSP is
  `'self'`), owns the frame loop, the caption's lifetime, hover, the
  keyboard and the screen reader's elements. Colors and strokes are classes
  in `board.css` on the tokens.
- **What is drawn** (back to front, `motion.drawOrder`): the wave up to the
  berth, missed boats (`pastLeave`, a dashed outline) and the departed
  boat, the buoy on a 3 px `panel` halo (so it is drawn in front of a
  missed boat whose hull overlaps it), later options (`later`, `parked`: a
  `panel` outline, 1.5 px `ink2`), your boat (the one solid mark with its
  blue speed dash), the pier, the wave over the pilings, then the caption's
  tie. A crowded later boat is a bead (an `ink2` dot) and a crowded missed
  one a dashed ring, each in its own time place; a crowded parked boat waits
  as a bead at the rail's start (`continuumLayout`). Below a 240 px panel,
  in `rest` (expired, unverified, coverage unknown) and with no route, the
  foot is the still wave with no boat, buoy or pier.
- **x belongs to the timetable, never the mode.** `main.ts` computes the
  rail with the answer (same board, plan, fix and instant), adds
  `rail.nextChange` to the one render timer and hands it to the foot. W is
  per route and plan: with the mode row shown (`otherWays` in `main.ts`),
  the board works out, for every way the row offers, the plan a tap on it
  would set (chooseMode's writes, never saved; `HereSession.wouldBe`, which
  keeps nothing) and passes the slowest T_eff as `slowestMinutes` (a
  drive's without its boat's line plus the terminal's largest, as on Apple,
  so a line window never changes W during the day), so no mode switch
  rescales the rail. Without the row (location off) it is the plan's own.
- **Motion** (spec §4). A minute step glides every boat one minute (1.2 s);
  the buoy stays. **A mode switch moves only the buoy**: a 600 ms sine
  ease-in-out slide; each boat it crosses changes its look over 250 ms from
  `continuumLookDelay` (125 ms before the buoy reaches its bow) and the
  light hops in one beat at `continuumLightHop`; no boat moves. Leave-by
  passing with no slide cross-fades the look (600 ms). A departure glides
  the boat on past the berth under the pier (1.2 s) to 55 %, then 32 % in
  its second minute (drifting 10 px over the two), then it fades. A new
  sailing in W fades in (300 ms). Another pair or a new W cross-fades the
  whole rail (200 ms); more than a minute at once (a tab back) cross-fades
  in place. First data draws the wave on (700 ms). A new panel width puts
  everything in place at once. **Reduce Motion:** steps jump, the buoy
  fades in at its new place (200 ms) and the looks cross-fade together
  (200 ms); the rail coming or going (a stale answer, data arriving) snaps;
  no wobble.
- **Captions** (spec §5). A tap or click goes to the nearest glyph along
  the track within 36 px, anywhere over the foot (`#sea`, under every
  control); open water hides the caption. The engine's `marks` give the
  words: the bold `title` in `ink`, then the status after a layout dot
  (`5:20 ferry · your boat · leave by 5:01`; the buoy `Leave by 5:01 ·
Drive 14 min + 5 min margin`). It sits in the lane under the wave,
  centred under its glyph and kept 16 px from the panel's edges, tied to it
  by a 1 px `ink2` hairline with a 1.5 px dot at the glyph end, and fades in
  over 200 ms with a 2 s wobble of the glyph (the motion draft's §17.1
  numbers; no haptic or sound on the web). It lasts 4 s (and while the
  keyboard stays on its glyph), then fades; a second tap on the same glyph
  hides it; another replaces it. It follows its sailing: on a mode switch
  it re-words (250 ms from 25 %) and its 4 s start again. The row of that
  boat on the main screen gets an 8 % `blue` wash (`tr.echo`). A mouse
  resting 300 ms on a glyph shows its caption until the pointer leaves; a
  click pins it. While a caption shows, the resting `Likely boarding` label
  steps aside.
- **At the terminal** nothing says when to leave for today's boats, whatever
  boat is picked ([track-continuum.md](../design/track-continuum.md#at-the-terminal)):
  there is no buoy, your boat's caption is the headline
  (`5:20 ferry · Departs in 32 min`) and a later boat's is its row's arrival
  (`6:05 ferry · arrives 6:30`). A boat after midnight keeps its leave time.
- **The lane never moves anything.** `.sea` is `28px + lines × line
height + 5px` in every state. `lines` (1 to 6) is the most any caption
  this plan can show needs at this width, text size and language: the
  engine's `captionWidest` (every boat caption at the widest time), its
  `buoyCaptionWidest` (every buoy the plan can show, whatever the way or
  the time) and the buoy's caption in every offered way, wrapped by
  `wrapCaption` and
  measured on a canvas in the lane's own font with 3 % to spare, and the
  boarding label's two lines when it can't fit before the berth. A tap, a
  mode switch or a minute step never changes it (`e2e/track.spec.ts`).
- **The label.** `Likely boarding` (the engine's `track().boarding.label`,
  still from today's `track()`, no time) after the engine's warning glyph,
  `aria-hidden`, at the berth under the wave, 12/15 medium `ink2`, in rem
  up to a 22 px cap.
- **Accessibility** (spec §6). The drawing, the caption and the label are
  `aria-hidden`; the track is an SVG `role="group"` labelled with the
  engine's `groupLabel` (`Today's boats on the timetable. Their places
aren't tracked.`), with one `rect role="button"` per drawn glyph in the
  engine's `marks` order (departure order, the buoy after your boat), each
  labelled with the mark's `spoken` sentence. They are 44 × 56 px along the
  rail, transparent, and take no pointer events (the foot's own nearest
  rule does). One tab stop (a roving tabindex: your boat, else the first);
  Arrow Left and Right, Home and End move along the track and show each
  caption; Enter and Space show or hide it; Esc hides it. The focus ring is
  a 2.5 px `blue` stroke on the element. Positioned by SVG attributes, as
  the CSP wants (the spec's "transparent `<button>`" is an element with the
  button role here). The engine's `track().boarding.spoken` stays a
  visually hidden item in `#notes`, as before, never in `#live`.
- **Ambient.** The wave drifts toward the pier one wavelength a minute and
  each hull bobs ±1.5 px over 6 s (beads and rings sit on the water). One
  `requestAnimationFrame` loop, at most 15 fps for ambient-only frames and
  every frame while a step, slide, fade or wobble runs; no frames when
  nothing moves. It runs only while the rail counts down, the shown answer
  is current (before the earlier of `nextTextChange` and the rail's
  `nextChange`, plus 2 s), the tab is visible, the foot is on screen, no
  `<dialog>` is open, and neither `prefers-reduced-motion` nor the Wave
  motion switch says no.
- **Wave motion** (Settings → Display): unchanged, the page's own pause
  control (WCAG 2.2.2); the boats still step with the timetable.
- `prefers-contrast: more` draws the wave at 100 %; `forced-colors: active`
  uses `CanvasText`, `Canvas` and `Highlight` (the focus ring).
- **Not built (follow-ups for the owner):**
  - The track on whenboat.com's hero clock (the static wave and boat).
  - The disclosure sentence on `/support` (waits for the owner's wording).
  - Today's `track()` still gives the boarding label and its spoken
    sentence; `trackLayout()` and the superseded fixture groups are gone
    (2026-12-09), and every panel on every platform draws the rail
    (track-continuum.md "What's built").
- **Not checked:**
  - Safari and Firefox. Every track test runs in Chromium only: SVG
    `role`, `tabindex` and `:focus-visible` on a `rect`, the canvas
    measure against the SVG text's own width, and VoiceOver's and NVDA's
    reading of the group are untested there.
  - Right-to-left. `[dir="rtl"] .track` mirrors the drawing, which would
    mirror the caption's text and leave the tap targets unmirrored. The
    board ships no RTL language.
  - The lane's height in zh and vi at the largest text, and the strings in
    es, zh-Hant, zh-Hans, tl and vi (first drafts, owner question J).

### Recompute scheduling

No per-second ticking. After each render the script sets a single
`setTimeout` for the earliest of: `nextTextChange(answer)` (the next
terminal-local midnight, the countdown's next minute boundary, the 3-hour
boundary while the headline is absolute, or the deadline), any shown row's
leave-by or departure, a departed boat's timetable arrival (the boat
you're on leaves the rows then), the track's `nextChange` (boarding starts,
a boat steps, reaches the pier, sails off or leaves the rail), the armed alert's `fireAt`, the commute's next window
end, and local midnight. `visibilitychange` and `focus` re-run it immediately, which
also catches deadlines that passed while the tab was throttled. When the
answer moves to a different sailing it fades in once over 200 ms (none
under `prefers-reduced-motion`). A sailing is its boat here (the pair, its
service date and timetable time), so a new timetable that only renames its
trip id doesn't fade or re-announce the answer.

## Preferences and URLs

The board follows the commute model
([domain/commute-model.md](../domain/commute-model.md)): no saved commutes,
no windows. A place has a name only when the rider saves one
([Both ends of the trip](#both-ends-of-the-trip)). The engine picks the trip (`chooseTrip`), and
Settings holds a pace, a buffer and a time to each terminal. **Not checked
on a real phone or with a real rider's stored data** (see
[Not verified](#not-verified)).

**What is stored** (this browser's localStorage only; never in a URL, a
request or the console):

| Key                   | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Module            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `wb:prefs` (schema 9) | `useLocation` (the rider's wish, never the browser's grant), `pace` (a step id from the engine's `PACES`), `bufferMinutes` (`Arrive early`, the stepper 0–30, default 5; a 0 stored at schema 6, whose default was 0, becomes 5 once, as on the apps, and the schema saved with it marks that as done, so a 0 the rider chooses is kept; only a rollback or a tab still open on a schema 6 build can save a 0 that is reset again; every other stored value is kept, a migrated margin up to 60 too, and only nothing stored, Reset (`resetPrefs`) or a non-number takes the default; `Forget my trips` changes no setting, and may first finish the move below), `gettingThere` (`walk`, `bike`, `drive`, `other`: the default for a terminal with no way of its own; a stored `auto`, the retired `Walk or drive`, becomes per-terminal choices once (Drive at each terminal the rider drove to: `drove`, or a drive in `wb:trips`, read beside the preferences at load; the engine's `gettingThereMigration`), and the sanitizer reads any other unknown value as `walk`), `gettingThereAsked`, `terminals` (per terminal: `typedMinutes`, `ownTime`, `gettingThere` (its own way of getting there; none means the default), and `drove` for a migrated drive leg, which keeps the boarding line), `carriedMinutes` (a browse time the rider had changed, for every terminal with no time of its own), `moved` (what the migration didn't carry, until the rider has read it), `ends` ([both ends of the trip](#both-ends-of-the-trip)), `clock`, `waveMotion`, `mapLight`, `mapWeather` and `directionsApp` (each only once the rider picks one), `telemetry` (off; v1 has no switch). An older build's `commutes`, `defaultCommuteId` and `browse` are deleted at load.          | `client/prefs.ts` |
| `wb:trips`            | The trip memory: the engine's entries (`date`, `near`, `from`, `to`, `firstAt`, `lastAt`, `boatAt`, `picked`, `guessed`, `est`, `seeded`), at most 120, pruned by the engine at 8 weeks. An empty list (`[]`) says they were forgotten while [the old commutes](#moving-and-deleting-saved-commutes) they came from can't be deleted yet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `client/trips.ts` |
| `wb:pick`             | The manual pick (`from`, `to`, `setAt`, `lastShownAt`, `at`), erased when it lapses (2 hours after it was last shown).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `client/trips.ts` |
| `wb:hint`             | `Not your trip? Tap to change.`: the visits it has shown on and whether the rider has used the picker (two numbers; nothing about a trip).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `client/trips.ts` |
| `wb:asked`            | When this browser was asked for location (the card or a tap).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `client/trips.ts` |
| `wb:tripsTable`       | The version of the travel table the remembered trips' estimates came from ([travel-time.md](../domain/travel-time.md#usual-time-and-the-travel-table)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `client/trips.ts` |
| `wb:route`            | The last trip the rider picked, or a migrated commute's: the seed when nothing is remembered. `Forget my trips` erases it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `client/route.ts` |

The other keys (the alert, language, theme, map view, `More exact times` and
dismissed notices) are in [inventory.md](../privacy/inventory.md).

Every read is tolerant: a value this build can't read is dropped field by
field or entry by entry, never thrown on. Reset removes every `wb:` key and
writes nothing back (`resetPrefs`). Loading writes only
[the move from saved commutes and the deletion of the old copy](#moving-and-deleting-saved-commutes).
A new visitor's preferences are first saved when the rider does something
that is stored (`prefsFirst` saves them just before the first other rider
key), so "a last trip and no preferences" keeps meaning a rider of the build
before.

Saved terminal ids are read through the catalog's `retired[].replacedBy`
(`resolveId`) everywhere: the trip memory, the pick, the per-terminal times,
the armed alert.

**The trip on screen** (`main.ts`, "which trip"): `settlePick` runs on every
draw (a lapsed pick is erased, not only ignored), then `chooseTrip` with the
memory, the pick, the last trip, the located terminal and the freshest
fix's straight lines, speed and `onLand` (`HereState.tripFix`; rule 5,
[commute-model.md](../domain/commute-model.md#never-towards-where-you-are-rule-5)).
It runs again only when the page is shown, the rider taps, the located
terminal changes, a new fix turns the trip on screen round
(`neverTowardsHere`) or the data changes, never on a timer tick, a setting or
a route answer. A pick is renewed once a visit, when the visit first shows it.
A new timetable version chooses again but is never announced. The caption
above the route is the engine's (`NEAR YOU`, `YOUR WAY BACK`, `DEMO LOCATION` for a synthetic table; none for a pick), heard as a prefix of the From
picker's name (`Near you. From`); a change the rider didn't make is said
once in `#live` with the engine's `tripAnnouncement`, in the same write as
the answer's own words when the answer moves too (`Now showing … to …. Leave
in 12 min. …`), so a polite region never drops it. Under a trip the board
picked itself (located, or from real remembered trips) one quiet line,
`Not your trip? Tap to change.` (`#trip-hint`, `aria-hidden`), shows on at
most three visits and goes for good at the rider's first pick (`wb:hint`).
A flip, either picker,
a share link and a notification click are picks: the pick is stored and
recorded in the memory at once and always wins until it lapses. A picker
changes one end by the engine's `pickStop`
([commute-model.md](../domain/commute-model.md#a-pick-changes-one-end)):
picking the trip's To as From swaps the trip, and a From with no boat to the
old To gets the likely destination. A pick replaces
the look the board recorded by itself in the same visit, never an earlier
visit's. A look recorded later by the 10 s timer is never `picked`, even under a pick. `Closest to
me (…)`, the first option of the From picker where location is available,
names the located terminal, `Not found yet` or `Location is off` in its
brackets, drops the pick and goes back to automatic; while the browser blocks location for
the site it asks nothing, leaves the switch as it was, and says `Location is
off for WhenBoat` under the route. Under it, while location has placed the
rider, the `Near you` group lists the engine's `nearYou` rows (
[commute-model.md](../domain/commute-model.md#near-you-the-pickers-closest-terminals)):
the located terminal or candidates, then the terminals within 30 minutes
of the fix `nearHold` last acted on, the quickest way there first, at most
4, and no group when that is one terminal or every terminal listed. `HereState` keeps that fix and the instant it
was read in memory beside the hold (`nearFix`), never stored, and drops
nothing else; `HereSession.nearYou(listed)` is empty with the switch off or
without the grant. `All terminals` then lists every terminal by name, the
ones under `Near you` included (a terminal can be in both groups; selecting
either is the same pick). Names only. The address bar never carries a trip
the engine chose. Each look is recorded with the engine's `recordLook`
(times rounded as the engine rounds them).

**Settings** is a `<dialog>` in which every control acts and is saved at
once; `Done` and Escape only close (no Save, no Cancel, nothing to
validate). `Your timing`:

- the migration note, while there is one;
- `Time to <terminal>` first, for the terminal on screen (5 to 60 minutes
  from a short list), shown when no estimate is in use: location off,
  `Custom time`, or a terminal with the rider's own time, which also offers
  `Use WhenBoat's estimate`. With location off the rows read Time to the
  terminal, Arrive early, Use my location, as on the apps;
- `Your pace` (the engine's three steps and their lines), only with
  location on; the help line shows the estimate in hand before and after
  (`From here now: 30 min → 38 min.`, heard from `#s-pace-heard`);
- `Arrive early`: a stepper, 44 px − and + around a box that also takes a
  typed number (0–30; an empty box changes nothing, a larger number is held
  at 30; heard `None` at 0). A migrated buffer above 30 is shown and kept
  until the rider changes it; − steps down by one from it, + stops at 30;
- `Getting there` (Walk, Bike, Drive, Custom time:
  the engine's `GETTING_THERE`), only with location on. WhenBoat never
  assumes a car: a new rider walks. The choices are words only, no icons
  (the apps draw a quiet glyph beside each choice in
  Settings; the board has none: owner question B14 in travel-time.md);
- `Use my location` and its status rows ([below](#from-where-you-are-location)),
  with one line under it while location is off (`Your location stays in this
browser unless you turn on More exact times.`), and the `More exact times`
  switch and the whole of what location does once it is in use;
- `Trips WhenBoat remembers`: every stored field of every entry in words,
  with full terminal names, newest first under day headings (`Today`,
  `Yesterday`, else the date), the pick while one is stored, the
  retention line, and `Forget my trips` (asks once, then erases `wb:trips`,
  `wb:pick` and `wb:route`). It works with location off;
- `Directions open in`, last ([below](#directions-to-the-terminal)).

The other sections and their order are in
[components.md](../design/components.md#settings): `Display` (language, clock,
theme, `Wave motion`, `Light on the 3D map`, `Real weather on the 3D map`), who
makes WhenBoat, `About` and `Reset`. `Privacy` shows only in a build with
[route counts](#telemetry), and the policy link is in About. There is no
separate Leave alerts section on the web: its one alert is set from the
board. About names the timetable this browser has, as the apps' About does:
`Timetable: San Francisco Bay Ferry · version sb-2026-12-04-dbd47722 ·
verified through Sun Feb 28` (`timetableAbout()`; `Demo (synthetic)` for
synthetic data), filled when the dialog opens. It names the timetable that
answers today (`scheduleInUse` in `cache.ts`, the version `boardFromCache`
reads), so a new version whose day files haven't arrived isn't named until
it answers. A card above About says who makes WhenBoat, with the author's
photo and links to their website, Buy Me a Coffee and the source code
(`web/src/lib/author.ts`). `/support` asks riders for that version when they report a
wrong sailing. The board itself never shows a version id.

**The leave-by.** Every plan is the engine's `commutePlan` (`commute.ts`):
the usual time to the terminal (typed, else learned from the memory's
estimates, else 10 minutes), the pace, the buffer, the terminal's boarding
line and the location state. The footnote is the engine's
(`10 min to the terminal + 5 min early`, `30 min walk from here`, `38 min
walk from here at your pace + 5 min early`, `23 min drive from here + 8 min
line`, `16 min bike ride from here`). A firm, current fix may give more time
than the rider's usual time, only for today's boats within 90 minutes and
never below the band's floor. Any other estimate only moves a leave-by
earlier ([the rule](../domain/commute-model.md#the-candidate-the-hold-and-the-basis)).
A rider standing at the gate gets the boat's own time with the engine's
at-the-terminal words.

A route's link is exactly `/?from=<slug>&to=<slug>`. A boat's link is
`/boat/<boat>`, with `to` and `due` for an arrival
([flow](../flows/share-a-boat.md#open-the-link)). A view of the 2D Live boats
map is `#live-boats/<zoom>/<lat>/<lon>`, never one centered on the rider
(`viewHash` in `live-boats.ts`). Preferences never enter a URL. The trip in the
address bar is rewritten only on a page opened from a share link. An e2e test sets distinctive minutes, then asserts no request,
navigation, copied link or telemetry body contains them.

### Moving and deleting saved commutes

`startPrefs` (`client/old-commutes.ts`) runs at every load, before anything
draws. For stored preferences at schema 5 or lower, or a browser that has
rider keys and no preferences, `loadMigrated` works out the move with the
engine's `tripFromCommutes`, and `startPrefs` stores it. Then it deletes what
is left of the old copy
([the rule](../domain/commute-model.md#the-old-copy-is-deleted)).

**What moves** (`test/commute-migration.test.ts` runs every stored shape,
schemas 0 to 5, and service/fixtures/migration/cases.json, the spec's plan H,
which Apple and Android run too):

- The rule: no route's leave-by moves later on the day of the update
  (`test/commute-migration.test.ts` "before and after", a mixed stored
  shape route by route). Pinned by migration/cases.json with Apple
  and Android.
- Each terminal's time is the longest minutes any commute leg leaving
  from it had (`ownTime` for a bike or transit leg, so it stays the
  rider's until `Use WhenBoat's estimate`; `drove` when a drive leg left
  from it, so that terminal gets its own Drive). A browse time the
  rider changed from 10 fills the browsed pair's two ends and is carried
  (`carriedMinutes`) to every terminal with no time of its own.
- `Arrive early` is the largest margin the rider had anywhere: every
  commute leg and the browsing margin (5, the old default, for an old
  rider with nothing set). A new visitor gets the default 5. A margin above the
  stepper's 30 is kept as it is.
- `Getting there` comes from every commute's legs' modes; `Use my location` from
  `estimateFromLocation`, and with it the ask counts as answered.
- The trip memory is seeded with one entry per leg of the default commute
  (dated yesterday, marked `seeded`, shown as `from your old commute`), only
  when no memory exists yet, so a second migration after a rollback never
  overwrites real trips. A last trip that is neither direction of the
  default commute is one seeded picked entry at noon. A browse-only rider
  gets the seed and no entry; one who browsed by `Drive` with location on
  gets `Getting there` Drive.
- A saved commute that can't be read is skipped, and the others move.
- What isn't carried over (commute windows, commute days, place names,
  parking minutes) is listed once: a line under the route (`#moved-note`,
  shown after the ask has been answered) and the note at the top of `Your
timing`, until the rider taps OK.

**How it is stored and deleted** (`test/old-commutes.test.ts`):

- **Order.** The record of the ask, the seeded trips, the last trip, and then
  the preferences, which replace the old copy in the same write.
- **A write that fails** holds back the preferences, so the old ones stay as they
  were and the next load does the move again. Trips that don't fit also hold back
  the last trip, as the next move reads the old one. Until then the page runs on
  what the move worked out, and tries what is missing before each thing it stores
  and after each thing it removes. What another tab has stored since is never
  written over.
- **A setting changed meanwhile** is stored in any case, and what is missing is
  tried again in the room the old copy leaves, the ask and the last trip first.
  The rider's minutes are in the setting. Trips that still don't fit last only as
  long as the page.
- **`Forget my trips` meanwhile** stores the preferences first, as only the old
  copy can bring the trips back. If they don't fit, `wb:trips` is stored empty
  until they do, and the next load then moves no trips and no last trip. Reset
  drops all that is owed.
- **Another open tab** drops its own copy of the trips and its pick too, with any
  it couldn't store yet and the last trip that goes with them. It leaves the old
  copy alone while another tab's move still has trips to store. A tab hears only
  of changes to storage, so when no trips are stored `wb:trips` is written empty
  and removed again (`forgetDevice`, `tripsFromOtherTab`).
- **Under 10 characters of room** that empty `wb:trips` doesn't fit. The old copies
  of schemas 0 and 1 can be shorter than the preferences that replace them, so
  then those may not fit either. The trips from the old commute come back at the
  next load, or from another open tab that still had them to store.
- **What goes:** `commutes`, `defaultCommuteId` and `browse` in `wb:prefs`, and
  the key `wb:override` (the old manual flip). Every other field stays as it is
  stored. The schema stays 9: the fields decide, so a copy an older page writes
  back goes at the next load.
- **What is left alone:** preferences from a newer build, which the board reads
  as far as it knows them, and ones it can't read at all, where it uses the
  defaults. The first setting the rider changes replaces either.
- **A tab from before trips** that saves its settings drops every newer one. A
  newer tab that is open stores its own again (`prefsFromOtherTab`). With none
  open the rider's minutes are lost.
- **A rollback** to a build from before trips finds no commutes. Its first save
  drops the rider's minutes, pace and places.

## Foreground alert ("Remind me to leave")

- Opened from the answer. The sheet shows the terminals,
  the sailing, editable access and margin, the alert time and the engine's
  summary (`planReminder`), and says **"While this page is open — for alerts
  when the page is closed, use the WhenBoat app."**
- **An open sheet stays live**: every `render()`
  redraws it (`sheet.update()`) from the same clock, data and in-memory fix
  as the board, so the alert time that passes turns into `Time to leave
now`, and a fix that lands under it brings the cannot line, without
  reopening. The sheet also keeps one timeout of its own, at the alert time
  of the minutes typed in it, the one instant the board's timer may not
  wake for; it is cleared when the sheet closes. The steppers are the
  rider's and are never rewritten by a redraw. When a redraw disables
  `Set leave alert` while it has the focus, the focus moves to the first
  offered boat's button, or to Close when none is offered, never to the
  page behind the dialog. When the sheet's own alert sounds (or is removed,
  also in another tab) while it is open, the `Boat horn set for 5:00 PM` line
  is cleared, so it never sits under `Time to leave now`.
- **Travel minutes** go up to 240, or to the default the sheet opened with when
  that is more, such as a long drive from a saved place.
- **The alert's terminals are saved ids like any other**: before each
  reconcile they are read through `resolveId`, so a new timetable that
  renames a terminal keeps the alert on its boat under the new id
  (reconcile then re-keys the sailing by its day and departure), never
  `That sailing is no longer in the timetable`. A terminal retired with no
  replacement stays as saved. An open sheet does the same with the
  terminals it was opened on, before every redraw (`SheetDeps.resolve`), and
  then finds its boat by day and departure, with or without an alert: a
  rename that lands while the sheet is open leaves it on its boat, still
  armable (`e2e/alert.spec.ts` "renames the
  terminal under an open sheet").
- The sheet follows the design's reminder sheet: `Route and ferry`
  (From, To, Ferry), `Your timing` (minutes, margin, and a Sound choice:
  Boat horn / Quiet), the alert block on `panel` (`ALERT AT`, `5:00 PM` at
  40 pt, the engine's summary), the outcome line with a filled bell only
  after the timer is armed, a filled blue `Set leave alert` /
  `Update leave alert` button and a `Remove reminder` text action.
- Arming with Boat horn needs a click, which primes `<audio>`
  (`/sounds/horn.m4a`, WAV fallback; the real "toot-toot" recording) with a
  muted play/pause. If priming fails the confirmation says the alert will be
  visual only (`Quiet alert set…` semantics). Quiet never touches audio and
  never plays the horn; the banner and any notification still show.
- One alert at a time, stored in `wb:alert`. On the answer's sailing the
  panel's action reads `Reminder set · 5:00 PM` with a filled bell and
  nothing else is added to the panel (the sheet already says it works while
  the page is open); the armed row shows a filled blue bell. An alert on
  another sailing or route (changing the viewed route keeps it) gets one
  quiet line, `Alert at 5:00 PM for the 5:20 PM ferry from San Francisco to
Alameda Seaplane.`, with `Edit alert`. That button (or the panel's action)
  edits or removes it. The sheet's Ferry row reads `5:20 PM · Mon Dec 7`,
  and the engine's summary is drawn with no-break spaces before each `·`
  and inside `5:00 PM` (layout only).
- **Delivery.** When the timer hands the alert over, on time or late (a
  throttled, hidden, closed or sleeping tab), the engine's `deliver()`
  decides what it shows, with the board for the alert's pair at that
  instant (leave-time.md, "Delivery"; `applyDelivery` in `alert.ts`):
  nothing once the boat has gone (the alert ends), the removal notice if
  the sailing was cancelled, skips the stop or is gone, and otherwise the
  alert itself, in the engine's words, worded at delivery from the board
  (so a 12/24 h change since arming shows); only with no board at all does
  it show the body saved when it was armed.
- Back on a page after the alert was due, with a poll missed while it was
  hidden, the live data is read first (`checkFirst`), so a boat cancelled
  meanwhile never sounds. The alert waits 3 seconds at most, and not at all
  when the read fails (offline).
- On time (≤ 2 min late): the horn plays once, a `role="alert"` notice under
  the answer panel (ⓘ in blue, ✕ to dismiss) shows
  the engine's title and body (always, and it says so if the browser blocked
  sound), the tab title becomes "Leave now · …", and a system notification
  appears only if permission was already granted. The page never asks.
  The notice and the tab title end when the boat goes (see Reconcile).
  While Live boats is open the notice, and the removal message below, is a
  card over the map, under the map's buttons, and it goes back above the
  rows with the board. It is one element: `#alert-region`, the live region
  around it, is never hidden and moves with the tab (`placeNotice` in
  `live-boats.ts`), so a screen reader has it before it has any words. The
  card takes no focus, and the map takes taps around it. On a phone the list
  stops below the card, so its handle stays free, and the 3D map's zoom
  buttons go while there is no room for them between the two. On demo data the
  notice says `Demo timetable`.
- More than 2 min late, with the boat still in port: the same notice, the
  same words (`Time to leave for the ferry` / `Leave now for the 5:20 PM
ferry from …`), the same tab title and notification, but no horn, and one
  line that says why: `This page was in the background or closed when this
alert was due, so no horn played.` (none for a Quiet alert). It offers no
  other boats and never names the planned 5:00: it is stamped with the
  delivery instant (`handledAt`; a system notification is created then, so
  the browser shows that time). It ends when the boat goes
  (`mobile-alert-late.png`). A page opened after that shows nothing for it.
- A sailing that realtime cancels, that now skips the stop, or that a new
  timetable drops turns into the engine's removal message (`The 7:00 PM
ferry was cancelled, so its reminder was removed.`, `That sailing is no
longer in the timetable`) with up to two later boats
  (`mobile-alert-removed.png`).
  Each offered boat is the engine's `alternativeLabel`, named by the day it
  departs (`Use the 6:05 PM ferry`, `Use the 5:20 PM ferry on Wed`): one tap
  arms it with the same travel time and margin, primes the horn, announces
  the engine's confirmation and moves focus to the answer's `Reminder set`
  action (or the armed line when it's for another sailing). From Live boats
  the tap also opens `Next boat`, where both are. Nothing
  re-arms on its own. The reminder sheet names its offers the same way,
  and a sheet open on a sailing a new timetable dropped offers the boats
  the notice offers: the ones after its last-known departure (engine
  `sheetUnlisted`; `planReminder` has no sailing to anchor to;
  `mobile-reminder-gone.png`). When only that day's file is missing the boat
  isn't gone: the sheet keeps it, says `No verified timetable for tomorrow
yet` and offers nothing, and an alert stays set with `Remove reminder`.
- **Reconcile.** Every render follows new data (a sync, a realtime poll,
  the cache on load) or a timer, and first runs the engine's `reconcile()`
  on the stored alert against a board built for the alert's own pair, with
  its saved minutes and sound (`applyReconcile` in `alert.ts` stores the
  outcome):
  - a new timetable that renames the sailing's trip (exactly one sailing
    with the same service date and timetable time, on a board that
    verifies the date) re-keys it silently: the stored `key` and
    `sailingId` follow, the alert instant stays, nothing is announced, the
    bell moves to the renamed row and an open reminder sheet follows it,
    keeping its confirmation line; with none or several such sailings it is
    gone (below), and a board that doesn't verify the date never re-keys it.
    A sheet open on a sailing with no alert finds it the same way (the
    engine's `sameSailing`), so arming it after a rename arms the renamed
    boat;
  - a fresh earlier estimate moves it earlier (`5:00` → `4:57`): the timer
    holds the new instant, the answer's action reads `Reminder set ·
4:57 PM` and the live region announces `Boat horn set for 4:57 PM` once;
  - a deadline pulled into the past while the alert is still ahead sounds
    it now, once;
  - never later: a delay, an estimate that goes stale or disappears, or the
    same data again leaves it where it is (no second confirmation, no
    second horn);
  - a cancellation, a skipped stop or a sailing gone from a timetable that
    verifies its date removes it, with the message above, even after it
    sounded (the rider may be walking); data that doesn't cover the date
    never does;
  - a boat that has gone (`now ≥` its effective departure: a fresh earlier
    estimate, else the timetable time, else the saved time) ends the alert
    silently, whatever it showed: an armed alert never sounds, and a
    sounded or late notice and the "Leave now" tab title go (rule 1: never
    `Leave now` for a boat that has gone). The board wakes for this on its
    own timer (`alertWakeAt`: the alert instant while armed, then the
    engine's `reminderDeparture`), so it happens on time on a view whose
    answer doesn't change for hours. A system notification already shown
    belongs to the browser, as the apps' delivered notifications belong to
    the OS;
  - a removal notice says no `Leave now`, so it stays after its boat's
    departure while it offers a later one, and ends at midnight in the
    terminal's time zone on the day its boat departs (the engine's
    `removalHolds`; the board wakes with `removalWakeAt`). It also goes when
    dismissed, and on a load an hour or more after it was shown.
- A click on the system notification focuses the page and shows the
  alert's route and day as a pick (always, even of the trip already shown,
  as on the apps), without persisting it to `wb:route`.

## From where you are (location)

The board asks for location once, falls back quietly when the answer is no, and uses the
same engine as the apps (`near.ts`, `pace.ts`, `trip.ts`, `travel.ts`,
`commute.ts`). whenboat.com never asks (`Permissions-Policy:
geolocation=()` there). "On the way" progress (`live-activity.md`) is not
built on the web.

- **Too far from here.** `HereState` keeps each lookup's straight line
  (`straightFromHere`); with no band in the rider's way, `HereSession`
  gives the plan the hold, the straight-line floor near departure (the
  longest answers: `unbandedBasis`) and `tooFar` for a
  walk or bike out of reach, and the board hides the directions link
  (`directionsHidden`). The board doesn't ask that rule for a pair whose boats
  use another operator's gates (`tableApplies` is false), so San Francisco →
  Larkspur keeps its link. `unplaced` (location on, nothing to place the rider)
  goes on the plan the same way ([travel-time.md](../domain/travel-time.md#too-far-from-here)).
- **The ask.** A first visit with no route in the address shows one card
  under the route (`#ask`, a region named `Use your location`): `Where are
you leaving from?`, the spec's line, `Your location stays in this
browser unless you turn on More exact times.`, `Use my location` and
  `Not now`. It takes no focus, announces nothing and raises no prompt by itself; the board works at once under
  it. Either button records `wb:asked` and the card never returns. A visit
  from a share link shows no card, only `Set where you're leaving from`
  above FROM (`#set-from`). `Use my location` (`#use-location`) shows on a page with no trip yet. A migrated rider whose location was off sees the card once.
- **Fallbacks.** Refused: nothing asks again by itself. `Current location` in the
  `Leaving from` sheet, and the greyed mode row beside a typed time, open the location sheet
  ([mode-picker.md](../design/mode-picker.md#with-location-off)). Its `Set a custom time` opens
  `Leaving from` on `Custom time` with the focus on the minutes, or Settings when there is no
  answer on screen to set them for. Settings shows `Location is off for WhenBoat` with the help line.
  A long way from every terminal, or outside the table: after the rider's
  own tap only, one line under the route (`#loc-note`, a status), `You're a
long way from the ferry right now. Pick the terminal you'll use.`, and
  the board as it was. While a tap's fix is pending, and while a terminal
  waits for its confirming fix (between close terminals the first fix
  settles nothing for 20 s), it reads `Finding your terminal…`. An
  automatic fix never writes a line.
- **The closest terminal.** `here.where()` gives the engine's `nearHold`
  result. Two terminals that are close keep the earlier answer until a
  second fix agrees: the session takes one confirming fix 20.5 s after the
  first (`CONFIRM_FIX_MS`). The located terminal feeds `chooseTrip`; at the
  gate the answer is the boat's own time (`answer.atTerminal`).
- **Modules.** `location.ts` is the only door to the browser: a
  `LocationProvider` interface (the grant from the Permissions API, a
  one-shot `getCurrentPosition` with `{ enableHighAccuracy: true, timeout:
15000, maximumAge: 0 }`, never `watchPosition`) and the adapter `toFix`.
  `here.ts` is the immutable in-memory state (the latest fix, its lookups,
  the travel hold, the near hold). `here-session.ts` owns it with the
  provider, the table and the one timer. `travel-table.ts` fetches and
  shape-checks the table. Tests inject `test/fake-location.ts`.
- **Settings.** `Use my location` is a native checkbox with
  `role="switch"`, acting at once: on asks inside the tap; off drops
  everything in memory and keeps the remembered trips. The stored value is
  the rider's wish; the switch reads on only with the wish and the grant
  (`granted`, or a fix that came back since the page was last shown), so
  while Safari's prompt is open or a Chrome "Allow this time" has lapsed it
  reads off, `Your pace` and `Getting there` hide and the Time row shows. A
  grant that lapsed to `prompt` across a show is no location for
  `chooseTrip`, the hold or a look. A prompt dismissed without an answer is
  not a refusal: `Closest to me` and the switch may ask again. Status
  rows (only the sentence is a live region): `Location is off for WhenBoat`
  when the browser blocks the site or answers no while it reports the
  grant, with `Allow location for this site in your browser's site
settings, and check that your device lets your browser use location.`;
  and `Not using your location yet` with `Use my location` whenever the
  grant isn't `granted` and there is neither a usable band nor a fresh fix,
  so a rider is never left on a held number with no way back but the
  switch. The footer is the spec's Settings footer, ending at `…sends your
location nowhere.`, then `Turning this off keeps the trips it remembers.
Travel times come from OpenStreetMap data.` and `About this data` →
  `/licenses#travel` in a new tab.
- **When a fix is taken.** A tap (`Use my location` on the card, the quiet
  action, the Settings switch or button, `Closest to me`) is the only call
  that may raise the browser's prompt, made synchronously in the tap.
  Otherwise only while the board is visible, the switch is on, the ask has
  been answered and the Permissions API says `granted`: on a show (first
  render, or `visibilitychange`, which a return through the back/forward
  cache fires too), on a new from-terminal or way of getting there with no
  usable band, the confirming fix, and the re-fix from `refixAt` (pace/cases.json: 45 s
  before the band the answer uses expires, the drive floor's beyond the
  walk table; for a fix with no band in the rider's way, 45 s before it stops
  counting; and 75 s after a gate fix with no band; never sooner than
  15 s after the last answer). One at a time. A fix is taken whatever
  the way of getting there (the closest terminal still matters for
  `Custom time`), but never when the loaded table lists no terminals. The
  grant is read again just before every automatic fix; a hidden page never
  starts one; a result after a hide, the switch off or Reset is dropped.
  `render()` never asks; `here.settle()` after drawing does;
  `here.quiet()` before a render that mustn't be a trigger (another tab's
  `storage` event, a notification click).
- **The table.** `/data/sfbay-travel.deflate` from the board's own origin,
  read by the session when the board loads with location in use or at the
  tap (the directions link also loads it, through the same loader, with
  the switch off: "Directions to the terminal"), never per terminal or by
  position; kept in page memory (and the browser's HTTP
  cache, a day). A malformed table is no table. Without it no fix is
  asked for and the usual time stays.
- **The board.** One number, the one the leave time used: `30 min walk
from here`, `… at your pace`, `… from where you were at 4:48` while a
  hold outlives its band or a fix that gives none (kept by the rider's way,
  and released when the board is shown again more than 15 minutes later), then the buffer and the line, the operator words, and
  `© OpenStreetMap contributors` linked to openstreetmap.org/copyright
  (plus `Demo travel times` for a synthetic table). The engine's reach
  words stay: `leave now · might make it`, `can't walk there in time`
  (neither row is a tap target),
  and `past leave time` with no reach words for a rider standing at
  another terminal. A coarse fix, a timeout or a missing table gives no
  estimate and no comment: the usual time and its footnote. The way of
  getting there is chosen on the board itself, in [the mode
  row](#the-mode-row-getting-there-on-the-board) in the route;
  `Not walking?` is gone (and the engine's `askMode` with `Walk or drive`
  in 1.1).
- **Reminder sheet.** The travel minutes start at the engine's
  `sheetAccessMinutes` for the plan on screen (the estimate and the line
  when one is in use), with the estimate's caption under them while they
  are still the default. At the terminal they start at the usual minutes, with no
  caption, whatever estimate is held from the way there. Beyond the walk table (the drive figure as a
  floor under the usual time, no `here`) the sheet takes the same floor
  and line as the board's rows for today's boats, so `Remind me` never
  arms an alert later than the board's own leave-by. An at-the-terminal
  answer from a fix at the gate is redrawn the moment that fix stops being
  fresh (`TripHere.atTerminalUntil`), with or without a band. Arming saves minutes only (`accessMinutes`,
  `marginMinutes` = the buffer), so reminders, the alert timer and the
  notification work from the new leave-by with no other change.
- **In memory only.** The fix, bands and holds live in the session's
  private fields; `HereState` and `HereSession` print `Here(redacted)` and
  `HereSession(redacted)`. Never in localStorage, sessionStorage,
  IndexedDB, the Cache API, a cookie, the URL, the history, the console or
  a request; `test/location.test.ts` has a source check for those APIs.
  What is derived from location and kept is what the memory list
  shows: the trip, the terminal the rider was nearest (`near`, the pick's
  `at`) and the estimate's minutes and mode (`est`). `More exact times` adds
  one thing once the rider turns it on: the points it asked about, rounded to
  about 50 m, with their answers (`wb:ways`, [inventory.md](../privacy/inventory.md)).
  A reload or a closed tab is process death.
- **By bike** ([travel-time.md "Bike"](../domain/travel-time.md#bike),
  every number not checked and `bikeBoardingMinutes` PROVISIONAL). `Bike` in
  `Getting there` reads the table's bike layer through the engine, like
  walk and drive: `HereState` looks up all three modes for the
  from-terminal, `chooseMode` takes the bike band or none (the usual time,
  never a walk or drive figure; a terminal whose table has no bike layer,
  Angel Island in the shipped table, is the usual time), the re-fix comes
  45 s after the bike band's fix (maxAge 90 s). The words are all the engine's: `16 min bike ride from
here` in the footnote and the sheet's caption, `Can't bike to the 5:20
ferry in time` in the notes, `can't bike there in time` on the row and
  `Can't bike to the 5:20 PM ferry in time` on the sheet. The trip memory
  keeps a bike look as `est.mode` `bike` (`trips.ts` reads it; a mode this
  build doesn't know drops only the estimate), and the memory list says
  `16 min bike ride away` with the engine's `modeWord`. A terminal a
  migrated bike commute left `ownTime` keeps its minutes until `Use
WhenBoat's estimate`; choosing Bike doesn't clear it (owner question
  B4b). No new request, store or permission: the same table file, fetched
  as before.
- **Typed-only surfaces on the web:** the alert's notification and banner,
  the tab title, share links and the whenboat.com clock. `reconcile` and
  `deliver` never see location.

### The journey line

Not checked beyond headless Chromium. The board's route block carries the journey line
([commute-model.md "The journey line"](../domain/commute-model.md#the-journey-line),
[components.md](../design/components.md#the-journey-line)):
`You · 0.6 mi away · 26 min walk` above FROM, a dimmed You dot and a dotted
leg into the FROM ring, and three blue dots fading out after TO.

- **Strings:** the engine's `youLine` (journey.ts), drawn by `drawJourney`
  in `journey-ui.ts` from the same render as the answer. The engine's text is
  split on its `·` parts only so a wrap falls between them (`.you-part`
  is `nowrap`, `You` at weight 500); nothing is added, `You` included.
  Each part after the first carries its `·` in a fixed-width `.you-sep`,
  and `.you-flow` starts that width to the left inside `overflow: hidden`,
  so the `·` that starts a wrapped line is clipped: no line ends or
  starts with a dangling dot (as on Apple and Android).
- **Inputs:** the leg's basis is the answer's own `travelBasis` (answer.ts:
  the footnote's basis, so the leg is always the footnote's number);
  `atFrom` is the plan's `commute.atFrom` or the answer's `atTerminal`;
  `ownWay` is `Getting there` = `other` for FROM (`terminalSide`);
  everything about the fix comes from `HereState.journey` through
  `TripHere.journey`: journey.ts `youLocation` (labels/cases.json
  `youLocations`) on the current fix with the limits of the lookup the
  answer's number came from (drive for a drive estimate or the drive
  floor, else walk; the browser has no approximate grant to read, and the
  switch off, unsupported or the browser's no is `off`); the straight line
  from that fix to FROM's nearest walk point (near.ts `journeyCrowMm`,
  near/cases.json `crow`: none without the travel table, or past its 60 km
  axis limit); `hereBand` (the same fix gave a band in the chosen mode,
  which keeps the leg on a usual time the answer kept over it); and `atTo`
  (the gate test on TO). The board redraws just after the last instant the
  fix counts (`journey.until` + 1 ms), so the line goes then; between
  fixes the distance never changes.
- **Units:** the region of `navigator.language` through
  `Intl.Locale#maximize` (`en-CA` → km, `en-US` and a bare `en` → miles),
  into `distanceUnits`. No setting (owner question J5).
- **Accessibility:** `#you`'s dot, leg and words are `aria-hidden` (the
  directions link at its right end is the one thing on it a screen
  reader or Tab reaches), and so is the route's line column with the
  fading dots; the FROM `<select>` gets
  `aria-describedby="you-heard"`, a `hidden` span holding the engine's
  `line.spoken` (`0.6 miles away in a straight line, 26 minutes' walk`),
  removed with the line. Focus order and targets are otherwise unchanged.
- **Layout:** the route grid's rows are the leaving-from line, `.you`
  (spanning the line and stops columns with its own 18 px | 1fr grid), the
  mode row, the stops with the line and swap, and the arrive-by line. At very
  large text the swap has a row of its own, before the arrive-by line. The leg
  runs from
  under the You dot to the FROM ring's centre, which is drawn over it. The
  fading dots hang below the TO dot in the empty line column. Static, so
  Reduce Motion changes nothing.
- **Privacy:** the distance exists only in page memory and the element's
  text; nothing new is stored, sent or logged.
- Tests: `e2e/journey.spec.ts` (every state, worked by hand from the travel
  fixtures' synthetic table), `test/location.test.ts` ("the journey line's
  inputs"), `test/commute-answer.test.ts` (the answer's travel basis);
  screenshots `journey-*` in the screenshots project.
- Not built on the web: whenboat.com's hero clock (it never asks for
  location). Not checked: VoiceOver/TalkBack reading of the description in
  Safari and Chrome for Android; Safari and Firefox layout.

### The mode row: Getting there on the board

Built from [design/mode-picker.md](../design/mode-picker.md);
not checked beyond headless Chromium (VoiceOver, TalkBack, Safari and
Firefox not tried).

- **What.** `#modes` in `src/components/Board.astro`, in `.route` between `#you`
  and the stops: a `role="toolbar"` named `Getting there` with four
  `<button aria-pressed>`, one per `GETTING_THERE` choice in the engine's
  order, each named by a visually hidden span with the engine's label
  (`Walk`, `Bike`, `Drive`, `Custom time`). In the
  board's language, as Settings: the toolbar's name is
  `settings.gettingThere` (`data-i18n-aria-label`, `Cómo llegas`,
  `前往方式`, …) and each span is `engine:gettingThere.{id}.label`
  (`data-i18n`, the engine catalog's `A pie`, `步行`, …), so a language
  change renames the row at once with the rest of the page. The
  glyphs are Android's `WhenBoatIcons` line icons (Walk, Bike, Car, Sliders),
  the same paths and stroke widths, inline at 20 px and
  `aria-hidden`; `GLYPHS` (`src/lib/build/mode-glyphs.ts`) is keyed by
  `GettingThere`, so a new choice fails `astro check` until it has one.
- **When.** While something above FROM is counted: where the rider is, a saved
  place or their own time (`drawModes` in `main.ts`). With location off, Walk,
  Bike and Drive are greyed and open the location sheet, except from a saved
  place, whose minutes come from the table. So the row can show while Settings
  has no `Getting there`, which needs location in use (`locationInUse`). Only with a trip on screen and a timetable to show
  it from (hidden in the no-route and first-load states). It stays while
  location is in use whatever the fix says (far, stale, none yet, at the
  terminal), so the answer never jumps under the rider's thumb.
- **What it shows.** The setting FROM uses (`settingFor`): `Custom
time` where the rider reaches FROM their own way (`ownTime`), as the
  journey line and the footnote say.
- **A tap** (`chooseMode` in `main.ts`) is Settings' write, `setWay(FROM,
way, true)` through `setPrefs` (`terminals[FROM].gettingThere`,
  `gettingThereAsked: true`; per terminal, the default
  and other terminals untouched), and the board redraws at once. Settings'
  radios make the same write for the trip's FROM (`deps.setWay`) and show
  `From {terminal}` under the question (`#s-getting-from`, the engine's
  `gettingThereFrom`, the group's description); every reader goes through
  `terminalSide` → `gettingThereFor`. Only the row, away from an own-time
  FROM, also clears `ownTime` (`clearsOwnTime`; `terminalsWith`, the write
  Settings' `Use WhenBoat's estimate` makes; the typed minutes stay).
  Settings' radios keep it (`setWay(FROM, way, false)`), as Apple's
  `clearsOwnTime: false` and Android's `clearOwnTime = false` do. The chosen segment does nothing, except `Custom
time`: every tap on it, the first one too, opens Settings with focus on `Time to {FROM}`
  (`settings.open("time")`); closing it keeps the time as it was.
- **Keyboard.** One tab stop: the pressed segment, or the focused one while
  focus is in the row. Left/Right (mirrored under `dir="rtl"`), Home and
  End move focus and never choose; Enter or Space (the button's own)
  chooses. Nothing is announced after a tap.
- **Look** (`board.css` `.modes`): four equal columns of at most 64 px, on the names'
  edge, 44 px tall (the capsule 36), no track or dividers. Unselected
  glyphs `ink2` (`ink` on hover); the chosen one is a capsule 2 px in from
  the segment's sides in `panel` with a 1.5 px inset ring and the glyph in
  `--accent`. No motion. Forced colours: `ButtonText`, the chosen in
  `Highlight` with a 2 px border. `You` line → row 2, row → FROM 8; `--you-to-from` lengthens the You leg by
  the row, so it still ends in the FROM ring. At large text
  (the `17em` query) the row moves with the route below the answer; the
  glyphs follow page zoom, not the text size.
- **Tests.** `e2e/untimed.spec.ts` (hidden until something is set, and greyed
  with location off). `e2e/mode-row.spec.ts` (four segments
  in the engine's order, Walk pressed, 44 px, between the `You` line and FROM on the
  names' edge, the leg still reaching the FROM ring; a tap changes the footnote and Settings agrees both ways; `Custom time`
  with no time opens `Time to San Francisco Ferry Building`, `20` gives
  `20 min to the terminal`, Escape keeps 10, a typed time opens with it chosen; an
  own-time FROM shows `Custom time` and `Walk` clears it; the keyboard; 320 px with
  no horizontal scroll; the largest text; at the terminal, with no `You` line,
  the row stays above FROM; every language names the row and its
  segments in Settings' and the engine's words, and a language chosen with
  the row on screen renames it). `test/mode-row.test.ts`
  (`locationInUse`, `locationOff`). `e2e/a11y.spec.ts` runs axe with the row on screen,
  light and dark. `e2e/commute.spec.ts` and `e2e/location.spec.ts` check
  the row where they checked `Not walking?`. Screenshots
  `getting-there-{light,dark,320,large-text,desktop,es,zh-hant}.png`.

### Both ends of the trip

Built from [design/arrive-by.md](../design/arrive-by.md); rules in
[domain/arrive-by.md](../domain/arrive-by.md). Checked in headless Chromium
only.

- **Code.** `client/ends.ts` (pure: the stored shape, `readEnds`, `fromEnd`,
  `toEnd`, `arriveByFor`, `withPlace`, `withCredit`), `client/ends-ui.ts` (the
  lines on the board and the sheets in `EndsSheets.astro`), `client/pin-map.ts`
  (loaded on the first tap on `Find an address or drop a pin`), `styles/ends.css`.
  `main.ts` calls `computeArriving` in place of `computeAnswer` while a time is
  set.
- **Stored.** `ends` in `wb:prefs`: places, choices, the time, and the minutes
  typed for each place, terminal and end, which go when the place is removed. An
  older build ignores it and drops it on its next save.
- **`Arrive by` is a draft** in `ends-ui.ts` memory until `Done`: `tripEnds()`
  lays it over what is stored (`storedEnds()`), so the board behind answers for
  it, for the time's boat even when the rider had tapped another. Closing the
  sheet, Esc, a reload or another destination drops it. A place added, moved or
  removed is stored at once (`changePlaces`).
- **The box in the `Arrive by` sheet** is always about the time's boat, also
  while the panel behind keeps a tapped boat or a sounded alert's.
- **A tapped boat** stays in the panel when the start or a saved place changes
  (`save`), and goes when a time is set with `Done` or cleared (`saveTime`).
- **Focus.** When − or + turns itself off, the focus moves to the other one.
  `Use 5:55 PM` hides when it is pressed, and the focus moves to `Done`.
  When a pin makes the last place there is room for, the pin row
  hides and the focus moves to the new place. Closing a sheet gives the focus
  back to the button that opened it. If that button is hidden by then, the one
  shown in its place gets it: `Set arrive by time` while no time is set, the
  line with the time once there is one, and the same for where they leave from.
  Tests: `e2e/ends.spec.ts`.
- **A name** is cut after 24 characters as `Intl.Segmenter` counts them, else
  code points. The field cuts as the rider types, with no `maxlength`, which
  counts UTF-16 units.
- **The pin map** waits 20 s at most for its style. `Use this place` is off until
  the map is drawn. Closing its sheet or changing the trip ends it, also while
  the travel table still loads.
- **Travel times for a pin:** `router.ts` asks, from the pin's sheet
  (`pinMoved`) and, for a pin with no answer yet, on each draw of the board
  (`askRouter`). The answers are in the place's `routes`.
- **`More exact times`** ([travel-time.md](../domain/travel-time.md#more-exact-times)):
  `#exact-ask` comes after the answer, and the switch is in Settings. The
  board asks in the background while it is in front of the rider and the trip
  starts from where they are (`HereDeps.exact.startsHere`): with a saved place
  or a cleared start the question hides and nothing is sent. The question
  doesn't wait for a connection, and `router.ts` sends nothing until there is
  one. `Forget my trips`, turning it or location off, and Reset drop an answer
  still on its way. Tests:
  `test/exact.test.ts`, `e2e/exact.spec.ts`.
- **The mode row** shows once there is a place, their own time, or location.
  Beside a saved place it changes that place's way, and `Custom time` opens
  the sheet on its minutes: nothing changes until one is picked.
- **While the ask card shows**, both blue lines wait: the card asks the same
  question.
- **The table** takes its boats from `arrive.listed` (`arrivingRows`) and their
  arrivals from `arrive.rows`; with no boat left in port it shows the usual
  table. The likely boat and how full it usually is give up their column.
- **Back** from a tapped boat reads `Arrive by 6:45` while a time is set.
- **Tests.** `test/ends.test.ts`, `test/router.test.ts`, `test/arrive.test.ts`,
  `e2e/ends.spec.ts`, `e2e/untimed.spec.ts`.

### Directions to the terminal

The spec is [directions.md](../design/directions.md#web-board); the
engine part (the point, the link, the app, the words) is `directions.ts`,
pinned by `service/fixtures/directions/cases.json`.

- **The link:** one `<a id="directions">` in `src/components/Board.astro`, a 1em inline
  SVG of the directions diamond in `--ink2`, no label. `drawDirections` in
  `journey-ui.ts` (called with the journey line by `drawYou`, on every render)
  moves it: into the journey line (`#you`) while that line shows (placement
  A, in the flip button's column on the first line, 13 px), else back
  into the FROM stop after its picker (placement B, 8 px after the name's
  last word and chevron, 17 px). Its attributes are `directionsTarget`
  (`client/directions-ui.ts`): `href` the engine's `directionsLink` for
  `webDirectionsApp(prefs.directionsApp, navigator.userAgent)`,
  `target="_blank"`, `rel="noopener noreferrer"`, `aria-label`
  `directions.label` and `aria-describedby` a hidden `#directions-hint`
  (`directions.hint.opensNewTab`). No script on the click, so middle-click
  and copy link work. A focused link keeps the focus when a redraw moves it.
- **The way and the point:** the way of getting to FROM as the mode row
  shows it (`settingFor(from)`, prefs.ts `terminalSide`: FROM's own way,
  else the default; `other`, so transit, where the rider reaches FROM their
  own way; an id this build doesn't know walks),
  and `terminals[from]` of the travel table (never
  a `slug@source` entry, own keys only). No table yet, a failed load or a
  FROM the table doesn't hold: no link, nothing said.
- **The table:** `loadTravel` in `main.ts` is the one loader, shared with
  the location session (`HereDeps.loadTable`). The first draw with a FROM
  name asks for it once per page load, switch on or off; the location
  session still reads it only while the switch is on, and a failed load
  may be retried by the session's own triggers. Privacy:
  [inventory.md](../privacy/inventory.md) (the travel table row).
- **Layout:** the 44 × 44 px target is centred on the glyph with negative
  margins, so neither line grows. In A, `.you-text` clips only sideways
  while it holds the link (`overflow: clip visible`). In B the FROM stop
  is `nowrap` with the name inline (its words before the last still wrap,
  the space after them moved into `.nm`), so the glyph never starts a line
  alone. **Platform difference:** a CSS box can't shrink to a wrapped
  name's first line, so the glyph follows the name's last word rather than
  its first line (Apple and Android).
- **Settings:** `Your timing`'s last row, `Directions open in`
  (`#s-directions`, the engine's `directions.setting`), with location on or
  off: `Automatic ({app})` (`settings.automaticIs` with
  `automaticDirectionsApp`), `Apple Maps`, `Google Maps`, and the engine's
  `directions.settingLine` under it. A pick sets `prefs.directionsApp`
  (`appleMaps` | `googleMaps`); Automatic removes the key; Reset clears it.
  `sanitize` keeps only those two values.
- **Tests:** `test/directions-ui.test.ts` (the markup for each way and
  browser, the words in five languages, the stored pick);
  `e2e/directions.spec.ts` (placement A and B, the geometry, the tab
  order, a click opening a new tab with no opener and no `Referer` against
  a faked Google, the Settings row with a pick, Automatic and Reset, the
  language switch, no link without a point, a swap to a FROM with one, a
  failed load); `e2e/a11y.spec.ts` (Tab: FROM, the link, TO);
  `e2e/privacy.spec.ts` (the table is fetched with the switch off too, and
  the same requests either way). The checked-in board screenshots show the
  link wherever the real table has the FROM terminal.

## Driver defaults (parking and the boarding line)

[travel-time.md](../domain/travel-time.md#driver-defaults-provisional).
The engine decides whether the answer's sailing is in a line window and
writes every word; the board only hands it the terminal's windows. A
window adds no minutes, for any way of getting there.

- **Where the numbers come from.** `src/data/sfbay-driver-defaults.json`:
  each terminal's `parkAndWalkMinutes` and its `line` windows, bundled at
  build time and pinned to `service/src/regions/sfbay.ts` by the service's
  `test/unit/driver-defaults.test.ts` (which also checks the shipped travel
  table against the same config); read by `client/driver-defaults.ts`. The
  bundle is how the note shows with `Use my location` off. Today: Alameda
  Seaplane 3 min parking and a window on weekday departures 6:00–9:30; no
  other terminal has one. Ship with the apps' release so the three agree.
- **The plan.** Every plan is the engine's `commutePlan`, which `main.ts`
  gives `lineFor(from, zone, table's)` for a terminal with windows (the
  bundled ones, with the loaded table's `planLine` beside them). A plan
  from any other terminal has no `line` key.
- **The footnote** is the engine's, verbatim:
  `15 min to the terminal + 5 min early · boarding line may be long at
this time · Demo timetable`, heard from `#foot-heard` with `The boarding
line may be long at this time`. The at-the-terminal answer never has it. Rows
  show their own leave-by, unchanged by the window.
- **The reminder sheet** takes the engine's `sheetAccessMinutes` with that
  plan: the typed minutes, or the band's; the window adds nothing.
- **No parking control.** A drive estimate uses the loaded table's
  `parkAndWalkMinutes` for the terminal (Seaplane 3).
- **Usual time.** When the travel table loads with a new version, the trip
  memory's estimates are cleared once (`keepEstimates`, `wb:tripsTable`;
  travel-time.md "Usual time and the travel table").

## Telemetry

**None in v1.** `TELEMETRY_AVAILABLE` in `src/lib/config.ts` is the build-time
flag, and it is `false`:

- `telemetryAllowed` is false whatever `wb:prefs` says (a schema 1 or 2
  value of `true`, the old default, is migrated off anyway) and whatever
  Global Privacy Control says, so `main.ts` never claims a pair or calls
  `sendTelemetry`, which also returns early without the flag. No
  `POST /v1/telemetry` and no CORS preflight.
- `forgetRouteLog` removes `wb:telemetry` (the once-a-day log an earlier
  build kept) on every load.
- `SettingsDialog.astro` builds no Privacy section: no "Share anonymous
  route counts" switch, no GPC note and no words about route counts. The
  privacy policy link is in About (and the footer).

Tests: `test/client.test.ts` pins the flag to `false` and checks the
migration, reset and the opt-in rules behind the flag; `e2e/data.spec.ts`
checks no request even with an earlier build's "on", the old log removed,
and no switch or copy in Settings (with GPC on); `e2e/privacy.spec.ts`
checks a working board's calls include neither the POST nor the preflight.

If a later version brings route counts back, it is opt-in only: off until
the rider turns the switch on, never with GPC, at most one `route` event per
terminal pair per day (terminal-local date, deduplicated in
`wb:telemetry`), `platform: "web"`, the app version and a `source`, sent
with `fetch(…, {keepalive: true})` and a JSON body, never a query string or
cookies. The API is cross-origin and `Content-Type: application/json` isn't
CORS-safelisted, so the browser would send a bodyless
`OPTIONS /v1/telemetry` preflight first (cacheable per the API's
`Access-Control-Max-Age`). The privacy policy, the inventory and the store
answers change before that build ships; see
[privacy/telemetry.md](../privacy/telemetry.md).

## Platform differences

- **One alert, in the foreground.** The web's only alert is `Remind me`, and
  it sounds only while the board is open.
- **No horn for a late alert.** `deliver()` decides what a due alert shows,
  not whether it sounds. The web treats a horn more than two minutes late
  as obsolete: a late alert shows the same words with no horn, and says so.
- **No background refresh.** The board syncs only while it's open (on load,
  while visible, on `online`). The apps refresh in the background.
- **Reconcile only while the page is open.** The one foreground alert is
  reconciled on every render, so new data reaches it only while the page
  is open; a closed page catches up on its next load (a boat that left
  meanwhile ends its alert silently).
- **Backups.** The timetable cache is excluded from OS backups in the apps;
  on the web everything is browser storage that WhenBoat never backs up.
- **The answer's live region still says the screen's words.** It
  announces `{headline}. {detail}` with the times as shown. Apple and
  Android speak the engine's `spokenAnswer` (`Leave here in 12 minutes. Leave
work by 5:00 PM for the 5:20 PM ferry. …`); the engine computes the same
  sentence here (`answer.spoken`), and the live region doesn't use it.
  Everything else is heard as the apps say it: a row's button
  is `5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM. Show this
ferry` (the engine's row `spoken` and `arrivalSpoken`, with day periods); the footnote's `#foot-heard` and the
  reminder sheet's caption read the engine's spoken segments (`12 to 30
minutes' walk from here, plus 5 minutes' margin. San Francisco Bay Ferry
timetable`), with the shown words aria-hidden and the
  attribution link named `Copyright OpenStreetMap contributors`. The
  rows' table cells keep the shown words (`leave now · might make it`).
- **Location, how the web differs from the
  apps:**
  - **No precise/approximate grant.** iOS Safari with Precise Location
    off, Chrome on Android with approximate only, and desktops on IP or
    Wi-Fi location all report a large accuracy: `rough`, so `no estimate
from here` near departure, and no `Precise Location is off` row.
  - **`prompt` doesn't prove a lapse.** As in the apps, the switch reads off
    once a one-time grant lapses, and the rider's wish stays. On the web it
    also reads off after a reload (Safari reports `prompt` until a page has
    used the API; Chrome's "Allow this time" and Firefox's temporary grant
    lapse to it, and Firefox may not report its temporary grant at all). No
    fix is taken without a tap, the answer has no estimate, and Settings
    offers `Use my location`.
  - **No `Open Settings`.** A page can't open the browser's site settings;
    the denied row says where instead.
  - **No pull to refresh**, no Quick Settings tile or `Remind me`
    shortcut (so no `remindTarget`), no debug injected fix (so never
    `Demo location`).
  - **No `rough` retry.** Apple asks walk fixes at ten-metre accuracy and
    retries a `rough` one once at best accuracy; the web asks
    `enableHighAccuracy` every time and doesn't retry (a browser has no
    finer level to ask for).
  - **Links open a new tab.** The OpenStreetMap attribution,
    `About this data` and a notice's `Details` open in a new tab: leaving the
    board would be process death for its fix and hold (unless the back/forward
    cache restores the page). The apps open the browser and keep their memory.
  - **Timing.** Re-fix timers stop while hidden; browsers also hold a
    hidden page's requests, so a pending fix's answer is dropped on hide.
- **One advisory banner per view, and the board is one page.** From
  720 px the timetable is beside the answer, so the banner above the answer
  serves both views and isn't repeated above the list. Under 720 px, where
  the timetable is further down the page, a copy sits above its list (see
  [Advisory banner](#advisory-banner)).

## Why no service worker or web push in v1

- **Offline here means "keeps working after load"**: the open page answers
  from localStorage when the network drops, and a reload with the API down
  still answers. A reload with the _site_ unreachable needs a service worker,
  left out because a stale cached app shell is a real risk for a
  timing tool, and the native apps cover the fully offline case.
- **Web push** needs a push service, stored subscriptions and server-side
  scheduling: per-rider state and identifiers that WhenBoat deliberately
  doesn't have. iOS also limits web push to installed web apps. The
  foreground alert plus the native apps' local notifications cover it.

## Security headers

`public/_headers` (copied to `dist/`): CSP `default-src 'none'`, `script-src
'self' 'wasm-unsafe-eval'` (the 3D map unpacks its tiles with WebAssembly), `style-src 'self'`, `connect-src 'self' <API origin>` (substituted
from `PUBLIC_API_BASE` at build), `frame-ancestors 'none'`;
`Referrer-Policy: no-referrer`; `Permissions-Policy` allowing geolocation
for the board's own origin only (`geolocation=(self)`: the Settings
switch asks) and denying camera, microphone and
more; whenboat.com keeps `geolocation=()`; `nosniff`, `X-Frame-Options: DENY`, COOP/CORP.
Astro is configured to emit no inline scripts or styles
(`assetsInlineLimit: 0`, `inlineStylesheets: "never"`); the e2e suite runs
against `wrangler dev` so these headers are exercised.

## Size and first paint (measured, production build)

| Asset                                                                                                       | Raw                 | gzip                    | brotli |
| ----------------------------------------------------------------------------------------------------------- | ------------------- | ----------------------- | ------ |
| Board JS on load: the board's module and the four it imports, our own code and strings, no third-party code | 634 KB              | **198 KB**              | 158 KB |
| 3D map JS, loaded for Live boats: Three.js and 3D Tiles Renderer                                            | 1,156 KB            | 305 KB                  | 244 KB |
| 2D map JS, loaded only for the 2D map or a pin: MapLibre GL JS and PMTiles                                  | 1,002 KB            | 266 KB                  | 220 KB |
| CSS, four files, MapLibre's among them                                                                      | 130 KB              | 25 KB                   | 21 KB  |
| `index.html`                                                                                                | 69 KB               | 15 KB                   | 13 KB  |
| Bundled timetable (fallback only, never on a normal load)                                                   | about 6 MB inflated | about 270 KB as shipped | —      |

The board's script is a deferred module. Only the CSS and `theme.js` (0.4 KB)
block the first paint. Live boats opens in 3D and loads a map only when one shows.
Legal pages ship no JavaScript. `npm run size` reprints the numbers and CI
writes them to the job summary.

## Domains and deployment

**The board is whenboat.app; the marketing page and the legal and support
pages are whenboat.com.** `src/data/domains.json`
holds all of them:

| Key          | Value                      | Used for                                                                                                                                   |
| ------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `board`      | `https://whenboat.app`     | This app's canonical URL (`astro.config.mjs` `site`; `PUBLIC_SITE_URL` overrides) and its Worker route                                     |
| `site`       | `https://whenboat.com`     | The marketing site (`web/site`, `astro.site.config.mjs`, `wrangler.site.jsonc`), which hosts `/privacy`, `/terms`, `/licenses`, `/support` |
| `apiBase`    | `https://api.whenboat.com` | Production API (`PUBLIC_API_BASE` overrides)                                                                                               |
| `devApiBase` | `http://localhost:8787`    | `npm run dev`                                                                                                                              |

- **Legal and support links.** In production builds the board's footer,
  Settings (Privacy, Licenses, Support) and `/apps` link to
  `https://whenboat.com/<page>` (`legalUrl()` in `src/lib/config.ts`;
  `PUBLIC_LEGAL_BASE` overrides). `npm run dev` links to this build's own
  copies. The board still builds those pages from the shared Markdown (so
  dev and e2e can open them), with `<link rel="canonical">` pointing at
  whenboat.com. `/apps` stays on the board. E2e checks the links and both
  canonicals.
- **Production build:** `npm run build` / `npm run deploy:production` uses
  these defaults with no variables. The CSP's `connect-src` follows the API
  origin. Share links use the page's own origin, so in production they are
  `https://whenboat.app/?from=…&to=…`.
- **Worker:** `wrangler.jsonc` → `env.production` serves the `whenboat.app`
  apex as a custom domain, as `whenboat-web`. whenboat.com is the marketing
  site's Worker, `whenboat-site` (on whenboat.com and www.whenboat.com;
  `wrangler.site.jsonc`). Staging runs on workers.dev; build it with
  `PUBLIC_API_BASE=<staging API> npm run deploy:staging`.
- **Closest 3D tiles:** `/tiles/<name>.<hash>.glb` is the one path with a
  Worker behind it (`web/worker/tiles.ts`). It reads the R2 bucket bound as
  `TILES`: `whenboat-tiles-production`, or `whenboat-tiles-staging` for
  staging and pull request previews. The hash is of the file's content, so
  files are cached for good, and old ones stay for pages open across a
  deploy. The other tiles are part of the build
  ([tiles](../design/studies/bay/tiles/README.md)).
- **Deploys:** `.github/workflows/web-deploy.yml` deploys both production
  Workers after the web workflow passes on main
  ([checklist](../release/checklist.md#automatic-deploys)).
- **Tabs open across a deploy:** a deploy replaces every `/_astro/` file, so
  a page loaded before it gets a 404 for what it loads on demand (the Live
  boats maps). When one fails, `src/lib/client/page-version.ts` compares the
  page's entry script with the one the site serves now, and reloads onto the
  same tab and view if it changed. If the site can't be reached, it asks again
  after the next boat report. It reloads at most once for each version.
- **Owner, in Cloudflare:** both zones on the owner's account; `www.` of
  each redirected to its apex if wanted (a Redirect Rule, status 301,
  preserving path and query). Don't create a whenboat.app → whenboat.com
  redirect.
- **Other clients:** the iPhone, iPad and Android apps claim one kind of
  whenboat.app link, a shared boat's (`/boat/…`,
  [flow](../flows/share-a-boat.md#open-the-link)), through the files in
  `web/public/.well-known/`. Links to a route open the board in the browser.
  `whenboat.webHost` in `android/gradle.properties` is only the legal pages'
  host.

## Tests

**Commute model.** The entries below that name saved commutes,
commute windows, `planFor`, the parking stepper, `Save`/`Cancel` or the
`+ 5 min margin` footnote describe the build before; the specs they name
were rewritten for the model and now check what this paragraph lists. All
of it runs in headless Chromium and Node only (not on a real device).

- Unit (`npm test`): `test/commute-answer.test.ts` (the leave-by from the
  usual time, an estimate, the pace, the buffer and the line, worked by
  hand from the spec's situations; never later than the usual time's near
  departure; at the gate), `test/commute-migration.test.ts` (the storage
  round trip; migration from every stored shape, schemas 0 to 5, junk and
  missing keys; the spec's table H by hand; the device side, a second
  migration after a rollback, and `prefsFirst`), `test/old-commutes.test.ts`
  (the old copy deleted from every stored shape, a write that fails at each
  step, storage full at every size, an older tab's save, `Forget my trips` and
  Reset while something is owed, a newer build's settings left alone),
  `test/trips.test.ts` (the
  memory, the pick and the ask: tolerant reads, the cap, the list's words
  for every field), `test/trip-screen.test.ts` (the trip on screen for the
  spec's situations table: nothing stored, the last trip, the way back, a
  habit, a pick and its lapse, a located terminal), plus the engine's own
  `commute-near`, `commute-pace` and `commute-trip` fixture tests.
  `test/client.test.ts`, `test/driver-defaults.test.ts` and
  `test/location.test.ts` cover the session's confirming fix, a fix for
  `Custom time` and the status's `fresh`.
- `e2e/commute.spec.ts`: the ask card (no focus, no prompt, nothing
  stored until a tap); `Use my location` at a terminal (`NEAR YOU`, the
  gate); a long walk and the mode row; far from every terminal; refused;
  `Not now`; a share link; the way back in the evening; a pick and
  `Closest to me`; the pace and the buffer in Settings; the memory list
  and `Forget my trips` (the last trip picked included); a new From's likely
  destination; a setting that leaves the trip alone; a pick that keeps an
  earlier visit's look; a migrated commute (the same answer, the ask
  once, the note). With `CM_DEMO_DIR` set it also saves a picture of each
  situation (`CM_DEMO_VIEW`, `CM_DEMO_SCHEME`).
- `e2e/settings.spec.ts`: every control acts and is saved at once; `Arrive
early`'s limits; `Your timing` with location off and on; a terminal the
  rider reached by bike keeps its own time until `Use WhenBoat's estimate`,
  and choosing Bike after it keeps the minutes.
- `e2e/location.spec.ts`: the switch (off until asked, the tap's one call
  and its options, denied, `prompt` after a reload, no Permissions API, a
  device block), one number from a fix, farther away and at another
  terminal, `might make it` and `can't walk there in time` with their
  sheets, a drive estimate and the boarding line, coarse and timed-out
  fixes and a missing table (the usual time, no comment), a hidden page,
  the confirming fix and the hold's release, the sheet's default and
  caption, off/on/Reset, and the real Geolocation API (granted, blocked).
  By bike: the bike estimate from the synthetic dock's bike
  layer (`16 min bike ride from here`, the rows, the sheet's default and
  caption, Bike checked), `can't bike there in time` with its note, row
  name and sheet line, and a table with no bike layer giving the usual
  time while the same fix walking gives the walk estimate.
  `test/trips.test.ts`: a bike `est` survives the round trip and reads
  `16 min bike ride away`.
- `npm run screenshots`: `mobile-location-bike` (light and dark),
  `mobile-location-cant-bike`, `mobile-location-settings-bike`,
  `mobile-ask`, `mobile-settings-timing` and `mobile-settings-trips`.

- The track, the stable rail: `test/track-motion.test.ts`
  (the motion model against `continuum.json` `motion`: the view numbers
  and the draw order with the buoy in front of missed and departed boats;
  **no boat moves on a mode switch** in Drive, Walk, Bike and Custom
  time, full and Reduce Motion; the buoy's 600 ms sine slide; the
  light's hop at the 5:20's crossing (0.3176 s, and 0.0324 s back); the
  missed boat at its own time under the buoy; Reduce Motion's buoy and
  looks cross-fading; a minute step's glide, a jump's cross-fade; the
  departed boat under the pier at 55 % then 32 % and gone; a plan change's
  cross-fade and a new width; the caption's fade, tie, re-word and the
  tap's wobble, none under Reduce Motion; the caption's line breaking in
  English and Chinese, its place and the tap's 36 px reach; the targets
  in the marks' order) and `e2e/track.spec.ts` at the fixed clock (every
  boat at its own time with the countdown as the bow-to-float gap, the
  group and its engine sentences, one tab stop; `Leave now` with the bow
  at the float; the leave-by passing under the buoy; a minute step's glide
  and Reduce Motion's jump; the departure under the pier and its end at
  5:22; the tap caption with its tie, row wash, 4 s, second tap, buoy,
  open water and axe; at the terminal, no buoy and captions that say the time
  left and the arrivals; hover and a click that pins; the keyboard's arrows,
  Home, End, Enter, Space and Esc; a mode switch on the row where no boat
  moves, the buoy slides, the caption re-words and the foot keeps its
  height in every way; Reduce Motion's switch; the ambient; `Timetable
expired` at rest; boarding with a caption in its place; the lane at 320
  and 390 px and the largest text; Spanish and Traditional Chinese; a
  device in another zone). `npm run screenshots` adds `track-*` (light,
  dark, a tapped boat and the buoy, the keyboard, 320 px, the largest text,
  es, zh-Hant, past your leave time, boarding, departed, and a mode
  switch's start, mid-slide, end and Reduce Motion). Chromium only
  (not checked in Safari and Firefox).
- Vitest: the shared golden fixtures (engine: scenarios with
  `expect.nextChange`, `spoken`, `footnoteSegments`, `footnoteSpoken` and
  `rows` (with each row's `arrival` and `arrivalSpoken`) and `departed`,
  the `here-*` ones with their location input, direction cases with
  captions, `validateCommute`, boards with per-pair date status, reminders
  with their `reconcile` cases (`rekey` asserted on every one), `deliver`,
  `sheet`, `sheetSailing`, `removalNotice` and `remindTarget` cases, labels (`dateLines`, `alternatives`,
  `rowDays`, `footnotePlans`, `arrivals` in both styles, `departedRows`), travel (`decode`, `lookup`, `labels`,
  `hold`), estimates; not `glance`, which has no web surface), plus
  `test/model.test.ts` (the board's row words and footnote plan are the
  engine's on every scenario without location, and its one timer wakes
  when a fresh estimate goes stale: 4:55:01 for the last boat's early
  estimate, then `Leave here in 4 min`) and `test/client.test.ts` (prefs migration
  1 → 2, Drive totals, `planFor` through a renamed terminal (the saved
  commute's walk 15, a drive's own parking, the bike morning; a retired
  terminal with no replacement is browsing), `activeCatalog` (the bundled
  timetable's catalog while it answers, the cached version's, the latest
  as a fallback), cache coverage, realtime at any age, share links,
  alert timing, what `applyReconcile` makes of the stored alert (moved once,
  sounded now once, removed after sounding, ended when the boat has gone
  whether armed, sounded or late; a removal notice left alone, and when it
  changes and ends (`removalWakeAt`); a renamed
  trip re-keyed silently with the same alert instant and nothing twice,
  then moved to 4:57 by the normal rules, a sounded notice re-keyed and
  ending at the renamed boat's departure, two same-time or a retimed
  sailing gone), what `applyDelivery` makes of every `deliver` case (on
  time `fired`, 12 minutes late `late`, stamped 17:12 with the saved 5:00
  kept, every drop, the removal at delivery, a renamed trip shown under
  its new key; the engine's 12 h body over one saved in 24 h, and that
  saved body only with no board),
  when the board wakes for it (`alertWakeAt`: the alert instant, then the
  boat's effective departure, the saved one when the board doesn't list
  it), route counts (the v1 flag off, nothing allowed whatever the saved
  choice, the migration that turns earlier values off, the opt-in rules
  behind the flag), engine captions and the 16:48 view model) and
  `test/time.test.ts` (`zonedInstant` across DST gaps and overlaps east and
  west of UTC, including a midnight gap; it follows java.time: an overlap
  takes the earlier instant, a gap moves forward by its length).
- Re-key and delivery corners the shared fixtures don't pin
  (`test/engine.test.ts`; fixture cases with one change, expectations
  hand-written from leave-time.md): a board that doesn't verify the date
  (`notCovered`, `unknown`) never re-keys, even with one same-time
  sailing; a same-time sailing on another service date is a different
  sailing (gone, never re-keyed); the re-key comes before rule 1, so a
  renamed boat that has gone still reports `rekey` (`departed`, and `drop`
  at delivery); a renamed trip is re-keyed at delivery too and shows the
  alert; a board that doesn't verify the date shows the alert in full at
  delivery, worded from that board; with no board before the saved
  departure `deliver` shows the alert with a null body (the platform shows
  the body it saved); and `sameSailing`, which the reminder sheet uses.
  `sheetCannotLine` (the sheet's cannot line) is pinned by reminders
  `sheetCannot` (all three platforms), plus an unknown sailing here.
  Each fails a wrong implementation that passes every fixture: a re-key
  that skips the date check, one that ignores the service date, `rekey`
  null on `departed`, `rekey` null at delivery, a null body whenever the
  board doesn't list the sailing. The five
  reconcile edges this file used to carry by hand are fixture cases now
  (`departed-at-exactly-*`, `*-and-departed-ends-silently`,
  `alert-due-exactly-now-is-not-sounded-twice`,
  `alternatives-start-after-the-reminders-sailing`), and each of their
  mutants fails them.
- `test/sync.test.ts`: the timetable sync (`sync.ts`) against a fake API
  and clock. A healthy sync caches today..+7 and keeps the normal
  schedule; a 404 inside coverage is `error` with the fallback, never
  remembered (the retry and a sync after recovery ask for the same days
  and take them); the backoff is 30 s, 1, 2, 4, 5, 5 min and resets after
  a completed sync; a later covered day missing leaves today's answer to
  the cache (no fallback) and the retry asks only for that day; a new
  version whose days 404 leaves the cached version answering, with its own
  terminal catalog (`activeCatalog`) until the new version has today's
  file, when the old catalog goes with the old files; with no
  coverage a `not_covered` 404 is remembered per version, any other 404
  retried; `incomplete` only when every failure was such a 404; a 503
  waits for its `Retry-After` (seconds or an HTTP date, the longest in the
  sync, a floor on the backoff, at most 15 min; nothing on schedule,
  realtime included, before the retry), a network failure and an offline
  device; between retries a realtime refresh stays `error`; a due retry
  beats the realtime poll.
- Location (`test/location.test.ts`, with `test/fake-location.ts`):
  `wb:prefs` schema 4 (defaults off, the 3 → 4 migration, garbage, only the
  switch, mode and parking stored, Reset off), `planFor`'s `ownMinutes` and
  travel mode and parking (a drive window's own parking only when its
  minutes leave it out), the adapter (microdegree rounding with
  negatives, normal, zero and negative ages, no accuracy, unknown speed,
  the request options), and the session against the fixtures' synthetic
  table and board B0: the tap asks once, synchronously; never without a
  tap on `prompt`, unknown or `denied`; a show with a grant asks once;
  re-fixes at 75 s (walk) and 45 s (drive) and none after a re-fix brings
  nothing; a new from-terminal, mode or parking; hidden never asks and
  drops a pending answer; off and Reset drop a late answer; denied is
  typed with no hold; a timeout and a coarse fix give `no estimate from
here`; no table asks nothing and isn't reloaded by renders; bike and
  transit give no `here`; the hold across hide and show and its 15-minute
  release; a show reads the grant again before it asks (a grant that
  lapsed with no `change` event never prompts); another tab's switch or
  mode (`quiet()`) takes no fix until a show, tap or route change here;
  the re-fix comes at least 15 s after a fix dated in the past; a grant
  still reported as `prompt` after a tapped fix never re-fixes, and the
  status says there's no usable band; a table the engine can't read is
  `noTable`; redaction; a source check that the location modules (and the
  lines of `main.ts` that hold location) never touch storage, caches,
  cookies, the URL, the history, the console or messaging; and the
  committed `public/data/sfbay-travel.deflate` (sidecar SHA-256 and size,
  equal to the plain copy, apiVersion 1, every board terminal but
  `pier-41` and `pier-48`, loaded without credentials or referrer; a
  layer whose bytes don't fill its grid, or a non-integer number, is no
  table). `test/model.test.ts` checks the rows' words, spoken words,
  arrivals (shown and heard, and the departed row, equal to the engine's
  `rows` / `departed` and to the hand-written scenario rows; B0 at 16:48
  in both clocks; the departed row until 17:44:59.999 and the timer at
  17:45; none on rows the rider can't take), estimates, which rows are tap targets, leave-bys
  and the footnote's shown and spoken parts against every scenario, the
  `here-*` ones included. `test/rows.test.ts` runs `rows/cases.json`: which
  rows are listed, highlighted and tap targets, each row's estimate and how the
  whole row is heard, and the timetable's dates.
- Driver defaults: `test/driver-defaults.test.ts` (`usualParking`;
  `lineFor` with and without the table's windows; `planFor` builds the
  fixtures' own plans for `line-real-trip`, `line-rider-parking-kept` and
  `line-own-total-note`, so
  the pinned trip reads the same leave-by with the note and the sheet's
  default is the typed time); `test/trips.test.ts` (the estimate reset on a
  new table); `e2e/settings.spec.ts` (a migrated morning drive from Alameda
  Seaplane at 6:31: `Leave here in 9 min`, the note shown and heard, the sheet's
  15 and `Alert at 6:40 AM`, and the travel table at most once, for the
  directions link only); `e2e/location.spec.ts` (a drive band to the 7:00
  from Seaplane: `23 min drive from here · boarding line may be long at
this time`, the sheet's 23).
- `e2e/location.spec.ts` (the Geolocation and Permissions APIs stubbed in
  the page, because the fake clock can't date a real fix; the fixtures'
  synthetic table served at the table URL): off by default; only the tap
  asks, with the exact options and inside a user activation; a commute
  whose minutes fit is unchanged; farther away `Leave here by 5:01`;
  `Can't walk to the 5:20 ferry in time`; the other-end rule; driving
  with the usual parking; coarse, timeout and no-table `no estimate from
here`; denied and its row; `prompt` after a reload and `Use my
location`; hide and show; the 75 s re-fix, the band expiring to `from
where you were at 4:48` and the hold released 15 min on; the reminder
  sheet's 30 min and caption (and today's default for the 7:00); off and
  Reset; the switch saved as it's switched (Cancel and Escape keep it,
  the rest of the dialog waits for Save); a `can't walk there in time` or
  `might make it` row is no tap target; a sheet already open when the fix
  lands says `Can't walk to the 5:20 PM ferry in time`, offers the next
  boats, and the rider's own minutes still arm it with the line kept; a grant still reported as
  `prompt` after the fix, and a browser
  with no Permissions API, offer `Use my location` once the band is gone
  and never re-fix on their own; a no while the grant reads `granted`
  shows `Location is off for WhenBoat`; a commuter's Drive parking; the
  footnote's heard text and the attribution link's spoken name and new
  tab. Two cases first found on the Apple apps, checked on the board
  (2026-12-06) with no web change needed: a drive window's own 20 min
  parking makes its band `6–33 min drive from here` (the terminal's usual
  10 would give 23); a bike window never asks for a fix, on load or on a
  show; a fresh but coarse fix is no estimate, so the next show asks again
  and a precise fix then gives `Leave here by 5:30`. Two real-API checks without the stub or fake clock:
  the board's header lets it take its own fix with a granted permission,
  and a site blocked through CDP shows `Location is off for WhenBoat`.
  `e2e/privacy.spec.ts`: the table's request is in the inventory; no
  request URL or body carries the position (degrees or microdegrees), the
  requests are the same at two positions, the API's are the same as with
  the switch off (only the table is added); storage, IndexedDB, the Cache
  API, cookies, the URL, the history and the console hold no trace; the
  alert keeps minutes only; a reload brings nothing back. One more run
  uses the browser's real Geolocation API on the real clock, with service
  workers allowed and a context-level request listener (workers and
  service workers included), at two positions with distinctive digits:
  the same requests at both, no trace in any request, log, storage,
  IndexedDB or the Cache API, and no service worker. Also
  `e2e/board.spec.ts` (`geolocation=(self)`, never `*`),
  `site/e2e/csp.spec.ts` (whenboat.com `geolocation=()`), `e2e/a11y.spec.ts`
  (the section off, on and denied, the board and the sheet's caption,
  light and dark), `e2e/layout.spec.ts` (the long footnote at 390 and
  195 px) and screenshots `mobile-location-*.png`.
- Connections (`test/timetable-connections.test.ts`): the board's
  `CONNECTION_RULES` equal the fixtures' `config`; on the e2e mock data the
  12 h and 24 h lines match on every listed day, with none on its no-service
  Tuesday; there are no lines towards Alameda, on the ferry pairs or on any
  other pair; and a ferry terminal with no board loses only its own part.
  On the bundled timetable the board's lines for Mon Dec 7 to Sun Dec 13 are
  exactly the operator validation cases' rows: none on Monday, 13
  connections on 11 shuttles Tuesday to Thursday, 17 on 15 on Friday, and 14
  on Saturday and Sunday. There are none on Christmas Day. That part runs
  only on `sb-2026-12-04-e226a46c`, the version the spec measured, because
  a rebuilt bundle may change every table.
  `e2e/connections.spec.ts` checks:
  - the line under the 5:15 (two ferries) and the 5:45 (one), on every day
    the shuttle runs;
  - the note, once, between the subtitle and the first day;
  - each button's heard label, unarmed and armed;
  - the shown line `aria-hidden`, and the hidden span in rows with no
    button (departed);
  - the line showing the sailing in the panel (the rows' click handler
    passes the tap to the button);
  - nothing on the main rows, the answer or the reminder sheet;
  - 24 h;
  - realtime removing, never moving: a cancelled San Francisco ferry,
    both ferries, or the shuttle, with the 4:45 never promoted and
    Wednesday untouched;
  - no line and no note towards Alameda, from Oakland, on another pair, or
    after a flip;
  - the bundled timetable on a Tuesday with the API down;
  - layout at 390 and 320 px: from the time's edge to the bell column, the
    same time column as an unlabelled row, a one-ferry line on one line,
    no broken word;
  - 28 px text;
  - axe on the timetable, light and dark.
    The mock adds two synthetic Oakland → South San Francisco ferries (17:40,
    18:10) and a `cancel` realtime option.
- `test/snapshot.test.ts`: the committed `public/data/sfbay-snapshot.deflate`
  inflates through `DecompressionStream("deflate-raw")`, matches its sidecar
  (SHA-256, sizes), is real and contiguous, answers an ordinary weekday on
  its own, reads expired after its coverage, and sits under the cache.
- `e2e/board.spec.ts` "arrivals": the 5:20 at 17:19 is `past leave time ·
arrives 5:45` (heard `, arrives at 5:45 PM`, the shown arrival
  `aria-hidden`); at 17:20:01 `5:20 departed · arrives 5:45` sits above the
  next three with no button and the cell heard `departed, arrives at 5:45
PM`, the panel never says `arrives`; still there at 17:44:59.999, gone at
  17:45:00 by the board's own timer. The realtime test keeps `arrives 5:45`
  under an `est. 5:28` estimate; the location tests have no arrival on
  `can't walk there in time`.
- `e2e/layout.spec.ts`: the two-column layout at 720, 744, 768, 820, 834
  and 1024 px (timetable column ≥ 280 px; "Timetable", day headers and every
  "leave 5:00" on one line; an arrival beside its words or whole on the next
  line with its dot clipped, never split; the main rows' `leave 5:00 ·
arrives 5:45` on one line), the arrival join at 390 and 320 px with
  location's longest row (`leave now · might make it` / `arrives 17:45`), 200 % zoom at 195 CSS px (the unit stays with
  its number and fits the panel; no word of a stop name or the headline is
  broken; the caption never starts a line with "·"; the chevron stays with
  the last word), 22 px text (the TO chevron and dot line up with the
  name), the Settings terminal pickers at 16 and 28 px text (full
  names, never clipped), and the desktop column gap (43 px at 720, calm
  v3's from 960: 102 px at 1280, 104 at 1440). Lines are counted with DOM
  Ranges.
- Playwright (`e2e/`): API mocked from `service/fixtures/boards/cases.json`
  (plus one extra 18:05 sailing so the rows match the design studies), clock paused at
  16:48:00 PT Monday 2026-12-07. Covers the three levels of attention,
  browsing vs commute wording, minute-boundary recompute and fade, direction
  flip, pickers, share link/no-preference-in-URL, offline after load,
  reload with API down, ETag 304, expired/unverified/no-timetable-tomorrow,
  realtime overlay (no status line while fresh, one line when delayed), the
  status line (only when degraded, never a version id; `incomplete` and
  no day saved in `test/client.test.ts`), a stalled API (the
  bundled timetable answers within the 2 s grace, then the API's replaces
  it), 24 h, other time zone, no route counts (no request or preflight even
  with an earlier build's "on", the old once-a-day log removed, no switch or
  copy in Settings, GPC harmless), reset (everything goes and nothing is
  written back; reopen, view a route, no request), the domains (legal links to whenboat.com,
  canonicals), `/support` quoting only what the board shows (the footnote's
  source, the version in Settings → About), the status line as a live
  region that is in the accessibility tree while empty, every network call
  listed in the privacy inventory (`e2e/privacy.spec.ts`, which also checks
  the inventory's Reset sentence), the foreground alert (fires once at 17:00;
  delivered at 17:03 after a hidden tab: the alert's own title and body,
  no horn and the line that says so, no offers, one notification, stored
  as `late` at 17:03; within 2 min the horn still sounds; survives route
  change, edit/cancel, notifications, notification tap without persisting
  the route, one-tap alternatives after a realtime cancellation, focus on
  the answer's `Reminder set · 5:45 PM` and its announcement, Quiet
  alerts; behind Live boats, the notice over the map in the same live region,
  clear of its buttons and list, back in its place with the board, and an
  offer that opens the board),
  reconcile in `e2e/alert.spec.ts` (a 5:17 estimate moves the 5:00 alert to
  4:57: nothing at 16:56:59, the horn and notification at 16:57:00, once,
  and still at 4:57 after the estimate goes stale; the same data delivered
  again announces nothing and sounds nothing; a 5:15 estimate at 16:58
  sounds it at 16:58, once; a cancellation at 17:05 after it sounded turns
  the notice into the removal message with `Use the … ferry` offers; each
  of these fails with reconcile switched off), the end of a notice when its
  boat goes (a sounded one at 17:20:00 and not at 17:19:59, a late one, one
  at a fresh 5:17 estimate, the "Leave now" tab title gone with it; at
  17:20 on a flipped view whose answer next changes at 7:30 PM, so only the
  alert's own timer can end it; each of these fails with the old
  behaviour; and a page reopened at 17:25 shows nothing for it), a sheet
  open on a sailing a new timetable drops (the same message and the same
  two offers as the notice), one whose day's file is missing from a new
  timetable (the date's line, no offers, the alert still set), a removal
  notice that ends at midnight on a page left open, a new timetable that
  renames the armed
  5:20's trip (A1 → A1N at the same time: the stored key follows, no
  notice, no message in the sheet left open after arming, which follows
  it and keeps `Boat horn set for 5:00 PM`, nothing in the live region,
  the bell on the renamed row, and it sounds at 5:00 once; it fails with
  the re-key ignored, with a sheet that doesn't follow it, or with one
  that clears its confirmation), a sheet open on the 5:20 with no alert
  when the rename arrives (a new figure re-plans the same boat, never
  `That sailing is no longer in the timetable`, and arming stores the
  `A1N` key; it fails with a sheet that looks its sailing up by id only),
  per-pair status (Oakland → Alameda Seaplane:
  `No boats today`, a `No boats …` line on every date) and
  the timetable's date lines (`No boats tomorrow`, `No verified timetable
for Thu yet`),
  the bundled timetable (answers a first visit with the API down; never
  fetched while the API works; with it blocked too, the honest "nodata"
  panel and Try again), day files the manifest covers answered with 404
  (`e2e/sync.spec.ts`: the bundled timetable answers, labelled
  `WhenBoat's timetable is incomplete.`; once the files are there, the retry 30 s later
  or an `online` event brings in the API's answer without a reload; while
  they stay missing every retry asks again; with the bundled timetable
  blocked too, no saved timetable is claimed; with live updates, `data-net`
  never reads `online` between retries), a 503 with `Retry-After: 300`
  (no request for five minutes, then the API's answer), a new timetable
  that renames or retires a terminal (`e2e/terminals.spec.ts`: a renamed
  Alameda Seaplane keeps the migrated commute's `Leave by 5:00` and the
  sheet's 15 min; a new catalog whose day files 404, renaming or retiring
  it, leaves `Leave here in 12 min` from the cached timetable, never `No boats
today` or `Choose your route`, and the previous timetable back changes
  nothing; a complete timetable without it shows the region's default
  pair, and
  the next one that has it again brings the trip back without a
  reload; Settings names the renamed terminal in the time row and the trips
  list, with its own minutes, and a change made there while a terminal is
  retired for good drops nothing), axe on every page
  and dialog (light and dark), the
  v3 token values (light, dark, increased contrast), keyboard-only use,
  200 % zoom and large text at 390 px (answer first), RTL, headers and 404.
- `test/advisory.test.ts`: the advisory fixture (FNV-1a vectors,
  dismissal keys, route ids of a pair, every selection case in h12 and h24,
  labels), plus impossible instants (Feb 30, 24:00, second 60) and the
  `https://`-plus-host link rule. `test/client.test.ts` adds the feed (the
  cached list as received, nothing merged), the 200 shape check, the
  operator name and the dismissal store (cap, pruning, garbage).
- `e2e/advisory.spec.ts` (mock `/alerts`, a synthetic water shuttle on route
  77075): one banner above the panel with the answer unchanged, scope, the
  list, dismissal by content hash (edit brings it back, removal prunes the
  key), 503 and offline keep the cache, ending on time offline, ETag 304
  and the 5-minute poll, operator alerts in the banner (not notes), a
  server without advisories (the default path, no banner), the header's
  accessible description, focus after closing the list (✕ and Escape after
  a dismissal), the copy above the timetable on a phone (and none beside
  the answer), keyboard order, axe (light and dark).
- Screenshots: `docs/screenshots/web/` (`npm run screenshots`):
  `advisory-*.png` for the banner in light, dark, large text, desktop and
  the list; `desktop-720/768/834/1024.png` for the two columns from 720 px;
  `mobile-zoom-200.png` / `-full.png` (195 CSS px at 4×),
  `mobile-text-22.png`, `mobile-offline-foot.png` (the one status line),
  `mobile-settings-terminals.png` (whole terminal names),
  `mobile-settings-about.png` (the timetable version /support asks for),
  `mobile-alert-late.png` (an alert delivered at 17:03: the alert's words
  and the no-horn line), `mobile-alert-removed.png` (a removed alert with
  its `Use the … ferry` offers) and `mobile-reminder-gone.png` (the
  reminder sheet on a sailing a new timetable dropped, with the notice's
  two offers). The water shuttle's connections:
  - `connections-light.png`, `-dark.png`, `-desktop.png` and
    `-large-text.png` (28 px text, the first day) use the mock;
  - `connections-tuesday.png` and `connections-friday.png` show the first
    day of the bundled real timetable, which match the spec's tables;
  - `advisory-desktop.png` shows the lines too.

## Design (calm v3 "Sky panel") and web-specific choices

Tokens are CSS custom properties with the design's names and values
(`--bg --panel --ink --ink2 --blue --rule`, `src/styles/tokens.css`), for
light, dark (`prefers-color-scheme`, or the rider's [theme](#theme-and-dom-helpers))
and increased contrast (`prefers-contrast: more`). The generated `public/mark.svg` paints its speed
dash with `var(--accent)`, which is an alias of `--blue`. Layout and states
follow `docs/design/components.md`; screenshots: `docs/screenshots/web/`.

- **Headline.** The engine's headline is laid out, never reworded:
  `Leave here in` / `Leave at` becomes the blue lead and the rest the figure
  (`12 min`, `1 hr 15 min`, `6:50`, proportional figures, 96 px capped at
  132, 84 at ≤ 360 px); every other headline is one 40 pt line. The unit
  follows its number after a no-break space (tokens.md), so `12` / `min`
  never split; a long figure can wrap only between pairs (`1 hr` / `15 min`).
  The panel is a size container and the number also stops at `40cqi` (the
  40 pt line at `20cqi`), so at 200 % zoom `12 min` and `17:50` still fit on
  one line instead of breaking or overflowing. The unit is 0.458 × the
  number at every size.
- **Route caption.** The FROM label carries the engine's caption verbatim
  plus `· FROM`, so it reads `NEAR YOU · FROM`; an engine word is never
  dropped to shorten it.
- **Pickers.** The stop names are native `<select>`s under the transit-map
  labels, with a small `ink2` chevron as the only hint they can be changed.
  The name's last word and the chevron are one unbreakable unit, so the
  chevron never sits alone on a line and the filled TO dot lines up with a
  word.
- **Rows.** A tap on a boat that can be caught shows it in the panel
  ([leave-time.md](../domain/leave-time.md#a-picked-sailing), `e2e/browse.spec.ts`).
  The whole row is the tap target for its button; the bell
  shows only when a reminder is set. The `<button>` stays the keyboard and
  screen-reader control; one click handler on the list passes a tap
  anywhere else on the row (in the timetable, its `<tbody>`) to it without
  focusing it (a scripted focus would leave Safari's focus ring on the row),
  and the focus ring is drawn on the row or row group
  (`:has(:focus-visible)`), only while the last input was a key
  (`data-input` on the root, from the last `pointerdown` or `keydown`):
  where a tap focuses the button itself (WebKit on Linux, Chromium), the
  redraw hands the focus to the row's new button, and WebKit then matches
  `:focus-visible`. In the two-column layout the timetable list is
  itself focusable, and a tap inside it is still a row's. Not
  a button stretched over the row with `::after`: WebKit doesn't make a
  `<tbody>` the containing block of an absolutely positioned box, so on
  iPhone Safari every stretched timetable button covered the top of the
  page and any tap opened the last row's sheet. The
  `webkit` Playwright project (`iPhone 15`, `e2e/row-tap.spec.ts`) runs
  these taps in mobile WebKit; departed rows have no button and don't
  react. A boat that departs on another day
  than today carries the engine's `rowDay` under its time (`tomorrow`,
  `Mon`, `Mon Dec 14`); a timetable row shows it, `today` too, only when the
  boat departs after its section's date. The main screen lists the first
  three sailings still in port, whatever their status (`upcoming` in
  `model.ts`): one that is cancelled, suspended or `past leave time` keeps
  its place. A tap on a boat never changes the list.
- **Footnote.** One line, as in the design and on Android: `10 min to the
terminal + 5 min early · San Francisco Bay Ferry timetable` (the operator's words
  are the engine's `operatorLine` for the pair; demo data reads `Demo
timetable` in their place). A second `ink2` line, the status
  line (`#net`, `role="status"`), appears only when something is degraded:
  `Offline. Using the timetable saved 4:47.`, `Can't reach WhenBoat. …`,
  `WhenBoat's timetable is incomplete. …` (the API answered, covered day
  files 404'd), the built-in timetable, or live updates delayed or
  unavailable (`statusLine()` in `model.ts`). With no day file saved (a
  manifest at most) and no built-in timetable answering, it names no saved
  timetable: just `Can't reach WhenBoat.`, `Offline.` or
  `WhenBoat's timetable is incomplete.` It never shows an internal version id or
  "checked 4:47". The line is never `hidden`: empty, it takes no space but
  stays in the accessibility tree, so its first sentence (say, after the
  2 s grace on a first visit) is announced; a live region that appears
  together with its text may not be (`e2e/a11y.spec.ts` checks Chromium's
  accessibility tree). Then "Copy link to this route", the web's one extra
  action.
- **Attribution.** The operator's attribution sits in the site footer
  (`#source`, filled from the manifest): `Timetable data from San Francisco
Bay Ferry` linked to the operator, its license when the service names
  one, then `Always check the operator for service notices.` The static
  HTML says exactly the same before any manifest is known, so it's worded
  once. `/licenses` carries it too.
- **Timetable.** One section per service date for today and the next 7 days
  (`TODAY · MON DEC 7`), and yesterday first while one of its boats is still
  in port or is the boat you're on (`YESTERDAY · SUN DEC 6`, with only those
  boats; `dateOptions` and `rowsOn` in `model.ts`). A date with nothing to list carries the engine's
  `dateLine`, with its day: `No boats tomorrow` (`mobile-timetable.png`
  shows it), `No boats on Sat`, `No verified timetable for Thu yet` (no
  screenshot; `e2e/data.spec.ts` and `e2e/board.spec.ts` check the lines).
  There's no "no direct ferries on this date" line: per-pair status makes
  every `service` date list at least one boat. For the water shuttle
  towards Oakland, a connecting row carries the engine's quiet line under
  it, and the note sits above the first day
  ([Connections in the timetable](#connections-in-the-timetable)). It sits in the right column
  from `45em` (720 px at the default text size) and below the footnote on
  phones, reached by "Full timetable". The columns are `minmax(0, 480px)
minmax(17.5rem, 1fr)`: the timetable never gets less than 280 px, so the
  left column gives way first. From `60em` (960 px) the gap is calm v3's
  `clamp(48px, 8vw, 104px)`, unchanged (102 px at 1280, 104 from 1300).
  From 720 to 960 px it is `clamp(32px, 6vw, 104px)` (43 px at 720): with
  the calm v3 gap the left column is 302 px at 720 and the detail wraps to
  `Leave work by 5:00 · 5:20 / ferry`; with this one it keeps one line
  (`e2e/layout.spec.ts` checks the gap at 720–1440 and the detail on one
  line). Before, at 720–1000 px (iPad portrait) the timetable got
  102–207 px and broke "Timeta / ble" and every row. Screenshots:
  `desktop-720/768/834/1024.png`.
- **Primary button text** uses `--bg` on `--blue` (white on blue in light,
  navy on blue in dark): white on the dark-mode blue would fail AA.
- **Very large text.** An em-based media query (`max-width: 17em`, about
  145 % text at 390 px, and 200 % zoom) puts the answer panel first, then
  the route, and moves the flip button under the names so a word like
  `Francisco` has room to stay whole. The DOM order (route, then answer) is
  unchanged, so keyboard order stays route → answer. Screenshots:
  `mobile-zoom-200*.png`, `mobile-text-22.png`.
- **Narrow screens.** At ≤ 360 px the gutter is 16 and the panel keeps its
  16 side margin (tokens.md); it was 8 before.
- **Masthead.** Mark + wordmark + gear, as in the studies. (The icon-only
  mark is for the Mac menu bar, which the web doesn't have.)

### Theme and DOM helpers

- **Theme** (`client/theme.ts`). Settings → Display → Theme is `Automatic`, the
  system's, or `Light` or `Dark`, kept in `wb:theme` and set as `data-theme` on
  the root, which `tokens.css` reads. `Automatic` removes both. `public/theme.js`,
  a small script in the head of the board and `/map/sf`, applies the choice before
  the first paint; the other pages follow the system. Each change fires
  `THEME_EVENT`, as a change of the system's does under `Automatic`, and the 2D
  Live boats map loads its light or dark style again.
- **DOM helpers** (`client/dom.ts`). `$` and `one` find an element and throw when
  it is missing or of the wrong type, and `h` and `s` make HTML and SVG elements.
  They set text as text, never as HTML, so nothing from the network can add
  markup. `setText` and `show` write only what changed, so a redraw doesn't make a
  screen reader speak again. The footnote's `pieces`, `drawSaid` (an engine line
  with its spoken form) and the small icons are there too.

## Not verified

- **Directions are checked only in headless Chromium.** Not checked:
  that `maps.apple.com/directions` opens Apple Maps from
  Safari on iOS 18.4+ and macOS 15.4+ (and what older systems do), that
  Google's link opens the Google Maps app where installed, and how a
  screen reader reads the link inside the journey line.

- **The commute model on the board isn't checked beyond
  headless Chromium:** no real phone, no real browser prompt, no real
  rider's stored preferences. In particular: the migration against a real
  browser's `wb:prefs` from the deployed build; the ask card and the
  confirming fix (two real fixes 20 s apart) on iOS Safari and Chrome for
  Android; `Closest to me` in the native picker on each; a screen reader's
  reading of the caption prefix and the trip announcement.
- **Spec gaps the board fills with a conservative reading** (owner or spec
  to settle; none changes a fixture): plan E's answer scenarios and plan
  H's `tripFromCommutes` aren't pinned by shared fixtures yet, so the web
  engine's `commute.ts` is checked by hand-worked tests only; the at-gate
  state is a flag on the answer (`atTerminal`); a driver's usual time takes
  the boarding line; migrated margins become one buffer (the largest of
  every leg's and the browse margin), each terminal keeps its longest
  time, and a changed browse time is carried to every other terminal;
  seeded entries carry no `near`; the fallback lines show only after the
  rider's own tap; a footnote tap that opens `Getting there` isn't built; the web has no approximate-location grant
  to tell apart. A visitor with no trip sees the region's default pair
  (`route.ts` `defaultPair`: San Francisco Ferry Building to Alameda
  Seaplane Lagoon, as on the apps), with no caption, never a look; the
  caption waits on a show's first frame (`FIRST_FRAME_MS`), and `Remind me
to leave` never shows at the gate.
- **Bike on the board isn't checked beyond headless
  Chromium and the synthetic table:** no real ride timed against the
  shipped table's bike layer, no phone browser. The pace's lines (`I walk
fast and don't hang about.`) are the engine's and speak of walking under
  Bike too (an owner question for the engine's words, not a web change).
- The privacy page's text for the trip memory (`web/src/pages/privacy.md`,
  "Trips WhenBoat remembers") was written from the spec's outline, for all
  platforms on the spec's word, for the owner to confirm.
  (`docs/privacy/inventory.md` lists `wb:trips`, `wb:pick`, `wb:asked` and
  `wb:hint`.)

- Driver defaults: the numbers are provisional, and where the line lives
  (owner question D5) is still open.

- Against the live service dev server (`npm run demo:seed && npm run dev`);
  tests use a contract-shaped mock aligned with `service/src/api/app.ts`.
- Audible horn on real devices (Safari/iOS autoplay rules), and the
  Notification path in a real (non-headless) browser.
- The bundled-timetable fallback in Safari and Firefox
  (`DecompressionStream("deflate-raw")` needs Safari 16.4+ / Firefox 113+);
  verified in Chromium only. Helvetica Neue rendering on Windows/Android
  browsers falls back to Helvetica/Arial (not checked).
- The production domains themselves: `whenboat.app` (board),
  `whenboat.com` (marketing and legal) and `api.whenboat.com` are deployed
  ([state.md](../state.md)).
- Screen readers beyond axe and keyboard checks. That includes the
  connection's heard line in a timetable row
  ([Connections in the timetable](#connections-in-the-timetable)), which
  is checked in Chromium's accessibility tree only.
- Connections in Safari and Firefox (Chromium only):
  - A row group's tap and its `:has(:focus-visible)` focus ring in Firefox
    and desktop Safari. Mobile WebKit's taps are checked by the `webkit`
    Playwright project (`e2e/row-tap.spec.ts`).
  - `text-wrap: pretty` and `contain: inline-size`. A browser without
    them may leave a last word alone on a line, or widen the time column
    a little.
- Location on real browsers and devices (not checked): iOS Safari (the
  Permissions API's `prompt` until use, Precise Location off, the
  website and system prompts), Chrome on Android (approximate only,
  "Allow this time"), Firefox's temporary grant and whether its `query`
  reports it, macOS Safari, desktop Chrome and Edge on IP location; and on
  each, that `GeolocationPosition.timestamp` is epoch milliseconds on the
  same clock as `Date.now()` (another epoch would make every fix `stale`
  or `future`: conservative, but the feature would silently never
  estimate). Which location services each browser contacts isn't checked.
  The battery cost of a high-accuracy fix every 75 s while visible isn't checked.
- **Owner decision pending on that check:** if Safari does report
  `prompt` on every new visit, an iPhone or Mac Safari rider gets no
  estimate on a visit until they open Settings and tap `Use my location`
  (the main screen never nags). Options: a quiet one-tap affordance on the
  board (as a share-link visit already has before the ask), or a Settings
  line saying the browser asks again on each visit.

<!-- files -->

## Code that follows this page

- **Web:** [404.astro](../../web/src/pages/404.astro), [Base.astro](../../web/src/layouts/Base.astro), [Legal.astro](../../web/src/layouts/Legal.astro), [apps.astro](../../web/src/pages/apps.astro), [bay-page.ts](../../web/src/lib/client/bay-page.ts), [cache.ts](../../web/src/lib/client/cache.ts), [config.ts](../../web/src/lib/config.ts), [index.astro](../../web/src/pages/index.astro), [index.ts](../../web/worker/index.ts), [operators.ts](../../web/src/lib/build/operators.ts), [page-version.ts](../../web/src/lib/client/page-version.ts), [sf.astro](../../web/src/pages/map/sf.astro), [sitemap.xml.ts](../../web/src/pages/sitemap.xml.ts), [size.mjs](../../web/scripts/size.mjs), [terminals.ts](../../web/src/lib/build/terminals.ts), [tiles.ts](../../web/worker/tiles.ts), [tt-scroll.ts](../../web/src/lib/client/tt-scroll.ts)

<!-- /files -->
