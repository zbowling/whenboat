package dev.whenboat.app

import dev.whenboat.app.data.WireJson
import dev.whenboat.app.ui.BOAT_ORDER
import dev.whenboat.app.ui.BOB
import dev.whenboat.app.ui.BOB_PERIOD
import dev.whenboat.app.ui.BoatLook
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.DRAW_ORDER
import dev.whenboat.app.ui.LATER_SCALE
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.OUTLINE_SPEED_DASH
import dev.whenboat.app.ui.REST_BOAT
import dev.whenboat.app.ui.SAIL_OFF_FADE
import dev.whenboat.app.ui.SAIL_OFF_WINDOW
import dev.whenboat.app.ui.TrackScale
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WaveAt
import dev.whenboat.app.ui.WaveShape
import dev.whenboat.app.ui.ambientRuns
import dev.whenboat.app.ui.boatLayer
import dev.whenboat.app.ui.bobLag
import dev.whenboat.app.ui.bobScale
import dev.whenboat.app.ui.currentAt
import dev.whenboat.app.ui.departedJustNow
import dev.whenboat.app.ui.drifted
import dev.whenboat.app.ui.footTarget
import dev.whenboat.app.ui.glides
import dev.whenboat.app.ui.lookOf
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.relaid
import dev.whenboat.app.ui.restTarget
import dev.whenboat.app.ui.sailOffAlpha
import dev.whenboat.core.engine.BoatRole
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.TRACK_BUOY_MIN_GAP
import dev.whenboat.core.engine.TRACK_LEAVE_GAP
import dev.whenboat.core.engine.TRACK_PASS_GAP
import dev.whenboat.core.engine.TrackBoardingGlyph
import dev.whenboat.core.engine.TrackMode
import dev.whenboat.core.engine.TrackVariant
import dev.whenboat.core.engine.parseInstant
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.float
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import java.time.Instant
import kotlin.math.abs
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The main screen's track (DRAFT motion spec, revision 2) as the app builds
 * and lays it out: the engine's track for the shown answer, the wave the boats
 * ride, and the ambient's run conditions. The engine's own rules are pinned by
 * :core TrackFixtureTest; these pin what the app adds on top.
 */
class TrackModelTest {
    private val gap = TRACK_LEAVE_GAP.toFloat()
    private val minGap = TRACK_BUOY_MIN_GAP.toFloat()
    private val passGap = TRACK_PASS_GAP.toFloat()
    private val tz = "America/Los_Angeles"
    private val snap = Demo.snapshot()

    private fun main(
        at: String,
        browse: BrowseRoute? = null,
        clock: ClockFormat = ClockFormat.H12,
    ): MainUiState = mainUiState(UiInputs(snap, Demo.settings, emptyList(), parseInstant(at), tz, clock), browse)

    private val sfToAlameda = BrowseRoute("sf-ferry-building", "alameda-seaplane")

    private fun id(hhmm: String) = "sfbay:2026-12-07:T$hhmm:sf-ferry-building:alameda-seaplane"

    @Test
    fun theWaveIsTheV3PathAtPhaseZeroAndPeriodicEvery200Units() {
        assertEquals(22f, WaveShape.y(0f), 0.01f)
        assertEquals(14f, WaveShape.y(100f), 0.01f)
        assertEquals(22f, WaveShape.y(200f), 0.01f)
        assertEquals(14f, WaveShape.y(300f), 0.01f)
        for (u in listOf(-150f, 37f, 151f, 389f)) assertEquals(WaveShape.y(u), WaveShape.y(u + 200f), 0.001f)
        // Always between the crest and the trough: the label's lane (from y 28) is never touched.
        for (u in 0..400) assertTrue(WaveShape.y(u.toFloat()) in 13.99f..22.01f)
    }

    @Test
    fun theDriftIsOneWavelengthAMinuteTowardThePier() {
        assertEquals(WaveShape.PERIOD / 2, drifted(0f, 30f, 1f), 0.001f)
        assertEquals(0f, drifted(0f, 60f, 1f), 0.001f)
        // Settled: no drift at all.
        assertEquals(37f, drifted(37f, 10f, 0f), 0.001f)
        // About 3.1 dp a second on a 358 dp panel (spec §7), and the wave moves toward the pier (rightward).
        val width = 358f
        val speed = WaveShape.PERIOD / 60f * width / WaveShape.WIDTH
        assertEquals(3.06f, speed, 0.01f)
        val now = WaveAt(width, 0f)
        val later = WaveAt(width, drifted(0f, 1f, 1f))
        assertEquals(now.y(100f), later.y(100f + speed), 0.01f)
    }

