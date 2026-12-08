package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.TerminalChoice
import dev.whenboat.app.ui.TimingSection
import dev.whenboat.app.ui.TripSettingsUi
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.tripRows
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.sheetAccessMinutes
import dev.whenboat.core.engine.sheetCannotLine
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.LocalDate
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Bike to the terminal (docs/domain/travel-time.md "Bike"): `Bike` in
 * `Getting there` reads the travel table's bike layer exactly as walk and
 * drive read theirs, on the demo's synthetic table and an injected fix. Every
 * word on screen is the engine's (`13 min bike ride from here`, `Can't bike to
 * the 5:20 ferry in time`, `can't bike there in time`); the app only chooses
 * the layer. A table without a bike layer, and a terminal the rider reaches
 * their own way, keep the usual time: never a walker's or a driver's figure.
 * Goldens: app/src/test/screenshots/bike_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class BikeTripTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val at1648 = Demo.now
    private val at1710 = parseInstant("2026-12-07T17:10:00-08:00")
    private val bike = TripDemo.located.copy(gettingThere = GettingThere.Bike.wire, gettingThereAsked = true)
    private val seeded = bike.copy(seed = TripSeed(TripDemo.SF, TripDemo.SEAPLANE))

    private fun main(inputs: UiInputs) = mainUiState(inputs, null)

    private fun capture(
        name: String,
        dark: Boolean = false,
        content: @Composable () -> Unit,
    ) {
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    private fun screen(
        name: String,
        inputs: UiInputs,
        dark: Boolean = false,
    ) {
        val state = main(inputs)
        capture(name, dark) { MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions()) }
    }

    // ── The answer ──

    /**
     * About 1.4 km up Market Street at 4:48 PM: the ride's band, its boarding minute and the bike's own words,
     * with a fresh install's `Arrive early` (5 since build 4).
     */
    @Test
    fun aBikeRideAwayTheLeaveTimeIsTheRides() {
        val m = main(TripDemo.inputs(at1648, settings = bike, spot = TripDemo.downtown))
        assertEquals(TravelMode.Bike, m.here?.mode)
        val answer = assertNotNull(m.answer)
        assertEquals("Leave in 14 min", answer.text.headline)
        assertEquals("Leave here by 5:02 · 5:20 ferry", answer.text.detail)
        assertTrue(m.footnote.startsWith("13 min bike ride from here"), m.footnote)
        assertFalse("walk" in m.footnote || "drive" in m.footnote, m.footnote)
        // A look remembers the ride (its minutes and the mode, never where), and a rider on a bike is never asked `Not walking?`.
        assertEquals(TravelMode.Bike, m.est?.mode)
        assertFalse(m.askMode)
    }

    /** The same spot on foot misses the 5:20; on a bike it is the boat to take. */
    @Test
    fun theBoatAWalkerMissesTheRiderCatches() {
        val walk = main(TripDemo.inputs(at1648, spot = TripDemo.downtown))
        val ride = main(TripDemo.inputs(at1648, settings = bike, spot = TripDemo.downtown))
        assertEquals(listOf("Might make the 5:20 ferry if you leave now"), walk.answer?.text?.notes)
        assertEquals(Demo.reminder.sailingId, ride.answer?.primary?.sailingId)
        assertTrue(walk.footnote.startsWith("33 min walk from here"), walk.footnote)
    }

    /** About 6 km out at 5:10 PM: the engine's `Can't bike …`, on the note and on the 5:20's row. */
    @Test
    fun tooFarToRideThereInTime() {
        val m = main(TripDemo.inputs(at1710, settings = seeded, spot = TripDemo.sixKmWest))
        assertEquals(listOf("Can't bike to the 5:20 ferry in time"), m.answer?.text?.notes)
        assertEquals("can't bike there in time", m.rows.first().leave)
        assertTrue(m.footnote.startsWith("39 min bike ride from here"), m.footnote)
    }

    /** At the Ferry Building's gate with a bike: the departure, as for a walker or a driver. */
    @Test
    fun atTheGateWithABike() {
        val m = main(TripDemo.inputs(at1648, settings = bike, spot = TripDemo.atSf))
        val answer = assertNotNull(m.answer)
        assertTrue(answer.atTerminal)
        assertNull(m.est, "a look at the gate is never a date for the usual time")
    }

    /** A table built before bike (beta 2 and 3's): Bike keeps the usual time, never the walk or the drive figure. */
    @Test
    fun aTableWithoutBikeKeepsTheUsualTime() {
        val old =
            DemoTravel.table.copy(
                terminals = DemoTravel.table.terminals.mapValues { (_, t) -> t.copy(bike = null, bikeBoardingMinutes = null) },
            )
        val m = main(TripDemo.inputs(at1648, settings = bike, spot = TripDemo.downtown, table = old))
        assertFalse("from here" in m.footnote, m.footnote)
        assertTrue(m.footnote.startsWith("10 min to the terminal"), m.footnote)
        assertNull(m.est)
    }

    /** A migrated bike leg keeps the rider's own minutes until they tap `Use WhenBoat's estimate` (B4). */
    @Test
    fun aMigratedBikeLegKeepsItsMinutes() {
        val own = bike.copy(terminals = mapOf(TripDemo.SF to TerminalTime(typedMinutes = 12, ownTime = true)))
        val m = main(TripDemo.inputs(at1648, settings = own, spot = TripDemo.downtown))
        assertTrue(m.footnote.startsWith("12 min to the terminal"), m.footnote)
        assertFalse("bike ride" in m.footnote, m.footnote)
    }

    // ── The reminder sheet ──

    /** The sheet for the 5:20 at 5:10 PM, 6 km out: the engine's cannot line for a bike. */
    @Test
    fun theSheetSaysTheRideCantMakeIt() {
        val m = main(TripDemo.inputs(at1710, settings = seeded, spot = TripDemo.sixKmWest))
        val board = assertNotNull(m.board)
        val line = sheetCannotLine(board, Demo.reminder.sailingId, m.route!!.plan, m.here, at1710, ClockFormat.H12)
        assertEquals("Can't bike to the 5:20 PM ferry in time", line)
        val sailing = board.sailings.first { it.id == Demo.reminder.sailingId }
        val sheet = sheetAccessMinutes(board, sailing, m.route.plan, m.here, null, at1710, ClockFormat.H12)
        val st =
            SheetState(
                fromId = TripDemo.SF,
                toId = TripDemo.SEAPLANE,
                date = "2026-12-07",
                sailingId = sailing.id,
                accessMinutes = sheet.minutes,
                marginMinutes = 5,
                mode = AccessMode.Bike,
                sound = ReminderSound.Horn,
                caption = sheet.caption,
                typedAccessMinutes = 10,
            )
        capture("bike_reminder_sheet_cannot") {
            Box(Modifier.fillMaxSize().background(WB.colors.bg).padding(top = 24.dp)) {
                ReminderSheetContent(SheetView(st, board, at1710, ClockFormat.H12, null, emptyList(), cannotLine = line), {}, {}, {}, {})
            }
        }
    }

    // ── Getting there ──

    /**
     * The main screen's `Getting there` row (mode-picker.md) shows Bike chosen, second of the engine's five, and
     * `Not walking?` is gone: the row answers it.
     */
    @Test
    fun theRowShowsBike() {
        assertEquals(listOf("Walk", "Bike", "Walk or drive", "Drive", "Bus or another way"), GettingThere.entries.map { it.label })
        val m = main(TripDemo.inputs(at1648, settings = bike, spot = TripDemo.downtown))
        assertEquals(GettingThere.Bike, m.gettingThere)
        compose.setContent {
            WhenBoatTheme(
                dark = false,
                highContrast = false,
            ) { MainScreen(m, syncing = false, reduceMotion = true, actions = MainActions()) }
        }
        compose.onNodeWithContentDescription("Bike").assertIsSelected()
        compose.onNodeWithContentDescription("Walk").assertIsNotSelected()
        compose.onAllNodesWithText("Not walking?").assertCountEquals(0)
    }

    /** `Your timing` with location on and Bike chosen, and a ride in the remembered trips. */
    @Test
    @Config(qualifiers = "w393dp-h1700dp-xxhdpi")
    fun settingsWithBike() {
        val effect = main(TripDemo.inputs(at1648, settings = bike, spot = TripDemo.downtown)).paceEffect
        val res = ApplicationProvider.getApplicationContext<android.content.Context>().resources
        val rows =
            tripRows(
                listOf(
                    TripEntry(
                        "2026-12-07",
                        null,
                        TripDemo.SF,
                        TripDemo.SEAPLANE,
                        1005,
                        1008,
                        1040,
                        false,
                        false,
                        TripEstimate(TravelMode.Bike, 13, 7),
                        false,
                    ),
                ),
                Demo.snapshot(),
                ClockFormat.H12,
                res,
                LocalDate.of(2026, 12, 7),
            )
        assertTrue("13 min bike ride away" in rows.single().detail, rows.single().detail)
        assertTrue("13 minute bike ride away" in rows.single().spoken, rows.single().spoken)
        val ends = listOf(TerminalChoice(TripDemo.SF, "San Francisco"), TerminalChoice(TripDemo.SEAPLANE, "Alameda Seaplane"))
        capture("bike_settings_timing") {
            Column(Modifier.fillMaxSize().background(WB.colors.bg).padding(horizontal = Space.gutter)) {
                TimingSection(
                    bike,
                    LocationUi(LocationAccess.Precise, trips = TripSettingsUi(effect = effect, terminals = ends, rows = rows)),
                    {},
                    {},
                    {},
                    {},
                    resumed = 0,
                )
            }
        }
    }

    // ── Goldens of the main screen ──

    @Test fun mainABikeRideAway() = screen("bike_main_ride_away", TripDemo.inputs(at1648, settings = bike, spot = TripDemo.downtown))

    @Test
    fun mainABikeRideAwayDark() =
        screen("bike_main_ride_away_dark", TripDemo.inputs(at1648, settings = bike, spot = TripDemo.downtown), dark = true)

    @Test fun mainCantBikeThere() = screen("bike_main_cannot", TripDemo.inputs(at1710, settings = seeded, spot = TripDemo.sixKmWest))
}
