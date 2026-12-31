package dev.whenboat.core

import dev.whenboat.core.engine.FERRIES_OFFERED_AT_MOST
import dev.whenboat.core.engine.FerryGroups
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.WELCOME_NEWS
import dev.whenboat.core.engine.WELCOME_NEWS_SHOWS_AT_MOST
import dev.whenboat.core.engine.WelcomeOffer
import dev.whenboat.core.engine.WelcomeState
import dev.whenboat.core.engine.absorbPicks
import dev.whenboat.core.engine.ferryGroups
import dev.whenboat.core.engine.ferryWay
import dev.whenboat.core.engine.offeredFerries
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

/** The first launch, the sheet after an update and Your ferries (docs/flows/welcome.md). */
class WelcomeFixtureTest {
    private val doc = Fixtures.load("welcome/cases.json")
    private val pins = doc["pins"]!!.jsonObject

    private fun JsonObject.flag(name: String) = get(name)!!.jsonPrimitive.boolean

    private fun state(e: JsonElement?) = Fixtures.json.decodeFromJsonElement(WelcomeState.serializer(), e!!)

    private fun offer(e: JsonElement?) =
        e!!.jsonObject.let { WelcomeOffer(it.flag("oneRoute"), it.flag("alerts"), it.flag("sharing"), it.flag("clips")) }

    private fun strings(e: JsonElement?) = e!!.jsonArray.map { it.str!! }

    private fun pair(e: JsonElement?) = strings(e).let { RoutePair.of(it[0], it[1]) }

    private fun pairs(e: JsonElement?) = e!!.jsonArray.map(::pair)

    private fun JsonObject.each(
        family: String,
        check: (JsonObject, String?) -> Unit,
    ) = get(family)!!.jsonArray.map { it.jsonObject }.forEach { check(it, it["id"].str) }

    @Test
    fun config() {
        val config = doc["config"]!!.jsonObject
        assertEquals(config["news"]!!.jsonPrimitive.int, WELCOME_NEWS)
        assertEquals(config["newsShowsAtMost"]!!.jsonPrimitive.int, WELCOME_NEWS_SHOWS_AT_MOST)
        assertEquals(config["offerAtMost"]!!.jsonPrimitive.int, FERRIES_OFFERED_AT_MOST)
        assertEquals(state(doc["start"]!!.jsonObject["after"]), WelcomeState.Started)
    }

    @Test
    fun steps() = doc.each("steps") { c, id -> assertEquals(strings(c["steps"]), offer(c["offer"]).steps.map { it.wire }, id) }

    @Test
    fun at() = doc.each("at") { c, id -> assertEquals(c["step"].str, state(c["state"]).at(offer(c["offer"]))?.wire, id) }

    @Test
    fun move() =
        doc.each("move") { c, id ->
            val (state, offer) = state(c["state"]) to offer(c["offer"])
            val after = if (c["by"].str == "next") state.next(offer) else state.back(offer)
            assertEquals(state.copy(step = c["step"].str), after, id)
        }

    @Test
    fun news() =
        doc.each("news") { c, id ->
            val shows =
                state(c["state"]).hasNews(
                    setUp = c.flag("setUp"),
                    ordinary = c.flag("ordinary"),
                    onTrip = c.flag("onTrip"),
                    asked = c.flag("asked"),
                    nothingNew = c.flag("nothingNew"),
                )
            assertEquals(c.flag("ask"), shows, id)
        }

    @Test
    fun leftAndDone() {
        doc.each("left") { c, id -> assertEquals(state(c["after"]), state(c["state"]).newsLeft(), id) }
        doc.each("done") { c, id -> assertEquals(state(c["after"]), state(c["state"]).newsDone(), id) }
    }

    @Test
    fun absorb() = pins.each("absorb") { c, id -> assertEquals(pairs(c["after"]), absorbPicks(pairs(c["pins"]), pairs(c["picks"])), id) }

    @Test
    fun groups() =
        pins.each("groups") { c, id ->
            val groups = ferryGroups(pairs(c["choices"]), strings(c["order"]), c["from"].str!!, c["to"].str!!)
            assertEquals(FerryGroups(pairs(c["near"]), pairs(c["more"])), groups, id)
        }

    @Test
    fun offers() =
        pins.each("offer") { c, id ->
            val memory =
                c["memory"]!!.jsonArray.map { it.jsonObject }.map {
                    TripEntry(it["date"].str!!, null, it["from"].str!!, it["to"].str!!, 0, 0, null, true, false, null, false)
                }
            assertEquals(pairs(c["pairs"]), offeredFerries(pairs(c["served"]), pairs(c["pins"]), pair(c["shown"]), memory), id)
        }

    @Test
    fun way() =
        pins.each("way") { c, id ->
            val expected = (c["way"] as? JsonArray)?.let(::strings)?.let { it[0] to it[1] }
            assertEquals(expected, ferryWay(pair(c["pair"]), c["located"].str, c["from"].str!!), id)
        }
}
