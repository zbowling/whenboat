# Current state of WhenBoat

> **As of 2026-12-07, `main` at `8b24545`.** This page says what is built,
> shipped and deployed, and what isn't. It is a snapshot: when you ship,
> deploy or merge something a rider can see, update the row and the date.
> Facts the repo can't show are marked UNVERIFIED with their source.
> Where each surface lives: [surfaces.md](surfaces.md). How to change
> one: [guides/add-a-feature.md](guides/add-a-feature.md).

## At a glance

| Product | Platforms | How riders get it | Status |
|---|---|---|---|
| **WhenBoat** | iPhone, iPad, Mac (window + menu bar), Apple Watch | TestFlight public beta ([release/testflight.md](release/testflight.md)) | Builds 1 to 3 on `main`; version 1.0.0, build 3 |
| **Woodstock by WhenBoat** | iPhone, iPad | TestFlight public beta | Same builds as WhenBoat |
| **WhenBoat** and **Woodstock** for Android | Android 10+ phones | Google Play closed testing | Reported as set up with `versionCode` 3; not recorded in the repo (UNVERIFIED): `main` still has `versionCode = 2` |
| Store releases (App Store, Play) | — | — | Reported as submitted and in progress, to be released manually; not recorded in the repo (UNVERIFIED). `web/src/data/store-links.json` still has no store links |
| **Departure board** | any browser | <https://whenboat.app> | Live |
| **Marketing site** | any browser | <https://whenboat.com> | Live, with the private beta sign-up |
| **API and ingest** | Cloudflare Workers + R2 | `https://api.whenboat.com` | Live since 2026-12-06 |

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
  The owner's sign-off still lists unconfirmed items
  (`service/src/regions/sfbay.ts`).
- **Realtime (511 GTFS-RT): off in production.** It needs MTC's written
  authorization and a token; owner-only.
- **Bundled timetable** (every app and the web board): version
  `sfbay-0e64bb2d`, 2026-12-06 to 2027-03-01, both operators.
- **Travel-time table** (from where you are): shipped as a beta with the
  owner's ground truth and some landmarks still open (`ownerPending`);
  rebuilt 2026-12-07 with Golden Gate Ferry's terminals and the boarding
  line at Alameda Seaplane.

## What's built, by platform

`yes` = built on `main`; `off` = built but switched off; `—` = not built
or intentionally absent. Details per surface: [surfaces.md](surfaces.md).

| Feature | Apple WhenBoat | Apple Woodstock | Android WhenBoat | Android Woodstock | Web board |
|---|---|---|---|---|---|
| The answer, rows, footnote, departed row | yes | yes | yes | yes | yes |
| Full timetable | yes | yes | yes | yes | yes |
| Trip picked for you (commute model, trip memory) | yes | yes (direction by dock) | yes | yes | yes |
| From where you are (When In Use location) | iPhone, iPad | yes | yes | yes | yes |
| Arrival times on rows | yes | — | yes | — | yes |
| Shuttle-to-ferry connections (timetable only) | yes | yes | yes | yes | yes |
| Advisory banner | yes | yes | yes | yes | yes |
| Boat progress (the track) and playful touches | yes | yes | yes | yes | yes |
| Leave alert with the horn | yes | yes | yes | yes | while the page is open |
| Lock Screen countdown (Live Activity / Live Update) | yes | off (decision 13a) | yes | off | — |
| On my way (background location during a trip) | yes | — | yes | — | — |
| Widgets | Home, Lock Screen, iPad, Mac | Home, Lock Screen, iPad | Home (small, medium) | Home | — |
| Watch app and complications | yes | — | — | — | — |
| Mac menu bar | yes | — | — | — | — |
| Siri, App Shortcuts, Control Center control | yes | — | — | — | — |
| Quick Settings tile, app shortcuts | — | — | yes | — | — |
| Share a route (`from`/`to` link) | opens `whenboat://` links; no share button | — | opens `whenboat://` links; no share button | — | yes |
| Telemetry | off | off | off | off | off |

