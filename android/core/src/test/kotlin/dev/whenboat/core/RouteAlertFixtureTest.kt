package dev.whenboat.core

import dev.whenboat.core.engine.AdvisorySource
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.RoutePicks
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.following
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.routeAlertChoices
import dev.whenboat.core.engine.routeAlertPair
import dev.whenboat.core.engine.routeAlertRoutes
import dev.whenboat.core.engine.routeAlertTitle
import dev.whenboat.core.engine.routeAlertTopic
import dev.whenboat.core.engine.routeAlertWay
import dev.whenboat.core.engine.suggestedRouteAlerts
import dev.whenboat.core.engine.unfollowing
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.Sailing
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals

/** push/cases.json's families for the apps: `app` and `topics`. `plans` is the push Worker's. */
class RouteAlertFixtureTest {
    private val doc = Fixtures.load("push/cases.json")
    private val app = doc["app"]!!.jsonObject
    private val days = listOf(Fixtures.json.decodeFromJsonElement(DayFile.serializer(), app["day"]!!))

    private fun strings(e: JsonElement?) = e!!.jsonArray.map { it.str!! }

    private fun pair(e: JsonElement) = strings(e).let { RoutePair(it[0], it[1]) }

    private fun pairs(e: JsonElement?) = e!!.jsonArray.map(::pair)

    private fun cases(family: String): List<JsonObject> = app[family]!!.jsonArray.map { it.jsonObject }

    @Test
    fun choices() = assertEquals(pairs(app["choices"]), routeAlertChoices(days))

    @Test
    fun routes() =
        cases("routes").forEach { c ->
            assertEquals(strings(c["expect"]), routeAlertRoutes(days, pairs(c["picked"])), c["id"].str)
        }

    @Test
    fun suggested() =
        cases("suggested").forEach { c ->
            val memory =
                c["memory"]!!.jsonArray.map { it.jsonObject }.map { m ->
                    val at = m["lastAt"]!!.jsonPrimitive.int
                    TripEntry(m["date"].str!!, null, m["from"].str!!, m["to"].str!!, at, at, null, true, false, null, false)
                }
            assertEquals(pairs(c["expect"]), suggestedRouteAlerts(days, memory, c["shown"]?.let(::pair)), c["id"].str)
        }

    @Test
    fun opens() =
        cases("opens").forEach { c ->
            val expected = (c["expect"] as? JsonArray)?.let(::pair)
            assertEquals(expected, routeAlertPair(days, pairs(c["picked"]), strings(c["routes"])), c["id"].str)
        }

    @Test
    fun bell() =
        cases("bell").forEach { c ->
            val before = RoutePicks(c["on"]!!.jsonPrimitive.boolean, pairs(c["picked"]))
            val expect = c["expect"]!!.jsonObject
            val next = c["unfollow"]?.let { before.unfollowing(pair(it)) } ?: before.following(pairs(c["follow"]))
            assertEquals(RoutePicks(expect["on"]!!.jsonPrimitive.boolean, pairs(expect["picked"])), next, c["id"].str)
        }

    @Test
    fun way() =
        cases("way").forEach { c ->
            fun boats(key: String) = c[key]!!.jsonArray.map { Fixtures.json.decodeFromJsonElement(Sailing.serializer(), it) }
            val (from, to) = routeAlertWay(pair(c["pair"]!!), boats("there"), boats("back"), parseInstant(c["now"].str!!))
            assertEquals(strings(c["expect"]), listOf(from, to), c["id"].str)
        }

    @Test
    fun topics() =
        doc["topics"]!!.jsonArray.map { it.jsonObject }.forEach { t ->
            val topic = routeAlertTopic(t["environment"].str == "production", t["region"].str!!, t["route"].str!!)
            assertEquals(t["topic"].str, topic)
        }

    @Test
    fun titles() {
        assertEquals("San Francisco Bay Ferry alert", routeAlertTitle(AdvisorySource.Operator, "San Francisco Bay Ferry"))
        assertEquals("WhenBoat advisory", routeAlertTitle(AdvisorySource.WhenBoat, "San Francisco Bay Ferry"))
    }
}
