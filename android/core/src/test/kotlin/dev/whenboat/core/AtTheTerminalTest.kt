package dev.whenboat.core

import dev.whenboat.core.engine.Answer
import dev.whenboat.core.engine.Band
import dev.whenboat.core.engine.BoatReach
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.FootnoteKind
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.RowKind
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.continuum
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * At the terminal (docs/domain/commute-model.md "At the terminal"): today's boats follow where the rider is, whatever
 * boat the answer is about, and a boat after midnight or on another day keeps its leave time. The boards are those of
 * service/fixtures/track/continuum.json; these are the parts it has no field for.
 */
class AtTheTerminalTest {
    private inner class Case(
        id: String,
    ) {
        private val fixture =
            Fixtures
                .load("track/continuum.json")["cases"]!!
                .jsonArray
                .map { it.jsonObject }
                .first { it["id"].str == id }
        val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), fixture["board"]!!)
        val now = parseInstant(fixture["now"].str!!)
        val plan = Fixtures.casePlan(fixture, fixture)
        val here = Fixtures.here(fixture["here"])
        val picked = fixture["picked"].str

        fun id(trip: String) = board.sailings.first { it.tripId == trip }.id

        fun answer(
            picked: String? = null,
            here: Here? = null,
        ) = computeAnswer(board, now, plan, board.timeZone, ClockFormat.H12, here = here, picked = picked)
    }

    private fun Answer.row(id: String) = rows.first { it.sailingId == id }

    @Test
    fun aBoatAfterMidnightKeepsItsLeaveTime() {
        val night = Case("at-the-terminal-after-midnight-picked-2300")
        // The answer is the 11:20 tonight, then the 12:30 the rider picked: either way 12:30 less 24 + 5.
        for ((picked, gate) in listOf(null to true, night.picked to false)) {
            val answer = night.answer(picked)
            assertEquals(gate, answer.atTerminal)
            assertEquals(RowKind.Leave, answer.row(night.id("C2430")).kind)
            assertEquals("leave 12:01", answer.row(night.id("C2430")).text)
            assertEquals(RowKind.AtTerminal, answer.row(night.id("C2320")).kind)
            assertEquals("arrives 11:45", answer.row(night.id("C2320")).text)
            assertNull(answer.row(night.id("C2320")).arrival, "said once")
        }
    }

    @Test
    fun aBoatPastItsTimeHasNoReachWords() {
        // The last boat, still in port after its time, and an estimate of the way there that is still usable.
        val last = Case("at-the-terminal-late-last-boat-1947")
        val here = Here(TravelMode.Walk, HereStatus.Band, band = Band(15, 20, 20, last.now, confident = true))
        val answer = last.answer(here = here)
        val row = answer.row(last.id("C1945"))
        assertEquals(RowKind.AtTerminal to "arrives 8:10", row.kind to row.text)
        val boat = continuum(answer, last.board, last.plan, last.now, ClockFormat.H12, here).boats.single()
        assertNull(boat.reach)
    }

    /** At another terminal close by, no boat has a reach class: the row and the track leave it out together. */
    @Test
    fun theRowOfABoatAfterMidnightHasTheTracksReachWords() {
        val night = Case("at-the-terminal-after-midnight-past-its-time-from-here-2300")
        for ((suppressed, words, reach) in listOf(
            Triple(false, "leave now · might make it", BoatReach.Tight),
            Triple(true, "past leave time", null),
        )) {
            val plan = night.plan.copy(paced = night.plan.paced!!.copy(suppressReach = suppressed))
            val answer = computeAnswer(night.board, night.now, plan, night.board.timeZone, ClockFormat.H12, here = night.here)
            assertTrue(answer.atTerminal)
            assertEquals(words, answer.row(night.id("C2430")).text)
            val boats = continuum(answer, night.board, plan, night.now, ClockFormat.H12, night.here).boats
            assertEquals(reach, boats.first { it.sailingId == night.id("C2430") }.reach)
            assertEquals(!suppressed, answer.creditsTheTable)
        }
    }

    /** The answer is the 12:30 AM and the 11:20 is late: only the panel's note about the 11:20 says it might be made. */
    @Test
    fun aNoteWithReachWordsCreditsTheTravelTable() {
        val night = Case("at-the-terminal-after-midnight-picked-2300")
        val now = night.now.plusSeconds(22 * 60)
        val late = { s: Sailing ->
            val seen = now.minusSeconds(60).toString()
            if (s.tripId == "C2320") s.copy(predictedDeparture = now.plusSeconds(8 * 60).toString(), predictionObservedAt = seen) else s
        }
        val board = night.board.copy(sailings = night.board.sailings.map(late))
        val here = Here(TravelMode.Walk, HereStatus.Band, band = Band(0, 4, 3, now, confident = true))
        for (located in listOf(true, false)) {
            val answer = computeAnswer(board, now, night.plan, board.timeZone, ClockFormat.H12, here = here.takeIf { located })
            assertEquals(night.id("C2430"), answer.primary?.sailingId)
            assertEquals("arrives 11:45", answer.row(night.id("C2320")).text)
            assertEquals(located, answer.text.notes.any { it.startsWith("Might make the 11:20 ferry") }, "${answer.text.notes}")
            assertEquals(located, answer.creditsTheTable)
        }
    }

    /** The rider picked a 1:00 AM they can still leave for: only the row of the 12:30 says it might be made. */
    @Test
    fun aRowWithReachWordsCreditsTheTravelTable() {
        val night = Case("at-the-terminal-after-midnight-past-its-time-from-here-2300")
        val last = night.board.sailings.last()
        val later =
            last.copy(
                id = last.id + "-later",
                tripId = "C2500",
                scheduledDeparture = "2026-12-08T01:00:00-08:00",
                scheduledArrival = null,
            )
        val board = night.board.copy(sailings = night.board.sailings + later)
        for (here in listOf(night.here, null)) {
            val answer = computeAnswer(board, night.now, night.plan, board.timeZone, ClockFormat.H12, here = here, picked = later.id)
            assertEquals(later.id, answer.primary?.sailingId)
            assertFalse(answer.atTerminal)
            assertEquals(if (here == null) "past leave time" else "leave now · might make it", answer.row(night.id("C2430")).text)
            assertEquals(emptyList(), answer.text.notes.filter { "ight make" in it })
            assertEquals(here != null, answer.creditsTheTable)
        }
    }

    private val Answer.creditsTheTable get() = footnote.any { it.kind == FootnoteKind.Attribution }

    @Test
    fun theRowsSayWhenToLeaveAgainOnceTheRiderHasLeft() {
        val midday = Case("at-the-terminal-tomorrows-boat-picked-1115")
        val until = midday.now.plusSeconds(90)

        fun changes(atFrom: Boolean) =
            computeAnswer(
                midday.board,
                midday.now,
                midday.plan.copy(paced = midday.plan.paced!!.copy(atFrom = atFrom, atUntil = until)),
                midday.board.timeZone,
                ClockFormat.H12,
                picked = midday.picked,
            ).hereChanges
        assertContains(changes(atFrom = true), until.plusMillis(1))
        assertFalse(until.plusMillis(1) in changes(atFrom = false))
        assertTrue(midday.answer(midday.picked).picked)
    }
}
