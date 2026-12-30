package dev.whenboat.app

import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselTrip
import dev.whenboat.app.ui.bay.BayBerth
import dev.whenboat.app.ui.bay.BayBerths
import dev.whenboat.app.ui.bay.BayCamera
import dev.whenboat.app.ui.bay.BayCity
import dev.whenboat.app.ui.bay.BayCourse
import dev.whenboat.app.ui.bay.BayFrame
import dev.whenboat.app.ui.bay.BayHome
import dev.whenboat.app.ui.bay.BayLabel
import dev.whenboat.app.ui.bay.BayMesh
import dev.whenboat.app.ui.bay.BayPack
import dev.whenboat.app.ui.bay.BayPoint
import dev.whenboat.app.ui.bay.BayRect
import dev.whenboat.app.ui.bay.BayScene
import dev.whenboat.app.ui.bay.BayStore
import dev.whenboat.app.ui.bay.ScreenPoint
import dev.whenboat.app.ui.bay.callouts
import dev.whenboat.app.ui.bay.labels
import dev.whenboat.core.engine.LiveOpening
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.File
import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/** The tabletop Bay's rules, with the numbers `BayTests` (Apple) also checks. */
class BaySceneTest {
    /** The models the app bundles, and their index. */
    private val models = File("src/phone/assets/bay")
    private val pack = BayPack.read(File(models, "bay.json").readText())!!

    private fun boat(
        id: String,
        lat: Double = 37.89,
        lon: Double = -122.35,
        bearing: Double? = 0.0,
        state: String = "underway",
        second: Int = 0,
    ) = Vessel(
        id = id,
        name = id,
        lat = lat,
        lon = lon,
        bearing = bearing,
        state = state,
        observedAt = "2026-12-20T16:29:%02d-08:00".format(second),
    )

    private fun scene(
        vararg boats: Vessel,
        terminals: List<LiveTerminal> = emptyList(),
    ) = BayScene(pack = pack).apply {
        camera = view
        update(terminals, boats.toList(), null)
    }

    private val view = BayCamera(width = 400.0, height = 500.0)

    private fun near(
        x: Double,
        y: Double,
        p: ScreenPoint,
    ) {
        assertEquals(x, p.x, 1e-6)
        assertEquals(y, p.y, 1e-6)
    }

    @Test
    fun projectionPutsNorthUpAndEastRight() {
        val p = BayPoint.at(37.99, -122.25)
        assertEquals(0.244, p.x, 1e-9)
        assertEquals(-0.309, p.z, 1e-9)
        val c = view.copy(turn = 0.0)
        near(200.0, 250.0, c.project(BayPoint(0.0, 0.0, 0.0)))
        assertTrue(c.project(p).x > 200 && c.project(p).y < 250)
        // 0.71 × 500 / 400 is more than 0.82, so the width sets the frame.
        assertEquals(500 / (2 * 0.8875), c.scale, 1e-9)
    }

    @Test
    fun theListMovesTheCentre() {
        near(700.0, 400.0, BayCamera(width = 1000.0, height = 800.0, sidebar = 400.0).project(BayPoint(0.0, 0.0, 0.0)))
    }

    @Test
    fun aGestureKeepsThePlaceUnderTheFingers() {
        val c = view.copy(zoom = 5.0)
        val held = c.ground(120.0, 200.0)
        near(120.0, 200.0, c.project(held))
        val moved = c.zoomBy(1.5, 120.0, 200.0).turnBy(0.3, 120.0, 200.0)
        near(120.0, 200.0, moved.project(held))
        near(135.0, 175.0, moved.pan(15.0, -25.0, 135.0, 175.0).project(held))
    }

    private val docks =
        listOf(
            LiveTerminal("oakland", "Oakland", 37.7949, -122.2797),
            LiveTerminal("vallejo", "Vallejo", 38.1, -122.2625),
        )
    private val rider = BayPoint.at(37.8044, -122.2712)
    private val toOakland = LiveOpening(listOf("oakland"), 37.7949, -122.2797, 2.0)

