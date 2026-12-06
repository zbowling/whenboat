package dev.whenboat.app

import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.Countdown
import dev.whenboat.app.ui.FerryParts
import dev.whenboat.app.ui.LeaveParts
import dev.whenboat.app.ui.Quantity
import dev.whenboat.app.ui.RowState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.countdown
import dev.whenboat.app.ui.ferryParts
import dev.whenboat.app.ui.forWrapping
import dev.whenboat.app.ui.leaveParts
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.Override
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Presentation model over the demo snapshot at the screenshot instant (Mon 16:48 PT). */
class ModelTest {
    private val snap = Demo.snapshot()
    private val tz = "America/Los_Angeles"

    private fun inputs(
        settings: dev.whenboat.app.settings.AppSettings = Demo.settings,
        now: java.time.Instant = Demo.now,
        snapshot: dev.whenboat.app.data.TimetableSnapshot = snap,
    ) = UiInputs(snapshot, settings, emptyList(), now, tz, ClockFormat.H12)

    private fun main(
        settings: dev.whenboat.app.settings.AppSettings = Demo.settings,
        browse: BrowseRoute? = null,
        now: java.time.Instant = Demo.now,
        snapshot: dev.whenboat.app.data.TimetableSnapshot = snap,
    ) = mainUiState(UiInputs(snapshot, settings, emptyList(), now, tz, ClockFormat.H12), browse)

    @Test
    fun mainScreenMatchesTheDesignStudy() {
        val s = mainUiState(UiInputs(snap, Demo.settings, listOf(Demo.reminder), Demo.now, tz, ClockFormat.H12), null)
        assertEquals("EVENING · AUTOMATIC", s.caption)
        assertEquals("San Francisco Ferry Building", s.fromName)
        assertEquals("Leave in 12 min", s.answer!!.text.headline)
        assertEquals("Leave work by 5:00 · 5:20 ferry", s.answer!!.text.detail)
        assertEquals("Next option: leave 5:45", s.answer!!.text.next)
        assertEquals(listOf("5:20", "6:05", "7:00"), s.rows.map { it.departs })
        assertEquals(listOf("leave 5:00", "leave 5:45", "leave 6:40"), s.rows.map { it.leave })
        assertEquals("5:00 PM", s.rows.first().reminderAt)
        assertEquals("Walk 15 min + 5 min margin · Demo timetable", s.footnote)
        // The design's three levels, laid out from the engine's headline without rewording it.
        assertEquals(Countdown("Leave in", listOf(Quantity("12", "min"))), s.countdown)
        assertEquals("5:00 PM", s.reminderAt)
        assertEquals("Leave in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.", s.spoken)
        assertTrue(s.demo)
        // Only one wake-up is scheduled: the next minute boundary.
        assertEquals(Demo.now.plusMillis(1), s.nextChange)
    }

    @Test
    fun manualFlipShowsUntilAndBrowsingIsLabelled() {
        val flipped = Demo.settings.copy(overrides = mapOf("demo-commute" to Override(Direction.Morning, Demo.now.toEpochMilli())))
        assertEquals("MORNING · UNTIL 7:30", main(settings = flipped).caption)
        val browse = main(browse = BrowseRoute("oakland", "sf-ferry-building"))
        assertEquals("BROWSING", browse.caption)
        assertTrue(browse.browsingAwayFromCommute)
    }

    @Test
    fun outsideCommuteHoursIsCaptionedNotBrowsing() {
        // Monday noon: the evening direction, but outside its window.
        val noon = parseInstant("2026-12-07T12:00:00-08:00")
        assertEquals("EVENING · OUTSIDE COMMUTE HOURS", main(now = noon).caption)
        // Saturday is not a commute day.
        assertEquals("EVENING · OUTSIDE COMMUTE HOURS", main(now = parseInstant("2026-12-12T17:00:00-08:00")).caption)
        // A route the rider picked without a commute.
        val none = Demo.settings.copy(commutes = emptyList(), defaultCommuteId = null)
        assertEquals("BROWSING", main(settings = none).caption)
    }

    @Test
    fun manualFlipCaptionUsesTheClockFormat() {
        val flipped = Demo.settings.copy(overrides = mapOf("demo-commute" to Override(Direction.Morning, Demo.now.toEpochMilli())))
        val s = mainUiState(UiInputs(snap, flipped, emptyList(), Demo.now, tz, ClockFormat.H24), null)
        assertEquals("MORNING · UNTIL 19:30", s.caption)
    }

    @Test
    fun afterTheLastBoatTheMainScreenAndWidgetRefreshAtLocalMidnight() {
        val late = parseInstant("2026-12-07T23:30:00-08:00")
        val midnight = parseInstant("2026-12-08T00:00:00-08:00")
        assertEquals(midnight, main(now = late).nextChange)
        assertEquals(midnight, widgetUiState(inputs(now = late)).nextUpdate)
    }

