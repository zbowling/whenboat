// No time to the terminal (docs/domain/leave-time.md "No time to the
// terminal"): location is off and the rider hasn't set one, so the answer
// counts down to the boat and never says when to leave. Pinned by the
// `untimed-*` scenarios and pace `untimed`. A rider too far away, or with
// location on and nothing to place them, gets the same answer near departure
// ([planNow]; the `too-far-*` and `unplaced-*` scenarios).
package dev.whenboat.core.engine

import dev.whenboat.core.model.DepartureBoard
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
 * Whether location is on but nothing says how long the rider takes
 * ([Plan.unplaced]; pace/cases.json `unplaced`). [estimates]: location is on
 * and the table lists FROM in the rider's way (or is still loading). [placed]: a band, the drive
 * floor or the gate. [straight]: [straightFromHere] gave a result. A drive
 * with only a straight line has no time, learned or not: the table covers
 * every drive it could have learned.
 * Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
 */
fun unplaced(
    estimates: Boolean,
    source: UsualSource,
    way: GettingThere,
    placed: Boolean,
    straight: Boolean,
): Boolean =
    when {
        !estimates || placed || way == GettingThere.Other || source == UsualSource.Typed -> false
        straight -> way == GettingThere.Drive
        else -> source == UsualSource.Default
    }

/**
 * Whether a surface that never sees a location (the widget, the tile) has no
 * time to [terminal] to answer with, though location is on (pace/cases.json
 * `neverTimed`): no time of the rider's own, and no look that ever estimated
 * the trip there in their [way]. Its plan is then [Plan.unplaced].
 * Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
 */
fun neverTimed(
    estimates: Boolean,
    terminal: String,
    source: UsualSource,
    way: GettingThere,
    memory: List<TripEntry>,
): Boolean =
    unplaced(estimates, source, way, placed = false, straight = false) &&
        memory.none { it.from == terminal && it.est?.mode?.wire == way.wire }

/** Why the rider has no leave time at [now], whether or not a boat is near; null when they have one. */
internal fun Plan.awayAt(now: Instant): Away? {
    val far = tooFar?.takeIf { now < it.until }
    return if (!untimed && (far != null || unplaced)) Away(far) else null
}

/**
 * The plan the answer uses at [now]. A too-far fix or no fix at all counts
 * near departure only: the usual time's boat leaves today within 90 minutes.
 * A leave time would then be one the rider can't make, or a guess, so the
 * answer is the untimed one. Decided on the usual time, so a straight-line
 * floor that leaves no boat catchable today changes nothing.
 * Flow: docs/flows/answer.md#count-to-the-boat-when-there-is-no-time
 */
fun planNow(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
): Plan {
    val away = plan.awayAt(now)?.takeIf { plan.paced?.atFrom != true && HereContext(board, now, plan, null).typedNear }
    return if (away == null) plan else untimedPlan(plan.accessTo, plan.line).copy(away = away)
}

/**
 * `5:20 ferry · arrives 5:45`, `5:20 ferry · est. 5:28` when a fresh estimate
 * moved it, or a picked sailing of another day.
 */
@Suppress("ReturnCount") // A picked boat of another day, a boat with no arrival, else both times.
private fun AnswerContext.untimedDetail(p: Evaluated): Spoken {
    pickedDay(p)?.let { afterGate(it, p.sailing.gate, lang) }?.let { return Spoken(it, sentences(lang, listOf(said(lang, it)))) }
    val moved = p.predicted?.takeIf { p.estimate == EstimateKind.Fresh && it != p.scheduled }
    val shown = afterGate(vehicle(lang, Noun.FERRY, VehicleForm.TIME, t(p.scheduled)), p.sailing.gate, lang)
    val heard =
        said(lang, afterGate(vehicle(lang, Noun.FERRY, VehicleForm.THE_TIME, fullTime(p.scheduled, tz, clock, lang)), p.sailing.gate, lang))
    val time = moved ?: arrivalOf(p.sailing) ?: return Spoken(shown, tr(lang, "untimed.spoken.ferry", "ferry" to heard))
    val key = if (moved != null) "estimated" else "arrives"
    return Spoken(
        tr(lang, "untimed.$key", "ferry" to shown, "time" to t(time)),
        tr(lang, "untimed.spoken.$key", "ferry" to heard, "time" to fullTime(time, tz, clock, lang)),
    )
}

private fun AnswerContext.arrivalOf(s: Sailing): Instant? =
    s.scheduledArrival?.takeIf { arrivalLabel(s, now, tz, clock, lang = lang) != null }?.let(::parseInstant)

/** The times of the boat after [p] on the same service date; null when [p] is the day's last ([AnswerContext.following]). */
internal fun AnswerContext.gateNext(p: Evaluated): GateNext? = following(p)?.let { GateNext(it.scheduled, arrivalOf(it.sailing)) }

/** The countdown to [p] and the boat after it on the same service date. */
internal fun AnswerContext.untimedText(p: Evaluated): GateText =
    atTerminalText(now, p.effectiveDeparture, p.scheduled, gateNext(p), plan.accessTo, tz, clock, lang, untimedDetail(p))

/** Flow: docs/flows/answer.md#count-to-the-boat-when-there-is-no-time */
internal fun AnswerContext.untimedLines(p: Evaluated): Lines {
    val text = untimedText(p)
    return Lines(text.headline, text.detail, text.next, cancellationNotes(p) + listOfNotNull(coverageNote))
}

/**
 * `Your time to the terminal isn't set` (or why there is none from here), the boarding line's note, the operator, and
 * for a rider too far away the attribution (the claim comes from the travel table) and the demo markers.
 */
internal fun AnswerContext.untimedFootnote(): Footnote {
    val far = plan.away?.tooFar
    val words =
        when {
            far != null -> tr(lang, "answer.tooFar.${far.mode.wire}")
            plan.away != null -> tr(lang, "footnote.spoken.noEstimate")
            else -> tr(lang, "footnote.notSet.${if (plan.accessTo == AccessTo.Dock) "dock" else "terminal"}")
        }
    val segments =
        listOfNotNull(
            FootnoteSegment(FootnoteKind.Plan, words, words),
            lineNote(),
            operatorSegment(),
            realtimeSegment(board, lang),
            attributionSegment(lang).takeIf { far != null },
            demoLocationSegment(lang).takeIf { far?.demo?.location == true },
            demoTableSegment(lang).takeIf { far?.demo?.table == true },
        )
    return Footnote(segments, bandShows = false)
}
