package dev.whenboat.app

import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.data.TimetableCache
import dev.whenboat.app.data.TimetableRepository
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.WireJson
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.TelemetryBatch
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue

/** Offline-first sync against a fake service that serves the golden fixture data. */
class TimetableRepositoryTest {
    @get:Rule val tmp = TemporaryFolder()

    private val clock = MutableClock(parseInstant("2026-12-07T16:48:00-08:00"))
    private val boards = WireJson.parseToJsonElement(TestFixtures.text("boards/cases.json")).jsonObject
    private val fixtureDay = boards["days"]!!.jsonObject["2026-12-07"]!!.jsonObject

    private inner class FakeApi : WhenBoatApi {
        var version = "v1"
        var failDaysFrom: String? = null
        val requests = mutableListOf<String>()

        private fun manifest() =
            """
            {"apiVersion":1,"region":"sfbay","name":"San Francisco Bay","timeZone":"America/Los_Angeles",
             "schedule":{"version":"$version","synthetic":true,"source":{"id":"fixture","name":"Fixture","feedVersion":null,"url":null},
                         "coverage":{"start":"2026-11-02","end":"2026-12-12"}},
             "realtime":{"supported":true,"status":"fresh","observedAt":null,"pollSeconds":30},
             "operators":[{"id":"sfbf","name":"SF Bay Ferry","url":"https://example.invalid","attribution":"Fixture data"}],
             "links":{"terminals":"/v1/regions/sfbay/terminals","day":"/v1/regions/sfbay/versions/$version/days/{date}","realtime":"/v1/regions/sfbay/realtime"}}
            """.trimIndent()

        private fun terminals(): String {
            val refs =
                boards["terminals"]!!.jsonArray.joinToString(",") { t ->
                    val o = t.jsonObject
                    """{"id":${o["id"]},"name":${o["name"]},"shortName":${o["shortName"]},"operator":"sfbf",""" +
                        """"destinations":["alameda-seaplane","sf-ferry-building"]}"""
                }
            return """{"apiVersion":1,"region":"sfbay","scheduleVersion":"$version","terminals":[$refs],"retired":[]}"""
        }

        private fun day(date: String) = JsonObject(fixtureDay + ("date" to JsonPrimitive(date))).toString()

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
                    Fetch.Ok(terminals(), tag)
                }

                path.endsWith("/realtime") -> {
                    Fetch.Ok(boards["realtime"].toString(), "\"rt\"")
                }

                "/days/" in path -> {
                    val date = path.substringAfterLast('/')
                    when {
                        failDaysFrom != null && date >= failDaysFrom!! -> Fetch.Failed("HTTP 503")
                        date >= "2026-12-12" -> Fetch.NotFound("""{"error":{"code":"not_covered","message":""}}""")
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
}
