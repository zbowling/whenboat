// Driver defaults (docs/domain/travel-time.md, "Driver defaults"): each
// terminal's usual park-and-walk minutes and its boarding-line windows, as the bundled travel table lists them. These are
// the table's small per-terminal numbers, the same for every rider, and say
// nothing about where anyone is: every surface that plans (the app, the
// widget, the tile, the heads-up) reads them whether or not `Estimate from my
// location` is on, so a typed drive answers the same everywhere. The table's
// grids stay with location (here/TravelTables.kt): they load only while the
// switch is on. Without a table there are simply no defaults, and every plan
// is the typed one.
//
// The same read keeps each terminal's access points (the table's three
// `pointsE6` lists: the gates, the drive drop-off, the bike points) for the
// main screen's directions button (docs/design/directions.md): public
// coordinates of the terminal, the same for everyone, never the rider's.
package dev.whenboat.app.data

import dev.whenboat.core.engine.DirectionsLayers
import dev.whenboat.core.engine.DirectionsPoint
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlanLine
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.estimates
import dev.whenboat.core.engine.planLine
import dev.whenboat.core.model.LineWindow
import dev.whenboat.core.model.TravelLayer
import dev.whenboat.core.model.TravelTable
import dev.whenboat.core.model.TravelTerminal
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** One terminal's driver numbers. */
data class TerminalDefaults(
    /** The usual minutes to park and walk to the gate. */
    val parkAndWalkMinutes: Int,
    /** The boarding-line windows; empty when the terminal has none. */
    val line: List<LineWindow> = emptyList(),
    /** The terminal's access points, for directions (docs/design/directions.md, The destination); null: none. */
    val points: DirectionsLayers? = null,
    /** The ways the table can time a trip to the terminal in. */
    val ways: Set<TravelMode> = emptySet(),
)

data class DriverDefaults(
    val terminals: Map<String, TerminalDefaults> = emptyMap(),
    /** The table these came from (`tt-…`); null without one. */
    val version: String? = null,
) {
    /** The terminal's usual park-and-walk minutes; null when the table doesn't list it. */
    fun parking(terminal: String): Int? = terminals[terminal]?.parkAndWalkMinutes

    /**
     * The terminal's usual parking as a commute editor may use it, or null.
     * Only a terminal whose driver defaults were approved counts: one that
     * lists a boarding line (Alameda Seaplane alone). Every other terminal's
     * number is the band's estimate and nothing more, so its editor keeps the
     * 5 it always had (open question D3).
     */
    fun commuteUsual(terminal: String): Int? = parking(terminal)?.takeIf { terminals[terminal]?.line?.isNotEmpty() == true }

    /**
     * Where a drive's `Parking and walk to the gate` starts for [terminal]:
     * its approved usual minutes ([commuteUsual]), never below the editor's
     * long-standing [fallback] (a default only ever makes a leave-by
     * earlier). Null at every other terminal and without a table: the editor
     * keeps its old behaviour.
     */
    fun startParking(
        terminal: String,
        fallback: Int,
    ): Int? = commuteUsual(terminal)?.let { maxOf(it, fallback) }

    /** A plan's `line` for a board from [terminal], in the board's zone; null when it has no window. */
    fun line(
        terminal: String,
        timeZone: String,
    ): PlanLine? = terminals[terminal]?.line?.takeIf { it.isNotEmpty() }?.let { PlanLine(timeZone, it) }

    /** [terminal]'s own access points (never a `slug@source` entry's); null when the table doesn't list it. */
    fun directions(terminal: String): DirectionsLayers? = terminals[terminal]?.points

    /** Whether the table can say how long [way] to [terminal] takes at all. */
    fun times(
        terminal: String,
        way: GettingThere,
    ): Boolean = terminals[terminal]?.ways.orEmpty().any { it.wire == way.wire }

    companion object {
        val None = DriverDefaults()

        /** The driver numbers of [table]; the windows are the engine's [planLine] (so an unknown format gives none). */
        fun of(table: TravelTable?): DriverDefaults =
            DriverDefaults(
                table
                    ?.terminals
                    .orEmpty()
                    .mapValues { (id, t) ->
                        TerminalDefaults(
                            t.parkAndWalkMinutes,
                            planLine(table, id, "UTC")?.windows.orEmpty(),
                            t.directionsLayers(),
                            TravelMode.entries.filter { estimates(t, it) }.toSet(),
                        )
                    },
                table?.version,
            )
    }
}

/** The table's `[latE6, lonE6]` pairs as the engine's points (a malformed pair is skipped). */
private fun TravelLayer?.points(): List<DirectionsPoint> =
    this
        ?.pointsE6
        .orEmpty()
        .filter { it.size == 2 }
        .map { (lat, lon) -> DirectionsPoint(lat.toInt(), lon.toInt()) }

private fun TravelTerminal.directionsLayers() = DirectionsLayers(walk = walk.points(), drive = drive.points(), bike = bike.points())

/**
 * The defaults, read once per process on first use and kept (a few numbers a
 * terminal, never the grids). [value] is empty until then, so a surface that
 * can't wait plans with typed minutes alone, exactly as before.
 */
class DriverDefaultsCache(
    private val read: suspend () -> DriverDefaults,
) {
    private val lock = Mutex()
    private var done = false
    private val state = MutableStateFlow(DriverDefaults.None)

    val value: StateFlow<DriverDefaults> = state.asStateFlow()

    suspend fun load(): DriverDefaults =
        lock.withLock {
            if (!done) {
                state.value = runCatching { read() }.getOrDefault(DriverDefaults.None)
                done = true
            }
            state.value
        }
}
