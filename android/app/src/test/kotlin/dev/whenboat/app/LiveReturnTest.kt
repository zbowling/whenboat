package dev.whenboat.app

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.LiveBoatsScreen
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.CompletableDeferred
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** Coming back to Live boats after a while (docs/flows/live-boats.md, "Poll while the tab is open"). */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w400dp-h1000dp-mdpi")
class LiveReturnTest {
    @get:Rule val compose = createComposeRule()

    private val at = "2026-12-20T16:29:00-08:00"
    private var time = parseInstant(at).toEpochMilli()
    private val owner =
        object : LifecycleOwner {
            override val lifecycle = LifecycleRegistry.createUnsafe(this)
        }

    /** What the API says next; not completed, it hasn't answered. */
    private var answer = CompletableDeferred<VesselsDoc?>()

    private fun report(at: String) =
        VesselsDoc(
            "live",
            at,
            vessels = listOf(Vessel(id = "a", name = "Argo", lat = 37.8, lon = -122.3, state = "stopped", observedAt = at)),
            terminals = listOf(LiveTerminal("oakland", "Oakland", 37.795, -122.28)),
        )

    private val unavailable = "Live boat positions aren’t available right now."

    /** Live boats with a report, then the app out of sight for [minutes]. */
    private fun awayFor(minutes: Long) {
        answer = CompletableDeferred(report(at))
        owner.lifecycle.currentState = Lifecycle.State.RESUMED
        compose.setContent {
            CompositionLocalProvider(LocalLifecycleOwner provides owner) {
                WhenBoatTheme {
                    LiveBoatsScreen({ answer.await() }, { null }, "America/Los_Angeles", ClockFormat.H12, { time }, null, {})
                }
            }
        }
        compose.onNodeWithText("Argo").performClick()
        compose.onNodeWithText("Live · updated 0 s ago").assertIsDisplayed()
        compose.runOnIdle { owner.lifecycle.currentState = Lifecycle.State.STARTED }
        time += minutes * 60_000
        answer = CompletableDeferred()
        compose.runOnIdle { owner.lifecycle.currentState = Lifecycle.State.RESUMED }
        compose.waitForIdle()
    }

    @Test
    fun oldPositionsAreNeverShownAsLiveAndGoWithoutAQuickAnswer() {
        awayFor(minutes = 10)
        compose.onNodeWithText("Updating…").assertIsDisplayed()
        compose.onNodeWithText("Live ·", substring = true).assertDoesNotExist()
        compose.mainClock.advanceTimeBy(1_100)
        compose.waitForIdle()
        compose.onNodeWithText("Argo").assertDoesNotExist()
        compose.onNodeWithText("Updating…").assertIsDisplayed()
        compose.onNodeWithText(unavailable).assertDoesNotExist()
        // The boat comes back as the rider left it.
        answer.complete(report("2026-12-20T16:39:00-08:00"))
        compose.waitForIdle()
        compose.onNodeWithText("Live · updated 0 s ago").assertIsDisplayed()
        compose.onNodeWithContentDescription("Unselect boat").assertExists()
    }

    @Test
    fun aQuickAnswerReplacesTheReportInPlace() {
        awayFor(minutes = 10)
        compose.mainClock.advanceTimeBy(500)
        compose.onNodeWithText("Argo").assertExists()
        answer.complete(report("2026-12-20T16:39:00-08:00"))
        compose.mainClock.advanceTimeBy(1_000)
        compose.waitForIdle()
        compose.onNodeWithText("Argo").assertExists()
        compose.onNodeWithText("Updating…").assertDoesNotExist()
    }

    @Test
    fun noAnswerAtAllSaysSo() {
        awayFor(minutes = 10)
        answer.complete(null)
        compose.waitForIdle()
        compose.onNodeWithText(unavailable).assertIsDisplayed()
        compose.onNodeWithText("Argo").assertDoesNotExist()
    }

    @Test
    fun aRecentReportStaysThroughTheNextRequest() {
        awayFor(minutes = 1)
        compose.mainClock.advanceTimeBy(5_000)
        compose.waitForIdle()
        compose.onNodeWithText("Argo").assertExists()
        compose.onNodeWithText("Live ·", substring = true).assertIsDisplayed()
        // The request fails, and the report still counts.
        answer.complete(null)
        compose.waitForIdle()
        compose.onNodeWithText("Argo").assertExists()
    }
}
