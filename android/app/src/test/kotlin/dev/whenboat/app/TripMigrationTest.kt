package dev.whenboat.app

import dev.whenboat.app.data.StoreJson
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.SETTINGS_SCHEMA_VERSION
import dev.whenboat.app.settings.SettingsMigrations
import dev.whenboat.app.settings.SettingsSerializer
import dev.whenboat.app.settings.SettingsStore
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.settings.tripFromCommutes
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PaceTuning
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * From commutes to the commute model (docs/domain/commute-model.md section 8),
 * from every stored shape: each earlier schema version, a commute or none,
 * several commutes, location on or off, the heads-up, Woodstock's dock times.
 * Existing riders keep their answer: the same terminals, their own minutes as
 * the usual time, a buffer no smaller than their margin; nothing is removed
 * from the file, and migrating twice changes nothing.
 */
class TripMigrationTest {
    @get:Rule val tmp = TemporaryFolder()

    private suspend fun read(text: String) = SettingsSerializer.readFrom(ByteArrayInputStream(text.toByteArray()))

    private suspend fun write(s: AppSettings) = ByteArrayOutputStream().also { SettingsSerializer.writeTo(s, it) }.toString()

    private val commute =
        """{"id":"c1","name":"Alameda ⇄ SF","home":"alameda-seaplane","work":"sf-ferry-building","days":[1,2,3,4,5],
           "morning":{"start":"06:30","end":"10:00","mode":"bike","minutes":12,"marginMinutes":5},
           "evening":{"start":"16:00","end":"19:30","mode":"walk","minutes":18,"marginMinutes":7}}"""
    private val second =
        """{"id":"c2","name":"Oakland run","home":"oakland","work":"sf-ferry-building","days":[6],
           "morning":{"start":"08:00","end":"11:00","mode":"drive","minutes":9,"marginMinutes":3,"includesParkingAndWalk":false,"parkingAndWalkMinutes":11},
           "evening":{"start":"15:00","end":"18:00","mode":"walk","minutes":25,"marginMinutes":3}}"""

    private fun v6(body: String) = """{"schemaVersion":6,$body}"""

    private val settingsV7 = """{"schemaVersion":7,"tripModel":true,"bufferMinutes":0,"pace":"usual"}"""

    @Test
    fun aNewInstallIsTheCommuteModelWithNothingCarried() =
        runTest {
            val s = read("")
            assertTrue(s.tripModel)
            assertNull(s.carryOver)
            assertNull(s.seed)
            assertFalse(s.useLocation)
            assertEquals("usual", s.pace)
            // `Arrive early`: WhenBoat 5, Woodstock its own 2 (this test runs under both flavors).
            assertEquals(Variant.current.bufferDefaultMinutes, s.bufferMinutes)
            assertEquals("walk", s.gettingThere)
        }

    @Test
    fun aV7ZeroBecomesTheDefaultOnceAndOtherStoredValuesAreKept() =
        runTest {
            assertEquals(5, PaceTuning.BUFFER_DEFAULT_MINUTES)
            assertEquals(2, PaceTuning.WOODSTOCK_BUFFER_DEFAULT_MINUTES)
            assertEquals(5, AppSettings.fresh(Variant.WhenBoat).bufferMinutes)
            assertEquals(2, AppSettings.fresh(Variant.Woodstock).bufferMinutes)
            // v7 started `Arrive early` at 0, so its stored 0 becomes the variant's default (decision 2026-12-08).
            assertEquals(Variant.current.bufferDefaultMinutes, read(settingsV7).bufferMinutes)
            val v7 = StoreJson.parseToJsonElement(settingsV7).jsonObject
            assertEquals(5, SettingsMigrations.v7ToV8(v7, Variant.WhenBoat)["bufferMinutes"].toString().toInt())
            assertEquals(2, SettingsMigrations.v7ToV8(v7, Variant.Woodstock)["bufferMinutes"].toString().toInt())
            assertEquals("8", SettingsMigrations.v7ToV8(v7, Variant.WhenBoat)["schemaVersion"].toString())
            // Any other stored value is the rider's.
            for (stored in listOf(1, 3, 45)) {
                val s = read(settingsV7.replace("\"bufferMinutes\":0", "\"bufferMinutes\":$stored"))
                assertEquals(stored, s.bufferMinutes, "stored $stored")
            }
            // A v7 file without the key never stored one: the variant's new-install default.
            val without = StoreJson.parseToJsonElement(settingsV7.replace("\"bufferMinutes\":0,", "")).jsonObject
            assertEquals(5, SettingsSerializer.withBufferDefault(without, Variant.WhenBoat)["bufferMinutes"].toString().toInt())
            assertEquals(2, SettingsSerializer.withBufferDefault(without, Variant.Woodstock)["bufferMinutes"].toString().toInt())
            assertEquals(Variant.current.bufferDefaultMinutes, read(settingsV7.replace("\"bufferMinutes\":0,", "")).bufferMinutes)
        }

