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
 */
fun spokenAnswer(
    answer: Answer,
    board: DepartureBoard,
    plan: Plan,
    clock: ClockFormat,
): String {
    val tz = board.timeZone

    fun t(at: Instant) = fullTime(at, tz, clock)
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
                answer.text.notes.map { it.replace(" · ", ", ") }
        } else {
            listOfNotNull(answer.text.headline, answer.text.detail.replace(" · ", ", "), answer.text.next)
        }
    return (parts + listOfNotNull(answer.text.zoneNote)).joinToString(separator = ". ", postfix = ".")
}
