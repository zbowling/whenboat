@file:Suppress("MagicNumber") // Sizes and limits shared with BayScene.swift and the web board's live-model.ts.

package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.core.engine.LiveOpening
import dev.whenboat.core.engine.parseInstant
import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/**
 * The boats on the tabletop Bay and the view of them: the rules of the web
 * board's 3D view (web/src/lib/client/live-model.ts, live-motion.ts). A boat is
 * drawn only where it reported, beside the dock it is at ([BayBerths]), or
 * gliding between two of those. Times are seconds on any steady clock.
 */
@Suppress("TooManyFunctions") // One small function for each thing that can happen to the map.
internal class BayScene(
    val home: BayHome = BayHome.Bay,
    pack: BayPack? = null,
) {
    /** A model to draw: scaled, then turned by [turn] radians around Y, then moved. */
    data class Instance(
        val model: String,
        val position: BayPoint,
        val scale: Double,
        val turn: Double,
    )

    data class Fix(
        val lat: Double,
        val lon: Double,
        val bearing: Double,
        /** How far from its own size it is drawn as a symbol: 0 in a berth, 1 in open water. */
        val symbol: Double = 1.0,
    )

    private class Origin(
        val fix: Fix,
        val start: Double,
    )

    /** The camera's way to a view. [free]: a hand has the turn, the tilt and the zoom, and only the target still moves. */
    private data class Move(
        val from: BayCamera,
        val to: BayCamera,
        val start: Double,
        val free: Boolean = false,
    )

    /** The view a pick left; [home] is the opening view, framed again on the way back. */
    private class Back(
        val view: BayCamera,
        val home: Boolean,
    )

    /** What the models are and where they have docks; null until they have loaded. */
    var pack = pack
        private set
    private val docks get() = pack?.docks.orEmpty()

    var camera = BayCamera().home(home)
    var terminals: List<LiveTerminal> = emptyList()
        private set
    var boats: List<Vessel> = emptyList()
        private set
    var picked: String? = null
        private set

    /** Where the rider is: on the map only, in memory only. */
    var me: BayPoint? = null

    /** The opening view is on screen, so it is framed again when the viewport changes. */
    private var atHome = true

    /** What the opening view frames: the rider and their dock, or the usual home when empty. */
    private var near: List<BayPoint> = emptyList()

    /** `Whole bay` keeps the whole bay until the tab opens again. */
    private var opens = true

    /** A pick made before the map had its size or its models, and whether it zooms in: it is framed again once they are there. */
    private var early: Boolean? = null
    private var paused = true

    /** Where each gliding boat set out from: its last report, or where it was drawn when the next came early. */
    private var origins: Map<String, Origin> = emptyMap()

    /** The way each boat points ([BayCourse]). */
    private val headings = mutableMapOf<String, Double>()

    /** The berth each boat at a dock lies in. */
    private var berths: Map<String, BayBerth> = emptyMap()

    /** Where each boat lies: its berth, or its report, clear of the docks. */
    private var spots: Map<String, Pair<Double, Double>> = emptyMap()

    /** The reports before the ones on show: a boat with no bearing points the way it moved since. */
    private var previous: Map<String, Vessel> = emptyMap()

    /** The time the scene was last moved on to. */
    private var now = 0.0
    private var move: Move? = null

    /** The boat the last pick went to, until it is unselected. */
    private var subject: String? = null

    /** The camera stays on that boat as it moves, until the rider pans away. */
    var following = false
        private set

    /** The rider keeps the view on it: a drag turns and tilts the map around the boat instead of panning. */
    var pinned = false
        private set

    /** Where unselecting the boat goes back to. */
    private var back: Back? = null

    val moving get() = origins.isNotEmpty() || move != null

    /** The camera is on its way somewhere, which needs every frame; a glide is slow enough for fewer. */
    val steering get() = move != null

    /**
     * A poll's boats. They glide from their last reports from [time]; with none
     * (animations or Wave motion off) they are placed at once, as after a pause.
     */
    fun update(
        terminals: List<LiveTerminal>,
        next: List<Vessel>,
        time: Double?,
    ) {
        this.terminals = terminals
        val shown = next.filter { BayPoint.at(it.lat, it.lon).onTable }.sortedBy { it.name }
        // The map stays where a boat that is gone from the report was.
        if (picked != null && shown.none { it.id == picked }) {
            picked = null
            forget()
        }
        if (shown != boats) {
            val last = boats.associateBy { it.id }
            if (time != null) now = time
            val drawn = last.mapValues { fix(it.value) }
            val going = origins
            settle()
            moor(shown, last)
            previous = last
            if (!paused && time != null) {
                origins =
                    buildMap {
                        for (b in shown) {
                            val from = last[b.id] ?: continue
                            // One with no newer report finishes the glide it is on, on time.
                            if (from.observedAt == b.observedAt) {
                                going[b.id]?.let { put(b.id, it) }
                            } else if (glides(from, b)) {
                                put(b.id, Origin(drawn.getValue(b.id), time))
                            }
                        }
                    }
            }
            boats = shown
            follow()
        }
        paused = false
    }

    /** The models have loaded: the boats lie at their docks, at once. */
    fun use(
        pack: BayPack,
        ground: BayGround? = null,
    ) {
        this.pack = pack
        camera = camera.copy(land = ground)
        // A place gone to before there was any height.
        if (!atHome) camera = camera.copy(target = camera.standing(camera.target)).risen()
        val onGround = { c: BayCamera -> c.copy(target = camera.standing(c.target)) }
        move = move?.let { it.copy(from = onGround(it.from), to = onGround(it.to)) }
        settle()
        berths = emptyMap()
        // Ways worked out without the docks would turn a boat around at its berth.
        headings.clear()
        moor(boats, previous)
        follow()
        refocus()
    }

    /** Gives each boat its berth and its way, from their last reports. */
    private fun moor(
        boats: List<Vessel>,
        last: Map<String, Vessel>,
    ) {
        berths = BayBerths.moor(boats, berths, docks)
        for (b in boats) {
            val way = berths[b.id]?.let { docks[it.float].way }
            headings[b.id] = BayCourse.of(b, last[b.id], headings[b.id], terminals, pack?.headings.orEmpty(), way)
        }
        // Flow: docs/flows/live-boats.md#keep-boats-clear-of-the-docks
        spots =
            boats.associate { b ->
                val berthed = berths[b.id]?.let { BayBerths.place(it, hull(b), docks) }
                b.id to (berthed ?: BayPilot.clear(b.lat, b.lon, headings[b.id] ?: 90.0, hull(b), docks))
            }
    }

    /** The view is off screen: motion ends at the reports, and the next boats are placed at once. */
    fun pause() {
        paused = true
        settle()
        arrive()
    }

    /** Motion is turned off: glides end at the reports, and with [camera] so does its move. */
    fun calm(camera: Boolean) {
        settle()
        if (camera) arrive() else follow()
    }

    /** Marks a boat, or none: then the view goes back to where it was before the pick, at once without a [time]. */
    fun pick(
        id: String?,
        time: Double? = null,
    ) {
        picked = id?.takeIf { boats.any { b -> b.id == id } }
        if (subject == null || picked == subject) return
        if (picked != null) {
            letGo()
            if (pinned) focus(time)
        } else {
            val to = back
            forget()
            if (to != null) {
                go(if (to.home) camera.home(home, near) else to.view, time)
                atHome = to.home
            }
        }
    }

    /**
     * Goes to the picked boat, closer in from afar, and stays on it as it moves; at once without a [time].
     *
     * Flow: docs/flows/live-boats.md#follow-the-picked-boat
     */
    fun focus(time: Double?) {
        val boat = boats.firstOrNull { it.id == picked } ?: return
        val view = heading
        // The opening view near the rider is no zoom of theirs: a pick zooms in from it too.
        val closer = early ?: (view.zoom < PICK_ZOOM || (atHome && near.isNotEmpty()))
        // Another boat, or the same one again, keeps the way back.
        if (subject == null) back = Back(view, atHome)
        subject = boat.id
        following = true
        opens = false
        go(aim(view, boat, closer), time)
        early = closer.takeUnless { ready }
    }

    /**
     * Keeps the view on the picked boat, so that a drag turns the map around it, or gives the drag back to
     * panning. Kept on after a pan away, it goes back to the boat.
     */
    fun keep(
        on: Boolean,
        time: Double?,
    ) {
        pinned = on && picked != null
        if (pinned && !following) focus(time)
    }

    /** Where the camera is going, or is. */
    private val heading get() = move?.takeUnless { it.free }?.to ?: camera

    /** The camera is the rider's: it stops following, and any move ends where it is. */
    private fun letGo() {
        move = null
        following = false
    }

    /** The camera goes somewhere of its own: a picked boat stays picked, with no way back. */
    private fun forget() {
        letGo()
        subject = null
        back = null
        pinned = false
    }

    /** The map has its size and its models, which say how close a pick goes and where a docked boat lies. */
    private val ready get() = pack != null && camera.width > 1 && camera.height > 1

    /** Frames an early pick again, at once. */
    private fun refocus() {
        val closer = early ?: return
        boats.firstOrNull { it.id == picked }?.let { land(aim(camera, it, closer)) }
        if (ready) early = null
    }

    private fun aim(
        view: BayCamera,
        boat: Vessel,
        closer: Boolean,
    ): BayCamera {
        // A boat at a dock or beside another fills a good part of the map.
        val close = spacing(boat) < 0.003 || berthed(boat)
        val filled = view.zoom * (if (close) PICKED_LENGTH else SAILING_LENGTH) / (hull(boat).length / 1000 * view.scale)
        val zoom = filled.coerceIn(PICK_ZOOM, BayCamera.MAX_ZOOM)
        val at = fix(boat)
        return (if (closer) view.copy(zoom = zoom) else view).lookAt(BayPoint.at(at.lat, at.lon))
    }

    /** Goes in on boats at one dock, close enough to tell them apart. */
    fun focusOn(
        ids: List<String>,
        time: Double?,
    ) {
        val places = boats.filter { it.id in ids }.map(::spot)
        if (places.isEmpty()) return
        opens = false
        val to = heading.lookAt(BayPoint.at(places.map { it.first }.average(), places.map { it.second }.average()))
        forget()
        go(to.copy(zoom = max(48.0, min(BayCamera.MAX_ZOOM, to.zoom * 2))), time)
    }

    /** Whether a boat lies beside a float. */
    fun berthed(boat: Vessel) = boat.id in berths

    /** The terminal whose float a boat lies beside. */
    fun dock(boat: Vessel) = berths[boat.id]?.let { docks[it.float].at }

    /** Where a boat is on the screen, and how long it is there, in dp. */
    fun drawn(boat: Vessel): Pair<ScreenPoint, Double> {
        val fix = fix(boat)
        val size = length(boat, fix)
        return camera.project(place(fix, size)) to size * camera.scaleAt(BayPoint.at(fix.lat, fix.lon))
    }

    /** The opening view again: the whole bay, or the estuary. */
    fun reset(time: Double?) {
        near = emptyList()
        opens = false
        forget()
        go(camera.home(home), time)
        atHome = true
    }

    /**
     * Opens on the rider and their dock, or as usual with null, until a hand, a pick or [reset] has moved the map.
     * A view kept on a boat stays there.
     */
    fun open(
        opening: LiveOpening?,
        rider: BayPoint,
        time: Double?,
    ) {
        if (!opens) return
        val docks = terminals.filter { it.id in opening?.docks.orEmpty() }.map { BayPoint.at(it.lat, it.lon) }
        val places = docks + rider
        // A rider off the table's edge has no dot to frame.
        near = places.takeIf { docks.isNotEmpty() && it.all(BayPoint::onTable) }.orEmpty()
        // Nothing to open on: a view kept from the last visit stays.
        if (pinned || (near.isEmpty() && !atHome)) return
        forget()
        go(camera.home(home, near), time)
        atHome = true
    }

    /** Where the rider's dot goes on the screen: on the ground. */
    val rider get() = me?.takeIf { it.onTable }?.let { camera.project(camera.standing(it)) }

    /** Drops the rider's place: location went off, or the tab [closed], and then the next [open] may move the map. */
    fun leave(closed: Boolean) {
        me = null
        if (closed) opens = true
        if (near.isEmpty()) return
        near = emptyList()
        if (atHome) land(camera.home(home))
    }

    /** Centres a place, with the streets around it in view. */
    fun focusOn(
        place: BayPoint,
        time: Double?,
    ) {
        opens = false
        val to = heading.lookAt(camera.standing(place))
        forget()
        go(to.copy(zoom = to.zoom.coerceIn(16.0, 40.0)), time)
    }

    /** The viewport, or what covers it, changed. */
    fun resize(edit: (BayCamera) -> BayCamera) {
        camera = edit(camera)
        if (atHome) land(camera.home(home, near))
        refocus()
    }

    /** A hand on the map: the camera is the rider's from here. One it is taking to a boat still gets there. */
    private fun grab() {
        early = null
        atHome = false
        opens = false
        val m = move ?: return
        if (!m.free) move = Move(camera, camera.copy(target = m.to.target), now, free = true).takeIf { following }
    }

    /** One finger, now at (x, y): moves the table, or turns and tilts it around the boat the view is kept on. */
    fun drag(
        dx: Double,
        dy: Double,
        x: Double = camera.centerX,
        y: Double = camera.centerY,
    ) {
        grab()
        if (following && pinned) {
            turnBy(-dx * ORBIT_STEP, camera.centerX, camera.centerY)
            tiltBy(-dy * ORBIT_STEP)
        } else {
            letGo()
            camera = camera.pan(dx, dy, x, y)
        }
    }

    /** Zooms at a point, whose fingers have [moved]: around the boat instead while the camera is on one. */
    fun zoomBy(
        factor: Double,
        x: Double,
        y: Double,
        moved: ScreenPoint = ScreenPoint(0.0, 0.0),
    ) {
        grab()
        camera = if (following) camera.zoomBy(factor) else camera.pan(moved.x, moved.y, x, y).zoomBy(factor, x, y)
    }

    /** Zooms at the middle. */
    fun zoomBy(factor: Double) {
        grab()
        camera = camera.zoomBy(factor)
    }

    /** Turns the table around a point, or around the boat the camera is on. */
    fun turnBy(
        angle: Double,
        x: Double,
        y: Double,
    ) {
        grab()
        camera = if (following) camera.turnBy(angle) else camera.turnBy(angle, x, y)
    }

    fun tiltBy(angle: Double) {
        grab()
        camera = camera.tiltBy(angle)
    }

    /** Moves everything on to [time]. */
    fun tick(time: Double) {
        now = time
        if (origins.isNotEmpty()) origins = origins.filterValues { time - it.start < GLIDE_TIME }
        follow()
        steer()
    }

    /** Keeps the camera, or where it is going, on the boat it follows. */
    private fun follow() {
        val boat = boats.firstOrNull { following && it.id == subject } ?: return
        val here = fix(boat).let { BayPoint.at(it.lat, it.lon) }
        val m = move
        when {
            m != null -> move = m.copy(to = m.to.lookAt(here))
            camera.target != here -> camera = camera.lookAt(here).risen()
        }
    }

    /** Takes the camera along its move. */
    private fun steer() {
        val m = move ?: return
        val takes = min(MOVE_MOST, MOVE_LEAST + MOVE_DOUBLING * abs(log2(m.to.zoom / m.from.zoom)))
        val t = ease((now - m.start) / takes)
        if (t >= 1) {
            arrive()
            return
        }
        // The place gone in on, or come out from, crosses the screen at a steady pace.
        val zoom = m.from.zoom * (m.to.zoom / m.from.zoom).pow(t)
        val done =
            when {
                m.free -> t
                m.to.zoom > m.from.zoom -> 1 - m.from.zoom / zoom * (1 - t)
                else -> m.to.zoom / zoom * t
            }
        val target =
            BayPoint(
                m.from.target.x + (m.to.target.x - m.from.target.x) * done,
                m.from.target.y + (m.to.target.y - m.from.target.y) * done,
                m.from.target.z + (m.to.target.z - m.from.target.z) * done,
            )
        camera =
            if (m.free) {
                camera.copy(target = target).risen()
            } else {
                camera
                    .copy(
                        target = target,
                        zoom = zoom,
                        turn = m.from.turn + (m.to.turn - m.from.turn).IEEErem(2 * PI) * t,
                        tilt = m.from.tilt + (m.to.tilt - m.from.tilt) * t,
                    ).risen()
            }
    }

    /** Ends a move where it was going. */
    private fun arrive() {
        follow()
        val m = move ?: return
        if (m.free) {
            camera = camera.copy(target = m.to.target).risen()
            move = null
        } else {
            land(m.to)
        }
    }

    private fun settle() {
        origins = emptyMap()
    }

    private fun go(
        to: BayCamera,
        time: Double?,
    ) {
        atHome = false
        early = null
        if (time == null) land(to) else move = Move(camera, to, time)
    }

    /** Takes a view, keeping the viewport, which may have changed on the way there. */
    private fun land(to: BayCamera) {
        camera = camera.copy(target = to.target, zoom = to.zoom, turn = to.turn, tilt = to.tilt).risen()
        move = null
    }

    /** Where a boat is drawn: between its last two reports while it glides, never past the last one. */
    fun fix(boat: Vessel): Fix {
        val end = end(boat)
        val origin = origins[boat.id] ?: return end
        // At a steady speed: easing in and out at every report would look like stopping.
        val from = origin.fix
        val t = ((now - origin.start) / GLIDE_TIME).coerceIn(0.0, 1.0)
        // It has turned by a fifth of the way, as a boat follows its bow.
        val bearing = (from.bearing + (end.bearing - from.bearing).IEEErem(360.0) * ease(t * 5) + 360) % 360
        val (lat, lon) = BayPilot.pilot(from, end, t, bearing, hull(boat), docks)
        return Fix(lat, lon, bearing, from.symbol + (end.symbol - from.symbol) * t)
    }

    /** Where a boat's last report puts it: in its berth, or where it reported, clear of the docks. */
    private fun end(boat: Vessel): Fix {
        val (lat, lon) = spot(boat)
        return Fix(lat, lon, headings[boat.id] ?: 90.0, if (berthed(boat)) 0.0 else 1.0)
    }

    /** The land's layers not drawn at this zoom: they appear on the way in. A part under a block of the city goes with its layer. */
    fun hidden(): Set<String> =
        pack
            ?.layers
            .orEmpty()
            .filterValues { camera.zoom < it }
            .keys

    /**
     * How long a boat is drawn, in metres: its own length, or in open water long enough to see. Close
     * neighbors shrink towards their own reports. Beside a float (`symbol` 0) a boat is always its real
     * size, so it never reaches into a dock, the shore or the next boat.
     */
    private fun length(
        boat: Vessel,
        fix: Fix,
    ): Double {
        val real = hull(boat).length / 1000
        val scale = camera.scaleAt(BayPoint.at(fix.lat, fix.lon))
        val seen = maxOf(real, CROWDED_LENGTH / scale, min(SYMBOL_LENGTH / scale, spacing(boat)))
        return real + (seen - real) * fix.symbol
    }

    private fun hull(boat: Vessel) = pack?.hull(boat.name) ?: BayBerths.USUAL

    /** Where a boat lies, as latitude and longitude: its berth, or its report, clear of the docks. */
    private fun spot(boat: Vessel): Pair<Double, Double> = spots[boat.id] ?: Pair(boat.lat, boat.lon)

    /** How far the nearest other boat is, in the table's metres. */
    private fun spacing(boat: Vessel): Double {
        fun at(b: Vessel) = spot(b).let { (lat, lon) -> BayPoint.at(lat, lon) }
        val here = at(boat)
        return boats.filter { it.id != boat.id }.minOfOrNull {
            val there = at(it)
            hypot(here.x - there.x, here.z - there.z)
        } ?: Double.POSITIVE_INFINITY
    }

    private fun place(
        fix: Fix,
        size: Double,
    ) = BayPoint.at(fix.lat, fix.lon, size * 0.036)

    /**
     * The ring stays wide enough to see around a boat that isn't. It goes up toward the eye, so that it
     * circles the boat on screen.
     */
    private fun ring(
        fix: Fix,
        size: Double,
    ): Instance {
        val at = BayPoint.at(fix.lat, fix.lon)
        val up = camera.eye - at
        return Instance(
            BayPack.RING,
            at + up * (RING_HEIGHT / up.y),
            max(size * 1.32, 30 / camera.scaleAt(at)) / 0.056,
            0.0,
        )
    }

    /** The ring around the picked boat, which goes under every boat, then the boats. */
    fun instances(): List<Instance> {
        val ring = boats.firstOrNull { it.id == picked }?.let { fix(it).run { ring(this, length(it, this)) } }
        return listOfNotNull(ring) +
            boats.map { boat ->
                val fix = fix(boat)
                val size = length(boat, fix)
                Instance(pack?.model(boat.name) ?: BayPack.FALLBACK, place(fix, size), size, -fix.bearing * PI / 180)
            }
    }

    /**
     * The shared card's view of a boat where it last reported, or at its
     * berth, once it is given the land; null for one off the table or before
     * the models have loaded.
     */
    fun shot(id: String): ((Sequence<BayMesh>) -> BayShot)? =
        pack?.let { pack -> boats.firstOrNull { it.id == id }?.let { shot(it, pack) } }

    private fun shot(
        boat: Vessel,
        pack: BayPack,
    ): (Sequence<BayMesh>) -> BayShot {
        val berth = berths[boat.id]
        val (lat, lon) = spot(boat)
        val spot = BayPoint.at(lat, lon)
        // At a dock it is the size it has on the map, so that it fits its berth.
        val length = if (berth == null) BayShot.length(BayShot.shore(spot, terminals)) else hull(boat).length / 1000
        val bearing = headings[boat.id] ?: 90.0
        val drawn = Instance(pack.model(boat.name), spot.copy(y = length * 0.036), length, -bearing * PI / 180)
        val stands = BayShot.stands(lat, lon, bearing)
        return { land -> BayShot.of(drawn, stands, bearing, land) }
    }

    /** The boat under a tap, or null: the nearest within a fingertip or half its length. */
    fun boatAt(
        x: Double,
        y: Double,
    ): String? =
        boats
            .mapNotNull { boat ->
                val fix = fix(boat)
                val size = length(boat, fix)
                val p = camera.project(place(fix, size))
                val distance = hypot(p.x - x, p.y - y)
                (boat.id to distance).takeIf { distance < max(22.0, size * camera.scaleAt(place(fix, size)) / 2) }
            }.minByOrNull { it.second }
            ?.first

    companion object {
        /** As long as a poll, so a boat under way never stops between reports. */
        const val GLIDE_TIME = 15.0

        /** The shortest a boat in open water is drawn, in dp: long enough to see which way it points. */
        private const val SYMBOL_LENGTH = 18.0

        /** About how long a boat at a dock is once picked, in dp. */
        const val PICKED_LENGTH = 110.0

        /** And one in open water, which leaves some of the bay in view. */
        const val SAILING_LENGTH = 64.0

        /** A pick goes in at least this far, and from farther out than this it goes in closer. */
        const val PICK_ZOOM = 24.0

        /** Close together from afar, boats shrink to this. */
        private const val CROWDED_LENGTH = 12.0

        /** How long the camera takes to get somewhere at the same zoom, more for each doubling of it, and at most. */
        private const val MOVE_LEAST = 0.6
        private const val MOVE_DOUBLING = 0.09
        private const val MOVE_MOST = 1.2

        /** How far a dp of a drag turns or tilts the table, in radians. */
        const val ORBIT_STEP = 0.006

        /** The ring's height, over land and docks. The water is at 0. */
        private const val RING_HEIGHT = 0.00045

        fun ease(t: Double) = (1 - cos(PI * t.coerceIn(0.0, 1.0))) / 2

        /** Whether a boat moves between two reports on screen: a short step in at most a minute. */
        fun glides(
            from: Vessel,
            to: Vessel,
        ): Boolean {
            val elapsed =
                runCatching { parseInstant(to.observedAt).toEpochMilli() - parseInstant(from.observedAt).toEpochMilli() }.getOrNull()
            val metres = hypot((to.lon - from.lon) * 87_840, (to.lat - from.lat) * 111_240)
            val moves = from.state == "underway" || to.state == "underway"
            // Coming to a dock or leaving it moves the boat to or from its berth, however short the step.
            val steps = (metres >= 3 || from.state != to.state) && metres <= 1200
            return elapsed != null && elapsed in 1..60_000 && moves && steps
        }
    }
}
