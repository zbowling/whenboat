package dev.whenboat.app

import dev.whenboat.app.data.WireJson
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.BOB
import dev.whenboat.app.ui.BOB_PERIOD
import dev.whenboat.app.ui.BUOY_HALO
import dev.whenboat.app.ui.BUOY_SLIDE_MS
import dev.whenboat.app.ui.BUOY_SPOT
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.BuoyMove
import dev.whenboat.app.ui.CAPTION_FADE_MS
import dev.whenboat.app.ui.CAPTION_INSET
import dev.whenboat.app.ui.CAPTION_MS
import dev.whenboat.app.ui.CAPTION_REWORD_FROM
import dev.whenboat.app.ui.CAPTION_REWORD_MS
import dev.whenboat.app.ui.DEPARTED_DRIFT
import dev.whenboat.app.ui.DRAW_ORDER
import dev.whenboat.app.ui.ENTER_FADE_MS
import dev.whenboat.app.ui.FootChange
import dev.whenboat.app.ui.FootLook
import dev.whenboat.app.ui.FootTarget
import dev.whenboat.app.ui.LATER_SCALE
import dev.whenboat.app.ui.LOOK_FADE_MS
import dev.whenboat.app.ui.LookFade
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.OUTLINE_SPEED_DASH
import dev.whenboat.app.ui.PLAN_FADE_MS
import dev.whenboat.app.ui.REDUCED_FADE_MS
import dev.whenboat.app.ui.REST_BOAT
import dev.whenboat.app.ui.ROLE_FADE_MS
import dev.whenboat.app.ui.ROW_ECHO_ALPHA
import dev.whenboat.app.ui.STEP_GLIDE_MS
import dev.whenboat.app.ui.TAP_REACH
import dev.whenboat.app.ui.TapSpot
import dev.whenboat.app.ui.TrackLayer
import dev.whenboat.app.ui.TrackUi
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WaveAt
import dev.whenboat.app.ui.WaveShape
import dev.whenboat.app.ui.XMove
import dev.whenboat.app.ui.ambientRuns
import dev.whenboat.app.ui.bobLag
import dev.whenboat.app.ui.bobScale
import dev.whenboat.app.ui.bobs
import dev.whenboat.app.ui.buoyMove
import dev.whenboat.app.ui.captionAfterTap
import dev.whenboat.app.ui.captionLeft
import dev.whenboat.app.ui.currentAt
import dev.whenboat.app.ui.departedDrift
import dev.whenboat.app.ui.drifted
import dev.whenboat.app.ui.elementCenters
import dev.whenboat.app.ui.footChange
import dev.whenboat.app.ui.footTarget
import dev.whenboat.app.ui.glyphMotion
import dev.whenboat.app.ui.layerOf
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.restTarget
import dev.whenboat.app.ui.slideBeat
import dev.whenboat.app.ui.tapped
import dev.whenboat.core.engine.CONTINUUM_BUOY_SLIDE_SECONDS
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.TRACK_BERTH_INSET
import dev.whenboat.core.engine.TRACK_DEPARTED_OUT
import dev.whenboat.core.engine.TrackBoardingGlyph
import dev.whenboat.core.engine.TrackMode
import dev.whenboat.core.engine.continuumLayout
import dev.whenboat.core.engine.continuumLookDelay
import dev.whenboat.core.engine.parseInstant
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.float
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import java.time.Duration
import java.time.Instant
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The main screen's rail (docs/design/track-continuum.md) as the app builds
 * and moves it: the engine's continuum for the shown answer turned into
 * glyphs at a width, the change from one target to the next (a mode switch
 * moves only the buoy), the tap and caption rules, the wave the boats ride,
 * and the view rules the three panels share. The engine's own rules are
 * pinned by :core TrackContinuumFixtureTest; these pin what the app adds.
 */
class TrackModelTest {
    private val tz = "America/Los_Angeles"
    private val snap = Demo.snapshot()

    private fun main(
        at: String,
        browse: BrowseRoute? = null,
        clock: ClockFormat = ClockFormat.H12,
        settings: AppSettings = Demo.settings,
    ): MainUiState = mainUiState(UiInputs(snap, settings, emptyList(), parseInstant(at), tz, clock), browse)

