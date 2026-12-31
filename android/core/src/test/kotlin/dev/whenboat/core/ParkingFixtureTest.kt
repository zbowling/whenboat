package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.ParkingBand
import dev.whenboat.core.engine.ParkingFill
import dev.whenboat.core.engine.ParkingHour
import dev.whenboat.core.engine.ParkingRow
import dev.whenboat.core.engine.ParkingText
import dev.whenboat.core.engine.parkingRows
import dev.whenboat.core.engine.parkingText
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.reachesLotAt
import dev.whenboat.core.model.ParkingDoc
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** parking/cases.json: what a rider reads, and when they reach the lot (docs/domain/parking.md). */
class ParkingFixtureTest {
    private val fixtures = Fixtures.load("parking/cases.json")

    private fun cases(group: String) =
        fixtures[group]!!
            .jsonObject["cases"]!!
            .jsonArray
            .map { it.jsonObject }

    private fun JsonElement?.lines() = this!!.jsonArray.map { it.jsonPrimitive.content }

    private fun JsonObject.text(key: String) = this[key]!!.jsonPrimitive.contentOrNull

    private fun JsonObject.percent() = this["percent"]!!.jsonPrimitive.int

    private fun JsonObject.band() = ParkingBand.entries.first { it.name.lowercase() == text("band") }

    private fun JsonObject.flag(key: String) = this[key]!!.jsonPrimitive.boolean

    private fun JsonObject.hour() = ParkingHour(text("label"), percent(), band(), flag("here"), text("spoken")!!)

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
                val fill = expect["fill"].takeUnless { it is JsonNull }?.jsonObject
                assertEquals(fill?.let { ParkingFill(it.percent(), it.band(), it.flag("live")) }, got.fill, label)
                assertEquals(expect.text("kind") == "usual", got.fill?.live == false, label)
                expect["hours"]?.jsonObject?.get(key)?.let { assertEquals(it.jsonArray.map { h -> h.jsonObject.hour() }, got.hours, label) }
                val facts = expect["facts"]?.jsonObject?.get(key)?.jsonObject ?: continue
                assertEquals(facts["price"].lines(), got.facts.price, label)
                assertEquals(facts["pay"].lines(), got.facts.pay, label)
                assertEquals(facts["spaces"].lines(), got.facts.spaces, label)
                assertEquals(facts["full"].lines(), got.facts.full, label)
                assertEquals(facts["validate"].lines(), got.facts.validate, label)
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
    fun rows() {
        for (c in cases("rows")) {
            for (clock in ClockFormat.entries) {
                val label = "${c.text("id")} $clock"
                val expect = c["expect"]!!.jsonObject
                val got =
                    parkingRows(
                        doc = Fixtures.json.decodeFromJsonElement(ParkingDoc.serializer(), c["doc"]!!),
                        terminal = c.text("terminal")!!,
                        ats = c["ats"]!!.jsonArray.map { it.jsonPrimitive.contentOrNull?.let(::parseInstant) },
                        clock = clock,
                    )
                val rows =
                    expect["rows"]!!.jsonArray.map { r ->
                        (r as? JsonObject)?.let { ParkingRow(it.percent(), it.band(), it.text("label")!!) }
                    }
                val divider =
                    (expect["divider"] as? JsonObject)?.let {
                        it["index"]!!.jsonPrimitive.int to it["label"]!!.jsonObject.text(Fixtures.clockKey(clock))
                    }
                assertEquals(rows, got.rows, label)
                assertEquals(divider, got.divider, label)
                assertEquals(expect.flag("demo"), got.demo, label)
            }
        }
    }

    @Test
    fun reaches() {
        for (c in cases("reaches")) {
            assertEquals(
                parseInstant(c.text("expect")!!),
                reachesLotAt(
                    parseInstant(c.text("scheduledDeparture")!!),
                    c["marginMinutes"]!!.jsonPrimitive.int,
                    c["parkAndWalkMinutes"]!!.jsonPrimitive.intOrNull,
                    c.text("now")?.let(::parseInstant),
                ),
                c.text("id"),
            )
        }
    }

    @Test
    fun nothing() {
        for (c in cases("nothing")) assertNull(run(c, ClockFormat.H12), c.text("id"))
    }
}
