package dev.whenboat.app

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.LikelyBoat
import dev.whenboat.app.data.ParkingStore
import dev.whenboat.app.data.SavedParking
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.data.demoBusy
import dev.whenboat.app.data.likelyBoatKey
import dev.whenboat.app.data.parkingDocument
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.trips.PlaceChoice
import dev.whenboat.app.ui.EndsInputs
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.RowState
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.TimetableSection
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.drivesTo
import dev.whenboat.app.ui.leavingFrom
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.isoWeekday
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.TelemetryBatch
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

private const val LINK = "/v1/regions/sfbay/parking"

/** An invented lot at the demo's FROM terminal, with [live] as the document's live part. */
private fun body(live: String = """{"status":"off","synthetic":false,"readings":[]}""") =
    """{"apiVersion":1,"region":"sfbay","timeZone":"America/Los_Angeles","lots":[{"id":"demo-lot","terminal":"sf-ferry-building",
       "spaces":{"cars":100,"ev":10,"ada":null,"motorcycles":null},"rules":[{"from":"2026-12-01","until":null,
       "paid":[{"days":[2,3,4],"start":"06:00","end":"16:00","hourlyCents":75,"dailyCents":300,"mobileFeeCents":35}],
       "unknownOn":[]}],"pay":{"machine":true,"app":"ParkDemo","text":{"word":"PARK","to":"00000","zone":"DEMO"}},
       "source":{"name":"Demo City","url":"https://example.com/parking","checked":"2026-12-01"}}],
       "live":$live}"""

private const val LIVE =
    """{"status":"live","synthetic":true,"readings":[{"lot":"demo-lot","spaceType":"general","countType":"openSpaces",
       "value":32,"effectiveCapacity":100,"interval":{"start":"2026-12-07T16:40:00-08:00","end":"2026-12-07T16:44:00-08:00"},
       "liveUntil":"2026-12-07T16:54:00-08:00"}]}"""

/** Usually, on Mondays: 5:25 PM is 95, so it is full from 5:20, and it empties after 7. */
private const val USUAL =
    """"usual":{"synthetic":true,"profiles":[{"lot":"demo-lot","days":[1],"from":"2026-10-05","to":"2026-11-23","daysCounted":8,
       "notOn":[],"start":"06:00","stepMinutes":60,"levels":[5,8,10,12,15,15,18,20,25,30,50,90,100,100,70,30]}]}"""

private fun usually() = body().replace(""""live":""", "$USUAL,\"live\":")

private fun saved(json: String) = SavedParking(assertNotNull(parkingDocument(json)), "\"p\"", Demo.now.toEpochMilli())

/** The demo's lot, as the app keeps it. */
internal val savedLot = saved(body())

/** When `/parking` is asked for (docs/flows/parking.md, "Ask for the whole region"). */
@OptIn(ExperimentalCoroutinesApi::class)
class ParkingStoreTest {
    @get:Rule val tmp = TemporaryFolder()

    private val requests = mutableListOf<Pair<String, String?>>()
    private var answer: Fetch = Fetch.Ok(body(), "\"p\"")
    private var gate: CompletableDeferred<Unit>? = null
    private val link = MutableStateFlow<String?>(LINK)

    private val api =
        object : WhenBoatApi {
            override suspend fun get(
                path: String,
                etag: String?,
            ): Fetch {
                requests += path to etag
                gate?.await()
                return answer
            }

            override suspend fun postTelemetry(batch: TelemetryBatch) = false
        }

    /** The wall clock and the forward-only one both follow the test's time. */
    private fun TestScope.parking(): ParkingStore {
        val time = this
        val clock =
            object : Clock() {
                override fun instant(): Instant = Demo.now.plusMillis(time.currentTime)

                override fun getZone(): ZoneId = ZoneOffset.UTC

                override fun withZone(zone: ZoneId?) = this
            }
        val scope = TestScope(UnconfinedTestDispatcher(testScheduler) + backgroundScope.coroutineContext[kotlinx.coroutines.Job]!!)
        val store = ParkingStore(ParkingStore.store(tmp.root.resolve("parking.json"), scope), api, clock, { time.currentTime })
        backgroundScope.launch { store.askWhile(link) }
        runCurrent()
        return store
    }

