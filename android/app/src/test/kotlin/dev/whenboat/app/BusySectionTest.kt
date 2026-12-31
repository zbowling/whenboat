package dev.whenboat.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.data.BusyStore
import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.SavedBusy
import dev.whenboat.app.data.StoreJson
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.busyDocument
import dev.whenboat.app.data.demoBoats
import dev.whenboat.app.data.demoBusy
import dev.whenboat.app.data.likelyBoatKey
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.model.BusyDoc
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

private const val LINK = "/v1/regions/sfbay/busy"
private val counts = demoBusy(Demo.snapshot(), Demo.now)

private fun body() = StoreJson.encodeToString(BusyDoc.serializer(), counts)

/** When `/busy` is asked for (docs/flows/how-full.md, "Ask for the whole region"). */
@OptIn(ExperimentalCoroutinesApi::class)
class BusyStoreTest {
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
    private fun TestScope.busy(): BusyStore {
        val time = this
        val clock =
            object : Clock() {
                override fun instant(): Instant = Demo.now.plusMillis(time.currentTime)

                override fun getZone(): ZoneId = ZoneOffset.UTC

                override fun withZone(zone: ZoneId?) = this
            }
        val scope = TestScope(UnconfinedTestDispatcher(testScheduler) + backgroundScope.coroutineContext[kotlinx.coroutines.Job]!!)
        val store = BusyStore(BusyStore.store(tmp.root.resolve("busy.json"), scope), api, clock, { time.currentTime })
        backgroundScope.launch { store.askWhile(link) }
        runCurrent()
        return store
    }

    @Test
    fun theCountsAreAskedForEverySixHours() =
        runTest {
            val store = busy()
            assertEquals(listOf<Pair<String, String?>>(LINK to null), requests)
            answer = Fetch.NotModified
            advanceTimeBy(BusyStore.EVERY_MS - 1)
            assertEquals(1, requests.size)
            advanceTimeBy(2)
            assertEquals(LINK to "\"p\"", requests.last())
            // The 304 confirms the copy.
            assertEquals(Demo.now.toEpochMilli() + BusyStore.EVERY_MS, store.saved.first().fetchedAt)
            advanceTimeBy(BusyStore.EVERY_MS - 2)
            assertEquals(2, requests.size)
        }

    @Test
    fun nothingIsAskedOffScreenOrWhereTheManifestDoesNotListIt() =
        runTest {
            link.value = null
            busy()
            advanceTimeBy(BusyStore.EVERY_MS * 2)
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
            val store = busy()
            for (bad in listOf(Fetch.Failed("offline"), Fetch.Ok(body().replace("2026-12-04", "soon"), null))) {
                answer = bad
                advanceTimeBy(BusyStore.EVERY_MS)
                val before = requests.size
                assertNotNull(store.saved.first().doc)
                advanceTimeBy(BusyStore.RETRY_MS)
                assertEquals(before + 1, requests.size)
            }
        }

    @Test
    fun aServiceWithoutCountsDropsTheCopy() =
        runTest {
            val store = busy()
            answer = Fetch.NotFound("")
            advanceTimeBy(BusyStore.EVERY_MS + 1)
            assertNull(store.saved.first().doc)
            // Asked again like any copy, not like a failure.
            val before = requests.size
            advanceTimeBy(BusyStore.EVERY_MS - 2)
            assertEquals(before, requests.size)
            advanceTimeBy(3)
            assertEquals(before + 1, requests.size)
        }

    @Test
    fun aSavedCopyInAnUnknownTimeZoneIsDroppedWithItsETag() =
        runTest {
            val old = SavedBusy(counts.copy(timeZone = "Bay/Area"), "\"p\"", Demo.now.toEpochMilli())
            tmp.root.resolve("busy.json").writeText(StoreJson.encodeToString(SavedBusy.serializer(), old))
            answer = Fetch.Failed("offline")
            val store = busy()
            assertNull(store.saved.first().doc)
            assertEquals(listOf<Pair<String, String?>>(LINK to null), requests)
        }

