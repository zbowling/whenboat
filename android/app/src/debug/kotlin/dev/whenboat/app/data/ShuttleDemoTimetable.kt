// Debug-only demo timetable for Woodstock by WhenBoat: a synthetic week of the
// Oakland–Alameda Water Shuttle (route 77075), labelled as such everywhere
// (`Demo timetable`). Built from the golden fixtures' facts, not copied from a
// real timetable: the two docks' names (boards fixture), the 7-minute ride
// (its 9:00 → 9:07 trips) and no Monday boats (the shuttle-monday scenario),
// with a regular synthetic headway in between. Pure, so Woodstock's screenshot
// tests build the very same snapshot on the JVM.
// Rules: docs/platforms/android.md.
package dev.whenboat.app.data

import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.CarryOver
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.formatInstant
import dev.whenboat.core.engine.isoWeekday
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.model.Coverage
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.DayStatus
import dev.whenboat.core.model.DayStop
import dev.whenboat.core.model.DayTrip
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
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import java.time.DayOfWeek
import java.time.Duration
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

object ShuttleDemoTimetable {
    private const val TZ = "America/Los_Angeles"
    private const val ALAMEDA = "alameda-bohol-circle"
    private const val JACK_LONDON = "jack-london-water-shuttle"
    private const val ROUTE = "77075"
    private const val VERSION = "woodstock-demo-1"
    private const val SOURCE_NAME = "Woodstock demo timetable (synthetic, built from golden fixtures)"

    /** From Alameda Landing every [HEADWAY_MINUTES] from [FIRST] to [LAST]; back from Jack London Square [RETURN_AFTER_MINUTES] later. */
    private val FIRST: LocalTime = LocalTime.parse("07:10")
    private val LAST: LocalTime = LocalTime.parse("20:00")
    private const val HEADWAY_MINUTES = 22L
    private const val RIDE_MINUTES = 7L
    private const val RETURN_AFTER_MINUTES = 11L
    private const val COVERAGE_DAYS_BEFORE = 7L
    private const val COVERAGE_DAYS_AFTER = 28L
    private const val STUDY_DOCK_MINUTES = 8
    private const val STUDY_MARGIN_MINUTES = 2
    private val zone: ZoneId = ZoneId.of(TZ)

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

    private fun trip(
        date: String,
        id: String,
        from: String,
        to: String,
        departs: LocalTime,
    ): DayTrip {
        fun stop(
            terminal: String,
            t: LocalTime,
        ) = DayStop(terminal, "demo-$terminal", at(date, t), at(date, t), StopAccess.Normal, StopAccess.Normal)
        return DayTrip(id, ROUTE, null, listOf(stop(from, departs), stop(to, departs.plusMinutes(RIDE_MINUTES))))
    }

    /** Tuesday to Sunday: the pattern; Monday: a service day for the region with no shuttle (as the real one). */
    private fun dayFile(
        date: String,
        schedule: ScheduleInfo,
    ): DayFile {
        val trips =
            if (isoWeekday(date) == DayOfWeek.MONDAY.value) {
                emptyList()
            } else {
                generateSequence(FIRST) { it.plusMinutes(HEADWAY_MINUTES) }
                    .takeWhile { !it.isAfter(LAST) }
                    .flatMap { t ->
                        val back = t.plusMinutes(RETURN_AFTER_MINUTES)
                        sequenceOf(
                            trip(date, "WA%02d%02d".format(t.hour, t.minute), ALAMEDA, JACK_LONDON, t),
                            trip(date, "WJ%02d%02d".format(back.hour, back.minute), JACK_LONDON, ALAMEDA, back),
                        )
                    }.toList()
            }
        return DayFile(
            apiVersion = 1,
            region = "sfbay",
            date = date,
            status = DayStatus.Service,
            timeZone = TZ,
            schedule = schedule,
            trips = trips,
        )
    }

    private fun realtime(
        config: DemoConfig,
        today: String,
    ): RealtimeDoc? {
        if (config.cancelledTrips.isEmpty()) return null
        val observed = formatInstant(config.fixedNow.minus(Duration.ofMinutes(1)), TZ)
        val trips = config.cancelledTrips.map { RealtimeTrip(today, it, RealtimeTripStatus.Cancelled, observed, emptyList()) }
        return RealtimeDoc(1, "sfbay", RealtimeStatus.Fresh, observed, observed, trips, emptyList())
    }

    /**
     * The example timing the design study shows, 8 minutes to each dock and 2 early, so the demo's screens can be
     * compared with docs/design/studies/woodstock. Not the app's defaults.
     */
    fun seedSettings(settings: AppSettings): AppSettings =
        settings.copy(
            terminals = listOf(ALAMEDA, JACK_LONDON).associateWith { TerminalTime(STUDY_DOCK_MINUTES) },
            bufferMinutes = STUDY_MARGIN_MINUTES,
            carryOver = CarryOver(seen = true),
        )

    fun build(
        boardsJson: String,
        config: DemoConfig,
    ): TimetableSnapshot {
        val refs =
            WireJson
                .parseToJsonElement(boardsJson)
                .jsonObject["terminals"]!!
                .jsonArray
                .map { WireJson.decodeFromJsonElement(TerminalRef.serializer(), it) }
                .filter { it.id == ALAMEDA || it.id == JACK_LONDON }
        val terminals =
            refs.map { r ->
                Terminal(r.id, r.name, r.shortName, operator = "demo", destinations = listOf(if (r.id == ALAMEDA) JACK_LONDON else ALAMEDA))
            }
        val today = localDate(config.fixedNow, TZ)
        val coverage = Coverage(addDays(today, -COVERAGE_DAYS_BEFORE), addDays(today, COVERAGE_DAYS_AFTER))
        val schedule =
            ScheduleInfo(VERSION, synthetic = true, source = ScheduleSource("demo", SOURCE_NAME, VERSION, null), coverage = coverage)
        val dates = generateSequence(coverage.start) { addDays(it, 1) }.takeWhile { it < coverage.end }
        val manifest =
            Manifest(
                apiVersion = 1,
                region = "sfbay",
                name = "Oakland Alameda Water Shuttle (demo)",
                timeZone = TZ,
                schedule = ManifestSchedule(VERSION, true, ManifestSource("demo", SOURCE_NAME, VERSION, null), coverage),
                realtime = ManifestRealtime(supported = false, status = RealtimeStatus.None, observedAt = null),
                operators = listOf(Operator("demo", "Demo operator", "https://whenboat.com", "Synthetic demo data. Not real ferry times.")),
                links = ManifestLinks("/demo/terminals", "/demo/days/{date}", "/demo/realtime"),
            )
        val catalog =
            TerminalCatalog(apiVersion = 1, region = "sfbay", scheduleVersion = VERSION, terminals = terminals, retired = emptyList())
        return TimetableSnapshot(
            manifest,
            catalog,
            dates.associateWith { dayFile(it, schedule) },
            realtime(config, today),
            lastSyncAt = config.fixedNow,
        )
    }
}
