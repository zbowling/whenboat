package dev.whenboat.core.engine

import dev.whenboat.core.model.TRAVEL_TABLE_API_VERSION
import dev.whenboat.core.model.TravelTable
import java.time.Instant
import kotlin.math.ceil

// Too far from here (docs/domain/travel-time.md "Too far from here"): what a
// fresh fix says when the travel table gives no estimate. In memory only, like
// the fix.

/** What a fresh fix says when the table gives no estimate (travel/cases.json `straight`). */
data class Straight(
    /** The straight line at the way's fastest plausible pace, rounded down. */
    val minutes: Int,
    /** Walk and bike: the fix is beyond the grid, or the table says this way can't reach FROM from near it. */
    val tooFar: Boolean,
    /** min(fix.observedAt, now). */
    val observedAt: Instant,
) {
    override fun toString(): String = "Straight(redacted)"
}

/** Each axis of the straight line is capped here before squaring, so the arithmetic stays exact. */
private const val STRAIGHT_AXIS_CAP_MM = 60_000_000L

/** A moving or rough fix that could be this far off says nothing. */
private const val STRAIGHT_MAX_RADIUS_METERS = 60_000.0
private const val MAX_LAT_E6 = 90_000_000L
private const val MAX_LON_E6 = 180_000_000L

/** Metres a minute in a straight line: 6 km/h (walk), 25 km/h (bike, 3 min per 1250 m), 100 km/h (drive, 3 min per 5000 m). */
private const val WALK_METRES_PER_MINUTE = 100L
private const val STRAIGHT_NUM = 3L
private const val BIKE_STRAIGHT_DEN = 1250L
private const val DRIVE_STRAIGHT_DEN = 5000L

/** Minutes in a straight line at 6 (walk), 25 (bike) and 100 (drive) km/h, rounded down. */
private fun straightMinutes(
    mode: TravelMode,
    crowM: Long,
): Long =
    when (mode) {
        TravelMode.Walk -> floorDiv(crowM, WALK_METRES_PER_MINUTE)
        TravelMode.Bike -> floorDiv(crowM * STRAIGHT_NUM, BIKE_STRAIGHT_DEN)
        else -> floorDiv(crowM * STRAIGHT_NUM, DRIVE_STRAIGHT_DEN)
    }

/** [radius], and for a moving fix as far as it goes while it counts; null over 60 km. */
private fun looseRadius(
    mode: TravelMode,
    fix: Fix,
): Long? {
    val speed = fix.speedMps
    val limit = movingAbove(mode)
    val travelled = if (speed != null && limit != null && speed > limit) ceil(speed * TravelTuning.maxAge(mode).seconds) else 0.0
    val r = ceil(2 * fix.accuracyMeters) + travelled
    return if (r <= STRAIGHT_MAX_RADIUS_METERS) r.toLong() else null
}

/**
 * The straight line from [fix] to [terminal] in [mode]: null for a way with
 * no table, a terminal or layer the table lacks, a noFix, future or stale
 * fix, and coordinates outside the earth. A moving or rough fix counts only
 * when all it could cover is beyond the grid: it can't say where the rider
 * is, but it can say they're far. [Straight.tooFar] (walk, bike): the disk is beyond the
 * grid, or every cell with a network in the disk grown by one cell is 254.
 * Drive is never too far: its 254 also marks a toll-bridge route.
 * Flow: docs/flows/time-to-terminal.md#know-when-its-too-far
 */
@Suppress("ReturnCount", "CyclomaticComplexMethod") // One return per reason there is no straight line, in the lookup's order.
fun straightFromHere(
    table: TravelTable?,
    terminal: String,
    mode: TravelMode,
    fix: Fix,
    now: Instant,
): Straight? {
    if (!mode.estimated) return null
    val t = table?.takeIf { it.apiVersion == TRAVEL_TABLE_API_VERSION }?.terminals?.get(terminal) ?: return null
    val layer = t.layer(mode) ?: return null
    val grid = TravelGrid.of(layer)?.takeIf { t.e6PerKm.size == 2 && t.e6PerKm.all { it > 0 } } ?: return null
    val off = fixOff(mode, fix, now)
    val loose = off == OffReason.Moving || off == OffReason.Rough
    if (off != null && !loose) return null
    if (Math.abs(fix.latE6) > MAX_LAT_E6 || Math.abs(fix.lonE6) > MAX_LON_E6) return null
    val r = looseRadius(mode, fix) ?: return null
    val obs = minOf(fix.observedAt, now)
    val nearestMm =
        layer.pointsE6.minOfOrNull { (lat, lon) ->
            val dyMm = minOf(floorDiv(Math.abs(fix.latE6 - lat) * MICRO, t.e6PerKm[0]), STRAIGHT_AXIS_CAP_MM)
            val dxMm = minOf(floorDiv(Math.abs(fix.lonE6 - lon) * MICRO, t.e6PerKm[1]), STRAIGHT_AXIS_CAP_MM)
            isqrt(dxMm * dxMm + dyMm * dyMm)
        }
    val crowM = nearestMm?.let { maxOf(0L, floorDiv(it, MILLI) - r) } ?: 0L
    val minutes = straightMinutes(mode, crowM).toInt()
    val (originLat, originLon) = layer.originE6
    val (stepLat, stepLon) = layer.stepE6
    val dLat = ceilDiv(r * t.e6PerKm[0], MILLI)
    val dLon = ceilDiv(r * t.e6PerKm[1], MILLI)
    val row0 = floorDiv(fix.latE6 - dLat - originLat, stepLat)
    val row1 = floorDiv(fix.latE6 + dLat - originLat, stepLat)
    val col0 = floorDiv(fix.lonE6 - dLon - originLon, stepLon)
    val col1 = floorDiv(fix.lonE6 + dLon - originLon, stepLon)
    val rowsInside = row0 >= 0 && row1 < grid.rows
    val colsInside = col0 >= 0 && col1 < grid.cols
    val beyond = row1 < 0 || col1 < 0 || row0 >= grid.rows || col0 >= grid.cols
    if (loose && !beyond) return null
    if (mode == TravelMode.Drive) return Straight(minutes, false, obs)
    if (!rowsInside || !colsInside) return Straight(minutes, true, obs)
    // The disk grown by one cell, clipped: a lone 254 beside cells with values is never too far.
    var noEstimate = false
    for (row in maxOf(0L, row0 - 1)..minOf(grid.rows - 1L, row1 + 1)) {
        for (col in maxOf(0L, col0 - 1)..minOf(grid.cols - 1L, col1 + 1)) {
            val i = (row * grid.cols + col).toInt()
            if (grid.lo[i] == NO_ESTIMATE || grid.hi[i] == NO_ESTIMATE) {
                noEstimate = true
            } else if (grid.lo[i] != NO_NETWORK && grid.hi[i] != NO_NETWORK) {
                return Straight(minutes, false, obs)
            }
        }
    }
    return Straight(minutes, noEstimate, obs)
}
