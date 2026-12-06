package dev.whenboat.core

import dev.whenboat.core.engine.AccessTotal
import dev.whenboat.core.engine.WalkEstimate
import dev.whenboat.core.engine.WalkEstimateKind
import dev.whenboat.core.engine.accessTotal
import dev.whenboat.core.engine.walkEstimate
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

private fun JsonElement?.doubleOrNull(): Double? = if (this == null || this is JsonNull) null else jsonPrimitive.double

private fun JsonElement?.intOrNullValue(): Int? = if (this == null || this is JsonNull) null else jsonPrimitive.intOrNull

@RunWith(Parameterized::class)
class EstimateFixtureTest(
    private val group: String,
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("estimates/cases.json") }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}: {1}")
        fun cases(): List<Array<Any>> =
            listOf("walk", "access").flatMap { g ->
                doc[g]!!.jsonArray.map { arrayOf<Any>(g, it.jsonObject["id"].str!!) }
            }
    }

    @Test
    fun matchesGolden() {
        val c = doc[group]!!.jsonArray.map { it.jsonObject }.first { it["id"].str == id }
        val input = c["input"]!!.jsonObject
        val e = c["expect"]!!.jsonObject
        if (group == "walk") {
            val r =
                walkEstimate(
                    input["pathMeters"].doubleOrNull(),
                    input["paceKmh"].doubleOrNull(),
                    input["straightLineMeters"].doubleOrNull(),
                )
            val kind =
                when (e["kind"].str) {
                    "range" -> WalkEstimateKind.Range
                    "single" -> WalkEstimateKind.Single
                    else -> WalkEstimateKind.AskMinutes
                }
            assertEquals(WalkEstimate(kind, e["minMinutes"].intOrNullValue(), e["maxMinutes"].intOrNullValue(), e["text"].str!!), r)
        } else {
            val r =
                accessTotal(
                    mode = input["mode"].str!!,
                    minutes = input["minutes"]!!.jsonPrimitive.int,
                    includesParkingAndWalk = (input["includesParkingAndWalk"] as? kotlinx.serialization.json.JsonPrimitive)?.booleanOrNull,
                    parkingAndWalkMinutes = input["parkingAndWalkMinutes"].intOrNullValue(),
                )
            val expected =
                AccessTotal(
                    totalMinutes = e["totalMinutes"]!!.jsonPrimitive.int,
                    needsParkingAnswer = e["needsParkingAnswer"]?.jsonPrimitive?.boolean ?: false,
                )
            assertEquals(expected, r)
        }
    }
}
