// The too-far flag (docs/domain/travel-time.md "The too-far flag"): the one
// short value the app saves for the surfaces that never see a location
// (the widget, the tile, the live countdown). It names a terminal, a way
// and a time, never a coordinate or a distance. Pinned by
// service/fixtures/flag/cases.json.
package dev.whenboat.core.engine

import java.time.Duration
import java.time.Instant

const val TOO_FAR_FLAG_VERSION = 1

private const val MAX_AGE_SECONDS = 600L
private const val FUTURE_TOLERANCE_SECONDS = 5L
private const val REWRITE_SECONDS = 60L

/** A flag counts for this long after [TooFarFlag.takenAt]; at exactly this age it no longer does. */
val TOO_FAR_FLAG_MAX_AGE: Duration = Duration.ofSeconds(MAX_AGE_SECONDS)

/** A flag taken later than this after now is not believed. */
val TOO_FAR_FLAG_FUTURE_TOLERANCE: Duration = Duration.ofSeconds(FUTURE_TOLERANCE_SECONDS)

/** The app leaves a fresh flag for the same terminal and way alone for this long. */
val TOO_FAR_FLAG_REWRITE: Duration = Duration.ofSeconds(REWRITE_SECONDS)

private val FLAG_WAYS = setOf(TravelMode.Walk, TravelMode.Bike)

/** `Too far to {walk|bike} to terminal {terminal} as of {takenAt}`. [takenAt] is a whole second. */
data class TooFarFlag(
    val terminal: String,
    val way: TravelMode,
    val takenAt: Instant,
    val v: Int = TOO_FAR_FLAG_VERSION,
) {
    override fun toString(): String = "TooFarFlag(redacted)"

    /** A version and a way this build reads. */
    private val known: Boolean get() = v == TOO_FAR_FLAG_VERSION && way in FLAG_WAYS

    internal fun names(
        terminal: String,
        mode: TravelMode?,
    ): Boolean = known && this.terminal == terminal && way == mode
}

/**
 * What a surface without location passes the answer as [Plan.tooFar]: the
 * flag when it names [terminal] and [mode] and is fresh at [now]; null
 * otherwise, so the usual answer shows (invariant 4).
 * Flow: docs/flows/time-to-terminal.md#tell-surfaces-that-have-no-location
 */
fun tooFarFromFlag(
    flag: TooFarFlag?,
    terminal: String,
    mode: TravelMode?,
    now: Instant,
): TooFar? {
    val named = flag?.takeIf { it.names(terminal, mode) && !it.takenAt.isAfter(now.plus(TOO_FAR_FLAG_FUTURE_TOLERANCE)) }
    val until = named?.takenAt?.plus(TOO_FAR_FLAG_MAX_AGE)
    return if (named != null && until != null && now < until) TooFar(named.way, until) else null
}

/** The way a surface follows for a terminal: walk or bike, else none (drive, the rider's own minutes). */
fun GettingThere.tooFarWay(): TravelMode? =
    when (this) {
        GettingThere.Walk -> TravelMode.Walk
        GettingThere.Bike -> TravelMode.Bike
        GettingThere.Drive, GettingThere.Other -> null
    }

sealed interface FlagAction {
    data object Keep : FlagAction

    data object Clear : FlagAction

    data class Write(
        val flag: TooFarFlag,
    ) : FlagAction
}

/** What the main screen's answer says: whether location is on, and whether it is `tooFar` for [terminal] in [mode]. */
data class FlagAnswer(
    val locationOn: Boolean,
    val terminal: String,
    val mode: TravelMode?,
    val tooFar: Boolean,
)

/**
 * What the app does with the saved flag after it works out the main
 * screen's answer.
 * Flow: docs/flows/time-to-terminal.md#tell-surfaces-that-have-no-location
 */
fun nextTooFarFlag(
    prev: TooFarFlag?,
    answer: FlagAnswer,
    now: Instant,
): FlagAction =
    when {
        !answer.locationOn -> if (prev != null) FlagAction.Clear else FlagAction.Keep
        answer.tooFar && answer.mode in FLAG_WAYS -> writeUnlessFresh(prev, answer.terminal, answer.mode!!, now)
        prev?.terminal == answer.terminal -> FlagAction.Clear
        else -> FlagAction.Keep
    }

private fun writeUnlessFresh(
    prev: TooFarFlag?,
    terminal: String,
    mode: TravelMode,
    now: Instant,
): FlagAction {
    val age = prev?.takeIf { it.names(terminal, mode) }?.let { Duration.between(it.takenAt, now) }
    return if (age != null && !age.isNegative && age < TOO_FAR_FLAG_REWRITE) {
        FlagAction.Keep
    } else {
        FlagAction.Write(TooFarFlag(terminal, mode, Instant.ofEpochSecond(now.epochSecond)))
    }
}
