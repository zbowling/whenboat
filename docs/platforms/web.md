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
static HTML (pickers, skeleton, noscript)
   └─ one module script (src/lib/client/main.ts)
        ├─ localStorage cache ──► engine buildBoard ──► computeAnswer ──► DOM
        ├─ background sync: manifest (ETag) → terminals → day files → realtime
        └─ one setTimeout at the next instant the screen can change
```

1. **First paint.** The HTML already holds the route pickers (fetched from
   `PUBLIC_API_BASE` at build time, else `src/data/sfbay-terminals.json`,
   which must match `service/src/regions/sfbay.ts`), the noscript fallback
   and a fixed-size skeleton (two headline lines, three rows) so nothing
   shifts when the answer arrives. No web fonts.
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

- **Invalidation is by schedule version.** Day files never change within a
  version. A new manifest version triggers downloads of today..+7 for that
  version; the old version's files keep answering until the new version has
  today's file, then they are pruned. Days before yesterday are always pruned.
- **Coverage is computed honestly.** Board coverage = feed coverage ∩ the
  contiguous run of dates the device can vouch for (a cached day file, or a
  date at/after the feed's end per the manifest). A device offline for two
  weeks therefore reads **Timetable expired · Verified timetable ended Mon
  Dec 14**, never "No boats today". No manifest and no files reads
  **Timetable unverified** with a "Can't reach the WhenBoat timetable
  service" status line. Nothing is ever fabricated.
- **Realtime at any age, like the native apps.** The cached realtime
  document is never dropped for being old. `buildBoard` recomputes its
  freshness from `observedAt` at every render: older than 10 minutes it is
  "stale", so its estimates never move a leave time and the footnote says
  "Live updates are delayed (last Mon Dec 7 9:00)". Its cancellations and
  skipped stops still apply, only to trips on their own service dates.
- **Quota.** If localStorage is full, the farthest-out days are evicted first.
  If storage is unavailable (private modes), an in-memory store is used.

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
can't drift; the footnote names the parking part (`drive 15 min + 8 min
parking + 5 min margin`). Schema 1 legs migrate with their minutes as the
typed minutes and the parking question unanswered.

Direction is chosen by the engine's `chooseDirection`; a manual flip lasts
until the next window end. The caption above the route is the engine's
`directionCaption`: `EVENING · AUTOMATIC`, `MORNING · UNTIL 7:30` (`UNTIL
19:30` in 24-hour time), `EVENING · OUTSIDE COMMUTE HOURS`; `BROWSING` only
for a route the rider picked without a commute. Settings is a `<dialog>`;
Reset removes every `wb:` key.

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
- Arming needs a click, which primes `<audio>` (`/sounds/horn.m4a`, WAV
  fallback) with a muted play/pause. If priming fails the confirmation says
  the alert will be visual only (`Quiet alert set…` semantics).
- One alert at a time, stored in `wb:alert`; changing the viewed route keeps
  it, with a line saying which ferry it's for. The armed row shows a filled
  vermilion bell; the bell edits or cancels.
- On time (≤ 2 min late): the horn plays once, a `role="alert"` banner shows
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
| Board JS (one module, our code + engine, no third-party code) | 52.5 KB | **18.2 KB** | 16.4 KB |
| CSS (board page loads two files) | 12.7 KB | 3.9 KB | 3.4 KB |
| `index.html` | 21.2 KB | 4.8 KB | — |

The script is a deferred module; CSS is the only render-blocking resource.
Legal pages ship no JavaScript. `npm run size` reprints the numbers and CI
writes them to the job summary.

## Tests

- Vitest: the shared golden fixtures (engine: scenarios with
  `expect.nextChange`, direction cases with captions, `validateCommute`,
  boards, reminders, estimates) plus `test/client.test.ts` (prefs migration
  1 → 2, Drive totals, cache coverage, realtime at any age, share links,
  alert timing, telemetry, engine captions and the 16:48 view model) and
  `test/time.test.ts` (`zonedInstant` across DST gaps and overlaps east and
  west of UTC, including a midnight gap; it follows java.time: an overlap
  takes the earlier instant, a gap moves forward by its length).
- Playwright (`e2e/`): API mocked from `service/fixtures/boards/cases.json`
  (plus one extra 18:05 sailing so rows match Study A), clock paused at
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
  alternatives after a late alert or a realtime cancellation), axe on every
  page and dialog (light and dark), keyboard-only use, 200 % zoom and large
  text at 390 px, RTL, headers and 404.
- Screenshots: `docs/screenshots/web/`.

## Design notes and deviations from Study A

- The headline uses **proportional** lining figures: at 64 px a tabular "1"
  opens a visible gap ("1 2 min"). Study A's rendering is proportional too.
  Every other number is tabular.
- The route block shows each terminal's full official `name` (wrapping),
  e.g. "Alameda Seaplane Lagoon Ferry Terminal"; the study abbreviated it.
- Every catchable row has a bell (outline, ink2) because any row can arm an
  alert; the armed one is filled vermilion.
- The caption above FROM (`EVENING · AUTOMATIC`, `MORNING · UNTIL 7:30`,
  `EVENING · OUTSIDE COMMUTE HOURS`, `BROWSING`, from the engine) and the
  "Remind me to leave" link are additions required by the design README and
  this brief.
- Demo data shows "Demo data: this timetable is synthetic" in the footnote.

## Not verified yet

- Against the live service dev server (`npm run demo:seed && npm run dev`);
  tests use a contract-shaped mock aligned with `service/src/api/app.ts`.
- Audible horn on real devices (Safari/iOS autoplay rules), and the
  Notification path in a real (non-headless) browser.
- Screen readers beyond axe and keyboard checks.
