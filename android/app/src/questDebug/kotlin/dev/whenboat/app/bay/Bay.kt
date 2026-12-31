// Where each reported boat stands on the Quest tabletop Bay, and how it glides to its next report.
// Rules: docs/design/studies/bay/README.md.

@file:Suppress("MagicNumber") // The table's projection and limits, seconds and degrees.

package dev.whenboat.app.bay

import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.hull
import dev.whenboat.core.engine.parseInstant
import java.time.Instant
import kotlin.math.abs
import kotlin.math.hypot

// Metres from the starting eye pose. The enlarged boat sits in the gap
// between the controls and the far edge of the table.
internal object BayLayout {
    const val TABLE_Y = -.55f
    const val TABLE_Z = 1.27f
    const val DETAIL_Y = -.24f
    const val DETAIL_Z = 1.38f
    const val DETAIL_LENGTH = .45f
    const val PANEL_Y = .23f
    const val PANEL_Z = 1.65f
    const val PANEL_HEIGHT = .42f
}

internal data class Marker(
    val boat: Vessel,
    val east: Float,
    val north: Float,
    val model: String,
)

internal data class Bay(
    val markers: List<Marker>,
    val attribution: String?,
)

private fun recent(
    at: String?,
    now: Instant,
    seconds: Long,
): Boolean {
    val observed = at?.let { runCatching { parseInstant(it) }.getOrNull() } ?: return false
    return observed in now.minusSeconds(seconds)..now.plusSeconds(30)
}

// The shoreline uses the same local projection in docs/design/studies/bay/coast.py.
internal fun project(
    doc: VesselsDoc?,
    now: Instant,
): Bay? {
    if (doc?.status != "live" || !recent(doc.observedAt, now, 300)) return null
    val markers =
        doc.vessels
            .mapNotNull { boat ->
                val x = (boat.lon + 122.35) * 2.44
                val z = (boat.lat - 37.89) * 3.09
                if (abs(x) <= .56 && abs(z) <= .8 && recent(boat.observedAt, now, 900)) {
                    Marker(boat, x.toFloat(), z.toFloat(), hull(boat.name))
                } else {
                    null
                }
            }.distinctBy { it.boat.id }
            .sortedBy { it.boat.name }
    return Bay(markers, doc.attribution)
}

internal data class BoatPose(
    val east: Float,
    val north: Float,
    val heading: Float,
)

internal fun Marker.pose(): BoatPose {
    val heading = boat.bearing?.takeIf { it.isFinite() && it in 0.0..360.0 }
    return BoatPose(east, north, heading?.toFloat() ?: 110f)
}

// The tabletop is at 1:36,000. Keep drift at the dock and gaps in coverage still.
@Suppress("ReturnCount") // Another boat or one at rest, a gap or a jump, or the glide.
internal fun glide(
    from: Marker,
    to: Marker,
): ((Float) -> BoatPose)? {
    if (from.boat.id != to.boat.id || (from.boat.state != "underway" && to.boat.state != "underway")) return null
    val elapsed = parseInstant(to.boat.observedAt).toEpochMilli() - parseInstant(from.boat.observedAt).toEpochMilli()
    val dx = to.east - from.east
    val dy = to.north - from.north
    if (elapsed !in 1L..60_000L || hypot(dx, dy) * 36_000f !in 3f..1200f) return null
    val end = to.pose()
    val start = if (from.boat.bearing == null || to.boat.bearing == null) end.heading else from.pose().heading
    val turn = (end.heading - start + 540f) % 360f - 180f
    return { progress ->
        val t = progress.coerceIn(0f, 1f)
        if (t == 1f) end else BoatPose(from.east + dx * t, from.north + dy * t, (start + turn * t + 360f) % 360f)
    }
}
