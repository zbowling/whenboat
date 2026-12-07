package dev.whenboat.app

import androidx.datastore.core.CorruptionException
import dev.whenboat.app.data.StoreJson
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.ClockPreference
import dev.whenboat.app.settings.CommuteSettings
import dev.whenboat.app.settings.SETTINGS_SCHEMA_VERSION
import dev.whenboat.app.settings.SettingsSerializer
import dev.whenboat.app.settings.SettingsStore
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
            assertEquals(listOf("c1"), s.commutes.map { it.id })
            assertEquals("c1", s.defaultCommuteId)
            assertEquals(
                AccessMode.Bike,
                s.commutes
                    .single()
                    .morning.mode,
            )
            assertEquals(
                18,
                s.commutes
                    .single()
                    .evening.totalAccessMinutes,
            )
            assertEquals(ClockPreference.H24, s.clock)
            assertEquals(false, s.telemetryEnabled)
        }

    @Test
    fun v1WithoutCommuteOrClockGetsDefaults() =
        runTest {
            val s = read("""{"schemaVersion":1}""")
            assertEquals(emptyList(), s.commutes)
            assertEquals(null, s.defaultCommuteId)
            assertEquals(ClockPreference.System, s.clock)
            // On by default in v1's opt-out days; v4 makes route counts opt-in.
            assertEquals(false, s.telemetryEnabled)
        }

    @Test
    fun currentRoundTripsAndWritesTheVersion() =
        runTest {
            val original =
                AppSettings(
                    commutes = listOf(CommuteSettings(id = "x", name = "X", home = "a", work = "b")),
                    defaultCommuteId = "x",
                    clock = ClockPreference.H12,
                )
            val out = ByteArrayOutputStream()
            SettingsSerializer.writeTo(original, out)
            val written = StoreJson.parseToJsonElement(out.toString()).jsonObject
            assertEquals(SETTINGS_SCHEMA_VERSION, written["schemaVersion"]!!.jsonPrimitive.int)
            assertEquals(original, read(out.toString()))
        }

    /**
     * v3 adds the rider's minutes to each terminal (Woodstock's time to each
     * dock): a v2 file gets none and keeps the rest.
     */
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
            assertEquals(emptyMap(), s.minutesToTerminal)
            assertEquals("alameda-bohol-circle" to "jack-london-water-shuttle", s.browse.from to s.browse.to)
            assertEquals(12 to 3, s.browse.accessMinutes to s.browse.marginMinutes)
            assertEquals(ClockPreference.H24, s.clock)
            assertEquals(false, s.telemetryEnabled)
            val withDocks = AppSettings(minutesToTerminal = mapOf("alameda-bohol-circle" to 8, "jack-london-water-shuttle" to 9))
            val out = ByteArrayOutputStream()
            SettingsSerializer.writeTo(withDocks, out)
            assertEquals(withDocks, read(out.toString()))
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
                        """"headsUp":true,"minutesToTerminal":{"alameda-bohol-circle":8}}""",
                )
            assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion)
            assertEquals(false, s.telemetryEnabled)
            assertEquals(ClockPreference.H12, s.clock)
            assertEquals(true, s.headsUp)
            assertEquals(mapOf("alameda-bohol-circle" to 8), s.minutesToTerminal)
            assertEquals(false, read("""{"schemaVersion":3}""").telemetryEnabled, "absent was on by default; now off")
            assertEquals(false, AppSettings().telemetryEnabled, "opt-in: off until the rider turns it on")
            val optedIn = AppSettings(telemetryEnabled = true)
            val out = ByteArrayOutputStream()
            SettingsSerializer.writeTo(optedIn, out)
            assertEquals(optedIn, read(out.toString()))
        }

    /**
     * v5 adds location (docs/domain/travel-time.md, "Opt-in and
     * permissions"): the `Estimate from my location` switch comes in off, the
     * browsing mode walk and the parking minutes unset, whatever the file;
     * the rest stays. Only the switch, the mode and the minutes are stored,
     * never a position.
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
            assertEquals(false, s.estimateFromLocation)
            assertEquals(AccessMode.Walk, s.browse.mode)
            assertEquals(null, s.browse.parkingMinutes)
            assertEquals("oakland" to "sf-ferry-building", s.browse.from to s.browse.to)
            assertEquals(12 to 3, s.browse.accessMinutes to s.browse.marginMinutes)
            assertEquals(mapOf("alameda-bohol-circle" to 8), s.minutesToTerminal)
            assertEquals(ClockPreference.H24, s.clock)
            // A v4 file that somehow says "on" (none could) is still off after the step.
            assertEquals(false, read("""{"schemaVersion":4,"estimateFromLocation":true}""").estimateFromLocation)
            assertEquals(false, AppSettings().estimateFromLocation, "opt-in: off until the rider turns it on")
            val on =
                AppSettings(
                    estimateFromLocation = true,
                    browse = AppSettings().browse.copy(mode = AccessMode.Drive, parkingMinutes = 7),
                )
            val out = ByteArrayOutputStream()
            SettingsSerializer.writeTo(on, out)
            val written = StoreJson.parseToJsonElement(out.toString()).jsonObject
            // Exactly the switch, the mode and the minutes: nothing location-derived is written.
            assertEquals(
                setOf("from", "to", "accessMinutes", "marginMinutes", "mode", "parkingMinutes"),
                written["browse"]!!.jsonObject.keys,
            )
            assertEquals(on, read(out.toString()))
        }

    /**
     * v6 adds `Wave motion` (DRAFT motion spec §7, Settings → Display): on for
     * every earlier file, as for a new install; the rest stays. Off survives a
     * round trip, and Reset turns it back on.
     */
    @Test
    fun v5MigratesToV6WithWaveMotionOn() =
        runTest {
            assertEquals(6, SETTINGS_SCHEMA_VERSION)
            val s =
                read(
                    """{"schemaVersion":5,"commutes":[],"defaultCommuteId":null,"clock":"h12","telemetryEnabled":false,""" +
                        """"estimateFromLocation":true,"browse":{"from":"oakland","to":"sf-ferry-building","mode":"drive"}}""",
                )
            assertEquals(SETTINGS_SCHEMA_VERSION, s.schemaVersion)
            assertEquals(true, s.waveMotion)
            assertEquals(true, s.estimateFromLocation)
            assertEquals(AccessMode.Drive, s.browse.mode)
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
            store.update { it.copy(estimateFromLocation = true, browse = it.browse.copy(mode = AccessMode.Drive, parkingMinutes = 9)) }
            store.reset()
            assertEquals(false, store.current().estimateFromLocation)
            assertEquals(AccessMode.Walk, store.current().browse.mode)
            assertEquals(null, store.current().browse.parkingMinutes)
        }

    @Test
    fun aNewerFileKeepsWhatThisBuildUnderstands() =
        runTest {
            val s = read("""{"schemaVersion":99,"telemetryEnabled":false,"somethingNew":{"a":1}}""")
            assertEquals(false, s.telemetryEnabled)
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
            assertEquals("c1", store.current().defaultCommute?.id)
            store.update { it.copy(headsUp = true) }
            val onDisk = StoreJson.parseToJsonElement(file.readText()).jsonObject
            assertEquals(SETTINGS_SCHEMA_VERSION, onDisk["schemaVersion"]!!.jsonPrimitive.int)
            // Reset keeps the v1 file's route-count opt-out (a reset never opts anyone back in).
            store.reset()
            assertEquals(AppSettings(telemetryEnabled = false), store.current())
        }

    @Test
    fun aCorruptFileOnDiskFallsBackToDefaults() =
        runTest {
            val file = tmp.newFile("settings.json").apply { writeText("garbage") }
            assertEquals(AppSettings(), SettingsStore.create(file, backgroundScope).current())
        }
}
