package dev.whenboat.core

import dev.whenboat.core.engine.Band
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.PacedPlan
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.TravelBasis
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.computeAnswer
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.sheetAccessMinutes
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import kotlin.test.assertEquals

/**
 * Cross-platform rules that have no fixture of their own
 * (commute-model.md "Cross-platform parity"): the reminder sheet beyond the
 * walk table takes the drive floor for every one of today's boats, as the
 * rows do (pace/cases.json `rowTravel` `drive-floor-later-boat`), so an alert
 * set from it fires at the row's leave-by.
 */
class CommuteParityTest {
    private val case =
        Fixtures
            .load("reminders/cases.json")["sheet"]!!
            .jsonObject["cases"]!!
            .jsonArray
            .first()
            .jsonObject
    private val board = Fixtures.json.decodeFromJsonElement(DepartureBoard.serializer(), case["board"]!!)
    private val now = parseInstant("2026-12-07T16:30:00-08:00")
    private val usual = UsualTime(10, UsualSource.Default, null)
    private val floor =
        Plan(
            accessMinutes = 10,
            marginMinutes = 0,
            paced =
                PacedPlan(
                    basis = 18,
                    fromBand = false,
                    travel = TravelBasis.DriveFloor(18),
                    usual = usual,
                    drive = true,
                    usualDrive = false,
                ),
        )

    private fun sheet(id: String) =
        sheetAccessMinutes(board, board.sailings.first { it.id.contains(id) }, floor, null, null, now, ClockFormat.H12)

    @Test
    fun theSheetTakesTheDriveFloorForEveryBoatToday() {
        // The 5:20 (inside 90 minutes) and the 8:10 (beyond it): 18, as the rows.
        assertEquals(18, sheet("T1720").minutes)
        assertEquals(18, sheet("T2010").minutes)
        assertEquals("at least 18 min to the terminal", sheet("T2010").caption.first().text)
    }

    @Test
    fun theFootnoteKeepsTheDriveFloorForTheBoatStillInPort() {
        // 8:00 PM: tomorrow's 7:10 is the next boat, and the 8:10 is still in port on the floor's 18.
        val a = computeAnswer(board, parseInstant("2026-12-07T20:00:00-08:00"), floor, board.timeZone, ClockFormat.H12)
        assertEquals("Past your leave time", a.text.headline)
        assertEquals("at least 18 min to the terminal", a.footnote.first().text)
    }

    @Test
    fun atTheFromTerminalTheBoatStillInPortIsNeverOutOfReach() {
        // The 8:10 delayed to 8:20, still in port at 8:12, and a confident walk band whose reach
        // (20) arrives after 8:20 plus the last boat's 5 minutes.
        val now = parseInstant("2026-12-07T20:12:00-08:00")
        val late =
            board.copy(
                sailings =
                    board.sailings.map {
                        if (it.tripId == "T2010") {
                            it.copy(predictedDeparture = "2026-12-07T20:20:00-08:00", predictionObservedAt = "2026-12-07T20:08:00-08:00")
                        } else {
                            it
                        }
                    },
            )
        val here = Here(TravelMode.Walk, HereStatus.Band, band = Band(15, 20, 20, now, confident = true))
        val away = PacedPlan(10, false, TravelBasis.Usual(usual), usual)
        fun answer(paced: PacedPlan) =
            computeAnswer(late, now, Plan(10, 0, paced = paced), board.timeZone, ClockFormat.H12, here = here)
        assertEquals("Too late to walk", answer(away).text.headline)
        val at = answer(away.copy(atFrom = true)).text
        assertEquals("Leave now", at.headline)
        assertEquals("Might make the 8:10 ferry · last boat today · est. 8:20", at.detail)
    }

    @Test
    fun tomorrowsBoatIsOnTheUsualTime() {
        assertEquals(10, sheet("2026-12-08:T0710").minutes)
    }

    @Test
    fun armedMinutesStillWinWhenLonger() {
        val e = board.sailings.first { it.id.contains("T2010") }
        assertEquals(25, sheetAccessMinutes(board, e, floor, null, 25, now, ClockFormat.H12).minutes)
    }
}
