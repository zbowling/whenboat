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
    /** The countdown to the boat, when there is no time to the terminal ([AnswerState.Untimed]). */
    val untimed: GateText? = null,
)

internal fun heardAnswer(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    clock: ClockFormat,
    here: Here? = null,
    lang: String = ENGLISH,
    picked: String? = null,
): HeardAnswer {
    val ctx = AnswerContext(board, now, planNow(board, now, plan), clock, here, heard = true, lang = lang, picked = picked)
    val state = ctx.state()
    val lines = ctx.lines(state)
    val p = ctx.primary?.takeIf { state == AnswerState.Leave || state == AnswerState.LeaveNow }
    return HeardAnswer(
        AnswerText(lines.headline, lines.detail, lines.next, lines.notes, zoneNote = null),
        p?.let { ctx.leaveLine(it, spoken = true) },
        p?.let { ctx.nextLine(it, spoken = true) },
        ctx.primary?.takeIf { state == AnswerState.Untimed }?.let(ctx::untimedText),
    )
}

/** The answer's lines as heard (see [heardAnswer]). */
internal fun spokenLines(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    clock: ClockFormat,
    here: Here? = null,
    lang: String = ENGLISH,
): AnswerText = heardAnswer(board, now, plan, clock, here, lang).text

/** `Leave here in 12 minutes` / `Leave here in 1 hour 15 minutes` / `Leave at 6:50 AM`. */
private fun spokenHeadline(
    p: Primary,
    tz: String,
    clock: ClockFormat,
    lang: String,
    plan: Plan,
): String = headlineWords(p.secondsRemaining, p.leaveBy, tz, clock, lang, spoken = true, plan = plan)

/**
 * One sentence for screen readers, e.g.
 * `Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.`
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
    lang: String = ENGLISH,
): String {
    val picked = answer.primary?.sailingId?.takeIf { answer.picked }
    val heard = heardAnswer(board, now, plan, clock, here, lang, picked)
    val p = answer.primary
    val notes = heard.text.notes.map { said(lang, it) }
    val leaveLine = heard.leaveLine
    val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
    val parts =
        if (heard.untimed != null) {
            listOf(heard.untimed.spoken.removeSuffix(tr(lang, "punct.sentenceEnd"))) + notes
        } else if (p != null && leaving && leaveLine != null) {
            listOfNotNull(spokenHeadline(p, board.timeZone, clock, lang, plan), leaveLine, heard.nextLine) + notes
        } else {
            val headline =
                answer.text.lead?.let { tr(lang, "answer.spoken.halted", "lead" to it, "headline" to answer.text.headline) }
                    ?: answer.text.headline
            listOfNotNull(headline, said(lang, heard.text.detail), heard.text.next?.let { said(lang, it) }) + notes
        }
    return sentences(lang, parts + listOfNotNull(answer.text.zoneNote))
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
    lang: String = ENGLISH,
): SpokenGlance {
    val tz = board.timeZone
    val whole = heardAnswer(board, now, plan, clock, lang = lang)
    val heard = whole.text
    val p = answer.primary
    return if (p != null && answer.state == AnswerState.Untimed) {
        val leaves = fullTime(parseInstant(p.sailing.scheduledDeparture), tz, clock, lang)
        val then =
            answer.glanceThen()?.let {
                val time = fullTime(parseInstant(it.scheduledDeparture), tz, clock, lang)
                tr(lang, "gate.spoken.then", "ferry" to vehicle(lang, Noun.FERRY, VehicleForm.THE_TIME, time))
            }
        SpokenGlance(
            tr(lang, "gate.departsAt", "time" to leaves),
            vehicle(lang, Noun.FERRY, VehicleForm.TIME_START, leaves),
            then ?: whole.untimed?.spokenNext,
        )
    } else if (p != null && (answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow)) {
        val ferry = vehicle(lang, Noun.FERRY, VehicleForm.TIME_START, fullTime(parseInstant(p.sailing.scheduledDeparture), tz, clock, lang))
        SpokenGlance(glanceLeave(lang, fullTime(p.leaveBy, tz, clock, lang)), ferry, heard.next)
    } else {
        SpokenGlance(answer.text.headline, said(lang, heard.detail), heard.next)
    }
}