    @Test
    fun theMapOpensOnTheRiderAndTheirDock() {
        val s = scene(terminals = docks)
        val whole = s.camera.home()
        s.open(toOakland, rider, null)
        assertTrue(s.camera.zoom > 1.65 && s.camera.zoom <= 16)
        for (place in listOf(rider, BayPoint.at(37.7949, -122.2797))) {
            val p = s.camera.project(place)
            // Clear of the zoom buttons on the right.
            assertTrue(p.x in 27.9..320.1 && p.y in 71.9..476.1)
        }
        // At the dock itself, no closer than the streets around it.
        s.open(toOakland, BayPoint.at(37.7949, -122.2797), null)
        assertEquals(16.0, s.camera.zoom, 0.0)
        // With the rider too far from every dock, or off the table, the whole bay.
        s.open(null, rider, null)
        assertEquals(whole, s.camera)
        s.open(toOakland, BayPoint.at(37.3, -121.9), null)
        assertEquals(whole, s.camera)
        // It is framed again in a new viewport, and the tab's close drops it.
        s.open(toOakland, rider, null)
        s.resize { it.copy(height = 700.0) }
        assertTrue(s.camera.zoom > 1.65)
        s.me = rider
        s.leave(closed = true)
        assertNull(s.me)
        assertTrue(s.camera.zoom <= 1.65)
    }

    @Test
    fun theOpeningNeverTakesTheMapFromTheRider() {
        val s = scene(boat("Argo", 37.8, -122.3), terminals = docks)
        s.open(toOakland, rider, null)
        // A pick zooms in as from the whole bay.
        s.pick("Argo")
        s.focus(null)
        assertTrue(s.camera.zoom > 24)
        s.drag(5.0, 0.0)
        val held = s.camera
        s.open(toOakland, rider, null)
        assertEquals(held, s.camera)
        // `Whole bay` stays until the tab opens again.
        s.reset(null)
        s.open(toOakland, rider, null)
        assertEquals(s.camera.home(), s.camera)
        s.leave(closed = false)
        s.open(toOakland, rider, null)
        assertEquals(s.camera.home(), s.camera)
        s.leave(closed = true)
        s.open(toOakland, rider, null)
        assertTrue(s.camera != s.camera.home())
    }

    @Test
    fun aMapTheRiderMovedOpensNearThemOnTheNextVisit() {
        val s = scene(boat("Argo", 37.8, -122.3), terminals = docks)
        s.open(toOakland, rider, null)
        val near = s.camera
        for (theirs in listOf<() -> Unit>({ s.drag(0.0, 0.0) }, { s.focusOn(rider, null) }, {
            s.pick("Argo")
            s.focus(null)
        })) {
            theirs()
            val held = s.camera
            // Location off and on again in one visit.
            s.leave(closed = false)
            s.open(toOakland, rider, null)
            assertEquals(held, s.camera)
            // Too far from every dock on the next visit: their view stays.
            s.leave(closed = true)
            s.open(null, rider, null)
            assertEquals(held, s.camera)
            s.open(toOakland, rider, null)
            assertEquals(near, s.camera)
        }
    }

    @Test
    fun aClockwiseTwistTurnsTheTableClockwise() {
        val north = BayPoint(0.0, 0.0, -0.3)
        assertTrue(
            view
                .copy(turn = 0.0)
                .turnBy(0.2, 200.0, 250.0)
                .project(north)
                .x > 200,
        )
    }

    @Test
    fun limits() {
        assertEquals(1536.0, view.zoomBy(10_000.0).zoom, 0.0)
        assertEquals(0.75, view.zoomBy(0.00001).zoom, 0.0)
        assertEquals(BayCamera.MAX_TILT, view.tiltBy(9.0).tilt, 0.0)
        assertEquals(0.0, view.tiltBy(-9.0).tilt, 0.0)
        val south = view.pan(-100_000.0, -100_000.0).target
        assertEquals(BayPoint(0.56, 0.0, 0.895), south)
        assertFalse(south.onTable)
    }

    @Test
    fun boatsOffTheTableAreLeftOut() {
        assertEquals(listOf("Karl"), scene(boat("Karl"), boat("Argo", lon = -122.6), boat("Vela", lat = 38.2)).boats.map { it.id })
    }

