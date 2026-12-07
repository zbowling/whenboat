package dev.whenboat.app

import android.app.NotificationManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.AudioManager
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.AnswerPanel
import dev.whenboat.app.ui.BoatLook
import dev.whenboat.app.ui.FootTarget
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.SPLASH_GAIN
import dev.whenboat.app.ui.SplashGate
import dev.whenboat.app.ui.SplashPlayer
import dev.whenboat.app.ui.TrackMotion
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WAVE_TAG
import dev.whenboat.app.ui.footTarget
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.TrackVariant
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * The tap on the track (DRAFT motion spec §17.1) as the rider meets it: a
 * tapped boat or buoy wobbles for 2 s and another tap restarts it; under
 * Remove animations nothing moves but the haptic and the splash still answer;
 * the splash follows the sound setting, the ringer and Do Not Disturb; and
 * the foot stays decorative: nothing in it is a button for TalkBack.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class TrackTapTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private val leaveSoon = "2026-12-07T16:48:00-08:00"
    private var splashes = 0
    private lateinit var view: View

    private fun state(at: String): MainUiState =
        mainUiState(UiInputs(Demo.snapshot(), Demo.settings, emptyList(), parseInstant(at), "America/Los_Angeles", ClockFormat.H12), null)

    private fun frame(): Bitmap {
        val v = compose.activity.window.decorView
        return Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888).also { v.draw(Canvas(it)) }
    }

    /** The panel on a paused clock, Wave motion off: nothing moves unless a tap moves it. */
    private fun show(
        at: String = leaveSoon,
        reduce: Boolean = false,
        now: Instant = Instant.EPOCH,
    ): MainUiState {
        val s = state(at)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            view = LocalView.current
            WhenBoatTheme(dark = false, highContrast = false) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .background(WB.colors.bg)
                        .padding(vertical = 16.dp)
                        .testTag(PANEL),
                ) {
                    val motion = TrackMotion(ambient = false, now = { now }, splash = { splashes++ })
                    AnswerPanel(s, false, Space.gutter, reduceMotion = reduce, actions = MainActions(), motion = motion)
                }
            }
        }
        compose.mainClock.advanceTimeBy(FRAME)
        return s
    }

    /** What the foot draws for [s] at the panel's width, and the wave box's place on screen (px). */
    private fun foot(s: MainUiState): Pair<FootTarget, androidx.compose.ui.geometry.Rect> {
        val wave =
            compose
                .onNodeWithTag(WAVE_TAG)
                .fetchSemanticsNode()
                .boundsInRoot
        val density = compose.activity.resources.displayMetrics.density
        return footTarget(assertNotNull(s.track), wave.width / density, TrackVariant.WhenBoat) to wave
    }

    /** A tap [xDp] from the panel's leading edge, on the waterline. */
    private fun tapAt(
        s: MainUiState,
        xDp: Float,
    ) {
        val (_, wave) = foot(s)
        val density = compose.activity.resources.displayMetrics.density
        compose.onRoot().performTouchInput { click(Offset(wave.left + xDp * density, wave.top + WATERLINE_DP * density)) }
        compose.mainClock.advanceTimeBy(FRAME)
    }

    private fun boatX(s: MainUiState) =
        foot(s)
            .first.boats
            .single { it.look == BoatLook.Solid }
            .x

    @Test
    fun aTappedBoatWobblesForTwoSecondsThenRestsWhereItWas() {
        val s = show()
        val rest = frame()
        tapAt(s, boatX(s))
        compose.mainClock.advanceTimeBy(500)
        assertFalse(rest.sameAs(frame()), "it bobs and rocks")
        compose.mainClock.advanceTimeBy(1_000)
        assertFalse(rest.sameAs(frame()), "still wobbling at 1.5 s")
        compose.mainClock.advanceTimeBy(700)
        assertTrue(rest.sameAs(frame()), "2 s on it is back, and its x never moved")
        assertEquals(1, splashes)
        assertEquals(HapticFeedbackConstants.CONTEXT_CLICK, shadowOf(view).lastHapticFeedbackPerformed())
    }

    @Test
    fun anotherTapRestartsTheWobble() {
        val s = show()
        val rest = frame()
        tapAt(s, boatX(s))
        compose.mainClock.advanceTimeBy(1_800)
        tapAt(s, boatX(s))
        // 2.9 s after the first tap: one tap would be long over.
        compose.mainClock.advanceTimeBy(1_100)
        assertFalse(rest.sameAs(frame()), "the second tap gave it 2 s more")
        compose.mainClock.advanceTimeBy(1_200)
        assertTrue(rest.sameAs(frame()), "and it ends 2 s after the last tap")
        assertEquals(2, splashes, "each tap asked for its splash (the player keeps them a second apart)")
    }

    @Test
    fun theBuoyWobblesToo() {
        val s = show()
        val rest = frame()
        tapAt(s, assertNotNull(foot(s).first.buoyX))
        compose.mainClock.advanceTimeBy(600)
        assertFalse(rest.sameAs(frame()))
        compose.mainClock.advanceTimeBy(1_600)
        assertTrue(rest.sameAs(frame()))
        assertEquals(1, splashes)
    }

    /** Remove animations: no wobble at all. The haptic and the splash aren't motion, so the tap still gets its answer. */
    @Test
    fun underRemoveAnimationsNothingMovesButTheTapIsAnswered() {
        val s = show(reduce = true)
        val rest = frame()
        tapAt(s, boatX(s))
        for (ms in listOf(100L, 400L, 700L, 1_000L)) {
            compose.mainClock.advanceTimeBy(ms)
            assertTrue(rest.sameAs(frame()), "still")
        }
        assertEquals(1, splashes)
        assertEquals(HapticFeedbackConstants.CONTEXT_CLICK, shadowOf(view).lastHapticFeedbackPerformed())
    }

    @Test
    fun aTapOnOpenWaterOrThePierDoesNothing() {
        val s = show()
        val rest = frame()
        val t = foot(s).first
        // Open water at the start of the track, and the pier past the berth.
        tapAt(s, 30f)
        tapAt(s, t.xDock + 60f)
        compose.mainClock.advanceTimeBy(500)
        assertTrue(rest.sameAs(frame()))
        assertEquals(0, splashes)
        assertEquals(-1, shadowOf(view).lastHapticFeedbackPerformed())
    }

    /** Where nothing may move, nothing does: the resting boat of `Timetable expired` isn't a target. */
    @Test
    fun theFootAtRestHasNoTargets() {
        val s = show(at = "2027-02-08T16:48:00-08:00")
        val rest = frame()
        tapAt(s, foot(s).first.xDock)
        compose.mainClock.advanceTimeBy(500)
        assertTrue(rest.sameAs(frame()))
        assertEquals(0, splashes)
    }

    /** The boat that left is not a target: it has gone. */
    @Test
    fun theLingeringBoatIsNotATarget() {
        val at = "2026-12-07T17:21:00-08:00"
        val s = show(at = at, now = parseInstant(at))
        val l = assertNotNull(foot(s).first.linger)
        tapAt(s, l.xDock - l.drift / 2)
        assertEquals(0, splashes)
        assertEquals(-1, shadowOf(view).lastHapticFeedbackPerformed())
    }

    /** Decorative: the foot adds no button, no focus target and no label; only the panel and `Remind me to leave` act. */
    @Test
    fun theFootIsNotAnAccessibilityElement() {
        val s = show()
        val (_, wave) = foot(s)
        val acts = SemanticsMatcher("acts") { it.config.getOrNull(SemanticsActions.OnClick) != null }
        val focusable = SemanticsMatcher("focusable") { it.config.getOrNull(SemanticsProperties.Focused) != null }
        val named =
            SemanticsMatcher("named") {
                it.config.getOrNull(SemanticsProperties.ContentDescription) != null || it.config.getOrNull(SemanticsProperties.Text) != null
            }
        for (m in listOf(acts, focusable, named)) {
            val nodes = compose.onAllNodes(m, useUnmergedTree = true).fetchSemanticsNodes()
            assertTrue(nodes.all { it.boundsInRoot.bottom <= wave.top + 1f }, "${m.description}: nothing in the foot")
        }
        assertTrue(compose.onAllNodes(acts).fetchSemanticsNodes().isNotEmpty(), "the panel above is still the button")
    }

    // ---- The splash player ----

    private val context: Context get() = ApplicationProvider.getApplicationContext()
    private var elapsed = 100_000L

    private fun player(): SplashPlayer {
        val p = SplashPlayer(context, SplashGate { elapsed })
        p.prepare()
        return p
    }

    private fun SplashPlayer.loaded() = apply { shadowOf(assertNotNull(pool)).notifyResourceLoaded(R.raw.whenboat_splash, true) }

    private fun SplashPlayer.played() = shadowOf(assertNotNull(pool)).getResourcePlaybacks(R.raw.whenboat_splash)

    @Test
    fun theSplashPlaysQuietlyWithTheHornSetting() {
        val p = player().loaded()
        assertTrue(p.play(ReminderSound.Horn))
        val playback = p.played().single()
        assertEquals(SPLASH_GAIN, playback.leftVolume)
        assertEquals(SPLASH_GAIN, playback.rightVolume)
        assertEquals(0, playback.loop)
    }

    /** `Default sound: Quiet alert` means no splash; there is no other setting. */
    @Test
    fun theQuietSettingSilencesTheSplash() {
        val p = player().loaded()
        assertFalse(p.play(ReminderSound.Quiet))
        assertTrue(p.played().isEmpty())
        elapsed += 10
        assertTrue(p.play(ReminderSound.Horn), "and a silent tap doesn't count against the next")
    }

    @Test
    fun vibrateSilentAndDoNotDisturbSilenceTheSplash() {
        val p = player().loaded()
        val audio = context.getSystemService(AudioManager::class.java)
        val notifications = context.getSystemService(NotificationManager::class.java)
        for (mode in listOf(AudioManager.RINGER_MODE_VIBRATE, AudioManager.RINGER_MODE_SILENT)) {
            audio.ringerMode = mode
            assertFalse(p.play(ReminderSound.Horn), "ringer mode $mode")
        }
        audio.ringerMode = AudioManager.RINGER_MODE_NORMAL
        notifications.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
        assertFalse(p.play(ReminderSound.Horn), "Do Not Disturb")
        assertTrue(p.played().isEmpty())
        notifications.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL)
        assertTrue(p.play(ReminderSound.Horn))
    }

    @Test
    fun atMostOneSplashASecondAndNoneAroundALeaveAlert() {
        val gate = SplashGate { elapsed }
        val p = SplashPlayer(context, gate).apply { prepare() }.loaded()
        assertTrue(p.play(ReminderSound.Horn))
        elapsed += 500
        assertFalse(p.play(ReminderSound.Horn))
        elapsed += 500
        assertTrue(p.play(ReminderSound.Horn))
        elapsed += 5_000
        gate.alertSounded()
        elapsed += 2_000
        assertFalse(p.play(ReminderSound.Horn), "2 s after a leave alert")
        elapsed += 1_000
        assertTrue(p.play(ReminderSound.Horn))
        assertEquals(3, p.played().size)
    }

    @Test
    fun aTapBeforeTheSoundHasLoadedOrAfterReleaseIsSilent() {
        val p = player()
        assertFalse(p.play(ReminderSound.Horn))
        p.loaded()
        assertTrue(p.play(ReminderSound.Horn))
        p.release()
        elapsed += 5_000
        assertFalse(p.play(ReminderSound.Horn))
    }

    private companion object {
        const val PANEL = "panel"
        const val FRAME = 16L

        /** The docked boat's waterline is about 10 dp under the wave box's top; every glyph's 44 dp target covers it. */
        const val WATERLINE_DP = 10f
    }
}
