// The 3D Bay's camera, and how a pan, a pinch, a twist or a tilt moves it.
// Rules: docs/design/studies/bay/README.md.

@file:Suppress("MagicNumber") // The table's size, projection and limits, shared with BayCamera.swift.

package dev.whenboat.app.ui.bay

import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.atan
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/** A point on the tabletop Bay, in the models' metres: X east, Y up, Z south. */
internal data class BayPoint(
    val x: Double,
    val y: Double,
    val z: Double,
) {
    /** Whether a boat is within the live map. */
    val onTable get() = abs(x) <= HALF_WIDTH && abs(z) <= HALF_DEPTH

    fun dot(o: BayPoint) = x * o.x + y * o.y + z * o.z

    operator fun plus(o: BayPoint) = BayPoint(x + o.x, y + o.y, z + o.z)

    operator fun minus(o: BayPoint) = BayPoint(x - o.x, y - o.y, z - o.z)

    operator fun times(by: Double) = BayPoint(x * by, y * by, z * by)

    companion object {
        const val HALF_WIDTH = 0.56
        const val HALF_DEPTH = 0.8

        // The scenery continues south to SFO beyond the boat markers.
        const val SOUTH_EDGE = 0.895

        /** The projection the shoreline was drawn with (docs/design/studies/bay/coast.py). */
        fun at(
            lat: Double,
            lon: Double,
            height: Double = 0.0,
        ) = BayPoint((lon + 122.35) * 2.44, height, (37.89 - lat) * 3.09)
    }
}

/** A position on the screen, in dp from the top left. */
internal data class ScreenPoint(
    val x: Double,
    val y: Double,
)

/** Where the map opens, and goes back to. */
enum class BayHome {
    Bay,

    /** The Oakland Estuary between the water shuttle's two docks (Woodstock). */
    Estuary,
}

/**
 * The camera over the tabletop Bay: it stands back from [target] and sees with
 * perspective, with the framing and limits of the web board's
 * (web/src/lib/client/bay-camera.ts).
 */
