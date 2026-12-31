package dev.whenboat.app.woodstock

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** Settings → About's timetable, as in WhenBoat: the version the support page asks for, and `Update now`. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1500dp-xxhdpi")
class WoodstockAboutTest {
    @get:Rule val compose = createComposeRule()

    private var asked = 0

    private fun show(
        snapshot: TimetableSnapshot,
        syncing: Boolean = false,
    ) = compose.setContent {
        WhenBoatTheme {
            WoodstockSettingsScreen(
                settings = ShuttleFixture.settings(),
                snapshot = snapshot,
                now = ShuttleFixture.TUE,
                clock = ClockFormat.H12,
                demoOn = false,
                syncing = syncing,
                actions = SettingsActions({}, {}, {}, { asked++ }, {}, {}),
            )
        }
    }

    /** The version and the shuttle's own operator, not the others the same timetable holds. */
    @Test
    fun theTimetablesVersionAndUpdateNow() {
        show(ShuttleFixture.withOperatorAttribution())
        val summary = "San Francisco Bay Ferry · version sfbay-0c9bb157 · verified Tue Dec 1 – Sun Feb 28"
        compose.onNodeWithText(summary, substring = true).performScrollTo().assertExists()
        compose.onNodeWithText("Golden Gate Ferry", substring = true).assertDoesNotExist()
        compose.onNodeWithText("Updated Today, 4:52\u00a0PM", substring = true).assertExists()
        compose.onNodeWithText("Update now").performScrollTo().performClick()
        assertEquals(1, asked)
    }

    @Test
    fun updateNowSaysItIsUpdating() {
        show(ShuttleFixture.withOperatorAttribution(), syncing = true)
        compose.onNode(hasText("Update now") and hasText("Updating…")).assertIsNotEnabled()
    }

    @Test
    fun aFailedUpdateSaysTheSavedTimetableWorks() {
        show(ShuttleFixture.withOperatorAttribution().copy(lastSyncError = "offline"))
        compose.onNodeWithText("Couldn't update. The saved timetable still works.").assertExists()
    }

    @Test
    fun theDemoTimetableHasNothingToUpdate() {
        show(ShuttleFixture.snapshot())
        compose.onNodeWithText("Demo timetable (synthetic) · version", substring = true).assertExists()
        compose.onNodeWithText("Update now").assertDoesNotExist()
    }
}
