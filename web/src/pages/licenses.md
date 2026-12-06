---
layout: ../layouts/Legal.astro
title: Licenses
description: Third-party notices, timetable data attribution and the provenance of WhenBoat's sound and mark.
lastUpdated: "[OWNER: date of publication]"
---

## Code this website sends to your browser

The website ships one JavaScript file, the departure board script (in `/_astro/`). It is WhenBoat's own code, including the leave-time engine shared in design with the apps. **It contains no third-party code.** There are no web fonts (the board uses Helvetica Neue, Helvetica or Arial, whichever your device already has), no external scripts and no content from other sites.

The site is built with open-source tools that run only at build time and are not sent to your browser, including [Astro](https://astro.build/) (MIT License), [Vite](https://vite.dev/) (MIT License) and [TypeScript](https://www.typescriptlang.org/) (Apache License 2.0). The site is hosted on Cloudflare Workers Static Assets.

## Data

**Schedule data: San Francisco Bay Ferry.** Timetable data from San Francisco Bay Ferry. The operator's timetable feed is reported by the [Mobility Database](https://mobilitydatabase.org/) as licensed under the [Open Data Commons Attribution License](https://opendatacommons.org/licenses/by/). **UNVERIFIED: [OWNER: confirm the license with the operator before publication.]**

**The timetable built into this site and the apps.** So that WhenBoat can answer before it ever reaches the WhenBoat service, the website (`/data/sfbay-snapshot.deflate`) and each app carry a copy of San Francisco Bay Ferry's published timetable for the coming weeks. It is derived from the operator's feed (`https://gtfs.sanfranciscobayferry.com/gtfs.zip`) by the same importer as the WhenBoat service, without changing any times, and is rebuilt regularly. The same attribution and license apply. A small file next to it (`/data/sfbay-snapshot.json`) records the feed version, the dates it covers and a checksum of the source.

Live predictions from 511 SF Bay are not used in this release.

Demo and test builds use synthetic timetables that are marked as such on screen. They are not real schedules.

## Sound

The leave-alert boat horn ("toot-toot") is our edit of a real boat-horn recording: the sound effect "boat horn" on [Pixabay](https://pixabay.com/) (ID 103003, uploaded by freesound_community), used under the [Pixabay Content License](https://pixabay.com/service/license-summary/). The license allows use in an app or website with no attribution required; it does not allow selling or redistributing the unaltered sound on its own, and only our shortened edit ships. **[OWNER: confirm the license on the item's Pixabay page at publication.]**

## The WhenBoat mark and app icon

The ferry mark and app icon are drawn from the WhenBoat logo supplied by the project owner. [OWNER: confirm ownership of, or the license for, the logo.] The icon set is rendered from that single vector source.

## The apps

The WhenBoat apps for Apple platforms and Android list their own third-party notices inside each app.
