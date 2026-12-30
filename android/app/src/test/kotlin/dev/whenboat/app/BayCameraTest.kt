package dev.whenboat.app

import dev.whenboat.app.ui.bay.BayCamera
import dev.whenboat.app.ui.bay.BayGround
import dev.whenboat.app.ui.bay.BayMesh
import dev.whenboat.app.ui.bay.BayPack
import dev.whenboat.app.ui.bay.BayPoint
import dev.whenboat.app.ui.bay.BayScene
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * The 3D Bay's camera and the ground under it, with the cases `BayCameraTests` (Apple) and
 * web/test/bay-camera.test.ts also check.
 */
class BayCameraTest {
    private val places = listOf(BayPoint(0.2, 0.0, -0.65), BayPoint(-0.07, 0.0, 0.7), BayPoint(-0.39, 0.0, -0.17))
    private val start = BayPoint(0.1, 0.0, 0.2)

    private fun camera(
        width: Double = 390.0,
        height: Double = 700.0,
        list: Double = 0.0,
        sheet: Double = 0.0,
    ) = BayCamera(start, 0.3, 0.8, 40.0, width, height, sidebar = list, footer = sheet)

    private fun land(points: List<List<Double>>): BayGround {
        val vertices = points.flatMap { it + listOf(0.0, 1.0, 0.0, 0.0, 0.0, 0.0) }.map { it.toFloat() }
        return BayGround(listOf(BayMesh("bay", vertices.toFloatArray(), IntArray(0))))
    }

    /** A round hill 540 m high, its top at (0.1, 0.2) and its foot 1.8 km from there. */
    private val hill =
        land(
            (-20..40).flatMap { i ->
                (-20..60).map { j ->
                    val (x, z) = (i + 0.5) * 0.01 to (j + 0.5) * 0.01
                    listOf(x, max(0.0, 0.015 * (1 - hypot(x - 0.1, z - 0.2) / 0.05)), z)
                }
            },
        )

    private fun near(
        want: BayPoint,
        got: BayPoint,
        within: Double,
    ) {
        assertEquals(want.x, got.x, within)
        assertEquals(want.y, got.y, within)
        assertEquals(want.z, got.z, within)
    }

    @Test
    fun looksAtTheMiddleOfWhatIsLeft() {
        for ((c, x, y) in listOf(Triple(camera(sheet = 300.0), 195.0, 200.0), Triple(camera(1400.0, 800.0, list = 380.0), 890.0, 400.0))) {
            val middle = c.project(c.target)
            assertEquals(x, middle.x, 1e-6)
            assertEquals(y, middle.y, 1e-6)
            // A step to the right there is as many dp as it says.
            assertEquals(1e-4 * c.scale, c.project(c.target + c.right * 1e-4).x - middle.x, 1e-6)
            assertEquals(c.scale, c.scaleAt(c.target), 1e-6)
        }
    }

    @Test
    fun whatIsFarIsSmall() {
        val c = camera()
        val ahead = c.target + BayPoint(-sin(c.turn), 0.0, -cos(c.turn)) * 0.04
        assertTrue(c.scaleAt(ahead) < c.scale * 0.8)
        assertTrue(c.project(ahead).y < c.project(c.target).y)
        // Behind the camera there is nothing to see.
        val behind = c.project(c.eye + c.back)
        assertTrue(behind.x < -1000 && behind.y < -1000)
    }

    @Test
    fun framesEveryPlaceClearOfTheEdges() {
        for (view in listOf(camera(sheet = 300.0), camera(), camera(1400.0, 800.0, list = 380.0))) {
            val c = view.home(near = places)
            val spots = places.map(c::project)
            val (left, right) = spots.minOf { it.x } to spots.maxOf { it.x }
            val (top, bottom) = spots.minOf { it.y } to spots.maxOf { it.y }
            assertTrue(left > c.sidebar + 27 && right < c.width - 79)
            assertTrue(top > 71 && bottom < c.height - c.footer - 23)
            // One pair of edges is what keeps it from coming closer.
            assertTrue(min(c.width - c.sidebar - 108 - right + left, c.height - c.footer - 96 - bottom + top) < 1)
        }
    }

    @Test
    fun comesNoCloserToPlacesSideBySideThanItMay() {
        assertEquals(16.0, camera().home(near = listOf(start, BayPoint(0.1001, 0.0, 0.2))).zoom, 0.0)
    }

