package dev.whenboat.app

import dev.whenboat.app.data.SuspendedBoats
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.here.TripSide
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.RouteContext
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.rows
import dev.whenboat.app.ui.showable
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.Band
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Held
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.HoldKey
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.PacedPlan
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.Suspension
import dev.whenboat.core.engine.TooFar
import dev.whenboat.core.engine.TravelBasis
import dev.whenboat.core.engine.TravelDemo
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.marked
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.readSuspensions
import dev.whenboat.core.model.DateStatus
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
import dev.whenboat.core.model.RealtimeStop
import dev.whenboat.core.model.RealtimeTrip
import dev.whenboat.core.model.RealtimeTripStatus
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.StopAccess
import dev.whenboat.core.model.TelemetrySource
import dev.whenboat.core.model.Terminal
import dev.whenboat.core.model.TerminalCatalog
import dev.whenboat.core.model.TerminalRef
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import java.time.Instant
import kotlin.test.assertEquals

/** Which rows show, which one is highlighted, what a tap shows, estimates and the full timetable's days, against rows/cases.json. */
class RowsFixtureTest {
    private val doc = WireJson.parseToJsonElement(TestFixtures.text("rows/cases.json")).jsonObject

    private fun board(json: JsonElement) = WireJson.decodeFromJsonElement(DepartureBoard.serializer(), json)

    /** The usual time a route carries beside the scenario's own [plan]. */
    private fun side(plan: Plan) = TripSide(GettingThere.Walk, UsualTime(plan.accessMinutes, UsualSource.Typed, null), "usual")

    private fun inputs(
        board: DepartureBoard,
        now: Instant,
        suspensions: List<Suspension> = emptyList(),
        clock: ClockFormat = ClockFormat.H12,
    ): UiInputs {
        val snapshot = snapshotOf(board).copy(suspended = SuspendedBoats(suspensions, Instant.MAX))
        return UiInputs(snapshot, AppSettings.fresh(), emptyList(), now, board.timeZone, clock)
    }

    @Test
    fun rowsListedHighlightedAndTapped() {
        for (c in doc["cases"]!!.jsonArray.map { it.jsonObject }) {
            val id = c.text("id")
            val scenario = WireJson.parseToJsonElement(TestFixtures.text("scenarios/${c.text("scenario")}.json")).jsonObject
            val now = parseInstant(c.text("now") ?: scenario.text("now")!!)
            val routes = c["routes"] as? JsonObject
            val suspensions = readSuspensions(c["suspensions"] as? JsonArray)
            val board =
                board(scenario["board"]!!)
                    .let { b -> b.copy(sailings = b.sailings.map { it.copy(routeId = routes?.text(it.tripId) ?: it.routeId) }) }
                    .marked(suspensions)
            val plan = plan(scenario, atFrom = c["atFrom"] != null)
            val here = here(scenario["here"])
            val zone = scenario.text("deviceTimeZone")!!
            val answer = computeAnswer(board, now, plan, zone, ClockFormat.H12, here = here, picked = c.text("picked"))
            val expect = c["expect"]!!.jsonObject
            val (listed, shows) = listOf("listed", "shows").map { expect[it]!!.texts() }
            val selected = expect.text("selected")

            val inputs = inputs(board, now, suspensions)
            val rows = rows(board, answer, inputs)
            assertEquals(listed, rows.map { it.sailingId }, "$id listed")
            assertEquals(listed.filter { it == selected }, rows.filter { it.selected }.map { it.sailingId }, "$id selected")
            assertEquals(listed.filter { it in shows }, rows.filter { it.shows }.map { it.sailingId }, "$id shows")

            // The full timetable of the same trip, which has another day's picked boat too.
            val terminals = inputs.snapshot.terminals
            val route = RouteContext(terminals[0], terminals[1], plan, TelemetrySource.Browse, side(plan))
            val main = MainUiState(true, demo = true, answer = answer, showable = answer.showable, route = route, here = here)
            val all = timetableUiState(inputs, board.from.id, board.to.id, null, main).sections.flatMap { it.rows }
            assertEquals(listOfNotNull(selected), all.filter { it.selected }.map { it.sailingId }, "$id selected in the timetable")
            assertEquals(shows, all.filter { it.shows }.map { it.sailingId }, "$id shows in the timetable")
        }
    }

