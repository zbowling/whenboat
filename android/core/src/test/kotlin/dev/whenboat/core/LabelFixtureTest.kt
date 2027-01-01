package dev.whenboat.core

import dev.whenboat.core.engine.ArrivalCell
import dev.whenboat.core.engine.ArrivalStyle
import dev.whenboat.core.engine.BoatFacts
import dev.whenboat.core.engine.BoatFactsLabel
import dev.whenboat.core.engine.BoatFigure
import dev.whenboat.core.engine.BoatLabel
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.FootnoteKind
import dev.whenboat.core.engine.RowKind
import dev.whenboat.core.engine.RowStatus
import dev.whenboat.core.engine.TableCells
import dev.whenboat.core.engine.alternativeLabel
import dev.whenboat.core.engine.arrivalCell
import dev.whenboat.core.engine.arrivalLabel
import dev.whenboat.core.engine.boatFacts
import dev.whenboat.core.engine.boatLabel
import dev.whenboat.core.engine.dateLine
import dev.whenboat.core.engine.departedRow
import dev.whenboat.core.engine.findBoat
import dev.whenboat.core.engine.footnotePlan
import dev.whenboat.core.engine.inLineWindow
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.rowDay
import dev.whenboat.core.engine.tableCells
import dev.whenboat.core.engine.tableDay
import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/**
 * labels/cases.json: a timetable date's empty line, an offered alternative, a
 * row's day and the footnote's typed plan, in 12 h and 24 h.
 */
