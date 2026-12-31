package dev.whenboat.app

import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.StoredHint
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.trips.TripStore
import dev.whenboat.core.engine.Decision
import dev.whenboat.core.engine.DecisionLeg
import dev.whenboat.core.engine.Pick
import dev.whenboat.core.engine.TooFarFlag
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.test.runTest
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The device file (docs/domain/commute-model.md "Stored shape", "Trip
 * memory"): a round trip of everything it holds, tolerance of a broken file,
 * `Forget my trips`, and that it holds terminal ids, minutes and clock
 * minutes only, outside what Android backs up.
 */
class TripStoreTest {
    @get:Rule val tmp = TemporaryFolder()

    private val now = parseInstant("2026-12-07T16:48:00-08:00")
    private val entry =
        TripEntry(
            "2026-12-07",
            "sf-ferry-building",
            "sf-ferry-building",
            "alameda-seaplane",
            1005,
            1008,
            1040,
            true,
            false,
            TripEstimate(TravelMode.Walk, 21, 12),
            false,
        )
    private val pick = Pick("sf-ferry-building", "alameda-seaplane", now, now.plusSeconds(30), listOf("sf-ferry-building"))
    private val decision = Decision(now, listOf(DecisionLeg(now, "sf-ferry-building", "alameda-seaplane", 15, TravelMode.Walk)))

    private val home = SavedPlace("home", "Home", 37790500, -122399500)

    private fun store(dir: File = tmp.root) = TripStore(File(dir, "trips.json"), File(dir, "trip-decision.json"))

    @Test
    fun everythingRoundTrips() =
        runTest {
            val first = store()
            first.update { it.copy(askedAt = now, memory = listOf(entry), pick = pick, hint = StoredHint(2, done = true)) }
            first.setDecision(decision)
            val again = store()
            val d = again.load()
            assertEquals(now, d.askedAt)
            assertEquals(listOf(entry), d.memory)
            assertEquals(pick, d.pick)
            assertEquals(StoredHint(2, true), d.hint)
            assertEquals(decision, again.decision.value)
        }

    @Test
    fun theFileHoldsTerminalsAndMinutesOnly() =
        runTest {
            val s = store()
            s.update { it.copy(askedAt = now, memory = listOf(entry), pick = pick) }
            s.setDecision(decision)
            val text = File(tmp.root, "trips.json").readText() + File(tmp.root, "trip-decision.json").readText()
            listOf("lat", "lon", "accuracy", "meters", "speed", "observedAt", "fix").forEach { word ->
                assertFalse(word in text, "the device file never holds `$word`")
            }
        }

    @Test
    fun theTooFarFlagIsATerminalAWayAndATimeAndGoesWithForget() =
        runTest {
            val s = store()
            val flag = TooFarFlag("sf-ferry-building", TravelMode.Walk, java.time.Instant.ofEpochSecond(1_800_000_000))
            s.setTooFarFlag(flag)
            assertEquals(flag, store().also { it.load() }.tooFarFlag.value)
            assertEquals(
                """{"v":1,"terminal":"sf-ferry-building","way":"walk","takenAt":1800000000}""",
                File(tmp.root, "too-far-flag.json").readText(),
            )
            s.forget()
            assertNull(store().also { it.load() }.tooFarFlag.value)
            assertFalse(File(tmp.root, "too-far-flag.json").exists())
        }

    @Test
    fun aFlagWithAWayThisBuildDoesNotKnowIsNoFlag() =
        runTest {
            File(tmp.root, "too-far-flag.json").writeText("""{"v":1,"terminal":"x","way":"scooter","takenAt":1}""")
            assertNull(store().also { it.load() }.tooFarFlag.value)
        }

    @Test
    fun aMissingOrBrokenFileIsAnEmptyMemory() =
        runTest {
            assertTrue(store().load().memory.isEmpty())
            File(tmp.root, "trips.json").writeText("{not json")
            File(tmp.root, "trip-decision.json").writeText("garbage")
            val s = store()
            assertTrue(s.load().memory.isEmpty())
            assertNull(s.decision.value)
        }

    @Test
    fun forgetEmptiesTheMemoryThePickAndTheDecisionButNotThatSetupWasShown() =
        runTest {
            val s = store()
            s.update { it.copy(askedAt = now, memory = listOf(entry), pick = pick) }
            s.setDecision(decision)
            s.forget()
            val d = store().load()
            assertTrue(d.memory.isEmpty())
            assertNull(d.pick)
            assertEquals(now, d.askedAt)
            assertFalse(File(tmp.root, "trip-decision.json").exists())
        }

    /** A full disk: the temporary file can't be written. */
    private fun noRoomForTheTemporaryFile() = assertTrue(File(tmp.root, "trips.json.tmp/taken").mkdirs())

    @Test
    fun forgottenTripsNeverComeBackOnAFullDisk() =
        runTest {
            val s = store()
            s.update { it.copy(askedAt = now, memory = listOf(entry), pick = pick, ends = TripEnds(places = listOf(home))) }
            noRoomForTheTemporaryFile()
            s.forget()
            val d = store().load()
            assertEquals(emptyList(), d.memory)
            assertNull(d.pick)
            assertEquals(listOf(home), d.ends.places, "the saved places stay")
            assertEquals(now, d.askedAt)
        }

    @Test
    fun aRemovedPlaceNeverComesBackOnAFullDisk() =
        runTest {
            val s = store()
            s.update { it.copy(memory = listOf(entry), ends = TripEnds(places = listOf(home))) }
            noRoomForTheTemporaryFile()
            s.update { it.copy(ends = TripEnds()) }
            val d = store().load()
            assertEquals(emptyList(), d.ends.places)
            assertEquals(listOf(entry), d.memory, "the trips stay")
        }

    /** Nothing was deleted, so the file is left whole and the change is kept in memory only. */
    @Test
    fun anotherChangeOnAFullDiskLeavesTheFileAlone() =
        runTest {
            val s = store()
            s.update { it.copy(memory = listOf(entry), pick = pick) }
            noRoomForTheTemporaryFile()
            s.update { it.copy(pick = null) }
            assertNull(s.device.value.pick)
            assertEquals(pick, store().load().pick)
        }

    @Test
    fun clearIsANewPhone() =
        runTest {
            val s = store()
            s.update { it.copy(askedAt = now, memory = listOf(entry)) }
            s.clear()
            assertNull(store().load().askedAt)
        }

    /** Android backs up `datastore/settings.json` only: the device file isn't in either rules file. */
    @Test
    fun theBackupRulesNeverIncludeTheDeviceFile() {
        listOf("backup_rules.xml", "data_extraction_rules.xml").forEach { name ->
            val rules = File("src/main/res/xml/$name").readText()
            assertFalse("trips" in rules || "no_backup" in rules || "no-backup" in rules, name)
            assertTrue("datastore/settings.json" in rules, name)
        }
    }

    @Test
    fun aLogNeverCarriesATrip() =
        runTest {
            val s = store()
            val d = s.update { it.copy(memory = listOf(entry), pick = pick) }
            assertEquals("TripDevice(redacted)", d.toString())
        }
}
