// Which names the 3D Bay shows at this zoom, and where each goes so that none covers another.
// Rules: docs/design/studies/bay/README.md.

@file:Suppress("MagicNumber") // Distances in dp, shared with BayLabels.swift and the web board's live-model.ts.

package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.Vessel
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** A rectangle on the screen, in dp. */
internal data class BayRect(
    val x: Double,
    val y: Double,
    val width: Double,
    val height: Double,
) {
    val right get() = x + width
    val bottom get() = y + height

    fun overlaps(o: BayRect) = x < o.right && right > o.x && y < o.bottom && bottom > o.y

    fun grown(by: Double) = BayRect(x - by, y - by, width + 2 * by, height + 2 * by)
}

/** A name on the tabletop Bay, placed clear of the boats, the controls and the other names. */
internal data class BayLabel(
    val text: String,
    val kind: Kind,
    val rect: BayRect,
    /** The line from the place to its name; null for a boat's. */
    val line: Pair<ScreenPoint, ScreenPoint>?,
) {
    enum class Kind { Place, Stop, Event, Boat }
}

private const val LABEL_HEIGHT = 20.0
private const val BOAT_LABEL_HEIGHT = 22.0

private class Place(
    val id: String,
    val text: String,
    val lat: Double,
    val lon: Double,
    val event: Boolean = false,
)

private class Circle(
    val at: ScreenPoint,
    val radius: Double,
) {
    val rect get() = BayRect(at.x - radius, at.y - radius, 2 * radius, 2 * radius)
}

/**
 * The names that fit, the important ones first. [measure] gives a name's width
 * in dp, [events] the words for the event-day landings, [controls] the areas to
 * keep clear.
 */
internal fun BayScene.labels(
    events: Map<String, String>,
    controls: List<BayRect>,
    measure: (String) -> Double,
): List<BayLabel> {
    val c = camera
    val selected = boats.firstOrNull { it.id == picked }
    val circles =
        instances().map {
            Circle(c.project(it.position), max(10.0, it.scale * (if (it.model == BayPack.RING) 0.028 else 0.5) * c.scaleAt(it.position)))
        }
    val avoid = (controls + circles.map { it.rect }).toMutableList()
    if (c.sidebar > 0) avoid += BayRect(0.0, 0.0, c.sidebar + 5, c.height)
    val name = selected?.let { boatLabel(it, avoid, measure) }
    if (name != null) avoid += name.rect.grown(4.0)
    val trip = selected?.trip
    val stops = listOfNotNull(selected?.at, trip?.to, trip?.from, trip?.nextStop)
    val out = mutableListOf<BayLabel>()
    for (place in places(stops, events)) {
        val p = c.project(BayPoint.at(place.lat, place.lon, 0.0008))
        val rect = spot(place, p, measure(place.text) + 14, avoid) ?: continue
        avoid += rect.grown(4.0)
        val kind =
            when {
                place.id in stops -> BayLabel.Kind.Stop
                place.event -> BayLabel.Kind.Event
                else -> BayLabel.Kind.Place
            }
        out += BayLabel(place.text, kind, rect, leader(p, rect, circles))
    }
    return out + listOfNotNull(name)
}

/** The line from a place to its name. It starts at the edge of a boat that covers the place. */
private fun leader(
    p: ScreenPoint,
    rect: BayRect,
    circles: List<Circle>,
): Pair<ScreenPoint, ScreenPoint> {
    val end = ScreenPoint(max(rect.x + 8, min(p.x, rect.right - 8)), rect.y + rect.height / 2)
    val length = max(1.0, hypot(end.x - p.x, end.y - p.y))
    val (ux, uy) = (end.x - p.x) / length to (end.y - p.y) / length
    val out = min(length, circles.maxOfOrNull { it.exit(p, ux, uy) } ?: 0.0)
    return ScreenPoint(p.x + ux * out, p.y + uy * out) to end
}

