package dev.whenboat.core

import dev.whenboat.core.engine.LotRule
import dev.whenboat.core.engine.lotShare
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.places
import dev.whenboat.core.model.BusyDoc
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals

/** lots/cases.json: how busy the ferry lots look on the 3D Bay (docs/flows/parked-cars.md). */
class LotsFixtureTest {
    @Serializable
    private class Rule(
        override val at: String,
        override val away: List<String>,
        override val back: Int,
    ) : LotRule

    private val fixtures = Fixtures.load("lots/cases.json")
    private val usual = fixtures["rule"]!!

    @Test
    fun share() {
        val zone = fixtures["timeZone"]!!.jsonPrimitive.content
        for (c in fixtures["cases"]!!.jsonArray.map { it.jsonObject }) {
            val rule = Fixtures.json.decodeFromJsonElement(Rule.serializer(), c["rule"] ?: usual)
            val doc = c["doc"]!!.takeUnless { it is JsonNull }?.let { Fixtures.json.decodeFromJsonElement(BusyDoc.serializer(), it) }
            val got = lotShare(rule, doc, zone, parseInstant(c["at"]!!.jsonPrimitive.content))
            assertEquals(c["share"]!!.jsonPrimitive.double, got, 0.0005, c["id"]!!.jsonPrimitive.content)
        }
    }

    @Test
    fun taken() {
        for (c in fixtures["places"]!!.jsonArray.map { it.jsonObject }) {
            val spaces = c["counts"]!!.jsonArray.sumOf { it.jsonPrimitive.int }
            val got = places(spaces, c["most"]!!.jsonPrimitive.double, c["share"]!!.jsonPrimitive.double)
            assertEquals(c["expect"]!!.jsonPrimitive.int, got, c["id"]!!.jsonPrimitive.content)
        }
    }
}
