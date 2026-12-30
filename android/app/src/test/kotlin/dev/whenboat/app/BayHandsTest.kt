package dev.whenboat.app

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.bay.BayCallout
import dev.whenboat.app.ui.bay.BayCamera
import dev.whenboat.app.ui.bay.BayGround
import dev.whenboat.app.ui.bay.BayKept
import dev.whenboat.app.ui.bay.BayModels
import dev.whenboat.app.ui.bay.BayPack
import dev.whenboat.app.ui.bay.BayPoint
import dev.whenboat.app.ui.bay.BayRect
import dev.whenboat.app.ui.bay.BayStage
import dev.whenboat.app.ui.bay.ScreenPoint
import dev.whenboat.app.ui.bay.bayHands
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** The gestures on the 3D Live boats map. The test's density is 1, so pixels are dp. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "w400dp-h800dp-mdpi")
class BayHandsTest {
    @get:Rule val rule = createComposeRule()

    private var elapsed = 0L
    private val stage = BayStage { elapsed }
    private val picked = mutableListOf<String?>()
    private val camera get() = stage.scene.camera

    private fun touch(gesture: TouchInjectionScope.() -> Unit) {
        val boat =
            Vessel(id = "karl", name = "Karl", lat = 37.89, lon = -122.35, state = "docked", observedAt = "2026-12-20T16:29:00-08:00")
        stage.change { camera = BayCamera(width = 400.0, height = 500.0, zoom = 4.0) }
        stage.show(VesselsDoc(status = "live", vessels = listOf(boat)), null, animated = false)
        rule.setContent { Box(Modifier.size(400.dp, 500.dp).testTag("bay").bayHands(stage) { picked += it }) }
        rule.onNodeWithTag("bay").performTouchInput(gesture)
        rule.waitForIdle()
    }

    @Test
    fun aFeedThatDropsWhileTheModelsLoadLeavesThe2DMap() {
        val live = VesselsDoc(status = "live")
        val dropped = BayStage { elapsed }
        dropped.show(live, null, animated = false)
        dropped.show(null, null, animated = false)
        dropped.loaded(BayModels(emptyList(), emptyMap(), BayKept(BayPack(1, "bay", emptyMap()), BayGround(emptyList()))))
        assertFalse(dropped.opened)
        dropped.show(live, null, animated = false)
        dropped.show(null, null, animated = false)
        assertTrue(dropped.opened)
    }

    @Test
    fun theCameraMovesOnTheInjectedClock() {
        stage.change { camera = BayCamera(width = 400.0, height = 500.0, zoom = 4.0) }
        stage.reset(animated = true)
        elapsed = 300
        stage.tick()
        assertTrue(stage.scene.moving && camera.zoom in 1.5..3.0)
        elapsed = 900
        stage.tick()
        assertFalse(stage.scene.moving)
        assertEquals(camera.home(), camera)
    }

    /** Two fingers around (200, 250), moved in ten steps. */
    private fun TouchInjectionScope.fingers(at: (Float) -> Pair<Offset, Offset>) {
        for (step in 0..10) {
            val (a, b) = at(step / 10f)
            if (step == 0) {
                down(0, a)
                down(1, b)
            } else {
                updatePointerTo(0, a)
                updatePointerTo(1, b)
                move()
            }
        }
        up(0)
        up(1)
    }

    @Test
    fun aTapPicksTheBoatUnderIt() {
        touch { click(Offset(205f, 245f)) }
        assertEquals(listOf("karl"), picked)
        assertEquals(4.0, camera.zoom, 0.0)
    }

    @Test
    fun aTapOnACalloutPicksItsBoatAndOneOnACountGoesInOnThem() {
        val boat = ScreenPoint(200.0, 250.0)
        val named = BayCallout("Karl", BayRect(20.0, 440.0, 50.0, 18.0), boat, boat, dot = false, boats = listOf("karl"))
        val count = named.copy(text = "2", rect = BayRect(300.0, 440.0, 30.0, 18.0), boats = listOf("karl", "argo"))
        stage.callouts = listOf(named, count)
        touch { click(Offset(40f, 450f)) }
        assertEquals(listOf<String?>("karl"), picked)
        rule.onNodeWithTag("bay").performTouchInput { click(Offset(310f, 450f)) }
        rule.waitForIdle()
        assertEquals(listOf<String?>("karl"), picked)
        elapsed = 1200
        stage.tick()
        assertEquals(48.0, camera.zoom, 0.0)
    }

