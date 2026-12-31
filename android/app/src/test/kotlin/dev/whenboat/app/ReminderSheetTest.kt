package dev.whenboat.app

import android.app.Application
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.SuspendedBoats
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.boardFrom
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.sheetAlternatives
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.Suspension
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.BoatSuspension
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.SuspendedService
import dev.whenboat.core.model.SuspensionState
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue

/** The reminder sheet's boat and the ones it offers in its place (docs/domain/leave-time.md, "Catch this boat"). */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1200dp-xxhdpi")
class ReminderSheetTest {
    @get:Rule val compose = createComposeRule()

    private val sf = "sf-ferry-building"
    private val seaplane = "alameda-seaplane"

    /** Past the leave time of the day's last boat, the 9:05 PM. */
    private val evening = parseInstant("2026-12-07T20:50:00-08:00")

    private fun id(
        trip: String,
        date: String = "2026-12-07",
    ) = "sfbay:$date:$trip:$sf:$seaplane"

    private fun board(
        now: Instant = Demo.now,
        snapshot: TimetableSnapshot = Demo.snapshot(),
    ) = snapshot.boardFrom(sf, seaplane, "2026-12-07", now)!!

    private fun DepartureBoard.changing(
        trip: String,
        change: (Sailing) -> Sailing?,
    ) = copy(sailings = sailings.mapNotNull { if (it.id == id(trip)) change(it) else it })

    private fun sheet(trip: String) = SheetState(sf, seaplane, "2026-12-07", id(trip), 15, 5, null, ReminderSound.Horn)

    private fun offers(
        st: SheetState,
        board: DepartureBoard,
        now: Instant = Demo.now,
    ) = sheetAlternatives(st.following(board), board, now, ClockFormat.H12, "en")

    @Test
    fun theLastBoatOffersTomorrows() {
        val tomorrow =
            listOf(
                id("T0710", "2026-12-08") to "Use the 7:10 AM ferry tomorrow",
                id("T0840", "2026-12-08") to "Use the 8:40 AM ferry tomorrow",
            )
        assertEquals(tomorrow, offers(sheet("A7"), board(evening), evening))
        val cancelled = board().changing("A7") { it.copy(status = SailingStatus.Cancelled) }
        assertEquals(tomorrow, offers(sheet("A7"), cancelled))
    }

    @Test
    fun aSuspendedBoatIsNeverOffered() {
        val at = parseInstant("2026-12-07T17:02:00-08:00")
        val route = board().sailings.first().routeId!!
        val off =
            Suspension(
                route,
                parseInstant("2026-12-07T18:00:00-08:00"),
                parseInstant("2026-12-07T18:30:00-08:00"),
                BoatSuspension(SuspensionState.Suspended, SuspendedService.Ferry),
            )
        val marked = Demo.snapshot().copy(suspended = SuspendedBoats(listOf(off), Instant.MAX))
        assertEquals(listOf(id("T1805"), id("T1900")), offers(sheet("T1720"), board(at), at).map { it.first })
        assertEquals(listOf(id("T1900"), id("T2010")), offers(sheet("T1720"), board(at, marked), at).map { it.first })
    }

    /** A new timetable renames the trip while the sheet is open, then drops it: never a boat before the one they chose. */
    @Test
    fun theOpenSheetFollowsItsBoatUntilItIsGone() {
        val open = sheet("T1720").following(board())
        assertEquals("2026-12-07T17:20:00-08:00", open.scheduledDeparture)
        val renamed = board().changing("T1720") { it.copy(id = id("N1720"), tripId = "N1720") }
        assertEquals(id("N1720"), open.following(renamed).sailingId)
        val gone = board().changing("T1720") { null }
        assertEquals(open, open.following(gone))
        assertEquals(listOf(id("T1805"), id("T1900")), offers(open, gone).map { it.first })
        // No board ever listed it: there is no departure to look after.
        assertEquals(sheet("T1720"), sheet("T1720").following(gone))
        assertEquals(emptyList(), offers(sheet("T1720"), gone))
    }

