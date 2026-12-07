package dev.whenboat.core

import dev.whenboat.core.engine.CONNECTIONS_NOTE
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ConnectionKind
import dev.whenboat.core.engine.ConnectionPlace
import dev.whenboat.core.engine.ConnectionRule
import dev.whenboat.core.engine.connectionText
import dev.whenboat.core.engine.connections
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/**
 * connections/cases.json: shuttle-to-ferry connection rows (`cases`,
 * `operator`) and their text (`labels`), in 12 h and 24 h.
 */
@RunWith(Parameterized::class)
class ConnectionFixtureTest(
    private val family: String,
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("connections/cases.json") }

        private fun cases(family: String): List<JsonObject> =
            when (family) {
                "cases" -> doc["cases"]!!.jsonArray
                else -> doc[family]!!.jsonObject["cases"]!!.jsonArray
            }.map { it.jsonObject }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1} [{2}]")
        fun cases(): List<Array<Any>> =
            listOf("cases", "operator", "labels").flatMap { f ->
                cases(f).flatMap { c -> ClockFormat.entries.map { arrayOf<Any>(f, c["id"].str!!, it) } }
            }
    }

    private fun board(e: kotlinx.serialization.json.JsonElement) = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), e)

    @Test
    fun matchesGolden() {
        val c = cases(family).first { it["id"].str == id }
        val key = Fixtures.clockKey(clock)
        if (family == "labels") {
            assertEquals(doc["labels"]!!.jsonObject["note"].str, CONNECTIONS_NOTE)
            val kind = Fixtures.json.decodeFromJsonElement(ConnectionKind.serializer(), JsonPrimitive(c["kind"].str!!))
            val ferries =
                c["ferries"]!!.jsonArray.map {
                    ConnectionPlace(it.jsonObject["place"].str!!, parseInstant(it.jsonObject["departure"].str!!))
                }
            val text = connectionText(kind, ferries, c["timeZone"].str!!, clock)
            val e = c["expect"]!!.jsonObject[key]!!.jsonObject
            assertEquals(e["label"].str to e["spoken"].str, text.label to text.spoken)
            return
        }
        val rule = Fixtures.json.decodeFromJsonElement(ConnectionRule.serializer(), c["rule"]!!)
        val rows = connections(board(c["shown"]!!), c["ferries"]!!.jsonArray.map(::board), rule, clock)
        // `departure` is compared as an instant, the rest exactly.
        val expected =
            c["expect"]!!.jsonObject[key]!!.jsonArray.map { r ->
                val o = r.jsonObject
                listOf(
                    o["sailingId"].str,
                    o["connections"]!!.jsonArray.map {
                        val x = it.jsonObject
                        Triple(x["sailingId"].str, x["terminal"].str, parseInstant(x["departure"].str!!))
                    },
                    o["label"].str,
                    o["spoken"].str,
                )
            }
        val actual =
            rows.map { r ->
                listOf(
                    r.sailingId,
                    r.connections.map { Triple(it.sailingId, it.terminal, parseInstant(it.departure)) },
                    r.label,
                    r.spoken,
                )
            }
        assertEquals(expected, actual)
    }

    @Test
    fun configIsTheRuleTheCasesUse() {
        // Once, not per case: the published config is the toFerry rule the cases use (v1: no fromFerry).
        if (family != "labels" || clock != ClockFormat.H12 || id != cases("labels").first()["id"].str) return
        val config = doc["config"]!!.jsonObject["connections"]!!.jsonArray
        assertEquals(1, config.size)
        assertEquals(
            Fixtures.json.decodeFromJsonElement(ConnectionRule.serializer(), config[0]),
            Fixtures.json.decodeFromJsonElement(ConnectionRule.serializer(), doc["cases"]!!.jsonArray[0].jsonObject["rule"]!!),
        )
    }
}