    @Test
    fun commuteValidationUsesTheEngineMessages() {
        val c = Demo.settings.commutes.single()
        assertEquals(emptyList(), c.problems())
        val crossesMidnight = c.copy(evening = c.evening.copy(start = "22:00", end = "01:00"))
        assertEquals(listOf("The evening window must end after it starts, on the same day"), crossesMidnight.problems())
        val overlapping = c.copy(morning = c.morning.copy(end = "17:00"))
        assertEquals(listOf("The evening window must start after the morning window ends"), overlapping.problems())
        assertEquals(listOf("Pick at least one day"), c.copy(days = emptyList()).problems())
    }

    @Test
    fun twentyFourHourClock() {
        val s = mainUiState(UiInputs(snap, Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H24), null)
        assertEquals("Leave work by 17:00 · 17:20 ferry", s.answer!!.text.detail)
    }

    @Test
    fun widgetShowsAbsoluteLeaveBy() {
        val w = widgetUiState(inputs())
        assertEquals("Leave 5:00", w.headline)
        assertEquals("5:20 ferry to Alameda Seaplane", w.detail)
        assertEquals("Next option: leave 5:45", w.next)
        assertEquals(LeaveParts("Leave", "5:00"), w.leave)
        assertEquals(FerryParts("5:20 ferry", "to Alameda Seaplane"), w.ferry)
        assertEquals("EVENING · FROM", w.fromLabel)
        assertEquals("San Francisco" to "Alameda Seaplane", w.fromName to w.toName)
        // Redraws once, just after the 5:00 leave-by passes. No polling.
        assertEquals(parseInstant("2026-12-07T17:00:00.001-08:00"), w.nextUpdate)
        assertTrue(w.deepLink.startsWith("whenboat://board?from=sf-ferry-building&to=alameda-seaplane"))
    }

    @Test
    fun widgetWithoutACommuteAsksForOne() {
        val none = Demo.settings.copy(commutes = emptyList(), defaultCommuteId = null)
        assertEquals("Set up your commute", widgetUiState(inputs(settings = none)).headline)
    }

    @Test
    fun expiredDataIsNeverShownAsNoService() {
        // Two months later with the same cached days: the honest answer is "Timetable expired".
        val later = parseInstant("2027-02-08T16:48:00-08:00")
        val s = main(now = later)
        assertEquals("Timetable expired", s.answer!!.text.headline)
        assertEquals("Timetable expired", widgetUiState(inputs(now = later)).headline)
    }

    @Test
    fun weekendShowsNoBoatsToday() {
        val saturday = parseInstant("2026-12-12T10:00:00-08:00")
        assertEquals("No boats today", main(now = saturday).answer!!.text.headline)
    }

    @Test
    fun cancelledTripIsWordedNotColoured() {
        val cancelled = Demo.snapshot(DemoConfig(cancelledTrips = setOf("T1720")))
        val t = timetableUiState(inputs(snapshot = cancelled), "sf-ferry-building", "alameda-seaplane", "2026-12-07")
        val row =
            t.sections
                .first { it.date == "2026-12-07" }
                .rows
                .first { it.departs == "5:20 PM" }
        assertEquals("cancelled", row.middle)
        assertEquals(RowState.Cancelled, row.state)
        val m = main(snapshot = cancelled)
        assertEquals(listOf("5:20 ferry cancelled"), m.answer!!.text.notes)
    }

    @Test
    fun countdownLayoutKeepsTheEngineWordsExactly() {
        assertEquals(Countdown("Leave in", listOf(Quantity("1", "hr"), Quantity("15", "min"))), countdown("Leave in 1 hr 15 min"))
        assertEquals(Countdown("Leave in", listOf(Quantity("2", "hr"))), countdown("Leave in 2 hr"))
        for (h in listOf("Leave in 12 min", "Leave in 1 hr 15 min", "Leave in 2 hr")) assertEquals(h, countdown(h)!!.text)
        // Not a number plus a unit: one 40 sp headline line.
        for (h in listOf(
            "Leave now",
            "Leave at 6:50",
            "Leave at 18:50",
            "No more boats today",
            "Timetable expired",
        )) {
            assertNull(countdown(h))
        }
    }

    @Test
    fun widgetPartsRejoinToTheEngineText() {
        assertEquals(LeaveParts("Leave", "17:00"), leaveParts("Leave 17:00"))
        assertNull(leaveParts("No more boats today"))
        assertNull(leaveParts("Leave now"))
        val f = ferryParts("5:20 ferry to Alameda Seaplane")!!
        assertEquals("5:20 ferry to Alameda Seaplane", "${f.ferry} ${f.destination}")
        assertNull(ferryParts("Next: tomorrow 6:30 AM ferry · leave by 6:10 AM"))
    }

