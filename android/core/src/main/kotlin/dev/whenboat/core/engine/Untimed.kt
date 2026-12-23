// No time to the terminal (docs/domain/leave-time.md "No time to the
// terminal"): location is off and the rider hasn't set one, so the answer
// counts down to the boat and never says when to leave. Pinned by the
// `untimed-*` scenarios and pace `untimed`.
package dev.whenboat.core.engine

import dev.whenboat.core.model.Sailing
import java.time.Instant

/**
 * Whether the rider's time to the terminal is unknown: this device can use
 * location ([canLocate]) but it's off (the setting, the permission, or
 * approximate only), and their time is neither typed nor learned. A device
 * with no location at all keeps the default minutes.
 * Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
 */
fun untimed(
    canLocate: Boolean,
    locationOn: Boolean,
    source: UsualSource,
): Boolean = canLocate && !locationOn && source == UsualSource.Default

/**
 * The plan for a rider whose time to the terminal isn't known: every leave-by is the departure.
 * [line] is the terminal's own boarding line, so it stays.
 */
fun untimedPlan(
    accessTo: AccessTo = AccessTo.Terminal,
    line: PlanLine? = null,
): Plan = Plan(accessMinutes = 0, marginMinutes = 0, accessTo = accessTo, line = line, untimed = true)

/**
 * `5:20 ferry · arrives 5:45`, `5:20 ferry · est. 5:28` when a fresh estimate
 * moved it, or a picked sailing of another day.
 */
@Suppress("ReturnCount") // A picked boat of another day, a boat with no arrival, else both times.
private fun AnswerContext.untimedDetail(p: Evaluated): Spoken {
    pickedDay(p)?.let { return Spoken(it, sentences(lang, listOf(said(lang, it)))) }
    val moved = p.predicted?.takeIf { p.estimate == EstimateKind.Fresh && it != p.scheduled }
    val shown = vehicle(lang, Noun.FERRY, VehicleForm.TIME, t(p.scheduled))
    val heard = vehicle(lang, Noun.FERRY, VehicleForm.THE_TIME, fullTime(p.scheduled, tz, clock, lang))
    val time = moved ?: arrivalOf(p.sailing) ?: return Spoken(shown, tr(lang, "untimed.spoken.ferry", "ferry" to heard))
    val key = if (moved != null) "estimated" else "arrives"
    return Spoken(
        tr(lang, "untimed.$key", "ferry" to shown, "time" to t(time)),
        tr(lang, "untimed.spoken.$key", "ferry" to heard, "time" to fullTime(time, tz, clock, lang)),
    )
}

private fun AnswerContext.arrivalOf(s: Sailing): Instant? =
    s.scheduledArrival?.takeIf { arrivalLabel(s, now, tz, clock, lang = lang) != null }?.let(::parseInstant)

/** The countdown to [p] and the boat after it on the same service date. */
internal fun AnswerContext.untimedText(p: Evaluated): GateText {
    val next =
        second
            ?.takeIf { it.sailing.serviceDate == p.sailing.serviceDate }
            ?.let { GateNext(it.scheduled, arrivalOf(it.sailing)) }
    return atTerminalText(now, p.effectiveDeparture, p.scheduled, next, plan.accessTo, tz, clock, lang, untimedDetail(p))
}

/** Flow: docs/flows/answer.md#count-to-the-boat-when-there-is-no-time */
internal fun AnswerContext.untimedLines(p: Evaluated): Lines {
    val text = untimedText(p)
    val coverageNote = tr(lang, "note.coverageUnknown").takeIf { coverage == null }
    return Lines(text.headline, text.detail, text.next, cancellationNotes(p) + listOfNotNull(coverageNote))
}

/** `Your time to the terminal isn't set`, the boarding line's note, then the operator. */
internal fun AnswerContext.untimedFootnote(): Footnote {
    val words = tr(lang, "footnote.notSet.${if (plan.accessTo == AccessTo.Dock) "dock" else "terminal"}")
    return Footnote(listOfNotNull(FootnoteSegment(FootnoteKind.Plan, words, words), lineNote(), operatorSegment()), bandShows = false)
}
