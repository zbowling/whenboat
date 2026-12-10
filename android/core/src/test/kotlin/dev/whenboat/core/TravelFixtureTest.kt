package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.HoldEvent
import dev.whenboat.core.engine.Spoken
import dev.whenboat.core.engine.TravelGrid
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.bandLabel
import dev.whenboat.core.engine.holdBasis
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.planLine
import dev.whenboat.core.engine.straightFromHere
import dev.whenboat.core.engine.travelBand
import dev.whenboat.core.model.TravelTable
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** travel/cases.json: the table's decoding, fix → band lookups, band labels, and holdBasis sequences. */
@RunWith(Parameterized::class)
class TravelFixtureTest(
    private val family: String,
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("travel/cases.json") }

        private fun cases(family: String): List<JsonObject> {
            val f = doc[family]!!.jsonObject
            return (f["cases"] ?: f["sequences"])!!.jsonArray.map { it.jsonObject }
        }

        private fun table(name: String?): TravelTable? =
            name?.let { Fixtures.json.decodeFromJsonElement(TravelTable.serializer(), doc["tables"]!!.jsonObject[it]!!) }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1} [{2}]")
        fun cases(): List<Array<Any>> =
            listOf("decode", "lookup", "straight", "labels", "line", "hold").flatMap { f ->
                cases(f).flatMap { c ->
                    // Only labels carry a time; the rest are identical in 12 h and 24 h.
                    val clocks = if (f == "labels") ClockFormat.entries else listOf(ClockFormat.H12)
                    clocks.map { arrayOf<Any>(f, c["id"].str!!, it) }
                }
            }
    }

    private val c by lazy { cases(family).first { it["id"].str == id } }

    @Test
    fun matchesGolden() {
        when (family) {
            "decode" -> decode()
            "lookup" -> lookup()
            "straight" -> straight()
            "labels" -> labels()
            "line" -> line()
            else -> hold()
        }
    }

    private fun line() {
        val expected = Fixtures.planLine(c["expect"])
        assertEquals(expected, planLine(table(c["table"].str), c["terminal"].str!!, c["timeZone"].str!!))
    }

    private fun decode() {
        val terminal = table(c["table"].str)!!.terminals[c["terminal"].str]!!
        val layer =
            when (c["mode"].str) {
                "drive" -> terminal.drive
                "bike" -> assertNotNull(terminal.bike)
                else -> terminal.walk
            }
        val grid = assertNotNull(TravelGrid.of(layer))
        val e = c["expect"]!!.jsonObject
        assertEquals(e["rows"]!!.jsonPrimitive.int, grid.rows, "rows")
        assertEquals(e["cols"]!!.jsonPrimitive.int, grid.cols, "cols")
        for ((name, cells) in listOf("lo" to grid.lo, "hi" to grid.hi)) {
            val expected = e[name]!!.jsonArray.map { r -> r.jsonArray.map { it.jsonPrimitive.int } }
            assertEquals(expected, (0 until grid.rows).map { grid.row(cells, it) }, name)
        }
    }

    private fun straight() {
        val got =
            straightFromHere(
                table = table(c["table"].str),
                terminal = c["terminal"].str!!,
                mode = TravelMode.of(c["mode"].str)!!,
                fix = fix(),
                now = parseInstant(c["now"].str!!),
            )
        val e = c["expect"]?.takeIf { it !is JsonNull }?.jsonObject
        if (e == null) {
            assertNull(got, id)
            return
        }
        assertNotNull(got, id)
        assertEquals(e["minutes"]!!.jsonPrimitive.int, got.minutes, "minutes")
        assertEquals(e["tooFar"]!!.jsonPrimitive.boolean, got.tooFar, "tooFar")
        assertEquals(parseInstant(e["observedAt"].str!!), got.observedAt, "observedAt")
    }

    private fun fix(): Fix {
        val f = c["fix"]!!.jsonObject
        return Fix(
            latE6 = f["latE6"]!!.jsonPrimitive.long,
            lonE6 = f["lonE6"]!!.jsonPrimitive.long,
            accuracyMeters = f["accuracyMeters"]!!.jsonPrimitive.double,
            speedMps = f["speedMps"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.doubleOrNull,
            observedAt = parseInstant(f["observedAt"].str!!),
            injected = f["injected"]!!.jsonPrimitive.boolean,
        )
    }

    private fun lookup() {
        val f = c["fix"]!!.jsonObject
        val fix =
            Fix(
                latE6 = f["latE6"]!!.jsonPrimitive.long,
                lonE6 = f["lonE6"]!!.jsonPrimitive.long,
                accuracyMeters = f["accuracyMeters"]!!.jsonPrimitive.double,
                speedMps = f["speedMps"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.doubleOrNull,
                observedAt = parseInstant(f["observedAt"].str!!),
                injected = f["injected"]!!.jsonPrimitive.boolean,
            )
        val result =
            travelBand(
                table = table(c["table"].str),
                terminal = c["terminal"].str!!,
                mode = TravelMode.of(c["mode"].str)!!,
                fix = fix,
                now = parseInstant(c["now"].str!!),
                parking = c["parking"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.intOrNull,
                previous = Fixtures.band(c["previous"]),
            )
        val e = c["expect"]!!.jsonObject
        val off = e["off"].str
        if (off != null) {
            assertEquals(off, (result as? TravelLookup.Off)?.reason?.wire, "off")
            return
        }
        val found = result as? TravelLookup.Found ?: error("expected a band, got $result")
        val b = e["band"]!!.jsonObject
        assertEquals(Fixtures.band(b), found.band, "band")
        val demo = b["demo"]!!.jsonObject
        assertEquals(demo["table"]!!.jsonPrimitive.boolean, found.demo.table, "demo.table")
        assertEquals(demo["location"]!!.jsonPrimitive.boolean, found.demo.location, "demo.location")
    }

    private fun labels() {
        val label =
            bandLabel(
                c["loMinutes"]!!.jsonPrimitive.int,
                c["hiMinutes"]!!.jsonPrimitive.int,
                TravelMode.of(c["mode"].str)!!,
                c["from"].str?.let(::parseInstant),
                c["timeZone"].str!!,
                clock,
            )
        val e = c["expect"]!!.jsonObject[Fixtures.clockKey(clock)]!!.jsonObject
        assertEquals(Spoken(e["text"].str!!, e["spoken"].str!!), label)
    }

    private fun hold() {
        var held = Fixtures.held(c["start"])
        c["steps"]!!.jsonArray.forEachIndexed { i, step ->
            val call = step.jsonObject["call"]!!.jsonObject
            held =
                holdBasis(
                    held = held,
                    key = Fixtures.holdKey(call["key"]!!.jsonObject),
                    event = if (call["event"].str == "show") HoldEvent.Show else HoldEvent.Lookup,
                    now = parseInstant(call["now"].str!!),
                    ownMinutes = call["ownMinutes"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.boolean ?: false,
                    near = call["near"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.boolean ?: false,
                    band = Fixtures.band(call["band"]),
                )
            assertEquals(Fixtures.held(step.jsonObject["expect"]), held, "step ${i + 1}")
        }
    }
}
