package dev.whenboat.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.BundleAction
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
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.zonedInstant
import dev.whenboat.core.model.Manifest
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import java.time.Instant
import java.util.zip.Inflater
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The bundled timetable. The shipped asset is checked against its own sidecar
 * (whatever version and dates `make bundle-timetable` last produced, so the
 * test never needs editing when the snapshot is rebuilt); behaviour with fixed
 * dates runs on a synthetic bundle in the same format.
 */
@RunWith(AndroidJUnit4::class)
class BundledTimetableTest {
    @get:Rule val tmp = TemporaryFolder()

    private val asset = File("src/main/assets/timetable/sfbay-snapshot.deflate")
    private val sidecar = WireJson.parseToJsonElement(File("src/main/assets/timetable/sfbay-snapshot.json").readText()).jsonObject

    private fun side(key: String) = sidecar[key]!!.jsonPrimitive.content

    private fun sideCoverage(key: String) = sidecar["coverage"]!!.jsonObject[key]!!.jsonPrimitive.content

    private val shipped =
        dev.whenboat.app.data
            .BundledTimetable("sfbay") { FileInputStream(asset) }

    /** 4:48 PM Pacific, [daysIn] days into the shipped snapshot's own coverage. */
    private fun inShippedCoverage(daysIn: Long = 3) = zonedInstant(addDays(sideCoverage("start"), daysIn), 16, 48, "America/Los_Angeles")

    private fun repo(
        dir: File,
        now: Instant,
        bundle: dev.whenboat.app.data.BundledTimetable,
        api: WhenBoatApi = FakeService(offline = true),
    ) = TimetableRepository(TimetableCache(dir), api, MutableClock(now), "sfbay", bundle)

    // ---- The shipped asset, against its sidecar ----------------------------------------------------

