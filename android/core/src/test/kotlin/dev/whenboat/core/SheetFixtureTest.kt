package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.RowKind
import dev.whenboat.core.engine.SeenSailing
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.remindTarget
import dev.whenboat.core.engine.sameSailing
import dev.whenboat.core.engine.sheetAccessMinutes
import dev.whenboat.core.engine.sheetCannotLine
import dev.whenboat.core.engine.unlistedSailing
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import kotlin.test.assertEquals

/**
 * reminders/cases.json `sheet` (the reminder sheet's default minutes and caption), `sheetCannot` (its
 * cannot line), `sheetSailing` (its boat on another board, and what it says without it) and `remindTarget`, in 12 h and 24 h.
 */
@RunWith(Parameterized::class)
class SheetFixtureTest(
    private val family: String,
    private val id: String,
    private val clock: ClockFormat,
) {
    companion object {
        private val doc by lazy { Fixtures.load("reminders/cases.json") }

        private fun cases(family: String) = doc[family]!!.jsonObject["cases"]!!.jsonArray.map { it.jsonObject }

        @JvmStatic
        @Parameterized.Parameters(name = "{0}/{1} [{2}]")
        fun cases(): List<Array<Any>> =
            listOf("sheet", "sheetCannot", "sheetSailing", "remindTarget").flatMap { f ->
                cases(f).flatMap { c -> ClockFormat.entries.map { arrayOf<Any>(f, c["id"].str!!, it) } }
            }
    }

    @Test
    fun matchesGolden() {
        val c = cases(family).first { it["id"].str == id }
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), c["board"]!!)
        val plan = Fixtures.scenarioPlan(c)
        val here = Fixtures.here(c["here"])
        val armed = (c["armed"] as? JsonObject)?.get("accessMinutes")?.jsonPrimitive?.int
        val now = parseInstant(c["now"].str!!)
        val e = c["expect"]!!.jsonObject
        if (family == "sheet") {
            val sailing = board.sailings.first { it.id == c["sailingId"].str }
            val sheet = sheetAccessMinutes(board, sailing, plan, here, armed, now, clock)
            val key = Fixtures.clockKey(clock)
            assertEquals(e["minutes"]!!.jsonPrimitive.int, sheet.minutes, "minutes")
            assertEquals(Fixtures.segments(e["caption"]!!.jsonObject[key]), sheet.caption.map(Fixtures::wire), "caption")
            assertEquals(e["captionSpoken"]!!.jsonObject[key]!!.jsonArray.map { it.str }, sheet.caption.map { it.spoken }, "captionSpoken")
        } else if (family == "sheetCannot") {
            val sailingId = c["sailingId"].str!!
            val line = sheetCannotLine(board, sailingId, plan, here, now, clock)
            assertEquals(e["line"]!!.jsonObject[Fixtures.clockKey(clock)].str, line, "line")
            if (line != null) {
                val answer = computeAnswer(board, now, plan, board.timeZone, clock, here = here)
                val kind = if (plan.tooFar != null) RowKind.NoLeaveTime else RowKind.CantMakeIt
                assertEquals(kind, answer.rows.first { it.sailingId == sailingId }.kind, "row")
            }
            assertEquals(null, sheetCannotLine(board, "no-such-sailing", plan, here, now, clock))
        } else if (family == "sheetSailing") {
            val at = c["seen"]!!.jsonObject
            val departure = at["scheduledDeparture"].str?.let(::parseInstant)
            val seen = SeenSailing(at["sailingId"].str!!, at["serviceDate"].str, departure)
            val sailing = sameSailing(board, seen)
            assertEquals(e["sailingId"].str, sailing?.id, "sailingId")
            val unlisted = if (sailing == null) unlistedSailing(board, now, plan, seen) else null
            assertEquals(e["message"].str, unlisted?.message, "message")
            assertEquals(
                e["alternatives"]!!.jsonArray.map { it.str },
                unlisted?.alternatives.orEmpty().map { it.sailing.id },
                "alternatives",
            )
        } else {
            val target = remindTarget(board, plan, here, now, clock) { armed }
            assertEquals(e["sailingId"].str, target?.sailing?.id, "sailingId")
            assertEquals(e["minutes"]!!.jsonPrimitive.int, target?.minutes, "minutes")
        }
    }
}
