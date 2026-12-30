package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.unit.Density
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.FoundPlace
import dev.whenboat.app.data.FoundPlace.Kind
import dev.whenboat.app.data.SearchReply
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.trips.ArriveTime
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.app.trips.RouteQuestion
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.ToChoice
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.ui.ArriveByContent
import dev.whenboat.app.ui.EndsActions
import dev.whenboat.app.ui.EndsSheetActions
import dev.whenboat.app.ui.FoundSpot
import dev.whenboat.app.ui.LeavingFromContent
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.PinScreen
import dev.whenboat.app.ui.PinUi
import dev.whenboat.app.ui.PlaceTable
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.DirectionsPoint
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Both ends of the trip (docs/design/arrive-by.md) on screen: the route's rows, the panel, the sheets and the pin's card. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class EndsScreenTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val sf = EndsDemo.SF
    private val alameda = EndsDemo.ALAMEDA
    private val evening = parseInstant("2026-12-07T22:12:00-08:00")

    private fun show(
        dark: Boolean = false,
        scale: Float = 1f,
        content: @Composable () -> Unit,
    ) = compose.setContent {
        val density = LocalDensity.current.density
        CompositionLocalProvider(LocalDensity provides Density(density, scale)) {
            WhenBoatTheme(dark = dark, highContrast = false) { content() }
        }
    }

    private fun capture(
        name: String,
        dark: Boolean = false,
        scale: Float = 1f,
        content: @Composable () -> Unit,
    ) {
        show(dark, scale, content)
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    @Composable
    private fun Main(
        ends: TripEnds = EndsDemo.places,
        settings: AppSettings = EndsDemo.typed,
        actions: EndsActions = EndsActions(),
        at: Instant = EndsDemo.now,
    ) {
        val state = EndsDemo.state(EndsDemo.inputs(ends, settings, at = at))
        MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions(onMyWay = {}, ends = actions))
    }

    @Composable
    private fun Sheet(content: @Composable () -> Unit) = Box(Modifier.fillMaxSize().background(WB.colors.bg)) { content() }

    @Composable
    private fun Pin(
        fails: Boolean = false,
        ready: Boolean = !fails,
        ask: (suspend (RouteQuestion) -> PlaceRoutes?)? = { null },
        search: (suspend (String) -> SearchReply)? = null,
        shown: (FoundSpot?) -> Unit = {},
        onUse: (SavedPlace, GettingThere) -> Unit = { _, _ -> },
    ) {
        val ferry = DirectionsPoint(37_795_500, -122_393_700)
        PinScreen(
            PinUi(PlaceLeg.To, sf, "San Francisco", ferry, PlaceTable(DemoTravel.table), "normal", ask, search = search),
            onUse,
            {},
        ) { modifier, _, events ->
            shown(events.show)
            Box(modifier.background(WB.colors.panel))
            LaunchedEffect(Unit) {
                if (fails) events.onFail()
                if (ready) events.onReady()
            }
        }
    }

    // Pictures

    @Test fun nothingSet() = capture("ends_nothing_set") { Main(TripEnds(), EndsDemo.untimed) }

    @Test fun nothingSetDark() = capture("ends_nothing_set_dark", dark = true) { Main(TripEnds(), EndsDemo.untimed) }

    @Test fun fromSet() = capture("ends_from_set") { Main(EndsDemo.fromHome) }

    @Test fun fromSetDark() = capture("ends_from_set_dark", dark = true) { Main(EndsDemo.fromHome) }

    @Test fun timeSet() = capture("ends_time_set") { Main(EndsDemo.by("19:00")) }

    @Test fun timeSetDark() = capture("ends_time_set_dark", dark = true) { Main(EndsDemo.by("19:00")) }

    @Test fun cannotBeMet() = capture("ends_cannot_be_met") { Main(EndsDemo.by("17:30")) }

    @Test fun cannotBeMetDark() = capture("ends_cannot_be_met_dark", dark = true) { Main(EndsDemo.by("17:30")) }

    @Config(qualifiers = "w393dp-h1900dp-xxhdpi")
    @Test
    fun largeText() = capture("ends_large_text", scale = 2f) { Main(EndsDemo.by("19:00", bothEnds)) }

    @Config(qualifiers = "w393dp-h1900dp-xxhdpi")
    @Test
    fun cannotBeMetLargeText() = capture("ends_cannot_be_met_large_text", scale = 2f) { Main(EndsDemo.by("17:30")) }

    @Config(qualifiers = "w393dp-h1000dp-xxhdpi")
    @Test
    fun fromSheet() = capture("ends_from_sheet") { Sheet { FromSheet() } }

    @Config(qualifiers = "w393dp-h1000dp-xxhdpi")
    @Test
    fun fromSheetDark() = capture("ends_from_sheet_dark", dark = true) { Sheet { FromSheet() } }

    @Test fun offline() = capture("ends_offline") { Sheet { FromSheet(online = false) } }

    @Config(qualifiers = "w393dp-h1200dp-xxhdpi")
    @Test
    fun bySheet() = capture("ends_by_sheet") { Sheet { BySheet("19:00") } }

    @Config(qualifiers = "w393dp-h1200dp-xxhdpi")
    @Test
    fun bySheetDark() = capture("ends_by_sheet_dark", dark = true) { Sheet { BySheet("19:00") } }

    @Config(qualifiers = "w393dp-h1200dp-xxhdpi")
    @Test
    fun bySheetCannotBeMet() = capture("ends_by_sheet_cannot_be_met") { Sheet { BySheet("17:30") } }

    @Test fun pinCard() = capture("ends_pin_card") { Pin() }

    private val bothEnds = EndsDemo.fromHome.copy(to = EndsDemo.toWork.to)

    @Composable
    private fun FromSheet(online: Boolean = true) =
        LeavingFromContent(EndsDemo.sheet(EndsDemo.inputs(EndsDemo.fromHome), online), EndsSheetActions())

    @Composable
    private fun BySheet(clock: String) = ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(EndsDemo.by(clock))), EndsSheetActions())

    // The route's rows

    @Test
    fun theBlueLinesOpenTheSheetsAndEachXClears() {
        var ends by mutableStateOf(TripEnds())
        var settings by mutableStateOf(EndsDemo.untimed)
        val heard = mutableListOf<String>()
        val actions =
            EndsActions(
                onLeavingFrom = { heard += "from" },
                onArriveBy = { heard += "by" },
                onLeave = { ends = ends.leaving(sf, it) },
                onClearTime = { ends = ends.copy(time = null) },
            )
        show { Main(ends, settings, actions) }
        compose.onNodeWithTag("set-leaving-from").performClick()
        compose.onNodeWithTag("set-arrive-by").performClick()
        assertEquals(listOf("from", "by"), heard)
        compose.onAllNodesWithTag("clear-leaving-from").assertCountEquals(0)

        settings = EndsDemo.typed
        ends = EndsDemo.by("19:00")
        compose.onNodeWithTag("clear-arrive-by").performClick()
        compose.onNodeWithTag("set-arrive-by").assertExists()
        compose.onNodeWithTag("clear-leaving-from").performClick()
        assertEquals(FromChoice.None, ends.from[sf])
        compose.onNodeWithTag("set-leaving-from").assertExists()
    }

    /** A time that can't be met has said when the soonest gets there: the line under the answer would say it twice. */
    @Test
    fun theSoonestIsSaidOnce() {
        show { Main(EndsDemo.by("17:30")) }
        compose.onAllNodesWithText("There about", substring = true).assertCountEquals(0)
    }

    @Test
    fun withATimeTheLineUnderTheAnswerSaysWhen() {
        show { Main(EndsDemo.by("19:00")) }
        compose.onAllNodesWithText("There about", substring = true, useUnmergedTree = true).assertCountEquals(1)
    }

    /** `Your own time` keeps the ways above FROM, greyed with location off. */
    @Test
    fun yourOwnTimeKeepsTheModeRow() {
        show { Main() }
        compose.onNodeWithContentDescription("Walk").assertExists()
        compose.onNodeWithContentDescription("Custom time").assertIsSelected()
    }

    @Test
    @Config(qualifiers = "w393dp-h2600dp-xxhdpi")
    fun atTheLargestTextNoTargetCoversAnother() {
        var ends by mutableStateOf(TripEnds())
        var settings by mutableStateOf(EndsDemo.untimed)
        show(scale = 2f) { Main(ends, settings) }
        for (set in listOf(false, true)) {
            if (set) {
                settings = EndsDemo.typed
                ends = EndsDemo.by("19:00", bothEnds)
            }
            val tags = listOf("set-leaving-from", "leaving-from", "clear-leaving-from", "set-arrive-by", "arrive-by", "clear-arrive-by")
            val nodes = tags.flatMap { t -> compose.onAllNodesWithTag(t).fetchSemanticsNodes().map { t to it.touchBoundsInRoot } }
            val swap = compose.onNodeWithContentDescription("Switch direction").fetchSemanticsNode().touchBoundsInRoot
            val all = nodes + ("swap" to swap)
            assertEquals(if (set) 5 else 3, all.size, "${all.map { it.first }}")
            for ((i, a) in all.withIndex()) {
                for (b in all.drop(i + 1)) {
                    assertFalse(a.second.deflate(1f).overlaps(b.second.deflate(1f)), "$a $b")
                }
            }
        }
    }

    // The sheets

    private var ends by mutableStateOf(EndsDemo.places)
    private var own: Int? = null

    private val sheetActions =
        EndsSheetActions(
            onLeave = { ends = ends.leaving(sf, it) },
            onOwnTime = { own = it },
            onSave = { ends = ends.adding(it) },
            onRemove = { ends = ends.removing(it) },
            onArrive = { at, to -> ends = ends.going(alameda, to).copy(time = ArriveTime(at, EndsDemo.now, sf, alameda)) },
        )

    @Test
    fun leavingFromCountsEachTapAtOnce() {
        show { Sheet { LeavingFromContent(EndsDemo.sheet(EndsDemo.inputs(ends)), sheetActions) } }
        compose.onNodeWithTag("minutes-15").performScrollTo().assertIsSelected()
        compose.onNodeWithTag("minutes-20").performScrollTo().performClick()
        assertEquals(20, own)
        compose.onNodeWithTag("place-Home").performScrollTo().performClick()
        compose.onNodeWithTag("place-Home").assertIsSelected()
        compose.onNodeWithTag("minutes-30").performScrollTo().performClick()
        assertEquals(30, (ends.from[sf] as FromChoice.Place).choice.minutes)
        assertEquals(GettingThere.Other, (ends.from[sf] as FromChoice.Place).choice.mode)
        compose.onNodeWithContentDescription("Remove Home").performScrollTo().performClick()
        assertNull(ends.from[sf])
        compose.onAllNodesWithTag("place-Home").assertCountEquals(0)
    }

    /** The way is picked first: every place's words follow it, and a place chosen next keeps it. */
    @Test
    fun theWayAtTheTopTimesEveryPlace() {
        show { Sheet { LeavingFromContent(EndsDemo.sheet(EndsDemo.inputs(ends)), sheetActions) } }
        compose.onNodeWithContentDescription("Drive").performScrollTo().performClick()
        compose.onAllNodesWithTag("minutes-15").assertCountEquals(0)
        compose.onAllNodesWithContentDescription("minutes drive to the ferry", substring = true).assertCountEquals(2)
        compose.onNodeWithTag("place-Home").performScrollTo().performClick()
        assertEquals(GettingThere.Drive, (ends.from[sf] as FromChoice.Place).choice.mode)
        compose.onNodeWithContentDescription("Walk").performScrollTo().performClick()
        assertEquals(GettingThere.Walk, (ends.from[sf] as FromChoice.Place).choice.mode)
        // Custom time changes nothing until they pick the minutes.
        compose.onNodeWithContentDescription("Custom time").performScrollTo().performClick()
        assertEquals(GettingThere.Walk, (ends.from[sf] as FromChoice.Place).choice.mode)
        compose.onNodeWithTag("minutes-20").performScrollTo().performClick()
        assertEquals(20, (ends.from[sf] as FromChoice.Place).choice.minutes)
    }

    /** Home is a walk and Work too far to walk: the way gives way to Work until the rider picks one. */
    @Test
    fun aFarPlaceMovesAWayTheyDidNotPick() {
        show { Sheet { LeavingFromContent(EndsDemo.sheet(EndsDemo.inputs(ends, EndsDemo.untimed)), sheetActions) } }
        compose.onNodeWithContentDescription("Walk").assertIsSelected()
        compose.onNodeWithContentDescription("Too far to walk", substring = true).assertExists()
        compose.onNodeWithTag("place-Work").performScrollTo().performClick()
        compose.onNodeWithContentDescription("Drive").assertIsSelected()
        assertEquals(GettingThere.Drive, (ends.from[sf] as FromChoice.Place).choice.mode)
        compose.onAllNodesWithTag("minutes-20").assertCountEquals(0)
        // A way they picked stays, and the minutes are theirs to set.
        compose.onNodeWithContentDescription("Walk").performScrollTo().performClick()
        compose.onNodeWithContentDescription("Walk").assertIsSelected()
        compose.onNodeWithTag("minutes-20").assertExists()
    }

    @Test
    fun arriveByIsADraftUntilDone() {
        show { Sheet { ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(ends)), sheetActions) } }
        repeat(4) { compose.onNodeWithContentDescription("15 minutes later").performScrollTo().performClick() }
        compose.onNodeWithTag("place-Work").performScrollTo().performClick()
        compose.onNodeWithTag("ends-time").assertContentDescriptionEquals("Be there by, 7:00 PM")
        assertNull(ends.time)
        compose.onNodeWithTag("ends-done").performClick()
        assertEquals(EndsDemo.by("19:00").time, ends.time)
    }

    @Test
    fun removingTheDraftsPlaceGoesBackToTheTerminal() {
        show { Sheet { ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(ends)), sheetActions) } }
        compose.onNodeWithTag("place-Work").performScrollTo().performClick()
        compose.onNodeWithContentDescription("Remove Work").performScrollTo().performClick()
        compose.onNodeWithTag("ends-done").performClick()
        assertEquals(ToChoice.Terminal, ends.to[alameda])
        assertNotNull(ends.time)
    }

    @Test
    fun theSheetsAnswerIsHeardInFull() {
        show { Sheet { BySheet("19:00") } }
        compose.onNodeWithContentDescription("minutes early", substring = true).assertExists()
    }

    @Test
    fun theSheetsReasonIsHeardInFull() {
        show { Sheet { BySheet("17:30") } }
        compose.onNodeWithContentDescription("there by 5:30 PM", substring = true).assertExists()
        compose.onNodeWithTag("ends-use-time").assertContentDescriptionEquals("Use 6:08 PM")
    }

    @Test
    fun useTheSoonestTime() {
        ends = EndsDemo.by("17:30")
        show { Sheet { ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(ends)), sheetActions) } }
        compose.onNodeWithTag("ends-use-time").performClick()
        compose.onAllNodesWithTag("ends-use-time").assertCountEquals(0)
        compose.onNodeWithTag("ends-done").performClick()
        assertNull(
            EndsDemo
                .state(EndsDemo.inputs(ends))
                .ends
                ?.arrive
                ?.problem,
        )
    }

    @Test
    fun theRowSaysTheTimeCannotBeMet() {
        show { Main(EndsDemo.by("17:30")) }
        compose.onNodeWithTag("arrive-by").assert(hasContentDescription("Can't make 5:30 PM, Soonest is about", substring = true))
    }

    /** At the largest text the panel comes before the route, so it has the soonest arrival as well. */
    @Test
    fun thePanelSaysTheSoonestWhereItComesFirst() {
        show(scale = 2f) { Main(EndsDemo.by("17:30")) }
        compose
            .onNodeWithContentDescription("It's too late to be there by 5:30 PM", substring = true)
            .assert(hasContentDescription("Soonest is about", substring = true))
    }

    @Test
    fun thePanelLeavesTheSoonestToTheRowAboveIt() {
        show { Main(EndsDemo.by("17:30")) }
        compose
            .onNodeWithContentDescription("It's too late to be there by 5:30 PM", substring = true)
            .assert(!hasContentDescription("Soonest is about", substring = true))
    }

    @Test fun eveningCannotBeMet() = capture("ends_evening_cannot_be_met") { Main(EndsDemo.by("23:59", setAt = evening), at = evening) }

    @Config(qualifiers = "w393dp-h1200dp-xxhdpi")
    @Test
    fun eveningSheet() =
        capture("ends_evening_sheet") {
            Sheet { ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(EndsDemo.by("23:59", setAt = evening), at = evening)), sheetActions) }
        }

    /** Tonight's time is offered one tomorrow, and with none set the sheet starts there. */
    @Test
    fun theEveningBefore() {
        ends = EndsDemo.by("23:59", setAt = evening)
        show { Sheet { ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(ends, at = evening)), sheetActions) } }
        compose.onNodeWithTag("ends-day").assertContentDescriptionEquals("Arrive by 11:59 PM today")
        compose.onNodeWithTag("ends-use-time").performClick()
        compose.onNodeWithTag("ends-day").assert(hasContentDescription("AM tomorrow", substring = true))
    }

    @Test
    fun inTheEveningTheSheetStartsTomorrow() {
        show { Sheet { ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(ends, at = evening)), sheetActions) } }
        compose.onNodeWithTag("ends-day").assert(hasContentDescription("AM tomorrow", substring = true))
    }

    /** The time the sheet starts with moves to one a boat makes; the rider's own stays. */
    @Test
    fun theFirstTimeIsOneABoatMakes() {
        ends = TripEnds()
        show { Sheet { ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(ends)), sheetActions) } }

        fun time(text: String) = compose.onNodeWithTag("ends-time").assert(hasContentDescription(text, substring = true))
        time("6:00 PM")
        compose.onNodeWithContentDescription("Custom time").performScrollTo().performClick()
        compose.onNodeWithTag("minutes-90").performScrollTo().performClick()
        time("8:00 PM")
        repeat(4) { compose.onNodeWithContentDescription("15 minutes earlier").performScrollTo().performClick() }
        compose.onNodeWithTag("minutes-60").performScrollTo().performClick()
        compose.onNodeWithTag("minutes-90").performScrollTo().performClick()
        time("7:00 PM")
    }

    /** A place the table can't time: minutes first, then a boat. */
    @Test
    fun doneWaitsForTheMinutes() {
        ends = TripEnds().adding(SavedPlace("x", "Far", 0, 0))
        show { Sheet { ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(ends)), sheetActions) } }
        compose.onNodeWithTag("place-Far").performScrollTo().performClick()
        compose.onNodeWithTag("ends-done").assertIsNotEnabled()
        compose.onNodeWithTag("minutes-20").performScrollTo().performClick()
        compose.onNodeWithTag("ends-done").performClick()
        assertNotNull(ends.time)
    }

    @Test
    fun withNoConnectionThePinSaysWhyAndTheRestWorks() {
        show { Sheet { LeavingFromContent(EndsDemo.sheet(EndsDemo.inputs(ends), online = false), sheetActions) } }
        compose.onNodeWithTag("ends-offline").assertExists()
        compose.onAllNodesWithTag("ends-drop-pin").assertCountEquals(0)
        compose.onNodeWithTag("place-Home").performScrollTo().performClick()
        assertNotNull(ends.from[sf])
    }

    @Test
    fun aPinIsSavedAndChosen() {
        show {
            Sheet {
                LeavingFromContent(EndsDemo.sheet(EndsDemo.inputs(ends)), sheetActions) { _, _, onUse, _ ->
                    Box(Modifier.background(WB.colors.bg)) { Pin(onUse = onUse) }
                }
            }
        }
        compose.onNodeWithTag("ends-drop-pin").performScrollTo().performClick()
        compose.onNodeWithTag("pin-name").performScrollTo().performTextInput("Gym")
        compose.onNodeWithTag("use-pin").performScrollTo().performClick()
        val gym = ends.places.single { it.name == "Gym" }
        assertEquals(gym.id, (ends.from[sf] as FromChoice.Place).choice.place)
        compose.onNodeWithTag("place-Gym").assertIsSelected()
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
        show { Sheet { Pin(search = { SearchReply.Found(found, "© OpenStreetMap contributors, Overture Maps Foundation") }) } }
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

    /** The closest number asks for the pin to be moved, and the rider's own name stays. */
    @OptIn(ExperimentalTestApi::class)
    @Test
    fun theNearestNumberSaysToCheckThePin() {
        show { Pin(search = ::search) }
        compose.onNodeWithTag("pin-name").performScrollTo().performTextInput("Work")
        type("grant")
        compose.onNodeWithText("Nearest number · San Francisco", useUnmergedTree = true).assertExists()
        compose.onNodeWithTag("suggestion-0").performClick()
        compose.onNodeWithTag("pin-move").assert(hasText("Close, but not exact. Move the pin to the right spot."))
        compose.onNodeWithTag("pin-name").assert(hasText("Work"))
        compose.onNodeWithTag("pin-map").performSemanticsAction(SemanticsActions.RequestFocus)
        compose.onNodeWithTag("pin-map").performKeyInput { pressKey(Key.DirectionUp) }
        compose.onNodeWithTag("pin-move").assert(hasText("Tap the map to move the pin."))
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

    /** Online, but the map can't load: it says so, and there is no pin to use. */
    @Test
    fun aMapThatCannotLoadSaysSo() {
        show { Pin(fails = true) }
        compose.onNodeWithTag("pin-offline").assertExists()
        compose.onNodeWithTag("use-pin").performScrollTo().assertIsNotEnabled()
    }

    @Test
    fun aPinIsUsableOnceTheMapShowsIt() {
        show { Pin(ready = false) }
        compose.onNodeWithTag("use-pin").performScrollTo().assertIsNotEnabled()
    }

    /** Minutes picked in the draft stay the rider's own when another way has none. */
    @Test
    fun aDraftKeepsItsMinutesWhenTheWayChanges() {
        val far = TripEnds().adding(SavedPlace("x", "Far", 0, 0))
        show { Sheet { ArriveByContent(EndsDemo.sheet(EndsDemo.inputs(far)), EndsSheetActions()) } }
        compose.onNodeWithTag("place-Far").performScrollTo().performClick()
        compose.onNodeWithTag("minutes-20").performScrollTo().performClick()
        compose.onNodeWithContentDescription("Walk").performScrollTo().performClick()
        compose.onNodeWithTag("minutes-20").assertIsSelected()
        compose.onNodeWithTag("ends-done").assertIsEnabled()
    }

    /** One question once the pin stays put, and its answer goes with the place. */
    @OptIn(ExperimentalTestApi::class)
    @Test
    fun aPinThatStaysPutIsAskedAboutOnce() {
        val asked = mutableListOf<RouteQuestion>()
        val routes = PlaceRoutes(null, null, null)
        var saved: SavedPlace? = null
        show {
            Pin(ask = {
                asked += it
                routes
            }, onUse = { place, _ -> saved = place })
        }
        compose.onNodeWithTag("pin-sent").assertExists()
        compose.mainClock.advanceTimeBy(2_000)
        assertEquals(0, asked.size)
        compose.onNodeWithTag("pin-map").performSemanticsAction(SemanticsActions.RequestFocus)
        compose.onNodeWithTag("pin-map").performKeyInput { repeat(3) { pressKey(Key.DirectionUp) } }
        // The keys are drawn first, so the wait starts from the last of them.
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(2_000)
        compose.waitForIdle()
        assertEquals(listOf(RouteQuestion(37_796_850, -122_393_700, sf, PlaceLeg.To)), asked)
        compose.onNodeWithTag("use-pin").performScrollTo().performClick()
        assertEquals(mapOf("to|$sf" to routes), saved?.routes)
        assertEquals(true, saved?.asks)
    }

    /** A rider whose pin isn't sent isn't told that it is. */
    @Test
    fun aPinThatIsNotSentSaysNothingOfIt() {
        var saved: SavedPlace? = null
        show { Pin(ask = null, onUse = { place, _ -> saved = place }) }
        compose.onAllNodesWithTag("pin-sent").assertCountEquals(0)
        compose.onNodeWithTag("use-pin").performScrollTo().performClick()
        assertEquals(false, saved?.asks)
    }

    /** An arrow key moves the pin; the card's text field keeps its own arrows. */
    @OptIn(ExperimentalTestApi::class)
    @Test
    fun theArrowKeysMoveThePin() {
        var saved: SavedPlace? = null
        show { Pin(onUse = { place, _ -> saved = place }) }
        compose.onNodeWithTag("pin-map").performSemanticsAction(SemanticsActions.RequestFocus)
        compose.onNodeWithTag("pin-map").performKeyInput {
            pressKey(Key.DirectionUp)
            pressKey(Key.DirectionUp)
            pressKey(Key.DirectionLeft)
        }
        compose.onNodeWithTag("use-pin").performScrollTo().performClick()
        assertEquals(37_796_400 to -122_394_150, saved?.let { it.latE6 to it.lonE6 })
        assertTrue(compose.onAllNodes(hasTestTag("pin-minutes")).fetchSemanticsNodes().isNotEmpty())
    }
}
