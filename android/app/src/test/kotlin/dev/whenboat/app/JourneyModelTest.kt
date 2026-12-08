package dev.whenboat.app

import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.deviceDistanceUnits
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.spokenRoute
import dev.whenboat.core.engine.DistanceUnits
import dev.whenboat.core.engine.parseInstant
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
        val m = main(TripDemo.inputs(at0700, settings = seeded, spot = TripDemo.farAway))
        val line = assertNotNull(m.journey?.line)
        assertNull(line.leg, line.text)
        assertEquals("You · ${line.distance}", line.text)
        assertTrue(line.distance.endsWith(" mi away") && !line.distance.startsWith("under"), line.distance)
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
}
