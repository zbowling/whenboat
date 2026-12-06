package dev.whenboat.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.BundleAction
import dev.whenboat.app.data.BundledTimetable
import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.data.TimetableCache
import dev.whenboat.app.data.TimetableRepository
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.data.bundleAction
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.Manifest
import dev.whenboat.core.model.TelemetryBatch
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import java.io.File
import java.io.FileInputStream
import java.util.zip.Inflater
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The real SF Bay Ferry snapshot shipped in assets/timetable (built by
 * service/tools/bundle-snapshot.ts): it inflates with Inflater(nowrap = true),
 * installs on first launch with no network, tops up an offline cache of the
 * same version, and never replaces a newer cache.
 */
@RunWith(AndroidJUnit4::class)
class BundledTimetableTest {
    @get:Rule val tmp = TemporaryFolder()

    private val asset = File("src/main/assets/timetable/sfbay-snapshot.deflate")
    private val sidecar = WireJson.parseToJsonElement(File("src/main/assets/timetable/sfbay-snapshot.json").readText()).jsonObject
    private val bundle = BundledTimetable("sfbay") { FileInputStream(asset) }
    private val monday = parseInstant("2026-12-07T16:48:00-08:00")

    /** No network at all: every request fails. */
    private class OfflineApi : WhenBoatApi {
        var requests = 0

        override suspend fun get(
            path: String,
            etag: String?,
        ): Fetch {
            requests++
            return Fetch.Failed("offline")
        }

        override suspend fun postTelemetry(batch: TelemetryBatch) = false
    }

    private fun repo(
        dir: File,
        now: java.time.Instant = monday,
        api: WhenBoatApi = OfflineApi(),
    ) = TimetableRepository(TimetableCache(dir), api, MutableClock(now), "sfbay", bundle)

    @Test
    fun theAssetIsRawDeflateOfTheSidecarsVersion() {
        val inflater = Inflater(true)
        inflater.setInput(asset.readBytes() + byteArrayOf(0))
        val out = ByteArray(sidecar["bytes"]!!.jsonObject["raw"].toString().toInt())
        val n = inflater.inflate(out)
        assertTrue(inflater.finished())
        assertEquals(out.size, n)
        val doc = Json.parseToJsonElement(String(out, Charsets.UTF_8)).jsonObject
        val manifest = WireJson.decodeFromJsonElement(Manifest.serializer(), doc["manifest"]!!)
        assertEquals(sidecar["version"].toString().trim('"'), manifest.schedule.version)
        assertFalse(manifest.schedule.synthetic)
    }

    @Test
    fun firstLaunchInstallsTheSnapshotWithoutTheNetwork() =
        runTest {
            val dir = tmp.newFolder()
            val r = repo(dir)
            assertTrue(r.installBundled())
            val s = r.snapshot.value
            assertEquals("sb-2026-12-04-dbd47722", s.manifest!!.schedule.version)
            assertFalse(s.synthetic)
            // Yesterday through today + 13, as a sync would keep.
            assertEquals((-1..13).map { addDays("2026-12-07", it.toLong()) }, s.days.keys.sorted())
            assertNotNull(s.terminal("sf-ferry-building"))
            // No ETag: the first sync fetches the live manifest in full.
            assertFalse(File(dir, "manifest.etag").exists())
            // A real answer on an ordinary weekday, before any sync.
            val settings = AppSettings()
            val main =
                mainUiState(
                    UiInputs(s, settings, emptyList(), monday, "America/Los_Angeles", ClockFormat.H12),
                    BrowseRoute("sf-ferry-building", "alameda-seaplane"),
                )
            assertTrue(main.hasData)
            assertTrue(main.rows.isNotEmpty())
            assertTrue(main.footnote.endsWith("San Francisco Bay Ferry timetable"), main.footnote)
            // Nothing left to do on the next launch.
            assertFalse(repo(dir).installBundled())
        }

