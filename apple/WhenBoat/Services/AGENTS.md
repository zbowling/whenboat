# Device services

The app's calls to the device, such as location, sound, haptics, push, map apps, the paired watch and crash reports.

Location, the paired watch and crash reports are each reached through one file
here, and nothing else in the app imports their frameworks. `Diagnostics.swift`
is the exception: Debug-only hooks for the acceptance tests. What a reading means
is a rule, so it goes in
[WhenBoatKit](../../WhenBoatKit/Sources/WhenBoatKit/AGENTS.md), which has the
protocols these files carry out. Notifications are in
[ReminderScheduler.swift](../../Shared/App/ReminderScheduler.swift), which the
widgets compile too.

Start with [CoreLocationProvider.swift](CoreLocationProvider.swift), the one with
the strictest rules, or [DirectionsOpener.swift](DirectionsOpener.swift), a small
one.

## Location

Spec: [travel-time.md](../../../docs/domain/travel-time.md). Detail:
[platforms/apple.md](../../../docs/platforms/apple.md#from-where-you-are-location-iphone-and-ipad).

- CoreLocation is imported only in `CoreLocationProvider.swift` (`#if os(iOS)`),
  behind WhenBoatKit's `LocationProvider`. `HereChecksTests` fails if another file
  imports it, or if this one logs or stores anything.
- iPhone and iPad only, in WhenBoat and Woodstock. Never the Mac.
- Only a rider's tap raises the system's question, and always by turning
  `Use my location` on: on the first run, in Settings, in the location sheet, with
  `Closest to me` or with `Where you are now`.
- When In Use only. Background location runs only during a WhenBoat trip the
  rider started with On my way.
- Outside On my way, each fix is one ask, and only while the main screen or the
  Live boats map shows. An ask reads updates until one is precise enough or it
  times out, then stops (`HereChecksTests.updatesRunOnlyForOneAsk`). There are
  never standing updates. The answer's fix is taken on a show or a new
  trip with no usable band to FROM, on a pull to refresh, to confirm a terminal,
  and before a band expires (`Pace.refixAt`). The map's fix never becomes the
  answer's (`HereController.onMap`).
- The accuracy asked for is the walk's, whatever the way. A rough fix gets one
  retry at the best accuracy, and so does one over 30 m near close terminals.

## Directions to the terminal

Spec: [directions.md](../../../docs/design/directions.md).

- `MapAppAvailability` makes the one `canOpenURL` call, and `DirectionsOpener` is
  the one opener. It uses MapKit and https links, and never passes a position.
- `DirectionsFlow` in WhenBoatKit decides what a tap does.
- `-WBMapApps` (Debug) fakes the installed apps and stops a tap from opening
  anything (`apple/scripts/directions-acceptance.sh`).

## A tap on the track

Rules: [motion-accessibility.md](../../../docs/design/motion-accessibility.md#motion).

`TapFeedback` answers it with a light haptic, and with the splash when
`SplashGate` allows one: never with the sound setting on Quiet, more than once a
second, within 3 s of a leave alert or in the menu-bar popover. It never plays
over a horn preview either. `splash.caf` comes from
`web/brand/splash` with `make assets` and plays on `AppAudio`'s queue, like the
horn preview. Listen to a changed splash on a device before it ships.

## The paired watch

Demo mode never talks to it. `WatchBridge` sends the settings and the trip
decision, never the trip memory.

<!-- files -->

Up: [apple/WhenBoat](../AGENTS.md)

## Files, by the doc they follow

### [Setting both ends of the trip](../../../docs/design/arrive-by.md)

- [OnlineWatch.swift](OnlineWatch.swift): Whether the device has a connection, for the map a pin is dropped on

### [Directions to the terminal](../../../docs/design/directions.md)

- [DirectionsOpener.swift](DirectionsOpener.swift): Opens directions to the terminal in a map app

### [Motion and accessibility](../../../docs/design/motion-accessibility.md)

- [TapFeedback.swift](TapFeedback.swift): The haptic and the quiet splash of a tap on the track's boat or buoy

### [Route alerts: a notification when a route has a problem](../../../docs/domain/route-alerts.md)

- [RemotePush.swift](RemotePush.swift): Registers with Apple's push service, for route alerts only

### [Travel time from where you are](../../../docs/domain/travel-time.md)

- [CoreLocationProvider.swift](CoreLocationProvider.swift): CoreLocation behind `LocationProvider`, iPhone and iPad only: When In Use only; walk and bike ask ten metres, drive a hundred, and the one retry the best…

### [Helping improve WhenBoat: what a rider can share](../../../docs/flows/sharing.md)

- [CrashReporter.swift](CrashReporter.swift): Crash reports over Firebase Crashlytics

### [Apple: iPhone, iPad, Mac, widgets and watch](../../../docs/platforms/apple.md)

- [WatchBridge.swift](WatchBridge.swift): Sends the rider's settings, and the trip the app would show (the decision, never the trip memory), to the paired watch

### [Surface map: every place WhenBoat shows or speaks an answer](../../../docs/surfaces.md)

- [HornPreview.swift](HornPreview.swift): Plays the bundled horn when the rider taps "Preview boat horn"

### [Testing and verification matrix](../../../docs/testing.md)

- [Diagnostics.swift](Diagnostics.swift): Debug-only hooks used by the simulator acceptance tests

<!-- /files -->