    @Test
    fun aBoatGlidesToItsNextReportAndStopsThere() {
        val s = scene(boat("Karl", bearing = 350.0))
        s.update(emptyList(), listOf(boat("Karl", lat = 37.892, bearing = 10.0, second = 15)), 100.0)
        assertTrue(s.moving)
        assertEquals(37.89, s.fix(s.boats[0]).lat, 0.0)
        s.tick(101.5)
        // It moves at a steady speed, and turns onto its new course early.
        assertEquals(37.8902, s.fix(s.boats[0]).lat, 1e-9)
        assertEquals(0.0, s.fix(s.boats[0]).bearing.IEEErem(360.0), 1e-6)
        s.tick(107.5)
        assertEquals(37.891, s.fix(s.boats[0]).lat, 1e-9)
        assertEquals(10.0, s.fix(s.boats[0]).bearing, 1e-6)
        s.tick(115.1)
        assertFalse(s.moving)
        assertEquals(BayScene.Fix(37.892, -122.35, 10.0), s.fix(s.boats[0]))
        s.tick(120.0)
        assertEquals(37.892, s.fix(s.boats[0]).lat, 0.0)
    }

    @Test
    fun aNewReportDuringAGlideGoesOnFromWhereTheBoatIsDrawn() {
        val s = scene(boat("Karl"), boat("Vela", lat = 37.8))
        s.update(emptyList(), listOf(boat("Karl", lat = 37.892, second = 15), boat("Vela", lat = 37.802, second = 15)), 100.0)
        s.tick(107.5)
        // Karl has a newer report; Vela has not, and finishes its glide.
        s.update(emptyList(), listOf(boat("Karl", lat = 37.894, second = 25), boat("Vela", lat = 37.802, second = 15)), 107.5)
        assertEquals(37.891, s.fix(s.boats[0]).lat, 1e-9)
        assertEquals(37.801, s.fix(s.boats[1]).lat, 1e-9)
        s.tick(115.1)
        assertTrue(s.moving)
        assertEquals(37.802, s.fix(s.boats[1]).lat, 0.0)
        s.tick(122.6)
        assertFalse(s.moving)
        assertEquals(37.894, s.fix(s.boats[0]).lat, 0.0)
    }

    @Test
    fun onlyAShortStepGlides() {
        val from = boat("Karl")
        assertTrue(BayScene.glides(from, boat("Karl", lat = 37.892, second = 15)))
        // The same report again, a drift at the dock, a jump and a gap over a minute.
        assertFalse(BayScene.glides(from, boat("Karl", lat = 37.892)))
        assertFalse(BayScene.glides(from, boat("Karl", lat = 37.89001, second = 15)))
        assertFalse(BayScene.glides(from, boat("Karl", lat = 37.91, second = 15)))
        assertFalse(BayScene.glides(from, boat("Karl", lat = 37.892).copy(observedAt = "2026-12-20T16:30:01-08:00")))
        assertFalse(BayScene.glides(boat("Karl", state = "docked"), boat("Karl", lat = 37.892, state = "docked", second = 15)))
    }

    @Test
    fun aDockedBoatLiesTheSameWayWhicheverLoadsFirst() {
        val there =
            boat("Woodstock", lat = 37.79377, lon = -122.27797, bearing = null, state = "docked").copy(at = "jack-london-water-shuttle")
        val late =
            BayScene().apply {
                camera = view
                update(emptyList(), listOf(there), null)
                use(this@BaySceneTest.pack)
            }
        assertEquals(scene(there).instances(), late.instances())
    }

    @Test
    fun aBoatUnderwayKeepsTheWayItMovedWhenTheModelsLoad() {
        val from = boat("Karl", bearing = null)
        val to = boat("Karl", lat = 37.892, bearing = null, second = 15)
        val late =
            BayScene().apply {
                camera = view
                update(emptyList(), listOf(from), null)
                update(emptyList(), listOf(to), null)
                use(this@BaySceneTest.pack)
            }
        val early = scene(from).apply { update(emptyList(), listOf(to), null) }
        assertEquals(early.instances(), late.instances())
        assertNotEquals(scene(to).instances(), late.instances())
    }

    @Test
    fun withoutMotionOrAfterAPauseABoatIsPlacedAtOnce() {
        val next = listOf(boat("Karl", lat = 37.892, second = 15))
        val still = scene(boat("Karl")).apply { update(emptyList(), next, null) }
        assertFalse(still.moving)
        assertEquals(37.892, still.fix(still.boats[0]).lat, 0.0)
        val back = scene(boat("Karl"))
        back.pause()
        back.update(emptyList(), next, 100.0)
        assertFalse(back.moving)
        assertEquals(37.892, back.fix(back.boats[0]).lat, 0.0)
    }

