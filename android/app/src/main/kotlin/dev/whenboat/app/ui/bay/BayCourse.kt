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
 *
 * Rules: docs/design/studies/bay/README.md.
 */
@Suppress("MagicNumber") // Degrees, and metres in a degree here.
internal object BayCourse {
    /**
     * The float it lies beside ([way]); else the berth it is docked at; else the reported bearing; else
     * the berth it is stopped at; else the way it moved between its last two reports, or last pointed;
     * else the nearest berth's; else east.
     * [berths] is how a boat lies at each terminal ([BayPack.headings]).
     */
    fun of(
        boat: Vessel,
        last: Vessel?,
        held: Double?,
        terminals: List<LiveTerminal>,
        berths: Map<String, Double>,
        way: Double? = null,
    ): Double =
        way?.let { along(it, held) }
            ?: berths[boat.at]?.takeIf { boat.state == "docked" }?.let { along(it, held) }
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
