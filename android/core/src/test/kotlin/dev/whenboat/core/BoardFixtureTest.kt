package dev.whenboat.core

import dev.whenboat.core.engine.BuildInput
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.buildBoard
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.Coverage
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.PairTerminal
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.TerminalRef
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

@RunWith(Parameterized::class)
class BoardFixtureTest(
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("boards/cases.json") }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}")
        fun cases(): List<Array<Any>> = doc["cases"]!!.jsonArray.map { arrayOf<Any>(it.jsonObject["id"].str!!) }
    }

    @Test
    fun matchesGolden() {
        val json = Fixtures.json
        val terminals = doc["terminals"]!!.jsonArray.map { json.decodeFromJsonElement(TerminalRef.serializer(), it) }
        val days = doc["days"]!!.jsonObject.mapValues { json.decodeFromJsonElement(DayFile.serializer(), it.value) }
        val c = doc["cases"]!!.jsonArray.map { it.jsonObject }.first { it["id"].str == id }
        val realtime = json.decodeFromJsonElement(RealtimeDoc.serializer(), c["realtime"] ?: doc["realtime"]!!)
        val window = c["window"]!!.jsonObject
        val board =
            buildBoard(
                BuildInput(
                    region = "sfbay",
                    timeZone = "America/Los_Angeles",
                    from = PairTerminal(terminals.first { it.id == c["from"].str }),
                    to = PairTerminal(terminals.first { it.id == c["to"].str }),
                    feedCoverage = days.getValue("2026-12-07").schedule.coverage,
                    cached = json.decodeFromJsonElement(Coverage.serializer(), c["cached"]!!),
                    days = days,
                    window = DateWindow(window["start"].str!!, window["days"]!!.jsonPrimitive.int),
                    realtime = if (c["useRealtime"]!!.jsonPrimitive.boolean) realtime else null,
                    now = parseInstant(c["now"].str!!),
                ),
            )
        val expected = json.decodeFromJsonElement(DepartureBoard.serializer(), c["expect"]!!)
        assertEquals(parseInstant(expected.generatedAt), parseInstant(board.generatedAt), "generatedAt")
        assertEquals(expected.copy(generatedAt = ""), board.copy(generatedAt = ""))
    }
}
