// The leave-time engine. Pure: (board, now, plan) → Answer. No I/O, no clock.
// Rules: docs/domain/leave-time.md. Pinned by service/fixtures/scenarios.
// TypeScript (web/src/lib/engine) and Swift implement the same rules.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.StopAccess
import java.time.Duration
import java.time.Instant

/** An estimate observed at most this long ago is fresh. Inclusive. */
const val FRESH_ESTIMATE_SECONDS = 600L

data class Plan(
    val accessMinutes: Int,
    val marginMinutes: Int,
    /** `"work"`, `"home"`, or null while browsing. */
    val placeLabel: String? = null,
)

enum class EstimateKind { None, Fresh, Stale }

enum class AnswerState { Leave, LeaveNow, NoMoreToday, NoServiceToday, Expired, Unverified }

data class Evaluated(
    val sailing: Sailing,
    val scheduled: Instant,
    val predicted: Instant?,
    val estimate: EstimateKind,
    /** A fresh earlier estimate, else the timetable departure. */
    val effectiveDeparture: Instant,
    val leaveBy: Instant,
    /** A rider already walking may still make it until this instant. */
    val retainUntil: Instant,
    val usable: Boolean,
)

data class AnswerText(
    val headline: String,
    val detail: String,
    val next: String?,
    val notes: List<String>,
    val zoneNote: String?,
)

data class Primary(
    val sailingId: String,
    val leaveBy: Instant,
    val secondsRemaining: Long,
    val sailing: Sailing,
)

data class NextOption(
    val sailingId: String,
    val leaveBy: Instant,
    val sailing: Sailing,
)

data class Missed(
    val sailingId: String,
    val sailing: Sailing,
)

data class Answer(
    /** The board's IANA zone: every wall-clock value in the answer is rendered in it. */
    val timeZone: String,
    val state: AnswerState,
    val primary: Primary?,
    val next: NextOption?,
    val missed: Missed?,
    val estimate: EstimateKind,
    val text: AnswerText,
)

/** Whole seconds, rounded toward negative infinity ([Duration.getSeconds] floors). */
private val Duration.floorSeconds: Long get() = seconds

internal const val SECONDS_PER_MINUTE = 60L
internal const val MINUTES_PER_HOUR = 60L

/** Below this many seconds the headline is "Leave now". */
internal const val LEAVE_NOW_SECONDS = 60L

/** From three hours out the headline names a clock time instead of counting down. */
internal const val COUNTDOWN_LIMIT_MINUTES = 180L

private fun estimateOf(
    s: Sailing,
    predicted: Instant?,
    now: Instant,
): EstimateKind =
    when {
        predicted == null -> EstimateKind.None
        s.predictionObservedAt == null -> EstimateKind.Stale
        maxOf(0L, Duration.between(parseInstant(s.predictionObservedAt), now).floorSeconds) <= FRESH_ESTIMATE_SECONDS -> EstimateKind.Fresh
        else -> EstimateKind.Stale
    }

fun evaluate(
    s: Sailing,
    now: Instant,
    plan: Plan,
): Evaluated {
    val scheduled = parseInstant(s.scheduledDeparture)
    val predicted = s.predictedDeparture?.let(::parseInstant)
    val estimate = estimateOf(s, predicted, now)
    val freshPrediction = predicted?.takeIf { estimate == EstimateKind.Fresh }
    val effective = if (freshPrediction != null && freshPrediction < scheduled) freshPrediction else scheduled
    val leaveBy = effective.minus(Duration.ofMinutes((plan.accessMinutes + plan.marginMinutes).toLong()))
    val retainUntil = if (freshPrediction != null) maxOf(scheduled, freshPrediction) else scheduled
    val usable = s.status == SailingStatus.Scheduled && s.boarding != StopAccess.None && s.alighting != StopAccess.None
    return Evaluated(s, scheduled, predicted, estimate, effective, leaveBy, retainUntil, usable)
}

/** Whole seconds until leave-by, rounded down (toward "leave now"). */
fun secondsUntil(
    leaveBy: Instant,
    now: Instant,
): Long = Duration.between(now, leaveBy).floorSeconds