    @Test
    fun rulesAreAskedForEverySixHours() =
        runTest {
            val store = parking()
            assertEquals(listOf<Pair<String, String?>>(LINK to null), requests)
            answer = Fetch.NotModified
            advanceTimeBy(ParkingStore.RULES_MS - 1)
            assertEquals(1, requests.size)
            advanceTimeBy(2)
            assertEquals(LINK to "\"p\"", requests.last())
            // The 304 confirms the copy.
            assertEquals(Demo.now.toEpochMilli() + ParkingStore.RULES_MS, store.saved.first().fetchedAt)
            advanceTimeBy(ParkingStore.RULES_MS - 2)
            assertEquals(2, requests.size)
        }

    @Test
    fun aSourceOfCountsIsAskedEveryTwoMinutes() =
        runTest {
            answer = Fetch.Ok(body(LIVE), null)
            parking()
            advanceTimeBy(ParkingStore.LIVE_MS + 1)
            assertEquals(2, requests.size)
        }

    @Test
    fun nothingIsAskedOffScreenOrWhereTheManifestDoesNotListIt() =
        runTest {
            link.value = null
            parking()
            advanceTimeBy(ParkingStore.RULES_MS * 2)
            assertTrue(requests.isEmpty())
            link.value = LINK
            runCurrent()
            assertEquals(1, requests.size)
            // Away and back with a fresh copy asks nothing more.
            link.value = null
            runCurrent()
            link.value = LINK
            runCurrent()
            assertEquals(1, requests.size)
        }

    @Test
    fun aFailureOrAnUnreadableAnswerKeepsTheCopyAndIsRetriedAfterFiveMinutes() =
        runTest {
            val store = parking()
            for (bad in listOf(Fetch.Failed("offline"), Fetch.Ok(body().replace("2026-12-01\"}", "soon\"}"), null))) {
                answer = bad
                advanceTimeBy(ParkingStore.RULES_MS)
                val before = requests.size
                assertNotNull(store.saved.first().doc)
                advanceTimeBy(ParkingStore.RETRY_MS)
                assertEquals(before + 1, requests.size)
            }
        }

    @Test
    fun aServiceWithoutParkingDropsTheCopy() =
        runTest {
            val store = parking()
            answer = Fetch.NotFound("")
            advanceTimeBy(ParkingStore.RULES_MS + 1)
            assertNull(store.saved.first().doc)
        }

    @Test
    fun aRequestCutShortIsAskedAgainOnTheWayBack() =
        runTest {
            gate = CompletableDeferred()
            parking()
            link.value = null
            runCurrent()
            link.value = LINK
            runCurrent()
            assertEquals(2, requests.size)
        }

    @Test
    fun aDocumentTheEngineCannotReadIsRefused() {
        assertNotNull(parkingDocument(body(LIVE)))
        assertNotNull(parkingDocument(usually()))
        val good = body(LIVE)
        listOf(
            "<html>",
            good.replace("America/Los_Angeles", "Bay"),
            good.replace("https://example.com", "javascript:"),
            good.replace("\"06:00\"", "\"6\""),
            good.replace("[2,3,4]", "[]"),
            good.replace("[2,3,4]", "[8]"),
            good.replace("2026-12-07T16:54:00-08:00", "later"),
            usually().replace("\"stepMinutes\":60", "\"stepMinutes\":0"),
            usually().replace("\"stepMinutes\":60", "\"stepMinutes\":4"),
            usually().replace("\"stepMinutes\":60", "\"stepMinutes\":61"),
            usually().replace("\"levels\":[", "\"levels\":[101,"),
            usually().replace("\"levels\":[", "\"levels\":[-1,"),
            usually().replace("\"levels\":[", "\"levels\":[1.5,"),
            usually().replace("\"start\":\"06:00\",\"step", "\"start\":\"23:00\",\"step"),
        ).forEach { assertNull(parkingDocument(it), it) }
    }
}

/** Who counts as driving to the terminal, against parking/cases.json `drives`. */
class ParkingDrivesFixtureTest {
    private fun JsonObject.text(key: String) = this[key]?.jsonPrimitive?.contentOrNull

    private fun JsonObject.flag(key: String) = this[key]!!.jsonPrimitive.boolean

