// The router's answer for a place the rider set (docs/domain/travel-router.md):
// the point asked about, and a routed path as minutes.
package dev.whenboat.core.engine

import dev.whenboat.core.model.TRAVEL_TABLE_API_VERSION
import dev.whenboat.core.model.TravelTable
import dev.whenboat.core.model.TravelTerminal
import kotlinx.serialization.Serializable
import java.util.Locale

/** One path of the router's answer. */
@Serializable
data class RoutedPath(
    val seconds: Long,
    val meters: Long,
)

/** A mode's paths among the terminal's points. */
@Serializable
data class RoutedPaths(
    val quickest: RoutedPath,
    val slowest: RoutedPath,
)

/** How a routed path becomes minutes (travel-router.md "From an answer to minutes"). */
private object Routed {
    /** The point asked about is up to this far from the pin. */
    const val ROUNDING_METERS = 40

    /** The same on a bike, wheeled. */
    const val BIKE_ROUNDING_SECONDS = 20
    const val FREEWAY_KMH = 55

    /** Longer than this is the way around the Bay, which nobody walks or rides to a ferry. */
    const val LONGEST_WALK_METERS = 15_000
    const val LONGEST_RIDE_METERS = 45_000

    /** The router's grid (0.0005°), in millionths. */
    const val GRID_E6 = 500
}

private const val KMH_PER_MPS_TENTHS = 36

private fun upDiv(
    a: Long,
    b: Long,
): Int = -Math.floorDiv(-a, b).toInt()

/** The upper bound and what a quick rider can't beat, without the terminal's allowances. */
@Suppress("MagicNumber") // The factors, in tenths and seconds; the travel table's for a drive (travel-time.md "Drive cell").
private fun RoutedPaths.bounds(mode: TravelMode): PaceEstimate {
    val t = slowest.seconds
    val quick = Math.floorDiv(quickest.seconds * 7, 600L).toInt()
    return when (mode) {
        TravelMode.Walk -> {
            PaceEstimate(upDiv((slowest.meters + Routed.ROUNDING_METERS) * 3, 200), Math.floorDiv(quickest.meters, 100L).toInt())
        }

        TravelMode.Bike -> {
            PaceEstimate(upDiv(t * 12 + Routed.BIKE_ROUNDING_SECONDS * 10, 600), quick)
        }

        else -> {
            PaceEstimate(if (freeway) upDiv(t, 30) else upDiv(t * (7200 + 4 * (t - 600).coerceIn(0, 600)), 360_000), quick)
        }
    }
}

/** The slowest path averages a freeway's speed. */
@Suppress("MagicNumber") // Tenths.
internal val RoutedPaths.freeway: Boolean get() = slowest.meters * KMH_PER_MPS_TENTHS >= Routed.FREEWAY_KMH * 10 * slowest.seconds

internal fun RoutedPaths.tooLong(mode: TravelMode): Boolean =
    when (mode) {
        TravelMode.Walk -> slowest.meters > Routed.LONGEST_WALK_METERS
        TravelMode.Bike -> slowest.meters > Routed.LONGEST_RIDE_METERS
        else -> false
    }

private fun TravelTerminal.allowance(
    mode: TravelMode,
    leg: PlaceLeg,
    parking: Int?,
): Int =
    when {
        mode == TravelMode.Walk -> crossingDelayMinutes
        mode == TravelMode.Bike -> (bikeBoardingMinutes ?: 0) + crossingDelayMinutes
        leg == PlaceLeg.After -> ArriveTuning.PICKUP_MINUTES
        else -> (parking ?: parkAndWalkMinutes) + approachDelayMinutes
    }

/**
 * Minutes between a place the rider set and a terminal, from the router's
 * answer for it. The travel table gives the terminal's allowances. [parking]
 * is the rider's own parking minutes, or null for the table's.
 * Flow: docs/flows/arrive-by.md#time-a-place
 */
@Suppress("LongParameterList") // placeMinutes' inputs, with a path in place of a point.
fun routedMinutes(
    table: TravelTable?,
    terminal: String,
    mode: TravelMode,
    routed: RoutedPaths?,
    leg: PlaceLeg,
    pace: String?,
    parking: Int?,
): PlaceMinutes {
    val t = table?.takeIf { it.apiVersion == TRAVEL_TABLE_API_VERSION }?.terminals?.get(terminal)
    return when {
        mode == TravelMode.Transit || mode == TravelMode.Other -> {
            PlaceMinutes.Off(OffReason.NotEstimated)
        }

        t == null -> {
            PlaceMinutes.Off(OffReason.NoTable)
        }

        routed == null || routed.tooLong(mode) -> {
            PlaceMinutes.Off(OffReason.NoRoute)
        }

        else -> {
            val b = routed.bounds(mode)
            val added = t.allowance(mode, leg, parking)
            val floor = minOf(b.hiMinutes, b.floorMinutes) + added
            PlaceMinutes.Found(maxOf(1, pacedMinutes(PaceEstimate(b.hiMinutes + added, floor), pace)))
        }
    }
}

private fun onGrid(e6: Int): Int = Math.floorDiv(e6 + Routed.GRID_E6 / 2, Routed.GRID_E6) * Routed.GRID_E6

/** The grid point [routerPoint] names, in millionths. */
fun routerPointE6(
    latE6: Int,
    lonE6: Int,
): PointE6 = PointE6(onGrid(latE6).toLong(), onGrid(lonE6).toLong())

/**
 * The point a question about a place carries: on the router's grid, so a
 * finer position never leaves the device.
 * Flow: docs/flows/arrive-by.md#ask-the-router
 */
@Suppress("MagicNumber") // Millionths to the four decimals a question has.
fun routerPoint(
    latE6: Int,
    lonE6: Int,
): String =
    listOf(latE6, lonE6).joinToString(",") {
        val e4 = onGrid(it) / 100
        val n = Math.abs(e4)
        String.format(Locale.ROOT, "%s%d.%04d", if (e4 < 0) "-" else "", n / 10_000, n % 10_000)
    }
