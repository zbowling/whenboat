package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Commute
import dev.whenboat.core.engine.CommuteWindow
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.DirectionChoice
import dev.whenboat.core.engine.Override
import dev.whenboat.core.engine.chooseDirection
import dev.whenboat.core.engine.directionCaption
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.validateCommute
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
        val caption = e["caption"]!!.jsonObject
        assertEquals(caption["h12"].str, directionCaption(r, commute.timeZone, ClockFormat.H12), "caption h12")
        assertEquals(caption["h24"].str, directionCaption(r, commute.timeZone, ClockFormat.H24), "caption h24")
    }
}

/** `validateCommute` messages, in order, from direction/cases.json `validation`. */
@RunWith(Parameterized::class)
class CommuteValidationFixtureTest(
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("direction/cases.json") }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}")
        fun cases(): List<Array<Any>> = doc["validation"]!!.jsonArray.map { arrayOf<Any>(it.jsonObject["id"].str!!) }
    }

    @Test
    fun matchesGolden() {
        val v = doc["validation"]!!.jsonArray.map { it.jsonObject }.first { it["id"].str == id }
        val c = v["commute"]!!.jsonObject
        val window = { key: String -> Fixtures.json.decodeFromJsonElement(CommuteWindow.serializer(), c[key]!!) }
        val errors =
            validateCommute(
                days = c["days"]!!.jsonArray.map { it.jsonPrimitive.int },
                home = c["home"].str!!,
                work = c["work"].str!!,
                morning = window("morning"),
                evening = window("evening"),
            )
        assertEquals(v["expect"]!!.jsonArray.map { it.str!! }, errors)
    }
}