private val catchableOrder = compareBy<Evaluated>({ it.effectiveDeparture }, { it.scheduled }, { it.sailing.id })

/** Catchable sailings in departure order: usable and leave-by at or after now. */
fun catchable(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
): List<Evaluated> =
    board.sailings
        .map { evaluate(it, now, plan) }
        .filter { it.usable && it.leaveBy >= now }
        .sortedWith(catchableOrder)

fun headlineFor(
    seconds: Long,
    leaveBy: Instant,
    timeZone: String,
    clock: ClockFormat,
): String {
    val minutes = seconds / SECONDS_PER_MINUTE
    val h = minutes / MINUTES_PER_HOUR
    val m = minutes % MINUTES_PER_HOUR
    return when {
        seconds < LEAVE_NOW_SECONDS -> "Leave now"
        minutes < MINUTES_PER_HOUR -> "Leave in $minutes min"
        minutes < COUNTDOWN_LIMIT_MINUTES && m == 0L -> "Leave in $h hr"
        minutes < COUNTDOWN_LIMIT_MINUTES -> "Leave in $h hr $m min"
        else -> "Leave at ${clockTime(leaveBy, timeZone, clock)}"
    }
}

/** Headline, detail and next line before notes and the zone note are added. */
private data class Lines(
    val headline: String,
    val detail: String,
    val next: String?,
    val notes: List<String> = emptyList(),
    val missed: Evaluated? = null,
)

/**
 * One evaluation of a board at an instant; each answer state renders from it.
 * [time] renders a wall-clock time: the compact `5:20` on screen, or with its
 * day period (`5:20 PM`) for speech, where `10:35` alone is ambiguous.
 */
