// Debug-only demo timetable, assembled from the golden fixtures that Gradle
// copies into debug assets at build time (service/fixtures → assets/demo/).
// Everything here is synthetic and labelled as such on every surface.
// Rules: docs/platforms/android.md.
package dev.whenboat.app.data

import android.content.Context
import dev.whenboat.app.Variant
import dev.whenboat.app.here.LocationSource
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.CarryOver
import dev.whenboat.app.settings.SeededTrip
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.formatInstant
import dev.whenboat.core.engine.isoWeekday
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.Coverage
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.DayStatus
import dev.whenboat.core.model.DayStop
import dev.whenboat.core.model.DayTrip
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Manifest
import dev.whenboat.core.model.ManifestLinks
import dev.whenboat.core.model.ManifestRealtime
import dev.whenboat.core.model.ManifestSchedule
import dev.whenboat.core.model.ManifestSource
import dev.whenboat.core.model.Operator
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.RealtimeStatus
import dev.whenboat.core.model.RealtimeTrip
import dev.whenboat.core.model.RealtimeTripStatus
import dev.whenboat.core.model.ScheduleInfo
import dev.whenboat.core.model.ScheduleSource
import dev.whenboat.core.model.StopAccess
import dev.whenboat.core.model.Terminal
import dev.whenboat.core.model.TerminalCatalog
import dev.whenboat.core.model.TerminalRef
import dev.whenboat.core.model.TravelTable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import java.time.DayOfWeek
import java.time.Duration
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** ISO Monday to Friday, the days the demo's boats run. */
internal val WEEKDAYS: List<Int> = (DayOfWeek.MONDAY.value..DayOfWeek.FRIDAY.value).toList()

object DemoSupport {
    val factory: DemoTimetableFactory? = DebugDemoFactory
}

private object DebugDemoFactory : DemoTimetableFactory {
    override fun create(
        context: Context,
        config: DemoConfig,
    ): TimetableSource {
        // Woodstock by WhenBoat shows its own synthetic shuttle week (ShuttleDemoTimetable).
        if (Variant.current == Variant.Woodstock) {
            val boards =
                context.assets
                    .open("demo/boards.json")
                    .bufferedReader()
                    .use { it.readText() }
            return StaticTimetableSource(ShuttleDemoTimetable.build(boards, config))
        }
        val scenario =
            context.assets
                .open("demo/evening-12-min.json")
                .bufferedReader()
                .use { it.readText() }
        val boards =
            context.assets
                .open("demo/boards.json")
                .bufferedReader()
                .use { it.readText() }
        return StaticTimetableSource(DemoTimetable.build(scenario, boards, config))
    }

    override fun travelTable(): TravelTable = DemoTravel.table

    override fun locationSource(location: DemoLocation?): LocationSource = DemoTravel.source(location)

    override fun seedSettings(settings: AppSettings): AppSettings =
        if (Variant.current == Variant.Woodstock) ShuttleDemoTimetable.seedSettings(settings) else DemoTimetable.seedSettings(settings)
}

private class StaticTimetableSource(
    value: TimetableSnapshot,
) : TimetableSource {
    override val snapshot: StateFlow<TimetableSnapshot> = MutableStateFlow(value)

    override suspend fun sync() = SyncOutcome.NotApplicable

    override suspend fun refreshRealtime() = false

    override fun realtimePollSeconds(): Long? = null

    override suspend fun clear() = Unit
}

/** Pure, so the screenshot tests can build the same synthetic snapshot on the JVM. */
object DemoTimetable {
    private const val TZ = "America/Los_Angeles"
    private const val SF = "sf-ferry-building"
    private const val SEAPLANE = "alameda-seaplane"

    private const val BIKE_MINUTES = 12
    private const val WALK_MINUTES = 15
    private const val MORNING = 8 * 60 + 15
    private const val EVENING = 17 * 60 + 45

    /**
     * A rider who goes to San Francisco in the morning and back in the evening: a bike ride of their own to the
     * Seaplane Lagoon, a walk from the office, and a trip of each kind remembered.
     */
    fun seedSettings(settings: AppSettings): AppSettings =
        settings.copy(
            seed = TripSeed(SEAPLANE, SF),
            terminals = mapOf(SEAPLANE to TerminalTime(BIKE_MINUTES, ownTime = true), SF to TerminalTime(WALK_MINUTES)),
            gettingThereAsked = true,
            carryOver = CarryOver(trips = listOf(SeededTrip(SEAPLANE, SF, MORNING), SeededTrip(SF, SEAPLANE, EVENING)), seen = true),
        )

    private data class Stop(
        val terminal: String,
        val time: LocalTime,
        val pickup: StopAccess = StopAccess.Normal,
        val dropOff: StopAccess = StopAccess.Normal,
    )

    private data class Leg(
        val tripId: String,
        val routeId: String,
        val stops: List<Stop>,
    )

    private const val VERSION = "demo-1"
    private const val TURNAROUND_MINUTES = 5L
    private const val CROSSING_MINUTES = 25L
    private const val COVERAGE_DAYS_BEFORE = 7L
    private const val COVERAGE_DAYS_AFTER = 28L
    private const val SOURCE_NAME = "WhenBoat demo timetable (synthetic, built from golden fixtures)"
    private val zone: ZoneId = ZoneId.of(TZ)

    private fun local(iso: String): LocalTime = parseInstant(iso).atZone(zone).toLocalTime()

    private fun at(
        date: String,
        time: LocalTime,
    ): String =
        formatInstant(
            LocalDate
                .parse(date)
                .atTime(time)
                .atZone(zone)
                .toInstant(),
            TZ,
        )

