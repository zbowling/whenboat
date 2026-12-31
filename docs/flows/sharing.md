# Helping improve WhenBoat: what a rider can share

**The rider's question.** "What does this app send about me?"
Nothing, unless the rider chooses to share it. The app asks once, on a full
screen, and Settings keeps the same three choices: the recommended set,
nothing, or a switch for each kind.

```mermaid
flowchart TD
  O[The app is opened by its icon] --> A{May this age group share?}
  A -->|no| N[Nothing is asked or sent]
  A -->|not known yet| N
  A -->|yes| C{Has the rider chosen?}
  C -->|no, and closed it under twice| F[The full screen: three choices]
  C -->|no, closed it twice| N2[Off, in Settings]
  C -->|the recommended set, and a newer one exists| M[One question about the new kind]
  C -->|yes| S[Only the chosen kinds may be sent]
  S --> W[A used feature once a day, a rough distance at On my way]
  S --> K[A crash, the next time the app opens]
```

| Kind | What it is |
|---|---|
| Crash reports | What went wrong, the device model and system version, and a random ID for the install |
| Feature counts | Which features get used, with no ID |
| Rough distance | The terminal and a distance range when `On my way` is tapped, with no ID |

`whenboat.sharingAvailable` (Android) and `SharingChoice.available` (Apple)
switch all of it off for a build. A launch with a set clock or screen (tests
and screenshots on Apple) isn't asked. No kind has been added since the first set, so the one question about a
new kind has no screen. Woodstock, the Mac and the Quest app have no
`On my way`, so they don't offer rough distance, and the Quest app doesn't
offer crash reports. On the Mac the question
is in the main window only; a rider who uses just the menu bar finds the
choice in Settings.

Which ages may share: [age.md](age.md#decide-what-to-offer). Fixtures:
`service/fixtures/sharing/`.

## Steps

### Decide whether to ask

The full screen shows when all of these hold:

- The age group may share. While the store hasn't answered, the app waits.
- The rider has a trip. A new rider sees it as one of the
  [first launch's screens](welcome.md) instead, with Back in place of Close,
  and leaving the app there keeps their place.
- The app was opened by its icon, not from a widget, a reminder, an alert or
  a link, and `On my way` isn't running.
- The rider hasn't chosen, and has left the screen without choosing at most
  once. Going Back, or leaving the app while it shows, counts. It doesn't
  come back until the next launch.

A rider on the recommended set gets one short question when a build adds a
new kind of data to it. Riders who chose nothing, or their own switches, are
never asked again: the new switch appears in Settings, off.
Not on: Web. The board sends no usage data and has no such choice.

<!-- code -->
- Apple: `ask` in [SharingRule.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/SharingRule.swift)
- Android: `ask` in [SharingRule.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/SharingRule.kt)
<!-- /code -->

### Save the choice

The app saves the choice itself, apart from the switches, with the version
of the recommended set the rider said yes to. No choice counts as nothing.
Choosing the set or nothing clears the switches. When the store says the
rider is under 18, an earlier yes becomes nothing.
Not on: Web. The board sends no usage data and has no such choice.

<!-- code -->
- Apple: `applying` in [SharingRule.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/SharingRule.swift)
- Android: `after` in [SharingRule.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/SharingRule.kt)
<!-- /code -->

### Decide what may be sent

For the recommended set: the kinds in the version the rider agreed to, never
a kind added since. For their own switches: the ones that are on. Nothing
for any other choice, or for an age group that may not share, whatever is
saved.
Not on: Web. The board sends no usage data and has no such choice.

<!-- code -->
- Apple: `sends` in [SharingRule.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/SharingRule.swift)
- Android: `sends` in [SharingRule.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/SharingRule.kt)
<!-- /code -->

### Send what was shared

- **A feature** the rider used, at most once a day per device, with the
  platform and the app version. It is one of a fixed list: `On my way`,
  reminders, route alerts, the widget, Live boats, the timetable, directions
  and location. Opening the app counts the same way, and once a month too, so
  a day's or a month's count is how many devices share. An open waits for
  [the store's answer about age](age.md), and counts if the app is still on
  screen when it comes.
- **A rough distance** when `On my way` starts: the terminal and a range in
  miles, in a straight line. It comes from the fix the leave time already
  uses; with none recent enough, nothing is sent and none is taken for it.

Each is its own request (`POST /v1/sharing`) with no ID, no time and no
coordinates. It is never queued or tried again. The service adds one to a
total for the month. Where the deployment counts by day, it also keeps each
feature count on its own for three months, with the time it arrived. A
rough distance is only ever a monthly total. Demo data is never counted.
Not on: Web. The board sends no usage data and has no such choice.

<!-- code -->
- Apple: `used` in [SharedCounts.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/SharedCounts.swift); `range` in [SharingRule.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/SharingRule.swift)
- Android: `used` in [SharedCounts.kt](../../android/app/src/main/kotlin/dev/whenboat/app/sharing/SharedCounts.kt); `sharedMiles` in [SharingRule.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/SharingRule.kt)
- Service: `parseShared` in [sharing.ts](../../service/src/api/sharing.ts)
<!-- /code -->

### Read the counts

The admin API ([operations.md](../operations.md#admin-api)) answers how often
each feature was used on each day, for up to 90 days, by feature, platform or
app version, and every monthly total. Days are San Francisco's, and no answer
has a time finer than a day. A day's count is a close estimate, because Analytics
Engine samples counts that arrive together; the monthly totals are exact.
Not on: Apple, Android, Web. Only the service has it.

<!-- code -->
- Service: `handleUsage` in [usage.ts](../../service/src/push/usage.ts)
<!-- /code -->

### Send crash reports

[Crashlytics](https://firebase.google.com/docs/crashlytics) catches a crash
and keeps it on the device. Its own collection is off for good, so it sends
nothing until the app says so, once per run:

- **It starts** the first time the choice and the age group both allow crash
  reports. Until the store has answered, it waits. On Android, turning route
  alerts on starts Firebase and Crashlytics with it: without a yes, a crash
  then stays on the phone like any from before a yes.
- **Crashes from earlier runs are sent** if the rider had already said yes
  when the app started. A crash is sent the next time the app opens. With
  none to send, Google isn't contacted.
- **They are deleted** if the yes is new: they are from before it.
- **After a no**, nothing more is sent. A crash in what is left of that run
  stays on the device, and is deleted before a later yes counts.

A report has the stack trace, the state of the app and the device, and a
random ID that Crashlytics makes for the install. The app adds nothing: no
route, place, minutes or user ID. Sending one also asks Google for
Crashlytics' settings, with the same ID, the device model and the system
version. App starts aren't recorded. Android needs
no Google Play services for any of this. A build without its Firebase
settings has no crash reports, and the demo sends none.
Not on: Web. The board sends no usage data and has no such choice.
Not on: Quest. That build has none of Google's libraries.

<!-- code -->
- Apple: `follow` in [CrashReportRule.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/CrashReportRule.swift)
- Android: `follow` in [CrashReports.kt](../../android/app/src/main/kotlin/dev/whenboat/app/sharing/CrashReports.kt)
<!-- /code -->
