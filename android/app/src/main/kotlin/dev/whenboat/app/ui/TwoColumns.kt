// Two columns in a wide Horizon OS panel (docs/design/horizon-os.md): the
// main screen on the leading side, the full timetable for the same pair
// beside it, as on iPad, the Mac window and the web board. Phones and
// tablets keep one column.
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.WB

/** From this window width the timetable sits beside the answer (the web board's 720 px). */
val TWO_COLUMNS_WIDTH: Dp = 720.dp

/**
 * Below this height a two-column panel (Meta VR Glasses open at 800 x 500dp)
 * puts the answer before the route, so the whole panel and its track are in
 * view without scrolling.
 */
val SHORT_PANEL: Dp = 600.dp

/**
 * Below this height a Horizon OS panel is a glance: the answer panel alone,
 * like the phone's widget. A rider shrinks WhenBoat to keep it beside other
 * apps; Horizon OS has no lock screen or widget to do that job.
 */
val GLANCE_HEIGHT: Dp = 360.dp

/** Whether a window this tall shows only the answer: the Horizon OS build only. */
fun glance(
    height: Dp,
    horizonOs: Boolean = BuildConfig.HORIZON_OS,
): Boolean = horizonOs && height < GLANCE_HEIGHT

/** The answer column's share of a window too narrow for a full 480dp column beside the timetable. */
private const val MAIN_SHARE = 0.55f

/** True inside the main column of two: the timetable is on screen, so the main screen leaves out its link to it. */
val LocalTimetableBeside = staticCompositionLocalOf { false }

/** Whether a window this size shows two columns: the Horizon OS build only, wide and not short. */
fun twoColumns(
    width: Dp,
    height: Dp,
    horizonOs: Boolean = BuildConfig.HORIZON_OS,
): Boolean = horizonOs && width >= TWO_COLUMNS_WIDTH && height >= SHORT_WINDOW

/** [main] alone, or [main] and [beside] side by side when [twoColumns] holds and there is a timetable to show. */
@Composable
fun TwoColumns(
    beside: (@Composable () -> Unit)?,
    main: @Composable () -> Unit,
) {
    val window = LocalWindowInfo.current.containerSize
    val (width, height) = with(LocalDensity.current) { window.width.toDp() to window.height.toDp() }
    if (beside == null || !twoColumns(width, height)) {
        main()
        return
    }
    Row(Modifier.fillMaxSize().background(WB.colors.bg)) {
        // The answer's column is the phone column (at most 480dp, as on iPad); the timetable takes the rest.
        Box(Modifier.width(minOf(MAX_COLUMN, width * MAIN_SHARE)).fillMaxHeight()) {
            CompositionLocalProvider(LocalTimetableBeside provides true) { main() }
        }
        Box(Modifier.width(1.dp).fillMaxHeight().background(WB.colors.rule))
        Box(Modifier.weight(1f).fillMaxHeight()) { beside() }
    }
}
