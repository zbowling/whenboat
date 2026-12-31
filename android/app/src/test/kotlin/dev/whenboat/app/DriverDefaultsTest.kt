package dev.whenboat.app

import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.data.TerminalDefaults
import dev.whenboat.app.reminders.HeadsUp
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.DEFAULT_PARKING_AND_WALK_MINUTES
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.settings.WindowSettings
import dev.whenboat.app.trips.TripDevice
import dev.whenboat.app.trips.device
import dev.whenboat.app.trips.file
import dev.whenboat.app.ui.DrivingDefaults
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.parkingApart
import dev.whenboat.app.ui.plan
import dev.whenboat.app.ui.planFor
import dev.whenboat.app.ui.tileUiState
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.usualAbove
import dev.whenboat.app.ui.widgetUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.FootnoteKind
import dev.whenboat.core.engine.PlanLine
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.LineWindow
import org.junit.Test
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Driver defaults on every Android surface (docs/domain/travel-time.md,
 * "Driver defaults"): a commute-hour boat from a terminal with a line window
 * gets the engine's note and no minutes, and the main screen, the widget, the
 * tile, the timetable and the heads-up all answer with the same plan. Over the demo timetable (Mon 2026-12-07, the 7:00 from
 * Alameda Seaplane) and the demo table's Seaplane numbers (12 min parking, an
 * 8 min line on weekday departures 6:00 to 9:30). Every string is the
 * engine's.
 */
class DriverDefaultsTest {
    private val snap = Demo.snapshot()
    private val tz = "America/Los_Angeles"
    private val seaplane = "alameda-seaplane"
    private val sf = "sf-ferry-building"
    private val driver = DriverDefaults.of(DemoTravel.table)

    /** 6:31: 29 minutes before the 7:00, the real trip's own lead. */
    private val at0631 = parseInstant("2026-12-07T06:31:00-08:00")

    /** A drive of 16 minutes to Seaplane, parking included: the rider's own time there. */
    private val drive16 = TerminalTime(typedMinutes = 16, drove = true, gettingThere = "drive")

    private fun settings(): AppSettings = Demo.settings.copy(seed = TripSeed(seaplane, sf), terminals = mapOf(seaplane to drive16))

    /** The demo commute, its morning a 4 min drive with 12 min parking apart (the pinned real trip's plan). */
    private fun commute(morning: WindowSettings = drive()): AppSettings =
        Demo.commuteSettings.copy(commutes = Demo.commuteSettings.commutes.map { it.copy(morning = morning) })

    private fun drive(
        minutes: Int = 4,
        includes: Boolean? = false,
        parking: Int? = 12,
    ) = WindowSettings(
        start = "06:30",
        end = "10:00",
        mode = AccessMode.Drive,
        minutes = minutes,
        includesParkingAndWalk = includes,
        parkingAndWalkMinutes = parking,
    )

    private fun inputs(
        settings: AppSettings = settings(),
        now: Instant = at0631,
        defaults: DriverDefaults = driver,
    ) = UiInputs(snap, settings, emptyList(), now, tz, ClockFormat.H12, driver = defaults)

    /** The footnote's plan segment, as the main screen shows it. */
    private fun footnote(i: UiInputs): String = mainUiState(i, null).footnote.substringBefore(" · ")

    @Test
    fun theTablesNumbersBecomeTheDefaults() {
        assertEquals(12, driver.parking(seaplane))
        assertEquals(10, driver.parking(sf))
        assertEquals(
            PlanLine(tz, listOf(LineWindow(minutes = 8, days = listOf(1, 2, 3, 4, 5), from = "06:00", to = "09:30"))),
            driver.line(seaplane, tz),
        )
        // A terminal without a window, one the table doesn't list, and no table at all: nothing.
        assertNull(driver.line(sf, tz))
        assertNull(driver.parking("vallejo"))
        // The commute editor takes only the parking of a terminal that lists a line.
        assertEquals(12, driver.commuteUsual(seaplane))
        assertNull(driver.commuteUsual(sf))
        assertNull(driver.startParking(sf, DEFAULT_PARKING_AND_WALK_MINUTES))
        assertEquals(DriverDefaults.None, DriverDefaults.of(null))
    }