    /**
     * v9 (owner decision 2026-12-08, 1.1): `Walk or drive` is gone. A stored
     * `auto` (v7 or v8) becomes the walk once, the rider stays `asked`, and
     * every other choice is kept; an `auto` in a newer file (a downgrade) is
     * read as the walk by the engine, never a crash.
     */
    @Test
    fun aStoredWalkOrDriveBecomesWalkOnce() =
        runTest {
            assertEquals(9, SETTINGS_SCHEMA_VERSION)
            for (version in listOf(7, 8)) {
                val s =
                    read(
                        """{"schemaVersion":$version,"tripModel":true,"gettingThere":"auto","gettingThereAsked":true,""" +
                            """"pace":"quick"}""",
                    )
                assertEquals("walk", s.gettingThere, "v$version")
                assertTrue(s.gettingThereAsked)
                assertEquals("quick", s.pace)
                assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion)
            }
            for (way in listOf("walk", "bike", "drive", "other")) {
                assertEquals(way, read("""{"schemaVersion":8,"tripModel":true,"gettingThere":"$way"}""").gettingThere)
            }
            val v8 = StoreJson.parseToJsonElement("""{"schemaVersion":8,"gettingThere":"auto"}""").jsonObject
            assertEquals("\"walk\"", SettingsMigrations.v8ToV9(v8)["gettingThere"].toString())
            assertEquals("9", SettingsMigrations.v8ToV9(v8)["schemaVersion"].toString())
            assertEquals(listOf("walk", "bike", "drive", "other"), GettingThere.entries.map { it.wire })
            assertEquals(GettingThere.Walk, GettingThere.of("auto"))
            // Written once with v9, the walk stays.
            val file = tmp.newFile("auto.json").apply { writeText("""{"schemaVersion":8,"tripModel":true,"gettingThere":"auto"}""") }
            val store = SettingsStore.create(file, backgroundScope)
            store.update { it.copy(pace = "unhurried") }
            val onDisk = StoreJson.parseToJsonElement(file.readText()).jsonObject
            assertEquals("\"walk\"", onDisk["gettingThere"].toString())
            assertEquals("9", onDisk["schemaVersion"].toString())
        }

    @Test
    fun theResetRunsOnceSoAZeroChosenAfterItIsKept() =
        runTest {
            // The version is the marker, written in the same file as the value.
            val file = tmp.newFile("settings.json").apply { writeText(settingsV7) }
            val store = SettingsStore.create(file, backgroundScope)
            assertEquals(Variant.current.bufferDefaultMinutes, store.current().bufferMinutes)
            store.update { it.copy(bufferMinutes = 0) }
            val onDisk = StoreJson.parseToJsonElement(file.readText()).jsonObject
            assertEquals("$SETTINGS_SCHEMA_VERSION", onDisk["schemaVersion"].toString())
            assertEquals("0", onDisk["bufferMinutes"].toString())
            assertEquals(0, read(file.readText()).bufferMinutes, "a 0 chosen after the reset stays 0")
            assertEquals(0, read(write(read(file.readText()))).bufferMinutes, "and is never reset again")
            // A new install is the default, and saving it changes nothing.
            assertEquals(Variant.current.bufferDefaultMinutes, read(write(read(""))).bufferMinutes)
        }

    @Test
    fun aMarginMigratedFromCommutesSkipsTheReset() =
        runTest {
            // A v6 rider's 0 is a margin they chose (the old browse default was 5): kept, and the file goes straight to v8.
            val zero = """{"id":"c1","name":"","home":"alameda-seaplane","work":"sf-ferry-building","days":[1,2,3,4,5],
                "morning":{"start":"06:30","end":"10:00","mode":"walk","minutes":12,"marginMinutes":0},
                "evening":{"start":"16:00","end":"19:30","mode":"walk","minutes":18,"marginMinutes":0}}"""
            val s = read(v6(""""commutes":[$zero],"defaultCommuteId":"c1","browse":{"accessMinutes":10,"marginMinutes":0}"""))
            assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion)
            assertEquals(0, s.bufferMinutes)
        }

    @Test
    fun everyEarlierVersionArrivesAtTheCommuteModel() =
        runTest {
            val shapes =
                mapOf(
                    1 to """{"schemaVersion":1,"commute":$commute,"use24Hour":true}""",
                    2 to """{"schemaVersion":2,"commutes":[$commute],"defaultCommuteId":"c1"}""",
                    3 to """{"schemaVersion":3,"commutes":[$commute],"defaultCommuteId":"c1"}""",
                    4 to """{"schemaVersion":4,"commutes":[$commute],"defaultCommuteId":"c1"}""",
                    5 to """{"schemaVersion":5,"commutes":[$commute],"defaultCommuteId":"c1"}""",
                    6 to v6(""""commutes":[$commute],"defaultCommuteId":"c1""""),
                )
            shapes.forEach { (version, text) ->
                val s = read(text)
                assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion, "v$version")
                assertTrue(s.tripModel, "v$version")
                assertEquals(TripSeed("alameda-seaplane", "sf-ferry-building"), s.seed, "v$version")
                // Each leg's minutes are that terminal's usual time; the bike leg stays the rider's own.
                assertEquals(TerminalTime(12, ownTime = true), s.terminals["alameda-seaplane"], "v$version")
                assertEquals(TerminalTime(18), s.terminals["sf-ferry-building"], "v$version")
                // The larger margin: neither direction's leave time moves later.
                assertEquals(7, s.bufferMinutes, "v$version")
                assertEquals("walk", s.gettingThere, "v$version")
                val carry = assertNotNull(s.carryOver, "v$version")
                assertTrue(carry.pending)
                assertEquals(listOf(8 * 60 + 15, 17 * 60 + 45), carry.trips.map { it.at }, "the windows' middles")
                assertEquals(listOf("alameda-seaplane", "sf-ferry-building"), carry.trips.map { it.from })
                // The old keys are still there, for a downgrade.
                assertEquals(listOf("c1"), s.commutes.map { it.id }, "v$version")
            }
        }

    @Test
    fun nothingIsRemovedFromTheFileAndASecondReadChangesNothing() =
        runTest {
            val once = read(v6(""""commutes":[$commute],"defaultCommuteId":"c1","headsUp":true,"minutesToTerminal":{"oakland":14}"""))
            val text = write(once)
            val json = StoreJson.parseToJsonElement(text).jsonObject
            assertEquals(1, json["commutes"]!!.jsonArray.size)
            assertEquals("c1", json["defaultCommuteId"].toString().trim('"'))
            assertEquals("true", json["headsUp"].toString())
            assertEquals(once, read(text), "idempotent")
            assertEquals(once, tripFromCommutes(once))
        }

    @Test
    fun aDowngradedSaveMigratesAgainFromTheSameContent() =
        runTest {
            val first = read(v6(""""commutes":[$commute],"defaultCommuteId":"c1","headsUp":true"""))
            // The older build rewrites the file from its own model: the keys it doesn't know go, and the version drops.
            val known = StoreJson.parseToJsonElement(write(first)).jsonObject.filterKeys { it !in newKeys }
            val downgraded = kotlinx.serialization.json.JsonObject(known + ("schemaVersion" to kotlinx.serialization.json.JsonPrimitive(6)))
            assertEquals(first, read(downgraded.toString()), "upgrading again migrates again, to the same settings")
        }

    private val newKeys =
        setOf(
            "tripModel",
            "useLocation",
            "pace",
            "bufferMinutes",
            "gettingThere",
            "gettingThereAsked",
            "terminals",
            "carriedMinutes",
            "seed",
            "carryOver",
        )

    @Test
    fun locationThatWasOnStaysOnAndIsNotAskedAgain() =
        runTest {
            val on = read(v6(""""commutes":[$commute],"defaultCommuteId":"c1","estimateFromLocation":true"""))
            assertTrue(on.useLocation)
            assertTrue(on.carryOver!!.locationWasOn)
            val off = read(v6(""""commutes":[$commute],"defaultCommuteId":"c1""""))
            assertFalse(off.useLocation)
            assertFalse(off.carryOver!!.locationWasOn)
        }

    @Test
    fun otherCommutesFillTerminalsAndAreListed() =
        runTest {
            val s = read(v6(""""commutes":[$commute,$second],"defaultCommuteId":"c1","headsUp":true"""))
            // Two legs leave from San Francisco: the longer time stays, so neither commute's leave-by moves later.
            assertEquals(TerminalTime(25), s.terminals["sf-ferry-building"])
            // A drive's minutes with its parking, and it keeps the boarding line.
            assertEquals(TerminalTime(20, drove = true), s.terminals["oakland"])
            // The largest margin of any leg.
            assertEquals(7, s.bufferMinutes)
            val carry = s.carryOver!!
            // Listed by its terminals, named when the note shows (as on Apple and the web board).
            assertEquals(listOf("oakland ⇄ sf-ferry-building"), carry.dropped)
            assertEquals(
                listOf(
                    CarriedItem.Word(R.string.trip_note_windows),
                    CarriedItem.Word(R.string.trip_note_days),
                    CarriedItem.Word(R.string.trip_note_labels),
                    CarriedItem.Word(R.string.trip_note_parking),
                    CarriedItem.Other("Oakland", "San Francisco"),
                ),
                carriedOverItems(carry.notes - "walkTiming", carry.dropped) { if (it == "oakland") "Oakland" else "San Francisco" },
            )
            assertTrue("headsUpRetired" in carry.notes)
            assertTrue("parking" in carry.notes)
            // A walk leg and a drive leg: the walk (never assume a car; no `Walk or drive` since 1.1), answered.
            assertEquals("walk", s.gettingThere)
            assertTrue(s.gettingThereAsked)
        }

    @Test
    fun withoutACommuteTheBrowsedPairIsTheSeed() =
        runTest {
            val s =
                read(
                    v6(""""commutes":[],"browse":{"from":"oakland","to":"sf-ferry-building","accessMinutes":22,"marginMinutes":4}"""),
                )
            assertEquals(TripSeed("oakland", "sf-ferry-building"), s.seed)
            assertEquals(TerminalTime(22), s.terminals["oakland"])
            assertEquals(4, s.bufferMinutes)
            assertTrue(s.carryOver!!.trips.isEmpty())
            // Nothing at all stored: no seed, and setup is shown like a new install.
            val bare = read(v6(""""commutes":[]"""))
            assertNull(bare.seed)
            assertEquals(5, bare.bufferMinutes, "the old default margin stays: never later")
        }

    @Test
    fun woodstocksDockTimesAndDirectionCarryOver() =
        runTest {
            val s =
                read(
                    v6(
                        """"commutes":[],"minutesToTerminal":{"alameda-bohol-circle":8,"jack-london-water-shuttle":6},
                           "browse":{"from":"jack-london-water-shuttle","to":"alameda-bohol-circle",
                                     "accessMinutes":10,"marginMinutes":2}""",
                    ),
                )
            assertEquals(TerminalTime(8), s.terminals["alameda-bohol-circle"])
            assertEquals(TerminalTime(6), s.terminals["jack-london-water-shuttle"])
            assertEquals(TripSeed("jack-london-water-shuttle", "alameda-bohol-circle"), s.seed)
            assertEquals(2, s.bufferMinutes)
        }

    @Test
    fun theStoreMigratesAFileOnDiskAndKeepsTheOldKeys() =
        runTest {
            val file = tmp.newFile("settings.json").apply { writeText(v6(""""commutes":[$commute],"defaultCommuteId":"c1"""")) }
            val store = SettingsStore.create(file, backgroundScope)
            assertTrue(store.current().tripModel)
            store.update { it.copy(pace = "quick") }
            val onDisk = StoreJson.parseToJsonElement(file.readText()).jsonObject
            assertEquals("$SETTINGS_SCHEMA_VERSION", onDisk["schemaVersion"].toString())
            assertEquals(1, onDisk["commutes"]!!.jsonArray.size)
            // Reset is a new install: the commute model with nothing carried.
            store.reset()
            assertEquals(AppSettings.fresh(), store.current())
        }
}
