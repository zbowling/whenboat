// Offline board building: cached day files + optional realtime → DepartureBoard.
// Pinned by service/fixtures/boards/cases.json. The service's /departures
// endpoint and the web/Swift clients implement the same algorithm.
package dev.whenboat.core.engine

import dev.whenboat.core.model.Alert
import dev.whenboat.core.model.BoardRealtime
import dev.whenboat.core.model.Coverage
import dev.whenboat.core.model.DateEntry
import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.DayStatus
import dev.whenboat.core.model.DayTrip
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.PairTerminal
import dev.whenboat.core.model.RealtimeAlert
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.RealtimeStatus
import dev.whenboat.core.model.RealtimeTrip
import dev.whenboat.core.model.RealtimeTripStatus
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.ScheduleInfo
import dev.whenboat.core.model.ScheduleOperator
import dev.whenboat.core.model.ScheduleSource
import dev.whenboat.core.model.TerminalRef
import java.time.Duration
import java.time.Instant

const val REALTIME_FRESH_SECONDS = 600L

/** A run of service dates: [start] inclusive, [days] long. */
data class DateWindow(
    val start: String,
    val days: Int,
) {
    fun dates(): List<String> = (0 until days).map { addDays(start, it.toLong()) }
}

data class BuildInput(
    val region: String,
    val timeZone: String,
    /** The catalog's entries: `operator`, `operators` and `destinations` are read when present. */
    val from: PairTerminal,
    val to: PairTerminal,
    /** Feed coverage from the manifest (end exclusive), or null if unknown. */
    val feedCoverage: Coverage?,
    /** The manifest's `schedule.operators` (each operator's own range), when it lists them. */
    val operators: List<ScheduleOperator>? = null,
    /** Contiguous range of day files on hand (end exclusive). */
    val cached: Coverage?,
    val days: Map<String, DayFile>,
    val window: DateWindow,
    val realtime: RealtimeDoc?,
    val now: Instant,
)

private val NO_SCHEDULE =
    ScheduleInfo(
        version = "none",
        synthetic = false,
        source = ScheduleSource(id = "none", name = "No timetable", feedVersion = null, url = null),
        coverage = null,
    )

private fun intersect(
    feed: Coverage?,
    cached: Coverage?,
): Coverage? = if (feed != null && cached != null) Coverage(maxOf(feed.start, cached.start), minOf(feed.end, cached.end)) else null

/**
 * Realtime joins on (serviceDate, tripId) only: cancellation, skipped stops, prediction at `from`.
 * Flow: docs/flows/timetable-data.md#lay-realtime-over-it
 */
private fun overlay(
    sailing: Sailing,
    rt: RealtimeTrip?,
    fromId: String,
    toId: String,
    docObservedAt: String?,
): Sailing {
    if (rt == null) return sailing
    val atFrom = rt.stops.firstOrNull { it.terminal == fromId }
    val atTo = rt.stops.firstOrNull { it.terminal == toId }
    val skipped = atFrom?.skipped == true || atTo?.skipped == true
    val status =
        when {
            rt.status == RealtimeTripStatus.Cancelled -> SailingStatus.Cancelled
            sailing.status == SailingStatus.Scheduled && skipped -> SailingStatus.Skipped
            else -> sailing.status
        }
    val predicted = readable(atFrom?.predictedDeparture)
    return sailing.copy(
        status = status,
        predictedDeparture = predicted ?: sailing.predictedDeparture,
        predictionObservedAt = if (predicted != null) readable(rt.observedAt) ?: readable(docObservedAt) else sailing.predictionObservedAt,
    )
}

/** A realtime time as received; null when it is missing or can't be read. */
private fun readable(iso: String?): String? = iso?.takeIf { instantOrNull(it) != null }

