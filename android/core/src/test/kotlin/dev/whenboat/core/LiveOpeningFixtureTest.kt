package dev.whenboat.core

import dev.whenboat.core.engine.LiveOpening
import dev.whenboat.core.engine.liveOpening
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** live-map/cases.json: where the Live boats map opens (docs/flows/live-boats.md). */
@RunWith(Parameterized::class)
class LiveOpeningFixtureTest(
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("live-map/cases.json") }
        private val cases by lazy { doc["cases"]!!.jsonArray.map { it.jsonObject } }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}")
        fun ids(): List<String> = cases.map { it["id"].str!! }
    }

    private fun JsonObject.number(key: String) = getValue(key).jsonPrimitive.double

    private fun places(e: JsonElement) =
        e.jsonArray.map { it.jsonObject }.map { LiveOpening.Place(it["id"].str!!, it.number("lat"), it.number("lon"), it["kind"].str) }

    @Test
    fun opening() {
        val c = cases.first { it["id"].str == id }
        val me = c.getValue("me").jsonObject
        val got =
            liveOpening(
                me.number("lat"),
                me.number("lon"),
                places(c["terminals"] ?: doc.getValue("terminals")),
                c["bothDocks"]?.jsonPrimitive?.boolean ?: false,
            )
        val want = c["expect"] as? JsonObject
        if (want == null) {
            assertNull(got)
            return
        }
        val center = want.getValue("center").jsonObject
        assertNotNull(got)
        assertEquals(want.getValue("docks").jsonArray.map { it.str }, got.docks)
        assertEquals(center.number("lat"), got.lat, 1e-6)
        assertEquals(center.number("lon"), got.lon, 1e-6)
        assertEquals(want.number("reachKm"), got.reachKm, 0.0)
    }
}