    @Test
    fun aHandKeepsWhatIsUnderIt() {
        val rising = camera().copy(land = hill).let { it.lookAt(it.standing(it.target)) }
        for (from in listOf(camera(), rising)) {
            val held = from.ground(120.0, 420.0)
            assertTrue(from.land == null || held.y > 0.001)

            fun at(
                c: BayCamera,
                x: Double,
                y: Double,
            ) = c.also {
                assertEquals(x, it.project(held).x, 1e-6)
                assertEquals(y, it.project(held).y, 1e-6)
            }
            val closer = at(from.zoomBy(1.7, 120.0, 420.0), 120.0, 420.0)
            val turned = at(closer.turnBy(0.4, 120.0, 420.0), 120.0, 420.0)
            val c = at(turned.pan(30.0, -50.0, 150.0, 370.0), 150.0, 370.0)
            assertEquals(0.7, c.turn, 1e-6)
            assertEquals(0.8, c.tilt, 1e-6)
            // It looks at the ground in the middle of the view.
            near(c.standing(c.target), c.target, 1e-6)
        }
    }

    @Test
    fun zoomingBesideAFollowedBoatKeepsTheTarget() {
        val c = camera().zoomBy(2.0)
        assertEquals(start, c.target)
        assertEquals(80.0, c.zoom, 0.0)
        assertEquals(start, c.turnBy(0.5).target)
        assertEquals(0.8, c.turnBy(0.5).turn, 1e-9)
    }

    @Test
    fun towardTheHorizonAFingerStillMovesTheMapALittle() {
        val c = camera().copy(tilt = BayCamera.MAX_TILT)
        val moved = c.pan(0.0, 10.0, 195.0, 20.0).target - c.target
        assertTrue(sqrt(moved.dot(moved)) < 5 * c.away)
    }

    @Test
    fun staysOverTheGround() {
        val close = camera().copy(land = hill).let { it.lookAt(it.standing(it.target)) }.zoomBy(100.0)
        assertEquals(BayCamera.MAX_ZOOM, close.zoom, 1e-6)
        val c = close.tiltBy(1.0)
        assertTrue(c.eye.y > c.groundUnder(c.eye) + BayCamera.OVER * 0.99)
        near(start.copy(y = c.target.y), c.target, 1e-6)
        assertTrue(c.near > 0 && c.near < c.away && c.far > c.away)
    }

    @Test
    fun theGroundIsTheLowestPointUnderWhatIsBuilt() {
        val ground = land(listOf(listOf(0.004, 0.002, 0.005), listOf(0.005, 0.009, 0.005), listOf(0.006, -0.01, 0.005)))
        assertEquals(0.002, ground.height(0.005, 0.005), 1e-8)
        assertEquals(0.001, ground.height(0.01, 0.005), 1e-8)
        assertEquals(0.0, ground.height(0.3, 0.3), 0.0)
    }

    @Test
    fun aRayThatHardlyGoesDownMeetsTheFirstHill() {
        val far = land(listOf(listOf(0.005, 0.02, -0.005))).hit(BayPoint(0.005, 0.01, 0.02), BayPoint(0.0, -0.0001, -1.0))
        assertEquals(0.02, far!!, 1e-4)
    }

    @Test
    fun theGroundStaysUnderTheFingerWhereTheZoomEnds() {
        var c = camera().copy(land = hill, zoom = BayCamera.MAX_ZOOM, tilt = 0.6)
        c = c.lookAt(c.standing(BayPoint(0.12, 0.0, 0.215)))
        repeat(8) {
            val held = c.ground(200.0, 300.0)
            c = c.pan(30.0, 40.0, 230.0, 340.0)
            assertEquals(230.0, c.project(held).x, 0.01)
            assertEquals(340.0, c.project(held).y, 0.01)
        }
    }

    @Test
    fun aPlaceGoneToBeforeTheLandLoadsStaysInTheMiddle() {
        val place = BayPoint(0.11, 0.0, 0.21)
        for (time in listOf(null, 0.0)) {
            val s = BayScene()
            s.resize { it.copy(width = 390.0, height = 700.0) }
            s.focusOn(place, time)
            s.use(BayPack.read(File("src/phone/assets/bay/bay.json").readText())!!, hill)
            if (time != null) s.tick(10.0)
            near(s.camera.standing(place), s.camera.target, 1e-9)
            assertTrue(s.camera.target.y > 0.005)
        }
    }
}