/** Board realtime status is recomputed at `now`: fresh ≤ 600 s. */
private fun boardRealtime(
    doc: RealtimeDoc?,
    now: Instant,
): BoardRealtime {
    val observed = instantOrNull(doc?.observedAt)
    return when {
        doc != null && observed != null -> {
            val age = Duration.between(observed, now).seconds
            val status = if (age <= REALTIME_FRESH_SECONDS) RealtimeStatus.Fresh else RealtimeStatus.Stale
            BoardRealtime(status, observedAt = doc.observedAt, fetchedAt = doc.fetchedAt)
        }

        doc != null && doc.status == RealtimeStatus.Unavailable -> {
            BoardRealtime(RealtimeStatus.Unavailable, null, doc.fetchedAt)
        }

        else -> {
            BoardRealtime(RealtimeStatus.None, observedAt = null, fetchedAt = null)
        }
    }
}

/** Alerts referenced by a sailing, naming either terminal, or agency-wide. */
private fun boardAlerts(
    alerts: List<RealtimeAlert>,
    sailings: List<Sailing>,
    fromId: String,
    toId: String,
): List<Alert> {
    val used = sailings.flatMap { it.alertIds }.toSet()
    return alerts
        .filter { it.id in used || fromId in it.terminals || toId in it.terminals || (it.routes.isEmpty() && it.terminals.isEmpty()) }
        .map { it.toAlert() }
}

/**
 * The operators serving both terminals, in the [from] terminal's order
 * (docs/domain/leave-time.md "Several operators"). Null when the catalog
 * names no operator for either terminal.
 * Flow: docs/flows/timetable-data.md#know-whose-boats-these-are
 */
fun pairOperators(
    from: PairTerminal,
    to: PairTerminal,
): List<String>? {
    val a = served(from)
    val b = served(to)
    return if (a == null || b == null) null else a.filter { it in b }
}

/** The operators the catalog names for a terminal, or null when it names none. */
private fun served(t: PairTerminal): List<String>? = t.operators ?: t.operator?.let(::listOf)

/**
 * Whether the travel table's estimate may be used for the pair. The table
 * holds one set of gates per terminal, the terminal's first operator's, so it
 * applies only when that operator is the pair's only one: another operator's
 * boats leave from other gates, and an estimate to the wrong gate could be
 * too short. True when the catalog names no operator.
 */
fun locationApplies(
    from: PairTerminal,
    to: PairTerminal,
): Boolean {
    val pair = pairOperators(from, to)
    val first = from.operator ?: from.operators?.firstOrNull()
    return pair == null || first == null || pair.all { it == first }
}

/** What [operatorAlerts] says: whether operator alerts belong on a pair, and whose they are. */
data class OperatorAlerts(
    val show: Boolean,
    val name: String?,
)

/**
 * Whether operator alerts from `/alerts` belong on this pair: off only when
 * the board lists operators and none has realtime. `name` is the one listed
 * operator with realtime, else null.
 */
fun operatorAlerts(board: DepartureBoard): OperatorAlerts {
    val live = (board.schedule.operators ?: return OperatorAlerts(show = true, name = null)).filter { it.realtime }
    return OperatorAlerts(show = live.isNotEmpty(), name = live.singleOrNull()?.name)
}

/**
 * The pair's coverage: feed ∩ cache ∩ every pair operator's own range (one the list doesn't name covers nothing).
 * Flow: docs/flows/timetable-data.md#know-whose-boats-these-are
 */
private fun pairCoverage(
    base: Coverage?,
    pair: List<String>?,
    ranges: List<ScheduleOperator>?,
): Coverage? {
    if (base == null || pair == null || ranges == null) return base
    return pair.fold(base) { c, id ->
        val r = ranges.firstOrNull { it.id == id }?.coverage ?: Coverage(c.start, c.start)
        Coverage(maxOf(c.start, r.start), minOf(c.end, r.end))
    }
}

