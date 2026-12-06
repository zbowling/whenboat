# Web: the departure board and the public site

`web/` is an Astro static site (TypeScript, `.astro` components, plain
`<script>` modules, no UI framework) served by Cloudflare Workers Static
Assets. The board at `/` is a real departure board, usable without
installing an app. Commands: [`web/README.md`](../../web/README.md).

## Pages

| Path | Source | Notes |
|---|---|---|
| `/` | `src/pages/index.astro` | Board. Route pickers and `<noscript>` are in the static HTML. |
| `/privacy`, `/terms`, `/licenses`, `/support` | `src/pages/*.md` + `layouts/Legal.astro` | Drafts with a visible "requires owner review" banner and `[OWNER: …]` placeholders. |
| `/apps` | `src/pages/apps.astro` | Store links from `src/data/store-links.json` (owner-configurable, null today). |
| 404 | `src/pages/404.astro` | Served by `not_found_handling: "404-page"`. |

## How the board works

```
static HTML (pickers, "Getting the timetable…", noscript)
   └─ one module script (src/lib/client/main.ts)
        ├─ localStorage cache ─┐
        ├─ bundled snapshot* ──┴─► engine buildBoard ──► computeAnswer ──► DOM
        ├─ background sync: manifest (ETag) → terminals → day files → realtime
        ├─ alerts (ETag, every 5 min while visible) ──► advisory banner
        └─ one setTimeout at the next instant the screen can change
   * only when the API failed and nothing cached covers today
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
   trips) to today + 7. The engine's `computeAnswer` produces every
   rider-facing string; UI code only adds row labels, captions and the
   footnote.

### Offline cache and invalidation

Keys (all prefixed `wb:` so Reset can remove exactly ours):

| Key | Content |
|---|---|
| `wb:cache:schema` | Cache format version. A mismatch drops every `wb:cache:*` key. |
| `wb:cache:manifest` | Manifest body, ETag, saved-at. |
| `wb:cache:terminals` | Terminal catalog (refetched when its `scheduleVersion` differs from the manifest's, or daily). |
| `wb:cache:day:{version}:{date}` | Immutable day files, keyed by schedule version. |
| `wb:cache:realtime` | Latest realtime document, used at any age (see below). |
| `wb:cache:alerts` | Latest `GET /alerts` body (advisories and operator alerts), ETag, and when a 200 or 304 last confirmed it (see [Advisory banner](#advisory-banner)). |
| `wb:advisories:dismissed` | Dismissed advisory keys (`{region}\|{source}\|{id}\|{hash}`), oldest first, at most 50. Never sent anywhere. |

- **Invalidation is by schedule version.** Day files never change within a
  version. A new manifest version triggers downloads of today..+7 for that
  version; the old version's files keep answering until the new version has
  today's file, then they are pruned. Days before yesterday are always pruned.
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
  "stale", so its estimates never move a leave time and the footnote says
  "Live updates are delayed (last Mon Dec 7 9:00)". Its cancellations and
  skipped stops still apply, only to trips on their own service dates.
- **Quota.** If localStorage is full, the farthest-out days are evicted first.
  If storage is unavailable (private modes), an in-memory store is used.

### The bundled timetable (last fallback)

`public/data/sfbay-snapshot.deflate` is the precached real timetable that
every app ships (built by `make bundle-timetable`, `service/tools/bundle-snapshot.ts`;
never edit it by hand). It is raw DEFLATE of
`{apiVersion: 1, region, generatedAt, manifest, terminals, days}`, about
300 KB on the wire and 7 MB of JSON; the manifest, catalog and day files are
exactly what `/v1` serves for that schedule version. A sidecar,
`sfbay-snapshot.json`, records version, coverage, feed provenance and the
file's SHA-256.

- **When.** Only after a sync fails (`net` is `error` or `offline`) *and*
  no cached version has a day file for today. A working API never fetches
  it (e2e-tested). It is fetched once from the site itself
  (`connect-src 'self'`, `Cache-Control: public, max-age=86400`), inflated
  with `DecompressionStream("deflate-raw")` and shape-checked
  (`src/lib/client/snapshot.ts`). Browsers without `deflate-raw` simply
  don't get the fallback.
- **How.** It is a read-only layer under the cache (`withSnapshot`): the
  cache's manifest and day files always win, and the snapshot only adds its
  own schedule version, the same rule that lets an older cached version
  answer until the new one has today's file. Its manifest and terminal
  catalog fill in only when the cache has none. Nothing from it is written
  to localStorage.
- **Honest labels.** The footnote says `Can't reach WhenBoat. Using the
  timetable built into this site on Sat Dec 5 (Timetable sb-2026-12-04-…).`
  (`Offline.` when offline). Its manifest says realtime isn't supported,
  so the realtime line always reads "Timetable times only" for it. After its
  coverage ends it reads **Timetable expired**, like any other data.
- The snapshot is real data (`schedule.synthetic: false`); the bundler
  refuses synthetic feeds, and a synthetic one would still show the Demo
  marker.

### Network

- Manifest: `If-None-Match` with the stored ETag (304 → keep cache). The
  service's CORS allows `If-None-Match` and exposes `ETag`; if a deployment's
  preflight ever refuses the header, the client falls back to plain GETs for
  the session instead of going dark.
- Day files: the versioned, immutable URL from `links.day`.
- Realtime: only if `manifest.realtime.supported`, only while the page is
  visible, never faster than `realtime.pollSeconds`. In this release 511
  realtime is not enabled, so the board says "Timetable times only".
- A full sync runs at most every 5 minutes while visible (manifest polling
  every 15 minutes otherwise), on `online`, and on becoming visible.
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
feeds it and keeps the dismissal keys; `main.ts` draws it.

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
  `ink`, 15 px; `More` and `+N more` in `blue`; the attribution in `ink2`,
  13 px; ✕ (`Dismiss`) in `ink2`. No surface and no other color. The header
  button's `aria-describedby` names the `No service` glyph (when shown) and
  the attribution, so tabbing to it announces who wrote it.
- **Timetable.** Under 720 px the timetable is further down the page, so a
  copy of the same banner (`#tt-advisory`, its own ids) sits above its list,
  under the heading. From 720 px the timetable is beside the answer and the
  copy is switched off in CSS: the banner above the answer serves both.