    /** `est. 5:30`, and the row as TalkBack hears it, on the main screen and in the full timetable. */
    @Test
    fun estimatesShownAndHeard() {
        for (c in doc["estimates"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }) {
            val scenario = WireJson.parseToJsonElement(TestFixtures.text("scenarios/${c.text("scenario")}.json")).jsonObject
            val now = parseInstant(c.text("now") ?: scenario.text("now")!!)
            val suspensions = readSuspensions(c["suspensions"] as? JsonArray)
            val board = board(scenario["board"]!!.jsonObject.patched(c["sailings"]!!.jsonObject)).marked(suspensions)
            for ((clock, key) in listOf(ClockFormat.H12 to "h12", ClockFormat.H24 to "h24")) {
                val plan = plan(scenario, atFrom = c["atFrom"] != null)
                val answer = computeAnswer(board, now, plan, scenario.text("deviceTimeZone")!!, clock, picked = c.text("picked"))
                val inputs = inputs(board, now, suspensions, clock)
                val departed = mainUiState(inputs, BrowseRoute(board.from.id, board.to.id)).departed
                val main =
                    (listOfNotNull(departed) + rows(board, answer, inputs))
                        .associate { it.sailingId to (it.estimate to it.spokenDeparture) }
                val terminals = inputs.snapshot.terminals
                val route = RouteContext(terminals[0], terminals[1], plan, TelemetrySource.Browse, side(plan))
                val state = MainUiState(true, demo = true, answer = answer, showable = answer.showable, route = route)
                val all =
                    timetableUiState(inputs, board.from.id, board.to.id, null, state)
                        .sections
                        .flatMap { it.rows }
                        .associate { it.sailingId to (it.estimate to it.spoken) }
                for (e in c["expect"]!!.jsonArray.map { it.jsonObject }) {
                    val want = (e["estimate"] as? JsonObject)?.text(key) to e["heard"]!!.jsonObject.text(key)!!
                    val id = e.text("sailingId")!!
                    assertEquals(want, main[id], "${c.text("id")} $key")
                    assertEquals(want, all[id], "${c.text("id")} $key in the timetable")
                }
            }
        }
    }

    @Test
    fun theFullTimetablesDays() {
        for (c in doc["timetableDates"]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }) {
            val board = board(c["board"]!!)
            val inputs = inputs(board, parseInstant(c.text("now")!!))
            val sections = timetableUiState(inputs, board.from.id, board.to.id, null).sections
            assertEquals(c["expect"]!!.texts(), sections.map { it.date }, c.text("id"))
        }
    }
}

private fun JsonObject.text(key: String): String? = this[key]?.jsonPrimitive?.contentOrNull

private fun JsonObject.int(key: String): Int = this[key]!!.jsonPrimitive.int

/** A board with [patches] laid over its sailings, by id. */
private fun JsonObject.patched(patches: JsonObject): JsonObject {
    val sailings =
        this["sailings"]!!.jsonArray.map { s ->
            val sailing = s.jsonObject
            (patches[sailing.text("id")] as? JsonObject)?.let { JsonObject(sailing + it) } ?: sailing
        }
    return JsonObject(this + ("sailings" to JsonArray(sailings)))
}

private fun JsonElement.texts() = jsonArray.map { it.jsonPrimitive.content }

/** A scenario's plan, as far as the rows depend on it. */
private fun plan(
    scenario: JsonObject,
    atFrom: Boolean,
): Plan {
    val p = scenario["plan"]!!.jsonObject
    val far = scenario["tooFar"] as? JsonObject
    val minutes = p.int("accessMinutes")
    val usual = UsualTime(minutes, UsualSource.Typed, null)
    return Plan(
        accessMinutes = minutes,
        marginMinutes = p.int("marginMinutes"),
        untimed = p.text("untimed") == "true",
        tooFar = far?.let { TooFar(TravelMode.of(it.text("mode"))!!, parseInstant(it.text("until")!!), TravelDemo()) },
        paced = if (atFrom) PacedPlan(minutes, false, TravelBasis.Usual(usual), usual, atFrom = true) else null,
    )
}

