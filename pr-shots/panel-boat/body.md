## What and why

Tapping a ferry in the timetable shows it in the answer panel, but the panel didn't say which boat it is, and there was no way from the answer to that boat on the map. Now the panel says `Likely boat: Argo` when the boat is known, for the next ferry or the one tapped. Tapping that line opens Live boats on the boat. Web board, iPhone, iPad, Mac and Android.

## How it works

- The first live report after the tap finds the boat by name. It is picked, centred on the map and scrolled to in the list.
- A likely boat can be known while it reports no position. Then Live boats says `The Argo isn't reporting where it is right now.` and the map stays where it opened.
- With no likely boat, the line isn't there. The answer, the rows and reminders don't change.
- Not in the Mac's menu-bar window, widgets, the watch, Siri, notifications or Woodstock.
- No new requests and no API change.

The words and the name match are in `service/fixtures/labels` (`boats`, `boatFinds`) and run in Swift, Kotlin and TypeScript. In words: `docs/flows/likely-boat.md#name-it-on-the-answer` and `docs/flows/live-boats.md#find-the-boat-from-the-answer`.

## Products touched

- [x] Fixtures / spec (`service/fixtures/`)
- [ ] Service
- [x] Web
- [x] Apple
- [x] Android
- [ ] Docs only

## Screenshots

| iPhone, next ferry | iPhone, a tapped ferry | After the tap | Not reporting |
|---|---|---|---|
| <img src="https://raw.githubusercontent.com/zbowling/whenboat/SHA/pr-shots/panel-boat/iphone-panel.png" width="200" alt="The answer panel on iPhone with its likely boat"> | <img src="https://raw.githubusercontent.com/zbowling/whenboat/SHA/pr-shots/panel-boat/iphone-tapped.png" width="200" alt="The answer panel for a ferry tapped in the timetable"> | <img src="https://raw.githubusercontent.com/zbowling/whenboat/SHA/pr-shots/panel-boat/iphone-found.png" width="200" alt="Live boats with the boat picked"> | <img src="https://raw.githubusercontent.com/zbowling/whenboat/SHA/pr-shots/panel-boat/iphone-missing.png" width="200" alt="Live boats saying the boat isn't reporting"> |

| Web | Web, after the tap | Android | iPad |
|---|---|---|---|
| <img src="https://raw.githubusercontent.com/zbowling/whenboat/SHA/pr-shots/panel-boat/web-panel.png" width="200" alt="The answer panel on the web board"> | <img src="https://raw.githubusercontent.com/zbowling/whenboat/SHA/pr-shots/panel-boat/web-found.png" width="200" alt="Live boats on the web with the boat picked"> | <img src="https://raw.githubusercontent.com/zbowling/whenboat/SHA/pr-shots/panel-boat/android-panel.png" width="200" alt="The answer panel on Android"> | <img src="https://raw.githubusercontent.com/zbowling/whenboat/SHA/pr-shots/panel-boat/ipad.png" width="260" alt="The answer panel on iPad"> |

## Checks

- Web: 4,750 unit tests, 369 Chromium browser tests, `astro check`, lint. WebKit not run locally.
- Service: fixtures in sync, types, 725 unit tests.
- Android: `:core` tests, unit tests for all three flavors, WhenBoat screenshots, detekt, spotless, WhenBoat lint. Not run on an emulator or a device.
- Apple: lint, 772 Swift tests, builds for iPhone and iPad, Mac, watch and Woodstock. The new UI tests pass on iPhone and iPad simulators, and with live data the tap found the Gemini and the Dorado.
- Also failing on `main`: the UI test `testTappingABoatShowsItsCaption`, and now and then `testLargestText` and the light timetable's contrast audit.
- Not checked: the Mac app on screen, the spoken announcement for a missing boat, and a real device.
