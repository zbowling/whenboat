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

/** The mode word a travel phrase names: a drive or bike ride, else a walk. */
private fun how(
    mode: TravelMode,
    lang: String,
) = modeWord(if (mode == TravelMode.Drive || mode == TravelMode.Bike) mode else TravelMode.Walk, lang)

private fun footWords(
    lang: String,
    key: String,
    vararg params: Pair<String, Any>,
) = Spoken(tr(lang, "footnote.$key", *params), tr(lang, "footnote.spoken.$key", *params))

private fun estimateWords(
    basis: TravelBasis.Estimate,
    timeZone: String,
    clock: ClockFormat,
    lang: String,
): Spoken {
    val percent = PaceSteps.percent(basis.pace)
    val n = scaleMinutes(basis.band, percent)
    val floorWon = floorWon(basis.band, percent)
    val mode = how(basis.mode, lang)
    // The held form never adds the pace words: `at 4:40 at your pace` reads as one phrase.
    val from =
        basis.from ?: return footWords(
            lang,
            when {
                floorWon -> "fromHereAtLeast"
                percent != PaceTuning.FULL_PERCENT -> "fromHerePace"
                else -> "fromHere"
            },
            "n" to n,
            "mode" to mode,
        )
    val key = if (floorWon) "fromWhereAtLeast" else "fromWhere"
    return Spoken(
        tr(lang, "footnote.$key", "n" to n, "mode" to mode, "time" to clockTime(from, timeZone, clock)),
        tr(lang, "footnote.spoken.$key", "n" to n, "mode" to mode, "time" to fullTime(from, timeZone, clock, lang)),
    )
}

private fun toKey(accessTo: AccessTo) = if (accessTo == AccessTo.Dock) "Dock" else "Terminal"

