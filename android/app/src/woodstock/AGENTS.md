# Woodstock by WhenBoat

The water shuttle app's own screens, dock names, widget text, name and icon.
Everything else is WhenBoat's shared code in `src/main`, so a rule or a sentence never goes here: change it there, and both apps get it.
Start with [Shuttle.kt](kotlin/dev/whenboat/app/woodstock/Shuttle.kt), its two directions and what the screen shows, then [VariantUi.kt](kotlin/dev/whenboat/app/variant/VariantUi.kt), where the shared app asks for Woodstock's screens.
The design is in [woodstock.md](../../../../docs/design/woodstock.md), and how it is built is in [android.md](../../../../docs/platforms/android.md#woodstock-by-whenboat-the-woodstock-flavor).

## Keeping the two apps apart

- WhenBoat never changes because of Woodstock: its tests and goldens in `src/test` pass as they are.
- Shared code reaches Woodstock only through `Variant`, the colour roles in `WhenBoatTheme.kt` and the functions both `VariantUi.kt` files have. Never copy a rule.
- Woodstock's colours are in `WhenBoatTheme.kt` beside WhenBoat's. `res/` here has its name, the widget's always-dark `widget_*` colours and the icons, which `make assets` writes. Never edit the icons.

## Only the shuttle

- Every pair passes `BrowseRoute.inProduct`, which reads `variantRoutes`: the route, the default pair, a pick, and board and sailing links. With no shuttle in the timetable there is no route, never another one. `woodstockUiState` drops an answer for any other pair.
- The dock names (`Alameda Landing`, `Jack London Square`) are never in an engine string.
- The direction is a pick like any other, kept on the phone only (`TripStore`), and Reset clears it. The time to each dock is that terminal's own usual time in settings.
- `Full timetable` lists the boat you're on, with its connection line and no arrival. The main screen doesn't.

## What it leaves out

- The [manifest](AndroidManifest.xml) removes the shortcuts, the Quick Settings tile, On my way with its service, permissions, receiver and alias, and `POST_PROMOTED_NOTIFICATIONS`. The channels for On my way and after a trip aren't made.
- It claims no link and no web address. Its notifications and widget open it with explicit `woodstock://` intents.
- The countdown (`Show on Lock Screen` under the answer, for the next shuttle and the one after) is built but off: `LiveFeatures.WOODSTOCK_COUNTDOWN`. Its alerts don't start one.

## A day with no boats

On `noServiceToday`, every Monday, there are no rows and no `Remind me to leave`, neither the action nor the panel's tap. The shared `AnswerPanel` does this only with `quietWithoutService = true`, which WhenBoat never passes.
