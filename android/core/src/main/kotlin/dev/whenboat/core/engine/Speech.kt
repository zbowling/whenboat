// One merged sentence for screen readers instead of the visual fragments,
// with day periods spelled out so it is unambiguous when heard.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

/**
 * What screen readers hear for the answer: the lines as they are heard, every
 * time with its day period in 12-hour time (`Last boat today was 10:35 PM`,
 * `Past your usual leave time for the 5:00 PM ferry`), and in leave states the
 * leave line and next option as a sentence. No zone note (the answer has it).
 */
internal class HeardAnswer(
    val text: AnswerText,
    /** `Leave here by 4:54 PM for the 5:20 PM ferry`, in leave states. */
    val leaveLine: String?,
    /** `Next option: leave at 5:45 PM` or `Last boat of the day`, in leave states. */
    val nextLine: String?,
)

internal fun heardAnswer(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    clock: ClockFormat,
    here: Here? = null,
): HeardAnswer {
    val ctx = AnswerContext(board, now, plan, clock, here, ::fullTime)
    val state = ctx.state()
    val lines = ctx.lines(state)
    val p = ctx.primary?.takeIf { state == AnswerState.Leave || state == AnswerState.LeaveNow }
    return HeardAnswer(
        AnswerText(lines.headline, lines.detail, lines.next, lines.notes, zoneNote = null),
        p?.let { "${ctx.who(it)} ${ctx.t(it.leaveBy)} for the ${ctx.t(it.scheduled)} ferry" },
        p?.let { ctx.nextLine(it, at = "at ") },
    )
}

/** The answer's lines as heard (see [heardAnswer]). */
internal fun spokenLines(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    clock: ClockFormat,
    here: Here? = null,
): AnswerText = heardAnswer(board, now, plan, clock, here).text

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
 * Every time is heard with its day period, notes included (`… for the 5:00 PM ferry`),
 * ` · ` becomes `, `, parts are joined with `. ` and it ends with `.`. In other
 * states: the headline, detail, next line, notes and zone note. [here] is the
 * answer's location state, as given to [computeAnswer] (which also sets
 * [Answer.spoken]). Pinned by every scenario's `expect.spoken`.
 */
fun spokenAnswer(
    answer: Answer,
    board: DepartureBoard,
    plan: Plan,
    clock: ClockFormat,
    now: Instant,
    here: Here? = null,
): String {
    val heard = heardAnswer(board, now, plan, clock, here)
    val p = answer.primary
    val notes = heard.text.notes.map { it.replace(" · ", ", ") }
    val leaveLine = heard.leaveLine
    val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
    val parts =
        if (p != null && leaving && leaveLine != null) {
            listOfNotNull(spokenHeadline(p, board.timeZone, clock), leaveLine, heard.nextLine) + notes
        } else {
            listOfNotNull(answer.text.headline, heard.text.detail.replace(" · ", ", "), heard.text.next) + notes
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
