# Third-party notices and sources

## Data

| Source | Used for | License / terms | Status |
|---|---|---|---|
| San Francisco Bay Ferry GTFS, `https://gtfs.sanfranciscobayferry.com/gtfs.zip` | Timetable (terminals, trips, service calendar) | Listed by Mobility Database as Open Data Commons Attribution (ODC-By) | **Unverified on the operator's site.** Owner to confirm the license and attribution wording. The feed ZIP itself is not committed (the live-feed tests download it at run time), but a timetable snapshot derived from it (and, since 2026-12-07, from Golden Gate Ferry's feed below) ships with every app and is served by both websites, so the apps and the board work before reaching the WhenBoat service (owner decision): `sfbay-snapshot.deflate` + `.json` in `apple/WhenBoat/Resources/Timetable/`, `apple/WhenBoatWatch/Timetable/`, `android/app/src/main/assets/timetable/` and `web/public/data/`, built by `service/tools/bundle-snapshot.ts`. The board (whenboat.app) serves `web/public/data/`, and the marketing site (whenboat.com) serves the same two files at `/data/` for its live clock (`web/astro.site.config.mjs` copies them into `dist-site/data/`). Attribution is required wherever it's shown. |
| Golden Gate Ferry GTFS (Golden Gate Bridge, Highway and Transportation District), `https://realtime.goldengate.org/gtfsstatic/GTFSTransitData.zip`, the District's own feed, never 511's copy | Timetable for Larkspur, Sausalito, Tiburon and Angel Island (terminals, trips, service calendar). Only the ferry routes are imported; the District's bus routes and its fares are dropped at import. When the feed's calendar has run out and no newer feed is posted, its last weekly pattern is carried forward to a date set by hand, with the operator's printed holidays, and marked as carried forward in the data ([docs/data-pipeline.md](docs/data-pipeline.md), "Standing schedules") | **None published.** goldengate.org is marked "All rights reserved" and the feed carries no license (checked 2026-12-06). Attribution: "Timetable data from Golden Gate Ferry." | **Owner decision, 2026-12-06: go** (the timetables are public and the name is used only to say whose times these are; no logos, no bridge imagery). **On in staging and production since 2026-12-07** (`enabledIn` and `enabledSignOff` in `service/src/regions/sfbay.ts`; it reaches riders with the owner's next deploy). The feed ZIP is never committed. The bundled snapshot (`sfbay-snapshot.deflate` + `.json`, the four copies named in the row above) holds its ferry timetable beside San Francisco Bay Ferry's since the same day: the feed's own dates, then its usual weekly schedule carried forward and marked as such, through 2027-01-10. Attribution is shown wherever its times are: the footnote under the answer, Settings → About, the board's and whenboat.com's footers, and the snapshot's sidecar. Woodstock by WhenBoat shows only the water shuttle and credits only its operator. |
| OpenStreetMap, from Geofabrik's Northern California extract (`norcal-latest.osm.pbf`), routed with GraphHopper 11.1 on a local macOS arm64 machine (a build tool; it never ships) | The travel-time table `sfbay-travel`: walking distances and driving times around each terminal, for "travel time from where you are" (estimated on the device; no position leaves it) | Open Database License 1.0 (ODbL 1.0), `https://opendatacommons.org/licenses/odbl/1-0/`. Attribution: "© OpenStreetMap contributors", linked to `https://www.openstreetmap.org/copyright`. The table's attribution also credits "Terminal locations: San Francisco Bay Ferry" and "Terminal locations: Golden Gate Ferry": its gates come from the stop coordinates in the two GTFS feeds above (Golden Gate Ferry's for Larkspur, Sausalito, Tiburon, Angel Island and that operator's Gates B and C at the San Francisco Ferry Building; never 511's copy). Names only, no logos | Treated as an ODbL Derivative Database (whether a travel-time grid is one is UNVERIFIED; no OSMF ruling) and kept a separate file from the ODC-By timetable. Built by hand with `service/tools/travel-table.ts` (docs/domain/travel-time.md). `sfbay-travel.deflate` + `.json` ship in `apple/WhenBoat/Resources/Travel/` (WhenBoat on iPhone, iPad and Mac, where the Mac app carries it but never reads it, and Woodstock on iPhone and iPad), in `android/app/src/main/assets/travel/` (the Android app, both flavors: WhenBoat and Woodstock) and in `web/public/data/` with the plain `sfbay-travel-table.json`. The board (whenboat.app) serves `web/public/data/`, and whenboat.com serves the same three files at whenboat.com/data/ (`SHARED` in `web/astro.site.config.mjs`). The unrestricted copies offered to anyone (ODbL §4.6, §4.7b): `https://whenboat.com/data/sfbay-travel-table.json`, `https://whenboat.com/data/sfbay-travel.deflate` and `https://whenboat.com/data/sfbay-travel.json` (the sidecar: provenance, constants, checks and checksums). Riders see the offer on `/licenses#travel`, which the apps' location settings link to. **Beta:** shipped with `npm run travel -- ship --owner-pending`, so the owner's timed trips and landmarks are still open (the sidecar's `ownerPending` lists them). The table holds Golden Gate Ferry's terminals, and that operator's timetable is on since 2026-12-07. Angel Island is walk-only (no road reaches it). Publishing the build script, GraphHopper configuration and custom models with the method is an open owner item. |
| 511.org SF Bay Open Data (GTFS-Realtime trip updates, service alerts) | Live estimates and alerts (future) | 511 Terms: personal, non-commercial, non-automated use; redistribution needs written MTC authorization | **Not enabled.** Built and tested against synthetic fixtures only. |

