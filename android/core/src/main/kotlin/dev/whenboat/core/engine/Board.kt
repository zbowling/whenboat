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
import dev.whenboat.core.model.RealtimeAlert
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.RealtimeStatus
import dev.whenboat.core.model.RealtimeTrip
import dev.whenboat.core.model.RealtimeTripStatus
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.ScheduleInfo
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
    val from: TerminalRef,
    val to: TerminalRef,
    /** Feed coverage from the manifest (end exclusive), or null if unknown. */
    val feedCoverage: Coverage?,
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

/** Realtime joins on (serviceDate, tripId) only: cancellation, skipped stops, prediction at `from`. */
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
    val predicted = atFrom?.predictedDeparture
    return sailing.copy(
        status = status,
        predictedDeparture = predicted ?: sailing.predictedDeparture,
        predictionObservedAt = if (predicted != null) rt.observedAt ?: docObservedAt else sailing.predictionObservedAt,
    )
}

/** Board realtime status is recomputed at `now`: fresh ≤ 600 s. */
private fun boardRealtime(
    doc: RealtimeDoc?,
    now: Instant,
): BoardRealtime =
    when {
        doc?.observedAt != null -> {
            val age = Duration.between(parseInstant(doc.observedAt), now).seconds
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

fun buildBoard(input: BuildInput): DepartureBoard {
    val from = input.from
    val to = input.to
    val coverage = intersect(input.feedCoverage, input.cached)
    val rtByKey =
        input.realtime
            ?.trips
            .orEmpty()
            .associateBy { "${it.serviceDate}|${it.tripId}" }
    val alerts = input.realtime?.alerts.orEmpty()

    fun covered(date: String) = coverage != null && date >= coverage.start && date < coverage.end
    val window = input.window.dates()
    val days = window.mapNotNull { date -> input.days[date]?.takeIf { covered(date) }?.let { date to it } }
    val dates = window.map { date -> DateEntry(date, dateStatus(days.firstOrNull { it.first == date }?.second, coverage, from.id, to.id)) }
    val sailings =
        days
            .flatMap { (date, day) ->
                day.trips.mapNotNull { trip ->
                    sailingFor(input.region, date, trip, from.id, to.id)
                        ?.let { overlay(it, rtByKey["$date|${trip.tripId}"], from.id, to.id, input.realtime?.observedAt) }
                        ?.let { s -> s.copy(alertIds = alerts.filter { s.routeId in it.routes }.map { it.id }) }
                }
            }.sortedWith(compareBy<Sailing>({ parseInstant(it.scheduledDeparture) }, { it.tripId }))
    val schedule =
        days.firstOrNull()?.second?.schedule ?: input.days.values
            .firstOrNull()
            ?.schedule ?: NO_SCHEDULE

    return DepartureBoard(
        apiVersion = 1,
        region = input.region,
        timeZone = input.timeZone,
        from = from,
        to = to,
        generatedAt = formatInstant(input.now, input.timeZone),
        schedule = schedule.copy(coverage = coverage),
        realtime = boardRealtime(input.realtime, input.now),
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
): DateStatus =
    when {
        day != null && day.status == DayStatus.Service && day.trips.any { visitsInOrder(it, fromId, toId) } -> DateStatus.Service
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

/** A sailing exists when the trip visits `from` and later visits `to`. */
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
