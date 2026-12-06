# Store submission worksheet

**Draft. The owner reviews and submits; nothing here has been submitted.**
Every answer below matches the shipped feature set and
[../privacy/inventory.md](../privacy/inventory.md).

## Listing copy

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
  > - No location access, no ads, no tracking.
  >
  > San Francisco Bay Ferry first. WhenBoat is independent and isn't
  > affiliated with or endorsed by any ferry operator. Check official
  > notices for service changes.

- **Keywords (Apple):** ferry, commute, Alameda, San Francisco, bay,
  timetable, leave, boat, schedule, reminder
- **Category:** Travel (primary), Navigation (secondary). Owner to confirm.
- **Screenshots:** `docs/screenshots/{ios,ipad,watch,android,web}`,
  mostly at the fixed instant Mon 2026-12-07 16:48 PT, using demo data
  (there is no `mac/` capture yet). Store screenshots must use real data or
  be clearly representative. Re-shoot with the production timetable before
  submission. The demo marker is visible in demo shots. Some checked-in
  shots are stale; see [../testing.md](../testing.md#screenshots).

## Apple: App Privacy ("nutrition label")

| Question | Answer |
|---|---|
| Do you or your third-party partners collect data? | **Yes.** Optional anonymous route counts. |
| Data types | **Product Interaction** (which terminal pair was used); **Coarse Location** (derived server-side from the IP address, which is not stored) |
| Linked to the user's identity? | **No** |
| Used for tracking? | **No** |
| Purposes | **Analytics** |

- Privacy manifest: `apple/WhenBoat/Resources/PrivacyInfo.xcprivacy`, with
  copies in each extension.
- Required-reason APIs: UserDefaults (CA92.1, 1C8F.1).
- EULA: Apple's Standard EULA. No custom EULA.
- Export compliance: `ITSAppUsesNonExemptEncryption = NO`. It uses only
  standard HTTPS.

## Google Play: Data safety

| Section | Answer |
|---|---|
| Data collected | **App activity → App interactions** (route used); **Location → Approximate location** (IP-derived, server-side) |
| Shared with third parties | **No.** Cloudflare acts as a service provider. |
| Processing | Collection is optional (Settings toggle); not required to use the app |
| Purposes | Analytics |
| Encrypted in transit | Yes (HTTPS in production) |
| Users can request deletion | Data isn't linked to a user. Turning the toggle off stops collection; reset clears local data. |
| Independent security review | No |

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
- No location permission.
- The leave countdown notification is public on the Lock Screen (a leave
  time isn't private). It shows nothing beyond the route, the leave-by time
  and the ferry, all from the device.

## Reviewer notes (both stores)

> WhenBoat opens straight into a working departure board; no sign-in. To see
> the main feature, tap the gear → "Set up my commute", or use the board as
> is. To test a leave alert, tap any upcoming sailing → "Remind me to
> leave". The app downloads the public San Francisco Bay Ferry timetable
> from our API and works offline afterwards. There is no account and no
> server-side user data. Optional anonymous route counts can be turned off
> in Settings.

## Screenshot recipe

| Platform | Command |
|---|---|
| iPhone, iPad | `apple/scripts/run-ios.sh "iPhone 17 Pro"` (or an iPad), then `xcrun simctl io booted screenshot docs/screenshots/ios/main-light.png`. Add `-WBClock h24` or `-WBOpen reminder`, and switch appearance with `xcrun simctl ui booted appearance dark`. |
| Mac | Run the `WhenBoat` scheme with the arguments `-WBDemo YES -WBFixedNow 2026-12-07T16:48:00-08:00`, then `screencapture -l <windowid>` |
| Watch | `run-ios.sh` with a watch simulator paired. Launch the watch app with the same arguments. |
| Android | See `android/README.md` (adb extras `whenboat.demo` and `whenboat.fixedNow`). |
| Web | `cd web && npm run screenshots` |