private fun usualWords(
    time: UsualTime,
    accessTo: AccessTo,
    lang: String,
): Spoken {
    // `Your usual` only once a date before today gives the number: a first run's look isn't a habit yet.
    val mode = time.mode.takeIf { time.source == UsualSource.Learned && time.pastDate }
    return if (mode != null) {
        footWords(lang, "usual", "n" to time.minutes, "mode" to how(mode, lang))
    } else {
        footWords(lang, "to${toKey(accessTo)}", "n" to time.minutes)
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
@Suppress("LongParameterList") // The pinned inputs, and the language.
fun travelFootnote(
    basis: TravelBasis,
    bufferMinutes: Int?,
    accessTo: AccessTo,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): Spoken? {
    val words = travelWords(basis, accessTo, timeZone, clock, lang)
    val early = earlyWords(bufferMinutes, lang)
    return words?.let { if (early != null) Spoken(it.text + early.text, it.spoken + early.spoken) else it }
}

/** [travelFootnote]'s travel words alone, before any buffer; null at the terminal. */
internal fun travelWords(
    basis: TravelBasis,
    accessTo: AccessTo,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): Spoken? =
    when (basis) {
        is TravelBasis.Estimate -> estimateWords(basis, timeZone, clock, lang)
        is TravelBasis.Usual -> usualWords(basis.time, accessTo, lang)
        is TravelBasis.DriveFloor -> footWords(lang, "atLeastTo${toKey(accessTo)}", "n" to basis.minutes)
        TravelBasis.AtTerminal -> null
    }

/** ` + 5 min early`, heard `, plus 5 minutes early`. None, or below zero, is no buffer; above 30 passes through, as in leaveBy. */
internal fun earlyWords(
    bufferMinutes: Int?,
    lang: String = ENGLISH,
): Spoken? {
    val buffer = maxOf(0, bufferMinutes ?: 0)
    return if (buffer > 0) plusWords(lang, segmentWords(lang, "early", buffer)) else null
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
 * Flow: docs/flows/time-to-terminal.md#notice-the-rider-is-at-the-terminal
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

/**
 * `Then 6:05 ferry · arrives 6:30`, or `Then 6:05 ferry` when the timetable gives no arrival; [spoken] the sentence
 * `Then the 6:05 PM ferry arrives at 6:30 PM.` [time] writes a time as it is shown or heard.
 */
internal fun thenWords(
    next: GateNext,
    lang: String,
    spoken: Boolean,
    time: (Instant) -> String,
): String {
    val key = if (spoken) "gate.spoken.then" else "gate.then"
    val ferry = vehicle(lang, Noun.FERRY, if (spoken) VehicleForm.THE_TIME else VehicleForm.TIME, time(next.ferry))
    return if (next.arrival == null) {
        tr(lang, key, "ferry" to ferry)
    } else {
        tr(lang, key + "Arrives", "ferry" to ferry, "time" to time(next.arrival))
    }
}

/** The `atTerminal` answer's lines, as heard in one sentence, and the next instant the headline changes. */
data class GateText(
    val headline: String,
    val detail: String,
    val next: String,
    val spoken: String,
    val nextChange: Instant,
    /** [next] as it is heard, a sentence. */
    val spokenNext: String = "",
)

private const val MILLIS_PER_SECOND = 1000L

/** Whole seconds until [departure], rounded down toward `now`. */
private fun secondsToDeparture(
    now: Instant,
    departure: Instant,
): Long = Math.floorDiv(Duration.between(now, departure).toMillis(), MILLIS_PER_SECOND)

/**
 * The time left to a departure, for a rider with no way to go: `Departs in 8 min` / `Departs in 1 hr 5 min` /
 * `Departs at 9:10` from 3 hours out / `Departing now` in the last minute, and how it is heard. The panel's headline
 * at the terminal, and your boat's caption on the track there ([continuum]).
 */
@Suppress("ReturnCount") // Departing now, the clock time, else the countdown.
internal fun departureCountdown(
    now: Instant,
    departure: Instant,
    timeZone: String,
    clock: ClockFormat,
    lang: String,
): Spoken {
    val seconds = secondsToDeparture(now, departure)
    val minutes = Math.floorDiv(seconds, SECONDS_PER_MINUTE)
    val h = minutes / MINUTES_PER_HOUR
    val m = minutes % MINUTES_PER_HOUR
    if (seconds < SECONDS_PER_MINUTE) return tr(lang, "gate.departingNow").let { Spoken(it, it) }
    if (minutes >= COUNTDOWN_LIMIT_MINUTES) {
        return Spoken(
            tr(lang, "gate.departsAt", "time" to clockTime(departure, timeZone, clock)),
            tr(lang, "gate.departsAt", "time" to fullTime(departure, timeZone, clock, lang)),
        )
    }
    val key =
        when {
            h == 0L -> "departsInMin"
            m == 0L -> "departsInHr"
            else -> "departsInHrMin"
        }
    val params = mapOf("n" to m, "h" to h, "m" to m)
    return Spoken(trMap(lang, "gate.$key", params), trMap(lang, "gate.spoken.$key", params))
}

/**
 * The answer state `atTerminal`: a countdown to the boat, rounded down toward
 * `now`. [departure] is the primary's effective departure, [ferry] its
 * scheduled departure (the boat's name), [next] the sailing after it on the
 * same service date. No pace, no buffer, no leave-by. `nextChange` is the
 * headline's next boundary; the caller adds the band's expiry when the gate
 * came from a band. [boat] replaces `You're at the terminal` when the countdown
 * is for a rider who isn't there ([AnswerState.Untimed]). Pinned by pace `atTerminalText`.
 * Flow: docs/flows/time-to-terminal.md#notice-the-rider-is-at-the-terminal
 */
@Suppress("LongParameterList", "LongMethod") // The pinned inputs (pace `atTerminalText`), how to render a time, and the language.
fun atTerminalText(
    now: Instant,
    departure: Instant,
    ferry: Instant,
    next: GateNext?,
    accessTo: AccessTo,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
    boat: Spoken? = null,
    gate: String? = null,
): GateText {
    val seconds = secondsToDeparture(now, departure)
    val minutes = Math.floorDiv(seconds, SECONDS_PER_MINUTE)
    val headline = departureCountdown(now, departure, timeZone, clock, lang)

    fun shown(at: Instant) = vehicle(lang, Noun.FERRY, VehicleForm.TIME, clockTime(at, timeZone, clock))

    fun heard(at: Instant) = vehicle(lang, Noun.FERRY, VehicleForm.THE_TIME, fullTime(at, timeZone, clock, lang))
    val then =
        if (next == null) {
            Spoken(tr(lang, "answer.lastBoat"), tr(lang, "gate.spoken.lastBoat"))
        } else {
            Spoken(
                thenWords(next, lang, spoken = false) { clockTime(it, timeZone, clock) },
                thenWords(next, lang, spoken = true) { fullTime(it, timeZone, clock, lang) },
            )
        }
    val nextChange =
        when {
            seconds < SECONDS_PER_MINUTE -> departure
            minutes < COUNTDOWN_LIMIT_MINUTES -> departure.minusSeconds(minutes * SECONDS_PER_MINUTE).plusMillis(1)
            else -> departure.minus(Duration.ofMinutes(COUNTDOWN_LIMIT_MINUTES)).plusMillis(1)
        }
    val at = if (accessTo == AccessTo.Dock) "atDock" else "atTerminal"
    return GateText(
        headline = headline.text,
        detail = boat?.text ?: afterGate(tr(lang, "gate.$at", "ferry" to shown(ferry)), gate, lang),
        next = then.text,
        spoken =
            tr(
                lang,
                "gate.spoken",
                "headline" to headline.spoken,
                // The sentence ends itself, so the gate goes in with the ferry.
                "detail" to
                    (boat?.spoken ?: tr(lang, "gate.spoken.$at", "ferry" to said(lang, afterGate(heard(ferry), gate, lang)))),
                "then" to then.spoken,
            ),
        nextChange = nextChange,
        spokenNext = then.spoken,
    )
}
