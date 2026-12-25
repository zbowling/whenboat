package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.Vessel
import kotlinx.serialization.Serializable
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * A float in the water. [half] its width, its [length] and [reach] are in table millimetres (36 m each).
 *
 * [way] is its long side, in degrees from north; off shore when [end]: the ramp comes in at the other end.
 * [sides] are those a boat can lie at: 1 is right of [way], -1 left. A boat's middle lies at least [reach]
 * along [way] from the float's: roofs and pilings hide less of it.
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
) {
    val valid
        get() =
            at.isNotEmpty() && BayPack.onEarth(lat, lon) && half > 0 && length > 0 && sides.isNotEmpty() && sides.all { abs(it) == 1 }
}

/** A place beside a float. Row 1 lies outside the boat in row 0. */
internal data class BayBerth(
    val float: Int,
    val side: Int,
    val row: Int,
)

/**
 * Where a boat lies at each dock on the tabletop Bay (service/fixtures/live-map/berths.json; the web
 * board's live-berths.ts and Apple's `BayBerths` have the same rules). The floats come with the models
 * ([BayPack.docks]). The docks are drawn larger than scale, so a boat at one lies beside its float, not
 * at its reported place.
 */
@Suppress("MagicNumber") // Millimetres in a degree, and metres.
internal object BayBerths {
    /** Between a float and a hull: its pilings stand there. */
    private const val GAP = 0.15

    /** The widest hull's share of its length. */
    private const val BEAM = 0.3

    /** From afar boats are drawn far longer than any dock: past this they move no further out. */
    private const val LONGEST = 3.2

    /** The middle of a boat [drawn] that many millimetres long in a berth, as latitude and longitude. */
    fun place(
        berth: BayBerth,
        drawn: Double,
        floats: List<BayFloat>,
    ): Pair<Double, Double> {
        val float = floats[berth.float]
        val way = float.way * PI / 180
        val length = min(drawn, LONGEST)
        val beam = BEAM * length
        val off = berth.side * (float.half + GAP + beam / 2 + berth.row * (beam + GAP))
        val ahead = if (float.end) max(float.reach, (length - float.length) / 2) else float.reach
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
        for (boat in boats) held[boat.id]?.takeIf { near(boat, it, floats) }?.let { taken[boat.id] = it }
        for (boat in boats.sortedBy { it.name }) {
            if (boat.id in taken) continue
            (0..2)
                .firstNotNullOfOrNull { row ->
                    floats
                        .flatMapIndexed { i, float -> float.sides.map { BayBerth(i, it, row) } }
                        .filter { it !in taken.values && near(boat, it, floats) }
                        .minByOrNull { away(boat, it, floats) }
                }?.let { taken[boat.id] = it }
        }
        return taken
    }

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
        val (lat, lon) = place(berth, BayScene.TRUE_LENGTH * 1000, floats)
        return BayCourse.metres(lat - boat.lat, lon - boat.lon)
    }
}
