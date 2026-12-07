package dev.whenboat.app

import dev.whenboat.app.data.WireJson
import dev.whenboat.app.ui.BOB_PERIOD
import dev.whenboat.app.ui.BUOY_SPOT
import dev.whenboat.app.ui.BoatLook
import dev.whenboat.app.ui.FootLinger
import dev.whenboat.app.ui.LINGER_DRIFT
import dev.whenboat.app.ui.LINGER_DRIFT_SECONDS
import dev.whenboat.app.ui.LINGER_FADE
import dev.whenboat.app.ui.LINGER_HIDDEN_FADE_MS
import dev.whenboat.app.ui.LINGER_OPACITY
import dev.whenboat.app.ui.LINGER_TURN
import dev.whenboat.app.ui.Leaving
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.SPLASH_ALERT_QUIET_MS
import dev.whenboat.app.ui.SPLASH_GAIN
import dev.whenboat.app.ui.SPLASH_MIN_INTERVAL_MS
import dev.whenboat.app.ui.SplashGate
import dev.whenboat.app.ui.TAP_ATTACK
import dev.whenboat.app.ui.TAP_BOB_RATE
import dev.whenboat.app.ui.TAP_EASE
import dev.whenboat.app.ui.TAP_HOLD
import dev.whenboat.app.ui.TAP_ROCK_DEGREES
import dev.whenboat.app.ui.TAP_ROCK_PERIOD
import dev.whenboat.app.ui.TAP_TARGET
import dev.whenboat.app.ui.TapSpot
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.Wobble
import dev.whenboat.app.ui.bobOf
import dev.whenboat.app.ui.footLinger
import dev.whenboat.app.ui.footTarget
import dev.whenboat.app.ui.leaving
import dev.whenboat.app.ui.lingerPose
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.restTarget
import dev.whenboat.app.ui.splashAllowed
import dev.whenboat.app.ui.tapArea
import dev.whenboat.app.ui.tapEnvelope
import dev.whenboat.app.ui.tapped
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.TRACK_LINGER_MINUTES
import dev.whenboat.core.engine.TRACK_OVERLAP
import dev.whenboat.core.engine.TRACK_PASS_GAP
import dev.whenboat.core.engine.TrackVariant
import dev.whenboat.core.engine.parseInstant
import kotlinx.serialization.json.float
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import java.io.File
import java.time.Duration
import kotlin.math.abs
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The track's playful touches (DRAFT motion spec §17) as the app builds them:
 * the tap's wobble and its targets, when the splash may sound, and the boat
 * that left, lingering turned away and gone after its window. The engine's
 * `departing` is pinned by :core TrackFixtureTest; these pin what the view
 * adds. The demo evening: the 5:20 sails, the 6:05 is next (walk 15 + 5).
 */
class TrackPlayfulTest {
    private val tz = "America/Los_Angeles"
    private val snap = Demo.snapshot()

    private fun main(at: String): MainUiState =
        mainUiState(UiInputs(snap, Demo.settings, emptyList(), parseInstant(at), tz, ClockFormat.H12), null)

    private fun target(
        at: String,
        width: Float = WIDTH,
    ) = footTarget(assertNotNull(main(at).track), width, TrackVariant.WhenBoat)

    private val departed = parseInstant("2026-12-07T17:20:00-08:00")
    private val until = parseInstant("2026-12-07T17:22:00-08:00")

    // ---- The numbers ----

