@file:Suppress("MagicNumber") // The ground's squares, shared with BayGround.swift.

package dev.whenboat.app.ui.bay

import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/**
 * The height of the 3D Bay's ground, under what is built on it: the rules of
 * web/src/lib/client/bay-shade.ts, which `BayGround` on Apple also has. The
 * lowest vertex in each square of the [land] stands for its ground.
 *
 * Rules: docs/design/studies/bay/README.md.
 */
internal class BayGround(
    land: List<BayMesh>,
) {
    private val low = HashMap<Long, Double>()

    init {
        for (v in land.map { it.vertices }) {
            for (i in v.indices step BayMesh.FLOATS_PER_VERTEX) {
                val y = v[i + 1].toDouble()
                // The table's sides go down below the water.
                if (y < 0) continue
                val at = key(floor(v[i] / SQUARE).toInt(), floor(v[i + 2] / SQUARE).toInt())
                low[at] = min(y, low[at] ?: y)
            }
        }
    }

    fun height(
        x: Double,
        z: Double,
    ): Double {
        val (u, v) = x / SQUARE - 0.5 to z / SQUARE - 0.5
        val (i, j) = floor(u).toInt() to floor(v).toInt()

        fun row(b: Int): Double {
            val west = low[key(i, b)] ?: 0.0
            return west + ((low[key(i + 1, b)] ?: 0.0) - west) * (u - i)
        }
        return row(j) + (row(j + 1) - row(j)) * (v - j)
    }

    /** How far along a ray meets the ground, or null for one that doesn't go down. */
    fun hit(
        from: BayPoint,
        way: BayPoint,
    ): Double? {
        if (way.y >= -1e-6 || from.y <= 0) return null

        fun above(t: Double) = from.y + way.y * t > height(from.x + way.x * t, from.z + way.z * t)
        val first = max(0.0, (HIGHEST - from.y) / way.y)
        val last = -from.y / way.y
        // A ray that hardly goes down could step over a hill.
        val step = min((last - first) / STEPS, SQUARE / 2 / hypot(way.x, way.z))
        var start = first
        var end = first
        var steps = 0
        while (end < last && above(end)) {
            start = end
            end = if (++steps < MOST) min(end + step, last) else last
        }
        repeat(24) {
            val middle = (start + end) / 2
            if (above(middle)) start = middle else end = middle
        }
        return end
    }

    private companion object {
        /** The highest ground, and the size of the squares its height is kept in. */
        const val HIGHEST = 0.04
        const val SQUARE = 0.01
        const val STEPS = 64

        /** As far as this many short steps go, there is no more land. */
        const val MOST = 800

        fun key(
            i: Int,
            j: Int,
        ) = i.toLong() shl 32 or (j.toLong() and 0xffffffffL)
    }
}
