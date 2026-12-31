package dev.whenboat.app.here

import dev.whenboat.app.Demo
import dev.whenboat.app.TripDemo
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.ui.BUOY_SPOT
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.choosingGettingThere
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.TravelBasis
import dev.whenboat.core.engine.sheetAccessMinutes
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** A walk held near departure, with no band behind it any more (commute-model.md "The candidate, the hold and the basis"). */
class HeldTravelTest {
    /** 4:48 PM, 1.4 km up Market Street: a walk to the Ferry Building, against the default 10 minutes. */
    private val first = downtown("walk")

    private fun downtown(way: String) =
        TripDemo.inputs(
            Demo.now,
            settings = TripDemo.located.copy(gettingThere = way, seed = TripSeed(TripDemo.SF, TripDemo.SEAPLANE)),
            spot = TripDemo.downtown,
        )

    private val held = checkNotNull(minutes(main(first))) { "the walk is held" }

    private fun main(inputs: UiInputs) = mainUiState(inputs, null)

    private fun minutes(m: MainUiState): Int? =
        m.route
            ?.plan
            ?.paced
            ?.basis

    private fun UiInputs.after(
        seconds: Long,
        change: (HereState) -> HereState = { it },
    ) = copy(now = Demo.now.plusSeconds(seconds), here = here?.let { HereInputs(change(it.state), it.access, it.table) })

    /** A fix [seconds] after the first one, looked up for the trip on screen. */
    private fun next(
        spot: DemoLocation,
        accuracy: Double = 10.0,
        speed: Double? = null,
        seconds: Long = 60,
        from: UiInputs = first,
    ): UiInputs {
        val at = Demo.now.plusSeconds(seconds)
        val fix = Fix(spot.latE6, spot.lonE6, accuracy, speed, at, injected = true)
        val route = main(from.after(seconds)).hereRoute
        return from.after(seconds) { it.located(fix, DemoTravel.table, route, at, LocationAccess.Precise.grant()) }
    }

    @Test
    fun theLeaveTimeStaysWhenTheBandExpires() {
        assertTrue(held > 10)
        val before = main(first)
        val later = main(first.after(121))
        assertEquals(held, minutes(later))
        assertEquals(before.answer?.primary?.leaveBy, later.answer?.primary?.leaveBy)
        assertTrue("$held min walk from where you were at 4:48" in later.footnote, later.footnote)
    }

    @Test
    fun theLeaveTimeStaysWhenTheNextFixFails() {
        val later = main(first.after(121) { it.attempting().failed(OffReason.NoFix) })
        assertEquals(held, minutes(later))
        assertEquals(AnswerState.Leave, later.answer?.state)
    }

    /** The reminder sheet counts the same minutes, and says where they are from. */
    @Test
    fun theSheetKeepsTheHeldWalk() {
        val later = main(first.after(121))
        val boat = assertNotNull(later.answer?.primary?.sailing)
        val sheet =
            sheetAccessMinutes(
                assertNotNull(later.board),
                boat,
                assertNotNull(later.leavePlan),
                later.here,
                null,
                Demo.now.plusSeconds(121),
                first.clock,
            )
        assertEquals(held, sheet.minutes)
        assertEquals("$held min walk from where you were at 4:48", sheet.caption.firstOrNull()?.text)
    }

    /** Opened again within 15 minutes the walk still counts; after that the usual time answers. */
    @Test
    fun aLateReopenLetsTheHeldWalkGo() {
        val route = assertNotNull(main(first).hereRoute)

        fun reopened(seconds: Long) = main(first.after(seconds) { it.shown(route, Demo.now.plusSeconds(seconds)) })
        assertEquals(held, minutes(reopened(900)))
        assertEquals(10, minutes(reopened(901)))
    }

    /** A fix too rough or too fast for a walk, no farther away, changes nothing. */
    @Test
    fun aFixWithNoBandLeavesTheHeldWalk() {
        assertEquals(held, minutes(main(next(TripDemo.downtown, accuracy = 400.0))))
        assertEquals(held, minutes(main(next(TripDemo.downtown, speed = 6.0))))
    }

    /** A ride away from the ferry: the longer figure of the newer fix sets the leave time. */
    @Test
    fun aFartherFixBeatsTheHeldWalk() {
        val far = main(next(DemoLocation(37_795_500, -122_495_000, 10.0)))
        val paced = assertNotNull(far.route?.plan?.paced)
        assertTrue(paced.basis > held, "${paced.basis} against $held")
        assertEquals(TravelBasis.DriveFloor(paced.basis), paced.travel)
        assertTrue(!paced.fromBand)
    }

    /**
     * Beyond the drive table, the straight line is only the least a drive takes: the buoy names no way then, as the
     * footnote doesn't, though a drive is still held. With only the hold, the buoy keeps the hold's way.
     */
    @Test
    fun theBuoyNamesNoWayForALeastTime() {
        val drive = downtown("drive")
        val kept = assertNotNull(minutes(main(drive)))
        assertEquals("Drive $kept min + 5 min margin", buoy(main(drive.after(121))))
        val far = main(next(DemoLocation(38_240_000, -122_393_500, 10.0), from = drive))
        val least = assertNotNull(minutes(far))
        assertTrue(least > kept, "$least against $kept")
        assertTrue(far.footnote.startsWith("at least $least min to the terminal"), far.footnote)
        assertEquals("$least min to the terminal + 5 min margin", buoy(far))
    }

    private fun buoy(m: MainUiState): String? =
        m.track
            ?.rail
            ?.marks
            ?.single { it.id == BUOY_SPOT }
            ?.status

    @Test
    fun tooFarStillRemovesTheLeaveTime() {
        val far = main(next(TripDemo.farAway))
        assertEquals(true, far.answer?.tooFar)
        assertEquals(AnswerState.Untimed, far.answer?.state)
    }

    /** `Custom time` holds nothing. */
    @Test
    fun customTimeCountsNoHeldWalk() {
        val own = first.copy(settings = first.settings.choosingGettingThere(GettingThere.Other, TripDemo.SF))
        assertEquals(10, minutes(main(own)))
    }
}
