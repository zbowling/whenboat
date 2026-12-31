package dev.whenboat.app.woodstock

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasAnyChild
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.here.grant
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.trips.setupTerminals
import dev.whenboat.app.trips.tripInput
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SetupActions
import dev.whenboat.app.ui.SetupUi
import dev.whenboat.app.ui.TerminalChoice
import dev.whenboat.app.ui.TripSettingsUi
import dev.whenboat.app.ui.TripSetupScreen
import dev.whenboat.app.ui.TripsInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.line
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.noTripSetup
import dev.whenboat.app.ui.tableColumns
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.tripSeed
import dev.whenboat.app.variant.variantStopLabel
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.TripSource
import dev.whenboat.core.engine.chooseTrip
import dev.whenboat.core.engine.settlePick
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

/**
 * The commute model in Woodstock (docs/domain/commute-model.md): a new
 * install always has a trip (`Towards Oakland`), so no dock list ever shows;
 * a first fix at a dock, with the other dock just across the estuary, waits
 * for its confirming fix and is never `a long way`; and standing at the dock
 * the rows say when each boat arrives. With goldens of the ask, the dock and
 * `Your timing` in Harbor night: src/testWoodstock/screenshots/trip_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class WoodstockTripTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val now = ShuttleFixture.TUE
    private val located = AppSettings.fresh().copy(useLocation = true)
    private val grant = LocationAccess.Precise.grant()

    /** On the Alameda Landing dock (the demo table's own point for it). */
    private val alamedaDock = DemoLocation(37_790_900, -122_279_400, 10.0)

    /** The demo's own spot, about 730 m south-east of Alameda Landing: a walk to the dock. */
    private val aWalkAway = ShuttleFixture.aWalkAway

    private fun fix(
        spot: DemoLocation,
        at: Instant,
    ) = Fix(spot.latE6, spot.lonE6, spot.accuracyMeters, null, at, injected = true)

    /** Two fixes at [spot], 20 s apart and the second now, then the trip the engine chooses and its lookup. */
    private fun scene(
        spot: DemoLocation?,
        settings: AppSettings = located,
    ): UiInputs = ShuttleFixture.tripScene(spot, settings, now)

    private fun capture(
        name: String,
        dark: Boolean,
        content: @Composable () -> Unit,
    ) {
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }
        compose.onRoot().captureRoboImage("src/testWoodstock/screenshots/$name.png", roborazziOptions = options)
    }

    @Test
    fun aNewInstallAlwaysHasATripSoNoDockListShows() {
        val snapshot = ShuttleFixture.snapshot(now)
        val seed = tripSeed(snapshot, AppSettings.fresh())
        assertEquals(TripPair(Docks.ALAMEDA, Docks.JACK_LONDON), seed)
        // With no location, no pick and nothing remembered, the engine still names both ends.
        val choice = chooseTrip(snapshot.tripInput(now, emptyList(), null, null, seed))
        assertEquals(Docks.ALAMEDA to Docks.JACK_LONDON, choice.from to choice.to)
    }

    /**
     * A fresh launch in Alameda in the afternoon shows `Towards Oakland`,
     * never `Towards Alameda`. Here the rider is indoors at a public
     * landmark south of the docks, the Alameda Free Library's West End
     * branch (`trip/cases.json` `woodstock-turn-fresh-launch-afternoon`).
     * The docks are close, so an indoor fix (over 30 m) is held for nothing
     * and the time of day shows the way back of an Alameda-to-Oakland
     * morning habit. Rule 5 reads the same fix's straight lines: Alameda
     * Landing is plainly nearer, so the trip is turned round to `Towards
     * Oakland`.
     */
    @Test
    fun anIndoorFixSouthOfTheDocksTurnsTheWayBackRound() {
        val indoors = DemoLocation(37_773_050, -122_273_038, 65.0)
        val state = HereState.Empty.attempting().located(fix(indoors, now.minusSeconds(2)), DemoTravel.table, null, now, grant)
        assertNull(state.located(), "an imprecise fix between close docks is held for nothing")
        val snapshot = ShuttleFixture.snapshot(now)
        val mornings =
            listOf("2026-12-03", "2026-12-04", "2026-12-07").map {
                TripEntry(it, null, Docks.ALAMEDA, Docks.JACK_LONDON, 480, 480, null, false, false, null, false)
            }
        val seed = tripSeed(snapshot, located)
        val without = chooseTrip(snapshot.tripInput(now, mornings, null, null, seed))
        assertEquals(Docks.JACK_LONDON to Docks.ALAMEDA, without.from to without.to, "the afternoon's way back")
        val fix = assertNotNull(state.tripFix())
        assertTrue(fix.onLand, "the library is on land")
        val with = chooseTrip(snapshot.tripInput(now, mornings, null, null, seed, fix = fix))
        assertEquals(Docks.ALAMEDA to Docks.JACK_LONDON, with.from to with.to)
        assertEquals(TripSource.Near, with.source)
    }

    @Test
    fun aFirstFixAtADockWaitsForItsSecondAndIsNeverALongWay() {
        val first = HereState.Empty.attempting().located(fix(alamedaDock, now), DemoTravel.table, null, now, grant)
        assertFalse(first.far)
        // The other dock is close enough to wait for: one more fix 20 s later, and `Finding…` until then.
        assertNull(first.located())
        assertTrue(first.waiting)
        assertEquals(now.plusSeconds(20), first.confirmDue(null, now))
        assertEquals(SetupUi.Finding, noTripSetup(true, LocationAccess.Precise, first))
        val t2 = now.plusSeconds(20)
        val second = first.attempting().located(fix(alamedaDock, t2), DemoTravel.table, null, t2, grant)
        assertEquals(Docks.ALAMEDA, assertNotNull(second.located()).terminal)
        assertFalse(second.waiting)
        assertFalse(second.far)
    }

    @Test
    fun atTheDockEveryRowSaysWhenItsBoatArrives() {
        val main = mainUiState(scene(alamedaDock), null)
        assertEquals(Docks.ALAMEDA, assertNotNull(main.route).from.id)
        assertTrue(assertNotNull(main.answer).atTerminal)
        assertTrue(main.rows.isNotEmpty())
        main.rows.forEach { row -> assertTrue(row.leave.startsWith("arrives "), "${row.departs}: `${row.leave}`") }
    }

    /** At the dock no row has a time to leave, so Woodstock's table leaves the column out; WhenBoat's keeps it. */
    @Test
    fun atTheDockTheTableHasNoLeaveColumn() {
        fun lines(spot: DemoLocation) = mainUiState(scene(spot), null).rows.map { it.line() }
        assertFalse(tableColumns(lines(alamedaDock)).leaves)
        assertTrue(tableColumns(lines(aWalkAway)).leaves)
        assertTrue(tableColumns(lines(alamedaDock) + lines(aWalkAway).take(1)).leaves, "one time keeps the column")
        assertTrue(tableColumns(lines(alamedaDock), arrivals = true).leaves)
    }

    /**
     * About 4.4 km south of Alameda Landing: a ride beyond the walk table. (Nearer, the bike band brackets the
     * dock's 10 min, which counts as the rider's own, so the answer keeps it, as for a walk.)
     */
    private val inland = DemoLocation(37_750_900, -122_279_400, 10.0)

    private val byBike = located.copy(gettingThere = "bike", gettingThereAsked = true)

    /** The shuttle carries bikes (travel-time.md "Bike" B5): Bike reads the dock's bike layer, in the engine's words. */
    @Test
    fun aRideToTheDockByBike() {
        val ride = mainUiState(scene(inland, byBike), null)
        assertEquals(Docks.ALAMEDA, assertNotNull(ride.route).from.id)
        assertTrue(ride.footnote.contains("min bike ride from here"), ride.footnote)
        assertFalse("walk" in ride.footnote, ride.footnote)
    }

    /**
     * A walk from the dock: the journey line above Alameda Landing in the
     * engine's words, its leg the footer's own minutes, and the one route
     * element hears FROM as the engine's spokenFrom with the dock's words.
     */
    @Test
    fun aWalkFromTheDockShowsTheJourneyLine() {
        val inputs = scene(aWalkAway)
        val main = mainUiState(inputs, null)
        assertEquals(Docks.ALAMEDA, assertNotNull(main.route).from.id)
        val line = assertNotNull(main.journey?.line)
        assertTrue(line.text.startsWith("You · ") && line.distance.endsWith(" mi away"), line.text)
        val leg = assertNotNull(line.leg)
        assertTrue(main.footnote.startsWith("$leg from here"), "${main.footnote} / $leg")
        val ui = woodstockUiState(main, inputs.settings, inputs.snapshot, inputs.now)
        assertTrue(
            ui.spokenRoute.startsWith("From Alameda Landing, ") && ", ${line.spoken}, to Jack London Square" in ui.spokenRoute,
            ui.spokenRoute,
        )
    }

    @Test
    fun atTheDockThereIsNoJourneyLine() {
        val main = mainUiState(scene(alamedaDock), null)
        assertNull(main.journey?.line)
        assertFalse("straight line" in woodstockUiState(main, located, ShuttleFixture.snapshot(now), now).spokenRoute)
    }

    // --- Goldens (Harbor night) -------------------------------------------

    /** The dock list as MainActivity builds it (setupTerminals with the flavor's labels). */
    private fun docks() = ShuttleFixture.snapshot(now).setupTerminals(::variantStopLabel)

    /** The shared first-run list narrows to the shuttle's two docks, by their dock names. */
    @Test
    fun theTerminalListIsTheTwoDocksByName() {
        val s = ShuttleFixture.snapshot(now)
        assertEquals(
            listOf(
                TerminalChoice(Docks.ALAMEDA, Docks.label(s, Docks.ALAMEDA)),
                TerminalChoice(Docks.JACK_LONDON, Docks.label(s, Docks.JACK_LONDON)),
            ),
            docks(),
        )
        assertEquals(listOf("Alameda Landing", "Jack London Square"), docks().map { it.name })
    }

    private fun ask(
        name: String,
        dark: Boolean,
    ) = capture(name, dark) { TripSetupScreen(SetupUi.Ask, docks(), SetupActions()) }

    @Test
    fun firstRunAsk() {
        ask("trip_ask", dark = false)
        compose.onNodeWithText("Use my location").assertExists()
    }

    @Test fun firstRunAskDark() = ask("trip_ask_dark", dark = true)

    private fun atDock(
        name: String,
        dark: Boolean,
    ) {
        val inputs = scene(alamedaDock)
        val ui = woodstockUiState(mainUiState(inputs, null), inputs.settings, inputs.snapshot, inputs.now)
        capture(name, dark) { WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions()) }
    }

    @Test fun atTheDock() = atDock("trip_at_dock", dark = false)

    private fun walking(
        name: String,
        dark: Boolean,
    ) {
        val inputs = scene(aWalkAway)
        val ui = woodstockUiState(mainUiState(inputs, null), inputs.settings, inputs.snapshot, inputs.now)
        capture(name, dark) { WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions()) }
    }

    /** The journey line in Harbor night: the dimmed You dot and dotted leg, the ferry dash at full strength, the dots after TO. */
    @Test fun aWalkAwayDark() = walking("trip_walk_away_dark", dark = true)

    @Test fun aWalkAwayLight() = walking("trip_walk_away", dark = false)

    @Test fun atTheDockDark() = atDock("trip_at_dock_dark", dark = true)

    @Test
    fun aRideToTheDockDark() {
        val inputs = scene(inland, byBike)
        val ui = woodstockUiState(mainUiState(inputs, null), inputs.settings, inputs.snapshot, inputs.now)
        capture("trip_bike_dark", dark = true) { WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions()) }
    }

    // --- The `Getting there` row (docs/design/mode-picker.md, Woodstock) ---

    private val driving = located.copy(gettingThere = "drive", gettingThereAsked = true)

    private fun gettingThere(
        name: String,
        dark: Boolean,
    ) {
        val inputs = scene(aWalkAway, driving)
        val ui = woodstockUiState(mainUiState(inputs, null), inputs.settings, inputs.snapshot, inputs.now)
        capture(name, dark) { WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions()) }
    }

    @Test fun gettingThereLight() = gettingThere("trip_getting_there", dark = false)

    @Test fun gettingThereDark() = gettingThere("trip_getting_there_dark", dark = true)

    /**
     * The same four choices above the docks, in the engine's words; `Custom time`
     * asks the time to the dock by its label, as Woodstock's Settings rows do.
     */
    @Test
    fun theRowSitsAboveTheDocks() {
        val inputs = scene(aWalkAway)
        val main = mainUiState(inputs, null)
        val ui = woodstockUiState(main, inputs.settings, inputs.snapshot, inputs.now)
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                WoodstockMainScreen(ui, syncing = false, reduceMotion = true, actions = MainActions())
            }
        }
        val radio = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton)
        val labels = compose.onAllNodes(radio).fetchSemanticsNodes().map { it.config[SemanticsProperties.ContentDescription].single() }
        assertEquals(listOf("Walk", "Bike", "Drive", "Custom time"), labels)
        compose.onNodeWithContentDescription("Walk").assertIsSelected()
        val route = compose.onNodeWithContentDescription(ui.spokenRoute).fetchSemanticsNode().boundsInRoot
        val row =
            compose
                .onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.SelectableGroup) and hasAnyChild(radio))
                .fetchSemanticsNode()
                .boundsInRoot
        val panel = compose.onNodeWithContentDescription(main.panelSpoken).fetchSemanticsNode().boundsInRoot
        assertTrue(row.bottom <= route.top && route.bottom <= panel.top, "route $route, row $row, panel $panel")
        // The row → FROM's name is 8 dp.
        assertEquals(8f, with(compose.density) { (route.top - row.bottom).toDp().value }, 0.5f, "row → route")
        compose.onNodeWithContentDescription("Custom time").performClick()
        compose.onNodeWithText("Time to Alameda Landing").assertExists()
    }

    /** `Your timing` with location on: the same `Getting there` list as WhenBoat's, Bike chosen. */
    @Test
    @Config(qualifiers = "w393dp-h1700dp-xxhdpi")
    fun settingsWithBike() {
        val snapshot = ShuttleFixture.snapshot(now)
        capture("trip_settings_bike", dark = true) {
            WoodstockSettingsScreen(
                settings = byBike,
                snapshot = snapshot,
                now = now,
                clock = ClockFormat.H12,
                demoOn = false,
                syncing = false,
                actions = SettingsActions({}, {}, {}, {}, {}, {}),
                location = LocationUi(LocationAccess.Precise, trips = TripSettingsUi(terminals = docks())),
            )
        }
        compose.onNodeWithText("Bike").assertExists()
    }

    /** `Your timing` in dock words, location off: the buffer and the time to each dock, and nothing about pace. */
    @Test
    @Config(qualifiers = "w393dp-h2100dp-xxhdpi")
    fun settingsWithLocationOff() {
        val snapshot = ShuttleFixture.snapshot(now)
        capture("trip_settings", dark = true) {
            WoodstockSettingsScreen(
                settings = AppSettings.fresh(),
                snapshot = snapshot,
                now = now,
                clock = ClockFormat.H12,
                demoOn = false,
                syncing = false,
                actions = SettingsActions({}, {}, {}, {}, {}, {}),
                location = LocationUi(LocationAccess.Denied, trips = TripSettingsUi(terminals = docks())),
            )
        }
        compose.onNodeWithText("Your pace").assertDoesNotExist()
        compose.onNodeWithText("Getting there").assertDoesNotExist()
    }
}
