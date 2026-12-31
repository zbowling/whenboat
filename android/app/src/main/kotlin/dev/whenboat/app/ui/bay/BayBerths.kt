// Which side of which float each boat at a dock lies along on the 3D Bay.
// Rules: docs/design/studies/bay/README.md.
package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.Vessel
import kotlinx.serialization.Serializable
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

/**
 * A float in the water. [half] its width, its [length] and [reach] are in table millimetres (36 m each).
 *
 * [way] is its long side, in degrees from north; off shore when [end]: the ramp comes in at the other end.
 * [sides] are those a boat can lie at: 1 is right of [way], -1 left. A boat's middle lies at least [reach]
 * along [way] from the float's: roofs and pilings hide less of it. [rows] is how many boats deep each of
 * [sides] can hold; without it, 3.
 */
@Serializable
internal data class BayFloat(
    val at: String,
    val lat: Double,
    val lon: Double,
    val way: Double,
    val half: Double,
    val length: Double,
    val sides: List<Int>,
    val end: Boolean,
    val reach: Double,
    val rows: List<Int>? = null,
) {
    val valid
        get() =
            at.isNotEmpty() && BayPack.onEarth(lat, lon) && half > 0 && length > 0 && sides.isNotEmpty() &&
                sides.all { abs(it) == 1 } && (rows == null || (rows.size == sides.size && rows.all { it in 1..DEEPEST }))

    /** How many boats deep the side at [index] can hold. */
    fun deep(index: Int) = rows?.get(index) ?: DEEPEST

    companion object {
        const val DEEPEST = 3
    }
}

/** A boat's size: its [length] in table millimetres, and its [beam]'s share of that. */
internal data class BayHull(
    val length: Double,
    val beam: Double,
)

/** A place beside a float. Row 1 lies outside the boat in row 0. */
internal data class BayBerth(
    val float: Int,
    val side: Int,
    val row: Int,
)

/**
 * Where a boat lies at each dock on the tabletop Bay (service/fixtures/live-map/berths.json; the web
 * board's live-berths.ts and Apple's `BayBerths` have the same rules). The floats come with the models
 * ([BayPack.docks]). The docks are drawn larger than scale, so a boat at one lies beside its float
 * at its own size, not at its reported place.
 */
@Suppress("MagicNumber") // Millimetres in a degree, and metres.
internal object BayBerths {
    /** Between a float and a hull: its pilings stand there. */
    const val GAP = 0.17

    /** How much larger than the map the docks and the boats are drawn. */
    const val SCALE = 1.35

    /** The widest hull, in millimetres. */
    private const val WIDEST = 0.46

    /** The boat a berth is measured to, and one whose size isn't known: 41 m long. */
    val USUAL = BayHull(length = 1.54, beam = 0.3)

    /** The middle of a boat in a berth, as latitude and longitude. */
    fun place(
        berth: BayBerth,
        hull: BayHull,
        floats: List<BayFloat>,
    ): Pair<Double, Double> {
        val float = floats[berth.float]
        val way = float.way * PI / 180
        val off = berth.side * (float.half + GAP + hull.beam * hull.length / 2 + berth.row * (WIDEST + GAP))
        val ahead = if (float.end) max(float.reach, (hull.length - float.length) / 2) else float.reach
        return Pair(
            float.lat + (ahead * cos(way) - off * sin(way)) / 3090,
            float.lon + (ahead * sin(way) + off * cos(way)) / 2440,
        )
    }

    /** Each boat's berth by id, given those [held]. A boat with none is drawn where it reported. */
    fun moor(
        boats: List<Vessel>,
        held: Map<String, BayBerth>,
        floats: List<BayFloat>,
    ): Map<String, BayBerth> {
        val taken = mutableMapOf<String, BayBerth>()
        for (boat in boats) held[boat.id]?.takeIf { it.float in floats.indices && near(boat, it, floats) }?.let { taken[boat.id] = it }
        for (boat in boats.sortedBy { it.name }) {
            if (boat.id in taken) continue
            (0 until BayFloat.DEEPEST)
                .firstNotNullOfOrNull { row ->
                    floats
                        .flatMapIndexed { i, float -> float.berths(i, row) }
                        .filter { it !in taken.values && near(boat, it, floats) }
                        .minByOrNull { away(boat, it, floats) }
                }?.let { taken[boat.id] = it }
        }
        return taken
    }

    private fun BayFloat.berths(
        float: Int,
        row: Int,
    ) = sides.filterIndexed { side, _ -> row < deep(side) }.map { BayBerth(float, it, row) }

    private fun near(
        boat: Vessel,
        berth: BayBerth,
        floats: List<BayFloat>,
    ) = if (boat.state == "docked" && boat.at != null) {
        floats[berth.float].at == boat.at && away(boat, berth, floats) <= 150
    } else {
        // The shuttle crosses a 250 m channel slowly: under way, only a boat right at a dock is alongside.
        (boat.speedKnots ?: 0.0) <= 8 && away(boat, berth, floats) <= (if (boat.state == "underway") 40 else 90)
    }

    private fun away(
        boat: Vessel,
        berth: BayBerth,
        floats: List<BayFloat>,
    ): Double {
        val (lat, lon) = place(berth, USUAL, floats)
        return BayCourse.metres(lat - boat.lat, lon - boat.lon)
    }
}
