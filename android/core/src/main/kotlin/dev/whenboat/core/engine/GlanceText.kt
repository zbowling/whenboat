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
 * When absolute-time surfaces must redraw: just after the chosen sailing's
 * leave-by passes (a different sailing becomes the answer). Null when no
 * sailing is known; callers also redraw at the next direction change and at
 * local midnight.
 */
fun glanceNextChange(answer: Answer): Instant? = answer.primary?.leaveBy?.plusMillis(1)
