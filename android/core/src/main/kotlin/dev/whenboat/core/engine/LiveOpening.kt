// Where the Live boats map opens when the app knows where the rider is.
// Rules: docs/flows/live-boats.md.
package dev.whenboat.core.engine

import kotlin.math.abs
import kotlin.math.hypot

private const val KM_NORTH = 111.24
private const val KM_EAST = 87.84

/** The 2D view's sizes, in coarse steps, so its tiles tell only roughly how far from the dock the rider is. */
@Suppress("MagicNumber")
private val REACHES_KM = listOf(1.0, 2.0, 4.0, 8.0, 16.0)

/** How far out in the view the rider may be. */
private const val WITHIN = 0.9

/**
 * Where the Live boats map opens when it knows where the rider is
 * (service/fixtures/live-map/cases.json).
 */
data class LiveOpening(
    /** The rider's closest dock, or both of a one-route app's. */
    val docks: List<String>,
    /** The middle of the docks, never the rider: the 2D map asks for the tiles around it. */
    val lat: Double,
    val lon: Double,
    /** Half the width and height of the 2D view. */
    val reachKm: Double,
) {
    /** The 2D view's edges, in degrees from its middle. */
    val latReach get() = reachKm / KM_NORTH
    val lonReach get() = reachKm / KM_EAST

    /** One of the feed's terminals. */
    data class Place(
        val id: String,
        val lat: Double,
        val lon: Double,
        val kind: String? = null,
    )
}

/**
 * The rider and their closest dock, or null to open as usual.
 * Flow: docs/flows/live-boats.md#open-on-the-rider-and-their-dock
 */
fun liveOpening(
    lat: Double,
    lon: Double,
    terminals: List<LiveOpening.Place>,
    bothDocks: Boolean = false,
): LiveOpening? {
    val near =
        terminals
            .filter { it.kind != "yard" }
            .minWithOrNull(compareBy({ hypot((it.lat - lat) * KM_NORTH, (it.lon - lon) * KM_EAST) }, { it.id }))
            ?: return null
    val docks = if (bothDocks) terminals else listOf(near)
    val midLat = (docks.minOf { it.lat } + docks.maxOf { it.lat }) / 2
    val midLon = (docks.minOf { it.lon } + docks.maxOf { it.lon }) / 2
    val out = maxOf(abs(lat - midLat) * KM_NORTH, abs(lon - midLon) * KM_EAST)
    return REACHES_KM
        .drop(if (bothDocks) 0 else 1)
        .firstOrNull { out <= WITHIN * it }
        ?.let { LiveOpening(docks.map { d -> d.id }, midLat, midLon, it) }
}