    @Test
    fun theShippedAssetMatchesItsSidecar() {
        val bytes = asset.readBytes()
        assertEquals(side("sha256"), MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) })
        assertEquals(sidecar["bytes"]!!.jsonObject["compressed"]!!.jsonPrimitive.int, bytes.size)
        val inflater = Inflater(true)
        inflater.setInput(bytes + byteArrayOf(0))
        val out = ByteArray(sidecar["bytes"]!!.jsonObject["raw"]!!.jsonPrimitive.int)
        assertEquals(out.size, inflater.inflate(out))
        assertTrue(inflater.finished())
        val doc = Json.parseToJsonElement(String(out, Charsets.UTF_8)).jsonObject
        val manifest = WireJson.decodeFromJsonElement(Manifest.serializer(), doc["manifest"]!!)
        assertEquals(side("version"), manifest.schedule.version)
        assertFalse(manifest.schedule.synthetic, "the shipped snapshot is the real timetable")
        val days = doc["days"]!!.jsonObject.keys
        assertEquals(sidecar["days"]!!.jsonPrimitive.int, days.size)
        assertEquals(sideCoverage("start"), days.min())
        assertEquals(addDays(sideCoverage("end"), -1), days.max())
    }

    @Test
    fun theShippedAssetAnswersOfflineOnItsOwnDates() =
        runTest {
            val now = inShippedCoverage()
            val r = repo(tmp.newFolder(), now, shipped)
            assertTrue(r.installBundled())
            val s = r.snapshot.value
            assertEquals(side("version"), s.manifest!!.schedule.version)
            assertNotNull(s.terminal("sf-ferry-building"))
            assertEquals(15, s.days.size, "yesterday through today + 13")
            val main =
                mainUiState(
                    UiInputs(s, AppSettings.fresh(), emptyList(), now, "America/Los_Angeles", ClockFormat.H12),
                    null,
                )
            assertTrue(main.hasData)
            assertTrue(main.footnote.endsWith("San Francisco Bay Ferry timetable"), main.footnote)
        }

    @Test
    fun readingTheShippedAssetStopsAfterTheLastWantedDay() {
        var seen: String? = null
        assertNull(
            shipped.read { m ->
                seen = m.schedule.version
                null
            },
        )
        assertEquals(side("version"), seen)
        assertNull(
            dev.whenboat.app.data
                .BundledTimetable("elsewhere") { FileInputStream(asset) }
                .read { emptySet() },
        )
        assertNull(
            dev.whenboat.app.data
                .BundledTimetable("sfbay") { null }
                .read { emptySet() },
        )
    }

    // ---- Behaviour on a synthetic bundle with fixed dates ------------------------------------------

    private val monday = parseInstant("2026-12-07T16:48:00-08:00")
    private val bundleDays = Synthetic.dates("2026-12-04", "2027-03-01")
    private val bundle = Synthetic.bundle("syn-2", "2026-12-05T22:00:00-08:00", bundleDays)

    @Test
    fun firstLaunchInstallsTheSnapshotWithoutTheNetwork() =
        runTest {
            val dir = tmp.newFolder()
            val r = repo(dir, monday, bundle.timetable)
            assertTrue(r.installBundled())
            val s = r.snapshot.value
            assertEquals("syn-2", s.manifest!!.schedule.version)
            assertEquals((-1..13).map { addDays("2026-12-07", it.toLong()) }, s.days.keys.sorted())
            // No ETag: the first sync fetches the live manifest in full.
            assertFalse(File(dir, "manifest.etag").exists())
            val main =
                mainUiState(
                    UiInputs(s, AppSettings.fresh(), emptyList(), monday, "America/Los_Angeles", ClockFormat.H12),
                    BrowseRoute("sf-ferry-building", "alameda-seaplane"),
                )
            assertEquals(AnswerState.Leave, main.answer!!.state)
            // Nothing left to do on the next launch.
            assertFalse(repo(dir, monday, bundle.timetable).installBundled())
        }

    @Test
    fun onlyTheWantedDaysAreInflated() =
        runTest {
            repo(tmp.newFolder(), monday, bundle.timetable).installBundled()
            assertTrue(bundle.bytesRead < bundle.bytes.size / 2, "read ${bundle.bytesRead} of ${bundle.bytes.size} bytes")
        }

    @Test
    fun anOfflinePhoneRollsForwardThroughTheSnapshot() =
        runTest {
            val dir = tmp.newFolder()
            repo(dir, monday, bundle.timetable).installBundled()
            val r = repo(dir, parseInstant("2027-01-04T08:00:00-08:00"), bundle.timetable)
            assertTrue(r.installBundled())
            val days = r.snapshot.value.days.keys
            assertEquals("2027-01-03", days.min())
            assertEquals("2027-01-17", days.max())
        }

    @Test
    fun aFreshInstallAfterTheSnapshotEndedSaysExpiredNotUnverified() =
        runTest {
            for (at in listOf("2027-03-05T08:00:00-08:00", "2027-04-10T08:00:00-07:00")) {
                val now = parseInstant(at)
                val r = repo(tmp.newFolder(), now, bundle.timetable)
                assertTrue(r.installBundled())
                val main =
                    mainUiState(
                        UiInputs(r.snapshot.value, AppSettings.fresh(), emptyList(), now, "America/Los_Angeles", ClockFormat.H12),
                        BrowseRoute("sf-ferry-building", "alameda-seaplane"),
                    )
                assertEquals(AnswerState.Expired, main.answer!!.state, at)
                assertEquals("Timetable expired", main.answer!!.text.headline)
                assertEquals("Verified timetable ended Sun Feb 28", main.answer!!.text.detail)
            }
        }

    @Test
    fun aSyncWithNoNetworkStillInstallsTheSnapshot() =
        runTest {
            val api = FakeService(offline = true)
            val r = repo(tmp.newFolder(), monday, bundle.timetable, api)
            assertIs<SyncOutcome.Failed>(r.sync())
            assertTrue(api.requests.isNotEmpty())
            assertTrue(r.snapshot.value.hasData)
        }

    @Test
    fun aNewerCacheIsKeptAndAnOlderOneReplaced() =
        runTest {
            fun m(
                version: String,
                published: String,
            ) = WireJson.decodeFromString(Manifest.serializer(), Synthetic.manifest(version, published))
            val bundled = m("syn-2", "2026-12-05T22:00:00-08:00")
            val newer = m("syn-3", "2027-01-02T10:00:00-08:00")
            val older = m("syn-1", "2026-11-01T10:00:00-08:00")
            assertEquals(BundleAction.Install, bundleAction(null, bundled))
            assertEquals(BundleAction.TopUp, bundleAction(bundled, bundled))
            assertEquals(BundleAction.Keep, bundleAction(newer, bundled))
            assertEquals(BundleAction.Install, bundleAction(older, bundled))
            // …unless this same bundle was installed before and the service replaced it.
            assertEquals(BundleAction.Keep, bundleAction(older, bundled, installedBundle = "syn-2"))
            // A different (newer) bundle from an app update still installs over it.
            assertEquals(BundleAction.Install, bundleAction(older, bundled, installedBundle = "syn-0"))

            val keepDir = tmp.newFolder()
            TimetableCache(keepDir).putManifest(Synthetic.manifest("syn-3", "2027-01-02T10:00:00-08:00"), "\"etag\"")
            val kept = repo(keepDir, monday, bundle.timetable)
            assertFalse(kept.installBundled())
            assertEquals(
                "syn-3",
                kept.snapshot.value.manifest!!
                    .schedule.version,
            )

            val oldDir = tmp.newFolder()
            TimetableCache(oldDir).apply {
                putManifest(Synthetic.manifest("syn-1", "2026-11-01T10:00:00-08:00"), "\"etag\"")
                putDay("syn-1", "2026-12-07", Synthetic.day("2026-12-07", "syn-1"))
            }
            val replaced = repo(oldDir, monday, bundle.timetable)
            assertTrue(replaced.installBundled())
            assertEquals(
                "syn-2",
                replaced.snapshot.value.manifest!!
                    .schedule.version,
            )
            assertFalse(File(oldDir, "days/syn-1").exists())
        }
}
