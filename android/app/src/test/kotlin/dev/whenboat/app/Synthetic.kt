package dev.whenboat.app

import dev.whenboat.app.data.BundledTimetable
import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.WireJson
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.TelemetryBatch
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.zip.Deflater
import java.util.zip.DeflaterOutputStream

/**
 * Synthetic timetables for tests that need fixed dates: the golden fixture's
 * terminals and its Mon 2026-12-07 day (moved to any date), under any schedule
 * version, served by a fake API or packed into a bundle exactly like the
 * shipped one (raw DEFLATE of {apiVersion, region, generatedAt, manifest, terminals, days}).
 * Tests that check the shipped asset itself read its sidecar instead.
 */
object Synthetic {
    private val boards = WireJson.parseToJsonElement(TestFixtures.text("boards/cases.json")).jsonObject
    private val fixtureDay = boards["days"]!!.jsonObject["2026-12-07"]!!.jsonObject.toString()
    private val fixtureVersion = WireJson.decodeFromString(DayFile.serializer(), fixtureDay).schedule.version
    val realtimeJson: String = boards["realtime"].toString()

    fun manifest(
        version: String,
        publishedAt: String? = null,
        coverageStart: String = "2026-11-02",
        coverageEnd: String = "2027-03-01",
        realtime: Boolean = false,
    ): String {
        val published = publishedAt?.let { ""","publishedAt":"$it"""" }.orEmpty()
        val rt =
            if (realtime) {
                """{"supported":true,"status":"fresh","observedAt":null,"pollSeconds":30}"""
            } else {
                """{"supported":false,"status":"none","observedAt":null}"""
            }
        return """{"apiVersion":1,"region":"sfbay","name":"San Francisco Bay","timeZone":"America/Los_Angeles",""" +
            """"schedule":{"version":"$version","synthetic":true,""" +
            """"source":{"id":"fixture","name":"Fixture","feedVersion":null,"url":null},""" +
            """"coverage":{"start":"$coverageStart","end":"$coverageEnd"}$published},""" +
            """"realtime":$rt,""" +
            """"operators":[{"id":"sfbf","name":"SF Bay Ferry","url":"https://example.invalid","attribution":"Fixture data"}],""" +
            """"links":{"terminals":"/v1/regions/sfbay/terminals",""" +
            """"day":"/v1/regions/sfbay/versions/$version/days/{date}","realtime":"/v1/regions/sfbay/realtime"}}"""
    }

    /** [retired] is the catalog's `retired` list as JSON objects (`{"id":"…","replacedBy":"…"}`). */
    fun terminals(
        version: String,
        retired: String = "",
    ): String {
        val refs =
            boards["terminals"]!!.jsonArray.joinToString(",") { t ->
                val o = t.jsonObject
                """{"id":${o["id"]},"name":${o["name"]},"shortName":${o["shortName"]},"operator":"sfbf",""" +
                    """"destinations":["alameda-seaplane","sf-ferry-building"]}"""
            }
        return """{"apiVersion":1,"region":"sfbay","scheduleVersion":"$version","terminals":[$refs],"retired":[$retired]}"""
    }

    /** The fixture's Monday, moved to [date] (every timestamp moves with it), as [version]'s file. */
    fun day(
        date: String,
        version: String,
    ): String = fixtureDay.replace("2026-12-07", date).replace(fixtureVersion, version)

    fun dates(
        start: String,
        endExclusive: String,
    ): List<String> = generateSequence(start) { addDays(it, 1) }.takeWhile { it < endExclusive }.toList()

    /** Bundle bytes, exactly the shipped format. */
    fun bundleBytes(
        version: String,
        publishedAt: String,
        days: List<String>,
        coverageStart: String = days.first(),
        coverageEnd: String = addDays(days.last(), 1),
    ): ByteArray {
        val doc =
            """{"apiVersion":1,"region":"sfbay","generatedAt":"$publishedAt",""" +
                """"manifest":${manifest(version, publishedAt, coverageStart, coverageEnd)},""" +
                """"terminals":${terminals(version)},""" +
                """"days":{${days.joinToString(",") { "\"$it\":${day(it, version)}" }}}}"""
        val out = ByteArrayOutputStream()
        DeflaterOutputStream(out, Deflater(Deflater.BEST_COMPRESSION, true)).use { it.write(doc.toByteArray()) }
        return out.toByteArray()
    }

    /** A bundle that counts how many compressed bytes the app actually read. */
    class Bundle(
        val bytes: ByteArray,
    ) {
        var bytesRead = 0
            private set

        val timetable =
            BundledTimetable("sfbay") {
                object : ByteArrayInputStream(bytes) {
                    override fun read(
                        b: ByteArray,
                        off: Int,
                        len: Int,
                    ): Int = super.read(b, off, len).also { if (it > 0) bytesRead += it }
                }
            }
    }

    fun bundle(
        version: String,
        publishedAt: String,
        days: List<String>,
        coverageStart: String = days.first(),
        coverageEnd: String = addDays(days.last(), 1),
    ) = Bundle(bundleBytes(version, publishedAt, days, coverageStart, coverageEnd))
}

/** A fake service: one schedule version, every day file inside coverage, realtime when the manifest says so. */
class FakeService(
    var version: String = "svc-1",
    var publishedAt: String? = null,
    var coverageEnd: String = "2027-03-01",
    var realtime: Boolean = false,
    var offline: Boolean = false,
    /** The catalog's `retired` entries, as JSON objects. */
    var retired: String = "",
) : WhenBoatApi {
    /** Covered days it has no file for. */
    var missingDays: Set<String> = emptySet()

    /** The seconds it asks to be left alone for while [offline]. */
    var retryAfter: Long? = null
    val requests = mutableListOf<String>()
    val telemetry = mutableListOf<TelemetryBatch>()

    /** Suspends every request until completed (to hold a sync open). */
    var gate: kotlinx.coroutines.CompletableDeferred<Unit>? = null

    /** Completed with the path of the first request that reaches [gate]. */
    var arrived: kotlinx.coroutines.CompletableDeferred<String>? = null

    override suspend fun get(
        path: String,
        etag: String?,
    ): Fetch {
        arrived?.complete(path)
        gate?.await()
        requests += "$path${etag?.let { " If-None-Match=$it" }.orEmpty()}"
        if (offline) return Fetch.Failed("offline", retryAfter)
        val tag = "\"$version\""
        return when {
            path.endsWith("/manifest") -> {
                val body = Synthetic.manifest(version, publishedAt, coverageEnd = coverageEnd, realtime = realtime)
                if (etag == tag) Fetch.NotModified else Fetch.Ok(body, tag)
            }

            path.endsWith("/terminals") -> {
                Fetch.Ok(Synthetic.terminals(version, retired), tag)
            }

            path.endsWith("/realtime") -> {
                Fetch.Ok(Synthetic.realtimeJson, "\"rt\"")
            }

            "/days/" in path -> {
                val date = path.substringAfterLast('/')
                if (date >= coverageEnd || date in missingDays) {
                    Fetch.NotFound("""{"error":{"code":"not_covered","message":""}}""")
                } else {
                    Fetch.Ok(Synthetic.day(date, version), "\"$date\"")
                }
            }

            else -> {
                Fetch.NotFound("")
            }
        }
    }

    /** The bodies posted to `/v1/sharing`. */
    val shared = mutableListOf<String>()

    override suspend fun postTelemetry(batch: TelemetryBatch): Boolean {
        if (offline) return false
        telemetry += batch
        return true
    }

    override suspend fun postShared(body: String): Boolean {
        shared += body
        return !offline
    }

    fun daysRequested() = requests.count { "/days/" in it }

    fun realtimeRequested() = requests.count { it.contains("/realtime") }
}
