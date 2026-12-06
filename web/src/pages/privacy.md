---
layout: ../layouts/Legal.astro
title: Privacy
description: What WhenBoat keeps on your device, what it sends, and how to turn things off.
lastUpdated: "December 6, 2026"
---

WhenBoat tells you when to leave for the ferry. It does that on your device, from a timetable it downloads. There is no account and no server-side profile of you. This page covers the WhenBoat website (whenboat.com), the web departure board (whenboat.app) and the WhenBoat apps for iPhone, iPad, Mac, Apple Watch and Android.

This policy is published by Zac Bowling, PO Box 994, 1415 Webster St, Alameda, CA. Contact: [hello@whenboat.com](mailto:hello@whenboat.com).

## The short version

- Your commutes, access times, reminders and preferences stay on your device.
- WhenBoat downloads timetables and, when available, live updates from the WhenBoat API, which runs on Cloudflare. Like any web request, these reveal your IP address to Cloudflare.
- WhenBoat can send an anonymous count of which terminal pair you used, at most once per pair per day. You can turn it off. On the web, it is never sent if your browser sends Global Privacy Control.
- No ads, no third-party analytics or tracking SDKs, no precise location, and no location permission.

## What stays on your device

These are stored only on your device (in the apps' local storage, or in your browser's `localStorage` for this site). They are not uploaded to WhenBoat:

- **Commutes**: your home and work terminals, commute days, morning and evening windows.
- **Access times**: the minutes you take to reach the terminal, your boarding margin, and how you get there (walk, bike, drive, transit). If you drive, whether those minutes include parking and the walk to the gate, and the extra minutes if they don't.
- **Place labels** such as "home" and "work".
- **Stopwatch samples** (apps): if you time your walk to the terminal, the timings stay on the device.
- **Reminders**: one-off "Remind me to leave" alerts. In the apps only, also the optional quiet heads-up before your routine commutes, which is off unless you turn it on.
- **Preferences**: 12- or 24-hour clock, the telemetry switch, the last route you viewed, and a manual direction flip.
- **Cached timetables**: the timetable files and the latest live-update file, so the board works offline.
- **Service notices**: the latest list of notices for your region, so a notice still shows offline, and the notices you dismissed (their public ids, at most 50).

Share links contain only the two terminals (`/?from=…&to=…`). They never include your access time, place names or any other preference.

### Backups

- **iPhone, iPad, Mac, Apple Watch**: your settings, commutes and reminders can be included in iCloud or device backups, according to your Apple backup settings, and so can the list of notices you dismissed. The downloaded timetable cache and the cached notices are excluded from backups; they are downloaded again when needed.
- **Android**: Android Auto Backup can include your settings and commutes (including your alert sound and heads-up choice), according to your Google backup settings. Reminders you have set, the downloaded timetable cache and service notices are excluded; they belong to this device.
- **Website**: browser storage is not backed up by WhenBoat. Your browser's own sync features, if any, apply.

### Notifications are local

App reminders, and the apps' optional heads-up before routine commutes (off by default; only on your commute days, inside your commute window, and never a second notification for a sailing you already set a reminder for), are scheduled by your device's operating system. There is no WhenBoat push-notification server, so nothing about your reminders leaves the device. The website has no routine heads-up. While a reminder is set, the apps can also show its leave-by time, ferry and route on your Lock Screen: a Live Activity on iPhone, and a live countdown notification on Android, which Android shows even if your Lock Screen hides notification contents. Your device draws these from what is already on it; nothing is sent. You can turn them off in your device's settings. On the website, "Remind me to leave" works only while the page is open; it uses a timer in the page, and it shows a system notification only if you had already allowed notifications for this site. The website never asks for notification permission.

## What is sent over the network

### Timetable and live updates

The web board and the apps download from the WhenBoat API (`api.whenboat.com`), which runs on Cloudflare Workers:

