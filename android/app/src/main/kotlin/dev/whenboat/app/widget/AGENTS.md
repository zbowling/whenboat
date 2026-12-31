# The home-screen widget

Draws the leave time on the home screen, small and medium, and redraws it when its words change.
What it says is worked out in [WidgetUiState.kt](../ui/WidgetUiState.kt); Woodstock's words are in `src/woodstock`; colours are `widget_*` in `res/values*/colors.xml` and mirror [WhenBoatTheme.kt](../ui/theme/WhenBoatTheme.kt).
Start with [Widget.kt](Widget.kt) and the flow, [The glance](../../../../../../../../../docs/flows/glance.md).
The rules are in [android.md](../../../../../../../../../docs/platforms/android.md#widget).

## Drawing

- Set every attribute on every update. A launcher applies an update to the views it already shows, so a colour set in one state and left out of the next stays. The headline is `widget_num` only for the leave time, else `widget_ink`.
- The big number keeps `clipChildren="false"` on the two layouts above it, and its invisible shadow. They make room for its tracking on Android 10 to 14 ([why](../../../../../../../../../docs/platforms/android.md#the-big-number-is-never-cut), `WidgetNumberClipTest`).
- The medium layout shows only where `mediumMinSize` says every line fits (`ScreenshotTest`'s fit check).

## Keeping it true

- The next redraw is an exact alarm when Android allows one, always with a 10-minute window alarm behind it.
- It shows a clock time (`Leave 5:00`), never a countdown or an advisory. From location it knows only the [too-far flag](../../../../../../../../../docs/domain/travel-time.md#the-too-far-flag), and it redraws when that ends.

<!-- files -->

Up: [android](../../../../../../../../AGENTS.md)

## Files, by the doc they follow

### [Surfaces beyond the main screen](../../../../../../../../../docs/design/surfaces.md)

- [Widget.kt](Widget.kt): Native home-screen widget (RemoteViews), small and medium, in the calm v3 style: one sky panel, `Leave` / `5:00` / `5:20 ferry` / `to Alameda Seaplane`, the…

<!-- /files -->
