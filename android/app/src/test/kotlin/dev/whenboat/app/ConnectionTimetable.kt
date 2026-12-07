package dev.whenboat.app

import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.WireJson
import dev.whenboat.core.engine.ConnectionRule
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
import dev.whenboat.core.model.RealtimeStatus
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.StopAccess
import dev.whenboat.core.model.Terminal
import dev.whenboat.core.model.TerminalCatalog
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant

/**
 * A week of the real shuttle and Oakland ferry shape for the connection
 * surfaces, built as day files from the connections fixture's `operator`
 * cases (service/fixtures/connections/cases.json: real timetable times on
 * synthetic boards, `synthetic: true`), so the app's own path runs end to
 * end: day files → boards → `:core connections` → the timetable rows.
 *
 * Mon 2026-12-07 no shuttle (operator-monday), Tue 8 to Thu 10 the Tue–Thu
 * table (operator-tue-thu, moved), Fri 11 (operator-friday), Sat 12 and
 * Sun 13 (operator-sat-sun, no South San Francisco ferries).
 *
 * The operator cases have only the direction towards Oakland. So that
 * `Towards Alameda` has rows and ferries too, each shuttle and ferry trip is
 * also run backwards at the same times (`R` + its trip id, Jack London →
 * Alameda Landing, San Francisco or South San Francisco → Oakland): synthetic,
 * only to show that direction stays unlabelled while it's off.
 */
object ConnectionTimetable {
    const val ZONE = "America/Los_Angeles"
    const val BOHOL = "alameda-bohol-circle"
    const val JACK_LONDON = "jack-london-water-shuttle"
    const val OAKLAND = "oakland"
    const val SF = "sf-ferry-building"
    const val SSF = "south-san-francisco"
    private const val VERSION = "fixture-1"

    const val MON = "2026-12-07"
    const val TUE = "2026-12-08"
    const val FRI = "2026-12-11"
    const val SAT = "2026-12-12"

    /** Tue 2026-12-08 6:00 AM: before the first shuttle, so the whole day is listed. */
    val TUE_MORNING: Instant = parseInstant("2026-12-08T06:00:00-08:00")

    /** Fri 2026-12-11 6:00 AM. */
    val FRI_MORNING: Instant = parseInstant("2026-12-11T06:00:00-08:00")

    private val fixture: JsonObject by lazy { WireJson.parseToJsonElement(TestFixtures.text("connections/cases.json")).jsonObject }

    /** The fixtures' `config.connections`: the rules exactly as the catalog will publish them. */
    val configRules: List<ConnectionRule> by lazy {
        WireJson.decodeFromJsonElement(
            ListSerializer(ConnectionRule.serializer()),
            fixture["config"]!!.jsonObject["connections"]!!,
        )
    }

    /** An operator case by id (`operator-tue-thu`, …), its dates moved from its own to [date]. */
    fun case(
        id: String,
        date: String? = null,
    ): JsonObject {
        val raw =
            fixture["operator"]!!
                .jsonObject["cases"]!!
                .jsonArray
                .map { it.jsonObject }
                .first { it["id"]!!.jsonPrimitive.content == id }
        if (date == null) return raw
        val own = board(raw["shown"]!!).dates.single().date
        return WireJson.parseToJsonElement(raw.toString().replace(own, date)).jsonObject
    }

    /** A case's `expect` for `h12` or `h24`: every shuttle's label (null for none), in board order. */
    fun expectedLabels(
        case: JsonObject,
        clock: String,
        field: String = "label",
    ): List<String?> =
        case["expect"]!!.jsonObject[clock]!!.jsonArray.map { row ->
            row.jsonObject[field]
                ?.takeIf { it.toString() != "null" }
                ?.jsonPrimitive
                ?.content
        }

    private fun board(json: kotlinx.serialization.json.JsonElement): DepartureBoard =
        WireJson.decodeFromJsonElement(DepartureBoard.serializer(), json)

    private fun trip(
        tripId: String,
        routeId: String,
        from: String,
        to: String,
        s: Sailing,
    ): DayTrip {
        val arrives = s.scheduledArrival ?: s.scheduledDeparture
        return DayTrip(
            tripId = tripId,
            routeId = routeId,
            stops =
                listOf(
                    DayStop(from, "fx-$from", s.scheduledDeparture, s.scheduledDeparture, s.boarding, StopAccess.Normal),
                    DayStop(to, "fx-$to", arrives, arrives, StopAccess.Normal, s.alighting),
                ),
        )
    }

    private fun day(
        date: String,
        case: JsonObject,
    ): DayFile {
        val boards = listOf(board(case["shown"]!!)) + case["ferries"]!!.jsonArray.map(::board)
        val trips =
            boards.flatMap { b ->
                b.sailings.flatMap { s ->
                    listOf(
                        trip(s.tripId, s.routeId, b.from.id, b.to.id, s),
                        trip("R${s.tripId}", s.routeId, b.to.id, b.from.id, s),
                    )
                }
            }
        val schedule = boards.first().schedule
        return DayFile(1, "sfbay", date, DayStatus.Service, ZONE, schedule, trips)
    }

    /** The week as the app holds it, synthetic (the timetable shows `Demo`). */
    fun snapshot(): TimetableSnapshot {
        val days =
            linkedMapOf(
                MON to day(MON, case("operator-monday")),
                TUE to day(TUE, case("operator-tue-thu")),
                "2026-12-09" to day("2026-12-09", case("operator-tue-thu", "2026-12-09")),
                "2026-12-10" to day("2026-12-10", case("operator-tue-thu", "2026-12-10")),
                FRI to day(FRI, case("operator-friday")),
                SAT to day(SAT, case("operator-sat-sun")),
                "2026-12-13" to day("2026-12-13", case("operator-sat-sun", "2026-12-13")),
            )
        val coverage = Coverage(MON, "2026-12-14")
        val tue = case("operator-tue-thu")
        val refs =
            (
                listOf(
                    board(tue["shown"]!!),
                ) + tue["ferries"]!!.jsonArray.map(::board)
            ).flatMap { listOf(it.from, it.to) }.distinctBy { it.id }
        val terminals =
            refs.map { r ->
                val destinations =
                    when (r.id) {
                        BOHOL -> listOf(JACK_LONDON)
                        JACK_LONDON -> listOf(BOHOL)
                        OAKLAND -> listOf(SF, SSF)
                        else -> listOf(OAKLAND)
                    }
                Terminal(r.id, r.name, r.shortName, operator = "fixture", destinations = destinations)
            }
        val source = ManifestSource("fixture", "WhenBoat golden fixture (synthetic, not a real timetable)", VERSION, null)
        val manifest =
            Manifest(
                apiVersion = 1,
                region = "sfbay",
                name = "San Francisco Bay",
                timeZone = ZONE,
                schedule = ManifestSchedule(VERSION, true, source, coverage),
                realtime = ManifestRealtime(supported = false, status = RealtimeStatus.None, observedAt = null),
                operators = listOf(Operator("fixture", "Fixture operator", "https://example.invalid", "Fixture data")),
                links = ManifestLinks("/fixture/terminals", "/fixture/days/{date}", "/fixture/realtime"),
            )
        return TimetableSnapshot(
            manifest,
            TerminalCatalog(1, "sfbay", VERSION, terminals, emptyList()),
            days,
            realtime = null,
            lastSyncAt = TUE_MORNING,
        )
    }
}
