---
layout: ../layouts/Legal.astro
title: Terms
description: Terms for the WhenBoat website, the WhenBoat and Woodstock by WhenBoat apps and the public API, including data licenses and the Android end-user license.
lastUpdated: "December 26, 2026"
---

These terms cover the WhenBoat website (whenboat.com), the web departure board (whenboat.app), the WhenBoat apps, Woodstock by WhenBoat (the Oakland Alameda Water Shuttle app for iPhone, iPad and Android, built from the same code), and the WhenBoat public API. In these terms "WhenBoat" includes Woodstock by WhenBoat. They are offered by Zac Bowling ("we"). By using WhenBoat you agree to them.

## WhenBoat is independent

WhenBoat is an independent project. It is **not affiliated with, endorsed by or operated by** San Francisco Bay Ferry, the San Francisco Bay Area Water Emergency Transportation Authority (WETA), Golden Gate Ferry, the Golden Gate Bridge, Highway and Transportation District, Angel Island Tiburon Ferry, Treasure Island Ferry, the Metropolitan Transportation Commission (MTC) or 511 SF Bay. Operator and agency names are used only to identify the source of timetable data. Woodstock by WhenBoat takes its name from the water shuttle's boat; it is just as independent of the Oakland Alameda Water Shuttle and of everyone who runs or funds it.

## Schedules can be wrong

WhenBoat computes leave times from published timetables and, where available, live updates. Timetables change, boats run late, sailings are cancelled, and data can be wrong, late or incomplete. A missing live update is not a sign that a boat is on time.

- Always check official sources and operator service notices before you travel, especially for the last boat of the day, holidays and bad weather. See [San Francisco Bay Ferry](https://sanfranciscobayferry.com/) and, for Larkspur, Sausalito, Tiburon and Angel Island, [Golden Gate Ferry](https://www.goldengate.org/ferry/); for Tiburon (21 Main Street) to Angel Island, [Angel Island Tiburon Ferry](https://angelislandferry.com/schedule); for Treasure Island, [Treasure Island Ferry](https://www.tisf.com/ferry).
- Leave times depend on the access time and margin you enter. They are estimates, not promises.
- When WhenBoat can't verify a timetable, it says so ("Timetable expired", "Timetable unverified") rather than guessing.
- Reminders on the web board work only while the page is open.

You are responsible for your travel decisions.

## No warranty

To the extent permitted by law, WhenBoat is provided "as is" and "as available", without warranties of any kind, express or implied, including fitness for a particular purpose, accuracy and availability. To the extent permitted by law, we are not liable for missed sailings, travel costs, or indirect or consequential losses arising from your use of WhenBoat.

**Your consumer rights are not affected.** Nothing in these terms excludes or limits any right or liability that cannot be excluded or limited under the law that applies to you.

## The public API

The WhenBoat API (`api.whenboat.com`) serves read-only timetable data. No key is required.

- Use it for any lawful purpose, including in your own apps, subject to the data licenses below.
- Respect the `Cache-Control` and `ETag` headers, and don't poll realtime faster than the `realtime.pollSeconds` value in the manifest.
- Don't overload or disrupt the service. We may rate-limit, block abusive traffic, change the API with notice in the manifest's `apiVersion`, or discontinue it.
- Keep each operator's attribution, as the manifest's `operators` gives it ("Timetable data from San Francisco Bay Ferry."), wherever you display its data.
- The API comes with no warranty and no uptime commitment.
- Data marked `synthetic: true` is demo data and must never be presented as a real timetable. Production never serves it.

## Data licenses

Upstream terms apply to the data WhenBoat redistributes:

- **San Francisco Bay Ferry timetable (GTFS)**: reported by the [Mobility Database](https://mobilitydatabase.org/) as licensed under the [Open Data Commons Attribution License](https://opendatacommons.org/licenses/by/) (ODC-By). Attribution: "Timetable data from San Francisco Bay Ferry."
- **Golden Gate Ferry timetable (GTFS)**: published by the Golden Gate Bridge, Highway and Transportation District. WhenBoat uses only its ferry routes and credits it: "Timetable data from Golden Gate Ferry."
- **Angel Island Tiburon Ferry and Treasure Island Ferry schedules**: copied by hand from the schedules each operator posts on its website (`https://angelislandferry.com/schedule` and `https://www.tisf.com/ferry`; neither publishes a timetable feed), without changing any times. Attribution: "Timetable data from Angel Island Tiburon Ferry." and "Timetable data from Treasure Island Ferry."
- **San Francisco Bay Ferry service alerts**: from 511 SF Bay. Attribution: "Data provided by [511.org](https://511.org)." WhenBoat doesn't use 511's live predictions.

## Android end-user license

This section applies to the WhenBoat and Woodstock by WhenBoat apps for Android, however you obtained them. "The app" below means whichever of them you use.

1. **License.** We grant you a personal, non-exclusive, non-transferable, revocable license to install and use the app on Android devices you own or control, for your own use.
2. **Restrictions.** You may not sell, rent or sublicense the app; remove notices; or reverse engineer it except where the law allows you to despite this restriction. Open-source components are licensed under their own terms (Settings → Open-source licenses), and nothing here limits your rights under those licenses.
3. **Google Play.** If you got the app from Google Play, Google Play's terms also apply. Google is not responsible for the app or its support.
4. **Updates.** Updates may be installed through your app store and are covered by this license.
5. **Termination.** This license ends if you breach it. You can end it at any time by uninstalling the app.
6. The "Schedules can be wrong" and "No warranty" sections above apply to the app.

## Apple apps

The WhenBoat apps for iPhone, iPad, Mac and Apple Watch, and Woodstock by WhenBoat for iPhone and iPad, are licensed under Apple's [Licensed Application End User License Agreement](https://www.apple.com/legal/internet-services/itunes/dev/stdeula/) (the Standard EULA). The "Schedules can be wrong" section above describes how the app's data works.

## Changes

We may update these terms. We will change the "Last updated" date and, for significant changes, say so on this page. Continuing to use WhenBoat after a change means you accept the updated terms.

## Governing law and contact

These terms are governed by the laws of the State of California, without regard to its conflict-of-laws rules. Any dispute about them will be heard in the state or federal courts located in Alameda County, California. Nothing here takes away a protection that the mandatory consumer law of the place where you live gives you.

Questions: [hello@whenboat.com](mailto:hello@whenboat.com).
