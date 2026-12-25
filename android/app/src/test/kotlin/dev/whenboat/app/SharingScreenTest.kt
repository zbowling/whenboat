package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsScreen
import dev.whenboat.app.ui.SharingScreen
import dev.whenboat.app.ui.SharingSection
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.SharingAction
import dev.whenboat.core.engine.SharingChoice
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** `Help improve WhenBoat?`: the full screen, its switches and the Settings section (docs/flows/sharing.md). */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class SharingScreenTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val chosen = mutableListOf<SharingAction>()

    private fun show(
        dark: Boolean = false,
        content: @Composable () -> Unit = { SharingScreen(onChoose = { chosen += it }, onLeave = {}) },
    ) = compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }

    private fun capture(name: String) = compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)

    @Test fun theThreeChoices() {
        show()
        capture("sharing")
        compose.onNodeWithText("Share recommended").performClick()
        compose.onNodeWithText("Don’t share").performClick()
        assertEquals(listOf(SharingAction.Recommended, SharingAction.Nothing), chosen)
    }

    @Test fun dark() {
        show(dark = true)
        capture("sharing_dark")
    }

    @Test
    @Config(fontScale = 2f)
    fun largeText() {
        show()
        capture("sharing_large_text")
    }

    /** The link is at the end of the scrolled page; the switches start at their heading. */
    @Test
    @Config(qualifiers = "w320dp-h480dp-xhdpi", fontScale = 2f)
    fun theSwitchesOpenAtTheTop() {
        show()
        compose.onNodeWithText("Choose what to share").performScrollTo().performClick()
        compose.onNodeWithText("Choose what to share").assertIsDisplayed()
    }

    @Test fun everySwitchStartsOff() {
        show()
        compose.onNodeWithText("Choose what to share").performClick()
        listOf("Crash reports", "Feature counts", "Rough distance").forEach {
            compose.onNode(isToggleable() and hasText(it)).assertIsOff()
        }
        capture("sharing_custom")
        compose.onNode(isToggleable() and hasText("Feature counts")).performClick()
        compose.onNodeWithText("Done").performClick()
        assertEquals<List<SharingAction>>(listOf(SharingAction.Custom(listOf("features"))), chosen)
    }

    @Test fun settingsShowsNothingSharedUntilChosen() {
        show { Column { SharingSection(SharingChoice()) { chosen += it } } }
        compose.onNodeWithText("Don’t share").assertIsSelected()
    }

    @Test fun settingsSwitches() {
        val choice = SharingChoice().after(SharingAction.Custom(listOf("crashes")))
        show { Column(Modifier.background(WB.colors.bg).padding(16.dp)) { SharingSection(choice) { chosen += it } } }
        capture("sharing_settings")
        compose.onNode(isToggleable() and hasText("Crash reports")).performClick()
        assertEquals<List<SharingAction>>(listOf(SharingAction.Custom(emptyList())), chosen)
    }

    /** This build asks: the question comes, and the demo's Settings has no section for it. */
    @Test fun onInThisBuild() {
        assertTrue(BuildConfig.SHARING_AVAILABLE)
        show {
            SettingsScreen(
                settings = Demo.settings,
                snapshot = Demo.snapshot(),
                now = Demo.now,
                clock = ClockFormat.H12,
                demoOn = false,
                syncing = false,
                actions = SettingsActions({}, {}, {}, {}, {}, {}),
            )
        }
        compose.onNodeWithText("Help improve WhenBoat").assertDoesNotExist()
    }
}
