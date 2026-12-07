package dev.whenboat.core

import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.PacedPlan
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.TravelBasis
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.sheetAccessMinutes
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Test
import kotlin.test.assertEquals

/**
 * The cross-platform parity fixes that have no fixture of their own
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
    fun tomorrowsBoatIsOnTheUsualTime() {
        assertEquals(10, sheet("2026-12-08:T0710").minutes)
    }

    @Test
    fun armedMinutesStillWinWhenLonger() {
        val e = board.sailings.first { it.id.contains("T2010") }
        assertEquals(25, sheetAccessMinutes(board, e, floor, null, 25, now, ClockFormat.H12).minutes)
    }
}
