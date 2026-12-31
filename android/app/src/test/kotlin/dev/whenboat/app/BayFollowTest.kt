package dev.whenboat.app

import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.ui.bay.BayPack
import dev.whenboat.app.ui.bay.BayPoint
import dev.whenboat.app.ui.bay.BayScene
import dev.whenboat.app.ui.bay.ScreenPoint
import dev.whenboat.core.engine.LiveOpening
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.math.hypot

/** How the map follows a picked boat (docs/design/studies/bay/README.md), with the cases `BayFollowTests` (Apple) also checks. */
class BayFollowTest {
    private val pack = BayPack.read(File("src/phone/assets/bay/bay.json").readText())!!
    private val start = BayPoint.at(37.85, -122.4)
    private val vela = boat("Vela", 37.8, -122.3)

    private fun boat(
        id: String,
        lat: Double = 37.85,
        lon: Double = -122.4,
        second: Int = 0,
    ) = Vessel(
        id = id,
        name = id,
        lat = lat,
        lon = lon,
        bearing = 0.0,
        state = "underway",
        observedAt = "2026-12-20T16:29:%02d-08:00".format(second),
    )

    private fun scene() =
        BayScene(pack = pack).apply {
            resize { it.copy(width = 400.0, height = 500.0) }
            update(emptyList(), listOf(boat("Argo"), vela), 0.0)
        }

    private fun BayScene.goTo(
        id: String,
        time: Double?,
    ) {
        pick(id, time)
        focus(time)
    }

    /** With the boat picked, and the map there. */
    private fun picked() =
        scene().apply {
            goTo("Argo", 0.0)
            tick(2.0)
        }

    private fun BayScene.isAt(p: BayPoint) = hypot(camera.target.x - p.x, camera.target.z - p.z) < 1e-9

    @Test
    fun aPickGlidesInAndTheBoatStaysInViewOnTheWay() {
        val s = scene()
        s.goTo("Argo", 0.0)
        var last = Double.POSITIVE_INFINITY
        for (i in 0..12) {
            s.tick(i / 10.0)
            val p = s.camera.project(start)
            val off = hypot(p.x - 200, p.y - 250)
            assertTrue(off <= last + 1e-6)
            last = off
        }
        assertFalse(s.moving)
        assertTrue(last < 1e-6 && s.camera.zoom > 24)
    }

    @Test
    fun theMapStaysOnTheBoatAsItGlides() {
        val s = picked()
        s.update(emptyList(), listOf(boat("Argo", 37.853, second = 15), vela), 10.0)
        s.tick(17.5)
        assertTrue(s.isAt(BayPoint.at(37.8515, -122.4)))
        s.tick(25.0)
        assertTrue(s.isAt(BayPoint.at(37.853, -122.4)))
        // Placed at once when nothing glides.
        s.update(emptyList(), listOf(boat("Argo", 37.856, second = 30)), null)
        assertTrue(s.isAt(BayPoint.at(37.856, -122.4)))
    }

    @Test
    fun zoomingTurningAndTiltingGoAroundTheBoat() {
        val s = picked()
        val from = s.camera
        s.zoomBy(1.5, 20.0, 40.0, moved = ScreenPoint(30.0, 10.0))
        s.turnBy(0.4, 390.0, 10.0)
        s.tiltBy(0.2)
        assertTrue(s.following && s.isAt(start))
        assertTrue(s.camera.zoom > from.zoom && s.camera.turn != from.turn && s.camera.tilt != from.tilt)
        // Without a boat they go around the fingers.
        s.drag(40.0, 0.0)
        val under = s.camera.ground(20.0, 40.0)
        s.zoomBy(1.5, 20.0, 40.0)
        assertFalse(s.following)
        val now = s.camera.ground(20.0, 40.0)
        assertEquals(under.x, now.x, 1e-9)
        assertEquals(under.z, now.z, 1e-9)
    }

    @Test
    fun aHandOnTheWayInZoomsWhileTheMapStillGetsToTheBoat() {
        val s = scene()
        s.goTo("Argo", 0.0)
        s.tick(0.4)
        s.zoomBy(2.0)
        val zoom = s.camera.zoom
        s.tick(0.5)
        assertTrue(s.moving)
        assertEquals(zoom, s.camera.zoom, 0.0)
        s.tick(2.0)
        assertFalse(s.moving)
        assertEquals(zoom, s.camera.zoom, 0.0)
        assertTrue(s.isAt(start))
    }

