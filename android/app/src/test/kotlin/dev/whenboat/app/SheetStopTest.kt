package dev.whenboat.app

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.LiveBoatsScreen
import dev.whenboat.app.ui.SheetStop
import dev.whenboat.app.ui.showsSidebar
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.BoatFacts
import dev.whenboat.core.engine.ClockFormat
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.math.abs
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The Live boats sheet on a phone: a drag on its handle resizes it, and it rests at the nearest stop. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w400dp-h1000dp-mdpi")
class SheetStopTest {
    @get:Rule val compose = createComposeRule()

    private val handle get() = compose.onNodeWithContentDescription("Boats")

    private fun assertRestsAt(stop: SheetStop) {
        compose.waitForIdle()
        val top = handle.getUnclippedBoundsInRoot().top
        val want = 1000.dp * (1 - stop.share)
        assertTrue(abs((top - want).value) < 2, "the sheet's top is at $top, not $want")
    }

    private fun drag(by: Float) = handle.performTouchInput { swipe(center, center.copy(y = center.y + by), 1000) }

    @Test
    fun theHandleDragsTheSheetAndATapOpensIt() {
        compose.setContent {
            WhenBoatTheme {
                LiveBoatsScreen({ null }, { null }, "America/Los_Angeles", ClockFormat.H12, { 0L }, null, {})
            }
        }
        assertRestsAt(SheetStop.Part)
        drag(200f)
        assertRestsAt(SheetStop.Low)
        drag(-550f)
        assertRestsAt(SheetStop.Open)
        handle.performClick()
        assertRestsAt(SheetStop.Part)
        handle.performClick()
        assertRestsAt(SheetStop.Open)
    }

    /** Moving the map docks the sheet low, browsing the list opens it, and a picked boat docks it part open. */
    @Test
    fun theSheetFollowsWhatTheRiderDoes() {
        val at = "2026-12-20T16:29:00-08:00"
        val boats = List(12) { Vessel(id = "$it", name = "Boat $it", lat = 37.8, lon = -122.3, state = "stopped", observedAt = at) }
        val doc = VesselsDoc("live", at, vessels = boats, terminals = listOf(LiveTerminal("oakland", "Oakland", 37.795, -122.28)))
        compose.setContent {
            WhenBoatTheme {
                LiveBoatsScreen({ doc }, { null }, "America/Los_Angeles", ClockFormat.H12, { 0L }, null, {})
            }
        }
        assertRestsAt(SheetStop.Part)
        compose.onAllNodesWithContentDescription("Map of the bay", substring = true)[0].performTouchInput {
            swipe(Offset(200f, 200f), Offset(260f, 240f))
        }
        assertRestsAt(SheetStop.Low)
        handle.performClick()
        assertRestsAt(SheetStop.Part)
        compose.onNode(hasScrollToIndexAction()).performTouchInput { swipe(center, center.copy(y = center.y - 100)) }
        assertRestsAt(SheetStop.Open)
        compose.onNodeWithText("Boat 5").performClick()
        assertRestsAt(SheetStop.Part)
        compose.onNodeWithText("Boat 5").assertIsDisplayed()
        // The ✕ on the picked row unselects it, and so does the row again.
        val unselect = compose.onNodeWithContentDescription("Unselect boat")
        unselect.performClick()
        unselect.assertDoesNotExist()
        compose.onNodeWithText("Boat 5").performClick()
        unselect.assertExists()
        compose.onNodeWithText("Boat 5").performClick()
        unselect.assertDoesNotExist()
    }

    /** An unfolded phone held upright gets the sheet; a tablet, or a phone on its side, the sidebar. */
    @Test
    @Config(qualifiers = "w669dp-h951dp-mdpi")
    fun theListIsASheetWhereASidebarWouldHideTheMap() {
        compose.setContent {
            WhenBoatTheme {
                LiveBoatsScreen({ null }, { null }, "America/Los_Angeles", ClockFormat.H12, { 0L }, null, {})
            }
        }
        handle.assertIsDisplayed()
        assertEquals(
            listOf(false, false, true, true, true),
            listOf(400.dp to 850.dp, 669.dp to 640.dp, 640.dp to 360.dp, 951.dp to 669.dp, 800.dp to 1200.dp)
                .map { (width, height) -> showsSidebar(width, height) },
        )
    }

    /** Each row says what the boat carries, and the picked one opens to its facts. */
    @Test
    fun aPickedBoatOpensToItsFacts() {
        val at = "2026-12-20T16:29:00-08:00"
        val facts = BoatFacts(320, 25, "Dorado", 2025, 36, "Mavrik Marine", "karl")
        val boats =
            listOf("Karl" to facts, "Encinal" to null).map { (name, f) ->
                Vessel(id = name, name = name, lat = 37.8, lon = -122.3, state = "stopped", facts = f, observedAt = at)
            }
        val doc = VesselsDoc("live", at, vessels = boats, terminals = listOf(LiveTerminal("oakland", "Oakland", 37.795, -122.28)))
        compose.setContent {
            WhenBoatTheme {
                LiveBoatsScreen({ doc }, { null }, "America/Los_Angeles", ClockFormat.H12, { 0L }, null, {})
            }
        }
        val capacity = compose.onNodeWithText("320 people · 25 bikes")
        val name = compose.onNodeWithText("Karl the Fog, the Bay Area’s name for its fog")
        capacity.assertExists()
        name.assertDoesNotExist()
        compose.onNodeWithText("Karl").performClick()
        capacity.assertDoesNotExist()
        for (words in listOf("320 people", "25 bikes", "36 knots", "Dorado class, in service since 2025")) {
            compose.onNodeWithText(words).assertExists()
        }
        name.assertExists()
        compose.onNodeWithText("Karl").performClick()
        name.assertDoesNotExist()
    }

    @Test
    fun theNearestStopWins() {
        assertEquals(
            listOf(SheetStop.Low, SheetStop.Low, SheetStop.Part, SheetStop.Open),
            listOf(-0.5f, 0.25f, 0.5f, 1.4f).map(SheetStop::nearest),
        )
    }
}
