package dev.whenboat.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.ui.LocationFix
import dev.whenboat.app.ui.LocationReason
import dev.whenboat.app.ui.LocationSheetActions
import dev.whenboat.app.ui.LocationSheetContent
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.locationFix
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.shownPlan
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.tripSide
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.app.ui.withTypedMinutes
import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlanLine
import dev.whenboat.core.model.LineWindow
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Location off on a device that has it (docs/domain/leave-time.md, "No time to
 * the terminal"): the answer counts to the boat, walk, bike and drive are
 * greyed and say what they need, `Custom time` works, and the sheet offers
 * the step that can turn location on. At 4:48 PM on the demo timetable.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1600dp-xxhdpi")
class LocationOffTest {
    @get:Rule val compose = createComposeRule()

    private var settings by mutableStateOf(TripDemo.located.copy(useLocation = false))
    private val needsLocation = SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, "Needs your location")

    private fun UiInputs.onAPhone() = copy(trips = trips.copy(canLocate = true))

    private fun state() = mainUiState(TripDemo.inputs(Demo.now, settings = settings).onAPhone(), null)

    @Test
    fun theAnswerCountsToTheBoat() {
        val m = state()
        assertTrue(m.locationOff)
        assertNull(m.gettingThere)
        assertEquals(AnswerState.Untimed, m.answer?.state)
        assertEquals("Departs in 32 min", m.answer?.text?.headline)
        assertEquals("Departs in", m.countdown?.lead, "the number is as large as a leave time's")
        assertTrue(m.footnote.startsWith("Your time to the terminal isn't set"), m.footnote)
        val w = widgetUiState(TripDemo.inputs(Demo.now, settings = settings).onAPhone().copy(here = null))
        assertTrue(w.headline.startsWith("Departs at ") || w.headline == "Pick your terminal", w.headline)
    }

    /** The boarding line is the terminal's, whatever the rider's time. */
    @Test
    fun theBoardingLineStays() {
        val inputs = TripDemo.inputs(Demo.now, settings = settings).onAPhone()
        val side = tripSide(inputs.settings, state().route!!.from.id, inputs.trips, Demo.now, "America/Los_Angeles")
        val line = PlanLine("America/Los_Angeles", listOf(LineWindow(8, listOf(1, 2, 3, 4, 5), "16:30", "18:30")))
        val plan = shownPlan(side, inputs.settings, line, inputs.trips)
        assertTrue(plan.untimed)
        assertEquals(line, plan.line)
    }

    /** Denied, approximate only and the whole phone off are all off; a device with no location keeps the default minutes. */
    @Test
    fun everyKindOfOff() {
        listOf(LocationAccess.Denied, LocationAccess.Approximate, LocationAccess.DeviceOff).forEach { access ->
            val m = mainUiState(TripDemo.inputs(Demo.now, access = access).onAPhone(), null)
            assertTrue(m.locationOff, "$access")
            assertEquals(AnswerState.Untimed, m.answer?.state, "$access")
        }
        val none = mainUiState(TripDemo.inputs(Demo.now, settings = settings), null)
        assertFalse(none.locationOff)
        assertEquals(AnswerState.Leave, none.answer?.state)
        val on = mainUiState(TripDemo.inputs(Demo.now, spot = TripDemo.downtown).onAPhone(), null)
        assertFalse(on.locationOff)
        assertEquals(GettingThere.Walk, on.gettingThere)
    }

    private var turnOn = 0
    private var onMyWay = 0
    private var chosen = 0
    private var customTimeAsked by mutableStateOf(false)

    private fun screen() =
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                val m = state()
                MainScreen(
                    m,
                    syncing = false,
                    reduceMotion = true,
                    actions =
                        MainActions(
                            onGettingThere = { chosen++ },
                            onTypedTime = { min -> settings = settings.withTypedMinutes(m.route!!.from.id, min) },
                            onTurnOnLocation = { turnOn++ },
                            customTimeAsked = customTimeAsked,
                            onCustomTimeAsked = { customTimeAsked = false },
                            onMyWay = { onMyWay++ },
                            onMyWayNeedsLocation = m.locationOff,
                        ),
                )
            }
        }

    @Test
    fun walkBikeAndDriveOpenTheLocationSheet() {
        screen()
        listOf("Walk", "Bike", "Drive").forEach {
            compose
                .onNodeWithContentDescription(it)
                .assert(needsLocation)
                .assertIsNotSelected()
                .performClick()
        }
        compose.onNodeWithText("Turn on location").performClick()
        assertEquals(4, turnOn)
        assertEquals(0, chosen, "no way of getting there is saved")
        compose.onNodeWithText("On my way").assertExists()
        compose.onAllNodes(needsLocation).assertCountEquals(4)
        compose.onNodeWithText("On my way").performClick()
        assertEquals(1, onMyWay)
    }

    /** No time is selected before the rider sets one; then the leave time is back, and the way isn't saved. */
    @Test
    fun customTimeBringsTheLeaveTimeBack() {
        screen()
        compose.onNodeWithContentDescription("Custom time").assertIsNotSelected().performClick()
        compose.onAllNodes(isSelectable() and isSelected() and hasText("min", substring = true)).assertCountEquals(0)
        compose.onNodeWithText("10 min").performClick()
        compose.waitForIdle()
        assertEquals("Leave here in 17 min", state().answer?.text?.headline)
        compose.onNodeWithContentDescription("Custom time").assertIsSelected()
        compose.onNodeWithContentDescription("Walk").assert(needsLocation)
        assertEquals(0, chosen)
    }

    /** The sheet's `Set a custom time` opens the row's dialog, once. */
    @Test
    fun theSheetLeadsToCustomTime() {
        screen()
        customTimeAsked = true
        compose.waitForIdle()
        compose.onNode(isDialog()).assertExists()
        assertFalse(customTimeAsked)
    }

    @Test
    fun whatTheSheetOffers() {
        assertEquals(LocationFix.PhoneSettings, locationFix(LocationAccess.DeviceOff, asksAgain = true))
        assertEquals(LocationFix.Ask, locationFix(LocationAccess.Precise, asksAgain = false))
        listOf(LocationAccess.Denied, LocationAccess.Approximate).forEach {
            assertEquals(LocationFix.Ask, locationFix(it, asksAgain = true), "$it")
            assertEquals(LocationFix.AppSettings, locationFix(it, asksAgain = false), "$it")
        }
    }

    /** Refused for good: the steps, and the button that opens the app's page in Settings. */
    @Test
    fun theSheetShowsTheStepsInSettings() {
        val taps = mutableListOf<String>()
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                LocationSheetContent(
                    LocationReason.Distance,
                    LocationAccess.Denied,
                    asksAgain = false,
                    AccessTo.Terminal,
                    LocationSheetActions(onAppSettings = { taps += "settings" }, onCustomTime = { taps += "custom" }),
                )
            }
        }
        compose.onNodeWithText("Turn on location").assertExists()
        listOf("1", "2", "3").forEach { compose.onNode(hasText(it)).assertExists() }
        compose.onNodeWithText("Open Settings").performClick()
        compose.onNodeWithText("Set a custom time").performClick()
        assertEquals(listOf("settings", "custom"), taps)
    }
}
