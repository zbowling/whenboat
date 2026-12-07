package dev.whenboat.app

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.BrowseSettings
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.Manifest
import dev.whenboat.core.model.ManifestLinks
import dev.whenboat.core.model.ManifestRealtime
import dev.whenboat.core.model.ManifestSchedule
import dev.whenboat.core.model.ManifestSource
import dev.whenboat.core.model.Operator
import dev.whenboat.core.model.RealtimeStatus
import dev.whenboat.core.model.ScheduleOperator
import dev.whenboat.core.model.Terminal
import dev.whenboat.core.model.TerminalCatalog
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.jsonObject
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate

/**
 * A two-operator timetable as real data, for the app's model and screenshot
 * tests: the "standing" world of the shared fixture `operators/cases.json`
 * with the operators' real names and `synthetic: false`, so the footnote and
 * About read as they will with Golden Gate Ferry on. San Francisco Bay Ferry
 * covers the winter; Golden Gate Ferry's feed ends Sat 2026-12-12, its
 * standing schedule is carried forward to Sun 2027-01-10, and it has lapsed
 * from Mon 2027-01-11. Every time in it is made up.
 */
object TwoOperators {
    const val MON = "2026-12-07"
    const val MON14 = "2026-12-14"
    const val JAN10 = "2027-01-10"
    const val JAN11 = "2027-01-11"
    private const val CARRIED_FROM = "2026-12-13"
    private const val ZONE = "America/Los_Angeles"

    private val world by lazy {
        val text =
            TestFixtures
                .text("operators/cases.json")
                .replace("WhenBoat fixture ferries A (synthetic)", "San Francisco Bay Ferry")
                .replace("WhenBoat fixture ferries B (synthetic)", "Golden Gate Ferry")
                .replace("WhenBoat golden fixture (synthetic, not a real timetable)", "San Francisco Bay Ferry + Golden Gate Ferry")
                .replace("\"synthetic\": true", "\"synthetic\": false")
        WireJson
            .parseToJsonElement(text)
            .jsonObject["worlds"]!!
            .jsonObject["standing"]!!
            .jsonObject
    }

    private val terminals by lazy { WireJson.decodeFromJsonElement(ListSerializer(Terminal.serializer()), world["terminals"]!!) }
    private val operators by lazy { WireJson.decodeFromJsonElement(ListSerializer(ScheduleOperator.serializer()), world["operators"]!!) }
    private val days by lazy { WireJson.decodeFromJsonElement(MapSerializer(String.serializer(), DayFile.serializer()), world["days"]!!) }

    /** The world's day file for [date]: its own, or the same weekday pattern in the same part of the season. */
    fun day(date: String): DayFile {
        days[date]?.let { return it }
        val weekend = LocalDate.parse(date).dayOfWeek in setOf(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY)
        val template =
            when {
                date >= JAN11 -> days.getValue(JAN11)
                date >= CARRIED_FROM -> days.getValue(if (weekend) JAN10 else MON14)
                else -> days.getValue(if (weekend) JAN10 else MON).copy(carriedForward = null)
            }
        val moved = WireJson.encodeToString(DayFile.serializer(), template).replace("${template.date}T", "${date}T")
        return WireJson.decodeFromString(DayFile.serializer(), moved).copy(date = date)
    }

    /** What a device holds at [now]: the manifest, the catalog and the day files from yesterday for nine days. */
    fun snapshot(now: Instant): TimetableSnapshot {
        val schedule = days.getValue(MON).schedule
        val start = addDays(localDate(now, ZONE), -1)
        val manifest =
            Manifest(
                apiVersion = 1,
                region = "sfbay",
                name = "San Francisco Bay",
                timeZone = ZONE,
                schedule =
                    ManifestSchedule(
                        version = schedule.version,
                        synthetic = false,
                        source = ManifestSource("sfbay", "San Francisco Bay Ferry + Golden Gate Ferry", "fixture-1", null),
                        coverage = schedule.coverage,
                        operators = operators,
                    ),
                realtime = ManifestRealtime(supported = false, status = RealtimeStatus.None, observedAt = null),
                operators =
                    listOf(
                        Operator(
                            "sfbayferry",
                            "San Francisco Bay Ferry",
                            "https://sanfranciscobayferry.com",
                            "Timetable data from San Francisco Bay Ferry.",
                        ),
                        Operator(
                            "goldengateferry",
                            "Golden Gate Ferry",
                            "https://www.goldengate.org/ferry/",
                            "Timetable data from Golden Gate Ferry.",
                        ),
                    ),
                links = ManifestLinks(terminals = "", day = "", realtime = ""),
            )
        return TimetableSnapshot(
            manifest = manifest,
            catalog = TerminalCatalog(1, "sfbay", schedule.version, terminals, emptyList()),
            days = (0L until 9L).map { addDays(start, it) }.associateWith(::day),
            lastSyncAt = now,
        )
    }

    /** Browsing from the shared terminal, 10 min to the terminal + 5 min margin. */
    fun browsing(to: String) = AppSettings(browse = BrowseSettings(from = "sf-ferry-building", to = to))
}
