// Driver defaults (docs/domain/travel-time.md, "Driver defaults",
// provisional): each terminal's usual park-and-walk minutes and its
// boarding-line windows, as the bundled travel table lists them. These are
// the table's small per-terminal numbers, the same for every rider, and say
// nothing about where anyone is: every surface that plans (the app, the
// widget, the tile, the heads-up) reads them whether or not `Estimate from my
// location` is on, so a typed drive answers the same everywhere. The table's
// grids stay with location (here/TravelTables.kt): they load only while the
// switch is on. Without a table there are simply no defaults, and every plan
// is the typed one.
package dev.whenboat.app.data

import dev.whenboat.core.engine.PlanLine
import dev.whenboat.core.engine.planLine
import dev.whenboat.core.model.LineWindow
import dev.whenboat.core.model.TravelTable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** One terminal's driver numbers. */
data class TerminalDefaults(
    /** The usual minutes to park and walk to the gate. */
    val parkAndWalkMinutes: Int,
    /** The boarding-line windows; empty when the terminal has no allowance. */
    val line: List<LineWindow> = emptyList(),
)

data class DriverDefaults(
    val terminals: Map<String, TerminalDefaults> = emptyMap(),
) {
    /** The terminal's usual park-and-walk minutes; null when the table doesn't list it. */
    fun parking(terminal: String): Int? = terminals[terminal]?.parkAndWalkMinutes

    /**
     * The terminal's usual parking as a commute editor may use it, or null.
     * Only a terminal whose driver defaults the owner approved counts, which
     * for now reads as: it lists a boarding line (Alameda Seaplane alone).
     * Every other terminal's number is still the band's estimate and nothing
     * more, so its editor keeps the 5 it always had (owner question D3).
     */
    fun commuteUsual(terminal: String): Int? = parking(terminal)?.takeIf { lineMinutes(terminal) != null }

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

    /** A plan's `line` for a board from [terminal], in the board's zone; null when it has no allowance. */
    fun line(
        terminal: String,
        timeZone: String,
    ): PlanLine? = terminals[terminal]?.line?.takeIf { it.isNotEmpty() }?.let { PlanLine(timeZone, it) }

    /** The most the line allowance adds at [terminal] (for the commute editor's help line); null when none. */
    fun lineMinutes(terminal: String): Int? = terminals[terminal]?.line?.maxOfOrNull { it.minutes }?.takeIf { it > 0 }

    companion object {
        val None = DriverDefaults()

        /** The driver numbers of [table]; the windows are the engine's [planLine] (so an unknown format gives none). */
        fun of(table: TravelTable?): DriverDefaults =
            DriverDefaults(
                table
                    ?.terminals
                    .orEmpty()
                    .mapValues { (id, t) -> TerminalDefaults(t.parkAndWalkMinutes, planLine(table, id, "UTC")?.windows.orEmpty()) },
            )
    }
}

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