    @Test
    fun onlyARiderWhoDrivesHasParking() {
        val drives = WireJson.parseToJsonElement(TestFixtures.text("parking/cases.json")).jsonObject["drives"]!!.jsonObject
        for (c in drives["cases"]!!.jsonArray.map { it.jsonObject }) {
            val own =
                (c["terminal"] as? JsonObject)?.let {
                    TerminalTime(
                        typedMinutes = 20.takeIf { _ -> it.flag("ownTime") || it.flag("drove") },
                        ownTime = it.flag("ownTime"),
                        drove = it.flag("drove"),
                        gettingThere = it.text("gettingThere"),
                    )
                }
            val settings = AppSettings(gettingThere = c.text("gettingThere")!!, terminals = listOfNotNull(own).associateBy { TripDemo.SF })
            val leaving = c.text("place")?.let { settings.leavingFrom(GettingThere.of(it), TripDemo.SF) } ?: settings
            assertEquals(c.flag("expect"), leaving.drivesTo(TripDemo.SF), c.text("id"))
        }
    }
}

/** The line under the answer (docs/flows/parking.md, "Show it only to a rider who drives"). Goldens: parking_*.png. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h1100dp-xxhdpi")
class ParkingLineTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val drives = TripDemo.located.copy(gettingThere = "drive")

    private val listed =
        Demo.snapshot().let { s ->
            val manifest = assertNotNull(s.manifest)
            s.copy(manifest = manifest.copy(links = manifest.links.copy(parking = LINK)))
        }

    private fun inputs(
        settings: AppSettings = drives,
        json: String? = body(),
        now: Instant = Demo.now,
        spot: DemoLocation = TripDemo.atSf,
    ): UiInputs = TripDemo.inputs(now, settings = settings, spot = spot, snapshot = listed).copy(parking = json?.let(::saved))

    private fun title(inputs: UiInputs) = mainUiState(inputs, null).parking?.title

    @Test
    fun onlyARiderWhoDrivesSeesIt() {
        assertEquals("Parking: free today", title(inputs()))
        assertNull(title(inputs(TripDemo.located)))
        // The terminal's own way wins over the default, both ways round.
        val walks = mapOf(TripDemo.SF to TerminalTime(gettingThere = "walk"))
        val droveOnce = mapOf(TripDemo.SF to TerminalTime(typedMinutes = 20, ownTime = true, drove = true))
        assertNull(title(inputs(drives.copy(terminals = walks))))
        assertNull(title(inputs(drives.copy(terminals = mapOf(TripDemo.SF to TerminalTime(typedMinutes = 20, ownTime = true))))))
        assertEquals("Parking: free today", title(inputs(TripDemo.located.copy(terminals = droveOnce))))
    }

    @Test
    fun aManifestThatDoesNotListParkingHidesTheSavedCopy() {
        assertNull(title(inputs().copy(snapshot = Demo.snapshot())))
        assertNull(title(inputs(json = null)))
        assertNull(title(inputs(json = body().replace("sf-ferry-building", "alameda-seaplane"))))
    }

    @Test
    fun itChangesNoAnswerRowOrReminder() {
        val with = mainUiState(inputs(json = body(LIVE)), null)
        val without = mainUiState(inputs(json = null), null)
        assertNotNull(with.parking)
        assertEquals(without, with.copy(parking = null, nextChange = without.nextChange))
    }

    @Test
    fun aLiveCountGivesWayToThePriceAtItsLimit() {
        val live = assertNotNull(mainUiState(inputs(json = body(LIVE)), null).parking)
        assertEquals("Parking: 32 spaces open", live.title)
        assertTrue(live.demo)
        val after = parseInstant("2026-12-07T16:54:00-08:00")
        assertEquals("Parking: free today", title(inputs(json = body(LIVE), now = after)))
        val soon = mainUiState(inputs(json = body(LIVE)), null)
        assertTrue(assertNotNull(soon.nextChange) <= assertNotNull(live.nextChange))
    }

    /** Woodstock never asks for it. */
    @Test
    fun onlyWhenBoatHasIt() {
        assertEquals(listOf(Variant.WhenBoat), Variant.entries.filter { it.parking })
    }

    private fun show(
        json: String,
        dark: Boolean = false,
    ) {
        val state = mainUiState(inputs(json = json), null)
        compose.setContent {
            WhenBoatTheme(dark = dark, highContrast = false) {
                MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions())
            }
        }
    }

    @Test
    fun aTapOpensTheDetailsUnderTheAnswer() {
        show(body())
        val line = compose.onNode(hasContentDescription("Parking: free today", substring = true))
        line.assertHeightIsAtLeast(48.dp)
        assertTrue(line.getUnclippedBoundsInRoot().bottom <= compose.onNodeWithText("Full timetable").getUnclippedBoundsInRoot().top)
        compose.onNodeWithText("Price").assertDoesNotExist()
        compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Expand)).performClick()
        listOf("Price", "How to pay", "Text PARK to 00000, zone ID DEMO", "Spaces", "How full", "Source").forEach {
            compose.onNodeWithText(it, substring = true).assertIsDisplayed()
        }
        compose.onNodeWithText("No current parking data", substring = true).assertIsDisplayed()
        compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Collapse)).performClick()
        compose.onNodeWithText("Price").assertDoesNotExist()
    }

    @Test
    fun anInventedCountIsMarkedDemo() {
        show(body(LIVE))
        val heard = "Parking: 32 spaces open"
        val line = hasContentDescription(heard, substring = true) and hasContentDescription(", Demo", substring = true)
        compose.onNode(line).assertIsDisplayed()
    }

    private fun timetable(json: String) = timetable(inputs(json = json))

    private fun timetable(
        inputs: UiInputs,
        from: String = TripDemo.SF,
        to: String = TripDemo.SEAPLANE,
    ) = timetableUiState(inputs, from, to, null, mainUiState(inputs, null))

    /** The rider leaves from Home by [place], where the terminal's own way is [terminal]. */
    private fun fromHome(
        place: GettingThere,
        terminal: GettingThere,
    ): UiInputs = fromHome(PlaceChoice(EndsDemo.home.id, place), TerminalTime(gettingThere = terminal.wire))

    private fun fromHome(
        place: PlaceChoice,
        terminal: TerminalTime,
    ): UiInputs {
        val ends = EndsDemo.places.leaving(TripDemo.SF, FromChoice.Place(place))
        val settings = TripDemo.located.copy(terminals = mapOf(TripDemo.SF to terminal))
        return inputs(settings, usually()).copy(ends = EndsInputs(ends, DemoTravel.table))
    }

    /** From a saved place its way counts, for the line and for the timetable of the same trip. */
    @Test
    fun aSavedPlacesWayCountsInTheTerminalsStead() {
        val drives = fromHome(place = GettingThere.Drive, terminal = GettingThere.Walk)
        assertNotNull(title(drives))
        assertTrue(timetable(drives).sections.any { it.lot.isNotEmpty() })
        val walks = fromHome(place = GettingThere.Walk, terminal = GettingThere.Drive)
        assertNull(title(walks))
        assertTrue(timetable(walks).sections.all { it.lot.isEmpty() })
    }

    /** Minutes carried over from a drive to the terminal say nothing about a walk, or the rider's own minutes, from Home. */
    @Test
    fun anOldDriveToTheTerminalDoesNotCountFromASavedPlace() {
        val drove = TerminalTime(typedMinutes = 20, ownTime = true, drove = true)
        val own = PlaceChoice(EndsDemo.home.id, GettingThere.Other, 12)
        for (place in listOf(PlaceChoice(EndsDemo.home.id, GettingThere.Walk), own)) {
            val inputs = fromHome(place, drove)
            assertNull(title(inputs), "$place")
            assertTrue(timetable(inputs).sections.all { it.lot.isEmpty() }, "$place")
        }
    }

    /** The timetable of a trip the main screen doesn't show goes by the terminal's own way. */
    @Test
    fun aSavedPlaceSaysNothingAboutAnotherTrip() {
        val walks = fromHome(place = GettingThere.Walk, terminal = GettingThere.Drive)
        assertTrue(timetable(walks, to = "main-street-alameda").sections.any { it.lot.isNotEmpty() })
        val drives = fromHome(place = GettingThere.Drive, terminal = GettingThere.Walk)
        assertTrue(timetable(drives, to = "main-street-alameda").sections.all { it.lot.isEmpty() })
    }

    private val TimetableSection.lot get() = rows.mapNotNull { it.parking }

    /** The likely boat, the lot, how full the boat is, then the reminder. */
    @Test
    fun aRowIsHeardInOneOrder() {
        val both =
            inputs(json = usually()).let { i ->
                val manifest = assertNotNull(i.snapshot.manifest)
                i.copy(
                    snapshot = i.snapshot.copy(manifest = manifest.copy(links = manifest.links.copy(busy = "/v1/regions/sfbay/busy"))),
                    busy = demoBusy(Demo.snapshot(), Demo.now),
                    boats = mapOf(likelyBoatKey("2026-12-07", "T1720") to LikelyBoat("2026-12-07", "T1720", "Argo")),
                    reminders = listOf(Demo.reminder),
                )
            }
        val row = timetable(both).sections.flatMap { it.rows }.single { it.sailingId == Demo.reminder.sailingId }
        val order = listOf("likely the Argo", "Parking: usually", assertNotNull(row.busy).spoken, "Reminder set for 4:55 PM")
        assertEquals(order.map { row.spoken.indexOf(it) }.sorted(), order.map { row.spoken.indexOf(it) }, row.spoken)
        assertTrue(order.all { it in row.spoken }, row.spoken)
    }

    @Test
    fun theTimetableSaysHowFullTheLotUsuallyIsOnTheDaysCounted() {
        val sections = timetable(usually()).sections
        val monday = sections.first { it.date == "2026-12-07" }
        assertTrue(monday.demoParking)
        val full = monday.rows.indexOfFirst { it.lotFull != null }
        assertEquals("Lot usually full from 5:20 PM", monday.rows[full].lotFull)
        assertEquals("Parking: usually full", monday.rows[full].parking?.label)
        assertTrue(monday.rows.take(full).any { it.parking != null })
        assertTrue("Parking: usually full" in monday.rows[full].spoken)
        assertTrue(sections.filter { isoWeekday(it.date) != 1 }.all { s -> !s.demoParking && s.rows.all { it.parking == null } })
        assertTrue(timetable(body()).sections.all { s -> s.rows.all { it.parking == null } })
    }

    /** The boats a tap shows, one the rider still might make among them, and no other. */
    @Test
    fun aBoatThatStillMightBeCaughtHasItsLevel() {
        val late = inputs(json = usually(), now = parseInstant("2026-12-07T17:16:00-08:00"), spot = TripDemo.downtown)
        val table = timetableUiState(late, TripDemo.SF, "alameda-seaplane", null, mainUiState(late, null))
        val monday = table.sections.first { it.date == "2026-12-07" }
        val past = monday.rows.first { it.state == RowState.PastLeaveTime }
        assertNotNull(past.parking)
        assertTrue(monday.rows.all { it.shows || it.parking == null })
    }

    @Test
    fun usualLevelsInTheTimetable() {
        val state = timetable(usually())
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) { TimetableScreen(state, onBack = {}, onRow = {}) }
        }
        capture("parking_usual_timetable")
    }

    @Test
    fun usualLevelsOpen() {
        show(usually())
        compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Expand)).performClick()
        compose.onNode(hasContentDescription("6:00 AM, has room", substring = true)).assertExists()
        capture("parking_usual_open")
    }

    @Test
    fun usualLevelsInDark() {
        show(usually(), dark = true)
        capture("parking_usual_dark")
    }

    @Test
    @Config(fontScale = 2f, qualifiers = "w360dp-h2800dp-xxhdpi")
    fun usualLevelsAtLargeText() {
        show(usually())
        compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Expand)).performClick()
        capture("parking_usual_font_200")
    }

    private fun capture(name: String) = compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)

    @Test
    fun closed() {
        show(body())
        capture("parking_closed")
    }

    @Test
    fun openAndLiveInDark() {
        show(body(LIVE), dark = true)
        compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Expand)).performClick()
        capture("parking_live_open_dark")
    }

    @Test
    @Config(fontScale = 2f, qualifiers = "w360dp-h2400dp-xxhdpi")
    fun openAtLargeText() {
        show(body())
        compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Expand)).performClick()
        capture("parking_open_font_200")
    }
}