/** The day file's own word on the date: it must hold every pair operator's boats. */
private fun fileCovers(
    day: DayFile,
    date: String,
    pair: List<String>?,
    manifestListsOperators: Boolean,
): Boolean {
    if (pair == null) return true
    val listed = day.schedule.operators
    return when {
        listed != null -> pair.all { id -> listed.firstOrNull { it.id == id }?.coverage?.let { date >= it.start && date < it.end } == true }
        manifestListsOperators -> pair.all { it == day.schedule.source.id }
        else -> true
    }
}

/** What the several-operator rules need to know about a pair: null [operators] turns them all off. */
private class PairRules(
    val operators: List<String>?,
    /** False for `from` = `to`, and for a ride the catalog doesn't list among `from`'s destinations. */
    val sold: Boolean,
) {
    fun carried(day: DayFile?): Boolean = day != null && operators != null && day.carriedForward.orEmpty().any { it in operators }

    /** No pair operator has realtime in [listed]: the realtime document isn't this pair's. */
    fun withoutRealtime(listed: List<ScheduleOperator>?): Boolean =
        !operators.isNullOrEmpty() && listed != null && operators.none { id -> listed.any { it.id == id && it.realtime } }

    /** A board says whose times it shows: the pair's operators, in pair order. */
    fun listed(all: List<ScheduleOperator>?): List<ScheduleOperator>? =
        if (operators != null && all != null) operators.flatMap { id -> all.filter { it.id == id } } else all
}

private fun pairOf(input: BuildInput): PairRules {
    val operators = pairOperators(input.from, input.to)
    val destinations = input.from.destinations.orEmpty()
    val listed = destinations.isEmpty() || input.to.id in destinations
    return PairRules(operators, sold = operators == null || (input.from.id != input.to.id && listed))
}

/** Flow: docs/flows/timetable-data.md#build-the-board */
fun buildBoard(input: BuildInput): DepartureBoard {
    val from = input.from.ref()
    val to = input.to.ref()
    // Several operators: everything that reads the pair's operators is off
    // when the catalog names none.
    val pair = pairOf(input)
    val coverage = pairCoverage(intersect(input.feedCoverage, input.cached), pair.operators, input.operators)

    fun covered(date: String): DayFile? =
        input.days[date]?.takeIf {
            coverage != null && date >= coverage.start && date < coverage.end &&
                fileCovers(it, date, pair.operators, input.operators != null)
        }
    val window = input.window.dates()
    val days = window.mapNotNull { date -> covered(date)?.let { date to it } }
    // The schedule the board uses: the first covered date's, else any day
    // file's (the earliest date, so every platform picks the same one).
    val schedule =
        days.firstOrNull()?.second?.schedule
            ?: input.days.keys
                .minOrNull()
                ?.let { input.days[it]?.schedule } ?: NO_SCHEDULE
    // Realtime belongs to an operator: a pair none of whose operators has any
    // never reads the document (no borrowed "fresh", estimates or alerts).
    val doc = input.realtime.takeUnless { pair.withoutRealtime(schedule.operators) }
    val rtByKey = doc?.trips.orEmpty().associateBy { "${it.serviceDate}|${it.tripId}" }
    val alerts = doc?.alerts.orEmpty()

    val dates =
        window.map { date ->
            val day = days.firstOrNull { it.first == date }?.second
            DateEntry(date, dateStatus(day, coverage, from.id, to.id, pair.sold), carriedForward = if (pair.carried(day)) true else null)
        }
    val sailings =
        days
            .flatMap { (date, day) ->
                (if (pair.sold) day.trips else emptyList()).mapNotNull { trip ->
                    sailingFor(input.region, date, trip, from.id, to.id)
                        ?.let { overlay(it, rtByKey["$date|${trip.tripId}"], from.id, to.id, doc?.observedAt) }
                        ?.let { s -> s.copy(alertIds = alerts.filter { s.routeId in it.routes }.map { it.id }) }
                }
            }.sortedWith(compareBy<Sailing>({ parseInstant(it.scheduledDeparture) }, { it.tripId }))

    return DepartureBoard(
        apiVersion = 1,
        region = input.region,
        timeZone = input.timeZone,
        from = from,
        to = to,
        generatedAt = formatInstant(input.now, input.timeZone),
        schedule = schedule.copy(coverage = coverage, operators = pair.listed(schedule.operators)),
        realtime = boardRealtime(doc, input.now),
        dates = dates,
        sailings = sailings,
        alerts = boardAlerts(alerts, sailings, from.id, to.id),
    )
}

