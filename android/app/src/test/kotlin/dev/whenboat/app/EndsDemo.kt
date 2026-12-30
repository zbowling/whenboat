package dev.whenboat.app

import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.trips.ArriveTime
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.trips.PlaceChoice
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.ToChoice
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.ui.EndsInputs
import dev.whenboat.app.ui.EndsSheetUi
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.learnedMinutes
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.parseInstant
import java.time.Instant

/**
 * Both ends of the trip in the demo, Mon 4:48 PM, San Francisco to Alameda:
 * the scenes of the Apple UI tests (`EndsTests`), location off unless a spot is given.
 */
object EndsDemo {
    const val SF = TripDemo.SF
    const val ALAMEDA = TripDemo.SEAPLANE
    val home = SavedPlace("home", "Home", 37_790_500, -122_399_500)
    val work = SavedPlace("work", "Work", 37_770_500, -122_289_000)
    val now: Instant = Demo.now
    val places = TripEnds(places = listOf(home, work))

    /** 15 minutes typed to the ferry. */
    val typed: AppSettings =
        TripDemo.located.copy(useLocation = false, terminals = mapOf(SF to TerminalTime(typedMinutes = 15, ownTime = true)))
    val untimed: AppSettings = TripDemo.located.copy(useLocation = false)

    val fromHome = places.leaving(SF, FromChoice.Place(PlaceChoice("home", GettingThere.Walk)))
    val toWork = places.going(ALAMEDA, ToChoice.Place(PlaceChoice("work", GettingThere.Walk)))

    fun by(
        clock: String,
        ends: TripEnds = toWork,
        setAt: Instant = now,
    ) = ends.copy(time = ArriveTime(parseInstant("2026-12-07T$clock:00-08:00"), setAt, SF, ALAMEDA))

    fun inputs(
        ends: TripEnds = places,
        settings: AppSettings = typed,
        spot: DemoLocation? = null,
        at: Instant = now,
    ): UiInputs {
        val base = TripDemo.inputs(at, settings = settings, spot = spot)
        return base.copy(ends = EndsInputs(ends, DemoTravel.table), trips = base.trips.copy(canLocate = true))
    }

    fun state(inputs: UiInputs): MainUiState = mainUiState(inputs, null)

    fun sheet(
        inputs: UiInputs,
        online: Boolean = true,
    ) = EndsSheetUi(
        state(inputs),
        checkNotNull(inputs.ends).on(checkNotNull(state(inputs).route)),
        inputs.settings.pace,
        inputs.learnedMinutes(ALAMEDA),
        inputs.now,
        inputs.clock,
        inputs.deviceZone,
        canLocate = true,
        online = online,
        searches = true,
    )
}
