package dev.whenboat.app

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.Density
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.ConnectionTimetable.BOHOL
import dev.whenboat.app.ConnectionTimetable.JACK_LONDON
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.CONNECTIONS_NOTE
import dev.whenboat.core.engine.ClockFormat
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Instant
import kotlin.test.assertTrue

/**
 * WhenBoat's full timetable for the shuttle pair with WhenBoat's connection
 * lines (docs/domain/connections.md, How it looks): the Tue–Thu and Friday
 * timetables from the connections fixture's real-shape week, in the Sky
 * panel. Goldens: app/src/test/screenshots/timetable_connections_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class ConnectionScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    private fun show(
        now: Instant = ConnectionTimetable.TUE_MORNING,
        dark: Boolean = false,
        clock: ClockFormat = ClockFormat.H12,
        fontScale: Float = 1f,
    ) {
        val inputs =
            UiInputs(
                ConnectionTimetable.snapshot(),
                dev.whenboat.app.settings.AppSettings
                    .fresh(),
                emptyList(),
                now,
                ConnectionTimetable.ZONE,
                clock,
                connections = ConnectionTimetable.configRules,
            )
        val state = timetableUiState(inputs, BOHOL, JACK_LONDON, null)
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                WhenBoatTheme(dark = dark, highContrast = false) { TimetableScreen(state, onBack = {}, onRow = {}) }
            }
        }
    }

    private fun capture(name: String) = compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)

    /** Tuesday, whole: 11 of 24 rows labelled, two of them with both ferries over two lines. */
    @Config(qualifiers = "w393dp-h1500dp-xxhdpi")
    @Test
    fun tuesday() {
        show()
        capture("timetable_connections_tue")
    }

    @Test
    fun tuesdayDark() {
        show(dark = true)
        capture("timetable_connections_tue_dark")
    }

    /** Friday: the Fri–Sun shuttle with the weekday ferries, 15 of 34 rows labelled. */
    @Config(qualifiers = "w393dp-h1500dp-xxhdpi")
    @Test
    fun friday() {
        show(now = ConnectionTimetable.FRI_MORNING)
        capture("timetable_connections_fri")
    }

    @Test
    fun twentyFourHour() {
        show(clock = ClockFormat.H24)
        capture("timetable_connections_24h")
    }

    /** The largest text: the line wraps under the row and nothing truncates. */
    @Test
    fun largeFont() {
        show(fontScale = 2f)
        capture("timetable_connections_font_200")
    }

    @Config(qualifiers = "w360dp-h740dp-xxhdpi")
    @Test
    fun narrow() {
        show()
        capture("timetable_connections_narrow_360")
    }

    /**
     * TalkBack: the heard line is part of the row's one node (never its own
     * focus stop), and the note is plain text read once before the first
     * section header.
     */
    @Test
    fun theRowSaysItsConnectionAndTheNoteComesFirst() {
        show()
        compose
            .onAllNodesWithContentDescription(
                "7:42 AM ferry, leave by 7:27 AM, arrives at 7:49 AM. " +
                    "For the 8:00 AM ferry to San Francisco and the 8:05 AM to South San Francisco.",
            ).assertCountEquals(1)
        // The visible line isn't a node of its own: the row's description carries it.
        compose.onAllNodesWithText("For the 8:00 ferry to San Francisco and the 8:05 to South San Francisco").assertCountEquals(0)
        compose.onAllNodesWithText(CONNECTIONS_NOTE).assertCountEquals(1)
        val note = compose.onNodeWithText(CONNECTIONS_NOTE).getUnclippedBoundsInRoot()
        val header = compose.onNodeWithText("TODAY · TUE DEC 8").getUnclippedBoundsInRoot()
        assertTrue(note.bottom <= header.top, "the note sits above the first section header")
    }
}
