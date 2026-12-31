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
import dev.whenboat.app.ui.forWrapping
import dev.whenboat.app.ui.keepUnitsTogether
import dev.whenboat.app.ui.leaveParts
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.Override
import dev.whenboat.core.engine.formatInstant
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.RealtimeStatus
import dev.whenboat.core.model.RealtimeStop
import dev.whenboat.core.model.RealtimeTrip
import dev.whenboat.core.model.RealtimeTripStatus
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
        assertEquals("Leave here in 12 min", s.answer!!.text.headline)
        assertEquals("Leave work by 5:00 · 5:20 ferry", s.answer!!.text.detail)
        assertEquals("Next option: leave 5:45", s.answer!!.text.next)
        assertEquals(listOf("5:20", "6:05", "7:00"), s.rows.map { it.departs })
        assertEquals(listOf("leave 5:00", "leave 5:45", "leave 6:40"), s.rows.map { it.leave })
        assertEquals("4:55 PM", s.rows.first().reminderAt)
        assertEquals("Walk 15 min + 5 min margin · Demo timetable", s.footnote)
        // The design's three levels, laid out from the engine's headline without rewording it.
        assertEquals(Countdown("Leave here in", listOf(Quantity("12", "min"))), s.countdown)
        assertEquals("4:55 PM", s.reminderAt)
        assertEquals("Leave here in 12 minutes. Leave work by 5:00 PM for the 5:20 PM ferry. Next option: leave at 5:45 PM.", s.spoken)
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
                .first { it.departs == "5:20" }
        assertEquals("cancelled", row.middle)
        assertEquals(RowState.Cancelled, row.state)
        val m = main(snapshot = cancelled)
        assertEquals(listOf("5:20 ferry cancelled"), m.answer!!.text.notes)
    }

    @Test
    fun countdownLayoutKeepsTheEngineWordsExactly() {
        assertEquals(Countdown("Leave here in", listOf(Quantity("1", "hr"), Quantity("15", "min"))), countdown("Leave here in 1 hr 15 min"))
        assertEquals(Countdown("Leave here in", listOf(Quantity("2", "hr"))), countdown("Leave here in 2 hr"))
        for (h in listOf("Leave here in 12 min", "Leave here in 1 hr 15 min", "Leave here in 2 hr")) assertEquals(h, countdown(h)!!.text)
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
        // The engine's `5:20 ferry` plus the widget's own `to Alameda Seaplane`.
        val w =
            dev.whenboat.app.ui
                .widgetUiState(inputs())
        val f = w.ferry!!
        assertEquals("5:20 ferry", f.ferry)
        assertEquals("5:20 ferry to Alameda Seaplane", "${f.ferry} ${f.destination}")
        assertEquals(w.detail, "${f.ferry} ${f.destination}")
        // Outside leave states there's no dayless `7:10 ferry`: the engine's own detail instead.
        val late =
            dev.whenboat.app.ui
                .widgetUiState(inputs(now = parseInstant("2026-12-07T21:00:00-08:00")))
        assertNull(late.ferry)
        assertEquals("No more boats today", late.headline)
        assertEquals(main(now = parseInstant("2026-12-07T21:00:00-08:00")).answer!!.text.detail, late.detail)
        assertEquals("Next: tomorrow 7:00 AM ferry · leave by 6:43 AM", late.detail)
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
        // Weekends are verified no-service days in the demo: the engine's one line says so.
        assertEquals("No boats on Sat", t.sections.first { it.date == "2026-12-12" }.message)
        assertNull(first.message)
        val today = first.rows
        // Boats that have left are gone (as on Apple), except the boat you're on, first until
        // its timetable arrival: at 4:48 the 4:35 (arrives 5:00); then the boats still in port.
        assertEquals("4:35" to "departed", today.first().departs to today.first().middle)
        assertEquals(1, today.count { it.departs == "4:35" })
        assertEquals("leave 5:00", today[1].middle)
        assertEquals("5:20", today[1].departs)
        assertEquals(timetableUiState(inputs(), "sf-ferry-building", "alameda-seaplane", "2026-12-09").focusDate, "2026-12-09")
    }

    /** The notice for a cancelled 5:20: it offers the 6:05 and tomorrow's 7:10. */
    private val removed =
        dev.whenboat.app.reminders.ReminderNotice(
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
        )

    @Test
    fun noticesNameAlternativesInTheEngineWordsAndMovesSayHowTheyWillArrive() {
        val ui =
            dev.whenboat.app.ui
                .noticeUi(listOf(removed), emptyList(), snap, Demo.now, ClockFormat.H12)
                .single()
        assertEquals(listOf("Use the 6:05 PM ferry", "Use the 7:10 AM ferry tomorrow"), ui.alternatives.map { it.second })
        val h24 =
            dev.whenboat.app.ui
                .noticeUi(listOf(removed), emptyList(), snap, Demo.now, ClockFormat.H24)
                .single()
        assertEquals(listOf("Use the 18:05 ferry", "Use the 07:10 ferry tomorrow"), h24.alternatives.map { it.second })

        val moved =
            removed.copy(
                key = Demo.reminder.key,
                message = "Boat horn set for 4:57 PM",
                alternatives = emptyList(),
                kind = dev.whenboat.app.reminders.NoticeKind.Moved,
                detail = "summary",
            )
        val atFourFiftySeven = Demo.reminder.copy(fireAt = parseInstant("2026-12-07T16:57:00-08:00").toEpochMilli())
        val m =
            dev.whenboat.app.ui
                .noticeUi(listOf(moved), listOf(atFourFiftySeven), snap, Demo.now, ClockFormat.H12)
                .single()
        assertEquals("4:57 PM", m.at)
        assertEquals(dev.whenboat.app.ui.ReminderDelivery.OnTime, m.delivery)
        val inexact = listOf(atFourFiftySeven.copy(exact = false))
        assertEquals(
            dev.whenboat.app.ui.ReminderDelivery.About,
            dev.whenboat.app.ui
                .noticeUi(listOf(moved), inexact, snap, Demo.now, ClockFormat.H12)
                .single()
                .delivery,
        )
        // Once the alert has sounded (or the reminder is gone), the move has nothing left to say.
        assertTrue(
            dev.whenboat.app.ui
                .noticeUi(listOf(moved), emptyList(), snap, Demo.now, ClockFormat.H12)
                .isEmpty(),
        )
    }

    /** The notice opened again later. */
    @Test
    fun aRemovedRemindersNoticeOffersNoBoatThatHasLeft() {
        val offeredAt = { now: String ->
            dev.whenboat.app.ui
                .noticeUi(listOf(removed), emptyList(), snap, parseInstant(now), ClockFormat.H12)
                .single()
                .alternatives
                .map { it.second }
        }
        assertEquals(listOf("Use the 6:05 PM ferry", "Use the 7:10 AM ferry tomorrow"), offeredAt("2026-12-07T18:04:59-08:00"))
        assertEquals(listOf("Use the 7:10 AM ferry tomorrow"), offeredAt("2026-12-07T18:05:00-08:00"))
        assertEquals(listOf("Use the 7:10 AM ferry"), offeredAt("2026-12-08T06:00:00-08:00"))
        assertEquals(emptyList(), offeredAt("2026-12-08T07:10:00-08:00"))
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
        assertEquals(listOf(true, true, true), s.rows.map { it.shows })
        assertEquals("5:20 PM ferry, past leave time, arrives at 5:45 PM", s.rows.first().spokenDeparture)
    }

    /**
     * The main list runs on past today's last boat (as on Apple and the web),
     * so a boat that departs on another day says which under its time, as the
     * web's rows do: a time with no day label never describes another day's
     * boat (without it Sat 10:00 shows `10:15 / 10:15 / 6:25` for Sat, Sun and
     * Mon under `Last boat of the day`).
     */
    @Test
    fun mainRowsNameTheDayOfABoatThatLeavesAnotherDay() {
        val sf = BrowseRoute("sf-ferry-building", "alameda-seaplane")
        // Mon 20:30: today's last boat, then tomorrow's first two.
        val evening = main(browse = sf, now = parseInstant("2026-12-07T20:30:00-08:00"))
        assertEquals("Last boat of the day", evening.answer!!.text.next)
        assertEquals(listOf("9:05", "7:10", "8:40"), evening.rows.map { it.departs })
        assertEquals(listOf(null, "tomorrow", "tomorrow"), evening.rows.map { it.day })
        assertEquals("9:05 PM ferry, leave by 8:45 PM, arrives at 9:40 PM", evening.rows[0].spokenDeparture)
        assertEquals("7:10 AM ferry tomorrow, leave by 6:50 AM, arrives at 7:35 AM", evening.rows[1].spokenDeparture)
        // Fri 21:30: no weekend boats (verified no-service days), so all three are Monday's.
        val friday = main(browse = sf, now = parseInstant("2026-12-11T21:30:00-08:00"))
        assertEquals(listOf("7:10", "8:40", "4:35"), friday.rows.map { it.departs })
        assertEquals(listOf("Mon", "Mon", "Mon"), friday.rows.map { it.day })
        assertEquals("4:35 PM ferry on Mon, leave by 4:15 PM, arrives at 5:00 PM", friday.rows[2].spokenDeparture)
        // Today's boats carry no day (the design study is unchanged).
        assertTrue(main().rows.all { it.day == null })
    }

    /** A GTFS 24:30 trip is listed under its service date but departs the next day, and says so. */
    @Test
    fun aBoatPastMidnightSaysItsDayInTheTimetableAndTheMainList() {
        val mon = snap.days.getValue("2026-12-07")
        val shift = { iso: String? -> iso?.let { formatInstant(parseInstant(it).plus(java.time.Duration.ofMinutes(260)), tz) } }
        val t2010 = mon.trips.first { it.tripId == "T2010" }
        // 20:10 + 4 h 20 min: departs 00:30 on Tue, still on Monday's service date.
        val late =
            t2010.copy(
                tripId = "T2430",
                stops = t2010.stops.map { it.copy(arrival = shift(it.arrival), departure = shift(it.departure)) },
            )
        val withLate = snap.copy(days = snap.days + ("2026-12-07" to mon.copy(trips = mon.trips + late)))
        val rows =
            timetableUiState(inputs(snapshot = withLate), "sf-ferry-building", "alameda-seaplane", null)
                .sections
                .first { it.date == "2026-12-07" }
                .rows
        val past = rows.last()
        assertEquals("12:30", past.departs)
        assertEquals("tomorrow", past.day)
        assertEquals("12:30 AM ferry tomorrow, leave by 12:10 AM, arrives at 12:55 AM", past.spoken)
        assertTrue(rows.dropLast(1).all { it.day == null })
        val sf = BrowseRoute("sf-ferry-building", "alameda-seaplane")
        val main = main(browse = sf, now = parseInstant("2026-12-07T21:30:00-08:00"), snapshot = withLate)
        assertEquals(listOf("12:30", "7:10", "8:40"), main.rows.map { it.departs })
        assertEquals(listOf("tomorrow", "tomorrow", "tomorrow"), main.rows.map { it.day })
    }

    /**
     * A fresh earlier estimate that expires changes the
     * answer (its deadline goes back to the timetable's), so the screen's one
     * wake-up comes then, not at the absolute headline's 3-hour mark.
     */
    @Test
    fun theScreensWakeWhenAFreshEstimateExpires() {
        val sf = BrowseRoute("sf-ferry-building", "alameda-seaplane")
        val noon = parseInstant("2026-12-07T13:00:00-08:00")
        // The 5:20 estimated at 5:15, seen 12:58: fresh until 13:08:00.999, stale from 13:08:01.
        val estimate =
            RealtimeDoc(
                apiVersion = 1,
                region = "sfbay",
                status = RealtimeStatus.Fresh,
                observedAt = "2026-12-07T12:58:00-08:00",
                fetchedAt = "2026-12-07T12:58:00-08:00",
                trips =
                    listOf(
                        RealtimeTrip(
                            "2026-12-07",
                            "T1720",
                            RealtimeTripStatus.Scheduled,
                            "2026-12-07T12:58:00-08:00",
                            listOf(RealtimeStop("sf-ferry-building", "2026-12-07T17:15:00-08:00", skipped = false)),
                        ),
                    ),
                alerts = emptyList(),
            )
        val withEstimate = snap.copy(realtime = estimate)
        val expires = parseInstant("2026-12-07T13:08:01-08:00")
        // The evening commute's direction: 15 min + 5 min margin.
        val s = main(browse = sf, now = noon, snapshot = withEstimate)
        assertEquals("Leave at 4:15", s.answer!!.text.headline)
        assertEquals("Next option: leave 4:55", s.answer!!.text.next)
        assertEquals(expires, s.nextChange)
        // Without the estimate the next change is the 3-hour mark.
        assertEquals(parseInstant("2026-12-07T13:15:00.001-08:00"), main(browse = sf, now = noon).nextChange)
        // The full timetable's rows (`leave 5:00 · est. 5:15`) wake then too.
        assertEquals(expires, timetableUiState(inputs(now = noon, snapshot = withEstimate), sf.from, sf.to, null).nextChange)
    }

    @Test
    fun theMainListShowsACancelledBoatInWords() {
        val s = main(snapshot = Demo.snapshot(DemoConfig(cancelledTrips = setOf("T1720"))))
        assertEquals(listOf("5:20", "6:05", "7:00"), s.rows.map { it.departs })
        assertEquals("cancelled", s.rows.first().leave)
        assertEquals(RowState.Cancelled, s.rows.first().state)
        assertTrue(!s.rows.first().shows)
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
        assertEquals("No verified timetable for today yet", today.message)
    }

    @Test
    fun theFullTimetableSaysWhereTheSavedDaysStop() {
        // Saved through Thursday: the week's list ends with the first day it can't show.
        val saved = snap.copy(days = snap.days.filterKeys { it <= "2026-12-10" })
        val t = timetableUiState(inputs(snapshot = saved), "sf-ferry-building", "alameda-seaplane", null)
        val last = t.sections.last()
        assertEquals("2026-12-11", last.date)
        assertEquals("No verified timetable for Fri yet", last.message)
        assertTrue(last.rows.isEmpty())
        // And it recomputes when a row next changes: the 4:35 on the water arrives at 5:00:00.000
        // and leaves the list, 1 ms before the 5:20's leave-by passes.
        assertEquals(parseInstant("2026-12-07T17:00:00.000-08:00"), t.nextChange)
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

    /** Battery use restricted: Android holds every alarm until the app is opened, so nothing says it's on time. */
    @Test
    fun restrictedBatteryUseIsSaidEverywhereAReminderShows() {
        val inputs = UiInputs(snap, Demo.settings, listOf(Demo.reminder), Demo.now, tz, ClockFormat.H12, backgroundRestricted = true)
        val m = mainUiState(inputs, null)
        assertEquals(dev.whenboat.app.ui.ReminderDelivery.Restricted, m.reminderDelivery)
        assertEquals(
            "reminder set for 4:55 PM, but battery use is restricted",
            m.rows.first { it.sailingId == Demo.reminder.sailingId }.spokenReminder,
        )
        assertEquals(
            "Reminder set for 4:55 PM, but battery use is restricted",
            dev.whenboat.app.ui
                .tileUiState(inputs)
                .stateDescription,
        )
        // Notifications off says more (nothing can be heard at all), so it wins.
        assertEquals(
            dev.whenboat.app.ui.ReminderDelivery.NotificationsOff,
            mainUiState(
                inputs.copy(
                    silencedSounds =
                        dev.whenboat.core.engine.ReminderSound.entries
                            .toSet(),
                ),
                null,
            ).reminderDelivery,
        )
    }

    /** Main-screen rows label another day's boat with :core rowDay (labels fixture `rowDays`). */
    @Test
    fun rowsOnAnotherDaySayTheDayTheyDepart() {
        val late =
            mainUiState(UiInputs(snap, Demo.settings, emptyList(), parseInstant("2026-12-07T23:30:00-08:00"), tz, ClockFormat.H12), null)
        assertTrue(late.rows.isNotEmpty())
        late.rows.forEach { r ->
            assertEquals("tomorrow", r.day, r.toString())
            assertTrue(r.spokenDeparture.contains(" ferry tomorrow, "), r.spokenDeparture)
        }
        mainUiState(
            UiInputs(snap, Demo.settings, emptyList(), Demo.now, tz, ClockFormat.H12),
            null,
        ).rows.forEach { assertEquals(null, it.day) }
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
        assertEquals("reminder set for 4:55 PM", row(Demo.reminder).spokenReminder)
        assertEquals("reminder set for about 4:55 PM", row(Demo.reminder.copy(exact = false)).spokenReminder)
        assertEquals("reminder set for 4:55 PM, but notifications are off", row(Demo.reminder, all).spokenReminder)
        assertEquals(dev.whenboat.app.ui.ReminderDelivery.NotificationsOff, row(Demo.reminder, all).reminderDelivery)
        assertEquals("5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM, reminder set for 4:55 PM", timetableRow(Demo.reminder).spoken)
        assertEquals(
            "5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM, reminder set for 4:55 PM, but notifications are off",
            timetableRow(Demo.reminder, all).spoken,
        )
        assertEquals(
            "5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM, reminder set for about 4:55 PM",
            timetableRow(Demo.reminder.copy(exact = false)).spoken,
        )
    }

    @Test
    fun aDriveFootnoteNamesParkingOnlyWhenTheRiderSaidTheMinutesLeaveItOut() {
        fun footnote(evening: dev.whenboat.app.settings.WindowSettings): String {
            val commute = Demo.settings.commutes.single()
            return main(settings = Demo.settings.copy(commutes = listOf(commute.copy(evening = evening)))).footnote
        }
        val drive =
            dev.whenboat.app.settings.WindowSettings(
                start = "16:00",
                end = "19:30",
                mode = dev.whenboat.app.settings.AccessMode.Drive,
                minutes = 10,
                includesParkingAndWalk = false,
                parkingAndWalkMinutes = 6,
            )
        assertEquals("Drive 10 min + 6 min parking + 5 min margin · Demo timetable", footnote(drive))
        // Minutes that already include parking, or no answer yet: a parking value left from before is never named.
        assertEquals("Drive 10 min + 5 min margin · Demo timetable", footnote(drive.copy(includesParkingAndWalk = true)))
        assertEquals("Drive 10 min + 5 min margin · Demo timetable", footnote(drive.copy(includesParkingAndWalk = null)))
        assertEquals("Drive 10 min + 5 min margin · Demo timetable", footnote(drive.copy(parkingAndWalkMinutes = 0)))
        // Only a drive has parking.
        assertEquals(
            "Walk 10 min + 5 min margin · Demo timetable",
            footnote(drive.copy(mode = dev.whenboat.app.settings.AccessMode.Walk)),
        )
    }

    /**
     * A drive that answered "No, add minutes for it" and left `Parking and
     * walk to the gate` at the 5 the editor shows stores no number, and its 5
     * minutes still count: Drive 10 + 5 parking + 5 margin is Leave by 5:00
     * for the 5:20, never the 5:05 that counting 0 gives.
     */
    @Test
    fun aDrivesParkingLeftAtTheEditorsFiveCountsThoseFiveMinutes() {
        val commute = Demo.settings.commutes.single()
        val drive =
            dev.whenboat.app.settings.WindowSettings(
                start = "16:00",
                end = "19:30",
                mode = dev.whenboat.app.settings.AccessMode.Drive,
                minutes = 10,
                includesParkingAndWalk = false,
                parkingAndWalkMinutes = null,
            )
        val s = main(settings = Demo.settings.copy(commutes = listOf(commute.copy(evening = drive))))
        assertEquals("Leave work by 5:00 · 5:20 ferry", s.answer!!.text.detail)
        assertEquals("Drive 10 min + 5 min parking + 5 min margin · Demo timetable", s.footnote)
        assertEquals(15, drive.totalAccessMinutes)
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

    /**
     * A number keeps its unit in every language the app speaks, never
     * `31` / `分鐘` across lines. Chinese units
     * hold together inside too (a word joiner), and the text read back is the
     * engine's. The same cases as Apple's `keepsANumberWithItsUnitInEveryLanguage`.
     */
    @Test
    fun aNumberNeverSplitsFromItsUnitInAnyLanguage() {
        val nbsp = "\u00A0"
        val wj = "\u2060"
        val cases =
            mapOf(
                "交通 31 分鐘 + 緩衝 2 分鐘" to "交通 31${nbsp}分${wj}鐘 + 緩衝 2${nbsp}分${wj}鐘",
                "交通 31 分钟 + 缓冲 2 分钟" to "交通 31${nbsp}分${wj}钟 + 缓冲 2${nbsp}分${wj}钟",
                "交通 1 小時 5 分鐘後開船" to "交通 1${nbsp}小${wj}時 5${nbsp}分${wj}鐘後開船",
                "Trayecto a la terminal: 31 min" to "Trayecto a la terminal: 31${nbsp}min",
                "Sal de aquí en 1 h 5 min" to "Sal de aquí en 1${nbsp}h 5${nbsp}min",
                "Thời gian đến bến: 31 phút" to "Thời gian đến bến: 31${nbsp}phút",
                "Rời đi sau 1 giờ" to "Rời đi sau 1${nbsp}giờ",
                "Umalis dito sa loob ng 1 oras" to "Umalis dito sa loob ng 1${nbsp}oras",
                "5 minuto bago" to "5${nbsp}minuto bago",
                "0.6 mi away" to "0.6${nbsp}mi away",
                "2 hours, 3 miles, 4 hombres" to "2 hours, 3 miles, 4 hombres",
            )
        for ((engine, laid) in cases) {
            assertEquals(laid, engine.keepUnitsTogether())
            assertEquals(engine, engine.forWrapping().replace(nbsp, " ").replace(wj, ""))
        }
        assertEquals(
            "8${nbsp}min travel + 2${nbsp}min margin$nbsp· alert at 5:16${nbsp}PM",
            "8 min travel + 2 min margin · alert at 5:16 PM".forWrapping(),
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
                scheduledDeparture = Demo.reminder.scheduledDeparture,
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
