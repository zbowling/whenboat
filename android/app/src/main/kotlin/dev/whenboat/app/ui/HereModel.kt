// Location in the main screen's model (docs/domain/travel-time.md,
// "Interactions"): which way the rider gets there, the parking a drive's
// band takes, and the typed answer's `near`. Pure: the engine decides
// everything else from the in-memory HereState.
package dev.whenboat.app.ui

import dev.whenboat.app.here.HereRoute
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.WindowSettings
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.locationApplies
import dev.whenboat.core.engine.nearDeparture
import dev.whenboat.core.engine.pairHere
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

/** The browsing mode as the engine's: Walk or Drive only. */
fun AccessMode.browsingMode(): TravelMode = if (this == AccessMode.Drive) TravelMode.Drive else TravelMode.Walk

/**
 * The parking a commute window's drive band takes: the number the window
 * saved (the rider's, or the terminal's usual value a new `No, add minutes
 * for it` starts at), else null (the table's park-and-walk). A window whose
 * minutes leave parking out but whose stepper never moved counts the
 * editor's 5 in its typed minutes ([WindowSettings.parkingMinutes]), but
 * never in the band: 5 is below most terminals' usual parking, and a smaller
 * band's upper bound lets a location leave-by come later (review of the
 * finding 2 fix, 2026-12-06).
 */
fun WindowSettings.bandParking(): Int? = parkingAndWalkMinutes.takeIf { mode == AccessMode.Drive && includesParkingAndWalk == false }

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
    val parking = if (w != null) w.bandParking() else settings.browse.parkingMinutes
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
    // Only with the switch on. A pair whose boats leave from other gates than
    // the travel table holds has no table (`pairHere`): the typed plan answers
    // and, near departure, the footnote reads `no estimate from here`.
    val located = inputs.here?.takeIf { inputs.settings.estimateFromLocation } ?: return null to null
    val r = hereRoute(route, board, inputs.settings, inputs.now)
    val applies = locationApplies(route.from.pairTerminal(), route.to.pairTerminal())
    return r to pairHere(located.state.here(r, located.access, inputs.now), applies)
}
