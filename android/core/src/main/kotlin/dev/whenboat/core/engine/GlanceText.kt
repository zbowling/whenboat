// Text for surfaces that cannot tick every minute (home-screen widgets): they
// show the absolute leave-by time and redraw once when it changes.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

data class GlanceText(
    val headline: String,
    val detail: String?,
)

/**
 * `Leave 5:00` / `5:20 ferry to Alameda Seaplane` while a boat is catchable
 * today; otherwise the engine's own headline and detail. Never a countdown.
 */
fun glanceText(
    answer: Answer,
    board: DepartureBoard,
    clock: ClockFormat,
): GlanceText {
    val p = answer.primary
    return if (p != null && (answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow)) {
        val tz = board.timeZone
        GlanceText(
            headline = "Leave ${clockTime(p.leaveBy, tz, clock)}",
            detail = "${clockTime(parseInstant(p.sailing.scheduledDeparture), tz, clock)} ferry to ${board.to.shortName}",
        )
    } else {
        GlanceText(answer.text.headline, answer.text.detail)
    }
}

/**
 * When absolute-time surfaces must redraw: the earliest of the next
 * terminal-local midnight and just after the chosen sailing's leave-by passes
 * (a different sailing becomes the answer). These are [nextTextChange]'s
 * midnight and leave-by instants without its minute countdown, which glance
 * surfaces never show; outside leave states the two are identical. Callers
 * also redraw at the next direction change.
 */
fun glanceNextChange(
    answer: Answer,
    now: Instant,
): Instant {
    val midnight = nextMidnight(now, answer.timeZone)
    val leaveBy = answer.primary?.leaveBy?.plusMillis(1) ?: return midnight
    return minOf(leaveBy, midnight)
}