/**
 * A window date's status for the pair: a covered [day] keeps its day file's
 * status, except that a `service` day on which no trip visits `from` and later
 * `to` is noService for this pair. Only the timetable decides; realtime never
 * changes a date's status. Outside coverage: notCovered (unknown without it).
 */
private fun dateStatus(
    day: DayFile?,
    coverage: Coverage?,
    fromId: String,
    toId: String,
    sold: Boolean = true,
): DateStatus =
    when {
        day != null && day.status == DayStatus.Service && sold && day.trips.any { visitsInOrder(it, fromId, toId) } -> DateStatus.Service
        day != null -> DateStatus.NoService
        coverage == null -> DateStatus.Unknown
        else -> DateStatus.NotCovered
    }

/**
 * The trip visits [fromId] and later visits [toId], whatever the pickup,
 * drop-off or realtime status: the test behind a sailing, a pair's per-date
 * status and an advisory's route ids.
 */
fun visitsInOrder(
    trip: DayTrip,
    fromId: String,
    toId: String,
): Boolean {
    val i = trip.stops.indexOfFirst { it.terminal == fromId }
    return i >= 0 && trip.stops.drop(i + 1).any { it.terminal == toId }
}

/**
 * A sailing exists when the trip visits `from` and later visits `to`.
 * Flow: docs/flows/timetable-data.md#build-the-board
 */
fun sailingFor(
    region: String,
    date: String,
    trip: DayTrip,
    fromId: String,
    toId: String,
): Sailing? {
    val stops = trip.stops
    val (a, b) =
        stops.indices
            .filter { stops[it].terminal == fromId }
            .firstNotNullOfOrNull { i -> stops.drop(i + 1).firstOrNull { it.terminal == toId }?.let { stops[i] to it } }
            ?: return null
    return (a.departure ?: a.arrival)?.let { dep ->
        Sailing(
            id = "$region:$date:${trip.tripId}:$fromId:$toId",
            serviceDate = date,
            tripId = trip.tripId,
            routeId = trip.routeId,
            scheduledDeparture = dep,
            scheduledArrival = b.arrival ?: b.departure,
            predictedDeparture = null,
            predictionObservedAt = null,
            status = SailingStatus.Scheduled,
            boarding = a.pickup,
            alighting = b.dropOff,
            alertIds = emptyList(),
            gate = a.gate,
        )
    }
}

/**
 * The contiguous run of cached service dates to treat as "on hand": the run
 * containing [today]; else the latest run that ended before today (so an
 * offline phone reports an expired timetable); else the earliest run after
 * today. Returns `[start, end)` or null when nothing is cached.
 */
fun cachedRange(
    cachedDates: Collection<String>,
    today: String,
): Coverage? {
    if (cachedDates.isEmpty()) return null
    val sorted = cachedDates.toSortedSet().toList()
    val runs = mutableListOf<Coverage>()
    var start = sorted.first()
    var prev = start
    for (d in sorted.drop(1)) {
        if (d != addDays(prev, 1)) {
            runs += Coverage(start, addDays(prev, 1))
            start = d
        }
        prev = d
    }
    runs += Coverage(start, addDays(prev, 1))
    return runs.firstOrNull { today >= it.start && today < it.end }
        ?: runs.lastOrNull { it.end <= today }
        ?: runs.first()
}