    @Test
    fun turningMotionOffStopsWhatIsMoving() {
        val s = scene(boat("Karl"))
        s.pick("Karl")
        s.update(emptyList(), listOf(boat("Karl", lat = 37.892, second = 15)), 100.0)
        s.focus(100.0)
        s.tick(100.3)
        s.calm(camera = false)
        assertEquals(37.892, s.fix(s.boats[0]).lat, 0.0)
        assertTrue(s.moving && s.camera.zoom < 24)
        s.calm(camera = true)
        assertFalse(s.moving)
        assertEquals(64.0, s.drawn(s.boats[0]).second, 0.01)
        assertEquals(BayPoint.at(37.892, -122.35), s.camera.target)
    }

    @Test
    fun aBoatPointsWhereItGoes() {
        val s = scene(boat("Argo", bearing = 90.0), boat("Karl", bearing = null))
        val i = s.instances()
        assertEquals(listOf("hydrus", "karl"), i.map { it.model })
        assertEquals(-PI / 2, i[0].turn, 1e-9)
        // With no course and no berth near, east; spinning the map never turns a boat.
        assertEquals(-PI / 2, i[1].turn, 1e-9)
        s.camera = s.camera.copy(turn = s.camera.turn + 1)
        assertEquals(i.map { it.turn }, s.instances().map { it.turn })
    }

    @Test
    fun aBoatWithNoBearingLiesAlongItsBerthOrTheWayItMoved() {
        val docks = listOf(LiveTerminal("oakland", "Oakland", 37.795, -122.28))
        val still = boat("Karl", bearing = null, second = 15)
        val docked = still.copy(state = "docked", at = "oakland")
        assertEquals(26.0, BayCourse.of(docked, null, null, docks, pack.headings), 0.0)
        // It turns as little as it can from the way it came in.
        assertEquals(26.0, BayCourse.of(docked, null, 100.0, docks, pack.headings), 0.0)
        assertEquals(206.0, BayCourse.of(docked, null, 200.0, docks, pack.headings), 0.0)
        // A report's bearing doesn't turn a docked boat.
        assertEquals(26.0, BayCourse.of(docked.copy(bearing = 300.0), null, null, docks, pack.headings), 0.0)
        // Under way with no bearing: east, by the last two reports; then held while it is still.
        assertEquals(90.0, BayCourse.of(still, boat("Karl", lon = -122.351, bearing = null), 26.0, docks, pack.headings), 1e-9)
        assertEquals(26.0, BayCourse.of(still, boat("Karl"), 26.0, docks, pack.headings), 0.0)
        // Stopped by a dock it isn't reported at.
        assertEquals(26.0, BayCourse.of(still.copy(lat = 37.796, lon = -122.28, state = "stopped"), null, null, docks, pack.headings), 0.0)
    }

    @Test
    fun aDockedBoatIsItsOwnSizeAtEveryZoom() {
        // Argo is 41 m long and Woodstock 13.7 m; the table is 36 km to the metre, and boats are 1.35 times that.
        val argo = boat("Argo", lat = 38.10139, lon = -122.26899, state = "docked").copy(at = "mare-island") to 41.0
        val shuttle = boat("Woodstock", lat = 37.79407, lon = -122.27781, state = "docked").copy(at = "jack-london-water-shuttle") to 13.7
        for ((there, metres) in listOf(argo, shuttle)) {
            val s = scene(there)
            for (zoom in listOf(1.0, 4.0, 24.0, 128.0, 1536.0)) {
                s.camera = s.camera.copy(zoom = zoom)
                assertEquals("${there.name} $zoom", metres * 1.35 / 36_000, s.instances()[0].scale, 1e-9)
            }
        }
    }

    @Test
    fun aPickAtADockGoesInClose() {
        val docked = scene(boat("Argo", lat = 38.10139, lon = -122.26899, state = "docked").copy(at = "mare-island"))
        // Boats side by side in open water too.
        for (s in listOf(docked, scene(boat("Argo"), boat("Karl", lat = 37.89018)))) {
            s.pick("Argo")
            s.focus(null)
            assertEquals(110.0, s.drawn(s.boats[0]).second, 0.01)
        }
    }

