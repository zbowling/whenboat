// The WhenBoat flavor's side of the product bridge: where the shared app
// (MainActivity, the widget) asks "which screen, which words", WhenBoat
// answers with its own.
// src/woodstock has the same functions for Woodstock by WhenBoat.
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
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsScreen
import dev.whenboat.app.ui.TimetableUiState
import dev.whenboat.app.ui.TrackMotion
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WidgetUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.TerminalRef
import java.time.Instant

@Suppress("UnusedParameter") // Woodstock's screen also reads the settings and the snapshot (its dock labels).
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
    MainScreen(
        state = state,
        syncing = syncing,
        reduceMotion = reduceMotion,
        advisoryActions = advisoryActions,
        actions = actions,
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
    SettingsScreen(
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

/** The full timetable as WhenBoat titles it (`San Francisco → Alameda Seaplane`). */
@Suppress("UnusedParameter") // Woodstock retitles it with its dock labels.
fun variantTimetable(
    state: TimetableUiState,
    fromId: String,
    toId: String,
    snapshot: TimetableSnapshot,
): TimetableUiState = state

/** A terminal's name on the reminder sheet's From and To rows. */
fun variantStopLabel(t: TerminalRef): String = t.name

/** Live boats shows every boat in the bay. */
val variantLiveBoats: LiveBoatsScope? = null

/**
 * The board the reminder's words are planned on (the sheet's alert card,
 * the notification, a moved alert's notice): WhenBoat names terminals as the
 * data does, so it is the board as built.
 */
fun variantNamedBoard(board: DepartureBoard): DepartureBoard = board

/**
 * The reminder sheet's travel stepper, as iPhone's sheet words it:
 * `Travel to the terminal` (`Trayecto a la terminal`, `前往碼頭`), never
 * naming the way (iPhone's `ReminderSheet.swift`).
 */
@Composable
@Suppress("UnusedParameter") // Woodstock names the dock.
fun variantTravelLabel(fromLabel: String): String = stringResource(R.string.travel_to_terminal)

/** The home-screen widget's text: the leave-by time of the trip the app last chose. */
fun variantWidgetUiState(inputs: UiInputs): WidgetUiState = widgetUiState(inputs)

/** Every pair the timetable serves: WhenBoat has no fixed routes. */
val variantRoutes: List<BrowseRoute>? = null