    @Test
    fun keptOnTheBoatADragTurnsTheMapAroundIt() {
        val s = picked()
        s.keep(true, 3.0)
        val from = s.camera
        s.drag(50.0, 20.0)
        assertTrue(s.following && s.isAt(start))
        assertTrue(s.camera.turn != from.turn && s.camera.tilt != from.tilt)
        // Off, a drag pans away; on again, the map comes back.
        s.keep(false, 3.0)
        s.drag(50.0, 0.0)
        assertFalse(s.following || s.isAt(start))
        s.keep(true, 4.0)
        s.tick(6.0)
        assertTrue(s.following && s.isAt(start))
        // Another boat keeps it on.
        s.goTo("Vela", 7.0)
        s.tick(9.0)
        assertTrue(s.pinned && s.isAt(BayPoint.at(37.8, -122.3)))
        s.pick(null)
        assertFalse(s.pinned || s.following)
        s.keep(true, 10.0)
        assertFalse(s.pinned)
    }

    @Test
    fun unselectingGoesBackToTheViewFromBeforeThePick() {
        val s = scene()
        val home = s.camera
        s.goTo("Argo", 0.0)
        s.tick(2.0)
        s.drag(90.0, 20.0)
        s.goTo("Vela", 3.0)
        s.tick(5.0)
        s.pick(null, 6.0)
        s.tick(6.5)
        assertTrue(s.moving)
        s.tick(8.0)
        assertFalse(s.moving)
        assertEquals(home, s.camera)
        // The opening view again: a new size frames it.
        s.resize { it.copy(height = 700.0) }
        assertEquals(s.camera.home(), s.camera)

        // A view of the rider's own is kept as it was.
        s.zoomBy(3.0)
        s.drag(40.0, 40.0)
        val own = s.camera
        s.goTo("Argo", null)
        s.pick(null)
        assertEquals(own, s.camera)
    }

    @Test
    fun aViewOfItsOwnHasNoWayBack() {
        val moves =
            listOf<BayScene.() -> Unit>(
                { reset(null) },
                { focusOn(BayPoint.at(37.8, -122.3), null) },
                { focusOn(listOf("Vela"), null) },
            )
        for (go in moves) {
            val s = picked()
            s.keep(true, 2.0)
            s.go()
            assertFalse(s.following || s.pinned)
            assertEquals("Argo", s.picked)
            val held = s.camera
            s.pick(null)
            assertEquals(held, s.camera)
        }
    }

    @Test
    fun aBoatThatLeavesTheReportLeavesTheMapWhereItIs() {
        val s = picked()
        s.keep(true, 2.0)
        val held = s.camera
        s.update(emptyList(), listOf(vela), 3.0)
        s.tick(5.0)
        assertNull(s.picked)
        assertFalse(s.pinned)
        assertEquals(held, s.camera)
    }

    @Test
    fun aBoatThatComesBackIsPickedAgainWithTheMapWhereItIs() {
        val s = picked()
        s.update(emptyList(), listOf(vela), 3.0)
        val held = s.camera
        s.update(emptyList(), listOf(boat("Argo"), vela), 4.0)
        s.pick("Argo")
        s.tick(9.0)
        assertEquals("Argo", s.picked)
        assertFalse(s.following)
        assertEquals(held, s.camera)
    }

    @Test
    fun theNextVisitOpensNearTheRiderUnlessTheViewIsKeptOnTheBoat() {
        val docks = listOf(LiveTerminal("oakland", "Oakland", 37.795, -122.28))
        val rider = BayPoint.at(37.8044, -122.2712)
        val oakland = LiveOpening(docks = listOf("oakland"), lat = 37.7949, lon = -122.2797, reachKm = 2.0)
        for (kept in listOf(false, true)) {
            val s = picked()
            s.update(docks, s.boats, 2.0)
            if (kept) s.keep(true, 2.0)
            val held = s.camera
            s.leave(closed = true)
            s.open(oakland, rider, null)
            assertEquals(kept, s.following)
            assertEquals(kept, held == s.camera)
            s.pick(null)
            assertEquals(s.camera.home(near = listOf(BayPoint.at(37.795, -122.28), rider)), s.camera)
        }
    }
}