    @Test
    fun thePickedBoatIsRingedAndNeighborsShrink() {
        // About 9 m apart, in open water.
        val s = scene(boat("Argo"), boat("Karl", lat = 37.89008), boat("Vela", lat = 37.7))
        val least = 12 / s.camera.scale
        assertEquals(least, s.instances()[0].scale, 1e-9)
        assertEquals(18.0, s.drawn(s.boats[2]).second, 1e-9)
        s.pick("Argo")
        val i = s.instances()
        assertEquals(listOf("selection", "hydrus", "karl", "pyxis"), i.map { it.model })
        assertEquals(least, i[1].scale, 1e-9)
        assertEquals(30 / s.camera.scale / 0.056, i[0].scale, 1e-9)
        // The ring goes under every boat, not only its own.
        s.pick("Vela")
        assertEquals(listOf("selection", "hydrus", "karl", "pyxis"), s.instances().map { it.model })
    }

    @Test
    fun aBoatInOpenWaterIsBigEnoughToSeeAndItsOwnSizeCloseIn() {
        val s = scene(boat("Argo", lat = 37.79306, lon = -122.27809))
        val alameda = BayPoint.at(37.79195, -122.27845)
        val oakland = BayPoint.at(37.79417, -122.27773)
        val channel = hypot(alameda.x - oakland.x, alameda.z - oakland.z)
        for (zoom in listOf(10.0, 16.0, 24.0, 48.0, 128.0, 1536.0)) {
            s.camera = s.camera.copy(zoom = zoom)
            assertTrue("$zoom", s.instances()[0].scale < channel)
        }
        assertEquals(41 * 1.35 / 36_000, s.instances()[0].scale, 1e-9)
        s.camera = s.camera.lookAt(BayPoint.at(37.79306, -122.27809))
        for (zoom in listOf(1.0, 4.0, 8.0, 12.0)) {
            s.camera = s.camera.copy(zoom = zoom)
            assertEquals("$zoom", 18.0, s.drawn(s.boats[0]).second, 1e-9)
        }
    }

    @Test
    fun aBoatAtADockLiesOnTheWaterBesideItsFloat() {
        val there = boat("Intintoli", lat = 38.10139, lon = -122.26899, state = "docked").copy(at = "mare-island")
        val s = scene(there)
        s.camera = s.camera.copy(zoom = 96.0)
        val i = s.instances()[0]
        val float = pack.docks.indexOfFirst { it.at == "mare-island" }
        val (lat, lon) = BayBerths.place(BayBerth(float = float, side = -1, row = 0), pack.hull("Intintoli"), pack.docks)
        val at = BayPoint.at(lat, lon)
        assertEquals(at.x, i.position.x, 1e-9)
        assertEquals(at.z, i.position.z, 1e-9)
        assertEquals(i.scale * 0.036, i.position.y, 1e-9)
        // Along the float's 141.6 degrees, whatever it reported.
        assertEquals(141.6, s.fix(there).bearing % 180, 1e-9)
        // The picked one's ring still circles it on screen.
        s.pick("Intintoli")
        val (ring, hull) = s.instances().map { it.position }
        val a = s.camera.project(ring)
        val b = s.camera.project(hull.copy(y = 0.0))
        assertEquals(b.x, a.x, 1e-6)
        assertEquals(b.y, a.y, 1e-6)
    }

    @Test
    fun twoBoatsAtOneDockLieApart() {
        val gate = "sf-ferry-building"
        val s =
            scene(
                boat("Argo", lat = 37.79487, lon = -122.39104, state = "docked").copy(at = gate),
                boat("Vela", lat = 37.79487, lon = -122.39104, state = "docked").copy(at = gate),
            )
        s.camera = s.camera.copy(zoom = 96.0)
        val (a, b) = s.instances()
        assertTrue(hypot(a.position.x - b.position.x, a.position.z - b.position.z) > 0.3 * a.scale)
    }

    @Test
    fun aBoatGlidesIntoItsBerthHoweverShortTheStep() {
        val coming = boat("Argo", lat = 38.10139, lon = -122.26899)
        assertTrue(BayScene.glides(coming, boat("Argo", lat = 38.10139, lon = -122.26899, state = "docked", second = 15)))
        assertFalse(BayScene.glides(coming, boat("Argo", lat = 38.10139, lon = -122.26899, second = 15)))
    }

