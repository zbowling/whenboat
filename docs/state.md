# Current state of WhenBoat

> **As of 2027-01-01: `main` is 1.4.0, build 38, since `2935a930`. On the
> App Store: WhenBoat and Woodstock 1.3.0 for iPhone and iPad, and WhenBoat
> 1.2.1 for the Mac. The Mac's direct download: 1.4.0. On Google Play: both
> apps 1.3.0.**
> Source: App Store Connect and Play Console, 2027-01-01. This page says what is built, shipped and deployed, and what isn't. It is a snapshot: when you ship,
> deploy or merge something a rider can see, update the row and the date.
> Facts checked outside the repo name their source and date; the ones
> nobody could check are marked UNVERIFIED.
> Where each surface lives: [surfaces.md](surfaces.md). How to change
> one: [guides/add-a-feature.md](guides/add-a-feature.md).

## At a glance

| Product | Platforms | How riders get it | Status |
|---|---|---|---|
| **WhenBoat** | iPhone, iPad, Mac (window + menu bar), Apple Watch | The App Store since 2026-12-08 (<https://apps.apple.com/app/whenboat/id6843750387>; on that day the listing showed the iPad app on Mac, "Not verified for macOS"), and the TestFlight public beta ([release/testflight.md](release/testflight.md)) | 1.3.0 (26) on the App Store for iPhone and iPad since 2026-12-28; the native Mac app is at 1.2.1 since 2026-12-30. TestFlight: 1.4.0 (38) for Team on iPhone, iPad and Mac; in the Public beta, 1.4.0 (38) on iPhone and iPad and 1.4.0 (30) on the Mac, with the Mac's 1.4.0 (32) waiting for Beta App Review. Source: the App Store Connect API, 2027-01-01 |
| **WhenBoat for Mac, direct download** | Mac | A notarized DMG from `downloads.whenboat.com`, updated by Sparkle ([release/mac-direct.md](release/mac-direct.md)) | 1.4.0 (38), published 2027-01-01: <https://downloads.whenboat.com/mac/WhenBoat.dmg> and the GitHub Release `v1.4.0-38`. Before it, 1.2.0 (11) and 1.2.0 (9) on 2026-12-21 (UTC), `v1.2.0-11` and `v1.2.0-9`. No update has been installed through Sparkle yet |
| **Woodstock by WhenBoat** | iPhone, iPad | The App Store since 2026-12-08 (<https://apps.apple.com/app/woodstock-by-whenboat/id6843750368>), and the TestFlight public beta | 1.3.0 (26) on the App Store since 2026-12-28. TestFlight: 1.4.0 (38) for Team and in the Public beta. Source: the App Store Connect API, 2027-01-01 |
| **WhenBoat** and **Woodstock** for Android | Android 10+ phones | Google Play, and its closed testing | Both apps: 1.4.0 (`versionCode` 38) on the closed testing track since 2027-01-01, 1.3.0 (`versionCode` 26) on the production track since 2026-12-28. Source: Play Console, 2027-01-01. Bundles with `versionCode` 3 were built on 2026-12-07 from a release branch whose bump never reached `main` |
| **WhenBoat** for Meta Horizon OS | Quest headsets, Meta VR Glasses (2D panel) | Not distributed: debug APK from CI or `:app:assembleQuestDebug` | Runs on Meta Spatial Simulator 210 (checked 2026-12-12); not run on a headset or glasses yet ([design/horizon-os.md](design/horizon-os.md)) |
| Store releases (App Store, Play) | — | — | WhenBoat and Woodstock went live on the App Store on 2026-12-08 (both listings load; the build each one carries isn't recorded here). How: [release/ship-a-build.md](release/ship-a-build.md). Google Play: both listings load (checked 2026-12-12). Store links: whenboat.com's `web/site/lib/stores.ts` (words in `web/site/i18n/strings/<lang>.ts`, `stores`) shows Apple's and Google's badges for both apps ([marketing/site.md](marketing/site.md#store-links)); the board's `web/src/data/store-links.json` has both links |
| **Departure board** | any browser | <https://whenboat.app> | Live; deploys from `main` after the web workflow passes |
| **Marketing site** | any browser | <https://whenboat.com> | Live, with the private beta sign-up, in English, Spanish, Chinese (Traditional, Simplified), Tagalog and Vietnamese ([localization.md](localization.md)). Store badges for both apps on both stores ([marketing/site.md](marketing/site.md#store-links)). Deploys from `main` with the board |
| **API and ingest** | Cloudflare Workers + R2 | `https://api.whenboat.com` | Live since 2026-12-06; Live boats and its basemap since 2026-12-20, the rate limit since 2026-12-21, likely boats since 2026-12-23, past passenger counts, delays and cancellations since 2026-12-31. Deployed by hand; the API Worker last from `1bf698df` on 2026-12-31 and the ingest Worker from `9c221242` on 2026-12-31. Source: `wrangler deploy` and requests to the live API, 2026-12-31 |
| **For AI assistants** | the `whenboat` command (npm), an agent skill, an MCP server | `npx whenboat`, `https://mcp.whenboat.app/mcp`, <https://whenboat.com/assistants> | Live since 2026-12-21; `npm-release.yml` sends each new version to npm, which serves it once it is approved ([release/npm.md](release/npm.md)): `npm view whenboat version` says which. The server has seven tools, is deployed by hand, and gives its version in its answer to `initialize`. Source: the npm registry and calls to the live server, 2027-01-01 |

The [Quest debug study](design/studies/bay/README.md) adds a Spatial SDK
activity for Live boats. Device coverage is in [testing.md](testing.md).

## Coverage

- **San Francisco Bay Ferry**, every published route, including the
  Oakland–Alameda Water Shuttle (in WhenBoat and in Woodstock).
- **Golden Gate Ferry**: the Ferry Building to and from Larkspur,
  Sausalito, Tiburon and Angel Island, from the District's own feed
  (never 511). On in development, staging and production since
  2026-12-07, and live on the API the same day. Its standing schedule is
  carried forward to 2027-01-11; a newer feed or a checked
  `standingSchedule.through` is needed before then
  ([operations.md](operations.md), "Operators and standing schedules").
- **Angel Island Tiburon Ferry** (Tiburon, 21 Main Street ↔ Angel Island)
  and **Treasure Island Ferry** (the Ferry Building's Gate B ↔ Treasure
  Island): built 2026-12-08. Neither publishes GTFS, so their timetables
  are transcribed by hand from the schedules on their pages (never 511),
  checked 2026-12-31: the Angel Island ferry through 2027-03-31 (before
  its April schedule), Treasure Island through 2027-01-17
  ([data-pipeline.md](data-pipeline.md), "Transcribed timetables"). On in
  the config and in the bundled timetable, and on the production API since
  2026-12-31. Store listings are unchanged (a draft is in the store
  worksheet). The travel table holds their terminals (`treasure-island`,
  `tiburon-21-main`, and Treasure Island Ferry's Gate B as
  `sf-ferry-building@treasureislandferry`).
- **Realtime (511 GTFS-RT): service alerts, delays and cancellations in production.** San
  Francisco Bay Ferry's alerts reach every client's banner and Route alerts,
  each credited to 511.org. Switched on 2026-12-26; UNVERIFIED: a push of one
  on a phone. An alert doesn't change the timetable's rows.
  Delays and cancellations are on since 2026-12-31, for every app version:
  production's API leaves `REALTIME_TRIPS` out. The web
  board shows the 511.org line beside them, and so do app builds after 35.
  A real late boat showed its estimate on the web board the same day; no real
  cancellation has been seen yet. The poller is checked
  against 511's spec and live feeds (2026-12-08): per-feed schedule, a
  refused key or feed stops instead of retrying, alerts placed only on
  published routes ([data-pipeline.md](data-pipeline.md#511-requests)).
- **Route alerts: on in the apps from build 19.** `Route alerts` in Settings
  is off until the rider turns it on ([domain/route-alerts.md](domain/route-alerts.md)).
  `whenboat-push` has run in production since 2026-12-25 with sending on, last
  deployed from `1c04bdba` that day. It
  carries the operator's short-term alerts and WhenBoat advisories. Pushes have reached an
  Android emulator and an iPhone simulator from staging. Source:
  `wrangler deploy`, the Worker's log and requests to push.whenboat.com,
  2026-12-25. UNVERIFIED: a push on a real phone, and one sent by production.
- **`Help improve WhenBoat?`: in the apps from build 19.** Nothing is shared
  until the rider chooses ([flows/sharing.md](flows/sharing.md)). The API has
  accepted the monthly totals since 2026-12-25, and since that day it also
  keeps feature counts by day in production. Both Workers were deployed from
  `1c04bdba`. The daily counts were empty right after. On staging, 72 test
  counts matched in both stores. Source: `wrangler deploy`, requests to the
  live API and read-only queries of both stores, 2026-12-25. UNVERIFIED: a
  count sent by a real app in production, `GET /admin/v1/usage` with a token
  ([operations.md](operations.md#admin-api)), and a crash report from a store
  or TestFlight build.
- **Likely boats in the timetable.** `GET /v1/regions/sfbay/boats` names the
  boat likely to run each sailing, with the people and bikes it carries, and
  the web board and the apps show it as a column and on the answer
  ([flows/likely-boat.md](flows/likely-boat.md)). San Francisco Bay Ferry
  and the water shuttle only. Live since 2026-12-23: both Workers
  deployed from `8167c54c`. Source: `wrangler deploy` and requests to the
  live API, 2026-12-23.
  On 2026-12-22, in nine samples of the live positions from 7:30 AM to
  7:30 PM, a run still had the same boat at the next sample 63 of 66 times, and 21
  of 23 runs had one boat in every sample. Other days are UNVERIFIED.
- **How full each boat usually is** on the web board and in WhenBoat for iPhone,
  iPad, Mac and Android, from San Francisco Bay Ferry's past passenger counts
  ([flows/how-full.md](flows/how-full.md)). Every
  deployment serves it once its bucket holds the counts, which `npm run busy`
  writes, until 90 days after the last one. Not seen on a real phone.
- **Terminal parking: prices, spaces and how to pay** at the three Alameda
  lots, and the Oakland garage that validates a ticket (apps from 1.4.0, once
  an API with `garages` is deployed), on the web board and the iPhone, iPad, Mac and Android apps
  ([domain/parking.md](domain/parking.md)). On in every deployment's config
  since 2026-12-25; an API Worker deployed from an older commit answers
  `/parking` with a 404, and the line stays hidden. The apps have the line
  from 1.3.0. No source of live counts or usual levels is connected, so
  nothing says how full a lot is: the fill bar, the hour chart and the
  timetable's lot line have only shown synthetic levels. The line on a Mac's
  screen, a real iPhone or a real Android device is UNVERIFIED.
- **Gates.** The answer, the rows and the countdown name the gate a boat
  leaves from at the San Francisco Ferry Building
  ([domain/leave-time.md](domain/leave-time.md#the-gate)). Live on the web
  board since 2026-12-24: both Workers deployed from `eefabc51`, then an
  import by importer 6 (`sfbay-6df7249b`). The timetables bundled with the
  site and the apps have them too (`sfbay-743e155b`). Source: requests to the live API and
  whenboat.app in a browser, 2026-12-24. The arrival gate in Live boats:
  seen there on a boat due in from Vallejo, 2026-12-24.
- **The question after an On my way trip: iPhone, iPad and Android.** `Did you
  make the 7:30 ferry?` 5 minutes after the boat leaves, with a reminder to
  pay for parking on a day it costs
  ([flows/trip-check.md](flows/trip-check.md)). The notification on a device
  is UNVERIFIED.
- **Known: the terminal list lags an import.** `/terminals` is cached for an
  hour, so for up to an hour after an import the web board, on a first
  visit, answers from its bundled timetable.
- **Live boats tab: web board, Android, iPhone, iPad, Mac.** `GET
  /v1/regions/sfbay/vessels` serves San Francisco Bay Ferry's vehicle
  positions from Swiftly (agency key `sfbay-ferry`, 180 requests per 15
  min per key) joined to the day file. `/vessels` asks one Durable Object in
  the ingest Worker, which fetches at most every 10 s while riders are on the
  tab (at most 90 requests per 15 min per environment), stops a minute after
  the last request and stores the feed in R2; the API reads it and holds no
  secret. Needs the
  `SWIFTLY_API_KEY` secret on the ingest Worker; without it the tab says
  positions aren't available. Golden Gate Ferry's seven boats are added from
  Open Waters AIS, every 60 s on the same terms, once the ingest Worker has an
  `OPENWATERS_TOKEN`. Staging and production both have it. Source:
  the boats in each API's `/vessels`, 2026-12-24.
  The map fills the tab and the list floats over it: a sidebar on the
  Mac and from 720 points of width elsewhere (600 on an Android phone held
  sideways), else a sheet along the bottom (phones, and an unfolded phone held
  upright); picking a boat centres it. A boat's row says how many people and
  bikes it carries. The picked boat shows large over its people, bikes and speed,
  its class and first year, and the meaning of its name; these need an API Worker that sends `facts`, which
  production does. Source: `facts` in its `/vessels`, 2026-12-24. Apple draws them on Apple Maps (MapKit, muted, no points of interest).
  The web board, WhenBoat on iPhone, iPad, Mac and Android, and Woodstock on iPhone,
  iPad and Android open a miniature 3D Bay with live reports. The apps draw it with
  Filament, the web board with three.js. Coordinate links, Intel Macs, and devices and
  browsers that cannot show the model, open the 2D map.
  The web board in 2D and Android use MapLibre on WhenBoat's own
  basemap (`/v1/basemap/`: a Protomaps OpenStreetMap extract of the Bay,
  z0–13, 15 MB, with light and dark styles), no map provider or key and no
  Google Play services; the plain chart stands in until it loads. Staging
  and production both have the basemap (`npm run basemap -- build`, then
  `upload --env <env>`, with `--yes` for production). Woodstock (iPhone, iPad, Android) has the tab
  too, narrowed to its two docks and the shuttle
  ([design/woodstock.md](design/woodstock.md#live-boats)). The privacy page covers
  the 2D map; the store privacy worksheet doesn't yet.
- **Bundled timetable** (every app and the web board): build 4 bundles
  `sfbay-0e64bb2d`, 2026-12-06 to 2027-03-01, both operators. `main`
  bundles `sfbay-743e155b`, 2026-12-30 to 2027-03-31, all four operators,
  with the Ferry Building's gates.
- **The router** ([domain/travel-router.md](domain/travel-router.md)):
  the service side (`/travel`, the router Worker, the image) runs on
  staging and in production. The apps and the web board ask it about pins,
  and about where the rider is once they turn on `More exact times`
  ([testing.md](testing.md#service) lists what has not been run).
- **Address search** ([domain/address-search.md](domain/address-search.md)):
  `/search` answers in production from an index of the map of 2026-12-31. The
  address field on the web board, iPhone, iPad, Mac and Android asks it.
  Staging holds the index, and its API doesn't have `/search`.
- **Travel-time table** (from where you are): shipped as a beta with the
  owner's ground truth and some landmarks still open (`fieldChecksOpen`);
  rebuilt 2026-12-07 with Golden Gate Ferry's terminals (the Ferry
  Building's second operator's gates are the key
  `sf-ferry-building@goldengateferry`, read as more gates of the Ferry
  Building, never a terminal) and the boarding line at Alameda Seaplane.
  Build 4 bundles `tt-261205-c541f28d` with a bike layer (bike cells
  across the water are 254), `TRAVEL_VERSION` 6, in every app and the
  board. On 2026-12-08 `main` moved to
  `tt-261205-d59d4878`, the same 16 entries byte for byte plus Treasure
  Island, Tiburon (21 Main Street) and Treasure Island Ferry's Gate B,
  190,680 B deflated.
- **Drive times** (build 6): the table's drive `hi` is closer to a real
  trip (`TRAVEL_VERSION` 7: ×1.2 traffic factor on short trips rising to
  ×1.6, no slack minute), Seaplane's parking is the owner's 3 min (others
  provisional by lot type), and the Seaplane boarding line is a footnote
  note that adds no minutes. From central Alameda the drive reads 15 min,
  where it read 28. Learned usual times reset once per new table.
  `main` bundles `tt-261205-5d326134` (`TRAVEL_VERSION` 7) in every app
  and the board. It shipped with one excepted bike graph-consistency
  sample at Alameda Seaplane, a point the `bike` profile can't route
  from, recorded in `service/travel/graph-exceptions.json`; its walk and
  bike layers are byte-identical to `tt-261205-d59d4878`'s.

## What's built, by platform

`yes` = built on `main`; `off` = built but switched off; `—` = not built
or intentionally absent. Details per surface: [surfaces.md](surfaces.md).

| Feature | Apple WhenBoat | Apple Woodstock | Android WhenBoat | Android Woodstock | Web board |
|---|---|---|---|---|---|
| The answer, rows, footnote, departed row | yes | yes | yes | yes | yes |
| Full timetable | yes | yes | yes | yes | yes |
| Trip picked for you (commute model, trip memory) | yes | yes (direction by dock) | yes | yes | yes |
| From where you are (When In Use location): walk, drive and bike | iPhone, iPad | yes | yes | yes | yes |
| Journey line (`You · 0.9 mi away · 33 min walk` above FROM) | iPhone, iPad (Mac window: the dots only) | yes | yes | yes | yes |
| Arrival times on rows | yes | — | yes | — | yes |
| Shuttle-to-ferry connections (timetable only) | yes | yes | yes | yes | yes |
| Advisory banner | yes | yes | yes | yes | yes |
| `Getting there` row on the main screen ([mode-picker.md](design/mode-picker.md); replaces `Not walking?`) | iPhone, iPad | yes | yes | yes | yes |
| Location off: `Departs in 22 min` until a time is set, greyed ways (once one is, or always in Woodstock) and `On my way`, and the sheet that says how to turn it on ([mode-picker.md](design/mode-picker.md#with-location-off)) | iPhone, iPad (widgets and the watch: the answer only) | yes | yes | yes | yes |
| Where you leave from, and a time to arrive by ([arrive-by.md](design/arrive-by.md)) | iPhone, iPad, Mac window | no | yes | no | yes |
| Directions to the terminal ([directions.md](design/directions.md); since 1.1) | iPhone, iPad, Mac window (Apple Maps only) | yes | yes | yes | yes |
| Boat progress: the track continuum ([design/track-continuum.md](design/track-continuum.md): every boat in its time place, a mode switch moves only the buoy, tap captions, one element per glyph); `Likely boarding` with the warning glyph; playful touches (the web: the wobble only) | yes | yes | yes | yes | yes |
| Full timetable that follows the next boat until you scroll | iPhone, iPad, Mac window | iPhone, iPad | — (opens on today) | — | yes |
| Leave alert with the horn | yes | yes | yes | yes | while the page is open |
| Lock Screen countdown (Live Activity / Live Update) | yes | off (decision 13a) | yes | off | — |
| On my way (answer panel, reminder sheet or leave alert); the main screen keeps the trip's From and To until it ends | iPhone, iPad | — | yes | — | — |
| Widgets | Home, Lock Screen, iPad, Mac | Home, Lock Screen, iPad | Home (small, medium) | Home | — |
| Watch app and complications; the watch's own choice (swap, trip picker); the watch countdown (tap a complication) | yes | — | — | — | — |
| Mac menu bar | yes | — | — | — | — |
| Siri and App Shortcuts (phase 1: every answer in the engine's words, Spotlight terminals) | yes | two shortcuts (next shuttle, remind) | — | — | — |
| Control Center control | yes | — | — | — | — |
| Quick Settings tile, app shortcuts | — | — | yes | — | — |
| The terminal picker: a map and a list by area ([terminal-picker.md](flows/terminal-picker.md)) | yes (no rider's dot on the Mac) | — (no picker) | yes | — (no picker) | yes |
| `Near you` in the terminal picker (since 1.1: up to 4 terminals within 30 minutes, the quickest way there first, none when that is one terminal or every terminal listed, from the engine's `nearYou`) | yes | — (no picker) | yes | — (no picker) | yes |
| Live boats: a map in 3D and 2D and a list ([live-boats.md](flows/live-boats.md)) | yes (Intel Macs: 2D) | yes, its two docks | yes (Quest: 2D) | yes, its two docks | yes |
| Cars in the ferry lots on the 3D map ([parked-cars.md](flows/parked-cars.md)) | yes | yes, by an ordinary day | yes (Quest: no) | yes, by an ordinary day | yes |
| Share a boat from Live boats ([share-a-boat.md](flows/share-a-boat.md)) | yes | yes | yes | yes | yes |
| Suspended boats marked ([suspensions.md](domain/suspensions.md)) | yes | yes | yes | yes | yes |
| The gate a boat leaves from ([leave-time.md](domain/leave-time.md#the-gate)) | yes | — (its docks have none) | yes | — (its docks have none) | yes |
| Likely boat ([likely-boat.md](flows/likely-boat.md)) | yes | — | yes | — | yes |
| How full the boat usually is ([how-full.md](flows/how-full.md)) | yes | — | yes | — | yes |
| Parking at the terminal ([parking.md](flows/parking.md)) | yes | — | yes | — | yes |
| `More exact times` ([travel-time.md](domain/travel-time.md#more-exact-times)) | iPhone, iPad | yes | yes | yes | yes |
| `Too far to walk from here` ([travel-time.md](domain/travel-time.md#too-far-from-here)) | iPhone, iPad (widgets and the watch from the app's flag) | yes | yes | yes | yes |
| Route alerts ([route-alerts.md](domain/route-alerts.md)) | yes (not the Mac direct download) | yes | yes (not Quest) | yes | — |
| `Help improve WhenBoat` ([sharing.md](flows/sharing.md)) | yes | yes | yes | yes | — |
| The question after an On my way trip ([trip-check.md](flows/trip-check.md)) | iPhone, iPad | — | yes | — | — |
| Share a route (`from`/`to` link) | opens `whenboat://` links; no share button | — | opens `whenboat://` links; no share button | — | yes |
| Telemetry | off | off | off | off | off |
| Languages: English, Spanish, Chinese (Traditional and Simplified), Tagalog, Vietnamese ([localization.md](localization.md)) | yes (the system's per-app language) | yes | yes (Settings → Display → Language) | yes | yes (Settings → Language) |

Not built anywhere: the App Clip (deferred to [ideas.md](ideas.md)),
AppFunctions on Android, bike capacity or full
racks. `Bus or another way` is the rider's own minutes.

**Localization (as of 2026-12-21).** In the apps since 1.1 and on both
sites. Six languages: English (the spec), Spanish, Chinese
in Traditional and Simplified script, Tagalog (also Filipino) and
Vietnamese. Every surface that words an answer reads the engine catalog
(`service/fixtures/strings/`, generated into the TypeScript, Swift and
Kotlin engines), and each surface's chrome has its own strings: the board
and whenboat.com (home, beta pages, 404, hero clock), the Apple apps
(iPhone, iPad, Mac and menu bar, watch, widgets, Live Activity, Siri,
Woodstock) and both Android flavors (app, widget, tile, shortcuts,
notifications). Not translated: the legal and support pages, the beta
emails, and the screenshots. **Every translation is machine-made and
needs a native speaker's review** before it is called done; CI built and
tested the Apple and Android apps, and no device run in another language
is recorded (UNVERIFIED). Status per surface:
[localization.md](localization.md#status).

**Track continuum (since 1.1).** The stable rail
replaces the motion draft's track on every answer panel: Apple (iPhone,
iPad, the Mac window and menu-bar popover, Woodstock), Android (both
flavors) and the web board, from the engines' `continuum()` and
`service/fixtures/track/continuum.json`. A mode switch moves no boat at any instant: positions
and crowding are by time alone (only your boat, old or new, may change how
it is drawn on its own bow), pinned by the fixtures' sweeps across the day
in all three engines and on every panel. Questions B to J are built with
the spec's defaults. UNVERIFIED on devices: TalkBack and VoiceOver
themselves, the haptic, the splash by ear, right-to-left, and Safari and
Firefox. The old track layout (`trackLayout()` and its fixture groups) is
removed; `track()` still gives the resting `Likely boarding` label and the
panel's spoken label.

## Deployed where

| What | Where | Notes |
|---|---|---|
| Board | whenboat.app (Worker `whenboat-web`, static assets) | Deployed by `.github/workflows/web-deploy.yml` after the web workflow passes on a push to main ([release/checklist.md](release/checklist.md#automatic-deploys)) |
| Marketing site | whenboat.com, www.whenboat.com (Worker `whenboat-site`) | Static pages; a Worker for `/api/*` only: the beta sign-up (D1 and Cloudflare Email Service). Two long-form domains redirect here ([release/checklist.md](release/checklist.md)). Deployed with the board by `web-deploy.yml`; D1 migrations stay manual |
| API | api.whenboat.com (Worker `whenboat-api`) | Reads R2; for `/vessels` it first asks the ingest Worker's poller to refresh the stored positions. Workers Logs off. Deployed by hand, never on a merge |
| Ingest | Worker `whenboat-ingest` (realtime cron) + `.github/workflows/ingest.yml` (daily static import, 10:17 UTC) | Realtime needs the 511 token |
| Dashboard | admin.whenboat.com (Worker `whenboat-admin`) | Live since 2026-12-26. The operator's page over the admin API ([platforms/admin.md](platforms/admin.md)). Deployed by hand |
| Push | push.whenboat.com (Worker `whenboat-push`, D1 and a queue) | Checks for new alerts every minute and sends to Apple and Google; also the admin API ([operations.md](operations.md#route-alert-pushes)). Deployed by hand |
| MCP server | mcp.whenboat.app (Worker `whenboat-mcp`) | Deployed by hand (`npm run deploy:mcp:production` in `web/`); no storage, Workers Logs off |
| Bundled snapshot refresh | `.github/workflows/bundle-timetable.yml` (Mondays) | Uploads an artifact; a person commits it |

## Build and beta history

| Build | Date | What it added |
|---|---|---|
| 1 | 2026-12-06 | The foundation: calm v3 design, bundled timetable, the answer and timetable, reminders with the horn, Apple widgets, Live Activity, App Intents, the Mac menu bar; the Android app, widget, tile, shortcuts and live update; the web board; advisories; Woodstock on iOS and Android |
| 2 | 2026-12-06 (Apple and Android `versionCode` 2) | From where you are (location estimate) on iPhone, iPad, Android and the web; shuttle-to-ferry connections; arrival times; the boat-progress track; no telemetry in v1; fixes |
| 3 | 2026-12-07 (Apple only on `main`) | Golden Gate Ferry; driver defaults (Alameda Seaplane parking and boarding line); the commute model (trip picked for you, trip memory, migration from saved commutes); playful touches; the Live Activity and Android countdown rebuilt on the shared live content, with On my way; Woodstock's countdown built but off; the Mac right-click menu and settings as sheets |
| after 3, on `main` | 2026-12-07 | A parity pass (remind me for the next day's boat, the zone note on Android glance surfaces); whenboat.com's private beta sign-up |
| 4 | 2026-12-08 (Apple build 4, Android `versionCode` 4) | Bike timing to the terminal on every platform (the travel table's bike layer, the pace, On my way, Woodstock); the track's `Likely boarding` caption with the engine's warning glyph; the watch's margins and its own choice (swap, trip picker, complications follow it); Siri phase 1 (every spoken answer from the engine, one terminal, cancel, Spotlight terminals, Woodstock's two shortcuts); the side timetable scrolling in place on the web, iPad and Mac; the journey line above FROM; Android's `Near you` and first-run terminals by name; `Your usual` only with a date before today; a `slug@source` travel-table key as more gates of its terminal; a location fix must be newer than the ask (Android and Apple) with a precise retry for a walk; the final App Store copy; accessibility audits of every screen in both apps (XCUITest on Apple, ATF on Android, light and dark, default and largest text) with the fixes they found, and 3:1 field outlines on the web board; `Arrive early` defaults to 5 whenever nothing is stored (a new install, Reset, or settings without the key; Woodstock 2), and a 0 stored before that (build 3's default, and the web board's) becomes the default once (Apple schema 4, Android v8, web schema 7); other stored values, and a 0 chosen since, are kept |
| 1.1 (5) | 2026-12-08 (Apple 1.1.0 build 5, Android 1.1.0 `versionCode` 5; Android not shipped) | The app in Spanish, Chinese (Traditional and Simplified), Tagalog and Vietnamese with a language setting; the Getting there row on the main screen (walk, bike, drive, bus or another way; `Walk or drive` removed, see below) on iPhone, iPad, Android and the web board; an automatic trip never heads toward where the rider plainly is ([rule 5](domain/commute-model.md#never-towards-where-you-are-rule-5)); the Android launch-crash fix for the translated engine; remembered-trip and advisory wording in every language |
| after 4, on `main` | 2026-12-08 | `Getting there` on the main screen: a row of five mode glyphs under the route on iPhone, iPad, Android and the web board, in WhenBoat and Woodstock and every language, replacing `Not walking?` ([design/mode-picker.md](design/mode-picker.md)) |
| after 1.1 (5), on `main` | 2026-12-08 | The automatic `Walk or drive` way of getting there removed everywhere, so `Getting there` is four explicit choices (Walk, Bike, Drive, Bus or another way) in Settings and the main screen's row, on iPhone, iPad, Android and the web board, WhenBoat and Woodstock; fixtures first (`pace/cases.json`, `migration/cases.json`, the engine strings in six languages), and the engines' `askMode` and the 25-minute line went with it. **Remembered per terminal** (a rider may drive to Alameda Seaplane and walk on the San Francisco side): `terminals[id].gettingThere`, with the app-wide choice as the default for a terminal with none; the row and Settings set the trip's FROM's only, Settings names it (`From {terminal}`, a new engine string in six languages), and every reader (answer, journey line, estimate, line, `Your usual`, `refixAt`, On my way, widgets, Live Activity, watch, web board) reads the FROM's way (pace/cases.json `gettingThereFor`). A stored `auto` becomes per-terminal choices once: Drive at every terminal the rider drove to (`drove`, or a drive in the trip memory), the default walk (Apple settings schema 6, Android v10, web `wb:prefs` 9; migration/cases.json `gettingThere` and `notLater`). A smarter version is an idea: [ideas.md](ideas.md#smart-getting-there-removed-in-11-to-come-back-smarter). Also: `Near you` as the engine's `nearYou` (row above); the web board's row tap through one click handler; Spanish wording from its first native review ([localization.md](localization.md)) |
| 1.1 (6) | 2026-12-09 (Apple 1.1.0 build 6, Android 1.1.0 `versionCode` 6; Android not shipped) | Directions to the terminal: one quiet glyph ending the journey line or after FROM's name opens the rider's map app (Apple Maps, Google Maps, Waze; Android's maps app; the web board's link) with the FROM terminal's point in FROM's own way of getting there (the mode row's: walk, bike, drive, transit for Bus or another way), on iPhone, iPad, the Mac window, Android and the web board, in WhenBoat and Woodstock and every language; iPhone and iPad ask `Open directions in` and remember it (Settings → Your timing → `Directions open in`, also on the web) ([design/directions.md](design/directions.md)) |
| 1.2 (8) | 2026-12-20 (Apple 1.2.0 build 8, from `77972f0`; Android not shipped) | Live boats: where the Bay Ferry boats are now, on a map and in a list (WhenBoat on iPhone, iPad and Mac); a small boat beside the leave time on the watch complications and the Lock Screen accessories (WhenBoat and Woodstock) |
| 1.2 (9), (10) | 2026-12-20 to 2026-12-21 | Test builds for the Team group on the way to build 11; build 9 is also the first published Mac DMG |
| 1.2 (11) | 2026-12-21 (Apple 1.2.0 build 11, from `edebe3e`, and the Mac DMG; Android not shipped) | Since build 8: Live boats in 3D on iPhone, iPad, Mac and Android, WhenBoat and Woodstock, with the Bay's hills, streets, buildings and landmarks; the location pin on both maps (not on the Mac); a list that drags to resize; Settings as a tab; `Custom time`; the watch countdown |
| 1.2 (12) | 2026-12-21 (Apple 1.2.0 build 12, from `8ce0f63c`; Android `versionCode` 12, from `ab41f6c8`) | Since build 11: the travel row under the journey line, and the whole line opens directions; `Leave here in` in place of `Leave in`, in every language; a later ferry opens in the answer panel, with `Back to the next ferry`; shorter terminal names on the main screen; `On my way` and `Stop` on the answer panel (iPhone, iPad, Android); Live boats shows the age of its positions and when the next update is due, and lets a boat be unselected. The Apple build also fixes `On my way` on a leave alert closing the iPhone app; that change and Android's alert taps landing on the answer came after the Android build |
| 1.3 (17) | 2026-12-24 (Apple 1.3.0 build 17 and Android `versionCode` 17, from `0e6b7ca1`) | Gates at the San Francisco Ferry Building; the likely boat on the answer and in the timetable, which opens it in Live boats; a picked boat large on the water with how many people and bikes it carries; Golden Gate Ferry's boats in Live boats; a 3D model for each class of boat, and docks drawn from the real ones; after `On my way`, a question about whether the rider made the boat; the departure in place of a leave time when location is off |
| 1.3 (18) | 2026-12-24 (Apple 1.3.0 build 18 and Android `versionCode` 18, from `7145d39b`) | Since build 17, in Live boats: a docked boat lies in the water beside its dock; a lower shore, real hills, and Yerba Buena and Alcatraz in proportion; a truer Golden Gate Bridge, Coit Tower, Sutro Tower, Painted Ladies and Conservatory; the operator's name under each route; the people and bikes Golden Gate Ferry's boats carry |
| 1.3 (19) | 2026-12-25 (Apple 1.3.0 build 19 and Android `versionCode` 19, from `7d84797f`) | Since build 18: `Route alerts` in Settings; the question `Help improve WhenBoat?`; the app store's age range, asked where the store must share it; white container cranes and stacked containers at the Port of Oakland, and USS Hornet on the right side of its pier, in the 3D Bay |
| 1.3 (20) | 2026-12-25 (Apple 1.3.0 build 20 and Android `versionCode` 20, from `faf789c1`) | Since build 19: the apps can download newer 3D map models, travel times, shuttle connections, words, settings and the rule for the question after a trip, and use them from the next start ([architecture-downloads.md](architecture-downloads.md)). Production had no pack to download on 2026-12-25 |
| 1.3 (21) | 2026-12-26 (Apple 1.3.0 build 21 and Android `versionCode` 21, from `919b0ea6`) | Since build 20: the 3D map drawn with Filament, with the light of the hour, water, clouds and shadows; the map follows a picked boat; a boat shared with a caption, and links that open it; suspended service; more streets, buildings, bridges and landings; boats kept clear of the docks. Intel Macs have the flat map only |
| 1.3 (22) | 2026-12-27 (Apple 1.3.0 build 22 and Android `versionCode` 22, from `d8d8906a`) | Since build 21, on the 3D map: towers with their real shapes, colors and roofs, lit floors and street lamps after dark, heights closer to the real ones, and `Light on the 3D map` in Settings. Fixes a crash when the 3D map closes |
| 1.3 (23) | 2026-12-27 (Apple 1.3.0 build 23 and Android `versionCode` 23, from `a83bd17e`) | Since build 22: the distance and travel time appear sooner on a first launch, with `about` until the location is sharp; notice links that say what they do |
| 1.3 (24) | 2026-12-27 (Apple 1.3.0 build 24 and Android `versionCode` 24, from `f81d90dc`) | Since build 23: the terminal is kept when the app closes seconds after its first setup; the water shuttle's two docks rebuilt on the 3D map |
| 1.3 (25) | 2026-12-27 (Apple 1.3.0 build 25 and Android `versionCode` 25, from `12ce7fc1`) | Since build 24: the San Francisco ferry terminal rebuilt on the 3D map |
| 1.3 (26) | 2026-12-28 (Apple 1.3.0 build 26 and Android `versionCode` 26, from `10b115f1`) | Since build 25: tilting the 3D map until it looks straight down no longer closes the app; Alameda's other terminals rebuilt on the 3D map. Released on the App Store (iPhone, iPad) and Google Play on 2026-12-28 |
| 1.3.1 (27) | 2026-12-28 (Apple 1.3.1 build 27, from `66eda358`) | Build 26 with one fix: the 3D map draws again after the GPU loses a frame |
| 1.4 (28) | 2026-12-28 (Apple 1.4.0 build 28, from `753fab1f`) | Where the rider leaves from and an arrive-by time ([design/arrive-by.md](design/arrive-by.md)); the 3D map starts in daylight; the link back names its boat; the fix in 27 |
| 1.4 (29) | 2026-12-28 (Apple 1.4.0 build 29, from `91986ce9`) | Since build 28: a pin's travel times come from the travel time service; the pin stands on the spot tapped |
| 1.4 (30) | 2026-12-29 (Apple 1.4.0 build 30, from `75231e61`) | Since build 29: the trip forms ask how, then where, with minutes only under `Custom time` |
| 1.4 (32) | 2026-12-30 (Apple 1.4.0 build 32 and Android `versionCode` 32, from `a238f2b3`) | Since build 30: `Can't make` with the soonest arrival; `Too far to walk`; the scanned city and a camera with perspective on the 3D map. The first 1.4 build on Android, so there it also brings what builds 28 to 30 added on Apple, and the fix in 27. Not run on a real phone before it went out |
| 1.4 (33) | 2026-12-30 (Apple 1.4.0 build 33 and Android `versionCode` 33, from `804aedac`) | Since build 32: `More exact times` on iPhone, iPad and Android; how full boats usually are, shown once the service has the counts; homes that stand one by one on the 3D map, and finer models that download close in; a shared link opens in the Mac window already there |
| 1.4 (34) | 2026-12-30 (Apple 1.4.0 build 34 and Android `versionCode` 34, from `ff0043ff`) | Since build 33: windows by day, the web's colors and lit streets on the 3D map; the old ramp beside the Bay Bridge is gone |
| 1.4 (35) | 2026-12-31 (Apple 1.4.0 build 35 and Android `versionCode` 35, from `4fcdb250`) | Since build 34: building fronts by type and age on the 3D map. Tried on simulators and an emulator, not on a real phone before it went out |
| 1.4 (37) | 2027-01-01 (Apple 1.4.0 build 37 and Android `versionCode` 37, from `4d803cba`) | Since build 35: a new first launch, `Your ferries` and a bell for a route's alerts; late and cancelled boats credited to 511.org; a terminal picker with a map; address search in `Leaving from` and `Arrive by`; the full timetable behind a button on every screen size; cars in the ferry lots and Alameda buildings drawn from photos on the 3D map. Build 36 was not distributed. Tried on simulators and an emulator, not on a real phone before it went out |
| 1.4 (38) | 2027-01-01 (Apple 1.4.0 build 38 and Android `versionCode` 38, from `2935a930`, and the Mac DMG) | Since build 37, the 3D map only: signals, stop signs and crosswalks at the right corners; buildings that share a wall lined up; Alameda's Carnegie library with its own model; no crane tops left floating at the Port of Oakland. Tried on simulators and an emulator |

Every TestFlight build ships three products: WhenBoat for iOS (with the
watch app), WhenBoat for macOS, and Woodstock for iOS.

## In progress (not integrated)

- Golden screenshots and documentary captures re-recorded after the build
  4 integration (some were taken from one side of a merge; see
  [testing.md](testing.md#screenshots)).

## Agents

The `whenboat` CLI, its agent skill and the MCP server
([platforms/agents.md](platforms/agents.md)) are tested against the
golden scenarios, run against the production API, and checked with the
official MCP TypeScript SDK client over HTTP (local `wrangler dev`) and
stdio. The npm package and the server at `mcp.whenboat.app` are live, with
all seven tools and the interactive card (the server since 2026-12-31). The
npm release workflow ([release/npm.md](release/npm.md)) released its first
version, 0.1.1, on 2026-12-31 (UTC). The [privacy page](https://whenboat.com/privacy#ai-assistants)
covers them. Not done: the directory submissions. UNVERIFIED: the answer card inside a real MCP Apps
host (it was checked in a test page that speaks the same messages), and
the 2026-07-28 stateless revision with a client that speaks it.

## Known gaps

From [testing.md](testing.md) "Needs a runner or a human" and the
platform pages:

- Never run on real hardware: the horn (locked, silent, Focus), Lock
  Screen placement of widgets, VoiceOver and TalkBack by a person, Doze and
  reboot on Android, a renamed trip or late alert, cold start and size,
  Woodstock as a whole.
- On my way and the commute model have not run on an Android device or
  emulator. `TwoOperatorStateTests` (Apple) and the two-operator Android
  screenshots have not run on a simulator or emulator.
- The Mac: only the menu-bar popover has been captured; the window, the
  label with a time and the Mac widgets haven't.
- Production: R2 conditional writes and rollback against real R2, 511
  realtime, the advisory CLI against production, release builds against
  the deployed API.
- Too far from here, no way to place the rider, and the too-far flag on glance surfaces
  ([domain/travel-time.md](domain/travel-time.md#too-far-from-here)): no
  device run is recorded.
- The store rating prompt ([flows/store-review.md](flows/store-review.md))
  hasn't been seen on a device. TestFlight never shows Apple's, and Play
  shows its card only to an app installed from the Play Store.
- The age range ([flows/age.md](flows/age.md)) hasn't been asked of a real
  store account. Tests use made-up answers.
- The playful splash sound hasn't been heard by anyone; don't ship it
  unheard.
- Directions to the terminal: no tap has opened a real Google Maps or
  Waze install or Android's maps app on a device or emulator (Apple UI
  tests fake the installed apps, Android is Robolectric only, the web
  headless Chromium and Playwright's mobile WebKit only).
- Copy for the owner to approve before it ships: whenboat.com, the
  privacy page and the apps page now say location is used "while it's
  open and during a trip you start with On my way" (deployed 2026-12-08;
  the owner's approval isn't recorded). The copies under "Listing copy" in
  [release/store-worksheet.md](release/store-worksheet.md#listing-copy) are
  the 1.0 text, and the Play listing draft (`android/store/listing.md`)
  names one operator only.
- The bike layer's owner questions B1 to B11
  ([domain/travel-time.md](domain/travel-time.md#bike)) are built on their
  recommended answers.
- Siri's spoken words were checked by `swift test` and AppIntentsTesting,
  not heard; the Mac's Spotlight cold launch and the Mac control are
  UNVERIFIED.

Feature ideas (not commitments): [ideas.md](ideas.md).

## Open owner decisions

- [product.md](product.md) §5, "Decisions still open".
- The commute model's and the Live Activity's **(recommended)** choices:
  built on the recommended defaults, awaiting the owner's yes
  ([domain/commute-model.md](domain/commute-model.md),
  [domain/live-activity.md](domain/live-activity.md)).
- Woodstock's Lock Screen countdown (decision 13a).
- Whether to align Android's and iOS's countdown start windows (3 h vs
  8 h) ([design/surfaces.md](design/surfaces.md)).
- The track continuum, which amends the motion spec (boat progress), is
  approved and built, with its questions B to J open
  ([design/track-continuum.md](design/track-continuum.md#owner-questions-b-to-j)).
- Bike timing's B1 to B11 and Siri phase 1's open questions
  ([domain/siri.md](domain/siri.md)).
- Too far from here: whether a drive should say too far where the table
  has no car route at all (Angel Island), which today it can't tell from a
  toll bridge; and whether `Bus or another way` should lose the
  directions button with no estimate, as walk, bike and drive do.

## Updating this page

- Change the date and commit at the top.
- Move an "in progress" item into the tables when it merges to `main`,
  and into the history when a build ships it.
- Never name branches, local paths or private notes here.