    private val sfToAlameda = BrowseRoute("sf-ferry-building", "alameda-seaplane")

    private fun id(hhmm: String) = "sfbay:2026-12-07:T$hhmm:sf-ferry-building:alameda-seaplane"

    private fun target(
        at: String,
        width: Float = 361f,
        browse: BrowseRoute? = null,
    ) = footTarget(assertNotNull(main(at, browse).track), width, woodstock = false)

    /** The commute model with location on, 1.4 km from the Ferry Building, in [mode]. */
    private fun located(
        mode: GettingThere,
        at: Instant = Demo.now,
    ): MainUiState {
        val settings = TripDemo.located.copy(gettingThere = mode.wire, gettingThereAsked = true)
        return mainUiState(TripDemo.inputs(at, settings = settings, spot = TripDemo.downtown), null)
    }

    // ---- The wave ----

    @Test
    fun theWaveIsTheV3PathAtPhaseZeroAndPeriodicEvery200Units() {
        assertEquals(22f, WaveShape.y(0f), 0.01f)
        assertEquals(14f, WaveShape.y(100f), 0.01f)
        assertEquals(22f, WaveShape.y(200f), 0.01f)
        assertEquals(14f, WaveShape.y(300f), 0.01f)
        for (u in listOf(-150f, 37f, 151f, 389f)) assertEquals(WaveShape.y(u), WaveShape.y(u + 200f), 0.001f)
        // Always between the crest and the trough: the lane (from y 28) is never touched.
        for (u in 0..400) assertTrue(WaveShape.y(u.toFloat()) in 13.99f..22.01f)
    }

    @Test
    fun theDriftIsOneWavelengthAMinuteTowardThePier() {
        assertEquals(WaveShape.PERIOD / 2, drifted(0f, 30f, 1f), 0.001f)
        assertEquals(0f, drifted(0f, 60f, 1f), 0.001f)
        assertEquals(37f, drifted(37f, 10f, 0f), 0.001f)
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
        assertTrue(w.tilt(45f) < 0f)
    }

    // ---- The rail at a width ----

    /** What the foot draws is the engine's layout, drawn glyphs only, with its buoy and its marks for them. */
    @Test
    fun theFootIsTheEnginesLayout() {
        val s = main("2026-12-07T16:48:00-08:00")
        val ui = assertNotNull(s.track)
        assertEquals(TrackMode.Countdown, ui.rail.mode)
        for (width in listOf(288f, 320f, 361f, 448f)) {
            val t = footTarget(ui, width, woodstock = false)
            val layout = continuumLayout(ui.rail, width.toDouble())
            val drawn = layout.glyphs.filter { it.drawn }
            assertEquals(drawn.map { it.sailingId }, t.glyphs.map { it.id }, "at $width")
            drawn.zip(t.glyphs).forEach { (g, f) ->
                assertEquals(g.x.toFloat(), f.x, 1e-4f)
                assertEquals(g.bow.toFloat(), f.bow, 1e-4f)
            }
            assertEquals(layout.buoyX?.toFloat(), t.buoyX)
            assertEquals(width - TRACK_BERTH_INSET.toFloat(), t.xBerth)
            // Exactly one solid boat, your boat, and it is the answer's.
            val solid = t.glyphs.single { it.look == FootLook.Solid }
            assertEquals(s.answer!!.primary!!.sailingId, solid.id)
            assertTrue(solid.primary)
            // Accessibility order: departure order, the buoy right after your boat, only what is drawn.
            val ids = t.marks.map { it.id }
            assertEquals(t.glyphs.map { it.id } + BUOY_SPOT, ids.filter { it != BUOY_SPOT } + BUOY_SPOT)
            assertEquals(ids.indexOf(solid.id) + 1, ids.indexOf(BUOY_SPOT))
        }
        assertEquals("Today's boats on the timetable. Their places aren't tracked.", footTarget(ui, 361f, false).groupLabel)
    }

