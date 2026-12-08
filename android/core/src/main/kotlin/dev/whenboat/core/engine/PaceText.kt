// The commute model's travel strings (docs/domain/commute-model.md section 3,
// "Footnote" and "At the terminal"): the footnote's travel segment, one
// number, the one the leave time used; and the answer state `atTerminal`.
// Engine strings, built by hand so every platform renders them identically,
// with 12 h and 24 h forms and how each is heard. Pinned by
// service/fixtures/pace/cases.json (footnote, atFrom, atTerminalText).
package dev.whenboat.core.engine

import java.time.Duration
import java.time.Instant

/** What the leave time used, for [travelFootnote]. */
sealed interface TravelBasis {
    /** An estimate at the rider's pace; [from] is a held band's observedAt, or null for `from here`. */
    data class Estimate(
        val mode: TravelMode,
        val band: PaceEstimate,
        val pace: String?,
        val from: Instant? = null,
    ) : TravelBasis

    /** The usual time: `Your usual …` only when it is learned and a date before today gives it. */
    data class Usual(
        val time: UsualTime,
    ) : TravelBasis

    /** Beyond the walk table: the drive figure as a floor under the usual time. */
    data class DriveFloor(
        val minutes: Int,
    ) : TravelBasis

    /** At the gate: no travel segment, and no buffer. */
    data object AtTerminal : TravelBasis
}

private fun how(mode: TravelMode) = if (mode == TravelMode.Drive || mode == TravelMode.Bike) mode.word else "walk"

private fun estimateWords(
    basis: TravelBasis.Estimate,
    timeZone: String,
    clock: ClockFormat,
): Spoken {
    val percent = PaceSteps.percent(basis.pace)
    val n = scaleMinutes(basis.band, percent)
    val floorWon = floorWon(basis.band, percent)
    val atLeast = if (floorWon) "at least " else ""
    // The held form never adds the pace words: `at 4:40 at your pace` reads as one phrase.
    val paced = if (basis.from == null && !floorWon && percent != PaceTuning.FULL_PERCENT) " at your pace" else ""
    val where = basis.from?.let { "from where you were at ${clockTime(it, timeZone, clock)}" } ?: "from here"
    val heardWhere = basis.from?.let { "from where you were at ${fullTime(it, timeZone, clock)}" } ?: "from here"
    return Spoken(
        "$atLeast$n min ${how(basis.mode)} $where$paced",
        "$atLeast${minutesPossessive(n)} ${how(basis.mode)} $heardWhere$paced",
    )
}

private fun usualWords(
    time: UsualTime,
    accessTo: AccessTo,
): Spoken {
    // `Your usual` only once a date before today gives the number: a first run's look isn't a habit yet.
    val mode = time.mode.takeIf { time.source == UsualSource.Learned && time.pastDate }
    return if (mode != null) {
        Spoken("Your usual ${time.minutes} min ${how(mode)}", "Your usual ${minutesPossessive(time.minutes)} ${how(mode)}")
    } else {
        Spoken("${time.minutes} min to the ${accessTo.wire}", "${minutesHeard(time.minutes)} to the ${accessTo.wire}")
    }
}

/**
 * The footnote's travel segment: `21 min walk from here`, `17 min walk from
 * here at your pace`, `at least 14 min walk from here` (the floor won), `21
 * min walk from where you were at 4:40`, `Your usual 21 min walk`, `15 min to
 * the terminal`, `at least 18 min to the terminal`; then ` + 5 min early`
 * with a buffer above 0. Null at the terminal. Attribution, operator and demo
 * segments are as travel-time.md and not part of this string.
 */
fun travelFootnote(
    basis: TravelBasis,
    bufferMinutes: Int?,
    accessTo: AccessTo,
    timeZone: String,
    clock: ClockFormat,
): Spoken? {
    val words = travelWords(basis, accessTo, timeZone, clock)
    val early = earlyWords(bufferMinutes)
    return words?.let { if (early != null) Spoken(it.text + early.text, it.spoken + early.spoken) else it }
}

/** [travelFootnote]'s travel words alone, before any buffer; null at the terminal. */
internal fun travelWords(
    basis: TravelBasis,
    accessTo: AccessTo,
    timeZone: String,
    clock: ClockFormat,
): Spoken? =
    when (basis) {
        is TravelBasis.Estimate -> {
            estimateWords(basis, timeZone, clock)
        }

        is TravelBasis.Usual -> {
            usualWords(basis.time, accessTo)
        }

        is TravelBasis.DriveFloor -> {
            Spoken(
                "at least ${basis.minutes} min to the ${accessTo.wire}",
                "at least ${minutesHeard(basis.minutes)} to the ${accessTo.wire}",
            )
        }

        TravelBasis.AtTerminal -> {
            null
        }
    }

/** ` + 5 min early`, heard `, plus 5 minutes early`. None, or below zero, is no buffer; above 30 passes through, as in leaveBy. */
internal fun earlyWords(bufferMinutes: Int?): Spoken? {
    val buffer = maxOf(0, bufferMinutes ?: 0)
    return Spoken(" + $buffer min early", ", plus ${minutesHeard(buffer)} early").takeIf { buffer > 0 }
}

/** Whether the rider is at FROM's gate, and whether reach classes are suppressed (standing at another terminal). */
data class AtFrom(
    val atFrom: Boolean,
    val suppressReach: Boolean,
)

/**
 * At the gate: a firm band to FROM that starts at 0 (a drive's test is its
 * reach, as its lower bound includes drop-off; a bike's band never counts),
 * or [atTerminal] naming FROM.
 * [band] is the usable band to [from] or null; [atTerminal] is [atTerminal]'s
 * result for the fix (null without a precise grant). A band counts only when
 * it is firm (precise AND agrees: stricter than the spec's `confident`,
 * because basis 0 is the least conservative state in the model), and never
 * with no estimate mode ([mode] null).
 */
