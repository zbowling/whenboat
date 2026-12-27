package dev.whenboat.app

import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.SuspendedBoats
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.BrowseSettings
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Suspension
import dev.whenboat.core.model.BoatSuspension
import dev.whenboat.core.model.SuspendedService
import dev.whenboat.core.model.SuspensionState
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Duration

/**
 * The shuttle pair while the operator's alert calls it suspended
 * (docs/domain/suspensions.md): the word in the countdown's place, and the
 * marked rows. Goldens: app/src/test/screenshots/suspended_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class SuspendedScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    private fun show(
        name: String,
        state: SuspensionState,
        dark: Boolean = false,
    ) {
        val now = ConnectionTimetable.TUE_MORNING.plus(Duration.ofHours(3))
        val timetable = ConnectionTimetable.snapshot()
        val off = Suspension("FX", null, now.plus(Duration.ofHours(2)), BoatSuspension(state, SuspendedService.Shuttle))
        val settings = AppSettings(browse = BrowseSettings(from = ConnectionTimetable.JACK_LONDON, to = ConnectionTimetable.BOHOL))
        val marked = timetable.copy(suspended = SuspendedBoats(listOf(off), now.plus(Duration.ofDays(1))))
        val ui = mainUiState(UiInputs(marked, settings, emptyList(), now, ConnectionTimetable.ZONE, ClockFormat.H12), null)
        compose.setContent {
            WhenBoatTheme(dark = dark, highContrast = false) {
                MainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions())
            }
        }
        compose.onNodeWithText("Shuttle service", useUnmergedTree = true).assertExists()
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    @Test
    fun suspended() = show("suspended_main", SuspensionState.Suspended)

    @Test
    fun suspendedDark() = show("suspended_main_dark", SuspensionState.Suspended, dark = true)

    @Test
    fun unconfirmed() = show("suspended_unconfirmed", SuspensionState.Unconfirmed)
}
