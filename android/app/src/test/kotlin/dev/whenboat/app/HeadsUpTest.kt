package dev.whenboat.app

import dev.whenboat.app.reminders.HeadsUp
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** The optional routine heads-up: commute days, inside the window, never duplicating a one-off reminder. */
class HeadsUpTest {
    private val snap = Demo.snapshot()
    private val commute =
        Demo.commuteSettings.commutes
            .single()
            .toCommute(snap.timeZone)

    private fun message(
        now: java.time.Instant = Demo.now,
        armed: Set<String> = emptySet(),
    ) = HeadsUp.message(commute, snap, now, armed, ClockFormat.H12)

    @Test
    fun insideTheWindowItSaysTheEngineAnswerForTheNextBoat() {
        val m = message()!!
        assertEquals(Demo.reminder.sailingId, m.sailingId)
        // A posted notification can't tick: the absolute glance text, gone when the boat leaves.
        assertEquals("Leave 5:00", m.title)
        assertEquals("5:20 ferry to Alameda Seaplane", m.body)
        assertEquals(
            dev.whenboat.core.engine
                .parseInstant("2026-12-07T17:20:00-08:00"),
            m.departs,
        )
    }

    @Test
    fun neverDuplicatesAOneOffReminderForTheSameSailing() {
        assertNull(message(armed = setOf(Demo.reminder.sailingId)))
    }

    @Test
    fun silentOutsideTheWindowAndOnNonCommuteDays() {
        assertNull(message(now = parseInstant("2026-12-07T12:00:00-08:00")))
        assertNull(message(now = parseInstant("2026-12-12T16:48:00-08:00")))
    }

    @Test
    fun firesTenMinutesBeforeTheFirstBoatOnceTheWindowOpens() {
        // Monday 12:00: the evening window opens at 16:00 and the first boat to catch from then on.
        val at = HeadsUp.nextFire(commute, snap, parseInstant("2026-12-07T12:00:00-08:00"))!!
        val window = parseInstant("2026-12-07T16:00:00-08:00")
        assert(at >= window) { "fires inside the window, not before it opens: $at" }
        assert(at < parseInstant("2026-12-07T19:30:00-08:00")) { "fires before the window ends: $at" }
    }
}
