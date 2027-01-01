package dev.whenboat.app

import dev.whenboat.app.data.StoreJson
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.CarryOver
import dev.whenboat.app.settings.ClockPreference
import dev.whenboat.app.settings.SETTINGS_SCHEMA_VERSION
import dev.whenboat.app.settings.SettingsMigrations
import dev.whenboat.app.settings.SettingsSerializer
import dev.whenboat.app.settings.SettingsStore
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.settings.gettingThereFrom
import dev.whenboat.app.settings.typedTime
import dev.whenboat.app.ui.CarriedItem
import dev.whenboat.app.ui.carriedOverItems
import dev.whenboat.app.ui.choosingGettingThere
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PaceTuning
import kotlinx.coroutines.test.runTest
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
 * the usual time, a buffer no smaller than their margin; the old copy goes
 * with the save that stores them, and migrating twice changes nothing.
 * `OldSettingsTest` runs the same over whole starts.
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
            // v7 started `Arrive early` at 0, so its stored 0 becomes the variant's default.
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
     * v10 (1.1): `Walk or drive` is gone and the
     * way of getting there is remembered per terminal. A stored `auto` (v7, v8
     * or the unreleased v9) becomes the default walk, a `drove` terminal gets
     * its own Drive, the memory's part is left pending for the app, the rider
     * stays `asked`, and every other choice is the default as it was; an
     * `auto` in a newer file (a downgrade), app-wide or a terminal's own, is
     * read as the walk, never a crash.
     */
    @Test
    fun aStoredWalkOrDriveBecomesPerTerminalChoices() =
        runTest {
            assertEquals(11, SETTINGS_SCHEMA_VERSION)
            val terminals =
                """"terminals":{"alameda-seaplane":{"typedMinutes":25,"drove":true},"sf-ferry-building":{"typedMinutes":18}}"""
            for (version in listOf(7, 8, 9)) {
                val s =
                    read(
                        """{"schemaVersion":$version,"tripModel":true,"gettingThere":"auto","gettingThereAsked":true,""" +
                            """"pace":"quick",$terminals}""",
                    )
                assertEquals("walk", s.gettingThere, "v$version")
                assertTrue(s.gettingThereAsked)
                assertTrue(s.pendingGettingThereMigration)
                assertEquals("quick", s.pace)
                assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion)
                assertEquals(TerminalTime(25, drove = true, gettingThere = "drive"), s.terminals["alameda-seaplane"])
                assertEquals(TerminalTime(18), s.terminals["sf-ferry-building"])
                assertEquals(GettingThere.Drive, s.gettingThereFrom("alameda-seaplane"))
                assertEquals(GettingThere.Walk, s.gettingThereFrom("sf-ferry-building"))
            }
            for (way in listOf("walk", "bike", "drive", "other")) {
                val s = read("""{"schemaVersion":8,"tripModel":true,"gettingThere":"$way",$terminals}""")
                assertEquals(way, s.gettingThere)
                assertEquals(null, s.terminals["alameda-seaplane"]?.gettingThere)
                assertTrue(!s.pendingGettingThereMigration)
            }
            assertEquals(listOf("walk", "bike", "drive", "other"), GettingThere.entries.map { it.wire })
            assertEquals(GettingThere.Walk, GettingThere.of("auto"))
            val newer =
                read("""{"schemaVersion":99,"tripModel":true,"gettingThere":"drive","terminals":{"vallejo":{"gettingThere":"auto"}}}""")
            assertEquals(GettingThere.Walk, newer.gettingThereFrom("vallejo"))
            // Written once with v10, the choices stay.
            val file =
                tmp
                    .newFile(
                        "auto.json",
                    ).apply { writeText("""{"schemaVersion":8,"tripModel":true,"gettingThere":"auto",$terminals}""") }
            val store = SettingsStore.create(file, backgroundScope)
            store.update { it.copy(pace = "unhurried") }
            val onDisk = StoreJson.parseToJsonElement(file.readText()).jsonObject
            assertEquals("\"walk\"", onDisk["gettingThere"].toString())
            assertEquals("$SETTINGS_SCHEMA_VERSION", onDisk["schemaVersion"].toString())
            assertEquals(GettingThere.Drive, store.current().gettingThereFrom("alameda-seaplane"))
        }

    /** A choice in the row or Settings is the trip's FROM's own: the default and every other terminal stay. */
    @Test
    fun aChoiceIsForOneTerminal() {
        val s =
            AppSettings(terminals = mapOf("alameda-seaplane" to TerminalTime(12, ownTime = true)))
                .choosingGettingThere(GettingThere.Drive, "sf-ferry-building")
        assertEquals("walk", s.gettingThere)
        assertTrue(s.gettingThereAsked)
        assertEquals(GettingThere.Drive, s.gettingThereFrom("sf-ferry-building"))
        assertEquals(GettingThere.Walk, s.gettingThereFrom("alameda-seaplane"))
        val own = s.choosingGettingThere(GettingThere.Other, "alameda-seaplane")
        assertEquals(TerminalTime(12, ownTime = true, gettingThere = "other"), own.terminals["alameda-seaplane"])
        assertEquals(
            TerminalTime(12, gettingThere = "walk"),
            own.choosingGettingThere(GettingThere.Walk, "alameda-seaplane").terminals["alameda-seaplane"],
        )
        // Settings keeps "my own way" for `Use WhenBoat's estimate`.
        assertEquals(
            TerminalTime(12, ownTime = true, gettingThere = "bike"),
            s.choosingGettingThere(GettingThere.Bike, "alameda-seaplane", clearOwnTime = false).terminals["alameda-seaplane"],
        )
        // A carried time still reads at a terminal with only a way of its own.
        assertEquals(20, s.copy(carriedMinutes = 20).typedTime("sf-ferry-building")?.typedMinutes)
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
                assertTrue(s.pendingCleanup, "the file still holds the commutes: v$version")
            }
        }

    @Test
    fun theSaveThatStoresTheMoveDropsTheCommutes() =
        runTest {
            val once = read(v6(""""commutes":[$commute],"defaultCommuteId":"c1","headsUp":true,"minutesToTerminal":{"oakland":14}"""))
            assertEquals(TerminalTime(14), once.terminals["oakland"])
            assertTrue("headsUpRetired" in once.carryOver!!.notes)
            val text = write(once)
            val old = listOf("commutes", "defaultCommuteId", "overrides", "browse", "minutesToTerminal", "estimateFromLocation", "headsUp")
            assertEquals(
                emptySet(),
                StoreJson
                    .parseToJsonElement(text)
                    .jsonObject.keys
                    .intersect(old.toSet()),
            )
            assertEquals(once, read(text), "idempotent")
        }

    /** From a build that timed walks: the note says so, no minutes come from them, and they are gone from the file. */
    @Test
    fun timedWalksAndTheHeadsUpAreToldOnceAndDeleted() =
        runTest {
            val timed = commute.replace(""""minutes":18""", """"minutes":18,"walkSamplesSeconds":[1500,1560]""")
            val plain = read(v6(""""commutes":[$commute],"defaultCommuteId":"c1""""))
            assertEquals(listOf("labels"), plain.carryOver!!.notes)
            val s = read(v6(""""commutes":[$timed],"defaultCommuteId":"c1","headsUp":true"""))
            assertEquals(listOf("headsUpRetired", "walkTiming", "labels"), s.carryOver!!.notes)
            assertEquals(plain.terminals, s.terminals)
            assertEquals(plain.carriedMinutes, s.carriedMinutes)
            assertTrue(s.pendingCleanup)
            assertFalse("walkSamplesSeconds" in write(s))
            // Empty samples were never a timed walk.
            val none = read(v6(""""commutes":[${timed.replace("[1500,1560]", "[]")}],"defaultCommuteId":"c1""""))
            assertEquals(plain.carryOver, none.carryOver)
        }

    /** What the note lists is kept until the rider has read it, and the seeded trips until they are on the device. */
    @Test
    fun whatTheMoveUsedUpGoes() =
        runTest {
            fun v10(
                pending: Boolean,
                seen: Boolean,
            ) = """{"schemaVersion":10,"tripModel":true,"carryOver":{"pending":$pending,"seen":$seen,"locationWasOn":true,""" +
                """"trips":[{"from":"oakland","to":"sf-ferry-building","at":495}],""" +
                """"dropped":["oakland ⇄ sf-ferry-building"],"notes":["headsUpRetired","parking"]}}"""
            val all = read(v10(pending = true, seen = false))
            assertFalse(all.pendingCleanup, "nothing to delete yet")
            val carry = all.carryOver!!
            assertEquals(1, carry.trips.size)
            assertEquals(CarryOver(pending = false, locationWasOn = true, dropped = carry.dropped, notes = carry.notes), carry.settled())
            assertEquals(CarryOver(pending = true, locationWasOn = true, trips = carry.trips, seen = true), carry.afterNote())
            for (pending in listOf(true, false)) {
                for (seen in listOf(true, false)) {
                    val s = read(v10(pending, seen))
                    assertEquals(
                        carry.let { if (pending) it else it.settled() }.let { if (seen) it.afterNote() else it },
                        s.carryOver,
                        "pending $pending, seen $seen",
                    )
                    assertEquals(!pending || seen, s.pendingCleanup)
                }
            }
        }

    /** Back to a build from before trips, and forward again: it had no commutes to show, so there are none to move. */
    @Test
    fun aSaveByAVersionBeforeTripsStartsOver() =
        runTest {
            val downgraded = v6(""""commutes":[],"defaultCommuteId":null,"overrides":{},"browse":{},"clock":"h24"""")
            val s = read(downgraded)
            assertNull(s.seed)
            assertEquals(emptyMap(), s.terminals)
            assertEquals(ClockPreference.H24, s.clock)
        }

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
            // A drive's minutes with its parking, and it keeps the boarding line; driven every time, it gets its own Drive.
            assertEquals(TerminalTime(20, drove = true, gettingThere = "drive"), s.terminals["oakland"])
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

    /**
     * A drive's parking counts only when the rider said the minutes leave it
     * out: their number, or the 5 the editor showed beside a stepper nobody
     * moved, which the file holds no number for.
     */
    @Test
    fun aDrivesParkingCountsWhenItsMinutesLeaveItOut() =
        runTest {
            suspend fun typed(
                parking: String,
                mode: String = "drive",
            ) = read(
                v6(
                    """"defaultCommuteId":"c1","commutes":[{"id":"c1","name":"","home":"alameda-seaplane","work":"sf-ferry-building",
                       "morning":{"start":"06:30","end":"10:00","mode":"$mode","minutes":10$parking},
                       "evening":{"start":"16:00","end":"19:30","mode":"walk","minutes":15}}]""",
                ),
            ).terminals["alameda-seaplane"]?.typedMinutes
            assertEquals(15, typed(""","includesParkingAndWalk":false"""), "the editor's 5")
            assertEquals(16, typed(""","includesParkingAndWalk":false,"parkingAndWalkMinutes":6"""))
            assertEquals(10, typed(""","includesParkingAndWalk":false,"parkingAndWalkMinutes":0"""))
            // Minutes that already include it, or no answer yet: a number left from before never counts.
            assertEquals(10, typed(""","includesParkingAndWalk":true,"parkingAndWalkMinutes":6"""))
            assertEquals(10, typed(""","parkingAndWalkMinutes":6"""))
            assertEquals(10, typed(""","includesParkingAndWalk":false,"parkingAndWalkMinutes":6""", mode = "walk"))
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
    fun theStoreMigratesAFileOnDiskAndDropsTheOldKeys() =
        runTest {
            val file = tmp.newFile("settings.json").apply { writeText(v6(""""commutes":[$commute],"defaultCommuteId":"c1"""")) }
            val store = SettingsStore.create(file, backgroundScope)
            assertTrue(store.current().tripModel)
            store.update { it.copy(pace = "quick") }
            val onDisk = StoreJson.parseToJsonElement(file.readText()).jsonObject
            assertEquals("$SETTINGS_SCHEMA_VERSION", onDisk["schemaVersion"].toString())
            assertNull(onDisk["commutes"])
            assertEquals("true", onDisk["tripModel"].toString())
            // Reset is a new install: the commute model with nothing carried.
            store.reset()
            assertEquals(AppSettings.fresh(), store.current())
        }
}
