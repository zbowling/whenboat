package dev.whenboat.app

import dev.whenboat.app.reminders.NoticeKind
import dev.whenboat.app.reminders.ReminderNotice
import dev.whenboat.app.ui.ReminderDelivery
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.noticeUi
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The notices under the panel, for a removed reminder and a moved one, over the demo snapshot. */
class ReminderNoticeTest {
    private val snap = Demo.snapshot()

    /** The notice for a cancelled 5:20: it offers the 6:05 and tomorrow's 7:10. */
    private val removed =
        ReminderNotice(
            key = "k",
            sailingId = Demo.reminder.sailingId,
            fromId = "sf-ferry-building",
            toId = "alameda-seaplane",
            message = "The 5:20 PM ferry was cancelled, so its reminder was removed.",
            alternatives =
                listOf(
                    "sfbay:2026-12-07:T1805:sf-ferry-building:alameda-seaplane",
                    "sfbay:2026-12-08:T0710:sf-ferry-building:alameda-seaplane",
                ),
            createdAt = 0,
            departure = Demo.reminder.scheduledDeparture,
        )

    private fun noticeAt(
        now: String,
        notice: ReminderNotice = removed,
    ) = noticeUi(listOf(notice), emptyList(), snap, parseInstant(now), ClockFormat.H12)
        .singleOrNull()

    @Test
    fun noticesNameAlternativesInTheEngineWordsAndMovesSayHowTheyWillArrive() {
        val ui =
            noticeUi(listOf(removed), emptyList(), snap, Demo.now, ClockFormat.H12)
                .single()
        assertEquals(listOf("Use the 6:05 PM ferry", "Use the 7:10 AM ferry tomorrow"), ui.alternatives.map { it.second })
        val h24 =
            noticeUi(listOf(removed), emptyList(), snap, Demo.now, ClockFormat.H24)
                .single()
        assertEquals(listOf("Use the 18:05 ferry", "Use the 07:10 ferry tomorrow"), h24.alternatives.map { it.second })

        val moved =
            removed.copy(
                key = Demo.reminder.key,
                message = "Boat horn set for 4:57 PM",
                alternatives = emptyList(),
                kind = NoticeKind.Moved,
                detail = "summary",
            )
        val atFourFiftySeven = Demo.reminder.copy(fireAt = parseInstant("2026-12-07T16:57:00-08:00").toEpochMilli())
        val m =
            noticeUi(listOf(moved), listOf(atFourFiftySeven), snap, Demo.now, ClockFormat.H12)
                .single()
        assertEquals("4:57 PM", m.at)
        assertEquals(ReminderDelivery.OnTime, m.delivery)
        val inexact = listOf(atFourFiftySeven.copy(exact = false))
        assertEquals(
            ReminderDelivery.About,
            noticeUi(listOf(moved), inexact, snap, Demo.now, ClockFormat.H12)
                .single()
                .delivery,
        )
        // Once the alert has sounded (or the reminder is gone), the move has nothing left to say.
        assertTrue(
            noticeUi(listOf(moved), emptyList(), snap, Demo.now, ClockFormat.H12)
                .isEmpty(),
        )
    }

    /** The notice opened again later. */
    @Test
    fun aRemovedRemindersNoticeOffersNoBoatThatHasLeft() {
        val offeredAt = { now: String -> noticeAt(now)?.alternatives?.map { it.second } }
        assertEquals(listOf("Use the 6:05 PM ferry", "Use the 7:10 AM ferry tomorrow"), offeredAt("2026-12-07T18:04:59-08:00"))
        assertEquals(listOf("Use the 7:10 AM ferry tomorrow"), offeredAt("2026-12-07T18:05:00-08:00"))
    }

    /** `The 5:20 PM ferry was cancelled` names no day: it is gone before it could be read as another day's 5:20. */
    @Test
    fun aRemovedRemindersNoticeEndsWithItsBoatsDay() {
        assertNotNull(noticeAt("2026-12-07T23:59:59-08:00"))
        assertNull(noticeAt("2026-12-08T00:00:00-08:00"), "the 7:10 is still to leave")
        assertNull(noticeAt("2026-12-10T16:40:00-08:00"))
        // With nothing to offer it ends as its boat would leave.
        val alone = removed.copy(alternatives = emptyList())
        assertNotNull(noticeAt("2026-12-07T17:19:59-08:00", alone))
        assertNull(noticeAt("2026-12-07T17:20:00-08:00", alone))
        // Saved without a departure: the service date in its sailing's id is the day.
        val older = removed.copy(departure = null)
        assertNotNull(noticeAt("2026-12-07T23:59:59-08:00", older))
        assertNull(noticeAt("2026-12-08T00:00:00-08:00", older))
    }

    @Test
    fun theScreenWakesAsANoticeChanges() {
        val changesAt = { now: String -> noticeAt(now)?.nextChange }
        assertEquals(parseInstant("2026-12-07T17:20:00-08:00"), changesAt("2026-12-07T16:48:00-08:00"))
        assertEquals(parseInstant("2026-12-07T18:05:00-08:00"), changesAt("2026-12-07T17:20:00-08:00"))
        // At night nothing else on the main screen changes before midnight.
        val late = removed.copy(alternatives = emptyList(), departure = "2026-12-07T23:30:00-08:00")
        val night = UiInputs(snap, Demo.settings, emptyList(), parseInstant("2026-12-07T23:00:00-08:00"), snap.timeZone, ClockFormat.H12)
        assertEquals(parseInstant("2026-12-08T00:00:00-08:00"), mainUiState(night, null).nextChange)
        assertEquals(parseInstant("2026-12-07T23:30:00-08:00"), mainUiState(night.copy(notices = listOf(late)), null).nextChange)
    }
}