    /** 4:48, walk 15 + 5: the 5:20 is your boat, its bow 13 minutes of rail short of the buoy, later boats as outlines. */
    @Test
    fun theGapToTheBuoyIsTheCountdown() {
        val s = main("2026-12-07T16:48:00-08:00")
        val t = target("2026-12-07T16:48:00-08:00")
        val mine = t.glyphs.single { it.primary }
        assertEquals(id("1720"), mine.id)
        val w = s.track!!.rail.windowMinutes
        val perMinute = (t.xBerth - 61f) / w
        val m = assertNotNull(s.track!!.rail.buoyMinutes)
        val buoy = assertNotNull(t.buoyX)
        // The bow reaches the float (6 dp before the buoy's center) at Leave now: today it is 12 minutes short.
        assertEquals(12 * perMinute, buoy - 6f - mine.bow, 0.01f, "W $w, M $m")
        assertTrue(t.glyphs.filter { !it.primary }.all { it.look == FootLook.Outline || it.look == FootLook.Bead })
        assertNull(t.label)
        assertEquals(s.spoken, s.panelSpoken, "no boarding: the panel says exactly the answer")
    }

    /**
     * Leave now: the bow is at its own time, which touches the buoy's float; where the buoy is
     * clamped short of the pier (288 dp here) the bow passes the float, never held back by it.
     * A second later it is dashed, in its own time place under the buoy.
     */
    @Test
    fun atLeaveNowTheBowIsAtTheFloatAndThenItKeepsItsOwnTime() {
        for (width in listOf(288f, 320f, 361f, 448f)) {
            val now = target("2026-12-07T16:59:30-08:00", width)
            val buoy = assertNotNull(now.buoyX)
            val mine = now.glyphs.single { it.primary }
            val rail = assertNotNull(main("2026-12-07T16:59:30-08:00").track).rail
            val mark = assertNotNull(rail.buoyMinutes)
            val own = now.xBerth - mark * (now.xBerth - 61f) / rail.windowMinutes
            assertEquals(own, mine.bow, 0.01f, "at $width: its own time")
            if (buoy < now.xBerth - 8f - 0.01f) assertEquals(buoy - 6f, mine.bow, 0.01f, "at $width: at the float")
            val late = target("2026-12-07T17:00:00.001-08:00", width)
            val past = late.glyphs.single { it.id == id("1720") }
            assertEquals(FootLook.Dashed, past.look, "not for you any more")
            assertEquals(1, mine.minutes - past.minutes, "one minute on: a step")
            assertEquals(FootChange.Time, footChange(now, late))
            val m = glyphMotion(FootChange.Time, mine, past, reduce = false)
            assertEquals(XMove.Glide, m.x)
            assertEquals(LookFade(0, ROLE_FADE_MS), m.look, "solid to dashed over 600 ms as the leave-by passes")
            assertEquals(LookFade(0, REDUCED_FADE_MS), glyphMotion(FootChange.Time, mine, past, reduce = true).look)
            assertEquals(XMove.Jump, glyphMotion(FootChange.Time, mine, past, reduce = true).x)
        }
    }

    @Test
    fun boardingIsSpokenInThePanelAndTheRestingLabelHasNoTime() {
        val s = main("2026-12-07T17:12:00-08:00")
        assertEquals(
            "Leave in 33 minutes. Leave work by 5:45 PM for the 6:05 PM ferry. Next option: leave at 6:40 PM. " +
                "Past your usual leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding.",
            s.panelSpoken,
        )
        val t = target("2026-12-07T17:12:00-08:00")
        assertEquals("Likely boarding", t.label)
        assertEquals(TrackBoardingGlyph.Warning, t.glyph)
        val boarding = t.glyphs.single { it.id == id("1720") }
        assertEquals(FootLook.Dashed, boarding.look)
        assertEquals(t.xBerth, boarding.bow, 0.001f, "at the berth")
        assertEquals("5:20 ferry", t.mark(boarding.id)!!.title)
        assertEquals("likely boarding", t.mark(boarding.id)!!.status)
        assertEquals(FootLook.Solid, t.glyphs.single { it.id == id("1805") }.look)
    }

