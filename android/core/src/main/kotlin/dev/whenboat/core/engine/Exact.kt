// The router's answer for where the rider is (docs/domain/travel-time.md "More
// exact times"): when it is asked, and how an answer narrows the travel
// table's band. Pure. Pinned by service/fixtures/arrive/cases.json `exact` and
// `asks`.
package dev.whenboat.core.engine

import dev.whenboat.core.model.TRAVEL_TABLE_API_VERSION
import dev.whenboat.core.model.TravelTable
import dev.whenboat.core.model.TravelTerminal
import kotlin.math.abs
import kotlin.math.ceil

object ExactTuning {
    /** A rougher fix neither asks nor uses an answer. */
    const val ACCURACY_METERS = 50.0

    /** Faster than this, the rider is somewhere else by the time an answer comes. */
    const val MOVING_ABOVE_MPS = 3.0

    /** An answer this close stands: no new question. */
    const val ASK_BEYOND_METERS = 75L

    /** An answer counts for a fix up to this far from its point. */
    const val USED_WITHIN_METERS = 200L
    internal const val AXIS_CAP_MM = 60_000_000L
}

/** A point the router was asked about. Redacted when printed. */
data class PointE6(
    val latE6: Long,
    val lonE6: Long,
) {
    override fun toString(): String = "PointE6(redacted)"
}

private fun TravelTable?.listed(terminal: String): TravelTerminal? =
    this?.takeIf { it.apiVersion == TRAVEL_TABLE_API_VERSION }?.terminals?.get(terminal)

private fun ceilDivide(
    a: Long,
    b: Long,
): Long = -Math.floorDiv(-a, b)

/** The straight line in meters, rounded up; a very long one where an axis passes 60 km. */
@Suppress("MagicNumber") // Millionths of a degree to millimetres to meters.
private fun TravelTerminal.apart(
    fix: Fix,
    point: PointE6,
): Long {
    val dy = Math.floorDiv(abs(fix.latE6 - point.latE6) * 1_000_000, e6PerKm[0])
    val dx = Math.floorDiv(abs(fix.lonE6 - point.lonE6) * 1_000_000, e6PerKm[1])
    if (dy > ExactTuning.AXIS_CAP_MM || dx > ExactTuning.AXIS_CAP_MM) return Long.MAX_VALUE
    return ceilDivide(isqrt(dy * dy + dx * dx), 1000)
}

/** Whichever of [points] is nearest [fix], and how far it is in meters; null with none. */
fun nearestPoint(
    table: TravelTable?,
    terminal: String,
    fix: Fix,
    points: Collection<PointE6>,
): Pair<PointE6, Long>? = table.listed(terminal)?.let { t -> points.map { it to t.apart(fix, it) }.minByOrNull { it.second } }

/**
 * Whether the router is asked about where the rider is. [near]: the answer's
 * boat is inside the 90-minute horizon. [banded]: the table gave the rider's
 * way a band. [answered]: the points with a kept answer for [terminal].
 * Flow: docs/flows/time-to-terminal.md#ask-for-a-more-exact-time
 */
@Suppress("LongParameterList") // The pinned rule's inputs (arrive `asks`).
fun asksHere(
    table: TravelTable?,
    terminal: String,
    fix: Fix,
    near: Boolean,
    banded: Boolean,
    answered: Collection<PointE6>,
): Boolean {
    val still = (fix.speedMps ?: 0.0) <= ExactTuning.MOVING_ABOVE_MPS
    val counts = near && banded && still && fix.sharp && table.listed(terminal) != null
    return counts && (nearestPoint(table, terminal, fix, answered)?.second ?: Long.MAX_VALUE) > ExactTuning.ASK_BEYOND_METERS
}

private val Fix.sharp: Boolean get() = accuracyMeters > 0 && accuracyMeters <= ExactTuning.ACCURACY_METERS

/** The router's bounds with the terminal's allowances and the age pad. */
private class ExactMinutes(
    val lo: Long,
    val hi: Long,
    val floor: Long,
)

@Suppress("MagicNumber") // The factors of Routed.kt, with the way from the fix to the point added.
private fun exactMinutes(
    t: TravelTerminal,
    mode: TravelMode,
    routed: RoutedPaths,
    extraMeters: Long,
): ExactMinutes {
    val extraSeconds = ceilDivide(extraMeters, 4)
    val pad = TravelTuning.AGE_PAD_MINUTES
    val ridden = Math.floorDiv(maxOf(0, routed.quickest.seconds - extraSeconds) * 7, 600L)
    val s = routed.slowest.seconds + extraSeconds
    return when (mode) {
        TravelMode.Walk -> {
            val lo = Math.floorDiv(maxOf(0, routed.quickest.meters - extraMeters), 100L)
            val added = pad + t.crossingDelayMinutes
            ExactMinutes(lo, ceilDivide((routed.slowest.meters + extraMeters) * 3, 200) + added, lo + added)
        }

        TravelMode.Bike -> {
            val boarding = t.bikeBoardingMinutes ?: 0
            val added = boarding + pad + t.crossingDelayMinutes
            ExactMinutes(ridden + boarding, ceilDivide(s * 12, 600) + added, ridden + added)
        }

        else -> {
            val added = t.parkAndWalkMinutes + pad + t.approachDelayMinutes
            val freeway = routed.freeway
            val driven = if (freeway) ceilDivide(s, 30) else ceilDivide(s * (7200 + 4 * (s - 600).coerceIn(0, 600)), 360_000)
            ExactMinutes(ridden + t.dropOffMinutes, driven + added, ridden + added)
        }
    }
}

/**
 * The table's [band] narrowed by the router's answer for a [point] near the
 * fix, or null where the answer doesn't count. It never makes the estimate
 * longer, and `reach`, the only bound that says a boat can't be made, stays
 * the table's.
 * Flow: docs/flows/time-to-terminal.md#narrow-the-estimate
 */
@Suppress("LongParameterList", "MagicNumber") // The pinned rule's inputs (arrive `exact`); 1.5 times the straight line.
fun exactBand(
    table: TravelTable?,
    terminal: String,
    mode: TravelMode,
    fix: Fix,
    point: PointE6,
    routed: RoutedPaths?,
    band: PaceBand,
): PaceBand? {
    val t = table.listed(terminal)?.takeIf { mode.estimated && fix.sharp }
    val d = t?.apart(fix, point)?.takeIf { it <= ExactTuning.USED_WITHIN_METERS }
    val paths = routed?.takeUnless { it.tooLong(mode) }
    if (t == null || d == null || paths == null) return null
    val m = exactMinutes(t, mode, paths, ceilDivide(3 * (d + ceil(fix.accuracyMeters).toLong()), 2))
    // Under the band the two disagree: the point may be on the other shore.
    return if (m.hi < band.loMinutes) null else band.narrowed(m)
}

private fun PaceBand.narrowed(m: ExactMinutes): PaceBand {
    val band = this
    val hi = minOf(band.hiMinutes.toLong(), m.hi).toInt()
    return band.copy(
        loMinutes = minOf(hi, maxOf(band.loMinutes, m.lo.toInt())),
        hiMinutes = hi,
        floorMinutes = minOf(hi, maxOf(band.floorMinutes, m.floor.toInt())),
        exact = true,
    )
}
