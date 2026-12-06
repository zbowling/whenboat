// The bundled travel table: the JSON inside sfbay-travel.deflate
// (docs/domain/travel-time.md, "Format"). Field names match the published
// file and the TypeScript and Swift readers.
package dev.whenboat.core.model

import kotlinx.serialization.Serializable

/** The only table format this reader understands; any other is refused (no estimate). */
const val TRAVEL_TABLE_API_VERSION = 1

@Serializable
data class TravelLicense(
    val name: String,
    val url: String,
)

@Serializable
data class TravelTable(
    val apiVersion: Int,
    val region: String,
    val version: String,
    val synthetic: Boolean,
    val license: TravelLicense? = null,
    val attribution: String? = null,
    val attributionUrl: String? = null,
    val notice: String? = null,
    val terminals: Map<String, TravelTerminal> = emptyMap(),
)

@Serializable
data class TravelTerminal(
    /** Microdegrees per kilometre, `[lat, lon]`, rounded up by the pipeline. */
    val e6PerKm: List<Long>,
    val dropOffMinutes: Int,
    val parkAndWalkMinutes: Int,
    val approachDelayMinutes: Int,
    val crossingDelayMinutes: Int,
    val walk: TravelLayer,
    val drive: TravelLayer,
)

/**
 * A `rows × cols` grid: cell `(row, col)` covers `[origin + row·step,
 * origin + (row+1)·step)`, row 0 southernmost, col 0 westernmost. `lo` and `hi`
 * are base64, one byte per cell, row-major: walk in units of [unit] metres,
 * drive in minutes; 254 no estimate, 255 no network.
 */
@Serializable
data class TravelLayer(
    val pointsE6: List<List<Long>>,
    val originE6: List<Long>,
    val stepE6: List<Long>,
    val rows: Int,
    val cols: Int,
    val unit: Int,
    val lo: String,
    val hi: String,
)