/** How far a line from [p] towards (ux, uy) runs before it leaves the circle and a small margin; 0 from outside it. */
private fun Circle.exit(
    p: ScreenPoint,
    ux: Double,
    uy: Double,
): Double {
    val dx = p.x - at.x
    val dy = p.y - at.y
    val inside = (radius + 3) * (radius + 3) - dx * dx - dy * dy
    if (inside <= 0) return 0.0
    val along = dx * ux + dy * uy
    return sqrt(along * along + inside) - along
}

/** The places named at this zoom, most important first: the picked boat's stops, then the rest. */
private fun BayScene.places(
    stops: List<String>,
    events: Map<String, String>,
): List<Place> {
    val all = terminals.map { Place(it.id, it.shortName, it.lat, it.lon) }.toMutableList()
    if (camera.zoom >= 9) {
        // Landings used on event days only: they give riders their bearings. One that the feed reports is a terminal.
        val landings = pack?.places.orEmpty().filter { all.none { t -> t.id == it.id } }
        all += landings.map { Place(it.id, events[it.id] ?: it.name, it.lat, it.lon, event = true) }
    }
    val order =
        if (camera.zoom > 1.7 ||
            home != BayHome.Bay
        ) {
            stops + all.map { it.id }
        } else {
            listOf("sf-ferry-building", "vallejo", "oakland", "richmond")
        }
    return order.distinct().mapNotNull { id -> all.firstOrNull { it.id == id } }
}

/** The side a name goes on: Alameda's and Oakland's stay on opposite banks as the table turns. */
private fun BayScene.above(place: Place): Boolean {
    val north = place.id == "oakland" || place.id == "jack-london-water-shuttle"
    val south = place.id == "alameda-bohol-circle" || place.id == "main-street-alameda"
    return if (south || north) north == (cos(camera.turn) >= 0) else place.id != "south-san-francisco"
}

private fun BayScene.inView(p: ScreenPoint) = p.x in camera.sidebar..camera.width && p.y in 0.0..camera.height - camera.cover

/** Where the name of a place in view fits, nearest first on its own side of the water. */
private fun BayScene.spot(
    place: Place,
    p: ScreenPoint,
    width: Double,
    avoid: List<BayRect>,
): BayRect? {
    if (!inView(p)) return null
    val above = above(place)
    val left = (place.lon < -122.35 && !place.event) || place.id == "oakland"
    val across = listOf(if (left) -width - 12 else 12.0, -width / 2, if (left) 12.0 else -width - 12)
    val near = listOf(16.0, 40.0, 68.0, 96.0, 124.0).map { if (above) -it - LABEL_HEIGHT else it }
    return (near + near.map { -it - LABEL_HEIGHT })
        .asSequence()
        .flatMap { dy -> across.asSequence().map { dx -> BayRect(p.x + dx, p.y + dy, width, LABEL_HEIGHT) } }
        .firstOrNull { r ->
            r.x > 4 && r.right < camera.width - 4 && r.y > 4 && r.bottom < camera.height - camera.cover - 27 && avoid.none(r::overlaps)
        }
}

/** The picked boat's name beside its ring. */
private fun BayScene.boatLabel(
    boat: Vessel,
    avoid: List<BayRect>,
    measure: (String) -> Double,
): BayLabel? {
    val ring = instances().firstOrNull { it.model == BayPack.RING } ?: return null
    val p = camera.project(ring.position)
    val r = ring.scale * 0.028 * camera.scaleAt(ring.position)
    val width = measure(boat.name) + 18
    return listOf(
        p.x - width / 2 to p.y - r - 30,
        p.x + r + 6 to p.y - 11,
        p.x - width / 2 to p.y + r + 6,
        p.x - r - width - 6 to p.y - 11,
    ).map { (x, y) -> BayRect(x, y, width, BOAT_LABEL_HEIGHT) }
        .firstOrNull {
            it.x > 0 && it.right < camera.width && it.y > 0 && it.bottom < camera.height - camera.cover &&
                avoid.none(it::overlaps)
        }?.let { BayLabel(boat.name, BayLabel.Kind.Boat, it, null) }
}

