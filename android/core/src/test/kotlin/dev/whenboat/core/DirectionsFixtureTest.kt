package dev.whenboat.core

import dev.whenboat.core.engine.Directions
import dev.whenboat.core.engine.DirectionsApp
import dev.whenboat.core.engine.DirectionsLayers
import dev.whenboat.core.engine.DirectionsPoint
import dev.whenboat.core.engine.YouLocation
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import java.util.Locale
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/**
 * directions/cases.json: directions to the terminal (docs/design/directions.md).
 * `choices` (iPhone and iPad) and `web` (the web board) aren't Android's.
 * A case's `locale` becomes the JVM default first, then is put back.
 */
@RunWith(Parameterized::class)
class DirectionsFixtureTest(
    private val group: String,
    private val id: String,
) {
    companion object {
        private val doc by lazy { Fixtures.load("directions/cases.json") }
        private val GROUPS = listOf("points", "coordinates", "links", "words", "hidden")

        private fun cases(group: String) = doc[group]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1}")
        fun cases(): List<Array<Any>> = GROUPS.flatMap { g -> cases(g).map { arrayOf<Any>(g, it["id"].str!!) } }
    }

    private val saved = Locale.getDefault()

    @After fun restore() = Locale.setDefault(saved)

    private val case: JsonObject get() = cases(group).first { it["id"].str == id }

    private fun point(e: JsonElement?): DirectionsPoint? =
        if (e == null || e is JsonNull) null else e.jsonArray.let { DirectionsPoint(it[0].jsonPrimitive.int, it[1].jsonPrimitive.int) }

    private fun points(e: JsonElement?): List<DirectionsPoint> = e?.jsonArray?.map { point(it)!! } ?: emptyList()

    private fun layers(e: JsonElement?): DirectionsLayers? =
        if (e == null || e is JsonNull) {
            null
        } else {
            e.jsonObject.let { DirectionsLayers(points(it["walk"]), points(it["drive"]), points(it["bike"])) }
        }

    @Test
    fun run() {
        val c = case
        c["locale"].str?.let { Locale.setDefault(Locale.forLanguageTag(it)) }
        when (group) {
            "points" -> {
                assertEquals(point(c["expect"]), Directions.point(layers(c["layers"]), c["gettingThere"].str!!), id)
            }

            "coordinates" -> {
                assertEquals(c["expect"].str, Directions.coordinate(c["latE6"]!!.jsonPrimitive.int, c["lonE6"]!!.jsonPrimitive.int), id)
            }

            "links" -> {
                val got = Directions.link(DirectionsApp.of(c["app"].str)!!, c["gettingThere"].str!!, point(c["point"])!!, c["name"].str!!)
                val e = c["expect"]
                if (e == null || e is JsonNull) {
                    assertNull(got, id)
                } else {
                    val o = e.jsonObject
                    assertNotNull(got, id)
                    assertEquals(o["app"].str, got.app.wire, id)
                    assertEquals(o["mode"].str, got.mode?.wire, id)
                    assertEquals(o["coordinate"].str, got.coordinate, id)
                    assertEquals(o["url"].str, got.url, id)
                    assertEquals(o["name"].str, got.name, id)
                }
            }

            "hidden" -> {
                val location = YouLocation.entries.first { it.wire == c["location"].str }
                val got = Directions.hidden(c["gettingThere"].str!!, location, c["hereBand"]!!.jsonPrimitive.boolean)
                assertEquals(c["expect"]!!.jsonPrimitive.boolean, got, id)
            }

            "words" -> {
                val got = Directions.words(c["terminal"].str!!, DirectionsApp.of(c["app"].str), c["lang"].str!!)
                val o = c["expect"]!!.jsonObject
                assertEquals(o["label"].str, got.label, id)
                assertEquals(o["hint"].str, got.hint, id)
            }
        }
    }
}
