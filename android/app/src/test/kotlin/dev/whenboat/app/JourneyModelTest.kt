package dev.whenboat.app

import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.trips.TripDevice
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.deviceDistanceUnits
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.spokenRoute
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DistanceUnits
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.RowKind
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.YouLocation
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.sheetAccessMinutes
import dev.whenboat.core.engine.sheetCannotLine
import org.junit.Test
import java.util.Locale
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The journey line on the main screen (docs/domain/commute-model.md, "The
 * journey line"): shown only with a fresh, precise fix away from both ends;
 * the leg is the footnote's own number; the distance comes from the fix the
 * leave time used and doesn't change while the screen stays open; FROM is
 * heard with the engine's spokenFrom; nothing about it prints.
 */
class JourneyModelTest {
    private val at1648 = Demo.now
    private val at0700 = parseInstant("2026-12-07T07:00:00-08:00")
    private val seeded = TripDemo.located.copy(seed = TripSeed(TripDemo.SEAPLANE, TripDemo.SF))

    /** At Alameda Seaplane's gate: the other end of San Francisco → Alameda Seaplane. */
    private val atSeaplane = DemoLocation(37_776_400, -122_298_700, 10.0)

    private fun main(
        inputs: UiInputs,
        browse: BrowseRoute? = null,
    ) = mainUiState(inputs, browse)

    @Test
    fun aWalkAwayShowsTheDistanceAndTheFootnotesOwnMinutes() {
        val m = main(TripDemo.inputs(at1648, spot = TripDemo.downtown))
        val line = assertNotNull(m.journey?.line)
        assertEquals("0.9 mi away", line.distance)
        val leg = assertNotNull(line.leg)
        assertTrue(leg.endsWith(" min walk"), leg)
        assertEquals("You · ${line.distance} · $leg", line.text)
        // One number: the leg's minutes are the footnote's, the ones the leave time used.
        assertTrue(m.footnote.startsWith("$leg from here"), m.footnote)
        val spokenFrom = assertNotNull(m.journey).spokenFrom(m.fromName)
        assertEquals("From San Francisco Ferry Building, ${line.spoken}", spokenFrom)
        assertEquals(
            "Near you. $spokenFrom, to Alameda Seaplane Lagoon Ferry Terminal",
            spokenRoute("Near you", m.fromName, m.toName, spokenFrom),
        )
        // Without a line the route is heard as it always was.
        assertEquals("From A to B", spokenRoute("", "A", "B"))
    }

    @Test
    fun metricRegionsReadLikeMetric() {
        val m = main(TripDemo.inputs(at1648, spot = TripDemo.downtown).copy(units = DistanceUnits.Kilometres))
        assertEquals("1.4 km away", m.journey?.line?.distance)
        assertEquals(DistanceUnits.Kilometres, deviceDistanceUnits(Locale.FRANCE))
        assertEquals(DistanceUnits.Miles, deviceDistanceUnits(Locale.US))
        assertEquals(DistanceUnits.Miles, deviceDistanceUnits(Locale.UK))
        assertEquals(DistanceUnits.Miles, deviceDistanceUnits(Locale.ENGLISH))
    }

    @Test
    fun farAwayItIsTheDistanceAloneWithNoLeg() {
        val m = main(TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.outOfTown))
        val line = assertNotNull(m.journey?.line)
        assertNull(line.leg, line.text)
        assertEquals("You · ${line.distance}", line.text)
        assertTrue(line.distance.endsWith(" mi away") && !line.distance.startsWith("under"), line.distance)
    }

    @Test
    fun farAwayOnFootThereIsNoLeaveTimeAndNoDirections() {
        // travel-time.md "Too far from here": beyond the walk table near departure, the boats without a leave time.
        val m = main(TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.outOfTown))
        val answer = assertNotNull(m.answer)
        assertEquals(AnswerState.Untimed, answer.state)
        assertTrue(answer.tooFar)
        assertEquals("Departing now", answer.text.headline)
        assertTrue("Too far to walk from here" in m.footnote, m.footnote)
        assertNotNull(answer.primary)
        // The boat leaving this minute is off the rows; every row left is one a tap shows.
        assertTrue(answer.rows.isNotEmpty() && answer.rows.all { it.kind == RowKind.NoLeaveTime && it.sailingId in m.showable })
        // Location is on, so nothing asks for it and no way of getting there is greyed.
        assertFalse(m.locationOff)
        assertNotNull(m.gettingThere)
        assertNull(m.directions)
        // A row's reminder sheet starts at the straight line, never the usual time's leave-by.
        val board = assertNotNull(m.board)
        val plan = assertNotNull(m.route).plan
        val today = board.sailings.first { it.serviceDate == "2026-12-07" && parseInstant(it.scheduledDeparture) > at0700 }
        val sheet = sheetAccessMinutes(board, today, plan, m.here, null, at0700, ClockFormat.H12)
        assertEquals(plan.paced?.basis, sheet.minutes)
        assertTrue(sheet.minutes > plan.accessMinutes, "${sheet.minutes} > ${plan.accessMinutes}")
        // And says why in place of `Time to leave now`.
        assertEquals("Too far to walk from here", sheetCannotLine(board, today.id, plan, m.here, at0700, ClockFormat.H12))
        // Without the fix, the same trip counts down and keeps its button.
        val typed = main(TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.outOfTown, access = LocationAccess.Denied))
        assertNotNull(typed.directions)
    }

    @Test
    fun pastSixtyKilometresThereIsNoLine() {
        // near/cases.json `crow`: every walk point 60 km or more away on an axis, so no distance and no line.
        val m = main(TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.farAway))
        assertNull(m.journey?.line)
        assertEquals("From ${m.fromName}", m.journey?.spokenFrom(m.fromName))
    }

    @Test
    fun atTheTerminalThereIsNoLine() {
        val m = main(TripDemo.inputs(at1648, spot = TripDemo.atSf))
        assertTrue(m.answer?.atTerminal == true)
        assertNull(m.journey?.line)
        assertEquals("From San Francisco Ferry Building", m.journey?.spokenFrom(m.fromName))
    }

    @Test
    fun atTheOtherEndThereIsNoLine() {
        val m = main(TripDemo.inputs(at1648, spot = atSeaplane), BrowseRoute(TripDemo.SF, TripDemo.SEAPLANE))
        assertEquals(TripDemo.SEAPLANE, m.route?.to?.id)
        assertNull(m.journey?.line)
    }

    @Test
    fun locationOffDeniedOrApproximateKeepsTodaysRoute() {
        val denied = TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.downtown, access = LocationAccess.Denied)
        assertNull(main(denied).journey?.line)
        val approximate = TripDemo.inputs(at1648, spot = TripDemo.downtown, access = LocationAccess.Approximate)
        assertNull(main(approximate).journey?.line)
        val off = TripDemo.inputs(at1648, settings = TripDemo.located.copy(useLocation = false), spot = TripDemo.downtown)
        assertNull(main(off).journey?.line)
    }

    @Test
    fun aFixTheLookupNoLongerAcceptsHidesTheLine() {
        val inputs = TripDemo.inputs(at1648, spot = TripDemo.downtown)
        assertNotNull(main(inputs).journey?.line)
        // The screen wakes when the fix stops being fresh, so the line never outlives it.
        val next = assertNotNull(main(inputs).nextChange)
        assertTrue(next <= at1648.plusSeconds(120).plusMillis(1), "$next")
        // Three minutes on with no new fix: the line goes rather than show a distance the rider may have walked.
        assertNull(main(inputs.copy(now = at1648.plusSeconds(180))).journey?.line)
    }

    @Test
    fun theFixSaysWhetherItGaveABandAndWhenItStopsCounting() {
        // labels/cases.json `after-the-first-look`: a learned usual kept over this fix's band keeps the leg, so the app says the band came.
        val inputs = TripDemo.inputs(at1648, spot = TripDemo.downtown)
        val route = assertNotNull(main(inputs).hereRoute)
        val state = assertNotNull(inputs.here).state
        val fix = state.journey(route, LocationAccess.Precise, wanted = true, mode = TravelMode.Walk, now = at1648)
        assertTrue(fix.hereBand)
        assertEquals(at1648.plusSeconds(120), fix.until)
        // Location switched off: no band, no distance, nothing to wake for.
        val off = state.journey(route, LocationAccess.Precise, wanted = false, mode = TravelMode.Walk, now = at1648)
        assertEquals(YouLocation.Off, off.location)
        assertFalse(off.hereBand)
        assertNull(off.until)
    }

    @Test
    fun theDistanceIsTheEstimatesFixAndNeverTicks() {
        val inputs = TripDemo.inputs(at1648, spot = TripDemo.downtown)
        val first = main(inputs).journey?.line
        val later = main(inputs.copy(now = at1648.plusSeconds(60))).journey?.line
        assertEquals(first?.distance, later?.distance)
    }

    @Test
    fun nothingAboutItPrints() {
        val m = main(TripDemo.inputs(at1648, spot = TripDemo.downtown))
        val line = assertNotNull(m.journey?.line)
        assertFalse(line.distance in m.toString(), "the screen state prints no distance")
        assertEquals("JourneyUi(redacted)", assertNotNull(m.journey).toString())
    }

    /**
     * The basis is the same decision in every language: a fresh walk band words the leave
     * time from here, and a look remembered earlier today that makes `T` the
     * same 33 minutes is the pace hold's unfirm tie, worded as the usual time,
     * in English too. Only the words change with the language.
     */
    @Test
    fun theBasisIsTheSameDecisionInEveryLanguage() {
        val fresh = main(TripDemo.inputs(at1648, spot = TripDemo.downtown))
        val look = TripEntry("2026-12-07", null, TripDemo.SF, TripDemo.SEAPLANE, 1008, 1008, 1085, false, false, fresh.est, false)
        val remembered = TripDevice(memory = listOf(look))
        val words =
            mapOf(
                ENGLISH to listOf("Leave here by 5:27", "33 min walk", "Leave by 5:27", "33 min to the terminal"),
                "es" to
                    listOf("Sal de aquí a más tardar a las 5:27", "33 min a pie", "Sal a más tardar a las 5:27", "33 min a la terminal"),
                "zh-Hant" to listOf("5:27 前從這裡出發", "步行 33 分鐘", "5:27 前出發", "到碼頭 33 分鐘"),
            )
        for ((lang, w) in words) {
            val here = main(TripDemo.inputs(at1648, spot = TripDemo.downtown).copy(lang = lang))
            val tie = main(TripDemo.inputs(at1648, spot = TripDemo.downtown, device = remembered).copy(lang = lang))
            assertTrue(assertNotNull(here.answer).text.detail.startsWith(w[0] + " · "), "$lang ${here.answer?.text?.detail}")
            assertEquals(w[1], here.journey?.line?.leg, lang)
            assertTrue(assertNotNull(tie.answer).text.detail.startsWith(w[2] + " · "), "$lang ${tie.answer?.text?.detail}")
            assertEquals(w[3], tie.journey?.line?.leg, lang)
        }
    }
}
