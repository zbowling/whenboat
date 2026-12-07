package dev.whenboat.core

import dev.whenboat.core.engine.BuildInput
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.buildBoard
import dev.whenboat.core.engine.locationApplies
import dev.whenboat.core.engine.operatorAlerts
import dev.whenboat.core.engine.operatorLine
import dev.whenboat.core.engine.operatorRanges
import dev.whenboat.core.engine.operatorWords
import dev.whenboat.core.engine.pairHere
import dev.whenboat.core.engine.pairOperators
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.Coverage
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.PairTerminal
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.ScheduleOperator
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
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

/**
 * operators/cases.json (docs/domain/leave-time.md "Several operators"): pair
 * operators, per-pair coverage, carried-forward dates, realtime per operator,
 * and the footnote's operator words.
 */
@RunWith(Parameterized::class)
class OperatorsFixtureTest(
    private val family: String,
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("operators/cases.json") }
        private val FAMILIES =
            listOf(
                "boards",
                "pairOperators",
                "locationEstimates",
                "pairHere",
                "operatorWords",
                "operatorLine",
                "operatorRanges",
                "operatorAlerts",
            )

        private fun cases(family: String): List<JsonObject> =
            (doc[family] as? JsonArray ?: doc[family]!!.jsonObject["cases"]!!.jsonArray).map { it.jsonObject }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1}")
        fun cases(): List<Array<Any>> = FAMILIES.flatMap { f -> cases(f).map { arrayOf<Any>(f, it["id"].str!!) } }
    }

    private val json = Fixtures.json

    private fun board(c: JsonObject) = json.decodeFromJsonElement(DepartureBoard.serializer(), c["board"]!!)

    @Test
    fun matchesGolden() {
        val c = cases(family).first { it["id"].str == id }
        when (family) {
            "boards" -> {
                builtBoard(c)
            }

            "pairOperators" -> {
                val from = json.decodeFromJsonElement(PairTerminal.serializer(), c["from"]!!)
                val to = json.decodeFromJsonElement(PairTerminal.serializer(), c["to"]!!)
                val expected = (c["expect"] as? JsonArray)?.map { it.str!! }
                assertEquals(expected, pairOperators(from, to))
            }

            "locationEstimates" -> {
                val from = json.decodeFromJsonElement(PairTerminal.serializer(), c["from"]!!)
                val to = json.decodeFromJsonElement(PairTerminal.serializer(), c["to"]!!)
                assertEquals(c["expect"]!!.jsonPrimitive.boolean, locationApplies(from, to))
            }

            "operatorWords" -> {
                val names = c["names"]!!.jsonArray.map { it.str!! }
                val words = operatorWords(names, c["synthetic"]!!.jsonPrimitive.boolean, c["carriedForward"]!!.jsonPrimitive.boolean)
                assertEquals(c["expect"].str, words)
            }

            "operatorLine" -> {
                assertEquals(c["expect"].str, operatorLine(board(c), c["date"].str!!))
            }

            "pairHere" -> {
                val got = pairHere(Fixtures.here(c["here"]), c["applies"]!!.jsonPrimitive.boolean)
                assertEquals(Fixtures.here(c["expect"]), got)
            }

            "operatorRanges" -> {
                val schedule = c["schedule"]!!.jsonObject
                val operators = schedule["operators"]?.let { json.decodeFromJsonElement(ListSerializer(ScheduleOperator.serializer()), it) }
                val got = operatorRanges(operators, schedule["synthetic"]!!.jsonPrimitive.boolean)
                assertEquals(c["expect"]!!.jsonArray.map { it.str }, got)
            }

            else -> {
                val e = c["expect"]!!.jsonObject
                val got = operatorAlerts(board(c))
                assertEquals(e["show"]!!.jsonPrimitive.boolean, got.show, "show")
                assertEquals(e["name"].str, got.name, "name")
            }
        }
    }

    private fun builtBoard(c: JsonObject) {
        val world = doc["worlds"]!!.jsonObject[c["world"].str!!]!!.jsonObject
        val terminals = world["terminals"]!!.jsonArray.map { json.decodeFromJsonElement(PairTerminal.serializer(), it) }
        val days = world["days"]!!.jsonObject.mapValues { json.decodeFromJsonElement(DayFile.serializer(), it.value) }
        val operators =
            world["operators"]
                ?.takeUnless { it is JsonNull }
                ?.let { json.decodeFromJsonElement(ListSerializer(ScheduleOperator.serializer()), it) }
        val window = c["window"]!!.jsonObject
        val board =
            buildBoard(
                BuildInput(
                    region = "sfbay",
                    timeZone = "America/Los_Angeles",
                    from = terminals.first { it.id == c["from"].str },
                    to = terminals.first { it.id == c["to"].str },
                    feedCoverage = json.decodeFromJsonElement(Coverage.serializer(), world["feedCoverage"]!!),
                    operators = operators,
                    cached = json.decodeFromJsonElement(Coverage.serializer(), c["cached"]!!),
                    days = days,
                    window = DateWindow(window["start"].str!!, window["days"]!!.jsonPrimitive.int),
                    realtime =
                        if (c["useRealtime"]!!.jsonPrimitive.boolean) {
                            json.decodeFromJsonElement(RealtimeDoc.serializer(), world["realtime"]!!)
                        } else {
                            null
                        },
                    now = parseInstant(c["now"].str!!),
                ),
            )
        val expected = json.decodeFromJsonElement(DepartureBoard.serializer(), c["expect"]!!)
        assertEquals(parseInstant(expected.generatedAt), parseInstant(board.generatedAt), "generatedAt")
        assertEquals(expected.copy(generatedAt = ""), board.copy(generatedAt = ""))
    }
}
