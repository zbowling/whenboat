package dev.whenboat.core

import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.AnswerText
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DeliverKind
import dev.whenboat.core.engine.ReconcileKind
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.SavedReminder
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.deliver
import dev.whenboat.core.engine.glanceNextChange
import dev.whenboat.core.engine.marked
import dev.whenboat.core.engine.nextTextChange
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.readSuspensions
import dev.whenboat.core.engine.reconcile
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

private val doc by lazy { Fixtures.load("suspensions/cases.json") }

private fun board(
    sc: JsonObject,
    c: JsonObject,
): DepartureBoard {
    val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
    val routes = c["routes"]?.jsonObject
    val list = c["suspensions"]!!.jsonArray
    val read = readSuspensions(list)
    assertEquals(list.size, read.size, "every entry is well formed")
    return board
        .copy(sailings = board.sailings.map { it.copy(routeId = routes?.get(it.tripId).str ?: it.routeId) })
        .marked(read)
}

/** Boats an operator's alert calls suspended (docs/domain/suspensions.md): suspensions/cases.json `answers`. */
@RunWith(Parameterized::class)
class SuspensionFixtureTest(
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val cases by lazy { doc["answers"]!!.jsonArray.map { it.jsonObject } }

        @JvmStatic
        @Parameterized.Parameters(name = "{0} [{1}]")
        fun cases(): List<Array<Any>> = cases.flatMap { c -> ClockFormat.entries.map { arrayOf<Any>(c["id"].str!!, it) } }
    }

    @Test
    fun matchesGolden() {
        val c = cases.first { it["id"].str == id }
        val sc = Fixtures.load("scenarios/${c["scenario"].str}.json")
        val like = c["like"] != null
        val e = (if (like) sc else c)["expect"]!!.jsonObject
        val now = parseInstant((c["now"] ?: sc["now"]).str!!)
        val board = board(sc, c)
        for ((state, ids) in c["marked"]!!.jsonObject) {
            val got =
                board.sailings
                    .filter {
                        it.suspension
                            ?.state
                            ?.name
                            ?.lowercase() == state
                    }.map { it.id }
            assertEquals(ids.jsonArray.map { it.str }, got, state)
        }
        val a = computeAnswer(board, now, Fixtures.casePlan(c, sc), sc["deviceTimeZone"].str!!, clock, picked = c["picked"].str)
        val key = Fixtures.clockKey(clock)
        assertEquals(e["state"].str, a.state.wire(), "state")
        assertEquals(e["picked"]?.jsonPrimitive?.boolean ?: false, a.picked, "picked")
        val p = e["primary"] as? JsonObject
        assertEquals(p?.get("sailingId").str, a.primary?.sailingId, "primary.sailingId")
        assertEquals(p?.get("leaveBy").str?.let(::parseInstant), a.primary?.leaveBy, "primary.leaveBy")
        assertEquals(p?.get("secondsRemaining")?.jsonPrimitive?.long, a.primary?.secondsRemaining, "primary.secondsRemaining")
        val n = e["next"] as? JsonObject
        assertEquals(n?.get("sailingId").str, a.next?.sailingId, "next.sailingId")
        assertEquals(n?.get("leaveBy").str?.let(::parseInstant), a.next?.leaveBy, "next.leaveBy")
        val t = e["text"]!!.jsonObject[key]!!.jsonObject
        val notes = t["notes"]!!.jsonArray.map { it.str!! }
        val text = AnswerText(t["headline"].str!!, t["detail"].str!!, t["next"].str, notes, t["zoneNote"].str, t["lead"].str)
        assertEquals(text, a.text, "text")
        assertEquals(e["spoken"]!!.jsonObject[key].str, a.spoken, "spoken")
        val change = e["nextChange"].str?.let(::parseInstant)
        if (change != null) assertEquals(change, nextTextChange(a, now), "nextChange")
        if (!like && e["footnoteSegments"] != null) {
            val segments = e["footnoteSegments"]!!.jsonObject[key]!!.jsonArray
            assertEquals(segments.map(Fixtures::segment), a.footnote.map(Fixtures::wire), "footnoteSegments")
            assertEquals(e["footnoteSpoken"]!!.jsonObject[key]!!.jsonArray.map { it.str }, a.footnote.map { it.spoken }, "footnoteSpoken")
        }
        // With no countdown, a glance surface redraws when the screen does.
        if (change != null && a.state == AnswerState.Suspended) {
            assertEquals(change, glanceNextChange(a, now), "glance nextChange")
        }
        if (!like && clock == ClockFormat.H12) {
            for ((sailing, status) in e["rows"]!!.jsonObject) {
                assertEquals(status.str, a.rows.first { it.sailingId == sailing }.text, sailing)
            }
        }
    }
}

/** A reminder armed on a suspended boat, and the list as received. */
class SuspensionReminderTest {
    @Test
    fun theAlertSaysTheBoatMayNotRun() {
        val sc = Fixtures.load("scenarios/evening-12-min.json")
        for (c in doc["reminders"]!!.jsonArray.map { it.jsonObject }) {
            val board = board(sc, c)
            val now = parseInstant(c["now"].str!!)
            val s = board.sailings.first { it.id == c["sailing"].str }
            val r =
                SavedReminder(
                    key = "k",
                    sailingId = s.id,
                    serviceDate = s.serviceDate,
                    tripId = s.tripId,
                    fromId = board.from.id,
                    toId = board.to.id,
                    scheduledDeparture = parseInstant(s.scheduledDeparture),
                    fireAt = now,
                    accessMinutes = 15,
                    marginMinutes = 5,
                    sound = ReminderSound.Horn,
                )
            assertEquals(ReconcileKind.Keep, reconcile(r, board, now, ClockFormat.H12).action)
            for (clock in ClockFormat.entries) {
                val out = deliver(r, board, now, clock)
                assertEquals(DeliverKind.Show, out.action)
                assertEquals(c["body"]!!.jsonObject[Fixtures.clockKey(clock)].str, out.text.body, c["id"].str)
            }
        }
    }

    @Test
    fun keepsTheWellFormedEntries() {
        val good = """{"route":"FX","service":"ferry","start":null,"until":"2026-12-07T19:10:00-08:00","state":"suspended"}"""
        val bad =
            listOf(
                good.replace("\"FX\"", "77075"),
                good.replace("19:10", "soon"),
                good.replace("\"suspended\"", "\"over\""),
                good.replace("\"start\":null", "\"start\":\"soon\""),
                "null",
            )
        val list = Fixtures.json.parseToJsonElement("[${(listOf(good) + bad).joinToString(",")}]").jsonArray
        assertEquals(listOf("FX"), readSuspensions(list).map { it.route })
        assertEquals(emptyList(), readSuspensions(null))
    }
}