    /** A boat that left sails on past the berth, under the pier, at 55 % then 32 %, drifting 10 dp out; then it is gone. */
    @Test
    fun theBoatThatLeftIsUnderThePier() {
        val before = target("2026-12-07T17:19:59-08:00")
        val left = target("2026-12-07T17:20:00-08:00")
        val g = left.glyphs.single { it.id == id("1720") }
        assertTrue(g.departed)
        assertEquals(left.xBerth + TRACK_DEPARTED_OUT.toFloat(), g.bow, 0.001f)
        assertEquals(0.55f, g.opacity, 1e-6f)
        assertEquals(TrackLayer.Departed, layerOf(g.look, g.departed))
        assertEquals("departed", left.mark(g.id)!!.status, "a boat that left can be tapped: `departed`")
        // The departure step glides it past the berth, never back across the water.
        val was = before.glyphs.single { it.id == g.id }
        assertEquals(XMove.Glide, glyphMotion(footChange(before, left), was, g, reduce = false).x)
        assertTrue(g.x > was.x)
        assertEquals(0.32f, target("2026-12-07T17:21:00-08:00").glyphs.single { it.id == g.id }.opacity, 1e-6f)
        assertTrue(target("2026-12-07T17:22:00-08:00").glyphs.none { it.id == g.id }, "gone after its 2 minutes")
        // Its drift comes from the clock: 0 at departure, 5 dp a minute on, 10 dp at the end, never more.
        val at = parseInstant("2026-12-07T17:20:00-08:00")
        assertEquals(0f, departedDrift(at, at))
        assertEquals(DEPARTED_DRIFT / 2, departedDrift(at, at.plusSeconds(60)), 1e-4f)
        assertEquals(DEPARTED_DRIFT, departedDrift(at, at.plusSeconds(600)))
        assertEquals(0f, departedDrift(at, at.minusSeconds(5)))
    }

    @Test
    fun theScreenWakesWhenBoardingStartsNotOnlyOnTheMinute() {
        val s = main("2026-12-07T17:09:59-08:00")
        assertEquals(parseInstant("2026-12-07T17:10:00-08:00"), s.nextChange)
        assertEquals(parseInstant("2026-12-07T17:10:00-08:00"), s.track!!.validUntil)
    }

