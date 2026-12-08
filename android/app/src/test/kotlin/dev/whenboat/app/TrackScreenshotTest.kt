package dev.whenboat.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.ui.AnswerPanel
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.TrackMotion
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The answer panel's track (DRAFT motion spec, revision 2; study C "Little
 * voyage", trimmed) at its key states, on the demo timetable with the demo
 * commute (walk 15 + 5). Stills freeze the ambient at phase 0, as Remove
 * animations does; the `_ms` frames are mid-motion on the test clock, and each
 * has its Remove-animations twin, which is already at the end state. The
 * `linger` frames are the boat that left (spec §17.2): a mirrored outline.
 * Goldens: app/src/test/screenshots/track_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class TrackScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val sfToAlameda = BrowseRoute("sf-ferry-building", "alameda-seaplane")

    private fun state(
        at: String,
        browse: BrowseRoute? = null,
        clock: ClockFormat = ClockFormat.H12,
    ): MainUiState =
        mainUiState(UiInputs(Demo.snapshot(), Demo.settings, emptyList(), parseInstant(at), "America/Los_Angeles", clock), browse)

    private fun capture(name: String) =
        compose.onNodeWithTag(PANEL).captureRoboImage("src/test/screenshots/$name.png", roborazziOptions = options)

    /** The panel alone, as MainScreen places it (gutter 24, or 16 at 360 dp and narrower). */
    private fun panel(
        name: String,
        at: String,
        browse: BrowseRoute? = null,
        dark: Boolean = false,
        clock: ClockFormat = ClockFormat.H12,
        fontScale: Float = 1f,
        narrow: Boolean = false,
        reduce: Boolean = true,
    ) {
        val s = state(at, browse, clock)
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                WhenBoatTheme(dark = dark, highContrast = false) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .background(WB.colors.bg)
                            .padding(vertical = 16.dp)
                            .testTag(PANEL),
                    ) {
                        val gutter = if (narrow) Space.gutterNarrow else Space.gutter
                        AnswerPanel(s, narrow, gutter, reduceMotion = reduce, actions = MainActions())
                    }
                }
            }
        }
        capture(name)
    }

    /** 6:55 PM: the 8:10 is parked at the start (Leave in 55 min), the 7:00 waits at the pier: `⚠ Likely boarding`. */
    @Test fun parkedAndBoarding() = panel("track_parked_boarding", "2026-12-07T18:55:00-08:00")

    /** 4:59:30 PM, `Leave now`: the 5:20 has stopped with its bow at the buoy. */
    @Test fun leaveNow() = panel("track_leave_now", "2026-12-07T16:59:30-08:00")

    @Test fun leaveNowDark() = panel("track_leave_now_dark", "2026-12-07T16:59:30-08:00", dark = true)

    /** The tightest case, a 320 dp phone: the buoy is held 34 dp before the docked boat's center, the bow still at it. */
    @Config(qualifiers = "w320dp-h852dp-xxhdpi")
    @Test
    fun leaveNowNarrow() = panel("track_leave_now_w320", "2026-12-07T16:59:30-08:00", narrow = true)

    /** 5:00:00.001 PM, the switch: the 5:20 is an outline, its bow just past the buoy; the 6:05 is where the timetable puts it. */
    @Test fun pastLeaveTimeNextBoat() = panel("track_switch", "2026-12-07T17:00:00.001-08:00")

    /** 5:12 PM: the outlined 5:20 at the berth with `⚠ Likely boarding` (an `ink2` glyph, no time) in the lane. */
    @Test fun boarding() = panel("track_boarding", "2026-12-07T17:12:00-08:00")

    @Test fun boardingDark() = panel("track_boarding_dark", "2026-12-07T17:12:00-08:00", dark = true)

    @Test fun boarding24h() = panel("track_boarding_24h", "2026-12-07T17:12:00-08:00", clock = ClockFormat.H24)

    /** The largest text on a 320 dp phone: the label's lane holds two lines and nothing truncates. */
    @Config(qualifiers = "w320dp-h852dp-xxhdpi")
    @Test
    fun boardingLargeTextNarrow() = panel("track_boarding_font_200_w320", "2026-12-07T17:12:00-08:00", fontScale = 2f, narrow = true)

    /** 9:00 PM, `No more boats today`: the last boat still in port at the pier, no label (no reach class), no buoy. */
    @Test fun lastBoatInPort() = panel("track_last_boat_in_port", "2026-12-07T21:00:00-08:00", browse = sfToAlameda)

    /** 9:30 PM: only the pier and the wave; never a boat for another day. */
    @Test fun noMoreBoatsToday() = panel("track_no_more_boats", "2026-12-07T21:30:00-08:00", browse = sfToAlameda)

    /** `Timetable expired`: still, the v3 resting boat at the berth, no pier, no buoy. */
    @Test fun expiredRests() = panel("track_expired", "2027-02-08T16:48:00-08:00")

    // ---- Motion on the test clock, and the same moment under Remove animations ----

    /**
     * From [from] to [to] on a paused clock, captured [ms] later. With
     * [reduce] (Remove animations) the change is immediate: the frame is the
     * end state.
     */
    private fun transition(
        name: String,
        from: String,
        to: String,
        ms: Long,
        reduce: Boolean,
    ) {
        val a = state(from)
        val b = state(to)
        var shown by mutableStateOf(a)
        // The clock provider, for what is read from it (the lingering boat): it runs with the test clock.
        var now = parseInstant(from)
        val motion = TrackMotion(ambient = false, now = { now })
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
                    AnswerPanel(shown, false, Space.gutter, reduceMotion = reduce, actions = MainActions(), motion = motion)
                }
            }
        }
        compose.mainClock.advanceTimeBy(FRAME)
        shown = b
        now = parseInstant(to)
        // Apply the new state before the next frame. Without this, with nothing animating (Remove
        // animations) the paused clock never recomposed, and the `_remove_animations` goldens showed
        // the panel before the change.
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(FRAME)
        now = parseInstant(to).plusMillis(ms)
        compose.mainClock.advanceTimeBy(ms - FRAME)
        capture(name)
    }

    /** 300 ms into the switch: the 5:20 half way to its outline, the 6:05 fading in where it is; the text cross-fade done. */
    @Test fun switchMidway() = transition("track_switch_300ms", "2026-12-07T16:59:30-08:00", "2026-12-07T17:00:00.001-08:00", 300, false)

    @Test fun switchRemoveAnimations() =
        transition("track_switch_remove_animations", "2026-12-07T16:59:30-08:00", "2026-12-07T17:00:00.001-08:00", SETTLED, true)

    // ---- The boat that left lingers (spec §17.2) ----

    /**
     * 5:20:00 PM, 0.3 s on: the label going, the outlined 5:20 half way
     * through its cross-fade into the mirrored outline, in place at the berth.
     */
    @Test fun lingerTurnMidway() =
        transition(
            "track_linger_turn_300ms",
            "2026-12-07T17:19:59-08:00",
            "2026-12-07T17:20:00-08:00",
            300,
            false,
        )

    /** 1.5 s on: turned, dimmed, its bow away from the pier and most of the way out; no label; the 6:05 is the solid boat. */
    @Test fun lingerTurned() =
        transition(
            "track_linger_turned_1500ms",
            "2026-12-07T17:19:59-08:00",
            "2026-12-07T17:20:00-08:00",
            1500,
            false,
        )

    /** 5 s on: open water between it and the pier. It has pulled all the way out and is never drawn above 55 %. */
    @Test fun lingerPulledAway() =
        transition(
            "track_linger_pulled_away_5s",
            "2026-12-07T17:19:59-08:00",
            // A millisecond past the minute, so the answer is still current 5 s on (at 5:20:00.000 it is valid for 1 ms).
            "2026-12-07T17:20:00.001-08:00",
            5000,
            false,
        )

    /** Opened at the very instant of departure, with no boat to cross-fade from: it is there, already turned, at the berth. */
    @Test fun lingerAtTheInstantOfDeparture() = panel("track_linger_at_departure", "2026-12-07T17:20:00-08:00", reduce = false)

    /** Remove animations: at departure it stands turned and dimmed at its full drift at once, with no cross-fade. */
    @Test
    fun lingerRemoveAnimations() =
        transition("track_linger_remove_animations", "2026-12-07T17:19:59-08:00", "2026-12-07T17:20:00-08:00", SETTLED, true)

    /** 5:21: a minute out, clear of the pier, at 55 %. `Leave in 24 min` is for the 6:05, as without it. */
    @Test fun lingerOneMinuteOut() = panel("track_linger_1min", "2026-12-07T17:21:00-08:00", reduce = false)

    @Test fun lingerOneMinuteOutDark() = panel("track_linger_1min_dark", "2026-12-07T17:21:00-08:00", dark = true, reduce = false)

    /** 5:21:45: 15 s left, a quarter of the way through its fade's last half (the fade is the last 60 s). */
    @Test fun lingerFading() = panel("track_linger_fading", "2026-12-07T17:21:45-08:00", reduce = false)

    /** 5:22: gone. Only the 6:05, the buoy and the pier. */
    @Test fun lingerGone() = panel("track_linger_gone", "2026-12-07T17:22:00-08:00", reduce = false)

    /** The tightest case, a 320 dp phone: the buoy caps its drift at 7 dp, so it is never on the lamp. */
    @Config(qualifiers = "w320dp-h852dp-xxhdpi")
    @Test
    fun lingerNarrow() = panel("track_linger_w320", "2026-12-07T17:21:00-08:00", narrow = true)

    /** 4:47 → 4:48: 0.6 s into a minute step, the boat half way (the glide lands with the number). */
    @Test fun minuteStepMidway() = transition("track_step_600ms", "2026-12-07T16:47:00-08:00", "2026-12-07T16:48:00-08:00", 600, false)

    /** A cold launch, 350 ms in: the wave half drawn on, the boat, buoy and pier only starting to fade in where they are. */
    @Test
    fun coldLaunchDrawsTheWaveOn() {
        val s = state("2026-12-07T16:48:00-08:00")
        // This activity's first track: it draws on.
        val motion = TrackMotion(ambient = false, now = { Demo.now }, entered = mutableStateOf(false))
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
                    AnswerPanel(
                        s,
                        false,
                        Space.gutter,
                        reduceMotion = false,
                        actions = MainActions(),
                        motion = motion,
                    )
                }
            }
        }
        compose.mainClock.advanceTimeBy(COLD_LAUNCH_MS)
        capture("track_cold_launch_350ms")
    }

    private companion object {
        const val PANEL = "panel"
        const val FRAME = 16L

        /** Under Remove animations the text's snap and the label take a few frames to land after the track's. */
        const val SETTLED = 100L
        const val COLD_LAUNCH_MS = 350L
    }
}
