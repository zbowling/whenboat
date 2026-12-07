// Driver defaults (docs/domain/travel-time.md "Driver defaults", provisional):
// the boarding-line allowance a leave-by takes on busy boats. Pure. Pinned by
// service/fixtures labels `lineMinutes` and the `line-*` scenarios.
package dev.whenboat.core.engine

import dev.whenboat.core.model.LineWindow
import java.time.Instant

/** A plan's line allowance: the from-terminal's windows and the zone they are written in. */
data class PlanLine(
    val timeZone: String,
    val windows: List<LineWindow>,
)

/**
 * The boarding-line allowance one sailing's leave-by takes (docs/domain/
 * travel-time.md "Driver defaults"; pinned by labels `lineMinutes`). It goes
 * wherever a drive's parking is added: a plan that drives with its parking
 * kept apart, or a leave-by that comes from a drive band ([fromDriveBand]).
 * Then the largest `minutes` of the windows the sailing's scheduled departure
 * is in, by the terminal's own clock. 0 otherwise: never for a walker, or for
 * minutes that are the rider's own door-to-gate total.
 */
fun lineMinutes(
    plan: Plan,
    scheduledDeparture: Instant,
    fromDriveBand: Boolean = false,
): Int {
    val parts = plan.mode == TravelMode.Drive && (plan.parkingMinutes ?: 0) > 0
    val line = plan.line?.takeIf { parts || fromDriveBand } ?: return 0
    val local = localDateTime(scheduledDeparture, line.timeZone)
    val day = local.dayOfWeek.value
    val hhmm =
        local
            .toLocalTime()
            .withSecond(0)
            .withNano(0)
            .toString()
    return line.windows.filter { day in it.days && it.from <= hhmm && hhmm <= it.to }.maxOfOrNull { it.minutes } ?: 0
}
