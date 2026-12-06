// One merged sentence for screen readers instead of the visual fragments,
// with day periods spelled out so it is unambiguous when heard.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

private fun plural(
    n: Long,
    unit: String,
) = if (n == 1L) "$n $unit" else "$n ${unit}s"

/** `Leave in 12 minutes` / `Leave in 1 hour 15 minutes` / `Leave at 6:50 AM`. */
private fun spokenHeadline(
    p: Primary,
    tz: String,
    clock: ClockFormat,
): String {
    val s = p.secondsRemaining
    val minutes = s / SECONDS_PER_MINUTE
    val h = minutes / MINUTES_PER_HOUR
    val m = minutes % MINUTES_PER_HOUR
    return when {
        s < LEAVE_NOW_SECONDS -> "Leave now"
        minutes < MINUTES_PER_HOUR -> "Leave in ${plural(minutes, "minute")}"
        minutes < COUNTDOWN_LIMIT_MINUTES && m == 0L -> "Leave in ${plural(h, "hour")}"
        minutes < COUNTDOWN_LIMIT_MINUTES -> "Leave in ${plural(h, "hour")} ${plural(m, "minute")}"
        else -> "Leave at ${fullTime(p.leaveBy, tz, clock)}"
    }
}

/**
 * One sentence for screen readers, e.g.
 * `Leave in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.`
 * Every time is heard with its day period, notes included (`… for the 5:00 PM ferry`).
 */
fun spokenAnswer(
    answer: Answer,
    board: DepartureBoard,
    plan: Plan,
    clock: ClockFormat,
    now: Instant,
): String {
    val tz = board.timeZone

    fun t(at: Instant) = fullTime(at, tz, clock)
    val heard = spokenLines(board, now, plan, clock)
    val p = answer.primary
    val leaving = p != null && (answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow)
    val parts =
        if (p != null && leaving) {
            val who = plan.placeLabel?.let { "Leave $it by" } ?: "Leave by"
            val n = answer.next
            val next =
                if (n != null &&
                    n.sailing.serviceDate == p.sailing.serviceDate
                ) {
                    "Next option: leave at ${t(n.leaveBy)}"
                } else {
                    "Last boat of the day"
                }
            listOf(
                spokenHeadline(p, tz, clock),
                "$who ${t(p.leaveBy)} for the ${t(parseInstant(p.sailing.scheduledDeparture))} ferry",
                next,
            ) +
                heard.notes.map { it.replace(" · ", ", ") }
        } else {
            listOfNotNull(answer.text.headline, heard.detail.replace(" · ", ", "), heard.next)
        }
    return (parts + listOfNotNull(answer.text.zoneNote)).joinToString(separator = ". ", postfix = ".")
}

/**
 * A glance surface's lines as heard: [title] and [detail] (what the tile
 * shows; in leave states the ferry, to which the surface adds its
 * destination), and the widget's [next].
 */
data class SpokenGlance(
    val title: String,
    val detail: String,
    val next: String?,
)

/**
 * The widget's and the tile's text for screen readers: what they show
 * (`Leave 5:00`, never a countdown), with day periods: `Leave 5:00 PM`,
 * `5:20 PM ferry`, `Next option: leave 5:45 PM`.
 */
fun spokenGlance(
    answer: Answer,
    board: DepartureBoard,
    plan: Plan,
    clock: ClockFormat,
    now: Instant,
): SpokenGlance {
    val tz = board.timeZone
    val heard = spokenLines(board, now, plan, clock)
    val p = answer.primary
    return if (p != null && (answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow)) {
        val ferry = "${fullTime(parseInstant(p.sailing.scheduledDeparture), tz, clock)} ferry"
        SpokenGlance("Leave ${fullTime(p.leaveBy, tz, clock)}", ferry, heard.next)
    } else {
        SpokenGlance(answer.text.headline, heard.detail.replace(" · ", ", "), heard.next)
    }
}
