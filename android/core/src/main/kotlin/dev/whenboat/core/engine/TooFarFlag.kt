// The too-far flag (docs/domain/travel-time.md "The too-far flag"): the one
// short value the app saves for the surfaces that never see a location
// (the widget, the tile, the live countdown). It names a terminal, a way
// and a time, never a coordinate or a distance. Pinned by
// service/fixtures/flag/cases.json.
package dev.whenboat.core.engine

import java.time.Duration
import java.time.Instant

const val TOO_FAR_FLAG_VERSION = 1

/** A flag counts for this long after [TooFarFlag.takenAt]; at exactly this age it no longer does. */
val TOO_FAR_FLAG_MAX_AGE: Duration = Duration.ofMinutes(10)

/** A flag taken later than this after now is not believed. */
val TOO_FAR_FLAG_FUTURE_TOLERANCE: Duration = Duration.ofSeconds(5)

/** The app leaves a fresh flag for the same terminal and way alone for this long. */
val TOO_FAR_FLAG_REWRITE: Duration = Duration.ofSeconds(60)

/** `Too far to {walk|bike} to terminal {terminal} as of {takenAt}`. [takenAt] is a whole second. */
data class TooFarFlag(
    val terminal: String,
    val way: TravelMode,
    val takenAt: Instant,
    val v: Int = TOO_FAR_FLAG_VERSION,
) {
    override fun toString(): String = "TooFarFlag(redacted)"
}

/**
 * What a surface without location passes the answer as [Plan.tooFar]: the
 * flag when it names [terminal] and [mode] and is fresh at [now]; null
 * otherwise, so the usual answer shows (invariant 4).
 */
fun tooFarFromFlag(
    flag: TooFarFlag?,
    terminal: String,
    mode: TravelMode?,
    now: Instant,
): TooFar? {
    if (flag == null || flag.v != TOO_FAR_FLAG_VERSION) return null
    if (flag.way != TravelMode.Walk && flag.way != TravelMode.Bike) return null
    if (flag.terminal != terminal || flag.way != mode) return null
    if (flag.takenAt.isAfter(now.plus(TOO_FAR_FLAG_FUTURE_TOLERANCE))) return null
    val until = flag.takenAt.plus(TOO_FAR_FLAG_MAX_AGE)
    if (now >= until) return null
    return TooFar(flag.way, until)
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

/**
 * What the app does with the saved flag after it works out the main
 * screen's answer; [tooFar] is whether that answer is `tooFar` for
 * [terminal] in [mode].
 */
fun nextTooFarFlag(
    prev: TooFarFlag?,
    locationOn: Boolean,
    terminal: String,
    mode: TravelMode?,
    tooFar: Boolean,
    now: Instant,
): FlagAction {
    if (!locationOn) return if (prev != null) FlagAction.Clear else FlagAction.Keep
    if (tooFar && (mode == TravelMode.Walk || mode == TravelMode.Bike)) {
        if (prev != null && prev.v == TOO_FAR_FLAG_VERSION && prev.terminal == terminal && prev.way == mode) {
            val age = Duration.between(prev.takenAt, now)
            if (!age.isNegative && age < TOO_FAR_FLAG_REWRITE) return FlagAction.Keep
        }
        return FlagAction.Write(TooFarFlag(terminal, mode, Instant.ofEpochSecond(now.epochSecond)))
    }
    return if (prev != null && prev.terminal == terminal) FlagAction.Clear else FlagAction.Keep
}
