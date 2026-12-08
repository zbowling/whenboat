# Store submission worksheet

**Draft. The owner reviews and submits; nothing here has been submitted.**
Every answer below matches the shipped feature set and
[../privacy/inventory.md](../privacy/inventory.md). Woodstock by WhenBoat,
a separate store app, is at the end:
[Woodstock by WhenBoat](#woodstock-by-whenboat).

## Listing copy

> **Out of date (noted 2026-12-07):** the description below still describes
> saved commutes ("Set up your commute once… morning and evening windows"),
> which build 3 replaced with the trip picked for you
> ([../domain/commute-model.md](../domain/commute-model.md)). A listing
> refresh is in progress and not on `main`; the owner approves the new copy.

- **Name:** WhenBoat
- **Subtitle / short description (≤ 30 / 80 chars):** "Know when to leave
  for your ferry." / "A pocket ferry clock: when to leave for your usual
  boat, offline."
- **Description:**

  > WhenBoat answers one question: how much longer can you stay and still
  > catch your usual boat?
  >
  > Set up your commute once:
  >
  > - your terminals
  > - your days
  > - your morning and evening windows
  > - how long it takes you to reach each terminal
  >
  > WhenBoat then shows "Leave in 12 min", your leave-by time and ferry, and
  > the next option. Flip direction with one tap. Pick any sailing and set a
  > one-off leave alert with a warm boat-horn toot. It works with the app
  > closed and offline.
  >
  > - Works offline from the published timetable; it never needs an account.
  > - Honest about data: expired or missing timetables are labelled, never
  >   guessed.
  > - Widgets, Lock Screen, Apple Watch complication and a Mac menu-bar
  >   clock.
  > - Location is optional and never leaves your device. No ads, no
  >   tracking.
  >
  > San Francisco Bay Ferry and Golden Gate Ferry (Larkspur, Sausalito,
  > Tiburon and Angel Island). WhenBoat is independent and isn't
  > affiliated with or endorsed by any ferry operator. Check official
  > notices for service changes.

  (Changed 2026-12-07 with Golden Gate Ferry; it was "San Francisco Bay
  Ferry first." The owner pastes it into App Store Connect and Play
  Console: no agent edits a listing. Names only, no operator logo in any
  screenshot.)

- **Keywords (Apple):** ferry, commute, Alameda, San Francisco, bay,
  timetable, leave, boat, schedule, reminder. DRAFT additions with Golden
  Gate Ferry, for the owner to weigh against the 100 characters: Larkspur,
  Sausalito, Tiburon (place names; no operator name as a keyword).
- **Category:** Travel (primary), Navigation (secondary). Owner to confirm.
- **Screenshots:** `docs/screenshots/{ios,ipad,watch,android,web}`,
  mostly at the fixed instant Mon 2026-12-07 16:48 PT, using demo data
  (`mac/` has only the menu-bar popover). Store screenshots must use real data or
  be clearly representative. Re-shoot with the production timetable before
  submission. The demo marker is visible in demo shots. Some checked-in
  shots are stale; see [../testing.md](../testing.md#screenshots).

## Apple: App Privacy ("nutrition label")

v1 sends no route counts (owner decision 2026-12-06: "No telemetry in v1;
opt-in later"; [../privacy/telemetry.md](../privacy/telemetry.md#status-not-in-v1)),
so the label is **Data Not Collected**.

| Question | Answer |
|---|---|
| Do you or your third-party partners collect data? | **No** → the label shows **Data Not Collected**. The apps only download the public timetable; Cloudflare sees request metadata (IP, user agent) as the host and nothing is collected from the app. |
| Used for tracking? | **No** |

Both stores' "no data" answers assume Workers Logs stays off; if the owner
enables request logs ([checklist.md](checklist.md#policy-decisions), Log
retention), revisit them.

If a later version adds the opt-in route counts, change the answers before
that build is submitted: **Yes**, *Product Interaction* and *Coarse
Location* (IP-derived, server-side), not linked to the user, not tracking,
purpose *Analytics*
([../privacy/telemetry.md](../privacy/telemetry.md#disclosures-it-would-create-owner-must-confirm-before-it-ships)).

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

## Google Play: Data safety

| Section | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **No.** v1 sends no route counts and no other user data; it only downloads the public timetable. The listing shows **No data collected** and **No data shared with third parties**. Cloudflare processes request metadata as the host (a service provider). |
| Encrypted in transit | Yes (HTTPS in production) |
| Users can request deletion | Nothing is collected. Reset in Settings, or uninstalling, clears the data on the device. |
| Independent security review | No |

If a later version adds the opt-in route counts, update Data safety before
that build is submitted: **App activity → App interactions** and
**Location → Approximate location** (IP-derived, server-side), collected,
not shared, optional (off unless the rider turns it on), purpose
Analytics.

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
    default; asked only when the rider turns on Settings → From where you
    are → `Estimate from my location`, never at launch. A one-shot fix while
    the app is open estimates the walk or drive to the terminal from a
    travel-time table bundled in the app; the position stays in memory on
    the device and is never sent, saved or logged. No
    `ACCESS_BACKGROUND_LOCATION` and no Play services location API (the
    platform `LocationManager`).
  - `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION` (WhenBoat only,
    since build 3): the On my way trip, started only by the rider's tap in
    the visible app, follows location in a `location` foreground service
    (with its ongoing notification) until the rider reaches the terminal,
    the boat leaves, 90 minutes pass or the rider taps Stop. Play Console's
    foreground-service declaration (type `location`, with a short video) is
    still to write for the owner.
- **Precise location declaration** (Play Console → App content; Google's
  "Minimum Scope" policy for precise location, open from December 2026 and
  mandatory from 2027-01-27; read through a fetch summary, so the exact
  form wording, and whether it applies at targetSdk 36, are UNVERIFIED).
  Draft answers for the owner:
  - Why precise: the feature estimates a walk of a few hundred metres to a
    specific ferry gate. Approximate location (about 3 km²) can't tell which
    side of the water the rider is on, so it never gives an estimate; the
    app keeps working with the rider's own minutes and says `Precise
    Location is off` in Settings.
  - Core or optional: optional; the app's core function (when to leave)
    works without any location.
  - Background: no `ACCESS_BACKGROUND_LOCATION`. WhenBoat's On my way
    uses location from a foreground service the rider starts, which Android
    treats as foreground access (how the form words this is UNVERIFIED).
  - Data use: on device only, in memory; not collected, not shared (so
    Data safety stays unchanged: local processing isn't disclosed, per the
    form's own guidance; the permissions are listed separately on the
    listing).
  - Alternative considered: `ACCESS_COARSE_LOCATION` only (owner decision
    12 in travel-time.md chose coarse + fine), and the location button at
    targetSdk 37 (later).
- Data safety: unchanged with location (see above). The one
  location-derived value stored is an armed alert's minutes, on the device
  and excluded from backup.
- Reviewer note to add (owner copy): "Location is optional; deny it and the
  app works with your own minutes."
- The leave countdown notification is public on the Lock Screen (a leave
  time isn't private). It shows nothing beyond the route, the leave-by time
  and the ferry, all from the device.

## Reviewer notes (both stores)

> **Out of date (noted 2026-12-07):** there is no "Set up my commute" in
> the gear any more. Since build 3 a first launch asks once whether to use
> location (`TripSetupView` on Apple, `TripSetup` on Android) and then
> shows the trip it picked; the board works without answering. Update the
> note with the listing refresh, and mention On my way (below) for
> reviewers who look for background location.

> WhenBoat opens straight into a working departure board; no sign-in. To see
> the main feature, tap the gear → "Set up my commute", or use the board as
> is. To test a leave alert, tap any upcoming sailing → "Remind me to
> leave". The app downloads the public San Francisco Bay Ferry and Golden
> Gate Ferry timetables from our API and works offline afterwards. There is
> no account and no server-side user data.

## Screenshot recipe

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
Settings tile or app shortcuts. **Every piece of copy below is a DRAFT for
the owner**; none of it is in an app or has been submitted.

### Identity

| | Apple | Google Play |
|---|---|---|
| App id | `com.whenboat.woodstock` (widgets `com.whenboat.woodstock.widgets`) | `com.whenboat.woodstock` |
| App Group | `group.com.whenboat.woodstock` | — |
| Store name | `Woodstock by WhenBoat` (21 characters) | the same |
| Home-screen name | `Woodstock` | `Woodstock` |
| Category | Travel (`LSApplicationCategoryType`); owner to confirm | Travel & Local; owner to confirm |
| Icon | generated, `apple/Woodstock/Resources/Assets.xcassets` | `android/store/woodstock/play-icon-512.png` (generated) |

The owner accepted the name "Woodstock by WhenBoat" on 2026-12-05; the
trademark check and reserving the name are still open
([checklist.md](checklist.md#data-rights-verify-before-any-public-release)).
The name is the shuttle boat's, never a bird: no bird imagery anywhere,
and no operator logos or colours.

### Listing copy (DRAFT)

Listing copy isn't engine text. Which noun the apps use for the shuttle is
still an open owner decision (engine strings say `ferry`); this draft says
`boat` and `shuttle`, and should follow that decision once it's made.

- **Subtitle (Apple, ≤ 30):** DRAFT "When to leave for the shuttle" (29).
  Alternative: "Oakland–Alameda water shuttle" (29).
- **Short description (Play, ≤ 80):** DRAFT "When to leave for the
  Oakland–Alameda Water Shuttle. Works offline, no account." (79)
- **Description:** DRAFT

  > Woodstock answers one question for the Oakland–Alameda Water Shuttle:
  > how much longer can you stay and still catch the next boat?
  >
  > Pick Towards Oakland or Towards Alameda, and set how long it takes you
  > to reach each dock. Woodstock then shows "Leave in 12 min", your
  > leave-by time and boat, and the next option, worked out on your phone
  > from the published timetable.
  >
  > - Leave alerts with a warm boat-horn toot, even with the app closed and
  >   offline.
  > - Home Screen and Lock Screen widgets. (Play: "A home screen widget.")
  > - Honest about data: days with no boats are said plainly, and expired
  >   or missing timetables are labelled, never guessed.
  > - No account, no ads, no tracking. Location is optional and never
  >   leaves your phone.
  >
  > Named after the shuttle's small yellow boat. Woodstock by WhenBoat is
  > independent and isn't affiliated with or endorsed by San Francisco Bay
  > Ferry or any ferry operator. Check official notices for service
  > changes.

- **Keywords (Apple, ≤ 100):** DRAFT water shuttle, ferry, Alameda,
  Oakland, Jack London Square, Alameda Landing, boat, timetable, commute,
  leave (99 as a comma list without spaces). No operator name: other
  parties' trademarks don't belong in keywords.
- **Privacy policy, support:** `https://whenboat.com/privacy` and
  `https://whenboat.com/support`, once those pages name Woodstock
  ([checklist.md](checklist.md#identity-contact-and-legal-pages)).

### Privacy answers: the same as WhenBoat

Woodstock collects and sends exactly what WhenBoat does: in v1, nothing
(no route counts; the same build flag is off,
[../privacy/inventory.md](../privacy/inventory.md#woodstock-by-whenboat)).
Use WhenBoat's answers unchanged:

- **App Store privacy label:** as [Apple: App Privacy](#apple-app-privacy-nutrition-label):
  **Data Not Collected**. Privacy manifests: `apple/Woodstock/Resources/PrivacyInfo.xcprivacy`
  and `apple/WoodstockWidgets/PrivacyInfo.xcprivacy`, identical to
  WhenBoat's apart from their comment line. EULA, export compliance and
  required-reason APIs as WhenBoat.
- **Play Data safety:** as [Google Play: Data safety](#google-play-data-safety):
  no data collected, no data shared.
  Permissions to justify: WhenBoat's list **without**
  `POST_PROMOTED_NOTIFICATIONS` (no live countdown in Woodstock). Its
  merged release manifest asks for `POST_NOTIFICATIONS`,
  `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED`, `ACCESS_NETWORK_STATE`
  and `INTERNET`, plus `WAKE_LOCK` and `FOREGROUND_SERVICE` from the
  AndroidX libraries' manifests (WhenBoat's merged manifest has those two
  as well), and `ACCESS_COARSE_LOCATION` + `ACCESS_FINE_LOCATION` for the
  optional `Estimate from my location` (the same justification and precise
  location declaration as WhenBoat, with "dock" for "terminal").

### Reviewer notes (DRAFT, both stores)

> Woodstock opens straight into the next boat of the Oakland–Alameda Water
> Shuttle; no sign-in. Switch direction with "Towards Oakland" and
> "Towards Alameda". To test a leave alert, tap "Remind me to leave", or
> "Full timetable" and any upcoming boat, then "Set leave alert". The
> shuttle doesn't run on Mondays, so on a Monday the app says "No boats
> today" and shows Tuesday's first boats. It downloads the public San
> Francisco Bay Ferry timetable from our API and works offline afterwards.
> There is no account and no server-side user data.

### Screenshots to shoot

Shoot on the production timetable with the clock pinned to a Tuesday
evening (as the dev captures: `-WBFixedNow 2026-12-08T17:04:00-08:00` on
Apple, the `whenboat.fixedNow` extra on Android), at the sizes App Store
Connect and Play Console currently require (the dev captures are iPhone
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
