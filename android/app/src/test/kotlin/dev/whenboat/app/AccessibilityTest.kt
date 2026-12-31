package dev.whenboat.app

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsConfiguration
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.trips.nearTerminals
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.CommuteEditor
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.Navigator
import dev.whenboat.app.ui.PickedBoat
import dev.whenboat.app.ui.ReminderDelivery
import dev.whenboat.app.ui.ReminderSheet
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.RouteStop
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsScreen
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.Stepper
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.TripMemoryScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.sheetZoneNote
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.windowTime
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.LiveLine
import dev.whenboat.core.engine.Plan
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
    fun aRowPastItsLeaveTimeStillShowsItsBoat() {
        main(now = parseInstant("2026-12-07T17:05:00-08:00"))
        // Still in port, so it might be made: a button, as a boat you can still catch, the one already in the panel too.
        val rows =
            listOf(
                "5:20 PM ferry, past leave time, arrives at 5:45 PM",
                "6:05 PM ferry, leave by 5:45 PM, arrives at 6:30 PM",
                "7:00 PM ferry, leave by 6:40 PM, arrives at 7:25 PM",
            )
        for (row in rows) {
            val c = config(row)
            assertEquals(Role.Button, c.getOrNull(SemanticsProperties.Role), row)
            assertEquals("Show this ferry", c.getOrNull(SemanticsActions.OnClick)?.label, row)
        }
    }

    /** The panel on a boat past its leave time offers `On my way` and the way back, and no reminder: its time has gone. */
    @Test
    fun aPanelPastItsLeaveTimeOffersOnMyWayAndNoReminder() {
        val now = parseInstant("2026-12-07T17:05:00-08:00")
        val inputs = UiInputs(Demo.snapshot(DemoConfig()), Demo.settings, emptyList(), now, tz, ClockFormat.H12)
        val past = mainUiState(inputs, null).rows.first().sailingId
        val state = mainUiState(inputs.copy(picked = PickedBoat("sf-ferry-building", "alameda-seaplane", past)), null)
        assertEquals("Leave now", state.answer!!.text.headline)
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) { MainScreen(state, false, true, MainActions(onMyWay = {})) }
        }
        compose.onAllNodes(hasPlainText("On my way")).assertCountEquals(1)
        compose.onAllNodes(hasPlainText("Show 6:05 ferry")).assertCountEquals(1)
        compose.onAllNodes(hasPlainText("Remind me to leave")).assertCountEquals(0)
    }

    /**
     * The boat you're on (commute-model.md section 4) is one plain-text node,
     * heard `5:20 PM ferry, departed, arrives at 5:45 PM`, above the rows: no
     * role, no action (it has no reminder), never "disabled".
     */
    @Test
    fun theBoatYoureOnIsOnePlainTextLineAboveTheRows() {
        main(now = parseInstant("2026-12-07T17:30:00-08:00"))
        val aboard = config("5:20 PM ferry, departed, arrives at 5:45 PM")
        assertNull(aboard.getOrNull(SemanticsProperties.Role))
        assertFalse(SemanticsProperties.Disabled in aboard)
        assertNull(aboard.getOrNull(SemanticsActions.OnClick))
        val aboardTop =
            compose
                .onNode(
                    hasContentDescription("5:20 PM ferry, departed, arrives at 5:45 PM"),
                ).fetchSemanticsNode()
                .boundsInRoot.top
        val nextTop =
            compose
                .onNode(
                    hasContentDescription("6:05 PM ferry, leave by 5:45 PM, arrives at 6:30 PM"),
                ).fetchSemanticsNode()
                .boundsInRoot.top
        assertTrue(aboardTop < nextTop, "above the upcoming rows")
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
        config("5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM, reminder set for 5:00 PM, but notifications are off")
        compose.onAllNodes(hasPlainText("Reminder set · notifications are off")).assertCountEquals(1)
    }

    @Test
    fun anInexactReminderIsReadAsAbout() {
        main(reminders = listOf(Demo.reminder.copy(exact = false)))
        config("5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM, reminder set for about 5:00 PM")
        compose.onAllNodes(hasPlainText("Reminder set · about 5:00 PM")).assertCountEquals(1)
    }

    private fun sheet(
        delivery: ReminderDelivery,
        outcome: ArmOutcome? = null,
    ) {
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
                outcome = outcome,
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

    /**
     * Away from the timetable's zone the alert block says `Times in Pacific
     * Time` under the summary, as on Apple; at home it says nothing.
     */
    @Test
    fun theSheetSaysTheTimetablesZoneAwayFromIt() {
        val snap = Demo.snapshot()
        val board = snap.dayBoard("sf-ferry-building", "alameda-seaplane", "2026-12-07", Demo.now)!!
        val plan = Plan(15, 5)
        assertEquals(null, sheetZoneNote(board, Demo.now, plan, board.timeZone, ClockFormat.H12))
        val note = sheetZoneNote(board, Demo.now, plan, "America/New_York", ClockFormat.H12)
        assertEquals("Times in Pacific Time", note)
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
                ReminderSheet(SheetView(st, board, Demo.now, ClockFormat.H12, null, emptyList(), zoneNote = note), {}, {}, {}, {}, {})
            }
        }
        compose.onNodeWithText("Times in Pacific Time", substring = true, useUnmergedTree = true).assertExists()
    }

    /**
     * The sheet's first TalkBack stop is its content. There's no
     * "Drag handle" node (the handle is drawn without semantics), and
     * Material's scrim ("Close sheet") is ordered after the sheet. Semantics
     * only: TalkBack itself is checked by hand on an emulator.
     */
    @Test
    fun theSheetHasNoDragHandleStopAndItsScrimComesAfterTheContent() {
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
                ReminderSheet(SheetView(st, board, Demo.now, ClockFormat.H12, null, emptyList()), {}, {}, {}, {}, {})
            }
        }
        compose.onNodeWithText("Remind me to leave").assertExists()
        compose.onAllNodes(hasContentDescription("Drag handle"), useUnmergedTree = true).assertCountEquals(0)
        val scrim = compose.onNode(hasContentDescription("Close sheet")).fetchSemanticsNode().config
        assertEquals(1f, scrim.getOrNull(SemanticsProperties.TraversalIndex))
        compose
            .onNode(
                SemanticsMatcher.expectValue(SemanticsProperties.TraversalIndex, 0f) and hasAnyDescendant(hasText("Remind me to leave")),
            ).assertExists()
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

    /** The engine's words, with this app's name. */
    @Test
    fun theSheetSaysNotificationsAreOffWhenTheAlertCouldNotBeSet() {
        sheet(ReminderDelivery.OnTime, ArmOutcome.NotificationsOff)
        compose
            .onAllNodes(hasPlainText("Notifications are off for WhenBoat, so no alert was set."))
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
        val picked = mutableListOf<String>()
        var stop by mutableStateOf(RouteStop.From)
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                RoutePicker(stop, Demo.snapshot(), BrowseRoute("sf-ferry-building", "alameda-seaplane"), { picked += it }, {})
            }
        }
        val current = compose.onNodeWithText("San Francisco Ferry Building").fetchSemanticsNode().config
        // Compose removes the click action from a node marked selected, so the state is in words.
        assertNotEquals(true, current.getOrNull(SemanticsProperties.Selected))
        assertEquals("Selected", current.getOrNull(SemanticsProperties.StateDescription))
        assertTrue(SemanticsActions.OnClick in current)
        val other = compose.onNodeWithText("Oakland Ferry Terminal").fetchSemanticsNode().config
        assertEquals("Not selected", other.getOrNull(SemanticsProperties.StateDescription))
        // Picking closes it: the hint says "choose", never "toggle".
        assertEquals("choose", other.getOrNull(SemanticsActions.OnClick)?.label)
        compose.onNodeWithText("Leaving from").assertExists()
        compose.onNodeWithText("San Francisco Ferry Building").performClick()
        assertEquals(listOf("sf-ferry-building"), picked, "one tap")
        // On TO the current destination is marked the same way, among the terminals FROM's boats go to.
        stop = RouteStop.To
        compose.onNodeWithText("Going to").assertExists()
        compose.onNodeWithText("San Francisco Ferry Building").assertDoesNotExist()
        // `All terminals` heads the TO list too, as on Apple, so heading navigation lands on it.
        assertTrue(SemanticsProperties.Heading in compose.onNodeWithText("ALL TERMINALS").fetchSemanticsNode().config)
        val to = compose.onNodeWithText("Alameda Seaplane Lagoon Ferry Terminal").fetchSemanticsNode().config
        assertEquals("Selected", to.getOrNull(SemanticsProperties.StateDescription))
        assertTrue(SemanticsActions.OnClick in to)
        compose.onNodeWithText("Alameda Seaplane Lagoon Ferry Terminal").performClick()
        assertEquals(listOf("sf-ferry-building", "alameda-seaplane"), picked)
    }

    /**
     * "Selected" is said once on `Leaving from` (commute-model.md "Near you"): on `Closest to me` while automatic,
     * else on the FROM under `Near you` when it is listed there, else under `All terminals`. The radios stay filled.
     */
    @Test
    fun theRoutePickerSaysSelectedOnce() {
        val snapshot = Demo.snapshot()
        val near = snapshot.nearTerminals(listOf("alameda-bohol-circle", "alameda-seaplane"))
        var route by mutableStateOf(BrowseRoute("alameda-seaplane", "sf-ferry-building"))
        var automatic by mutableStateOf(true)
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                RoutePicker(
                    RouteStop.From,
                    snapshot,
                    route,
                    {},
                    {},
                    onClosest = {},
                    closestValue = "Not found yet",
                    near = near,
                    automatic = automatic,
                )
            }
        }
        val states = { name: String ->
            compose.onAllNodes(hasText(name)).fetchSemanticsNodes().map { it.config.getOrNull(SemanticsProperties.StateDescription) }
        }
        val saidSelected = {
            compose.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, "Selected")).fetchSemanticsNodes().size
        }
        val closest = {
            compose
                .onNodeWithText("Closest to me")
                .fetchSemanticsNode()
                .config
                .getOrNull(SemanticsProperties.StateDescription)
        }
        val seaplane = "Alameda Seaplane Lagoon Ferry Terminal"
        // Automatic: `Closest to me` alone.
        assertEquals("Selected", closest())
        assertEquals(listOf("Not selected", "Not selected"), states(seaplane), "Near you, then All terminals")
        assertEquals(1, saidSelected())
        // A pick listed under `Near you`: there, and not again under `All terminals`.
        automatic = false
        compose.waitForIdle()
        assertEquals(null, closest())
        assertEquals(listOf("Selected", "Not selected"), states(seaplane))
        assertEquals(1, saidSelected())
        // A pick that isn't near: under `All terminals`.
        route = BrowseRoute("oakland", "sf-ferry-building")
        compose.waitForIdle()
        assertEquals(listOf("Selected"), states("Oakland Ferry Terminal"))
        assertEquals(listOf("Not selected", "Not selected"), states(seaplane))
        assertEquals(1, saidSelected())
    }

    @Test
    fun theTripAndReminderAreSeparateButtons() {
        val state = mainUiState(UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H12), null)
        var active by mutableStateOf(false)
        var reminders = 0
        compose.setContent {
            val actions =
                MainActions(
                    onAnswer = { reminders++ },
                    onMyWay =
                        if (active) {
                            null
                        } else {
                            { active = true }
                        },
                    onStopTrip =
                        if (active) {
                            { active = false }
                        } else {
                            null
                        },
                )
            WhenBoatTheme(dark = false, highContrast = false) { MainScreen(state, false, true, actions) }
        }
        compose.onNodeWithText("On my way").performClick()
        compose.onNodeWithText("Stop").performClick()
        assertEquals(0, reminders)
        compose.onNodeWithText("Remind me to leave").performClick()
        assertEquals(1, reminders)
        assertFalse(active)
    }

    @Test
    fun stopNamesItsBoatWhileThePanelShowsAnotherOne() {
        val state = mainUiState(UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H12), null)
        var stopped = 0
        var ferry by mutableStateOf<LiveLine?>(LiveLine("5:20 ferry", "The 5:20 PM ferry"))
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                MainScreen(state, false, true, MainActions(onStopTrip = { stopped++ }, tripFerry = ferry))
            }
        }
        compose.onNodeWithContentDescription("On my way, The 5:20 PM ferry").assertExists()
        compose.onNodeWithText("Stop").performClick()
        assertEquals(1, stopped)
        ferry = null
        compose.onNodeWithContentDescription("On my way, The 5:20 PM ferry").assertDoesNotExist()
        compose.onNodeWithText("Stop").assertExists()
    }

    /** FROM and TO are 48 dp each, one above the other, and a tap opens the picker on that stop. */
    @Test
    fun eachStopIsAButtonOfItsOwn() {
        val state = mainUiState(UiInputs(Demo.snapshot(), Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H12), null)
        val stops = mutableListOf<RouteStop>()
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) { MainScreen(state, false, true, MainActions(onRoute = { stops += it })) }
        }
        val from = compose.onNode(hasContentDescription("From San Francisco Ferry Building", substring = true))
        val to = compose.onNodeWithContentDescription("To Alameda Seaplane Lagoon Ferry Terminal")
        val (above, below) = listOf(from, to).map { it.getUnclippedBoundsInRoot() }
        assertTrue(above.height >= 47.5.dp && below.height >= 47.5.dp, "$above $below")
        assertTrue(above.bottom <= below.top, "$above $below")
        to.performClick()
        from.performClick()
        assertEquals(listOf(RouteStop.To, RouteStop.From), stops)
    }

    @Test
    fun theFlipButtonNamesTheDirectionItShowsAndTheRouteSaysTheNewOne() {
        main()
        val flip = config("Switch direction")
        assertEquals(
            "show Alameda Seaplane Lagoon Ferry Terminal to San Francisco Ferry Building",
            flip.getOrNull(SemanticsActions.OnClick)?.label,
        )
        for ((stop, hint) in listOf(
            "Evening, automatic. From San Francisco Ferry Building" to "change where you're leaving from",
            "To Alameda Seaplane Lagoon Ferry Terminal" to "change where you're going",
        )) {
            assertEquals(androidx.compose.ui.semantics.LiveRegionMode.Polite, config(stop).getOrNull(SemanticsProperties.LiveRegion))
            assertEquals(hint, config(stop).getOrNull(SemanticsActions.OnClick)?.label)
        }
        // The answer itself is never a live region: it would be re-read every minute.
        assertNull(
            config(
                "Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.",
            ).getOrNull(SemanticsProperties.LiveRegion),
        )
    }

    @Test
    fun aStepperSaysItsNewValueAndTheSheetItsNewAlertTime() {
        sheet(ReminderDelivery.OnTime)
        val more = config("More: Travel to the terminal")
        assertEquals("15 minutes", more.getOrNull(SemanticsProperties.StateDescription))
        assertEquals("15 minutes", config("Less: Travel to the terminal").getOrNull(SemanticsProperties.StateDescription))
        val alert = compose.onNode(hasText("ALERT AT"), useUnmergedTree = false).fetchSemanticsNode().config
        assertEquals(androidx.compose.ui.semantics.LiveRegionMode.Polite, alert.getOrNull(SemanticsProperties.LiveRegion))
    }

    @Test
    fun aRestrictedReminderIsNeverConfirmedInTheSheet() {
        sheet(ReminderDelivery.Restricted)
        compose.onAllNodes(hasPlainText("Reminder set for 5:00 PM")).assertCountEquals(0)
        compose.onAllNodes(hasText("battery use for WhenBoat is restricted", substring = true)).assertCountEquals(1)
        compose.onAllNodesWithText("Allow background battery use").assertCountEquals(1)
    }

    private val settingsActions =
        SettingsActions(onEditCommute = {}, onMakeDefault = {}, update = {}, onSyncNow = {}, onReset = {}, onDemo = {})

    @Test
    fun eachScreenNamesItselfForTalkBack() {
        val snap = Demo.snapshot()
        val inputs = UiInputs(snap, Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H12)
        val timetable = timetableUiState(inputs, "sf-ferry-building", "alameda-seaplane", null)
        // Settings is a tab, not a screen of its own: null here.
        var screen by mutableStateOf<Screen?>(Screen.Main)
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                when (screen) {
                    Screen.Main -> MainScreen(mainUiState(inputs, null), false, true, MainActions())
                    null -> SettingsScreen(Demo.settings, snap, Demo.now, ClockFormat.H12, true, false, settingsActions)
                    is Screen.Timetable -> TimetableScreen(timetable, onBack = {}, onRow = {})
                    is Screen.EditCommute -> Unit
                    Screen.TripMemory -> TripMemoryScreen(emptyList(), onForget = {}, onBack = {})
                }
            }
        }
        val titles =
            listOf(
                Screen.Main to "WhenBoat",
                null to "Settings",
                Screen.Timetable("sf-ferry-building", "alameda-seaplane", null) to "Timetable",
                Screen.TripMemory to "Trips WhenBoat remembers",
            )
        for ((s, title) in titles) {
            screen = s
            compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.PaneTitle, title)).assertExists()
            // One pane title on screen at a time: TalkBack announces it when the screen changes.
            compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.PaneTitle)).assertCountEquals(1)
        }
    }

    /**
     * Back from the commute editor or the timetable, keyboard and
     * D-pad focus lands on the control that opened that screen, not at the
     * top. Clicks go through the semantics action, as a keyboard's Enter does,
     * so the test stays in keyboard input mode.
     */
    @Test
    fun backOnAScreenFocusReturnsToTheControlThatOpenedIt() {
        val snap = Demo.snapshot()
        val main = mainUiState(UiInputs(snap, Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H12), null)
        val nav = Navigator()
        val commute = Demo.settings.commutes.single()
        var settingsTab by mutableStateOf(true)
        compose.setContent {
            val stack by nav.stack.collectAsState()
            val returned by nav.returnedFrom.collectAsState()
            val modes = LocalInputModeManager.current
            LaunchedEffect(Unit) { modes.requestInputMode(InputMode.Keyboard) }
            WhenBoatTheme(dark = false, highContrast = false) {
                when (stack.last()) {
                    Screen.Main -> {
                        if (settingsTab) {
                            SettingsScreen(
                                Demo.settings,
                                snap,
                                Demo.now,
                                ClockFormat.H12,
                                true,
                                false,
                                settingsActions.copy(onEditCommute = { nav.push(Screen.EditCommute(it)) }),
                                returnedFrom = returned,
                                onFocusReturned = nav::focusReturned,
                            )
                        } else {
                            MainScreen(
                                main,
                                false,
                                true,
                                MainActions(
                                    onTimetable = { nav.push(Screen.Timetable("sf-ferry-building", "alameda-seaplane", null)) },
                                ),
                                returnedFrom = returned,
                                onFocusReturned = nav::focusReturned,
                            )
                        }
                    }

                    // Stand-ins: only the way back matters here.
                    is Screen.Timetable, is Screen.EditCommute, Screen.TripMemory -> {
                        androidx.compose.material3.Text("another screen")
                    }
                }
            }
        }

        fun open(node: SemanticsNodeInteraction) = node.performSemanticsAction(SemanticsActions.OnClick)
        open(compose.onNodeWithText(commute.name))
        compose.runOnIdle { nav.pop() }
        compose.onNodeWithText(commute.name).assertIsFocused()
        open(compose.onNodeWithText("Add a commute"))
        compose.runOnIdle { nav.pop() }
        compose.onNodeWithText("Add a commute").assertIsFocused()
        compose.runOnIdle { settingsTab = false }
        open(compose.onNodeWithText("Full timetable"))
        compose.runOnIdle { nav.pop() }
        compose.onNodeWithText("Full timetable").assertIsFocused()
        compose.runOnIdle { assertNull(nav.returnedFrom.value) }
    }

    /** The same back from `Trips WhenBoat remembers`: focus lands on Settings' row for it. */
    @Test
    fun backFromTheRememberedTripsFocusReturnsToTheirRow() {
        val nav = Navigator()
        compose.setContent {
            val stack by nav.stack.collectAsState()
            val returned by nav.returnedFrom.collectAsState()
            val modes = LocalInputModeManager.current
            LaunchedEffect(Unit) { modes.requestInputMode(InputMode.Keyboard) }
            WhenBoatTheme(dark = false, highContrast = false) {
                if (stack.last() == Screen.TripMemory) {
                    TripMemoryScreen(emptyList(), onForget = {}, onBack = { nav.pop() })
                } else {
                    SettingsScreen(
                        TripDemo.located,
                        Demo.snapshot(),
                        Demo.now,
                        ClockFormat.H12,
                        true,
                        false,
                        settingsActions.copy(onTrips = { nav.push(Screen.TripMemory) }),
                        returnedFrom = returned,
                        onFocusReturned = nav::focusReturned,
                    )
                }
            }
        }
        val row = compose.onNodeWithText("Trips WhenBoat remembers")
        row.performSemanticsAction(SemanticsActions.OnClick)
        compose.onNodeWithText("No trips remembered.").assertExists()
        compose.onNodeWithContentDescription("Back").performSemanticsAction(SemanticsActions.OnClick)
        row.assertIsFocused()
    }

    @Test
    fun aStepperSaysOneMinuteNotOneMinutes() {
        var minutes by mutableStateOf(1)
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) { Stepper("Boarding margin", minutes, { minutes = it }) }
        }
        assertEquals("1 minute", config("More: Boarding margin").getOrNull(SemanticsProperties.StateDescription))
        config("Boarding margin: 1 minute")
        compose.onNode(hasContentDescription("More: Boarding margin")).performSemanticsAction(SemanticsActions.OnClick)
        assertEquals("2 minutes", config("More: Boarding margin").getOrNull(SemanticsProperties.StateDescription))
        assertEquals("2 minutes", config("Less: Boarding margin").getOrNull(SemanticsProperties.StateDescription))
    }

    @Test
    fun aCommuteWindowsTimesSayWhatTheySetAndAProblemIsAlwaysALiveRegion() {
        var draft = Demo.settings.commutes.single()
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                CommuteEditor(
                    draft = draft,
                    snapshot = Demo.snapshot(),
                    clock = ClockFormat.H12,
                    isNew = false,
                    isDefault = true,
                    onChange = { draft = it },
                    onSave = {},
                    onDelete = {},
                    onBack = {},
                )
            }
        }
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.PaneTitle, "Edit commute")).assertExists()
        // Each control names its window, so the morning's and the evening's never read alike (A11Y-AND-04).
        assertEquals(
            Role.Button,
            config("Window starts, morning, ${windowTime(draft.morning.start, ClockFormat.H12)}").getOrNull(SemanticsProperties.Role),
        )
        config("Window ends, evening, ${windowTime(draft.evening.end, ClockFormat.H12)}")
        config("More: Boarding margin, morning")
        config("Less: Boarding margin, evening")
        assertEquals(Role.RadioButton, config("Drive, evening").getOrNull(SemanticsProperties.Role))
        // The validation list is there (and a live region) before it has anything to say.
        compose
            .onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, androidx.compose.ui.semantics.LiveRegionMode.Polite))
            .fetchSemanticsNodes()
            .let { assertTrue(it.isNotEmpty()) }
    }
}
