package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.settings.WindowSettings
import dev.whenboat.app.ui.CommuteEditor
import dev.whenboat.app.ui.LocationSection
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Driver defaults on screen (docs/domain/travel-time.md, "Driver defaults"),
 * over the demo timetable and the demo table's Seaplane numbers
 * (12 min parking, a line window on weekday mornings): the main screen's
 * footnote with the engine's boarding-line note, the commute editor's parking
 * at the terminal's usual value, and Settings browsing by car with no stepper. Goldens: app/src/test/screenshots/driver_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class DriverDefaultsScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val driver = DriverDefaults.of(DemoTravel.table)

    /** The demo commute with its morning a 4 min drive and 12 min parking apart: the pinned real trip's plan. */
    private val commute =
        Demo.commuteSettings.commutes.single().copy(
            morning =
                WindowSettings(
                    start = "06:30",
                    end = "10:00",
                    mode = AccessMode.Drive,
                    minutes = 4,
                    includesParkingAndWalk = false,
                    parkingAndWalkMinutes = 12,
                ),
        )

    /** The same drive as the rider's own time to the terminal: 16 min, parking included. */
    private val settings =
        Demo.settings.copy(
            seed = TripSeed(TripDemo.SEAPLANE, TripDemo.SF),
            terminals = mapOf(TripDemo.SEAPLANE to TerminalTime(typedMinutes = 16, drove = true, gettingThere = "drive")),
        )

    private fun main(
        name: String,
        dark: Boolean,
    ) {
        val now = parseInstant("2026-12-07T06:31:00-08:00")
        val state =
            mainUiState(
                UiInputs(Demo.snapshot(), settings, emptyList(), now, "America/Los_Angeles", ClockFormat.H12, driver = driver),
                null,
            )
        compose.setContent {
            WhenBoatTheme(dark = dark, highContrast = false) {
                MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions())
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    /** 6:31, before the 7:00: `Leave here in 8 min`, and the footnote's note that the boarding line may be long. */
    @Test fun mainLine() = main("driver_main_line", dark = false)

    @Test fun mainLineDark() = main("driver_main_line_dark", dark = true)

    /** The morning window drives with its parking apart from a terminal with a line window: the total, and no line help. */
    @Config(qualifiers = "w393dp-h2600dp-xxhdpi")
    @Test
    fun commuteEditorLine() {
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                CommuteEditor(
                    draft = commute,
                    snapshot = Demo.snapshot(),
                    clock = ClockFormat.H12,
                    isNew = false,
                    isDefault = true,
                    onChange = {},
                    onSave = {},
                    onDelete = {},
                    onBack = {},
                    driver = driver,
                )
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/driver_commute_editor.png", roborazziOptions = options)
    }

    /** Browsing by car from that terminal: no parking stepper (the table's usual minutes apply), and no line caption. */
    @Test
    fun settingsDriveLine() {
        val on = Demo.commuteSettings.copy(estimateFromLocation = true)
        val driving = on.copy(browse = on.browse.copy(mode = AccessMode.Drive))
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                Column(Modifier.fillMaxSize().background(WB.colors.bg).padding(horizontal = Space.gutter)) {
                    LocationSection(
                        driving,
                        LocationUi(LocationAccess.Precise),
                        {},
                        {},
                        {},
                        resumed = 0,
                        modeLabel = "Getting there when browsing",
                    )
                }
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/driver_settings_drive.png", roborazziOptions = options)
    }
}
