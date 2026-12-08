// The Woodstock flavor's side of the product bridge (src/whenboat has the
// same functions for WhenBoat): Woodstock by WhenBoat's main screen, settings,
// dock labels and widget text, over WhenBoat's shared models and screens.
package dev.whenboat.app.variant

import androidx.compose.runtime.Composable
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.AdvisoryActions
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.TimetableUiState
import dev.whenboat.app.ui.TrackMotion
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WidgetUiState
import dev.whenboat.app.ui.rememberChromeWords
import dev.whenboat.app.ui.rememberEngineLanguage
import dev.whenboat.app.woodstock.Docks
import dev.whenboat.app.woodstock.ShuttleDirection
import dev.whenboat.app.woodstock.WoodstockMainScreen
import dev.whenboat.app.woodstock.WoodstockSettingsScreen
import dev.whenboat.app.woodstock.woodstockUiState
import dev.whenboat.app.woodstock.woodstockWidgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.model.TerminalRef
import java.time.Instant

@Composable
fun VariantMainScreen(
    state: MainUiState?,
    settings: AppSettings,
    snapshot: TimetableSnapshot,
    syncing: Boolean,
    reduceMotion: Boolean,
    actions: MainActions,
    advisoryActions: AdvisoryActions,
    returnedFrom: Screen?,
    onFocusReturned: () -> Unit,
    motion: TrackMotion,
) {
    WoodstockMainScreen(
        ui = woodstockUiState(state, settings, snapshot, motion.now(), rememberChromeWords(), rememberEngineLanguage()),
        syncing = syncing,
        reduceMotion = reduceMotion,
        actions = actions,
        advisoryActions = advisoryActions,
        returnedFrom = returnedFrom,
        onFocusReturned = onFocusReturned,
        motion = motion,
    )
}

@Suppress("UnusedParameter") // The same signature as WhenBoat's, which shows the last sync time.
@Composable
fun VariantSettingsScreen(
    settings: AppSettings,
    snapshot: TimetableSnapshot,
    now: Instant,
    clock: ClockFormat,
    demoOn: Boolean,
    syncing: Boolean,
    actions: SettingsActions,
    returnedFrom: Screen?,
    onFocusReturned: () -> Unit,
    location: LocationUi,
) {
    WoodstockSettingsScreen(settings = settings, snapshot = snapshot, demoOn = demoOn, actions = actions, location = location)
}

/** The full timetable's subtitle in dock labels, in the selected direction: `Alameda Landing → Jack London Square`. */
fun variantTimetable(
    state: TimetableUiState,
    fromId: String,
    toId: String,
    snapshot: TimetableSnapshot,
): TimetableUiState {
    val from = Docks.label(snapshot, fromId)
    val to = Docks.label(snapshot, toId)
    return state.copy(fromName = from, toName = to, subtitle = "$from → $to")
}

/** The reminder sheet's From and To: the dock labels. */
fun variantStopLabel(t: TerminalRef): String = Docks.label(t.id, t.name)

/** The widget follows the direction remembered in the app. */
fun variantWidgetUiState(inputs: UiInputs): WidgetUiState = woodstockWidgetUiState(inputs)

/**
 * Only the shuttle's two directions, `Towards Oakland` first: the default
 * route, and the only pairs a link, the switch or a stored setting may show.
 */
val variantRoutes: List<BrowseRoute>? = ShuttleDirection.entries.map { it.route }
