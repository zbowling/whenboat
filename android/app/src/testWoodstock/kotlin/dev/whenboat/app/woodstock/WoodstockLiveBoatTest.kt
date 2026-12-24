package dev.whenboat.app.woodstock

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeUp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselTrip
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.LiveBoatsScreen
import dev.whenboat.app.ui.MainTabBar
import dev.whenboat.app.ui.SheetStop
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.variant.variantLiveBoats
import dev.whenboat.core.engine.BoatFacts
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.abs
import kotlin.test.assertTrue

/**
 * The Live boat tab (docs/design/woodstock.md#live-boats): one boat runs the
 * route, so the panel is that boat, and a list only when another joins it.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class WoodstockLiveBoatTest {
    @get:Rule val compose = createComposeRule()

    private val at = "2026-12-23T15:22:00-08:00"
    private val docks =
        listOf(
            LiveTerminal(Docks.JACK_LONDON, "Jack London Water Shuttle", 37.7936, -122.2790),
            LiveTerminal(Docks.ALAMEDA, "Alameda Bohol Circle", 37.7911, -122.2800),
        )
    private val shuttle =
        Vessel(
            id = "w",
            name = "Woodstock",
            lat = 37.7932,
            lon = -122.2790,
            state = "docked",
            at = Docks.JACK_LONDON,
            trip =
                VesselTrip(
                    routeId = "77075",
                    routeName = "Oakland Alameda Water Shuttle",
                    routeColor = "#FFC93C",
                    from = Docks.JACK_LONDON,
                    to = Docks.ALAMEDA,
                    scheduledDeparture = "2026-12-23T15:23:00-08:00",
                ),
            facts = BoatFacts(people = 31, bikes = 14, since = 2024, name = "woodstock"),
            observedAt = at,
        )
    private var doc by mutableStateOf<VesselsDoc?>(null)

    private fun show(
        first: VesselsDoc?,
        dark: Boolean = false,
    ) {
        doc = first
        compose.setContent {
            WhenBoatTheme(dark = dark, highContrast = false) {
                Column(Modifier.fillMaxSize()) {
                    LiveBoatsScreen(
                        load = { doc },
                        loadStyle = { null },
                        timeZone = "America/Los_Angeles",
                        clock = ClockFormat.H12,
                        now = { parseInstant(at).toEpochMilli() + 3000 },
                        view = null,
                        onView = {},
                        modifier = Modifier.weight(1f),
                        only = variantLiveBoats,
                        reduceMotion = true,
                    )
                    MainTabBar(1) {}
                }
            }
        }
        compose.waitForIdle()
    }

    private fun live(vararg boats: Vessel) =
        VesselsDoc("live", at, "Boat positions from San Francisco Bay Ferry via Swiftly.", docks, boats.toList())

    private fun capture(name: String) =
        compose.onRoot().captureRoboImage(
            "src/testWoodstock/screenshots/$name.png",
            roborazziOptions = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f)),
        )

    @Test
    fun theOneBoatIsThePanel() {
        show(live(shuttle), dark = true)
        capture("live_boat_dark")
        compose.onNode(isHeading()).assertIsDisplayed()
        compose.onNodeWithText("At Jack London Square · leaves 3:23 for Alameda Landing").assertIsDisplayed()
        compose.onNodeWithText("Where the boat last reported. Your answer still comes from the timetable.").assertIsDisplayed()
        compose.onNodeWithText("Live boats").assertDoesNotExist()
        // A tap only shows it on the map: there is nothing to unselect.
        val sheet = compose.onNodeWithContentDescription("Boat")
        val top = sheet.getUnclippedBoundsInRoot().top
        repeat(2) { compose.onNodeWithText("Woodstock").performClick() }
        compose.onNodeWithContentDescription("Unselect boat").assertDoesNotExist()
        assertTrue(abs((sheet.getUnclippedBoundsInRoot().top - top).value) < 1)
    }

    @Test
    fun aBoatInItsPlaceIsNamed() {
        show(live(shuttle.copy(id = "s", name = "Pisces")))
        compose.onNodeWithText("Pisces").assertIsDisplayed()
        compose.onNodeWithText("Live boats").assertDoesNotExist()
    }

    @Test
    fun noBoatReporting() {
        show(live())
        compose.onNodeWithText("The boat isn’t reporting right now.").assertIsDisplayed()
        capture("live_boat_none")
    }

    @Test
    fun noPositions() {
        show(null)
        compose.onNodeWithText("The boat’s position isn’t available right now.").assertIsDisplayed()
    }

    /** With a second boat out it is a list again, at the same height. */
    @Test
    fun twoBoatsAreAList() {
        show(live(shuttle, shuttle.copy(id = "s", name = "Pisces", at = Docks.ALAMEDA, trip = null)))
        compose.onNodeWithText("Live boats").assertIsDisplayed()
        compose.onNodeWithText("Woodstock").performClick()
        compose.onNodeWithContentDescription("Unselect boat").assertIsDisplayed()
        val top = compose.onNodeWithContentDescription("Boats").getUnclippedBoundsInRoot().top
        val tabs = compose.onNodeWithText("Live boat").getUnclippedBoundsInRoot().top
        assertTrue(top > tabs * (1 - SheetStop.Part.share), "shorter part open than WhenBoat's list")
        capture("live_boat_two")
        // The marked boat's facts open under it, so the next boat may be further down.
        compose.onNode(hasScrollToIndexAction()).performScrollToNode(hasText("Pisces"))
        compose.onNodeWithText("Pisces").assertIsDisplayed()
    }

    /** On a wide screen the boat is a card, not a column of blank panel. */
    @Test
    @Config(qualifiers = "w1000dp-h700dp-land-mdpi")
    fun onAWideScreenItIsACard() {
        show(live(shuttle))
        capture("live_boat_wide")
        compose.onNodeWithText("Where the boat last reported. Your answer still comes from the timetable.").assertIsDisplayed()
    }

    /** At the largest text the title scrolls with the rest, so the footnote can be reached. */
    @Test
    @Config(fontScale = 2f)
    fun theLargestTextScrolls() {
        show(live(shuttle))
        capture("live_boat_large_text")
        compose.onNode(hasScrollToIndexAction()).performTouchInput { swipeUp() }
        compose.onNodeWithText("Boat positions from San Francisco Bay Ferry via Swiftly.").assertIsDisplayed()
    }
}
