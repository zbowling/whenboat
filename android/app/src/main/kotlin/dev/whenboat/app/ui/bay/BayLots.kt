// The cars parked at the ferry terminals on the 3D Bay (docs/flows/parked-cars.md): scenery that fills
// through the morning and empties as the evening's boats land. It is never a count of cars or of free spaces.
// The same as web/src/lib/client/bay-lots.ts and `BayLots` on Apple.

@file:Suppress("MagicNumber") // Vector components and the lots' own numbers.

package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.StoreJson
import dev.whenboat.core.engine.LotRule
import dev.whenboat.core.engine.lotShare
import dev.whenboat.core.engine.places
import dev.whenboat.core.model.BusyDoc
import kotlinx.serialization.Serializable
import java.time.Instant
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/** The lots and the cars in them: web/brand/bay/lots.json and cars.json. */
internal class BayLots(
    val lots: List<Lot>,
    private val cars: Cars,
) {
    /** Where the ground slopes: centimetres over the lot's lowest spot on a grid, row by row from the north-west. */
    @Serializable
    class Rise(
        val box: List<Double>,
        val wide: Int,
        val deep: Int,
        val cm: List<Int>,
    )

    @Serializable
    @Suppress("LongParameterList") // The fields of the file.
    class Lot(
        override val at: String,
        override val away: List<String>,
        override val back: Int,
        /** The most of its spaces that are ever taken. */
        val most: Double,
        /** Metres over the water, of all of it or of its lowest spot. */
        val up: Double,
        val rise: Rise? = null,
        val gate: List<Double>,
        val edge: List<List<Double>>,
        val walks: List<List<Double>>,
        /** Lines of spaces: from, to, how many and on which side. */
        val rows: List<List<Double>>,
    ) : LotRule {
        val spaces get() = rows.sumOf { it[4].toInt() }

        /** Its middle, on the ground. */
        val middle: BayPoint by lazy {
            val x = edge.map { BayPoint.at(it[1], it[0]).x }.average()
            val z = edge.map { BayPoint.at(it[1], it[0]).z }.average()
            BayPoint(x, height(x, z) * METRE, z)
        }

        /** How high it is at a place on the table, in metres. */
        fun height(
            x: Double,
            z: Double,
        ): Double {
            val r = rise ?: return up
            val from = BayPoint.at(r.box[3], r.box[0])
            val to = BayPoint.at(r.box[1], r.box[2])
            val u = ((x - from.x) / (to.x - from.x) * (r.wide - 1)).coerceIn(0.0, r.wide - 1.001)
            val v = ((z - from.z) / (to.z - from.z) * (r.deep - 1)).coerceIn(0.0, r.deep - 1.001)
            val (i, j) = u.toInt() to v.toInt()

            fun on(row: Int): Double {
                val a = r.cm[row * r.wide + i]
                return a + (r.cm[row * r.wide + i + 1] - a) * (u - i)
            }
            return up + (on(j) + (on(j + 1) - on(j)) * (v - j)) / 100
        }

        internal val valid
            get() =
                edge.size >= 3 &&
                    (edge + listOf(gate)).all { it.size == 2 } &&
                    walks.all { it.size == 5 } &&
                    rows.all { it.size == 6 && it[4] >= 1 } &&
                    rise?.let { it.box.size == 4 && it.wide > 1 && it.deep > 1 && it.cm.size == it.wide * it.deep } != false
    }

    @Serializable
    class Coat(
        val paint: String,
        val share: Double,
    )

    /** Points in centimetres, and faces of four corners and a paint. */
    @Serializable
    class Car(
        val share: Double,
        val points: List<Int>,
        val faces: List<Int>,
    )

    @Serializable
    class Cars(
        /** The first is each car's own. */
        val paints: List<String>,
        val coats: List<Coat>,
        val cars: List<Car>,
    )

    @Serializable
    private class File(
        val lots: List<Lot>,
    )

    /** Where a car stands, and the way out. */
    class Space(
        val x: Double,
        val z: Double,
        val way: Double,
    )

    private val paints = cars.paints.map { BayLight.color(it) }

    /** Whether a lot's cars are long enough on the screen to be worth drawing. */
    fun near(
        lot: Lot,
        camera: BayCamera,
    ) = camera.scaleAt(lot.middle) * CAR * METRE > LONG

    /** How many cars a lot has, from past counts of its riders where there are any. */
    fun taken(
        lot: Lot,
        doc: BusyDoc?,
        at: Instant,
    ) = places(lot.spaces, lot.most, lotShare(lot, doc, ZONE, at))

    /** A lot with its first [taken] cars on [day], in the land's own metres. */
    fun mesh(
        lot: Lot,
        taken: Int,
        day: Int,
    ): BayMesh {
        val into = Sheet()
        ground(lot, into)
        spacesOf(lot).take(taken).forEachIndexed { i, space -> park(lot, space, day * 7919 + i * 4, into) }
        return BayMesh("$NAME ${lot.at}", into.vertices(), into.indices())
    }

    private fun park(
        lot: Lot,
        space: Space,
        seed: Int,
        into: Sheet,
    ) {
        val kind = pick(cars.cars, { it.share }, chance(seed))
        val own = BayLight.color(pick(cars.coats, { it.share }, chance(seed + 1)).paint)
        // People back in now and then, and nobody stops quite in the middle.
        val turn = space.way + (if (chance(seed + 2) < 0.82) PI else 0.0) + (chance(seed + 3) - 0.5) * 0.05
        val slip = (chance(seed + 5) - 0.5) * 0.5
        val (c, s) = cos(turn) to sin(turn)
        // It stands on all four wheels: how much the ground climbs for each metre forward and to its side.
        val flat = lot.height(space.x, space.z)

        fun climb(
            dx: Double,
            dz: Double,
        ) = (lot.height(space.x + dx * METRE, space.z + dz * METRE) - lot.height(space.x - dx * METRE, space.z - dz * METRE)) / 2
        val ahead = climb(c, -s)
        val aside = climb(s, c)
        for (f in kind.faces.indices step 5) {
            val corners =
                List(4) { k ->
                    val i = kind.faces[f + k] * 3
                    val forward = kind.points[i] / 100.0 + slip
                    val side = kind.points[i + 2] / 100.0
                    BayPoint(
                        space.x + (forward * c + side * s) * METRE,
                        (flat + kind.points[i + 1] / 100.0 + forward * ahead + side * aside) * METRE,
                        space.z + (side * c - forward * s) * METRE,
                    )
                }
            into.face(corners, paints[kind.faces[f + 4]] ?: own ?: continue)
        }
    }

    companion object {
        const val NAME = "lot"
        private const val ZONE = "America/Los_Angeles"
        private const val METRE = 1 / 36000.0

        /** Cars this long on the screen, in dp, are worth drawing. */
        private const val LONG = 3
        private const val CAR = 4.6

        /** A space is this deep, in metres. */
        private const val DEEP = 5.2

        /** The longest side of a piece of asphalt on a slope, in metres. */
        private const val PATCH = 8

        /** How wide a painted line is, and how high paint lies over the asphalt, in metres. */
        private const val LINE = 0.12
        private const val OVER = 0.08
        private val ASPHALT = BayLight.color("87929a")!!
        private val WHITE = BayLight.color("f1f0e6")!!

        /** The lots and their cars, or null when either file isn't one of ours. */
        fun read(
            lots: String,
            cars: String,
        ): BayLots? =
            runCatching {
                BayLots(StoreJson.decodeFromString(File.serializer(), lots).lots, StoreJson.decodeFromString(Cars.serializer(), cars))
            }.getOrNull()?.takeIf { it.lots.all(Lot::valid) }

        /** The day whose cars are parked: a new one starts before dawn. */
        fun day(at: Instant) = Math.floorDiv(at.epochSecond - 11 * 3600, 86_400L).toInt()

        /** The same number from 0 to 1 for the same seed, every time and on every platform. */
        fun chance(seed: Int): Double {
            var n = (seed xor -0x61c88647) * -0x7a143595
            n = (n xor (n ushr 13)) * -0x3d4d51cb
            return (n xor (n ushr 16)).toUInt().toDouble() / 4_294_967_296.0
        }

        /** One of the things in a list, by how many of all of them it is. */
        private fun <T> pick(
            from: List<T>,
            share: (T) -> Double,
            at: Double,
        ): T {
            var left = at * from.sumOf(share)
            return from.firstOrNull {
                left -= share(it)
                left < 0
            } ?: from.first()
        }

        /** Every space of a lot, the ones people take first in front: close to the boat, with some who like the shade. */
        fun spacesOf(lot: Lot): List<Space> {
            val gate = BayPoint.at(lot.gate[1], lot.gate[0])
            return lot.rows
                .flatMap { r ->
                    val row = Row(r)
                    List(row.count) { i ->
                        val x = row.from.x + row.x * (i + 0.5) + row.outX * DEEP / 2
                        val z = row.from.z + row.z * (i + 0.5) + row.outZ * DEEP / 2
                        Space(x, z, atan2(-row.outZ, row.outX)) to hypot(x - gate.x, z - gate.z) / METRE
                    }
                }.mapIndexed { i, (space, far) ->
                    space to far + 90 * chance(i + 7).pow(2) + if (chance(i + 991) < 0.05) -400 else 0
                }.sortedBy { it.second }
                .map { it.first }
        }

        /** Flat paint on the ground: the asphalt, the lines between spaces and the crosswalks. */
        private fun ground(
            lot: Lot,
            into: Sheet,
        ) {
            val paint = Paint(lot, into)
            val edge = lot.edge.map { BayPoint.at(it[1], it[0]) }
            for ((a, b, c) in triangles(edge)) paint.asphalt(edge[a], edge[b], edge[c])
            for (r in lot.rows) {
                val row = Row(r)

                fun head(i: Int) = BayPoint(row.from.x + row.x * i, 0.0, row.from.z + row.z * i)
                for (i in 0..row.count) {
                    val p = head(i)
                    paint.strip(OVER, p, p + BayPoint(row.outX * DEEP, 0.0, row.outZ * DEEP), LINE)
                    if (i > 0) paint.strip(OVER, head(i - 1), p, LINE)
                }
            }
            for (walk in lot.walks) for ((from, to) in bars(walk)) paint.strip(OVER * 1.5, from, to, 0.6)
        }

        /** The bars of a crosswalk, each from one side of it to the other. */
        private fun bars(walk: List<Double>): List<Pair<BayPoint, BayPoint>> {
            val from = BayPoint.at(walk[1], walk[0])
            val along = BayPoint.at(walk[3], walk[2]) - from
            val long = hypot(along.x, along.z)
            val count = Math.round(long / METRE / 1.2).toInt()
            val across = BayPoint(-along.z, 0.0, along.x) * (walk[4] / 2 * METRE / long)
            return List(count) { i ->
                val p = from + along * ((i + 0.5) / count)
                p - across to p + across
            }
        }

        /** A simple outline as triangles, each cut off as an ear. */
        fun triangles(edge: List<BayPoint>): List<Triple<Int, Int, Int>> {
            fun turn(
                a: Int,
                b: Int,
                c: Int,
            ) = (edge[b].x - edge[a].x) * (edge[c].z - edge[a].z) - (edge[b].z - edge[a].z) * (edge[c].x - edge[a].x)
            val left = edge.indices.toMutableList()
            val way = edge.indices.sumOf { turn(0, it, (it + 1) % edge.size) }
            val found = mutableListOf<Triple<Int, Int, Int>>()
            while (left.size > 2) {
                val ear =
                    left.indices.firstOrNull { i ->
                        val (a, b, c) = Triple(left[(i + left.size - 1) % left.size], left[i], left[(i + 1) % left.size])
                        turn(a, b, c) * way > 0 &&
                            left.none {
                                it != a && it != b && it != c &&
                                    min(turn(a, b, it) * way, min(turn(b, c, it) * way, turn(c, a, it) * way)) >= 0
                            }
                    } ?: 0
                found += Triple(left[(ear + left.size - 1) % left.size], left[ear], left[(ear + 1) % left.size])
                left.removeAt(ear)
            }
            return found
        }
    }

    /** Paints a lot's ground, up and down its slope. */
    private class Paint(
        private val lot: Lot,
        private val into: Sheet,
    ) {
        private fun tri(
            paint: BayPoint,
            up: Double,
            vararg corners: BayPoint,
        ) = into.flat(corners.map { BayPoint(it.x, (lot.height(it.x, it.z) + up) * METRE, it.z) }, paint)

        fun strip(
            up: Double,
            a: BayPoint,
            b: BayPoint,
            wide: Double,
        ) {
            val by = wide / 2 * METRE / hypot(b.x - a.x, b.z - a.z)
            val n = BayPoint((a.z - b.z) * by, 0.0, (b.x - a.x) * by)
            tri(WHITE, up, a + n, b + n, b - n)
            tri(WHITE, up, a + n, b - n, a - n)
        }

        // Small enough to follow the slope, and cut at the same spots on both sides of an edge, so that no gaps open.
        fun asphalt(
            a: BayPoint,
            b: BayPoint,
            c: BayPoint,
        ) {
            fun apart(
                p: BayPoint,
                q: BayPoint,
            ) = hypot(p.x - q.x, p.z - q.z)
            val (ab, bc, ca) = Triple(apart(a, b), apart(b, c), apart(c, a))
            val long = max(ab, max(bc, ca))
            if (lot.rise == null || long < PATCH * METRE) return tri(ASPHALT, 0.0, a, b, c)
            val (p, q, r) =
                when (long) {
                    ab -> Triple(a, b, c)
                    bc -> Triple(b, c, a)
                    else -> Triple(c, a, b)
                }
            val half = (p + q) * 0.5
            asphalt(p, half, r)
            asphalt(half, q, r)
        }
    }

    /** A line of spaces: a step along it for each, and the way out of them, a metre long. */
    private class Row(
        r: List<Double>,
    ) {
        val from = BayPoint.at(r[1], r[0])
        val count = r[4].toInt()
        private val to = BayPoint.at(r[3], r[2])
        val x = (to.x - from.x) / count
        val z = (to.z - from.z) / count
        private val by = r[5] * METRE / hypot(x, z)
        val outX = -z * by
        val outZ = x * by
    }

    /** Vertices of nine numbers, as [BayMesh] has them. */
    private class Sheet {
        private var numbers = FloatArray(1 shl 16)
        private var size = 0
        private val order = mutableListOf<Int>()

        fun vertices() = numbers.copyOf(size)

        fun indices() = order.toIntArray()

        /** A flat face of four corners, or of three with the last one twice. */
        fun face(
            corners: List<BayPoint>,
            paint: BayPoint,
        ) {
            // Across both diagonals, which holds for a face of three corners too.
            val a = corners[2] - corners[0]
            val b = corners[3] - corners[1]
            val n = BayPoint(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
            val long = sqrt(n.dot(n))
            if (long > 0) add(corners, n * (1 / long), paint, FACE)
        }

        /** Paint that faces up, whichever way round its corners are. */
        fun flat(
            corners: List<BayPoint>,
            paint: BayPoint,
        ) {
            val (a, b, c) = corners
            val up = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z) > 0
            add(corners, UP, paint, if (up) FACE.copyOf(3) else intArrayOf(0, 2, 1))
        }

        private fun add(
            corners: List<BayPoint>,
            normal: BayPoint,
            paint: BayPoint,
            triangles: IntArray,
        ) {
            val first = size / BayMesh.FLOATS_PER_VERTEX
            if (size + corners.size * BayMesh.FLOATS_PER_VERTEX > numbers.size) numbers = numbers.copyOf(numbers.size * 2)
            for (p in corners) {
                for (q in listOf(p, normal, paint)) {
                    numbers[size++] = q.x.toFloat()
                    numbers[size++] = q.y.toFloat()
                    numbers[size++] = q.z.toFloat()
                }
            }
            triangles.forEach { order += first + it }
        }

        private companion object {
            val FACE = intArrayOf(0, 1, 2, 0, 2, 3)
            val UP = BayPoint(0.0, 1.0, 0.0)
        }
    }
}