fun atFrom(
    mode: TravelMode?,
    band: PaceBand?,
    atTerminal: String?,
    from: String,
): AtFrom {
    val zero =
        when (mode) {
            TravelMode.Walk -> band?.loMinutes == 0

            TravelMode.Drive -> band?.reachMinutes == 0

            // A bike's band never says "at the gate": its reach 0 is anything within about 500 m and
            // may come from a cell across the water. A bike is at the terminal only through atTerminal.
            else -> false
        }
    val byBand = band != null && band.precise && band.agrees && zero
    return AtFrom(atFrom = byBand || atTerminal == from, suppressReach = atTerminal != null && atTerminal != from)
}

/**
 * The `est` a look gives [recordLook]: the estimate as it is, never scaled by
 * the pace. Null at the terminal (a look at the gate is never a date for the
 * usual time), with no estimate mode, and with no band. Pinned by pace
 * `lookEstimate`.
 */
fun lookEstimate(
    atFrom: Boolean,
    mode: TravelMode?,
    band: PaceEstimate?,
): TripEstimate? {
    val estimated = mode?.takeIf { it.estimated && !atFrom }
    return if (estimated != null && band != null) TripEstimate(estimated, band.hiMinutes, band.floorMinutes) else null
}

/** The sailing after the primary on the same service date: its timetable departure and arrival. */
data class GateNext(
    val ferry: Instant,
    val arrival: Instant?,
)

/** The `atTerminal` answer's lines, as heard in one sentence, and the next instant the headline changes. */
data class GateText(
    val headline: String,
    val detail: String,
    val next: String,
    val spoken: String,
    val nextChange: Instant,
)

private fun hoursHeard(n: Long) = if (n == 1L) "$n hour" else "$n hours"

private const val MILLIS_PER_SECOND = 1000L

/** `Departs in 8 min` / `Departs in 1 hr 5 min` / `Departs at 9:10` / `Departing now`, and how it is heard. */
private fun gateHeadline(
    seconds: Long,
    departure: Instant,
    timeZone: String,
    clock: ClockFormat,
): Spoken {
    val minutes = Math.floorDiv(seconds, SECONDS_PER_MINUTE)
    val h = minutes / MINUTES_PER_HOUR
    val m = minutes % MINUTES_PER_HOUR
    return when {
        seconds < SECONDS_PER_MINUTE -> Spoken("Departing now", "Departing now")
        minutes < MINUTES_PER_HOUR -> Spoken("Departs in $minutes min", "Departs in ${minutesHeard(minutes.toInt())}")
        minutes < COUNTDOWN_LIMIT_MINUTES && m == 0L -> Spoken("Departs in $h hr", "Departs in ${hoursHeard(h)}")
        minutes < COUNTDOWN_LIMIT_MINUTES -> Spoken("Departs in $h hr $m min", "Departs in ${hoursHeard(h)} ${minutesHeard(m.toInt())}")
        else -> Spoken("Departs at ${clockTime(departure, timeZone, clock)}", "Departs at ${fullTime(departure, timeZone, clock)}")
    }
}

/**
 * The answer state `atTerminal`: a countdown to the boat, rounded down toward
 * `now`. [departure] is the primary's effective departure, [ferry] its
 * scheduled departure (the boat's name), [next] the sailing after it on the
 * same service date. No pace, no buffer, no leave-by. `nextChange` is the
 * headline's next boundary; the caller adds the band's expiry when the gate
 * came from a band. Pinned by pace `atTerminalText`.
 */
@Suppress("LongParameterList") // The pinned inputs (pace `atTerminalText`), and how to render a time.
fun atTerminalText(
    now: Instant,
    departure: Instant,
    ferry: Instant,
    next: GateNext?,
    accessTo: AccessTo,
    timeZone: String,
    clock: ClockFormat,
): GateText {
    val seconds = Math.floorDiv(Duration.between(now, departure).toMillis(), MILLIS_PER_SECOND)
    val minutes = Math.floorDiv(seconds, SECONDS_PER_MINUTE)
    val headline = gateHeadline(seconds, departure, timeZone, clock)
    val place = accessTo.wire
    val then =
        when {
            next == null -> {
                Spoken("Last boat of the day", "Last boat of the day")
            }

            next.arrival == null -> {
                Spoken("Then ${clockTime(next.ferry, timeZone, clock)} ferry", "Then the ${fullTime(next.ferry, timeZone, clock)} ferry")
            }

            else -> {
                Spoken(
                    "Then ${clockTime(next.ferry, timeZone, clock)} ferry · arrives ${clockTime(next.arrival, timeZone, clock)}",
                    "Then the ${fullTime(next.ferry, timeZone, clock)} ferry arrives at ${fullTime(next.arrival, timeZone, clock)}",
                )
            }
        }
    val nextChange =
        when {
            seconds < SECONDS_PER_MINUTE -> departure
            minutes < COUNTDOWN_LIMIT_MINUTES -> departure.minusSeconds(minutes * SECONDS_PER_MINUTE).plusMillis(1)
            else -> departure.minus(Duration.ofMinutes(COUNTDOWN_LIMIT_MINUTES)).plusMillis(1)
        }
    return GateText(
        headline = headline.text,
        detail = "You're at the $place · ${clockTime(ferry, timeZone, clock)} ferry",
        next = then.text,
        spoken = "${headline.spoken}. You're at the $place for the ${fullTime(ferry, timeZone, clock)} ferry. ${then.spoken}.",
        nextChange = nextChange,
    )
}
