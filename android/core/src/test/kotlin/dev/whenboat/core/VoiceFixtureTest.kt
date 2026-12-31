package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.RouteLine
import dev.whenboat.core.engine.ShuttleDirection
import dev.whenboat.core.engine.TerminalOption
import dev.whenboat.core.engine.Voice
import dev.whenboat.core.engine.VoiceAlert
import dev.whenboat.core.engine.VoiceDialog
import dev.whenboat.core.engine.VoiceEnd
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.routeLine
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.TerminalRef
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

/** siri/cases.json: what Siri, Shortcuts and Spotlight say (docs/domain/siri.md). */
@RunWith(Parameterized::class)
class VoiceFixtureTest(
    private val group: String,
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("siri/cases.json") }
        private val CLOCKED = listOf("answers", "nextFerries", "cancel", "sailingEntities", "shuttle")
        private val PLAIN = listOf("routes", "terminals", "reminded", "missingSailings")

        private fun ids(group: String) = doc[group]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject["id"].str!! }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1} [{2}]")
        fun cases(): List<Array<Any>> =
            CLOCKED.flatMap { g -> ids(g).flatMap { id -> ClockFormat.entries.map { arrayOf<Any>(g, id, it) } } } +
                PLAIN.flatMap { g -> ids(g).map { arrayOf<Any>(g, it, ClockFormat.H12) } } +
                listOf(arrayOf<Any>("messages", "messages", ClockFormat.H12))
    }

    private val key get() = Fixtures.clockKey(clock)
    private val case get() =
        doc[group]!!
            .jsonObject["cases"]!!
            .jsonArray
            .map { it.jsonObject }
            .first { it["id"].str == id }

    private fun terminal(e: JsonElement?) = Fixtures.json.decodeFromJsonElement(TerminalRef.serializer(), e!!)

    private fun board(e: JsonElement?) = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), e!!)

    private fun dialog(o: JsonObject) = VoiceDialog(o["full"].str!!, o["supporting"].str!!)

    private fun expected() = case["expect"]!!.jsonObject[key]!!.jsonObject

    @Test
    fun matchesGolden() {
        when (group) {
            "routes" -> routes()
            "answers" -> answers()
            "nextFerries" -> nextFerries()
            "terminals" -> terminals()
            "reminded" -> reminded()
            "cancel" -> cancel()
            "sailingEntities" -> sailingEntities()
            "missingSailings" -> missingSailings()
            "shuttle" -> shuttle()
            else -> messages()
        }
    }

    private fun routes() {
        val e = case["expect"]!!.jsonObject
        assertEquals(RouteLine(e["text"].str!!, e["spoken"].str!!), routeLine(terminal(case["from"]), terminal(case["to"])))
    }

    private fun scenario(): Pair<JsonObject, dev.whenboat.core.engine.Answer> {
        val sc = Fixtures.load("scenarios/${case["scenario"].str}.json")
        val b = board(sc["board"])
        val a = computeAnswer(b, parseInstant(sc["now"].str!!), Fixtures.scenarioPlan(sc), sc["deviceTimeZone"].str!!, clock)
        return sc to a
    }

    private fun answers() {
        val (sc, a) = scenario()
        val b = board(sc["board"])
        val got = Voice.answerDialog(a, b.from, b.to, case["demo"]!!.jsonPrimitive.boolean, case["also"].str)
        assertEquals(dialog(expected()), got)
    }

    private fun nextFerries() {
        val (sc, a) = scenario()
        val got =
            Voice.nextFerriesDialog(
                a,
                board(sc["board"]),
                parseInstant(sc["now"].str!!),
                clock,
                case["demo"]!!.jsonPrimitive.boolean,
            )
        assertEquals(dialog(expected()), got)
    }

    private fun terminals() {
        val options =
            case["options"]!!.jsonArray.map {
                TerminalOption(terminal(it.jsonObject["terminal"]), it.jsonObject["sailings"]!!.jsonPrimitive.int)
            }
        val end = if (case["end"].str == "from") VoiceEnd.From else VoiceEnd.To
        val r = Voice.terminalChoice(terminal(case["fixed"]), end, options, case["remembered"].str)
        val e = case["expect"]!!.jsonObject
        assertEquals(e["pick"].str, r.pick?.id, "pick")
        assertEquals(e["others"]!!.jsonArray.map { it.str }, r.others.map { it.id }, "others")
        assertEquals(e["also"].str, r.also, "also")
        assertEquals(e["message"].str, r.message, "message")
    }

    private fun reminded() {
        assertEquals(case["expect"].str, Voice.reminded(terminal(case["from"]), terminal(case["to"]), case["text"].str!!))
    }

    private fun cancel() {
        val alerts =
            case["alerts"]!!.jsonArray.map {
                val o = it.jsonObject
                VoiceAlert(
                    o["key"].str!!,
                    parseInstant(o["scheduledDeparture"].str!!),
                    o["timeZone"].str!!,
                    terminal(o["from"]),
                    terminal(o["to"]),
                )
            }
        val r = Voice.cancelChoice(alerts, parseInstant(case["now"].str!!), clock)
        val e = expected()
        assertEquals(e["key"].str, r.key, "key")
        assertEquals(e["ask"].str, r.ask, "ask")
        assertEquals(e["text"].str, r.text, "text")
    }

    private fun sailingEntities() {
        val c = case
        val r =
            Voice.sailingEntity(
                parseInstant(c["departure"].str!!),
                c["leaveBy"].str?.let(::parseInstant),
                parseInstant(c["now"].str!!),
                c["timeZone"].str!!,
                terminal(c["from"]),
                terminal(c["to"]),
                clock,
            )
        val e = expected()
        assertEquals(e["title"].str, r.title, "title")
        assertEquals(e["subtitle"].str, r.subtitle, "subtitle")
    }

    private fun missingSailings() {
        val got = Voice.missingSailing(board(case["board"]), case["serviceDate"].str!!, parseInstant(case["now"].str!!))
        assertEquals(case["expect"].str, got)
    }

    private fun shuttle() {
        val s = doc["shuttle"]!!.jsonObject
        val plan = Fixtures.plan(s["plan"]!!.jsonObject)
        val now = parseInstant(case["now"].str!!)
        val directions =
            case["order"]!!.jsonArray.map {
                val b = board(s["boards"]!!.jsonObject[it.str!!])
                ShuttleDirection(computeAnswer(b, now, plan, s["deviceTimeZone"].str!!, clock), b.from, b.to)
            }
        assertEquals(dialog(expected()), Voice.shuttleDialog(directions, case["at"].str, case["demo"]!!.jsonPrimitive.boolean))
    }

    private fun messages() {
        val m = doc["messages"]!!.jsonObject
        for (c in m["needsTimetable"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(c["expect"].str, Voice.needsTimetable(c["appName"].str!!))
        }
        for (c in m["pickTerminal"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(c["expect"].str, Voice.pickTerminal(c["appName"].str!!))
        }
        for (c in m["notificationsOff"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(c["expect"].str, Voice.notificationsOff(c["appName"].str!!))
        }
        for (c in m["minutesNeeded"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(c["expect"].str, Voice.minutesNeeded(c["appName"].str!!))
        }
        for (c in m["sameTerminal"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(c["expect"].str, Voice.sameTerminal(terminal(c["terminal"])))
        }
        for (c in m["noRoute"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(c["expect"].str, Voice.noRoute(terminal(c["from"]), terminal(c["to"])))
        }
        assertEquals(m["sailingGone"].str, Voice.SAILING_GONE)
        assertEquals(m["terminalGone"].str, Voice.TERMINAL_GONE)
        assertEquals(m["whichWay"].str, Voice.WHICH_WAY)
        assertEquals(m["noAlert"].str, Voice.NO_ALERT)
        assertEquals(m["demo"].str, Voice.DEMO)
    }
}
