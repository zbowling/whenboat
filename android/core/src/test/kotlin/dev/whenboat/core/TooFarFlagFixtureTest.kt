package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.FlagAction
import dev.whenboat.core.engine.FlagAnswer
import dev.whenboat.core.engine.TooFarFlag
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.nextTooFarFlag
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.tooFarFromFlag
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** flag/cases.json: what a surface without location takes from the too-far flag, and what the app does with it. */
@RunWith(Parameterized::class)
class TooFarFlagFixtureTest(
    private val family: String,
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("flag/cases.json") }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1} [{2}]")
        fun cases(): List<Array<Any>> =
            listOf("read", "write").flatMap { f ->
                doc[f]!!.jsonArray.map { arrayOf<Any>(f, it.jsonObject["id"].str!!, ClockFormat.H12) }
            } +
                doc["surfaces"]!!.jsonArray.flatMap { c ->
                    ClockFormat.entries.map { arrayOf<Any>("surfaces", c.jsonObject["id"].str!!, it) }
                }

        fun flag(e: JsonElement?): TooFarFlag? {
            val o = e as? JsonObject
            val way = TravelMode.of(o?.get("way").str)
            return if (o == null || way == null) {
                null
            } else {
                TooFarFlag(o["terminal"].str!!, way, parseInstant(o["takenAt"].str!!), o["v"]!!.jsonPrimitive.int)
            }
        }
    }

    private fun case() = doc[family]!!.jsonArray.map { it.jsonObject }.first { it["id"].str == id }

    @Test
    fun matchesGolden() {
        when (family) {
            "read" -> read()
            "surfaces" -> surface()
            else -> write()
        }
    }

    private fun read() {
        val c = case()
        val now = parseInstant(c["now"].str!!)
        val got = tooFarFromFlag(flag(c["flag"]), c["terminal"].str!!, TravelMode.of(c["mode"].str), now)
        val e = c["expect"] as? JsonObject
        if (e == null) {
            assertNull(got, id)
        } else {
            assertEquals(e["mode"].str, got!!.mode.wire, "mode")
            assertEquals(parseInstant(e["until"].str!!), got.until, "until")
            assertEquals(false, got.demo.table || got.demo.location, "demo")
        }
        assertEquals(c["liveActivityEnds"]!!.jsonPrimitive.boolean, got != null, "a countdown for this terminal and way ends")
    }

    private fun surface() {
        val c = case()
        val sc = Fixtures.load("scenarios/${c["scenario"].str}.json")
        val like = Fixtures.load("scenarios/${c["like"].str}.json")["expect"]!!.jsonObject
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
        val now = parseInstant(c["now"].str!!)
        val plan =
            Fixtures.scenarioPlan(sc).copy(
                tooFar = tooFarFromFlag(flag(c["flag"]), board.from.id, TravelMode.of(c["mode"].str), now),
            )
        val a = computeAnswer(board, now, plan, sc["deviceTimeZone"].str!!, clock)
        val key = Fixtures.clockKey(clock)
        val t = like["text"]!!.jsonObject[key]!!.jsonObject
        assertEquals(like["state"].str, a.state.wire(), "state")
        assertEquals(t["headline"].str, a.text.headline, "headline")
        assertEquals(t["detail"].str, a.text.detail, "detail")
        assertEquals(t["next"].str, a.text.next, "next")
        assertEquals(like["spoken"]!!.jsonObject[key].str, a.spoken, "spoken")
        assertEquals((like["primary"] as? JsonObject)?.get("sailingId").str, a.primary?.sailingId, "primary")
    }

    private fun write() {
        val c = case()
        val got: FlagAction =
            nextTooFarFlag(
                flag(c["prev"]),
                FlagAnswer(
                    c["locationOn"]!!.jsonPrimitive.boolean,
                    c["terminal"].str!!,
                    TravelMode.of(c["mode"].str),
                    c["tooFar"]!!.jsonPrimitive.boolean,
                ),
                parseInstant(c["now"].str!!),
            )
        val e = c["expect"]!!.jsonObject
        val want: FlagAction =
            when (e["action"].str) {
                "keep" -> FlagAction.Keep
                "clear" -> FlagAction.Clear
                else -> FlagAction.Write(flag(e["flag"])!!)
            }
        assertEquals(want, got, id)
    }
}
