@file:Suppress("MagicNumber") // The shape of the waves.

package dev.whenboat.app.ui.bay

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * The water's ripples: a small tile of waves that repeats without a seam, the
 * same as the web board's (web/src/lib/client/bay-waves.ts) and `BayWaves` on
 * Apple. Each texel holds the slope of the surface east and south, and the
 * square of its steepness, from 0 to 1. The square averages into the smaller
 * mips, so ripples too small to see still spread the sun's glint.
 */
internal object BayWaves {
    /** Texels along a side. */
    const val SIZE = 256

    /** The steepest slope the tile can hold. */
    private const val STEEPEST = 0.6

    /** A train of waves: whole cycles across the tile east and south, and its slope at each of its phases. */
    private class Train(
        val x: Int,
        val z: Int,
        val slopes: DoubleArray,
    ) {
        val long = max(1.0, hypot(x.toDouble(), z.toDouble()))
    }

    /** They spread around the wind, longer waves first. The golden angle keeps any two from lining up. */
    private fun train(i: Int): Train {
        val way = 0.5 + 1.25 * sin(i * 2.39996)
        val cycles = 2 + i * 0.85
        val steep = 0.075 / (1 + i * 0.045)
        val start = i * 2.39996 * 7 % (2 * PI)
        // A train only ever has SIZE different phases.
        val slopes = DoubleArray(SIZE) { steep * cos(2 * PI * it / SIZE + start) }
        return Train((cycles * cos(way)).roundToInt(), (cycles * sin(way)).roundToInt(), slopes)
    }

    /** Four bytes a texel. */
    fun tile(): ByteArray {
        val trains = List(28, ::train)
        val out = ByteArray(SIZE * SIZE * 4) { -1 }
        for (j in 0 until SIZE) {
            for (i in 0 until SIZE) {
                var east = 0.0
                var south = 0.0
                for (t in trains) {
                    val slope = t.slopes[t.x * i + t.z * j and SIZE - 1]
                    east += slope * t.x / t.long
                    south += slope * t.z / t.long
                }
                val at = (j * SIZE + i) * 4
                out[at] = byte(east / STEEPEST / 2 + 0.5)
                out[at + 1] = byte(south / STEEPEST / 2 + 0.5)
                out[at + 2] = byte((east * east + south * south) / (STEEPEST * STEEPEST))
            }
        }
        return out
    }

    private fun byte(v: Double) = (255 * v.coerceIn(0.0, 1.0)).roundToInt().toByte()
}