    /** One weekday's trips, as time-of-day legs. */
    private fun pattern(
        board: DepartureBoard,
        fixtureDay: DayFile,
    ): List<Leg> {
        // San Francisco → Alameda Seaplane, from the canonical evening scenario
        // (both of its service dates folded into one weekday pattern).
        val outbound =
            board.sailings.map { s ->
                Leg(s.tripId, "FX", listOf(Stop(SF, local(s.scheduledDeparture)), Stop(SEAPLANE, local(s.scheduledArrival!!))))
            }
        // The same boats' return legs: depart 5 min after arriving, 25 min crossing.
        val inbound =
            outbound.map { leg ->
                val dep =
                    leg.stops
                        .last()
                        .time
                        .plusMinutes(TURNAROUND_MINUTES)
                Leg("R" + leg.tripId.drop(1), "FX", listOf(Stop(SEAPLANE, dep), Stop(SF, dep.plusMinutes(CROSSING_MINUTES))))
            }
        // Other routes from the boards fixture (multi-stop trips, pickup/drop-off rules).
        val others =
            fixtureDay.trips
                .filterNot { t -> t.stops.map { it.terminal } == listOf(SF, SEAPLANE) }
                .map { t -> Leg(t.tripId, t.routeId, t.stops.map(::stopOf)) }
        return outbound + inbound + others
    }

    private fun stopOf(s: DayStop) = Stop(s.terminal, local(s.departure ?: s.arrival!!), s.pickup, s.dropOff)

    private fun dayFile(
        date: String,
        schedule: ScheduleInfo,
        pattern: List<Leg>,
    ): DayFile {
        val weekday = isoWeekday(date) in WEEKDAYS
        val trips =
            if (!weekday) {
                emptyList()
            } else {
                pattern.map { leg ->
                    val stops =
                        leg.stops.map {
                            DayStop(
                                it.terminal,
                                "demo-${it.terminal}",
                                at(date, it.time),
                                at(date, it.time),
                                it.pickup,
                                it.dropOff,
                            )
                        }
                    DayTrip(tripId = leg.tripId, routeId = leg.routeId, headsign = null, stops = stops)
                }
            }
        val status = if (weekday) DayStatus.Service else DayStatus.NoService
        return DayFile(apiVersion = 1, region = "sfbay", date = date, status = status, timeZone = TZ, schedule = schedule, trips = trips)
    }

    private fun catalog(
        refs: List<TerminalRef>,
        pattern: List<Leg>,
    ): TerminalCatalog {
        fun destinations(id: String) =
            pattern
                .flatMap { leg ->
                    val i = leg.stops.indexOfFirst { it.terminal == id }
                    if (i < 0) emptyList() else leg.stops.drop(i + 1).map { it.terminal }
                }.distinct()
                .filter { it != id }
        val terminals = refs.map { Terminal(it.id, it.name, it.shortName, operator = "demo", destinations = destinations(it.id)) }
        return TerminalCatalog(apiVersion = 1, region = "sfbay", scheduleVersion = VERSION, terminals = terminals, retired = emptyList())
    }

    private fun manifest(coverage: Coverage) =
        Manifest(
            apiVersion = 1,
            region = "sfbay",
            name = "San Francisco Bay (demo)",
            timeZone = TZ,
            schedule = ManifestSchedule(VERSION, true, ManifestSource("demo", SOURCE_NAME, VERSION, null), coverage),
            realtime = ManifestRealtime(supported = false, status = RealtimeStatus.None, observedAt = null),
            operators = listOf(Operator("demo", "Demo operator", "https://whenboat.com", "Synthetic demo data. Not real ferry times.")),
            links = ManifestLinks("/demo/terminals", "/demo/days/{date}", "/demo/realtime", busy = "/demo/busy"),
        )

    /** A synthetic realtime document that cancels [ids] today, for reminder tests. */
    private fun realtime(
        config: DemoConfig,
        today: String,
    ): RealtimeDoc? {
        if (config.cancelledTrips.isEmpty()) return null
        val observed = formatInstant(config.fixedNow.minus(Duration.ofMinutes(1)), TZ)
        val trips = config.cancelledTrips.map { RealtimeTrip(today, it, RealtimeTripStatus.Cancelled, observed, emptyList()) }
        return RealtimeDoc(1, "sfbay", RealtimeStatus.Fresh, observed, observed, trips, emptyList())
    }

    fun build(
        scenarioJson: String,
        boardsJson: String,
        config: DemoConfig,
    ): TimetableSnapshot {
        val scenario = WireJson.parseToJsonElement(scenarioJson).jsonObject
        val board = WireJson.decodeFromJsonElement(DepartureBoard.serializer(), scenario["board"]!!)
        val boardsDoc = WireJson.parseToJsonElement(boardsJson).jsonObject
        val refs = boardsDoc["terminals"]!!.jsonArray.map { WireJson.decodeFromJsonElement(TerminalRef.serializer(), it) }
        val fixtureDay = WireJson.decodeFromJsonElement(DayFile.serializer(), boardsDoc["days"]!!.jsonObject["2026-12-07"]!!)
        val legs = pattern(board, fixtureDay)

        val today = localDate(config.fixedNow, TZ)
        val coverage = Coverage(addDays(today, -COVERAGE_DAYS_BEFORE), addDays(today, COVERAGE_DAYS_AFTER))
        val schedule =
            ScheduleInfo(VERSION, synthetic = true, source = ScheduleSource("demo", SOURCE_NAME, VERSION, null), coverage = coverage)
        val dates = generateSequence(coverage.start) { addDays(it, 1) }.takeWhile { it < coverage.end }
        val days = dates.associateWith { dayFile(it, schedule, legs) }
        return TimetableSnapshot(manifest(coverage), catalog(refs, legs), days, realtime(config, today), lastSyncAt = config.fixedNow)
    }
}
