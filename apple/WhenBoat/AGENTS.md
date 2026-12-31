# The WhenBoat app

One app for iPhone, iPad and the Mac, with its Siri intents and bundled resources; Woodstock compiles most of its model, views and services too.

Rules and words don't belong here: they go in
[WhenBoatKit](../WhenBoatKit/Sources/WhenBoatKit/AGENTS.md). A component or
color that a widget or the watch also draws goes in
[WhenBoatUI](../WhenBoatKit/Sources/WhenBoatUI/AGENTS.md). Code that the widget
extension also compiles goes in [Shared](../Shared/AGENTS.md).

Start with [AppModel.swift](App/AppModel.swift), then
[ClockScreen.swift](Views/ClockScreen.swift), the main screen.

## Intents (`Intents/`)

- App-only intents, entities, snippets and the App Shortcuts live here. The
  intents that the widgets and the control use are in
  [SharedIntents.swift](../Shared/App/SharedIntents.swift).
- What intents read (`IntentContext`) and do (`ReminderActions`), without intent
  types, is [IntentSupport.swift](../Shared/App/IntentSupport.swift), which
  Woodstock compiles too.
- WhenBoatKit's `IntentAnswers` picks the state and the words of each answer
  ([siri.md](../../docs/domain/siri.md)). Intent strings come from the engine,
  never from the views. `IntentAnswersTests` and `AppShortcutsTests` check it.
- Woodstock's two App Shortcuts are its own
  ([WoodstockIntents.swift](../Woodstock/Intents/WoodstockIntents.swift)).

## Bundled data (`Resources/`)

Every file below is generated. Never edit one by hand, and run
`make apple-project` after adding a resource.

- **Timetable** (`Resources/Timetable/`): the real snapshot, from
  `make bundle-timetable`, which writes the watch's copy too. How it is installed
  is in the [engine's guide](../WhenBoatKit/Sources/WhenBoatKit/AGENTS.md#the-timetable-on-the-device).
- **Travel table** (`Resources/Travel/`): `npm run travel -- ship`, then
  `npm run content -- build`. It is read lazily, as part of the region pack
  (`RegionPack.swift`), and never by the watch or the widgets. With no table
  there is no estimate.
- **Content packs** (`Resources/Content/`): the app pack and the region pack, from
  `npm run content -- build`
  ([content-packs.md](../../docs/domain/content-packs.md)).
- **3D models** (`Resources/Bay/`): from `make assets`, for the iOS and Mac
  apps.
- **Icons, the horn and the splash:** from `web/brand` with `make assets`.

<!-- files -->

Up: [apple](../AGENTS.md)

## Folders with their own guide

- [App](App/AGENTS.md): The app's one observable model, `AppModel`, and the windows, tabs and sheets that show it
- [Mac](Mac/AGENTS.md): The menu-bar icon and its popover, the Dock setting, and what tells the app that a Mac window can be seen
- [Services](Services/AGENTS.md): The app's calls to the device, such as location, sound, haptics, push, map apps, the paired watch and crash reports
- [Views](Views/AGENTS.md): The app's screens, from the main clock to Live boats and Settings, which draw the engine's answer and never work one out

## Files, by the doc they follow

### [Siri, Shortcuts and Spotlight (phase 1)](../../docs/domain/siri.md)

- [Intents/Entities.swift](Intents/Entities.swift): Ferry terminals as Siri, Shortcuts and Spotlight know them, and the intent that opens one
- [Intents/Snippets.swift](Intents/Snippets.swift): Siri and Shortcuts snippets in the calm v3 style: the sky panel with the boat on the wave for the answer, plain rows for the list
- [Intents/WhenToLeaveIntent.swift](Intents/WhenToLeaveIntent.swift): Siri, Shortcuts and Spotlight

<!-- /files -->