private class AnswerContext(
    val board: DepartureBoard,
    val now: Instant,
    val plan: Plan,
    val clock: ClockFormat,
    val time: (Instant, String, ClockFormat) -> String = ::clockTime,
) {
    val tz = board.timeZone
    val today = localDate(now, tz)
    val all = board.sailings.map { evaluate(it, now, plan) }
    val options = all.filter { it.usable && it.leaveBy >= now }.sortedWith(catchableOrder)
    val primary = options.getOrNull(0)
    val second = options.getOrNull(1)
    val coverage = board.schedule.coverage

    fun t(at: Instant) = time(at, tz, clock)

    fun state(): AnswerState {
        val todayStatus = board.dates.firstOrNull { it.date == today }?.status ?: DateStatus.Unknown
        val p = primary
        val primaryIsToday = p != null && (localDate(p.effectiveDeparture, tz) == today || p.sailing.serviceDate == today)
        return when {
            p != null && primaryIsToday -> if (secondsUntil(p.leaveBy, now) < LEAVE_NOW_SECONDS) AnswerState.LeaveNow else AnswerState.Leave
            coverage == null -> AnswerState.Unverified
            todayStatus == DateStatus.NoService -> AnswerState.NoServiceToday
            todayStatus == DateStatus.Service -> AnswerState.NoMoreToday
            coverage.end <= today -> AnswerState.Expired
            else -> AnswerState.Unverified
        }
    }

    fun leave(p: Evaluated): Lines {
        val who = plan.placeLabel?.let { "Leave $it by" } ?: "Leave by"
        val s = second
        val next =
            if (s != null &&
                s.sailing.serviceDate == p.sailing.serviceDate
            ) {
                "Next option: leave ${t(s.leaveBy)}"
            } else {
                "Last boat of the day"
            }
        val missed = missed()
        val notes =
            cancellationNotes(p) + listOfNotNull(missed?.let(::missedNote), estimateNote(p)) +
                listOfNotNull("Timetable coverage unknown".takeIf { coverage == null })
        return Lines(
            headlineFor(secondsUntil(p.leaveBy, now), p.leaveBy, tz, clock),
            "$who ${t(p.leaveBy)} · ${t(p.scheduled)} ferry",
            next,
            notes,
            missed,
        )
    }

    /** 1. Cancellations and skipped stops between now and the answer. */
    private fun cancellationNotes(p: Evaluated): List<String> =
        all
            .filter { it.sailing.status != SailingStatus.Scheduled && it.scheduled > now && it.scheduled < p.scheduled }
            .map {
                if (it.sailing.status ==
                    SailingStatus.Cancelled
                ) {
                    "${t(it.scheduled)} ferry cancelled"
                } else {
                    "${t(it.scheduled)} ferry skips this stop"
                }
            }

    /** 2. The outgoing sailing whose leave time has passed but which has not left. */
    private fun missed(): Evaluated? = all.filter { it.usable && it.leaveBy < now && it.retainUntil > now }.maxByOrNull { it.leaveBy }

    private fun missedNote(m: Evaluated): String {
        val est =
            if (m.estimate == EstimateKind.Fresh && m.predicted != null &&
                m.predicted != m.scheduled
            ) {
                " · est. ${t(m.predicted)}"
            } else {
                ""
            }
        return "Past your usual leave time for the ${t(m.scheduled)} ferry$est"
    }

    /** 3. The answer's own estimate. */
    private fun estimateNote(p: Evaluated): String? {
        val predicted = p.predicted ?: return null
        return when {
            p.estimate == EstimateKind.Fresh && predicted > p.scheduled -> {
                "Estimated ${t(predicted)} departure · still leave by ${t(p.leaveBy)}"
            }

            p.estimate == EstimateKind.Fresh && predicted < p.scheduled -> {
                "Estimated ${t(predicted)} departure · leave by ${t(p.leaveBy)}"
            }

            p.estimate == EstimateKind.Stale -> {
                p.sailing.predictionObservedAt?.let { observed ->
                    val minutesOld = Duration.between(parseInstant(observed), now).toMinutes()
                    "Estimate of ${t(predicted)} is $minutesOld min old · using timetable"
                }
            }

            else -> {
                null
            }
        }
    }

    private fun nextDetail(p: Evaluated) = nextDetail(p, today, tz, clock)

    fun noBoats(state: AnswerState): Lines {
        val headline = if (state == AnswerState.NoMoreToday) "No more boats today" else "No boats today"
        val detail = primary?.let(::nextDetail) ?: noBoatsAhead(board, today)
        val last =
            all
                .filter { it.sailing.serviceDate == today && it.sailing.status == SailingStatus.Scheduled }
                .maxByOrNull { it.scheduled }
        val next = if (state == AnswerState.NoMoreToday) last?.let { "Last boat today was ${t(it.scheduled)}" } else null
        return Lines(headline, detail, next)
    }

    fun expired(end: String) =
        Lines("Timetable expired", "Verified timetable ended ${absoluteDate(addDays(end, -1))}", "Check the operator for current times")

    fun unverified() = Lines("Timetable unverified", primary?.let(::nextDetail) ?: "Coverage unknown · check the operator", null)
}

private fun AnswerContext.lines(state: AnswerState): Lines =
    when (state) {
        AnswerState.Leave, AnswerState.LeaveNow -> leave(primary!!)
        AnswerState.NoMoreToday, AnswerState.NoServiceToday -> noBoats(state)
        AnswerState.Expired -> expired(board.schedule.coverage!!.end)
        AnswerState.Unverified -> unverified()
    }

/**
 * The answer's lines as they are heard: the same words as [computeAnswer]'s,
 * with every time carrying its day period in 12-hour time (`Last boat today
 * was 10:35 PM`, `Past your usual leave time for the 5:00 PM ferry`). For
 * screen readers only; never shown. No zone note (the answer has it).
 */
internal fun spokenLines(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    clock: ClockFormat,
): AnswerText {
    val ctx = AnswerContext(board, now, plan, clock, ::fullTime)
    val lines = ctx.lines(ctx.state())
    return AnswerText(lines.headline, lines.detail, lines.next, lines.notes, zoneNote = null)
}

