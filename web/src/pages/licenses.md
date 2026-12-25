---
layout: ../layouts/Legal.astro
title: Licenses
description: Third-party notices, timetable data attribution and the provenance of WhenBoat's sound and mark.
lastUpdated: "December 8, 2026"
---

## Code these websites send to your browser

**The departure board (whenboat.app)** ships one JavaScript file, the departure board script (in `/_astro/`). It is WhenBoat's own code, including the leave-time engine shared in design with the apps. **It contains no third-party code.**

**The WhenBoat home page (whenboat.com)** ships WhenBoat's own code too (the same leave-time engine and board code, for the small working clock at the top of the page) together with these open-source libraries:

- [React](https://react.dev/), React DOM and React's Scheduler (MIT License), which draw the clock.
- Components adapted from [shadcn/ui](https://ui.shadcn.com/) (MIT License), using [Radix UI](https://www.radix-ui.com/primitives) Slot and its Compose Refs helper (MIT License), [class-variance-authority](https://cva.style/) (Apache License 2.0) and [clsx](https://github.com/lukeed/clsx) (MIT License).
- A stylesheet generated with [Tailwind CSS](https://tailwindcss.com/) (MIT License), including its base styles.

Their copyright notices and full license texts are in [whenboat.com/third-party-notices.txt](https://whenboat.com/third-party-notices.txt). That file is made each time the site is built, from what its scripts and stylesheet contain. The libraries' own license comments also stay in the scripts.

On both sites there are no web fonts (they use Helvetica Neue, Helvetica or Arial, whichever your device already has), no external scripts, no content from other sites, no cookies and no third-party analytics.

Both sites are built with open-source tools that run only at build time and are not sent to your browser, including [Astro](https://astro.build/) (MIT License), [Vite](https://vite.dev/) (MIT License) and [TypeScript](https://www.typescriptlang.org/) (Apache License 2.0). They are hosted on Cloudflare Workers Static Assets.

## Data

**Timetable data from San Francisco Bay Ferry.** The web board shows this attribution in its footer, linked to the operator. The times come from the timetable feed that San Francisco Bay Ferry publishes (`https://gtfs.sanfranciscobayferry.com/gtfs.zip`).

**Timetable data from Golden Gate Ferry.** Where WhenBoat shows boats to and from Larkspur, Sausalito, Tiburon and Angel Island, the times come from the timetable feed that Golden Gate Ferry (the Golden Gate Bridge, Highway and Transportation District) publishes, and the footnote under the times says so. WhenBoat takes only the ferry routes from that feed. The name is used only to say whose times these are: WhenBoat is not affiliated with or endorsed by Golden Gate Ferry or the District. When that feed's calendar has run out before a newer one is posted, WhenBoat keeps showing the operator's usual weekly schedule for a limited time, with its published holidays, and the footnote then reads "usual schedule" instead of "timetable".

**Timetable data from Angel Island Tiburon Ferry and Treasure Island Ferry.** Where WhenBoat shows boats between Tiburon (21 Main Street) and Angel Island, or between the Ferry Building and Treasure Island, the times come from the schedules those operators post on their own websites (`https://angelislandferry.com/schedule` and `https://www.tisf.com/ferry`). Neither publishes a timetable feed, so WhenBoat copies each schedule by hand, without changing any times, and shows it only for the dates the copy covers; past them its pairs read "Timetable expired". The footnote under the times names the operator. The names are used only to say whose times these are: WhenBoat is not affiliated with or endorsed by either operator.

**The timetable built into this site and the apps.** So that WhenBoat can answer before it ever reaches the WhenBoat service, the website (`/data/sfbay-snapshot.deflate`) and each app carry a copy of the operators' published timetables for the coming weeks: San Francisco Bay Ferry's, Golden Gate Ferry's, Angel Island Tiburon Ferry's and Treasure Island Ferry's. It is derived from each operator's own feed (`https://gtfs.sanfranciscobayferry.com/gtfs.zip` and `https://realtime.goldengate.org/gtfsstatic/GTFSTransitData.zip`, ferry routes only), or for the two operators without one, from the hand copy of their posted schedules, by the same importer as the WhenBoat service, without changing any times, and is rebuilt regularly. The attributions above apply to that copy. Where it holds Golden Gate Ferry's usual weekly schedule past the end of that feed's calendar, the copy marks those dates, and the footnote reads "usual schedule". A small file next to it (`/data/sfbay-snapshot.json`) lists every timetable the copy holds, with each one's attribution, the feed version, the dates it covers and a checksum of the source.

<a id="travel"></a>**The OpenStreetMap travel-time table (`sfbay-travel`).** When you turn on travel time from where you are, the apps and the departure board (whenboat.app) estimate how long it takes to walk, bike or drive from your position to the terminal, on your device, from a table of precomputed walking distances, riding times and driving times around each terminal. Your position never leaves your device. The table is built from [OpenStreetMap](https://www.openstreetmap.org/) road and path data (© OpenStreetMap contributors, [openstreetmap.org/copyright](https://www.openstreetmap.org/copyright)) with the open-source GraphHopper router, run on WhenBoat's own computer. It is a Derivative Database of OpenStreetMap and is made available under the [Open Database License 1.0 (ODbL 1.0)](https://opendatacommons.org/licenses/odbl/1-0/). Its terminal and gate locations come from the two operators' timetable feeds above: San Francisco Bay Ferry's ("Terminal locations: San Francisco Bay Ferry") and, for Larkspur, Sausalito, Tiburon, Angel Island and its own gates at the San Francisco Ferry Building, Golden Gate Ferry's ("Terminal locations: Golden Gate Ferry"). Angel Island has walking distances only: no car reaches it, and the table has no riding times there yet.

The whole table is available to anyone, free and unrestricted, under the same license:

- [https://whenboat.com/data/sfbay-travel-table.json](https://whenboat.com/data/sfbay-travel-table.json): the table as plain JSON.
- [https://whenboat.com/data/sfbay-travel.deflate](https://whenboat.com/data/sfbay-travel.deflate): the same table as the apps carry it (raw DEFLATE of that JSON).
- [https://whenboat.com/data/sfbay-travel.json](https://whenboat.com/data/sfbay-travel.json): how it was made: the OpenStreetMap extract and its date, the router version and settings, every constant, where each terminal point came from, the checks it was put through, with their results, and the checksums of the two files above. This table is a beta. Every automated check passed except one bike-route sample, recorded with its reason in `service/travel/graph-exceptions.json` and in the file's `fieldChecksOpen.graphExceptions`. The field checks that compare it with the real world (the timed walks, drives and rides, and some of the landmark checks) are not done yet, so the file's overall `validation.passed` is `false` and its `fieldChecksOpen` section lists what is still to do.

The departure board (whenboat.app) serves the same three files under `/data/`, and whenboat.com serves them at whenboat.com/data/. Copies of the table ship inside WhenBoat for iPhone, iPad and Mac (the Mac app reads only the terminals' facts from it: their usual parking and boarding-line minutes, and each terminal's point for directions; never with your location), inside Woodstock by WhenBoat on iPhone and iPad, and inside the Android app (WhenBoat and Woodstock). The departure board reads its own copy for **Use my location** and for the terminal's location in its directions link; the home page doesn't use it.

Live predictions from 511 SF Bay are not used in this release.

Demo and test builds use synthetic timetables that are marked as such on screen. They are not real schedules.

## Sound

The leave-alert boat horn ("toot-toot") is our edit of a real boat-horn recording: the sound effect "boat horn" on [Pixabay](https://pixabay.com/) (ID 103003, uploaded by freesound_community), used under the [Pixabay Content License](https://pixabay.com/service/license-summary/). Only our shortened edit ships.

## The WhenBoat mark and app icon

The ferry mark and app icon are drawn from the WhenBoat logo supplied by the project owner. The icon set is rendered from that single vector source.

## The apps

The WhenBoat apps don't keep a separate list: Settings links to this page (**Licenses & data sources** on iPhone, iPad and Mac, **Open-source licenses** on Android). The timetable, travel-time table, sound and mark described above ship in the apps too.

**Woodstock by WhenBoat** (the Oakland Alameda Water Shuttle app for iPhone, iPad and Android) is built from the same code as the WhenBoat apps, and its Settings link to this page in the same way. It ships the same timetable, travel-time table and horn. Its icon is the same ferry mark, in yellow on a wave. Everything below about the apps for iPhone and iPad, and about the Android apps, applies to Woodstock on that platform.

**The apps for iPhone, iPad, Mac and Apple Watch** use Apple's own system frameworks and the system's Helvetica font, with no bundled fonts. The apps for iPhone, iPad and Mac also include [Firebase Crashlytics](https://github.com/firebase/firebase-ios-sdk) and the Google libraries it uses (Apache License 2.0) and [nanopb](https://github.com/nanopb/nanopb) (zlib License), for crash reports. The app for Apple Watch contains no third-party code.

**The Android apps** (WhenBoat and Woodstock) include these open-source components:

- [AndroidX](https://developer.android.com/jetpack/androidx) libraries (Apache License 2.0): Jetpack Compose (UI, Foundation and Material 3), Activity, Lifecycle, WorkManager, DataStore, Core, and the AndroidX libraries they use.
- The [Kotlin](https://kotlinlang.org/) standard library, [kotlinx.coroutines](https://github.com/Kotlin/kotlinx.coroutines) and [kotlinx.serialization](https://github.com/Kotlin/kotlinx.serialization) (Apache License 2.0).
- Libraries those depend on: [Okio](https://square.github.io/okio/), Guava's ListenableFuture, JetBrains Java Annotations and JSpecify (Apache License 2.0).
- [Google Play In-App Review](https://developer.android.com/guide/playcore/in-app-review), for the Play Store's rating card (Play Core Software Development Kit Terms of Service).
- [Google Play Age Signals](https://developer.android.com/google/play/age-signals/overview), for the Play Store's age range (Android Software Development Kit License).
- [Firebase Cloud Messaging](https://github.com/firebase/firebase-android-sdk) and the Firebase libraries it uses (Apache License 2.0), with Google Play services libraries ([Android Software Development Kit License](https://developer.android.com/studio/terms.html)), for Route alerts.
- [Firebase Crashlytics](https://github.com/firebase/firebase-android-sdk) and the Firebase libraries it uses (Apache License 2.0), for crash reports.
- The [Arimo](https://github.com/googlefonts/arimo) font, for all of the apps' text (Copyright 2020 The Arimo Project Authors), under the [SIL Open Font License 1.1](https://openfontlicense.org/). The license text also ships inside each app.

The Apache License 2.0 is at [apache.org/licenses/LICENSE-2.0](https://www.apache.org/licenses/LICENSE-2.0).
