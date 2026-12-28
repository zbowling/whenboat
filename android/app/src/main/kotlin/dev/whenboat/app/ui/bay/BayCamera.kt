@file:Suppress("MagicNumber") // The table's size, projection and limits, shared with BayCamera.swift.

package dev.whenboat.app.ui.bay

import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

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
 * The camera over the tabletop Bay: orthographic, looking at [target], with the
 * framing and limits of the web board's (web/src/lib/client/live-model.ts).
 */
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
) {
    /** Half the height the whole bay is framed in, in metres. */
    private val top get() = max(0.82, 0.71 * (height - footer) / max(1.0, width - sidebar))

    /** dp per metre. */
    val scale get() = max(1.0, height - footer) * zoom / (2 * top)
    val centerX get() = (width + sidebar) / 2
    val centerY get() = (height - footer) / 2
    val right get() = BayPoint(cos(turn), 0.0, -sin(turn))
    val up get() = BayPoint(-cos(tilt) * sin(turn), sin(tilt), -cos(tilt) * cos(turn))

    /** Towards the viewer. */
    val back get() = BayPoint(sin(tilt) * sin(turn), cos(tilt), sin(tilt) * cos(turn))

    /** Where a point is on the screen. */
    fun project(p: BayPoint): ScreenPoint {
        val d = BayPoint(p.x - target.x, p.y - target.y, p.z - target.z)
        return ScreenPoint(centerX + d.dot(right) * scale, centerY - d.dot(up) * scale)
    }

    /** The point of the table's surface under a screen position. */
    fun ground(
        x: Double,
        y: Double,
    ): BayPoint {
        val across = (x - centerX) / scale
        val away = (centerY - y) / scale / cos(tilt)
        return BayPoint(target.x + across * cos(turn) - away * sin(turn), 0.0, target.z - across * sin(turn) - away * cos(turn))
    }

    /** Moves the table with a finger. */
    fun pan(
        dx: Double,
        dy: Double,
    ) = lookAt(ground(centerX - dx, centerY - dy))

    /** Zooms, keeping what is under (x, y) there. */
    fun zoomBy(
        factor: Double,
        x: Double = centerX,
        y: Double = centerY,
    ) = holding(x, y, copy(zoom = (zoom * factor).coerceIn(MIN_ZOOM, MAX_ZOOM)))

    /** Turns the table clockwise by [angle] radians, around what is under (x, y). */
    fun turnBy(
        angle: Double,
        x: Double,
        y: Double,
    ) = holding(x, y, copy(turn = (turn + angle).IEEErem(2 * PI)))

    fun tiltBy(angle: Double) = copy(tilt = (tilt + angle).coerceIn(0.0, MAX_TILT))

    /** The opening view again, in the same viewport: [near] (the rider and their dock) when there are places in it. */
    fun home(
        home: BayHome = BayHome.Bay,
        near: List<BayPoint> = emptyList(),
    ): BayCamera {
        val bay = BayCamera(width = width, height = height, sidebar = sidebar, footer = footer, cover = cover)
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
        val us = places.map { it.dot(right) }
        val vs = places.map { it.dot(up) }
        val wide = width - sidebar - SIDE - side
        val tall = height - footer - ABOVE - BELOW
        // No viewport yet.
        if (wide <= 0 || tall <= 0) return this
        val fit = min(wide / ((us.max() - us.min()) * scale), tall / ((vs.max() - vs.min()) * scale))
        val near = copy(zoom = fit.coerceIn(1.0, closest))
        // The middle of what is left between the margins.
        val across = (us.min() + us.max()) / 2 + (side - SIDE) / 2 / near.scale
        val away = ((vs.min() + vs.max()) / 2 + (ABOVE - BELOW) / 2 / near.scale) / cos(tilt)
        return near.copy(target = BayPoint(across * cos(turn) - away * sin(turn), 0.0, -across * sin(turn) - away * cos(turn)))
    }

    /** Centres a point of the surface, no further out than the table's edge. */
    fun lookAt(p: BayPoint) =
        copy(
            target =
                BayPoint(
                    p.x.coerceIn(-BayPoint.HALF_WIDTH, BayPoint.HALF_WIDTH),
                    0.0,
                    p.z.coerceIn(-BayPoint.HALF_DEPTH, BayPoint.SOUTH_EDGE),
                ),
        )

    private fun holding(
        x: Double,
        y: Double,
        changed: BayCamera,
    ): BayCamera {
        val before = ground(x, y)
        val after = changed.ground(x, y)
        return changed.lookAt(BayPoint(target.x + before.x - after.x, 0.0, target.z + before.z - after.z))
    }

    companion object {
        const val MIN_ZOOM = 0.75
        const val MAX_ZOOM = 1536.0
        const val MAX_TILT = PI * 0.46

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

/**
 * How deep the water in view is, from the middle to the far edge, up to [most]. Straight down it has no depth,
 * and Filament stops the app over a box with none.
 */
internal fun waterDepth(
    tall: Double,
    slope: Double,
    most: Double,
) = max(min(tall * slope, most), tall / 100)
