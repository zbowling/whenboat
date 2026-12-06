# Data inventory

This page lists everything WhenBoat stores, sends, asks for or embeds,
reconciled against the builds. Update it in the same change as any code that
adds a network call, a store, a permission or a dependency.

## Network calls (all clients)

| Call | When | Contains personal data? |
|---|---|---|
| `GET /v1/regions/{r}/manifest` | App launch/foreground (if > 3 h since last sync), background refresh, ~4×/day | No. Standard request metadata (IP, user agent) is seen by Cloudflare. |
| `GET /v1/regions/{r}/terminals` | When the schedule version changes | No |
| `GET /v1/regions/{r}/versions/{v}/days/{date}` | Missing or new-version day files only | No |
| `GET /v1/regions/{r}/realtime` | Only while the app/board is visible, never faster than the service's poll interval | No |
| `POST /v1/telemetry` | ≤ 1 per terminal pair per day, if enabled | Anonymous route count; IP-derived coarse area added at the edge, IP not stored. See [telemetry.md](telemetry.md). |
| Links to privacy, terms, licenses, support and operator pages | User taps | The browser handles them. |

No request ever contains commute times, access minutes, place labels,
addresses, coordinates, or any account or device identifier. Shared web
links carry only `from` and `to` terminal slugs.

## Stored on the device

| Data | Apple | Android | Web | Backed up? |
|---|---|---|---|---|
| Commutes, windows, access minutes, margins | App Group UserDefaults | DataStore | localStorage | iOS: yes (iCloud/device backup). Android: yes (Auto Backup / device transfer). Web: no. |
| Stopwatch samples (seconds only) | same | same | — | same as above |
| Armed reminders | UserDefaults + system notification queue | DataStore + AlarmManager | page memory/localStorage | settings yes; OS alarm queue no (re-armed from settings) |
| Timetable cache (manifest, terminals, day files, realtime) | App Group container | app files dir | localStorage | iOS: included (small, re-downloadable). Android: excluded. |
| Telemetry de-dupe ("sent today for pair X") | UserDefaults | DataStore | localStorage | n/a |

Reset in Settings, or clearing site data on the web, deletes all of it.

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
  Workers Logs and observability settings decide log retention; the owner
  confirms and states it in the privacy policy.
- **Upstream data:** San Francisco Bay Ferry GTFS (operator-direct). 511.org
  GTFS-Realtime is disabled until MTC authorizes redistribution.

## Infrastructure logs

- `whenboat-api` logs no request bodies and no query strings beyond the
  public route parameters. It doesn't log the telemetry body.
- Enabling Workers Logs records standard request fields. The owner must
  decide whether to enable it, and for how long, before publishing the
  policy.