    @Test
    fun theTiltFollowsAQuarterOfTheSlopeAtMostAboutTwoDegrees() {
        val w = WaveAt(358f, 0f)
        val most = (0..358).maxOf { abs(w.tilt(it.toFloat())) }
        assertTrue(most in 1.5f..2.3f, "max tilt $most°")
        // Bow up on a rising slope: the wave climbs toward the first crest at x ≈ 92, so the boat tilts back (negative).
        assertTrue(w.tilt(45f) < 0f)
    }

    @Test
    fun theLeaveSoonTrackIsTwelveStepsBeforeItsBowReachesTheBuoy() {
        val s = main("2026-12-07T16:48:00-08:00")
        val track = assertNotNull(s.track).track
        assertEquals(TrackMode.Countdown, track.mode)
        val boat = track.boats.single()
        assertEquals(BoatRole.Primary, boat.role)
        assertEquals(22, boat.minutesToDock)
        assertEquals(10, track.leaveMarkMinutes)
        assertEquals(s.spoken, s.panelSpoken, "no boarding: the panel says exactly the answer")
        val t = footTarget(s.track!!, 361f, TrackVariant.WhenBoat)
        assertEquals(289f, t.xDock)
        val x = t.boats.single().x
        // The buoy is where the engine puts it (10 of 60 minutes before the berth); the boat stops 23 dp before it.
        val buoy = assertNotNull(t.buoyX)
        assertEquals(289f - 10 * (289f - 42f) / 60, buoy, 0.01f)
        val approach = (buoy - gap - 42f) / 50
        assertEquals(12 * approach, buoy - gap - x, 0.01f)
        assertEquals(BoatLook.Solid, t.boats.single().look)
        assertNull(t.label)
        assertNull(t.glyph)
    }

    @Test
    fun atLeaveNowTheBowIsAtTheBuoyNeverOnTopOfIt() {
        // Owner decision 2026-12-06: the boat stops with its center 23 dp before the buoy.
        for (width in listOf(288f, 328f, 361f, 448f)) {
            val now = footTarget(main("2026-12-07T16:59:30-08:00").track!!, width, TrackVariant.WhenBoat)
            val buoy = assertNotNull(now.buoyX)
            assertEquals(gap, buoy - now.boats.single().x, 0.001f, "at $width")
            assertTrue(now.xDock - buoy >= minGap - 0.001f, "the buoy is clear of the docked boat at $width")
            // One second late: the same boat is an outline that has hopped the buoy in its one step,
            // side by side with it (never on top of it); then even steps to the berth.
            val late = footTarget(main("2026-12-07T17:00:00.001-08:00").track!!, width, TrackVariant.WhenBoat)
            val past = late.boats.first { it.id == id("1720") }
            assertEquals(BoatLook.Outline, past.look)
            assertEquals(now.xDock - 9 * (now.xDock - (buoy + passGap)) / 10, past.x, 0.001f, "at $width")
            assertTrue(past.x - buoy >= passGap, "the outline is clear of the buoy at $width")
            assertTrue(
                glides(now.boats.single().minutes, past.minutes, now.scale, late.scale),
                "the switch is one minute on the same scale: a step, never a catch-up",
            )
        }
        // On the narrowest phone the engine's buoy would be 29 dp from the docked boat: it is held at 34.
        val narrow = footTarget(main("2026-12-07T16:59:30-08:00").track!!, 288f, TrackVariant.WhenBoat)
        assertEquals(narrow.xDock - minGap, narrow.buoyX!!, 0.001f)
    }

    @Test
    fun aDepartingBoatIsGoneTwelveDpPastTheBerth() {
        assertEquals(1f, sailOffAlpha(0f))
        assertEquals(0.5f, sailOffAlpha(6f), 0.001f)
        assertEquals(0f, sailOffAlpha(SAIL_OFF_FADE))
        assertEquals(0f, sailOffAlpha(40f))
    }

