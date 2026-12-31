package dev.whenboat.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.LiveBoatsScreen
import dev.whenboat.app.ui.SoughtBoat
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.boatLabel
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** Live boats opened from the answer's likely boat (docs/flows/live-boats.md, Find the boat from the answer). */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w400dp-h1000dp-mdpi")
class SoughtBoatTest {
    @get:Rule val compose = createComposeRule()

    private val screen by lazy { StateRestorationTester(compose) }
    private val at = "2026-12-20T16:29:00-08:00"
    private var sought by mutableStateOf<SoughtBoat?>(argo())
    private var time = 0L
    private var doc = report("Pisces")

    /** The answer's likely boat, asked for at [time]. */
    private fun argo() = SoughtBoat(boatLabel("Argo", 400, 50), since = time)

    private fun report(vararg names: String) =
        VesselsDoc(
            "live",
            at,
            vessels = names.map { Vessel(id = it, name = it, lat = 37.8, lon = -122.3, state = "stopped", observedAt = at) },
            terminals = listOf(LiveTerminal("oakland", "Oakland", 37.795, -122.28)),
        )

    private val silent = "The Argo isn't reporting where it is right now."

    private fun open(vararg names: String) {
        doc = report(*names)
        screen.setContent {
            WhenBoatTheme {
                LiveBoatsScreen(
                    { doc },
                    { null },
                    "America/Los_Angeles",
                    ClockFormat.H12,
                    { time },
                    null,
                    {},
                    sought = sought,
                    onSought = { sought = it },
                )
            }
        }
        compose.waitForIdle()
    }

    /** At the end of a long list, so the list goes to it. */
    @Test
    fun theBoatIsPickedAndShown() {
        open(*Array(12) { "Boat $it" }, "MV Argo")
        compose.onNodeWithText("MV Argo").assertIsDisplayed()
        compose.onNode(hasText("MV Argo") and hasClickAction()).assertIsSelected()
        compose.onNodeWithText(silent).assertDoesNotExist()
        assertNull(sought)
    }

    @Test
    @Config(qualifiers = "w1000dp-h500dp-mdpi")
    fun aSidebarGoesToItToo() {
        open(*Array(12) { "Boat $it" }, "Argo")
        compose.onNodeWithText("Argo").assertIsDisplayed()
        compose.onNodeWithContentDescription("Unselect boat").assertExists()
    }

    @Test
    fun aBoatThatIsNotReportingIsSaidToBeMissing() {
        open("Pisces")
        compose.onNodeWithText(silent).assertIsDisplayed()
        assertNotNull(sought)
        // It reports again: the line goes, and nothing is picked for the rider.
        doc = report("Pisces", "Argo").copy(observedAt = "2026-12-20T16:29:15-08:00")
        compose.mainClock.advanceTimeBy(16_000)
        compose.waitForIdle()
        compose.onNodeWithText("Argo").assertIsDisplayed()
        compose.onNodeWithText(silent).assertDoesNotExist()
        compose.onNodeWithContentDescription("Unselect boat").assertDoesNotExist()
    }

    /** The next report, 16 seconds on. */
    private fun next(vararg names: String) {
        doc = report(*names)
        time += 16_000
        compose.mainClock.advanceTimeBy(16_000)
        compose.waitForIdle()
    }

    /** Asked for while Live boats is up, as a shared link does: a report from before then doesn't say. */
    @Test
    fun theNextReportDecidesWhereTheListIsAlreadyUp() {
        sought = null
        open("Pisces")
        time += 1_000
        sought = argo()
        compose.waitForIdle()
        compose.onNodeWithText(silent).assertDoesNotExist()
        next("Pisces", "Argo")
        compose.onNode(hasText("Argo") and hasClickAction()).assertIsSelected()
        assertNull(sought)
    }

    @Test
    fun aBoatOnlyInTheReportBeforeIsMissing() {
        sought = null
        open("Pisces", "Argo")
        time += 1_000
        sought = argo()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Unselect boat").assertDoesNotExist()
        next("Pisces")
        compose.onNodeWithText(silent).assertIsDisplayed()
        compose.onNodeWithContentDescription("Unselect boat").assertDoesNotExist()
    }

    /** An equal report is a newer one too. */
    @Test
    fun theSameReportAgainDecides() {
        sought = null
        open("Pisces")
        time += 1_000
        sought = argo()
        next("Pisces")
        compose.onNodeWithText(silent).assertIsDisplayed()
    }

    /** Turning the phone doesn't start the search over. */
    @Test
    fun aMissingBoatStaysMissingInANewActivity() {
        open("Pisces")
        doc = report("Pisces", "Argo")
        screen.emulateSavedInstanceStateRestore()
        compose.waitForIdle()
        compose.onNodeWithText("Argo").assertIsDisplayed()
        compose.onNodeWithContentDescription("Unselect boat").assertDoesNotExist()
    }

    @Test
    fun aPickOfTheirOwnDropsTheLine() {
        open("Pisces")
        compose.onNodeWithText("Pisces").performClick()
        compose.waitForIdle()
        compose.onNodeWithText(silent).assertDoesNotExist()
        assertNull(sought)
    }
}
