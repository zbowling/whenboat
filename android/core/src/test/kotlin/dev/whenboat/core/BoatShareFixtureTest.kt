package dev.whenboat.core

import dev.whenboat.core.engine.BoatLink
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ShareCard
import dev.whenboat.core.engine.ShareKind
import dev.whenboat.core.engine.SharedBoat
import dev.whenboat.core.engine.boatSlug
import dev.whenboat.core.engine.parseBoatLink
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.shareCard
import dev.whenboat.core.engine.shareMessage
import dev.whenboat.core.engine.sharedTrip
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** boat-share/cases.json: what a rider shares from Live boats (docs/flows/share-a-boat.md). */
class BoatShareFixtureTest {
    private val doc = Fixtures.load("boat-share/cases.json")
    private val origins = doc.getValue("origins").jsonArray.map { it.str!! }

    private fun cases(key: String): List<JsonObject> {
        val all = doc.getValue(key).jsonArray.map { it.jsonObject }
        assertTrue(all.isNotEmpty())
        return all
    }

    private val JsonObject.clock get() = if (this["clock"].str == "h24") ClockFormat.H24 else ClockFormat.H12

    @Test
    fun slugs() {
        for (c in cases("slugs")) assertEquals(c["expect"].str, boatSlug(c["name"].str!!))
    }

    @Test
    fun cards() {
        for (c in cases("cards")) {
            val boat = Fixtures.json.decodeFromJsonElement(SharedBoat.serializer(), c.getValue("boat"))
            val kind = if (c["kind"].str == "arrival") ShareKind.ARRIVAL else ShareKind.BOAT
            val card = shareCard(boat, kind, c["timeZone"].str!!, c.clock, c["origin"].str!!, c["lang"].str ?: "en")
            assertEquals(Fixtures.json.decodeFromJsonElement(ShareCard.serializer(), c.getValue("expect")), card, c["id"].str)
            assertEquals(boatSlug(boat.name), parseBoatLink(card!!.url, origins)?.boat)
        }
    }

    @Test
    fun messages() {
        for (c in cases("messages")) assertEquals(c["expect"].str, shareMessage(c["caption"].str!!, c["url"].str!!), c["id"].str)
    }

    @Test
    fun links() {
        for (c in cases("links")) {
            val want = (c.getValue("expect") as? JsonObject)?.let { Fixtures.json.decodeFromJsonElement(BoatLink.serializer(), it) }
            assertEquals(want, parseBoatLink(c["url"].str!!, origins), c["url"].str)
        }
    }

    @Test
    fun trips() {
        for (c in cases("trips")) {
            val got = sharedTrip(c["due"].str!!, c["place"].str!!, parseInstant(c["now"].str!!), c["timeZone"].str!!, c.clock)
            assertEquals(c["expect"].str, got, c["id"].str)
        }
    }
}
