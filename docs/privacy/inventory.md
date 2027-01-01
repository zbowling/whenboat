# Data inventory

This page lists everything WhenBoat stores, sends, asks for, shows outside
the app or embeds, reconciled against the builds (last on 2026-12-06).
It also covers **Woodstock by WhenBoat**, the water-shuttle variant built
from the same code: it does the same, with fewer surfaces and its own
storage; [Woodstock by WhenBoat](#woodstock-by-whenboat) lists where it
differs.
Update it in the same change as any code that adds a network call, a store,
a permission, a surface outside the app or a dependency.
`web/e2e/privacy.spec.ts` checks every call the web board makes against the
`METHOD /path` entries below.

## Network calls (all clients)

| Call | When | Contains personal data? |
|---|---|---|
| `GET /v1/regions/{r}/manifest` | iPhone and iPad: on launch and when the app comes forward, if the last sync is more than 3 h old; system-scheduled background refresh (asked for at least 4 h apart, run at the system's discretion, a few times a day). Apple Watch: the watch app syncs its own 7-day window the same way, with its own background refreshes. Mac: when the app becomes active or the menu-bar popover opens, if the last sync is more than 3 h old; no background refresh. Android: when the app opens, if the last sync is more than 3 h old; WorkManager every 6 h (1 h flex) with a network constraint. Web board: on load, every 5 minutes while visible, and once when the connection comes back, in a hidden tab too. After a failure, only while on screen, all of them ask again after 30 s, then twice as long each time up to 5 minutes, and when the connection comes back ([timetable-data.md](../flows/timetable-data.md#sync-the-timetable)). Widgets, complications, the Quick Settings tile, Live Activities and the live countdown never make a request: they read what the app stored. Demo mode never syncs. | No. Standard request metadata (IP, user agent) is seen by Cloudflare. |
| `GET /v1/regions/{r}/terminals` | When the schedule version changes | No |
| `GET /v1/regions/{r}/versions/{v}/days/{date}` | Missing or new-version day files only (yesterday through about two weeks out on the iPhone, iPad, Mac and Android apps; 7 days on the watch) | No |
| `GET /v1/regions/{r}/realtime` | Only while the answer is on screen, at the manifest's `realtime.pollSeconds` and never faster. Requests are at least 15 s apart. Apple: the iPhone and iPad app while active, the Mac window while visible and the menu-bar popover while open, the watch app while active. Android: while the app is visible. Web board: while visible, and once with the sync when the connection comes back, in a hidden tab too. The apps never ask in the background or in demo mode. | No |
| `GET /v1/regions/{r}/vessels` | Only while Live boats is on screen (including the Quest debug tabletop), every 15 s: the web board while the tab is open and the page visible, Android while the screen is resumed, the iPhone, iPad and Mac app while the tab is shown and the app active. Woodstock makes the same request for the whole region and, on the device, shows only its two docks and the boats on its route. Never in the background and never in demo mode. | No. It carries no route, terminal or identifier. |
| `GET /v1/regions/{r}/boats` | The likely boat of today's sailings ([flows/likely-boat.md](../flows/likely-boat.md)): only while the timetable is on screen, at most once a minute, by the web board, the iPhone, iPad and Mac app and the Android app. Never while Live boats is shown, never from Woodstock, the watch, widgets or the Lock Screen, never in the background and never in demo mode. | No. It carries no route, terminal or identifier: the list covers the whole region and is matched on the device. |
| `GET /v1/regions/{r}/parking` | What parking costs at the listed terminals and how full the lots are ([flows/parking.md](../flows/parking.md)), only where the manifest lists it: by the web board while it is on screen and the iPhone, iPad, Mac and Android apps while the answer or the timetable is, every 6 hours, or every 2 minutes when a source gives live counts. Asked the same way whether or not the rider drives. Never while Live boats is shown and never in the background. Woodstock, the widgets, the watch and the Mac's menu-bar popover never ask for it. | No. It carries no route, terminal or identifier: the document covers the whole region and is matched on the device. |
| `GET /v1/regions/{r}/busy` | How full each boat usually is, from past passenger counts ([flows/how-full.md](../flows/how-full.md)), only where the manifest lists it: by the web board while it is on screen and the iPhone, iPad, Mac and Android apps while the answer or the timetable is, every 6 hours. Never while Live boats is shown and never in the background. Woodstock, the widgets, the watch and the Mac's menu-bar popover never ask for it. | No. It carries no route, terminal or identifier: the document covers the whole region and is matched on the device. |
| `POST /v1/regions/{r}/travel` | The service's router ([domain/travel-router.md](../domain/travel-router.md)) times the way between a terminal and a point. Web board, and iPhone, iPad, Mac and Android from 1.4.0: about a place the rider set with a pin ([when](../domain/arrive-by.md#what-is-asked-about-a-place)). Web board, iPhone, iPad and Android, Woodstock too: about where the rider is, only with [`More exact times`](../domain/travel-time.md#more-exact-times) on (off until they say yes), while the main screen shows and a boat leaves within 90 minutes. Never for a rider the app store says is under 13, in the background or in demo mode. | **A location, not kept:** the terminal, the direction and the point rounded to a 0.0005° grid (about 50 m), with no ID. They go in the request's body, not in a URL, so request analytics don't hold them. The API, the router Worker and its container keep and log neither the question nor the answer, in a cache or anywhere else; the router keeps one count of the day's questions. |
| `POST /v1/regions/{r}/search` | The address field over the pin's map, on the web board and in WhenBoat on iPhone, iPad, Mac and Android. The service's address search ([domain/address-search.md](../domain/address-search.md)) answers it: addresses, streets and places while a rider types one, after each short pause from the third character ([when](../domain/arrive-by.md#what-is-asked-about-a-place)). Never offline, never for a rider the app store says is under 13 and never in demo mode. | The text typed so far, with no ID. It goes in the request's body, not in a URL, so request analytics don't hold it. The API answers from its own index, asks no other service, and keeps, counts and logs neither the text nor the answer. |
| `GET /v1/regions/{r}/alerts` | Advisories and operator alerts ([domain/advisories.md](../domain/advisories.md)), with or without realtime. Web board: on load, when it becomes visible or comes back online (if the last try was ≥ 60 s ago), then every 5 minutes while visible. Android: the same rule while the app is in the foreground (when it comes forward if the last try was ≥ 60 s ago, then every 5 minutes; `manifest.links.alerts` when present, `If-None-Match`). Apple: the same rule while the iPhone or iPad app is on screen or the Mac window is visible (as it appears if the last try was ≥ 60 s ago, then every 5 minutes; `manifest.links.alerts` when present, `If-None-Match`); never from widgets, the Lock Screen or the Mac menu-bar popover, and never in demo mode. The watch app asks by the same rule while it is active, for [suspended boats](../domain/suspensions.md) only. Both apps and the watch also ask in the background refresh that updates the timetable, for the same boats. | No. It carries no route, terminal or identifier: the list covers the whole region and is filtered on the device. |
| `GET https://downloads.whenboat.com/mac/appcast.xml`, then the update's DMG (WhenBoat for Mac from the DMG only) | Sparkle's update check in the Developer ID build ([../release/mac-direct.md](../release/mac-direct.md)): about once a day while the app runs, and when the rider picks `Check for Updates…`; the DMG only when an update is found and the rider installs it (or lets it install). Never in the App Store build (the App Store updates it), never in demo mode. Sparkle's system profile is off (`SUEnableSystemProfiling` unset), so the request carries no hardware or OS details beyond its user agent. | No. Request metadata only (IP, user agent with the app's version), seen by Cloudflare as the host. |
| `POST /v1/telemetry` | **Never in v1**: no app or site sends it (each platform's build flag is off; [telemetry.md](telemetry.md#status-not-in-v1)). A later version may offer it opt-in only: ≤ 1 per terminal pair per day, and only after the rider turns it on. | v1: nothing is sent. If it ships: an anonymous route count, with an IP-derived coarse area added at the edge, IP not stored. See [telemetry.md](telemetry.md). |
| `OPTIONS /v1/telemetry` (web only) | Never in v1. If route counts ship: the browser's CORS preflight before the POST, because the JSON body isn't a CORS "simple" request; browsers may cache the answer | No body. Request metadata only (IP, user agent, `Origin`). |
| `GET /data/sfbay-snapshot.deflate` (websites only, from the site's own origin, not the API) | The timetable built into the sites. Web board (whenboat.app): only when nothing saved in the browser covers today and the API failed or hasn't answered within 2 s; it is read in memory, never stored. The whenboat.com home page's clock: on every visit, from whenboat.com itself (the page's only fetch beyond its own scripts, styles, images and sound; its CSP allows `connect-src 'self'` alone); the browser may answer from its own HTTP cache, which the site allows for a day (`Cache-Control: max-age=86400`). It is read in memory; the site stores nothing in the browser. The apps carry the same timetable inside the app and never download it. | No. A static file, the same for everyone. Request metadata only (IP, user agent), seen by Cloudflare as the host. |
| `GET /data/sfbay-travel.deflate` (web board only, from whenboat.app itself, not the API) | The OpenStreetMap travel-time table for `Use my location` and for the directions link's point (the FROM terminal's access point; [directions.md](../design/directions.md#web-board)). Once per page load when the board first draws a FROM name, whether or not the switch is on (one load shared with the location session, which reads it only while the switch is on: when the board loads with it on, or at the switch's tap). One region-wide file, the same for everyone, never per terminal and never chosen by position; it is read in page memory, never stored by WhenBoat; the browser may answer from its own HTTP cache, which the site allows for a day (`Cache-Control: max-age=86400`). whenboat.com never fetches it (it serves the plain copies under `/data/` for anyone to download). The apps carry the table inside the app and never download it. | No position, ever. Request metadata only (IP, user agent), seen by Cloudflare as the host; every board visit makes it, so it no longer says whether the switch is on. |
| `POST /api/beta` (whenboat.com only, to its own Worker; never the apps or the board) | Only when a visitor sends the private-beta form ([../marketing/beta-signup.md](../marketing/beta-signup.md)): the plain form (urlencoded, then a 303 to `/beta/thanks`) or the page's script (JSON with `fetch`, same origin, `credentials: "omit"`). | **Yes: the email address the visitor typed**, the platforms ticked and the updates choice, stored in D1 (`whenboat-beta`, below). The IP is the rate limiter's key only (never stored or logged). A filled honeypot field is dropped. |
| `GET /api/beta/unsubscribe`, `POST /api/beta/unsubscribe` (whenboat.com only) | From a beta email's unsubscribe link (GET shows a confirm page; its button POSTs) or a mail app's RFC 8058 one-click POST to the same address | The person's random unsubscribe token (in the query or the form); sets `unsubscribed_at`. |
| `PUT` and `DELETE https://push.whenboat.com/v1/subscriptions` (iPhone, iPad and the App Store Mac app; WhenBoat and Woodstock) | Only once the rider turns on [Route alerts](../domain/route-alerts.md), off by default: when the push token, the routes or their ids change, and every 30 days. `DELETE` when it is turned off, on Reset, or with no route left. | **Yes: the device's push token** and the route ids picked, with the app's name, APNs' environment and the region. Stored in D1 (`whenboat-push`, below). |
| Firebase Cloud Messaging and Firebase Installations, Google's servers (Android phones; WhenBoat and Woodstock) | Only once the rider turns on Route alerts: registering, one topic subscription per route, and refreshing them. Turning it off unsubscribes and deletes the registration and the installation. | **Yes, held by Google:** a Firebase installation id, a registration token and the topics (route ids). None of it reaches WhenBoat. |
| `POST /v1/sharing` (iPhone, iPad, Mac and Android; WhenBoat and Woodstock) | Only after the rider shares that kind ([../flows/sharing.md](../flows/sharing.md#send-what-was-shared)): a feature they used, at most once a day each, and in WhenBoat on iPhone, iPad and Android phones a rough distance when `On my way` starts. | No ID, time or coordinates. A feature: its name, the platform and the app version. A distance: the region, the terminal and a range in miles. The service keeps monthly totals, and each feature count for three months, with the time it arrived. Cloudflare sees request metadata (IP, user agent). |
| Firebase Crashlytics, Google's servers (WhenBoat and Woodstock on iPhone, iPad and Android phones, and WhenBoat on the Mac) | Only after the rider shares crash reports ([../flows/sharing.md](../flows/sharing.md#send-crash-reports)): crashes kept from earlier runs, when the app opens, and with them Crashlytics' own settings request. Nothing when there is no crash. | **Held by Google:** the stack trace, the state of the app and the device, its model and system version, and a random ID for the install. No route, place or minutes. App starts aren't recorded. |
| Links to privacy, terms, licenses, support and operator pages | User taps | The browser handles them. |

### Agents: the CLI and the MCP server

[platforms/agents.md](../platforms/agents.md). Neither runs on the apps or
the board.

| Call | When | Contains personal data? |
|---|---|---|
| `GET /v1/regions/{r}/terminals`, `GET /v1/regions/{r}/departures`, `GET /v1/regions/{r}/alerts`, `GET /v1/regions/{r}/parking` (the `whenboat` CLI on the asker's computer, or the MCP server Worker) | One question: the catalog, the pair's board (`from`, `to`, a start date, 8 days) the region's notices, and the region's parking for a question about a terminal. A day trip asks for the pair both ways. The CLI sends `User-Agent: whenboat-cli/<version>`. | The pair asked about, as in any board share link, and the board's start date: the day before the asked day, so a planned trip's calendar day can be inferred from it. No minutes, exact time asked about, language, zone, place or identifier: those stay in the CLI or the Worker's memory for the one request. |
| `POST /mcp` to `mcp.whenboat.app` (Worker `whenboat-mcp`) | Sent by an AI assistant's service when its model calls a WhenBoat tool, never by an app | The tool's arguments: one or two terminals, and as the assistant chooses the rider's minutes to and from the ferry, instants (when to answer for, to be there by, to head back after), a boat, a day, a language and a time zone. The answer card sends the same arguments through the assistant when the rider changes it, and repeats the question each minute while it is on screen, for up to 30 minutes after the last change. Answered and forgotten: no session, no storage, Workers Logs off. Request metadata (the assistant service's IP, its user agent) is seen by Cloudflare. |

Apart from the beta form above (whenboat.com, the visitor's own email
address, sent only when they press the button), Route alerts above (a push
token and route ids, only while the rider has it on), `POST /mcp` above (the
tool arguments an assistant chooses to send, which can include minutes and
an instant), the travel time questions above (a point rounded to about 50 m,
with no ID) and what a rider chooses to share above (a crash report's random
ID for the install, a rough distance from the terminal), no request ever
contains commute times, access minutes, place labels,
addresses, coordinates, or any account or device identifier, and no
request is made or chosen because of your position, except the travel time
questions above, the tiles of the 2D Live boats map and of the web's 3D map around your closest dock, or after a tap on `My location` (below),
and the pin map's tiles around the terminal and the pin you move. Shared web links carry
only `from` and `to` terminal slugs, or a boat's name with the stop and
timetable time a rider chose to share
([share-a-boat.md](../flows/share-a-boat.md#open-the-link)). `Use my location` adds no
call to the apps by itself: they carry the travel table, and without `More
exact times` the position never leaves memory. The same goes for the web
board's page memory, and
the board asks for the same files wherever you are
(`web/e2e/privacy.spec.ts` checks the requests at two positions and with
the switch off).

## Embedded in the apps and sites

| What | Where it ships | Personal data? |
|---|---|---|
| Timetable snapshot (`sfbay-snapshot.deflate`, the operators' published timetables for the coming weeks: San Francisco Bay Ferry's and Golden Gate Ferry's from their GTFS feeds, Angel Island Tiburon Ferry's and Treasure Island Ferry's transcribed from their schedule pages; plus the `sfbay-snapshot.json` sidecar with its version, dates and checksum) | iPhone, iPad and Mac app bundle (`apple/WhenBoat/Resources/Timetable/`), watch app (`apple/WhenBoatWatch/Timetable/`), Android APK assets (`android/app/src/main/assets/timetable/`), and `web/public/data/`, served by whenboat.app and copied to whenboat.com | No. Public operator data. On first launch (and after Reset) the apps copy it into the timetable cache below with no network request; demo mode never installs it. Source and attribution: [../../THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md). |
| OpenStreetMap travel-time table (`sfbay-travel.deflate`, plus the `sfbay-travel.json` sidecar with its provenance, constants, checks and checksums; ODbL 1.0, © OpenStreetMap contributors) | WhenBoat on iPhone, iPad **and Mac** (`apple/WhenBoat/Resources/Travel/`; the Mac app reads only the terminals' facts from it, the driver defaults and the directions button's points, never with a position), Woodstock on iPhone and iPad (the same folder), the Android APK assets of both flavors (`android/app/src/main/assets/travel/`), and `web/public/data/` with the plain `sfbay-travel-table.json`, served by whenboat.app and copied to whenboat.com `/data/`. Not in the watch app or any extension. | No. Public map-derived data, the same for everyone; it holds no position and is never chosen by one. The apps read it on the device and never download it. Attribution and the ODbL offer: [../../THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) and `/licenses#travel`. |
| Boat-horn sound (our edit of a Pixabay recording) | Every app and both websites | No |
| Arimo font (SIL OFL 1.1) and its license text | Android APK only | No |

## Stored on the device

| Data | Apple | Android | Web | Backed up? |
|---|---|---|---|---|
| Settings: the time the rider set to each terminal, their pace and how early to arrive, clock format, the route-count choice (opt-in, so off; v1 has no switch, and a stored "on" from an earlier build is turned off or never read), the reminder sound, and `Use my location` (off by default) with `Getting there` (walk, bike, drive or `Custom time`; a default plus each departure terminal's own choice; a stored `walk or drive`, removed in 1.1, becomes the default walk with Drive at each terminal the rider drove to): never a position. Reset turns the switch off, and only the rider turns it back on. Also the `Wave motion` display switch (on by default; Reset turns it back on). What an older version stored for saved commutes (the commutes with their windows, minutes, margins and parking, which was the default, the direction flips and the heads-up switch) is deleted at the first start, once the times to each terminal, `Arrive early` and the trips worked out from it are stored ([commute-model.md](../domain/commute-model.md#the-old-copy-is-deleted)). Until the rider closes the one-time note about it, the file also names the commutes that weren't kept. | App Group UserDefaults (`whenboat.settings`) | DataStore `datastore/settings.json` | localStorage `wb:prefs` | Apple: yes (iCloud and device backups). Android: yes, only this file (Auto Backup and device transfer). Web: no. |
| `Help improve WhenBoat` ([../flows/sharing.md](../flows/sharing.md)): the choice, the switches, which recommended set the rider said yes to, and how often the question was closed. Reset forgets it. | App Group UserDefaults (`whenboat.settings`) | DataStore `datastore/settings.json` | Not stored | Yes, with the other settings |
| `Your ferries` ([../flows/welcome.md](../flows/welcome.md)): the routes the rider pinned, as pairs of terminals, how far they are through the first launch, and which news of an update they have seen. Never sent anywhere. Reset forgets it. | App Group UserDefaults (`whenboat.settings`) | DataStore `datastore/settings.json` | Not stored | Yes, with the other settings |
| Which features were already counted today, so each counts once a day ([../flows/sharing.md](../flows/sharing.md#send-what-was-shared)): a date and feature names, and the last month an open was counted. Written only while feature counts are shared. Reset forgets it. | App Group UserDefaults (`whenboat.shared.counted`, `whenboat.shared.month`) | DataStore `datastore/shared.json` | Not stored | Apple: with the other settings. Android: no. |
| The language choice (Settings → Display → Language on the board and Android; the system's per-app language on Apple), written only once the rider picks one; `Automatic` removes it. A language tag (`es`, `zh-Hant`), nothing else | The system's per-app language (iPhone and iPad: Settings → WhenBoat → Language; Mac: System Settings → General → Language & Region → Applications), written by the system into the app's own preferences on the device (the `AppleLanguages` key in the app's defaults; not checked on a device), so it travels with device backups. The app's Language row only opens that page; the app never writes it, and Reset leaves it | Android 13+: the system's per-app language (`LocaleManager`, also under system Settings → Apps → Language), kept by the system. Android 10–12: the app's private SharedPreferences file `app_language`, key `tag` | localStorage `wb:lang` | Web: no. Android 10–12: no (the backup rules include only `datastore/settings.json`). The system-kept choices (Apple, Android 13+) follow the system's own backup rules (which ones isn't checked). Reset deletes it on the web and puts Android back to `Automatic` on every version (`AppGraph.resetLanguage`, 2026-12-08). Never sent anywhere. |
| The board's theme (Settings → Display → Theme), written only once the rider picks Light or Dark; `Automatic` removes it. And the rider's last view of the Live boats map (zoom and the map's centre, never the rider's position), written when they move the map and removed by `Whole bay`; the same view is in the page's link (`#live-boats/zoom/lat/lon`) so it can be shared | The map view only (the apps follow the system's theme): the app's own defaults, key `WBLiveBoatsView` | The map view only, in memory while the app runs; nothing is written | localStorage `wb:theme`, `wb:live-view` | Web: no. Reset deletes both. Never sent anywhere (a link's fragment isn't sent to a server). |
| Stopwatch samples (seconds only). **Retired with the commute model**: no screen records or shows them, and values an earlier build stored are deleted at the first start. | — | — | — | — |
| The commute model's device file: the trip memory (each entry's date, the terminal you were nearest (`near`), the pair, roughly when, whether you picked it, and about how many minutes away you were (`est`): never a coordinate, accuracy, distance or fix time), the pick, when this device's setup ask was answered (`askedAt`), how many visits showed `Not your trip? Tap to change.` and whether you have used the picker, and the version of the travel table the minutes came from. On the web also the last trip you picked. After `Forget my trips`, while the settings still hold trips from the old saved commutes because they couldn't be saved, Android's file also says that you forgot them (`seedsForgotten`, yes or no) and the web keeps `wb:trips` as an empty list, until the settings hold none | `trips.json` in the app's own Application Support (never the App Group, so no widget or extension reads it), `isExcludedFromBackup` | `trips.json` under `noBackupFilesDir` | localStorage `wb:trips` (memory), `wb:pick`, `wb:route` (the last trip picked), `wb:asked`, `wb:hint`, `wb:tripsTable` (the table version) | **No**, on all three: outside iCloud and device backups, Auto Backup and device transfer. Kept 8 weeks; `Forget my trips` and Reset delete it. |
| Route alerts: the switch, the routes picked (pairs of terminals), and what was last registered. Apple: the push token, route ids and date. Android: the topics, the Firebase installation id and the last 100 alerts shown (a tag and a hash of the words) | `route-alerts.json` beside the device file, `isExcludedFromBackup` | `route-alerts.json` under `noBackupFilesDir`; Firebase keeps its own files once the switch is on | — (no route alerts) | **No**. Written only once the switch is used; Reset turns it off and forgets the routes. |
| The decision: the trip the app would show without location, at most four legs (when, from, to, the usual minutes, and for a learned leg its way of getting there), whether location was off, and on Apple the ids of the terminals the app has never timed a trip to; never the memory | `trip-decision.json` in the App Group container (read by the widgets and intents), `isExcludedFromBackup`; and the widget's pending pick (`Flip` outside the app), `trip-pick.json` beside it | `trip-decision.json` under `noBackupFilesDir` (read by the widget and the tile) | — (no widgets) | **No**. Sent to the rider's own paired Apple Watch (WatchConnectivity, never a server), which stores it in its own file outside backups for its complications. Deleted with `Forget my trips` and Reset. |
| The too-far flag: a terminal id, a way (walk or bike) and a time, saved when the main screen gives no leave time because it's too far to walk or bike, so the widgets, watch, Siri, Live Activity and tile can say the same for 10 minutes. No coordinates, distance, accuracy or fix time | `too-far-flag.json` beside the decision in the App Group container (read by the widgets and intents), `isExcludedFromBackup`; WhenBoat and Woodstock each have their own | `too-far-flag.json` under `noBackupFilesDir` beside the decision (read by the widget, the tile and the countdown) | — (no widgets) | **No**. Sent to the rider's own paired Apple Watch with the decision (WatchConnectivity, never a server), which keeps its own copy outside backups. Overwritten by the next too-far answer, cleared when the answer isn't too far for that terminal or location is turned off, ignored after 10 minutes, and deleted with `Forget my trips` and Reset. |
| The watch's own trip choice (Apple Watch only): the pair swapped or picked on the watch and when | `watch-choice.json` beside the decision in the watch's App Group (read by its complications), `isExcludedFromBackup` | — (no watch app) | — | **No**. Never sent anywhere, not even to the paired phone. Cleared by `Use iPhone's trip`, by a swap or pick back to the phone's trip, when the phone sends a new trip, and when the phone has none any more (`Forget my trips` and Reset on the phone send no decision). With no phone contact (unpaired, the phone app removed) it stays until the watch app is deleted. |
| The watch countdown (Apple Watch only): the boat followed (its sailing, trip and terminal ids, departure), its leave-by and minutes, the alert's words, and when it started | `watchCountdown` in the watch's App Group defaults (read by its complications) | — (no watch app) | — | Yes, with the watch's own backup (UserDefaults can't be excluded key by key). Never sent anywhere else, not even to the paired phone app. Removed by `Stop countdown`, when the boat leaves, is cancelled or is gone from the timetable, when the answer is too far from that terminal, and with the watch app. |
| Live countdown session (Android): which boat the countdown follows, its minutes, the engine's `follow` (floors, latched rolls), and during a trip that one runs (`onTrip`), its way of getting there and, for a trip without location only, when On my way was tapped; at the end when its notification goes (`dismissAt`) | — (iOS keeps the same in the Live Activity's own content, held by the OS) | `live-countdown.json` under `noBackupFilesDir`, deleted when the countdown ends | — | **No**. Never anything derived from location. |
| When to ask for a store rating ([flows/store-review.md](../flows/store-review.md)): the first use, how many days the app was opened and the last of them, how many leave alerts were set, and when and in which version it last asked. No route, terminal, boat or position | `whenboat.review` in the settings' UserDefaults | `review.json` under `noBackupFilesDir` (WhenBoat and Woodstock each have their own; the Quest app keeps the counts and never asks) | — | Apple: yes, with the settings (UserDefaults can't be excluded key by key). Android: **no**. Never sent. Cleared by Reset. |
| Live Activities already shown (iOS): the reminder keys whose activity was shown once, so one the rider swiped away isn't brought back. The key of an activity that gave way to another alert's leaves the list, so it can come back. Also, for a countdown that has moved on to another alert's boat, which alert that is, so swiping it away counts for both. Reset clears both | App Group UserDefaults `whenboat.liveActivities.shown` and `whenboat.liveActivities.rolled` | — | — | Apple: in device backups with the settings (UserDefaults can't be excluded key by key). |
| Both ends of the trip ([design/arrive-by.md](../design/arrive-by.md)): up to 12 places you save with a pin (your name for it and its coordinates), which one you use per terminal with its way, the minutes you set for each place and terminal, the travel times the service gave for it, and the time you need to be there. Only a pin's rounded point is sent, to be timed (`POST /v1/regions/{r}/travel` above) | `trips.json` in the app's own Application Support, with the trip memory (row above), `isExcludedFromBackup`. WhenBoat only, never the App Group or the watch | `trips.json` in the app's `noBackupFilesDir`, with the trip memory (row above). WhenBoat only | localStorage `wb:prefs` (`ends`) | **No** on Apple and Android. Web: browser storage, not backed up by WhenBoat. Reset erases it. |
| `More exact times` ([domain/travel-time.md](../domain/travel-time.md#more-exact-times)): the rider's yes or no, and with a yes the points asked about (rounded to about 50 m), the terminal, the travel times and when they came. 40 at most, for 30 days | `exact-times.json` in the app's own Application Support beside `trips.json` (never the App Group or the watch), `isExcludedFromBackup`; WhenBoat and Woodstock each have their own | `exact-times.json` under `noBackupFilesDir`; WhenBoat and Woodstock each have their own | localStorage `wb:exact` (the choice) and `wb:ways` (the answers) | **No** on Apple and Android. Web: browser storage, not backed up by WhenBoat. The answers go when the switch or location is turned off and with `Forget my trips`; Reset deletes both. |
| Armed reminders. One armed while an estimate from where you are is shown keeps the minutes shown, never the position, band or hold; its leave-by, from those minutes, also shows in the Live Activity (iPhone) and the Android live countdown. On Android each also says whether its countdown has ended (`countdownEnded`), so it isn't started again. With them, the notices of removed or moved alerts the rider hasn't dismissed: the message, the two terminals, the boat and its departure, and the sailings offered. A removed alert's notice is deleted by the end of its boat's day. | App Group UserDefaults (`whenboat.reminders`, and the notices beside it) + the system notification queue | DataStore `datastore/reminders.json` + AlarmManager | page memory and localStorage `wb:alert` (the web alert works only while the page is open) | Apple: yes, with the settings; the OS queue isn't, and the first reconcile after a restore re-arms it. Android: **no**, excluded from backup and device transfer (alarms belong to this device and expire within hours). Web: no. |
| Routine heads-up schedule. **Retired with the commute model**: never scheduled, any pending one is removed, and the stored switch is deleted at the first start. | system notification queue (nothing pending) | AlarmManager (nothing set) | — (apps only) | No |
| Timetable cache (manifest, terminals, day files, realtime) | App Group container (`group.<prefix>.shared` on iPhone, iPad and Mac, read by the widgets; `group.<prefix>.watch` on the watch) | app files dir `timetable/` | localStorage `wb:cache:*` | **Excluded** on Apple (iOS, iPadOS, macOS, watchOS) and Android: it's re-downloadable. Web: browser storage, not backed up by WhenBoat. |
| Route-count de-dupe ("sent today for pair X"). **Not written in v1**; one an earlier build left is removed (web on load, Apple at launch, Android at start) | App Group UserDefaults (`whenboat.telemetry.sent.*`) | DataStore `datastore/telemetry.json` | localStorage `wb:telemetry` | Apple: in device backups with the settings (UserDefaults can't be excluded key by key). Android: excluded. Web: no. |
| Advisory list cache (the region's `/alerts` body, ETag, when last confirmed) | App Group container, `WhenBoat/advisories/<region>.json` beside the timetable cache | DataStore file `datastore/advisories.json` in the app files dir | localStorage | Excluded like the timetable cache: it's re-downloadable (Apple: inside the timetable cache's folder, which is marked excluded from backup; Android: not in the backup and device-transfer include lists). Web: browser storage, not backed up by WhenBoat. |
| Parking document (the region's `/parking` body, ETag, when last confirmed), only where the service lists it | App Group container, `WhenBoat/parking.json` beside the timetable cache (WhenBoat only) | DataStore file `datastore/parking.json` in the app files dir (WhenBoat only) | localStorage `wb:cache:parking` | Apple and Android: excluded, it's re-downloadable. Web: browser storage, not backed up by WhenBoat. |
| Passenger counts (the region's `/busy` body, ETag, when last confirmed), only where the service lists it. The operator's counts of past trips, nothing about the rider | App Group container, `WhenBoat/busy.json` beside the timetable cache (WhenBoat only) | DataStore file `datastore/busy.json` in the app files dir (WhenBoat only) | localStorage `wb:cache:busy` | Apple and Android: excluded, it's re-downloadable. Web: browser storage, not backed up by WhenBoat. |
| Dismissed advisories (public advisory ids plus a content hash, at most 50) | App Group UserDefaults, key `whenboat.advisories.dismissed` (oldest dropped past 50; pruned to the current list after a new one arrives) | DataStore, the same `datastore/advisories.json` (oldest dropped past 50; pruned to the current list after a new one arrives) | localStorage `wb:advisories:dismissed` | Web: browser storage, not backed up by WhenBoat. Android: excluded from backup and device transfer (they belong to this device). Apple: in the device's own backups (iCloud, a computer, Time Machine) with the settings, because UserDefaults can't be excluded key by key. Never sent anywhere by WhenBoat. |
| `Directions open in` (docs/design/directions.md): the map app the directions button opens, written only once the rider picks one (`appleMaps`, `googleMaps`, or on iPhone and iPad `waze`); absent means ask on the first tap (iPhone, iPad) or `Automatic` (web: Apple Maps on Apple devices, Google Maps elsewhere, from the user agent read in the page and never stored). Never a position or a destination | App Group UserDefaults (`whenboat.settings`, key `directionsApp`), iPhone and iPad (WhenBoat and Woodstock); the Mac stores nothing (Apple Maps only) | — (Android stores nothing: the system's default-app handling decides) | localStorage `wb:prefs` (`directionsApp`) | Apple: yes, with the settings (iCloud and device backups). Web: no. Reset clears it on both. Never sent anywhere. |
| `Light on the 3D map` (Settings → Display): `day` (the default), `dawn`, `dusk`, `night` or `hour` (follow the time), nothing else | App Group UserDefaults (`whenboat.settings`, key `mapLight`), WhenBoat and Woodstock | DataStore, with the settings (`mapLight`) | localStorage `wb:prefs` (`mapLight`), written only once the rider picks one | Apple and Android: yes, with the settings. Web: no. Reset clears it. Never sent anywhere. |
| `Real weather on the 3D map` (Settings → Display): on or off, nothing else | — | — | localStorage `wb:prefs` (`mapWeather`), written only once the rider turns it on or off | Web: no. Reset clears it. Never sent anywhere. |
| Whether the rider closed the Siri tip in Settings (one true/false, so the tip stays closed) | the app's own UserDefaults, key `siriTipShown` (WhenBoat and Woodstock on iPhone and iPad; not the App Group) | — | — | Apple: in device backups with the app's data. Cleared by Reset. Never sent anywhere by WhenBoat. |

whenboat.com stores nothing in the browser.

## Stored on a server: the beta sign-up list (whenboat.com only)

The one place WhenBoat keeps personal data on a server. It is about the
beta sign-up, never about using the apps or the board, and is never
joined with anything from them (the apps stay account-free; AGENTS.md
invariant 5). Runbook: [../marketing/beta-signup.md](../marketing/beta-signup.md).

| Data | Where | Kept until |
|---|---|---|
| `email` (trimmed, lowercased), `created_at`, `platforms` (a subset of `iphone,mac,android`), `updates` (0 or 1, unticked by default), `unsubscribe_token` (128 random bits), `welcome_sent_at`, `unsubscribed_at`. No IP, user agent, referrer or location. | Cloudflare D1 `whenboat-beta`, table `signups` (`web/migrations/`), binding `BETA_DB` of the `whenboat-site` Worker | Deleted on request (`hello@whenboat.com`), and the whole list when the beta no longer needs it. An unsubscribe keeps the row (so nothing more is sent) with `unsubscribed_at` set. A repeat sign-up never clears `unsubscribed_at` and never turns `updates` on (the form proves nothing about who typed the address). |

Emails to the list go through **Cloudflare Email Service** (Email
Sending): the welcome from the Worker's `send_email` binding, and the
owner's rare updates and welcome retries from their own machine through
the Email Sending REST API (`web/site/scripts/beta-*.mjs`), one message
per person with their own unsubscribe link and `List-Unsubscribe` /
`List-Unsubscribe-Post` headers. Updates go only to `updates = 1` rows that
haven't unsubscribed.

The position, its bands and the hold live in memory only, and so does the
straight-line distance from the fix to FROM that the main screen's journey
line shows (`You · 0.6 mi away`, rounded for display;
[commute-model.md](../domain/commute-model.md#the-journey-line)):
it is shown on that screen and nowhere else. In the apps they
are never in UserDefaults, DataStore, a file, the App Group, saved or
restored state, a widget timeline, a notification payload, a log or a
request, and process death drops them ([travel-time.md, "In memory
only"](../domain/travel-time.md#in-memory-only-how-it-is-enforced)). On the
web board they are never in localStorage, sessionStorage, IndexedDB, the
Cache API, a cookie, the URL, the history, a log or a request, and closing
the tab or reloading the page forgets them. The one exception is `More exact
times`, while the rider has it on: a point rounded to about 50 m is sent to be
timed and kept with its answer (the rows above).

**During a trip the rider started with On my way** (WhenBoat on iPhone and
Android only; [live-activity.md](../domain/live-activity.md#location-during-an-active-trip)),
the trip's bands and the pending "can't" stay in the same process memory
and are dropped the same way. What the Live Activity or the trip
notification shows is location-derived and is kept by the operating
system, not by WhenBoat: the claim and its sentences (`On track for the
5:20 ferry`, `Might make …`, `Can't walk to … in time`, `You're at the
terminal`), the move to the next boat after a "can't", whether location
ended at the terminal or on the last boat, and when On my way was tapped.
iOS keeps an ended activity's content for up to 4 hours; Android may keep
the trip notification's title and text in Notification history. Never a
position, distance, accuracy or fix time. On Android the live countdown's
session file (`noBackupFilesDir`, outside backups) notes that a trip runs
and its way of getting there (a setting, not a location), and when its
notification goes at the end; for a trip started without location also the
instant On my way was tapped. A trip with location writes nothing derived
from location.

Reset in Settings deletes all of it. Route counts are opt-in, so the
defaults it leaves have them off (and v1 has none to turn on). The apps
then put back the timetable they ship with. Clearing this site's data in
the browser deletes everything on the web.

The routine heads-up (a quiet notification before a commute's first
catchable boat) was retired with the commute model: the apps don't
schedule it, remove any pending one and delete the stored switch. The web
board never had one.

## Shown outside the app

All but route alerts are drawn by the device from data already on it, with no
network request and no push server.

| Surface | What it shows | Who can see it |
|---|---|---|
| Leave alerts and cancellation notices (all apps; the web only while the page is open, and only if notifications were already allowed for the site) | `Time to leave for the ferry`, the sailing and route; a removal message with alternatives | Wherever the OS shows notifications, the Lock Screen included, per the rider's notification settings |
| Route alerts (iPhone, iPad, Mac and Android; off by default) | `San Francisco Bay Ferry alert` or `WhenBoat advisory`, and the alert's header | As for leave alerts. Sent through Apple's or Google's push service. A paired Apple Watch mirrors the iPhone's |
| Live Activity and Dynamic Island (iPhone; WhenBoat only) | The route, `Leave here in` and a countdown to leave-by, `Leave by 5:00 · 5:20 ferry`, the arrival time and the next boat. During a trip the rider started with On my way: `You have` and, with location, the engine's claim (`On track for the 5:20 ferry`, `Might make …`, `Can't walk to the 5:20 ferry in time`, `You're at the terminal`), never a position. Demo data is tagged `Demo timetable` / `Demo location`. | The Lock Screen, the Dynamic Island, and the mirrors the OS chooses (a paired Apple Watch's Smart Stack, CarPlay, possibly the Mac menu bar; not checked), while a leave alert is set for a boat within 8 hours, after Show on Lock Screen, or during a trip. The claim is visible on a locked phone. The rider can end it (Remove from Lock Screen, Stop, removing the reminder, swiping it away) or switch Live Activities off in iOS Settings → WhenBoat. |
| Live countdown (Android ongoing notification on `leave_countdown`; WhenBoat only) | Title `Leave by 5:00 · 5:20 ferry`, the arrival, the next boat, a countdown | The shade and the Lock Screen. It is `VISIBILITY_PUBLIC`, so it shows even on a Lock Screen set to hide sensitive notification content. On Android 16+ it asks to be promoted (`POST_PROMOTED_NOTIFICATIONS`): a status-bar chip with the countdown. Starts when the alert is set, or 3 h before leave-by for a later one; ends at departure, on removal, on Reset, or when the alert or a cancellation notice replaces it. Riders can turn off Live Updates per app or silence the channel. |
| On my way trip notification (Android, its own channel; WhenBoat only) | `You have` and a countdown to be-there-by; with location, the engine's claim, as on iPhone; `Stop` | The shade and the Lock Screen while the trip runs (at most 90 minutes of location; it ends at departure or on Stop). `VISIBILITY_PRIVATE`: a Lock Screen that hides sensitive content shows only the timetable's fallback (no claim). One alerting post per trip when it moves to the next boat after a "can't"; Notification history may record it. |
| The question after an On my way trip (iPhone, iPad and Android; WhenBoat only) | `Did you make the 7:30 ferry?`, `Made it`, `Missed it`, and `Remember to pay for parking` for a rider who drove on a day it costs. The system holds its words and the two terminal ids until it shows. The answer is never stored or sent | Wherever the OS shows notifications, the Lock Screen included, 5 minutes after the boat leaves. Android: channel `after_trip`, `VISIBILITY_PRIVATE` |
| Widgets (iPhone, iPad, Mac home screens; Android home screen) | The leave-by time, the ferry and the destination | Anyone who sees the home screen. Apple: WidgetKit timelines; Android: RemoteViews redrawn on data changes and at the next change through a non-waking `AlarmManager.RTC` alarm (exact when allowed, with a 10-minute window backup). No polling. |
| Lock Screen accessories (iPhone) and watch complications | `Leave 5:00`, the ferry and destination, the next option | The Lock Screen and the watch face |
| The watch countdown (Apple Watch only) | After a tap on a complication or `Start countdown`: `Leave here in` and a timer to leave-by, then `Leave now`, the ferry and destination; at leave-by one notification with the leave alert's words when notifications are on for the app (the horn only while the watch app is on screen; otherwise the system sound) | The watch face and the watch's notifications, until the boat leaves or the rider taps `Stop countdown` |
| Quick Settings tile (Android) | `Leave 5:00` and the ferry | The Quick Settings panel, including over the Lock Screen; opening the app from it needs an unlock |
| Mac menu-bar label | The mark and one short time (`12 min`, `Leave 5:00`, `Leave now`) | Anyone who sees the screen |

Advisory banners never appear on any of these surfaces
([domain/advisories.md](../domain/advisories.md#presentation)).

## Permissions

| Permission | Platform | Why | When asked |
|---|---|---|---|
| Notifications | iOS, iPadOS, macOS, watchOS (via phone, and the watch's own for its countdown), Android 13+ `POST_NOTIFICATIONS` | Leave alerts, the question after an On my way trip, the live countdown and the On my way trip (Android) | In context, the first time a rider arms an alert or turns on Route alerts; on Android also at `Show on Lock Screen` and `On my way` (those surfaces are notifications there; with notifications not allowed after the ask, neither changes anything). The web board never asks; it uses a permission the site already has. |
| Time Sensitive notifications (entitlement) | iOS, watchOS | Leave alerts are time-bound; Focus still decides | — (entitlement) |
| Live Activities (Info.plist `NSSupportsLiveActivities`, not a permission) | iOS | The Lock Screen countdown | iOS offers the choice on the Lock Screen after the first activity; Settings → WhenBoat → Live Activities |
| Exact alarms `SCHEDULE_EXACT_ALARM` | Android | Fire the leave alert at the exact minute | Explained in context; falls back to inexact with an honest label |
| `RECEIVE_BOOT_COMPLETED` | Android | Re-arm alerts, the widget refresh and the countdown after a reboot | — (install time) |
| `POST_PROMOTED_NOTIFICATIONS` | Android 16+ | Lets the live countdown show as a Live Update (status-bar chip) | — (normal permission, granted at install; riders can switch Live Updates off per app) |
| `ACCESS_NETWORK_STATE` | Android | WorkManager waits for a network before a background refresh, and the sheets of [both ends of the trip](../design/arrive-by.md) say when there is none for the pin map | — (install time) |
| Network (`INTERNET`) | all | Download timetable data (v1 sends no route counts) | — |
| Location, When In Use (`NSLocationWhenInUseUsageDescription`) | iOS and iPadOS: WhenBoat and Woodstock. The WhenBoat target's one Info.plist also carries the string on the Mac, which never asks. | `Use my location`: how long it takes you to walk, bike or drive to the terminal, worked out on the device from the bundled travel table. One-shot fixes only while the main screen is visible: `startUpdatingLocation()` until one reading is enough, or `requestLocation()` when only a cached one comes, at most 15 s a request, then stopped. **WhenBoat on iPhone only:** continuous updates (`CLBackgroundActivitySession`, `CLLocationUpdate.liveUpdates`), including in the background, only during a trip the rider started with On my way inside the app (never a URL, widget, intent or background task), shown the whole time by the Live Activity and the system's location indicator, and stopped by itself at arrival, at departure, after 90 minutes, or when the switch, the precise grant or Live Activities go. | Only by a tap on `Use my location` (the first run's ask or the Settings switch); off by default. Other fixes only while the grant holds. Still never Always. WhenBoat (not Woodstock) declares the `location` background mode for the trip; nothing in the extensions' plists. A lapsed Allow Once turns the switch off without asking again. |
| Photos, add only (`NSPhotoLibraryAddUsageDescription`) | iOS and iPadOS: WhenBoat and Woodstock | `Save Image` in the system share sheet, for a shared boat's picture. The app reads no photos. | By iOS, when the rider taps `Save Image` |
| `ACCESS_COARSE_LOCATION` + `ACCESS_FINE_LOCATION` | Android, both flavors | The same. One-shot fixes from the platform `LocationManager` (no Play services) only while the app is visible. An approximate-only grant gives no estimate (`Precise Location is off`). **WhenBoat only:** continuous fixes during a trip the rider started with On my way, inside one `location` foreground service (`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`) started from the visible app, shown by its notification, and stopped at arrival, departure, 90 minutes, Stop, or when the switch, the precise grant, notifications or exact alarms go. | Only by the Settings switch's tap, both requested together; off by default. Never `ACCESS_BACKGROUND_LOCATION`. Woodstock's manifest removes the service and its permissions. |
| `LSApplicationQueriesSchemes` = `comgooglemaps`, `waze` (Info.plist; a declaration, not a permission) | iOS and iPadOS: WhenBoat and Woodstock (not the widgets, the watch or other extensions) | Lets the app ask the system whether Google Maps or Waze is installed (`canOpenURL`), to list only installed apps for directions. It grants nothing and reads nothing else; the answer is used at the tap and never leaves the device | — (no prompt) |
| Location (the browser's geolocation permission) | Web board (whenboat.app). Never whenboat.com (`Permissions-Policy: geolocation=()` there; the board's is `geolocation=(self)`). | `Use my location`, worked out in the page from the travel table it downloads from whenboat.app. One-shot fixes only while the board is open and visible; never in the background, never a watch. | Only by the Settings switch's tap (or `Use my location` beside it); other fixes only while the browser reports the permission `granted`, read again just before each one. Off by default. |

Directions (docs/design/directions.md) never use the rider's location: a
tap on the main screen's directions button (iPhone, iPad, Mac, Android, the
web board) hands the chosen map app (or, on Android, the system's maps app;
on the web, Apple's or Google's site or app in a new tab, with no
`Referer`) the FROM terminal's public coordinates from the travel table,
the way of getting there and (Apple Maps) the terminal's name. WhenBoat
passes no position and sends nothing itself; the map app finds the rider
under its own permission and policy.

Location is never used on the Mac, the watch, widgets, complications, the
Quick Settings tile, the menu bar, App Intents or whenboat.com: none of them
takes a fix. Widgets and complications (Woodstock's too) do show the trip
and usual minutes the app last chose (the decision above), and that choice
may have used location. It reaches
the Lock Screen only as the words of a WhenBoat trip the rider started (the
Live Activity on iPhone, the trip notification on Android), and runs in the
background only during that trip; never on iPad,
the web or in Woodstock.

Siri, Shortcuts and Spotlight ([siri.md](../domain/siri.md)): the App Intents answer
from the timetable, the settings and the trip decision (the trip the app last
chose, as the widgets read it) already on the device; never the trip memory,
with no network call and no location, and nothing is counted or logged. Spotlight
indexes terminals only (public catalog data), on the device; never sailings,
times, trips, reminders or history. What a rider says to Siri, and what
Spotlight and Shortcuts show, is handled by Apple under Apple's own policy;
iOS 27.2's Excluded Apps setting lets a rider choose which apps Siri, Search
and suggestions can access (Apple lists it among the Siri features of iPhone
15 Pro and later: support.apple.com/en-us/149076, checked 2026-12-07; not
tried on a device).

## The store's age range

The WhenBoat and Woodstock apps ask the app store on the device for the
rider's age range ([flows/age.md](../flows/age.md)), only where the store
must share one. The request goes to the system, not to WhenBoat, and carries
only the ages 13 and 18 (Apple) or nothing (Google Play). The answer is kept
in memory until the app closes. It is never saved, logged or sent, and it is
used only to hold back data sharing and route alerts.

| Platform | What answers |
|---|---|
| iPhone, iPad, Mac App Store (26.4 and later) | Apple's Declared Age Range |
| Android phones | Google Play's Age Signals library, through the Play Store app |
| The Mac's direct download, Quest, web | Not asked |

## Third-party SDKs and services

- **Quest debug only.** Meta Spatial SDK renders local GLBs and a Compose
  panel. The manifest declares optional hand tracking and
  `com.oculus.permission.HAND_TRACKING` for input. The app stores no hand
  data. The resumed immersive view uses the same Live boats request and
  cadence as the tab. It sends no selection or pose to WhenBoat.
- **SDKs:** none for analytics, ads or attribution. Firebase Crashlytics is
  in the iPhone, iPad, Mac and Android phone apps, and sends nothing until
  the rider shares crash reports. It starts then,
  or on Android with Route alerts, which start Firebase
  ([../flows/sharing.md](../flows/sharing.md#send-crash-reports)).
- **Push:** Apple's push service on Apple devices, called by WhenBoat's own
  Worker. On Android phones Firebase Cloud Messaging and the Play services
  libraries it needs, which don't start until Route alerts is on or crash
  reports are shared (no automatic start, Analytics not included). The Meta Horizon OS build has
  neither.
- **Libraries:** On Apple devices, Apple frameworks and Firebase Crashlytics
  with the libraries it needs. On Android: AndroidX (Compose UI,
  Foundation and Material 3, Activity, Lifecycle, WorkManager, DataStore,
  JavaScriptEngine, core), Guava, the Kotlin standard library, kotlinx.coroutines and
  kotlinx.serialization; the widget is RemoteViews (no Glance). The phone
  apps also have Google Play's in-app review library
  (`com.google.android.play:review`), which asks the Play Store app on the
  device to show its rating card. WhenBoat passes it nothing about the rider
  and learns nothing back. They also have its Age Signals library
  (`com.google.android.play:age-signals`), covered under
  [The store's age range](#the-stores-age-range). See
  `android/gradle/libs.versions.toml` for the exact locked list. The web
  board (whenboat.app) ships only WhenBoat's own JavaScript. The whenboat.com
  home page also ships React, React DOM and Scheduler, Radix UI Slot and
  Compose Refs, class-variance-authority, clsx, a Tailwind CSS stylesheet
  and components adapted from shadcn/ui; none of them makes a request or
  stores anything. See [../../THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
- **Hosting:** Cloudflare (Workers, R2, Workers Analytics Engine, Workers
  Static Assets; for whenboat.com's beta sign-up only, D1, Workers rate
  limiting and Email Service). Analytics Engine holds shared feature counts and
  counts of how the travel time router did, with no part of a question; it
  would hold route counts too, which no v1 client sends. Cloudflare processes request metadata as the host.
  Workers Logs is **off by default** in the production configuration; the
  owner may enable it and then states it, with its retention, in the
  privacy policy.
- **Location:** no geocoding or routing service, no Play services location, and no
  map behind the answer (the Live boats tab's map is below). The travel table is OpenStreetMap data (ODbL), bundled
  in the apps, updated by the region pack (below), and served by the board itself. When WhenBoat asks for a
  position, the operating system's location service (Core Location,
  Android's `LocationManager`) or the browser's may use Wi-Fi and cell
  observations and contact its own servers (for example Apple, Google or
  Microsoft) under their terms (which ones, per device and browser, isn't
  checked). WhenBoat sends nothing itself and can't see or control
  that.
- **Region and app packs:** after a timetable sync, WhenBoat and Woodstock on
  iPhone, iPad, Mac and Android ask WhenBoat's API for newer travel times,
  shuttle connections, words, settings and rules (`/v1/content/`) and keep them
  in a cache folder. A rule is a script that runs on the device. It can't reach
  the network or anything stored, and only the app sees its answer.
  The request names only the region, and every rider's app sends it, with
  location on or off. The position is still compared with the travel times on
  the device.
- **Live boats map:** the board loads the 3D models from its own origin
  when the live view or the map page (`/map/sf`) needs them. WhenBoat
  and Woodstock on iPhone, iPad, Mac and Android and the Quest debug build
  bundle them. Except on Quest, the apps also ask WhenBoat's API for newer
  ones (`/v1/content/`) once the 3D map has loaded, and keep them in the
  system's cache folder. That request has no parameters and is the same for
  every rider. Close to the ground, the apps also download finer models, in
  files of one block of about 3 km each, and keep up to 128 MB of them
  ([rules](../domain/content-packs.md#finer-models)). With location on, the
  3D map opens on the rider and their closest dock, so the files asked for tell
  which part of the Bay that is; the position itself is never sent, and the
  API neither keeps nor logs which files were asked for. The board asks
  the API for the same files, but for those around the ferry docks, which are on
  its own origin, and the browser caches them.
  For 2D, the board and Android use MapLibre from
  WhenBoat's own API (`/v1/basemap/`: an OpenStreetMap extract of the Bay,
  its styles and glyphs), fetched only while that tab is open; no third
  party is contacted. The iPhone, iPad and Mac apps draw it with Apple Maps
  (MapKit), which loads Apple's map tiles from Apple's servers under
  Apple's terms while the tab is open. While location is on, either 2D map
  opens centered on the rider's closest dock (both docks in Woodstock), 2 to
  16 km each way in doubling steps (Woodstock from 1 km), so its tiles tell
  which dock and roughly how far away the rider is. Tapping `My location` centers either
  2D map on the rider at a fixed width of about 25 km, and draws their dot on
  the device. The tiles asked for are then the ones for that part of the Bay;
  the position itself is never sent. Zooming in from there loads closer tiles.
  The [terminal picker](../flows/terminal-picker.md) has the same 2D map, from
  the same place on each platform, fetched only while it is open. While
  location has placed the rider it opens on the terminals near them, so its
  tiles tell which part of the Bay that is, down to a neighborhood: zoom 14 at
  the closest on the web and Android, 1.5 km across on Apple. The rider's dot is
  drawn on the device and the position itself is never sent. Otherwise it opens
  on the whole Bay or the chosen trip.
  The pin map ([design/arrive-by.md](../design/arrive-by.md)) is the same 2D
  map: its tiles are the part of the Bay around the terminal and the pin, and
  neither the pin nor its name is sent with them.
- **Upstream data:** San Francisco Bay Ferry GTFS and Golden Gate Ferry GTFS
  (ferry routes only), each fetched from the operator's own feed; Angel
  Island Tiburon Ferry and Treasure Island Ferry schedules, transcribed
  from their pages (neither publishes GTFS). Sources: `NOTICE`. The
  ingest Worker fetches San Francisco Bay Ferry's service alerts from
  511.org, on a timer and with its own key.
  Swiftly vehicle positions (`/vessels`): one poller in the ingest Worker
  fetches them with its own key, at most every 10 s while someone is on the
  Live boats tab and for up to 60 s after the last request. The same poller
  fetches Golden Gate Ferry's boats from Open Waters (AIS), at most every
  60 s on the same terms, and the cloud cover at San Francisco International
  Airport from the National Weather Service, at most every 15 min. A rider's request reaches only WhenBoat's API,
  which tells the poller that positions are wanted (no route, terminal or
  identifier) and reads what it stored. Advisories are
  written by the owner.

## Woodstock by WhenBoat

Woodstock (`com.whenboat.woodstock`: iPhone, iPad and Android phones) runs
WhenBoat's sync, reminders, advisories, settings and (switched-off)
telemetry code, so every row above applies to it, with these differences
(checked against the builds on 2026-12-06):

| Area | Woodstock |
|---|---|
| Network calls | The same calls with the same rules as WhenBoat's iPhone and iPad app (Apple) and Android app. Apple's background refresh is its own task, `com.whenboat.woodstock.refresh`. There is no watch, Mac or menu bar, so none of their calls. Apple requests carry the system's default user agent; Android sends WhenBoat's, `WhenBoat-Android/<version>`. |
| Anonymous route counts | **None in v1**: the same build flag as WhenBoat, off, so no request and no switch. If a later version offers them (opt-in), they would be the same `POST /v1/telemetry` as WhenBoat's, only ever for the shuttle's two directions (`alameda-bohol-circle` ↔ `jack-london-water-shuttle`), with `platform` `ios` or `android` and `source` `browse` (on Android also `reminder`, when an alert is set): the server couldn't tell them from WhenBoat's. |
| Embedded | The same timetable snapshot, travel table and horn, not copies: the Apple target bundles `apple/WhenBoat/Resources/Timetable/`, `apple/WhenBoat/Resources/Travel/` and `horn.caf`; the Android flavor ships the `src/main` assets (the timetable and the travel table) and Arimo like WhenBoat. |
| Stored on the device (Apple) | Its own App Group, `group.com.whenboat.woodstock` (app and widgets), never WhenBoat's `group.com.whenboat.shared`: the same keys (`whenboat.settings`, `whenboat.reminders`, `whenboat.advisories.dismissed`; `whenboat.telemetry.sent.*` only from an earlier build, removed at launch) and cache folders, the same backup rules. The settings also hold the direction last chosen (`browseRoute`), the minutes to each dock (`terminals`; an older version's are in `accessMinutesByTerminal`, never encoded in WhenBoat) and, as in WhenBoat, `Use my location` and `Getting there`, never a position. An alert armed while an estimate is shown keeps the minutes shown, never the position, and is backed up like any alert. No commutes, no stopwatch, no heads-up schedule. |
| Stored on the device (Android) | Its own app sandbox, with WhenBoat's files and backup rules. `datastore/settings.json` (schema v11 in both apps) holds the minutes to each dock (`terminals`), the direction last chosen (`seed`) and, as in WhenBoat, `Use my location` and `Getting there` (never a position), and is in Auto Backup like WhenBoat's. An alert armed while an estimate is shown keeps the minutes shown, never the position; like any alert it is excluded from backup. No commutes, no heads-up. |
| Shown outside the app | Leave alerts and cancellation notices (the engine's text, which names the terminals as the data does); Home Screen widgets (small, medium, and large on iPad; always the dark set); iPhone Lock Screen accessories (rectangular, inline, circular); the Android home-screen widget. **No** Live Activity or Dynamic Island, live countdown, Quick Settings tile, watch complication, menu bar, controls or app shortcuts. (The next shuttle's countdown, decision 13a, is built but off until the owner approves it: `LiveFeatures`; then this row and the permissions below change.) No On my way trips (decision 13b, Later). |
| Permissions | Apple: notifications and the Time Sensitive entitlement; no Live Activities key, no URL scheme, no associated domains. Android: WhenBoat's list without `POST_PROMOTED_NOTIFICATIONS` (the flavor manifest removes it), and no link filters, shortcuts or tile. Location as in WhenBoat, from the same Settings switch only: When In Use on iPhone and iPad (its own purpose string, which says "Woodstock" and "dock"), `ACCESS_COARSE_LOCATION` + `ACCESS_FINE_LOCATION` on Android; never in its widgets or Lock Screen accessories, never in the background. |
| Privacy manifests | `apple/Woodstock/Resources/PrivacyInfo.xcprivacy` and `apple/WoodstockWidgets/PrivacyInfo.xcprivacy`, as WhenBoat's; the app's has no Coarse Location, because Woodstock has no rough distance. |
| Reset | Reset in Woodstock's settings runs WhenBoat's reset: it deletes the same data, including the direction and dock times. |

Debug builds of both apps talk to a local API (`http://localhost:8787` on
the simulator, `http://10.0.2.2:8787` on the emulator); release builds use
`https://api.whenboat.com`.

## Infrastructure logs

- `whenboat-api` logs no request bodies and no query strings beyond the
  public route parameters. It doesn't log the telemetry body.
- `whenboat-api` rate-limits each client's uncached work with Workers rate
  limiting, keyed by the client's IP address (an IPv6 address cut to its
  /64; another zone's Worker by its zone). The address is the limiter's key only: the API never stores or
  logs it, and Cloudflare's counters for it last one 60 s window
  ([../api.md](../api.md#rate-limit)).
- `whenboat-router` logs no question: an error logs only its message. Its
  container has no internet access and writes no log of requests that
  leaves it. It keeps one count, the number of questions that day.
- `whenboat-site` (the beta Worker) logs no addresses, bodies or tokens:
  a failed welcome, sign-up or unsubscribe logs only an error code. Its
  observability is off, so nothing is kept.
- Workers Logs is off by default in production. Enabling it records
  standard request fields (including any preflight and POST to
  `/v1/telemetry`, which no v1 client sends, but not their bodies). If the
  owner enables it, the privacy policy must say so and state the retention
  before publication.

<!-- files -->

## Code that follows this page

- **Web:** [storage.ts](../../web/src/lib/client/storage.ts)

<!-- /files -->
