@file:Suppress("MagicNumber") // Sizes and limits shared with BayScene.swift and the web board's live-model.ts.

package dev.whenboat.app.ui.bay

import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.core.engine.LiveOpening
import dev.whenboat.core.engine.parseInstant
import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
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
        /** The longest it is drawn there: a channel's or a berth's. */
        val fit: Double = CHANNEL_FIT,
    )

    private class Origin(
        val fix: Fix,
        val start: Double,
    )

    private class Move(
        val from: BayCamera,
        val to: BayCamera,
        val start: Double,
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
    private var paused = true

    /** Where each gliding boat set out from: its last report, or where it was drawn when the next came early. */
    private var origins: Map<String, Origin> = emptyMap()

    /** The way each boat points ([BayCourse]). */
    private val headings = mutableMapOf<String, Double>()

    /** The berth each boat at a dock lies in. */
    private var berths: Map<String, BayBerth> = emptyMap()

    /** The reports before the ones on show: a boat with no bearing points the way it moved since. */
    private var previous: Map<String, Vessel> = emptyMap()

    /** The time the scene was last moved on to. */
    private var now = 0.0
    private var move: Move? = null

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
        if (shown.none { it.id == picked }) picked = null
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
        }
        paused = false
    }

    /** The models have loaded: the boats lie at their docks, at once. */
    fun use(pack: BayPack) {
        this.pack = pack
        settle()
        berths = emptyMap()
        // Ways worked out without the docks would turn a boat around at its berth.
        headings.clear()
        moor(boats, previous)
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
    }

    /** The view is off screen: motion ends at the reports, and the next boats are placed at once. */
    fun pause() {
        paused = true
        settle()
        move?.let { land(it.to) }
    }

    /** Motion is turned off: glides end at the reports, and with [camera] so does its move. */
    fun calm(camera: Boolean) {
        settle()
        if (camera) move?.let { land(it.to) }
    }

    fun pick(id: String?) {
        picked = id?.takeIf { boats.any { b -> b.id == id } }
    }

    /** Centres the picked boat, closer in from the whole bay; at once without a [time]. */
    fun focus(time: Double?) {
        val boat = boats.firstOrNull { it.id == picked } ?: return
        val view = move?.to ?: camera
        // The opening view near the rider is no zoom of theirs: a pick zooms in from it too.
        val far = view.zoom < 1.7 || (atHome && near.isNotEmpty())
        // Close enough to tell boats in neighboring berths apart.
        opens = false
        val close = if (spacing(boat) < 2.5 * TRUE_LENGTH) BayCamera.MAX_ZOOM else 24.0
        val to = if (far) view.copy(zoom = close) else view
        // At that zoom: a boat's place in its berth depends on how long it is drawn.
        val at = fix(boat, to)
        go(to.lookAt(BayPoint.at(at.lat, at.lon)), time)
    }

    /** The opening view again: the whole bay, or the estuary. */
    fun reset(time: Double?) {
        near = emptyList()
        opens = false
        go(camera.home(home), time)
        atHome = true
    }

    /** Opens on the rider and their dock, or as usual with null, until a hand, a pick or [reset] has moved the map. */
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
        if (near.isEmpty() && !atHome) return
        go(camera.home(home, near), time)
        atHome = true
    }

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
        val to = (move?.to ?: camera).lookAt(place)
        go(to.copy(zoom = to.zoom.coerceIn(16.0, 40.0)), time)
    }

    /** The viewport, or what covers it, changed. */
    fun resize(edit: (BayCamera) -> BayCamera) {
        camera = edit(camera)
        if (atHome) land(camera.home(home, near))
    }

    /** A hand on the map: the camera is the rider's from here. */
    fun grab() {
        move = null
        atHome = false
        opens = false
    }

    /** Moves everything on to [time]. */
    fun tick(time: Double) {
        now = time
        if (origins.isNotEmpty()) origins = origins.filterValues { time - it.start < GLIDE_TIME }
        move?.let { m ->
            val t = ease((time - m.start) / MOVE_TIME)
            if (t >= 1) {
                land(m.to)
            } else {
                camera =
                    camera.copy(
                        target =
                            BayPoint(
                                m.from.target.x + (m.to.target.x - m.from.target.x) * t,
                                0.0,
                                m.from.target.z + (m.to.target.z - m.from.target.z) * t,
                            ),
                        zoom = m.from.zoom * (m.to.zoom / m.from.zoom).pow(t),
                        turn = m.from.turn + (m.to.turn - m.from.turn).IEEErem(2 * PI) * t,
                        tilt = m.from.tilt + (m.to.tilt - m.from.tilt) * t,
                    )
            }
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
        if (time == null) land(to) else move = Move(camera, to, time)
    }

    /** Takes a view, keeping the viewport, which may have changed on the way there. */
    private fun land(to: BayCamera) {
        camera = camera.copy(target = to.target, zoom = to.zoom, turn = to.turn, tilt = to.tilt)
        move = null
    }

    /** Where a boat is drawn: between its last two reports while it glides, never past the last one. */
    fun fix(boat: Vessel): Fix = fix(boat, camera)

    private fun fix(
        boat: Vessel,
        camera: BayCamera,
    ): Fix {
        val end = end(boat, camera)
        val origin = origins[boat.id] ?: return end
        // At a steady speed: easing in and out at every report would look like stopping.
        val from = origin.fix
        val t = ((now - origin.start) / GLIDE_TIME).coerceIn(0.0, 1.0)
        // It has turned by a fifth of the way, as a boat follows its bow.
        val bearing = (from.bearing + (end.bearing - from.bearing).IEEErem(360.0) * ease(t * 5) + 360) % 360
        return Fix(
            from.lat + (end.lat - from.lat) * t,
            from.lon + (end.lon - from.lon) * t,
            bearing,
            from.fit + (end.fit - from.fit) * t,
        )
    }

    /** Where a boat's last report puts it: in its berth, or where it reported. */
    private fun end(
        boat: Vessel,
        camera: BayCamera,
    ): Fix {
        val heading = headings[boat.id] ?: 90.0
        val berth = berths[boat.id] ?: return Fix(boat.lat, boat.lon, heading)
        val (lat, lon) = BayBerths.place(berth, length(boat, BERTH_FIT, camera) * 1000, docks)
        return Fix(lat, lon, heading, BERTH_FIT)
    }

    /** The land's layers not drawn at this zoom: they appear on the way in. */
    fun hidden(): Set<String> =
        pack
            ?.layers
            .orEmpty()
            .filterValues { camera.zoom < it }
            .keys

    /**
     * How long a boat is drawn, in metres. Boats are symbols: big enough to see and tap from afar, and close in
     * no longer than fits the channel, so a boat at one dock never reaches the other shore.
     */
    private fun length(
        boat: Vessel,
        fit: Double,
        camera: BayCamera,
    ): Double {
        val symbol = max(18.0, 27 / camera.zoom.pow(0.2))
        val full = min(0.088, min(120.0, max(symbol, fit * camera.scale)) / camera.scale)
        // Close neighbors shrink towards their own reports: to 12 dp from afar, and to true size close in, side by side.
        val least = max(TRUE_LENGTH, 12 / camera.scale)
        return max(least, min(full, spacing(boat))) * (if (boat.id == picked) 1.14 else 1.0)
    }

    /** Where a boat is drawn at true size: its berth, or its report. */
    private fun spot(boat: Vessel): BayPoint {
        val berth = berths[boat.id] ?: return BayPoint.at(boat.lat, boat.lon)
        val (lat, lon) = BayBerths.place(berth, TRUE_LENGTH * 1000, docks)
        return BayPoint.at(lat, lon)
    }

    /** How far the nearest other boat is, in the table's metres. */
    private fun spacing(boat: Vessel): Double {
        val here = spot(boat)
        return boats.filter { it.id != boat.id }.minOfOrNull {
            val there = spot(it)
            hypot(here.x - there.x, here.z - there.z)
        } ?: Double.POSITIVE_INFINITY
    }

    private fun place(
        fix: Fix,
        size: Double,
    ) = BayPoint.at(fix.lat, fix.lon, size * 0.036)

    /** The ring goes up toward the eye, so that it circles the boat on screen and no dock covers it. */
    private fun ring(
        fix: Fix,
        size: Double,
    ): Instance {
        val back = camera.back
        val up = RING_HEIGHT / back.y
        val at = BayPoint.at(fix.lat, fix.lon, RING_HEIGHT)
        return Instance(BayPack.RING, at.copy(x = at.x + back.x * up, z = at.z + back.z * up), size * 1.32 / 0.056, 0.0)
    }

    /** The boats, and the ring around the picked one. */
    fun instances(): List<Instance> =
        boats.flatMap { boat ->
            val fix = fix(boat)
            val size = length(boat, fix.fit, camera)
            listOfNotNull(
                ring(fix, size).takeIf { boat.id == picked },
                Instance(pack?.model(boat.name) ?: BayPack.FALLBACK, place(fix, size), size, -fix.bearing * PI / 180),
            )
        }

    /**
     * The shared card's view of a boat where it last reported, or at its
     * berth; null for one off the table or before the models have loaded.
     */
    fun shot(
        id: String,
        land: List<BayMesh>,
    ): BayShot? = pack?.let { pack -> boats.firstOrNull { it.id == id }?.let { shot(it, pack, land) } }

    private fun shot(
        boat: Vessel,
        pack: BayPack,
        land: List<BayMesh>,
    ): BayShot {
        val berth = berths[boat.id]
        val (lat, lon) = berth?.let { BayBerths.place(it, BERTH_FIT * 1000, docks) } ?: (boat.lat to boat.lon)
        val spot = BayPoint.at(lat, lon)
        val length = BayShot.length(BayShot.shore(spot, terminals), if (berth == null) CHANNEL_FIT else BERTH_FIT)
        val bearing = headings[boat.id] ?: 90.0
        val hull = Instance(pack.model(boat.name), spot.copy(y = length * 0.036), length, -bearing * PI / 180)
        return BayShot.of(hull, BayShot.stands(lat, lon, bearing), bearing, land)
    }

    /** The boat under a tap, or null: the nearest within a fingertip or half its length. */
    fun boatAt(
        x: Double,
        y: Double,
    ): String? =
        boats
            .mapNotNull { boat ->
                val fix = fix(boat)
                val size = length(boat, fix.fit, camera)
                val p = camera.project(place(fix, size))
                val distance = hypot(p.x - x, p.y - y)
                (boat.id to distance).takeIf { distance < max(22.0, size * camera.scale / 2) }
            }.minByOrNull { it.second }
            ?.first

    companion object {
        /** As long as a poll, so a boat under way never stops between reports. */
        const val GLIDE_TIME = 15.0

        /** A ferry's length, in the table's metres: 41 m. */
        const val TRUE_LENGTH = 0.00114

        /** The longest a boat is drawn in its channel: two thirds of the way between the water shuttle's docks. */
        const val CHANNEL_FIT = 0.0045

        /** The longest a boat is drawn beside a float: 65 m, clear of the next float at the Ferry Building. */
        const val BERTH_FIT = 0.0018
        const val MOVE_TIME = 0.6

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
