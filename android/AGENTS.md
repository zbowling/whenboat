# WhenBoat on Android

The Kotlin and Compose apps, which answer "leave here in 12 min" on the phone itself, with or without a signal.
`:core` works out every answer, `:app` shows it, and the [service](../service/AGENTS.md) only supplies data.
Before a change that a rider would notice, read [add-a-feature.md](../docs/guides/add-a-feature.md), and find the screen or widget in [surfaces.md](../docs/surfaces.md).
How the whole app fits together is in [android.md](../docs/platforms/android.md); setting up a machine is in [README.md](README.md).

## Three flavors of one code base

| Flavor | App | What differs |
|---|---|---|
| `whenboat` (default) | WhenBoat, `com.whenboat.app` | `src/whenboat`: which of the shared screens it shows, and the manifest entries for Firebase |
| `woodstock` | Woodstock by WhenBoat, `com.whenboat.woodstock`, for the Oakland–Alameda Water Shuttle. Its home-screen name is `Woodstock` | [src/woodstock](app/src/woodstock/AGENTS.md): its screens, dock names, colours and icon |
| `quest` | WhenBoat as a panel on Quest headsets and Meta VR Glasses | [src/quest](app/src/quest/AGENTS.md): its manifest, and stubs for what the headset has no place for |

The Kotlin namespace, and so every component's class name, is `dev.whenboat.app` in all three.

## Where things are

Read the nearest guide before you edit.

| Folder | What it holds |
|---|---|
| [core/.../engine/](core/src/main/kotlin/dev/whenboat/core/engine/AGENTS.md) | The engine: answers, rows, alerts and words, as pure Kotlin |
| `core/.../model/` | The documents the service sends |
| [app/.../ui/](app/src/main/kotlin/dev/whenboat/app/ui/AGENTS.md) | Screens, and the models behind them |
| [app/.../ui/bay/](app/src/main/kotlin/dev/whenboat/app/ui/bay/AGENTS.md) | The 3D map in Live boats |
| [app/.../data/](app/src/main/kotlin/dev/whenboat/app/data/AGENTS.md) | The timetable and other downloads, and the copy on the phone |
| [app/.../reminders/](app/src/main/kotlin/dev/whenboat/app/reminders/AGENTS.md) | Leave alerts, notification channels and the live countdown |
| [app/.../live/](app/src/main/kotlin/dev/whenboat/app/live/AGENTS.md) | `On my way`, the one trip with running location |
| [app/.../here/](app/src/main/kotlin/dev/whenboat/app/here/AGENTS.md) | Where the rider is, in memory only |
| [app/.../trips/](app/src/main/kotlin/dev/whenboat/app/trips/AGENTS.md) | The remembered trips, the picked one and saved places |
| [app/.../settings/](app/src/main/kotlin/dev/whenboat/app/settings/AGENTS.md) | The rider's settings and how older files are carried forward |
| [app/.../push/](app/src/main/kotlin/dev/whenboat/app/push/AGENTS.md) | Route alerts |
| [app/.../widget/](app/src/main/kotlin/dev/whenboat/app/widget/AGENTS.md) | The home-screen widget |
| [app/.../shortcuts/](app/src/main/kotlin/dev/whenboat/app/shortcuts/AGENTS.md) | Shortcuts and the assistant. The Quick Settings tile is in `tile/` |
| `app/.../sharing/`, `review/`, `age/`, `locale/`, `telemetry/` | Crash reports and shared counts, the store review, the store's age range, the language picker, and the route counter that is off |
| `app/.../AppGraph.kt` | Wires all of it together by hand, one graph for each process |
| `app/src/phone/` | Code for phones only: Firebase, Google Play's libraries and Filament. `src/quest` has a stub for each |
| `app/src/questDebug/`, `app/src/noBay/` | The tabletop Bay on Quest, and the stub that every other build has |
| `app/src/debug/`, `app/src/release/` | The debug build's demo timetable, and its empty twin |
| [app/src/test/](app/src/test/AGENTS.md) | WhenBoat's tests. Woodstock's are in `app/src/testWoodstock/`, Horizon OS's in `app/src/testQuest/` and `testQuestDebug/` |
| `../service/fixtures/` | The cases every engine passes. Tests read them by relative path; change them only through `build.mjs` |

## Commands

From `android/`:

```bash
export JAVA_HOME=$(mise where java) ANDROID_HOME=~/Library/Android/sdk
./gradlew spotlessCheck detekt :app:lintWhenboatDebug :app:lintWoodstockDebug :app:lintQuestDebug  # lint (spotlessApply fixes format)
./gradlew :core:test                                    # golden fixtures
./gradlew :app:testWhenboatDebugUnitTest :app:verifyRoborazziWhenboatDebug     # WhenBoat
./gradlew :app:testWoodstockDebugUnitTest :app:verifyRoborazziWoodstockDebug   # Woodstock
./gradlew :app:testQuestDebugUnitTest                   # Horizon OS
./gradlew :app:recordRoborazziWhenboatDebug             # re-record goldens (review the PNGs); …WoodstockDebug
./gradlew :app:testWhenboatDebugUnitTest --tests '*AccessibilityAuditTest'     # accessibility audit
./gradlew :app:assembleDebug                            # every flavor's debug APK
./gradlew :app:installWhenboatDebug :app:installWoodstockDebug
./gradlew resolveAndLockAll --write-locks               # after any dependency change
```

`testDebugUnitTest`, `installDebug` and `record`/`verify`/`compareRoborazziDebug` run WhenBoat and Woodstock together.

### The debug demo

```bash
adb shell am start -n com.whenboat.app/dev.whenboat.app.MainActivity \
  --ez whenboat.demo true --es whenboat.fixedNow 2026-12-07T16:48:00-08:00
adb shell am start -n com.whenboat.woodstock/dev.whenboat.app.MainActivity \
  --ez whenboat.demo true --es whenboat.fixedNow 2026-12-08T17:04:00-08:00
adb shell cmd statusbar add-tile com.whenboat.app/dev.whenboat.app.tile.LeaveTileService
adb shell cmd shortcut get-shortcuts --flags 15 com.whenboat.app
```

| Extra | What it does |
|---|---|
| `--ez whenboat.demo true` or `false` | Turns the demo on or off |
| `--es whenboat.fixedNow <RFC 3339>` | Stops the clock there |
| `--es whenboat.startNow <RFC 3339>` | Starts the clock there and lets it run, to watch a departure |
| `--es whenboat.demo.cancel T1720` | Cancels that trip in the demo's realtime data |
| `--ez whenboat.demo.boats true` | Names a likely boat on each of the day's sailings |
| `--ez whenboat.demo.busy true` | Makes up past passenger counts |
| `--es whenboat.demo.location 37795500,-122418700,10` | Puts the rider there: latitude and longitude in millionths of a degree, then the accuracy in metres. The switch and Android's permission still apply |

