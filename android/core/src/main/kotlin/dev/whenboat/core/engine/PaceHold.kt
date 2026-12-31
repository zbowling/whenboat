// The candidate, the hold and the basis with a pace (docs/domain/
// commute-model.md section 3, "The candidate, the hold and the basis"), and
// the leave-by with the buffer. More time than the usual time needs a firm
// fix that is current; within a visit a band-based basis only rises, with two
// pinned exceptions. In memory only. `holdBasis` stays beside it unchanged.
// Pinned by service/fixtures/pace/cases.json (candidate, hold, basis,
// unbanded, rowBasis, leaveBy).
package dev.whenboat.core.engine

import java.time.Duration
import java.time.Instant

/**
 * What a paced hold is for: the from-terminal, the rider's way there (null:
 * `Custom time`, which holds nothing), the usual time `T` and the pace.
 */
data class PaceHoldKey(
    val terminal: String,
    val mode: TravelMode?,
    val usualMinutes: Int,
    val pace: String,
)

/** Where a held value came from: the band, or the usual time `T`. */
enum class HoldSource(
    val wire: String,
) {
    Band("band"),
    T("T"),
}

data class PaceCandidate(
    val minutes: Int,
    val source: HoldSource,
)

/** The held value; [band] is the band that set (or last renewed) it. In memory only, redacted. */
data class PaceHeld(
    val key: PaceHoldKey,
    val minutes: Int,
    val source: HoldSource,
    val band: PaceBand,
) {
    override fun toString(): String = "PaceHold(redacted)"
}

sealed interface PaceHoldCall {
    val key: PaceHoldKey

    /** A lookup finished: [near] departure or not, with the usable [band] or none. */
    data class Fix(
        override val key: PaceHoldKey,
        val near: Boolean,
        val band: PaceBand?,
    ) : PaceHoldCall

    /** The main screen became visible. */
    data class Show(
        override val key: PaceHoldKey,
        val now: Instant,
    ) : PaceHoldCall
}

/**
 * What a band offers the hold: a firm band its own paced minutes, any other
 * never less than `T`. An unfirm tie goes to `T`.
 * Flow: docs/flows/time-to-terminal.md#hold-the-estimate
 */
fun holdCandidate(
    band: PaceBand,
    usualMinutes: Int,
    pace: String?,
): PaceCandidate {
    val paced = pacedMinutes(band.estimate, pace)
    return PaceCandidate(
        minutes = if (band.firm) paced else maxOf(usualMinutes, paced),
        source = if (band.firm || paced > usualMinutes) HoldSource.Band else HoldSource.T,
    )
}

/** A fix near departure with a usable [band]: the spec's rules 1 to 5, in order. */
private fun lookedUp(
    held: PaceHeld?,
    key: PaceHoldKey,
    band: PaceBand,
): PaceHeld {
    val candidate = holdCandidate(band, key.usualMinutes, key.pace)
    val fresh = PaceHeld(key, candidate.minutes, candidate.source, band)
    // An unfirm band is compared on its own value, never raised through T.
    val own = pacedMinutes(band.estimate, key.pace)
    return when {
        held == null -> fresh

        // The router's answer narrowed what the table alone gave.
        band.exact && !held.band.exact -> fresh

        // Plainly closer than the held band allows.
        band.firm && band.hiMinutes < held.band.loMinutes -> fresh

        // The usual time gives way to the first band-based value.
        held.source == HoldSource.T -> if (candidate.source == HoldSource.Band) fresh else held

        own > held.minutes -> PaceHeld(key, own, HoldSource.Band, band)

        own == held.minutes -> held.copy(band = band)

        else -> held
    }
}

/**
 * The paced hold after a fix or a show. Pure and idempotent. A held value
 * with another key counts as none. A fix that isn't near departure, or has no
 * usable band, changes nothing; a show more than 15 minutes after the held
 * band releases it. Pinned by pace `hold`.
 * Flow: docs/flows/time-to-terminal.md#hold-the-estimate
 */
