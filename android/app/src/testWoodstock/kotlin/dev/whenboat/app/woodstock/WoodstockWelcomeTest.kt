package dev.whenboat.app.woodstock

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.ui.ExampleAlert
import dev.whenboat.app.ui.FerriesUi
import dev.whenboat.app.ui.NewsSheet
import dev.whenboat.app.ui.WelcomeActions
import dev.whenboat.app.ui.WelcomeScreens
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.WelcomeOffer
import dev.whenboat.core.engine.WelcomeStep
import dev.whenboat.core.engine.welcomeText
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals

/** Woodstock's first launch has one route's alerts to offer, and nothing to pin (docs/flows/welcome.md). */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class WoodstockWelcomeTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val did = mutableListOf<String>()
    private val actions = WelcomeActions(onAlerts = { did += "alerts" }, onSkip = { did += "skip" })
    private val ferries = FerriesUi(alerts = true, example = ExampleAlert("Route alerts", welcomeText(ENGLISH, "alerts.example")))

    private fun show(
        name: String,
        dark: Boolean = false,
        content: @Composable () -> Unit,
    ) {
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }
        compose.onRoot().captureRoboImage("src/testWoodstock/screenshots/$name.png", roborazziOptions = options)
    }

    private val steps = WelcomeOffer(oneRoute = true, alerts = true, sharing = true, clips = false).steps

    @Test
    fun alertsYesOrNo() {
        show("welcome_alerts") { WelcomeScreens(WelcomeStep.Alerts, steps, ferries, actions) {} }
        compose.onNodeWithContentDescription("Step 2 of 3").assertIsDisplayed()
        compose.onNodeWithText("Turn on alerts").performClick()
        compose.onNodeWithText("Not now").performClick()
        assertEquals(listOf("alerts", "skip"), did)
    }

    @Test
    fun alertsDark() = show("welcome_alerts_dark", dark = true) { WelcomeScreens(WelcomeStep.Alerts, steps, ferries, actions) {} }

    @Test
    fun afterAnUpdate() {
        show("welcome_news") { Column { NewsSheet(emptyList(), true, actions, 460.dp) } }
        compose.onNodeWithText("New: shuttle alerts").assertIsDisplayed()
    }
}
