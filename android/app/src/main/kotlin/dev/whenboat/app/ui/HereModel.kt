// Location in the main screen's model (docs/domain/travel-time.md,
// "Interactions"): which way the rider gets there, the parking a drive's
// band takes, and the typed answer's `near`. Pure: the engine decides
// everything else from the in-memory HereState.
package dev.whenboat.app.ui

import dev.whenboat.app.here.HereRoute
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.nearDeparture
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

/** The browsing mode as the engine's: Walk or Drive only. */
fun AccessMode.browsingMode(): TravelMode = if (this == AccessMode.Drive) TravelMode.Drive else TravelMode.Walk

/**
 * The location side of [route]: a commute window's own mode and parking (a
 * window whose minutes already include parking takes the table's, since the
 * table's drive leaves parking out), else the browsing mode (Woodstock's
 * `Getting there`) and the rider's parking for it; `T` and whether it is the
 * rider's own from the plan; and `near` from the typed answer.
 */
fun hereRoute(
    route: RouteContext,
    board: DepartureBoard,
    settings: AppSettings,
    now: Instant,
): HereRoute {
    val w = route.window
    val mode = w?.let { TravelMode.of(it.mode.wire) } ?: settings.browse.mode.browsingMode()
    val parking =
        if (w != null) {
            w.parkingAndWalkMinutes.takeIf { w.mode == AccessMode.Drive && w.includesParkingAndWalk == false }
        } else {
            settings.browse.parkingMinutes
        }
    return HereRoute(
        from = route.from.id,
        to = route.to.id,
        mode = mode,
        accessMinutes = route.plan.accessMinutes,
        ownMinutes = route.plan.ownMinutes,
        parking = parking,
        near = nearDeparture(board, now, route.plan),
    )
}

/**
 * The main screen's location for [route]: with `Estimate from my location`
 * on, the route's location side and the engine's `here` from the in-memory
 * state; otherwise nothing, and the answer is the typed one.
 */
fun hereOf(
    inputs: UiInputs,
    route: RouteContext,
    board: DepartureBoard,
): Pair<HereRoute?, Here?> {
    val located = inputs.here?.takeIf { inputs.settings.estimateFromLocation } ?: return null to null
    val r = hereRoute(route, board, inputs.settings, inputs.now)
    return r to located.state.here(r, located.access, inputs.now)
}
