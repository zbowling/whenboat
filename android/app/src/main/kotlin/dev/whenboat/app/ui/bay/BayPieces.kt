@file:Suppress("MagicNumber") // The packed files' sizes in bytes and bits, shared with BayPiece.swift.

package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.inflate
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * A file of packed meshes (web/brand/bay/city.mjs): how many, where each starts and where the last
 * ends, then each mesh deflated. `BayPieces` on Apple reads the same.
 *
 * Rules: docs/api-downloads.md, "Packed meshes".
 */
internal class BayPieces private constructor(
    private val file: ByteArray,
    private val starts: IntArray,
) {
    val count get() = starts.size - 1

    /** One of its meshes, or null when it is damaged. */
    fun mesh(
        n: Int,
        name: String,
    ): BayMesh? = part(n)?.let { unpack(it, name) }

    /** One of its parts, inflated. */
    fun part(n: Int): ByteArray? = if (n in 0 until count) inflate(file.copyOfRange(starts[n], starts[n + 1])) else null

    companion object {
        private const val HEAD = 28

        /** Null when it isn't one. */
        fun read(file: ByteArray): BayPieces? =
            runCatching {
                val words = ByteBuffer.wrap(file).order(ByteOrder.LITTLE_ENDIAN)
                val count = words.getInt(0)
                require(count > 0 && count <= (file.size - 8) / 4)
                val starts = IntArray(count + 1) { words.getInt(4 + it * 4) }
                require(starts[0] == 8 + count * 4 && starts[count] == file.size)
                require((0 until count).all { starts[it] <= starts[it + 1] })
                BayPieces(file, starts)
            }.getOrNull()

        /**
         * A packed mesh, once inflated: how many corners, indices and colors, the step places are rounded to and the
         * lowest place in steps, then the colors, and for every corner its place, normal and color, each number's
         * lowest bytes first. The triangles count back from the first corner not used yet.
         */
        fun unpack(
            b: ByteArray,
            name: String,
        ): BayMesh? = runCatching { parse(b, name) }.getOrNull()

        @Suppress("CyclomaticComplexMethod") // The parts of the format, in its order.
        private fun parse(
            b: ByteArray,
            name: String,
        ): BayMesh {
            val words = ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN)
            val (corners, count, colors) = List(3) { words.getInt(it * 4) }
            val step = words.getFloat(12)
            require(corners >= 0 && count >= 0 && colors >= 0 && step > 0 && step < 1 && count % 3 == 0)
            require(HEAD + colors * 6L + corners * 14L + count * 3L == b.size.toLong())

            // A number whose bytes lie apart, the lowest first.
            fun at(
                from: Int,
                i: Int,
                of: Int,
                bytes: Int,
            ): Int {
                var sum = 0
                for (k in 0 until bytes) sum = sum or (b[from + k * of + i].toInt() and 0xff shl 8 * k)
                return sum
            }

            // Each is its difference from the last corner's, with the sign in the lowest bit.
            fun signed(v: Int) = v ushr 1 xor -(v and 1)
            val vertices = FloatArray(corners * BayMesh.FLOATS_PER_VERTEX)
            var from = HEAD + colors * 6
            for (k in 0..2) {
                var value = words.getInt(16 + k * 4)
                for (i in 0 until corners) {
                    value += signed(at(from, i, corners, 3))
                    vertices[i * BayMesh.FLOATS_PER_VERTEX + k] = value * step
                }
                from += 3 * corners
            }
            for (k in 3..5) {
                var value = 0
                for (i in 0 until corners) {
                    value = (value + signed(at(from, i, corners, 1))).toByte().toInt()
                    vertices[i * BayMesh.FLOATS_PER_VERTEX + k] = maxOf(value / 127f, -1f)
                }
                from += corners
            }
            for (i in 0 until corners) {
                val color = at(from, i, corners, 2)
                require(color < colors)
                for (k in 0..2) {
                    vertices[i * BayMesh.FLOATS_PER_VERTEX + 6 + k] = words.getShort(HEAD + color * 6 + k * 2).toUShort().toInt() / 65535f
                }
            }
            from += 2 * corners
            var next = 0
            val indices =
                IntArray(count) {
                    val back = at(from, it, count, 3)
                    val corner = next - back
                    require(corner in 0 until corners)
                    if (back == 0) next++
                    corner
                }
            return BayMesh(name, vertices, indices)
        }
    }
}
