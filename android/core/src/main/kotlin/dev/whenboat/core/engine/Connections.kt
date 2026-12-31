// Shuttle-to-ferry connections: which ferry a water-shuttle row is for, as one
// visible and one heard line for the full timetable
// (docs/domain/connections.md). Pure, with no clock: pairing reads the
// timetable, and realtime can only take a pair away. Display only: nothing
// here feeds the answer, a row's status, a reminder or a notification.
// Pinned by service/fixtures/connections/cases.json; the TypeScript and Swift
// engines build the same rows and text.
package dev.whenboat.core.engine

import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.StopAccess
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Duration
import java.time.Instant

@Serializable
enum class ConnectionKind {
    /** The shuttle, then the ferry. */
    @SerialName("toFerry")
    ToFerry,

    /** The ferry, then the shuttle. */
    @SerialName("fromFerry")
    FromFerry,
}

/** A terminal pair by id. */
@Serializable
data class ConnectionPair(
    val from: String,
    val to: String,
)

/** One rule as the terminal catalog publishes it (`connections`). */
@Serializable
data class ConnectionRule(
    val kind: ConnectionKind,
    /** The shuttle pair whose rows get the label. */
    val shown: ConnectionPair,
    /** The ferry terminal the transfer is at (`oakland`). */
    val hub: String,
    /** The ferry terminals that count, in display order. */
    val ferryTerminals: List<String>,
    /** T: the shortest transfer, whole minutes, inclusive. */
    val transferMinutes: Int,
    /** M: the longest wait, whole minutes, inclusive. */
    val maxWaitMinutes: Int,
)

data class Connection(
    /** The ferry's sailing id on its board. */
    val sailingId: String,
    /** The ferry terminal: the destination (toFerry) or the origin (fromFerry). */
    val terminal: String,
    /** The ferry's scheduledDeparture exactly as its board gives it. */
    val departure: String,
)

data class ConnectionRow(
    /** A sailing on the shown board; every one appears, in board order. */
    val sailingId: String,
    /** In the rule's ferryTerminals order. */
    val connections: List<Connection>,
    /** The visible line, or null when [connections] is empty. */
    val label: String?,
    /** The heard line, or null. */
    val spoken: String?,
)

/** A row's visible and heard lines, both null for no connections. */
data class ConnectionText(
    val label: String?,
    val spoken: String?,
)

/** One ferry in a row's text: the terminal's catalog shortName and the ferry's scheduled departure. */
data class ConnectionPlace(
    val place: String,
    val departure: Instant,
)

/**
 * Shown once at the top of a timetable list that has any connection.
 * Not called by the app: it shows the note in the rider's language ([connectionsNote]).
 */
const val CONNECTIONS_NOTE = "WhenBoat's connections, from the timetable. Not guaranteed."

/** [CONNECTIONS_NOTE] in [lang]. */
fun connectionsNote(lang: String = ENGLISH): String = tr(lang, "connections.note")

private class Timed(
    val sailing: Sailing,
    val dep: Instant,
    val arr: Instant?,
    /** The local date of the scheduled departure in the shown board's zone. */
    val day: String,
)

private class Found(
    val ferry: Sailing,
    val place: String,
)

private fun DepartureBoard.statusOn(date: String): DateStatus? = dates.firstOrNull { it.date == date }?.status

private fun Sailing.usable() = boarding != StopAccess.None && alighting != StopAccess.None

private fun timed(
    sailings: List<Sailing>,
    date: String,
    timeZone: String,
): List<Timed> =
    sailings.filter { it.serviceDate == date && it.usable() }.map {
        val dep = parseInstant(it.scheduledDeparture)
        Timed(it, dep, it.scheduledArrival?.let(::parseInstant), localDate(dep, timeZone))
    }

private fun gap(
    from: Instant,
    to: Instant,
): Duration = Duration.between(from, to)

/**
 * Towards Oakland: shuttles by (scheduledArrival, id), ferries by
 * (scheduledDeparture, id). A shuttle names the first ferry it makes, and
 * connects if the wait is within M and no later shuttle makes that ferry.
 * Flow: docs/flows/connections.md#pair-shuttle-and-ferry
 */
