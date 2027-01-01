// Saved terminal ids follow the feed's renames. The terminal catalog lists
// each id it no longer uses with the one that replaced it
// (`retired[].replacedBy`, null when the terminal is gone). Without this a
// renamed terminal would silently drop the rider's time to it and their trip
// (docs/domain/commute-model.md: "Per-terminal settings must follow
// replacedBy on all three"). The same rule as the web's `resolveRetired`
// (web/src/lib/client/route.ts), applied as the settings are read and never
// saved, like Apple's `UserSettings.following`.
package dev.whenboat.app.settings

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.model.RetiredTerminal

/** A chain of renames longer than this is treated as unknown, as on the web. */
private const val MAX_HOPS = 4

/**
 * [id] after following `replacedBy`, at most [MAX_HOPS] times: the id itself
 * when the list doesn't retire it, null when the terminal is gone for good.
 * A cycle ends after the hops at an id that is still retired, which the
 * caller's "is it a terminal" check then refuses.
 */
fun resolveRetired(
    id: String,
    retired: List<RetiredTerminal>,
): String? {
    var current: String? = id
    var hops = 0
    while (current != null && hops < MAX_HOPS) {
        val entry = retired.firstOrNull { it.id == current } ?: break
        current = entry.replacedBy
        hops++
    }
    return current
}

/**
 * [id] as this timetable's catalog names it: its replacement when the catalog
 * retired it for a terminal it has, else [id] unchanged (a terminal that is
 * gone, or a chain that doesn't end at a terminal, is left for the usual
 * fallback: never another dock's times).
 */
fun TimetableSnapshot.currentId(id: String): String {
    val retired = catalog?.retired.orEmpty()
    if (retired.none { it.id == id }) return id
    return resolveRetired(id, retired)?.takeIf { terminal(it) != null } ?: id
}

/**
 * Remembered trips with every terminal id as this catalog names it now, for
 * the rules that match an entry by id outside `chooseTrip` (the usual time
 * learned from estimates). Read-time only, like [following].
 */
fun TimetableSnapshot.currentTrips(memory: List<TripEntry>): List<TripEntry> {
    if (catalog?.retired.isNullOrEmpty()) return memory
    return memory.map { e ->
        val from = currentId(e.from)
        val to = currentId(e.to)
        val near = e.near?.let(::currentId)
        if (from == e.from && to == e.to && near == e.near) e else e.copy(from = from, to = to, near = near)
    }
}

/**
 * A saved pair as this timetable's catalog names it ([currentId] on each
 * end), or the pair as saved when both ends would become the same terminal.
 */
fun TimetableSnapshot.currentPair(
    from: String,
    to: String,
): Pair<String, String> {
    val a = currentId(from)
    val b = currentId(to)
    return if (a == b) from to to else a to b
}

/** The picked [pairs] as this timetable's catalog names their terminals now. Read-time only. */
fun TimetableSnapshot.currentPairs(pairs: List<RoutePair>): List<RoutePair> =
    pairs.map { pair -> currentPair(pair.a, pair.b).let { (a, b) -> RoutePair.of(a, b) } }

/**
 * These settings with every saved terminal id as [snapshot]'s catalog now
 * names it: the seed's two terminals, the pinned routes, and the rider's time
 * to a terminal (which moves to the new id unless the rider already set that
 * one). A pair whose two ends would become the same terminal (two docks
 * merged into one) is left as it was. Returns this same object when nothing
 * changes.
 *
 * Applied wherever settings are read (`Profile.settingsNow`, `settingsData`),
 * never written back: Android accepts an older service version
 * (BundledTimetable.kt `bundleAction`: a rollback, or ingest that lags the
 * APK), and a rewritten seed would hold an id that catalog neither knows
 * nor retires, so the main screen would fall to the default pair for good.
 * Read-time, the saved id is still the one the older catalog knows.
 */
fun AppSettings.following(snapshot: TimetableSnapshot): AppSettings {
    if (snapshot.catalog?.retired.isNullOrEmpty()) return this
    val id = snapshot::currentId
    val times =
        buildMap {
            // The rider's own entries first: a renamed one never replaces them.
            terminals.forEach { (k, v) -> if (id(k) == k) put(k, v) }
            terminals.forEach { (k, v) -> if (id(k) != k) putIfAbsent(id(k), v) }
        }
    val renamedSeed = seed?.let { s -> TripSeed(id(s.from), id(s.to)).takeIf { it.from != it.to } ?: s }
    val next =
        copy(
            terminals = times,
            seed = renamedSeed,
            pins = snapshot.currentPairs(pins).distinct(),
        )
    return if (next == this) this else next
}
