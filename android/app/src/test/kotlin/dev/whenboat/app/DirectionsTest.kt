package dev.whenboat.app

import android.app.Application
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.data.TerminalDefaults
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.ui.DIRECTIONS_TAG
import dev.whenboat.app.ui.DirectionsUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.RouteStop
import dev.whenboat.app.ui.directionsIntents
import dev.whenboat.app.ui.directionsUi
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.openDirections
import dev.whenboat.app.ui.startFirst
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.DirectionsLayers
import dev.whenboat.core.engine.DirectionsPoint
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * Directions to the terminal on Android (docs/design/directions.md): the
 * button's point, link and words from the travel table and :core; the
 * one-tap chain (Google Maps in an app, else any maps app's `geo:` pin,
 * else the browser, else nothing) with a fake start and with Robolectric's
 * package manager; and the button on the main screen in both placements.
 * Nothing here opens a real app: the chain runs against a fake or the
 * shadow package manager, and the screen's tap goes to a fake opener.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class DirectionsTest {
    @get:Rule val compose = createComposeRule()

    private val at1648 = Demo.now
    private val sf = "sf-ferry-building"
    private val sfName = "San Francisco Ferry Building"

    /** A table with a different point per way, so the way's order shows. */
    private val gate = DirectionsPoint(37_795_090, -122_393_570)
    private val dropOff = DirectionsPoint(37_794_400, -122_394_100)
    private val bikeRack = DirectionsPoint(37_795_300, -122_393_200)
    private val layered =
        DriverDefaults(mapOf(sf to TerminalDefaults(10, points = DirectionsLayers(listOf(gate), listOf(dropOff), listOf(bikeRack)))))

    private fun ui(
        way: String,
        driver: DriverDefaults = layered,
    ) = assertNotNull(directionsUi(driver, sf, sfName, way))

    // ── The model ──

    @Test
    fun walkGoesToTheGateOnFoot() {
        val d = ui("walk")
        assertEquals("https://www.google.com/maps/dir/?api=1&destination=37.795090%2C-122.393570&travelmode=walking", d.googleMaps)
        assertEquals("geo:0,0?q=37.795090,-122.393570(San%20Francisco%20Ferry%20Building)", d.geo)
        assertEquals("Directions to San Francisco Ferry Building", d.label)
        assertEquals("open a map app", d.action)
    }

    @Test
    fun driveGoesToTheDropOffByCar() {
        val d = ui("drive")
        assertEquals("https://www.google.com/maps/dir/?api=1&destination=37.794400%2C-122.394100&travelmode=driving", d.googleMaps)
        assertTrue(d.geo.startsWith("geo:0,0?q=37.794400,-122.394100("), d.geo)
    }

    @Test
    fun bikeGoesToTheBikePointBicycling() {
        assertEquals(
            "https://www.google.com/maps/dir/?api=1&destination=37.795300%2C-122.393200&travelmode=bicycling",
            ui("bike").googleMaps,
        )
    }

    @Test
    fun busOrAnotherWayIsTransitToTheGate() {
        assertEquals(
            "https://www.google.com/maps/dir/?api=1&destination=37.795090%2C-122.393570&travelmode=transit",
            ui("other").googleMaps,
        )
    }

    /** `Walk or drive` was removed in 1.1 (a stored `auto` is migrated): a leftover `auto`, or anything unknown, walks to the gate. */
    @Test
    fun aLeftoverAutoOrAnUnknownWayWalks() {
        assertEquals(ui("walk"), ui("auto"))
        assertEquals(ui("walk"), ui("hovercraft"))
    }

    /**
     * The way is FROM's own, as the mode row shows it (per terminal since 1.1): Drive chosen at San Francisco
     * drives there while the default stays Walk; a terminal with no way of its own takes the default; one the
     * rider reaches their own way is `Custom time`, so transit.
     */
    @Test
    fun theWayIsFromsOwn() {
        fun linkFrom(settings: AppSettings): String {
            val state = mainUiState(TripDemo.inputs(at1648, settings = settings, spot = TripDemo.downtown), null)
            assertEquals(sf, state.route?.from?.id)
            return assertNotNull(state.directions).googleMaps
        }
        val terminal = { way: String?, own: Boolean -> TerminalTime(gettingThere = way, ownTime = own, typedMinutes = 15) }
        val drive = linkFrom(TripDemo.located.copy(terminals = mapOf(sf to terminal(GettingThere.Drive.wire, false))))
        assertTrue(drive.endsWith("travelmode=driving"), drive)
        val bike = linkFrom(TripDemo.located.copy(gettingThere = GettingThere.Bike.wire))
        assertTrue(bike.endsWith("travelmode=bicycling"), bike)
        val elsewhere =
            linkFrom(TripDemo.located.copy(terminals = mapOf(TripDemo.SEAPLANE to terminal(GettingThere.Drive.wire, false))))
        assertTrue(elsewhere.endsWith("travelmode=walking"), "another terminal's Drive isn't FROM's: $elsewhere")
        val ownWay = linkFrom(TripDemo.located.copy(terminals = mapOf(sf to terminal(GettingThere.Drive.wire, true))))
        assertTrue(ownWay.endsWith("travelmode=transit"), ownWay)
    }

    @Test
    fun noPointForFromIsNoButton() {
        assertNull(directionsUi(DriverDefaults.None, sf, sfName, "walk"))
        assertNull(directionsUi(layered, "treasure-island", "Treasure Island", "walk"))
        assertNull(directionsUi(DriverDefaults(mapOf(sf to TerminalDefaults(10))), sf, sfName, "walk"))
    }

    @Test
    fun theWordsFollowTheAppLanguage() {
        val es = assertNotNull(directionsUi(layered, sf, sfName, "walk", lang = "es"))
        assertEquals("Cómo llegar a $sfName", es.label)
        assertEquals("abrir una app de mapas", es.action)
        // Terminal names stay as published (English), so the template spaces them off the Chinese.
        val zh = assertNotNull(directionsUi(layered, sf, sfName, "walk", lang = "zh-Hant"))
        assertEquals("前往 San Francisco Ferry Building 的路線", zh.label)
        assertTrue(zh.geo.endsWith("(San%20Francisco%20Ferry%20Building)"), zh.geo)
    }

    /** The main screen's state: FROM's point in FROM's way; a flip moves it to the new FROM. */
    @Test
    fun theMainScreenPointsAtFromAndFollowsAFlip() {
        val seeded = TripDemo.located.copy(seed = TripSeed(TripDemo.SEAPLANE, TripDemo.SF))
        val inputs = TripDemo.inputs(at1648, settings = seeded, access = LocationAccess.Denied)
        val there = mainUiState(inputs, null)
        assertEquals(TripDemo.SEAPLANE, there.route?.from?.id)
        // The demo table's Seaplane Lagoon point (DemoTravel).
        assertTrue(assertNotNull(there.directions).googleMaps.contains("destination=37.776400%2C-122.298700"), there.directions.toString())
        val flipped = TripDemo.located.copy(seed = TripSeed(TripDemo.SF, TripDemo.SEAPLANE))
        val back = mainUiState(TripDemo.inputs(at1648, settings = flipped, access = LocationAccess.Denied), null)
        assertEquals(TripDemo.SF, back.route?.from?.id)
        assertTrue(assertNotNull(back.directions).googleMaps.contains("destination=37.795500%2C-122.393700"), back.directions.toString())
        assertEquals("Directions to ${back.fromName}", back.directions?.label)
    }

    @Test
    fun withoutTheTableTheMainScreenHasNoButton() {
        val inputs = TripDemo.inputs(at1648, access = LocationAccess.Denied).copy(driver = DriverDefaults.None)
        assertNull(mainUiState(inputs, null).directions)
    }

    // ── The chain, with a fake start ──

    private val google = Uri.parse(ui("walk").googleMaps)
    private val geo = Uri.parse(ui("walk").geo)

    /** A start that throws for every intent [refuses] matches: what nothing on the device handles. */
    private class FakeStarts(
        val refuses: (Intent) -> Boolean,
    ) {
        val tried = mutableListOf<Intent>()

        fun start(intent: Intent) {
            tried += intent
            if (refuses(intent)) throw ActivityNotFoundException(intent.toString())
        }
    }

    private fun Intent.nonBrowser() = flags and Intent.FLAG_ACTIVITY_REQUIRE_NON_BROWSER != 0

    @Test
    fun theOrderIsTheAppThenThePinThenTheBrowser() {
        val (app, pin, browser) = directionsIntents(ui("walk"), sdk = Build.VERSION_CODES.R)
        assertEquals(Intent.ACTION_VIEW, app.action)
        assertEquals(google, app.data)
        assertTrue(app.hasCategory(Intent.CATEGORY_BROWSABLE))
        assertTrue(app.nonBrowser())
        assertEquals(geo, pin.data)
        assertFalse(pin.nonBrowser())
        assertEquals(google, browser.data)
        assertFalse(browser.nonBrowser())
        assertNull(browser.categories)
        assertTrue(listOf(app, pin, browser).all { it.component == null && it.`package` == null }, "no app is named: the system picks")
    }

    /** `FLAG_ACTIVITY_REQUIRE_NON_BROWSER` exists from API 30; on 29 the first try may open a browser (accepted). */
    @Test
    fun theNonBrowserFlagOnlyOnApi30AndLater() {
        assertFalse(directionsIntents(ui("walk"), sdk = Build.VERSION_CODES.Q).first().nonBrowser())
        assertTrue(directionsIntents(ui("walk"), sdk = Build.VERSION_CODES.R).first().nonBrowser())
        assertTrue(directionsIntents(ui("walk"), sdk = 36).first().nonBrowser())
    }

    @Test
    fun anAppThatTakesTheLinkIsTheOnlyTry() {
        val fake = FakeStarts { false }
        val chain = directionsIntents(ui("walk"), sdk = 36)
        assertSame(chain[0], startFirst(chain, fake::start))
        assertEquals(1, fake.tried.size)
    }

    @Test
    fun noAppForTheLinkFallsToThePin() {
        val fake = FakeStarts { it.nonBrowser() }
        val chain = directionsIntents(ui("walk"), sdk = 36)
        assertSame(chain[1], startFirst(chain, fake::start))
        assertEquals(2, fake.tried.size)
    }

    @Test
    fun noMapsAppFallsToTheBrowser() {
        val fake = FakeStarts { it.nonBrowser() || it.data?.scheme == "geo" }
        val chain = directionsIntents(ui("walk"), sdk = 36)
        assertSame(chain[2], startFirst(chain, fake::start))
        assertEquals(3, fake.tried.size)
    }

    @Test
    fun nothingTakesItAndNothingHappens() {
        val fake = FakeStarts { true }
        assertNull(startFirst(directionsIntents(ui("walk"), sdk = 36), fake::start))
        assertEquals(3, fake.tried.size)
    }

    // ── The chain, with Robolectric's package manager (what is "installed") ──

    private val app: Application get() = ApplicationProvider.getApplicationContext()

    /** Robolectric throws ActivityNotFoundException, as a device does, for an intent nothing registered handles. */
    private fun installed(vararg handlers: Pair<String, IntentFilter>) {
        shadowOf(app).checkActivities(true)
        val pm = shadowOf(app.packageManager)
        handlers.forEach { (pkg, filter) ->
            val component = ComponentName(pkg, "$pkg.Main")
            pm.addActivityIfNotPresent(component)
            pm.addIntentFilterForActivity(component, filter)
        }
    }

    private fun filter(
        scheme: String,
        host: String? = null,
        browsable: Boolean = false,
    ) = IntentFilter(Intent.ACTION_VIEW).apply {
        addCategory(Intent.CATEGORY_DEFAULT)
        if (browsable) addCategory(Intent.CATEGORY_BROWSABLE)
        addDataScheme(scheme)
        host?.let { addDataAuthority(it, null) }
    }

    private fun started(): Intent? = shadowOf(app).nextStartedActivity

    @Test
    fun aMapsAppThatClaimsTheGoogleLinkOpensIt() {
        installed("com.example.maps" to filter("https", "www.google.com", browsable = true))
        val opened = assertNotNull(openDirections(app, ui("walk")))
        assertEquals(google, opened.data)
        assertTrue(opened.nonBrowser())
        assertEquals(google, started()?.data)
    }

    @Test
    fun onlyAGeoMapsAppOpensThePin() {
        installed("com.example.osm" to filter("geo"))
        val opened = assertNotNull(openDirections(app, ui("walk")))
        assertEquals(geo, opened.data)
        assertEquals(geo, started()?.data)
    }

    @Test
    fun nothingInstalledOpensNothing() {
        installed()
        assertNull(openDirections(app, ui("walk")))
        assertNull(started())
    }

    /** From the application context (not an activity) the start needs its own task. */
    @Test
    fun outsideAnActivityItStartsANewTask() {
        installed("com.example.osm" to filter("geo"))
        val opened = assertNotNull(openDirections(app, ui("walk")))
        assertTrue(opened.flags and Intent.FLAG_ACTIVITY_NEW_TASK != 0)
    }

    // ── The button on the main screen ──

    private fun show(
        state: MainUiState,
        opened: MutableList<DirectionsUi> = mutableListOf(),
    ): MutableList<DirectionsUi> {
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions(onDirections = { opened += it }))
            }
        }
        return opened
    }

    private fun assertTheButton(label: String) {
        val node = compose.onNodeWithTag(DIRECTIONS_TAG).fetchSemanticsNode()
        assertEquals(listOf(label), node.config[SemanticsProperties.ContentDescription])
        assertEquals(Role.Button, node.config[SemanticsProperties.Role])
        assertEquals("open a map app", node.config[SemanticsActions.OnClick].label)
        with(compose.density) {
            assertTrue(node.size.width.toDp() >= 48.dp && node.size.height.toDp() >= 48.dp, "a 48 dp target: ${node.size}")
        }
    }

    /** Placement A: the journey line shows, and the button ends it; FROM is still one element. */
    @Test
    fun onTheJourneyLine() {
        val state = mainUiState(TripDemo.inputs(at1648, spot = TripDemo.downtown), null)
        assertNotNull(state.journey?.line)
        val d = assertNotNull(state.directions)
        val opened = show(state)
        assertTheButton("Directions to San Francisco Ferry Building")
        compose.onAllNodes(hasContentDescription("From San Francisco Ferry Building", substring = true)).assertCountEquals(1)
        compose.onNodeWithTag(DIRECTIONS_TAG).performClick()
        assertEquals(listOf(d), opened)
    }

    /** Placement B: location refused, no journey line, the button beside FROM's name. */
    @Test
    fun besideFromsName() {
        val seeded = TripDemo.located.copy(seed = TripSeed(TripDemo.SEAPLANE, TripDemo.SF))
        val state = mainUiState(TripDemo.inputs(at1648, settings = seeded, access = LocationAccess.Denied), null)
        assertNull(state.journey?.line)
        val opened = show(state)
        assertTheButton("Directions to ${state.fromName}")
        compose.onNodeWithTag(DIRECTIONS_TAG).performClick()
        assertEquals(listOf(assertNotNull(state.directions)), opened)
    }

    /** The button is its own stop and never takes the route's: tapping a stop still opens the picker on it. */
    @Test
    fun theRouteStillChoosesTheRoute() {
        val state = mainUiState(TripDemo.inputs(at1648, spot = TripDemo.downtown), null)
        val stops = mutableListOf<RouteStop>()
        val opened = mutableListOf<DirectionsUi>()
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                MainScreen(
                    state,
                    syncing = false,
                    reduceMotion = true,
                    actions = MainActions(onRoute = { stops += it }, onDirections = { opened += it }),
                )
            }
        }
        compose.onNode(hasContentDescription("From San Francisco Ferry Building", substring = true)).performClick()
        compose.onNode(hasContentDescription("To Alameda Seaplane Lagoon Ferry Terminal")).performClick()
        assertEquals(listOf(RouteStop.From, RouteStop.To), stops)
        assertTrue(opened.isEmpty())
    }

    @Test
    fun noTableNoButton() {
        show(mainUiState(TripDemo.inputs(at1648, spot = TripDemo.downtown).copy(driver = DriverDefaults.None), null))
        compose.onAllNodesWithTag(DIRECTIONS_TAG).assertCountEquals(0)
        compose.onAllNodes(hasContentDescription("Directions", substring = true)).assertCountEquals(0)
    }
}
