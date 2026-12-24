package dev.whenboat.core

import dev.whenboat.core.engine.ADULT_FROM
import dev.whenboat.core.engine.AgeAnswer
import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.TEEN_FROM
import dev.whenboat.core.engine.ageGroup
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals

/** age/cases.json: the rider's age group from the app store's answer (docs/flows/age.md). */
class AgeRuleFixtureTest {
    private val doc by lazy { Fixtures.load("age/cases.json") }

    private fun group(e: JsonElement?) = AgeGroup.entries.first { it.wire == e.str }

    private fun answer(e: JsonElement?): AgeAnswer {
        val o = e!!.jsonObject
        return when (val kind = o["kind"].str) {
            "range" -> AgeAnswer.Range(o["lower"]!!.jsonPrimitive.intOrNull, o["upper"]!!.jsonPrimitive.intOrNull)
            "notShared" -> AgeAnswer.NotShared
            "unavailable" -> AgeAnswer.Unavailable
            else -> error("unknown answer $kind")
        }
    }

    @Test
    fun theAgesAreTheFixtures() {
        val config = doc["config"]!!.jsonObject.mapValues { it.value.jsonPrimitive.int }
        assertEquals(mapOf("teenFrom" to TEEN_FROM, "adultFrom" to ADULT_FROM), config)
    }

    @Test
    fun group() {
        for (c in doc["group"]!!.jsonArray.map { it.jsonObject }) {
            assertEquals(group(c["group"]), ageGroup(answer(c["answer"])), c["id"].str)
        }
    }

    @Test
    fun allows() {
        for (c in doc["allows"]!!.jsonArray.map { it.jsonObject }) {
            val group = group(c["group"])
            assertEquals(c["sharing"]!!.jsonPrimitive.boolean, group.allowsSharing, group.wire)
            assertEquals(c["alerts"]!!.jsonPrimitive.boolean, group.allowsAlerts, group.wire)
        }
    }
}
