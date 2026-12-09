package dev.whenboat.app.woodstock

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.FakeAlarmScheduler
import dev.whenboat.app.FakeGate
import dev.whenboat.app.RecordingPoster
import dev.whenboat.app.reminders.InMemoryReminderStore
import dev.whenboat.app.reminders.ReminderManager
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.variant.variantStopLabel
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.test.runTest
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * The reminder's words name the docks as the sheet's From and To rows do
 * (store review 2026-12-09: the alert card read `Alameda Bohol Circle → Jack
 * London Water Shuttle` under rows saying `Alameda Landing` and `Jack London
 * Square`, in every language). The sheet, the notification it arms and the
 * alert it posts all take Woodstock's dock labels; the saved reminder keeps
 * the data's ids.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class WoodstockReminderNamesTest {
    @get:Rule val compose = createComposeRule()

    private val board = ShuttleFixture.snapshot().dayBoard(Docks.ALAMEDA, Docks.JACK_LONDON, "2026-12-08", ShuttleFixture.TUE)!!
    private val sailing = board.sailings.first { it.scheduledDeparture == "2026-12-08T17:26:00-08:00" }

    @Test
    fun theAlertCardNamesTheDocksAsTheRowsDo() {
        val st =
            SheetState(
                fromId = Docks.ALAMEDA,
                toId = Docks.JACK_LONDON,
                date = "2026-12-08",
                sailingId = sailing.id,
                accessMinutes = 8,
                marginMinutes = 2,
                mode = null,
                sound = ReminderSound.Horn,
            )
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                ReminderSheetContent(
                    // The board as MainActivity hands it over: the data's names.
                    SheetView(
                        st,
                        board,
                        ShuttleFixture.TUE,
                        ClockFormat.H12,
                        null,
                        emptyList(),
                        fromLabel = variantStopLabel(board.from),
                        toLabel = variantStopLabel(board.to),
                    ),
                    {},
                    {},
                    {},
                    {},
                )
            }
        }
        compose.onNodeWithText("Alameda Landing → Jack London Square", substring = true).assertExists()
        compose.onAllNodesWithText("Bohol", substring = true).assertCountEquals(0)
        compose.onAllNodesWithText("Water Shuttle", substring = true).assertCountEquals(0)
    }

    @Test
    fun theNotificationNamesTheDocksToo() =
        runTest {
            val clock = MutableClock(ShuttleFixture.TUE)
            val store = InMemoryReminderStore()
            val poster = RecordingPoster()
            val manager = ReminderManager(store, FakeAlarmScheduler(), FakeGate(), poster, clock)
            manager.arm(board, ReminderRequest(sailing.id, Plan(8, 2), ReminderSound.Horn), ClockFormat.H12)
            val armed = store.current().reminders.single()
            val body = "Leave now for the 5:26 PM ferry from Alameda Landing to Jack London Square."
            assertEquals(body, armed.body)
            assertEquals(Docks.ALAMEDA to Docks.JACK_LONDON, armed.fromId to armed.toId)
            // The alarm goes off at 5:16: the alert it posts says the same.
            clock.set(parseInstant("2026-12-08T17:16:00-08:00"))
            manager.onAlarm(armed.key, { board }, ClockFormat.H12)
            assertEquals(listOf(body), poster.leaves.map { it.second })
        }
}