- the timetable version and coverage (manifest),
- the list of terminals,
- timetable files for upcoming days,
- live updates, when available for your region, and service notices for your region (the same list for everyone; your device picks the ones for your route).

The apps also refresh this data in the background so the answer is current when you look: on iPhone, iPad and Apple Watch the system decides when, typically a few times a day; on Android the system schedules it a few times a day. These background requests are the same as the ones above.

These requests are the same for everyone. They contain no account, no identifiers and nothing from your settings. As with any internet request, Cloudflare processes ordinary request metadata to deliver the response: your IP address, the time, the address requested, and your browser or app's user agent. Request logging (Cloudflare Workers Logs) is turned off by default in WhenBoat's production configuration. **[OWNER: if you enable Workers Logs, say so here and state the retention period.]**

The website and the web board are also served by Cloudflare, with the same kind of request metadata. If nothing saved in your browser covers today and the WhenBoat API can't be reached (or hasn't answered within two seconds), the board downloads the timetable built into it (`/data/sfbay-snapshot.deflate`) from whenboat.app itself. It is the same file for everyone, and it is read in your browser without being saved. The WhenBoat home page (whenboat.com) downloads the same timetable file from whenboat.com itself (`/data/sfbay-snapshot.deflate`) each time you open it, for the small working clock at the top of the page. It is read in your browser and not saved by WhenBoat, though your browser may keep it in its ordinary cache for up to a day.

### Anonymous route counts (telemetry)

To learn which routes people use, so we know where timetable quality matters most, WhenBoat can send a small anonymous count:

- **What**: the two terminals of a route (for example, San Francisco Ferry Building → Alameda Seaplane), the platform (`web`, `ios`, `android`, …), the app version, and whether you were viewing a saved commute, browsing, or setting a reminder.
- **How often**: at most once per terminal pair per day. The device remembers which pairs it has already counted today.
- **How it's sent on the website**: as a small web request with a JSON body. Because the API is on a different address from the website, your browser first sends a short permission check (a CORS "preflight") to the API. The check carries no count and nothing from your settings, only ordinary request metadata.
- **Coarse location**: Cloudflare's edge derives an approximate country, region and city from the request's IP address and attaches it to the count. Your IP address itself is not stored with the count. Your device's location is never used.
- **No identifiers**: no account, device ID, advertising ID, cookie or fingerprint. Counts can't be linked back to you or to each other.
- **Turning it off**: Settings → Privacy → "Share anonymous route counts". It stays off if you later reset WhenBoat on that device. On the web board, if your browser sends [Global Privacy Control](https://globalprivacycontrol.org/), nothing is sent whatever the switch says, and the API also discards any count that arrives with the `Sec-GPC: 1` header.

## What WhenBoat does not do

- No advertising, and no data sold or shared for advertising.
- No third-party analytics, crash-reporting or tracking SDKs.
- No cookies on the website.
- No precise location, and no request for location permission. Access times are minutes you type or time yourself; WhenBoat never measures distance from your position.

## Children

WhenBoat is a general-audience transit tool and is not directed at children under 13. It has no accounts and collects no personal information from anyone beyond what is described above.

## Your choices and deletion

- **Apps**: Settings → Reset removes your commutes, preferences, reminders, cached timetables and service notices (it keeps your choice about anonymous route counts). Deleting the app removes them too.
- **Website**: Settings → "Reset WhenBoat on this device", or clear this site's data in your browser.
- Route counts are anonymous and aggregated, so we cannot find or delete a particular person's counts. Turn telemetry off to stop sending them.

[OWNER: if the EU/UK GDPR or US state privacy laws apply to you as publisher, add the legal bases (for example, legitimate interests for service delivery and anonymous counts), the controller's details, international transfer safeguards for Cloudflare, and how to contact a supervisory authority.]

## Changes to this policy

If this policy changes, we will update the "Last updated" date above and describe significant changes on this page.

## Contact

Questions about privacy: [hello@whenboat.com](mailto:hello@whenboat.com).
