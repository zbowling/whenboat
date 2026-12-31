# WhenBoat on Meta Horizon OS

WhenBoat's Android app runs as a 2D panel app on Meta Horizon OS: Quest
headsets (Quest 2, Quest Pro, Quest 3, Quest 3S) and Meta VR Glasses. The
moment it serves is the same as on a phone: a glance at "Leave here in 12 min"
while you're wearing the device, without taking it off to find your phone.

It is the `quest` product flavor of `android/app`, not a separate app:

- **Same product.** It builds WhenBoat's sources (`src/main` and
  `src/whenboat`), so `Variant.current` is `WhenBoat`, and every string, rule
  and fixture is the phone app's. Package `com.whenboat.app`.
- **Own manifest** (`android/app/src/quest/AndroidManifest.xml`):
  - `com.oculus.supportedDevices`:
    `quest2|questpro|quest3|quest3s|vrglasses`.
  - The panel's `<layout>`: 560 x 640dp by default, at least
    360 x 500dp (see Layout).
  - Removed: the Quick Settings tile, the home-screen widget, On my way (the
    trip's location foreground service, its permissions, receiver and
    alias) and `POST_PROMOTED_NOTIFICATIONS`. Horizon OS has no Quick
    Settings shade, launcher widgets or status-bar chip.
- **`BuildConfig.HORIZON_OS`** is true only in this flavor.
  `Variant.onMyWay` (WhenBoat, and not Horizon OS) gates every On my way
  offer and action.
- Location stays optional, as on phones. Horizon OS has no GPS; the
  location setting reports what the platform gives it.
- Leave alerts use the same notifications and exact alarms as the phone
  app.

## Quest debug study

The [tabletop Bay](studies/bay/README.md) opens from Live boats in the
Quest debug build. The launcher remains the panel. See the
[miniatures](miniatures.md) for the models and illustration palette.

## Build and run

```bash
cd android
./gradlew :app:assembleQuestDebug
```

The APK is `android/app/build/outputs/apk/quest/debug/app-quest-debug.apk`.

To run it without a headset, use Meta Spatial Simulator through Meta's
[metavr CLI](https://developers.meta.com/vr/documentation/android-apps/ts-ai-tooling-mcp/),
from the repository root:

```bash
npx -y metavr ssim download
npx -y metavr ssim start
npx -y metavr app install android/app/build/outputs/apk/quest/debug/app-quest-debug.apk
npx -y metavr app launch com.whenboat.app
```

On a headset in developer mode, `metavr app install` and `metavr app launch`
work the same way.

## Layout

The main panel is the phone column, 560 x 640dp (Meta VR Glasses open it
about a fifth smaller). The rest is in the quest flavor only, so phones and
tablets keep one column:

- **The timetable as its own window.** Where Horizon OS places spatial
  windows (v207 and later), the full timetable for the pair on screen opens
  as a second window on the main panel's end side, 400dp wide and as tall
  as the panel, with the Meta VR Layout SDK (`SpatialScene`,
  `SpatialWindow`; `src/quest/kotlin/.../panel/Panel.kt`). While it is
  placed, the main screen leaves out its rows and the `Full timetable` link,
  as the iPad's answer column does. Without a slot the window isn't shown
  and the main screen keeps both.
- **Two columns in one panel** (`ui/TwoColumns.kt`) where Horizon OS can't
  place a window: a panel at least 720dp wide and 480dp tall shows the
  answer column (at most 480dp) beside the timetable.
- **Answer first on short panels.** With the timetable beside it and the
  panel under 600dp tall (glasses), the answer panel comes before the route,
  so the answer and its track are in view without scrolling.
- **No separate "next boat" window.** Spatial windows live only while the
  activity does, so one would duplicate the panel while it is open and
  close with it. Horizon OS resizes panels down to 320 x 500dp only, so the
  panel can't shrink to a glance either.
- **The timetable beside the answer** has no Back and no banner (the
  answer's banner serves both) and keeps the answer's boat in the middle
  until the rider scrolls (Apple's `TimetableCentering`, the web's
  `CenterPolicy`).
- `src/phone/kotlin/.../panel/Panel.kt` is the phone side of the same
  bridge: one window, no SDK. The Layout SDK is a `questImplementation`
  dependency (MetaVRX BOM, `gradle/libs.versions.toml`); the phone flavors'
  dependency graphs don't include it.

Look and Pinch: Meta Spatial Simulator's Show Interactive Elements overlay
marks every control on the main screen and every timetable row as a
target.

Screenshots from Meta Spatial Simulator 210 (default headset profile):
[the timetable window](../screenshots/horizon-os/timetable-window.png)
(interactive-element overlay on),
[two columns in one panel](../screenshots/horizon-os/main.png), the same
[at the glasses' 800 x 500dp](../screenshots/horizon-os/glasses-size-interactive.png)
(simulated with `adb shell wm density 256`), and the
[reminder sheet](../screenshots/horizon-os/reminder-sheet.png).

## Sources

- Meta, "Make your existing app compatible with Meta VR devices":
  https://developers.meta.com/vr/documentation/android-apps/port-an-existing-app/
  (checked 2026-12-12).
- Meta, "Meta VR Layout SDK overview":
  https://developers.meta.com/vr/documentation/android-apps/meta-vr-layout-sdk/
  (checked 2026-12-12; Layout SDK 1.1.0, MetaVRX BOM 1.2026.1.0 on Maven
  Central).
- Meta, "What's new in Meta VR Glasses":
  https://developers.meta.com/vr/documentation/android-apps/whats-new-in-glasses/
  (checked 2026-12-12).

<!-- files -->

## Code that follows this page

- **Android:** [Panel.kt](../../android/app/src/phone/kotlin/dev/whenboat/app/panel/Panel.kt), [Panel.kt](../../android/app/src/quest/kotlin/dev/whenboat/app/panel/Panel.kt), [TwoColumns.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TwoColumns.kt)

<!-- /files -->
