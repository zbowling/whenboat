// Optional manual access-time helpers. Never uses coordinates or straight-line
// distance; pinned by service/fixtures/estimates/cases.json.
package dev.whenboat.core.engine

import kotlin.math.ceil

const val COMFORTABLE_KMH = 4
const val BRISK_KMH = 5
private const val MAX_WALK_METERS = 10_000.0
private const val METERS_PER_KM = 1000.0
private const val TENTHS = 10L

enum class WalkEstimateKind { Range, Single, AskMinutes }

data class WalkEstimate(
    val kind: WalkEstimateKind,
    val minMinutes: Int?,
    val maxMinutes: Int?,
    val text: String,
)

private fun ceilMinutes(
    meters: Double,
    kmh: Double,
): Int = ceil((meters * MINUTES_PER_HOUR) / (kmh * METERS_PER_KM)).toInt()

/** One decimal, truncated toward zero: 1250 m → `1.2`. */
private fun km(meters: Double): String {
    val tenths = Math.floorDiv(meters.toLong(), METERS_PER_KM.toLong() / TENTHS)
    return "${tenths / TENTHS}.${tenths % TENTHS}"
}

private fun formatPace(kmh: Double): String = if (kmh % 1.0 == 0.0) kmh.toLong().toString() else kmh.toString()

/**
 * Walking minutes from a rider-entered PATH distance. [straightLineMeters] is
 * accepted only so callers can pass it and see it ignored: across water it
 * means nothing.
 */
@Suppress("UNUSED_PARAMETER")
fun walkEstimate(
    pathMeters: Double?,
    paceKmh: Double?,
    straightLineMeters: Double? = null,
    lang: String = ENGLISH,
): WalkEstimate =
    when {
        pathMeters == null || !(pathMeters > 0) || pathMeters > MAX_WALK_METERS -> {
            WalkEstimate(WalkEstimateKind.AskMinutes, null, null, tr(lang, "estimate.askMinutes"))
        }

        paceKmh != null && paceKmh > 0 -> {
            val m = ceilMinutes(pathMeters, paceKmh)
            val text = tr(lang, "estimate.single", "n" to m, "km" to km(pathMeters), "kmh" to formatPace(paceKmh))
            WalkEstimate(WalkEstimateKind.Single, m, m, text)
        }

        else -> {
            val lo = ceilMinutes(pathMeters, BRISK_KMH.toDouble())
            val hi = ceilMinutes(pathMeters, COMFORTABLE_KMH.toDouble())
            val text =
                tr(
                    lang,
                    "estimate.range",
                    "lo" to lo,
                    "hi" to hi,
                    "km" to km(pathMeters),
                    "slow" to COMFORTABLE_KMH,
                    "fast" to BRISK_KMH,
                )
            WalkEstimate(WalkEstimateKind.Range, lo, hi, text)
        }
    }

data class AccessTotal(
    val totalMinutes: Int,
    val needsParkingAnswer: Boolean,
)

/** Drive minutes may exclude parking and the walk to the gate; add them when the rider says so. */
fun accessTotal(
    mode: String,
    minutes: Int,
    includesParkingAndWalk: Boolean?,
    parkingAndWalkMinutes: Int?,
): AccessTotal =
    when {
        mode != "drive" -> AccessTotal(minutes, needsParkingAnswer = false)
        includesParkingAndWalk == null -> AccessTotal(minutes, needsParkingAnswer = true)
        includesParkingAndWalk -> AccessTotal(minutes, needsParkingAnswer = false)
        else -> AccessTotal(minutes + (parkingAndWalkMinutes ?: 0), needsParkingAnswer = false)
    }

/** Median of stopwatch samples in seconds, rounded up to whole minutes. Null when empty. */
fun suggestedMinutes(sampleSeconds: List<Long>): Int? {
    if (sampleSeconds.isEmpty()) return null
    val s = sampleSeconds.sorted()
    val mid = s.size / 2
    val median = if (s.size % 2 == 1) s[mid].toDouble() else (s[mid - 1] + s[mid]) / 2.0
    return maxOf(1, ceil(median / SECONDS_PER_MINUTE).toInt())
}
