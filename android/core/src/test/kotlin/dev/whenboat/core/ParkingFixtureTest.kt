package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.ParkingText
import dev.whenboat.core.engine.parkingText
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.ParkingDoc
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** parking/cases.json `text`: what a rider reads (docs/domain/parking.md). */
class ParkingFixtureTest {
    private val fixtures = Fixtures.load("parking/cases.json")

    private fun cases(group: String) =
        fixtures[group]!!
            .jsonObject["cases"]!!
            .jsonArray
            .map { it.jsonObject }

    private fun JsonElement?.lines() = this!!.jsonArray.map { it.jsonPrimitive.content }

    private fun JsonObject.text(key: String) = this[key]!!.jsonPrimitive.contentOrNull

    private fun run(
        c: JsonObject,
        clock: ClockFormat,
        lang: String = ENGLISH,
    ): ParkingText? =
        parkingText(
            doc = Fixtures.json.decodeFromJsonElement(ParkingDoc.serializer(), c["doc"]!!),
            terminal = c.text("terminal")!!,
            at = parseInstant(c.text("at")!!),
            now = parseInstant(c.text("now")!!),
            fetchedAt = parseInstant(c.text("fetchedAt")!!),
            clock = clock,
            lang = lang,
        )

    private fun assertRow(
        row: JsonObject,
        got: ParkingText,
        label: String,
    ) = assertEquals(listOf(row.text("title"), row.text("detail"), row.text("spoken")), listOf(got.title, got.detail, got.spoken), label)

    @Test
    fun text() {
        for (c in cases("text")) {
            for (clock in ClockFormat.entries) {
                val label = "${c.text("id")} $clock"
                val key = Fixtures.clockKey(clock)
                val expect = c["expect"]!!.jsonObject
                val got = run(c, clock)!!
                assertRow(expect["row"]!!.jsonObject[key]!!.jsonObject, got, label)
                assertEquals(expect.text("kind") == "live", got.live, label)
                assertEquals(expect["demo"]!!.jsonPrimitive.boolean, got.demo, label)
                assertEquals(expect.text("nextChange")?.let(::parseInstant), got.nextChange, label)
                val facts = expect["facts"]?.jsonObject?.get(key)?.jsonObject ?: continue
                assertEquals(facts["price"].lines(), got.facts.price, label)
                assertEquals(facts["pay"].lines(), got.facts.pay, label)
                assertEquals(facts["spaces"].lines(), got.facts.spaces, label)
                assertEquals(facts["full"].lines(), got.facts.full, label)
                assertEquals(facts["source"].lines(), got.facts.source, label)
            }
        }
    }

    @Test
    fun textInEveryLanguage() {
        for (t in cases("textLangs")) {
            val c = cases("text").first { it.text("id") == t.text("case") }
            val label = "${t.text("lang")} ${t.text("case")}"
            val got = run(c, ClockFormat.valueOf(t.text("clock")!!.uppercase()), t.text("lang")!!)!!
            val expect = t["expect"]!!.jsonObject
            assertRow(expect["row"]!!.jsonObject, got, label)
            expect["price"]?.let { assertEquals(it.lines(), got.facts.price, label) }
            expect["full"]?.let { assertEquals(it.lines(), got.facts.full, label) }
            expect["pay"]?.let { assertEquals(it.lines(), got.facts.pay, label) }
        }
    }

    @Test
    fun nothing() {
        for (c in cases("nothing")) assertNull(run(c, ClockFormat.H12), c.text("id"))
    }
}
