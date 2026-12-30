// The only network code in the app. Apps hit the service to update data;
// every answer is computed on the device. Plain HttpURLConnection, no SDKs.
package dev.whenboat.app.data

import android.util.Log
import dev.whenboat.core.model.TelemetryBatch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL

/** The exact TelemetryBatch wire form: defaults written, absent optionals omitted. */
val TelemetryJson =
    Json {
        encodeDefaults = true
        explicitNulls = false
    }

private const val TAG = "WhenBoatApi"
private const val CONNECT_TIMEOUT_MS = 15_000
private const val READ_TIMEOUT_MS = 20_000
private const val HTTP_OK = 200
private const val HTTP_NOT_MODIFIED = 304
private const val HTTP_BAD_REQUEST = 400
private const val HTTP_NOT_FOUND = 404
private const val HTTP_LAST_SUCCESS = 299
private val HTTP_SUCCESS = HTTP_OK..HTTP_LAST_SUCCESS

sealed interface Fetch {
    data class Ok(
        val body: String,
        val etag: String?,
    ) : Fetch

    data object NotModified : Fetch

    data class NotFound(
        val body: String,
    ) : Fetch

    data class Failed(
        val reason: String,
    ) : Fetch
}

interface WhenBoatApi {
    suspend fun get(
        path: String,
        etag: String? = null,
    ): Fetch

    /** A file's bytes (`/v1/content/`), or null for anything but a 200. */
    suspend fun bytes(path: String): ByteArray? = null

    suspend fun postTelemetry(batch: TelemetryBatch): Boolean

    /** One thing the rider chose to share (`/v1/sharing`). */
    suspend fun postShared(body: String): Boolean = false

    /** A question about a place the rider pinned ([PlaceRouter]). */
    suspend fun travel(
        path: String,
        body: String,
    ): TravelReply = TravelReply.Later()

    /** What a typed address could mean ([PlaceSearch]). */
    suspend fun search(
        path: String,
        body: String,
    ): TravelReply = TravelReply.Later()
}

class HttpWhenBoatApi(
    private val baseUrl: String,
    private val userAgent: String,
) : WhenBoatApi {
    /** Resolves `/v1/...` (as the manifest's links are written) against the API base. */
    fun resolve(path: String): URL = URI(baseUrl.trimEnd('/') + "/").resolve(path.trimStart('/')).toURL()

    private fun open(path: String): HttpURLConnection =
        (resolve(path).openConnection() as HttpURLConnection).apply {
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            setRequestProperty("User-Agent", userAgent)
        }

    override suspend fun get(
        path: String,
        etag: String?,
    ): Fetch =
        withContext(Dispatchers.IO) {
            val conn = open(path)
            try {
                conn.setRequestProperty("Accept", "application/json")
                if (etag != null) conn.setRequestProperty("If-None-Match", etag)
                when (val code = conn.responseCode) {
                    HTTP_OK -> {
                        Fetch.Ok(conn.inputStream.bufferedReader().use { it.readText() }, conn.getHeaderField("ETag"))
                    }

                    HTTP_NOT_MODIFIED -> {
                        Fetch.NotModified
                    }

                    HTTP_NOT_FOUND -> {
                        Fetch.NotFound(
                            conn.errorStream
                                ?.bufferedReader()
                                ?.use { it.readText() }
                                .orEmpty(),
                        )
                    }

                    else -> {
                        Fetch.Failed("HTTP $code")
                    }
                }
            } catch (e: IOException) {
                Fetch.Failed(e.javaClass.simpleName)
            } finally {
                conn.disconnect()
            }
        }

    override suspend fun bytes(path: String): ByteArray? =
        withContext(Dispatchers.IO) {
            val conn = open(path)
            try {
                if (conn.responseCode == HTTP_OK) conn.inputStream.use { it.readBytes() } else null
            } catch (_: IOException) {
                null
            } finally {
                conn.disconnect()
            }
        }

    override suspend fun postTelemetry(batch: TelemetryBatch): Boolean =
        post("/v1/telemetry", TelemetryJson.encodeToString(TelemetryBatch.serializer(), batch))

    override suspend fun postShared(body: String): Boolean = post("/v1/sharing", body)

    /** The point is in the body, never in the address. */
    override suspend fun travel(
        path: String,
        body: String,
    ): TravelReply = ask(path, body)

    /** The text is in the body, never in the address. */
    override suspend fun search(
        path: String,
        body: String,
    ): TravelReply = ask(path, body)

    private suspend fun ask(
        path: String,
        body: String,
    ): TravelReply =
        withContext(Dispatchers.IO) {
            val conn = open(path)
            try {
                conn.send(body)
                when (conn.responseCode) {
                    HTTP_OK -> TravelReply.Ok(conn.inputStream.bufferedReader().use { it.readText() })
                    HTTP_BAD_REQUEST, HTTP_NOT_FOUND -> TravelReply.Refused
                    else -> TravelReply.Later(conn.getHeaderField("Retry-After")?.toLongOrNull())
                }
            } catch (_: IOException) {
                TravelReply.Later()
            } finally {
                conn.disconnect()
            }
        }

    private fun HttpURLConnection.send(body: String) {
        requestMethod = "POST"
        doOutput = true
        setRequestProperty("Content-Type", "application/json")
        outputStream.use { it.write(body.toByteArray()) }
    }

    /** Anonymous counts are best-effort: never retried, never queued. */
    private suspend fun post(
        path: String,
        body: String,
    ): Boolean =
        withContext(Dispatchers.IO) {
            val conn = open(path)
            try {
                conn.send(body)
                conn.responseCode in HTTP_SUCCESS
            } catch (e: IOException) {
                Log.d(TAG, "count not sent: ${e.javaClass.simpleName}")
                false
            } finally {
                conn.disconnect()
            }
        }
}
