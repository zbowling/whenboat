package dev.whenboat.app

import androidx.compose.foundation.layout.Box
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsConfiguration
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.ReminderDelivery
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * What TalkBack is given (Compose semantics): rows that can't be tapped are
 * plain text, the route picker's current terminal stays an action, and every
 * "Reminder set" says how the alert will actually arrive.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class AccessibilityTest {
    @get:Rule val compose = createComposeRule()

    private val tz = "America/Los_Angeles"
    private val allSounds = ReminderSound.entries.toSet()

    private fun main(
        now: java.time.Instant = Demo.now,
        config: DemoConfig = DemoConfig(),
        reminders: List<dev.whenboat.app.reminders.ArmedReminder> = emptyList(),
        silenced: Set<ReminderSound> = emptySet(),
    ): MainUiState {
        val state =
            mainUiState(
                UiInputs(Demo.snapshot(config), Demo.settings, reminders, now, tz, ClockFormat.H12, silencedSounds = silenced),
                null,
            )
        compose.setContent { WhenBoatTheme(dark = false, highContrast = false) { MainScreen(state, false, true, MainActions()) } }
        return state
    }

    private fun config(description: String): SemanticsConfiguration =
        compose.onNode(hasContentDescription(description)).fetchSemanticsNode().config

    /** Text as the rider reads it: times are kept with their AM/PM by a no-break space. */
    private fun hasPlainText(text: String) =
        SemanticsMatcher("text is \"$text\"") { node ->
            node.config
                .getOrNull(SemanticsProperties.Text)
                .orEmpty()
                .any { it.text.replace(' ', ' ') == text }
        }

    @Test
    fun aRowPastItsLeaveTimeIsPlainTextNotADisabledButton() {
        main(now = parseInstant("2026-12-07T17:05:00-08:00"))
        val past = config("5:20 PM ferry, past leave time")
        assertNull(past.getOrNull(SemanticsProperties.Role), "no role: TalkBack would say \"button\"")
        assertFalse(SemanticsProperties.Disabled in past, "never \"disabled\"")
        assertNull(past.getOrNull(SemanticsActions.OnClick))
        // A boat you can still catch is a button that opens the reminder sheet.
        val next = config("6:05 PM ferry, leave by 5:45 PM")
        assertEquals(Role.Button, next.getOrNull(SemanticsProperties.Role))
        assertEquals("Remind me to leave", next.getOrNull(SemanticsActions.OnClick)?.label)
    }

    @Test
    fun aCancelledRowIsPlainTextNotADisabledButton() {
        main(config = DemoConfig(cancelledTrips = setOf("T1720")))
        val cancelled = config("5:20 PM ferry, cancelled")
        assertNull(cancelled.getOrNull(SemanticsProperties.Role))
        assertFalse(SemanticsProperties.Disabled in cancelled)
        assertNull(cancelled.getOrNull(SemanticsActions.OnClick))
    }

    @Test
    fun aReminderThatCantSoundIsNeverReadAsJustSet() {
        main(reminders = listOf(Demo.reminder), silenced = allSounds)
        val row = config("5:20 PM ferry, leave by 5:00 PM, reminder set for 5:00 PM, but notifications are off")
        assertEquals("Reminder set for 5:00 PM, but notifications are off", row.getOrNull(SemanticsActions.OnClick)?.label)
        compose.onAllNodes(hasPlainText("Reminder set · notifications are off")).assertCountEquals(1)
    }

    @Test
    fun anInexactReminderIsReadAsAbout() {
        main(reminders = listOf(Demo.reminder.copy(exact = false)))
        config("5:20 PM ferry, leave by 5:00 PM, reminder set for about 5:00 PM")
        compose.onAllNodes(hasPlainText("Reminder set · about 5:00 PM")).assertCountEquals(1)
    }

    private fun sheet(delivery: ReminderDelivery) {
        val snap = Demo.snapshot()
        val board = snap.dayBoard("sf-ferry-building", "alameda-seaplane", "2026-12-07", Demo.now)!!
        val st =
            SheetState(
                "sf-ferry-building",
                "alameda-seaplane",
                "2026-12-07",
                Demo.reminder.sailingId,
                15,
                5,
                AccessMode.Walk,
                ReminderSound.Horn,
            )
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                Box {
                    ReminderSheetContent(
                        SheetView(st, board, Demo.now, ClockFormat.H12, Demo.reminder, emptyList(), delivery),
                        {},
                        {},
                        {},
                        {},
                    )
                }
            }
        }
    }

    @Test
    fun theSheetConfirmsAnExistingReminderOnlyWhenItWillSoundOnTime() {
        sheet(ReminderDelivery.OnTime)
        compose.onAllNodes(hasPlainText("Reminder set for 5:00 PM")).assertCountEquals(1)
    }

    @Test
    fun theSheetSaysAnExistingReminderCantSound() {
        sheet(ReminderDelivery.NotificationsOff)
        compose.onAllNodes(hasPlainText("Reminder set for 5:00 PM")).assertCountEquals(0)
        compose
            .onAllNodes(hasPlainText("Reminder set for 5:00 PM, but notifications are off for this alert, so it can't sound."))
            .assertCountEquals(1)
        compose.onAllNodesWithText("Open notification settings").assertCountEquals(1)
    }

    @Test
    fun theSheetSaysAnExistingInexactReminderMayComeEarly() {
        sheet(ReminderDelivery.About)
        compose.onAllNodes(hasPlainText("Reminder set for 5:00 PM")).assertCountEquals(0)
        compose
            .onAllNodes(hasText("Alert set for about 5:00", substring = true))
            .assertCountEquals(1)
    }

    @Test
    fun theRoutePickersCurrentTerminalStaysAnAction() {
        var picked: BrowseRoute? = null
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                RoutePicker(Demo.snapshot(), BrowseRoute("sf-ferry-building", "alameda-seaplane"), { picked = it }, {})
            }
        }
        val current = compose.onNodeWithText("San Francisco Ferry Building").fetchSemanticsNode().config
        // Compose removes the click action from a node marked selected, so the state is in words.
        assertNotEquals(true, current.getOrNull(SemanticsProperties.Selected))
        assertEquals("Selected", current.getOrNull(SemanticsProperties.StateDescription))
        assertTrue(SemanticsActions.OnClick in current)
        val other = compose.onNodeWithText("Oakland Ferry Terminal").fetchSemanticsNode().config
        assertEquals("Not selected", other.getOrNull(SemanticsProperties.StateDescription))
        // Keeping the current terminal moves on to "Going to", where the current destination is marked the same way.
        compose.onNodeWithText("San Francisco Ferry Building").performClick()
        compose.onNodeWithText("Going to").fetchSemanticsNode()
        val to = compose.onNodeWithText("Alameda Seaplane Lagoon Ferry Terminal").fetchSemanticsNode().config
        assertEquals("Selected", to.getOrNull(SemanticsProperties.StateDescription))
        assertTrue(SemanticsActions.OnClick in to)
        compose.onNodeWithText("Alameda Seaplane Lagoon Ferry Terminal").performClick()
        assertEquals(BrowseRoute("sf-ferry-building", "alameda-seaplane"), picked)
    }
}