    @Test
    fun aCommuteHourBoatGetsTheNoteAndNoMinutes() {
        val s = mainUiState(inputs(), null)
        assertEquals("Leave here in 8 min", s.answer!!.text.headline)
        assertEquals("Leave by 6:39 · 7:00 ferry", s.answer!!.text.detail)
        assertEquals("16 min to the terminal + 5 min early", footnote(inputs()))
        val note = s.answer!!.footnote[1]
        assertEquals(FootnoteKind.Line, note.kind)
        assertEquals("boarding line may be long at this time", note.text)
        assertEquals("The boarding line may be long at this time", note.spoken)
        assertTrue(s.footnote.contains(" · boarding line may be long at this time"))
        assertEquals("leave 6:39", s.rows.first().leave)
    }

    /** Without the defaults: the same leave-by, and no note. */
    @Test
    fun withoutDefaultsTheSameLeaveByAndNoNote() {
        val s = mainUiState(inputs(defaults = DriverDefaults.None), null)
        assertEquals("Leave here in 8 min", s.answer!!.text.headline)
        assertEquals("16 min to the terminal + 5 min early", footnote(inputs(defaults = DriverDefaults.None)))
        assertTrue(s.answer!!.footnote.none { it.kind == FootnoteKind.Line })
    }

    @Test
    fun theRidersOwnTotalsAreTheirs() {
        // "Yes, it includes parking", an unanswered question, a walker and a cyclist: the minutes are theirs.
        assertEquals("Drive 16 min + 5 min margin", footnote(inputs(commute(drive(minutes = 16, includes = true, parking = null)))))
        assertEquals("Drive 16 min + 5 min margin", footnote(inputs(commute(drive(minutes = 16, includes = null, parking = null)))))
        val walk = WindowSettings(start = "06:30", end = "10:00", mode = AccessMode.Walk, minutes = 16)
        assertEquals("Walk 16 min + 5 min margin", footnote(inputs(commute(walk))))
        assertEquals("Bike 12 min + 5 min margin", footnote(inputs(Demo.commuteSettings)))
    }

    /** A saved commute keeps the parking it has (here the editor's old unsaved 5). */
    @Test
    fun aSavedCommuteKeepsItsParking() {
        val i = inputs(commute(drive(minutes = 6, parking = null)))
        assertEquals("Drive 6 min + 5 min parking + 5 min margin", footnote(i))
        assertEquals("Leave here in 13 min", mainUiState(i, null).answer!!.text.headline)
    }

    /** The evening boats from San Francisco have no window: the same drive plan, no note. */
    @Test
    fun aTerminalWithoutAnAllowanceAddsNothing() {
        val evening = Demo.settings.copy(seed = TripSeed(sf, seaplane), terminals = mapOf(sf to drive16))
        val s = mainUiState(inputs(evening, now = Demo.now), null)
        assertEquals("16 min to the terminal + 5 min early", footnote(inputs(evening, now = Demo.now)))
        assertTrue(s.answer!!.footnote.none { it.kind == FootnoteKind.Line })
    }

    /** The widget and the tile answer with the app's plan. */
    @Test
    fun theWidgetAndTheTileSayTheSameLeaveBy() {
        val w = widgetUiState(inputs(now = at0631.minusSeconds(600)))
        assertEquals("Leave 6:39", w.headline)
        assertEquals(w.headline, tileUiState(inputs(now = at0631.minusSeconds(600))).label)
        assertEquals("Leave 6:39", widgetUiState(inputs(now = at0631.minusSeconds(600), defaults = DriverDefaults.None)).headline)
    }

    /** The full timetable's rows carry each boat's own leave-by; a line window adds nothing. */
    @Test
    fun theTimetableRowsAddNothingForTheLine() {
        val t = timetableUiState(inputs(), seaplane, sf, "2026-12-07")
        val row =
            t.sections
                .first { it.date == "2026-12-07" }
                .rows
                .first { it.departs == "7:00" }
        assertEquals("leave 6:39", row.middle)
    }

    /** The reminder sheet's plan has the from-terminal's line. */
    @Test
    fun planForCarriesTheFromTerminalsLine() {
        val line = inputs().lineFrom(seaplane)
        assertEquals(driver.line(seaplane, tz), line)
        assertEquals(line, planFor(settings(), seaplane, sf, at0631, tz, line).first.line)
        assertEquals(
            line,
            commute()
                .commutes
                .single()
                .plan(Direction.Morning, driver, tz)
                .line,
        )
        assertNull(
            commute()
                .commutes
                .single()
                .plan(Direction.Evening, driver, tz)
                .line,
        )
        // With no time of the rider's own the plan carries it too; the minutes are the default.
        val s = mainUiState(inputs(AppSettings.fresh().copy(seed = TripSeed(seaplane, sf))), null)
        assertEquals(line, s.route!!.plan.line)
        assertEquals("10 min to the terminal + 5 min early", s.footnote.substringBefore(" · "))
    }

