package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.FootnoteKind
import dev.whenboat.core.engine.alternativeLabel
import dev.whenboat.core.engine.dateLine
import dev.whenboat.core.engine.footnotePlan
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.rowDay
import dev.whenboat.core.model.DateStatus
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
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
            listOf("dateLines", "alternatives", "rowDays", "footnotePlans").flatMap { f ->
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
}
