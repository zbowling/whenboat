package dev.whenboat.app.woodstock

import androidx.compose.material3.Text
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.variant.variantTravelLabel
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/**
 * Woodstock's reminder sheet names the dock in its travel stepper, as iPhone
 * Woodstock's does (`Time to Alameda Landing`, `time_to_dock`), never
 * WhenBoat's `Travel to the terminal` and never the way.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1200dp-xxhdpi")
class WoodstockSheetLabelTest {
    @get:Rule val compose = createComposeRule()

    private fun show() {
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) { Text(variantTravelLabel(Docks.label(Docks.ALAMEDA, null))) }
        }
    }

    @Test fun english() {
        show()
        compose.onNodeWithText("Time to Alameda Landing").assertExists()
        compose.onNodeWithText("Travel to the terminal").assertDoesNotExist()
    }

    @Config(qualifiers = "es-w393dp-h1200dp-xxhdpi")
    @Test
    fun spanish() {
        show()
        compose.onNodeWithText("Tiempo hasta Alameda Landing").assertExists()
    }
}