    @Test
    fun aRequestCutShortIsAskedAgainOnTheWayBack() =
        runTest {
            gate = CompletableDeferred()
            busy()
            link.value = null
            runCurrent()
            link.value = LINK
            runCurrent()
            assertEquals(2, requests.size)
        }

    @Test
    fun aDocumentTheEngineCannotReadIsRefused() {
        assertNotNull(busyDocument(body()))
        val first = counts.trips.first()
        val bad =
            listOf(
                counts.copy(timeZone = "Bay"),
                counts.copy(to = "soon"),
                counts.copy(notOn = listOf("never")),
            ) +
                listOf(
                    first.copy(departs = "7"),
                    first.copy(day = 8),
                    first.copy(people = first.people.drop(1)),
                    first.copy(bikes = first.bikes.map { -1 }),
                    first.copy(people = first.people.map { Int.MAX_VALUE }),
                    first.copy(usualBoat = first.usualBoat.copy(people = 0)),
                ).map { counts.copy(trips = listOf(it)) }
        bad.forEach { assertNull(busyDocument(StoreJson.encodeToString(BusyDoc.serializer(), it)), "$it") }
        assertNull(busyDocument("<html>"))
    }
}

/** Under the answer and on every row (docs/flows/how-full.md). Goldens: busy_*.png. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h1100dp-xxhdpi")
class BusySectionTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val fleet = demoBoats(Demo.snapshot(), Demo.now).associateBy { likelyBoatKey(it.serviceDate, it.tripId) }

    private fun inputs(
        doc: BusyDoc? = counts,
        boats: Boolean = true,
    ): UiInputs = TripDemo.inputs(Demo.now, snapshot = Demo.snapshot()).copy(busy = doc, boats = if (boats) fleet else emptyMap())

    private fun timetable(inputs: UiInputs) = timetableUiState(inputs, TripDemo.SF, "alameda-seaplane", null, mainUiState(inputs, null))

    @Test
    fun thePanelsBoatHasItsLevelAndTheRowsTheirs() {
        val state = mainUiState(inputs(), null)
        val busy = assertNotNull(state.busy)
        assertTrue(busy.demo)
        assertEquals("On past Mondays", busy.eyebrow)
        assertTrue(state.rows.any { it.busy != null })
        val monday = timetable(inputs()).sections.first { it.date == "2026-12-07" }
        assertEquals("How full: from past Mondays, not live", monday.howFull)
        assertTrue(monday.demoBusy)
        monday.rows.forEach { row -> row.busy?.let { assertTrue("${it.spoken}." in row.spoken, row.spoken) } }
        // Words only where the boat is busier; never `usually`.
        val words = monday.rows.mapNotNull { it.busy }.flatMap { listOfNotNull(it.label, it.bikes) }
        assertTrue(words.isNotEmpty() && words.none { "usually" in it.lowercase() })
        assertTrue(monday.rows.any { it.busy != null && it.busy.label == null })
    }

    @Test
    fun aManifestThatDoesNotListItHidesTheSavedCopy() {
        val snapshot = Demo.snapshot()
        val manifest = assertNotNull(snapshot.manifest)
        val unlisted = inputs().copy(snapshot = snapshot.copy(manifest = manifest.copy(links = manifest.links.copy(busy = null))))
        val state = mainUiState(unlisted, null)
        assertNull(state.busy)
        assertTrue(state.rows.all { it.busy == null })
        assertTrue(timetable(unlisted).sections.all { s -> s.howFull == null && s.rows.all { it.busy == null } })
    }

    @Test
    fun itChangesNoAnswerRowWordsOrReminder() {
        val with = mainUiState(inputs(), null)
        val without = mainUiState(inputs(doc = null), null)
        assertNotNull(with.busy)
        assertEquals(without, with.copy(busy = null, rows = with.rows.map { it.copy(busy = null) }))
    }

    /** Woodstock never asks for it. */
    @Test
    fun onlyWhenBoatHasIt() {
        assertEquals(listOf(Variant.WhenBoat), Variant.entries.filter { it.howFull })
    }

    private fun show(
        dark: Boolean = false,
        inputs: UiInputs = inputs(),
    ) {
        val state = mainUiState(inputs, null)
        compose.setContent {
            WhenBoatTheme(dark = dark, highContrast = false) {
                MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions())
            }
        }
    }

    private fun open() = compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Expand)).performClick()

    @Test
    fun aTapOpensThePastTripsUnderTheAnswer() {
        show()
        val section = compose.onNode(hasContentDescription("On past Mondays, Demo", substring = true))
        section.assertHeightIsAtLeast(48.dp)
        assertTrue(section.getUnclippedBoundsInRoot().bottom <= compose.onNodeWithText("Full timetable").getUnclippedBoundsInRoot().top)
        val source = compose.onNodeWithText("Demo operator", substring = true)
        source.assertDoesNotExist()
        compose.onNode(hasContentDescription("People on board", substring = true)).assertDoesNotExist()
        open()
        source.performScrollTo().assertIsDisplayed()
        compose.onNode(hasContentDescription("People on board", substring = true)).performScrollTo().assertIsDisplayed()
        compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Collapse)).performScrollTo().performClick()
        source.assertDoesNotExist()
    }

    /** Another ferry on the panel, the way back to the first and a new launch each find the past trips closed. */
    @Test
    fun thePastTripsCloseAgain() {
        val first = mainUiState(inputs(), null)
        val other = first.copy(ferry = "another")
        val restoration = StateRestorationTester(compose)
        var state by mutableStateOf(first)
        restoration.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                MainScreen(state, syncing = false, reduceMotion = true, actions = MainActions())
            }
        }
        val chart = compose.onNode(hasContentDescription("People on board", substring = true))
        open()
        chart.assertExists()
        for (next in listOf(other, first)) {
            state = next
            compose.waitForIdle()
            chart.assertDoesNotExist()
        }
        open()
        chart.assertExists()
        restoration.emulateSavedInstanceStateRestore()
        chart.assertDoesNotExist()
    }

    /** The key that closes them follows the panel's boat. */
    @Test
    fun anotherBoatIsAnotherFerry() {
        val now = mainUiState(inputs(), null)
        val later = mainUiState(inputs().copy(now = Demo.now.plusSeconds(3600)), null)
        assertTrue(now.ferry != later.ferry)
        assertEquals(now.ferry, mainUiState(inputs().copy(now = Demo.now.plusSeconds(60)), null).ferry)
    }

    @Test
    fun theColumnIsNamedForThePeopleWhereNoBoatIsKnown() {
        val state = timetable(inputs(boats = false))
        compose.setContent { WhenBoatTheme(dark = false, highContrast = false) { TimetableScreen(state, onBack = {}, onRow = {}) } }
        assertTrue(compose.onAllNodesWithText("How full", useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty())
        capture("busy_timetable_no_boats")
    }

    private fun showTimetable(dark: Boolean = false) {
        val state = timetable(inputs())
        compose.setContent { WhenBoatTheme(dark = dark, highContrast = false) { TimetableScreen(state, onBack = {}, onRow = {}) } }
    }

    @Test
    fun timetable() {
        showTimetable()
        capture("busy_timetable")
    }

    @Test
    @Config(qualifiers = "w320dp-h1100dp-xxhdpi")
    fun timetableOnANarrowPhone() {
        showTimetable(dark = true)
        capture("busy_timetable_narrow_dark")
    }

    @Test
    @Config(fontScale = 2f, qualifiers = "w360dp-h1600dp-xxhdpi")
    fun timetableAtLargeText() {
        showTimetable()
        capture("busy_timetable_font_200")
    }

    @Test
    fun opened() {
        show()
        open()
        capture("busy_open")
    }

    @Test
    fun openedInDark() {
        show(dark = true)
        open()
        capture("busy_open_dark")
    }

    @Test
    @Config(fontScale = 2f, qualifiers = "w360dp-h2800dp-xxhdpi")
    fun openedAtLargeText() {
        show()
        open()
        capture("busy_open_font_200")
    }

    private fun capture(name: String) = compose.onRoot().captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)
}