    @Test
    fun aGoneBoatKeepsTheSheetAndSaysSo() {
        val open = sheet("T1720").following(board())
        val gone = board().changing("T1720") { null }
        val picked = mutableListOf<String>()
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                ReminderSheetContent(
                    SheetView(open, gone, Demo.now, ClockFormat.H12, null, offers(open, gone)),
                    {},
                    {},
                    {},
                    { picked += it },
                )
            }
        }
        compose.onNodeWithText("5:20\u00A0PM", substring = true).assertExists()
        compose.onNodeWithText("That sailing is no longer in the timetable", substring = true).assertExists()
        compose.onNodeWithText("Set leave alert").assertDoesNotExist()
        compose.onNodeWithText("Use the 6:05\u00A0PM ferry").performScrollTo().performClick()
        assertEquals(listOf(id("T1805")), picked)
    }

    /** Monday 9 PM, and Tuesday's file didn't come with the timetable: its 7:10 may still run, and its alert stays. */
    @Test
    fun aDayWithNoTimetableIsNotAGoneBoat() {
        val tuesday = "2026-12-08"
        val night = parseInstant("2026-12-07T21:00:00-08:00")
        val alert =
            Demo.reminder.copy(
                key = "sfbay|$tuesday|T0710|$sf",
                serviceDate = tuesday,
                tripId = "T0710",
                sailingId = id("T0710", tuesday),
                scheduledDeparture = "${tuesday}T07:10:00-08:00",
                fireAt = parseInstant("${tuesday}T06:45:00-08:00").toEpochMilli(),
            )
        val open = sheet("T0710").copy(date = tuesday, sailingId = alert.sailingId, scheduledDeparture = alert.scheduledDeparture)
        val missing = Demo.snapshot().run { copy(days = days - tuesday) }.boardFrom(sf, seaplane, tuesday, night)!!
        assertEquals(open, open.following(missing))
        assertEquals(emptyList(), offers(open, missing, night), "not Wednesday's 7:10")
        val removed = mutableListOf<String>()
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                val view = SheetView(open, missing, night, ClockFormat.H12, alert, offers(open, missing, night))
                ReminderSheetContent(view, {}, {}, { removed += it }, {})
            }
        }
        compose.onNodeWithText("7:10\u00A0AM", substring = true).assertExists()
        compose.onNodeWithText("No verified timetable for tomorrow yet").assertExists()
        compose.onNodeWithText("no longer in the timetable", substring = true).assertDoesNotExist()
        compose.onNodeWithText("Reminder set for 6:45\u00A0AM").assertExists()
        compose.onNodeWithText("Remove reminder").performScrollTo().performClick()
        assertEquals(listOf(alert.key), removed)
    }

    /** `Set alert` as the timetable drops the boat: gone on Monday, which is verified, but not in March, which isn't. */
    @Test
    fun setAlertSaysADroppedBoatIsGoneOnlyOnAVerifiedDate() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        runBlocking {
            app.graph.start()
            app.graph.setDemo(DemoConfig(fixedNow = Demo.now))
        }
        val vm = AppViewModel(app, SavedStateHandle())

        fun until(done: () -> Boolean) {
            val end = System.currentTimeMillis() + 10_000
            while (!done() && System.currentTimeMillis() < end) {
                shadowOf(Looper.getMainLooper()).idle()
                Thread.sleep(5)
            }
            assertTrue(done(), "timed out")
        }

        fun setAlert(date: String): String {
            vm.sheets.open(sf, seaplane, date, id("DROPPED", date))
            vm.sheets.arm()
            until {
                vm.sheets.state.value
                    ?.outcome != null
            }
            return assertIs<ArmOutcome.Unknown>(
                vm.sheets.state.value
                    ?.outcome,
            ).message
        }
        until { vm.main.value?.answer != null }
        assertEquals("That sailing is no longer in the timetable", setAlert("2026-12-07"))
        assertEquals("No verified timetable for Mon Mar 15 yet", setAlert("2027-03-15"))
    }

    /** The margin goes to 60 minutes. A higher one shows as it is, and only goes down. */
    @Test
    fun theMarginStopsAtAnHour() {
        var st by mutableStateOf(sheet("T1720").copy(accessMinutes = 0, marginMinutes = 59))
        val board = board()
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                ReminderSheetContent(SheetView(st, board, Demo.now, ClockFormat.H12, null, emptyList()), { st = it(st) }, {}, {}, {})
            }
        }
        val more = compose.onNodeWithContentDescription("More: Boarding margin")
        more.performScrollTo().performClick()
        assertEquals(60, st.marginMinutes)
        more.assertIsNotEnabled()
        st = st.copy(marginMinutes = 75)
        more.assertIsNotEnabled()
        compose.onNodeWithText("75 min").assertExists()
        compose.onNodeWithContentDescription("Less: Boarding margin").performClick()
        assertEquals(74, st.marginMinutes)
    }
}
