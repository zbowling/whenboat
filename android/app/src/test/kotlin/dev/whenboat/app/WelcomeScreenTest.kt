package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.ui.ClipsPage
import dev.whenboat.app.ui.ExampleAlert
import dev.whenboat.app.ui.FerriesUi
import dev.whenboat.app.ui.FerryRow
import dev.whenboat.app.ui.NewsSheet
import dev.whenboat.app.ui.PinnedFerry
import dev.whenboat.app.ui.SharingScreen
import dev.whenboat.app.ui.WelcomeActions
import dev.whenboat.app.ui.WelcomeScreens
import dev.whenboat.app.ui.YourFerriesSection
import dev.whenboat.app.ui.YourFerriesUi
import dev.whenboat.app.ui.ferryRow
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.WelcomeOffer
import dev.whenboat.core.engine.WelcomeStep
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals

/** The first launch's screens, the sheet after an update and `Your ferries` (docs/flows/welcome.md). */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class WelcomeScreenTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val did = mutableListOf<String>()
    private val actions =
        WelcomeActions(
            onFerries = { pairs, alerts -> did += "${pairs.size} pinned, alerts $alerts" },
            onSkip = { did += "skip" },
            onBack = { did += "back" },
        )

    private fun row(
        a: String,
        b: String,
    ): FerryRow = Demo.snapshot().ferryRow(RoutePair.of(a, b), ENGLISH)

    private val ferries =
        FerriesUi(
            nearTitle = "Near you",
            near = listOf(row(SF, SEAPLANE), row(SF, "main-street-alameda")),
            more = listOf(row(SEAPLANE, "oakland")),
            alerts = true,
            example = ExampleAlert("Route alerts", "Example: the 5:20 PM to Alameda Seaplane is cancelled today."),
        )

    private fun show(
        dark: Boolean = false,
        content: @Composable () -> Unit,
    ) = compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }

    @Composable
    private fun Step(
        step: WelcomeStep,
        ferries: FerriesUi = this.ferries,
        offer: WelcomeOffer = WelcomeOffer(oneRoute = false, alerts = true, sharing = true, clips = true),
    ) = WelcomeScreens(step, offer.steps, ferries, actions) { top -> SharingScreen({}, actions.onBack, top) }

    private fun capture(name: String) = compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)

    @Test fun nothingIsPickedForTheRider() {
        show { Step(WelcomeStep.Ferries) }
        capture("welcome_ferries")
        compose.onNode(isToggleable() and hasText(ferries.near[0].label)).assertIsOff()
        compose.onNodeWithText("Pick a route").assertIsNotEnabled()
        compose.onNodeWithText("Not now").performClick()
        assertEquals(listOf("skip"), did)
    }

    @Test fun pinWithOrWithoutAlerts() {
        show { Step(WelcomeStep.Ferries) }
        compose.onNode(isToggleable() and hasText(ferries.near[0].label)).performClick()
        capture("welcome_ferries_picked")
        compose.onNodeWithText("Pin and turn on alerts").performClick()
        compose.onNodeWithText("Pin without alerts").performClick()
        assertEquals(listOf("1 pinned, alerts true", "1 pinned, alerts false"), did)
    }

    @Test fun withNoAlertsItOnlyPins() {
        show { Step(WelcomeStep.Ferries, ferries.copy(alerts = false, example = null)) }
        compose.onNode(isToggleable() and hasText(ferries.near[0].label)).performClick()
        compose.onNodeWithText("Pin").performClick()
        assertEquals(listOf("1 pinned, alerts false"), did)
    }

    @Test fun dark() {
        show(dark = true) { Step(WelcomeStep.Ferries) }
        capture("welcome_ferries_dark")
    }

    @Test
    @Config(fontScale = 2f)
    fun largeText() {
        show { Step(WelcomeStep.Ferries) }
        capture("welcome_ferries_large_text")
    }

    @Test fun sharingHasAWayBack() {
        show { Step(WelcomeStep.Sharing) }
        capture("welcome_sharing")
        compose.onNodeWithContentDescription("Step 3 of 4").assertIsDisplayed()
        compose.onNodeWithText("Back").performClick()
        assertEquals(listOf("back"), did)
    }

    @Test fun theLastScreen() {
        show { Step(WelcomeStep.Clips) }
        capture("welcome_clips")
        compose.onNodeWithText("Show my ferry").performClick()
        assertEquals(listOf("skip"), did)
    }

    @Test fun theClipsFromSettings() {
        show(dark = true) { ClipsPage {} }
        capture("welcome_clips_settings_dark")
        compose.onNodeWithText("What it can do").assertIsDisplayed()
    }

    @Test fun theOtherClips() {
        show { Step(WelcomeStep.Clips) }
        compose.onNodeWithText("Tap On my way").performTouchInput { swipeLeft() }
        compose.onNodeWithText("See the boats live").assertIsDisplayed()
        capture("welcome_clips_boats")
        compose.onNodeWithText("See the boats live").performTouchInput { swipeLeft() }
        compose.onNodeWithText("Get a boat horn").assertIsDisplayed()
        capture("welcome_clips_horn")
    }

    @Test fun afterAnUpdate() {
        show { Column { NewsSheet(ferries.near, true, actions, 460.dp) } }
        capture("welcome_news")
        compose.onNodeWithText("New: pin the ferries you ride").assertIsDisplayed()
    }

    @Test fun yourFerries() {
        val pinned = PinnedFerry(ferries.near[0].pair, ferries.near[0].label, bell = true, unpin = "Unpin it")
        val ui =
            YourFerriesUi(
                listOf(pinned, PinnedFerry(ferries.near[1].pair, ferries.near[1].label, bell = false, unpin = "Unpin the other")),
                pinThis = ferries.more[0],
                onOpen = { did += "open" },
                onBell = { did += "bell" },
                onUnpin = { did += "unpin" },
                onPin = { did += "pin" },
            )
        show { Column(Modifier.background(WB.colors.bg).padding(16.dp)) { YourFerriesSection(ui) } }
        capture("welcome_your_ferries")
        compose.onNodeWithText(pinned.label).performClick()
        compose.onNode(isToggleable() and hasContentDescription(pinned.label, substring = true)).performClick()
        compose.onNodeWithContentDescription("Unpin it").performClick()
        compose.onNodeWithText("Pin this route").performClick()
        assertEquals(listOf("open", "bell", "unpin", "pin"), did)
    }

    private companion object {
        const val SF = "sf-ferry-building"
        const val SEAPLANE = "alameda-seaplane"
    }
}
