package dev.whenboat.app.woodstock

import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.variant.variantTimetable
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * The full timetable reads each boat as the main screen does: with location
 * in use, a main screen saying `5:26  leave now · might make it` is never a
 * timetable saying `5:26  past leave time` (worked out without location).
 * iPhone's timetable lists the main screen's own state. Over a run of minutes around the
 * 5:04 and 5:26 shuttles, every row the main screen shows has the same words
 * in the timetable, and a tap on a row location calls `might make it` shows its
 * boat there too, while one it calls `can't` does nothing.
 */
class WoodstockTimetableHereTest {
    @Test
    fun theTimetableReadsEachBoatAsTheMainScreenDoes() {
        var reach = 0
        for (minute in 0..40) {
            val now = ShuttleFixture.TUE.minusSeconds(20L * 60).plusSeconds(minute * 60L)
            val inputs = ShuttleFixture.tripScene(ShuttleFixture.aWalkAway, now = now)
            val main = ShuttleFixture.main(inputs)
            val route = main.route ?: continue
            val timetable =
                variantTimetable(
                    timetableUiState(inputs, route.from.id, route.to.id, null, main),
                    route.from.id,
                    route.to.id,
                    inputs.snapshot,
                )
            val listed = timetable.sections.flatMap { it.rows }.associateBy { it.sailingId }
            for (row in main.rows) {
                val shown = listed[row.sailingId] ?: continue
                assertEquals(row.leave, shown.middle, "$now: ${row.departs}")
                assertEquals(row.state, shown.state, "$now: ${row.departs}")
                if (row.leave.contains("might make it")) {
                    reach++
                    assertTrue(shown.shows, "$now: ${row.departs} is a tap target")
                } else if (row.leave.startsWith("can't")) {
                    reach++
                    assertFalse(shown.shows, "$now: ${row.departs} is no tap target")
                }
            }
        }
        assertTrue(reach > 0, "the run has a row location calls might make it or can't make it")
    }
}
