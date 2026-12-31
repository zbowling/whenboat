package dev.whenboat.app.woodstock

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertFalse

/**
 * No telemetry in v1. Woodstock's
 * Settings keeps Privacy (the policy link) but has no `Share anonymous route
 * counts` switch and no copy about route counts, Reset's confirmation
 * included, even when an earlier build's stored setting says on.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1500dp-xxhdpi")
class WoodstockRouteCountsOffTest {
    @get:Rule val compose = createComposeRule()

    private val routeCounts = hasText("route count", substring = true, ignoreCase = true)
    private val anonymous = hasText("anonymous", substring = true, ignoreCase = true)

    @Test
    fun settingsHasNoRouteCountSwitchOrCopy() {
        assertFalse(BuildConfig.TELEMETRY_AVAILABLE)
        compose.setContent {
            WhenBoatTheme {
                WoodstockSettingsScreen(
                    settings = ShuttleFixture.settings().copy(telemetryEnabled = true),
                    snapshot = ShuttleFixture.withOperatorAttribution(),
                    now = ShuttleFixture.TUE,
                    clock = ClockFormat.H12,
                    demoOn = false,
                    syncing = false,
                    actions = SettingsActions({}, {}, {}, {}, {}, {}),
                )
            }
        }
        compose.onAllNodes(routeCounts, useUnmergedTree = true).assertCountEquals(0)
        compose.onAllNodes(anonymous, useUnmergedTree = true).assertCountEquals(0)
        // The switches left: `Estimate from my location`, `Wave motion` and (debug only) the demo timetable.
        compose
            .onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Switch))
            .assertCountEquals(3)
        compose.onNodeWithText("Estimate from my location").assertExists()
        compose.onNodeWithText("Reset all data").performScrollTo().performClick()
        compose.onNodeWithText("Cancel").assertExists()
        compose.onAllNodes(routeCounts, useUnmergedTree = true).assertCountEquals(0)
    }
}