    @Test
    fun boardingIsSpokenInThePanelOnlyAndTheLabelHasNoTime() {
        val s = main("2026-12-07T17:12:00-08:00")
        assertEquals(
            "Leave in 33 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. " +
                "Past your usual leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding.",
            s.panelSpoken,
        )
        assertFalse("likely boarding" in s.spoken, "answer.spoken never changes")
        val t = footTarget(s.track!!, 361f, TrackVariant.WhenBoat)
        assertEquals("Likely boarding", t.label)
        assertEquals(TrackBoardingGlyph.Warning, t.glyph, "the warning glyph goes before the label")
        val past = t.boats.first { it.id == id("1720") }
        assertEquals(BoatLook.Outline, past.look)
        assertEquals(t.xDock, past.x, 0.001f)
        assertFalse(past.dashed, "only a confident Can't walk… is dashed")
        assertEquals(BoatLook.Solid, t.boats.first { it.id == id("1805") }.look)
        val h24 = main("2026-12-07T17:12:00-08:00", clock = ClockFormat.H24)
        assertEquals("Likely boarding", footTarget(h24.track!!, 361f, TrackVariant.WhenBoat).label)
    }

    @Test
    fun theScreenWakesWhenBoardingStartsNotOnlyOnTheMinute() {
        // 17:09:59: the 5:20 reaches the pier at 17:10:00.000; the headline changes at .001.
        val s = main("2026-12-07T17:09:59-08:00")
        assertEquals(parseInstant("2026-12-07T17:10:00-08:00"), s.nextChange)
        assertEquals(parseInstant("2026-12-07T17:10:00-08:00"), s.track!!.validUntil)
    }

    @Test
    fun theAmbientRunsOnlyWhileTheShownAnswerIsCurrent() {
        val s = main("2026-12-07T16:48:00-08:00")
        val ui = s.track!!
        val until = assertNotNull(ui.validUntil)
        assertTrue(ui.currentAt(until))
        assertTrue(ui.currentAt(until.plusMillis(1_999)), "2 s grace for the update")
        assertFalse(ui.currentAt(until.plusSeconds(2)))
        assertTrue(ui.copy(validUntil = null).currentAt(Instant.MAX))
    }

    @Test
    fun everyRunConditionStopsTheAmbient() {
        assertTrue(ambientRuns(countdown = true, reduceMotion = false, allowed = true, resumed = true, onScreen = true, current = true))
        assertFalse(ambientRuns(countdown = false, reduceMotion = false, allowed = true, resumed = true, onScreen = true, current = true))
        assertFalse(ambientRuns(countdown = true, reduceMotion = true, allowed = true, resumed = true, onScreen = true, current = true))
        assertFalse(ambientRuns(countdown = true, reduceMotion = false, allowed = false, resumed = true, onScreen = true, current = true))
        assertFalse(ambientRuns(countdown = true, reduceMotion = false, allowed = true, resumed = false, onScreen = true, current = true))
        assertFalse(ambientRuns(countdown = true, reduceMotion = false, allowed = true, resumed = true, onScreen = false, current = true))
        assertFalse(ambientRuns(countdown = true, reduceMotion = false, allowed = true, resumed = true, onScreen = true, current = false))
    }

    /** Spec §1: x changes only in whole-minute steps. One minute on an unchanged scale glides; anything else cross-fades. */
    @Test
    fun aBoatGlidesOnlyForOneMinuteOnAnUnchangedScale() {
        val scale = TrackScale(windowMinutes = 60, leaveMarkMinutes = 10)
        assertTrue(glides(22, 21, scale, scale))
        assertFalse(glides(22, 20, scale, scale), "two minutes at once (back from the background) cross-fades")
        assertFalse(glides(22, 22, scale, scale.copy(leaveMarkMinutes = 25)), "the same minutes, a moved buoy: never a glide")
        assertFalse(glides(22, 21, scale, scale.copy(leaveMarkMinutes = null)), "the leave mark went with this minute")
        assertFalse(glides(22, 21, scale, scale.copy(windowMinutes = 70)), "a timing edit rescaled the track")
        // The engine's minutes are carried to the view for exactly this.
        val t = footTarget(main("2026-12-07T16:48:00-08:00").track!!, 361f, TrackVariant.WhenBoat)
        assertEquals(22, t.boats.single().minutes)
        assertEquals(scale, t.scale)
    }