    @Test
    fun anOfflinePhoneRollsForwardThroughTheSnapshot() =
        runTest {
            val dir = tmp.newFolder()
            repo(dir).installBundled()
            val later = parseInstant("2027-01-04T08:00:00-08:00")
            val r = repo(dir, later)
            assertTrue(r.installBundled())
            val days = r.snapshot.value.days.keys
            assertTrue("2027-01-17" in days)
            assertEquals("2027-01-03", days.min())
            assertEquals("2027-01-17", days.max())
        }

    @Test
    fun aSyncWithNoNetworkStillInstallsTheSnapshot() =
        runTest {
            val api = OfflineApi()
            val r = repo(tmp.newFolder(), api = api)
            assertIs<SyncOutcome.Failed>(r.sync())
            assertTrue(api.requests > 0)
            assertTrue(r.snapshot.value.hasData)
        }

    @Test
    fun aNewerCacheIsKeptAndAnOlderOneReplaced() =
        runTest {
            val bundled =
                WireJson.decodeFromString(
                    Manifest.serializer(),
                    manifestJson("sb-2026-12-04-dbd47722", "2026-12-05T22:49:13-08:00"),
                )
            val newer = WireJson.decodeFromString(Manifest.serializer(), manifestJson("sb-2027-01-02-aaaa", "2027-01-02T10:00:00-08:00"))
            val older = WireJson.decodeFromString(Manifest.serializer(), manifestJson("sb-2026-11-01-bbbb", "2026-11-01T10:00:00-08:00"))
            assertEquals(BundleAction.Install, bundleAction(null, bundled))
            assertEquals(BundleAction.TopUp, bundleAction(bundled, bundled))
            assertEquals(BundleAction.Keep, bundleAction(newer, bundled))
            assertEquals(BundleAction.Install, bundleAction(older, bundled))

            // A cache from the service that is newer than the APK's snapshot is left alone.
            val keepDir = tmp.newFolder()
            TimetableCache(keepDir).putManifest(manifestJson("sb-2027-01-02-aaaa", "2027-01-02T10:00:00-08:00"), "\"etag\"")
            val kept = repo(keepDir)
            assertFalse(kept.installBundled())
            assertEquals(
                "sb-2027-01-02-aaaa",
                kept.snapshot.value.manifest!!
                    .schedule.version,
            )

            // An older cached version is replaced, and its day files pruned.
            val oldDir = tmp.newFolder()
            TimetableCache(oldDir).apply {
                putManifest(manifestJson("sb-2026-11-01-bbbb", "2026-11-01T10:00:00-08:00"), "\"etag\"")
                putDay("sb-2026-11-01-bbbb", "2026-12-07", "{}")
            }
            val replaced = repo(oldDir)
            assertTrue(replaced.installBundled())
            assertEquals(
                "sb-2026-12-04-dbd47722",
                replaced.snapshot.value.manifest!!
                    .schedule.version,
            )
            assertFalse(File(oldDir, "days/sb-2026-11-01-bbbb").exists())
        }

    @Test
    fun readingStopsAfterTheManifestWhenNothingIsNeeded() {
        var seen: String? = null
        assertNull(
            bundle.read { m ->
                seen = m.schedule.version
                null
            },
        )
        assertEquals("sb-2026-12-04-dbd47722", seen)
        assertNull(BundledTimetable("elsewhere") { FileInputStream(asset) }.read { emptySet() })
        assertNull(BundledTimetable("sfbay") { null }.read { emptySet() })
    }

    private fun manifestJson(
        version: String,
        publishedAt: String,
    ) = """
        {"apiVersion":1,"region":"sfbay","name":"San Francisco Bay","timeZone":"America/Los_Angeles",
         "schedule":{"version":"$version","synthetic":false,"source":{"id":"sfbayferry","name":"San Francisco Bay Ferry","feedVersion":null,"url":null},
                     "coverage":{"start":"2026-11-02","end":"2027-03-01"},"publishedAt":"$publishedAt"},
         "realtime":{"supported":false,"status":"none","observedAt":null},
         "operators":[],
         "links":{"terminals":"/t","day":"/v1/regions/sfbay/versions/$version/days/{date}","realtime":"/r"}}
        """.trimIndent()
}
