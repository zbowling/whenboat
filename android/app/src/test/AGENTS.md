# App tests

WhenBoat's tests on the JVM, from models and storage to whole screens and screenshots.
The engine's fixtures run in `:core`; Woodstock's own tests are in `src/testWoodstock`, and Horizon OS's in `src/testQuest` and `src/testQuestDebug`; none needs a phone.
Start with [Demo.kt](kotlin/dev/whenboat/app/Demo.kt), a rider with settings and a timetable, and [Synthetic.kt](kotlin/dev/whenboat/app/Synthetic.kt), a timetable on fixed dates.
How the goldens are recorded and what else runs is in [android.md](../../../../docs/platforms/android.md#tests-and-checks).

## Which app a test runs for

This folder compiles for every flavor, and the whenboat tasks run all of it. The woodstock tasks run only `dev.whenboat.app.woodstock.*`, and the quest tasks only `dev.whenboat.app.quest.*` and `PanelLayoutTest`. A test that needs one of Google Play's own fakes goes in `src/testWhenboat`.

## Dates and data

- A test that needs fixed dates uses `Synthetic` with `FakeService`, never the shipped timetable, whose dates move with every bundle. `BundledTimetableTest` checks the shipped one against its sidecar file; `NearYouTest` and `TripScreenshotTest` read it only for its terminals.
- A test's rider is `Demo.settings`, not `AppSettings()`.
- No test opens another app: fake `MainActions.onDirections`. Location tests use a fake source or Robolectric's stand-in for Android's.

## Robolectric and the app's start

- A Robolectric test runs on `TestWhenBoatApplication` ([robolectric.properties](resources/robolectric.properties)), which stops the app's start-up after each test. Robolectric's notifications are one static map, so a start-up left running could cancel a later test's countdown.
- A test that reads posted notifications runs on a plain `Application` (`@Config(application = Application::class)`), because the real one's start-up cancels countdowns.
- Keep `WhenBoatApplication` open. `TestHarnessTest` fails if the properties file goes missing.

## Accessibility audit

`AccessibilityAuditTest` checks the screens against the baseline in `a11y/`. `WHENBOAT_A11Y_RECORD=1` records it again: read the difference first.

<!-- files -->

Up: [android](../../../AGENTS.md)

<!-- /files -->
