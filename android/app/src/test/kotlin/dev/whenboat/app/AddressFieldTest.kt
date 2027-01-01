package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.pressKey
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.FoundPlace
import dev.whenboat.app.data.FoundPlace.Kind
import dev.whenboat.app.data.SearchReply
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.ui.FoundSpot
import dev.whenboat.app.ui.PinScreen
import dev.whenboat.app.ui.PinUi
import dev.whenboat.app.ui.PlaceTable
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.DirectionsPoint
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import kotlinx.coroutines.CompletableDeferred
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals

/** The address field over the pin's map (docs/design/arrive-by.md "The pin"). */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class AddressFieldTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    private fun show(content: @Composable () -> Unit) =
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                Box(Modifier.fillMaxSize().background(WB.colors.bg)) { content() }
            }
        }

    @Composable
    private fun Pin(
        search: (suspend (String) -> SearchReply)?,
        shown: (FoundSpot?) -> Unit = {},
        onUse: (SavedPlace, GettingThere) -> Unit = { _, _ -> },
        ends: TripEnds = TripEnds(),
    ) {
        val ferry = DirectionsPoint(37_795_500, -122_393_700)
        PinScreen(
            PinUi(
                PlaceLeg.To,
                EndsDemo.SF,
                "San Francisco",
                ferry,
                PlaceTable(DemoTravel.table),
                "normal",
                ask = { null },
                search = search,
                ends = ends,
            ),
            onUse,
            {},
        ) { modifier, _, events ->
            shown(events.show)
            Box(modifier.background(WB.colors.panel))
            LaunchedEffect(Unit) { events.onReady() }
        }
    }

    private val typed = mutableListOf<String>()
    private val found =
        listOf(
            FoundPlace(Kind.Address, "2263 Santa Clara Avenue", "Alameda", DirectionsPoint(37_766_500, -122_243_500)),
            FoundPlace(Kind.Near, "40 Grant Avenue", "San Francisco", DirectionsPoint(37_787_300, -122_404_800)),
            FoundPlace(Kind.Place, "Pier 39", "San Francisco", DirectionsPoint(37_808_700, -122_409_800)),
        )

    private suspend fun search(text: String): SearchReply {
        typed += text
        val places = found.filter { it.name.contains(text, ignoreCase = true) }
        return SearchReply.Found(places, "© OpenStreetMap contributors, Overture Maps Foundation")
    }

    private fun type(text: String) {
        compose.onNodeWithTag("address").performTextReplacement(text)
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(500)
        compose.waitForIdle()
    }

    @Test
    fun addressSuggestions() {
        show { Pin(search = { SearchReply.Found(found, "© OpenStreetMap contributors, Overture Maps Foundation") }) }
        type("san")
        compose.onRoot().captureRoboImage("src/test/screenshots/ends_address.png", roborazziOptions = options)
    }

    @Test
    fun aFoundAddressMovesThePinAndNamesThePlace() {
        var saved: SavedPlace? = null
        var shown: FoundSpot? = null
        show { Pin(search = ::search, shown = { shown = it }, onUse = { place, _ -> saved = place }) }
        type("sa")
        assertEquals(emptyList(), typed)
        type("santa")
        // The card makes room for the list.
        compose.onAllNodesWithTag("use-pin").assertCountEquals(0)
        compose.onNodeWithTag("suggestion-0").performClick()
        compose.onAllNodesWithTag("suggestions").assertCountEquals(0)
        assertEquals(DirectionsPoint(37_766_500, -122_243_500), shown?.at)
        compose.onNodeWithTag("pin-move").assert(hasText("Tap the map to move the pin."))
        compose.onNodeWithTag("use-pin").performScrollTo().performClick()
        assertEquals(37_766_500 to -122_243_500, saved?.let { it.latE6 to it.lonE6 })
        assertEquals("2263 Santa Clara Avenue", saved?.name)
        assertEquals(listOf("santa"), typed)
    }

    @Test
    fun aFoundPlaceIsNeverNamedLikeASavedOneSomewhereElse() {
        var saved: SavedPlace? = null
        val ends = TripEnds(listOf(SavedPlace("home", "2263 Santa Clara Avenue", 37_800_000, -122_400_000)))
        show { Pin(search = ::search, onUse = { place, _ -> saved = place }, ends = ends) }
        type("santa")
        compose.onNodeWithTag("suggestion-0").performClick()
        compose.onNodeWithTag("use-pin").performScrollTo().performClick()
        assertEquals("", saved?.name)
    }

    /** The closest number asks for the pin to be moved, and the rider's own name stays. */
    @OptIn(ExperimentalTestApi::class)
    @Test
    fun theNearestNumberSaysToCheckThePin() {
        show { Pin(search = ::search) }
        compose.onNodeWithTag("pin-name").performScrollTo().performTextInput("Work")
        type("grant")
        compose.onNodeWithTag("suggestion-0").assert(hasText("Nearest number · San Francisco"))
        compose.onNodeWithTag("suggestion-0").performClick()
        compose.onNodeWithTag("pin-move").assert(hasText("Close, but not exact. Move the pin to the right spot."))
        compose.onNodeWithTag("pin-name").assert(hasText("Work"))
        compose.onNodeWithTag("pin-map").performSemanticsAction(SemanticsActions.RequestFocus)
        compose.onNodeWithTag("pin-map").performKeyInput { pressKey(Key.DirectionUp) }
        compose.onNodeWithTag("pin-move").assert(hasText("Tap the map to move the pin."))
    }

    @OptIn(ExperimentalTestApi::class)
    @Test
    fun aSpotChosenOnTheMapEndsTheSearch() {
        val answers = CompletableDeferred<Unit>()
        show {
            Pin(
                search = {
                    answers.await()
                    search(it)
                },
            )
        }
        type("grant")
        compose.onNodeWithTag("pin-map").performSemanticsAction(SemanticsActions.RequestFocus)
        compose.onNodeWithTag("pin-map").performKeyInput { pressKey(Key.DirectionUp) }
        answers.complete(Unit)
        compose.waitForIdle()
        compose.onAllNodesWithTag("suggestion-0").assertCountEquals(0)
        type("grant a")
        compose.onNodeWithTag("suggestion-0").assertExists()
    }

    @Test
    fun theKeyboardsSearchTakesNothingFromAnEarlierTextsList() {
        val answers = CompletableDeferred<Unit>()
        show {
            Pin(
                search = {
                    if (it != "grant") answers.await()
                    search(it)
                },
            )
        }
        type("grant")
        compose.onNodeWithTag("suggestion-0").assertExists()
        type("pier")
        compose.onNodeWithTag("address").performImeAction()
        compose.onNodeWithTag("address").assert(hasText("pier"))
        answers.complete(Unit)
        compose.waitForIdle()
        compose.onNodeWithTag("address").performImeAction()
        compose.onNodeWithTag("address").assert(hasText("Pier 39"))
    }

    @Test
    fun theSearchSaysWhenItFindsNothingOrIsDown() {
        var reply: SearchReply = SearchReply.Found(emptyList(), "")
        show { Pin(search = { reply }) }
        type("zzyzx")
        compose.onNodeWithTag("address-note").assert(hasText("Nothing found.", substring = true))
        reply = SearchReply.Down
        type("zzyzx road")
        compose.onNodeWithTag("address-note").assert(hasText("Search isn't working right now.", substring = true))
        // No search in this region: the field goes and the pin stays.
        reply = SearchReply.None
        type("zzyzx")
        compose.onAllNodesWithTag("address").assertCountEquals(0)
        compose.onNodeWithTag("use-pin").performScrollTo().assertIsEnabled()
    }

    /** The connection goes while the rider types: the field goes, and the card comes back. */
    @Test
    fun offlineThereIsNoAddressField() {
        var online by mutableStateOf(true)
        show { Pin(search = if (online) ::search else null) }
        type("pier")
        compose.onAllNodesWithTag("use-pin").assertCountEquals(0)
        online = false
        compose.onAllNodesWithTag("address").assertCountEquals(0)
        compose.onNodeWithTag("use-pin").performScrollTo().assertIsEnabled()
    }
}
