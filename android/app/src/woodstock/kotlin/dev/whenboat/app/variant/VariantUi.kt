// The Woodstock flavor's side of the product bridge (src/whenboat has the
// same functions for WhenBoat): Woodstock by WhenBoat's main screen, settings,
// dock labels and widget text, over WhenBoat's shared models and screens.
// Rules: docs/design/woodstock.md.
package dev.whenboat.app.variant

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import dev.whenboat.app.R
import dev.whenboat.app.data.LiveBoatsScope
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
import dev.whenboat.core.model.DepartureBoard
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
    WoodstockSettingsScreen(
        settings = settings,
        snapshot = snapshot,
        now = now,
        clock = clock,
        demoOn = demoOn,
        syncing = syncing,
        actions = actions,
        returnedFrom = returnedFrom,
        onFocusReturned = onFocusReturned,
        location = location,
    )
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

/** Live boats shows the two docks and the shuttle: MV Woodstock wherever it is, and any boat running in its place. */
val variantLiveBoats: LiveBoatsScope? =
    LiveBoatsScope(
        docks = listOf(Docks.ALAMEDA, Docks.JACK_LONDON).associateWith { Docks.label(it, null) },
        boatName = "Woodstock",
    )

/**
 * The board the reminder's words are planned on (the sheet's alert card,
 * the notification, a moved alert's notice), with the dock labels as its
 * terminals' short names, so they name the docks as the sheet's From and To
 * rows do (`Alameda Landing → Jack London Square`), never the data's
 * `Alameda Bohol Circle → Jack London Water Shuttle` beneath them.
 * Ids and the official names stay the data's.
 */
fun variantNamedBoard(board: DepartureBoard): DepartureBoard =
    board.copy(
        from = board.from.copy(shortName = Docks.label(board.from.id, board.from.shortName)),
        to = board.to.copy(shortName = Docks.label(board.to.id, board.to.shortName)),
    )

/**
 * The reminder sheet's travel stepper, as iPhone Woodstock's sheet words it:
 * `Time to {dock}` (`Time to Alameda Landing`, `Tiempo hasta Alameda
 * Landing`), the From row's dock label, as its settings say it.
 */
@Composable
fun variantTravelLabel(fromLabel: String): String = stringResource(R.string.time_to_dock, fromLabel)

/** The widget follows the direction remembered in the app. */
fun variantWidgetUiState(inputs: UiInputs): WidgetUiState = woodstockWidgetUiState(inputs)

/**
 * Only the shuttle's two directions, `Towards Oakland` first: the default
 * route, and the only pairs a link, the switch or a stored setting may show.
 */
val variantRoutes: List<BrowseRoute>? = ShuttleDirection.entries.map { it.route }
