package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.SettingsSerializer
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.trips.TripDevice
import dev.whenboat.app.trips.nearTerminals
import dev.whenboat.app.trips.setupTerminals
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.PickReason
import dev.whenboat.app.ui.PickerMap
import dev.whenboat.app.ui.PickerPlace
import dev.whenboat.app.ui.RoutePicker
import dev.whenboat.app.ui.RouteStop
import dev.whenboat.app.ui.SetupActions
import dev.whenboat.app.ui.SetupUi
import dev.whenboat.app.ui.TerminalChoice
import dev.whenboat.app.ui.TimingSection
import dev.whenboat.app.ui.TripMemoryScreen
import dev.whenboat.app.ui.TripSettingsUi
import dev.whenboat.app.ui.TripSetupScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.tripRows
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DistanceUnits
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.tr
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.ByteArrayInputStream
import java.time.LocalDate
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The commute model's goldens (docs/domain/commute-model.md): the first-run
 * ask and its fallbacks, the main screen located at a terminal, a walk away
 * and far away, the way back in the evening, a rider migrated from a commute,
 * and `Your timing` with the remembered trips. On the demo timetable with the
 * demo's synthetic travel table and an injected fix, so every located screen
 * carries its `Demo` markers. Goldens: app/src/test/screenshots/trip_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class TripScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val at0638 = parseInstant("2026-12-07T06:38:00-08:00")
    private val at0700 = parseInstant("2026-12-07T07:00:00-08:00")
    private val at1648 = Demo.now
    private val seeded = TripDemo.located.copy(seed = TripSeed(TripDemo.SEAPLANE, TripDemo.SF))

    private fun capture(
        name: String,
        dark: Boolean = false,
        content: @Composable () -> Unit,
    ) {
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { content() } }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
    }

    /** The first run's list as MainActivity builds it: every terminal with service, by name. */
    private val terminals = Demo.snapshot().setupTerminals()

    private fun setup(
        name: String,
        state: SetupUi,
        dark: Boolean = false,
    ) = capture(name, dark) { TripSetupScreen(state, terminals, SetupActions(), count = 4) }

    @Test fun firstRunAsk() = setup("trip_ask", SetupUi.Ask)

    @Test fun firstRunAskDark() = setup("trip_ask_dark", SetupUi.Ask, dark = true)

    @Test fun finding() = setup("trip_finding", SetupUi.Finding)

    /** Refused (or `Pick a terminal myself`): the list alone, no reproach. */
    @Test fun refused() = setup("trip_pick_refused", SetupUi.Pick(PickReason.Refused))

    @Test fun approximate() = setup("trip_pick_approximate", SetupUi.Pick(PickReason.Approximate))

    @Test fun noFix() = setup("trip_pick_no_fix", SetupUi.Pick(PickReason.NoFix))

    @Test fun farWithNothingKnown() = setup("trip_pick_far", SetupUi.Pick(PickReason.Far))

    private fun main(
        name: String,
        inputs: UiInputs,
        dark: Boolean = false,
    ) {
        val state = mainUiState(inputs, null)
        capture(name, dark) { MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions(onMyWay = {})) }
    }

    /** Granted, standing at the Ferry Building's gate at 4:48 PM: the departure, not a leave time. */
    @Test fun atTheTerminal() = main("trip_main_at_terminal", TripDemo.inputs(at1648, spot = TripDemo.atSf, hint = true))

    /** Granted, about 1.4 km up Market Street: the leave time from here, at the rider's pace. */
    @Test fun aWalkAway() = main("trip_main_walk_away", TripDemo.inputs(at1648, spot = TripDemo.downtown))

    @Test fun aWalkAwayDark() = main("trip_main_walk_away_dark", TripDemo.inputs(at1648, spot = TripDemo.downtown), dark = true)

    /** The journey line in the worst case for height: the first-trip hint under TO. */
    @Test fun aWalkAwayWithTheHint() = main("trip_main_walk_away_hint", TripDemo.inputs(at1648, spot = TripDemo.downtown, hint = true))

    /**
     * A metric region at 320 dp: `You · 1.4 km away · 33 min walk` fits on one
     * line, but not with the directions glyph after it: it wraps after a dot,
     * and the glyph stays with `33 min walk` (docs/design/directions.md).
     */
    @Test
    @Config(qualifiers = "w320dp-h852dp-xxhdpi")
    fun aWalkAwayMetricNarrow() =
        main("trip_main_walk_away_metric_w320", TripDemo.inputs(at1648, spot = TripDemo.downtown).copy(units = DistanceUnits.Kilometres))

    /** At 200 % text the You line caps at AX2, wraps only after a dot, and every dot stays level with its text. */
    @Test
    @Config(fontScale = 2f)
    fun aWalkAwayLargeText() = main("trip_main_walk_away_font_200", TripDemo.inputs(at1648, spot = TripDemo.downtown))

    // ── The `Getting there` row (docs/design/mode-picker.md): Drive chosen, a drive from about 1.4 km away ──

    private val driving = TripDemo.located.copy(gettingThere = GettingThere.Drive.wire, gettingThereAsked = true)

    private fun driveAway() = TripDemo.inputs(at1648, settings = driving, spot = TripDemo.downtown)

    @Test fun gettingThere() = main("trip_main_getting_there", driveAway())

    @Test fun gettingThereDark() = main("trip_main_getting_there_dark", driveAway(), dark = true)

    /** At 200 % text the answer comes first and the route and the row follow it; the glyphs stay 31 dp. */
    @Test
    @Config(fontScale = 2f, qualifiers = "w393dp-h1700dp-xxhdpi")
    fun gettingThereLargeText() = main("trip_main_getting_there_font_200", driveAway())

    /** Five segments at 320 dp, about 61 dp each, edge to edge with the panel. */
    @Test
    @Config(qualifiers = "w320dp-h852dp-xxhdpi")
    fun gettingThereNarrow() = main("trip_main_getting_there_w320", driveAway())

    /** `Custom time` with no typed time: Settings' `Time to San Francisco Ferry Building` list, at once. */
    @Test
    fun gettingThereBusAsksTheTime() {
        val state = mainUiState(TripDemo.inputs(at1648, spot = TripDemo.downtown), null)
        compose.setContent {
            WhenBoatTheme(
                dark = false,
                highContrast = false,
            ) { MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions()) }
        }
        compose.onNodeWithContentDescription("Custom time").performClick()
        compose.onNode(isDialog()).captureRoboImage("src/test/screenshots/trip_main_getting_there_bus_time.png", roborazziOptions = options)
    }

    /**
     * TalkBack hears the journey line as part of the route's one element, in
     * the engine's words (spokenFrom), and nothing else: the You line, its
     * dot and leg and the dots after TO add no node.
     */
    @Test
    fun theJourneyLineIsHeardOnFromOnly() {
        val state = mainUiState(TripDemo.inputs(at1648, spot = TripDemo.downtown), null)
        val line = assertNotNull(state.journey?.line)
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions())
            }
        }
        val heard = "From San Francisco Ferry Building, ${line.spoken}"
        compose.onAllNodes(hasContentDescription(heard, substring = true)).assertCountEquals(1)
        compose.onAllNodes(hasText("You", substring = true)).assertCountEquals(0)
        compose.onAllNodes(hasContentDescription(line.distance, substring = true)).assertCountEquals(0)
    }

    // ── On my way: FROM and TO are the trip's, with nothing to change them ──

    private fun onMyWay(
        name: String,
        dark: Boolean = false,
    ) {
        val inputs = TripDemo.inputs(at1648, spot = TripDemo.downtown, trip = TripPair(TripDemo.SF, TripDemo.SEAPLANE))
        val state = mainUiState(inputs, null)
        assertEquals("ON YOUR WAY", state.caption)
        capture(name, dark) {
            MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions(onStopTrip = {}, onRoute = { chosen = it }))
        }
        compose.onNodeWithContentDescription("Switch direction").assertDoesNotExist()
        listOf("From San Francisco Ferry Building", "To Alameda Seaplane").forEach { heard ->
            val stop = compose.onAllNodes(hasContentDescription(heard, substring = true)).onFirst()
            stop.assertExists().assertHasNoClickAction()
            stop.assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.Role))
        }
        compose.onNodeWithText("Stop", useUnmergedTree = true).assertExists()
        assertNull(chosen)
    }

    private var chosen: RouteStop? = null

    @Test fun onMyWay() = onMyWay("trip_main_on_my_way")

    @Test fun onMyWayDark() = onMyWay("trip_main_on_my_way_dark", dark = true)

    @Test
    @Config(fontScale = 2f, qualifiers = "w393dp-h1700dp-xxhdpi")
    fun onMyWayLargeText() = onMyWay("trip_main_on_my_way_font_200")

    /** Granted but too far to walk: the boat's countdown with no leave time, and no `On my way`. */
    @Test fun farAway() = main("trip_main_far_away", TripDemo.inputs(at0638, settings = seeded, spot = TripDemo.outOfTown))

    /** Refused: the same trip and the usual time, and nothing on screen about location. */
    @Test
    fun refusedMain() =
        main("trip_main_refused", TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.atSf, access = LocationAccess.Denied))

    private val morning =
        TripEntry(
            "2026-12-07",
            TripDemo.SEAPLANE,
            TripDemo.SEAPLANE,
            TripDemo.SF,
            7 * 60,
            7 * 60,
            7 * 60 + 15,
            false,
            false,
            TripEstimate(TravelMode.Walk, 12, 9),
            false,
        )

    /** 4:48 PM after this morning's trip to the city: `YOUR WAY BACK`. */
    @Test
    fun theWayBack() =
        main(
            "trip_main_way_back",
            TripDemo.inputs(at1648, settings = TripDemo.located.copy(useLocation = false), device = TripDevice(memory = listOf(morning))),
        )

    private val migrated: AppSettings =
        runBlocking {
            SettingsSerializer.readFrom(
                ByteArrayInputStream(
                    """{"schemaVersion":6,"defaultCommuteId":"c1","commutes":[{"id":"c1","name":"","home":"alameda-seaplane",
                       "work":"sf-ferry-building","days":[1,2,3,4,5],
                       "morning":{"start":"06:30","end":"10:00","mode":"walk","minutes":23,"marginMinutes":5},
                       "evening":{"start":"16:00","end":"19:30","mode":"walk","minutes":15,"marginMinutes":5}}]}""".toByteArray(),
                ),
            )
        }

    /** The seeded trips as the app writes them at the first launch after the update (AppGraph.settleTrips). */
    private val carried =
        migrated.carryOver!!.trips.map { TripEntry("2026-12-06", null, it.from, it.to, it.at, it.at, null, it.picked, false, null, true) }

    /** A rider who had a commute, the evening after the update: the same boat, their 15 minutes, their 5-minute margin. */
    @Test
    fun aMigratedCommute() {
        val inputs = TripDemo.inputs(at1648, settings = migrated, device = TripDevice(memory = carried))
        val state = mainUiState(inputs, null)
        assertEquals(TripDemo.SF, state.route?.from?.id)
        assertTrue("15 min to the terminal + 5 min early" in state.footnote, state.footnote)
        // The commute's own leave time: its 15 minutes and 5-minute margin before the 5:20.
        assertEquals(parseInstant("2026-12-07T17:00:00-08:00"), state.answer?.primary?.leaveBy)
        main("trip_main_migrated", inputs)
    }

    private fun timing(
        name: String,
        settings: AppSettings,
        location: LocationUi,
    ) = capture(name) {
        Column(Modifier.fillMaxSize().background(WB.colors.bg).padding(horizontal = Space.gutter)) {
            TimingSection(settings, location, {}, {}, {}, {}, resumed = 0)
        }
    }

    private val ends = listOf(TerminalChoice(TripDemo.SF, "San Francisco"), TerminalChoice(TripDemo.SEAPLANE, "Alameda Seaplane"))

    /** Location on, a walk away: the pace footer shows what the pace does to the estimate from here. */
    @Test
    @Config(qualifiers = "w393dp-h1500dp-xxhdpi")
    fun settingsPaceAndBuffer() {
        val effect = mainUiState(TripDemo.inputs(at1648, spot = TripDemo.downtown), null).paceEffect
        timing(
            "trip_settings_timing",
            TripDemo.located.copy(pace = "quick", bufferMinutes = 3),
            LocationUi(LocationAccess.Precise, trips = TripSettingsUi(effect = effect, terminals = ends)),
        )
    }

    /** `More exact times`, once it's offered: on, under the location rows. */
    @Test
    @Config(qualifiers = "w393dp-h1500dp-xxhdpi")
    fun settingsMoreExactTimes() =
        timing(
            "trip_settings_exact",
            TripDemo.located,
            LocationUi(LocationAccess.Precise, trips = TripSettingsUi(terminals = ends), exact = true),
        )

    /** Location off: three rows (one `Time to …` for the terminal on screen), then the row that opens the remembered trips. */
    @Test
    @Config(qualifiers = "w393dp-h1100dp-xxhdpi")
    fun settingsWithLocationOff() {
        timing(
            "trip_settings_location_off",
            migrated,
            LocationUi(LocationAccess.Denied, trips = TripSettingsUi(terminals = ends.take(1))),
        )
        compose.onNodeWithText("Trips WhenBoat remembers").assertExists()
        // The list and its button are on the page the row opens.
        compose.onNodeWithText("Forget my trips").assertDoesNotExist()
    }

    /** `Custom time` chosen: its `Time to …` row sits right under it, not at the top of the section. */
    @Test
    @Config(qualifiers = "w393dp-h1600dp-xxhdpi")
    fun settingsCustomTime() {
        timing(
            "trip_settings_custom_time",
            TripDemo.located.copy(gettingThere = GettingThere.Other.wire),
            LocationUi(LocationAccess.Precise, trips = TripSettingsUi(terminals = ends.take(1))),
        )
    }

    /** The page `Trips WhenBoat remembers` opens: every trip under its day, and `Forget my trips`. */
    @Test
    fun rememberedTrips() {
        val memory =
            carried +
                morning +
                TripEntry(
                    "2026-12-07",
                    TripDemo.SF,
                    TripDemo.SF,
                    TripDemo.SEAPLANE,
                    1005,
                    1008,
                    1040,
                    true,
                    false,
                    TripEstimate(TravelMode.Walk, 21, 12),
                    false,
                )
        capture("trip_settings_memory") { TripMemoryScreen(rows(memory), onForget = {}, onBack = {}) }
    }

    private fun rows(memory: List<TripEntry>) =
        tripRows(
            memory,
            Demo.snapshot(),
            ClockFormat.H12,
            ApplicationProvider.getApplicationContext<android.app.Application>().resources,
            LocalDate.parse("2026-12-07"),
        )

    /** The remembered trips sit under their day, and TalkBack reads each as one sentence, the arrow as `to`. */
    @Test
    fun rememberedTripsAreGroupedByDayAndSpoken() {
        val list = rows(carried + morning)
        assertEquals(listOf("Today", "Yesterday", "Yesterday"), list.map { it.day })
        assertEquals(
            "around 7:00 AM · boat around 7:15 AM · nearest Alameda Seaplane Lagoon Ferry Terminal · 12 min walk away",
            list.first().detail,
        )
        assertEquals(
            "Alameda Seaplane Lagoon Ferry Terminal to San Francisco Ferry Building, around 7:00 AM, boat around 7:15 AM, " +
                "nearest Alameda Seaplane Lagoon Ferry Terminal, 12 minute walk away.",
            list.first().spoken,
        )
        assertTrue(list.last().detail.endsWith("from your old commute"), list.last().detail)
    }

    /** Location off at 200% text, 320 dp wide: three rows, and `Arrive early` sits above its stepper, never squeezed beside it. */
    @Test
    @Config(qualifiers = "w320dp-h1400dp-xxhdpi", fontScale = 2f)
    fun settingsAtTheLargestText() {
        timing(
            "trip_settings_large_text",
            seeded.copy(useLocation = false, bufferMinutes = 12),
            LocationUi(LocationAccess.Denied, trips = TripSettingsUi(terminals = ends.take(1))),
        )
        // One stop for the value, named as the spec says; the visible label is not a second one.
        compose.onNodeWithContentDescription("Arrive early at the terminal").assertExists()
        // With location off there is nothing to scale and no table to choose.
        compose.onNodeWithText("Your pace").assertDoesNotExist()
        compose.onNodeWithText("Getting there").assertDoesNotExist()
        compose.onNodeWithText("Time to San Francisco").assertExists()
        compose.onNodeWithText("5 min").assertDoesNotExist()
    }

    /** Refused in the system prompt: the wish is on, the switch reads off, and the status row says why. */
    @Test
    @Config(qualifiers = "w393dp-h1300dp-xxhdpi")
    fun theSwitchReadsOnOnlyWithTheGrant() {
        timing(
            "trip_settings_refused",
            seeded.copy(useLocation = true),
            LocationUi(LocationAccess.Denied, trips = TripSettingsUi(terminals = ends.take(1))),
        )
        compose.onNode(isToggleable()).assertIsOff()
        compose.onNodeWithText("Location is off for WhenBoat").assertExists()
    }

    /** `Closest to me` is in the picker with location off too: it says so, and choosing it is how the rider turns location on. */
    @Test
    fun closestToMeIsInThePickerWithLocationOff() {
        var chosen = 0
        val off = tr("en", "picker.seeYou")
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                RoutePicker(RouteStop.From, Demo.snapshot(), null, {}, {}, onClosest = { chosen++ }, place = PickerPlace(off, on = false))
            }
        }
        compose.onNodeWithText(off, useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Closest to me", useUnmergedTree = true).assertExists()
        compose.onNodeWithText("Closest to me").performClick()
        assertEquals(1, chosen)
    }

    /**
     * At Alameda City Hall (a public landmark in central Alameda) on the
     * shipped timetable and travel table: the FROM picker has `Closest to me`
     * (`Not found yet`: the fix names candidates, not one terminal), then
     * `Near you` with the engine's four rows (:core `nearYou`: Bohol Circle,
     * Seaplane Lagoon, Main Street, Harbor Bay, quickest first), then every
     * other terminal by area, each listed once (docs/flows/terminal-picker.md).
     */
    @Test
    fun nearYouListsTheClosestTerminalsAtAlamedaCityHall() {
        val snapshot = shipped()
        val table =
            assertNotNull(
                bundledRegion()?.travel(),
            )
        val now = parseInstant("2026-12-07T16:40:00-08:00")
        val cityHall =
            dev.whenboat.core.engine
                .Fix(37_765_200, -122_242_800, 15.0, null, now)
        val here =
            dev.whenboat.app.here.HereState.Empty
                .located(cityHall, table, null, now, dev.whenboat.core.engine.LocationGrant.Precise)
        val ids = here.nearYou(table, dev.whenboat.core.engine.LocationGrant.Precise, snapshot.boardingTerminals.map { it.id })
        assertEquals(listOf("alameda-bohol-circle", "alameda-seaplane", "main-street-alameda", "harbor-bay"), ids)
        val near = snapshot.nearTerminals(ids)
        val driver = DriverDefaults.of(table)
        // The basemap needs a graphics chip: here the same dots and names stand on open water.
        val map =
            PickerMap(
                driver.points(snapshot.boardingTerminals.map { it.id }),
                CITY_HALL_LAT to CITY_HALL_LON,
            ) { ui, look, _, modifier -> MapOnWater(ui, look, modifier) }
        val place = PickerPlace("Not found yet", near)
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                RoutePicker(RouteStop.From, snapshot, null, {}, {}, onClosest = {}, place = place, map = map)
            }
        }
        compose.onNodeWithText("NEAR YOU").assertExists()
        val rows = pickerRows()
        assertEquals(listOf("Closest to me") + near.map { it.name }, rows.take(5))
        assertEquals(snapshot.boardingTerminals.map { it.name }.sorted(), rows.drop(1).sorted(), "each terminal once")
        captureScreenRoboImage("src/test/screenshots/trip_picker_near_you.png", roborazziOptions = options)
    }

    /** The shipped timetable, read for its terminals. */
    private fun shipped(): dev.whenboat.app.data.TimetableSnapshot {
        val assets = java.io.File(System.getProperty("user.dir"), "src/main/assets")
        return assertNotNull(
            dev.whenboat.app.data
                .BundledTimetable("sfbay") { java.io.File(assets, "timetable/sfbay-snapshot.deflate").inputStream() }
                .read { emptySet() },
        ).toSnapshot()
    }

    private fun pickerRows() =
        compose
            .onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton))
            .fetchSemanticsNodes()
            .map { n ->
                n.config[SemanticsProperties.Text]
                    .first()
                    .text
            }

    /** TO: the ferries from FROM, lines on the map, and the terminals with no ferry from there in gray. */
    @Test
    fun whereToShowsTheFerriesFromHere() {
        val snapshot = shipped()
        val picked = mutableListOf<String>()
        var tap: (List<String>) -> Unit = {}
        val map =
            PickerMap(
                assertNotNull(bundledRegion()?.travel()).let { DriverDefaults.of(it) }.points(snapshot.boardingTerminals.map { it.id }),
                null,
            ) {
                ui,
                look,
                events,
                modifier,
                ->
                tap = events.onTap
                MapOnWater(ui, look, modifier)
            }
        compose.setContent {
            WhenBoatTheme(dark = true, highContrast = false) {
                RoutePicker(RouteStop.To, snapshot, BrowseRoute("sf-ferry-building", "oakland"), { picked += it }, {}, map = map)
            }
        }
        assertEquals(snapshot.destinationsFrom("sf-ferry-building").map { it.name }.sorted(), pickerRows().sorted())
        // A dot says what it is, and only a terminal with a ferry from here can be picked.
        val none =
            snapshot.boardingTerminals.first { t ->
                t.id != "sf-ferry-building" && t !in snapshot.destinationsFrom("sf-ferry-building")
            }
        tap(listOf(none.id))
        compose.waitForIdle()
        compose.onNodeWithText("No ferry here from San Francisco").assertExists()
        compose.onNodeWithText("Go here").assertDoesNotExist()
        val other = snapshot.destinationsFrom("sf-ferry-building").first { it.id != "oakland" }
        tap(listOf(other.id))
        compose.waitForIdle()
        captureScreenRoboImage("src/test/screenshots/trip_picker_to.png", roborazziOptions = options)
        compose.onNodeWithText("Go here").performClick()
        assertEquals(listOf(other.id), picked)
    }

    /** Nothing located, and no map: no `Near you`, every terminal by area, and a word about the map. */
    @Test
    fun withoutCandidatesThePickerListsEveryTerminal() {
        val snapshot = Demo.snapshot()
        var fail = {}
        val map =
            PickerMap(mapOf("oakland" to (37.795 to -122.28)), null) { _, _, events, _ -> fail = events.onFail }
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                RoutePicker(RouteStop.From, snapshot, null, {}, {}, map = map)
            }
        }
        compose.onNodeWithText("NEAR YOU").assertDoesNotExist()
        compose.onNodeWithText("SAN FRANCISCO").assertExists()
        assertEquals(snapshot.boardingTerminals.map { it.name }.sorted(), pickerRows().sorted())
        fail()
        compose.waitForIdle()
        compose.onNodeWithText(tr("en", "picker.mapOff")).assertExists()
    }

    /** The ask at 200% text on a small phone: `Continue` stays pinned at the bottom. */
    @Test
    @Config(qualifiers = "w320dp-h568dp-xxhdpi", fontScale = 2f)
    fun firstRunAskAtTheLargestText() {
        setup("trip_ask_large_text", SetupUi.Ask)
        compose.onNodeWithText("Continue").assertIsDisplayed()
    }
}
