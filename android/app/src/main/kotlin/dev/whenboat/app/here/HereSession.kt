// The process's one location session (docs/domain/travel-time.md, "Opt-in
// and permissions", "When a fix is taken", "In memory only"). It holds the
// HereState in memory, across hide and show, so a quick reopen can't reset a
// hold; process death drops it and nothing brings it back. Fixes are one-shot
// and only ever asked for by the visible app: never from WorkManager, a
// receiver, the widget, the tile, a shortcut or reminders.
package dev.whenboat.app.here

import dev.whenboat.app.variant.variantRoutes
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.model.TravelTable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import java.time.Instant

/** A product with one fixed pair (Woodstock): location chooses only between its two docks (`nearerEnd`), as on Apple. */
private val onlyBetween: Pair<String, String>? = variantRoutes?.firstOrNull()?.let { it.from to it.to }

@Suppress("TooManyFunctions") // One small function for each thing that asks for or forgets a fix.
class HereSession(
    private val check: LocationAccessCheck,
) {
    private val mutable = MutableStateFlow(HereState.Empty)

    /** The in-memory state; the main screen and the reminder sheet read it. */
    val state: StateFlow<HereState> = mutable.asStateFlow()

    private val accessState = MutableStateFlow(LocationAccess.Denied)

    /** The grant and the device switch, as last read ([refreshAccess]). */
    val access: StateFlow<LocationAccess> = accessState.asStateFlow()

    private val tableState = MutableStateFlow<TravelTable?>(null)

    /** The table once loaded (only while the switch is on): Settings reads the usual parking from it. */
    val table: StateFlow<TravelTable?> = tableState.asStateFlow()

    /** One fix at a time: a trigger while one is on its way joins it rather than asking again. */
    private val fixing = Mutex()

    /** Bumped by [clear]: a fix that arrives after the switch went off (or Reset) is dropped. */
    @Volatile private var generation = 0

    /** Reads the grant again: on show, after the permission dialog, and back from system settings. */
    fun refreshAccess(): LocationAccess = check.access().also { accessState.value = it }

    /** Loads the table (lazily, once per source) and remembers it for Settings. */
    suspend fun loadTable(source: TravelTableSource): TravelTable? = source.table().also { tableState.value = it }

    /** One fix for the Live boats map, while it shows them: never kept here. */
    suspend fun onMap(
        source: LocationSource,
        now: () -> Instant,
    ): Fix? {
        val gen = generation
        if (refreshAccess() != LocationAccess.Precise) return null
        // Dropped if location went off, or Reset ran, while it was on its way.
        return source.currentFix(TravelMode.Walk, now, FIX_TIMEOUT)?.takeIf { gen == generation }
    }

    /** The answer's last fix, for the Live boats map to open on at once, while it still counts. */
    fun recentOnMap(now: Instant): Fix? {
        if (refreshAccess() != LocationAccess.Precise) return null
        return state.value.recentFix(now)
    }

    /**
     * One fix for [route] (`pending`, then a band, an off reason or `noFix`),
     * unless one is already on its way. No table, or none for the route's
     * terminal (a timetable newer than the bundled table), means no request at
     * all: no fix could give an estimate, so it is simply off (`noTable`).
     * [route] is read again when the fix arrives, since the screen may have
     * moved on. Cancelling (hide, switch off) cancels the request.
     * Flow: docs/flows/where-you-are.md#take-a-fix
     */
    suspend fun locate(
        source: LocationSource,
        tables: TravelTableSource,
        route: () -> HereRoute?,
        now: () -> Instant,
        trips: Boolean = false,
    ) {
        if (!fixing.tryLock()) return
        val gen = generation
        val apply: ((HereState) -> HereState) -> Unit = { change -> mutable.update { if (gen == generation) change(it) else it } }
        try {
            if (trips) {
                nearAttempt(source, tables, route, now, apply)
            } else {
                route()?.let { start -> attempt(start, source, tables, route, now, apply) }
            }
        } catch (e: CancellationException) {
            apply { it.stopped() }
            throw e
        } finally {
            fixing.unlock()
        }
    }

    /** No table for the route's terminal: `noTable` and no request. Otherwise pending, the one-shot fix, then its bands or `noFix`. */
    @Suppress("LongParameterList") // locate's inputs, and how to apply a change unless the state was cleared meanwhile.
    private suspend fun attempt(
        start: HereRoute,
        source: LocationSource,
        tables: TravelTableSource,
        route: () -> HereRoute?,
        now: () -> Instant,
        apply: ((HereState) -> HereState) -> Unit,
    ) {
        val table = loadTable(tables)
        if (table == null || start.from !in table.terminals) {
            apply { it.failed(OffReason.NoTable) }
        } else {
            apply { it.attempting() }
            val fix = source.currentFix(start.mode, now, FIX_TIMEOUT) { early -> apply { it.early(early, table, route() ?: start, now()) } }
            val at = route() ?: start
            apply { if (fix == null) it.failed(OffReason.NoFix) else it.located(fix, table, at, now()) }
        }
    }

    /**
     * The commute model's fix (commute-model.md section 1): taken with or
     * without a route, since it is what finds the nearest terminal. No table
     * means no request (`noTable`), as before.
     */
    private suspend fun nearAttempt(
        source: LocationSource,
        tables: TravelTableSource,
        route: () -> HereRoute?,
        now: () -> Instant,
        apply: ((HereState) -> HereState) -> Unit,
    ) {
        val table = loadTable(tables)
        if (table == null) {
            apply { it.failed(OffReason.NoTable) }
            return
        }
        apply { it.attempting() }
        // Finding the terminal wants the walk's accuracy whatever the trip's mode (as on Apple): a balanced fix can come back rough.
        val fix =
            source.currentFix(TravelMode.Walk, now, FIX_TIMEOUT) { early ->
                route()?.let { at -> apply { it.early(early, table, at, now()) } }
            }
        apply {
            if (fix ==
                null
            ) {
                it.failed(OffReason.NoFix)
            } else {
                it.located(fix, table, route(), now(), accessState.value.grant(), onlyBetween)
            }
        }
    }

    /** The main screen became visible with no route yet. */
    fun onShowNear(now: Instant) {
        mutable.update { it.shownNear(now) }
    }

    /** No further confirming fix is coming for what is waiting (commute-model.md "A confirming fix"). */
    fun settle() {
        mutable.update { it.settled() }
    }

    /** The route, `T`, mode or `near` changed: look up the current fix for it (no new request) and update the hold. */
    suspend fun onRoute(
        tables: TravelTableSource,
        route: HereRoute,
        now: Instant,
    ) {
        val table = loadTable(tables)
        mutable.update { it.lookedUp(table, route, now) }
    }

    /** The main screen became visible. */
    fun onShow(
        route: HereRoute,
        now: Instant,
    ) {
        mutable.update { it.shown(route, now) }
    }

    /** Switch off, Reset, another profile: everything goes (the table may stay loaded; it is the same for everyone). */
    fun clear() {
        generation++
        mutable.value = HereState.Empty.withAnswers(answers)
    }

    /** The router's kept answers the live screen may use; empty with `More exact times` off. */
    @Volatile private var answers: List<KeptAnswer> = emptyList()

    fun answers(kept: List<KeptAnswer>) {
        answers = kept
        mutable.update { it.withAnswers(kept) }
    }

    private val moveCount = MutableStateFlow(0)

    /** Bumped by [moved]: the visible screen takes a new fix when it changes. */
    val moves: StateFlow<Int> = moveCount.asStateFlow()

    /**
     * Debug demo only: the injected position moved while the app may be
     * visible. Everything from the old one goes, and the visible screen takes
     * a fix at the new one (with the switch on and the grant, as always).
     */
    fun moved() {
        clear()
        moveCount.update { it + 1 }
    }

    /** The table belongs to a profile (the demo's is synthetic): forget it with the profile. */
    fun forgetTable() {
        tableState.value = null
    }
}
