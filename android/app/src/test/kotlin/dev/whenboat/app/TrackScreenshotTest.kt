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
import dev.whenboat.app.ui.BUOY_SPOT
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.TrackCaption
import dev.whenboat.app.ui.TrackMotion
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.footTarget
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The answer panel's rail (docs/design/track-continuum.md) at its key states,
 * on the demo timetable with the demo commute (walk 15 + 5), and on the
 * commute model with location on for the mode switch. Stills freeze the
 * ambient at phase 0, as Remove animations does; the `_ms` frames are
 * mid-motion on the test clock, each with a Remove-animations twin. The
 * `tapped` frames show a caption in the lane, tied to its glyph. Goldens:
 * app/src/test/screenshots/track_*.png.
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
        lang: String = "en",
    ): MainUiState =
        mainUiState(
            UiInputs(Demo.snapshot(), Demo.settings, emptyList(), parseInstant(at), "America/Los_Angeles", clock, lang = lang),
            browse,
        )

    /** The commute model with location on, 1.4 km from the Ferry Building, in [mode] (the `Getting there` row's choice). */
    private fun located(mode: GettingThere): MainUiState {
        val settings = TripDemo.located.copy(gettingThere = mode.wire, gettingThereAsked = true)
        return mainUiState(TripDemo.inputs(Demo.now, settings = settings, spot = TripDemo.downtown), null)
    }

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
        lang: String = "en",
        tapped: ((MainUiState) -> String)? = null,
        given: MainUiState? = null,
    ) {
        val s = given ?: state(at, browse, clock, lang)
        val caption = TrackCaption()
        tapped?.let { caption.show(it(s)) }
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
                        AnswerPanel(s, narrow, gutter, reduceMotion = reduce, actions = MainActions(), caption = caption)
                    }
                }
            }
        }
        capture(name)
    }

    /** 6:55 PM: your 8:10 far out (Leave here in 55 min), the 7:00 waits at the pier: `⚠ Likely boarding`. */
    @Test fun parkedAndBoarding() = panel("track_parked_boarding", "2026-12-07T18:55:00-08:00")

    /** 4:59:30 PM, `Leave now`: the 5:20 has stopped with its bow at the buoy. */
    @Test fun leaveNow() = panel("track_leave_now", "2026-12-07T16:59:30-08:00")

    @Test fun leaveNowDark() = panel("track_leave_now_dark", "2026-12-07T16:59:30-08:00", dark = true)

    /** The tightest case, a 320 dp phone: the bow at the buoy's float. */
    @Config(qualifiers = "w320dp-h852dp-xxhdpi")
    @Test
    fun leaveNowNarrow() = panel("track_leave_now_w320", "2026-12-07T16:59:30-08:00", narrow = true)

    /** 5:00:00.001 PM, the leave-by passes: the 5:20 is dashed in its own time place under the buoy; the 6:05 is your boat. */
    @Test fun pastLeaveTimeNextBoat() = panel("track_switch", "2026-12-07T17:00:00.001-08:00")

    /** 5:12 PM: the dashed 5:20 at the berth with `⚠ Likely boarding` (an `ink2` glyph, no time) in the lane. */
    @Test fun boarding() = panel("track_boarding", "2026-12-07T17:12:00-08:00")

    @Test fun boardingDark() = panel("track_boarding_dark", "2026-12-07T17:12:00-08:00", dark = true)

    @Test fun boarding24h() = panel("track_boarding_24h", "2026-12-07T17:12:00-08:00", clock = ClockFormat.H24)

    /** The largest text on a 320 dp phone: the label's lane holds two lines and nothing truncates. */
    @Config(qualifiers = "w320dp-h852dp-xxhdpi")
    @Test
    fun boardingLargeTextNarrow() = panel("track_boarding_font_200_w320", "2026-12-07T17:12:00-08:00", fontScale = 2f, narrow = true)

    /** 9:00 PM, `No more boats today`: the last boat still in port at the pier, dashed, no label (no reach class), no buoy. */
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
        // The clock provider, for what is read from it (a departed boat's drift): it runs with the test clock.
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
        // animations) the paused clock never recomposes, and the `_remove_animations` goldens would
        // show the panel before the change.
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(FRAME)
        now = parseInstant(to).plusMillis(ms)
        compose.mainClock.advanceTimeBy(ms - FRAME)
        capture(name)
    }

    /** 300 ms into the leave-by passing: the 5:20 half way to dashed, the 6:05 half way to solid, where they are. */
    @Test fun switchMidway() = transition("track_switch_300ms", "2026-12-07T16:59:30-08:00", "2026-12-07T17:00:00.001-08:00", 300, false)

    @Test fun switchRemoveAnimations() =
        transition("track_switch_remove_animations", "2026-12-07T16:59:30-08:00", "2026-12-07T17:00:00.001-08:00", SETTLED, true)

    // ---- The boat that left, under the pier ----

    /** 5:20:30 PM: the 5:20 sailed on past the berth, under the pier, dashed at 55 %; the 6:05 is your boat. */
    @Test fun departedUnderThePier() = panel("track_departed", "2026-12-07T17:20:30-08:00", reduce = false)

    @Test fun departedUnderThePierDark() = panel("track_departed_dark", "2026-12-07T17:20:30-08:00", dark = true, reduce = false)

    /** 5:21:30: its second minute, at 32 %. */
    @Test fun departedSecondMinute() = panel("track_departed_2min", "2026-12-07T17:21:30-08:00", reduce = false)

    /** 5:19:59 → 5:20:00, 600 ms into the departure: it glides past the berth, under the pier. */
    @Test fun departingMidway() = transition("track_departing_600ms", "2026-12-07T17:19:59-08:00", "2026-12-07T17:20:00-08:00", 600, false)

    // ---- A tap: the caption in the lane, tied to its glyph ----

    private fun mine(s: MainUiState) = s.answer!!.primary!!.sailingId

    /** 4:48: your boat tapped: `5:20 ferry · your boat · leave by 5:00`, its tie to the hull. */
    @Test fun tappedBoat() = panel("track_tapped_boat", "2026-12-07T16:48:00-08:00", tapped = ::mine)

    @Test fun tappedBoatDark() = panel("track_tapped_boat_dark", "2026-12-07T16:48:00-08:00", dark = true, tapped = ::mine)

    /** The buoy tapped: the leave-by and the plan in the footnote's form. */
    @Test fun tappedBuoy() = panel("track_tapped_buoy", "2026-12-07T16:48:00-08:00", tapped = { BUOY_SPOT })

    /** A later boat tapped: `next option, leave 5:45`. */
    @Test
    fun tappedLater() =
        panel(
            "track_tapped_later",
            "2026-12-07T16:48:00-08:00",
            tapped = { s -> footTarget(s.track!!, 345f, woodstock = false).glyphs.first { !it.primary }.id },
        )

    /** 5:12: the boarding boat tapped: its caption takes the lane and the resting label hides. */
    @Test fun tappedBoarding() =
        panel("track_tapped_boarding", "2026-12-07T17:12:00-08:00", tapped = {
            "sfbay:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
        })

    /** 320 dp: the caption is clamped 16 dp in and the lane holds it. */
    @Config(qualifiers = "w320dp-h852dp-xxhdpi")
    @Test
    fun tappedNarrow() = panel("track_tapped_w320", "2026-12-07T16:48:00-08:00", narrow = true, tapped = { BUOY_SPOT })

    /** The largest text on a 320 dp phone: the glyphs don't scale and the lane holds the wrapped caption. */
    @Config(qualifiers = "w320dp-h852dp-xxhdpi")
    @Test
    fun tappedLargestTextNarrow() =
        panel("track_tapped_font_200_w320", "2026-12-07T16:48:00-08:00", fontScale = 2f, narrow = true, tapped = ::mine)

    /** Spanish: the engine's caption, `Ferry de las 5:20 · …`. */
    @Config(qualifiers = "es-w393dp-h852dp-xxhdpi")
    @Test
    fun tappedSpanish() = panel("track_tapped_es", "2026-12-07T16:48:00-08:00", lang = "es", tapped = ::mine)

    /** Traditional Chinese: `5:20 的渡輪 · …`. */
    @Config(qualifiers = "b+zh+Hant-w393dp-h852dp-xxhdpi")
    @Test
    fun tappedTraditionalChinese() = panel("track_tapped_zh_hant", "2026-12-07T16:48:00-08:00", lang = "zh-Hant", tapped = { BUOY_SPOT })

    // ---- A mode switch: only the buoy moves ----

    /** Drive, before the switch (commute model, location on). */
    @Test fun modeDrive() = panel("track_mode_drive", "", given = located(GettingThere.Drive))

    /** Walk, after it: the same boats in the same places; the buoy further out, the light on another boat if it crossed. */
    @Test fun modeWalk() = panel("track_mode_walk", "", given = located(GettingThere.Walk))

    /** 300 ms into Drive → Walk: the buoy half way; each boat it crossed changed its look as it passed. */
    @Test fun modeSwitchMidway() = switchModes("track_mode_switch_300ms", 300, reduce = false)

    /** Remove animations: the buoy fades in at its new place and the looks cross-fade, 200 ms; no slide. */
    @Test fun modeSwitchRemoveAnimations() = switchModes("track_mode_switch_remove_animations_100ms", 100, reduce = true)

    private fun switchModes(
        name: String,
        ms: Long,
        reduce: Boolean,
    ) {
        val a = located(GettingThere.Drive)
        val b = located(GettingThere.Walk)
        var shown by mutableStateOf(a)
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
                    AnswerPanel(shown, false, Space.gutter, reduceMotion = reduce, actions = MainActions())
                }
            }
        }
        compose.mainClock.advanceTimeBy(FRAME)
        shown = b
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(ms)
        capture(name)
    }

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

        /** Under Remove animations the looks still cross-fade over 200 ms. */
        const val SETTLED = 300L
        const val COLD_LAUNCH_MS = 350L
    }
}