    /** The view's numbers are the fixtures' `motion.playful`, the same ones Apple reads. */
    @Test
    fun thePlayfulNumbersAreTheFixtures() {
        val playful =
            WireJson
                .parseToJsonElement(TestFixtures.text("track/cases.json"))
                .jsonObject["motion"]!!
                .jsonObject["playful"]!!
                .jsonObject

        fun number(key: String) = playful[key]!!.jsonPrimitive.float
        assertEquals(number("TAP_BOB_RATE"), TAP_BOB_RATE)
        assertEquals(number("TAP_ROCK_DEGREES"), TAP_ROCK_DEGREES)
        assertEquals(number("TAP_ROCK_PERIOD_SECONDS"), TAP_ROCK_PERIOD)
        assertEquals(number("TAP_HOLD_SECONDS"), TAP_HOLD)
        assertEquals(number("TAP_EASE_SECONDS"), TAP_EASE)
        assertEquals(number("TAP_TARGET_POINTS"), TAP_TARGET)
        assertEquals(number("SPLASH_MIN_INTERVAL_SECONDS") * 1000, SPLASH_MIN_INTERVAL_MS.toFloat())
        assertEquals(number("SPLASH_GAIN"), SPLASH_GAIN)
        assertEquals(number("SPLASH_ALERT_QUIET_SECONDS") * 1000, SPLASH_ALERT_QUIET_MS.toFloat())
        assertEquals(number("LINGER_TURN_SECONDS") * 1000, LINGER_TURN.toMillis().toFloat())
        assertEquals(number("LINGER_DRIFT_POINTS"), LINGER_DRIFT)
        assertEquals(number("LINGER_FADE_SECONDS"), LINGER_FADE.seconds.toFloat())
        assertEquals(number("TAP_ATTACK_SECONDS"), TAP_ATTACK)
        assertEquals(number("LINGER_DRIFT_SECONDS"), LINGER_DRIFT_SECONDS)
        assertEquals(number("LINGER_OPACITY"), LINGER_OPACITY)
        assertEquals(number("LINGER_HIDDEN_FADE_SECONDS") * 1000, LINGER_HIDDEN_FADE_MS.toFloat())
        // The fixtures' hand-worked poses: how far out and how dim, by the seconds since it left.
        val l = FootLinger("s", departed, until, 289f, LINGER_DRIFT)
        val poses = playful["lingerPoses"]!!.jsonArray
        assertTrue(poses.size >= 7)
        for (p in poses) {
            val seconds = p.jsonObject["seconds"]!!.jsonPrimitive.float
            val pose = assertNotNull(lingerPose(l, departed.plusMillis((seconds * 1000).toLong()), false))
            assertEquals(p.jsonObject["out"]!!.jsonPrimitive.float, 289f - pose.x, 0.005f, "$seconds s")
            assertEquals(p.jsonObject["opacity"]!!.jsonPrimitive.float, pose.alpha, 1e-5f, "$seconds s")
        }
    }

    // ---- The tap ----

    @Test
    fun theWobbleHoldsThenEasesBackInTwoSeconds() {
        assertEquals(0f, tapEnvelope(0f), "it rises from rest")
        assertEquals(0.5f, tapEnvelope(TAP_ATTACK / 2), 1e-5f)
        assertEquals(1f, tapEnvelope(TAP_ATTACK))
        assertEquals(1f, tapEnvelope(TAP_HOLD))
        assertEquals(0.25f, tapEnvelope(TAP_HOLD + TAP_EASE / 2), 1e-5f)
        assertEquals(0f, tapEnvelope(TAP_HOLD + TAP_EASE))
        assertEquals(0f, tapEnvelope(60f))
        val w = Wobble()
        assertFalse(w.active, "nothing wobbles until it is tapped")
        assertEquals(0f, w.rock, 0f)
        w.tap()
        assertTrue(w.active)
        assertEquals(0f, w.rock, 0f, "it starts from the pose it has: no jump")
        w.advance(TAP_ROCK_PERIOD / 4)
        assertEquals(TAP_ROCK_DEGREES, w.rock, 1e-3f)
        w.advance(TAP_HOLD + TAP_EASE)
        assertFalse(w.active, "it ends by itself")
        assertEquals(0f, w.rock, 0f)
    }

