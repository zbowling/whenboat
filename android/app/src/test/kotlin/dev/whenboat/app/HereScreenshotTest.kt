package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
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
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.LocationSection
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.ReminderSheetContent
import dev.whenboat.app.ui.SheetState
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.sheetAccessMinutes
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Instant
import kotlin.test.assertEquals

/**
 * Location's own goldens (docs/domain/travel-time.md): the `From where you
 * are` Settings section in each state, and the main screen and reminder sheet
 * with a band, on the demo timetable with the demo's synthetic travel table
 * and injected fix (`Demo travel times`, `Demo location`). Goldens:
 * app/src/test/screenshots/here_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class HereScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val on = Demo.settings.copy(estimateFromLocation = true)
    private val at1636: Instant = parseInstant("2026-12-07T16:36:00-08:00")
    private val at1710: Instant = parseInstant("2026-12-07T17:10:00-08:00")

    private fun capture(
        name: String,
        dark: Boolean = false,
        content: @Composable () -> Unit,
    ) {
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    private fun section(
        name: String,
        settings: AppSettings,
        location: LocationUi,
        dark: Boolean = false,
    ) = capture(name, dark) {
        Column(Modifier.fillMaxSize().background(WB.colors.bg).padding(horizontal = Space.gutter)) {
            LocationSection(settings, location, {}, {}, {}, resumed = 0, modeLabel = "Getting there when browsing")
        }
    }

    @Test fun settingsOff() = section("here_settings_off", Demo.settings, LocationUi())

    /** On, precise location granted, browsing by car: no parking stepper (the table's usual minutes apply). */
    @Test
    fun settingsOnDrive() =
        section(
            "here_settings_on_drive",
            on.copy(browse = on.browse.copy(mode = AccessMode.Drive)),
            LocationUi(LocationAccess.Precise),
        )

    @Test
    fun settingsOnDark() = section("here_settings_on_dark", on, LocationUi(LocationAccess.Precise), dark = true)

    /** On, but the rider said no: the switch stays on and Settings says what's off, with the fix. */
    @Test fun settingsDenied() = section("here_settings_denied", on, LocationUi(LocationAccess.Denied))

    @Test fun settingsApproximate() = section("here_settings_approximate", on, LocationUi(LocationAccess.Approximate))

    private fun inputs(now: Instant) = UiInputs(Demo.snapshot(), on, emptyList(), now, "America/Los_Angeles", ClockFormat.H12)

    private fun main(
        name: String,
        inputs: UiInputs,
        dark: Boolean = false,
        actions: MainActions = MainActions(),
    ) {
        val state = mainUiState(inputs, null)
        capture(name, dark) { MainScreen(state, syncing = false, reduceMotion = true, actions = actions) }
    }

    /** `Want more exact times?`, under the answer. */
    @Test fun exactAsk() = main("here_exact_ask", HereDemo.located(inputs(at1636)), actions = MainActions(onExact = {}))

    @Test
    fun exactAskDark() = main("here_exact_ask_dark", HereDemo.located(inputs(at1636)), dark = true, actions = MainActions(onExact = {}))

    /** 4:36 PM, about 1.4 km from the Ferry Building: `Leave here by 4:42`, the band label, the attribution and the demo markers. */
    @Test fun mainFromHere() = main("here_main", HereDemo.located(inputs(at1636)))

    @Test fun mainFromHereDark() = main("here_main_dark", HereDemo.located(inputs(at1636)), dark = true)

    /** 5:10 PM, about 2.2 km away: `Can't walk to the 5:20 ferry in time`, and its row says so. */
    @Test
    fun mainCantMakeIt() {
        val located = HereDemo.located(inputs(at1710), HereDemo.far)
        assertEquals(listOf("Can't walk to the 5:20 ferry in time"), mainUiState(located, null).answer!!.text.notes)
        main("here_main_cant_make_it", located)
    }

    /** The sheet's state for the 5:20 at 4:36 under the hold. */
    private fun sheetFromHere(): SheetView {
        val located = HereDemo.located(inputs(at1636))
        val m = mainUiState(located, null)
        val snap = Demo.snapshot()
        val board = snap.dayBoard("sf-ferry-building", "alameda-seaplane", "2026-12-07", at1636)!!
        val sailing = board.sailings.first { it.id == Demo.reminder.sailingId }
        val sheet = sheetAccessMinutes(m.board!!, sailing, m.route!!.plan, m.here, null, at1636, ClockFormat.H12)
        val st =
            SheetState(
                fromId = "sf-ferry-building",
                toId = "alameda-seaplane",
                date = "2026-12-07",
                sailingId = sailing.id,
                accessMinutes = sheet.minutes,
                marginMinutes = 5,
                mode = AccessMode.Walk,
                sound = ReminderSound.Horn,
                caption = sheet.caption,
                typedAccessMinutes = 15,
            )
        return SheetView(st, board, at1636, ClockFormat.H12, null, emptyList())
    }

    /** The sheet for the 5:20 at 4:36: the stepper starts at the hold, 33 min, and says why. */
    @Test
    fun reminderSheetFromHere() {
        val view = sheetFromHere()
        capture("here_reminder_sheet") {
            Box(Modifier.fillMaxSize().background(WB.colors.bg).padding(top = 24.dp)) {
                ReminderSheetContent(view, {}, {}, {}, {})
            }
        }
    }

    /** Records what a link opens instead of starting a browser. */
    private class Opened : UriHandler {
        val uris = mutableListOf<String>()

        override fun openUri(uri: String) {
            uris += uri
        }
    }

    /**
     * TalkBack hears [spoken], the engine's spoken forms (no en dash, no `©`),
     * as one node; the attribution is a link in it and an action named by its
     * spoken words that opens https://www.openstreetmap.org/copyright.
     */
    private fun assertSpoken(
        spoken: String,
        content: @Composable () -> Unit,
    ) {
        val opened = Opened()
        compose.setContent {
            CompositionLocalProvider(LocalUriHandler provides opened) { WhenBoatTheme(dark = false, highContrast = false) { content() } }
        }
        val node = compose.onNodeWithText(spoken).fetchSemanticsNode()
        val text = node.config[SemanticsProperties.Text].single()
        assertEquals(spoken, text.text)
        val link = text.getLinkAnnotations(0, text.length).single()
        assertEquals("Copyright OpenStreetMap contributors", text.text.substring(link.start, link.end))
        assertEquals("https://www.openstreetmap.org/copyright", (link.item as LinkAnnotation.Url).url)
        val action = node.config[SemanticsActions.CustomActions].single()
        assertEquals("Copyright OpenStreetMap contributors", action.label)
        compose.runOnIdle { action.action() }
        assertEquals(listOf("https://www.openstreetmap.org/copyright"), opened.uris)
    }

    @Test
    fun theFootnoteReadsTheEngineSpokenForms() {
        val state = mainUiState(HereDemo.located(inputs(at1636)), null)
        assertSpoken(
            "17 to 33 minutes' walk from here, plus 5 minutes' margin. Demo timetable. " +
                "Copyright OpenStreetMap contributors. Demo location. Demo travel times",
        ) { MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions()) }
    }

    @Test
    fun theSheetCaptionReadsTheEngineSpokenForms() {
        val view = sheetFromHere()
        assertSpoken("17 to 33 minutes' walk from here. Copyright OpenStreetMap contributors. Demo location. Demo travel times") {
            ReminderSheetContent(view, {}, {}, {}, {})
        }
    }
}
