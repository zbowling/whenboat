package dev.whenboat.app

import android.content.Context
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WAVE_TAG
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * WhenBoat on a day the pair has no trips (the engine's `noServiceToday`):
 * `No boats today` still offers the next boat, with its rows, `Remind me to
 * leave` between the words and the wave, and the panel's own tap, in both
 * layouts. Woodstock's quiet Monday (docs/design/woodstock.md, States) is
 * Woodstock's alone: only it passes `AnswerPanel(quietWithoutService = true)`.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class NoBoatsTodayPanelTest {
    @get:Rule val compose = createComposeRule()

    /** Sat 10:00: no weekend boats on the demo commute, so the next one is Monday's. */
    private val saturday = parseInstant("2026-12-12T10:00:00-08:00")

    private val SemanticsNode.top get() = positionInRoot.y
    private val SemanticsNode.bottom get() = positionInRoot.y + size.height

    private fun assertTheNextBoatIsOffered(fontScale: Float) {
        val state =
            mainUiState(UiInputs(Demo.snapshot(), Demo.settings, emptyList(), saturday, "America/Los_Angeles", ClockFormat.H12), null)
        assertEquals(AnswerState.NoServiceToday, state.answer?.state)
        assertNotNull(state.answer?.primary, "Monday's boat")
        assertTrue(state.rows.isNotEmpty(), "Monday's rows")
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                WhenBoatTheme(dark = false, highContrast = false) { MainScreen(state, false, true, MainActions()) }
            }
        }
        val remind = ApplicationProvider.getApplicationContext<Context>().getString(R.string.action_remind)
        val words = compose.onNodeWithContentDescription(state.spoken).assertHasClickAction().fetchSemanticsNode()
        val action = compose.onNodeWithText(remind).assertHasClickAction().fetchSemanticsNode()
        val wave = compose.onNodeWithTag(WAVE_TAG).fetchSemanticsNode()
        assertTrue(words.bottom <= action.top && action.bottom <= wave.top, "the remind action between the words and the wave")
        state.rows.forEach { compose.onNodeWithContentDescription(it.spokenDeparture).assertHasClickAction() }
        compose.onNodeWithText("Full timetable").assertHasClickAction()
    }

    @Test fun noBoatsTodayStillOffersTheNextBoat() = assertTheNextBoatIsOffered(fontScale = 1f)

    /** From 150 % text the answer comes first, through MainScreen's other AnswerPanel call. */
    @Config(qualifiers = "w393dp-h1900dp-xxhdpi")
    @Test
    fun noBoatsTodayStillOffersTheNextBoatAtLargeText() = assertTheNextBoatIsOffered(fontScale = 2f)
}
