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
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.AnswerPanel
import dev.whenboat.app.ui.BUOY_SPOT
import dev.whenboat.app.ui.CAPTION_TAG
import dev.whenboat.app.ui.FootTarget
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.RAIL_ELEMENT_TAG
import dev.whenboat.app.ui.RailGlyphX
import dev.whenboat.app.ui.SPLASH_GAIN
import dev.whenboat.app.ui.SplashGate
import dev.whenboat.app.ui.SplashPlayer
import dev.whenboat.app.ui.TrackCaption
import dev.whenboat.app.ui.TrackMotion
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WAVE_TAG
import dev.whenboat.app.ui.elementCenters
import dev.whenboat.app.ui.footTarget
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Instant
import kotlin.math.abs
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The tap on the rail (docs/design/track-continuum.md §5, §6) as the rider
 * meets it: a tap on a glyph or the buoy shows the engine's caption in the
 * lane for 4 s, washes its row, wobbles the glyph with a light haptic; a
 * second tap or open water dismisses it, another glyph replaces it; it
 * follows its sailing across a mode switch, re-worded, and no boat moves on
 * that switch. TalkBack's activation shows the same caption. The splash
 * follows the sound setting, the ringer and Do Not Disturb.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class TrackTapTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private val leaveSoon = "2026-12-07T16:48:00-08:00"
    private var splashes = 0
    private lateinit var view: View
    private val caption = TrackCaption()

    private fun state(at: String): MainUiState =
        mainUiState(UiInputs(Demo.snapshot(), Demo.settings, emptyList(), parseInstant(at), "America/Los_Angeles", ClockFormat.H12), null)

    /** The commute model with location on, 1.4 km from the Ferry Building, in [mode]: the `Getting there` row's states. */
    private fun located(mode: GettingThere): MainUiState {
        val settings = TripDemo.located.copy(gettingThere = mode.wire, gettingThereAsked = true)
        return mainUiState(TripDemo.inputs(Demo.now, settings = settings, spot = TripDemo.downtown), null)
    }

    private fun frame(): Bitmap {
        val v = compose.activity.window.decorView
        return Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888).also { v.draw(Canvas(it)) }
    }

    private var shown by mutableStateOf<MainUiState?>(null)

    /** The panel on a paused clock, Wave motion off: nothing moves unless a tap or a new state moves it. */
    private fun show(
        s: MainUiState = state(leaveSoon),
        reduce: Boolean = false,
        now: Instant = Instant.EPOCH,
    ): MainUiState {
        shown = s
        compose.mainClock.autoAdvance = false
        compose.setContent {
            view = LocalView.current
            WhenBoatTheme(dark = false, highContrast = false) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .background(WB.colors.bg)
                        .padding(vertical = 16.dp)
                        .testTag(PANEL),
                ) {
                    val motion = TrackMotion(ambient = false, now = { now }, splash = { splashes++ })
                    AnswerPanel(
                        shown!!,
                        false,
                        Space.gutter,
                        reduceMotion = reduce,
                        actions = MainActions(),
                        motion = motion,
                        caption = caption,
                    )
                }
            }
        }
        compose.mainClock.advanceTimeBy(FRAME)
        return s
    }

    /** Another state on the same panel (a minute, a mode switch). */
    private fun switchTo(s: MainUiState) {
        shown = s
        Snapshot.sendApplyNotifications()
        compose.mainClock.advanceTimeBy(FRAME)
    }

    /** What the foot draws for [s] at the panel's width, and the wave box's place on screen (px). */
    private fun foot(s: MainUiState): Pair<FootTarget, androidx.compose.ui.geometry.Rect> {
        val wave =
            compose
                .onNodeWithTag(WAVE_TAG)
                .fetchSemanticsNode()
                .boundsInRoot
        val density = compose.activity.resources.displayMetrics.density
        return footTarget(assertNotNull(s.track), wave.width / density, woodstock = false) to wave
    }

    /** A tap [xDp] from the panel's leading edge, low in the foot (a tap counts across its whole height). */
    private fun tapAt(
        s: MainUiState,
        xDp: Float,
    ) {
        val (_, wave) = foot(s)
        val density = compose.activity.resources.displayMetrics.density
        compose.onRoot().performTouchInput { click(Offset(wave.left + xDp * density, wave.top + TAP_Y_DP * density)) }
        compose.mainClock.advanceTimeBy(FRAME)
    }

    private fun mine(s: MainUiState) = foot(s).first.glyphs.single { it.primary }

    /** The caption's words as shown, or null. */
    private fun captionShown(): String? =
        compose
            .onAllNodesWithTag(CAPTION_TAG, useUnmergedTree = true)
            .fetchSemanticsNodes()
            .singleOrNull()
            ?.config
            ?.getOrNull(SemanticsProperties.Text)
            ?.joinToString("") { it.text }
            // A line break stands for the dot it drops; `15 min` keeps a no-break space.
            ?.replace("\n", " · ")
            ?.replace('\u00A0', ' ')

    private fun words(
        s: MainUiState,
        id: String,
    ): String {
        val m = assertNotNull(foot(s).first.mark(id))
        return "${m.title} · ${m.status}"
    }

    @Test
    fun aTapShowsItsCaptionWashesItsRowAndWobbles() {
        val s = show()
        val rest = frame()
        val boat = mine(s)
        tapAt(s, boat.x)
        compose.mainClock.advanceTimeBy(SETTLED)
        assertEquals(words(s, boat.id), captionShown())
        assertEquals("5:20 ferry · your boat · leave by 5:00", captionShown(), "the engine's words, the title bold")
        assertEquals(boat.id, caption.washed, "its row gets the wash")
        assertFalse(rest.sameAs(frame()))
        assertEquals(1, splashes)
        assertEquals(HapticFeedbackConstants.CONTEXT_CLICK, shadowOf(view).lastHapticFeedbackPerformed())
        // 4 s, then a 200 ms fade: gone, and the panel is as it was.
        compose.mainClock.advanceTimeBy(4_000)
        assertNull(captionShown())
        assertNull(caption.washed)
        assertTrue(rest.sameAs(frame()), "the glyph is back where it was, its x never moved")
    }

    @Test
    fun aSecondTapDismissesAnotherReplacesAndOpenWaterDismisses() {
        val s = show()
        val t = foot(s).first
        val boat = mine(s)
        tapAt(s, boat.x)
        compose.mainClock.advanceTimeBy(SETTLED)
        tapAt(s, boat.x)
        compose.mainClock.advanceTimeBy(SETTLED)
        assertNull(captionShown(), "a second tap on the same glyph dismisses it")
        tapAt(s, boat.x)
        tapAt(s, assertNotNull(t.buoyX))
        compose.mainClock.advanceTimeBy(SETTLED)
        assertEquals(words(s, BUOY_SPOT), captionShown(), "the buoy's caption replaces it")
        assertNull(caption.washed, "the buoy has no row")
        val before = shadowOf(view).lastHapticFeedbackPerformed()
        // Open water: more than 36 dp from every glyph (the pier past the berth).
        val clear = (0..360).map { it.toFloat() }.first { x -> (t.glyphs.map { it.x } + t.buoyX!!).all { abs(it - x) > 40f } }
        tapAt(s, clear)
        compose.mainClock.advanceTimeBy(SETTLED)
        assertNull(captionShown(), "open water dismisses it")
        assertEquals(4, splashes, "every hit asked for its splash; open water makes none")
        assertEquals(before, shadowOf(view).lastHapticFeedbackPerformed())
    }

    /** The buoy's caption carries the plan in the footnote's form. */
    @Test
    fun theBuoySaysTheLeaveByAndThePlan() {
        val s = show()
        tapAt(s, assertNotNull(foot(s).first.buoyX))
        compose.mainClock.advanceTimeBy(SETTLED)
        assertEquals("Leave by 5:00 · 15 min to the terminal + 5 min margin", captionShown())
    }

    /** The boat that left can be tapped: it says `departed`. */
    @Test
    fun theBoatThatLeftSaysDeparted() {
        val at = "2026-12-07T17:20:30-08:00"
        val s = show(state(at), now = parseInstant(at))
        val gone = foot(s).first.glyphs.single { it.departed }
        tapAt(s, gone.x)
        compose.mainClock.advanceTimeBy(SETTLED)
        assertEquals("5:20 ferry · departed", captionShown())
    }

    /** Remove animations: no wobble, but the haptic, the splash and the caption still answer. */
    @Test
    fun underRemoveAnimationsNothingMovesButTheTapIsAnswered() {
        val s = show(reduce = true)
        tapAt(s, mine(s).x)
        compose.mainClock.advanceTimeBy(SETTLED)
        val shownNow = frame()
        for (ms in listOf(100L, 400L, 700L, 1_000L)) {
            compose.mainClock.advanceTimeBy(ms)
            assertTrue(shownNow.sameAs(frame()), "still")
        }
        assertEquals(words(s, mine(s).id), captionShown())
        assertEquals(1, splashes)
        assertEquals(HapticFeedbackConstants.CONTEXT_CLICK, shadowOf(view).lastHapticFeedbackPerformed())
    }

    /** At rest there is nothing to name: no target, no element. */
    @Test
    fun theFootAtRestHasNoTargets() {
        val s = show(state("2027-02-08T16:48:00-08:00"))
        val rest = frame()
        tapAt(s, foot(s).first.xDock)
        compose.mainClock.advanceTimeBy(500)
        assertTrue(rest.sameAs(frame()))
        assertEquals(0, splashes)
        assertNull(captionShown())
        assertTrue(compose.onAllNodesWithTag(RAIL_ELEMENT_TAG).fetchSemanticsNodes().isEmpty())
    }

    /** TalkBack's double tap (the element's click) shows the same caption, with no haptic or wobble of its own. */
    @Test
    fun anAccessibilityActivationShowsTheCaption() {
        val s = show()
        val elements = compose.onAllNodesWithTag(RAIL_ELEMENT_TAG)
        val t = foot(s).first
        val i = t.marks.indexOfFirst { it.id == BUOY_SPOT }
        elements[i].performSemanticsAction(SemanticsActions.OnClick)
        compose.mainClock.advanceTimeBy(SETTLED)
        assertEquals(words(s, BUOY_SPOT), captionShown())
        // Each element is 48 dp wide, across the foot's whole height, on its glyph (nudged apart where glyphs are
        // closer than 48 dp), and none covers another.
        val density = compose.activity.resources.displayMetrics.density
        val (_, wave) = foot(s)
        val xs = t.marks.map { m -> if (m.id == BUOY_SPOT) t.buoyX!! else t.glyphs.single { it.id == m.id }.x }
        val centers = elementCenters(xs, wave.width / density)
        val nodes = elements.fetchSemanticsNodes()
        nodes.forEachIndexed { k, n ->
            assertEquals(48f, n.boundsInRoot.width / density, 0.5f, "width")
            assertTrue(n.boundsInRoot.height >= 48 * density - 1, "height ${n.boundsInRoot.height / density} dp")
            assertEquals(wave.left + centers[k] * density, n.boundsInRoot.center.x, density, t.marks[k].id)
            assertEquals(xs[k], n.config[RailGlyphX], 0.01f)
        }
        val sorted = nodes.map { it.boundsInRoot }.sortedBy { it.left }
        sorted.zipWithNext().forEach { (a, b) -> assertTrue(a.right <= b.left + 1f, "no element covers another") }
    }

    /**
     * The rule, on screen: switching Drive to Walk slides only the
     * buoy. Every boat's element stays where it was through the whole slide;
     * the buoy's moves. A caption that shows follows its sailing, re-worded,
     * and starts its 4 s again.
     */
    @Test
    fun noBoatMovesOnAModeSwitchAndTheCaptionFollowsItsSailing() {
        val drive = located(GettingThere.Drive)
        val walk = located(GettingThere.Walk)
        show(drive)
        val t = foot(drive).first
        val boat = t.glyphs.single { it.primary }
        tapAt(drive, boat.x)
        compose.mainClock.advanceTimeBy(3_000)
        val driveWords = words(drive, boat.id)
        assertEquals(driveWords, captionShown())

        val boats = t.marks.filter { it.id != BUOY_SPOT }.map { it.id }
        val before = compose.onAllNodesWithTag(RAIL_ELEMENT_TAG).fetchSemanticsNodes().map { it.config[RailGlyphX] }
        switchTo(walk)
        val w = foot(walk).first
        assertEquals(
            boats.toSet(),
            w.marks
                .filter { it.id != BUOY_SPOT }
                .map { it.id }
                .toSet(),
            "the same boats",
        )
        var buoyMoved = false
        repeat(50) {
            compose.mainClock.advanceTimeBy(FRAME)
            val now = compose.onAllNodesWithTag(RAIL_ELEMENT_TAG).fetchSemanticsNodes()
            for ((k, mark) in w.marks.withIndex()) {
                val x = now[k].config[RailGlyphX]
                if (mark.id == BUOY_SPOT) {
                    if (abs(x - before[t.marks.indexOfFirst { it.id == BUOY_SPOT }]) > 1f) buoyMoved = true
                } else {
                    val was = before[t.marks.indexOfFirst { it.id == mark.id }]
                    assertEquals(was, x, 0.01f, "${mark.id} never moves")
                }
            }
        }
        assertTrue(buoyMoved, "the buoy slid")
        // Re-worded for the same sailing, and its 4 s start again: still there 3.5 s after the switch.
        assertEquals(words(walk, boat.id), captionShown())
        assertFalse(driveWords == captionShown(), "the words changed with the mode")
        compose.mainClock.advanceTimeBy(2_700)
        assertEquals(words(walk, boat.id), captionShown())
        compose.mainClock.advanceTimeBy(1_600)
        assertNull(captionShown())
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

    /** `Default sound: Quiet` means no splash; there is no other setting. */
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

        /** A tap anywhere in the foot's height counts: this one is just above the wave box's bottom. */
        const val TAP_Y_DP = 30f
        const val SETTLED = 400L
    }
}
