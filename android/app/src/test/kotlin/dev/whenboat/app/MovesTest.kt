package dev.whenboat.app

import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.AdvisoryState
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.LocalMoves
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.ScreenMoves
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The small moves (docs/design/motion-accessibility.md, "Small moves"): the
 * new state is there at once for TalkBack, what goes away is gone when its
 * move ends, and under Remove animations nothing moves.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1400dp-xxhdpi")
class MovesTest {
    @get:Rule val compose = createComposeRule()

    private var shown by mutableStateOf(state())

    private fun state(
        now: Instant = Demo.now,
        advisories: AdvisoryState = AdvisoryState(),
        reminders: List<ArmedReminder> = emptyList(),
        browse: BrowseRoute? = null,
    ) = mainUiState(
        UiInputs(Demo.snapshot(), Demo.settings, reminders, now, "America/Los_Angeles", ClockFormat.H12, advisories = advisories),
        browse,
    )

    private fun start(moves: Boolean = true) {
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                CompositionLocalProvider(LocalMoves provides moves) {
                    MainScreen(shown, syncing = false, reduceMotion = !moves, actions = MainActions())
                }
            }
        }
        compose.waitForIdle()
        compose.mainClock.autoAdvance = false
    }

    private fun change(to: MainUiState) {
        shown = to
        nextFrame()
    }

    /** The clock is stopped, so the change is handed over by hand, then drawn. */
    private fun nextFrame() {
        Snapshot.sendApplyNotifications()
        compose.waitForIdle()
        repeat(3) { compose.mainClock.advanceTimeByFrame() }
    }

    private val header = "No South San Francisco boats tonight. Other routes run as usual."

    @Test
    fun aMinutePassesAndTalkBackHasTheNewNumberAtOnce() {
        start()
        val next = state(now = Demo.now.plusSeconds(60))
        change(next)
        compose.onNodeWithContentDescription(next.panelSpoken).assertExists()
    }

    @Test
    fun aNoticePopsInMakingRoomAndIsGoneOnceItHasPoppedOut() {
        start()
        val before = top()
        change(state(advisories = Demo.advisories))
        compose.onNodeWithText(header).assertExists()
        compose.mainClock.advanceTimeBy(80)
        val during = top()
        compose.mainClock.advanceTimeBy(SETTLED_MS)
        val after = top()
        assertTrue(before < during && during < after, "$before, $during, $after")

        change(state())
        compose.onAllNodesWithText(header).assertCountEquals(1)
        compose.mainClock.advanceTimeBy(SETTLED_MS)
        compose.onAllNodesWithText(header).assertCountEquals(0)
        assertEquals(before, top())
    }

    @Test
    fun withAnimationsRemovedEverythingChangesAtOnce() {
        start(moves = false)
        val before = top()
        change(state(advisories = Demo.advisories))
        val after = top()
        assertTrue(before < after)
        compose.mainClock.advanceTimeBy(SETTLED_MS)
        assertEquals(after, top())
        change(state())
        compose.onAllNodesWithText(header).assertCountEquals(0)
        assertEquals(before, top())
    }

    @Test
    fun aScreenThatClosesSlidesAwayAndIsThenGone() {
        var stack by mutableStateOf(listOf<Screen>(Screen.Main, Screen.TripMemory))
        compose.setContent {
            CompositionLocalProvider(LocalMoves provides true) {
                ScreenMoves(stack) { Text(if (it == Screen.Main) "main" else "trips") }
            }
        }
        compose.onNodeWithText("trips").assertExists()
        compose.mainClock.autoAdvance = false
        stack = listOf(Screen.Main)
        nextFrame()
        compose.onNodeWithText("main").assertExists()
        compose.mainClock.advanceTimeBy(SETTLED_MS)
        compose.onAllNodesWithText("trips").assertCountEquals(0)
    }

    /** The answer panel's top edge. */
    private fun top() = compose.onNodeWithContentDescription(shown.panelSpoken).getUnclippedBoundsInRoot().top

    private companion object {
        const val SETTLED_MS = 1500L
    }
}