private fun pairToFerry(
    shuttles: List<Timed>,
    ferries: List<Timed>,
    t: Duration,
    m: Duration,
): Map<String, Timed> {
    val ss = shuttles.filter { it.arr != null }.sortedWith(compareBy<Timed>({ it.arr }, { it.sailing.id }))
    val fs = ferries.sortedWith(compareBy<Timed>({ it.dep }, { it.sailing.id }))

    fun wait(
        s: Timed,
        f: Timed,
    ) = gap(s.arr!!, f.dep)

    fun pairs(
        s: Timed,
        f: Timed,
    ) = s.day == f.day && wait(s, f) >= t
    val out = mutableMapOf<String, Timed>()
    ss.forEachIndexed { i, s ->
        val named = fs.firstOrNull { pairs(s, it) }
        if (named != null && wait(s, named) <= m && ss.drop(i + 1).none { pairs(it, named) }) out[s.sailing.id] = named
    }
    return out
}

/**
 * Towards Alameda: shuttles by (scheduledDeparture, id), ferries by
 * (scheduledArrival, id). A shuttle names the last ferry in time, and
 * connects if the wait is within M and no earlier shuttle makes that ferry.
 * Flow: docs/flows/connections.md#pair-shuttle-and-ferry
 */
private fun pairFromFerry(
    shuttles: List<Timed>,
    ferries: List<Timed>,
    t: Duration,
    m: Duration,
): Map<String, Timed> {
    val ss = shuttles.sortedWith(compareBy<Timed>({ it.dep }, { it.sailing.id }))
    val fs = ferries.filter { it.arr != null }.sortedWith(compareBy<Timed>({ it.arr }, { it.sailing.id }))

    fun wait(
        s: Timed,
        f: Timed,
    ) = gap(f.arr!!, s.dep)

    fun pairs(
        s: Timed,
        f: Timed,
    ) = s.day == f.day && wait(s, f) >= t
    val out = mutableMapOf<String, Timed>()
    ss.forEachIndexed { i, s ->
        val named = fs.lastOrNull { pairs(s, it) }
        if (named != null && wait(s, named) <= m && ss.take(i).none { pairs(it, named) }) out[s.sailing.id] = named
    }
    return out
}

/** How late an estimate says a boat leaves (zero without one, or when it's early). */
private fun delay(x: Timed): Duration {
    val p = x.sailing.predictedDeparture?.let(::parseInstant) ?: return Duration.ZERO
    return maxOf(Duration.ZERO, gap(x.dep, p))
}

/** How early an estimate says a boat leaves (zero without one, or when it's late). */
private fun early(x: Timed): Duration {
    val p = x.sailing.predictedDeparture?.let(::parseInstant) ?: return Duration.ZERO
    return maxOf(Duration.ZERO, gap(p, x.dep))
}

/**
 * Realtime can only remove: a cancelled or skipped boat breaks the pair, and
 * so does a late feeder or an early onward boat that leaves under T. A late
 * onward boat and an early feeder are ignored, so nothing is ever rescued.
 * Freshness doesn't matter.
 * Flow: docs/flows/connections.md#drop-what-realtime-breaks
 */
private fun survives(
    kind: ConnectionKind,
    s: Timed,
    f: Timed,
    t: Duration,
): Boolean {
    if (listOf(s, f).any { it.sailing.status != SailingStatus.Scheduled || it.sailing.suspension != null }) return false
    return when (kind) {
        ConnectionKind.ToFerry -> gap(s.arr!!.plus(delay(s)), f.dep.minus(early(f))) >= t
        ConnectionKind.FromFerry -> gap(f.arr!!.plus(delay(f)), s.dep.minus(early(s))) >= t
    }
}

/** The first board in [ferries] for [terminal]: hub → terminal (toFerry) or terminal → hub (fromFerry). */
private fun ferryBoard(
    ferries: List<DepartureBoard>,
    rule: ConnectionRule,
    terminal: String,
): DepartureBoard? =
    ferries.firstOrNull {
        when (rule.kind) {
            ConnectionKind.ToFerry -> it.from.id == rule.hub && it.to.id == terminal
            ConnectionKind.FromFerry -> it.from.id == terminal && it.to.id == rule.hub
        }
    }

/**
 * One ferry terminal's connections, date by date: shuttle id → the ferry and
 * its place. Nothing for a date unless both boards say `service` for it on
 * the same schedule version.
 */