fun paceHold(
    held: PaceHeld?,
    call: PaceHoldCall,
): PaceHeld? {
    val current = held?.takeIf { it.key == call.key }
    return when (call) {
        is PaceHoldCall.Show -> current?.takeIf { call.now <= it.band.observedAt.plus(Duration.ofMinutes(PaceTuning.HOLD_KEEP_MINUTES)) }
        is PaceHoldCall.Fix -> if (call.near && call.band != null) lookedUp(current, call.key, call.band) else current
    }
}

/** The minutes a leave time uses, and whether they came from the band (the place word `here`, the footnote's form). */
data class PaceBasis(
    val basis: Int,
    val fromBand: Boolean,
)

/**
 * The basis: the held minutes near departure when they are at least `T` or
 * the band in hand is firm, else `T`. [held] is the hold whose key matches;
 * [hereBand] the current usable band. `fromBand` replaces every `basis > T`
 * test.
 * Flow: docs/flows/time-to-terminal.md#give-each-sailing-its-minutes
 */
fun paceBasis(
    near: Boolean,
    held: PaceHeld?,
    usualMinutes: Int,
    hereBand: PaceBand?,
): PaceBasis {
    val standing = near && held != null && (held.minutes >= usualMinutes || hereBand?.firm == true)
    return PaceBasis(
        basis = if (standing) held.minutes else usualMinutes,
        fromBand = standing && held.source == HoldSource.Band,
    )
}

/** [unbandedBasis]'s minutes and what set them. */
data class UnbandedBasis(
    val basis: Int,
    val source: BasisSource,
)

/**
 * The basis while no band in the rider's way is usable: the longest of the
 * usual time, the hold, the drive figure beyond the walk table ([driveBand])
 * and the straight line near departure ([straight], never scaled by the
 * pace). A hold from a band that equals the usual time names the band; the
 * last two count only when longer than both. [held] is the hold whose key
 * matches.
 * Flow: docs/flows/time-to-terminal.md#hold-the-estimate
 */
@Suppress("LongParameterList") // The fixture's inputs, one each.
fun unbandedBasis(
    near: Boolean,
    held: PaceHeld?,
    usualMinutes: Int,
    pace: String?,
    driveBand: PaceEstimate?,
    straight: Int?,
): UnbandedBasis {
    val hold = paceBasis(near, held, usualMinutes, hereBand = null)
    val beyond = driveBand?.let { beyondWalkBasis(hold.basis, it, pace) }
    val floor = maxOf(beyond?.minutes ?: 0, straight ?: 0)
    return when {
        floor > hold.basis -> UnbandedBasis(floor, BasisSource.DriveFloor)
        hold.fromBand -> UnbandedBasis(hold.basis, BasisSource.Band)
        else -> UnbandedBasis(hold.basis, BasisSource.Usual)
    }
}

/**
 * For one of today's sailings: a below-`T` basis applies only inside the 90-minute horizon.
 * Flow: docs/flows/time-to-terminal.md#give-each-sailing-its-minutes
 */
fun rowBasis(
    basis: Int,
    usualMinutes: Int,
    effectiveDeparture: Instant,
    now: Instant,
): Int =
    if (basis < usualMinutes && effectiveDeparture > now.plus(Duration.ofMinutes(PaceTuning.HERE_HORIZON_MINUTES))) usualMinutes else basis

/**
 * `departure − travel − buffer`, in instants. The buffer is never scaled by
 * the pace and never changed by location; a stored buffer that is null or
 * negative counts as 0, so it can never make a leave-by later.
 */
fun leaveBy(
    effectiveDeparture: Instant,
    travelMinutes: Int,
    bufferMinutes: Int?,
): Instant = effectiveDeparture.minus(Duration.ofMinutes(travelMinutes.toLong() + maxOf(PaceTuning.BUFFER_MIN_MINUTES, bufferMinutes ?: 0)))
