# App shortcuts

What a long press on the app's icon, or Google's assistant, can open. WhenBoat only.
Links are read in [Navigation.kt](../ui/Navigation.kt) (`DeepLink`) and acted on in [AppViewModel.kt](../ui/AppViewModel.kt) (`handleLink`); the Quick Settings tile is [LeaveTileService.kt](../tile/LeaveTileService.kt).
Start with [Shortcuts.kt](Shortcuts.kt). What each one opens is in [android.md](../../../../../../../../../docs/platforms/android.md#app-shortcuts).

## Rules

- `res/xml/shortcuts.xml` spells out `targetPackage="com.whenboat.app"`, because resources can't use placeholders. `GlanceSurfacesTest` fails when it and `whenboat.applicationId` differ.
- The ids and links say `morning`, `evening` and `commute/`, but the product has no named commutes. The older spoken names stay in the assistant's list only so a rider who still says them is understood.