    /** Spec §7, "Settle and resume": an answer that is no longer current draws as `rest`. */
    @Test
    fun aStaleAnswerRestsWithNoPierNoBuoyAndNoLabel() {
        val ui = assertNotNull(main("2026-12-07T17:12:00-08:00").track)
        val live = footTarget(ui, 361f, TrackVariant.WhenBoat)
        assertEquals("Likely boarding", live.label)
        assertTrue(live.countdown)
        val t = restTarget(ui, 361f)
        assertFalse(t.countdown, "no pier, no ambient")
        assertNull(t.buoyX)
        assertNull(t.label)
        val boat = t.boats.single()
        assertEquals(REST_BOAT, boat.id)
        assertEquals(BoatLook.Solid, boat.look)
        assertEquals(t.xDock, boat.x)
    }

    /**
     * The view rules Apple and Android share (service/fixtures/track/cases.json
     * `motion`, spec §10.6): the draw order, no dash in an outline boat, the
     * sail-off window and fade, the bob and its lag and scale per role.
     * Apple's twin is TrackSharedRulesTests.
     */
    @Test
    fun theSharedViewRulesAreTheFixtures() {
        val motion = WireJson.parseToJsonElement(TestFixtures.text("track/cases.json")).jsonObject["motion"]!!.jsonObject

        fun number(key: String) = motion[key]!!.jsonPrimitive.float

        fun names(key: String) = motion[key]!!.jsonArray.map { it.jsonPrimitive.content }

        fun wire(name: String) = name.replaceFirstChar { it.lowercase() }
        assertEquals(number("SAIL_OFF_WINDOW_SECONDS"), SAIL_OFF_WINDOW.seconds.toFloat())
        assertEquals(number("SAIL_OFF_FADE_POINTS"), SAIL_OFF_FADE)
        assertEquals(number("BOB_POINTS"), BOB)
        assertEquals(number("BOB_PERIOD_SECONDS"), BOB_PERIOD)
        assertEquals(number("LATER_MARK_SCALE"), LATER_SCALE)
        assertEquals(motion["OUTLINE_SPEED_DASH"]!!.jsonPrimitive.boolean, OUTLINE_SPEED_DASH)
        val lag = motion["BOB_LAG_SECONDS"]!!.jsonObject
        val scale = motion["BOB_SCALE"]!!.jsonObject
        assertEquals(BoatRole.entries.map { wire(it.name) }.toSet(), lag.keys)
        assertEquals(lag.keys, scale.keys)
        BoatRole.entries.forEach { role ->
            val look = lookOf(role)
            assertEquals(lag[wire(role.name)]!!.jsonPrimitive.float, bobLag(look), "$role lag")
            // The glyph's look decides its bob: only the later-sailing mark is small.
            assertEquals(
                scale[wire(role.name)]!!.jsonPrimitive.float,
                bobScale(
                    if (look ==
                        BoatLook.Later
                    ) {
                        1f
                    } else {
                        0f
                    },
                ),
                1e-6f,
                "$role scale",
            )
        }
        assertEquals(names("drawOrder"), DRAW_ORDER.map { wire(it.name) })
        assertEquals(names("boatOrder"), BOAT_ORDER.map { wire(it.name) })
    }

    /** Among the boats: later marks at the back, outlines and leaving boats, then the one solid boat in front. */
    @Test
    fun theSolidBoatIsDrawnInFrontOfOutlinesAndLaterMarks() {
        assertEquals(listOf(0, 1, 2), listOf(BoatLook.Later, BoatLook.Outline, BoatLook.Solid).map { boatLayer(it, leaving = false) })
        assertEquals(1, boatLayer(BoatLook.Solid, leaving = true), "a boat that is leaving draws with the outlines")
        // Half way through the later mark's cross-fade into the boat, the bob is half way too.
        assertEquals(0.85f, bobScale(0.5f), 1e-6f)
    }

    /** A new panel width (rotation, split screen) is a relayout: the view then snaps instead of gliding. */
    @Test
    fun aNewWidthIsARelayoutAndAMinuteIsNot() {
        val before = footTarget(main("2026-12-07T16:47:00-08:00").track!!, 358f, TrackVariant.WhenBoat)
        val minute = footTarget(main("2026-12-07T16:48:00-08:00").track!!, 358f, TrackVariant.WhenBoat)
        val wider = footTarget(main("2026-12-07T16:48:00-08:00").track!!, 448f, TrackVariant.WhenBoat)
        assertFalse(relaid(before, minute), "the same width: a minute step glides")
        assertFalse(relaid(minute, minute))
        assertTrue(relaid(minute, wider), "a new width: everything in its place at once")
        assertTrue(relaid(wider, restTarget(main("2026-12-07T16:48:00-08:00").track!!, 358f)), "also into rest")
    }