    @Test
    fun aTapOnACalloutBeatsOneBesideAnother() {
        val boat = ScreenPoint(200.0, 250.0)
        val karl = BayCallout("Karl", BayRect(20.0, 440.0, 50.0, 18.0), boat, boat, dot = false, boats = listOf("karl"))
        stage.callouts = listOf(karl, karl.copy(text = "Argo", rect = BayRect(73.0, 440.0, 50.0, 18.0), boats = listOf("argo")))
        touch { click(Offset(73.5f, 450f)) }
        assertEquals(listOf<String?>("argo"), picked)
    }

    @Test
    fun aTapOnOpenWaterPicksNone() {
        touch { click(Offset(40f, 460f)) }
        assertEquals(listOf<String?>(null), picked)
    }

    @Test
    fun unpickingGoesBackToTheViewFromBefore() {
        touch { }
        stage.change { zoomBy(1.5) }
        val held = camera
        stage.focus("karl", animated = false)
        assertTrue(camera != held)
        stage.unpick(animated = false)
        assertEquals(null, stage.scene.picked)
        assertEquals(held, camera)
    }

    @Test
    fun oneFingerPansWithoutPicking() {
        touch {
            down(Offset(200f, 250f))
            repeat(10) { moveBy(Offset(10f, 0f)) }
            up()
        }
        val p = camera.project(BayPoint(0.0, 0.0, 0.0))
        assertTrue("moved to ${p.x}", p.x in 280.0..300.0)
        assertEquals(250.0, p.y, 1e-6)
        assertTrue(picked.isEmpty())
    }

    @Test
    fun withTheViewKeptOnABoatOneFingerTurnsTheTableAroundIt() {
        touch { }
        stage.focus("karl", animated = false)
        stage.keep(true, animated = false)
        assertTrue(stage.pinned && stage.onBoat)
        val from = camera
        rule.onNodeWithTag("bay").performTouchInput {
            down(Offset(200f, 250f))
            repeat(10) { moveBy(Offset(10f, 5f)) }
            up()
        }
        rule.waitForIdle()
        assertEquals(from.target.x, camera.target.x, 1e-9)
        assertEquals(from.target.z, camera.target.z, 1e-9)
        assertTrue("turned to ${camera.turn}", camera.turn < from.turn - 0.4)
        assertTrue("tilted to ${camera.tilt}", camera.tilt < from.tilt - 0.2)
        assertTrue(picked.isEmpty())
    }

    @Test
    fun aPinchZoomsAndLeavesTheTilt() {
        touch { fingers { t -> Offset(150f - 50 * t, 250f) to Offset(250f + 50 * t, 250f) } }
        assertTrue("zoomed to ${camera.zoom}", camera.zoom in 6.0..8.0)
        assertEquals(BayCamera.HOME_TILT, camera.tilt, 0.0)
        assertEquals(BayCamera.HOME_TURN, camera.turn, 1e-3)
    }

    @Test
    fun aTwistTurnsTheTable() {
        touch {
            fingers { t ->
                val angle = t * PI / 4
                val arm = Offset((100 * cos(angle)).toFloat(), (100 * sin(angle)).toFloat())
                Offset(200f, 250f) - arm to Offset(200f, 250f) + arm
            }
        }
        val turned = camera.turn - BayCamera.HOME_TURN
        assertTrue("turned $turned", turned in 0.5..0.8)
        assertEquals(4.0, camera.zoom, 0.1)
    }

    @Test
    fun twoFingersUpTiltTheTable() {
        touch { fingers { t -> Offset(150f, 300f - 100 * t) to Offset(250f, 300f - 100 * t) } }
        assertTrue("tilted to ${camera.tilt}", camera.tilt > BayCamera.HOME_TILT + 0.3)
        assertEquals(4.0, camera.zoom, 0.0)
        assertTrue(picked.isEmpty())
    }
}
