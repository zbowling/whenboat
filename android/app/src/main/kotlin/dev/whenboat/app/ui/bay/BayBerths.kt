package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.Vessel
import kotlin.math.PI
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
)

/** A place beside a float. Row 1 lies outside the boat in row 0. */
internal data class BayBerth(
    val float: Int,
    val side: Int,
    val row: Int,
)

/**
 * Where a boat lies at each dock on the tabletop Bay (service/fixtures/live-map/berths.json; the web
 * board's live-berths.ts and Apple's `BayBerths` have the same table and rules). The docks are drawn
 * larger than scale, so a boat at one lies beside its float, not at its reported place.
 */
@Suppress("MagicNumber") // Measured on the models.
internal object BayBerths {
    val floats =
        listOf(
            BayFloat("alameda-bohol-circle", 37.79231, -122.27866, 99.0, 0.18, 2.29, listOf(-1), false, 0.4),
            BayFloat("alameda-seaplane", 37.77723, -122.29951, 273.0, 0.31, 1.54, listOf(-1, 1), true, 0.7),
            BayFloat("angel-island", 37.8687, -122.43551, 337.0, 0.16, 1.16, listOf(-1), false, 0.4),
            BayFloat("angel-island", 37.86821, -122.43521, 182.0, 0.19, 1.08, listOf(1), false, 0.4),
            BayFloat("harbor-bay", 37.73616, -122.25754, 229.0, 0.28, 1.32, listOf(-1, 1), true, 0.4),
            BayFloat("jack-london-water-shuttle", 37.79377, -122.27797, 207.0, 0.19, 1.32, listOf(-1, 1), true, 0.4),
            BayFloat("larkspur", 37.94425, -122.50829, 133.0, 0.27, 1.22, listOf(-1), false, 0.4),
            BayFloat("main-street-alameda", 37.79144, -122.29473, 260.0, 0.28, 1.38, listOf(1), false, 0.7),
            BayFloat("mare-island", 38.10114, -122.26881, 142.0, 0.28, 1.38, listOf(-1), false, 0.4),
            BayFloat("oakland", 37.79422, -122.28026, 207.0, 0.35, 1.35, listOf(-1, 1), true, 0.4),
            BayFloat("richmond", 37.90888, -122.35943, 270.0, 0.28, 1.43, listOf(-1), false, 0.0),
            BayFloat("sausalito", 37.85617, -122.47752, 100.0, 0.3, 1.54, listOf(-1, 1), true, 0.7),
            BayFloat("sf-ferry-building", 37.79691, -122.39311, 54.0, 0.3, 1.54, listOf(-1, 1), true, 1.1),
            BayFloat("sf-ferry-building", 37.79524, -122.39137, 54.0, 0.3, 1.54, listOf(-1, 1), true, 1.1),
            BayFloat("sf-ferry-building", 37.79487, -122.39104, 54.0, 0.3, 1.54, listOf(-1, 1), true, 1.1),
            BayFloat("sf-ferry-building", 37.79451, -122.3907, 54.0, 0.3, 1.54, listOf(-1), true, 1.1),
            BayFloat("sf-ferry-building", 37.79604, -122.39269, 47.0, 0.2, 1.08, listOf(-1), false, 0.7),
            BayFloat("sf-ferry-building", 37.79631, -122.39194, 101.0, 0.2, 1.08, listOf(-1), false, 0.7),
            BayFloat("south-san-francisco", 37.66379, -122.37729, 0.0, 0.31, 1.54, listOf(-1, 1), true, 0.0),
            BayFloat("tiburon", 37.87244, -122.45567, 127.0, 0.24, 1.46, listOf(1), false, 0.0),
            BayFloat("tiburon", 37.8726, -122.4553, 187.0, 0.2, 0.97, listOf(-1), false, 0.0),
            BayFloat("vallejo", 38.09986, -122.26314, 236.0, 0.34, 1.43, listOf(-1, 1), true, 0.7),
            BayFloat("weta-alameda", 37.77034, -122.3002, 273.0, 0.14, 1.53, listOf(-1, 1), true, 0.0),
            BayFloat("weta-alameda", 37.7703, -122.29947, 93.0, 0.14, 1.53, listOf(-1, 1), true, 0.0),
            BayFloat("weta-alameda", 37.77078, -122.30017, 273.0, 0.14, 1.53, listOf(-1, 1), true, 0.0),
            BayFloat("weta-alameda", 37.77074, -122.29944, 93.0, 0.14, 1.53, listOf(-1, 1), true, 0.0),
            BayFloat("weta-alameda", 37.77121, -122.30014, 273.0, 0.14, 1.53, listOf(-1, 1), true, 0.0),
            BayFloat("weta-alameda", 37.77118, -122.2994, 93.0, 0.14, 1.53, listOf(-1, 1), true, 0.0),
        )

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
        floats: List<BayFloat> = this.floats,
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
        floats: List<BayFloat> = this.floats,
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
