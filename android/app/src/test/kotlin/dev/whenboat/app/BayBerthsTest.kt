package dev.whenboat.app

import dev.whenboat.app.data.Vessel
import dev.whenboat.app.ui.bay.BayBerth
import dev.whenboat.app.ui.bay.BayBerths
import dev.whenboat.app.ui.bay.BayFloat
import dev.whenboat.app.ui.bay.BayHull
import dev.whenboat.app.ui.bay.BayPilot
import dev.whenboat.app.ui.bay.BayScene
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

/** live-map/berths.json: where a boat lies at each dock on the 3D Bay. */
class BayBerthsTest {
    private val doc = Json.parseToJsonElement(TestFixtures.text("live-map/berths.json")).jsonObject

    private fun JsonObject.number(key: String) = getValue(key).jsonPrimitive.double

    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

    private fun floats(e: JsonElement?) =
        (e as JsonArray).map { it.jsonObject }.map {
            BayFloat(
                at = it.text("at"),
                lat = it.number("lat"),
                lon = it.number("lon"),
                way = it.number("way"),
                half = it.number("half"),
                length = it.number("length"),
                sides = it.getValue("sides").jsonArray.map { side -> side.jsonPrimitive.int },
                end = it.getValue("end").jsonPrimitive.boolean,
                reach = it.number("reach"),
                rows = it["rows"]?.jsonArray?.map { row -> row.jsonPrimitive.int },
            )
        }

    private fun berth(o: JsonObject) = BayBerth(o.number("float").toInt(), o.number("side").toInt(), o.number("row").toInt())

    private fun berths(e: JsonElement?) =
        (e as? JsonObject).orEmpty().filterValues { it !is JsonNull }.mapValues { berth(it.value.jsonObject) }

    private fun cases(part: String) =
        doc.getValue(part).jsonObject.let { p -> floats(p["floats"]) to p.getValue("cases").jsonArray.map { it.jsonObject } }

    @Test
    fun place() {
        val (floats, cases) = cases("place")
        for (c in cases) {
            val want = c.getValue("expect").jsonObject
            val (lat, lon) = BayBerths.place(berth(c), BayHull(c.number("length"), c.number("beam")), floats)
            assertEquals(c.text("id"), want.number("lat"), lat, 5e-6)
            assertEquals(c.text("id"), want.number("lon"), lon, 5e-6)
        }
    }

    private fun JsonObject.hull() = BayHull(number("length"), number("beam"))

    private fun JsonObject.expects(at: Pair<Double, Double>) {
        val want = getValue("expect").jsonObject
        assertEquals(text("id"), want.number("lat"), at.first, 5e-6)
        assertEquals(text("id"), want.number("lon"), at.second, 5e-6)
    }

    @Test
    fun clear() {
        val (floats, cases) = cases("clear")
        for (c in cases) {
            val among = c["floats"]?.let(::floats) ?: floats
            c.expects(BayPilot.clear(c.number("lat"), c.number("lon"), c.number("bearing"), c.hull(), among))
        }
    }

    @Test
    fun pilot() {
        val (floats, cases) = cases("pilot")

        fun fix(o: JsonObject) = BayScene.Fix(o.number("lat"), o.number("lon"), o.number("bearing"))
        for (c in cases) {
            val among = c["floats"]?.let(::floats) ?: floats
            val (from, to) = listOf("from", "to").map { fix(c.getValue(it).jsonObject) }
            c.expects(BayPilot.pilot(from, to, c.number("fraction"), c.number("bearing"), c.hull(), among))
        }
    }

    @Test
    fun moor() {
        val (floats, cases) = cases("moor")
        for (c in cases) {
            val boats =
                c.getValue("boats").jsonArray.map { it.jsonObject }.map {
                    Vessel(
                        id = it.text("name"),
                        name = it.text("name"),
                        lat = it.number("lat"),
                        lon = it.number("lon"),
                        speedKnots = it.number("speedKnots"),
                        state = it.text("state"),
                        at = it["at"]?.jsonPrimitive?.contentOrNull,
                        observedAt = "2026-12-20T16:29:00-08:00",
                    )
                }
            assertEquals(c.text("id"), berths(c["expect"]), BayBerths.moor(boats, berths(c["held"]), floats))
        }
    }
}
