// Location in the main screen's model (docs/domain/travel-time.md,
// "Interactions"): which way the rider gets there, and the usual answer's
// `near`. Pure: the engine decides everything else from the in-memory
// HereState.
package dev.whenboat.app.ui

import dev.whenboat.app.here.HereRoute
import dev.whenboat.app.here.HereTravel
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.locationApplies
import dev.whenboat.core.engine.nearDeparture
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

/** The commute model's location side of [route]: `T`, the mode a fix is taken for, the table's own parking, and `near`. */
fun tripHereRoute(
    route: RouteContext,
    board: DepartureBoard,
    now: Instant,
): HereRoute =
    HereRoute(
        from = route.from.id,
        to = route.to.id,
        mode =
            when (route.trip.setting) {
                GettingThere.Drive -> TravelMode.Drive
                GettingThere.Bike -> TravelMode.Bike
                else -> TravelMode.Walk
            },
        accessMinutes = route.trip.usual.minutes,
        ownMinutes = true,
        // The terminal's usual parking (the table's park-and-walk): the commute model has no parking setting.
        parking = null,
        near = nearDeparture(board, now, route.plan.copy(paced = null)),
        trip = route.trip,
    )

/**
 * The commute model's travel for the main screen (commute-model.md section
 * 3): the in-memory state's paced plan with location on, else the usual time.
 * A pair whose boats leave from another gate than the travel table holds
 * (`locationApplies`) is always the usual time.
 */
fun tripTravel(
    inputs: UiInputs,
    route: RouteContext,
    board: DepartureBoard,
): Pair<HereRoute, HereTravel?> {
    val r = tripHereRoute(route, board, inputs.now)
    val located = inputs.here ?: return r to null
    val applies = locationApplies(route.from.pairTerminal(), route.to.pairTerminal())
    val on = inputs.trips.locationOn && applies && located.access == LocationAccess.Precise
    return r to located.state.travel(r, located.access, on, inputs.now, listed = located.lists(r.from, r.mode))
}
