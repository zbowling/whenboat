package dev.whenboat.core

import dev.whenboat.core.engine.AnswerText
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.RailRole
import dev.whenboat.core.engine.Spoken
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.continuum
import dev.whenboat.core.engine.nextTextChange
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.wayBack
import kotlinx.serialization.json.JsonNull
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
import kotlin.test.assertTrue

/** A sailing picked from the rows (docs/domain/leave-time.md "A picked sailing"), against picked/cases.json. */
@RunWith(Parameterized::class)
class PickedFixtureTest(
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val cases = Fixtures.load("picked/cases.json")["cases"]!!.jsonArray.map { it.jsonObject }

        @JvmStatic
        @Parameterized.Parameters(name = "{0} [{1}]")
        fun cases(): List<Array<Any>> = cases.flatMap { c -> ClockFormat.entries.map { arrayOf<Any>(c["id"].str!!, it) } }
    }

    @Test
    fun matchesGolden() {
        val c = cases.first { it["id"].str == id }
        val sc = Fixtures.load("scenarios/${c["scenario"].str}.json")
        val board = Fixtures.caseBoard(c, sc)
        val plan = Fixtures.casePlan(c, sc)
        val here = Fixtures.here(sc["here"])
        val now = parseInstant((c["now"] ?: sc["now"]).str!!)

        fun answer(picked: String?) = computeAnswer(board, now, plan, sc["deviceTimeZone"].str!!, clock, here = here, picked = picked)
        val a = answer(c["picked"].str)
        // `like`: the scenario's own answer, as without the pick.
        val e = (c["expect"] ?: sc["expect"])!!.jsonObject
        val key = Fixtures.clockKey(clock)

        fun said(o: JsonObject) = Spoken(o["text"].str!!, o["spoken"].str!!)
        val base = answer(null)
        val back = c["back"] as? JsonObject
        assertEquals(back?.let { said(it[key]!!.jsonObject) }, wayBack(a, base, now, clock), "back")
        if (back != null) assertEquals(back["sailingId"].str, base.primary?.sailingId, "back.sailingId")
        if (clock == ClockFormat.H12) {
            (c["backIn"] as? JsonObject)?.forEach { (lang, expected) ->
                assertEquals(said(expected.jsonObject), wayBack(a, base, now, clock, lang), "back in $lang")
            }
        }

        (c["answer"] as? JsonObject)?.let { pinned ->
            assertEquals(false, a.picked, "picked")
            assertEquals(pinned["state"].str, a.state.wire(), "state")
            assertEquals(pinned["primary"].str, a.primary?.sailingId, "primary.sailingId")
            assertEquals(pinned["headline"]!!.jsonObject[key].str, a.text.headline, "headline")
            assertEquals(base.text, a.text, "text")
            return
        }
        assertEquals(e["picked"]?.jsonPrimitive?.boolean ?: false, a.picked, "picked")
        assertEquals(e["state"].str, a.state.wire(), "state")
        val ep = e["primary"] as? JsonObject
        assertEquals(ep?.get("sailingId").str, a.primary?.sailingId, "primary.sailingId")
        assertEquals(ep?.get("leaveBy").str?.let(::parseInstant), a.primary?.leaveBy, "primary.leaveBy")
        assertEquals(ep?.get("secondsRemaining")?.jsonPrimitive?.long, a.primary?.secondsRemaining, "primary.secondsRemaining")
        val en = e["next"] as? JsonObject
        assertEquals(en?.get("sailingId").str, a.next?.sailingId, "next.sailingId")
        assertEquals(en?.get("leaveBy").str?.let(::parseInstant), a.next?.leaveBy, "next.leaveBy")
        val t = e["text"]!!.jsonObject[key]!!.jsonObject
        val notes = t["notes"]!!.jsonArray.map { it.str!! }
        assertEquals(AnswerText(t["headline"].str!!, t["detail"].str!!, t["next"].str, notes, t["zoneNote"].str), a.text, "text")
        assertEquals(e["spoken"]!!.jsonObject[key].str, a.spoken, "spoken")
        // The countdown's next step is the picked boat's own.
        assertTrue(nextTextChange(a, now) > now, "nextTextChange")

        (c["rail"] as? JsonObject)?.let { expected ->
            val rail = continuum(a, board, plan, now, clock, here)
            assertEquals(expected["lit"].str, rail.boats.firstOrNull { it.role == RailRole.Primary }?.sailingId, "lit")
            assertEquals(expected["next"].str, rail.boats.firstOrNull { it.next }?.sailingId, "next")
            expected["listed"]?.takeIf { it !is JsonNull }?.let { listed ->
                val boats = rail.boats.filter { it.role != RailRole.Departed }.map { it.sailingId }
                assertEquals(listed.jsonArray.map { it.str }, boats, "listed")
            }
        }
    }
}
