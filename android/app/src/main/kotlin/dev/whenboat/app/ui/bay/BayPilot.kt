package dev.whenboat.app.ui.bay

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * How a boat with no berth keeps clear of the docks on the 3D Bay. Pinned by `clear` and `pilot` in
 * service/fixtures/live-map/berths.json; the web board's live-berths.ts and Apple's `BayPilot` have
 * the same rules.
 *
 * Rules: docs/design/studies/bay/README.md.
 */
@Suppress("MagicNumber") // Millimetres in a degree.
internal object BayPilot {
    /** How far behind a float its ramp is in the way, in millimetres. */
    private const val RAMP = 1.0

    /** The furthest a float moves a boat aside in one frame of a glide: further would look like a jump. */
    private const val NUDGE = 0.5
    private const val EDGE = 1e-6

    /** A place in table millimetres: seen from a float, [x] is right of its `way` and [y] along it. */
    private data class Point(
        val x: Double,
        val y: Double,
    ) {
        val place get() = Pair(y / 3090, x / 2440)

        fun apart(other: Point) = hypot(x - other.x, y - other.y)

        companion object {
            fun at(
                lat: Double,
                lon: Double,
            ) = Point(lon * 2440, lat * 3090)
        }
    }

    /** The water a boat's middle keeps out of around a float, seen from the float. */
    private data class Zone(
        val float: BayFloat,
        val left: Double,
        val right: Double,
        val back: Double,
        val front: Double,
    ) {
        /** What this and another zone of the same float share. */
        fun shared(other: Zone) =
            Zone(float, max(left, other.left), min(right, other.right), max(back, other.back), min(front, other.front))

        /** What this or another zone of the same float has. */
        fun either(other: Zone) =
            Zone(float, min(left, other.left), max(right, other.right), min(back, other.back), max(front, other.front))

        fun seen(p: Point): Point {
            val way = float.way * PI / 180
            val o = Point.at(float.lat, float.lon)
            val x = p.x - o.x
            val y = p.y - o.y
            return Point(x * cos(way) - y * sin(way), x * sin(way) + y * cos(way))
        }

        fun unseen(p: Point): Point {
            val way = float.way * PI / 180
            val o = Point.at(float.lat, float.lon)
            return Point(o.x + p.x * cos(way) + p.y * sin(way), o.y - p.x * sin(way) + p.y * cos(way))
        }

        fun holds(place: Point) = seen(place).run { x > left + EDGE && x < right - EDGE && y > back + EDGE && y < front - EDGE }

        /** The ways out: beside the float where boats lie, or past an end without a ramp. */
        fun exits(place: Point): List<Point> {
            val p = seen(place)
            val out = float.sides.map { Point(if (it > 0) right else left, p.y) } + p.copy(y = front)
            return (if (float.end) out else out + p.copy(y = back)).map(::unseen)
        }

        /** The corners a boat goes around. */
        fun corners(): List<Point> {
            val face = if (1 in float.sides) right else left
            val open = if (float.end) listOf(Point(left, front), Point(right, front)) else listOf(Point(face, back), Point(face, front))
            return open.map(::unseen)
        }

        /** Whether the straight line between two places goes through. */
        fun crosses(
            from: Point,
            to: Point,
        ): Boolean {
            val a = seen(from)
            val b = seen(to)
            val wide = inside(a.x, b.x, left + EDGE, right - EDGE)
            val long = inside(a.y, b.y, back + EDGE, front - EDGE)
            return min(wide.endInclusive, long.endInclusive) > max(wide.start, long.start)
        }

        /** The part of the way from [start] to [end] that is between [low] and [high]; an empty range for none. */
        private fun inside(
            start: Double,
            end: Double,
            low: Double,
            high: Double,
        ): ClosedFloatingPointRange<Double> {
            if (abs(end - start) < 1e-12) return if (start > low && start < high) 0.0..1.0 else 1.0..0.0
            val t = (low - start) / (end - start)
            val u = (high - start) / (end - start)
            return max(0.0, min(t, u))..min(1.0, max(t, u))
        }
    }

