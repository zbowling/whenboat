package dev.whenboat.app.woodstock

import android.content.Context
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.LICENSES
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * Woodstock ships the same open-source software as WhenBoat, so its Settings
 * shows the same license texts from its own APK (LicensesTest has the rest).
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1500dp-xxhdpi")
class WoodstockLicensesTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun settingsShowsTheLicenseTextsInTheApp() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        compose.setContent {
            WhenBoatTheme {
                WoodstockSettingsScreen(
                    settings = ShuttleFixture.settings(),
                    snapshot = ShuttleFixture.withOperatorAttribution(),
                    now = ShuttleFixture.TUE,
                    clock = ClockFormat.H12,
                    demoOn = false,
                    syncing = false,
                    actions = SettingsActions({}, {}, {}, {}, {}, {}),
                )
            }
        }
        compose.onNodeWithText("Open-source licenses").performScrollTo().performClick()
        compose.onNodeWithText("Woodstock for Android includes", substring = true).assertExists()
        for (license in LICENSES) {
            val shown =
                compose
                    .onNodeWithTag("license:${license.asset}")
                    .fetchSemanticsNode()
                    .config
                    .getOrNull(SemanticsProperties.Text)
                    ?.joinToString("") { it.text }
            assertEquals(license.text(context.assets), shown, license.asset)
        }
    }
}
