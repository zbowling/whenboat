package dev.whenboat.core

import dev.whenboat.core.engine.BusyLimit
import dev.whenboat.core.engine.BusyPastTrip
import dev.whenboat.core.engine.BusyText
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.busyNote
import dev.whenboat.core.engine.busyText
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.BusyDoc
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** busy/cases.json: how full a boat usually is (docs/flows/how-full.md). */
class BusyFixtureTest {
    private val fixtures = Fixtures.load("busy/cases.json")
    private val cases = fixtures["cases"]!!.jsonArray.map { it.jsonObject }

    private fun group(name: String) = fixtures[name]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }

    private fun JsonObject.text(key: String) = this[key]!!.jsonPrimitive.contentOrNull

    private fun JsonObject.number(key: String) = this[key]!!.jsonPrimitive.int

    private fun run(
        c: JsonObject,
        lang: String = ENGLISH,
        synthetic: Boolean = false,
    ): BusyText? {
        val doc = Fixtures.json.decodeFromJsonElement(BusyDoc.serializer(), c["doc"]!!)
        val boat = c["boat"] as? JsonObject
        return busyText(
            if (synthetic) doc.copy(synthetic = true) else doc,
            c.text("from")!!,
            c.text("to")!!,
            parseInstant(c.text("departure")!!),
            boat?.get("people")?.jsonPrimitive?.intOrNull,
            boat?.get("bikes")?.jsonPrimitive?.intOrNull,
            lang,
        )
    }

    @Test
    fun text() {
        for (c in cases) {
            val id = c.text("id")!!
            val want = c["expect"] as? JsonObject
            val got = run(c)
            if (want == null) {
                assertNull(got, id)
                continue
            }
            assertNotNull(got, id)
            assertEquals(false, got.demo, id)
            assertEquals(want.number("percent"), got.percent, id)
            assertEquals(want.text("level"), got.level.name.lowercase(), id)
            assertEquals(want.number("icons"), got.icons, id)
            assertEquals(listOf("eyebrow", "title", "detail").map { want.text(it) }, listOf(got.eyebrow, got.title, got.detail), id)
            val bikes = want["bikes"] as? JsonObject
            assertEquals(bikes?.text("title"), got.bikes?.title, id)
            assertEquals(bikes?.text("detail"), got.bikes?.detail, id)
            val row = want["row"]!!.jsonObject
            assertEquals(got.percent, got.row.percent, id)
            assertEquals(row.number("icons"), got.row.icons, id)
            assertEquals(listOf("label", "bikes", "spoken").map { row.text(it) }, listOf(got.row.label, got.row.bikes, got.row.spoken), id)
        }
    }

    @Test
    fun details() {
        val want = fixtures["details"]!!.jsonObject["expect"]!!.jsonObject
        val past = run(cases.first())!!.past

        fun limit(key: String) = want[key]!!.jsonObject.let { BusyLimit(it.text("title")!!, it.text("limit")!!, it.number("of")) }
        assertEquals(limit("people"), past.people)
        assertEquals(limit("bikes"), past.bikes)
        assertEquals(
            want["trips"]!!.jsonArray.map { it.jsonObject }.map {
                BusyPastTrip(it.text("day")!!, it.number("people"), it.number("bikes"), it.text("spoken")!!)
            },
            past.trips,
        )
        assertEquals(want.text("how"), past.how)
        assertEquals(want.text("source"), past.source)
    }

    @Test
    fun inventedCountsAreMarked() = assertTrue(run(cases.first(), synthetic = true)!!.demo)

    @Test
    fun otherLanguages() {
        for (l in group("langs")) {
            val got = run(cases.first(), l.text("lang")!!)!!
            assertEquals(
                listOf("title", "eyebrow", "spoken").map { l.text(it) },
                listOf(got.title, got.eyebrow, got.row.spoken),
                l.text("lang"),
            )
        }
    }

    @Test
    fun notes() {
        for (n in group("notes")) assertEquals(n.text("expect"), busyNote(n.text("date")!!, n.text("lang")!!), n.text("lang"))
    }
}