    /** The float, its pilings and its ramp, and as much more as a boat pointing along [bearing] reaches. */
    private fun zone(
        float: BayFloat,
        bearing: Double,
        hull: BayHull,
    ): Zone {
        val turn = (bearing - float.way) * PI / 180
        val along = abs(cos(turn))
        val across = abs(sin(turn))
        val beam = hull.beam * hull.length
        val end = float.length / 2 + BayBerths.GAP + (along * hull.length + across * beam) / 2
        val side = float.half + BayBerths.GAP + (across * hull.length + along * beam) / 2
        return when {
            float.end -> Zone(float, -side, side, -end - RAMP, end)
            1 in float.sides -> Zone(float, -side - RAMP, side, -end, end)
            else -> Zone(float, -side, side + RAMP, -end, end)
        }
    }

    /**
     * Where a boat with no berth is drawn, as latitude and longitude: its reported place, or the nearest
     * that is clear of the floats and their ramps.
     */
    fun clear(
        lat: Double,
        lon: Double,
        bearing: Double,
        hull: BayHull,
        floats: List<BayFloat>,
    ): Pair<Double, Double> = outside(Point.at(lat, lon), floats.map { zone(it, bearing, hull) }).place

    /**
     * Where a boat is drawn part of the way from one place to another, pointing along [bearing] by then: on
     * the straight line, or around the open end of a float that is in the way. A float that holds either
     * place moves nothing: its neighbor's berth can be that close.
     */
    @Suppress("LongParameterList") // Where from, where to, how far, and what among what.
    fun pilot(
        from: BayScene.Fix,
        to: BayScene.Fix,
        fraction: Double,
        bearing: Double,
        hull: BayHull,
        floats: List<BayFloat>,
    ): Pair<Double, Double> {
        val start = Point.at(from.lat, from.lon)
        val end = Point.at(to.lat, to.lon)
        val reach = start.apart(end) + 6
        val open =
            floats.filter {
                Point.at(it.lat, it.lon).apart(start) < reach &&
                    !zone(it, from.bearing, hull).holds(start) && !zone(it, to.bearing, hull).holds(end)
            }
        val path =
            open.fold(listOf(start, end)) { path, float ->
                // The boat turns on the way: what is in the way at both bearings, and the corners clear of it at either.
                val a = zone(float, from.bearing, hull)
                val b = zone(float, to.bearing, hull)
                around(a.shared(b), a.either(b).corners(), path)
            }
        val at = along(path, fraction)
        val aside = outside(at, open.map { zone(it, bearing, hull) })
        return (if (aside.apart(at) < NUDGE) aside else at).place
    }

    /** The [path], with each leg through the [zone] taken around its [corners] instead. */
    private fun around(
        zone: Zone,
        corners: List<Point>,
        path: List<Point>,
    ): List<Point> =
        path
            .zipWithNext { p, next ->
                val leg = listOf(p, next)
                if (!zone.crosses(p, next)) return@zipWithNext leg
                listOf(corners.take(1), corners.takeLast(1), corners, corners.reversed())
                    .map { listOf(p) + it + next }
                    .filter { way -> way.zipWithNext().none { (a, b) -> zone.crosses(a, b) } }
                    .minByOrNull(::total) ?: leg
            }.flatMap { it.dropLast(1) } + path.last()

    private fun total(path: List<Point>) = path.zipWithNext(Point::apart).sum()

    private fun along(
        path: List<Point>,
        fraction: Double,
    ): Point {
        var left = total(path) * fraction.coerceIn(0.0, 1.0)
        for ((p, q) in path.zipWithNext()) {
            val step = p.apart(q)
            if (left < step) return Point(p.x + (q.x - p.x) * left / step, p.y + (q.y - p.y) * left / step)
            left -= step
        }
        return path.last()
    }

    /** The nearest place outside every zone. */
    private fun outside(
        place: Point,
        zones: List<Zone>,
    ): Point {
        var edge = listOf(place)
        repeat(4) {
            edge.filter { p -> zones.none { it.holds(p) } }.minByOrNull { it.apart(place) }?.let { return it }
            edge = edge.flatMap { p -> zones.firstOrNull { it.holds(p) }?.exits(p).orEmpty() }
        }
        return place
    }
}
