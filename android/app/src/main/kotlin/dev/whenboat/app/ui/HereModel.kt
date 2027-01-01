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

/**
 * The location side of [route]: the mode a fix is taken for, the table's own parking, `near` and the travel rules'
 * inputs. A pair the table has no minutes for ([HereRoute.covers]) takes a walk's fix, which the gate test needs.
 */
fun tripHereRoute(
    route: RouteContext,
    board: DepartureBoard,
    now: Instant,
): HereRoute {
    val covers = locationApplies(route.from.pairTerminal(), route.to.pairTerminal())
    return HereRoute(
        from = route.from.id,
        to = route.to.id,
        mode =
            when (route.trip.setting.takeIf { covers }) {
                GettingThere.Drive -> TravelMode.Drive
                GettingThere.Bike -> TravelMode.Bike
                else -> TravelMode.Walk
            },
        // The terminal's usual parking (the table's park-and-walk): the commute model has no parking setting.
        parking = null,
        near = nearDeparture(board, now, route.plan.copy(paced = null)),
        trip = route.trip,
        covers = covers,
    )
}

/**
 * The commute model's travel for the main screen (commute-model.md section
 * 3): the in-memory state's paced plan with location on, else the usual time.
 * A pair whose boats leave from another gate than the travel table holds
 * (`locationApplies`) has no estimate from here: the usual time, except that
 * standing at any of the terminal's gates is being at the terminal.
 */
fun tripTravel(
    inputs: UiInputs,
    route: RouteContext,
    board: DepartureBoard,
): Pair<HereRoute, HereTravel?> {
    val r = tripHereRoute(route, board, inputs.now)
    val located = inputs.here ?: return r to null
    val on = inputs.trips.locationOn && located.access == LocationAccess.Precise
    return r to located.state.travel(r, located.access, on, inputs.now, listed = r.covers && located.lists(r.from, r.mode))
}