    /** Another tap restarts the 2 s from the current pose: nothing queues, nothing grows, nothing jumps. */
    @Test
    fun aTapRestartsTheWobble() {
        val w = Wobble()
        w.tap()
        w.advance(1.7f)
        assertTrue(w.envelope < 1f, "easing back")
        val rockT = w.rockT
        val ahead = w.ahead
        w.tap()
        assertEquals(0f, w.age, "the 2 s start again")
        assertEquals(rockT, w.rockT, "the rock carries on where it is")
        assertEquals(ahead, w.ahead, "and so does the bob")
        // 1.7 s in it had eased to ((2 − 1.7) / 0.6)² = 0.25: it rises from there, never snapping to 1 or 0.
        assertEquals(0.25f, w.envelope, 1e-4f, "and so does its strength: no jump")
        w.advance(TAP_ATTACK / 2)
        assertEquals(0.625f, w.envelope, 1e-4f)
        w.advance(TAP_ATTACK / 2)
        assertEquals(1f, w.envelope, 1e-4f)
        w.advance(1.75f)
        assertTrue(w.active, "still wobbling 3.6 s after the first tap")
        w.advance(0.2f)
        assertFalse(w.active)
        // Ten quick taps are one long wobble, never a bigger one.
        repeat(10) {
            w.tap()
            w.advance(0.1f)
            assertTrue(abs(w.rock) <= TAP_ROCK_DEGREES + 1e-4f)
            assertTrue(w.envelope <= 1f)
        }
    }

    /**
     * With the ambient running the tapped boat's bob runs 2.5× faster, in
     * phase at the start; with it off the tap still bobs, from rest.
     */
    @Test
    fun theTappedBobRunsFasterAndIsContinuous() {
        val w = Wobble()
        val before = bobOf(1f, 3f, 0f, w)
        w.tap()
        assertEquals(before, bobOf(1f, 3f, 0f, w), "no jump at the tap")
        w.advance(1f)
        // One second on: the ambient's clock moved 1 s and the tapped boat's 2.5 s, less the 0.15 s rise
        // (half strength on average): 1 + 1.5 × (1 − 0.075).
        assertEquals(bobOf(1f, 4f + (TAP_BOB_RATE - 1f) * (1f - TAP_ATTACK / 2), 0f, null), bobOf(1f, 4f, 0f, w), 1e-4f)
        assertEquals(tapArea(1f), 1f - TAP_ATTACK / 2, 1e-5f)
        assertEquals(tapArea(60f), TAP_HOLD - TAP_ATTACK / 2 + TAP_EASE / 3, 1e-5f)
        // Wave motion off (k 0), or the buoy: no bob at rest, the tap's own from zero.
        val still = Wobble()
        assertEquals(0f, bobOf(0f, 3f, 0f, still), 0f)
        still.tap()
        assertEquals(0f, bobOf(0f, 3f, 0f, still), 0f, "from rest")
        still.advance(BOB_PERIOD / TAP_BOB_RATE / 4)
        assertEquals(1f, bobOf(0f, 3f, 0f, still), 1e-3f)
        still.advance(TAP_HOLD + TAP_EASE)
        assertEquals(0f, bobOf(0f, 3f, 0f, still), 0f)
    }

    /** 44 dp squares centered on the glyphs; the nearer center wins an overlap; a tap that hits nothing does nothing. */
    @Test
    fun theTapTargets() {
        val boat = TapSpot("boat", 200f, 20f)
        val buoy = TapSpot(BUOY_SPOT, 177f, 24f)
        val spots = listOf(boat, buoy)
        assertEquals("boat", tapped(200f, 20f, spots))
        assertEquals("boat", tapped(222f, 42f, spots), "the square's corner")
        assertNull(tapped(222.5f, 20f, spots))
        assertEquals(BUOY_SPOT, tapped(156f, 24f, spots))
        assertEquals(BUOY_SPOT, tapped(187f, 22f, spots), "inside both: nearer the buoy")
        assertEquals("boat", tapped(190f, 22f, spots), "inside both: nearer the boat")
        assertNull(tapped(100f, 20f, spots))
        assertNull(tapped(200f, 20f, emptyList()))
    }

    // ---- The splash ----

