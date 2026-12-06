# Third-party notices and sources

## Data

| Source | Used for | License / terms | Status |
|---|---|---|---|
| San Francisco Bay Ferry GTFS, `https://gtfs.sanfranciscobayferry.com/gtfs.zip` | Timetable (terminals, trips, service calendar) | Listed by Mobility Database as Open Data Commons Attribution (ODC-By) | **Unverified on the operator's site.** Owner to confirm the license and attribution wording. The feed ZIP itself is not committed (the live-feed tests download it at run time), but a timetable snapshot derived from it ships with every app and is served by both websites, so the apps and the board work before reaching the WhenBoat service (owner decision): `sfbay-snapshot.deflate` + `.json` in `apple/WhenBoat/Resources/Timetable/`, `apple/WhenBoatWatch/Timetable/`, `android/app/src/main/assets/timetable/` and `web/public/data/`, built by `service/tools/bundle-snapshot.ts`. The board (whenboat.app) serves `web/public/data/`, and the marketing site (whenboat.com) serves the same two files at `/data/` for its live clock (`web/astro.site.config.mjs` copies them into `dist-site/data/`). Attribution is required wherever it's shown. |
| 511.org SF Bay Open Data (GTFS-Realtime trip updates, service alerts) | Live estimates and alerts (future) | 511 Terms: personal, non-commercial, non-automated use; redistribution needs written MTC authorization | **Not enabled.** Built and tested against synthetic fixtures only. |

WhenBoat is independent. It isn't affiliated with or endorsed by San
Francisco Bay Ferry, WETA, MTC or 511. Operator names are used only to
identify the source of schedule data.

## Brand assets

- **Logo/mark:** `web/brand/whenboat-wake.svg`, supplied by the owner.
- **Boat horn:** an edit of the Pixabay sound effect "boat horn" (ID 103003, uploaded by freesound_community), under the Pixabay Content License. Commercial use is allowed with no attribution required; redistributing the unaltered file on its own is not. Only our edit ships. See `web/brand/horn/PROVENANCE.md`.
- **App icons:** generated from the owner's mark by
  `web/brand/sync-assets.mjs`.

## Fonts

| Font | Used in | License | Where the license ships |
|---|---|---|---|
| Arimo (variable, `Arimo[wght].ttf` from `github.com/google/fonts`, `ofl/arimo/`). The font's own copyright record: Copyright 2020 The Arimo Project Authors (https://github.com/googlefonts/arimo) | Android app, every text role (Helvetica/Arial metrics; Helvetica can't be bundled): `android/app/src/main/res/font/arimo_variable.ttf` | SIL Open Font License 1.1 | `android/app/src/main/assets/licenses/arimo-OFL.txt`, in the APK |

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
| Android app | AndroidX (Compose, Glance, WorkManager, DataStore, core), Kotlin stdlib, kotlinx.coroutines, kotlinx.serialization. See `android/` for the exact list | Apache-2.0 |
| Web | Astro-built static HTML/CSS and a small amount of first-party JavaScript; no runtime framework | n/a (Astro: MIT, build-time only) |
| Service | First-party TypeScript, fflate (MIT) for unzip in the ingest Worker | MIT |

Build-time tools aren't redistributed in user-facing artifacts. They are
Astro, Vite, esbuild, wrangler and workerd, Vitest, Playwright,
@resvg/resvg-js, XcodeGen, Gradle and the Android Gradle Plugin.

The public notices page (`/licenses`) and the in-app links present this
information to riders.