Not built anywhere: the App Clip (deferred to [ideas.md](ideas.md)),
AppFunctions on Android (needs compileSdk 37), bike timing to the terminal
(`Bike, bus or another way` is typed minutes only), other languages.

## Deployed where

| What | Where | Notes |
|---|---|---|
| Board | whenboat.app (Worker `whenboat-web`, static assets) | Deployed by hand (`npm run deploy:production`); no deploy workflow |
| Marketing site | whenboat.com, www.whenboat.com (Worker `whenboat-site`) | Static pages; a Worker for `/api/*` only: the beta sign-up (D1 and Cloudflare Email Service). Two long-form domains redirect here ([release/checklist.md](release/checklist.md)) |
| API | api.whenboat.com (Worker `whenboat-api`) | Reads R2 only; Workers Logs off |
| Ingest | Worker `whenboat-ingest` (realtime cron) + `.github/workflows/ingest.yml` (daily static import, 10:17 UTC) | Realtime needs the 511 token |
| Bundled snapshot refresh | `.github/workflows/bundle-timetable.yml` (Mondays) | Uploads an artifact; a person commits it |

Legal pages: the checklist says some later additions needed a redeploy;
whether that happened is UNVERIFIED.

## Build and beta history

| Build | Date | What it added |
|---|---|---|
| 1 | 2026-12-06 | The foundation: calm v3 design, bundled timetable, the answer and timetable, reminders with the horn, Apple widgets, Live Activity, App Intents, the Mac menu bar; the Android app, widget, tile, shortcuts and live update; the web board; advisories; Woodstock on iOS and Android |
| 2 | 2026-12-06 (Apple and Android `versionCode` 2) | From where you are (location estimate) on iPhone, iPad, Android and the web; shuttle-to-ferry connections; arrival times; the boat-progress track; no telemetry in v1; review fixes |
| 3 | 2026-12-07 (Apple only on `main`) | Golden Gate Ferry; driver defaults (Alameda Seaplane parking and boarding line); the commute model (trip picked for you, trip memory, migration from saved commutes); playful touches; the Live Activity and Android countdown rebuilt on the shared live content, with On my way; Woodstock's countdown built but off; the Mac right-click menu and settings as sheets |
| after 3, on `main` | 2026-12-07 | A parity pass (remind me for the next day's boat, the zone note on Android glance surfaces); whenboat.com's private beta sign-up; `Arrive early` defaults to 5 whenever nothing is stored: a new install, Reset, or settings without the key (WhenBoat on Apple, Android and the web; Woodstock 2). A 0 stored before that (build 3's default, and the web board's) becomes the default once (owner decision 2026-12-08: Apple schema 4, Android v8, web schema 7); other stored values, and a 0 chosen since, are kept |

Every TestFlight build ships three products: WhenBoat for iOS (with the
watch app), WhenBoat for macOS, and Woodstock for iOS.

## In progress for build 4 (not on `main`)

Described generically; none of this is on `main` yet, so nothing above
reflects it.

- Bike timing to the terminal.
- A boarding glyph on the track.
- The watch: a margin fix and a route picker.
- Siri, phase 1.
- An accessibility audit of both apps.
- A design study for a journey line, `You · distance · minutes` (needs a
  decision on distance units first).
- An App Store listing refresh.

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
- CI: Apple is red at `b1c807a` on one location test
  (`HereLocationTests` `driveAsksAHundredMetres`), possibly timing-flaky
  (UNVERIFIED); service, web and Android are green.
- The playful splash sound hasn't been heard by anyone; don't ship it
  unheard.
- Copy that doesn't match the build yet (product content, owner to
  approve): whenboat.com and the privacy page's summary say location is
  used "only while it's open" without the On my way exception; the store
  worksheet's description and reviewer notes still describe saved
  commutes ([release/store-worksheet.md](release/store-worksheet.md)).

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
- The widgets' ` to {destination}` join and where the Demo marker goes.
- The motion spec (boat progress) is still a DRAFT, though built.
- Which host Android's verified app links use.

## Updating this page

- Change the date and commit at the top.
- Move an "in progress" item into the tables when it merges to `main`,
  and into the history when a build ships it.
- Never name branches, local paths or private notes here.