    @Test
    fun theAmbientRunsOnlyWhileTheShownAnswerIsCurrent() {
        val ui = assertNotNull(main("2026-12-07T16:48:00-08:00").track)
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

    /** An answer that is no longer current draws as `rest`: the v3 boat at the berth, nothing to tap or hear. */
    @Test
    fun aStaleAnswerRestsWithNoPierNoBuoyAndNoLabel() {
        val ui = assertNotNull(main("2026-12-07T17:12:00-08:00").track)
        assertTrue(footTarget(ui, 361f, false).countdown)
        val t = restTarget(ui, 361f)
        assertFalse(t.countdown)
        assertNull(t.buoyX)
        assertNull(t.label)
        assertTrue(t.marks.isEmpty())
        val boat = t.glyphs.single()
        assertEquals(REST_BOAT, boat.id)
        assertEquals(FootLook.Solid, boat.look)
        assertEquals(t.xDock, boat.x)
    }

    @Test
    fun anExpiredTimetableRestsWithTheV3BoatAtTheBerth() {
        val s = main("2027-02-08T16:48:00-08:00")
        assertEquals(TrackMode.Rest, s.track!!.rail.mode)
        val t = target("2027-02-08T16:48:00-08:00")
        assertFalse(t.countdown)
        assertEquals(listOf(REST_BOAT), t.glyphs.map { it.id })
        assertTrue(t.marks.isEmpty())
    }

    @Test
    fun noBoatForAnotherDayUnderNoMoreBoatsToday() {
        val t = target("2026-12-07T21:30:00-08:00", browse = sfToAlameda)
        assertTrue(t.countdown, "the pier and the drifting wave")
        assertTrue(t.glyphs.isEmpty())
        assertNull(t.buoyX)
    }

    /** Woodstock: a later boat is its 70 % later-sailing mark; your boat is the one yellow boat (the role tokens). */
    @Test
    fun woodstockDrawsALaterBoatAsItsLaterMark() {
        val ui = assertNotNull(main("2026-12-07T16:48:00-08:00").track)
        val wb = footTarget(ui, 361f, woodstock = false)
        val ws = footTarget(ui, 361f, woodstock = true)
        assertEquals(wb.glyphs.map { it.id to it.x }, ws.glyphs.map { it.id to it.x }, "the same places")
        wb.glyphs.zip(ws.glyphs).forEach { (a, b) ->
            assertEquals(if (a.look == FootLook.Outline) FootLook.Later else a.look, b.look)
        }
    }

    // ---- A mode switch moves only the buoy ----

    /**
     * The rule: switching Walk, Bike, Drive and Bus or another way
     * never makes a boat appear, vanish or move. For the same instant every
     * mode draws the same sailings at the same places; only the buoy, the
     * looks, your boat and the captions differ, and the rail's key (a plan
     * change) doesn't. The lit boat alone may change size on its own bow (a
     * bead in its own place becoming your boat's hull). Checked at the demo
     * instant and across the day (every 2 min 17 s, so every second of the
     * minute comes up), at four widths, every ordered pair: zero movement.
     * A track in one mode and none in another is a boat appearing: it fails.
     */
    @Test
    fun noBoatMovesOnAModeSwitch() {
        assertNoBoatMovesOnAModeSwitch(Demo.now)
    }

    @Test
    fun noBoatMovesOnAModeSwitchAtAnyInstant() {
        val start = Instant.parse("2026-12-07T13:00:00Z")
        var at = start
        var n = 0
        var checked = 0
        while (at < start.plus(Duration.ofHours(17))) {
            if (assertNoBoatMovesOnAModeSwitch(at)) checked++
            at = at.plus(Duration.ofSeconds(2 * 60 + 17))
            n++
        }
        assertTrue(n > 400, "$n instants")
        assertTrue(checked > n / 2, "$checked of $n instants have a track")
    }

    /** False when no mode has a track at [at] (nothing to compare). */
    private fun assertNoBoatMovesOnAModeSwitch(at: Instant): Boolean {
        val modes = listOf(GettingThere.Walk, GettingThere.Bike, GettingThere.Drive, GettingThere.Other)
        val states = modes.associateWith { located(it, at) }
        if (states.values.all { it.track == null }) return false
        states.forEach { (m, s) -> assertNotNull(s.track, "$at: a track in some modes but not by $m") }
        val keys = states.values.map { assertNotNull(it.track).railKey }.toSet()
        assertEquals(1, keys.size, "one rail in every mode: $keys")
        assertEquals(
            1,
            states.values
                .map { it.track!!.rail.windowMinutes }
                .toSet()
                .size,
            "W is the slowest mode's, so nothing rescales",
        )
        for (width in listOf(288f, 320f, 361f, 448f)) {
            val feet = states.mapValues { (_, s) -> footTarget(s.track!!, width, woodstock = false) }
            for ((a, from) in feet) {
                feet.filterKeys { it != a }.forEach { (b, to) -> assertOnlyTheBuoyMoves("$at $a → $b at $width", from, to) }
            }
        }
        return true
    }

    private fun assertOnlyTheBuoyMoves(
        what: String,
        from: FootTarget,
        to: FootTarget,
    ) {
        val lit = (from.glyphs + to.glyphs).filter { it.primary }.map { it.id }.toSet()
        assertEquals(
            from.glyphs.map { it.id }.toSet() - lit,
            to.glyphs.map { it.id }.toSet() - lit,
            "$what: the same boats",
        )
        val change = footChange(from, to)
        assertTrue(change == FootChange.Slide || change == FootChange.Time, "$what: $change")
        val beat = slideBeat(from, to)
        for (g in to.glyphs) {
            val was = from.glyphs.singleOrNull { it.id == g.id } ?: continue
            val m = glyphMotion(change, was, g, reduce = false, beat)
            // Zero movement: the same bow and minutes for every boat.
            assertEquals(was.bow, g.bow, "$what: ${g.id} bow")
            assertEquals(was.minutes, g.minutes, "$what: ${g.id} minutes")
            if (g.id in lit) {
                // Only your boat (old or new) may change size on its own bow.
                assertTrue(m.x == XMove.Stay || m.x == XMove.Jump, "$what: ${g.id} ${m.x}")
            } else {
                assertEquals(XMove.Stay, m.x, "$what: ${g.id}")
                assertEquals(was.x, g.x, "$what: ${g.id} x")
            }
        }
    }

    /** The buoy slides; each boat it crosses changes its look as it passes, the lit boats together in one beat. */
    @Test
    fun theLightHopsInOneBeat() {
        val walk = footTarget(located(GettingThere.Walk).track!!, 361f, false)
        val drive = footTarget(located(GettingThere.Drive).track!!, 361f, false)
        val from = assertNotNull(drive.buoyX)
        val to = assertNotNull(walk.buoyX)
        assertNotEquals(from, to, "the buoys differ")
        assertEquals(FootChange.Slide, footChange(drive, walk))
        assertEquals(BuoyMove.Slide, buoyMove(FootChange.Slide, from, to, reduce = false))
        assertEquals(
            BuoyMove.FadeIn,
            buoyMove(FootChange.Slide, from, to, reduce = true),
            "Remove animations: it fades in at its new place",
        )
        val beat = assertNotNull(slideBeat(drive, walk))
        assertTrue(beat.hopSeconds in 0.0..CONTINUUM_BUOY_SLIDE_SECONDS)
        for (g in walk.glyphs) {
            val was = drive.glyphs.single { it.id == g.id }
            val m = glyphMotion(FootChange.Slide, was, g, reduce = false, beat)
            val look = m.look ?: continue
            assertEquals(LOOK_FADE_MS, look.ms)
            val lit = was.look == FootLook.Solid || g.look == FootLook.Solid
            val expect =
                if (lit) beat.hopSeconds else continuumLookDelay(from.toDouble(), to.toDouble(), g.bow.toDouble()) ?: beat.hopSeconds
            assertEquals((expect * 1000).roundToInt(), look.delayMs, g.id)
            assertEquals(LookFade(0, REDUCED_FADE_MS), glyphMotion(FootChange.Slide, was, g, reduce = true, beat).look)
        }
        // The old and new lit boats change in the same beat.
        val oldLit = drive.glyphs.single { it.primary }
        val newLit = walk.glyphs.single { it.primary }
        if (oldLit.id != newLit.id) {
            val a = glyphMotion(FootChange.Slide, oldLit, walk.glyphs.single { it.id == oldLit.id }, false, beat).look
            val b = glyphMotion(FootChange.Slide, drive.glyphs.single { it.id == newLit.id }, newLit, false, beat).look
            assertEquals(a?.delayMs, b?.delayMs)
        }
    }

    /**
     * The lane is sized for every caption this plan can show: the boat
     * captions, every buoy the plan can show (the engine's
     * buoyCaptionWidest, so a line window or a two-digit estimate never grows
     * the lane on a minute step), and the buoy's in every offered mode (a
     * mode not estimated from here yet with its usual time).
     */
    @Test
    fun theLaneHoldsTheBuoyCaptionOfEveryOfferedMode() {
        val walk = located(GettingThere.Walk).track!!
        val buoys = walk.laneCaptions.filter { it.title == "Leave by 12:58" }.map { it.status }
        assertTrue(buoys.any { it.startsWith("Walk ") }, "$buoys")
        assertTrue(buoys.any { it.contains("to the terminal") }, "$buoys")
        assertTrue(buoys.size >= 4, "one for each offered mode with a buoy: $buoys")
        assertTrue(walk.laneCaptions.containsAll(walk.rail.captionWidest))
        for (way in listOf("Walk 88 min", "Bike 88 min", "Drive 88 min", "88 min to the terminal")) {
            assertTrue(buoys.any { it.startsWith(way) }, "$way: $buoys")
        }
        // Browsing (no picker): the engine's boat captions, every buoy the plan can show and this plan's buoy.
        val browsing = main("2026-12-07T16:48:00-08:00").track!!
        assertEquals(browsing.rail.captionWidest.size + 4 + 1, browsing.laneCaptions.size)
    }

    /** A new width is a relayout; another pair or a plan change cross-fades the whole rail; a minute is the clock. */
    @Test
    fun theKindsOfChange() {
        val ui = main("2026-12-07T16:48:00-08:00").track!!
        val a = footTarget(main("2026-12-07T16:47:00-08:00").track!!, 358f, false)
        val b = footTarget(ui, 358f, false)
        assertEquals(FootChange.Time, footChange(a, b))
        assertEquals(FootChange.Place, footChange(b, footTarget(ui, 448f, false)))
        val plan: TrackUi = ui.copy(railKey = ui.railKey + "x")
        assertEquals(FootChange.Swap, footChange(b, footTarget(plan, 358f, false)))
        assertEquals(FootChange.Swap, footChange(b, restTarget(ui, 358f)))
        // One minute glides 1.2 s; more than one (back from the background) cross-fades in place; a swap cross-fades.
        val one = a.glyphs.single { it.primary }
        val next = b.glyphs.single { it.id == one.id }
        assertEquals(XMove.Glide, glyphMotion(FootChange.Time, one, next, false).x)
        val two = footTarget(main("2026-12-07T16:46:00-08:00").track!!, 358f, false).glyphs.single { it.id == one.id }
        assertEquals(XMove.CatchUp, glyphMotion(FootChange.Time, two, next, false).x)
        assertEquals(XMove.CatchUp, glyphMotion(FootChange.Swap, two, next, false).x)
        assertEquals(XMove.Jump, glyphMotion(FootChange.Place, two, next, false).x)
        assertEquals(XMove.Stay, glyphMotion(FootChange.Slide, next, next, false).x)
    }

    // ---- The tap and the caption ----

    @Test
    fun aTapGoesToTheNearestGlyphWithin36Dp() {
        val spots = listOf(TapSpot("a", 100f), TapSpot(BUOY_SPOT, 150f), TapSpot("b", 160f))
        assertEquals("a", tapped(100f, spots))
        assertEquals("a", tapped(64f, spots), "36 dp along the rail")
        assertNull(tapped(63.5f, spots))
        assertNull(tapped(30f, spots), "open water")
        assertEquals(BUOY_SPOT, tapped(152f, spots))
        assertEquals("b", tapped(156f, spots), "nearer the boat")
        assertNull(tapped(100f, emptyList()))
        // A second tap on the same glyph dismisses; another replaces; open water dismisses.
        assertEquals("a", captionAfterTap(null, "a"))
        assertNull(captionAfterTap("a", "a"))
        assertEquals("b", captionAfterTap("a", "b"))
        assertNull(captionAfterTap("a", null))
        // Centred under its glyph, clamped 16 dp in from the sides.
        assertEquals(150f, captionLeft(200f, 100f, 361f))
        assertEquals(CAPTION_INSET, captionLeft(20f, 100f, 361f))
        assertEquals(361f - CAPTION_INSET - 100f, captionLeft(350f, 100f, 361f))
    }

    /** The accessibility elements: on their glyphs, 48 dp apart at least, inside the foot. */
    @Test
    fun theElementsNeverCoverEachOther() {
        assertEquals(listOf(100f, 200f), elementCenters(listOf(100f, 200f), 361f), "far apart: on their glyphs")
        val near = elementCenters(listOf(200f, 180f, 230f), 361f)
        val sorted = near.sorted()
        sorted.zipWithNext().forEach { (a, b) -> assertTrue(b - a >= 48f - 1e-3f, "$near") }
        assertEquals(24f, elementCenters(listOf(16f), 361f).single(), "the bead at the rail's start: inside the foot")
        assertEquals(361f - 24f, elementCenters(listOf(355f), 361f).single())
        val crowdedRight = elementCenters(listOf(340f, 330f, 300f), 361f)
        assertTrue(crowdedRight.all { it in 24f..337f }, "$crowdedRight")
        crowdedRight.sorted().zipWithNext().forEach { (a, b) -> assertTrue(b - a >= 48f - 1e-3f) }
        assertTrue(elementCenters(emptyList(), 361f).isEmpty())
    }

    // ---- The shared view rules ----

    /**
     * The view rules the three panels share: continuum.json `motion` (the draw
     * order and every timing), and track/cases.json `motion` for the bob, its
     * lag and scale. Apple's and the web's twins read the same.
     */
    @Test
    fun theSharedViewRulesAreTheFixtures() {
        val motion = WireJson.parseToJsonElement(TestFixtures.text("track/continuum.json")).jsonObject["motion"]!!.jsonObject

        fun ms(key: String) = (motion[key]!!.jsonPrimitive.float * 1000).roundToInt()

        fun number(key: String) = motion[key]!!.jsonPrimitive.float
        assertEquals(motion["drawOrder"]!!.jsonArray.map { it.jsonPrimitive.content }, DRAW_ORDER.map { it.wire })
        assertEquals(ms("BUOY_SLIDE_SECONDS"), BUOY_SLIDE_MS)
        assertEquals(ms("LOOK_FADE_SECONDS"), LOOK_FADE_MS)
        assertEquals(ms("REDUCED_FADE_SECONDS"), REDUCED_FADE_MS)
        assertEquals(ms("ROLE_FADE_SECONDS"), ROLE_FADE_MS)
        assertEquals(ms("STEP_GLIDE_SECONDS"), STEP_GLIDE_MS)
        assertEquals(ms("ENTER_FADE_SECONDS"), ENTER_FADE_MS)
        assertEquals(ms("PLAN_FADE_SECONDS"), PLAN_FADE_MS)
        assertEquals(ms("CAPTION_SECONDS").toLong(), CAPTION_MS)
        assertEquals(ms("CAPTION_FADE_SECONDS"), CAPTION_FADE_MS)
        assertEquals(ms("CAPTION_REWORD_SECONDS"), CAPTION_REWORD_MS)
        assertEquals(number("CAPTION_REWORD_FROM"), CAPTION_REWORD_FROM)
        assertEquals(number("DEPARTED_DRIFT_POINTS"), DEPARTED_DRIFT)
        assertEquals(number("TAP_REACH_POINTS"), TAP_REACH)
        assertEquals(number("CAPTION_INSET_POINTS"), CAPTION_INSET)
        assertEquals(number("BUOY_HALO_POINTS"), BUOY_HALO)
        assertEquals(number("ROW_ECHO_OPACITY"), ROW_ECHO_ALPHA)

        val bob = WireJson.parseToJsonElement(TestFixtures.text("track/cases.json")).jsonObject["motion"]!!.jsonObject

        fun bobNumber(key: String) = bob[key]!!.jsonPrimitive.float
        assertEquals(bobNumber("BOB_POINTS"), BOB)
        assertEquals(bobNumber("BOB_PERIOD_SECONDS"), BOB_PERIOD)
        assertEquals(bobNumber("LATER_MARK_SCALE"), LATER_SCALE)
        assertEquals(bob["OUTLINE_SPEED_DASH"]!!.jsonPrimitive.boolean, OUTLINE_SPEED_DASH)
        val lag = bob["BOB_LAG_SECONDS"]!!.jsonObject
        assertEquals(lag["primary"]!!.jsonPrimitive.float, bobLag(FootLook.Solid))
        assertEquals(lag["pastLeave"]!!.jsonPrimitive.float, bobLag(FootLook.Dashed))
        assertEquals(lag["next"]!!.jsonPrimitive.float, bobLag(FootLook.Later))
        assertEquals(0.85f, bobScale(0.5f), 1e-6f)
        assertFalse(bobs(FootLook.Bead))
        assertFalse(bobs(FootLook.Ring))
    }

    /** The buoy is drawn in front of missed and departed boats, behind later boats and yours; the pier over the departed boat. */
    @Test
    fun theDrawOrder() {
        fun at(layer: TrackLayer) = DRAW_ORDER.indexOf(layer)
        assertTrue(at(layerOf(FootLook.Dashed, false)) < at(TrackLayer.Buoy))
        assertTrue(at(layerOf(FootLook.Ring, false)) < at(TrackLayer.Buoy))
        assertTrue(at(layerOf(FootLook.Dashed, true)) < at(TrackLayer.Buoy))
        assertTrue(at(layerOf(FootLook.Dashed, true)) < at(TrackLayer.Pier))
        assertTrue(at(TrackLayer.Buoy) < at(layerOf(FootLook.Outline, false)))
        assertTrue(at(TrackLayer.Buoy) < at(layerOf(FootLook.Bead, false)))
        assertTrue(at(layerOf(FootLook.Outline, false)) < at(layerOf(FootLook.Solid, false)))
        assertEquals(TrackLayer.Later, layerOf(FootLook.Later, false))
    }
}