/** Points to a boat too small to make out, by name, or to several at one dock that would share a spot, by their number. */
internal data class BayCallout(
    val text: String,
    /** Null where there is no room for the words. */
    val rect: BayRect?,
    /** The boat's place, and where the line to it leaves the words. */
    val at: ScreenPoint,
    val from: ScreenPoint,
    /** The boat is too small to see: a dot marks it. */
    val dot: Boolean,
    val boats: List<String>,
)

/** A boat drawn shorter than this has a callout. */
private const val CALLOUT_UNDER = 30.0
private const val CALLOUT_HEIGHT = 18.0

/** Boats that share a callout: one, or several in berths at one dock. */
private class Group(
    val at: ScreenPoint,
    val dock: String?,
    val dot: Boolean,
    val boats: MutableList<Vessel>,
) {
    val berthed = dock != null

    fun holds(
        dock: String,
        p: ScreenPoint,
    ) = this.dock == dock && hypot(at.x - p.x, at.y - p.y) < 26
}

/** The small boats in view, in the groups that share a callout. The picked one has its own label. */
private fun BayScene.groups(): List<Group> {
    val groups = mutableListOf<Group>()
    for (boat in boats) {
        val (p, length) = drawn(boat)
        if (boat.id == picked || length > CALLOUT_UNDER || !inView(p)) continue
        val dock = dock(boat)
        val shared = dock?.let { groups.firstOrNull { g -> g.holds(it, p) } }
        if (shared != null) shared.boats += boat else groups += Group(p, dock, length < 9, mutableListOf(boat))
    }
    return groups
}

/** The callouts that fit around the [labels]. [measure] gives their words' width in dp. */
internal fun BayScene.callouts(
    labels: List<BayLabel>,
    controls: List<BayRect>,
    measure: (String) -> Double,
): List<BayCallout> {
    val covered = boats.map { boat -> drawn(boat).let { (p, length) -> Circle(p, max(10.0, length / 2)).rect } }
    val avoid = (controls + labels.map { it.rect.grown(4.0) } + covered).toMutableList()
    // Boats under way first: the ones at docks stay put.
    return groups().sortedBy { it.berthed }.map { g ->
        val text = if (g.boats.size > 1) "${g.boats.size}" else g.boats[0].name
        val rect =
            calloutSpots(g.at, measure(text) + 27).firstOrNull { r ->
                r.x > camera.sidebar + 4 && r.right < camera.width - 4 && r.y > 4 &&
                    r.bottom < camera.height - camera.cover - 27 && avoid.none(r::overlaps)
            }
        if (rect != null) avoid += rect.grown(3.0)
        val from =
            rect?.let { ScreenPoint(g.at.x.coerceIn(it.x + 9, it.right - 9), g.at.y.coerceIn(it.y + 4, it.bottom - 4)) } ?: g.at
        BayCallout(text, rect, g.at, from, g.dot, g.boats.map { it.id })
    }
}

/** Where a callout may go around its boat, nearest first. */
private fun calloutSpots(
    p: ScreenPoint,
    width: Double,
): Sequence<BayRect> =
    sequenceOf(14.0, 30.0, 50.0, 74.0).flatMap { d ->
        val up = p.y - d - CALLOUT_HEIGHT
        val side = p.y - d - CALLOUT_HEIGHT / 2
        sequenceOf(
            p.x - width / 2 to up,
            p.x + d * 0.7 to side,
            p.x - d * 0.7 - width to side,
            p.x - width / 2 to p.y + d,
            p.x + d to p.y - CALLOUT_HEIGHT / 2,
            p.x - d - width to p.y - CALLOUT_HEIGHT / 2,
        ).map { (x, y) -> BayRect(x, y, width, CALLOUT_HEIGHT) }
    }
