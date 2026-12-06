# Data inventory

This page lists everything WhenBoat stores, sends, asks for or embeds,
reconciled against the builds. Update it in the same change as any code that
adds a network call, a store, a permission or a dependency.

## Network calls (all clients)

| Call | When | Contains personal data? |
|---|---|---|
| `GET /v1/regions/{r}/manifest` | App launch/foreground (if > 3 h since last sync); background refresh in the apps (iOS and watchOS: system-scheduled background refresh, a few times a day at the system's discretion; Android: WorkManager); the web board on load and while visible | No. Standard request metadata (IP, user agent) is seen by Cloudflare. |
| `GET /v1/regions/{r}/terminals` | When the schedule version changes | No |
| `GET /v1/regions/{r}/versions/{v}/days/{date}` | Missing or new-version day files only | No |
| `GET /v1/regions/{r}/realtime` | Only while the app/board is visible, never faster than the service's poll interval | No |
| `GET /v1/regions/{r}/alerts` | Advisories and operator alerts ([domain/advisories.md](../domain/advisories.md)), with or without realtime. Web board: on load, when it becomes visible or comes back online (if the last try was ≥ 60 s ago), then every 5 minutes while visible. The apps follow the same rule once built. Never in the background. | No. It carries no route, terminal or identifier: the list covers the whole region and is filtered on the device. |
| `POST /v1/telemetry` | ≤ 1 per terminal pair per day, if enabled | Anonymous route count; IP-derived coarse area added at the edge, IP not stored. See [telemetry.md](telemetry.md). |
| `OPTIONS /v1/telemetry` (web only) | Browser CORS preflight before the telemetry POST, because the JSON body isn't a CORS "simple" request; browsers may cache the answer | No body. Request metadata only (IP, user agent, `Origin`). |
| `GET /data/sfbay-snapshot.deflate` (websites only, from the site's own origin, not the API) | The timetable built into the site. Web board (whenboat.app): only when nothing saved in the browser covers today and the API failed or hasn't answered within 2 s; it is read in memory, never stored. The whenboat.com home page's clock: on every visit. The apps carry the same timetable inside the app and never download it. | No. A static file, the same for everyone. Request metadata only (IP, user agent), seen by Cloudflare as the host. |
| Links to privacy, terms, licenses, support and operator pages | User taps | The browser handles them. |

No request ever contains commute times, access minutes, place labels,
addresses, coordinates, or any account or device identifier. Shared web
links carry only `from` and `to` terminal slugs.

## Stored on the device

| Data | Apple | Android | Web | Backed up? |
|---|---|---|---|---|
| Commutes, windows, access minutes, margins (and, for Drive, whether parking is included plus its minutes) | App Group UserDefaults | DataStore | localStorage | iOS: yes (iCloud/device backup). Android: yes (Auto Backup / device transfer). Web: no. |
| Stopwatch samples (seconds only) | same | same | — | same as above |
| Armed reminders | UserDefaults + system notification queue | DataStore + AlarmManager | page memory/localStorage | settings yes; OS alarm queue no (re-armed from settings) |
| Routine heads-up switch (optional, off by default) | UserDefaults | DataStore | — (apps only) | same as settings |
| Timetable cache (manifest, terminals, day files, realtime) | App Group container | app files dir | localStorage | **Excluded** on Apple (iOS, iPadOS, macOS, watchOS) and Android: it's re-downloadable. Web: browser storage, not backed up by WhenBoat. |
| Telemetry de-dupe ("sent today for pair X") | UserDefaults | DataStore | localStorage | n/a |
| Advisory list cache (the region's `/alerts` body, ETag, when last confirmed) | App Group container (not built yet) | app files dir (not built yet) | localStorage | Excluded like the timetable cache: it's re-downloadable. Web: browser storage, not backed up by WhenBoat. |
| Dismissed advisories (public advisory ids plus a content hash, at most 50) | App Group UserDefaults (not built yet) | DataStore (not built yet) | localStorage | Web: browser storage, not backed up by WhenBoat. Apps: UNVERIFIED until built. Never sent anywhere. |

Reset in Settings deletes all of it, except the rider's choice about
anonymous route counts: on every platform a reset never opts anyone back in
(web: `wb:prefs` is written back with only `telemetry: false`). The apps
then put back the timetable they ship with. Clearing this site's data in
the browser deletes everything on the web, that choice included.

The routine heads-up (a quiet notification before a commute's first
catchable boat, only on commute days inside the commute window, never
duplicating a one-off reminder for the same sailing) exists only in the
Apple and Android apps. It is scheduled locally and sends nothing. The web
board has no heads-up.

## Permissions

| Permission | Platform | Why | When asked |
|---|---|---|---|
| Notifications | iOS, macOS, watchOS (via phone), Android 13+ `POST_NOTIFICATIONS` | Leave alerts | In context, the first time a rider arms an alert |
| Time Sensitive notifications (entitlement) | iOS | Leave alerts are time-bound; Focus still decides | — (entitlement) |
| Exact alarms `SCHEDULE_EXACT_ALARM` | Android | Fire the leave alert at the exact minute | Explained in context; falls back to inexact with an honest label |
| `RECEIVE_BOOT_COMPLETED` | Android | Re-arm alerts after reboot | — |
| Network | all | Download timetable | — |
| **Location** | **none** | not requested on any platform | — |

## Third-party SDKs and services

- **SDKs:** none for analytics, ads, crash reporting or attribution.
- **Libraries:** Apple frameworks only. On Android: AndroidX, Jetpack
  Compose, kotlinx, WorkManager and Glance. See `android/` for the exact
  locked list. The web ships no runtime framework.
- **Hosting:** Cloudflare (Workers, R2, Workers Analytics Engine, Workers
  Static Assets). Cloudflare processes request metadata as the host.
  Workers Logs is **off by default** in the production configuration; the
  owner may enable it and then states it, with its retention, in the
  privacy policy.
- **Upstream data:** San Francisco Bay Ferry GTFS (operator-direct). 511.org
  GTFS-Realtime is disabled until MTC authorizes redistribution.

## Infrastructure logs

- `whenboat-api` logs no request bodies and no query strings beyond the
  public route parameters. It doesn't log the telemetry body.
- Workers Logs is off by default in production. Enabling it records
  standard request fields (including the preflight and POST to
  `/v1/telemetry`, but not their bodies). If the owner enables it, the
  privacy policy must say so and state the retention before publication.
