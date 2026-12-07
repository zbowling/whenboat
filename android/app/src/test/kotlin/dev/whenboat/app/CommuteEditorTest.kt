package dev.whenboat.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.here.BundledTravelTable
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.CommuteSettings
import dev.whenboat.app.ui.CommuteEditor
import dev.whenboat.app.ui.bandParking
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.travelBand
import kotlinx.coroutines.runBlocking
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The commute editor stores what it shows. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h2400dp-xxhdpi")
class CommuteEditorTest {
    @get:Rule val compose = createComposeRule()

    /**
     * Review 2026-12-06, finding 2 (Android's form): answering "No, add minutes
     * for it" shows `Parking and walk to the gate` at 5 min, and those 5 count
     * in the typed minutes (15). Review of that fix: the number stays unsaved
     * until the stepper moves (travel-time.md, "Stored as null until the rider
     * sets it"), so the location band keeps the table's park-and-walk: for the
     * acceptance spot driving to Oakland, an upper bound of 28, never the 23 a
     * saved 5 gave (a leave-by up to 5 min later than before the fix).
     */
    @Test
    fun answeringNoCountsTheStepperButLeavesTheBandTheTablesParking() {
        val start = Demo.settings.commutes.single()
        var draft: CommuteSettings = start.copy(evening = start.evening.copy(mode = AccessMode.Drive, minutes = 10))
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
        compose.onNodeWithText("No, add minutes for it").performScrollTo().performClick()
        compose.runOnIdle {
            assertEquals(false, draft.evening.includesParkingAndWalk)
            assertNull(draft.evening.parkingAndWalkMinutes)
            assertEquals(15, draft.evening.totalAccessMinutes)
        }
        val dir = File(System.getProperty("user.dir"), "src/main/assets")
        assumeTrue("travel table not shipped", File(dir, "travel/sfbay-travel.deflate").isFile)
        val bundled = BundledTravelTable({ File(dir, it).takeIf(File::isFile)?.inputStream() }, "sfbay")
        val table = assertNotNull(runBlocking { bundled.table() })
        val now = parseInstant("2026-12-06T13:15:00-08:00")
        val fix = Fix(37_812_345, -122_276_543, 5.0, null, now)

        fun hi(parking: Int?) =
            assertIs<TravelLookup.Found>(travelBand(table, "oakland", TravelMode.Drive, fix, now, parking, null))
                .band.hiMinutes
        assertEquals(28, hi(null), "the table's park-and-walk at Oakland")
        assertTrue(hi(draft.evening.bandParking()) >= hi(null), "the band never smaller than the table's")
        // Once the rider moves the stepper, the band takes their number.
        assertEquals(20, draft.evening.copy(parkingAndWalkMinutes = 20).bandParking())
    }

    /**
     * Driver defaults (travel-time.md, "Driver defaults"): with the terminal's
     * usual parking known, answering "No, add minutes for it" starts the
     * stepper there (Alameda Seaplane in the demo table: 12) and saves it, so
     * the plan and a location band take the number on screen; the total names
     * both plans and one help line says why. A number under the usual gets one
     * calm line naming it, and is never rewritten.
     */
    @Test
    fun answeringNoStartsAtTheTerminalsUsualParkingAndSaysTheLine() {
        val start = Demo.settings.commutes.single()
        var draft by mutableStateOf(start.copy(morning = start.morning.copy(mode = AccessMode.Drive, minutes = 4)))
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
                    driver = DriverDefaults.of(DemoTravel.table),
                )
            }
        }
        val line = "Busy boats from Alameda Seaplane get 8 min more for the boarding line."
        val usual = "WhenBoat’s usual for Alameda Seaplane is 12 min."
        compose.onNodeWithText(line).assertDoesNotExist()
        compose.onNodeWithText("No, add minutes for it").performScrollTo().performClick()
        compose.runOnIdle {
            assertEquals(false, draft.morning.includesParkingAndWalk)
            assertEquals(12, draft.morning.parkingAndWalkMinutes)
            assertEquals(16, draft.morning.totalAccessMinutes)
            assertEquals(12, draft.morning.bandParking())
        }
        compose.onNodeWithText("You'll leave 21 min before departure, 29 min before a busy boat.").assertExists()
        compose.onNodeWithText(line).assertExists()
        compose.onNodeWithText(usual).assertDoesNotExist()
        compose.runOnIdle { draft = draft.copy(morning = draft.morning.copy(parkingAndWalkMinutes = 6)) }
        compose.onNodeWithText(usual).assertExists()
        compose.onNodeWithText("You'll leave 15 min before departure, 23 min before a busy boat.").assertExists()
    }
}
