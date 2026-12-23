package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.SavedReminder
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.evaluate
import dev.whenboat.core.engine.glanceText
import dev.whenboat.core.engine.liveCountdownText
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import java.time.Duration
import kotlin.test.assertEquals

/**
 * glance/cases.json: the absolute title and ferry of a scenario's answer, and
 * the live countdown line from the function the app's countdown calls
 * ([liveCountdownText]) for an alert armed on that sailing with the case's
 * minutes.
 */
@RunWith(Parameterized::class)
class GlanceFixtureTest(
    private val family: String,
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("glance/cases.json") }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1} [{2}]")
        fun cases(): List<Array<Any>> =
            doc["answers"]!!.jsonArray.flatMap { c ->
                ClockFormat.entries.map { arrayOf<Any>("answers", c.jsonObject["scenario"].str!!, it) }
            } +
                doc["live"]!!.jsonArray.flatMap { c ->
                    ClockFormat.entries.map { arrayOf<Any>("live", c.jsonObject["id"].str!!, it) }
                }
    }

    private val h get() = if (clock == ClockFormat.H12) "h12" else "h24"

    private fun plan(json: kotlinx.serialization.json.JsonObject) =
        Plan(json["accessMinutes"]!!.jsonPrimitive.int, json["marginMinutes"]!!.jsonPrimitive.int, json["placeLabel"].str)

    @Test
    fun matchesGolden() {
        if (family == "answers") answers() else live()
    }

    private fun answers() {
        val c = doc["answers"]!!.jsonArray.map { it.jsonObject }.first { it["scenario"].str == id }
        val sc = Fixtures.load("scenarios/$id.json")
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
        val answer = computeAnswer(board, parseInstant(sc["now"].str!!), Fixtures.scenarioPlan(sc), sc["deviceTimeZone"].str!!, clock)
        val g = glanceText(answer, clock, tooFarWay = Fixtures.scenarioPlan(sc).tooFar?.mode)
        val e = c["expect"]!!.jsonObject[h]!!.jsonObject
        assertEquals(e["title"].str, g.title, "title")
        assertEquals(e["ferry"].str, g.ferry, "ferry")
        e["detail"].str?.let { assertEquals(it, g.detail, "detail") }
        // Android shows the too-far hint as the detail, under the title.
        e["third"].str?.let { assertEquals(it, g.next ?: g.detail, "third") }
    }

    private fun live() {
        val c = doc["live"]!!.jsonArray.map { it.jsonObject }.first { it["id"].str == id }
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), c["board"]!!)
        val now = parseInstant(c["now"].str!!)
        val plan = plan(c["plan"]!!.jsonObject)
        val sailingId = c["sailingId"].str!!
        val e = c["expect"]!!.jsonObject
        assertEquals(
            parseInstant(e["leaveBy"].str!!),
            evaluate(board.sailings.first { it.id == sailingId }, now, plan).leaveBy,
            "leaveBy",
        )
        // What the app's countdown shows (LiveUpdate): the sailing's alert, armed from
        // the timetable with these minutes before any estimate arrived.
        val s = board.sailings.first { it.id == sailingId }
        val scheduled = parseInstant(s.scheduledDeparture)
        val saved =
            SavedReminder(
                key = "${board.region}|${s.serviceDate}|${s.tripId}|${board.from.id}",
                sailingId = sailingId,
                serviceDate = s.serviceDate,
                tripId = s.tripId,
                fromId = board.from.id,
                toId = board.to.id,
                scheduledDeparture = scheduled,
                fireAt = scheduled.minus(Duration.ofMinutes((plan.accessMinutes + plan.marginMinutes).toLong())),
                accessMinutes = plan.accessMinutes,
                marginMinutes = plan.marginMinutes,
                sound = ReminderSound.Horn,
            )
        val shown = liveCountdownText(saved, board, now, clock, board.timeZone)
        assertEquals(parseInstant(e["leaveBy"].str!!), shown.leaveBy, "leaveBy")
        assertEquals(e[h]!!.jsonObject["line"].str, shown.title, "line")
        assertEquals(e[h]!!.jsonObject["route"].str, shown.route, "route")
    }
}
