package dev.whenboat.app

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Two operators in one region at the narrowest width (320 dp), over
 * [TwoOperators] (real data): the footnote's operator words wrap inside the
 * screen, a lapsed operator's pair, and Settings → About.
 * Goldens: app/src/test/screenshots/two_operators_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
// Tall enough for the footnote under the rows.
@Config(sdk = [36], qualifiers = "w320dp-h1000dp-xxhdpi")
class TwoOperatorScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    private fun shot(
        name: String,
        content: @Composable () -> Unit,
    ) {
        compose.setContent { WhenBoatTheme(dark = false, highContrast = false) { content() } }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    private fun main(
        name: String,
        instant: String,
        to: String = "larkspur",
    ) {
        val now = parseInstant(instant)
        val state =
            mainUiState(
                UiInputs(TwoOperators.snapshot(now), TwoOperators.browsing(to), emptyList(), now, "America/Los_Angeles", ClockFormat.H12),
                null,
            )
        shot(name) { MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions()) }
    }

    /** A carried-forward Monday: the boats as usual, `Golden Gate Ferry usual schedule` in the footnote. */
    @Test
    fun carriedForwardDate() {
        main("two_operators_carried_w320", "${TwoOperators.MON14}T16:51:00-08:00")
        // TalkBack hears the footnote in the engine's spoken words (its semantics text).
        compose.onNodeWithText("10 minutes to the terminal, plus 5 minutes' margin. Golden Gate Ferry usual schedule").assertExists()
    }

    /** The second operator has lapsed: Timetable expired, never No boats today. */
    @Test
    fun lapsedOperator() = main("two_operators_expired_w320", "${TwoOperators.JAN11}T08:00:00-08:00")

    /** Settings: About credits both operators and lists each one's last date. */
    @Config(qualifiers = "w320dp-h3000dp-xxhdpi")
    @Test
    fun settingsAbout() {
        val now = parseInstant("${TwoOperators.MON}T16:51:00-08:00")
        shot("two_operators_settings_w320") {
            SettingsScreen(
                settings = TwoOperators.browsing("larkspur"),
                snapshot = TwoOperators.snapshot(now),
                now = now,
                clock = ClockFormat.H12,
                demoOn = false,
                syncing = false,
                actions = SettingsActions({}, {}, {}, {}, {}, {}, {}),
            )
        }
    }
}
