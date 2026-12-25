package dev.whenboat.core

import dev.whenboat.core.engine.RuleScript
import dev.whenboat.core.engine.TripCheckInput
import dev.whenboat.core.engine.TripCheckRuling
import dev.whenboat.core.engine.TripParking
import dev.whenboat.core.engine.TripStopped
import dev.whenboat.core.engine.tripCheck
import dev.whenboat.core.engine.tripCheckRuling
import dev.whenboat.core.model.ParkingDoc
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import java.time.Instant
import kotlin.coroutines.Continuation
import kotlin.coroutines.EmptyCoroutineContext
import kotlin.coroutines.startCoroutine
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** content/rules.json: what the app takes from a script's answer, and the facts it gives one. */
class RuleScriptTest {
    @Test
    fun answers() {
        for (c in Fixtures.load("content/rules.json")["tripCheck"]!!.jsonArray.map { it.jsonObject }) {
            val want =
                (c["expect"] as? JsonObject)?.let {
                    if (it["ask"]!!.jsonPrimitive.boolean) {
                        val (title, body) = listOf("title", "body").map { key -> it[key]!!.jsonPrimitive.contentOrNull }
                        TripCheckRuling.Ask(it["afterMinutes"]!!.jsonPrimitive.int, title!!, body)
                    } else {
                        TripCheckRuling.Nothing
                    }
                }
            for (lang in listOf("en", "es", "zh-Hant", "zh-Hans", "tl", "vi")) {
                assertEquals(want, tripCheckRuling(c["answer"].toString(), lang), c["id"].toString())
            }
        }
        assertNull(tripCheckRuling("}{", "en"))
    }

    @Test
    fun facts() {
        val doc = Fixtures.json.decodeFromJsonElement(ParkingDoc.serializer(), Fixtures.load("trip-check/cases.json")["doc"]!!)
        val at = { minutes: Long -> Instant.ofEpochMilli(minutes * 60_000) }
        val trip = TripCheckInput(at(9), at(10), false, TripStopped.Arrived, "UTC", TripParking(doc, "demo-dock", at(4), at(1)))
        var given: JsonObject? = null
        val script =
            object : RuleScript {
                override suspend fun answer(
                    rule: String,
                    facts: JsonObject,
                ): String? {
                    assertEquals("tripCheck", rule)
                    given = facts
                    return """{"ask":false}"""
                }
            }
        var got: Result<TripCheckRuling?>? = null
        suspend { script.tripCheck(trip, at(2), "en") }.startCoroutine(Continuation(EmptyCoroutineContext) { got = it })
        assertEquals(TripCheckRuling.Nothing, got?.getOrThrow())
        val facts = given!!
        val numbers = listOf("now", "scheduled", "departure").map { facts[it]!!.jsonPrimitive.int / 60_000 }
        assertEquals(listOf(2, 9, 10), numbers)
        assertEquals("arrived", facts["stopped"]!!.jsonPrimitive.content)
        val parking = facts["parking"]!!.jsonObject
        assertEquals(setOf("doc", "terminal", "at", "fetchedAt"), parking.keys)
        assertEquals(doc, Fixtures.json.decodeFromJsonElement(ParkingDoc.serializer(), parking["doc"]!!))
    }
}
