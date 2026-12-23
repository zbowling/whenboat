package dev.whenboat.core

import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.AnswerText
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.EstimateKind
import dev.whenboat.core.engine.RowKind
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.glanceNextChange
import dev.whenboat.core.engine.nextTextChange
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.spokenAnswer
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonObject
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
        val plan = Fixtures.scenarioPlan(sc)
        val here = Fixtures.here(sc["here"])
        val now = parseInstant(sc["now"].str!!)
        val a = computeAnswer(board, now, plan, sc["deviceTimeZone"].str!!, clock, here = here)
        val e = sc["expect"]!!.jsonObject
        val key = Fixtures.clockKey(clock)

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

        val t = e["text"]!!.jsonObject[key]!!.jsonObject
        val expected =
            AnswerText(
                headline = t["headline"].str!!,
                detail = t["detail"].str!!,
                next = t["next"].str,
                notes = t["notes"]!!.jsonArray.map { it.str!! },
                zoneNote = t["zoneNote"].str,
            )
        assertEquals(expected, a.text, "text")

        // The single refresh instant: next local midnight, the countdown/leave-by boundary, an estimate's expiry, or location's.
        val nextChange = parseInstant(e["nextChange"].str!!)
        assertEquals(nextChange, nextTextChange(a, now), "nextChange")
        // Glance surfaces never take location (nor a too-far fix), and drop only the minute countdown, which they
        // never show, and the departed row's arrival (they don't show the boat you're on).
        val typed =
            (
                if (here == null && plan.tooFar == null) {
                    a
                } else {
                    computeAnswer(board, now, plan.copy(tooFar = null), sc["deviceTimeZone"].str!!, clock)
                }
            ).copy(departedUntil = null)
        val glance = glanceNextChange(typed, now)
        val leaving = typed.state in setOf(AnswerState.Leave, AnswerState.LeaveNow, AnswerState.Untimed)
        if (leaving) {
            assertTrue(glance >= nextTextChange(typed, now), "glanceNextChange")
        } else {
            assertEquals(nextTextChange(typed, now), glance, "glanceNextChange")
        }

        // The engine's spoken answer, footnote and rows (the UI renders them unchanged).
        assertEquals(e["spoken"]!!.jsonObject[key].str, a.spoken, "spoken")
        assertEquals(a.spoken, spokenAnswer(a, board, plan, clock, now, here), "spokenAnswer")
        assertEquals(Fixtures.segments(e["footnoteSegments"]!!.jsonObject[key]), a.footnote.map(Fixtures::wire), "footnoteSegments")
        assertEquals(e["footnoteSpoken"]!!.jsonObject[key]!!.jsonArray.map { it.str }, a.footnote.map { it.spoken }, "footnoteSpoken")
        (e["rows"] as? JsonObject)?.let { rows ->
            val expected = rows[key]!!.jsonArray.map { Fixtures.rowWords(it.jsonObject) }
            assertEquals(expected, a.rows.map(Fixtures::rowWords), "rows")
            val departed = e["departed"]!!.jsonObject[key] as? JsonObject
            assertEquals(departed?.let(Fixtures::rowWords), a.departed?.let(Fixtures::rowWords), "departed")
            a.departed?.let { assertEquals(RowKind.Departed, it.kind) }
        }
        // Sanity: the estimate enum round-trips to the fixture vocabulary.
        assert(EstimateKind.entries.any { it.name.lowercase() == e["estimate"].str })
    }
}

fun AnswerState.wire(): String = name.replaceFirstChar { it.lowercase() }
