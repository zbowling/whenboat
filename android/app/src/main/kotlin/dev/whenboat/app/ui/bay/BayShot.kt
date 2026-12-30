@file:Suppress("MagicNumber") // Angles and costs shared with BayShot.swift and the web board's share-shot.ts.

package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.LiveTerminal
import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.tan

/**
 * The camera behind a shared card's picture: a perspective view of one [boat]
 * from close by (docs/design/boat-card.md). The web board's share-shot.ts and
 * Apple's `BayShot` have the same rules.
 */
internal data class BayShot(
    val boat: BayScene.Instance,
    val stand: Stand,
) {
    /**
     * One place the camera could stand: the way it [look]s, in degrees from
     * north, how steeply it looks down, and what the place costs before
     * anything is in the way.
     */
    data class Stand(
        val look: Double,
        val tilt: Double,
        val cost: Double,
    )

    /** The part of the boat something stands in front of, and the part of the words on land or a dock: 0 to 1. */
    data class Trouble(
        val hidden: Double,
        val covered: Double,
    )

    /** Where a point is in the picture, from -1 to 1 across and up, and how far from the eye. */
    data class Seen(
        val x: Double,
        val y: Double,
        val depth: Double,
    )

    private val az = stand.look * PI / 180
    private val el = stand.tilt * PI / 180

    /** The axes the camera sees along: [back] is towards the viewer. */
    val right = BayPoint(cos(az), 0.0, sin(az))
    val up = BayPoint(sin(az) * sin(el), cos(el), -cos(az) * sin(el))
    val back = BayPoint(-sin(az) * cos(el), sin(el), cos(az) * cos(el))

    /** The picture's left, right, bottom and top for each metre away. [aspect]: width over height. */
    fun edges(aspect: Double) = listOf(-LENS * aspect, LENS * aspect, (-1 - RISE) * LENS, (1 - RISE) * LENS)

    /** The distance from the eye to the boat. */
    val distance = reach(boat.scale)

    /** Where the camera stands. */
    val eye = BayPoint(boat.position.x, boat.scale * 0.12, boat.position.z) + back * distance

    /** [aspect]: width over height. */
    fun project(
        p: BayPoint,
        aspect: Double,
    ): Seen {
        val d = p - eye
        val depth = -d.dot(back)
        return Seen(d.dot(right) / (depth * LENS * aspect), d.dot(up) / (depth * LENS) + RISE, depth)
    }

    /** From the eye through a place in the picture. */
    private fun way(
        x: Double,
        y: Double,
    ) = right * (x * LENS * ASPECT) + up * ((y - RISE) * LENS) - back

    companion object {
        /** Half the picture's height at a distance of 1. */
        val LENS = tan(22 * PI / 180)

        /** The boat sits above the middle by this much of half the picture's height: the words are on the water below it. */
        const val RISE = 0.08

        /** A card is 1080 × 1350. */
        private const val ASPECT = 0.8

        /** Downtown San Francisco: the skyline goes behind the boat where it can. */
        private const val SKYLINE_LAT = 37.7935
        private const val SKYLINE_LON = -122.4

        /** How long a boat off the docks is drawn, in the 3D table's metres: it grows as it leaves them. */
        const val UNDER_WAY = 0.0045
        private const val LARGEST = 3 * UNDER_WAY

        /** Closer than this, a dock's pilings fill the picture. */
        private const val NEAREST = 0.0025

        /** Lower than this is the water. */
        private const val WATER = 0.0002

        /** Around the boat: off its bow or its stern first, then nearer its side, never straight on. */
        private val AROUND = listOf(48, -48, 132, -132, 75, -75, 105, -105)

        /** Low over the water first, for the horizon. */
        private val TILTS = listOf(19.0, 27.0, 36.0, 48.0, 60.0)

        /** Points on a boat, in lengths from its middle at the waterline: up, then along. */
        private val PARTS = listOf(-0.42, -0.2, 0.0, 0.2, 0.42).flatMap { listOf(0.1 to it, 0.2 to it * 0.6) }

        /** Where a card's words go. */
        private val WORDS = listOf(-0.45, -0.6, -0.75, -0.92).flatMap { y -> listOf(-0.85, -0.5, -0.1, 0.35, 0.8).map { it to y } }

        private fun reach(length: Double) = max(NEAREST, length * 3.4)

        fun stands(
            lat: Double,
            lon: Double,
            bearing: Double,
        ): List<Stand> {
            val skyline = atan2((SKYLINE_LON - lon) * 87_840, (SKYLINE_LAT - lat) * 111_240) * 180 / PI
            return AROUND.flatMapIndexed { i, turn ->
                val look = (bearing + turn + 720) % 360
                val away = abs((look - skyline).IEEErem(360.0)) / 180 + if (i < 4) 0.0 else 0.6
                TILTS.mapIndexed { step, tilt -> Stand(look, tilt, away + step * 0.4) }
            }
        }

        /** How long a boat off the docks is drawn. [shore]: how far the nearest dock is. */
        fun length(shore: Double) = max(UNDER_WAY, min(LARGEST, shore * 0.6))

        /** The best of the [stands], by its cost and what is in the way there. */
        fun best(
            stands: List<Stand>,
            look: (Stand) -> Trouble,
        ): Stand {
            val sorted = stands.sortedBy { it.cost }
            var best = sorted.first()
            var least = Double.POSITIVE_INFINITY
            // Past the least, every later one costs more before it is looked at.
            for (stand in sorted) {
                if (stand.cost >= least) break
                val (hidden, covered) = look(stand)
                val cost = stand.cost + hidden * 8 + covered * 4
                if (cost < least) {
                    best = stand
                    least = cost
                }
            }
            return best
        }

        /**
         * The best view of a boat among the land and docks. [bearing] in degrees from north.
         *
         * Flow: docs/flows/share-a-boat.md#draw-the-boat-where-it-is
         */
        fun of(
            boat: BayScene.Instance,
            stands: List<Stand>,
            bearing: Double,
            land: Sequence<BayMesh>,
        ): BayShot {
            val near = Triangles.around(boat.position, reach(boat.scale) * 1.5, WATER, land)
            val turn = bearing * PI / 180
            val parts = PARTS.map { (up, along) -> BayPoint(-sin(turn) * along, up, cos(turn) * along) * boat.scale + boat.position }
            val stand =
                best(stands) { stand ->
                    val shot = BayShot(boat, stand)
                    Trouble(
                        hidden = parts.count { near.hit(shot.eye, it - shot.eye, 1.0) } / parts.size.toDouble(),
                        covered =
                            WORDS.count { (x, y) -> near.hit(shot.eye, shot.way(x, y), Double.POSITIVE_INFINITY) } /
                                WORDS.size.toDouble(),
                    )
                }
            return BayShot(boat, stand)
        }

        /** How far the nearest dock is from a place. */
        fun shore(
            spot: BayPoint,
            terminals: List<LiveTerminal>,
        ): Double =
            terminals.minOfOrNull {
                val dock = BayPoint.at(it.lat, it.lon)
                hypot(dock.x - spot.x, dock.z - spot.z)
            } ?: Double.POSITIVE_INFINITY
    }
}

