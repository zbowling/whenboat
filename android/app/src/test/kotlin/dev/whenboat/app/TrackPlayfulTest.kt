package dev.whenboat.app

import dev.whenboat.app.data.WireJson
import dev.whenboat.app.ui.BOB_PERIOD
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
import dev.whenboat.app.ui.Wobble
import dev.whenboat.app.ui.bobOf
import dev.whenboat.app.ui.splashAllowed
import dev.whenboat.app.ui.tapArea
import dev.whenboat.app.ui.tapEnvelope
import dev.whenboat.core.engine.ReminderSound
import kotlinx.serialization.json.float
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test
import java.io.File
import kotlin.math.abs
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * The tap's wobble and splash (motion spec §17.1, kept by the stable rail):
 * the wobble's envelope and bob, and when the splash may sound. The rail's
 * tap targets and caption are TrackModelTest's and TrackTapTest's.
 */
class TrackPlayfulTest {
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
        assertEquals(number("SPLASH_MIN_INTERVAL_SECONDS") * 1000, SPLASH_MIN_INTERVAL_MS.toFloat())
        assertEquals(number("SPLASH_GAIN"), SPLASH_GAIN)
        assertEquals(number("SPLASH_ALERT_QUIET_SECONDS") * 1000, SPLASH_ALERT_QUIET_MS.toFloat())
        assertEquals(number("TAP_ATTACK_SECONDS"), TAP_ATTACK)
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

    private companion object {
        const val WAV_HEADER = 44
        const val SAMPLE_RATE = 44_100f
    }
}
