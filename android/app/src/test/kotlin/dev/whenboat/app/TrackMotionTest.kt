package dev.whenboat.app

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.ui.AnswerPanel
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.RAIL_ELEMENT_TAG
import dev.whenboat.app.ui.TrackMotion
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WAVE_TAG
import dev.whenboat.app.ui.WaveAt
import dev.whenboat.app.ui.footTarget
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.rememberAnimationsDisabled
import dev.whenboat.app.ui.rememberPowerSaveMode
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Instant
import kotlin.math.roundToInt
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * The rail's motion and what TalkBack gets (track-continuum.md §4, §6; the
 * motion spec's ambient): the ambient drifts only while every run condition
 * holds, Remove animations and Wave motion off keep it still, Battery Saver
 * and Remove animations are watched, a stale answer rests, and the rail is a
 * group of buttons while the panel speaks track.panelSpoken.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class TrackMotionTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    /** The window as drawn now (a software draw: no wait for idle, which a running ambient never is). */
    private fun frame(): Bitmap {
        val v = compose.activity.window.decorView
        return Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888).also { v.draw(Canvas(it)) }
    }

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    private val leaveSoon = "2026-12-07T16:48:00-08:00"

    private fun state(at: String): MainUiState =
        mainUiState(UiInputs(Demo.snapshot(), Demo.settings, emptyList(), parseInstant(at), "America/Los_Angeles", ClockFormat.H12), null)

    /**
     * Whether the panel's pixels change over [seconds] of frames, on a paused
     * clock (infinite animations then run, as on a device).
     */
    private fun moves(
        reduce: Boolean,
        motion: TrackMotion,
        seconds: Long = 10,
        at: String = leaveSoon,
    ): Boolean {
        val s = state(at)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .background(WB.colors.bg)
                        .padding(vertical = 16.dp)
                        .testTag(PANEL),
                ) {
                    AnswerPanel(s, false, Space.gutter, reduceMotion = reduce, actions = MainActions(), motion = motion)
                }
            }
        }
        // Past the 1.2 s resume, so the ambient runs at full strength.
        compose.mainClock.advanceTimeBy(RESUME_MS)
        val before = frame()
        compose.mainClock.advanceTimeBy(seconds * 1_000)
        val after = frame()
        return !before.sameAs(after)
    }

    private fun current(at: Instant = Demo.now) = TrackMotion(ambient = true, now = { at })

    @Test fun theWaveDriftsWhileTheAnswerIsCurrent() = assertTrue(moves(reduce = false, motion = current()))

    @Test fun waveMotionOffKeepsItStill() = assertFalse(moves(reduce = false, motion = TrackMotion(ambient = false, now = { Demo.now })))

    @Test fun removeAnimationsKeepsItStill() = assertFalse(moves(reduce = true, motion = current()))

    /**
     * The update at validUntil (16:48:00.001) never came: 2 s later the drift
     * eases to a stop beside the out-of-date number, and stays stopped.
     */
    @Test
    fun aStaleAnswerSettles() {
        var clock = Demo.now
        val s = state(leaveSoon)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .background(WB.colors.bg)
                        .padding(vertical = 16.dp)
                        .testTag(PANEL),
                ) {
                    val motion = TrackMotion(ambient = true, now = { clock })
                    AnswerPanel(s, false, Space.gutter, reduceMotion = false, actions = MainActions(), motion = motion)
                }
            }
        }
        compose.mainClock.advanceTimeBy(RESUME_MS)
        val running = frame()
        compose.mainClock.advanceTimeBy(5_000)
        assertFalse(running.sameAs(frame()), "it runs while current")
        clock = parseInstant("2026-12-07T16:48:02.001-08:00")
        // The settle takes 1.2 s; then nothing moves.
        compose.mainClock.advanceTimeBy(2_000)
        val settled = frame()
        compose.mainClock.advanceTimeBy(10_000)
        assertTrue(settled.sameAs(frame()), "still once stale")
    }

    /**
     * The same stall with a boat likely boarding and Wave motion off (so no
     * ambient frame notices): just after validUntil + 2 s the foot rests. The
     * outlined 5:20, the pier, the buoy and `⚠ Likely boarding` cross-fade
     * out and the v3 resting boat stands at the berth; a fresh answer brings
     * the track back. Golden: track_stale_rests.png.
     */
    @Test
    fun aStaleAnswerRests() {
        var clock = parseInstant("2026-12-07T17:12:10-08:00")
        var shown by mutableStateOf(state("2026-12-07T17:12:10-08:00"))
        compose.mainClock.autoAdvance = false
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .background(WB.colors.bg)
                        .padding(vertical = 16.dp)
                        .testTag(PANEL),
                ) {
                    val motion = TrackMotion(ambient = false, now = { clock })
                    AnswerPanel(shown, false, Space.gutter, reduceMotion = false, actions = MainActions(), motion = motion)
                }
            }
        }
        compose.mainClock.advanceTimeBy(FRAME)
        val live = frame()
        // The update at 17:13:00.001 never comes; the one check runs at 17:13:02.001 on the clock provider.
        clock = parseInstant("2026-12-07T17:13:02.001-08:00")
        compose.mainClock.advanceTimeBy(63_000)
        val rested = frame()
        assertFalse(live.sameAs(rested), "the track rests once the answer is stale")
        compose.mainClock.advanceTimeBy(10_000)
        assertTrue(rested.sameAs(frame()), "and stays at rest")
        // A fresh answer: the track is back as it was (the same minute's picture, cross-faded in).
        clock = parseInstant("2026-12-07T17:12:40-08:00")
        shown = state("2026-12-07T17:12:40-08:00")
        Snapshot.sendApplyNotifications()
        compose.mainClock.advanceTimeBy(1_000)
        assertTrue(live.sameAs(frame()), "a fresh answer restores the track")
        // The rested frame as a golden: the clock back past validUntil + 2 s, the one check run again.
        clock = parseInstant("2026-12-07T17:13:02.001-08:00")
        compose.mainClock.advanceTimeBy(63_000)
        compose.onNodeWithTag(PANEL).captureRoboImage("src/test/screenshots/track_stale_rests.png", roborazziOptions = options)
    }

    /** The wave's box on screen, the panel's width in dp, and the density. */
    private fun foot(): Triple<androidx.compose.ui.geometry.Rect, Float, Float> {
        val wave = compose.onNodeWithTag(WAVE_TAG, useUnmergedTree = true).fetchSemanticsNode()
        val density = wave.layoutInfo.density.density
        return Triple(wave.boundsInRoot, wave.boundsInRoot.width / density, density)
    }

    /** The pixel at the buoy's lamp ball (13.8 dp up its 6° lean) for a buoy at [buoyX] dp. */
    private fun lamp(buoyX: Float): Int {
        val (box, width, density) = foot()
        val x = box.left + (buoyX + LAMP_UP * LAMP_LEAN) * density
        val y = box.top + (WaveAt(width, 0f).y(buoyX) - LAMP_UP) * density
        return frame().getPixel(x.roundToInt(), y.roundToInt())
    }

    private fun panel(content: @androidx.compose.runtime.Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                Box(Modifier.fillMaxWidth().background(WB.colors.bg).padding(vertical = 16.dp)) { content() }
            }
        }
    }

    /**
     * The buoy is drawn in front of a missed boat on its `panel` halo (owner
     * decision A, 2026-12-08): the missed 5:20 keeps its own time and passes
     * under it. In its first step past (5:00:00.001), at 5:04 and at 5:09,
     * every `ink` pixel the buoy has with no boat near it (4:48) still shows.
     */
    @Test
    fun theBuoyIsDrawnInFrontOfAMissedBoat() {
        var shown by mutableStateOf(state("2026-12-07T16:48:00-08:00"))
        panel { AnswerPanel(shown, false, Space.gutter, reduceMotion = true, actions = MainActions()) }

        fun buoy(at: String): List<Int> {
            shown = state(at)
            // A paused clock doesn't deliver a write made from the test: send it, then draw the frames.
            Snapshot.sendApplyNotifications()
            // Remove animations still cross-fades looks over 200 ms.
            compose.mainClock.advanceTimeBy(30 * FRAME)
            val (box, width, density) = foot()
            val t = footTarget(shown.track!!, width, woodstock = false)
            val x = (box.left + t.buoyX!! * density).roundToInt()
            val y = (box.top + WaveAt(width, 0f).y(t.buoyX!!) * density).roundToInt()
            val bitmap = frame()
            // The buoy's box about its waterline: 11 dp wide, 15.8 above and 2.4 below, leaning a little.
            val half = (8 * density).roundToInt()
            val up = (17 * density).roundToInt()
            val down = (3 * density).roundToInt()
            return (y - up..y + down).flatMap { py -> (x - half..x + half).map { px -> bitmap.getPixel(px, py) } }
        }
        val alone = buoy("2026-12-07T16:48:00-08:00")
        val ink =
            alone
                .groupingBy { it }
                .eachCount()
                .filterKeys { android.graphics.Color.red(it) < 0x60 }
                .maxBy { it.value }
                .key
        val inked = alone.indices.filter { alone[it] == ink }
        assertTrue(inked.size > 200, "the buoy is drawn in ink (${inked.size} px)")
        for (at in listOf("2026-12-07T17:00:00.001-08:00", "2026-12-07T17:04:00-08:00", "2026-12-07T17:09:00-08:00")) {
            val passing = buoy(at)
            val showing = inked.count { passing[it] == ink }
            assertEquals(inked.size, showing, "the buoy is whole, lamp and all, at $at")
        }
    }

    /**
     * Another pair or a plan change (a flip, a margin edit): the whole rail
     * cross-fades, the buoy with it. The old one fades where it was while the
     * new one fades in at its place; it never slides or jumps there at full
     * ink. Then only the new one is left.
     */
    @Test
    fun aPlanChangeCrossFadesTheBuoy() {
        val first = state(leaveSoon)
        val ui = first.track!!
        // Another rail, whose buoy is 15 minutes further from the pier.
        val other = first.copy(track = ui.copy(railKey = "other", rail = ui.rail.copy(buoyMinutes = ui.rail.buoyMinutes!! + 15)))
        var shown by mutableStateOf(first)
        panel { AnswerPanel(shown, false, Space.gutter, reduceMotion = false, actions = MainActions()) }
        compose.mainClock.advanceTimeBy(10 * FRAME)
        val width = foot().second
        val from = footTarget(ui, width, woodstock = false).buoyX!!
        val to = footTarget(other.track!!, width, woodstock = false).buoyX!!
        assertTrue(from - to > 15f, "the two buoys are apart ($from, $to)")
        val ink = lamp(from)
        val clear = lamp(to)
        assertTrue(android.graphics.Color.red(ink) < 0x60 && android.graphics.Color.red(clear) > 0xC0, "the lamp is ink on the panel")

        shown = other
        Snapshot.sendApplyNotifications()
        compose.mainClock.advanceTimeBy(100)
        val (old, new) = lamp(from) to lamp(to)
        assertTrue(old != ink && old != clear, "100 ms in, the old buoy is fading where it was")
        assertTrue(new != ink && new != clear, "and the new one is fading in at its place, not there at once")
        compose.mainClock.advanceTimeBy(400)
        assertEquals(clear, lamp(from), "the old buoy is gone")
        assertEquals(ink, lamp(to), "the new one is there")
    }

    /**
     * A new panel width with a minute step in flight (rotation, split
     * screen): everything is in its new place at once. Nothing keeps gliding
     * across the resized panel, and the picture is the one a fresh foot draws
     * at that width.
     */
    @Test
    fun aNewWidthPutsEverythingInItsPlaceAtOnce() {
        var shown by mutableStateOf(state("2026-12-07T16:47:00-08:00"))
        var wide by mutableStateOf(false)
        var fresh by mutableStateOf(false)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                Box(Modifier.width(if (wide) 393.dp else 340.dp).background(WB.colors.bg).padding(vertical = 16.dp)) {
                    // A new key is a new foot: it starts at the width it finds.
                    key(fresh) { AnswerPanel(shown, false, Space.gutter, reduceMotion = fresh, actions = MainActions()) }
                }
            }
        }
        compose.mainClock.advanceTimeBy(10 * FRAME)
        shown = state(leaveSoon)
        Snapshot.sendApplyNotifications()
        compose.mainClock.advanceTimeBy(300)
        val stepping = frame()
        compose.mainClock.advanceTimeBy(2 * FRAME)
        assertFalse(stepping.sameAs(frame()), "a minute step is in flight")
        wide = true
        Snapshot.sendApplyNotifications()
        // The panel's own 200 ms height ease may run; a 1.2 s step that kept gliding would still be on its way.
        compose.mainClock.advanceTimeBy(RESIZE_MS)
        val resized = frame()
        compose.mainClock.advanceTimeBy(2_000)
        assertTrue(resized.sameAs(frame()), "nothing glides or fades across the resized panel")
        // The same answer on a foot that starts at that width.
        fresh = true
        Snapshot.sendApplyNotifications()
        compose.mainClock.advanceTimeBy(RESIZE_MS)
        assertTrue(resized.sameAs(frame()), "and it is where a fresh foot draws it")
    }

    /**
     * A first foot at rest (`Timetable expired`, or loading) doesn't spend the
     * cold launch's entrance: the first track that counts down still draws the
     * wave on (350 ms in it is half drawn; an ordinary 200 ms swap would be
     * done). Once a track has counted down, a later rest and return is a swap.
     */
    @Test
    fun theDrawOnWaitsForTheFirstTrackThatCountsDown() {
        val entered = mutableStateOf(false)
        val motion = TrackMotion(ambient = false, now = { Demo.now }, entered = entered)
        val expired = state("2027-02-08T16:48:00-08:00")
        var shown by mutableStateOf(expired)
        panel { AnswerPanel(shown, false, Space.gutter, reduceMotion = false, actions = MainActions(), motion = motion) }
        compose.mainClock.advanceTimeBy(1_000)
        assertFalse(entered.value, "a foot at rest doesn't spend the entrance")

        fun settlesAfter350ms(next: MainUiState): Boolean {
            shown = next
            Snapshot.sendApplyNotifications()
            compose.mainClock.advanceTimeBy(350)
            val early = frame()
            compose.mainClock.advanceTimeBy(1_500)
            return early.sameAs(frame())
        }
        assertFalse(settlesAfter350ms(state(leaveSoon)), "the first track that counts down draws on")
        assertTrue(entered.value)
        assertTrue(settlesAfter350ms(expired), "back to rest: a 200 ms swap")
        assertTrue(settlesAfter350ms(state(leaveSoon)), "and the entrance never replays")
    }

    /** `Timetable expired` rests: still, whatever else allows motion. */
    @Test fun anExpiredTimetableIsStill() = assertFalse(moves(reduce = false, motion = current(), at = "2027-02-08T16:48:00-08:00"))

    /**
     * TalkBack: the panel is one element whose label is track.panelSpoken (the
     * boarding sentence after the notes). The rail is a group labelled
     * `Today's boats on the timetable. Their places aren't tracked.`, one
     * button per drawn glyph with the engine's sentence, in departure order
     * with the buoy right after your boat; never progress semantics, and the
     * resting label and the caption are never heard on their own.
     */
    @Test
    fun thePanelSaysBoardingAndTheRailIsAGroupOfButtons() {
        val s = state("2026-12-07T17:12:00-08:00")
        assertTrue(s.panelSpoken.endsWith("Past your usual leave time for the 5:20 PM ferry. The 5:20 PM ferry is likely boarding."))
        compose.setContent { WhenBoatTheme(dark = false, highContrast = false) { MainScreen(s, false, true, MainActions()) } }
        compose.onNodeWithContentDescription(s.panelSpoken).assertExists()
        compose.onAllNodesWithText("Likely boarding").assertCountEquals(0)
        compose
            .onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo), useUnmergedTree = true)
            .assertCountEquals(0)
        val rail = s.track!!.rail
        compose.onNodeWithContentDescription(rail.groupLabel).assertExists()
        val elements = compose.onAllNodesWithTag(RAIL_ELEMENT_TAG).fetchSemanticsNodes()
        val drawn = footTarget(s.track!!, foot().second, woodstock = false).marks
        assertEquals(drawn.map { it.spoken }, elements.map { it.config[SemanticsProperties.ContentDescription].single() })
        elements.forEach { assertEquals(Role.Button, it.config[SemanticsProperties.Role]) }
        assertEquals(drawn.indices.map { it.toFloat() }, elements.map { it.config[SemanticsProperties.TraversalIndex] })
    }

    @Test
    fun batterySaverIsWatched() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val power = shadowOf(context.getSystemService(PowerManager::class.java))
        power.setIsPowerSaveMode(false)
        compose.setContent {
            val saver by rememberPowerSaveMode()
            Text(if (saver) "saver on" else "saver off")
        }
        compose.onNodeWithText("saver off").assertExists()
        power.setIsPowerSaveMode(true)
        context.sendBroadcast(Intent(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED))
        shadowOf(android.os.Looper.getMainLooper()).idle()
        compose.onNodeWithText("saver on").assertExists()
    }

    @Test
    fun removeAnimationsIsWatched() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        Settings.Global.putFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        compose.setContent {
            val off by rememberAnimationsDisabled()
            Text(if (off) "animations off" else "animations on")
        }
        compose.onNodeWithText("animations on").assertExists()
        Settings.Global.putFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        shadowOf(android.os.Looper.getMainLooper()).idle()
        compose.onNodeWithText("animations off").assertExists()
        Settings.Global.putFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    }

    private companion object {
        const val PANEL = "panel"
        const val RESUME_MS = 1_500L
        const val FRAME = 16L
        const val RESIZE_MS = 300L

        /** The lamp ball's center: 13.8 dp up the buoy, which leans 6° (sin 6° ≈ 0.1045). */
        const val LAMP_UP = 13.8f
        const val LAMP_LEAN = 0.1045f
    }
}