    @Test
    fun aTapFindsTheNearestBoatWithinAFingertip() {
        val s = scene(boat("Argo"), boat("Vela", lat = 37.7))
        val p = s.camera.project(BayPoint.at(37.89, -122.35))
        assertEquals("Argo", s.boatAt(p.x + 15, p.y))
        assertNull(s.boatAt(p.x + 40, p.y))
    }

    @Test
    fun aPickZoomsInFromTheWholeBayAndKeepsACloserZoom() {
        val s = scene(boat("Argo", lat = 37.8, lon = -122.3))
        s.pick("Argo")
        s.focus(null)
        assertTrue(s.camera.zoom > 24)
        assertEquals(64.0, s.drawn(s.boats[0]).second, 0.01)
        assertEquals(BayPoint.at(37.8, -122.3), s.camera.target)
        s.camera = s.camera.copy(zoom = 26.0)
        s.focus(null)
        assertEquals(26.0, s.camera.zoom, 0.0)
        s.reset(5.0)
        s.tick(5.3)
        assertTrue(s.moving && s.camera.zoom < 26)
        s.tick(6.2)
        assertFalse(s.moving)
        assertEquals(view.home(), s.camera)
    }

    @Test
    fun theEstuaryOpensOnBothDocksAndGoesBackToThem() {
        val docks =
            listOf(
                LiveTerminal("alameda-bohol-circle", "Alameda", 37.79195, -122.27845),
                LiveTerminal("jack-london-water-shuttle", "Jack London Square", 37.79417, -122.27773),
            )
        val s = BayScene(BayHome.Estuary, pack)
        s.camera = s.camera.copy(width = 400.0, height = 500.0)
        s.update(docks, listOf(boat("Woodstock", lat = 37.792, lon = -122.27846)), null)
        val opening = s.camera
        for (d in docks) {
            val p = s.camera.project(BayPoint.at(d.lat, d.lon))
            assertTrue(p.x in 140.0..260.0 && p.y in 190.0..310.0)
        }
        assertEquals(listOf("Alameda", "Jack London Square"), names(s).map { it.text })
        // A pick there centres the boat and keeps the zoom.
        s.pick("Woodstock")
        s.focus(null)
        assertEquals(24.0, s.camera.zoom, 0.0)
        assertTrue(s.camera.target != opening.target)
        s.camera = s.camera.copy(zoom = 1.0)
        assertTrue(names(s).any { it.text == "Alameda" || it.text == "Jack London Square" })
        s.reset(null)
        assertEquals(opening, s.camera)
    }

    @Test
    fun aPanLetsGoOfTheBoatAndAPollLeavesTheMapAlone() {
        val s = scene(boat("Argo", lat = 37.8))
        s.pick("Argo")
        s.focus(0.0)
        s.tick(0.3)
        s.drag(30.0, 0.0)
        assertFalse(s.following)
        val held = s.camera
        s.tick(2.0)
        s.update(emptyList(), listOf(boat("Argo", lat = 37.802, second = 15)), 3.0)
        assertEquals(held, s.camera)
        assertEquals("Argo", s.picked)
        s.update(emptyList(), emptyList(), 4.0)
        assertNull(s.picked)
    }

    @Test
    fun detailsAppearOnTheWayIn() {
        val s = scene()
        assertEquals(setOf("blocks", "buildings", "trees"), BayFrame.of(s).hidden)
        s.camera = s.camera.copy(zoom = 5.0)
        assertEquals(setOf("trees"), BayFrame.of(s).hidden)
    }

    private val terminals =
        listOf(
            LiveTerminal("sf-ferry-building", "San Francisco", 37.7955, -122.3917),
            LiveTerminal("vallejo", "Vallejo", 38.1, -122.2625),
            LiveTerminal("oakland", "Oakland", 37.7949, -122.2797),
            LiveTerminal("richmond", "Richmond", 37.9095, -122.3594),
            LiveTerminal("main-street-alameda", "Main Street Alameda", 37.7905, -122.2945),
        )

    private fun names(
        s: BayScene,
        controls: List<BayRect> = emptyList(),
    ) = s.labels(mapOf("oracle-park" to "Oracle Park", "pier-48" to "Pier 48"), controls) { it.length * 6.0 }

