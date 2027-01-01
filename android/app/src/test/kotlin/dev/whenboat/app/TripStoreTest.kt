package dev.whenboat.app

import dev.whenboat.app.data.StoreJson
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.StoredEntry
import dev.whenboat.app.trips.StoredHint
import dev.whenboat.app.trips.StoredSetup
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
import kotlinx.serialization.Serializable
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
            first.update {
                it.copy(askedAt = now, memory = listOf(entry), pick = pick, hint = StoredHint(2, done = true), seedsForgotten = true)
            }
            first.setDecision(decision)
            val again = store()
            val d = again.load()
            assertEquals(now, d.askedAt)
            assertEquals(listOf(entry), d.memory)
            assertEquals(pick, d.pick)
            assertEquals(StoredHint(2, true), d.hint)
            assertTrue(d.seedsForgotten)
            assertEquals(decision, again.decision.value)
        }

    /** A full disk: the store says so, and the next change saves everything, even one that changes nothing. */
    @Test
    fun aFailedSaveIsTriedAgain() =
        runTest {
            val s = store()
            val inTheWay = File(tmp.root, "trips.json.tmp/taken").apply { mkdirs() }
            s.update { it.copy(memory = listOf(entry)) }
            assertFalse(s.onDisk)
            assertEquals(listOf(entry), s.device.value.memory)
            s.update { it }
            assertFalse(s.onDisk)
            inTheWay.parentFile!!.deleteRecursively()
            s.update { it }
            assertTrue(s.onDisk)
            assertEquals(listOf(entry), store().load().memory)
            // With everything saved, a change that changes nothing writes nothing.
            val file = File(tmp.root, "trips.json").apply { setLastModified(1_000_000) }
            s.update { it }
            assertEquals(1_000_000, file.lastModified())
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

    /** The device file holds no trip yet, and the settings still owe it some: that they were forgotten is stored all the same. */
    @Test
    fun forgettingOwedTripsIsStoredOnAFullDisk() =
        runTest {
            val s = store()
            s.update { it.copy(askedAt = now, ends = TripEnds(places = listOf(home))) }
            noRoomForTheTemporaryFile()
            s.forget(owed = true)
            val d = store().load()
            assertTrue(d.seedsForgotten)
            assertEquals(now to listOf(home), d.askedAt to d.ends.places)
        }

    /** What a build from before the flag reads of the device file. */
    @Serializable
    private class OlderTripFile(
        val setup: StoredSetup = StoredSetup(),
        val trips: List<StoredEntry> = emptyList(),
    )

    @Test
    fun anOlderBuildIgnoresThatTripsWereForgotten() =
        runTest {
            val s = store()
            s.update { it.copy(askedAt = now) }
            s.forget(owed = true)
            s.update { it.copy(memory = listOf(entry)) }
            val text = File(tmp.root, "trips.json").readText()
            assertTrue("\"seedsForgotten\":true" in text)
            val older = StoreJson.decodeFromString(OlderTripFile.serializer(), text)
            assertEquals(now.toEpochMilli() to 1, older.setup.askedAt to older.trips.size)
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

    /** A file that can't be deleted isn't what the store holds: the next change writes over it. */
    @Test
    fun aFailedClearIsTriedAgain() =
        runTest {
            val s = store()
            val inTheWay = File(tmp.root, "trips.json/taken").apply { mkdirs() }
            s.clear()
            assertFalse(s.onDisk)
            inTheWay.parentFile!!.deleteRecursively()
            s.update { it }
            assertTrue(s.onDisk)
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
