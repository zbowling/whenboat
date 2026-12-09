package dev.whenboat.app.woodstock

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.ui.DIRECTIONS_TAG
import dev.whenboat.app.ui.DirectionsUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Directions in Woodstock (docs/design/directions.md, Woodstock): the same
 * button, chain and words as WhenBoat, for the FROM dock. It ends the
 * journey line a walk from the dock, and sits beside the dock's name at the
 * dock; the travel table's dock point is where the map app routes to.
 * Goldens: src/testWoodstock/screenshots/directions_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class WoodstockDirectionsTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val now = ShuttleFixture.TUE

    /** On the Alameda Landing dock (the demo table's own point for it): no journey line. */
    private val alamedaDock = DemoLocation(37_790_900, -122_279_400, 10.0)

    private fun show(
        inputs: UiInputs,
        dark: Boolean = false,
        golden: String? = null,
    ): MutableList<DirectionsUi> {
        val opened = mutableListOf<DirectionsUi>()
        val ui = woodstockUiState(mainUiState(inputs, null), inputs.settings, inputs.snapshot, inputs.now)
        compose.setContent {
            WhenBoatTheme(dark = dark, highContrast = false) {
                WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions(onDirections = { opened += it }))
            }
        }
        golden?.let { compose.onRoot().captureRoboImage("src/testWoodstock/screenshots/$it.png", roborazziOptions = options) }
        return opened
    }

    private fun assertTheButton() {
        val node = compose.onNodeWithTag(DIRECTIONS_TAG).fetchSemanticsNode()
        val label = node.config[SemanticsProperties.ContentDescription].single()
        assertTrue(label.startsWith("Directions to "), label)
        assertEquals("open a map app", node.config[SemanticsActions.OnClick].label)
        with(compose.density) { assertTrue(node.size.width.toDp() >= 48.dp && node.size.height.toDp() >= 48.dp, "${node.size}") }
    }

    @Test
    fun aWalkFromTheDockEndsTheJourneyLine() {
        val inputs = ShuttleFixture.tripScene(ShuttleFixture.aWalkAway)
        val main = mainUiState(inputs, null)
        assertEquals(Docks.ALAMEDA, main.route?.from?.id)
        assertNotNull(main.journey?.line)
        // The demo table's Alameda Landing point (DemoTravel), on foot.
        val d = assertNotNull(main.directions)
        assertTrue(d.googleMaps.contains("destination=37.790900%2C-122.279400&travelmode=walking"), d.googleMaps)
        assertEquals("Directions to ${main.fromName}", d.label)
        val opened = show(inputs, golden = "directions_line")
        assertTheButton()
        compose.onNodeWithTag(DIRECTIONS_TAG).performClick()
        assertEquals(listOf(d), opened)
    }

    @Test
    fun atTheDockItSitsBesideTheDocksName() {
        val inputs = ShuttleFixture.tripScene(alamedaDock)
        assertNull(mainUiState(inputs, null).journey?.line)
        show(inputs, dark = true, golden = "directions_name_dark")
        assertTheButton()
    }

    @Test
    fun noTableNoButton() {
        show(ShuttleFixture.tripScene(ShuttleFixture.aWalkAway).copy(driver = DriverDefaults.None))
        compose.onAllNodesWithTag(DIRECTIONS_TAG).assertCountEquals(0)
    }
}