    @Test
    fun theWholeBayNamesFourPlaces() {
        val l = names(scene(terminals = terminals))
        assertEquals(listOf("San Francisco", "Vallejo", "Oakland", "Richmond"), l.map { it.text })
        l.forEachIndexed { i, a ->
            assertTrue(a.rect.x > 0 && a.rect.right < 400)
            assertTrue(l.drop(i + 1).none { it.rect.overlaps(a.rect) })
        }
    }

    @Test
    fun aPickedBoatsStopsComeFirstAndNamesStayOffTheControls() {
        val karl = boat("Karl", lat = 37.793, lon = -122.285).copy(trip = VesselTrip(from = "main-street-alameda", to = "oakland"))
        val s = scene(karl, terminals = terminals)
        s.pick("Karl")
        s.focus(null)
        // From here both docks are in view.
        s.camera = s.camera.copy(zoom = 24.0)
        val l = names(s)
        assertEquals(listOf("Oakland", "Main Street Alameda"), l.filter { it.kind == BayLabel.Kind.Stop }.map { it.text })
        assertEquals("Karl", l.last { it.kind == BayLabel.Kind.Boat }.text)
        assertTrue(names(s, listOf(BayRect(0.0, 0.0, 400.0, 500.0))).isEmpty())
    }

    @Test
    fun aNamesLineStartsClearOfABoatOverItsPlace() {
        // The boat lies off its dock, towards the name.
        val s = scene(boat("Karl", lat = 37.7952, lon = -122.2797), terminals = terminals)
        s.camera = s.camera.lookAt(BayPoint.at(37.7949, -122.2797)).copy(zoom = 16.0)
        val karl = s.instances().first()
        val c = s.camera.project(karl.position)
        val radius = max(10.0, karl.scale * 0.5 * s.camera.scale) + 3
        val start = names(s).first { it.text == "Oakland" }.line!!.first
        assertEquals(radius, hypot(start.x - c.x, start.y - c.y), 1e-6)
    }

    private fun callouts(
        s: BayScene,
        controls: List<BayRect> = emptyList(),
    ) = s.callouts(names(s, controls), controls) { it.length * 6.0 }

    @Test
    fun smallBoatsHaveCalloutsAndThoseAtOneDockShareACount() {
        val argo = boat("Argo", lat = 38.10139, lon = -122.26899, state = "docked").copy(at = "mare-island")
        val lyra = argo.copy(id = "Lyra", name = "Lyra")
        val s = scene(argo, boat("Karl", lat = 37.85, lon = -122.40), lyra, terminals = terminals)
        val c = callouts(s)
        assertEquals(listOf("Karl", "2"), c.map { it.text })
        assertEquals(listOf(listOf("Karl"), listOf("Argo", "Lyra")), c.map { it.boats })
        assertEquals(listOf(false, true), c.map { it.dot })
        val rects = c.mapNotNull { it.rect }
        assertEquals(2, rects.size)
        assertTrue(names(s).none { l -> rects.any { it.overlaps(l.rect) } })
        // With no room for words, only the dot is left.
        assertTrue(callouts(s, listOf(BayRect(0.0, 0.0, 400.0, 500.0))).all { it.rect == null })
        s.focusOn(listOf("Argo", "Lyra"), null)
        assertEquals(48.0, s.camera.zoom, 0.0)
        s.pick("Karl")
        s.camera = view
        assertEquals(listOf("2"), callouts(s).map { it.text })
        // Two stopped by neighboring docks, with no terminal reported, don't share one.
        val apart =
            scene(
                boat("Argo", lat = 37.792309, lon = -122.278663, state = "stopped"),
                boat("Lyra", lat = 37.793768, lon = -122.277968, state = "stopped"),
            )
        assertEquals(listOf(1, 1), callouts(apart).map { it.boats.size })
    }

    @Test
    fun eventLandingsAreNamedCloseInUnlessTheFeedHasThem() {
        val s = scene(terminals = terminals)
        s.camera = s.camera.lookAt(BayPoint.at(37.777, -122.3866)).copy(zoom = 8.0)
        assertTrue(names(s).none { it.kind == BayLabel.Kind.Event })
        s.camera = s.camera.copy(zoom = 16.0)
        assertEquals(listOf("Oracle Park", "Pier 48"), names(s).filter { it.kind == BayLabel.Kind.Event }.map { it.text })
        s.update(listOf(LiveTerminal("pier-48", "Pier 48 Ferry", 37.7751, -122.3865)), emptyList(), null)
        assertEquals(listOf("Pier 48 Ferry", "Oracle Park"), names(s).map { it.text })
    }

