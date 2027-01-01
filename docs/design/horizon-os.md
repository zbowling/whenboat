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

The panel is the phone column, 560 x 640dp (Meta VR Glasses open it about a
fifth smaller), and shows what a phone shows. `Full timetable` opens the
timetable in the same panel, with its Back.

- **Answer first on short panels.** In a panel under 600dp tall (glasses), the
  answer panel comes before the route, so the answer and its track are in view
  without scrolling (`SHORT_PANEL` in `ui/MainScreen.kt`).
- **One window.** Horizon OS resizes panels down to 320 x 500dp only, so the
  panel can't shrink to a glance, and a second window would live only while the
  app is open.

Look and Pinch: Meta Spatial Simulator's Show Interactive Elements overlay
marks every control on the main screen and every timetable row as a
target.

Screenshot from Meta Spatial Simulator 210 (default headset profile): the
[reminder sheet](../screenshots/horizon-os/reminder-sheet.png).

## Sources

- Meta, "Make your existing app compatible with Meta VR devices":
  https://developers.meta.com/vr/documentation/android-apps/port-an-existing-app/
  (checked 2026-12-12).
- Meta, "What's new in Meta VR Glasses":
  https://developers.meta.com/vr/documentation/android-apps/whats-new-in-glasses/
  (checked 2026-12-12).
