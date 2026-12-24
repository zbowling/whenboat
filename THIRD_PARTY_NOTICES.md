# Third-party notices and sources

## Data

| Source | Used for | License or attribution | Notes |
|---|---|---|---|
| San Francisco Bay Ferry GTFS, `https://gtfs.sanfranciscobayferry.com/gtfs.zip` | Timetable (terminals, trips, service calendar) | Attribution: "Timetable data from San Francisco Bay Ferry." | The operator's published timetable, fetched from the URL at left by the daily import. The feed ZIP is not committed (the live-feed tests download it at run time). A timetable snapshot built from it and the three sources below ships with every app and is served by both websites, so the apps and the board work before reaching the WhenBoat service: `sfbay-snapshot.deflate` + `.json` in `apple/WhenBoat/Resources/Timetable/`, `apple/WhenBoatWatch/Timetable/`, `android/app/src/main/assets/timetable/` and `web/public/data/`, built by `service/tools/bundle-snapshot.ts`. The board (whenboat.app) serves `web/public/data/`, and whenboat.com serves the same two files at `/data/` for its live clock (`web/astro.site.config.mjs` copies them into `dist-site/data/`). The attribution is shown wherever its times are. |
| Golden Gate Ferry GTFS (Golden Gate Bridge, Highway and Transportation District), `https://realtime.goldengate.org/gtfsstatic/GTFSTransitData.zip`, the District's own feed, never 511's copy | Timetable for Larkspur, Sausalito, Tiburon and Angel Island (terminals, trips, service calendar). Only the ferry routes are imported; the District's bus routes and its fares are dropped at import. When the feed's calendar has run out and no newer feed is posted, its last weekly pattern is carried forward to a date set by hand, with the operator's printed holidays, and marked as carried forward in the data ([docs/data-pipeline.md](docs/data-pipeline.md), "Standing schedules") | Attribution: "Timetable data from Golden Gate Ferry." | The operator's published timetable (feed checked 2026-12-06). Its name is used only to say whose times these are (no logos, no bridge imagery). Enabled per environment by `enabledIn` in `service/src/regions/sfbay.ts`. The feed ZIP is never committed. The bundled snapshot (`sfbay-snapshot.*`, the four copies named in the row above) holds its ferry timetable: the feed's own dates, then its usual weekly schedule carried forward and marked as such, through 2027-01-10. Attribution is shown wherever its times are: the footnote under the answer, Settings → About, the board's and whenboat.com's footers, and the snapshot's sidecar. Woodstock by WhenBoat shows only the water shuttle and credits only its operator. |
| Angel Island Tiburon Ferry's schedule page, `https://angelislandferry.com/schedule` (the operator publishes no GTFS; never 511's copy) | Timetable for Tiburon (21 Main Street) ↔ Angel Island, transcribed by hand into `service/src/regions/transcribed/angel-island-tiburon-ferry.ts` and built into a small GTFS feed at import ([docs/data-pipeline.md](docs/data-pipeline.md), "Transcribed timetables"). Stop coordinates are OpenStreetMap's | Attribution: "Timetable data from Angel Island Tiburon Ferry." | The operator's published schedule, checked 2026-12-08, through 2027-01-31. Enabled in staging and production; it reaches the API when the import runs with `add_sources`. The bundled snapshot (`sfbay-snapshot.*`, the four copies named in the first row) holds it. Attribution is shown wherever its times are: the footnote, Settings → About, the board's and whenboat.com's footers, and the sidecar. |
| Treasure Island Ferry's schedule page, `https://www.tisf.com/ferry` (the operator publishes no GTFS; never 511's copy) | Timetable for the San Francisco Ferry Building (Gate B) ↔ Treasure Island, transcribed by hand into `service/src/regions/transcribed/treasure-island-ferry.ts` as above. Stop coordinates are OpenStreetMap's | Attribution: "Timetable data from Treasure Island Ferry." | The operator's published schedule, checked 2026-12-08, through 2027-01-17. Enabled, bundled and credited the same way as the row above. |
| OpenStreetMap, from Geofabrik's Northern California extract (`norcal-latest.osm.pbf`), routed with GraphHopper 11.1 on a local macOS arm64 machine (a build tool; it never ships) | The travel-time table `sfbay-travel`: walking distances and driving times around each terminal, for "travel time from where you are" (estimated on the device; no position leaves it) | Open Database License 1.0 (ODbL 1.0), `https://opendatacommons.org/licenses/odbl/1-0/`. Attribution: "© OpenStreetMap contributors", linked to `https://www.openstreetmap.org/copyright`. The table's attribution also credits "Terminal locations: San Francisco Bay Ferry" and "Terminal locations: Golden Gate Ferry": its gates come from the stop coordinates in the two GTFS feeds above (Golden Gate Ferry's for Larkspur, Sausalito, Tiburon, Angel Island and that operator's Gates B and C at the San Francisco Ferry Building; never 511's copy). Names only, no logos | Published under ODbL 1.0, as a file separate from the timetable. Built by hand with `service/tools/travel-table.ts` (docs/domain/travel-time.md). `sfbay-travel.deflate` + `.json` ship in `apple/WhenBoat/Resources/Travel/` (WhenBoat on iPhone, iPad and Mac, where the Mac app reads only the terminals' facts from it, the driver defaults and the directions points, never with a position; and Woodstock on iPhone and iPad), in `android/app/src/main/assets/travel/` (the Android app, both flavors: WhenBoat and Woodstock) and in `web/public/data/` with the plain `sfbay-travel-table.json`. The board (whenboat.app) serves `web/public/data/`, and whenboat.com serves the same three files at whenboat.com/data/ (`SHARED` in `web/astro.site.config.mjs`). The unrestricted copies offered to anyone (ODbL §4.6, §4.7b): `https://whenboat.com/data/sfbay-travel-table.json`, `https://whenboat.com/data/sfbay-travel.deflate` and `https://whenboat.com/data/sfbay-travel.json` (the sidecar: provenance, constants, checks and checksums). Riders see the offer on `/licenses#travel`, which the apps' location settings link to. Shipped as a beta with `npm run travel -- ship --field-checks-open`: the sidecar's `fieldChecksOpen` lists the timed trips and landmarks still to be checked in the field. Angel Island is walk-only (no road reaches it). The build script, GraphHopper configuration and custom models are in this repository (`service/tools/travel-table.ts`, `service/travel/`). |
| 511.org SF Bay Open Data (GTFS-Realtime trip updates, service alerts) | Live estimates and alerts | — | **Not enabled.** Built and tested against synthetic fixtures only. |
| Swiftly GTFS-Realtime vehicle positions for San Francisco Bay Ferry (`https://api.goswift.ly/real-time/sfbay-ferry/gtfs-rt-vehicle-positions`) | Live boats tab: where each boat is, joined to the timetable | Attribution: "Boat positions from San Francisco Bay Ferry via Swiftly." | Fetched only by the ingest Worker's poller with its own key, at most every 10 s while riders are on the tab; served by `/v1/regions/{r}/vessels`. |
| [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program/about-3dep-products-services) | Terrain in the shared 3D Bay model | USGS 3DEP | [Rebuild the model](docs/design/studies/bay/README.md#rebuild-the-assets) from the one arc-second elevation tiles `n38w123` and `n39w123`. |
| OpenStreetMap, from the Protomaps daily build (`https://build.protomaps.com/{date}.pmtiles`), extracted for the Bay with the `pmtiles` CLI | The Live boats map on the web board and Android: `sfbay.pmtiles`, served by `/v1/basemap/`, and the 3D shoreline, roads, land use and building footprints in `bay.glb` on the web board, iPhone, iPad, Mac, Android and Quest | Open Database License 1.0 (ODbL 1.0). Attribution: "© OpenStreetMap", shown on the map | The `service/tools/basemap.ts` script builds and uploads the basemap. Its `SOURCE.txt` records the source date and box. [Rebuild the shoreline](docs/design/studies/bay/README.md#rebuild-the-assets) with `coast.py` and `models.py` to produce `bay.glb`. In 2D, the Apple apps use Apple Maps (MapKit) instead. |

WhenBoat is independent. It isn't affiliated with or endorsed by San
Francisco Bay Ferry, WETA, Golden Gate Ferry, the Golden Gate Bridge,
Highway and Transportation District, Angel Island Tiburon Ferry, Treasure
Island Ferry, MTC or 511. Operator names are used
only to identify the source of schedule data.

## Brand assets

- **Logo/mark:** `web/brand/whenboat-wake.svg`, WhenBoat's own mark (see TRADEMARKS.md).
- **Boat horn:** an edit of the Pixabay sound effect "boat horn" (ID 103003, uploaded by freesound_community), under the Pixabay Content License (`https://pixabay.com/service/license-summary/`). Only our edit ships; the original download is not in the repo. See `web/brand/horn/PROVENANCE.md`.
- **App icons:** generated from that mark by `web/brand/sync-assets.mjs`.
- **Store badges:** `web/site/public/badges/`, Apple's "Download on the App Store" badges (SVG, from Apple's App Store Marketing Tools, `https://toolbox.marketingtools.apple.com/`) and Google's "Get it on Google Play" badges (PNG, from `https://play.google.com/intl/en_us/badges/`), in each page language, fetched 2026-12-12; details in `docs/marketing/site.md#store-badges`. App Store is a service mark of Apple Inc. Google Play and the Google Play logo are trademarks of Google LLC.

## Fonts

| Font | Used in | License | Where the license ships |
|---|---|---|---|
| Arimo (variable, `Arimo[wght].ttf` from `github.com/google/fonts`, `ofl/arimo/`). The font's own copyright record: Copyright 2020 The Arimo Project Authors (https://github.com/googlefonts/arimo) | Android app, every text role (Helvetica/Arial metrics; Helvetica can't be bundled): `android/app/src/main/res/font/arimo_variable.ttf` | SIL Open Font License 1.1 | `android/app/src/main/assets/licenses/arimo-OFL.txt`, in the APK and shown in Settings → Open-source licenses |