@RunWith(Parameterized::class)
class LabelFixtureTest(
    private val family: String,
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("labels/cases.json") }

        private fun cases(family: String) = doc[family]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1} [{2}]")
        fun cases(): List<Array<Any>> =
            listOf(
                "dateLines",
                "alternatives",
                "rowDays",
                "footnotePlans",
                "lineNote",
                "arrivals",
                "departedRows",
                "tableDays",
                "tableCells",
                "boats",
                "boatFacts",
                "boatFinds",
            ).flatMap { f ->
                cases(f).flatMap { c -> ClockFormat.entries.map { arrayOf<Any>(f, c["id"].str!!, it) } }
            }
    }

    @Test
    fun matchesGolden() {
        val c = cases(family).first { it["id"].str == id }
        when (family) {
            "dateLines" -> {
                val status = Fixtures.json.decodeFromJsonElement(DateStatus.serializer(), JsonPrimitive(c["status"].str!!))
                // Identical in 12 h and 24 h: the line has no time.
                assertEquals(c["expect"].str, dateLine(c["date"].str!!, status, c["today"].str!!))
            }

            "footnotePlans" -> {
                // Identical in 12 h and 24 h: minutes only.
                val e = c["expect"]!!.jsonObject
                val segment = footnotePlan(Fixtures.plan(c["plan"]!!.jsonObject))
                assertEquals(FootnoteKind.Plan, segment.kind)
                assertEquals(e["text"].str to e["spoken"].str, segment.text to segment.spoken)
            }

            "lineNote" -> {
                // Identical in 12 h and 24 h: no time is shown.
                val departs = parseInstant(c["scheduledDeparture"].str!!)
                assertEquals(c["expect"]!!.jsonPrimitive.boolean, inLineWindow(Fixtures.planLine(c["line"]), departs))
            }

            "arrivals" -> {
                matchesArrival(c)
            }

            "departedRows" -> {
                val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), c["board"]!!)
                val got = departedRow(board, parseInstant(c["now"].str!!), clock)
                val want = c["expect"]!!.jsonObject[Fixtures.clockKey(clock)] as? JsonObject
                assertEquals(want?.let(Fixtures::rowWords), got?.let(Fixtures::rowWords))
                got?.let { assertEquals(RowKind.Departed, it.kind) }
            }

            "tableDays" -> {
                // Identical in 12 h and 24 h: a day word, no time.
                val got = tableDay(parseInstant(c["departure"].str!!), parseInstant(c["now"].str!!), c["timeZone"].str!!)
                assertEquals(c["expect"].str, got)
            }

            "tableCells" -> {
                matchesTableCells(c)
            }

            "boats", "boatFacts" -> {
                matchesBoat(c)
            }

            "boatFinds" -> {
                val reports = c["reports"]!!.jsonArray.map { it.str!! }
                assertEquals(c["index"].str?.toInt(), findBoat(reports, c["name"].str!!))
            }

            "rowDays" -> {
                // Identical in 12 h and 24 h: a day word, no time.
                assertEquals(c["expect"].str, rowDay(parseInstant(c["departure"].str!!), parseInstant(c["now"].str!!), c["timeZone"].str!!))
            }

            else -> {
                val expected = c["expect"]!!.jsonObject[if (clock == ClockFormat.H12) "h12" else "h24"].str
                val label = alternativeLabel(parseInstant(c["departure"].str!!), parseInstant(c["now"].str!!), c["timeZone"].str!!, clock)
                assertEquals(expected, label)
            }
        }
    }

    private fun matchesArrival(c: JsonObject) {
        val sailing = Fixtures.json.decodeFromJsonElement(Sailing.serializer(), c["sailing"]!!)
        val now = parseInstant(c["now"].str!!)
        for (style in ArrivalStyle.entries) {
            val want =
                (c["expect"] as? JsonObject)
                    ?.get(style.name.lowercase())
                    ?.jsonObject
                    ?.get(Fixtures.clockKey(clock))
                    ?.jsonObject
            val got = arrivalLabel(sailing, now, c["timeZone"].str!!, clock, style)
            assertEquals(want?.let { it["text"].str to it["spoken"].str }, got?.let { it.text to it.spoken }, style.name)
        }
        val cell =
            (c["expect"] as? JsonObject)
                ?.get("cell")
                ?.jsonObject
                ?.get(Fixtures.clockKey(clock))
                ?.jsonObject
        assertEquals(
            cell?.let { ArrivalCell(it["time"].str!!, it["day"].str) },
            arrivalCell(sailing, now, c["timeZone"].str!!, clock),
        )
    }

    /** Identical in 12 h and 24 h: no time is shown. */
    private fun matchesBoat(c: JsonObject) {
        val e = c["expect"]!!.jsonObject
        if (family == "boats") {
            val b = c["boat"]!!.jsonObject
            val got = boatLabel(b["name"].str!!, b["people"].str?.toInt(), b["bikes"].str?.toInt())
            val want =
                BoatLabel(e["name"].str!!, e["people"].str, e["bikes"].str, e["spoken"].str!!, e["line"].str!!, e["silent"].str!!)
            assertEquals(want, got)
            return
        }
        val facts = Fixtures.json.decodeFromJsonElement(BoatFacts.serializer(), c["facts"]!!)
        val figures = e["figures"]!!.jsonArray.map { it.jsonObject }.map { BoatFigure(it["id"].str!!, it["value"].str!!, it["unit"].str!!) }
        assertEquals(BoatFactsLabel(e["line"].str, figures, e["about"].str, e["name"].str), boatFacts(facts, c["lang"].str ?: "en"))
    }

    private fun matchesTableCells(c: JsonObject) {
        val row = c["rows"]!!.jsonObject[Fixtures.clockKey(clock)]!!.jsonObject
        val e = c["expect"]!!.jsonObject[Fixtures.clockKey(clock)]!!.jsonObject
        val got =
            tableCells(
                row =
                    RowStatus(
                        sailingId = "",
                        // Not read: the words alone say what the row is.
                        kind = RowKind.Leave,
                        text = row["status"].str!!,
                        spoken = "",
                        leaveBy = parseInstant(c["leaveBy"].str!!),
                        arrival = row["arrival"].str,
                    ),
                sailing = Fixtures.json.decodeFromJsonElement(Sailing.serializer(), c["sailing"]!!),
                now = parseInstant(c["now"].str!!),
                timeZone = c["timeZone"].str!!,
                clock = clock,
            )
        val arrives = (e["arrives"] as? JsonObject)?.let { ArrivalCell(it["time"].str!!, it["day"].str) }
        assertEquals(TableCells(e["leave"].str, e["departs"].str!!, e["words"].str, arrives), got)
    }
}
