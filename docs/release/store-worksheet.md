# Store submission worksheet

The store copy and privacy answers for WhenBoat (iPhone, iPad, Apple Watch
and Mac) and Woodstock by WhenBoat. The App Store text below is the copy
submitted for 1.0 (build 3, `cad2aaa`); whether the live listings carry
exactly this copy isn't recorded ([../state.md](../state.md) has what is
live). Every answer matches
[../privacy/inventory.md](../privacy/inventory.md). The Google Play copy is
a draft. Woodstock by
WhenBoat, a separate store app, is at the end:
[Woodstock by WhenBoat](#woodstock-by-whenboat).

If build 4 is submitted instead, this copy needs a pass first: build 4
estimates a bike ride (`walk or drive` in the description, and "No bike
estimates" below, stop being true) and adds the journey line
(`You · 0.6 mi away`) on the main screen ([../state.md](../state.md)).

**Other languages:** the listing text (English, Spanish,
Chinese Traditional and Simplified, Vietnamese and, on Play only,
Filipino) is in [store-listing/](store-listing/README.md), one JSON per
app and locale, checked by `listing-check.mjs`. The privacy and age
answers below still apply. The review notes are in
[App Review notes for 1.4](#app-review-notes-for-14).

The Quest debug study includes Meta Spatial SDK and hand tracking.
The release flavors omit both. Check the input and SDK disclosures before
distributing a build that contains the study.

## App Review notes for 1.4

The full notes for each App Store version. The copies under
[Listing copy](#listing-copy) are the 1.0 text.

### WhenBoat, iOS (3948/4000)

```text
No account, sign-in or demo login is needed: everything works on first launch. No in-app purchases.

SEE THE MAIN FEATURE
1. Open WhenBoat. The first screen asks "Where are you leaving from?". Tap "Pick a terminal myself" and choose San Francisco Ferry Building.
2. The main screen answers, for example "Leave here in 12 min", with the boat's arrival, then a table of the next boats. Tap a terminal to change the trip.
Times are Pacific Time. After the last boat of the day it shows tomorrow's first boats.

REMIND ME TO LEAVE
Tap "Remind me to leave" (for another boat, tap it in the list first), then "Set leave alert", and allow notifications. 5 minutes before the leave time (or at it, if less is left) the device plays a boat horn ("Quiet" is silent). To hear it soon, raise the travel time until "Alert at" is a minute away. It's local; the app can be closed.

LIVE ACTIVITIES (iPHONE AND iPAD)
A leave alert also starts a Live Activity counting down to the leave time. "Show on Lock Screen" there starts one without an alert. "Stop" on it, or "Remove from Lock Screen" in the app, ends it. Local updates only.

ON MY WAY, AND WHY THERE IS A BACKGROUND LOCATION MODE
For a boat leaving within 90 minutes, the main screen (and the leave alert) offers "On my way". The Live Activity then shows "You have 14 min" to reach the terminal and, with location on, whether the rider will make it. From late evening to early morning no boat is that close, so it isn't offered. Far from the Bay Area location still runs, but "on track" needs a nearby terminal. On iPad it is a countdown without location, though the shared Info.plist declares the mode.
The "location" background mode is for this one feature only:
• A trip starts only from the rider's tap in the app. No widget, Siri intent, notification or background task can start one.
• During it, location keeps updating while the phone is locked, in a CLBackgroundActivitySession, so iOS shows its location indicator.
• It stops at the terminal, when the boat departs, or 90 minutes after the start, and at once on "Stop" or when the activity is dismissed.
• While Using only, never Always. It needs "Use my location" on and Precise Location.
The "fetch" mode only refreshes public data and widgets.

LOCATION, PLAINLY
• Optional, asked when the rider taps "Use my location". Without it, the rider picks a terminal and sets their own minutes.
• Used to find the closest terminal, pick the likely trip and estimate the walk, bike ride or drive from a built-in table. Outside On my way, read only while the app is on screen.
• "More exact times" is off until the rider says yes. It sends the position, rounded to about 50 m, to our server to time the way. The server doesn't keep it; the device keeps those points up to 30 days. The exact position is never saved, logged or sent.
• Trip memory keeps only which terminal was nearest and how many minutes away, on the device.

WHAT ELSE IS SENT
• A pin the rider sets to leave from: its position, rounded to about 50 m, to time the way. Our server doesn't keep it.
• Settings > Route alerts, off until turned on: our server keeps the push token and the routes picked, to send service notices. Turning it off deletes both.
• "Help improve WhenBoat?" asks about crash reports (Firebase Crashlytics), feature counts and a rough distance to the terminal when On my way starts. Nothing is sent before a yes. No tracking, no ads.
Other requests to our server fetch public ferry data and map files.

LIVE BOATS
This tab shows where San Francisco Bay Ferry's and Golden Gate Ferry's boats are, in 3D or on Apple Maps. Positions load only while it is open. Late at night there may be none.

DATA
Timetables are the ferry operators' public feeds and posted schedules, built in and refreshed from api.whenboat.com. Travel estimates use OpenStreetMap data (ODbL). WhenBoat isn't affiliated with or endorsed by any operator. A delay never adds time to a leave time.
```

### WhenBoat, macOS (3980/4000)

```text
No account, no sign-in and no demo login are needed: everything works on first launch. There are no in-app purchases.

WHENBOAT ON THE MAC LIVES IN THE MENU BAR
After launch there's no Dock icon and no window yet. Look for the small boat icon in the menu bar, at the top right of the screen.
1. Click the boat, then "Open WhenBoat". On a first launch the window asks "Where do you catch the boat?": choose any terminal, such as San Francisco Ferry Building.
2. The window shows the answer, for example "Leave here in 12 min", the boat it's for and its arrival, beside the full timetable with each boat's leave time and arrival. Clicking the boat in the menu bar shows the same answer in a small window, and when there's a boat to leave for, the menu bar shows a short countdown next to the boat, such as "12 min" or "Leave 5:00".
3. Right-click the boat for Settings. "Show in Dock" makes WhenBoat a regular app with a Dock icon and a window at launch.
Times are Pacific Time (the app says so on a Mac in another zone). After the last boat of the day it shows tomorrow's first boats.

REMIND ME TO LEAVE
Click "Remind me to leave". For another boat, click it in the list or in Full Timetable (⌘T) first. Click "Set leave alert" and allow notifications. 5 minutes before the leave time (or at it, if less is left) macOS shows a notification with a short boat-horn sound, a real recording ("Quiet" gives a silent one). To see it soon, raise the travel time until "Alert at" is a minute or two from now.

WIDGETS
Desktop and Notification Center widgets are in the widget gallery under WhenBoat.

LOCATION
The Mac app never asks for location and never uses it. The location purpose string and background modes in the app's shared Info.plist apply only to iPhone and iPad, and the Mac sandbox has no location entitlement. Apart from a pin and the two options below, our server gets only requests for public ferry data and map files.

LEAVING FROM AND ARRIVE BY (NEW)
1. Click "Set where you're leaving from". Choose walk, bike, drive or "Custom time", then "Drop a pin on the map" (Apple Maps), click a spot and "Use this pin".
2. Click "Set arrive by time" set "Be there by" and click "Done". WhenBoat picks the boat, says when to leave and when you'd arrive. If none gets there in time it says "Can't make 9:00 AM" and the soonest arrival.
A pin is a place the rider picks, not the Mac's location. Its position, rounded to about 50 m, goes to our server to work out the walk, bike ride and drive, and isn't kept. Saved places stay on the Mac. Without a connection the map is off, and the rider can pick the minutes.

ROUTE ALERTS AND SHARING (NEW, BOTH OFF UNTIL TURNED ON)
• Settings > Route alerts: the rider picks routes and allows notifications. Our server then keeps the push token and those routes, and sends service notices about them. Turning it off deletes both.
• "Help improve WhenBoat?" asks about crash reports (Firebase Crashlytics) and feature counts. Nothing is sent before a yes; it can change in Settings. No tracking, no ads.

LIVE BOATS
This view shows where San Francisco Bay Ferry's and Golden Gate Ferry's boats are, in 3D (Macs with Apple silicon) or on Apple Maps, and in a list. A boat can be shared as a picture and a link. Positions load from our server only while it is open. They never change a leave time. Late at night there may be none. Zoomed in, the 3D map downloads finer map models from our server.

DATA
Timetables are the public GTFS feeds of San Francisco Bay Ferry and Golden Gate Ferry and the posted schedules of Angel Island Tiburon Ferry and Treasure Island Ferry. A copy is built into the app, and it refreshes from our own server (api.whenboat.com). WhenBoat is independent and isn't affiliated with or endorsed by any operator; the app says so in Settings. A delay never adds time. A suspension notice stops the countdown. How full a San Francisco Bay Ferry boat usually is comes from past passenger counts; Dec 24 to Jan 1 shows none.
```

### Woodstock, iOS (3512/4000)

```text
No account, no sign-in and no demo login are needed: everything works on first launch. There are no in-app purchases.

Woodstock by WhenBoat is a small companion to WhenBoat for one route only: the Oakland–Alameda Water Shuttle, between Alameda Landing and Jack London Square. Woodstock is the name of the shuttle's boat.

SEE THE MAIN FEATURE (ABOUT 10 SECONDS)
1. Open Woodstock. The first screen asks "Which side are you on?". Tap "I'll pick" to go straight to the main screen, or "Use my location" to let the app find the closer dock.
2. The main screen shows when to leave for the next boat, for example "Leave here in 12 min", then a table of the boats after it. Switch direction with "Towards Oakland" and "Towards Alameda".
Times are Pacific Time. The shuttle doesn't run on Mondays or on December 25: on those days the app says "No boats today" with the next boat, and "Full timetable" lists the next day's boats.

REMIND ME TO LEAVE
Tap "Remind me to leave". For another boat, tap it in the list or in "Full timetable" first. Tap "Set leave alert" and allow notifications. 5 minutes before the leave time (or at it, if less is left) the phone plays a short boat horn, a real recording ("Quiet" gives a silent alert). To hear it soon, raise the travel time until "Alert at" is a minute or two from now. It's a local notification, so it works with the app closed.

LOCATION, PLAINLY
• Optional. Asked only when the rider taps "Use my location" (first launch or Settings), While Using the App only. Declining is fine: the rider picks the direction and sets their own minutes.
• Used to tell which dock is closer and to estimate the walk, bike ride or drive there from a travel-time table built into the app.
• With location in use, a row of icons picks walk, bike, drive or a custom time. The choice is remembered for each dock, on the device. Nothing about it is sent.
• Read only while the app is on screen. Woodstock has no background location mode, no Live Activity and no On my way. Its only background mode, "fetch", refreshes the public timetable and widgets.
• "More exact times" is off until the rider says yes. It sends the position, rounded to about 50 m, to our server to time the way. The server doesn't keep it; the device keeps those points up to 30 days. The exact position is never saved, logged or sent.
• Trip memory keeps only which dock was nearest and how many minutes away, on the device.

WHAT ELSE IS SENT, ONCE THE RIDER TURNS IT ON
• Settings > Route alerts: our server keeps the push token and the shuttle's route, to send service notices. Turning it off deletes both.
• "Help improve WhenBoat?" asks about crash reports (Firebase Crashlytics) and feature counts. Nothing is sent before a yes. No tracking, no ads.
Other requests to our server fetch public ferry data and map files.

LIVE BOATS
This tab shows where the shuttle is, between its two docks, in 3D or on Apple Maps, and in a list. Positions load from our server only while the tab is open. They never change a leave time. On those days, or outside service hours, the boat may not be shown.

DATA
The timetable is the public GTFS feed that San Francisco Bay Ferry publishes. A copy is built into the app, and it refreshes from our own server (api.whenboat.com). Travel-time estimates come from OpenStreetMap data (© OpenStreetMap contributors, ODbL), credited in the app. Woodstock by WhenBoat is independent and isn't affiliated with or endorsed by San Francisco Bay Ferry. A delay never adds time to a leave time.
```

## Listing copy

### Rules this copy follows

- **Limits** (counted by script, each field's count is next to it):
  subtitle 30, promotional text 170, description 4000, keywords 100, App
  Review notes 4000. A curly quote, the en dash, `•` and `⌘` count as one
  character each. The review notes use straight quotes and stay under 4000
  even if line breaks count twice.
- **Plain text.** Line breaks and `•` bullets, no markdown. Section lines
  in the descriptions are plain sentence-case lines.
- **Only what build 3 does.** No bike estimates (in progress), no live
  boat positions, delays or cancellations (511 realtime is off: the apps
  say `Timetable times only`), no Android, no web board (guideline
  2.3.10), no price words (2.3.7; the stores show the price).
- **Operators by name only.** San Francisco Bay Ferry and Golden Gate
  Ferry are named as the timetables' publishers, always with the
  not-affiliated line; no operator logo or colour in any screenshot.
  Keywords carry no operator names.
- **The two transcribed operators (draft, for the owner).**
  The 1.1 files in [store-listing/](store-listing/README.md) carry these
  lines in every language; the 1.0 listings don't. In each
  description's "Which ferries", after the Golden Gate Ferry line, add:

  ```
  Angel Island Tiburon Ferry: Tiburon (21 Main Street) to and from Angel Island.
  Treasure Island Ferry: the San Francisco Ferry Building to and from Treasure Island.
  ```

  Add both names to the not-affiliated line ("…San Francisco Bay Ferry,
  Golden Gate Ferry, Angel Island Tiburon Ferry, Treasure Island Ferry or
  any other ferry operator"). Where a description says the timetables are
  "the public GTFS feeds", add: "Angel Island Tiburon Ferry and Treasure
  Island Ferry publish no feed, so their posted schedules are copied by
  hand." Promotional text names all four operators, by short name: "San
  Francisco Bay, Golden Gate, Treasure Island and Angel Island ferries".
  The subtitle has no room for them and says "SF ferries".
- **Keywords** don't repeat the app name, the category or a word already in
  the name or subtitle (Apple indexes those already).
- Engine strings (`Leave in 12 min`, `Timetable expired`) are quoted
  verbatim.

### WhenBoat: App information (shared by iOS and macOS)

- **Name:** WhenBoat
- **Subtitle** (28/30): `When to leave for SF ferries`, the subtitle
  [../marketing/pitch.md](../marketing/pitch.md#4-store-text-drafts)
  recommends.
- **Category:** Travel (primary), Navigation (secondary). Owner to confirm.
- **Privacy policy:** `https://whenboat.com/privacy` (live since the
  cad2aaa deploy, with On my way). **Support:** `https://whenboat.com/support`.

### WhenBoat: iOS version (iPhone, iPad, Apple Watch)

- **Promotional text** (168/170):

```text
Not when the boat leaves. When you do. Leave and arrival times for each boat, a boat-horn alert, a Lock Screen countdown. San Francisco Bay Ferry and Golden Gate Ferry.
```

- **Description** (3277/4000):

```text
Not when the boat leaves. When you do.

WhenBoat is a calm little clock for people who take the ferry. Open it and the answer is waiting: “Leave in 12 min”, the boat it’s for, and when you’ll get to the other side. Under it are the next few boats, each with its own leave time and arrival, so you can wrap up now or stay for the next one, and tell someone when to pick you up.

It works out your trip
• If you let it use your location, it finds your closest terminal and the way you’re probably heading. It remembers the trips you take, on your device, so your way home shows up in the evening on its own.
• It estimates your walk or drive to the terminal. Driving? It counts parking and the walk from the lot, and says when the boarding line may be long.
• Set your pace: quick, about right, or a few more minutes. Add time to arrive early when the line gets long.
• Rather not share your location? Pick your terminal and say how long it takes you. Not your trip? One tap changes it.
• After the last boat of the day, it shows tomorrow’s first boats and when to leave for each, so you know when to set the alarm.

A friendly toot
• Remind me to leave plays a short boat horn at your leave time, a real recording. Or choose Quiet.
• Alerts are scheduled on your device, so they go off with the app closed and no signal.
• A Live Activity counts down on your Lock Screen and in the Dynamic Island.
• Heading out? Tap On my way. It shows how long you have to reach the terminal and, if you use your location on iPhone, whether you’re on track. If you won’t make it, it shows the next boat you can catch and when it arrives. It stops on its own.

Wherever you glance
• Home Screen and Lock Screen widgets
• A Control Center control: Remind me for the next boat
• Siri and Shortcuts: “When should I leave for my ferry in WhenBoat?”
• Apple Watch: the answer on your wrist and your watch face, and a tap when it’s time to go
• iPad: the clock beside the full timetable
• Mac: a tiny clock in the menu bar

Honest about time
• It rounds down, never up. A late boat never buys you extra time.
• It runs on the published timetable and says so. It doesn’t track boats or know about delays, so check the operator’s notices, especially in bad weather.
• The timetable is built in, so it answers from the first launch, even offline. If it ever runs out, WhenBoat says “Timetable expired” instead of guessing.

Private by design
• No account. No ads, no tracking, no analytics.
• Location is optional and stays on your device unless you turn on More exact times.
• Your trips, timing and alerts are never sent to WhenBoat.

Which ferries
San Francisco Bay Ferry: every route in its published timetable, including the San Francisco Ferry Building, Main Street and Seaplane Lagoon in Alameda, Oakland, Harbor Bay, South San Francisco, Richmond, Vallejo and Mare Island, plus the Oakland–Alameda Water Shuttle.
Golden Gate Ferry: the San Francisco Ferry Building to and from Larkspur, Sausalito, Tiburon and Angel Island.

WhenBoat is an independent project. It isn’t affiliated with or endorsed by San Francisco Bay Ferry, Golden Gate Ferry or any other ferry operator. Times come from the timetables the operators publish, and travel estimates use OpenStreetMap data. For service changes, the operator always has the final word.
```

- **Keywords** (100/100):

```text
commute,boat,timetable,schedule,San Francisco,Alameda,Oakland,Sausalito,Larkspur,Tiburon,Vallejo,bay
```

- **App Review notes** (3950/4000):

```text
No account, sign-in or demo login is needed: everything works on first launch. No in-app purchases.

SEE THE MAIN FEATURE
1. Open WhenBoat. The first screen asks "Where are you leaving from?". Tap "Pick a terminal myself" and choose San Francisco Ferry Building. ("Use my location" also works; far from the Bay Area it shows the same list.)
2. The main screen answers, for example "Leave in 12 min", with the boat's arrival, then the next boats, each with a leave time and an arrival. Tap the route to change the trip.
Times are Pacific Time (the app says so in another zone). After the last boat of the day it shows tomorrow's first boats.

REMIND ME TO LEAVE
1. Tap "Remind me to leave" under the answer. For another boat, tap it in the list or in "Full timetable" first: the answer then shows it. After the last boat of the day, tap one of tomorrow's boats.
2. Tap "Set leave alert" and allow notifications.
3. At the alert time the device plays a short boat horn, a real recording ("Quiet" is silent). To hear it soon, raise the travel time until "Alert at" is a minute or two away. It's a local notification; the app can be closed.
Also from Control Center and Siri: "Remind me for the next boat".

LIVE ACTIVITIES (iPHONE AND iPAD)
Setting a leave alert also starts a Live Activity on the Lock Screen (and in the Dynamic Island) counting down to the leave time. "Show on Lock Screen" in the same sheet starts one without an alert. Local updates only, no push server.

ON MY WAY, AND WHY THERE IS A BACKGROUND LOCATION MODE
For a boat leaving within 90 minutes, the reminder sheet (and the leave alert's "On my way" action) offers "On my way". The Live Activity then shows "You have 14 min" to reach the terminal and, with location on, whether the rider will make it (if not, the next boat they can catch). Outside service hours (late evening to early morning, Pacific Time) there is no boat within 90 minutes, so On my way isn't offered. Far from the Bay Area, location still runs during a trip (the indicator shows), but on track or not only means something near the terminals.
On iPad, On my way is a countdown only. Location runs on iPhone only, though the shared Info.plist declares the location mode.
WhenBoat declares the "location" background mode for this one feature only:
• A trip starts only from the rider's tap in the app (the notification action opens the app first). No widget, Siri intent, notification or background task can start one.
• During the trip, location keeps updating while the phone is locked, in a CLBackgroundActivitySession, so iOS shows its location indicator throughout.
• It stops on its own at the terminal, when the boat departs, or 90 minutes after the start, and at once on "Stop" (in the app or the Dynamic Island) or when the Live Activity is dismissed.
• While Using only, never Always. It needs "Use my location" on and Precise Location. Without location, On my way is a plain countdown.
The "fetch" mode only refreshes the public timetable and widgets.

LOCATION, PLAINLY
• Optional and While Using only, asked when the rider taps "Use my location". Without it, the rider picks a terminal and sets their own minutes.
• Used to find the closest terminal, pick the likely trip and estimate the walk or drive from a built-in travel-time table. No map or routing service.
• Outside On my way, location is read only while the app is on screen.
• Coordinates stay in memory and are never saved, logged or sent. Trip memory keeps only which terminal was nearest and how many minutes away, on the device. The only network requests fetch the public timetable.

DATA
Timetables are the public GTFS feeds of San Francisco Bay Ferry and Golden Gate Ferry, built in and refreshed from our server, api.whenboat.com, which serves only that data. Travel estimates use OpenStreetMap data (ODbL). WhenBoat isn't affiliated with or endorsed by either operator. Timetable times only: no live boat positions, delays or cancellations.
```

### WhenBoat: macOS version

The Mac version has its own localization in the same app record. Its copy
drops what the Mac doesn't do (location, the Live Activity, On my way) and
leads with the menu bar clock.

- **Promotional text** (170/170):

```text
A tiny ferry clock in your menu bar: “12 min” until it’s time to go. Click for the next boats with leave and arrival times. San Francisco Bay Ferry and Golden Gate Ferry.
```

- **Description** (2505/4000):

```text
Not when the boat leaves. When you do.

WhenBoat is a calm little ferry clock that lives in your Mac’s menu bar. Next to the time it shows a short countdown, like “12 min” or “Leave 5:00”. Click it for the whole answer: the boat it’s for, when you’ll get to the other side, and the next few boats, each with its own leave time and arrival. At the end of the workday you can see at a glance whether to wrap up now or stay for the next one.

On your Mac
• A tiny clock in the menu bar that counts down to your leave time
• Open WhenBoat for a window with the clock beside the full timetable
• Widgets for the desktop and Notification Center
• Remind me to leave: a notification with a short boat horn at your leave time, a real recording. Or choose Quiet.
• Keyboard shortcuts: ⌘D switches direction, ⌘T opens the full timetable
• Prefer a regular app? Turn on Show in Dock.

Your trip, your timing
• Pick your terminal and say how long it takes you to get there. Add time to arrive early when the line gets long.
• Not your trip? One click changes it.
• After the last boat of the day, it shows tomorrow’s first boats and when to leave for each.

Also on iPhone, iPad and Apple Watch
The same answer, with widgets, a Lock Screen countdown and alerts that work offline.

Honest about time
• It rounds down, never up. A late boat never buys you extra time.
• It runs on the published timetable and says so. It doesn’t track boats or know about delays, so check the operator’s notices, especially in bad weather.
• The timetable is built in, so it answers from the first launch, even offline. If it ever runs out, WhenBoat says “Timetable expired” instead of guessing.

Private by design
• No account. No ads, no tracking, no analytics.
• On the Mac, WhenBoat never asks for your location.
• Your trips, timing and alerts are never sent to WhenBoat.

Which ferries
San Francisco Bay Ferry: every route in its published timetable, including the San Francisco Ferry Building, Main Street and Seaplane Lagoon in Alameda, Oakland, Harbor Bay, South San Francisco, Richmond, Vallejo and Mare Island, plus the Oakland–Alameda Water Shuttle.
Golden Gate Ferry: the San Francisco Ferry Building to and from Larkspur, Sausalito, Tiburon and Angel Island.

WhenBoat is an independent project. It isn’t affiliated with or endorsed by San Francisco Bay Ferry, Golden Gate Ferry or any other ferry operator. Times come from the timetables the operators publish. For service changes, the operator always has the final word.
```

- **Keywords** (97/100):

```text
menu bar,commute,boat,timetable,schedule,San Francisco,Alameda,Oakland,Sausalito,Larkspur,Tiburon
```

- **App Review notes** (2422/4000):

```text
No account, no sign-in and no demo login are needed: everything works on first launch. There are no in-app purchases.

WHENBOAT ON THE MAC LIVES IN THE MENU BAR
After launch there's no Dock icon and no window yet. Look for the small boat icon in the menu bar, at the top right of the screen.
1. Click the boat, then "Open WhenBoat". On a first launch the window asks "Where do you catch the boat?": choose any terminal, such as San Francisco Ferry Building.
2. The window shows the answer, for example "Leave in 12 min", the boat it's for and its arrival, beside the full timetable with each boat's leave time and arrival. Clicking the boat in the menu bar shows the same answer in a small window, and when there's a boat to leave for, the menu bar shows a short countdown next to the boat, such as "12 min" or "Leave 5:00".
3. Right-click the boat for Settings. "Show in Dock" makes WhenBoat a regular app with a Dock icon and a window at launch.
Times are Pacific Time (the app says so on a Mac in another zone). After the last boat of the day it shows tomorrow's first boats.

REMIND ME TO LEAVE
Click "Remind me to leave". For another boat, click it in the list or in Full Timetable (⌘T) first: the answer then shows it. After the last boat of the day, click one of tomorrow's boats. Click "Set leave alert" and allow notifications. At the alert time macOS shows a notification with a short boat-horn sound, a real recording ("Quiet" gives a silent one). To see it soon, raise the travel time until "Alert at" is a minute or two from now.

WIDGETS
Desktop and Notification Center widgets are in the widget gallery under WhenBoat.

LOCATION
The Mac app never asks for location and never uses it. There's no Live Activity and no On my way on the Mac. The location purpose string and background modes in the app's shared Info.plist apply only to iPhone and iPad, and the Mac sandbox has no location entitlement. The app sends no analytics and no user data; its only network requests download the public timetable.

DATA
Timetables are the public GTFS feeds that San Francisco Bay Ferry and Golden Gate Ferry publish. A copy is built into the app, and it refreshes from our own server (api.whenboat.com), which serves only that public timetable. WhenBoat is independent and isn't affiliated with or endorsed by either operator; the app says so in Settings. It shows timetable times only: no live boat positions, delays or cancellations.
```

### Screenshots

The App Store sets were shot on 2026-12-07 on the real bundled timetable
(`synthetic: false`, no Demo marker), on new simulators deleted after the
run, and kept outside git (owner-only upload). Each image is RGB with no
alpha. None shows Android, an operator logo or another app.

| Set | Files | Size |
|---|---|---|
| WhenBoat iPhone 6.9" | `01-leave-in-14-min`, `02-lock-screen-on-my-way`, `03-remind-me-boat-horn`, `04-golden-gate-larkspur-timetable`, `05-dark-mode-reminder-set` | 1320×2868 |
| WhenBoat iPad 13" | `01-leave-in-with-timetable`, `02-remind-me-boat-horn` (the sheet at its top), `03-golden-gate-larkspur`, `04-dark-mode` | 2064×2752 |
| WhenBoat Apple Watch Ultra | `01-sf-to-alameda-seaplane`, `02-golden-gate-larkspur-last-boat`, `03-sf-to-vallejo` | 422×514 |
| WhenBoat Mac | `01-menu-bar-countdown`, `02-clock-beside-timetable`, `03-dark-mode-plan-ahead` | 2880×1800 |
| Woodstock iPhone 6.9" | `01-towards-oakland-leave-in-12-min`, `02-towards-alameda`, `03-reminder-set-boat-horn`, `04-full-timetable-connections`, `05-dark-mode` | 1320×2868 |
| Woodstock iPad 13" | `01-towards-oakland-with-timetable`, `02-towards-alameda`, `03-dark-mode` | 2064×2752 |

How they were made, and what to know:

- **iPad** runs full screen (Settings → Multitasking & Gestures → Full
  Screen Apps), so no window-resize corner shows. Woodstock's iPad shots
  still show the iPadOS home indicator at the bottom edge, as every
  full-screen iPad app does.
- **The iPhone Lock Screen can't show Tue Dec 8.** The simulator draws the
  Lock Screen date from a status-bar override as if the year were 2000
  (`Fri Dec 8`, or `Sat Jan 1` for a bare time), whatever year is given.
  `02-lock-screen-on-my-way` was therefore shot on the real clock with no
  time override: Mon Dec 7, 7:46 PM, On my way for the 8:10 PM San
  Francisco → Alameda Seaplane boat (`You have 23:54`, the 9:05 as the
  next one). It's a real date, and the shot shows no other.
- The iPad status bar does draw `Tue Dec 8` when the battery and network
  flags go in one `status_bar override` call and `--time
  2026-12-08T09:41:00.000-08:00` goes in a second call on its own.
- **Mac** shots are the app's own window, menu-bar window and menu-bar
  label, rendered in-process by a temporary hook (no Screen Recording
  permission, nothing else from the desktop), at 2× on a plain backdrop.
  The menu-bar strip and its clock (`Tue Dec 8 4:33 PM`, the app's pinned
  instant) were drawn around the real label. The hook isn't committed.
- `03-remind-me-boat-horn` (iPhone) shows the sheet before the alert is
  set, so `On my way` fits at the foot with nothing cut off.
- Woodstock's iPhone `03` and iPad set leave out the reminder sheet: its
  summary line shows the feed's terminal names (see the build 4 bug
  below).
- Don't upload the old `dynamic-island-compact` and
  `dynamic-island-expanded` extras (mostly a stock Home Screen, `Mon 7`
  against the app's Tue Dec 8). `golden-gate-larkspur-main` is an optional
  swap for iPhone `04`; its status bar shows the location arrow.
- **For the owner, the next build after 4:** the main screen gains the
  `Getting there` mode row in the route whenever location is in use
  (precise), and `Not walking?` is gone
  ([../design/mode-picker.md](../design/mode-picker.md)). Shots taken
  without location in use are unchanged. Any main-screen shot taken with
  location in use (`golden-gate-larkspur-main` at least; which of the
  others had it on isn't recorded) no longer matches a build with the row:
  reshoot it, or leave it out, before submitting that build. Nothing new is
  collected or asked, so the privacy answers stay.
- **For the owner, 1.1:** `Walk or drive` is removed, so the row has four
  icons (walk, bike, drive, bus), and the choice is remembered per
  departure terminal. The 1.1 copy in
  [store-listing/](store-listing/README.md) lists the four and says so in
  every language (`listing-check.mjs` rejects `Walk or drive` and its
  translations). Any shot of the row with five icons must be replaced
  before 1.1 is submitted.

The dev captures in `docs/screenshots/{ios,ipad,watch,mac,web}` are a
different thing: mostly demo data at Mon 2026-12-07 16:48 PT, and some are
stale ([../testing.md](../testing.md#screenshots)).

### Bug for build 4: Woodstock's reminder names the feed's terminals

Found while shooting: in Woodstock the reminder sheet's summary reads
`Alameda Bohol Circle → Jack London Water Shuttle`, while the rest of the
screen says `Alameda Landing → Jack London Square`. The engine builds the
summary and the notification body from the terminals' `shortName`
(`ReminderPlanner.summary` and `ReminderPlanner.body` in WhenBoatKit `Reminders.swift`), so the leave
alert's text has the same names. Fix it from the spec: a fixture case for
Woodstock's reminder words in `service/fixtures/build.mjs`, then Swift,
Kotlin and TypeScript. Not fixed in build 3.

**Built 2026-12-09 (branch `store-app-fixes`), owner to approve the
approach:** both apps plan the reminder on the board named as the screen
names it (Woodstock's dock labels as the terminals' short names), so the
summary and the notification read `Alameda Landing → Jack London Square`
in every language. This isn't the route above: no fixture case and no
engine change. The engine's templates and fixtures are unchanged; they
fill `{from}` and `{to}` with the board's short names, which is now the
board the app shows. The spec route (the engine knowing a terminal's
display label, pinned by a fixture) would replace this app-side naming. Once approved, reshoot Woodstock's
`03-reminder` on both platforms.

## Apple: App Privacy ("nutrition label")

From 1.3.0, everything below is off until the rider turns it on. Builds
before it send nothing, and the label on the store describes the version on
the store: change it when the first version with these is released. For every
row, *Used for tracking* is **No** and *Linked to the user* is **No**.

| Comes with | Data type | Purpose | WhenBoat | Woodstock |
|---|---|---|---|---|
| Route alerts, and a crash report's install ID | Identifiers: Device ID | App Functionality | Yes | Yes |
| Route alerts (the routes picked) | Other Data: Other Data Types | App Functionality | Yes | Yes |
| Crash reports | Diagnostics: Crash Data | App Functionality | Yes | Yes |
| Crash reports (device model, system version) | Diagnostics: Other Diagnostic Data | App Functionality | Yes | Yes |
| Feature counts | Usage Data: Product Interaction | Analytics | Yes | Yes |
| Rough distance | Location: Coarse Location | Analytics | Yes | No |

From the same version, both apps' listings say `No account. No ads, no
tracking. Nothing shared unless you choose to.` in every language, in place of
`no analytics`, and the [review notes](#app-review-notes-for-14) say what is
sent.

Both stores' answers assume Workers Logs stays off
([checklist.md](checklist.md#policy-decisions), Log retention).

- Privacy manifest: `apple/WhenBoat/Resources/PrivacyInfo.xcprivacy`, with
  copies in each extension.
- Background location (since build 3): WhenBoat's Info.plist has
  `UIBackgroundModes` `location` (with `fetch`) for On my way, which follows
  location with When In Use access while a trip the rider started runs
  (a Live Activity shows the whole time). App Review asks for a
  justification of the background mode; the reviewer notes should say
  how to start a trip. Woodstock has `fetch` only.
- Required-reason APIs: UserDefaults (CA92.1, 1C8F.1).
- EULA: Apple's Standard EULA. No custom EULA.
- Export compliance: `ITSAppUsesNonExemptEncryption = NO`. It uses only
  standard HTTPS.

### Checked against build 3 (cad2aaa, 2026-12-07)

**Data Not Collected is still right; nothing in the label changes.** Data
processed only on the device isn't "collected" for the label, and nothing
about the rider leaves it:

- **Network.** The only requests are GETs from `SyncEngine`
  (WhenBoatKit `Sync.swift`) for region-wide public data: the manifest,
  the terminals list, day files, the realtime link and `/alerts`. They
  carry only `Accept` and `If-None-Match`: no rider data, IDs, location
  or settings.
- **Telemetry.** `Telemetry.available` is false, so nothing is posted;
  launch removes any old markers. There is no other POST.
- **Location.** CoreLocation is used only in `CoreLocationProvider.swift`
  (iOS). A fix leaves it as plain numbers for in-memory code and is never
  logged, stored or sent. On my way (WhenBoat, iPhone only) reads
  location through a `CLBackgroundActivitySession` into `LiveTripSession`,
  in memory; the Live Activity names the boat, never a position.
- **Live Activities** are local (`pushType: nil`): no push token exists.
  Leave alerts are local notifications.
- **No third-party SDKs**, no MapKit, geocoder or routing service. Travel
  estimates come from the bundled OpenStreetMap-derived table.
- **On the device.** Trip memory and the pick live in a file excluded
  from backup; settings and reminders are in UserDefaults (the device
  backup is Apple's, not ours). The phone-to-watch settings sync is
  WatchConnectivity between the rider's own devices.
- **Server.** Production Workers Logs are off for the API and ingest
  (`observability.enabled: false` in the production env of
  `service/wrangler.api.jsonc` and `service/wrangler.ingest.jsonc`).

### Directions to the terminal (1.1, build 6, for the owner: no change)

Built 2026-12-08 ([directions.md](../design/directions.md#privacy)), in no
submitted build yet. **Data Not Collected still holds**, for the owner to
confirm before 1.1 (build 6) is submitted: a tap hands the map app the rider picked
the FROM terminal's public coordinates, the way of getting there and (Apple
Maps) the terminal's name; WhenBoat sends nothing itself and never passes a
position. MapKit is now used for that hand-off only
(`MKMapItem.openInMaps`, in `DirectionsOpener`; no map, geocoder or routing
in the app). Info.plist (WhenBoat and Woodstock) declares
`LSApplicationQueriesSchemes` `comgooglemaps`, `waze`: a declaration, not a
permission, so the app can list only installed map apps; the answer never
leaves the device. The choice (`directionsApp`) is stored in the settings
file on the device.

## Apple: Age rating

Every content descriptor **None**, and **No** for gambling, contests, loot
boxes, medical or treatment information, health or wellness topics,
unrestricted web access, user-generated content, messaging and chat,
advertising, parental controls and age assurance. Result: **4+**. The
same answers for Woodstock by WhenBoat.

- Unrestricted web access is No: the only links (privacy policy, terms,
  an advisory's operator notice, the OpenStreetMap copyright page) open in
  the system browser. There's no in-app browser.
- Shared location is No (`sharedLocation` false): location is never shown to
  other people. The device's position (only with
  `More exact times` on, rounded to about 50 m) and a pin a rider sets are
  sent to WhenBoat to time the trip, and not kept.

## Google Play: Data safety

| Section | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes**, from 1.3.0: the rows below. Update the form before a build with them reaches any track, closed testing included. |
| Encrypted in transit | Yes (HTTPS in production) |
| Users can request deletion | Yes. Turning Route alerts off deletes what is kept for them, and riders can write to hello@whenboat.com. |
| Independent security review | No |

Every row is collected, not shared, and optional. Only the precise
location rows are processed ephemerally: the service keeps neither the place
nor the answer
([privacy/inventory.md](../privacy/inventory.md)).

| Comes with | Data type | Purpose | WhenBoat | Woodstock |
|---|---|---|---|---|
| Route alerts | Device or other IDs | App functionality | Yes | Yes |
| Route alerts (the routes picked) | App activity: Other actions | App functionality | Yes | Yes |
| Crash reports | App info and performance: Crash logs | Analytics | Yes | Yes |
| Crash reports (device model, system version) | App info and performance: Diagnostics | Analytics | Yes | Yes |
| Crash reports (install ID) | Device or other IDs | Analytics | Yes | Yes |
| Feature counts | App activity: App interactions | Analytics | Yes | Yes |
| Rough distance | Location: Approximate location | Analytics | Yes | No |
| A place set with a pin (from 1.4.0) | Location: Precise location | App functionality | Yes | No |
| `More exact times` | Location: Precise location | App functionality | Yes | Yes |

- Permissions to justify:
  - `POST_NOTIFICATIONS`
  - `SCHEDULE_EXACT_ALARM`: leave alerts are rider-requested, time-critical
    alarms. Play's policy on exact-alarm use applies; the app falls back to
    inexact alarms and labels them honestly.
  - `POST_PROMOTED_NOTIFICATIONS` (Android 16+): the leave countdown asks
    to be shown as a Live Update (a status-bar chip). A normal permission
    granted at install; riders can turn Live Updates off per app.
  - `RECEIVE_BOOT_COMPLETED`
  - `ACCESS_NETWORK_STATE`: background refreshes wait for a network.
  - `INTERNET`
  - `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION`: optional, off by
    default; asked only when the rider taps `Use my location` (at setup, or
    Settings → Your timing), never at launch. A one-shot fix while
    the app is open estimates the walk, bike ride or drive to the terminal from a
    travel-time table bundled in the app. With `More exact times` on, the
    position is also sent, rounded to about 50 m, and the rounded point is
    kept on the device; otherwise it stays in memory. No
    `ACCESS_BACKGROUND_LOCATION` and no Play services location API (the
    platform `LocationManager`).
  - `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION` (WhenBoat only;
    Woodstock's manifest removes them): On my way's one `location`
    foreground service, `TripService`, started from the visible app by the
    rider's tap and ending at the trip's gate (departure, 90 minutes,
    arrival, Stop, the switch or grant going). Play's foreground service
    declaration for the `location` type applies (with a short video, still
    to make); check the form's exact wording in Play Console.
- **Precise location declaration** (Play Console → App content; Google's
  "Minimum Scope" policy for precise location, open from December 2026 and
  mandatory from 2027-01-27; check the form's exact wording and scope in
  Play Console). Draft answers for the owner:
  - Why precise: the feature estimates a walk of a few hundred metres to a
    specific ferry gate. Approximate location (about 3 km²) can't tell which
    side of the water the rider is on, so it never gives an estimate; the
    app keeps working with the rider's own minutes and says `Precise
    Location is off` in Settings.
  - Core or optional: optional; the app's core function (when to leave)
    works without any location.
  - Background: no background permission. On my way's foreground
    service runs only during a trip the rider starts (above), which
    Android treats as foreground access (check how the form words this).
  - Data use: the device's position is processed on the device and kept in
    memory only, unless the rider turns on `More exact times`. With it on,
    the app sends the position, rounded to about 50 m, to WhenBoat's service
    to time the trip. The service doesn't keep it; the app keeps the rounded
    position on the device for up to 30 days.
  - Alternative considered: `ACCESS_COARSE_LOCATION` only (decision 12 in
    travel-time.md chose coarse + fine), and the location button at
    targetSdk 37 (later).
- Data safety: the location permission adds the `More exact times` row and,
  in WhenBoat, the `Rough distance` row (a terminal and a range in miles,
  once the rider shares it). The app stores these from location, on the
  device and excluded from backup: an armed alert's minutes, the trip memory
  (the nearest terminal and the minutes away) and the trip picked from it, a
  too-far flag (a terminal, a way and a time), and the rounded points with
  their answers.
- Data safety with directions (1.1, build 6; no change): a tap starts an `ACTION_VIEW` intent that hands the system's maps
  app (or a browser) the FROM terminal's public coordinates and the way of
  getting there, never a position; the app stores nothing for it and adds
  no permission. A user-initiated hand-off of public data the rider expects
  to share ([directions.md](../design/directions.md#privacy)).
- Reviewer note to add (owner copy): "Location is optional; deny it and the
  app works with your own minutes."
- The leave countdown notification is public on the Lock Screen (a leave
  time isn't private). It shows nothing beyond the route, the leave-by time
  and the ferry, all from the device.

## Reviewer notes (both stores)

App Store: the **App Review notes** above, one per version (iOS and
macOS). Play: write its notes from the iOS ones when the Android app is
submitted, with Android's words (the live countdown notification, the
Quick Settings tile) and its foreground service in place of Apple's
background mode.

## Screenshot recipe

These are the dev captures. The store sets (every language, real
timetable, store sizes) come from the store screenshot scripts:
[ship-a-build.md section 7](ship-a-build.md#7-screenshots).

| Platform | Command |
|---|---|
| iPhone, iPad | `apple/scripts/run-ios.sh "iPhone 17 Pro"` (or an iPad), then `xcrun simctl io booted screenshot docs/screenshots/ios/main-light.png`. Add `-WBClock h24` or `-WBOpen reminder`, and switch appearance with `xcrun simctl ui booted appearance dark`. |
| Mac | Run the `WhenBoat` scheme with the arguments `-WBDemo YES -WBFixedNow 2026-12-07T16:48:00-08:00`, then `screencapture -l <windowid>` |
| Watch | `run-ios.sh` with a watch simulator paired. Launch the watch app with the same arguments. |
| Android | See `android/README.md` (adb extras `whenboat.demo` and `whenboat.fixedNow`). |
| Web | `cd web && npm run screenshots` |

## Woodstock by WhenBoat

A separate app in each store, built from the same code
([../design/woodstock.md](../design/woodstock.md)): the Oakland–Alameda
Water Shuttle only, as `Towards Oakland` and `Towards Alameda`, on iPhone,
iPad and Android phones. No watch, Mac, Live Activity, Live Update, Quick
Settings tile or app shortcuts. The App Store copy below is final for
the 1.0 submission; the Play copy is a draft.

### Identity

| | Apple | Google Play |
|---|---|---|
| App id | `com.whenboat.woodstock` (widgets `com.whenboat.woodstock.widgets`) | `com.whenboat.woodstock` |
| App Group | `group.com.whenboat.woodstock` | — |
| Store name | `Woodstock by WhenBoat` (21 characters) | the same |
| Home-screen name | `Woodstock` | `Woodstock` |
| Category | Travel (`LSApplicationCategoryType`); owner to confirm | Travel & Local; owner to confirm |
| Icon | generated, `apple/Woodstock/Resources/Assets.xcassets` | `android/store/woodstock/play-icon-512.png` (generated) |

The store name is "Woodstock by WhenBoat"; reserving it in both stores is
open ([checklist.md](checklist.md#data-sources-and-names)).
The name is the shuttle boat's, never a bird: no bird imagery anywhere,
and no operator logos or colours.

### Listing copy

Listing copy isn't engine text. The apps still say `ferry` in engine strings
(an open owner decision); the listing says `boat` and `shuttle`, with no
commute words ([woodstock.md](../design/woodstock.md#how-riders-use-it)).
"Woodstock" is the shuttle boat's name.

- **Subtitle (Apple)** (29/30): `Oakland–Alameda water shuttle`. It puts
  the route people search for next to a name that doesn't say it. The
  alternative is "When to leave for the shuttle" (29).
- **Short description (Play, ≤ 80):** "When to leave for the
  Oakland–Alameda Water Shuttle. Works offline, no account." (79)

- **Promotional text** (160/170):

```text
When to leave for the next boat on the Oakland–Alameda Water Shuttle, and the one after. One tap for your direction, and a boat-horn nudge when it’s time to go.
```

- **Description** (1435/4000):

```text
The Oakland–Alameda Water Shuttle is one small yellow boat, the Woodstock. So it gets its own little yellow app.

Woodstock answers one easy question: when do I head to the dock? Pick Towards Oakland or Towards Alameda and it shows “Leave in 12 min”, the boat it’s for, and the one after. Miss this one, and the next is right there.

• One tap for your direction, between Alameda Landing and Jack London Square.
• If you let it use your location, it tells which dock you’re closer to and estimates how long you’ll take to get there. Your location stays on your device unless you turn on More exact times.
• Remind me to leave plays a short boat horn at your leave time, a real recording. It goes off with the app closed and no signal.
• Home Screen and Lock Screen widgets show when to leave for the next boat.
• On iPad, the clock sits beside the full timetable.
• On a day with no boats, it says so plainly and shows the next one.
• The timetable is built in, so it works offline. It doesn’t track the boat or know about delays, and it rounds down, never up.
• No account. No ads, no tracking, no analytics.

Named after the shuttle’s boat. Woodstock by WhenBoat is an independent project from the makers of WhenBoat. It isn’t affiliated with or endorsed by San Francisco Bay Ferry or any ferry operator. Times come from the timetable San Francisco Bay Ferry publishes, and travel estimates use OpenStreetMap data. For service changes, check the operator’s notices.
```

- **Keywords** (93/100):

```text
ferry,boat,Jack London Square,Landing,estuary,timetable,schedule,next,leave,reminder,crossing
```

- **App Review notes** (2681/4000):

```text
No account, no sign-in and no demo login are needed: everything works on first launch. There are no in-app purchases.

Woodstock by WhenBoat is a small companion to WhenBoat for one route only: the Oakland–Alameda Water Shuttle, between Alameda Landing and Jack London Square. Woodstock is the name of the shuttle's boat.

SEE THE MAIN FEATURE (ABOUT 10 SECONDS)
1. Open Woodstock. The first screen asks "Which side are you on?". Tap "I'll pick" to go straight to the main screen, or "Use my location" to let the app find the closer dock.
2. The main screen shows when to leave for the next boat and the one after. Switch direction with "Towards Oakland" and "Towards Alameda".
Times are Pacific Time. The shuttle doesn't run on Mondays: on a Monday the app says "No boats today" with the next boat, and "Full timetable" lists the next day's boats.

REMIND ME TO LEAVE
Tap "Remind me to leave", or a boat in the list or in "Full timetable" (on a Monday or after the last boat of the day, use one of the next day's boats there). Tap "Set leave alert" and allow notifications. At the alert time the phone plays a short boat horn, a real recording ("Quiet" gives a silent alert). To hear it soon, raise the travel time until "Alert at" is a minute or two from now. It's a local notification, so it works with the app closed.

LOCATION, PLAINLY
• Optional. Asked only when the rider taps "Use my location" (first launch or Settings), While Using the App only. Declining is fine: the rider picks the direction and sets their own minutes.
• Used to tell which dock is closer and to estimate the walk or drive there from a travel-time table built into the app. No map or routing service is called.
• Read only while the app is on screen. Woodstock has no background location mode, no Live Activity and no On my way. Its only background mode, "fetch", refreshes the public timetable and widgets.
• Location never leaves the device. Coordinates stay in memory and are never saved, logged or sent. Trip memory keeps only which dock was nearest and how many minutes away, on the device. The app sends no analytics and no user data; its only network requests download the public timetable.

DATA
The timetable is the public GTFS feed that San Francisco Bay Ferry publishes. A copy is built into the app, and it refreshes from our own server (api.whenboat.com), which serves only that public timetable. Travel-time estimates come from OpenStreetMap data (© OpenStreetMap contributors, ODbL), credited in the app. Woodstock by WhenBoat is independent and isn't affiliated with or endorsed by San Francisco Bay Ferry. It shows timetable times only: no live boat position, delays or cancellations.
```

- **Privacy policy, support:** `https://whenboat.com/privacy` and
  `https://whenboat.com/support`, which name Woodstock.

### Privacy answers: the same as WhenBoat

Woodstock sends what WhenBoat does, less the rough distance: nothing until the
rider turns it on
([../privacy/inventory.md](../privacy/inventory.md#woodstock-by-whenboat)).
Use WhenBoat's answers, with these differences:

- **App Store privacy label:** as [Apple: App Privacy](#apple-app-privacy-nutrition-label):
  its Woodstock column. Age
  rating as [WhenBoat's](#apple-age-rating): 4+. Privacy manifests: `apple/Woodstock/Resources/PrivacyInfo.xcprivacy`
  and `apple/WoodstockWidgets/PrivacyInfo.xcprivacy`, as
  WhenBoat's, without Coarse Location. EULA, export compliance and
  required-reason APIs as WhenBoat.
- **Play Data safety:** as [Google Play: Data safety](#google-play-data-safety):
  its Woodstock column.
  Permissions to justify: WhenBoat's list **without**
  `POST_PROMOTED_NOTIFICATIONS` (no live countdown in Woodstock) and
  `FOREGROUND_SERVICE_LOCATION` (no On my way; its manifest removes it). Its
  merged release manifest asks for `POST_NOTIFICATIONS`,
  `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED`, `ACCESS_NETWORK_STATE`
  and `INTERNET`, plus `WAKE_LOCK` and `FOREGROUND_SERVICE` from the
  AndroidX libraries' manifests (WhenBoat's merged manifest has those two
  as well), and `ACCESS_COARSE_LOCATION` + `ACCESS_FINE_LOCATION` for the
  optional `Use my location` (the same justification and precise
  location declaration as WhenBoat, with "dock" for "terminal").

### Reviewer notes

App Store: the **App Review notes** in [Listing copy](#listing-copy-1).
Play: the same, when the Android app is submitted.

### Screenshots to shoot

Shoot on the production timetable with the clock pinned to a Tuesday
evening (as the dev captures: `-WBFixedNow 2026-12-08T17:04:00-08:00` on
Apple, the `whenboat.fixedNow` extra on Android), at the sizes App Store
Connect and Play Console require (the dev captures are iPhone
17, 6.3-inch; check whether a 6.9-inch set is needed). Shots taken in
demo mode show `Demo timetable` and can't be used as is.

| # | Screen | Dev capture to match |
|---|---|---|
| 1 | Main, light, Towards Oakland: `Leave in 12 min` | `docs/screenshots/woodstock/ios/main-light.png`, `android/main-light.png` |
| 2 | Main, dark | `ios/main-dark.png`, `android/main-dark.png` |
| 3 | Towards Alameda | `ios/towards-alameda.png`, `android/main-towards-alameda.png` |
| 4 | A leave alert set (`Reminder set · 5:16 PM`), or the sheet | `ios/reminder-armed.png`, `ios/reminder-sheet-armed.png`, `android/reminder-sheet-armed.png` |
| 5 | Home Screen widgets, small and medium | `ios/widgets-small-medium-home-light.png`, `android/widget-medium.png`, `android/widget-small.png` |
| 6 | Lock Screen accessory (Apple only) | `ios/lock-screen-rectangular.png` |
| 7 | Full timetable | `ios/timetable.png`, `android/timetable.png` |
| 8 | Monday: `No boats today` with Tuesday's first boats | `ios/monday-no-service.png`, `android/main-monday-no-service.png` |
| 9 | iPad, two columns, light and dark | `ios/ipad-light.png`, `ios/ipad-dark.png` |

The iOS captures use the real bundled timetable, except the widget, Lock
Screen and advisory shots (demo). The Android main, timetable and widget
captures are demo (`main-live-first-launch.png` and `widget-medium-live.png`
are on the real timetable). Recipes:
[../platforms/apple.md](../platforms/apple.md#woodstock-docsscreenshotswoodstockios)
and [../../android/README.md](../../android/README.md) (`installWoodstockDebug`,
then the `whenboat.demo` and `whenboat.fixedNow` extras on
`com.whenboat.woodstock`).