@Suppress("TooManyFunctions") // One for each way to move it or to ask it for a place.
internal data class BayCamera(
    val target: BayPoint = BayPoint(0.0, 0.0, 0.0),
    /** The turn around the vertical, in radians. */
    val turn: Double = HOME_TURN,
    /** The angle from straight down, in radians. */
    val tilt: Double = HOME_TILT,
    val zoom: Double = 1.0,
    val width: Double = 1.0,
    val height: Double = 1.0,
    /** How much of the left the list covers: the target is centred in the rest. */
    val sidebar: Double = 0.0,
    /** How much of the bottom the list covers when it is part open: the target is centred above it. */
    val footer: Double = 0.0,
    /** How much of the bottom it covers now: names keep above it. */
    val cover: Double = 0.0,
    /** The ground, once the models have loaded; until then all of it is as low as the water. */
    val land: BayGround? = null,
) {
    /** Half the height the whole bay is framed in, in metres. */
    private val top get() = max(0.82, 0.71 * (height - footer) / max(1.0, width - sidebar))

    /** The height left for the map, in dp. */
    private val open get() = max(1.0, height - footer)

    /** How far the camera is from the target. */
    val away get() = away(zoom)

    private fun away(zoom: Double) = top / (HALF * zoom)

    val eye get() = target + back * away

    /** dp per metre at the target. */
    val scale get() = open * zoom / (2 * top)

    /** And at any place. */
    fun scaleAt(p: BayPoint) = open / (2 * HALF * max(depth(p), near))

    /** How far a place is along the line of sight. */
    private fun depth(p: BayPoint) = (eye - p).dot(back)

    val centerX get() = (width + sidebar) / 2
    val centerY get() = (height - footer) / 2
    val right get() = BayPoint(cos(turn), 0.0, -sin(turn))
    val up get() = BayPoint(-cos(tilt) * sin(turn), sin(tilt), -cos(tilt) * cos(turn))

    /** Towards the viewer. */
    val back get() = BayPoint(sin(tilt) * sin(turn), cos(tilt), sin(tilt) * cos(turn))

    /** Where the picture's edges are for each metre from the camera: left, right, bottom, top. */
    val edges get() = listOf(-centerX, width - centerX, centerY - height, centerY).map { it * 2 * HALF / open }
    private val clearance get() = eye.let { max(OVER / 2, it.y - groundUnder(it)) }

    /** The depths drawn: no more than is in view, or close layers would flicker. */
    val near get() = max(clearance * 0.2, 5 * METRE)
    val far get() = min(max(8.0, eye.y * 4), 0.3 + eye.y * 6 + 40 * clearance)

    /** How far shadows reach: to the ground at the top of the picture. It grows in steps, so that their edges hold still. */
    val shade: Double
        get() {
            val angle = tilt + atan(centerY * 2 * HALF / open)
            val reach = min(3.0, cos(tilt) / max(0.1, cos(min(angle, PI / 2))))
            return 2.0.pow(ceil(log2(away * reach) * 2) / 2)
        }

    /** The ground's height under a place. */
    fun groundUnder(p: BayPoint) = land?.height(p.x, p.z) ?: 0.0

    /** A place at the ground's height. */
    fun standing(p: BayPoint) = p.copy(y = groundUnder(p))

    /** Where a point is on the screen. */
    fun project(p: BayPoint): ScreenPoint {
        val depth = depth(p)
        if (depth <= METRE) return NOWHERE
        val d = p - target
        val scale = open / (2 * HALF * depth)
        return ScreenPoint(centerX + d.dot(right) * scale, centerY - d.dot(up) * scale)
    }

    /** The way from the camera to a screen position, a metre along the line of sight. */
    private fun way(
        x: Double,
        y: Double,
    ): BayPoint {
        val step = 2 * HALF / open
        return right * ((x - centerX) * step) + up * ((centerY - y) * step) - back
    }

    /** The point under a screen position on a table as high as [level]. */
    private fun point(
        x: Double,
        y: Double,
        level: Double,
    ): BayPoint {
        val eye = eye
        val way = way(x, y)
        val most = FARTHEST * away
        val t = if (way.y < 0) min(most, (level - eye.y) / way.y) else most
        return (eye + way * t).copy(y = level)
    }

    /** The point of the ground under a screen position. */
    fun ground(
        x: Double,
        y: Double,
    ): BayPoint {
        val t = land?.hit(eye, way(x, y))?.takeIf { it <= FARTHEST * away } ?: return point(x, y, 0.0)
        return point(x, y, (eye + way(x, y) * t).y)
    }

    /** Moves the table with a finger that is now at (x, y), so that what was under it still is. */
    fun pan(
        dx: Double,
        dy: Double,
        x: Double = centerX,
        y: Double = centerY,
    ): BayCamera {
        val held = ground(x - dx, y - dy)
        return lookAt(target + held - point(x, y, held.y)).settled()
    }

    /** Goes toward what is under (x, y), or back from it, which keeps it there. */
    fun zoomBy(
        factor: Double,
        x: Double,
        y: Double,
    ): BayCamera {
        val around = ground(x, y)
        val to = (zoom * factor).coerceIn(MIN_ZOOM, MAX_ZOOM)
        return copy(zoom = to).lookAt(around + (target - around) * (zoom / to)).settled()
    }

    /** Goes toward the target. */
    fun zoomBy(factor: Double) = copy(zoom = (zoom * factor).coerceIn(MIN_ZOOM, MAX_ZOOM)).risen()

    /** Turns the table clockwise by [angle] radians, around what is under (x, y). */
    fun turnBy(
        angle: Double,
        x: Double,
        y: Double,
    ): BayCamera {
        val around = ground(x, y)
        val d = target - around
        val turned = BayPoint(d.x * cos(angle) + d.z * sin(angle), d.y, d.z * cos(angle) - d.x * sin(angle))
        return copy(turn = (turn + angle).IEEErem(2 * PI)).lookAt(around + turned).settled()
    }

    /** Turns the table around the target. */
    fun turnBy(angle: Double) = copy(turn = (turn + angle).IEEErem(2 * PI)).risen()

    fun tiltBy(angle: Double) = copy(tilt = (tilt + angle).coerceIn(0.0, MAX_TILT)).risen()

    /** Makes the ground in the middle of the view the target. The camera stays where it is. */
    private fun settled(): BayCamera {
        val far = land?.takeIf { abs(groundUnder(target) - target.y) > 1e-9 }?.hit(eye, back * -1.0) ?: return risen()
        val zoom = (top / (HALF * max(far, 1e-9))).coerceIn(MIN_ZOOM, MAX_ZOOM)
        // Where the zoom ends, the target isn't quite on the ground: the camera would move under the finger.
        return copy(zoom = zoom).lookAt(eye - back * (top / (HALF * zoom))).risen()
    }

    /** Keeps the camera over the ground: it goes up, and looks down at the same place. */
    fun risen(): BayCamera {
        val eye = eye
        val least = groundUnder(eye) + OVER
        if (eye.y >= least) return this
        val from = eye.copy(y = least) - target
        val far = sqrt(from.dot(from))
        return copy(zoom = max(MIN_ZOOM, top / (HALF * far)), tilt = acos((from.y / far).coerceIn(-1.0, 1.0)))
    }

    /** The opening view again, in the same viewport: [near] (the rider and their dock) when there are places in it. */
    fun home(
        home: BayHome = BayHome.Bay,
        near: List<BayPoint> = emptyList(),
    ): BayCamera {
        val bay = BayCamera(width = width, height = height, sidebar = sidebar, footer = footer, cover = cover, land = land)
        return when {
            near.isNotEmpty() -> bay.framed(near, if (home == BayHome.Estuary) ESTUARY_ZOOM else CLOSEST_OPENING, BUTTONS)
            home == BayHome.Estuary -> bay.copy(zoom = ESTUARY_ZOOM).lookAt(BayPoint.at(37.79306, -122.27809))
            else -> bay.framed(CORNERS, CLOSEST_BAY, SIDE)
        }
    }

    /** Every place, as close as they fit between the margins: for the whole bay the terminals, not the whole table. */
    private fun framed(
        places: List<BayPoint>,
        closest: Double,
        side: Double,
    ): BayCamera {
        val (wide, tall) = width - sidebar to height - footer
        // No viewport yet.
        if (wide <= SIDE + side || tall <= ABOVE + BELOW) return this
        val step = 2 * HALF / tall
        val across = Span(places, right, back, (wide / 2 - SIDE) * step, (wide / 2 - side) * step)
        val down = Span(places, up, back, (tall / 2 - BELOW) * step, (tall / 2 - ABOVE) * step)
        val least = max(across.away, down.away)
        var away = least
        var far = least
        var eye = target
        // A few steps until it is as far as it has to be.
        repeat(40) {
            eye = right * across.middle(away) + up * down.middle(away) + back * away
            far = eye.y / back.y
            away = max(least, away + away(closest) - far)
        }
        val fit = top / (HALF * far)
        return copy(
            zoom = if (fit > closest - 1e-6) closest else max(MIN_ZOOM, fit),
            target = (eye - back * far).copy(y = 0.0),
        )
    }

    /**
     * What it takes to see some places along one [way] of the picture: how far back at least, and where the middle
     * is from there. [low] and [high]: the room on each side of the middle, for each metre away.
     */
    private class Span(
        places: List<BayPoint>,
        way: BayPoint,
        back: BayPoint,
        private val low: Double,
        private val high: Double,
    ) {
        private val lowest = places.maxOf { it.dot(back) * low - it.dot(way) }
        private val highest = places.maxOf { it.dot(way) + it.dot(back) * high }
        val away = (lowest + highest) / (low + high)

        fun middle(d: Double) = (low * d - lowest + highest - high * d) / 2
    }

    /** Centres a point, no further out than the table's edge. */
    fun lookAt(p: BayPoint) =
        copy(
            target =
                BayPoint(
                    p.x.coerceIn(-BayPoint.HALF_WIDTH, BayPoint.HALF_WIDTH),
                    p.y,
                    p.z.coerceIn(-BayPoint.HALF_DEPTH, BayPoint.SOUTH_EDGE),
                ),
        )

    companion object {
        const val MIN_ZOOM = 0.75
        const val MAX_ZOOM = 1536.0
        const val MAX_TILT = PI * 0.46

        /** Half of what the view shows from top to bottom, a metre away: 40 degrees in all. */
        val HALF = tan(20 * PI / 180)
        private const val METRE = 1.0 / 36_000

        /** The camera stays this far over the ground. */
        const val OVER = 25 * METRE

        /** A place is looked for no farther than this many times the distance to the target: toward the horizon there is no end. */
        private const val FARTHEST = 4.0

        /** Where a place behind the camera goes: off the screen. */
        private val NOWHERE = ScreenPoint(-1e6, -1e6)

        /** The outermost terminals: Vallejo, Mare Island, South San Francisco, Harbor Bay, Larkspur and Sausalito. */
        val CORNERS =
            listOf(
                BayPoint.at(38.10012, -122.26263),
                BayPoint.at(38.10127, -122.26949),
                BayPoint.at(37.66268, -122.37725),
                BayPoint.at(37.7366, -122.25692),
                BayPoint.at(37.9448, -122.5087),
                BayPoint.at(37.85637, -122.4783),
            )

        /** The room kept clear around them, in dp: the sides, the buttons at the top and the credit at the bottom. */
        const val SIDE = 28.0
        const val ABOVE = 72.0
        const val BELOW = 24.0

        /** The closest the whole bay is ever framed: a pick from there still zooms in. */
        const val CLOSEST_BAY = 1.65

        /** The closest the map opens on the rider and their dock: about 3 km across on a phone. */
        const val CLOSEST_OPENING = 16.0
        const val ESTUARY_ZOOM = 24.0

        /** The room on the right for the zoom buttons, which would cover the rider or the dock. */
        const val BUTTONS = 80.0

        /** The whole bay is seen from (0.6, 4, 3.2). */
        val HOME_TURN = atan2(0.6, 3.2)
        val HOME_TILT = atan2(hypot(0.6, 3.2), 4.0)
    }
}
