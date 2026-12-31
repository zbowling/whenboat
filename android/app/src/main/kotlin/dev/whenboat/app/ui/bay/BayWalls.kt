@file:Suppress("MagicNumber") // The file's sizes in bytes and bits, shared with BayWalls.swift.

package dev.whenboat.app.ui.bay

import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * What the walls and roofs of a model are, for the shader that draws the buildings' fronts
 * (web/brand/bay/materials/front.glsl): four numbers a vertex in each list. `BayWalls` on Apple is the same.
 *
 * Rules: docs/domain/content-packs.md.
 */
internal class BayWalls(
    /**
     * Along the wall, up from the ground, the wall's width and its eaves, in steps of 0.02 real metres; on a
     * roof, a place on the map.
     */
    val spots: ShortArray,
    /** The style, the floors, the side and a number of the building's own. */
    val facts: ByteArray,
) {
    /** An inflated file of docs/design/studies/bay/tiles/facades.py. */
    private class Read(
        private val b: ByteArray,
    ) {
        private val triangles = word(0)
        val count = word(4)
        private val facts = 12 + triangles * 2
        private val feet: DoubleArray

        init {
            require(triangles >= 0 && count in 0..65535 && b.size.toLong() == 12 + triangles * 2L + count * 8L)
            var ground = 0
            feet =
                DoubleArray(count) {
                    ground += signed(two(facts, count, it))
                    ground * HEIGHT
                }
        }

        /** Each triangle's wall, counted from 1; 0 for none. */
        fun owners(indices: Int): IntArray {
            require(triangles * 3 == indices)
            var wall = 0
            return IntArray(triangles) {
                wall += signed(two(12, triangles, it))
                wall.also { w -> require(w in 0..count) }
            }
        }

        fun foot(wall: Int) = feet[wall]

        fun eaves(wall: Int) = two(facts + count * 2, count, wall) * HEIGHT

        fun fact(
            wall: Int,
            k: Int,
        ) = b[facts + count * (4 + k) + wall]

        private fun byte(i: Int) = b[i].toInt() and 0xff

        private fun word(i: Int) = byte(i) or (byte(i + 1) shl 8) or (byte(i + 2) shl 16) or (byte(i + 3) shl 24)

        private fun two(
            from: Int,
            n: Int,
            i: Int,
        ) = byte(from + i) or (byte(from + n + i) shl 8)

        private fun signed(v: Int) = v ushr 1 xor -(v and 1)
    }

    companion object {
        private const val STEP = 0.02

        /** The real metres in one of the table's, across it and up it, where heights are drawn a quarter taller. */
        private const val ACROSS = 36_000.0
        private const val UP = 28_800.0

        /** What a file's heights are in, in real metres. */
        private const val HEIGHT = 0.05

        /** Sides from this one on are roofs. */
        private const val ROOF = 8

        /** Half a tile in real metres: a place on a roof is from about the middle of its tile. */
        private const val HALF = 360.0
        private const val FLOATS = BayMesh.FLOATS_PER_VERTEX

        /**
         * The [mesh] with what its walls are, from an inflated file. A vertex that two walls share becomes two.
         * Null when the file isn't this model's.
         */
        fun on(
            mesh: BayMesh,
            file: ByteArray,
        ): BayMesh? = runCatching { join(mesh, Read(file)) }.getOrNull()

        private fun join(
            mesh: BayMesh,
            file: Read,
        ): BayMesh {
            val owners = file.owners(mesh.indices.size)
            // Each new vertex: the one it was, and its wall.
            val sources = IntArray(mesh.indices.size)
            val walls = IntArray(mesh.indices.size)
            val known = HashMap<Long, Int>(mesh.vertices.size / FLOATS * 2)
            val indices =
                IntArray(mesh.indices.size) { i ->
                    val source = mesh.indices[i]
                    val wall = owners[i / 3]
                    known.getOrPut(source.toLong() * (file.count + 1) + wall) {
                        val n = known.size
                        sources[n] = source
                        walls[n] = wall
                        n
                    }
                }
            val count = known.size
            val v = mesh.vertices
            val vertices = FloatArray(count * FLOATS)
            for (i in 0 until count) v.copyInto(vertices, i * FLOATS, sources[i] * FLOATS, (sources[i] + 1) * FLOATS)
            return BayMesh(mesh.name, vertices, indices, places(vertices, walls, count, file))
        }

        private fun places(
            v: FloatArray,
            walls: IntArray,
            count: Int,
            file: Read,
        ): BayWalls {
            // Which way each wall runs, x and z, and where it starts and ends.
            val ways = arrayOfNulls<DoubleArray>(file.count)

            fun along(
                i: Int,
                way: DoubleArray,
            ) = (v[i * FLOATS] * way[0] + v[i * FLOATS + 2] * way[1]) * ACROSS
            var (west, north) = Double.MAX_VALUE to Double.MAX_VALUE
            for (i in 0 until count) {
                west = min(west, v[i * FLOATS].toDouble())
                north = min(north, v[i * FLOATS + 2].toDouble())
                if (walls[i] == 0) continue
                val x = v[i * FLOATS + 3].toDouble()
                val z = v[i * FLOATS + 5].toDouble()
                val long = max(hypot(x, z), 1e-9)
                val way =
                    ways[walls[i] - 1]
                        ?: doubleArrayOf(-z / long, x / long, Double.MAX_VALUE, -Double.MAX_VALUE).also { ways[walls[i] - 1] = it }
                val u = along(i, way)
                way[2] = min(way[2], u)
                way[3] = max(way[3], u)
            }
            val spots = ShortArray(count * 4)
            val facts = ByteArray(count * 4)
            for (i in 0 until count) {
                val wall = walls[i] - 1
                val way = ways.getOrNull(wall) ?: continue
                for (k in 0..3) facts[i * 4 + k] = file.fact(wall, k)

                fun put(
                    k: Int,
                    real: Double,
                ) {
                    spots[i * 4 + k] = (real / STEP).roundToInt().coerceIn(-32_768, 32_767).toShort()
                }
                if (file.fact(wall, 2) >= ROOF) {
                    put(0, (v[i * FLOATS] - west) * ACROSS - HALF)
                    put(1, (v[i * FLOATS + 2] - north) * ACROSS - HALF)
                } else {
                    put(0, along(i, way) - way[2])
                    put(1, v[i * FLOATS + 1] * UP - file.foot(wall))
                    put(2, way[3] - way[2])
                    put(3, file.eaves(wall))
                }
            }
            return BayWalls(spots, facts)
        }
    }
}
