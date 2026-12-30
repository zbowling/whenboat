package dev.whenboat.app

import dev.whenboat.app.data.ContentPack
import dev.whenboat.app.data.PackFile
import dev.whenboat.app.ui.bay.BayHull
import dev.whenboat.app.ui.bay.BayPack
import dev.whenboat.app.ui.hull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File

/** content/bay.json: the Bay pack's index and which copy is used. */
class BayPackTest {
    private val doc = Json.parseToJsonElement(TestFixtures.text("content/bay.json")).jsonObject

    private fun cases(e: JsonElement?) = e!!.jsonArray.map { it.jsonObject }

    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

    private fun JsonObject.int(key: String) = getValue(key).jsonPrimitive.int

    private fun texts(e: JsonElement?) = e!!.jsonArray.map { it.jsonPrimitive.content }

    private fun numbers(e: JsonElement?) = e!!.jsonObject.mapValues { it.value.jsonPrimitive.double }

    @Test
    fun read() {
        for (c in cases(doc["read"])) {
            val pack = BayPack.read(c.getValue("pack").toString())
            val id = c.text("id")
            if (c["expect"] is JsonNull) {
                assertNull(id, pack)
                continue
            }
            val want = c.getValue("expect").jsonObject
            assertEquals(id, want.int("revision"), pack!!.revision)
            assertEquals(id, want.text("land"), pack.land)
            assertEquals(id, texts(want["models"]), pack.files.keys.sorted())
            assertEquals(id, numbers(want["layers"]), pack.layers)
            assertEquals(id, texts(want["hulls"]), pack.hulls.keys.sorted())
            assertEquals(id, want.int("docks"), pack.docks.size)
            assertEquals(id, numbers(want["headings"]), pack.headings)
            assertEquals(id, texts(want["places"]), pack.places.map { it.id })
            assertEquals(id, want.getValue("suns").jsonArray.map { it.jsonPrimitive.double }, pack.light.map { it.sun })
            assertEquals(id, want.int("glows"), pack.glow.size)
            assertEquals(id, numbers(want["lit"]), pack.lit.mapValues { (_, kinds) -> kinds.values.sumOf { it.size } / 3.0 })
            assertEquals(
                id,
                texts(want["blocks"]),
                pack.city
                    ?.blocks
                    .orEmpty()
                    .map { it.file },
            )
        }
        for (text in listOf("", "null", "[]", "\"bay\"", "{")) assertNull(text, BayPack.read(text))
    }

    @Test
    fun aBoatsModel() {
        val c = doc.getValue("model").jsonObject
        val pack = BayPack.read(c.getValue("pack").toString())!!
        for (boat in cases(c["cases"])) {
            val name = boat.text("name")
            assertEquals(name, boat.text("model"), pack.model(name))
            val (length, beam) = listOf("length", "beam").map { boat.getValue(it).jsonPrimitive.double }
            assertEquals(name, BayHull(length, beam), pack.hull(name))
        }
    }

    @Test
    fun theHigherRevisionWins() {
        for (c in cases(doc["use"])) {
            val saved = c.getValue("saved").jsonPrimitive.intOrNull
            val newer = saved != null && ContentPack.isNewer(saved, c.int("bundled"))
            assertEquals(c.text("expect"), if (newer) "saved" else "bundled")
        }
        for (c in cases(doc["download"])) {
            assertEquals(c.getValue("expect").jsonPrimitive.boolean, ContentPack.isNewer(c.int("offered"), c.int("current")))
        }
    }

    @Test
    fun onlyTheFilesNotHeldAreFetched() {
        for (c in cases(doc["need"])) {
            val files = c.getValue("files").jsonObject.mapValues { PackFile(it.value.jsonPrimitive.content, 1) }
            val needed = BayPack(1, "bay", files).needed(texts(c["held"]).toSet())
            assertEquals(texts(c["expect"]).sorted(), needed.map { it.sha256 }.sorted())
        }
    }

    /** The lists' portraits and the map draw a boat alike. */
    @Test
    fun theBundledPackDrawsEveryBoatAsTheListsDo() {
        val pack = BayPack.read(File("src/phone/assets/bay/bay.json").readText())!!
        for (name in pack.boats.keys + "unknown") assertEquals(name, hull(name), pack.model(name))
        assertEquals(pack.headings.keys, pack.docks.map { it.at }.toSet())
    }
}
