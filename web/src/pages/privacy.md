---
layout: ../layouts/Legal.astro
title: Privacy
description: What WhenBoat and Woodstock by WhenBoat keep on your device, what they send, and how to turn things off.
lastUpdated: "December 6, 2026"
---

WhenBoat tells you when to leave for the ferry. It does that on your device, from a timetable it downloads. There is no account and no server-side profile of you. This page covers the WhenBoat website (whenboat.com), the web departure board (whenboat.app), the WhenBoat apps for iPhone, iPad, Mac, Apple Watch and Android, and Woodstock by WhenBoat, the Oakland Alameda Water Shuttle app for iPhone, iPad and Android. Where it says "WhenBoat" or "the apps", it means Woodstock too, except where [Woodstock by WhenBoat](#woodstock-by-whenboat) below says otherwise.

This policy is published by Zac Bowling, PO Box 994, 1415 Webster St, Alameda, CA 94501. Contact: [hello@whenboat.com](mailto:hello@whenboat.com).

## The short version

- Your commutes, access times, reminders and preferences stay on your device.
- WhenBoat downloads timetables and, when available, live updates from the WhenBoat API, which runs on Cloudflare. Like any web request, these reveal your IP address to Cloudflare.
- This version of WhenBoat sends no usage counts or analytics of any kind. A future version may offer anonymous route counts that stay off unless you turn them on; this policy will say so before that version is released.
- No ads, and no third-party analytics or tracking SDKs. Location is optional: WhenBoat asks for it only if you turn on **Estimate from my location**, uses it on your device, and never sends or saves it.

## What stays on your device

These are stored only on your device (in the apps' local storage, or in your browser's `localStorage` for this site). They are not uploaded to WhenBoat:

- **Commutes**: your home and work terminals, commute days, morning and evening windows.
- **Access times**: the minutes you take to reach the terminal, your boarding margin, and how you get there (walk, bike, drive, transit). If you drive, whether those minutes include parking and the walk to the gate, and the extra minutes if they don't.
- **Place labels** such as "home" and "work".
- **Stopwatch samples** (apps): if you time your walk to the terminal, the timings stay on the device.
- **Reminders**: one-off "Remind me to leave" alerts. In the apps only, also the optional quiet heads-up before your routine commutes, which is off unless you turn it on.
- **Preferences**: 12- or 24-hour clock, the last route you viewed, a manual direction flip, and whether **Estimate from my location** is on, with how you get there when browsing (walk or drive) and, for a drive, your parking minutes. Never your position.
- **Cached timetables**: the timetable files and the latest live-update file, so the board works offline.
- **Service notices**: the latest list of notices for your region, so a notice still shows offline, and the notices you dismissed (their public ids, at most 50).

Share links contain only the two terminals (`/?from=…&to=…`). They never include your access time, place names or any other preference.

### Backups

- **iPhone, iPad, Mac, Apple Watch**: your settings, commutes and reminders can be included in iCloud or device backups, according to your Apple backup settings, and so can the list of notices you dismissed. A reminder set while a location estimate is shown keeps only its minutes, never your position, and is backed up like any other reminder. The downloaded timetable cache and the cached notices are excluded from backups; they are downloaded again when needed.
- **Android**: Android Auto Backup can include your settings and commutes (including your alert sound and heads-up choice), according to your Google backup settings. Reminders you have set, the downloaded timetable cache and service notices are excluded; they belong to this device.
- **Website**: browser storage is not backed up by WhenBoat. Your browser's own sync features, if any, apply.

### Notifications are local

App reminders, and the apps' optional heads-up before routine commutes (off by default; only on your commute days, inside your commute window, and never a second notification for a sailing you already set a reminder for), are scheduled by your device's operating system. There is no WhenBoat push-notification server, so nothing about your reminders leaves the device. The website has no routine heads-up. While a reminder is set, the WhenBoat apps (not Woodstock) can also show its leave-by time, ferry and route on your Lock Screen: a Live Activity on iPhone, and a live countdown notification on Android, which Android shows even if your Lock Screen hides notification contents. Your device draws these from what is already on it; nothing is sent. You can turn them off in your device's settings. On the website, "Remind me to leave" works only while the page is open; it uses a timer in the page, and it shows a system notification only if you had already allowed notifications for this site. The website never asks for notification permission.

## Your location (optional)

WhenBoat can estimate how long it takes you to walk or drive to the terminal from where you are. This is off until you turn on **Estimate from my location** in Settings, in the WhenBoat and Woodstock apps for iPhone, iPad and Android or on the web departure board (whenboat.app). The Mac and Apple Watch apps, widgets and the Lock Screen never use your location, and the WhenBoat website (whenboat.com) never asks for it.

- **When WhenBoat asks.** Only when you turn that switch on (on the web board, also when you tap **Use my location**), and only for access while you use WhenBoat, never "Always". After that, it checks your position only while WhenBoat is open on your screen, one reading at a time: when you open it or pull to refresh, and about once a minute while it stays open. On the web board, it checks only while the board is open in front of you and your browser already allows it. Never in the background, and never to update a widget, the Lock Screen or a reminder.
- **It stays on your device.** The position is used on your device to look up a travel-time table made from OpenStreetMap data. The apps carry this table inside them. The web board downloads it from whenboat.app (`/data/sfbay-travel.deflate`), only while the switch is on; it is the same file for everyone, and your browser may keep it in its ordinary cache for up to a day. Downloading it tells Cloudflare only that the switch is on. Your position is kept only in memory and is gone when WhenBoat closes, or when you close or reload the page. WhenBoat never saves it, puts it in a backup or a link, or sends it anywhere, and no request depends on where you are.
- **Your device's location service.** To work out where you are, your phone, computer or browser may use its own location service (for example Apple's, Google's or Microsoft's), which can contact its own servers under its own terms. WhenBoat can't see or control that.
- **A reminder keeps only minutes.** A reminder you set while an estimate is shown keeps the minutes the estimate suggested, never your position. It is stored and backed up like any reminder ([Backups](#backups)) until it's done or you reset WhenBoat, and the WhenBoat apps' Lock Screen countdown shows its leave time. Together with the reminder's time, those minutes hint at how far from the terminal you were.
- **An approximate location gives no estimate.** If WhenBoat gets only an approximate location (Precise Location off on iPhone or iPad, approximate location on Android, or the rough position many desktop computers give), it's too rough for an estimate, so WhenBoat keeps using your own minutes.
- **To turn it off,** switch off **Estimate from my location** in Settings, or turn off location for WhenBoat in your device's settings (on the web, block location for this site in your browser). Reset turns the switch off too. WhenBoat then goes back to your own minutes.

## What is sent over the network

### Timetable and live updates

The web board and the apps download from the WhenBoat API (`api.whenboat.com`), which runs on Cloudflare Workers:

- the timetable version and coverage (manifest),
- the list of terminals,
- timetable files for upcoming days,
- live updates, when available for your region, and service notices for your region (the same list for everyone; your device picks the ones for your route).

The apps also refresh this data in the background so the answer is current when you look: on iPhone, iPad and Apple Watch the system decides when, typically a few times a day; on Android the system schedules it a few times a day. These background requests are the same as the ones above.

These requests are the same for everyone. They contain no account, no identifiers and nothing from your settings. As with any internet request, Cloudflare processes ordinary request metadata to deliver the response: your IP address, the time, the address requested, and your browser or app's user agent. Request logging (Cloudflare Workers Logs) is turned off in WhenBoat's production configuration. If that changes, this page will say so first, with how long the logs are kept.

The website and the web board are also served by Cloudflare, with the same kind of request metadata. If nothing saved in your browser covers today and the WhenBoat API can't be reached (or hasn't answered within two seconds), the board downloads the timetable built into it (`/data/sfbay-snapshot.deflate`) from whenboat.app itself. It is the same file for everyone, and it is read in your browser without being saved. The WhenBoat home page (whenboat.com) downloads the same timetable file from whenboat.com itself (`/data/sfbay-snapshot.deflate`) each time you open it, for the small working clock at the top of the page. It is read in your browser and not saved by WhenBoat, though your browser may keep it in its ordinary cache for up to a day.

### No usage counts

The apps and the website send nothing else. In particular, this version of WhenBoat sends no anonymous route counts (which routes people view) and no other usage data. If an earlier version stored a route-count setting on your device, this version ignores it, and it deletes any record that earlier version kept of counts it sent.

A future version may offer anonymous route counts as an option. It would be off unless you turn it on, it would never include an identifier, the count would never use your device's location, and on the web it would respect [Global Privacy Control](https://globalprivacycontrol.org/). Before any version that can send them is released, this policy will describe exactly what is sent, and the app or site will let you choose.

## What WhenBoat does not do

- No advertising, and no data sold or shared for advertising.
- No third-party analytics, crash-reporting or tracking SDKs, and no usage analytics of our own in this version.
- No cookies on the website.
- No location unless you turn it on. WhenBoat asks for your location only if you turn on **Estimate from my location**, uses it only while WhenBoat is open, and never sends or saves it. Without it, access times are minutes you type or time yourself. With it, the straight-line distance from your position to the terminal is worked out only on your device, to look up the travel-time table, and is never shown, saved or sent.

## Woodstock by WhenBoat

Woodstock by WhenBoat is a separate, smaller app for the Oakland Alameda Water Shuttle, for iPhone, iPad and Android. It is built from the same code as the WhenBoat apps and follows everything on this page. The differences:

- **It keeps less.** Woodstock has no commutes, place labels, stopwatch or routine heads-up. On your device it keeps the direction you last chose, your minutes to each dock, your reminders and your preferences, with the same backup rules as the WhenBoat app on that device ([Backups](#backups)).
- **It sends the same requests and nothing more.** Woodstock downloads the same timetable, live updates and service notices from the WhenBoat API ([What is sent over the network](#what-is-sent-over-the-network)), in the same way. It sends no usage counts.
- **Location is the same optional switch.** **Estimate from my location** is off until you turn it on, and [Your location (optional)](#your-location-optional) applies as written, to the dock instead of the terminal. Woodstock's widgets never use your location.
- **Outside the app** it shows your reminders and its Home Screen widgets (on iPhone, Lock Screen widgets too), drawn by your device from what is already on it. It has no Live Activity and no live countdown notification.
- **Its data is its own.** WhenBoat and Woodstock keep their data separately on your device. Settings → Reset in Woodstock removes Woodstock's data, as described under [Your choices and rights](#your-choices-and-rights), and doesn't change WhenBoat's; deleting either app removes that app's data.

## Children

WhenBoat is a general-audience transit tool and is not directed at children under 13. It has no accounts and collects no personal information from anyone beyond what is described above.

## Your choices and rights

- **Apps**: Settings → Reset removes your commutes, preferences, reminders, cached timetables and service notices. Deleting the app removes them too.
- **Website**: Settings → "Reset WhenBoat on this device", or clear this site's data in your browser.

WhenBoat has no accounts and keeps no profile of you on a server. Your settings, commutes and reminders are kept on your device, and in your own device backups if you use them ([Backups](#backups)). The steps above delete them from the device, and so does deleting the app. If you turn on **Estimate from my location**, your position is used only on your device and is never saved or sent. For any question or request about your privacy, email [hello@whenboat.com](mailto:hello@whenboat.com).

## Changes to this policy

If this policy changes, we will update the "Last updated" date above and describe significant changes on this page. WhenBoat will not start sending anything this page doesn't describe, such as the route counts a future version may offer, until this page has been updated to describe it.

## Contact

Questions about privacy: [hello@whenboat.com](mailto:hello@whenboat.com).
