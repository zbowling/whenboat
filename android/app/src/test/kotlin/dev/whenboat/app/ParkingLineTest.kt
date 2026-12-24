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
import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.ParkingStore
import dev.whenboat.app.data.SavedParking
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.parkingDocument
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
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

private fun saved(json: String) = SavedParking(assertNotNull(parkingDocument(json)), "\"p\"", Demo.now.toEpochMilli())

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
        val good = body(LIVE)
        listOf(
            "<html>",
            good.replace("America/Los_Angeles", "Bay"),
            good.replace("https://example.com", "javascript:"),
            good.replace("\"06:00\"", "\"6\""),
            good.replace("[2,3,4]", "[]"),
            good.replace("[2,3,4]", "[8]"),
            good.replace("2026-12-07T16:54:00-08:00", "later"),
        ).forEach { assertNull(parkingDocument(it), it) }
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
    ): UiInputs = TripDemo.inputs(now, settings = settings, spot = TripDemo.atSf, snapshot = listed).copy(parking = json?.let(::saved))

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