The demo has no advisories. To see a banner, [serve `/alerts` to the debug build](../docs/platforms/android.md#serve-alerts-to-a-debug-build).

### Emulators

- Create one for the run and delete it afterwards. Never use or change an emulator you didn't create.
- The countdown's status-bar chip needs an API 36.1 image. 36.0 shows a plain notification.
- Battery Saver, restricted battery, exact alarms and TalkBack each need a trick: [emulator notes](../docs/platforms/android.md#emulator-notes).

## Rules that cross folders

### Words

- Every answer, row and notification sentence comes from `:core`. Never reword one in the app.
- The app's own words are in `strings.xml`, in English and five other languages. A new one goes into every folder (`values`, `-es`, `-b+zh+Hant`, `-zh`, `-tl`, `-fil`, `-vi`, and Woodstock's) with the same name and placeholders (`LocalizationTest`, lint's `MissingTranslation`). `-tl` and `-fil` are the same file.
- Pass the rider's language to every `:core` call that words something: `UiInputs.lang` in a model, `rememberEngineLanguage()` in a screen, `AppGraph.engineLanguage()` off the screen ([android.md](../docs/platforms/android.md#languages-app-chrome)).
- Never compare against the engine's English, or take it apart.
- In a regular expression, escape both braces (`\{\w+\}`). A phone's regex engine refuses a bare `}` that the JVM accepts, so the tests pass and the app crashes at launch.
- App code never names an operator. One region can have several, and the engine words each one ([leave-time.md](../docs/domain/leave-time.md#several-operators)). Settings → About lists each one's last date (`operatorRanges`). `TwoOperatorModelTest` and `TwoOperatorScreenshotTest` use real data from two.

### Time

- Nothing reads the system clock directly. Use `Profile.clock` or an injected `Clock`. `AppGraph.systemClock` provides it, and `AppGraph.elapsedMillis` measures waits.
- Nothing ticks every second. Work the answer out again at `nextTextChange` or `glanceNextChange`, which both include the terminal's next midnight. A countdown outside the app is the system's own timer. The two exceptions are on the Live boats tab ([ui/](app/src/main/kotlin/dev/whenboat/app/ui/AGENTS.md#models-and-screens)).

### Widgets, the tile and notifications

- The widget and the tile show a clock time (`Leave 5:00`), never a countdown, and the mark, not the app's name.
- They and the countdown stay still: no drift, no bob, no track.
- Their words use the rider's own minutes and the trip decision, never the location in memory. The one exception is the running trip in [live/](app/src/main/kotlin/dev/whenboat/app/live/AGENTS.md).
- One thing learned from location reaches them: the [too-far flag](../docs/domain/travel-time.md#the-too-far-flag), which takes the leave time away for up to 10 minutes. It holds a terminal, a way and a time, never a place.
- They never show a connection, an advisory banner or how far away the rider is. Of them, only the live countdown and a trip say when the boat arrives.

### Honest about data

- A timetable that is out of date or missing shows the engine's words for that. Never make up a time, and never call it "no service".
- Nothing reads the disk on the main thread at launch. Off the screen, wait for `AppGraph.ready()` before reading a timetable; receivers do it through `async`.
- Read settings through `Profile.settingsNow()` or `settingsData`, and write through `Profile.settings` ([settings/](app/src/main/kotlin/dev/whenboat/app/settings/AGENTS.md)).

### WhenBoat and Woodstock

- Shared code asks `Variant.current` what the product has, and calls the functions that both `variant/VariantUi.kt` files have, such as `VariantMainScreen` and `variantRoutes`. It never copies a rule for one product.
- A change for Woodstock never changes WhenBoat ([src/woodstock](app/src/woodstock/AGENTS.md)).

### Links

- `https://whenboat.app/boat/…`, a shared boat, is the only https link claimed or read (`DeepLinkTest`, and the service's `config.test.ts`). Android checks the claim against `web/public/.well-known/assetlinks.json`, so it holds only for builds that Google Play signs.
- `MainActivity` is exported, so any app can send it any link. A link to a pair the timetable or the product doesn't have changes nothing, and no link starts a trip ([android.md](../docs/platforms/android.md#deep-links)).

### Firebase, Google Play and what leaves the phone

- Their libraries are on phones only, never in `quest`: Firebase Messaging, once the rider turns on [route alerts](app/src/main/kotlin/dev/whenboat/app/push/AGENTS.md); Firebase Crashlytics, once they [share crash reports](../docs/flows/sharing.md#send-crash-reports); and Google Play's review and age libraries. No analytics library.
- Feature counts and a rough distance go to WhenBoat only once the rider shares them, with no ID ([sharing](../docs/flows/sharing.md)).
- No route counts are sent: `whenboat.telemetryAvailable=false` in `gradle.properties` leaves `AppGraph.telemetry` null, with no switch, no file and no text about them. If they come back they are opt-in ([android.md](../docs/platforms/android.md#telemetry)). `RouteCountsOffTest`, `WoodstockRouteCountsOffTest` and `AppGraphTest`'s `v1*` cases fail if they return by accident.

## Versions, licenses and signing

- Versions are pinned in `gradle/libs.versions.toml` and in each `gradle.lockfile`. compileSdk is 37, targetSdk 36 and minSdk 29. The note in the catalog lists the libraries to raise together.
- `versionName` is the Apple apps' `MARKETING_VERSION` (`LicensesTest`).
- A new library's license goes in the app and in the notices ([ui/](app/src/main/kotlin/dev/whenboat/app/ui/AGENTS.md#licenses)).
- A new source set goes in detekt's list too ([android.md](../docs/platforms/android.md#lint-and-ci)).
- A release build is signed with the gitignored `keystore.properties`. In the [release workflow](../docs/release/ci-release.md) the `ANDROID_UPLOAD_*` environment variables win over it, and the build number comes from the release tag as `-Pwhenboat.versionCode`.
- Icons, the horn and the splash come from `web/brand/` through `make assets`. Never edit them here.
