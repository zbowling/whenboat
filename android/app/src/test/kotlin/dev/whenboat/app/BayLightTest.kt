package dev.whenboat.app

import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.bay.BayLight
import dev.whenboat.app.ui.bay.MapLight
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Instant
import kotlin.math.abs

/** live-map/sun.json: the sun over the Bay, and where each light the rider can pick has it. */
class BayLightTest {
    private val doc = Json.parseToJsonElement(TestFixtures.text("live-map/sun.json")).jsonObject

    @Test
    fun theSunIsWhereItWas() {
        for (case in doc.getValue("cases").jsonArray.map { it.jsonObject }) {
            val id = case.getValue("id").jsonPrimitive.content
            val (height, way) = BayLight.sun(Instant.parse(case.getValue("at").jsonPrimitive.content))
            case["height"]?.let { assert(abs(height - it.jsonPrimitive.double) < 0.25) { "$id: $height" } }
            case["way"]?.let { assert(abs(way - it.jsonPrimitive.double) < 2) { "$id: $way" } }
        }
    }

    @Test
    fun aPickedLightStaysAtAnyHour() {
        val lights = doc.getValue("lights").jsonArray.map { it.jsonObject }
        assertEquals(listOf("hour") + lights.map { it.getValue("id").jsonPrimitive.content }, MapLight.entries.map { it.id })
        for (at in listOf("2026-12-26T00:00:00Z", "2026-12-26T09:00:00Z", "2026-12-26T20:00:00Z").map(Instant::parse)) {
            for (light in lights) {
                val want = light.getValue("height").jsonPrimitive.double to light.getValue("way").jsonPrimitive.double
                assertEquals(want, MapLight.of(light.getValue("id").jsonPrimitive.content).sun(at))
            }
            assertEquals(BayLight.sun(at), MapLight.Hour.sun(at))
        }
        assertEquals(MapLight.Day, MapLight.of("eclipse"))
        // What a build before 1.4 stored for a rider who never chose.
        assertEquals(MapLight.Day, MapLight.of("auto"))
        assertEquals(MapLight.Day, MapLight.of(AppSettings().mapLight))
    }
}
