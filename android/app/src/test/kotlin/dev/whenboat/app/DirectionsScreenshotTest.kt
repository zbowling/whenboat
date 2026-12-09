package dev.whenboat.app

import android.app.Application
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.ui.ChromeWords
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The directions button (docs/design/directions.md) where the commute
 * model's goldens (TripScreenshotTest) don't already show it: the journey
 * line in Spanish and Traditional Chinese (placement A, the longest lines),
 * and beside FROM's name (placement B) in dark and at 200 % text. On the
 * demo timetable and its synthetic travel table. Goldens:
 * app/src/test/screenshots/directions_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class DirectionsScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val at1648 = Demo.now
    private val seeded = TripDemo.located.copy(seed = TripSeed(TripDemo.SEAPLANE, TripDemo.SF))

    private fun capture(
        name: String,
        inputs: UiInputs,
        dark: Boolean = false,
    ) {
        val state = mainUiState(inputs, null)
        compose.setContent {
            WhenBoatTheme(dark = dark, highContrast = false) {
                MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions())
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    /** The app's language as the activity passes it: the engine's id and the app's own words from resources. */
    private fun UiInputs.inLanguage(lang: String) =
        copy(lang = lang, words = ChromeWords.from(ApplicationProvider.getApplicationContext<Application>().resources))

    private fun walkAway() = TripDemo.inputs(at1648, spot = TripDemo.downtown)

    private fun refused() = TripDemo.inputs(at1648, settings = seeded, spot = TripDemo.atSf, access = LocationAccess.Denied)

    @Test
    @Config(qualifiers = "es-w393dp-h852dp-xxhdpi")
    fun onTheJourneyLineInSpanish() = capture("directions_line_es", walkAway().inLanguage("es"))

    @Test
    @Config(qualifiers = "b+zh+Hant-w393dp-h852dp-xxhdpi")
    fun onTheJourneyLineInTraditionalChinese() = capture("directions_line_zh_hant", walkAway().inLanguage("zh-Hant"))

    /** The narrowest phone in Spanish: the line wraps after a dot and the glyph goes with its last part. */
    @Test
    @Config(qualifiers = "es-w320dp-h852dp-xxhdpi")
    fun onTheJourneyLineInSpanishNarrow() = capture("directions_line_es_w320", walkAway().inLanguage("es"))

    @Test fun besideTheNameDark() = capture("directions_name_dark", refused(), dark = true)

    /** 200 % text: the answer comes first; the glyph scales with the name and stays after its first line. */
    @Test
    @Config(fontScale = 2f, qualifiers = "w393dp-h1700dp-xxhdpi")
    fun besideTheNameLargeText() = capture("directions_name_font_200", refused())
}
