package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.ui.LocationReason
import dev.whenboat.app.ui.LocationSheetActions
import dev.whenboat.app.ui.LocationSheetContent
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.AccessTo
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Location off (docs/design/mode-picker.md, "With location off"): the main screen and the sheet that says how to turn it on. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class LocationOffScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    private fun capture(
        name: String,
        dark: Boolean = false,
        content: @Composable () -> Unit,
    ) {
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    @Composable
    private fun Main() {
        val inputs = TripDemo.inputs(Demo.now, settings = TripDemo.located.copy(useLocation = false))
        val state = mainUiState(inputs.copy(trips = inputs.trips.copy(canLocate = true)), null)
        MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions(onMyWay = {}, onMyWayNeedsLocation = true))
    }

    @Composable
    private fun Sheet(access: LocationAccess) =
        Box(Modifier.background(WB.colors.bg)) {
            LocationSheetContent(LocationReason.Distance, access, asksAgain = false, AccessTo.Terminal, LocationSheetActions())
        }

    @Test fun main() = capture("location_off") { Main() }

    @Test fun mainDark() = capture("location_off_dark", dark = true) { Main() }

    @Test fun settingsSteps() = capture("location_off_sheet") { Sheet(LocationAccess.Denied) }

    @Test fun phoneOff() = capture("location_off_sheet_phone") { Sheet(LocationAccess.DeviceOff) }
}