    @Test
    fun timetableHasOneSectionPerDateFromToday() {
        val t = timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", null)
        val first = t.sections.first()
        assertEquals("2026-12-07", first.date)
        assertEquals("Today · Mon Dec 7", first.header)
        assertEquals("Tomorrow · Tue Dec 8", t.sections[1].header)
        assertEquals("2026-12-07", t.focusDate)
        assertEquals("San Francisco → Alameda Seaplane", t.subtitle)
        // Weekends are verified no-service days in the demo: one line says so.
        assertEquals("No boats on this date", t.sections.first { it.date == "2026-12-12" }.message)
        val today = first.rows
        // Boats that have left are gone (as on Apple), so today starts at the boats still in port.
        assertTrue(today.none { it.departs == "4:35 PM" })
        assertEquals("leave 5:00 PM", today.first().middle)
        assertEquals("5:20 PM", today.first().departs)
        assertEquals(timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", "2026-12-09").focusDate, "2026-12-09")
    }

    @Test
    fun theMainListKeepsTheBoatStillInPortAfterItsLeaveTime() {
        // 5:05 PM: past the 5:00 leave time for the 5:20, which hasn't left; the answer moves to the 6:05.
        val s = main(now = parseInstant("2026-12-07T17:05:00-08:00"))
        assertEquals(listOf("Past your usual leave time for the 5:20 ferry"), s.answer!!.text.notes)
        assertEquals(listOf("5:20", "6:05", "7:00"), s.rows.map { it.departs })
        assertEquals(listOf("past leave time", "leave 5:45", "leave 6:40"), s.rows.map { it.leave })
        assertEquals(RowState.PastLeaveTime, s.rows.first().state)
        assertEquals(listOf(false, true, false), s.rows.map { it.selected })
        assertEquals(listOf(false, true, true), s.rows.map { it.enabled })
        assertEquals("5:20 PM ferry, past leave time", s.rows.first().spokenDeparture)
    }

    @Test
    fun theMainListShowsACancelledBoatInWords() {
        val s = main(snapshot = Demo.snapshot(DemoConfig(cancelledTrips = setOf("T1720"))))
        assertEquals(listOf("5:20", "6:05", "7:00"), s.rows.map { it.departs })
        assertEquals("cancelled", s.rows.first().leave)
        assertEquals(RowState.Cancelled, s.rows.first().state)
        assertTrue(!s.rows.first().enabled)
    }

    @Test
    fun aRouteNamingAnUnknownTerminalFallsBackInsteadOfHidingTheTimetable() {
        val none =
            dev.whenboat.app.settings
                .AppSettings()
        val savedBadPair = none.copy(browse = none.browse.copy(from = "pier-41", to = "alameda-seaplane"))
        val a = main(settings = savedBadPair)
        assertTrue(a.hasData)
        assertEquals("San Francisco Ferry Building", a.fromName)
        assertEquals("BROWSING", a.caption)
        val retired = Demo.settings.copy(commutes = Demo.settings.commutes.map { it.copy(home = "pier-41") })
        assertTrue(main(settings = retired).hasData)
        assertTrue(main(browse = BrowseRoute("bogus", "nowhere")).hasData)
    }

    @Test
    fun anExpiredTimetableStillSaysSoInTheFullTimetable() {
        val later = parseInstant("2027-03-05T09:00:00-08:00")
        val t = timetableUiState(inputs(now = later), "sf-ferry-building", "alameda-seaplane", null)
        val today = t.sections.single()
        assertEquals("2027-03-05", today.date)
        assertEquals("No verified timetable for this date", today.message)
    }

    @Test
    fun theFullTimetableSaysWhereTheSavedDaysStop() {
        val t = timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", null)
        val last = t.sections.last()
        assertEquals("No verified timetable for this date", last.message)
        assertTrue(last.rows.isEmpty())
        // And it recomputes when the next leave-by passes: the 5:20's 5:00 PM.
        assertEquals(parseInstant("2026-12-07T17:00:00.001-08:00"), t.nextChange)
    }

    @Test
    fun theRemindActionSaysHowTheAlertWillActuallyArrive() {
        fun delivery(
            r: dev.whenboat.app.reminders.ArmedReminder,
            silenced: Set<dev.whenboat.core.engine.ReminderSound> = emptySet(),
        ) = mainUiState(UiInputs(snap, Demo.settings, listOf(r), Demo.now, tz, ClockFormat.H12, silencedSounds = silenced), null)
            .reminderDelivery
        assertEquals(dev.whenboat.app.ui.ReminderDelivery.OnTime, delivery(Demo.reminder))
        assertEquals(dev.whenboat.app.ui.ReminderDelivery.About, delivery(Demo.reminder.copy(exact = false)))
        assertEquals(
            dev.whenboat.app.ui.ReminderDelivery.NotificationsOff,
            delivery(
                Demo.reminder,
                dev.whenboat.core.engine.ReminderSound.entries
                    .toSet(),
            ),
        )
    }

    @Test
    fun rowsAndTheTimetableSayHowTheAlertWillActuallyArriveToo() {
        val all =
            dev.whenboat.core.engine.ReminderSound.entries
                .toSet()

        fun row(
            r: dev.whenboat.app.reminders.ArmedReminder,
            silenced: Set<dev.whenboat.core.engine.ReminderSound> = emptySet(),
        ) = mainUiState(UiInputs(snap, Demo.settings, listOf(r), Demo.now, tz, ClockFormat.H12, silencedSounds = silenced), null)
            .rows
            .first { it.sailingId == r.sailingId }

        fun timetableRow(
            r: dev.whenboat.app.reminders.ArmedReminder,
            silenced: Set<dev.whenboat.core.engine.ReminderSound> = emptySet(),
        ) = timetableUiState(
            UiInputs(snap, Demo.settings, listOf(r), Demo.now, tz, ClockFormat.H12, silencedSounds = silenced),
            "sf-ferry-building",
            "alameda-seaplane",
            "2026-12-07",
        ).sections
            .flatMap { it.rows }
            .first { it.sailingId == r.sailingId }
        assertEquals("reminder set for 5:00 PM", row(Demo.reminder).spokenReminder)
        assertEquals("reminder set for about 5:00 PM", row(Demo.reminder.copy(exact = false)).spokenReminder)
        assertEquals("reminder set for 5:00 PM, but notifications are off", row(Demo.reminder, all).spokenReminder)
        assertEquals(dev.whenboat.app.ui.ReminderDelivery.NotificationsOff, row(Demo.reminder, all).reminderDelivery)
        assertEquals("5:20 PM ferry, leave by 5:00 PM, reminder set for 5:00 PM", timetableRow(Demo.reminder).spoken)
        assertEquals(
            "5:20 PM ferry, leave by 5:00 PM, reminder set for 5:00 PM, but notifications are off",
            timetableRow(Demo.reminder, all).spoken,
        )
        assertEquals(
            "5:20 PM ferry, leave by 5:00 PM, reminder set for about 5:00 PM",
            timetableRow(Demo.reminder.copy(exact = false)).spoken,
        )
    }

    @Test
    fun browsingWithoutACommuteAssumesTenPlusFiveLikeAppleAndTheWeb() {
        val s =
            main(
                settings =
                    dev.whenboat.app.settings
                        .AppSettings(),
            )
        assertEquals("10 min to the terminal + 5 min margin · Demo timetable", s.footnote)
    }

    @Test
    fun timesNeverSplitFromTheirDayPeriodAndTheTextIsUnchanged() {
        val engine = "Next: tomorrow 6:55 AM ferry · leave by 6:35 AM"
        val laid = engine.forWrapping()
        assertEquals("Next: tomorrow 6:55\u00A0AM ferry\u00A0· leave by 6:35\u00A0AM", laid)
        assertEquals(engine, laid.replace('\u00A0', ' '))
        assertEquals(
            "4:00 PM",
            dev.whenboat.app.ui
                .windowTime("16:00", ClockFormat.H12),
        )
        assertEquals(
            "06:30",
            dev.whenboat.app.ui
                .windowTime("06:30", ClockFormat.H24),
        )
    }

    @Test
    fun whereTheRiderWasSurvivesTheProcessEnding() {
        val sheet =
            dev.whenboat.app.ui.SheetState(
                "sf-ferry-building",
                "alameda-seaplane",
                "2026-12-07",
                Demo.reminder.sailingId,
                15,
                5,
                dev.whenboat.app.settings.AccessMode.Walk,
                dev.whenboat.core.engine.ReminderSound.Quiet,
            )
        val ui =
            dev.whenboat.app.ui.SavedUi(
                listOf(
                    dev.whenboat.app.ui.Screen.Main,
                    dev.whenboat.app.ui.Screen
                        .Timetable("sf-ferry-building", "alameda-seaplane", "2026-12-08"),
                ),
                dev.whenboat.app.ui.SavedSheet
                    .of(sheet),
                Demo.settings.commutes.single(),
            )
        val back =
            dev.whenboat.app.ui.SavedUi
                .decode(ui.encode())!!
        assertEquals(ui, back)
        assertEquals(sheet, back.sheet!!.toState())
        val nav =
            dev.whenboat.app.ui
                .Navigator()
                .apply { restore(back.stack) }
        assertEquals(ui.stack, nav.stack.value)
        assertNull(
            dev.whenboat.app.ui.SavedUi
                .decode("{garbage"),
        )
    }
}