/** A scenario's `here`, or null. */
private fun here(json: JsonElement?): Here? {
    val h = json as? JsonObject ?: return null

    fun band(b: JsonElement?): Band? =
        (b as? JsonObject)?.let {
            Band(
                it.int("loMinutes"),
                it.int("hiMinutes"),
                it.int("reachMinutes"),
                parseInstant(it.text("observedAt")!!),
                it.text("confident") == "true",
            )
        }
    return Here(
        mode = TravelMode.of(h.text("mode"))!!,
        status = HereStatus.entries.first { it.name.equals(h.text("status"), ignoreCase = true) },
        offReason = OffReason.of(h.text("offReason")),
        band = band(h["band"]),
        other = band(h["other"]),
        held =
            (h["held"] as? JsonObject)?.let {
                val key = it["key"]!!.jsonObject
                Held(
                    HoldKey(key.text("terminal")!!, TravelMode.of(key.text("mode"))!!, key.int("T")),
                    it.int("basisMinutes"),
                    band(it["band"])!!,
                )
            },
    )
}

/** [board] as the app would hold it: a day file for each date it covers, and its estimates and cancellations as realtime. */
private fun snapshotOf(board: DepartureBoard): TimetableSnapshot {
    val terminals =
        listOf(board.from to board.to, board.to to board.from).map { (t: TerminalRef, other: TerminalRef) ->
            Terminal(t.id, t.name, t.shortName, operator = "fixture", destinations = listOf(other.id))
        }

    fun trip(s: Sailing) =
        DayTrip(
            tripId = s.tripId,
            routeId = s.routeId,
            stops =
                listOf(
                    DayStop(board.from.id, "from", s.scheduledDeparture, s.scheduledDeparture, s.boarding, StopAccess.Normal),
                    DayStop(board.to.id, "to", s.scheduledArrival, s.scheduledArrival, StopAccess.Normal, s.alighting),
                ),
        )
    val days =
        board.dates.filter { it.status == DateStatus.Service || it.status == DateStatus.NoService }.associate { d ->
            val trips = board.sailings.filter { it.serviceDate == d.date }.map(::trip)
            val status = if (trips.isEmpty()) DayStatus.NoService else DayStatus.Service
            d.date to DayFile(1, REGION, d.date, status, board.timeZone, board.schedule, trips)
        }
    val live = board.sailings.filter { it.predictedDeparture != null || it.status == SailingStatus.Cancelled }
    val observed = live.firstNotNullOfOrNull { it.predictionObservedAt }
    val realtime =
        RealtimeDoc(
            apiVersion = 1,
            region = REGION,
            status = RealtimeStatus.Fresh,
            observedAt = observed,
            fetchedAt = observed,
            trips =
                live.map { s ->
                    val status = if (s.status == SailingStatus.Cancelled) RealtimeTripStatus.Cancelled else RealtimeTripStatus.Scheduled
                    val stop = RealtimeStop(board.from.id, s.predictedDeparture, skipped = false)
                    RealtimeTrip(s.serviceDate, s.tripId, status, s.predictionObservedAt, listOf(stop))
                },
            alerts = emptyList(),
        ).takeIf { live.isNotEmpty() }
    val version = board.schedule.version
    val source = ManifestSource("fixture", "Fixture", version, null)
    val manifest =
        Manifest(
            apiVersion = 1,
            region = REGION,
            name = "Fixture",
            timeZone = board.timeZone,
            schedule = ManifestSchedule(version, true, source, board.schedule.coverage),
            realtime = ManifestRealtime(supported = true, status = RealtimeStatus.None, observedAt = null),
            operators = listOf(Operator("fixture", "Fixture operator", "https://example.invalid", "Fixture data")),
            links = ManifestLinks("/fixture/terminals", "/fixture/days/{date}", "/fixture/realtime"),
        )
    return TimetableSnapshot(manifest, TerminalCatalog(1, REGION, version, terminals, emptyList()), days, realtime)
}

/** The first part of the fixture boards' sailing ids. */
private const val REGION = "fx"
