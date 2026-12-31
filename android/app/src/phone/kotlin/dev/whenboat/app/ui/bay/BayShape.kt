// A model of the 3D Bay laid out for the GPU, with its lamps, and the land cut into tiles.
// Rules: docs/design/studies/bay/README.md.

@file:Suppress("MagicNumber") // Vector components and bytes a vertex.

package dev.whenboat.app.ui.bay

import com.google.android.filament.Box
import com.google.android.filament.MathUtils
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Filament's shadow bias and precision suit scenes metres wide, so the table is drawn a thousand times its size. */
internal const val SCALE = 1000f

/** A direct buffer in the device's byte order, filled and ready to read. */
internal fun direct(
    bytes: Int,
    fill: (ByteBuffer) -> Unit,
): ByteBuffer =
    ByteBuffer
        .allocateDirect(bytes)
        .order(ByteOrder.nativeOrder())
        .also(fill)
        .apply { flip() }

/** A model made ready for the GPU. Making one takes a while and can be done on any thread; `BayShape` on Apple is the same. */
internal class BayShape(
    mesh: BayMesh,
    glow: List<BayPack.Glow>,
    lamps: FloatArray,
    val land: Boolean,
) {
    /** Triangles drawn with one material, and the space they fill. */
    class Part(
        val offset: Int,
        val count: Int,
        val box: Box,
        val water: Boolean,
    )

    /** A square for each lamp: not every GPU has points with a size. */
    class Lamps(
        l: FloatArray,
    ) {
        private val squares = l.size / LAMP
        val vertices = squares * 4
        val count = squares * 6
        val at = corners(12) { b, i, _ -> for (k in 0..2) b.putFloat(l[i + k]) }
        val tint =
            corners(4) { b, i, _ ->
                for (k in 3..5) b.put((l[i + k] * 255).toInt().toByte())
                b.put(-1)
            }
        val corner = corners(8) { b, _, k -> b.putFloat((k and 1).toFloat()).putFloat((k shr 1).toFloat()) }
        val size = corners(8) { b, i, _ -> b.putFloat(l[i + 7]).putFloat(l[i + 6]) }
        val order = direct(count * 4) { b -> for (i in 0 until squares) for (k in SQUARE) b.putInt(i * 4 + k) }

        private fun corners(
            size: Int,
            put: (ByteBuffer, Int, Int) -> Unit,
        ) = direct(vertices * size) { b -> for (i in 0 until squares) for (k in 0..3) put(b, i * LAMP, k) }
    }

    val name = mesh.name
    val vertices = mesh.vertices.size / BayMesh.FLOATS_PER_VERTEX
    val count = mesh.indices.size
    private val v = mesh.vertices
    private val by = if (land) SCALE else 1f
    private val kinds = kinds(glow)

    val at = direct(vertices * 12) { b -> for (i in 0 until vertices) for (k in 0..2) b.putFloat(v[i * 9 + k] * by) }
    val turn = direct(vertices * 8, ::turns)
    val color =
        direct(vertices * 4) { b ->
            for (i in 0 until vertices) {
                // A square root keeps the dark paints' steps in eight bits.
                for (k in 6..8) b.put((sqrt(v[i * 9 + k]) * 255 + 0.5f).toInt().toByte())
                // The kind, then five bits that tell a building from the next by its shade, before the shade is rounded away.
                val house = v[i * 9 + 6] * 37.7f + v[i * 9 + 7] * 91.3f + v[i * 9 + 8] * 531f
                b.put((kinds[i] * 32 + ((house - floor(house)) * 32).toInt()).toByte())
            }
        }

    /** What each vertex's wall is, where that is known. */
    val spots = mesh.walls?.let { w -> direct(vertices * 8) { b -> w.spots.forEach(b::putShort) } }
    val facts = mesh.walls?.let { w -> direct(vertices * 4) { b -> b.put(w.facts) } }
    val parts = mutableListOf<Part>()
    val order = direct(count * 4) { cut(mesh.indices, it) }
    val lamps = if (lamps.isEmpty()) null else Lamps(lamps)

    /** What each vertex's paint does after dark, or that it is water. */
    private fun kinds(glow: List<BayPack.Glow>): IntArray {
        val paints =
            glow.mapNotNull { g ->
                BayLight.color(g.paint)?.let { floatArrayOf(it.x.toFloat(), it.y.toFloat(), it.z.toFloat(), g.kind.toFloat()) }
            }
        return IntArray(vertices) { i ->
            var kind = 0
            for (p in paints) {
                val r = p[0] - v[i * 9 + 6]
                val g = p[1] - v[i * 9 + 7]
                val b = p[2] - v[i * 9 + 8]
                if (r * r + g * g + b * b < 0.004f * 0.004f) kind = p[3].toInt()
            }
            kind
        }
    }

    private fun turns(b: ByteBuffer) {
        val q = FloatArray(4)
        for (i in 0 until vertices) {
            val s = 1 / sqrt(v[i * 9 + 3] * v[i * 9 + 3] + v[i * 9 + 4] * v[i * 9 + 4] + v[i * 9 + 5] * v[i * 9 + 5])
            val x = v[i * 9 + 3] * s
            val y = v[i * 9 + 4] * s
            val z = v[i * 9 + 5] * s
            val flat = 1 / max(1e-6f, sqrt(x * x + z * z))
            val up = abs(y) > 0.999f
            val tx = if (up) 1f else z * flat
            val tz = if (up) 0f else -x * flat
            // T, then N cross T, then N: for the water T is east and B is north.
            MathUtils.packTangentFrame(tx, 0f, tz, y * tz, z * tx - x * tz, -y * tx, x, y, z, q)
            for (f in q) b.putShort((f * 32767).toInt().toShort())
        }
    }

    /** Puts the land's triangles in order by tile, the ground and the water of each apart, so what is off screen isn't drawn. */
    private fun cut(
        indices: IntArray,
        into: ByteBuffer,
    ) {
        val triangles = indices.size / 3
        val keys = IntArray(triangles) { if (land) key(indices, it * 3) else 0 }
        val sizes = IntArray(2 * ACROSS * DOWN)
        for (k in keys) sizes[k]++
        val next = sizes.runningFold(0, Int::plus).toIntArray()
        val order = IntArray(triangles)
        for (t in 0 until triangles) order[next[keys[t]]++] = t
        var from = 0
        for ((key, size) in sizes.withIndex()) {
            if (size == 0) continue
            val low = FloatArray(3) { Float.MAX_VALUE }
            val high = FloatArray(3) { -Float.MAX_VALUE }
            for (n in from * 3 until (from + size) * 3) {
                val i = indices[order[n / 3] * 3 + n % 3]
                into.putInt(i)
                for (k in 0..2) {
                    low[k] = min(low[k], v[i * 9 + k] * by)
                    high[k] = max(high[k], v[i * 9 + k] * by)
                }
            }
            val box = Box(FloatArray(3) { (high[it] + low[it]) / 2 }, FloatArray(3) { (high[it] - low[it]) / 2 + 1e-6f })
            parts += Part(from * 3, size * 3, box, key and 1 == 1)
            from += size
        }
    }

    private fun key(
        indices: IntArray,
        t: Int,
    ): Int {
        fun middle(k: Int) = (v[indices[t] * 9 + k] + v[indices[t + 1] * 9 + k] + v[indices[t + 2] * 9 + k]) / 3
        val x = ((middle(0) - WEST) / WIDE * ACROSS).toInt().coerceIn(0, ACROSS - 1)
        val z = ((middle(2) - NORTH) / LONG * DOWN).toInt().coerceIn(0, DOWN - 1)
        return 2 * (z * ACROSS + x) + if (kinds[indices[t]] == WATER) 1 else 0
    }

    private companion object {
        /** The land's tiles: how many across and down, and the ground they cover. */
        const val ACROSS = 10
        const val DOWN = 16
        const val WEST = -0.56f
        const val WIDE = 1.12f
        const val NORTH = -0.8f
        const val LONG = 1.7f

        /** The kind of paint that is water. */
        const val WATER = 6

        /** Numbers a lamp. */
        const val LAMP = 8
        val SQUARE = intArrayOf(0, 1, 2, 2, 1, 3)
    }
}
