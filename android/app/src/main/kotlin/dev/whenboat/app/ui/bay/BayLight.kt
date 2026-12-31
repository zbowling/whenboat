// The sun, sky, mist and lamps of the 3D map, for the hour or for the light the rider picked.
// Rules: docs/flows/live-boats.md.

@file:Suppress("MagicNumber") // Astronomy, colors and vector components.

package dev.whenboat.app.ui.bay

import kotlinx.serialization.Serializable
import java.time.Instant
import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

private const val RAD = PI / 180

/**
 * `Light on the 3D map` (Settings → Display): the light of the hour, or one that stays, with where it has the sun.
 * Builds before 1.4 stored `auto` for a rider who never chose, so it isn't an id here: it reads as the default.
 */
enum class MapLight(
    val id: String,
    private val picked: Pair<Double, Double>? = null,
) {
    Hour("hour"),
    Dawn("dawn", 3.0 to 95.0),
    Day("day", 40.0 to 160.0),
    Dusk("dusk", -4.0 to 265.0),
    Night("night", -14.0 to 0.0),
    ;

    /** The engine string that names it. */
    val label get() = if (this == Hour) "mapLight.auto" else "mapLight.$id"

    // Flow: docs/flows/live-boats.md#light-the-map

    /** The sun's height and direction that light the map, in degrees. */
    internal fun sun(at: Instant) = picked ?: BayLight.sun(at)

    companion object {
        /** A light this build doesn't know reads as daylight. */
        fun of(id: String) = entries.firstOrNull { it.id == id } ?: Day
    }
}

/**
 * What lights the 3D Bay at an instant: the sun over the Bay, never the device's
 * own time zone, and the colors between the pack's steps. The same as the web
 * board's (web/src/lib/client/bay-light.ts) and `BayLight` on Apple. Colors are linear.
 */
internal class BayLight(
    at: Instant,
    steps: List<Step>,
    picked: MapLight = MapLight.Hour,
) {
    /** The light with the sun [sun] degrees up. Colors are such as `ffcc42`. */
    @Serializable
    data class Step(
        val sun: Double,
        val key: String,
        val keyPower: Double,
        val sky: String,
        val skyPower: Double,
        val ground: String,
        val groundPower: Double,
        val mist: String,
        val thin: String,
        val high: String,
        val lamps: Double,
    ) {
        val valid get() = listOf(key, sky, ground, mist, thin, high).all { color(it) != null }
    }

    /** Toward the light: x east, y up, z south. */
    val toward: BayPoint
    val key: BayPoint
    val sky: BayPoint
    val ground: BayPoint

    /** The two shades of the mist around the map. */
    val mist: BayPoint
    val thin: BayPoint

    /** The sky well above the horizon. */
    val high: BayPoint

    /** From 0 by day to 1 after dark. */
    val lamps: Double

    init {
        val (height, way) = picked.sun(at)
        val lower = steps.takeWhile { it.sun <= height }
        val a = lower.lastOrNull() ?: steps.firstOrNull() ?: DAY
        val b = steps.getOrNull(lower.size) ?: a
        val t = if (b.sun > a.sun) (height - a.sun) / (b.sun - a.sun) else 0.0

        fun mix(
            color: (Step) -> String,
            power: (Step) -> Double = { 1.0 },
        ): BayPoint {
            val x = (color(color(a)) ?: NONE) * power(a)
            return x + ((color(color(b)) ?: NONE) * power(b) - x) * t
        }
        key = mix({ it.key }, { it.keyPower })
        sky = mix({ it.sky }, { it.skyPower })
        ground = mix({ it.ground }, { it.groundPower })
        mist = mix({ it.mist })
        thin = mix({ it.thin })
        high = mix({ it.high })
        lamps = a.lamps + (b.lamps - a.lamps) * t
        // The drawn sun stays higher than the real one, so low sun still reaches the ground.
        val drawn = min(60.0, 24 + max(0.0, height) * 0.7) * RAD
        val sun = BayPoint(sin(way * RAD) * cos(drawn), sin(drawn), -cos(way * RAD) * cos(drawn))
        val mixed = sun + (MOON - sun) * (-height / 8).coerceIn(0.0, 1.0)
        toward = mixed * (1 / sqrt(mixed.x * mixed.x + mixed.y * mixed.y + mixed.z * mixed.z))
    }

    companion object {
        /** The middle of the table. */
        private const val LAT = 37.85
        private const val LON = -122.35
        private val NONE = BayPoint(0.0, 0.0, 0.0)

        /** After sunset the light comes over the viewer's left shoulder. */
        private val MOON = BayPoint(-0.408, 0.816, 0.408)

        /** Broad daylight, for a pack with no steps. */
        private val DAY =
            Step(20.0, "fff8e2", 2.5, "f1faff", 1.85, "bbd4f4", 1.85, mist = "a3c8dc", thin = "e3eff5", high = "7ab4ea", lamps = 0.0)

        /** The sun's height and its direction from north, in degrees. Good to about a tenth of a degree. */
        fun sun(at: Instant): Pair<Double, Double> {
            val days = at.toEpochMilli() / 86_400_000.0 - 10_957.5
            val mean = (357.529 + 0.98560028 * days) * RAD
            val along = (280.459 + 0.98564736 * days + 1.915 * sin(mean) + 0.02 * sin(2 * mean)) * RAD
            val tilt = 23.439 * RAD
            val right = atan2(cos(tilt) * sin(along), cos(along))
            val north = asin(sin(tilt) * sin(along))
            val hour = (280.46062 + 360.98564737 * days + LON) * RAD - right
            val lat = LAT * RAD
            val up = sin(lat) * sin(north) + cos(lat) * cos(north) * cos(hour)
            val way = atan2(-sin(hour), tan(north) * cos(lat) - sin(lat) * cos(hour))
            return asin(up) / RAD to (way / RAD + 360) % 360
        }

        private val HEX = Regex("[0-9a-f]{6}")

        /** A color such as `ffcc42` as it is shown, from 0 to 1, or null when it isn't one. */
        fun shown(hex: String): BayPoint? =
            hex.takeIf(HEX::matches)?.toInt(16)?.let { BayPoint((it shr 16) / 255.0, (it shr 8 and 255) / 255.0, (it and 255) / 255.0) }

        /** The same, linear. */
        fun color(hex: String): BayPoint? = shown(hex)?.let { BayPoint(linear(it.x), linear(it.y), linear(it.z)) }

        private fun linear(c: Double) = if (c <= 0.04045) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
    }
}