    /** The existing sound setting gates it: `Quiet alert` means no splash. No new setting. */
    @Test
    fun theSplashFollowsTheSoundSettingTheRingerAndItsOwnPace() {
        assertTrue(splashAllowed(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false, sinceSplashMs = null, sinceAlertMs = null))
        assertFalse(
            splashAllowed(ReminderSound.Quiet, ringerNormal = true, doNotDisturb = false, sinceSplashMs = null, sinceAlertMs = null),
        )
        assertFalse(
            splashAllowed(ReminderSound.Horn, ringerNormal = false, doNotDisturb = false, sinceSplashMs = null, sinceAlertMs = null),
        )
        assertFalse(splashAllowed(ReminderSound.Horn, ringerNormal = true, doNotDisturb = true, sinceSplashMs = null, sinceAlertMs = null))
        assertFalse(splashAllowed(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false, sinceSplashMs = 999, sinceAlertMs = null))
        assertTrue(splashAllowed(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false, sinceSplashMs = 1000, sinceAlertMs = null))
        assertFalse(splashAllowed(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false, sinceSplashMs = null, sinceAlertMs = 2999))
        assertTrue(splashAllowed(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false, sinceSplashMs = null, sinceAlertMs = 3000))
    }

    @Test
    fun theGateCountsOnlySplashesThatPlayed() {
        var ms = 10_000L
        val gate = SplashGate { ms }
        assertTrue(gate.take(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false))
        ms += 400
        assertFalse(gate.take(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false), "at most one a second")
        ms += 600
        assertTrue(gate.take(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false))
        // A silent tap doesn't push the next one back.
        ms += 1000
        assertFalse(gate.take(ReminderSound.Quiet, ringerNormal = true, doNotDisturb = false))
        assertTrue(gate.take(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false))
        // A leave alert just sounded: quiet for 3 s.
        ms += 5000
        gate.alertSounded()
        ms += 2999
        assertFalse(gate.take(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false))
        ms += 1
        assertTrue(gate.take(ReminderSound.Horn, ringerNormal = true, doNotDisturb = false))
    }

    /** The shipped sound is the brand master (`make assets` copies it), and it is short: at most 0.25 s. */
    @Test
    fun theSplashAssetIsTheBrandMaster() {
        val shipped = File(System.getProperty("user.dir"), "src/main/res/raw/whenboat_splash.wav").readBytes()
        val master = File(TestFixtures.dir, "../../web/brand/splash/splash.wav").readBytes()
        assertTrue(shipped.contentEquals(master), "run make assets")
        // 44-byte header, 44.1 kHz mono 16-bit.
        val seconds = (shipped.size - WAV_HEADER) / 2 / SAMPLE_RATE
        assertTrue(seconds <= 0.25f, "$seconds s")
    }

    // ---- The lingering boat ----

    /** For 2 minutes after the 5:20 sails it lingers; the next boat is the one the number is for, exactly as without it. */
    @Test
    fun theBoatThatLeftLingersAndTheNextBoatIsNeverDelayed() {
        assertNull(target("2026-12-07T17:19:59-08:00").linger, "not before it departs")
        val t = target("2026-12-07T17:21:00-08:00")
        val l = assertNotNull(t.linger)
        assertEquals("sfbay:2026-12-07:T1720:sf-ferry-building:alameda-seaplane", l.id)
        assertEquals(departed, l.departedAt)
        assertEquals(until, l.lingerUntil)
        assertEquals(Duration.ofMinutes(TRACK_LINGER_MINUTES.toLong()), Duration.between(l.departedAt, l.lingerUntil))
        assertEquals(t.xDock, l.xDock)
        // It is never one of the boats: no look, no label, not a tap target, and the 6:05 is the solid boat.
        assertTrue(t.boats.none { it.id == l.id })
        assertNull(t.label)
        assertEquals(BoatLook.Solid, t.boats.single().look)
        val ui = assertNotNull(main("2026-12-07T17:21:00-08:00").track)
        val without = footTarget(ui.copy(track = ui.track.copy(departing = emptyList())), WIDTH, TrackVariant.WhenBoat)
        assertEquals(
            without,
            t.copy(linger = null, departing = emptySet()),
            "the boats, the buoy and the label are what they were without it",
        )
        assertEquals("Leave in 24 min", main("2026-12-07T17:21:00-08:00").answer?.text?.headline)
        // Gone after the window, and never at rest.
        assertNull(target("2026-12-07T17:22:00-08:00").linger)
        assertNull(target("2026-12-07T17:23:00-08:00").linger)
        assertNull(restTarget(assertNotNull(main("2026-12-07T17:21:00-08:00").track), WIDTH).linger)
    }

