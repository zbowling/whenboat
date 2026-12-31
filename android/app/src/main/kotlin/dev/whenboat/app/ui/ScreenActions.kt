// Inputs and callbacks for the stateless screen composables, kept apart so
// the screens can be rendered in tests and previews with fakes.
package dev.whenboat.app.ui

import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.core.engine.BoatLabel
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.LiveLine
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.SharingAction
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

data class MainActions(
    val onFlip: () -> Unit = {},
    val onRoute: () -> Unit = {},
    val onAnswer: () -> Unit = {},
    val onMyWay: (() -> Unit)? = null,
    /** Location is off: `On my way` is greyed, and [onMyWay] opens the location sheet. */
    val onMyWayNeedsLocation: Boolean = false,
    val onStopTrip: (() -> Unit)? = null,
    /** The boat [onStopTrip] is about (`5:20 ferry`), only while the panel shows another one. */
    val tripFerry: LiveLine? = null,
    /** A row's tap: its boat in the panel ([RowUi.shows]). */
    val onRow: (String) -> Unit = {},
    /** A tapped row's boat is in the panel, which hasn't been brought into view yet; [onPanelInView] once it has. */
    val panelAsked: Boolean = false,
    val onPanelInView: () -> Unit = {},
    /** `Show 5:20 ferry` under a picked boat. */
    val onBackToNext: () -> Unit = {},
    /** The panel's likely boat ([MainUiState.boat]): Live boats, on that boat. */
    val onBoat: (BoatLabel) -> Unit = {},
    val onTimetable: () -> Unit = {},
    val onSetup: () -> Unit = {},
    val onBackToCommute: () -> Unit = {},
    val onRetry: () -> Unit = {},
    val onNoticeAlternative: (String) -> Unit = {},
    val onDismissNotice: (String) -> Unit = {},
    /** Woodstock's direction switch: show this pair (and remember it on the device). */
    val onDirection: (BrowseRoute) -> Unit = {},
    /** The `Getting there` row under the route: the same write as Settings' (and an own-time FROM's estimate back). */
    val onGettingThere: (GettingThere) -> Unit = {},
    /** The row's `Time to {FROM}` dialog: FROM's typed minutes, as Settings' `Time to` row writes them. */
    val onTypedTime: (Int) -> Unit = {},
    /** A greyed way of getting there, or `Turn on location`: the location sheet. */
    val onTurnOnLocation: () -> Unit = {},
    /** The location sheet's `Set a custom time`: the row's dialog opens once, then [onCustomTimeAsked]. */
    val customTimeAsked: Boolean = false,
    val onCustomTimeAsked: () -> Unit = {},
    /** Woodstock's `Show on Lock Screen` under the answer: the countdown for the next shuttle (decision 13a). */
    val onShowOnLockScreen: () -> Unit = {},
    /** The directions button (docs/design/directions.md): the activity's [openDirections]; tests pass a fake. */
    val onDirections: (DirectionsUi) -> Unit = {},
    /** Route alerts for the route on screen: the bell after TO's name. Null: no bell. */
    val bell: RouteBellUi? = null,
    /** `Want more exact times?` is on screen: its answer. Null: it isn't. */
    val onExact: ((Boolean) -> Unit)? = null,
    /** Where the rider leaves from and when they need to be there (docs/design/arrive-by.md). */
    val ends: EndsActions = EndsActions(),
)

/** What an advisory banner or `Notices for this route` can do. */
data class AdvisoryActions(
    val onOpenList: () -> Unit = {},
    val onDismiss: (String) -> Unit = {},
    val onOpenUrl: (String) -> Unit = {},
)

