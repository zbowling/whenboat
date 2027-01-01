---
layout: ../layouts/Legal.astro
title: Privacy
description: What WhenBoat and Woodstock by WhenBoat keep on your device, what they send, and how to turn things off.
lastUpdated: "December 31, 2026"
---

WhenBoat tells you when to leave for the ferry. It does that on your device, from a timetable it downloads. There is no account and no server-side profile of you. A few optional things are kept on a server: the beta sign-up on whenboat.com, a list of email addresses kept apart from the apps ([Beta sign-up](#beta-sign-up-whenboatcom)); [route alerts](#route-alerts-optional), if you turn them on; and what you choose to share to [help improve WhenBoat](#helping-improve-whenboat-optional). This page covers the WhenBoat website (whenboat.com), the web departure board (whenboat.app), the WhenBoat apps for iPhone, iPad, Mac, Apple Watch and Android, and Woodstock by WhenBoat, the Oakland Alameda Water Shuttle app for iPhone, iPad and Android. It also covers WhenBoat in AI assistants and the `whenboat` command. Where it says "WhenBoat" or "the apps", it means Woodstock too, except where [Woodstock by WhenBoat](#woodstock-by-whenboat) below says otherwise.

This policy is published by Zac Bowling, PO Box 994, 1415 Webster St, Alameda, CA 94501. Contact: [hello@whenboat.com](mailto:hello@whenboat.com).

Want the details of how data is used? WhenBoat is open source, and anyone can [check the code](https://github.com/zbowling/whenboat).

## The short version

- Your times to the terminal, the trips WhenBoat remembers, your reminders and your preferences stay on your device.
- Route alerts are off unless you turn them on. While they are on, a notification token or ID and the routes you picked leave your device ([Route alerts](#route-alerts-optional)).
- WhenBoat downloads timetables and, when available, live updates from the WhenBoat API, which runs on Cloudflare. Like any web request, these reveal your IP address to Cloudflare.
- WhenBoat sends nothing about how you use it unless you choose to share it, and never from riders the app store says are under 18 ([Helping improve WhenBoat](#helping-improve-whenboat-optional)).
- If you sign up for the beta on whenboat.com, WhenBoat keeps your email address to send you the beta links, and updates only if you ask ([Beta sign-up](#beta-sign-up-whenboatcom)). It is never linked to how you use the apps.
- No ads, and no advertising or tracking SDKs. Location is optional: WhenBoat asks once when you set it up, and only if you tap **Use my location**. Your location stays on your device unless you turn on [More exact times](#when-a-feature-needs-your-location).

## What stays on your device

These are stored only on your device (in the apps' local storage, or in your browser's `localStorage` for this site). They are not uploaded to WhenBoat:

- **Your timing**: your pace, the minutes you like to arrive early, how you get to the terminal (walk, bike, drive, or bus or another way), and the minutes you chose for a terminal.
- **Trips WhenBoat remembers**: which terminals you travel between and roughly when, so it can pick your next trip for you. [Trips WhenBoat remembers](#trips-whenboat-remembers) below says exactly what is kept, for how long, and how to forget it.
- **Commutes saved in an earlier version**: WhenBoat no longer uses saved commutes. It moved your minutes to each terminal into your timing, and it keeps the old copy on your device, unused, for one more release before deleting it.
- **Stopwatch samples** (apps, from an earlier version): WhenBoat no longer has a stopwatch. Timings you recorded before stay on the device, unused, for one more release, and are then deleted.
- **Reminders**: one-off "Remind me to leave" alerts. The apps' routine heads-up before your commutes was retired with saved commutes: it is never scheduled any more, and the old switch is kept unused for one more release, then deleted.
- **Preferences**: 12- or 24-hour clock, the last route you viewed, whether **Use my location** is on, and the map app you chose for directions, if you chose one (iPhone, iPad and this site). Never your position.
- **Language**: the language you picked, if you picked one. On this site it is kept in your browser's `localStorage`. On iPhone, iPad and Mac it is your device's own per-app language setting, which the system keeps on the device with the app's settings. On Android 13 and later it is Android's per-app language setting, kept by the system; on Android 10 to 12 the app keeps it itself, in a private preference on the device. Reset puts the website and the Android app back to your device's language.
- **Cached timetables**: the timetable files and the latest live-update file, so the board works offline.
- **Parking**: the latest list of parking prices and spaces, so it still shows offline (WhenBoat only).
- **Service notices**: the latest list of notices for your region, so a notice still shows offline, and the notices you dismissed (their public ids, at most 50).

Share links contain only the two terminals (`/?from=…&to=…`). A link to a boat contains the boat's name and, if you share an arrival, the stop and its scheduled time. They never include your times, your location, the trips WhenBoat remembers or any other preference.

### Backups

- **iPhone, iPad, Mac, Apple Watch**: your settings (including your pace, the minutes you arrive early, how you get to the terminal and the minutes you chose) and reminders can be included in iCloud or device backups, according to your Apple backup settings, and so can the list of notices you dismissed. A reminder set while a location estimate is shown keeps only its minutes, never your position, and is backed up like any other reminder. The downloaded timetable cache and the cached notices are excluded from backups; they are downloaded again when needed.
- **Android**: Android Auto Backup can include your settings (including your pace, the minutes you arrive early, how you get to the terminal, the minutes you chose, your alert sound and, from an earlier version, the unused heads-up choice), according to your Google backup settings. Reminders you have set, the downloaded timetable cache and service notices are excluded; they belong to this device.
- **The trips WhenBoat remembers are never backed up**, on any device: the remembered trips, a trip you picked yourself and the record that WhenBoat asked about location stay on the one device. The same goes for the trip the apps hand to your widgets and your own Apple Watch.
- **Website**: browser storage is not backed up by WhenBoat. Your browser's own sync features, if any, apply.

### Places you save (WhenBoat only)

Your saved places stay on your device. To time the way to one, WhenBoat may send its location to our server ([When a feature needs your location](#when-a-feature-needs-your-location)).

### Notifications

App reminders are scheduled by your device's operating system. Nothing about your reminders leaves the device. (The apps' routine heads-up before your commutes was retired with saved commutes; the website never had one.) While a reminder is set, or after you tap **Show on Lock Screen**, the WhenBoat apps (not Woodstock) can also show its leave-by time, ferry, arrival time and route on your Lock Screen: a Live Activity on iPhone, and a live countdown notification on Android, which Android shows even if your Lock Screen hides notification contents. After you tap **On my way**, they show how long you have to get to the terminal and, if you use your location, whether you're on track for the boat (see [Your location](#your-location-optional)). Your device draws these from what is already on it; nothing is sent. You can turn them off in your device's settings. On the website, "Remind me to leave" works only while the page is open; it uses a timer in the page, and it shows a system notification only if you had already allowed notifications for this site. The website never asks for notification permission.

## Your location (optional)

WhenBoat can find your closest terminal and work out when you need to leave, from wherever you are. This is off until you say so: WhenBoat asks once when you set it up, and nothing happens unless you tap **Use my location**. Afterwards it is a switch, **Use my location**, in Settings, in the WhenBoat and Woodstock apps for iPhone, iPad and Android and on the web departure board (whenboat.app). The Mac and Apple Watch apps, widgets and the Lock Screen never read your location, and the WhenBoat website (whenboat.com) never asks for it.

- **When WhenBoat asks.** Only when you tap **Use my location** (at setup, in Settings, or on the web board under the route), turn that switch on, or choose **Closest to me**, and only for access while you use WhenBoat, never "Always". Allowing it once is enough. After that, it checks your position only while WhenBoat is open on your screen, one reading at a time: when you open it or pull to refresh, and now and then while it stays open. On the web board, it checks only while the board is open in front of you and your browser already allows it. It never runs in the background or takes a reading for a widget or a reminder, with one exception you start yourself, below. Your widgets do show the trip and minutes WhenBoat last picked for you, and that pick may have used your location (see [Trips WhenBoat remembers](#trips-whenboat-remembers)).
- **On my way (WhenBoat on iPhone and Android only).** When you tap **On my way** for a boat, and only then, WhenBoat follows your location while you head to the terminal, including when the app is in the background, to tell you on your Lock Screen whether you're on track for that boat, might make it, or can't make it in time. It asks for no new permission: still only while-in-use access, never "Always", and only with **Use my location** on and Precise Location allowed. Your device shows that it's in use (the location indicator, and the Live Activity or the trip notification) the whole time. It stops by itself when you reach the terminal, when the boat leaves, after 90 minutes, or when you tap **Stop**. Your position stays in memory on your device and is never saved or sent. What your Lock Screen shows (for example `Can't walk to the 5:20 ferry in time`) names the boat, never where you are; your device's operating system may keep that text for a few hours after the trip, like any notification, and may show it on a paired watch or in your car.
- **What it's used for.** To find the terminal you're closest to, to pick the trip you most likely want from there, to estimate how long it takes you to walk, bike or drive to the terminal, to show about how far you are from it in a straight line on the main screen, and, during a trip you start with **On my way**, whether you'll make your boat.
- **Your location stays on your device unless you turn on [More exact times](#when-a-feature-needs-your-location).** The position is used on your device to look up a travel-time table made from OpenStreetMap data. The apps carry this table inside them. The web board downloads it from whenboat.app (`/data/sfbay-travel.deflate`) whether or not the switch is on, because its directions button uses the terminal locations in it too ([Directions](#directions)); it is the same file for everyone, and your browser may keep it in its ordinary cache for up to a day. Your position is kept only in memory and is gone when WhenBoat closes, or when you close or reload the page. Unless you turn on [More exact times](#when-a-feature-needs-your-location), WhenBoat never saves your coordinates or sends them anywhere. It never puts them in a backup or a link.
- **What it does keep.** Which terminal you were nearest and about how many minutes away you were, with the trip you looked at. That is described under [Trips WhenBoat remembers](#trips-whenboat-remembers), and it never leaves your device.
- **Your device's location service.** To work out where you are, your phone, computer or browser may use its own location service (for example Apple's, Google's or Microsoft's), which can contact its own servers under its own terms. WhenBoat can't see or control that.
- **A reminder keeps only minutes.** A reminder you set while an estimate is shown keeps the minutes the estimate suggested, never your position. It is stored and backed up like any reminder ([Backups](#backups)) until it's done or you reset WhenBoat, and the WhenBoat apps' Lock Screen countdown shows its leave time. Together with the reminder's time, those minutes hint at how far from the terminal you were.
- **An approximate location gives no estimate.** If WhenBoat gets only an approximate location (Precise Location off on iPhone or iPad, approximate location on Android, or the rough position many desktop computers give), it's too rough for an estimate, so WhenBoat keeps using your usual time.
- **To turn it off,** switch off **Use my location** in Settings, or turn off location for WhenBoat in your device's settings (on the web, block location for this site in your browser). Reset turns the switch off too. WhenBoat then goes back to your usual time to the terminal. Turning it off keeps the trips WhenBoat remembers; **Forget my trips** removes those.

## When a feature needs your location

We avoid sending your location, or the places you search for or set, whenever your device can do the work itself. When a feature needs our server, such as timing your way to the ferry, we send only what that feature needs and use it only for that.

- We don't store it, except for a limited time to diagnose a problem, and only if you opt in.
- We never link it to you or to any other data about you.
- We don't share it with any third party. Cloudflare runs our servers, so requests pass through it. On iPhone, iPad and Mac, some maps come from Apple, which sees the area you look at.

Sending where you are is your choice: WhenBoat asks once, and you can change your mind in Settings under **More exact times**. Your device may keep recent answers so it doesn't have to ask again, and turning the switch off deletes them.

## AI assistants

You can ask WhenBoat through an AI assistant, or with the `whenboat` command on your computer. We get the details needed to answer, such as your route and when you want to travel, and use them only for that.

- We don't store them or link them to you, and there is no account.
- We don't share them with any third party. Cloudflare runs our servers, so requests pass through it.
- Your assistant comes from another company. It decides what to send us, and its own privacy policy covers your conversation.

## Trips WhenBoat remembers

So that it can show the trip you most likely want without being asked, WhenBoat remembers the trips you look at. This works with location off too.

- **What is kept, for each trip:** the two terminals, the day, the times you looked and the time of the boat you were shown (each rounded to 15 minutes), and whether you picked the trip yourself. With **Use my location** on, also the terminal you were nearest and the estimate you were given: its minutes and whether it was a walk, a bike ride or a drive. Never coordinates, an address, a distance or a route.
- **A trip you pick yourself** is kept on its own, with the terminal you were at when you picked it, until two hours after you last look at it. Then it is erased.
- **For how long:** 8 weeks, and then each trip is dropped.
- **Where:** only on the one device (in the apps' local storage, or your browser's `localStorage` on the web board), outside backups. It is never sent to WhenBoat or anyone else, and it is never part of a link.
- **In the apps,** the next trip WhenBoat picks from these is also shown on your widgets and sent to your own paired Apple Watch, and nowhere else.
- **To see it or forget it:** Settings shows the whole list in words under **Trips WhenBoat remembers**, and **Forget my trips** erases it, along with a trip you picked. Reset erases it too.

## What is sent over the network

### Timetable and live updates

The web board and the apps download from the WhenBoat API (`api.whenboat.com`), which runs on Cloudflare Workers:

- the timetable version and coverage (manifest),
- the list of terminals,
- timetable files for upcoming days,
- parking prices and spaces at some terminals (WhenBoat only, and never in the background; the same list for everyone, whether or not you drive),
- live updates, when available for your region, and service notices for your region (the same list for everyone; your device picks the ones for your route).

The apps also refresh this data in the background so the answer is current when you look: on iPhone, iPad and Apple Watch the system decides when, typically a few times a day; on Android the system schedules it a few times a day. These background requests are the same as the ones above.

These requests are the same for everyone. They contain no account, no identifiers and nothing from your settings. As with any internet request, Cloudflare processes ordinary request metadata to deliver the response: your IP address, the time, the address requested, and your browser or app's user agent. Request logging (Cloudflare Workers Logs) is turned off in WhenBoat's production configuration. If that changes, this page will say so first, with how long the logs are kept.

The website and the web board are also served by Cloudflare, with the same kind of request metadata. If nothing saved in your browser covers today and the WhenBoat API can't be reached (or hasn't answered within two seconds), the board downloads the timetable built into it (`/data/sfbay-snapshot.deflate`) from whenboat.app itself. It is the same file for everyone, and it is read in your browser without being saved. The WhenBoat home page (whenboat.com) downloads the same timetable file from whenboat.com itself (`/data/sfbay-snapshot.deflate`) each time you open it, for the small working clock at the top of the page. It is read in your browser and not saved by WhenBoat, though your browser may keep it in its ordinary cache for up to a day.

### Route alerts (optional)

Route alerts tell you when a ferry operator or WhenBoat posts a notice about routes you pick. They are off until you turn them on in Settings.

- **iPhone, iPad and Mac:** while they are on, WhenBoat's server keeps a notification token for your device, which app it is for, the routes you picked and the date of the last update. Apple delivers the alerts. WhenBoat deletes this when you turn route alerts off, or 60 days after your device last renewed it.
- **Android:** Google delivers the alerts through Firebase Cloud Messaging. Google keeps a random ID for the app on your phone and the routes you picked. WhenBoat keeps no record of your phone.
- Neither includes your name, location, trip times or reminders.
- If your app store tells WhenBoat you are under 13, route alerts are off.

### Directions

**Directions.** If you tap the directions button, WhenBoat opens the map app you chose (Apple Maps, Google Maps or Waze; on Android, your maps app; on the web, Apple's or Google's site or app) with the terminal's location and how you're getting there. WhenBoat sends nothing itself and never passes on where you are; the map app works out the route from your position under its own privacy policy. Your choice of map app is stored only on your device.

### Helping improve WhenBoat (optional)

WhenBoat sends none of this unless you choose to share it. You can share our recommended set, share nothing, or pick for yourself, and change your mind any time in Settings.

- **Crash reports.** If WhenBoat crashes, Firebase Crashlytics, a Google service, receives what the app was doing when it failed, your device model and system version, and random IDs for this install. The IDs show whether crashes come from one device or many. We don't use them to work out who you are. Google keeps them with the reports for 90 days, then begins deleting them. WhenBoat never adds your location, routes, terminals or times.
- **Feature counts.** Once a day at most for each feature, the app tells WhenBoat that the feature was used, with the app version and whether it is iPhone, iPad, Mac or Android. There is no ID, so counts can't be tied to you. The features are opening the app (also counted once a month), On my way, reminders, route alerts, the widget, Live boats, the full timetable, directions and use of location. Routes and terminals are never in it. WhenBoat keeps each count, with the time it arrived, for about three months, and monthly totals after that.
- **Rough distance.** When you tap **On my way**, WhenBoat receives the terminal you are heading to and a rough distance to it, such as "1 to 2 miles". Your device works out the distance, and your location is never sent. There is no ID, and WhenBoat keeps only monthly totals.

WhenBoat doesn't store your IP address with any of this or work out where you are from it. The recommended set is all three, or as many of them as your app has. If we want to add a new kind of data, we ask you first.

The websites share none of this. If an earlier version stored a route-count setting on your device, this version ignores it, and it deletes any record that earlier version kept of counts it sent.

## Beta sign-up (whenboat.com)

whenboat.com has a form to join the apps' beta, which gets new versions before the app stores do. If you use it, WhenBoat keeps a short list so it can email you the beta links. This is the one place WhenBoat stores your email address. It is about the beta sign-up, never about how you use WhenBoat: the apps and the web board still have no account, and the list is never joined with anything from them.

- **What is kept:** your email address, when you signed up, the platforms you ticked (iPhone & iPad, Mac, Android), whether you ticked **Email me occasional updates**, a random code for your unsubscribe link, when the welcome email was sent, and when you unsubscribed, if you do. Nothing else: not your IP address, your browser, the page you came from or where you are.
- **Why:** to email you the TestFlight links when you sign up (and again only if you sign up again at least a day later), and, only if you ticked **Email me occasional updates** (it starts unticked), an occasional note about the beta, such as when the Android app is ready. Never advertising, and the list is never sold or shared.
- **Where and who:** in a database on WhenBoat's Cloudflare account (Cloudflare D1), and the emails are sent by Cloudflare Email Service. Cloudflare already hosts the site, so no other company gets your address. When you send the form, Cloudflare sees your IP address, as with any request; WhenBoat uses it only to limit how many sign-ups can come from one place in a minute, and doesn't store or log it.
- **Unsubscribe:** every email has an unsubscribe link, and your mail app's own unsubscribe button works too. After that, WhenBoat sends you nothing more, even if the form is sent again with your address: anyone can type an address into it, so it never undoes an unsubscribe and never turns updates on once they are off. To rejoin, or to start updates, email [hello@whenboat.com](mailto:hello@whenboat.com).
- **Delete:** email [hello@whenboat.com](mailto:hello@whenboat.com) and WhenBoat deletes your address from the list. The whole list is deleted when the beta no longer needs it.
- **TestFlight** is Apple's service: joining a beta through it is covered by Apple's own terms and privacy policy.

## What WhenBoat does not do

- No advertising, and no data sold or shared for advertising.
- No advertising or tracking SDKs. Crash reports, feature counts and rough distance are sent only if you choose to share them ([Helping improve WhenBoat](#helping-improve-whenboat-optional)).
- No cookies on the website.
- No location unless you turn it on. WhenBoat asks once when you set it up, and only if you tap **Use my location**; it uses your location while WhenBoat is open and during a trip you start with **On my way** ([Your location (optional)](#your-location-optional)). Your location stays on your device unless you turn on [More exact times](#when-a-feature-needs-your-location). Without it, the time to the terminal is the minutes you choose. With it, the straight-line distance from your position to the terminal is worked out only on your device, to look up the travel-time table and to show how far you are from the terminal on the main screen (for example `You · 0.6 mi away`). It is never saved, and it is sent only as a rough range, such as "1 to 2 miles", if you choose to share [rough distance](#helping-improve-whenboat-optional).

## Woodstock by WhenBoat

Woodstock by WhenBoat is a separate, smaller app for the Oakland Alameda Water Shuttle, for iPhone, iPad and Android. It is built from the same code as the WhenBoat apps and follows everything on this page. The differences:

- **It keeps less.** Woodstock never had a stopwatch or a routine heads-up. On your device it keeps your timing, your minutes to each dock, the trips it remembers between its two docks ([Trips WhenBoat remembers](#trips-whenboat-remembers)), your reminders and your preferences, with the same backup rules as the WhenBoat app on that device ([Backups](#backups)).
- **It sends the same requests.** Its [route alerts](#route-alerts-optional) are the same optional switch, for its one route. Woodstock downloads the same timetable, live updates and service notices from the WhenBoat API ([What is sent over the network](#what-is-sent-over-the-network)), in the same way. It offers the same choice to share crash reports and feature counts ([Helping improve WhenBoat](#helping-improve-whenboat-optional)), and has no rough distance.
- **Location is the same optional switch.** **Use my location** is off until you turn it on, and [Your location (optional)](#your-location-optional) applies as written, to the dock instead of the terminal. Woodstock's widgets never take a reading of your location; like WhenBoat's, they show the side and minutes the app last picked for you, which may have used it.
- **Outside the app** it shows your reminders and its Home Screen widgets (on iPhone, Lock Screen widgets too), drawn by your device from what is already on it. It has no Live Activity and no live countdown notification.
- **Its data is its own.** WhenBoat and Woodstock keep their data separately on your device. Settings → Reset in Woodstock removes Woodstock's data, as described under [Your choices and rights](#your-choices-and-rights), and doesn't change WhenBoat's; deleting either app removes that app's data.

## Children

WhenBoat is for everyone and isn't directed at children. If your app store tells WhenBoat you are under 18, the app sends no crash reports, feature counts or distances. If it says you are under 13, route alerts are off too, and more exact times are never offered. Your age range stays on your device and isn't saved. WhenBoat never asks for your birthday.

## Your choices and rights

- **Route alerts**: turn them off in Settings, and what WhenBoat's server or Google keeps for them is deleted.
- **Sharing**: change or stop it any time in Settings → Help improve WhenBoat. Feature counts and rough distances carry no ID, so there is nothing to find or delete for you afterwards.
- **Apps**: Settings → Reset turns route alerts and sharing off, and removes your timing, the trips WhenBoat remembers, preferences, reminders, cached timetables and service notices. Deleting the app removes them too.
- **Website**: Settings → "Reset WhenBoat on this device", or clear this site's data in your browser.
- **Only the remembered trips**: Settings → Trips WhenBoat remembers → **Forget my trips**, in the apps and on the web board.

WhenBoat has no accounts and keeps no profile of you on a server; the only data about you it keeps on a server is the beta sign-up list, if you joined it ([Beta sign-up](#beta-sign-up-whenboatcom)), and an Apple device's notification token and routes, if you turned on [route alerts](#route-alerts-optional). Your settings, the trips WhenBoat remembers and your reminders are kept on your device, and your settings and reminders in your own device backups if you use them ([Backups](#backups)). The steps above delete them from the device, and so does deleting the app. If you turn on **Use my location**, your position is used only on your device unless you also turn on [More exact times](#when-a-feature-needs-your-location). For any question or request about your privacy, email [hello@whenboat.com](mailto:hello@whenboat.com).

## Changes to this policy

If this policy changes, we will update the "Last updated" date above and describe significant changes on this page. WhenBoat will not start sending anything this page doesn't describe, until this page has been updated to describe it.

## Contact

Questions about privacy: [hello@whenboat.com](mailto:hello@whenboat.com).