    /**
     * It pulls out to open water at once, away from the pier, never toward it, and never nearer than 27 dp to
     * the buoy: seven eighths of the way within 2 s, all of it by 4 s.
     */
    @Test
    fun itDriftsAwayFromThePierAndKeepsClearOfTheBuoy() {
        for (width in listOf(288f, 308f, 345f, 361f, 448f)) {
            val t = target("2026-12-07T17:21:00-08:00", width)
            val l = assertNotNull(t.linger, "at $width")
            assertTrue(l.drift in 0f..LINGER_DRIFT, "at $width")
            val buoy = t.buoyX
            if (buoy != null) assertTrue(l.xDock - l.drift >= buoy + TRACK_PASS_GAP.toFloat() - 1e-3f, "clear of the buoy at $width")
            val start = assertNotNull(lingerPose(l, departed, false))
            assertEquals(l.xDock, start.x, "it starts at the berth")
            var last = start.x
            for (s in 1 until 120) {
                val p = assertNotNull(lingerPose(l, departed.plusSeconds(s.toLong()), false))
                assertTrue(p.x <= last && p.x >= l.xDock - l.drift - 1e-3f, "away from the pier, $s s at $width")
                last = p.x
            }
            assertEquals(l.drift * 0.875f, l.xDock - assertNotNull(lingerPose(l, departed.plusSeconds(2), false)).x, 1e-3f, "2 s at $width")
            assertEquals(l.drift, l.xDock - assertNotNull(lingerPose(l, departed.plusSeconds(4), false)).x, 1e-3f, "4 s at $width")
            // No drawn boat is ever within 44 dp of where it goes.
            assertTrue(t.boats.all { it.x <= l.xDock - l.drift - TRACK_OVERLAP.toFloat() || it.x >= l.xDock + TRACK_OVERLAP.toFloat() })
        }
    }

    /**
     * It turns in over 0.6 s, is never drawn above 55 % (a boat that has left never looks like one in port),
     * fades over its last minute, and is gone at lingerUntil: wherever the clock puts it.
     */
    @Test
    fun itTurnsFadesAndIsGoneAfterItsWindow() {
        val l = FootLinger("s", departed, until, 289f, LINGER_DRIFT)
        assertNull(lingerPose(l, departed.minusMillis(1), false))
        assertEquals(0f, assertNotNull(lingerPose(l, departed, false)).turn)
        assertEquals(0.5f, assertNotNull(lingerPose(l, departed.plusMillis(300), false)).turn, 1e-4f)
        val soon = assertNotNull(lingerPose(l, departed.plusSeconds(5), false))
        assertEquals(1f, soon.turn)
        assertEquals(0.55f, soon.alpha)
        assertEquals(289f - LINGER_DRIFT, soon.x, 1e-3f, "open water between it and the pier within seconds")
        val minute = assertNotNull(lingerPose(l, departed.plusSeconds(60), false))
        assertEquals(0.55f, minute.alpha, "the fade starts here")
        assertEquals(289f - LINGER_DRIFT, minute.x, 1e-3f)
        assertEquals(0.275f, assertNotNull(lingerPose(l, until.minusSeconds(30), false)).alpha, 1e-4f)
        assertEquals(0.1375f, assertNotNull(lingerPose(l, until.minusSeconds(15), false)).alpha, 1e-4f)
        assertTrue(assertNotNull(lingerPose(l, until.minusMillis(1), false)).alpha < 0.001f)
        for (ms in 0L until 120_000L step 250L) {
            assertTrue(assertNotNull(lingerPose(l, departed.plusMillis(ms), false)).alpha <= LINGER_OPACITY, "$ms ms")
        }
        assertNull(lingerPose(l, until, false), "gone at lingerUntil")
        assertNull(lingerPose(l, until.plusSeconds(600), false), "back from the background later: simply not there")
    }

