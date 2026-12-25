// The travel table (docs/domain/travel-time.md, "Format" and "Where it
// ships"): the region pack's (data/RegionPack.kt), bundled as
// assets/travel/{region}-travel.deflate, raw DEFLATE of UTF-8 JSON. One
// region-wide file, the same bytes for everyone: no request is ever made or
// chosen because of where the rider is. Loaded lazily, only while the switch
// is on, and kept in memory. Without it (missing, unreadable, another format
// version or synthetic) the estimate is off with `noTable`, never an error.
package dev.whenboat.app.here

import dev.whenboat.app.data.RegionContent
import dev.whenboat.app.data.WireJson
import dev.whenboat.core.model.TRAVEL_TABLE_API_VERSION
import dev.whenboat.core.model.TravelTable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** Where a table comes from: the region pack, or (debug demo only) a synthetic one. */
fun interface TravelTableSource {
    /** The table, or null when there is none this build can read. */
    suspend fun table(): TravelTable?
}

/**
 * Parses a table's JSON; null for anything unreadable or with an `apiVersion`
 * this reader doesn't know (the engine refuses those too).
 */
fun parseTravelTable(json: String): TravelTable? =
    runCatching { WireJson.decodeFromString(TravelTable.serializer(), json) }.getOrNull()?.takeIf { t ->
        // A malformed bike layer refuses the whole table, as on the web and Apple.
        t.apiVersion == TRAVEL_TABLE_API_VERSION && t.terminals.values.all { it.bikeWellFormed }
    }

/** The region pack's table, read once on first use (off the main thread) and kept in memory for the process. */
class RegionTravelTable(
    private val content: suspend () -> RegionContent?,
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
     * The table, read now and not kept: for the driver defaults
     * (data/DriverDefaults.kt), which keep a few numbers a terminal and let
     * the grids go, so the table itself stays in memory only while the switch
     * is on.
     */
    suspend fun readOnce(): TravelTable? = withContext(Dispatchers.IO) { content()?.travel() }
}
