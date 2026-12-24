package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.TripCheck
import dev.whenboat.core.engine.TripCheckInput
import dev.whenboat.core.engine.TripParking
import dev.whenboat.core.engine.TripStopped
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.tripCheck
import dev.whenboat.core.model.ParkingDoc
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals

/** trip-check/cases.json: the notification after an On my way trip (docs/flows/trip-check.md). */
class TripCheckFixtureTest {
    private val fixtures = Fixtures.load("trip-check/cases.json")
    private val doc = Fixtures.json.decodeFromJsonElement(ParkingDoc.serializer(), fixtures["doc"]!!)

    private fun JsonObject.text(key: String) = this[key]!!.jsonPrimitive.contentOrNull

    private fun JsonObject.time(key: String) = parseInstant(text(key)!!)

    @Test
    fun cases() {
        for (c in fixtures["cases"]!!.jsonArray.map { it.jsonObject }) {
            val t = c["trip"]!!.jsonObject
            val input =
                TripCheckInput(
                    scheduled = t.time("scheduled"),
                    departure = t.time("departure"),
                    cancelled = t["cancelled"]!!.jsonPrimitive.boolean,
                    stopped = t.text("stopped")?.let { s -> TripStopped.entries.first { it.wire == s } },
                    timeZone = t.text("timeZone")!!,
                    parking =
                        (t["parking"] as? JsonObject)?.let {
                            TripParking(doc, it.text("terminal")!!, it.time("at"), it.time("fetchedAt"))
                        },
                )
            val got = tripCheck(input, c.time("now"), ClockFormat.valueOf(c.text("clock")!!.uppercase()), c.text("lang")!!)
            val want =
                (c["expect"] as? JsonObject)?.let {
                    TripCheck(it.time("at"), it.text("title")!!, it.text("body"), it.text("made")!!, it.text("missed")!!)
                }
            assertEquals(want, got, c.text("id"))
        }
    }
}