- **The list.** The header (a button) and `+N more` open the
  `Notices for this route` dialog (`src/components/NoticesSheet.astro`),
  a bottom sheet like the reminder sheet, with every visible item, its
  description (line breaks kept), `More`, attribution and ✕. Each ✕ is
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

### Recompute scheduling

No per-second ticking. After each render the script sets a single
`setTimeout` for the earliest of: `nextTextChange(answer)` (the next
terminal-local midnight, the countdown's next minute boundary, the 3-hour
boundary while the headline is absolute, or the deadline), any shown row's
leave-by or departure, the armed alert's `fireAt`, the commute's next window
end, and local midnight. `visibilitychange` and `focus` re-run it immediately, which
also catches deadlines that passed while the tab was throttled. When the
answer moves to a different sailing it fades in once over 200 ms (none
under `prefers-reduced-motion`).

## Preferences and URLs

`wb:prefs` (schema 2, migrated and sanitized on every load,
`src/lib/client/prefs.ts`): saved commutes (home/work terminals, days,
morning and evening windows, and per direction the typed minutes, margin,
mode, place label, and for Drive the answer to "Does that include parking
and walking to the gate?" plus the extra minutes when it doesn't), the
default commute, browsing access/margin, clock (`auto` from
`Intl.DateTimeFormat(…, {hour}).resolvedOptions().hourCycle`, or forced
12/24 h) and the telemetry switch. Each leg stores `accessMinutes`, the
engine's `accessTotal()` of those parts, recomputed on every load so it
can't drift; the footnote names the parking part (`Drive 15 min + 8 min
parking + 5 min margin`). Schema 1 legs migrate with their minutes as the
typed minutes and the parking question unanswered.

Direction is chosen by the engine's `chooseDirection`; a manual flip lasts
until the next window end. The caption above the route is the engine's
`directionCaption`: `EVENING · AUTOMATIC`, `MORNING · UNTIL 7:30` (`UNTIL
19:30` in 24-hour time), `EVENING · OUTSIDE COMMUTE HOURS`; `BROWSING` only
for a route the rider picked without a commute. Settings is a `<dialog>`;
Reset removes every `wb:` key.

Settings sections follow the design's order: Commutes (and Other routes),
Display (clock), Privacy, About, Reset. There is no separate Leave alerts
section on the web: its one alert is set from the board.

Saving is blocked while any commute fails the engine's `validateCommute`.
The dialog switches to that commute, lists the engine's messages in order
(`Pick at least one day`, `Home and work need different terminals`, the
same-day window rules, then the window order), and moves focus to the list;
the list updates as the rider edits and disappears once it's empty.
Unchecking every day stays empty instead of silently keeping the old days.

Share links are exactly `/?from=<slug>&to=<slug>`. Preferences never enter
a URL; the address bar is only rewritten when the page was opened from a
share link. An e2e test sets a distinctive place label and minutes, then
asserts no request, navigation, copied link or telemetry body contains them.

## Foreground alert ("Remind me to leave")

- Opened from the answer or any row's bell. The sheet shows the terminals,
  the sailing, editable access and margin, the alert time and the engine's
  summary (`planReminder`), and says **"While this page is open — for alerts
  when the page is closed, use the WhenBoat app."**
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
- One alert at a time, stored in `wb:alert`; changing the viewed route keeps
  it, with a line saying which ferry it's for. On the answer's sailing the
  panel's action reads `Reminder set · 5:00 PM` with a filled bell and a
  quiet line `Alert for the 5:20 PM ferry, while this page is open.`; the
  armed row shows a filled blue bell. Tapping the row (or the action) edits
  or removes it.
- On time (≤ 2 min late): the horn plays once, a `role="alert"` notice under
  the answer panel (ⓘ in blue, ✕ to dismiss) shows
  the engine's title and body (always, and it says so if the browser blocked
  sound), the tab title becomes "Leave now · …", and a system notification
  appears only if permission was already granted. The page never asks.
- More than 2 min late (tab hidden or closed): no horn; the banner reads
  **Time to leave now** with up to two alternatives from `planReminder`. A
  sailing cancelled by realtime turns into the engine's cancellation message
  (`The 7:00 PM ferry was cancelled, so its reminder was removed.`) with
  the same alternatives. Each alternative is a one-tap action named by its
  day (`Remind me for the 5:20 PM ferry on Wed`): the tap arms it with the
  same travel time and margin, primes the horn, announces the engine's
  confirmation and moves focus to the armed line. Nothing re-arms on its
  own.
- A click on the system notification focuses the page and shows the
  alert's route and day without persisting it: `wb:route` and the default
  commute are untouched, and "Show my commute" goes back.

## Telemetry

At most one `route` event per terminal pair per day (terminal-local date,
deduplicated in `wb:telemetry`), `platform: "web"`, the app version and a
`source`, sent with `fetch(…, {keepalive: true})` and a JSON body — never a
query string, never cookies. Only when the switch is on, and never when
`navigator.globalPrivacyControl === true`. The API is cross-origin and
`Content-Type: application/json` isn't CORS-safelisted, so the browser
sends a bodyless `OPTIONS /v1/telemetry` preflight first (cacheable per
the API's `Access-Control-Max-Age`); see
[privacy/telemetry.md](../privacy/telemetry.md).

## Platform differences

- **No routine heads-up.** The optional quiet heads-up before routine
  commutes exists only in the Apple and Android apps; the web has only the
  foreground "Remind me to leave" alert.
- **No background refresh.** The board syncs only while it's open (on load,
  while visible, on `online`). The apps refresh in the background.
- **Backups.** The timetable cache is excluded from OS backups in the apps;
  on the web everything is browser storage that WhenBoat never backs up.
- **One advisory banner per view, and the board is one page.** From
  720 px the timetable is beside the answer, so the banner above the answer
  serves both views and isn't repeated above the list. Under 720 px, where
  the timetable is further down the page, a copy sits above its list (see
  [Advisory banner](#advisory-banner)).

## Why no service worker or web push in v1

- **Offline here means "keeps working after load"**: the open page answers
  from localStorage when the network drops, and a reload with the API down
  still answers. A reload with the *site* unreachable needs a service worker;
  we left it out because a stale cached app shell is a real risk for a
  timing tool, and the native apps cover the fully offline case.
- **Web push** needs a push service, stored subscriptions and server-side
  scheduling: per-rider state and identifiers that WhenBoat deliberately
  doesn't have. iOS also limits web push to installed web apps. The
  foreground alert plus the native apps' local notifications cover it.

## Security headers

`public/_headers` (copied to `dist/`): CSP `default-src 'none'`, `script-src
'self'`, `style-src 'self'`, `connect-src 'self' <API origin>` (substituted
from `PUBLIC_API_BASE` at build), `frame-ancestors 'none'`;
`Referrer-Policy: no-referrer`; `Permissions-Policy` denying geolocation,
camera, microphone and more; `nosniff`, `X-Frame-Options: DENY`, COOP/CORP.
Astro is configured to emit no inline scripts or styles
(`assetsInlineLimit: 0`, `inlineStylesheets: "never"`); the e2e suite runs
against `wrangler dev` so these headers are exercised.

## Size and first paint (measured, production build)

| Asset | Raw | gzip | brotli |
|---|---|---|---|
| Board JS (one module, our code + engine, no third-party code) | 55.9 KB | **19.3 KB** | 17.5 KB |
| CSS (board page loads two files) | 15.7 KB | 4.7 KB | 4.1 KB |
| `index.html` | 23.5 KB | 5.3 KB | — |
| Bundled timetable (fallback only, never on a normal load) | 7.1 MB inflated | 309 KB as shipped | — |

The script is a deferred module; CSS is the only render-blocking resource.
Legal pages ship no JavaScript. `npm run size` reprints the numbers and CI
writes them to the job summary.

## Domains and deployment

- **Production:** the site is `https://whenboat.com` and the API
  `https://api.whenboat.com` (`src/data/domains.json`). A production build
  (`npm run build`, `npm run deploy:production`) uses them unless
  `PUBLIC_SITE_URL` / `PUBLIC_API_BASE` say otherwise; `npm run dev` talks to
  `http://localhost:8787`. The CSP's `connect-src` follows the API origin.
- **Worker:** `wrangler.jsonc` → `env.production` serves the apex as a
  custom domain (`whenboat.com`). Staging stays on workers.dev; build it with
  `PUBLIC_API_BASE=<staging API> npm run deploy:staging`.
- **`whenboat.app` → `whenboat.com` (owner, in Cloudflare):** a redirect,
  not a second site, so there is one canonical URL. On the `whenboat.app`
  zone add a proxied DNS record for the apex and `www` (e.g. `AAAA 100::`),
  then a Redirect Rule: *All incoming requests* → dynamic redirect to
  `concat("https://whenboat.com", http.request.uri.path)`, status 301,
  preserve query string. Do the same for `www.whenboat.com` if it gets a
  record. Check with `curl -sI https://whenboat.app/privacy` → `301`,
  `location: https://whenboat.com/privacy`.

## Tests

- Vitest: the shared golden fixtures (engine: scenarios with
  `expect.nextChange`, direction cases with captions, `validateCommute`,
  boards, reminders, estimates) plus `test/client.test.ts` (prefs migration
  1 → 2, Drive totals, cache coverage, realtime at any age, share links,
  alert timing, telemetry, engine captions and the 16:48 view model) and
  `test/time.test.ts` (`zonedInstant` across DST gaps and overlaps east and
  west of UTC, including a midnight gap; it follows java.time: an overlap
  takes the earlier instant, a gap moves forward by its length).
- `test/snapshot.test.ts`: the committed `public/data/sfbay-snapshot.deflate`
  inflates through `DecompressionStream("deflate-raw")`, matches its sidecar
  (SHA-256, sizes), is real and contiguous, answers an ordinary weekday on
  its own, reads expired after its coverage, and sits under the cache.
- Playwright (`e2e/`): API mocked from `service/fixtures/boards/cases.json`
  (plus one extra 18:05 sailing so the rows match the design studies), clock paused at
  16:48:00 PT Monday 2026-12-07. Covers the three levels of attention,
  browsing vs commute wording, minute-boundary recompute and fade, direction
  flip, pickers, share link/no-preference-in-URL, offline after load,
  reload with API down, ETag 304, expired/unverified/no-timetable-tomorrow,
  realtime overlay, 24 h, other time zone, telemetry rules, reset, engine
  captions (automatic, until, outside commute hours, browsing), commute
  validation blocking Save (`e2e/settings.spec.ts`), the Drive parking
  question and its total, the foreground alert (fires once at 17:00,
  suppressed when > 2 min late, survives route change, edit/cancel,
  notifications, notification tap without persisting the route, one-tap
  alternatives after a late alert or a realtime cancellation, Quiet alerts),
  the bundled timetable (answers a first visit with the API down; never
  fetched while the API works; with it blocked too, the honest "nodata"
  panel and Try again), axe on every page and dialog (light and dark), the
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
- Screenshots: `docs/screenshots/web/` (`advisory-*.png` for the banner in
  light, dark, large text, desktop and the list).

## Design (calm v3 "Sky panel") and web-specific choices

Tokens are CSS custom properties with the design's names and values
(`--bg --panel --ink --ink2 --blue --rule`, `src/styles/tokens.css`), for
light, dark (`prefers-color-scheme`) and increased contrast
(`prefers-contrast: more`). The generated `public/mark.svg` paints its speed
dash with `var(--accent)`, which is an alias of `--blue`. Layout and states
follow `docs/design/components.md`; screenshots: `docs/screenshots/web/`.

- **Headline.** The engine's headline is laid out, never reworded:
  `Leave in` / `Leave at` becomes the blue lead and the rest the figure
  (`12 min`, `1 hr 15 min`, `6:50`, proportional figures, 96 px capped at
  132, 84 at ≤ 360 px); every other headline is one 40 pt line.
- **Route caption.** The FROM label carries the engine's caption verbatim
  plus `· FROM`, so it reads `EVENING · AUTOMATIC · FROM` (the study's
  `EVENING · FROM` would drop an engine word).
- **Pickers.** The stop names are native `<select>`s under the transit-map
  labels, with a small `ink2` chevron as the only hint they can be changed.
- **Rows.** The whole row is the button (stretched over the row); the bell
  shows only when a reminder is set. A sailing whose leave time just passed
  stays on top as `past leave time` while it's still in port.
- **Footnote.** `Walk 15 min + 5 min margin · San Francisco Bay Ferry
  timetable · Demo timetable` (the operator name comes from the manifest),
  then the operator attribution and links, the realtime and sync status on
  one line, and "Copy link to this route". The web needs the attribution
  and status lines the apps keep elsewhere.
- **Timetable.** One section per service date for today and the next week
  (`TODAY · MON DEC 7`), in the right column at ≥ 720 px (left column max
  480) and below the footnote on phones, reached by "Full timetable".
- **Primary button text** uses `--bg` on `--blue` (white on blue in light,
  navy on blue in dark): white on the dark-mode blue would fail AA.
- **Very large text.** An em-based media query (`max-width: 17em`, about
  145 % text at 390 px, and 200 % zoom) puts the answer panel first, then
  the route. The DOM order (route, then answer) is unchanged, so keyboard
  order stays route → answer.
- **Masthead.** Mark + wordmark + gear, as in the studies. (The owner's
  "just the icon" applies to the Mac menu bar, which the web doesn't have.)

## Not verified yet

- Against the live service dev server (`npm run demo:seed && npm run dev`);
  tests use a contract-shaped mock aligned with `service/src/api/app.ts`.
- Audible horn on real devices (Safari/iOS autoplay rules), and the
  Notification path in a real (non-headless) browser.
- The bundled-timetable fallback in Safari and Firefox
  (`DecompressionStream("deflate-raw")` needs Safari 16.4+ / Firefox 113+);
  verified in Chromium only. Helvetica Neue rendering on Windows/Android
  browsers falls back to Helvetica/Arial (not checked).
- The production domains themselves: `whenboat.com` / `api.whenboat.com`
  and the `whenboat.app` redirect are owner configuration in Cloudflare.
- Screen readers beyond axe and keyboard checks.