    @Test
    fun everyModelReads() {
        val models = BayStore({ File(models, it).takeIf(File::exists)?.readBytes() }, File("none")).load()!!
        val city = models.pack.city!!
        val whole = setOf("bay", "blocks", "buildings", "trees", "bridge")
        assertEquals(whole, models.land.map { it.name.substringBefore(' ') }.toSet())
        assertEquals(whole, models.land.map { it.name }.toSet() intersect whole)
        assertEquals(city.land.size, models.land.size)
        val block = city.blocks[0]
        val tile = block.tiles[0]
        val pieces = listOf(BayCity.Piece(block.file, 0), BayCity.Piece(block.file, tile.far))
        val read = (pieces + city.bridge.indices.map { BayCity.Piece(BayCity.BRIDGE, it) }).map { models.kept.piece(it)!! }
        assertEquals(listOf(block.triangles * 3, tile.triangles[0] * 3), read.take(2).map { it.indices.size })
        // The land can be read again, the same.
        assertEquals(
            models.land.map { it.name to it.indices.size },
            models.kept
                .land()
                .map { it.name to it.indices.size }
                .toList(),
        )
        // Normals and colors are packed. They come back as unit vectors and fractions.
        for (part in models.land + read) {
            val v = part.vertices
            for (i in v.indices step BayMesh.FLOATS_PER_VERTEX) {
                val length = v[i + 3] * v[i + 3] + v[i + 4] * v[i + 4] + v[i + 5] * v[i + 5]
                if (abs(length - 1) > 0.05f || (6..8).any { v[i + it] !in 0f..1f }) fail("${part.name} at $i")
            }
        }
        val files = city.blocks.map { it.file } + BayCity.BRIDGE + models.pack.land
        assertEquals(models.pack.files.keys, models.fleet.keys + files)
    }

    @Test
    fun aDamagedModelIsRefused() {
        val good = File(models, "selection.glb").readBytes()
        assertNull(BayMesh.read(ByteArray(0)))
        assertNull(BayMesh.read(good.copyOf(good.size / 2)))
        assertNull(BayMesh.read(ByteArray(200) { 7 }))
    }

    @Test
    fun theWholeBayIsFramedAroundTheTerminals() {
        for ((width, height, footer) in listOf(Triple(393.0, 760.0, 320.0), Triple(320.0, 520.0, 220.0), Triple(834.0, 1100.0, 0.0))) {
            val s = BayScene(pack = pack)
            s.resize { it.copy(width = width, height = height, footer = footer) }
            assertTrue(s.camera.zoom > 1 && s.camera.zoom <= 1.65)
            for (place in BayCamera.CORNERS) {
                val p = s.camera.project(place)
                assertTrue(p.x in 27.9..width - 27.9)
                assertTrue(p.y in 71.9..height - footer - 23.9)
            }
            // A hand on the map keeps the view when the viewport changes.
            s.zoomBy(1.0)
            s.camera = s.camera.copy(zoom = 5.0)
            s.resize { it.copy(height = height + 40) }
            assertEquals(5.0, s.camera.zoom, 0.0)
        }
    }

    @Test
    fun theRiderIsCentredCloseEnoughToSeeTheStreets() {
        val s = scene()
        val me = BayPoint.at(37.79, -122.29)
        s.focusOn(me, null)
        assertEquals(me, s.camera.target)
        assertEquals(16.0, s.camera.zoom, 0.0)
        s.camera = s.camera.copy(zoom = 40.0)
        s.focusOn(me, null)
        assertEquals(40.0, s.camera.zoom, 0.0)
    }

    /** What the list covers below moves the middle up, and how far it reaches now changes nothing on the table. */
    @Test
    fun theMapIsFramedAboveTheListAndStaysAsItMoves() {
        val framed = view.copy(height = 800.0, footer = 300.0)
        assertEquals(view.project(BayPoint(0.1, 0.0, 0.2)), framed.project(BayPoint(0.1, 0.0, 0.2)))
        assertEquals(framed.project(framed.target), framed.copy(cover = 150.0).project(framed.target))
    }
}