    @Test
    fun aBoatSailsOffOnlyRightAfterItsDeparture() {
        val dep = parseInstant("2026-12-07T17:20:00-08:00")
        assertTrue(departedJustNow(dep, dep))
        assertTrue(departedJustNow(dep, dep.plusSeconds(9)))
        assertFalse(departedJustNow(dep, dep.minusMillis(1)), "still in port: it left the board")
        assertFalse(departedJustNow(dep, dep.plusSeconds(60)), "back from the background: simply gone")
    }

    @Test
    fun aLastBoatInPortHasNoLabelWithoutAReachClass() {
        // 21:00: the 9:05, the last boat, is past its leave time and likely boarding, but No more boats today
        // has no reach class, so no label and no sentence (spec §4.2).
        val s = main("2026-12-07T21:00:00-08:00", sfToAlameda)
        assertEquals("No more boats today", s.answer!!.text.headline)
        val t = footTarget(s.track!!, 361f, TrackVariant.WhenBoat)
        assertTrue(t.countdown)
        assertNull(t.buoyX)
        assertNull(t.label)
        assertEquals(listOf("sfbay:2026-12-07:A7:sf-ferry-building:alameda-seaplane"), t.boats.map { it.id })
        assertEquals(t.xDock, t.boats.single().x)
        assertEquals(s.spoken, s.panelSpoken)
    }

    @Test
    fun noBoatForAnotherDayUnderNoMoreBoatsToday() {
        val t = footTarget(main("2026-12-07T21:30:00-08:00", sfToAlameda).track!!, 361f, TrackVariant.WhenBoat)
        assertTrue(t.countdown, "the pier and the drifting wave")
        assertTrue(t.boats.isEmpty())
        assertNull(t.buoyX)
    }

    @Test
    fun anExpiredTimetableRestsWithTheV3BoatAtTheBerth() {
        val s = main("2027-02-08T16:48:00-08:00")
        assertEquals(TrackMode.Rest, s.track!!.track.mode)
        assertNull(s.track!!.track.nextChange)
        val t = footTarget(s.track!!, 361f, TrackVariant.WhenBoat)
        assertFalse(t.countdown)
        assertEquals(listOf(REST_BOAT), t.boats.map { it.id })
        assertEquals(t.xDock, t.boats.single().x)
        assertNull(t.buoyX)
    }

    @Test
    fun whenBoatNeverDrawsTheNextBoatAndWoodstockDrawsItAsALaterMark() {
        // 18:55: the 7:00 is past its leave time and boarding; the 8:10 is parked at the start (Leave in 55 min).
        val s = main("2026-12-07T18:55:00-08:00")
        val track = s.track!!.track
        assertEquals(60, track.boats.first { it.role == BoatRole.Primary }.minutesToDock)
        val wb = footTarget(s.track!!, 361f, TrackVariant.WhenBoat)
        assertEquals(42f, wb.boats.first { it.look == BoatLook.Solid }.x, "parked at the text inset")
        assertTrue(wb.boats.none { it.look == BoatLook.Later })
        assertEquals("Likely boarding", wb.label)
        // A short walk (3 + 2) at 17:12: the 5:20 is boarding and yours, the 6:05 is inside the window.
        val short =
            Demo.settings.copy(
                commutes = emptyList(),
                defaultCommuteId = null,
                browse =
                    Demo.settings.browse.copy(
                        from = "sf-ferry-building",
                        to = "alameda-seaplane",
                        accessMinutes = 3,
                        marginMinutes = 2,
                    ),
            )
        val at = parseInstant("2026-12-07T17:12:00-08:00")
        val shortWalk = mainUiState(UiInputs(snap, short, emptyList(), at, tz, ClockFormat.H12), null)
        val next =
            shortWalk.track!!
                .track.boats
                .single { it.role == BoatRole.Next }
        assertEquals(id("1805"), next.sailingId)
        assertEquals(43, next.minutesToDock)
        val ws = footTarget(shortWalk.track!!, 361f, TrackVariant.Woodstock)
        assertEquals(BoatLook.Later, ws.boats.single { it.id == next.sailingId }.look)
        assertNull(ws.buoyX, "the pier is the mark when the primary boards")
        assertEquals("Likely boarding", ws.label)
        assertTrue(footTarget(shortWalk.track!!, 361f, TrackVariant.WhenBoat).boats.none { it.id == next.sailingId })
    }
}
