package dev.whenboat.app

import androidx.datastore.core.CorruptionException
import dev.whenboat.app.data.StoreJson
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.ClockPreference
import dev.whenboat.app.settings.SETTINGS_SCHEMA_VERSION
import dev.whenboat.app.settings.SettingsSerializer
import dev.whenboat.app.settings.SettingsStore
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class SettingsMigrationTest {
    @get:Rule val tmp = TemporaryFolder()

    private val v1 =
        """
        {"schemaVersion":1,
         "commute":{"id":"c1","name":"Alameda ⇄ SF","home":"alameda-seaplane","work":"sf-ferry-building","days":[1,2,3,4,5],
           "morning":{"start":"06:30","end":"10:00","mode":"bike","minutes":12,"marginMinutes":5},
           "evening":{"start":"16:00","end":"19:30","mode":"walk","minutes":18,"marginMinutes":5}},
         "use24Hour":true,
         "shareRouteCounts":false}
        """.trimIndent()

    private suspend fun read(text: String) = SettingsSerializer.readFrom(ByteArrayInputStream(text.toByteArray()))

    @Test
    fun v1MigratesToCurrent() =
        runTest {
            val s = read(v1)
            assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion)
            assertEquals(TripSeed("alameda-seaplane", "sf-ferry-building"), s.seed)
            assertEquals(
                mapOf("alameda-seaplane" to TerminalTime(12, ownTime = true), "sf-ferry-building" to TerminalTime(18)),
                s.terminals,
                "the bike ride stays the rider's own",
            )
            assertEquals(ClockPreference.H24, s.clock)
            assertEquals(false, s.telemetryEnabled)
        }

    @Test
    fun v1WithoutCommuteOrClockGetsDefaults() =
        runTest {
            val s = read("""{"schemaVersion":1}""")
            assertEquals(null, s.seed)
            assertEquals(emptyMap(), s.terminals)
            assertEquals(ClockPreference.System, s.clock)
            // On by default in v1's opt-out days; v4 makes route counts opt-in.
            assertEquals(false, s.telemetryEnabled)
        }

    @Test
    fun currentRoundTripsAndWritesTheVersion() =
        runTest {
            val original =
                AppSettings(
                    seed = TripSeed("a", "b"),
                    terminals = mapOf("a" to TerminalTime(12, gettingThere = "bike")),
                    clock = ClockPreference.H12,
                )
            val out = ByteArrayOutputStream()
            SettingsSerializer.writeTo(original, out)
            val written = StoreJson.parseToJsonElement(out.toString()).jsonObject
            assertEquals(SETTINGS_SCHEMA_VERSION, written["schemaVersion"]!!.jsonPrimitive.int)
            assertEquals(original, read(out.toString()))
        }

    /** v3 added the rider's minutes to each terminal (Woodstock's time to each dock): a v2 file has none, and keeps the rest. */
    @Test
    fun v2MigratesToV3WithNoMinutesToTerminals() =
        runTest {
            val s =
                read(
                    """{"schemaVersion":2,"commutes":[],"defaultCommuteId":null,"clock":"h24","telemetryEnabled":false,""" +
                        """"browse":{"from":"alameda-bohol-circle","to":"jack-london-water-shuttle",""" +
                        """"accessMinutes":12,"marginMinutes":3}}""",
                )
            assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion)
            assertEquals(TripSeed("alameda-bohol-circle", "jack-london-water-shuttle"), s.seed)
            assertEquals(12 to 3, s.carriedMinutes to s.bufferMinutes)
            assertEquals(ClockPreference.H24, s.clock)
            assertEquals(false, s.telemetryEnabled)
        }

    /**
     * v4 makes route counts opt-in. Before, they were on unless the rider
     * turned them off, so an earlier file's "on" (or a restored backup's) is
     * not a choice to share: it comes back off, and the rest stays. A v4 file
     * keeps what it says.
     */
    @Test
    fun v3MigratesToV4WithRouteCountsOff() =
        runTest {
            val s =
                read(
                    """{"schemaVersion":3,"commutes":[],"defaultCommuteId":null,"clock":"h12","telemetryEnabled":true,""" +
                        """"minutesToTerminal":{"alameda-bohol-circle":8}}""",
                )
            assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion)
            assertEquals(false, s.telemetryEnabled)
            assertEquals(ClockPreference.H12, s.clock)
            assertEquals(mapOf("alameda-bohol-circle" to TerminalTime(8)), s.terminals)
            assertEquals(false, read("""{"schemaVersion":3}""").telemetryEnabled, "absent was on by default; now off")
            assertEquals(false, AppSettings().telemetryEnabled, "opt-in: off until the rider turns it on")
            val optedIn = AppSettings(telemetryEnabled = true)
            val out = ByteArrayOutputStream()
            SettingsSerializer.writeTo(optedIn, out)
            assertEquals(optedIn, read(out.toString()))
        }

    /**
     * v5 added location (docs/domain/travel-time.md, "Opt-in and
     * permissions"): off, and a walk, whatever an earlier file says; the rest
     * stays.
     */
    @Test
    fun v4MigratesToV5WithLocationOff() =
        runTest {
            val s =
                read(
                    """{"schemaVersion":4,"commutes":[],"defaultCommuteId":null,"clock":"h24","telemetryEnabled":false,""" +
                        """"browse":{"from":"oakland","to":"sf-ferry-building","accessMinutes":12,"marginMinutes":3},""" +
                        """"minutesToTerminal":{"alameda-bohol-circle":8}}""",
                )
            assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion)
            assertEquals(false, s.useLocation)
            assertEquals("walk", s.gettingThere)
            assertEquals(TripSeed("oakland", "sf-ferry-building"), s.seed)
            assertEquals(3, s.bufferMinutes)
            assertEquals(mapOf("alameda-bohol-circle" to TerminalTime(8)), s.terminals)
            assertEquals(ClockPreference.H24, s.clock)
            // A v4 file that somehow says "on" (none could) is still off after the step.
            val on = read("""{"schemaVersion":4,"estimateFromLocation":true,"browse":{"mode":"drive"}}""")
            assertEquals(false to "walk", on.useLocation to on.gettingThere)
            assertEquals(false, AppSettings().useLocation, "opt-in: off until the rider turns it on")
        }

    /**
     * v6 adds `Wave motion` (motion spec §7, Settings → Display): on for
     * every earlier file, as for a new install; the rest stays. Off survives a
     * round trip, and Reset turns it back on.
     */
    @Test
    fun v5MigratesToV6WithWaveMotionOn() =
        runTest {
            val s =
                read(
                    """{"schemaVersion":5,"commutes":[],"defaultCommuteId":null,"clock":"h12","telemetryEnabled":false,""" +
                        """"estimateFromLocation":true,"browse":{"from":"oakland","to":"sf-ferry-building","mode":"drive"}}""",
                )
            assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion)
            assertEquals(true, s.waveMotion)
            assertEquals(true, s.useLocation)
            assertEquals("drive", s.gettingThere)
            assertEquals(true, AppSettings().waveMotion, "on by default")
            // No v5 build had the switch, so the step turns it on whatever the file says.
            assertEquals(true, read("""{"schemaVersion":5,"waveMotion":false}""").waveMotion)
            val off = AppSettings(waveMotion = false)
            val out = ByteArrayOutputStream()
            SettingsSerializer.writeTo(off, out)
            assertEquals(off, read(out.toString()))
            val store = SettingsStore.create(tmp.newFile("settings.json"), backgroundScope)
            store.update { it.copy(waveMotion = false) }
            store.reset()
            assertEquals(true, store.current().waveMotion, "Reset turns it back on")
        }

    /** Reset turns the location switch off and never back on. */
    @Test
    fun resetTurnsLocationOff() =
        runTest {
            val file = tmp.newFile("settings.json")
            val store = SettingsStore.create(file, backgroundScope)
            store.update { it.copy(useLocation = true, gettingThere = "drive") }
            store.reset()
            assertEquals(false, store.current().useLocation)
            assertEquals("walk", store.current().gettingThere)
        }

    @Test
    fun aNewerFileKeepsWhatThisBuildUnderstands() =
        runTest {
            val s = read("""{"schemaVersion":99,"telemetryEnabled":false,"somethingNew":{"a":1}}""")
            assertEquals(false, s.telemetryEnabled)
        }

    /** The old copy is dropped unread once its commutes were moved, so damage in it costs no other setting. */
    @Test
    fun aDamagedOldKeyTakesNothingWithIt() =
        runTest {
            val old = """"commutes":"x","browse":5,"overrides":[1],"minutesToTerminal":[],"headsUp":{},"estimateFromLocation":"?""""
            for (version in listOf(7, 10, SETTINGS_SCHEMA_VERSION)) {
                val s =
                    read(
                        """{"schemaVersion":$version,"tripModel":true,"bufferMinutes":9,"clock":"h24",$old,""" +
                            """"terminals":{"oakland":{"typedMinutes":14}}}""",
                    )
                assertEquals(mapOf("oakland" to TerminalTime(14)), s.terminals, "v$version")
                assertEquals(9 to ClockPreference.H24, s.bufferMinutes to s.clock)
                assertEquals(true, s.pendingCleanup, "the file still holds them")
            }
        }

    /** The move reads a file from before trips whole: damage in a key it needs makes the file unreadable, in one it doesn't, nothing. */
    @Test
    fun aDamagedOldKeyInAFileFromBeforeTrips() =
        runTest {
            fun file(old: String) = """{"schemaVersion":6,"clock":"h24",$old}"""
            val needed =
                listOf(
                    "commutes" to "\"x\"",
                    "defaultCommuteId" to "[]",
                    "browse" to "5",
                    "minutesToTerminal" to "[]",
                    "estimateFromLocation" to "\"?\"",
                )
            for ((key, damage) in needed) assertFailsWith<CorruptionException>(key) { read(file(""""$key":$damage""")) }
            val s = read(file(""""overrides":[1],"headsUp":{}"""))
            assertEquals(ClockPreference.H24 to true, s.clock to s.pendingCleanup)
        }

    @Test
    fun corruptFilesAreReportedAsCorruption() =
        runTest {
            assertFailsWith<CorruptionException> { read("{not json") }
        }

    @Test
    fun dataStoreMigratesAV1FileOnDiskAndRewritesIt() =
        runTest {
            val file = tmp.newFile("settings.json").apply { writeText(v1) }
            val store = SettingsStore.create(file, backgroundScope)
            assertEquals("alameda-seaplane", store.current().seed?.from)
            store.update { it.copy(clock = ClockPreference.H12) }
            val onDisk = StoreJson.parseToJsonElement(file.readText()).jsonObject
            assertEquals(SETTINGS_SCHEMA_VERSION, onDisk["schemaVersion"]!!.jsonPrimitive.int)
            store.update { it.copy(telemetryEnabled = true) }
            store.reset()
            assertEquals(AppSettings.fresh(), store.current())
        }

    @Test
    fun aCorruptFileOnDiskFallsBackToDefaults() =
        runTest {
            val file = tmp.newFile("settings.json").apply { writeText("garbage") }
            assertEquals(AppSettings.fresh(), SettingsStore.create(file, backgroundScope).current())
        }
}