private fun connectTerminal(
    shown: DepartureBoard,
    board: DepartureBoard,
    rule: ConnectionRule,
): Map<String, Found> {
    if (board.schedule.version != shown.schedule.version) return emptyMap()
    val tz = shown.timeZone
    val t = Duration.ofMinutes(rule.transferMinutes.toLong())
    val m = Duration.ofMinutes(rule.maxWaitMinutes.toLong())
    val place = if (rule.kind == ConnectionKind.ToFerry) board.to.shortName else board.from.shortName
    val out = mutableMapOf<String, Found>()
    val dates =
        shown.sailings
            .map { it.serviceDate }
            .distinct()
            .filter { shown.statusOn(it) == DateStatus.Service && board.statusOn(it) == DateStatus.Service }
    for (date in dates) {
        val shuttles = timed(shown.sailings, date, tz)
        val ferries = timed(board.sailings, date, tz)
        val paired =
            when (rule.kind) {
                ConnectionKind.ToFerry -> pairToFerry(shuttles, ferries, t, m)
                ConnectionKind.FromFerry -> pairFromFerry(shuttles, ferries, t, m)
            }
        for (s in shuttles) {
            val f = paired[s.sailing.id]
            if (f != null && survives(rule.kind, s, f, t)) out[s.sailing.id] = Found(f.sailing, place)
        }
    }
    return out
}

/**
 * Every sailing on [shown], in board order, with the ferries it connects with
 * under [rule] and its label. [ferries] holds at most one board per ferry
 * terminal: hub → t (toFerry) or t → hub (fromFerry); boards for any other
 * pair are ignored. Each service date is paired on its own, with a
 * per-terminal gate: the shown date and the ferry board's date must both be
 * `service`, on the same schedule version.
 */
fun connections(
    shown: DepartureBoard,
    ferries: List<DepartureBoard>,
    rule: ConnectionRule,
    clock: ClockFormat,
    lang: String = ENGLISH,
): List<ConnectionRow> {
    val tz = shown.timeZone
    val shownPair = shown.from.id == rule.shown.from && shown.to.id == rule.shown.to
    // terminal → shuttle id → the ferry it connects with there
    val found =
        if (!shownPair) {
            emptyMap()
        } else {
            rule.ferryTerminals.associateWith { terminal ->
                ferryBoard(ferries, rule, terminal)?.let { connectTerminal(shown, it, rule) } ?: emptyMap()
            }
        }
    return shown.sailings.map { s ->
        val list = rule.ferryTerminals.mapNotNull { terminal -> found[terminal]?.get(s.id)?.let { terminal to it } }
        val text =
            connectionText(
                rule.kind,
                list.map { (_, hit) ->
                    ConnectionPlace(hit.place, parseInstant(hit.ferry.scheduledDeparture))
                },
                tz,
                clock,
                lang,
            )
        ConnectionRow(
            sailingId = s.id,
            connections = list.map { (terminal, hit) -> Connection(hit.ferry.id, terminal, hit.ferry.scheduledDeparture) },
            label = text.label,
            spoken = text.spoken,
        )
    }
}

/**
 * The row's one visible and one heard line for its connections, in order:
 * `For the 8:00 ferry to San Francisco and the 8:05 to South San Francisco`
 * (heard `8:00 AM`, `8:05 AM`), or `After the 9:20 ferry from San Francisco`
 * towards Alameda, rendered in [timeZone].
 * Flow: docs/flows/connections.md#show-it-on-the-row
 */
fun connectionText(
    kind: ConnectionKind,
    ferries: List<ConnectionPlace>,
    timeZone: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): ConnectionText {
    if (ferries.isEmpty()) return ConnectionText(null, null)
    val key = if (kind == ConnectionKind.ToFerry) "connections.toFerry" else "connections.fromFerry"

    fun say(time: (Instant) -> String) =
        ferries.foldIndexed("") { i, list, f ->
            if (i == 0) {
                tr(lang, key, "time" to time(f.departure), "place" to f.place)
            } else {
                tr(lang, "${key}More", "list" to list, "time" to time(f.departure), "place" to f.place)
            }
        }
    return ConnectionText(
        label = say { clockTime(it, timeZone, clock) },
        spoken = say { fullTime(it, timeZone, clock, lang) },
    )
}
