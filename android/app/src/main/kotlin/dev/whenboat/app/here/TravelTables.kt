// The bundled travel table (docs/domain/travel-time.md, "Format" and "Where
// it ships"): assets/travel/{region}-travel.deflate, raw DEFLATE (RFC 1951, no
// zlib or gzip header) of UTF-8 JSON, the same format and inflater as the
// bundled timetable. One region-wide file, the same bytes for everyone: no
// request is ever made or chosen because of where the rider is. Loaded lazily,
// only while the switch is on, and kept in memory. Without it (not shipped
// yet, unreadable, another format version, not the file its sidecar
// describes, or synthetic) the estimate is off with `noTable`, never an error.
package dev.whenboat.app.here

import android.content.Context
import dev.whenboat.app.data.WireJson
import dev.whenboat.core.model.TRAVEL_TABLE_API_VERSION
import dev.whenboat.core.model.TravelTable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.io.SequenceInputStream
import java.security.MessageDigest
import java.util.zip.Inflater
import java.util.zip.InflaterInputStream

/** Where a table comes from: the APK's assets, or (debug demo only) a synthetic one. */
fun interface TravelTableSource {
    /** The table, or null when there is none this build can read. */
    suspend fun table(): TravelTable?
}

/**
 * Inflates and parses a table; null for anything unreadable or with an
 * `apiVersion` this reader doesn't know (the engine refuses those too).
 */
fun decodeTravelTable(deflated: InputStream): TravelTable? =
    runCatching {
        // Inflater(nowrap = true) may need one extra byte after the stream ends (see its javadoc).
        val padded = SequenceInputStream(deflated, ByteArrayInputStream(byteArrayOf(0)))
        val text = InflaterInputStream(padded, Inflater(true)).use { it.readBytes().decodeToString() }
        WireJson.decodeFromString(TravelTable.serializer(), text)
    }.getOrNull()?.takeIf { t ->
        // A malformed bike layer refuses the whole table, as on the web and Apple.
        t.apiVersion == TRAVEL_TABLE_API_VERSION && t.terminals.values.all { it.bikeWellFormed }
    }

/** What the sidecar (`{region}-travel.json`) says about the `.deflate` beside it: its version, SHA-256 and size. */
private class TravelSidecar(
    val version: String,
    val sha256: String,
    val bytes: Long,
) {
    companion object {
        fun parse(json: String): TravelSidecar? =
            runCatching {
                val o = WireJson.parseToJsonElement(json).jsonObject
                val deflate =
                    o
                        .getValue("files")
                        .jsonObject
                        .getValue("deflate")
                        .jsonObject
                TravelSidecar(
                    o.getValue("version").jsonPrimitive.content,
                    deflate.getValue("sha256").jsonPrimitive.content,
                    deflate.getValue("bytes").jsonPrimitive.long,
                )
            }.getOrNull()
    }
}

/**
 * The bundled table, if it is the one its sidecar describes (same SHA-256,
 * size and version) and not synthetic: production never shows synthetic
 * travel times (invariant 6; the demo has its own, labelled). Anything else
 * is no table, so the estimate is off (`noTable`).
 */
fun checkedTravelTable(
    deflated: ByteArray,
    sidecarJson: String?,
): TravelTable? {
    val sidecar = sidecarJson?.let(TravelSidecar::parse)
    val digest = MessageDigest.getInstance("SHA-256").digest(deflated).joinToString("") { "%02x".format(it) }
    val matches = sidecar != null && sidecar.sha256 == digest && sidecar.bytes == deflated.size.toLong()
    return decodeTravelTable(ByteArrayInputStream(deflated))?.takeIf { matches && !it.synthetic && it.version == sidecar.version }
}

/** The bundled file, read once on first use (off the main thread) and kept in memory for the process. */
class BundledTravelTable(
    private val open: (String) -> InputStream?,
    private val region: String,
) : TravelTableSource {
    private val lock = Mutex()
    private var read = false
    private var cached: TravelTable? = null

    override suspend fun table(): TravelTable? =
        lock.withLock {
            if (!read) {
                cached = readOnce()
                read = true
            }
            cached
        }

    /**
     * The checked table, read now and not kept: for the driver defaults
     * (data/DriverDefaults.kt), which keep a few numbers a terminal and let
     * the grids go, so the table itself stays in memory only while the switch
     * is on.
     */
    suspend fun readOnce(): TravelTable? =
        withContext(Dispatchers.IO) {
            val deflated = runCatching { open(assetPath(region))?.use { it.readBytes() } }.getOrNull()
            val sidecar = runCatching { open(sidecarPath(region))?.use { it.readBytes().decodeToString() } }.getOrNull()
            deflated?.let { checkedTravelTable(it, sidecar) }
        }

    companion object {
        fun assetPath(region: String) = "travel/$region-travel.deflate"

        fun sidecarPath(region: String) = "travel/$region-travel.json"

        fun fromAssets(
            context: Context,
            region: String,
        ) = BundledTravelTable({ context.assets.open(it) }, region)
    }
}
