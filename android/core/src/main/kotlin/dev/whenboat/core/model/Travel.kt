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
    /** The terminal's boarding-line windows (travel-time.md "Driver defaults"), which give the line note; none when absent. */
    val line: List<LineWindow> = emptyList(),
    /**
     * Dismount and wheel the bike to the bike line (travel-time.md "Bike", B1).
     * Present exactly when [bike] is; a table built before bike has neither.
     */
    val bikeBoardingMinutes: Int? = null,
    val walk: TravelLayer,
    val drive: TravelLayer,
    /** The optional bike layer (minutes); absent in a table built before bike, where bike is `noTable`. */
    val bike: TravelLayer? = null,
) {
    /**
     * The bike layer comes with its boarding minutes or not at all, and in
     * minutes (unit 1). A table with a terminal that breaks this is refused
     * whole, as the web's `parseTravelTable` and Swift's decoder refuse it.
     */
    val bikeWellFormed: Boolean
        get() =
            (bike == null) == (bikeBoardingMinutes == null) &&
                (bikeBoardingMinutes ?: 0) >= 0 &&
                (bike?.unit ?: 1) == 1
}

/**
 * One window of a terminal's boarding line: a sailing whose scheduled
 * departure falls on one of [days] (ISO weekdays, Monday = 1) from [from] to
 * [to] (terminal-local `HH:MM`, both inclusive) gets the engine's line note.
 * [minutes] is the table's figure; no leave-by adds it.
 */
@Serializable
data class LineWindow(
    val minutes: Int,
    val days: List<Int>,
    val from: String,
    val to: String,
)

/**
 * A `rows × cols` grid: cell `(row, col)` covers `[origin + row·step,
 * origin + (row+1)·step)`, row 0 southernmost, col 0 westernmost. `lo` and `hi`
 * are base64, one byte per cell, row-major: walk in units of [unit] metres,
 * drive and bike in minutes; 254 no estimate, 255 no network.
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
