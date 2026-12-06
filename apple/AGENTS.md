# apple/ — AGENTS.md

One Xcode project, `WhenBoat.xcodeproj`, is generated from `project.yml` by
XcodeGen and committed. It contains:

| Target | Platform | Sources |
|---|---|---|
| `WhenBoat` | iOS 18+ / iPadOS 18+ / macOS 15+ (one multiplatform target, incl. Mac menu-bar extra) | `WhenBoat/` |
| `WhenBoatWidgets` | iOS widget extension (home + Lock Screen) | `Shared/Widgets/` + `WhenBoatWidgets/` |
| `WhenBoatWatch` | watchOS 11+ app | `WhenBoatWatch/` |
| `WhenBoatWatchWidgets` | watch complications (WidgetKit) | `Shared/Widgets/` + `WhenBoatWatchWidgets/` |
| `WhenBoatKit` (local package) | all | `WhenBoatKit/Sources/WhenBoatKit` (domain, data), `WhenBoatUI` (tokens + views) |

## Commands

```bash
make lint-apple                      # swift-format + SwiftLint (strict)
make test-apple                      # swift test: every service/fixtures case (needs Xcode, not just CLT)
make apple-project                   # regenerate the .xcodeproj after editing project.yml
make build-apple                     # iOS sim + macOS + watchOS builds, unsigned
make run-ios                         # demo mode at the screenshot instant in the simulator
```

Open in Xcode with `open apple/WhenBoat.xcodeproj`. Use the `WhenBoat`
scheme for iPhone, iPad and Mac, and the `WhenBoatWatch` scheme for the watch.

## Invariants

- Domain logic lives only in `WhenBoatKit`. Views render
  `ClockState`/`Answer`; they never compute.
- `WBClock` is injected everywhere (app, watch, widget provider, App
  Intent); the stopwatch measures elapsed time with `ContinuousClock`.
  Surfaces wake at `ClockState.nextRefresh` / `Engine.nextTextChange`
  (which includes terminal-local midnight) and never poll. Launch
  arguments: `-WBDemo YES`, `-WBFixedNow 2026-12-07T16:48:00-08:00`,
  `-WBClock h24`, `-WBOpen timetable|reminder|settings|setup`.
- Demo mode uses its own settings suite and cache directory (phone and
  watch), so it never touches real data, and never talks to the paired watch.
- The timetable cache is excluded from backups; settings and reminders are
  backed up.
- Widgets and complications show the absolute leave-by time. Only the app
  and the watch app count down.
- Reminder confirmations come from `ReminderPlanner`, and they appear only
  after `UNUserNotificationCenter.add` succeeds.
- Owner inputs belong in `Config/Base.xcconfig` (DEV values) or the
  untracked `Config/Local.xcconfig`. Never commit a team ID or certificates.