    /** Remove animations: no turn, no drift, no fade. It stands at its full drift, dimmed, and is gone at once. */
    @Test
    fun underRemoveAnimationsItStandsStillThenIsGone() {
        val l = FootLinger("s", departed, until, 289f, 7f)
        for (s in listOf(0L, 1L, 60L, 110L, 119L)) {
            val p = assertNotNull(lingerPose(l, departed.plusSeconds(s), true))
            assertEquals(282f, p.x)
            assertEquals(LINGER_OPACITY, p.alpha)
            assertEquals(1f, p.turn)
        }
        assertNull(lingerPose(l, until, true))
    }

    /** The lowest priority: with the next boat in at the berth beside it, it isn't drawn at all. */
    @Test
    fun itIsNotDrawnBesideTheNextBoatIn() {
        // 7:00 has just sailed; the 8:10 is far out: it lingers.
        assertNotNull(target("2026-12-07T19:01:00-08:00").linger)
        val t = target("2026-12-07T17:21:00-08:00")
        val l = assertNotNull(t.linger)
        // The same track with a boat at the berth: within 44 dp anywhere on its way.
        val track = assertNotNull(main("2026-12-07T17:21:00-08:00").track).track
        val docked = t.boats.single().copy(x = t.xDock)
        assertNull(footLinger(track, listOf(docked), t.buoyX, t.xDock))
        val near = docked.copy(x = l.xDock - l.drift - TRACK_OVERLAP.toFloat() + 1f)
        assertNull(footLinger(track, listOf(near), t.buoyX, t.xDock))
    }

    /**
     * How the boat that left goes (the fixtures' `linger-beside-the-next-boat-in`: no outline is drawn
     * beside the next boat in). It turns into the outline at its departure; with none drawn for it, or
     * found later, it fades where it is. Nothing the timetable has on `departing` ever sails off toward
     * the pier, the same as Apple's `TrackScene.leave`.
     */
    @Test
    fun aDepartedBoatNeverSailsOff() {
        val t = target("2026-12-07T17:20:00-08:00")
        val id = assertNotNull(t.linger).id
        assertEquals(setOf(id), t.departing)
        assertEquals(Leaving.Turn, leaving(id, departed, t, swap = false))
        // The next boat in beside the berth: no outline, so it fades in place.
        val beside = t.copy(linger = null)
        assertEquals(Leaving.Departed, leaving(id, departed, beside, swap = false))
        // Back from the background a minute on: no replay of the turn.
        val later = target("2026-12-07T17:21:00-08:00")
        assertEquals(Leaving.Departed, leaving(id, departed, later, swap = false))
        // After its window (back from the background): it left the board long ago.
        assertEquals(Leaving.Board, leaving(id, departed, target("2026-12-07T17:23:00-08:00"), swap = false))
        // A flip or another route cross-fades everything.
        assertEquals(Leaving.Swap, leaving(id, departed, t, swap = true))
        // The old sail-off is left only for a track with no `departing` for a boat that just left.
        assertEquals(Leaving.SailOff, leaving(id, departed, t.copy(linger = null, departing = emptySet()), swap = false))
        // Cancelled while still in port: it left the board.
        val before = target("2026-12-07T17:19:00-08:00")
        assertEquals(Leaving.Board, leaving(id, departed, before.copy(boats = emptyList()), swap = false))
    }

    private companion object {
        const val WIDTH = 345f
        const val WAV_HEADER = 44
        const val SAMPLE_RATE = 44_100f
    }
}
