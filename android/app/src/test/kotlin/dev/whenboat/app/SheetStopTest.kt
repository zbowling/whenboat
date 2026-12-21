package dev.whenboat.app

import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.LiveBoatsScreen
import dev.whenboat.app.ui.SheetStop
import dev.whenboat.app.ui.theme.WhenBoatTheme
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

    @Test
    fun theNearestStopWins() {
        assertEquals(
            listOf(SheetStop.Low, SheetStop.Low, SheetStop.Part, SheetStop.Open),
            listOf(-0.5f, 0.25f, 0.5f, 1.4f).map(SheetStop::nearest),
        )
    }
}
