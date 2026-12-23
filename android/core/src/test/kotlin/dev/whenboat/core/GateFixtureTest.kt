package dev.whenboat.core

import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.GateNext
import dev.whenboat.core.engine.atTerminalText
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.gateLabel
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import kotlin.test.assertEquals

/** The gate a boat leaves from (docs/domain/leave-time.md "The gate"), against gates/cases.json. */
class GateFixtureTest {
    private val doc = Fixtures.load("gates/cases.json")

    private fun cases(family: String) =
        doc[family]!!
            .jsonObject["cases"]!!
            .jsonArray
            .map { it.jsonObject }

    private fun DepartureBoard.withGates(gates: JsonObject) =
        copy(sailings = sailings.map { it.copy(gate = (gates[it.tripId] ?: gates["*"]).str ?: it.gate) })

    /** The case's expected [field] in [clock]. */
    private fun JsonObject.want(
        field: String,
        clock: ClockFormat,
    ) = this["expect"]!!.jsonObject[field]!!.jsonObject[Fixtures.clockKey(clock)].str

    @Test
    fun labels() {
        for (l in doc["labels"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(l["expect"].str, gateLabel(l["gate"].str!!, l["lang"].str!!), l["lang"].str)
        }
    }

    @Test
    fun answers() {
        for (c in cases("answers")) {
            val sc = Fixtures.load("scenarios/${c["scenario"].str}.json")
            val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), sc["board"]!!)
            for (clock in ClockFormat.entries) {
                val id = "${c["id"].str} [$clock]"

                fun answer(on: DepartureBoard) =
                    computeAnswer(
                        on,
                        parseInstant(sc["now"].str!!),
                        Fixtures.scenarioPlan(sc),
                        sc["deviceTimeZone"].str!!,
                        clock,
                        here = Fixtures.here(sc["here"]),
                        picked = c["picked"].str,
                    )
                val a = answer(board.withGates(c["gates"]!!.jsonObject))
                assertEquals(c.want("detail", clock), a.text.detail, "$id detail")
                assertEquals(c.want("spoken", clock), a.spoken, "$id spoken")
                // Nothing but the detail and what's heard changes.
                val plain = answer(board)
                assertEquals(plain.text.copy(detail = ""), a.text.copy(detail = ""), "$id text")
                assertEquals(plain.state, a.state, "$id state")
                assertEquals(plain.rows, a.rows, "$id rows")
            }
        }
    }

    @Test
    fun atTerminal() {
        for (c in cases("atTerminal")) {
            val next = c["next"]!!.jsonObject
            for (clock in ClockFormat.entries) {
                val got =
                    atTerminalText(
                        now = parseInstant(c["now"].str!!),
                        departure = parseInstant(c["departure"].str!!),
                        ferry = parseInstant(c["ferry"].str!!),
                        next = GateNext(parseInstant(next["ferry"].str!!), next["arrival"].str?.let(::parseInstant)),
                        accessTo = AccessTo.entries.first { it.name.equals(c["accessTo"].str, ignoreCase = true) },
                        timeZone = c["timeZone"].str!!,
                        clock = clock,
                        gate = c["gate"].str,
                    )
                val id = "${c["id"].str} [$clock]"
                assertEquals(c.want("detail", clock), got.detail, "$id detail")
                assertEquals(c.want("next", clock), got.next, "$id next")
                assertEquals(c.want("spoken", clock), got.spoken, "$id spoken")
            }
        }
    }

    @Test
    fun live() {
        for (c in cases("live")) {
            for (clock in ClockFormat.entries) {
                val out =
                    LiveFixtureTest().liveOut(c["group"].str!!, c["case"].str!!, clock, ENGLISH) {
                        it.withGates(c["gates"]!!.jsonObject)
                    }
                val face = out.content!!.face
                val id = "${c["id"].str} [$clock]"
                val lines =
                    c["expect"]!!
                        .jsonObject["lines"]!!
                        .jsonArray
                        .map { it.jsonObject[Fixtures.clockKey(clock)].str }
                assertEquals(lines, face.lines.map { it?.text }, "$id lines")
                assertEquals(c.want("spoken", clock), face.spoken, "$id spoken")
            }
        }
    }
}