fun computeAnswer(
    board: DepartureBoard,
    now: Instant,
    plan: Plan,
    deviceTimeZone: String,
    clock: ClockFormat,
    zoneNamer: ZoneNamer = DefaultZoneNamer,
): Answer {
    val ctx = AnswerContext(board, now, plan, clock)
    val state = ctx.state()
    val lines = ctx.lines(state)
    val zoneNote = if (deviceTimeZone != board.timeZone) "Times in ${zoneNamer.name(board.timeZone, now)}" else null
    val primary = ctx.primary
    val second = ctx.second
    return Answer(
        timeZone = board.timeZone,
        state = state,
        primary = primary?.let { Primary(it.sailing.id, it.leaveBy, secondsUntil(it.leaveBy, now), it.sailing) },
        next = second?.let { NextOption(it.sailing.id, it.leaveBy, it.sailing) },
        missed = lines.missed?.let { Missed(it.sailing.id, it.sailing) },
        estimate = primary?.estimate ?: EstimateKind.None,
        text = AnswerText(lines.headline, lines.detail, lines.next, lines.notes, zoneNote),
    )
}

/**
 * `Next: Mon 7:00 AM ferry · leave by 6:40 AM`: a sailing on another day.
 * Labelled by the terminal-local day it departs (not its service date), with
 * the day period in 12-hour time, and the leave-by day when that differs.
 */
internal fun nextDetail(
    p: Evaluated,
    today: String,
    timeZone: String,
    clock: ClockFormat,
): String {
    val depDay = localDate(p.scheduled, timeZone)
    val leaveDay = localDate(p.leaveBy, timeZone)
    val leavePrefix = if (leaveDay == depDay) "" else "${dayLabel(leaveDay, today)} "
    return "Next: ${dayLabel(depDay, today)} ${fullTime(p.scheduled, timeZone, clock)} ferry · " +
        "leave by $leavePrefix${fullTime(p.leaveBy, timeZone, clock)}"
}

/**
 * With no catchable sailing ahead, count only verified dates (service or
 * noService) after [today], in order. "No boats" is never stretched over
 * dates without a verified timetable.
 */
fun noBoatsAhead(
    board: DepartureBoard,
    today: String,
): String {
    val after = board.dates.filter { it.date > today }.sortedBy { it.date }
    val verified = after.takeWhile { it.status == DateStatus.Service || it.status == DateStatus.NoService }
    return when {
        verified.isEmpty() -> "No verified timetable for tomorrow yet"
        verified.size < after.size -> "No verified timetable after ${absoluteDate(verified.last().date)}"
        verified.size == 1 -> "No boats tomorrow"
        else -> "No boats in the next ${verified.size} days"
    }
}

/** The next terminal-local midnight after [now]: "today" changes there. */
fun nextMidnight(
    now: Instant,
    timeZone: String,
): Instant = zonedInstant(addDays(localDate(now, timeZone), 1), 0, 0, timeZone)

private const val THREE_HOURS_SECONDS = COUNTDOWN_LIMIT_MINUTES * SECONDS_PER_MINUTE

/**
 * The next instant at which the answer's text can change without new data:
 * the earliest of the next terminal-local midnight (today/tomorrow labels and
 * the state flip there) and, with a primary sailing, the countdown's next
 * minute boundary (or the 3-hour boundary while the headline is absolute) in
 * leave states, or its leave-by + 1 ms otherwise. Surfaces schedule exactly
 * one refresh here instead of polling. Pinned by `expect.nextChange`.
 */
fun nextTextChange(
    answer: Answer,
    now: Instant,
): Instant {
    val midnight = nextMidnight(now, answer.timeZone)
    val p = answer.primary
    val leaving = answer.state == AnswerState.Leave || answer.state == AnswerState.LeaveNow
    return when {
        p == null -> midnight
        !leaving -> minOf(p.leaveBy.plusMillis(1), midnight)
        p.secondsRemaining < 0 -> now
        else -> minOf(countdownBoundary(p, now), midnight)
    }
}

/**
 * The minute count drops one millisecond after `leaveBy − m·60 s`. From 3 h out
 * the headline is a clock time until it crosses the 3-hour mark.
 */
private fun countdownBoundary(
    p: Primary,
    now: Instant,
): Instant {
    val m = p.secondsRemaining / SECONDS_PER_MINUTE
    val before = if (m >= COUNTDOWN_LIMIT_MINUTES) THREE_HOURS_SECONDS else m * SECONDS_PER_MINUTE
    val boundary = p.leaveBy.minusSeconds(before).plusMillis(1)
    return if (boundary > now) boundary else now.plusSeconds(1)
}
