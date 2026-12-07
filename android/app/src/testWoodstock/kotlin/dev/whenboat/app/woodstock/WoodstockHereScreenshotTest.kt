package dev.whenboat.app.woodstock

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.HereDemo
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.ui.LocationSection
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Location in Woodstock's words and palette: `From where you are` with
 * `Getting there` and the dock, and the main screen with a band to the dock
 * (`Demo location`, `Demo travel times`). Goldens: src/testWoodstock/screenshots/here_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class WoodstockHereScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val on = ShuttleFixture.settings().copy(estimateFromLocation = true)

    private fun capture(
        name: String,
        dark: Boolean = false,
        content: @Composable () -> Unit,
    ) {
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }
        compose.onRoot().captureRoboImage("src/testWoodstock/screenshots/$name.png", roborazziOptions = options)
    }

    private fun section(
        name: String,
        location: LocationUi,
        dark: Boolean = false,
    ) = capture(name, dark) {
        Column(Modifier.fillMaxSize().background(WB.colors.bg).padding(horizontal = Space.gutter)) {
            LocationSection(on, location, {}, {}, {}, resumed = 0, modeLabel = "Getting there")
        }
    }

    @Test fun settingsOn() = section("here_settings_on", LocationUi(LocationAccess.Precise))

    @Test fun settingsDenied() = section("here_settings_denied", LocationUi(LocationAccess.Denied), dark = true)

    private fun main(
        name: String,
        dark: Boolean,
    ) {
        val ui = ShuttleFixture.ui(HereDemo.located(ShuttleFixture.inputs(settings = on)))
        capture(name, dark) { WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions()) }
    }

    /** Tue 5:04 PM, Towards Oakland, about 700 m from Alameda Landing. */
    @Test fun mainFromHere() = main("here_main", dark = false)

    @Test fun mainFromHereDark() = main("here_main_dark", dark = true)

    /**
     * The footer, broken into lines at its dots, is one node for TalkBack: the
     * engine's spoken forms (no en dash, no `©`), with the attribution a link
     * and an action named by its spoken words that opens its page.
     */
    @Test
    fun theFooterReadsTheEngineSpokenForms() {
        val ui = ShuttleFixture.ui(HereDemo.located(ShuttleFixture.inputs(settings = on)))
        val opened = mutableListOf<String>()
        val uri =
            object : UriHandler {
                override fun openUri(uri: String) {
                    opened += uri
                }
            }
        compose.setContent {
            CompositionLocalProvider(LocalUriHandler provides uri) {
                WhenBoatTheme(dark = false, highContrast = false) {
                    WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions())
                }
            }
        }
        val node = compose.onNodeWithText(ui.footerSpoken).fetchSemanticsNode()
        val text = node.config[SemanticsProperties.Text].single()
        assertTrue("minutes' walk from here, plus 2 minutes' margin. Demo timetable. Copyright OpenStreetMap contributors" in text.text)
        assertTrue("–" !in text.text && "©" !in text.text, text.text)
        val link = text.getLinkAnnotations(0, text.length).single()
        assertEquals("Copyright OpenStreetMap contributors", text.text.substring(link.start, link.end))
        val action = node.config[SemanticsActions.CustomActions].single()
        assertEquals("Copyright OpenStreetMap contributors", action.label)
        compose.runOnIdle { action.action() }
        assertEquals(listOf("https://www.openstreetmap.org/copyright"), opened)
    }
}
