// Driver defaults (docs/domain/travel-time.md "Driver defaults"):
// the boarding-line windows, when the footnote notes the line may be long.
// Pure. Pinned by service/fixtures labels `lineNote` and the `line-*` scenarios.
package dev.whenboat.core.engine

import dev.whenboat.core.model.LineWindow
import java.time.Instant

/** A plan's boarding-line windows: the from-terminal's windows and the zone they are written in. */
data class PlanLine(
    val timeZone: String,
    val windows: List<LineWindow>,
)

/**
 * Whether a sailing is in one of its from-terminal's boarding-line windows
 * (docs/domain/travel-time.md "Driver defaults"; pinned by labels
 * `lineNote`): the scheduled departure's ISO weekday and local HH:MM, by the
 * terminal's own clock, both window ends inclusive. It decides the footnote's
 * note only and never changes a leave-by, for any way of getting there.
 */
fun inLineWindow(
    line: PlanLine?,
    scheduledDeparture: Instant,
): Boolean {
    if (line == null || line.windows.isEmpty()) return false
    val local = localDateTime(scheduledDeparture, line.timeZone)
    val day = local.dayOfWeek.value
    val hhmm =
        local
            .toLocalTime()
            .withSecond(0)
            .withNano(0)
            .toString()
    return line.windows.any { day in it.days && it.from <= hhmm && hhmm <= it.to }
}
