# WhenBoat for Android

One answer for your usual ferry: "Leave in 12 min". Kotlin, Jetpack Compose,
minSdk 29, target/compile SDK 36. Architecture and verification notes:
[`docs/platforms/android.md`](../docs/platforms/android.md).

## Requirements

- JDK 21 (pinned in `mise.toml`): `mise install` in this directory.
- Android SDK with `platforms;android-36` and `build-tools;36.1.0`.
- Nothing else: the Gradle wrapper downloads Gradle 9.9.3.

```bash
cd android
export JAVA_HOME=$(mise where java)
export ANDROID_HOME=~/Library/Android/sdk   # or create local.properties with sdk.dir
```

## Build, test, lint

```bash
./gradlew :app:assembleDebug                  # app/build/outputs/apk/debug/app-debug.apk
./gradlew :core:test                          # golden fixtures from ../service/fixtures
./gradlew :app:testDebugUnitTest              # reminders, settings migration, telemetry, sync, models
./gradlew :app:verifyRoborazziDebug           # JVM screenshot tests vs app/src/test/screenshots
./gradlew :app:recordRoborazziDebug           # re-record screenshot goldens
./gradlew spotlessCheck detekt :app:lintDebug # ktlint, detekt, Android Lint
./gradlew spotlessApply                       # fix formatting
```

CI runs the same commands (`.github/workflows/android.yml`).

## Run

Android Studio: open the `android/` directory (not the repository root), let
Gradle sync, choose the `app` run configuration and a device running Android
10 or later.

Command line, with an emulator or device attached:

```bash
./gradlew :app:installDebug
adb shell am start -n dev.whenboat.app/.MainActivity
```

### Data

Debug builds read the local service at `http://10.0.2.2:8787` (the emulator's
alias for the host). Start it with `cd service && npm run demo:seed && npm run dev`.
Without it, the app says "No timetable yet" and never invents times.

### Demo mode (debug builds only)

A synthetic timetable built from the golden fixtures, with the clock pinned.
Every screen shows a "Demo timetable" marker.

```bash
adb shell am start -n dev.whenboat.app/.MainActivity \
  --ez whenboat.demo true --es whenboat.fixedNow 2026-12-07T16:48:00-08:00
# simulate a cancellation of the 5:20 (T1720) via synthetic realtime:
adb shell am start -n dev.whenboat.app/.MainActivity \
  --ez whenboat.demo true --es whenboat.fixedNow 2026-12-07T15:30:00-08:00 --es whenboat.demo.cancel T1720
# back to live data:
adb shell am start -n dev.whenboat.app/.MainActivity --ez whenboat.demo false
```

Also available as a switch at the bottom of Settings in debug builds.

## Configuration (owner inputs)

`gradle.properties` holds development defaults; override with `-P`:

| Property | Default | Meaning |
|---|---|---|
| `whenboat.applicationId` | `dev.whenboat.app` | Placeholder application id |
| `whenboat.apiBase.debug` | `http://10.0.2.2:8787` | Debug API base |
| `whenboat.apiBase.release` | `https://api.whenboat.example` | Placeholder production API |
| `whenboat.webHost` | `whenboat.example` | Verified https links and Privacy/Terms/Licenses/Support pages |

Release signing reads an untracked `android/keystore.properties`
(`storeFile`, `storePassword`, `keyAlias`, `keyPassword`); without it the
release build is unsigned. Never commit keys.

## Dependencies

All versions are pinned in `gradle/libs.versions.toml`; resolved graphs are
locked in `core/gradle.lockfile` and `app/gradle.lockfile`. After changing a
dependency: `./gradlew resolveAndLockAll --write-locks`.
