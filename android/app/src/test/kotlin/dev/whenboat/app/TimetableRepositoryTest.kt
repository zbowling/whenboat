package dev.whenboat.app

import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.SyncFailure
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.data.TimetableCache
import dev.whenboat.app.data.TimetableRepository
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.WireJson
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.RealtimeStatus
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.TelemetryBatch
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Offline-first sync against a fake service that serves the golden fixture data. */
class TimetableRepositoryTest {
    @get:Rule val tmp = TemporaryFolder()

    private val clock = MutableClock(parseInstant("2026-12-07T16:48:00-08:00"))
    private val boards = WireJson.parseToJsonElement(TestFixtures.text("boards/cases.json")).jsonObject
    private val fixtureDay = boards["days"]!!.jsonObject["2026-12-07"]!!.jsonObject

    private inner class FakeApi : WhenBoatApi {
        var version = "v1"
        var pollSeconds: Int? = 30
        var failDaysFrom: String? = null

        /** The manifest's `realtime.supported`, and more of its links as JSON. */
        var supported = true
        var trips = ""
        private val realtimePath get() = if (supported) "/realtime" else "/trips"
        private val poll get() = pollSeconds?.let { ""","pollSeconds":$it""" }.orEmpty()

        /** A covered day the service has no file for. */
        var missingDay: String? = null

        /** A day whose file has a time that isn't one. */
        var unreadableDay: String? = null

        /** The realtime document as the service sends it. */
        var realtime = boards["realtime"].toString()

        /** A day whose file is another region's. */
        var strayDay: String? = null

        /** The seconds a 503 asks to be left alone for. */
        var retryAfter: Long? = null

        /** The catalog's own version when the service published again between the manifest and catalog requests. */
        var terminalsVersion: String? = null

        /** A 304 for the catalog (a cache in between), so nothing is stored for the manifest's version. */
        var terminalsNotModified = false
        val requests = mutableListOf<String>()

        private fun manifest() =
            """
            {"apiVersion":1,"region":"sfbay","name":"San Francisco Bay","timeZone":"America/Los_Angeles",
             "schedule":{"version":"$version","synthetic":true,"source":{"id":"fixture","name":"Fixture","feedVersion":null,"url":null},
                         "coverage":{"start":"2026-11-02","end":"2026-12-12"}},
             "realtime":{"supported":$supported,"status":"fresh","observedAt":null$poll},
             "operators":[{"id":"sfbf","name":"SF Bay Ferry","url":"https://example.invalid","attribution":"Fixture data"}],
             "links":{"terminals":"/v1/regions/sfbay/terminals","day":"/v1/regions/sfbay/versions/$version/days/{date}","realtime":"/v1/regions/sfbay/realtime"$trips}}
            """.trimIndent()

        private fun terminals(): String {
            val refs =
                boards["terminals"]!!.jsonArray.joinToString(",") { t ->
                    val o = t.jsonObject
                    """{"id":${o["id"]},"name":${o["name"]},"shortName":${o["shortName"]},"operator":"sfbf",""" +
                        """"destinations":["alameda-seaplane","sf-ferry-building"]}"""
                }
            val published = terminalsVersion ?: version
            return """{"apiVersion":1,"region":"sfbay","scheduleVersion":"$published","terminals":[$refs],"retired":[]}"""
        }

        /** The fixture's day as this version's file for [date]. */
        private fun day(date: String): String {
            val schedule = JsonObject(fixtureDay["schedule"]!!.jsonObject + ("version" to JsonPrimitive(version)))
            val stray = if (date == strayDay) mapOf("region" to JsonPrimitive("elsewhere")) else emptyMap()
            val file = JsonObject(fixtureDay + mapOf("date" to JsonPrimitive(date), "schedule" to schedule) + stray).toString()
            return if (date == unreadableDay) file.replaceFirst(Regex(""""departure":"[^"]+""""), """"departure":"soon"""") else file
        }

        override suspend fun get(
            path: String,
            etag: String?,
        ): Fetch {
            requests += "$path${etag?.let { " If-None-Match=$it" }.orEmpty()}"
            val tag = "\"$version\""
            return when {
                path.endsWith("/manifest") -> {
                    if (etag == tag) Fetch.NotModified else Fetch.Ok(manifest(), tag)
                }

                path.endsWith("/terminals") -> {
                    if (terminalsNotModified) Fetch.NotModified else Fetch.Ok(terminals(), tag)
                }

                path.endsWith(realtimePath) -> {
                    Fetch.Ok(realtime, "\"rt\"")
                }

                "/days/" in path -> {
                    val date = path.substringAfterLast('/')
                    when {
                        failDaysFrom != null && date >= failDaysFrom!! -> Fetch.Failed("HTTP 503", retryAfter)
                        date == missingDay || date >= "2026-12-12" -> Fetch.NotFound("""{"error":{"code":"not_covered","message":""}}""")
                        else -> Fetch.Ok(day(date), "\"$date\"")
                    }
                }

                else -> {
                    Fetch.NotFound("")
                }
            }
        }

        override suspend fun postTelemetry(batch: TelemetryBatch) = true
    }

    private val api = FakeApi()

    private fun repo() = TimetableRepository(TimetableCache(tmp.root.resolve("timetable")), api, clock, "sfbay")

    private fun catalogsOnDisk() =
        tmp.root
            .resolve("timetable/catalogs")
            .list()
            .orEmpty()
            .sorted()

    /** The manifest, catalog and days in memory and after reopening the cache are all [version]'s. */
    private suspend fun assertOneVersion(
        r: TimetableRepository,
        version: String,
    ) {
        for (snap in listOf(r.snapshot.value, repo().also { it.load() }.snapshot.value)) {
            assertEquals(version, snap.manifest!!.schedule.version)
            assertEquals(version, snap.catalog!!.scheduleVersion)
            assertEquals(6, snap.days.size)
        }
    }

    @Test
    fun firstSyncDownloadsTheContiguousRangeInsideCoverage() =
        runTest {
            val r = repo()
            assertEquals(SyncOutcome.Updated, r.sync())
            val snap = r.snapshot.value
            // Yesterday through the coverage end (exclusive 12-12): 12-06 .. 12-11.
            assertEquals((6..11).map { "2026-12-%02d".format(it) }, snap.days.keys.sorted())
            assertEquals("v1", snap.manifest!!.schedule.version)
            assertTrue(snap.mainBoard("sf-ferry-building", "alameda-seaplane", clock.instant())!!.sailings.isNotEmpty())
        }

    @Test
    fun aSecondSyncRevalidatesWithEtagsAndFetchesNothingNew() =
        runTest {
            val r = repo()
            r.sync()
            api.requests.clear()
            assertEquals(SyncOutcome.Unchanged, r.sync())
            assertEquals(listOf("/v1/regions/sfbay/manifest If-None-Match=\"v1\""), api.requests)
        }

    @Test
    fun aNewScheduleVersionReplacesCatalogAndDaysAndPrunesTheOldOnes() =
        runTest {
            val r = repo()
            r.sync()
            api.version = "v2"
            assertEquals(SyncOutcome.Updated, r.sync())
            assertEquals(
                "v2",
                r.snapshot.value.catalog!!
                    .scheduleVersion,
            )
            assertEquals(
                listOf("v2"),
                tmp.root
                    .resolve("timetable/days")
                    .list()!!
                    .toList(),
            )
            // The old version's catalog goes with its days.
            assertEquals(listOf("v2.json"), catalogsOnDisk())
        }

    @Test
    fun aFailedSyncKeepsTheLastGoodData() =
        runTest {
            val r = repo()
            r.sync()
            api.version = "v2"
            api.failDaysFrom = "2026-12-01" // nothing of v2 downloads
            assertIs<SyncOutcome.Failed>(r.sync())
            // The v1 manifest and its days stay in place: still offline-usable.
            assertEquals(
                "v1",
                r.snapshot.value.manifest!!
                    .schedule.version,
            )
            assertEquals(6, r.snapshot.value.days.size)
            assertTrue(
                r.snapshot.value.lastSyncError!!
                    .contains("503"),
            )
        }

    /** The coverage promised the day: the days that came are kept, and the day is asked for again. */
    @Test
    fun aCoveredDayTheServiceLacksIsAFailedSync() =
        runTest {
            api.missingDay = "2026-12-10"
            val r = repo()
            assertIs<SyncOutcome.Failed>(r.sync())
            val snap = r.snapshot.value
            assertEquals((6..9).map { "2026-12-%02d".format(it) }, snap.days.keys.sorted())
            assertEquals("v1", snap.manifest!!.schedule.version)
            assertEquals("day not found", snap.lastSyncError)
            assertNull(snap.lastSyncAt, "no sync has worked")
            api.requests.clear()
            api.missingDay = null
            assertEquals(SyncOutcome.Updated, r.sync())
            assertEquals(
                listOf("10", "11").map { "/v1/regions/sfbay/versions/v1/days/2026-12-$it" },
                api.requests.filter { "/days/" in it },
            )
            assertEquals(clock.instant(), r.snapshot.value.lastSyncAt)
            assertNull(r.snapshot.value.lastSyncError)
        }

    /** A time nothing can read: the file is refused, the days before it are kept, and it is asked for again. */
    @Test
    fun aDayWhoseTimesCantBeReadIsRefused() =
        runTest {
            api.unreadableDay = "2026-12-10"
            val r = repo()
            assertIs<SyncOutcome.Failed>(r.sync())
            assertEquals(
                (6..9).map { "2026-12-%02d".format(it) },
                r.snapshot.value.days.keys
                    .sorted(),
            )
            assertEquals("day unreadable", r.snapshot.value.lastSyncError)
            api.unreadableDay = null
            assertEquals(SyncOutcome.Updated, r.sync())
        }

    /** Another region's file for today: the new version waits, and today is asked for until the right file comes. */
    @Test
    fun aDayOfAnotherRegionIsRefused() =
        runTest {
            val r = repo()
            assertEquals(SyncOutcome.Updated, r.sync())
            api.version = "v2"
            api.strayDay = "2026-12-07"
            assertIs<SyncOutcome.Failed>(r.sync())
            assertOneVersion(r, "v1")
            api.strayDay = null
            assertEquals(SyncOutcome.Updated, r.sync())
            assertOneVersion(r, "v2")
        }

    /** An earlier build's interrupted download left a day that can't be used: it is asked for before the new version answers. */
    @Test
    fun aDayLeftByAnInterruptedDownloadIsChecked() =
        runTest {
            val r = repo()
            r.sync()
            val days = tmp.root.resolve("timetable/days")
            val left = days.resolve("v2/2026-12-07.json").also { it.parentFile!!.mkdirs() }
            left.writeText(
                days
                    .resolve("v1/2026-12-07.json")
                    .readText()
                    .replace(""""v1"""", """"v2"""")
                    .replaceFirst(Regex(""""departure":"[^"]+""""), """"departure":"soon""""),
            )
            api.version = "v2"
            assertEquals(SyncOutcome.Updated, r.sync())
            assertEquals(
                "v2",
                r.snapshot.value.manifest!!
                    .schedule.version,
            )
            assertEquals(6, r.snapshot.value.days.size)
        }

    /** A file saved before syncs refused it: it is dropped when it is read back, and the next sync brings a good one. */
    @Test
    fun aSavedDayWhoseTimesCantBeReadIsAskedForAgain() =
        runTest {
            repo().sync()
            val saved = tmp.root.resolve("timetable/days/v1/2026-12-07.json")
            saved.writeText(saved.readText().replace(Regex(""""departure":"[^"]+""""), """"departure":"soon""""))
            val r = repo()
            r.load()
            assertNull(r.snapshot.value.days["2026-12-07"])
            assertNull(
                repo()
                    .also { it.load() }
                    .snapshot.value.lastSyncAt,
                "the app syncs when it next opens",
            )
            val board = r.snapshot.value.board("sf-ferry-building", "alameda-seaplane", DateWindow("2026-12-07", 1), clock.instant())!!
            assertTrue(board.sailings.isEmpty())
            assertEquals(SyncOutcome.Updated, r.sync())
            assertOneVersion(r, "v1")
        }

    /** Last night's boats are gone from the service, today's aren't. */
    @Test
    fun withoutYesterdaysFileTodaysStillComes() =
        runTest {
            api.missingDay = "2026-12-06"
            val r = repo()
            assertIs<SyncOutcome.Failed>(r.sync())
            assertEquals(
                (7..11).map { "2026-12-%02d".format(it) },
                r.snapshot.value.days.keys
                    .sorted(),
            )
        }

    @Test
    fun aNewVersionWithoutTodaysFileLeavesTheOldOneInUse() =
        runTest {
            val r = repo()
            r.sync()
            val worked = r.snapshot.value.lastSyncAt
            clock.advance(Duration.ofHours(4))
            api.version = "v2"
            api.missingDay = "2026-12-07"
            assertIs<SyncOutcome.Failed>(r.sync())
            assertOneVersion(r, "v1")
            assertEquals(worked, r.snapshot.value.lastSyncAt, "the last good sync")
        }

    @Test
    fun failuresAreCountedUntilASyncWorks() =
        runTest {
            val r = repo()
            assertNull(r.failure.value)
            api.failDaysFrom = "2026-12-01"
            r.sync()
            assertEquals(SyncFailure(1), r.failure.value)
            api.retryAfter = 300
            r.sync()
            assertEquals(SyncFailure(2, retryAfterSeconds = 300), r.failure.value)
            // The app starts again: the saved failure still stands.
            assertEquals(SyncFailure(1), repo().also { it.load() }.failure.value)
            api.failDaysFrom = null
            r.sync()
            assertNull(r.failure.value)
        }

    @Test
    fun aFailedUpdateNeverPairsTheNewCatalogWithTheOldTimetable() =
        runTest {
            repo().sync()
            api.version = "v2"
            api.failDaysFrom = "2026-12-01" // the v2 catalog downloads, then every v2 day fails
            val r = repo()
            assertIs<SyncOutcome.Failed>(r.sync())
            // The manifest, days and catalog stay one version, in memory and after reopening the cache.
            for (snap in listOf(r.snapshot.value, repo().also { it.load() }.snapshot.value)) {
                assertEquals("v1", snap.manifest!!.schedule.version)
                assertEquals("v1", snap.catalog!!.scheduleVersion)
                assertEquals(6, snap.days.size)
            }
            // A later sync that gets v2's days commits v2's catalog with them.
            api.failDaysFrom = null
            assertEquals(SyncOutcome.Updated, r.sync())
            assertEquals(
                "v2",
                r.snapshot.value.catalog!!
                    .scheduleVersion,
            )
            assertEquals(
                "v2",
                repo()
                    .also { it.load() }
                    .snapshot.value.catalog!!
                    .scheduleVersion,
            )
            assertEquals(listOf("v2.json"), catalogsOnDisk())
        }

    /** A new version is used once its catalog and today's file are in; the days that failed come with a later sync. */
    @Test
    fun aNewVersionIsUsedOnceItsCatalogAndTodayAreIn() =
        runTest {
            repo().sync()
            api.version = "v2"
            api.failDaysFrom = "2026-12-10" // today and the next three download, the rest fail
            val r = repo()
            assertIs<SyncOutcome.Failed>(r.sync())
            val got = listOf("2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09")
            for (snap in listOf(r.snapshot.value, repo().also { it.load() }.snapshot.value)) {
                assertEquals("v2", snap.manifest!!.schedule.version)
                assertEquals("v2", snap.catalog!!.scheduleVersion)
                assertEquals(got, snap.days.keys.sorted())
            }
            assertNotNull(r.snapshot.value.lastSyncError)

            api.failDaysFrom = null
            api.requests.clear()
            r.sync()
            val asked = api.requests.filter { "/days/" in it }.map { it.substringAfterLast('/') }
            assertEquals(listOf("2026-12-10", "2026-12-11"), asked.filter { "If-None-Match" !in it }.sorted())
            assertEquals(6, r.snapshot.value.days.size)
            assertNull(r.snapshot.value.lastSyncError)
        }

    @Test
    fun aManifestIsNeverCommittedWithoutItsOwnCatalogOnDisk() =
        runTest {
            repo().sync()
            api.version = "v2"
            api.terminalsNotModified = true // every v2 day downloads, but no v2 catalog is stored
            val r = repo()
            r.sync()
            // Committing v2 would leave it with no catalog at all (and prune v1's): route selection would lose every dock.
            assertOneVersion(r, "v1")
            assertEquals(listOf("v1.json"), catalogsOnDisk())
            // Once the catalog arrives, v2 commits with it.
            api.terminalsNotModified = false
            assertEquals(SyncOutcome.Updated, r.sync())
            assertOneVersion(r, "v2")
        }

    @Test
    fun aCatalogOfAnotherVersionIsRefusedAndNeverStored() =
        runTest {
            repo().sync()
            api.version = "v2"
            api.terminalsVersion = "v3" // published again between the manifest and the catalog request
            val r = repo()
            val outcome = r.sync()
            assertIs<SyncOutcome.Failed>(outcome)
            assertEquals("terminals for another version", outcome.reason)
            assertOneVersion(r, "v1")
            assertEquals(listOf("v1.json"), catalogsOnDisk())
            // The next sync gets a matching pair and commits it.
            api.terminalsVersion = null
            assertEquals(SyncOutcome.Updated, r.sync())
            assertOneVersion(r, "v2")
            assertEquals(listOf("v2.json"), catalogsOnDisk())
        }

    /** `links.trips` (REALTIME_TRIPS `credited`): read instead of `/realtime`, though the manifest says none is supported. */
    @Test
    fun creditedTripsAreReadThoughRealtimeIsOff() =
        runTest {
            api.supported = false
            val r = repo()
            r.sync()
            assertEquals(null, r.realtimePollSeconds())
            api.trips = ""","trips":"/v1/regions/sfbay/trips""""
            api.version = "v2"
            r.sync()
            assertEquals(30L, r.realtimePollSeconds())
            assertTrue(r.refreshRealtime())
        }

    @Test
    fun realtimeIsStoredAndPacedByTheManifest() =
        runTest {
            val r = repo()
            r.sync()
            assertEquals(30L, r.realtimePollSeconds())
            assertTrue(r.refreshRealtime())
            assertEquals(
                "fresh",
                r.snapshot.value.realtime!!
                    .status.name
                    .lowercase(),
            )
        }

    /** Live times nothing can read: the boats still answer, now and when the saved copy is opened again. */
    @Test
    fun realtimeTimesThatCantBeReadLeaveTheTimetable() =
        runTest {
            api.realtime = api.realtime.replace(Regex(""""(observedAt|predictedDeparture)":"[^"]+""""), """"$1":"soon"""")
            val r = repo()
            r.sync()
            assertTrue(r.refreshRealtime())
            for (snap in listOf(r.snapshot.value, repo().also { it.load() }.snapshot.value)) {
                val now = clock.instant()
                val board = snap.board("sf-ferry-building", "alameda-seaplane", DateWindow("2026-12-07", 1), now)!!
                assertEquals(RealtimeStatus.None, board.realtime.status)
                assertEquals(listOf("A4"), board.sailings.filter { it.status == SailingStatus.Cancelled }.map { it.tripId })
                assertEquals("Leave here in 12 min", computeAnswer(board, now, Plan(15, 5), board.timeZone, ClockFormat.H12).text.headline)
            }
        }

    /** The manifest's pace, never faster than 15 seconds, and a minute when it names none. */
    @Test
    fun realtimeIsReadAtTheManifestsPace() =
        runTest {
            for ((says, waits) in listOf(10 to 15L, 20 to 20L, 30 to 30L, null to 60L)) {
                api.pollSeconds = says
                // A new version, so the manifest isn't a 304.
                api.version = "pace-$says"
                val r = repo()
                r.sync()
                assertEquals(waits, r.realtimePollSeconds(), "pollSeconds $says")
            }
        }
}
