package dev.whenboat.core

import dev.whenboat.core.engine.PICKER_APART
import dev.whenboat.core.engine.PICKER_CITY
import dev.whenboat.core.engine.PICKER_LANES
import dev.whenboat.core.engine.PICKER_NAMES_AT_MOST
import dev.whenboat.core.engine.PICKER_SOUTH_LANE
import dev.whenboat.core.engine.PickerArea
import dev.whenboat.core.engine.PickerCanvas
import dev.whenboat.core.engine.PickerGroup
import dev.whenboat.core.engine.PickerMark
import dev.whenboat.core.engine.PickerPoint
import dev.whenboat.core.engine.TerminalDot
import dev.whenboat.core.engine.TerminalMapSpace
import dev.whenboat.core.engine.TerminalMapUi
import dev.whenboat.core.engine.drawnDots
import dev.whenboat.core.engine.pickerGoes
import dev.whenboat.core.engine.pickerGroups
import dev.whenboat.core.engine.pickerLabels
import dev.whenboat.core.engine.pickerLane
import dev.whenboat.core.engine.pickerOpening
import dev.whenboat.core.engine.pickerSections
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import kotlin.test.assertEquals

/** The terminal picker's rules (docs/flows/terminal-picker.md). */
class TerminalPickerFixtureTest {
    private val doc = Fixtures.load("picker/cases.json")

    private fun strings(e: JsonElement?) = e!!.jsonArray.map { it.str!! }

    private fun bends(e: JsonElement?) = e!!.jsonArray.map { it.jsonArray[0].jsonPrimitive.double to it.jsonArray[1].jsonPrimitive.double }

    private fun JsonObject.number(name: String) = get(name)!!.jsonPrimitive.double

    private fun JsonObject.flag(name: String) = get(name)!!.jsonPrimitive.boolean

    private fun JsonObject.each(
        family: String,
        check: (JsonObject, String?) -> Unit,
    ) = get(family)!!.jsonArray.map { it.jsonObject }.forEach { check(it, it["id"].str) }

    @Test
    fun config() {
        val config = doc["config"]!!.jsonObject
        assertEquals(config.number("namesAtMost"), PICKER_NAMES_AT_MOST.toDouble())
        assertEquals(config.number("apart"), PICKER_APART)
        assertEquals(config["lanes"]!!.jsonObject.mapValues { bends(it.value) }, PICKER_LANES)
        assertEquals(bends(config["south"]), PICKER_SOUTH_LANE)
        assertEquals(strings(config["city"]), PICKER_CITY)
        val areas = config["areas"]!!.jsonObject.mapValues { strings(it.value) }
        assertEquals(areas, PickerArea.entries.filter { it.terminals.isNotEmpty() }.associate { it.wire to it.terminals })
    }

    @Test
    fun sections() =
        doc.each("sections") { c, id ->
            val want = c["sections"]!!.jsonArray.map { it.jsonArray[0].str to strings(it.jsonArray[1]) }
            assertEquals(want, pickerSections(strings(c["ids"]), strings(c["near"])).map { it.area.wire to it.ids }, id)
        }

    @Test
    fun goes() = doc.each("goes") { c, id -> assertEquals(c["text"].str, pickerGoes(c["lang"].str!!, strings(c["names"])), id) }

    @Test
    fun opening() =
        doc.each("opening") { c, id ->
            val ids = pickerOpening(strings(c["near"]), c["from"].str, strings(c["destinations"]), strings(c["all"]))
            assertEquals(strings(c["ids"]), ids, id)
        }

    @Test
    fun lane() = doc.each("lane") { c, id -> assertEquals(bends(c["bends"]), pickerLane(c["from"].str!!, c["to"].str!!), id) }

    @Test
    fun groups() =
        doc.each("groups") { c, id ->
            val points =
                c["points"]!!.jsonArray.map { it.jsonArray }.map {
                    PickerPoint(it[0].str!!, it[1].jsonPrimitive.double, it[2].jsonPrimitive.double)
                }
            val want = c["groups"]!!.jsonArray.map { it.jsonObject }.map { PickerGroup(strings(it["ids"]), it.number("x"), it.number("y")) }
            assertEquals(want, pickerGroups(points), id)
        }

    @Test
    fun dots() {
        val all = doc["dots"]!!.jsonObject
        val space =
            TerminalMapSpace(
                all.number("width"),
                all.number("height"),
                at = { lat, lon -> lon to lat },
                textWidth = { it.length * all.number("charWidth") },
                textHeight = all.number("textHeight"),
            )
        all.each("cases") { c, id ->
            val dots =
                c["dots"]!!.jsonArray.map { it.jsonObject }.map {
                    TerminalDot(it["id"].str!!, it.number("y"), it.number("x"), it["short"].str!!, it.flag("reached"))
                }
            val you = (c["you"] as? JsonArray)?.let { (x, y) -> y.jsonPrimitive.double to x.jsonPrimitive.double }
            val want =
                c["drawn"]!!.jsonArray.map { it.jsonObject }.map {
                    listOf(strings(it["ids"]), it.flag("many"), it.flag("open"), it["name"].str, it["side"].str)
                }
            val ui = TerminalMapUi(dots, c["selected"].str, c["from"].str, you = you)
            assertEquals(want, drawnDots(ui, space, "en").map { listOf(it.ids, it.many, it.open, it.name, it.side?.wire) }, id)
        }
    }

    @Test
    fun labels() {
        val all = doc["labels"]!!.jsonObject
        val canvas = PickerCanvas(all.number("dot"), all.number("gap"), all.number("width"), all.number("height"))
        all.each("cases") { c, id ->
            val marks =
                c["marks"]!!.jsonArray.map { it.jsonObject }.map {
                    PickerMark(it.number("x"), it.number("y"), it.number("w"), it.number("h"))
                }
            assertEquals(c["sides"]!!.jsonArray.map { it.str }, pickerLabels(marks, canvas).map { it?.wire }, id)
        }
    }
}