data class SettingsActions(
    val onEditCommute: (String?) -> Unit,
    val onMakeDefault: (String) -> Unit,
    val update: ((AppSettings) -> AppSettings) -> Unit,
    val onSyncNow: () -> Unit,
    val onReset: () -> Unit,
    val onDemo: (Boolean) -> Unit,
    /** `Estimate from my location`: on asks for location if it isn't granted; off drops everything in memory. */
    val onLocation: (Boolean) -> Unit = {},
    /** Reads the location grant again (back from system settings). */
    val onRefreshLocation: () -> Unit = {},
    /** `More exact times`: a rounded place may be sent to the router. */
    val onExact: (Boolean) -> Unit = {},
    /** The commute model's `Trips WhenBoat remembers`: opens its page. */
    val onTrips: () -> Unit = {},
    /** `Help improve WhenBoat`: null where the section isn't shown (no such build, or the age range says no). */
    val onSharing: ((SharingAction) -> Unit)? = null,
    /** `What it can do`: the first launch's clips again; null where the product has none. */
    val onClips: (() -> Unit)? = null,
    val armed: ArmedList = ArmedList(),
    /** Route alerts; null where the build, the phone or the demo has none, and the section isn't shown. */
    val routeAlerts: RouteAlertsUi? = null,
    /** There is a 3D map to light. */
    val bay3d: Boolean = true,
)

/** The reminders still waiting to sound, each with its `Remove`, in Settings' Leave alerts (as on iPhone). */
data class ArmedList(
    val reminders: List<ArmedReminder> = emptyList(),
    val clock: ClockFormat = ClockFormat.H12,
    val onRemove: (key: String) -> Unit = {},
)

data class SheetView(
    val state: SheetState,
    val board: DepartureBoard,
    val now: Instant,
    val clock: ClockFormat,
    val existing: ArmedReminder?,
    val alternatives: List<Pair<String, String>>,
    /** How [existing] can actually arrive: on time, about then, or not heard at all. */
    val delivery: ReminderDelivery = ReminderDelivery.OnTime,
    /** The From and To rows: the terminals' names (Woodstock: its dock labels). */
    val fromLabel: String = board.from.name,
    val toLabel: String = board.to.name,
    /**
     * The engine's cannot line (`Can't walk to the 5:20 PM ferry in time`,
     * [ReminderSheetController.cannotLine]) while the main screen's row for
     * this sailing says it can't be reached in time; null otherwise. Worked
     * out from the live clock and fix on every recompute, as the row is, so it
     * comes and goes with it. Location-derived, so never saved.
     */
    val cannotLine: String? = null,
    /** `Show on Lock Screen` / `Remove from Lock Screen` and `On my way`, when offered (null: neither). */
    val live: LiveOffer? = null,
    /** The engine's `Times in Pacific Time` when the device's zone isn't the timetable's (as on Apple), else null. */
    val zoneNote: String? = null,
    /** The engine's language for the sheet's engine words. */
    val lang: String = ENGLISH,
)

/** The engine's zone note for a sheet on [board] (`AnswerText.zoneNote`): the same words as the main screen's. */
fun sheetZoneNote(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    deviceZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): String? = if (deviceZone == board.timeZone) null else computeAnswer(board, now, plan, deviceZone, clock, lang = lang).text.zoneNote

/** The sheet's live actions: the countdown with no alert, and On my way (WhenBoat). */
data class LiveSheetActions(
    val onShow: () -> Unit = {},
    val onRemove: () -> Unit = {},
    val onMyWay: () -> Unit = {},
    /** `Stop` during a trip. */
    val onStop: () -> Unit = {},
)

/** `From where you are` besides the settings: the grant now. Browsing by car takes the table's parking, with no stepper. */
data class LocationUi(
    val access: LocationAccess = LocationAccess.Denied,
    /** `More exact times` is on or off; null where it isn't offered. */
    val exact: Boolean? = null,
    /** The commute model's `Your timing`: the remembered trips and the estimate from here (null: commute-era settings). */
    val trips: TripSettingsUi? = null,
    /** Location could be on and isn't: a `Time to …` nobody set reads `Not set`. */
    val unset: Boolean = false,
)