    /** The routine heads-up plans with the app's plan. */
    @Test
    fun theHeadsUpUsesTheSamePlan() {
        val c = commute().commutes.single()
        val commute = c.toCommute(tz)
        val now = parseInstant("2026-12-07T06:30:00-08:00")
        val m = HeadsUp.message(commute, snap, now, emptySet(), ClockFormat.H12) { c.plan(it, driver, tz) }!!
        assertEquals("Leave 6:39", m.title)
        assertEquals("Leave 6:39", HeadsUp.message(commute, snap, now, emptySet(), ClockFormat.H12)!!.title)
        val early = parseInstant("2026-12-07T05:00:00-08:00")
        val withLine = HeadsUp.nextFire(commute, snap, early) { c.plan(it, driver, tz) }!!
        val typed = HeadsUp.nextFire(commute, snap, early)!!
        assertEquals(typed, withLine)
    }

    /**
     * The commute editor's `No, add minutes for it`: a new answer starts at the
     * terminal's usual parking and saves it; never below the old 5; a window
     * that already had its parking apart is never rewritten; and without a
     * table nothing is saved, as before.
     */
    @Test
    fun theEditorStartsParkingAtTheTerminalsUsual() {
        val fresh = WindowSettings(start = "06:30", end = "10:00", mode = AccessMode.Drive, minutes = 4)
        val atSeaplane = DrivingDefaults.of(driver, seaplane)
        assertEquals(DrivingDefaults(startParking = 12, usualParking = 12), atSeaplane)
        // San Francisco's 10 is the band's number, not the editor's: nothing saved, the 5 it always showed.
        val atSf = DrivingDefaults.of(driver, sf)
        assertEquals(DrivingDefaults(), atSf)
        assertNull(fresh.parkingApart(atSf).parkingAndWalkMinutes)
        assertEquals(5, fresh.parkingApart(atSf).parkingMinutes)
        val answered = fresh.parkingApart(atSeaplane)
        assertEquals(12, answered.parkingAndWalkMinutes)
        assertEquals(16, answered.totalAccessMinutes)
        // An approved terminal whose usual parking is below the old default keeps 5: a default never makes a leave-by later.
        val low =
            DriverDefaults(
                mapOf("mare-island" to TerminalDefaults(parkAndWalkMinutes = 4, line = driver.terminals.getValue(seaplane).line)),
            )
        assertEquals(DEFAULT_PARKING_AND_WALK_MINUTES, fresh.parkingApart(DrivingDefaults.of(low, "mare-island")).parkingAndWalkMinutes)
        // The help line: the usual only while the rider's own number is under it.
        assertNull(answered.usualAbove(atSeaplane))
        assertEquals(12, drive(parking = 6).usualAbove(atSeaplane))
        assertEquals(12, drive(parking = null).usualAbove(atSeaplane))
        assertNull(drive(parking = 6).usualAbove(atSf))
        assertNull(fresh.usualAbove(atSeaplane))
        // Saved windows: a number the rider has, and the unsaved 5 an earlier answer counts.
        assertEquals(6, drive(parking = 6).parkingApart(atSeaplane).parkingAndWalkMinutes)
        assertNull(drive(parking = null).parkingApart(atSeaplane).parkingAndWalkMinutes)
        assertEquals(5, drive(parking = null).parkingApart(atSeaplane).parkingMinutes)
        // No table: no number until the stepper moves.
        val none = fresh.parkingApart(DrivingDefaults.of(DriverDefaults.None, seaplane))
        assertEquals(false, none.includesParkingAndWalk)
        assertNull(none.parkingAndWalkMinutes)
    }

    /** A new travel table drops the trips' old estimates once, so a learned usual time comes from the new table. */
    @Test
    fun aNewTableDropsTheTripsEstimatesOnce() {
        val entry = TripEntry("2026-12-08", null, seaplane, sf, 420, 420, 450, false, false, TripEstimate(TravelMode.Drive, 28, 10), false)
        // A device with no table kept counts as a change.
        val d = TripDevice(memory = listOf(entry)).keepEstimates("tt-new")
        assertNull(d.memory.single().est)
        assertEquals("tt-new", d.estimatesTable)
        // The same table again changes nothing: a look recorded since keeps its estimate.
        val later = d.copy(memory = listOf(entry))
        assertEquals(later, later.keepEstimates("tt-new"))
        assertEquals("tt-new", d.file().device().estimatesTable)
        assertEquals(DemoTravel.table.version, driver.version)
    }
}