WhenBoat is independent. It isn't affiliated with or endorsed by San
Francisco Bay Ferry, WETA, Golden Gate Ferry, the Golden Gate Bridge,
Highway and Transportation District, MTC or 511. Operator names are used
only to identify the source of schedule data.

## Brand assets

- **Logo/mark:** `web/brand/whenboat-wake.svg`, supplied by the owner.
- **Boat horn:** an edit of the Pixabay sound effect "boat horn" (ID 103003, uploaded by freesound_community), under the Pixabay Content License. Commercial use is allowed with no attribution required; redistributing the unaltered file on its own is not. Only our edit ships. See `web/brand/horn/PROVENANCE.md`.
- **App icons:** generated from the owner's mark by
  `web/brand/sync-assets.mjs`.

## Fonts

| Font | Used in | License | Where the license ships |
|---|---|---|---|
| Arimo (variable, `Arimo[wght].ttf` from `github.com/google/fonts`, `ofl/arimo/`). The font's own copyright record: Copyright 2020 The Arimo Project Authors (https://github.com/googlefonts/arimo) | Android app, every text role (Helvetica/Arial metrics; Helvetica can't be bundled): `android/app/src/main/res/font/arimo_variable.ttf` | SIL Open Font License 1.1 | `android/app/src/main/assets/licenses/arimo-OFL.txt`, in the APK and shown in Settings → Open-source licenses |

The Apple apps and the web use the system Helvetica (or the platform's
fallback) and bundle no font.

## Software

Each product lists its exact dependencies in its lockfile:
`service/package-lock.json`, `web/package-lock.json`,
`android/gradle/libs.versions.toml` (with Gradle lockfiles), and
`apple/WhenBoatKit/Package.swift`, which has no external packages.

| Product | Runtime components shipped to users | License |
|---|---|---|
| Apple apps | Apple system frameworks only | Apple SDK terms |
| Android app | AndroidX (Compose UI, Foundation and Material 3, Activity, Lifecycle, WorkManager, DataStore, core), the Kotlin standard library, kotlinx.coroutines, kotlinx.serialization. No Glance: the widget is RemoteViews. See `android/gradle/libs.versions.toml` for the exact list | Apache-2.0 |
| Web: departure board (whenboat.app) | Astro-built static HTML/CSS and one first-party script (the board and its leave-time engine); no third-party code | n/a |
| Web: whenboat.com | First-party code (the same engine and board code, for the home page's working clock) plus React, React DOM and React's Scheduler (MIT); components adapted from shadcn/ui source (MIT), using Radix UI Slot and its Compose Refs helper (MIT), class-variance-authority (Apache-2.0) and clsx (MIT); a stylesheet generated with Tailwind CSS, including its base styles (MIT). The build writes every shipped package's copyright notice and full license text to `/third-party-notices.txt` (from the browser build's module list, never typed by hand) and keeps the libraries' own license banners in the scripts; `web/site/e2e/licenses.spec.ts` checks that `/licenses` names exactly these | MIT, Apache-2.0 |
| Service | First-party TypeScript, fflate (MIT) for unzip in the ingest Worker | MIT |

Build-time tools aren't redistributed in user-facing artifacts. They are
Astro (with its React integration), Vite, esbuild, TypeScript, the Tailwind
CSS Vite plugin, sharp, wrangler and workerd, Vitest, Playwright,
@resvg/resvg-js, XcodeGen, Gradle and the Android Gradle Plugin.

The public notices page (`/licenses` on whenboat.com) presents this
information to riders, and each app's Settings links to it (Apple: Licenses
& data sources; Android: Open-source licenses). Woodstock by WhenBoat, the
water-shuttle variant built from the same code, ships the same components
and links to the same page. `/licenses` names the Android app's Apache-2.0
components and Arimo (OFL 1.1). The Android apps also show the license texts
themselves: Settings → Open-source licenses reads the Apache License 2.0
(`assets/licenses/apache-2.0.txt`) and Arimo's OFL
(`assets/licenses/arimo-OFL.txt`) from the APK, offline, and links to the
page for everything else (`android/.../ui/LicenseEntry.kt`, `LicensesTest`).
**Open before release:** whether the Apple apps, which contain no
third-party code, need more than the link. Also,
`/licenses` doesn't name Woodstock yet. Both are listed in
[docs/release/checklist.md](docs/release/checklist.md).
