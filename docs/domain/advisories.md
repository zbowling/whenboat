# Advisories (owner-written banners)

Built in the service, the CLI, the web board and both apps:
the service read path (validation on read, the `/alerts` merge, the
`manifest.links.alerts` link), the admin API and the owner CLI (`npm run advisory`, run
against local miniflare state; not run against staging or production
through `wrangler --remote`), the web board's banner and list
(`web/src/lib/engine/advisory.ts`), and the Android banner, list and
`/alerts` cache (`:core` `Advisory.kt`, `app` `data/Advisories.kt` and
`ui/AdvisoryBanner.kt`; see
[platforms/android.md](../platforms/android.md#advisory-banners)). Android's
`:core` runs `hashVectors`, `dismissKeys`, `routeIds` and `cases`
(`AdvisoryFixtureTest`); on a device it was checked against an on-device
`/alerts` stub, not against the service. And the Apple banner, list
and `/alerts` cache on iPhone, iPad and the Mac window (WhenBoatKit
`Advisories.swift`, `AdvisoryStore.swift`, `AdvisoryModel.swift`, WhenBoatUI
`Advisory.swift`; see
[platforms/apple.md](../platforms/apple.md#advisories-owner-written-banners)).
WhenBoatKit runs `hashVectors`, `dismissKeys`, `routeIds` and `cases`
(`MoreFixtureTests.swift`); fetching is tested against a stubbed
`URLSession`, and on a simulator with cached synthetic advisories
(`-WBDemoAdvisory`), not against the service. Pinned by
[`service/fixtures/advisories/cases.json`](../../service/fixtures/advisories/cases.json).
If prose and fixtures disagree, the fixtures win. Fix the prose.

## Why

Some outages never reach the timetable. The Oakland Alameda Water Shuttle
(route `77075`, terminals `alameda-bohol-circle` and
`jack-london-water-shuttle`) has one boat, MV Woodstock, and when it's out
the static GTFS still lists every trip. The operator's alerts, which come
from 511, usually say so, but not always and not until it ends. An advisory
fills the gap,
for example "Woodstock is out of service today. SF Bay Ferry expects
it back Thursday.", and every WhenBoat client (including Woodstock by
WhenBoat) shows it as a banner on the affected routes.

## What an advisory is, and isn't

- **A banner, nothing else.** An advisory never changes the answer, the
  rows, `nextTextChange` of the answer, reminders or notifications. A
  `NO_SERVICE` advisory on route `77075` does **not**
  remove sailings: the rider still sees `Leave here in 12 min` with the banner
  above it. Advisories are the owner's words, not operator data, and only
  realtime data from the operator may cancel or skip a sailing. An operator
  alert that calls a service suspended marks its boats, by separate rules:
  [suspensions.md](suspensions.md).
- **Not realtime.** Advisories never appear in the realtime document, in
  boards (`/departures` or the offline board builder), or in
  `sailing.alertIds`. The [board rules](leave-time.md#boards-offline) are
  unchanged.
- **Attributed.** Advisory text is owner-authored data. It's the one
  rider-visible text that doesn't come from the engine. It's shown
  **verbatim** and always labelled `WhenBoat advisory`. It's never styled,
  worded or attributed as if it came from the operator.

## The feed

`GET /v1/regions/{region}/alerts` (also `manifest.links.alerts`) carries two
kinds of item, both in the existing `Alert` + `routes` + `terminals` shape:

| `source` | What | Written by |
|---|---|---|
| `whenboat` | Advisory | The owner, with the CLI (below) |
| `operator` | Realtime operator alert, the same items as `/realtime` `alerts` | 511 / the operator, only when realtime is on |

- An item without `source` is an `operator` alert (older servers).
- `whenboat` items also carry `updatedAt`, the instant of the owner's last
  edit.
- The endpoint answers 200 whether or not realtime is configured, and
  whether or not a timetable snapshot exists. Without realtime,
  `observedAt` is null and the list holds only advisories.
- An operator alert's `description` ends with `Data provided by 511.org`, and
  its `url` is `https://511.org` when the alert has none. The feed fills an
  empty description with a lone `*`, `#` or `.`, which is dropped.
- The list covers the whole region. Clients filter it locally, so the
  service never learns which route anyone looks at.
- Advisories whose every active period has ended are dropped at serve time.
  Advisories that start later are kept, so an offline client shows them on
  time. Operator alerts pass through as the poller stored them, plus
  `source: "operator"`.
- Order: operator alerts first, in realtime-document order, then advisories
  by `id`. Clients must not rely on it; they sort for themselves.
- `Cache-Control: public, max-age=30` (the existing `realtime / alerts`
  value) and an `ETag` of the body. With the Cache API copy, an edit
  reaches clients within about a minute plus their own polling interval.

## Inputs (client selection)

Every platform implements one pure function over plain data:

- `now`: the injected instant.
- `timeZone`: the board's zone. `clock`: `h12` or `h24`.
- `lang`: the language of the words WhenBoat adds (attribution, count).
- `operatorName`: the pair's one operator with realtime. Otherwise the
  manifest's operator name when it lists exactly one operator, else
  `Operator`.
- `view`: `region`, `from`, `to`, `routeIds` (below) and `operatorAlerts`.
  The last is false only when the pair's board lists operators and none has
  realtime ([leave-time.md](leave-time.md#several-operators), rule 6).
- `fetchedAt`: when the cached list was last confirmed by a 200 or 304
  (null if never).
- `alerts`: the cached `alerts` array, exactly as received. Nothing is
  added to it: alerts from the realtime document (or a board's `alerts`)
  never join it, even when they're newer. Operator alerts reach the banner
  only through `/alerts`.
- `dismissed`: this device's dismissal keys.

Output: the visible `list` in order, `banner` (the first item's id, or null),
`more` (= list length − 1, never negative), `moreLabel`, and `nextChange`.

### Route ids of the viewed pair

`routeIds` is the sorted set of `routeId` of every trip **in any cached day
file** that visits `from` and later visits `to` (the board's sailing rule,
whatever the pickup, drop-off or realtime status). It's not limited to
today's sailings or to the board window.

This matters on the water shuttle: on Mondays it has no trips, so today's
board for the pair is empty, yet a route-scoped advisory for `77075` must
still show. Sunday's cached trips supply the route id. A pair that no cached
trip serves has no route ids, and only terminal-scoped and region-wide items
can reach it.

## Rules

Evaluate in this order.

1. **Cache age.** If `fetchedAt` is null, or `now − fetchedAt ≥ 48 h`, show
   nothing and `nextChange` is null. A list nobody has confirmed for two
   days is not shown at all. Hiding it never claims that the service is
   running, because the answer is unaffected.
2. **Validate each item** (see [Malformed data](#malformed-data)). Drop
   invalid ones. If two valid items share `(source, id)`, the first wins.
3. **Scope.** An item applies to the view when any of these hold:
   - `routes ∩ view.routeIds` is non-empty,
   - `terminals` contains `view.from` or `view.to` (either end),
   - `routes` and `terminals` are both empty (region-wide).

   A route-scoped item doesn't leak to another route that shares a terminal.
   Items with `source: "operator"` are dropped when `view.operatorAlerts` is
   false, region-wide ones included. WhenBoat advisories are unaffected.
4. **Dismissed.** Drop items whose dismissal key is in `dismissed`.
5. **Ended.** Drop items that have periods and whose every period has
   `end ≤ now`. The survivors are the **candidates**.
6. **Active at now.** A candidate is visible when `activePeriods` is empty
   (always active, as in GTFS-Realtime), or some period has
   `(start is null or start ≤ now) and (end is null or now < end)`. The
   start is inclusive and the end is exclusive. A period with
   `start ≥ end` is never active.
7. **Order** the visible items by:
   1. severity rank, ascending:

      | rank | effect |
      |---|---|
      | 0 | `NO_SERVICE` |
      | 1 | `REDUCED_SERVICE`, `SIGNIFICANT_DELAYS`, `DETOUR`, `MODIFIED_SERVICE` |
      | 2 | anything else, including null and unknown values |

   2. active start, newest first. The active start is the latest `start`
      among the periods that contain `now`. A null start, or an item with no
      periods, counts as the oldest possible.
   3. `id`, ascending by UTF-16 code unit (ASCII in practice).
   4. `whenboat` before `operator`.
8. **Banner and count.** `banner` = the first visible item. `more` = the
   number of other visible items. `moreLabel` = `N other notices` when `more > 0`,
   otherwise null.
9. **Next change.** The earliest instant after `now` among:
   - every non-null `start` and `end` of every candidate's periods,
     including candidates not active yet;
   - `fetchedAt + 48 h`, if there's at least one candidate.

   Null when there's none. The view refreshes at the earliest of this and
   its own `nextTextChange`. That also covers the attribution's date flip at
   local midnight. Nothing polls.

## Text

| Element | Text |
|---|---|
| Sentence | The item's `header`, verbatim |
| Detail (list only) | `description`, verbatim, when present |
| Link | `Details`, opening `url` in the browser (a new tab on the web), so the answer stays. Only a URL that starts with `https://` (lowercase) followed directly by a host, has no whitespace, `\` or control characters, and parses with a non-empty host. Anything else (`http:`, `https:/host` with one slash, `https:host`, `https:///host`, `https:\\host`) is treated as null and the item stays. Forgiving parsers repair those typos in different ways, so a link would work on one platform and open nothing on another. |
| Attribution, `whenboat` | `WhenBoat advisory · updated 9:12 AM` (`09:12` in h24) when `updatedAt` falls on the local date of `now`, else `WhenBoat advisory · updated Mon Nov 30`. No `updatedAt`: `WhenBoat advisory`. |
| Attribution, `operator` | `{operatorName} alert`, e.g. `San Francisco Bay Ferry alert` |
| Count | `1 other notice`, `2 other notices`, … |
| Dismiss control | ✕, accessibility label `Dismiss` |
| List title | `Notices for this route` |
| Glyph | `noService` for rank 0 (`NO_SERVICE`), otherwise `info` |

Times use the board's `timeZone`, written as in notifications (`fullTime`):
`9:12 AM` / `09:12`. Dates use the timetable's absolute form (`Mon Nov 30`).

## Presentation

The existing **Notice** component ([components](../design/components.md),
"Notices"), with these rules:

- **One banner per view**, placed directly **above** the answer panel. In
  the timetable view it goes above the list. The web board shows both views
  on one page. Where the timetable sits beside the answer (≥ 720 px), the
  banner above the answer serves both. Where it's further down the page
  (narrower), a copy of the same banner sits above the list.
- Top to bottom: the glyph and the 15 pt `ink` header sentence. Then the
  `Details` link (when there's a URL) and the `N other notices` link (when there's more
  than one), both in `blue`. Then the quiet attribution line in `ink2`. The
  ✕ sits at the trailing edge in `ink2`.
- Glyphs: `info` is the existing ⓘ. `noService` is a circle with a slash
  (SF Symbol `nosign`, Material `block`, an equivalent inline SVG on the
  web), the same size and color as ⓘ. So `NO_SERVICE` is told apart by
  shape, not color. `noService` has the accessibility label `No service`;
  `info` is decorative.
- Calm v3: no red, no new colors, no badges, no motion beyond the platform's
  default insert and remove.
- `N other notices`, or tapping the banner, opens `Notices for this route`: every
  visible item in order, each with its header, description, `Details` link,
  attribution and ✕.
- Shown in the main answer view and the timetable view on iPhone, iPad, the
  Mac window, Android and the web board. **Never** on widgets, the Lock
  Screen, Live Activities, complications, the watch app, the Mac menu bar
  extra, Android tiles or shortcuts. Those can be added later as a spec
  change. A rider who turns on [route alerts](route-alerts.md) also gets the
  header as a notification.
- Operator alerts reach riders only through this banner. Clients stop
  rendering `board.alerts` as notes, so nothing is shown twice. Boards keep
  `alerts` and `alertIds` in their shape.

## Dismissal

- The key is `{region}|{source}|{id}|{hash}`, e.g.
  `sfbay|whenboat|wb-woodstock-out|06e04b0d`.
- `hash` is FNV-1a 32-bit over the UTF-8 bytes of
  `header + U+0000 + (description ?? "")`, as received (no trimming or
  normalization). It's written as 8 lowercase hex digits. Offset basis
  `0x811c9dc5`, prime `0x01000193`.
- Editing the header or description changes the hash, so a dismissed
  advisory shows again. Editing anything else (URL, effect, periods, scope)
  keeps it dismissed.
- Dismissing the banner promotes the next visible item, if any.
- Keys live only on the device: App Group UserDefaults, Android DataStore,
  web localStorage. They're never sent anywhere. Keep at most 50 and drop
  the oldest. After each successful 200, drop the keys whose
  `(source, id)` is no longer in the response.

## Fetching and offline cache

- **URL:** `manifest.links.alerts`, or `/v1/regions/{region}/alerts` when
  the manifest predates it. Fetch it whether or not
  `manifest.realtime.supported`.
- **When:** as the main or timetable view becomes visible (launch,
  foreground, page visible) if the last attempt was ≥ 60 s ago, then every
  5 minutes while it stays visible, with `If-None-Match`. In the apps, also
  at once when the rider taps a [route alert](route-alerts.md), and in
  a background refresh, because widgets and reminders use the list's
  [suspended boats](suspensions.md). The watch app fetches it for them too, by
  the same rule while it is active and in its own background refresh. No glance
  surface and no watch screen shows a banner.
- **200** with a valid document: replace the cached list and ETag, and set
  `fetchedAt = now`. **304:** set `fetchedAt = now`. **Anything else**
  (offline, any 4xx or 5xx, an invalid document): keep the cache untouched.
- A document is valid when it's a JSON object whose `region` equals the
  requested region and whose `alerts` is an array. Item problems are
  handled per item at selection time.
- The cache is per region. It holds the response body, ETag and
  `fetchedAt`. It's re-downloadable, so it's excluded from backups like the
  timetable cache. The bundled timetable snapshot carries no advisories.
- Cached advisories stop showing when:
  - their periods end, evaluated at the injected `now`;
  - a newer successful response no longer has them (the owner ended or
    removed them);
  - the cache is 48 h old;
  - the rider dismisses them.

## Malformed data

**Client, per item.** An item is dropped when:

- it isn't an object, or `id` isn't a non-empty string;
- `source` is present and is neither `whenboat` nor `operator`;
- `header` isn't a string or is empty after trimming whitespace (a non-empty
  header is still shown untrimmed);
- `routes` or `terminals` is missing, isn't an array, or holds a
  non-string (a number such as `77075` included). Treating a missing scope
  as region-wide would leak a route notice everywhere.
- `activePeriods` is missing or isn't an array, or a period isn't an object,
  or a non-null `start`/`end` isn't an RFC 3339 date-time with `Z` or an
  offset: `YYYY-MM-DDThh:mm:ss`, fractional seconds optional, a real
  calendar date (no Feb 30), hour 00–23 (no `24:00`), minute and second
  00–59 (no leap second `60`), offset hour 00–23 and minute 00–59. Never
  roll an impossible date over to the next month, and never read an instant
  without an offset as local time.

The first **valid** item of a repeated `(source, id)` wins. An invalid
copy is dropped as if it weren't there, so a valid copy after it still
shows. An operator alert and an advisory with the same `id` are two items.

A period with `start ≥ end` is kept but never active (rule 6). Its
boundaries still count for `nextChange` while it's a candidate.

An item is **kept** with a fallback when:

- `url` isn't an `https://` URL with a host (see [Text](#text)): it's
  treated as null;
- `effect` is missing, null, non-string or unknown: it takes rank 2 and the
  `info` glyph;
- `description` is missing or empty: it's treated as null;
- `updatedAt` is missing or unparseable: the attribution has no time.

**Service.** The stored document is validated on write by the CLI and again
on every read:

- If the whole document is unreadable or invalid (bad JSON, wrong `schema`,
  wrong `region`), `/alerts` answers `503 unavailable`. It never answers an
  empty 200, so clients keep their last good advisories. The log line holds
  the message only.
- An invalid item inside an otherwise valid document is dropped, and its id
  is logged.
- A missing object means there are no advisories: 200.

## Authoring (owner only)

The public API stays read-only. The CLI (below) and the
[admin API](../operations.md#admin-api) both write one JSON object per region
to the API's existing R2 bucket,
at `regions/{region}/advisories.json`, next to `realtime.json`. Version GC
only touches `versions/`.

```json
{
  "schema": 1,
  "region": "sfbay",
  "advisories": [
    {
      "id": "wb-woodstock-out",
      "routes": ["77075"],
      "terminals": [],
      "effect": "NO_SERVICE",
      "header": "Woodstock is out of service today. SF Bay Ferry expects it back Thursday.",
      "description": "The water shuttle has one boat, so there are no shuttle trips until it’s back.",
      "url": "https://sanfranciscobayferry.com",
      "activePeriods": [{ "start": "2026-12-07T06:00:00-08:00", "end": "2026-12-10T00:00:00-08:00" }],
      "createdAt": "2026-12-07T09:12:00-08:00",
      "updatedAt": "2026-12-07T09:12:00-08:00"
    }
  ]
}
```

Validation (the CLI and the admin API on write, the API on read):

| Field | Rule |
|---|---|
| document | `schema: 1`; `region` equals the key's region; at most 20 advisories; ids unique |
| `id` | `^wb-[a-z0-9][a-z0-9-]{0,47}$` (the `wb-` prefix keeps owner ids apart from operator ids) |
| `routes` | ≤ 10 strings. On write, each must be a `routeId` in the current version's day files. |
| `terminals` | ≤ 10 slugs. On write, each must be in the current terminal catalog and not retired. |
| scope | Both empty means region-wide. The CLI asks for an explicit `--region-wide` flag. |
| `effect` | One of `NO_SERVICE`, `REDUCED_SERVICE`, `SIGNIFICANT_DELAYS`, `DETOUR`, `ADDITIONAL_SERVICE`, `MODIFIED_SERVICE`, `OTHER_EFFECT`, `STOP_MOVED`, `ACCESSIBILITY_ISSUE`. Default `OTHER_EFFECT`. |
| `header` | 1–140 characters, one line, no control characters, and no leading or trailing whitespace (the header is served and shown verbatim, so padding would be unbounded). The CLI trims `--header`. |
| `description` | null, or 1–600 characters; no control characters except newline |
| `url` | null, or ≤ 512 characters starting with `https://` (lowercase) followed directly by a host; no credentials, whitespace, `\` or control characters. The rule is checked on the text as stored, not on what a forgiving parser makes of it, so `https:/host`, `https:host`, `https:///host` and `https:\\host` are refused. |
| text | `header`, `description`, `url` and each `routes` entry must be well-formed Unicode: no unpaired surrogate (a hand-edited `\ud800` escape). One such escape would make the whole `/alerts` body undecodable on Apple, so the item is dropped. |
| `activePeriods` | 1–8 periods. `start` is required; `end` is null (open-ended) or after `start`. |
| `createdAt`, `updatedAt` | Instants. `updatedAt` changes on every edit. |

The API serves each advisory as an `Alert`, with `source: "whenboat"`,
`updatedAt`, `routes` and `terminals`, and instants re-rendered in the
region's offset (a stored `…Z` instant is served as `…-08:00`). `createdAt`
isn't served. On read, the API checks shapes and the patterns above, but not
whether routes or terminals still exist: an unknown route id matches
nothing.

### CLI

`npm run advisory -- <command>` in `service/` (or `make advisory ARGS="…"`).
It writes with `wrangler r2 object get/put` under the owner's own
Cloudflare login.

```
advisory add    --region sfbay (--route 77075 | --terminal <slug> … | --region-wide)
                --effect NO_SERVICE --header "…" [--description "…"] [--url https://…]
                [--start now|<instant>|+2h] [--end <instant>|+2d|none] [--id wb-…]
advisory edit   <id> [--header …] [--description …] [--url …] [--effect …] [--end …]
advisory end    <id> [--at now|<instant>]   # sets the end; the API drops it once ended
advisory remove <id>
advisory list   [--all]                     # --all includes ended ones still stored
common: --env local|staging|production (default local), --yes (required for production)
```

- `--env local` writes to the miniflare state `npm run dev` reads. Staging
  and production write to the remote bucket, and production refuses to run
  without `--yes`. Agents never run staging or production.
- Every write prints the before and after document and validates it before
  `put`. Writes are read-modify-write and the last write wins, so don't run it
  while the admin API is posting. (Whether `wrangler r2 object put` supports conditional
  writes is not checked.)
- Route ids can change between feed versions. The CLI warns when a stored
  route id no longer appears in the current version.

## Privacy

- One new region-level request (`GET /v1/regions/{r}/alerts`). It carries no
  route, terminal, commute or identifier.
- Two new device stores: the cached list (re-downloadable, excluded from
  backups) and the dismissal keys (public advisory ids plus a hash).
  WhenBoat never sends either anywhere; on Apple the dismissal keys are in
  the device's own backups with the settings (UserDefaults can't be
  excluded key by key).
- The request and both stores are listed in
  [privacy/inventory.md](../privacy/inventory.md); keep it in step with the
  client code.

## Pinned by fixtures

`service/fixtures/advisories/cases.json`:

- `hashVectors` and `dismissKeys`: the FNV-1a hash and the key format.
- `routeIds`: deriving a pair's route ids from cached day files, including
  the water shuttle's Monday.
- `cases`: selection, ordering, count, attribution, glyph, dismissal key and
  `nextChange` for route, terminal and region-wide scope (hits and misses),
  start and end edges, open-ended and expired items, backwards periods,
  every severity tier against a newer item of a lower tier, active start
  (later periods and items without periods), dismissal and edits, operator
  plus owner items (including a shared id), cache age and malformed items
  (scope, periods, instants, URLs, repeated ids, untrimmed headers, empty
  descriptions).
- `serve`: the service's read path. A stored document plus realtime alerts
  at `now` become the `/alerts` list (projection, `source`, offsets, ended
  advisories dropped, invalid items dropped, whole-document failure → 503).
  A case can give the stored object as raw text (`storedText`) instead of
  JSON (`stored`). That's how the lone-surrogate case is written, so the
  fixture file itself stays decodable by every JSON parser.

Apple, Android and web pass `hashVectors`, `dismissKeys`, `routeIds` and
`cases`. The service passes `serve`.

<!-- files -->

## Code that follows this page

- **Apple:** [Advisories.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Advisories.swift), [Advisory.swift](../../apple/WhenBoatKit/Sources/WhenBoatUI/Advisory.swift), [AdvisoryModel.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/AdvisoryModel.swift), [AdvisoryStore.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/AdvisoryStore.swift), [NoticesView.swift](../../apple/WhenBoat/Views/NoticesView.swift)
- **Android:** [Advisories.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/Advisories.kt), [Advisory.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/Advisory.kt), [AdvisoryBanner.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AdvisoryBanner.kt), [AdvisoryController.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AdvisoryController.kt), [AdvisoryModel.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/AdvisoryModel.kt)
- **Web:** [NoticesSheet.astro](../../web/src/components/NoticesSheet.astro), [advisories.ts](../../web/src/lib/client/advisories.ts), [advisory.ts](../../web/src/lib/engine/advisory.ts), [notices-ui.ts](../../web/src/lib/client/notices-ui.ts)
- **Service:** [advisories.ts](../../service/src/lib/advisories.ts), [advisory-edit.ts](../../service/tools/lib/advisory-edit.ts), [advisory.ts](../../service/tools/advisory.ts)

<!-- /files -->
