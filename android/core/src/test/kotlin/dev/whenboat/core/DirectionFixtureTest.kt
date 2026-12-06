package dev.whenboat.core

import dev.whenboat.core.engine.Commute
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.DirectionChoice
import dev.whenboat.core.engine.Override
import dev.whenboat.core.engine.chooseDirection
import dev.whenboat.core.engine.parseInstant
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

@RunWith(Parameterized::class)
class DirectionFixtureTest(
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("direction/cases.json") }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}")
        fun cases(): List<Array<Any>> = doc["cases"]!!.jsonArray.map { arrayOf<Any>(it.jsonObject["id"].str!!) }
    }

    @Test
    fun matchesGolden() {
        val commute = Fixtures.json.decodeFromJsonElement(Commute.serializer(), doc["commute"]!!)
        val c = doc["cases"]!!.jsonArray.map { it.jsonObject }.first { it["id"].str == id }
        val o =
            (c["override"] as? JsonObject)?.let {
                Override(
                    direction = if (it["direction"].str == "morning") Direction.Morning else Direction.Evening,
                    setAt = parseInstant(it["setAt"].str!!).toEpochMilli(),
                )
            }
        val r = chooseDirection(commute, parseInstant(c["now"].str!!), o)
        val e = c["expect"]!!.jsonObject
        val expected =
            DirectionChoice(
                direction = if (e["direction"].str == "morning") Direction.Morning else Direction.Evening,
                from = e["from"].str!!,
                to = e["to"].str!!,
                inWindow = e["inWindow"]!!.jsonPrimitive.boolean,
                overridden = e["overridden"]!!.jsonPrimitive.boolean,
                overrideExpiresAt = e["overrideExpiresAt"].str?.let(::parseInstant),
                nextAutoChange = parseInstant(e["nextAutoChange"].str!!),
            )
        assertEquals(expected, r)
    }
}
