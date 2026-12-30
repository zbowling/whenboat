package dev.whenboat.app

import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.LiveBoatsScreen
import dev.whenboat.app.ui.bay.BayGround
import dev.whenboat.app.ui.bay.BayKept
import dev.whenboat.app.ui.bay.BayModels
import dev.whenboat.app.ui.bay.BayPack
import dev.whenboat.app.ui.bay.BayStage
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The pushpin over the 3D Live boats map: there while a boat is picked, on and off, and gone with the pick. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "w400dp-h800dp-mdpi")
class KeepOnBoatTest {
    @get:Rule val compose = createComposeRule()

    private val at = "2026-12-20T16:29:00-08:00"
    private val doc =
        VesselsDoc(
            "live",
            at,
            vessels = listOf(Vessel(id = "argo", name = "Argo", lat = 37.8, lon = -122.3, state = "stopped", observedAt = at)),
            terminals = listOf(LiveTerminal("oakland", "Oakland", 37.795, -122.28)),
        )

    @Test
    fun thePushpinKeepsTheMapOnThePickedBoat() {
        val stage = BayStage { 0L }
        stage.loaded(BayModels(emptyList(), emptyMap(), BayKept(BayPack(1, "bay", emptyMap()), BayGround(emptyList()))))
        compose.setContent {
            WhenBoatTheme {
                LiveBoatsScreen(
                    { doc },
                    { null },
                    "America/Los_Angeles",
                    ClockFormat.H12,
                    { 0L },
                    null,
                    {},
                    bay = stage,
                    reduceMotion = true,
                )
            }
        }
        compose.waitForIdle()
        val pushpin = compose.onNodeWithContentDescription("Keep the view on this boat")
        pushpin.assertDoesNotExist()
        val home = stage.scene.camera

        compose.onNodeWithText("Argo").performClick()
        pushpin.assertIsOff()
        assertTrue(stage.scene.following && stage.scene.camera.zoom > home.zoom)
        pushpin.performClick()
        pushpin.assertIsOn()
        assertTrue(stage.pinned)
        pushpin.performClick()
        pushpin.assertIsOff()

        compose.onNodeWithContentDescription("Unselect boat").performClick()
        pushpin.assertDoesNotExist()
        assertFalse(stage.scene.following)
        assertEquals(home, stage.scene.camera)
    }
}
