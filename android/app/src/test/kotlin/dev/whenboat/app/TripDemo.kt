package dev.whenboat.app

import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.here.grant
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.trips.TripDevice
import dev.whenboat.app.trips.tripInput
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.TripsInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.chooseTrip
import dev.whenboat.core.engine.settlePick
import dev.whenboat.core.model.TravelTable
import java.time.Instant

/**
 * The commute model as the app composes it, without the app: one injected fix
 * at [spot] on the demo's synthetic travel table, the nearest-terminal hold,
 * `chooseTrip` over the demo timetable and the device file, then the lookup
 * for the trip it chose. What TripController and HereController do, in order.
 */
object TripDemo {
    /** A new install that said yes to location. */
    val located: AppSettings = AppSettings.fresh().copy(useLocation = true)

    const val SF = "sf-ferry-building"
    const val SEAPLANE = "alameda-seaplane"

    /** At the Ferry Building's gate. */
    val atSf = DemoLocation(37_795_500, -122_393_700, 10.0)

    /** About 1.4 km up Market Street from the Ferry Building: a walk. */
    val downtown = DemoLocation(37_795_500, -122_409_600, 10.0)

    /** About 6 km west of the Ferry Building: beyond the walk table, inside the bike table. */
    val sixKmWest = DemoLocation(37_795_500, -122_462_000, 10.0)

    /**
     * About 7 km south of the Ferry Building: no terminal nearer by enough,
     * so the engine names candidates (the Ferry Building, Seaplane Lagoon,
     * Main Street), not a terminal.
     */
    val between = DemoLocation(37_730_000, -122_393_700, 10.0)

    /**
     * The Oakland Zoo: about 13 km east of Oakland's terminal and more than
     * 20 km from the Ferry Building, so the demo table names candidates and
     * not every terminal is near.
     */
    val oaklandZoo = DemoLocation(37_750_900, -122_147_600, 10.0)

    /** Far from every terminal: outside the table, and past the journey line's 60 km on either axis. */
    val farAway = DemoLocation(38_500_000, -121_500_000, 10.0)

    /** About 34 km north of the Ferry Building: outside the walk and drive grids, inside the journey line's reach. */
    val outOfTown = DemoLocation(38_100_000, -122_393_500, 10.0)

    @Suppress("LongParameterList") // One scene: the clock, the settings, where the fix is, the grant and the device file.
    fun inputs(
        now: Instant,
        settings: AppSettings = located,
        spot: DemoLocation? = null,
        access: LocationAccess = LocationAccess.Precise,
        device: TripDevice = TripDevice(),
        snapshot: TimetableSnapshot = Demo.snapshot(),
        hint: Boolean = false,
        table: TravelTable = DemoTravel.table,
    ): UiInputs {
        val on = settings.useLocation && access == LocationAccess.Precise
        val fix = spot?.takeIf { on }?.let { Fix(it.latE6, it.lonE6, it.accuracyMeters, null, now, injected = true) }
        var state = HereState.Empty
        if (fix != null) state = state.located(fix, table, null, now, access.grant())
        val held = state.located().takeIf { on }
        val pick = settlePick(device.pick, held, now)
        val seed = settings.seed?.let { TripPair(it.from, it.to) }
        val choice = chooseTrip(snapshot.tripInput(now, device.memory, pick, held, seed))
        val base =
            UiInputs(
                snapshot,
                settings,
                emptyList(),
                now,
                "America/Los_Angeles",
                ClockFormat.H12,
                here = HereInputs(state, access),
                driver = DriverDefaults.of(table),
                trips = TripsInputs(device.memory, null, on, choice, hint),
            )
        val route = mainUiState(base, null).hereRoute
        if (route != null && fix != null) state = state.lookedUp(table, route, now)
        return base.copy(here = HereInputs(state, access))
    }
}
