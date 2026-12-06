package dev.whenboat.core

import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.AnswerText
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.EstimateKind
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.glanceNextChange
import dev.whenboat.core.engine.nextTextChange
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(Parameterized::class)
class ScenarioFixtureTest(
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        @JvmStatic
        @Parameterized.Parameters(name = "{0} [{1}]")
        fun cases(): List<Array<Any>> =
            Fixtures.scenarioIds().flatMap { id ->
                ClockFormat.entries.map { arrayOf<Any>(id, it) }
            }
    }

    @Test
    fun matchesGolden() {
        val sc = Fixtures.load("scenarios/$id.json")
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
        val planJson = sc["plan"]!!.jsonObject
        val plan =
            Plan(planJson["accessMinutes"]!!.jsonPrimitive.int, planJson["marginMinutes"]!!.jsonPrimitive.int, planJson["placeLabel"].str)
        val now = parseInstant(sc["now"].str!!)
        val a = computeAnswer(board, now, plan, sc["deviceTimeZone"].str!!, clock)
        val e = sc["expect"]!!.jsonObject

        assertEquals(e["state"].str, a.state.wire(), "state")
        val ep = e["primary"] as? JsonObject
        assertEquals(ep?.get("sailingId").str, a.primary?.sailingId, "primary.sailingId")
        assertEquals(ep?.get("leaveBy").str?.let(::parseInstant), a.primary?.leaveBy, "primary.leaveBy")
        assertEquals(ep?.get("secondsRemaining")?.jsonPrimitive?.long, a.primary?.secondsRemaining, "primary.secondsRemaining")
        val en = e["next"] as? JsonObject
        assertEquals(en?.get("sailingId").str, a.next?.sailingId, "next.sailingId")
        assertEquals(en?.get("leaveBy").str?.let(::parseInstant), a.next?.leaveBy, "next.leaveBy")
        assertEquals((e["missed"] as? JsonObject)?.get("sailingId").str, a.missed?.sailingId, "missed")
        assertEquals(e["estimate"].str, a.estimate.name.lowercase(), "estimate")

        val t = e["text"]!!.jsonObject[if (clock == ClockFormat.H12) "h12" else "h24"]!!.jsonObject
        val expected =
            AnswerText(
                headline = t["headline"].str!!,
                detail = t["detail"].str!!,
                next = t["next"].str,
                notes = t["notes"]!!.jsonArray.map { it.str!! },
                zoneNote = t["zoneNote"].str,
            )
        assertEquals(expected, a.text, "text")

        // The single refresh instant: next local midnight or the countdown/leave-by boundary.
        val nextChange = parseInstant(e["nextChange"].str!!)
        assertEquals(nextChange, nextTextChange(a, now), "nextChange")
        // Glance surfaces drop only the minute countdown, which they never show.
        val glance = glanceNextChange(a, now)
        val leaving = a.state == AnswerState.Leave || a.state == AnswerState.LeaveNow
        if (leaving) assertTrue(glance >= nextChange, "glanceNextChange") else assertEquals(nextChange, glance, "glanceNextChange")
        // Sanity: the estimate enum round-trips to the fixture vocabulary.
        assert(EstimateKind.entries.any { it.name.lowercase() == e["estimate"].str })
    }
}

fun AnswerState.wire(): String = name.replaceFirstChar { it.lowercase() }