private class Triangle(
    val a: BayPoint,
    val b: BayPoint,
    val c: BayPoint,
) {
    val height get() = maxOf(a.y, b.y, c.y)

    /** Whether it comes within [reach] of a place, seen from above. */
    fun near(
        spot: BayPoint,
        reach: Double,
    ) = maxOf(a.x, b.x, c.x) >= spot.x - reach &&
        minOf(a.x, b.x, c.x) <= spot.x + reach &&
        maxOf(a.z, b.z, c.z) >= spot.z - reach &&
        minOf(a.z, b.z, c.z) <= spot.z + reach

    /** How many ways along it is hit; null when it isn't (Möller and Trumbore's test). */
    fun hit(
        eye: BayPoint,
        way: BayPoint,
    ): Double? {
        val ab = b - a
        val ac = c - a
        val p = way.cross(ac)
        val det = ab.dot(p)
        val t = eye - a
        val q = t.cross(ab)
        val u = t.dot(p) / det
        val v = way.dot(q) / det
        // Flat to the way, det is 0 and none of these hold.
        return (ac.dot(q) / det).takeIf { det != 0.0 && u >= 0 && v >= 0 && u + v <= 1 && it > 0 }
    }
}

/** The land and docks around a place, without the water: few enough triangles to look through many times. */
private class Triangles(
    private val all: List<Triangle>,
) {
    /** Whether one is on the way, less than [within] ways along. */
    fun hit(
        eye: BayPoint,
        way: BayPoint,
        within: Double,
    ) = all.any { (it.hit(eye, way) ?: Double.POSITIVE_INFINITY) < within }

    companion object {
        fun around(
            spot: BayPoint,
            reach: Double,
            above: Double,
            meshes: Sequence<BayMesh>,
        ) = Triangles(
            meshes.flatMapTo(mutableListOf()) { mesh ->
                fun corner(i: Int): BayPoint {
                    val at = mesh.indices[i] * BayMesh.FLOATS_PER_VERTEX
                    return BayPoint(mesh.vertices[at].toDouble(), mesh.vertices[at + 1].toDouble(), mesh.vertices[at + 2].toDouble())
                }
                (0 until mesh.indices.size step 3).mapNotNull { i ->
                    Triangle(corner(i), corner(i + 1), corner(i + 2)).takeIf { it.height >= above && it.near(spot, reach) }
                }
            },
        )
    }
}

private operator fun BayPoint.plus(o: BayPoint) = BayPoint(x + o.x, y + o.y, z + o.z)

private operator fun BayPoint.minus(o: BayPoint) = BayPoint(x - o.x, y - o.y, z - o.z)

private operator fun BayPoint.times(by: Double) = BayPoint(x * by, y * by, z * by)

private fun BayPoint.cross(o: BayPoint) = BayPoint(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
