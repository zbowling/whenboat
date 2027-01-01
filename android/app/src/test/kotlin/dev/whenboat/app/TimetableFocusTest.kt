package dev.whenboat.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.ClockFormat
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertTrue

/** Where the full timetable opens: for a tapped alert (docs/domain/live-activity.md, "Where an alert's tap lands"), and from the answer. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h600dp-xxhdpi")
class TimetableFocusTest {
    @get:Rule val compose = createComposeRule()

    private fun open(trip: String) {
        val inputs = UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, "America/Los_Angeles", ClockFormat.H12)
        val state = timetableUiState(inputs, "sf-ferry-building", "alameda-seaplane", "2026-12-10")
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                TimetableScreen(state, onBack = {}, onRow = {}, focus = "sfbay:2026-12-10:$trip:sf-ferry-building:alameda-seaplane")
            }
        }
    }

    private fun header(day: String) = compose.onNodeWithText(day, substring = true, ignoreCase = true)

    /** The day's last boat, in the middle: its own day's rows are above it and the next day's under it. */
    @Test
    fun itOpensAtTheAlertsBoat() {
        open("A7")
        compose.waitForIdle()
        val list =
            compose
                .onRoot()
                .fetchSemanticsNode()
                .size.height
        val row = compose.onNodeWithContentDescription("9:05 PM", substring = true).fetchSemanticsNode().boundsInRoot
        assertTrue(row.top > list / 3 && row.bottom < list * 2 / 3, "at $row of $list")
        header("Fri Dec 11").assertIsDisplayed()
        header("Thu Dec 10").assertDoesNotExist()
    }

    @Test
    fun aBoatNoLongerListedOpensItsDay() {
        open("GONE")
        header("Thu Dec 10").assertIsDisplayed()
    }

    /** From the answer: its boat is in view, also when earlier boats fill the screen. */
    @Test
    fun fromTheAnswerItOpensAtItsBoat() {
        val inputs = UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, "America/Los_Angeles", ClockFormat.H12)
        val state = timetableUiState(inputs, "sf-ferry-building", "alameda-seaplane", null)
        val last =
            state.sections
                .first { it.date == "2026-12-10" }
                .rows
                .last()
                .sailingId
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) { TimetableScreen(state, onBack = {}, onRow = {}, centerOn = last) }
        }
        header("Fri Dec 11").assertIsDisplayed()
        header("Thu Dec 10").assertDoesNotExist()
    }
}
