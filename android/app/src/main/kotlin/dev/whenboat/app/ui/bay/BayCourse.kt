package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot

/**
 * Which way a boat on the tabletop Bay points. The feed has no bearing for a
 * boat that is stopped, so one at a dock lies along its berth (Apple's
 * `BayCourse` and the web board's live-motion.ts have the same rules).
 */
@Suppress("MagicNumber") // Degrees, and metres in a degree here.
internal object BayCourse {
    /** How a boat lies at each terminal, in degrees from north: the long side of the terminal's float in OpenStreetMap. */
    val berths =
        mapOf(
            "alameda-bohol-circle" to 99.0,
            "alameda-seaplane" to 93.0,
            "angel-island" to 157.0,
            "harbor-bay" to 49.0,
            "jack-london-water-shuttle" to 26.0,
            "larkspur" to 132.0,
            "main-street-alameda" to 80.0,
            "mare-island" to 144.0,
            "oakland" to 26.0,
            "richmond" to 90.0,
            "sausalito" to 100.0,
            "sf-ferry-building" to 54.0,
            "south-san-francisco" to 179.0,
            "tiburon" to 126.0,
            "vallejo" to 56.0,
            "weta-alameda" to 94.0,
        )

    /**
     * The float it lies beside ([way]); else the reported bearing; else the berth it is at; else the
     * way it moved between its last two reports, or last pointed; else the nearest berth's; else east.
     */
    fun of(
        boat: Vessel,
        last: Vessel?,
        held: Double?,
        terminals: List<LiveTerminal>,
        way: Double? = null,
    ): Double =
        way?.let { along(it, held) }
            ?: boat.bearing?.takeIf { it.isFinite() }
            ?: berths[boat.at]?.takeIf { boat.state != "underway" }?.let { along(it, held) }
            ?: last?.let { moved(it, boat) }
            ?: held
            ?: terminals
                .filter { it.id in berths && metres(boat.lat - it.lat, boat.lon - it.lon) < 400 }
                .minByOrNull { metres(boat.lat - it.lat, boat.lon - it.lon) }
                ?.let { berths[it.id] }
            ?: 90.0

    /** Along a berth, turned as little as possible from the way the boat came in. */
    private fun along(
        berth: Double,
        held: Double?,
    ) = if (held == null || abs((berth - held).IEEErem(360.0)) <= 90) berth else (berth + 180) % 360

    /** The way between two reports at least 10 m apart. */
    private fun moved(
        from: Vessel,
        to: Vessel,
    ): Double? {
        if (metres(to.lat - from.lat, to.lon - from.lon) < 10) return null
        return (atan2((to.lon - from.lon) * 87_840, (to.lat - from.lat) * 111_240) * 180 / PI + 360) % 360
    }

    fun metres(
        lat: Double,
        lon: Double,
    ) = hypot(lon * 87_840, lat * 111_240)
}