The Apple apps and the web use the system Helvetica (or the platform's
fallback) and bundle no font.

## Software

Each product lists its exact dependencies in its lockfile:
`service/package-lock.json`, `web/package-lock.json`,
`android/gradle/libs.versions.toml` (with Gradle lockfiles),
`apple/WhenBoatKit/Package.swift`, which has no external packages, and
`apple/WhenBoat.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved`
(Sparkle, for the Mac direct download only).

| Product | Runtime components shipped to users | License |
|---|---|---|
| Apple apps (App Store) | Apple system frameworks only | Apple SDK terms |
| WhenBoat for Mac, direct download (`WhenBoatDirect`, [docs/release/mac-direct.md](docs/release/mac-direct.md)) | Apple system frameworks, and [Sparkle](https://github.com/sparkle-project/Sparkle) 2.10.1 (`Sparkle.framework` with its XPC services), whose LICENSE file holds its MIT license and the external licenses of the code it includes | MIT, and those in Sparkle's LICENSE |
| Android app | AndroidX (Compose UI, Foundation and Material 3, Activity, Lifecycle, WorkManager, DataStore, core), the Kotlin standard library, kotlinx.coroutines, kotlinx.serialization. No Glance: the widget is RemoteViews. See `android/gradle/libs.versions.toml` for the exact list | Apache-2.0 |
| Android app: the Live boats map | [MapLibre Native for Android](https://github.com/maplibre/maplibre-native) (`org.maplibre.gl:android-sdk-opengl`) and its dependencies | BSD-2-Clause (MapLibre Native); its bundled components' licenses ship in the library |
| Android phone apps: the rating card | [Google Play In-App Review](https://developer.android.com/guide/playcore/in-app-review) (`com.google.android.play:review` 2.0.2) and the Google Play libraries it uses (`core-common`, `play-services-basement`, `play-services-tasks`) | [Play Core Software Development Kit Terms of Service](https://developer.android.com/guide/playcore/license); [Android SDK License](https://developer.android.com/studio/terms.html) for the Play services libraries |
| Android phone apps: the age range | [Google Play Age Signals](https://developer.android.com/google/play/age-signals/overview) (`com.google.android.play:age-signals` 0.0.6) and the same Google Play libraries | [Android SDK License](https://developer.android.com/studio/terms.html) |
| Android app on phones: route alerts | [Firebase Cloud Messaging](https://github.com/firebase/firebase-android-sdk) and the Firebase libraries it needs; Google Play services libraries (`play-services-base`, `-basement`, `-tasks`, `-cloud-messaging`, `-stats`) | Firebase: Apache-2.0; Play services: [Android Software Development Kit License](https://developer.android.com/studio/terms.html) |
| Quest debug, immersive Bay | Meta Spatial SDK 0.15.0 (core, VR, toolkit and Compose) | [Meta Platform Technologies SDK License Agreement](https://developer.oculus.com/licenses/oculussdk/) |
| Web, 3D Bay | [Three.js](https://threejs.org/), including OrbitControls and GLTFLoader | [MIT](web/public/three-license.txt) |
| Web: departure board (whenboat.app) | Astro-built static HTML/CSS and first-party scripts (the board and its leave-time engine), and for the Live boats map, loaded only when that tab opens: [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) and [PMTiles](https://github.com/protomaps/PMTiles) | MapLibre GL JS: BSD-3-Clause; PMTiles: BSD-3-Clause |
| Live boats map styles and labels (web board and Android, served by `/v1/basemap/`) | Map styles generated with [@protomaps/basemaps](https://github.com/protomaps/basemaps); label glyphs from Noto Sans (Regular, Medium, Italic) as published in `protomaps/basemaps-assets` | @protomaps/basemaps: BSD-3-Clause; Noto Sans: SIL Open Font License 1.1 |
| Web: whenboat.com | First-party code (the same engine and board code, for the home page's working clock) plus React, React DOM and React's Scheduler (MIT); components adapted from shadcn/ui source (MIT), using Radix UI Slot and its Compose Refs helper (MIT), class-variance-authority (Apache-2.0) and clsx (MIT); a stylesheet generated with Tailwind CSS, including its base styles (MIT). The build writes every shipped package's copyright notice and full license text to `/third-party-notices.txt` (from the browser build's module list, never typed by hand) and keeps the libraries' own license banners in the scripts; `web/site/e2e/licenses.spec.ts` checks that `/licenses` names exactly these | MIT, Apache-2.0 |
| Service | First-party TypeScript, fflate (MIT) for unzip in the ingest Worker | MIT |

Build-time tools aren't redistributed in user-facing artifacts. They are
Astro (with its React integration), Vite, esbuild, TypeScript, the Tailwind
CSS Vite plugin, sharp, wrangler and workerd, Vitest, Playwright,
@resvg/resvg-js, XcodeGen, dmgbuild, Gradle and the Android Gradle Plugin.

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
