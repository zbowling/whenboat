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
            assertEquals(true, s.telemetryEnabled)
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
