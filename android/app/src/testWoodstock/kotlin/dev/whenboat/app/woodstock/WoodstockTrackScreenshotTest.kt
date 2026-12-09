package dev.whenboat.app.woodstock

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.ui.AnswerPanel
import dev.whenboat.app.ui.FootLook
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.TrackCaption
import dev.whenboat.app.ui.footTarget
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.core.engine.parseInstant
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Woodstock's rail (docs/design/track-continuum.md §4): exactly one solid
 * yellow boat (the one the number is for), the sailing you're past leaving for
 * as a dashed `ink2` outline, later sailings as the small later-sailing mark
 * (never the vessel glyph), a shuttle that left under the pier, no boarding
 * label (B is null for 77075), and captions that say `shuttle`. On the demo
 * shuttle week, 8 min to each dock + 2 min margin. Goldens:
 * app/src/testWoodstock/screenshots/track_*.png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h852dp-xxhdpi")
class WoodstockTrackScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    private fun state(at: String): MainUiState = assertNotNull(ShuttleFixture.ui(ShuttleFixture.inputs(parseInstant(at))).main)

    private fun capture(name: String) =
        compose.onNodeWithTag(PANEL).captureRoboImage("src/testWoodstock/screenshots/$name.png", roborazziOptions = options)

    private fun panel(
        name: String,
        at: String,
        dark: Boolean,
        caption: TrackCaption = TrackCaption(),
    ) {
        val s = state(at)
        compose.setContent {
            WhenBoatTheme(dark = dark, highContrast = false) {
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
                        reduceMotion = true,
                        actions = MainActions(),
                        quietWithoutService = true,
                        caption = caption,
                    )
                }
            }
        }
        capture(name)
    }

    /** Tue 4:54:01 PM: past leaving for the 5:04 (an outline), the 5:26 yours (yellow), the 5:48 a later-sailing mark. */
    @Test fun pastLeaveYoursAndLater() = panel("track_past_leave", PAST, dark = true)

    @Test fun pastLeaveYoursAndLaterLight() = panel("track_past_leave_light", PAST, dark = false)

    /** Tue 5:27 PM, a minute after the 5:26 sailed: it is under the pier, dashed and dim, never yellow; the 5:48 is yellow. */
    @Test fun theShuttleThatLeftIsUnderThePier() = panel("track_departed", DEPARTED, dark = true)

    @Test fun theShuttleThatLeftIsUnderThePierLight() = panel("track_departed_light", DEPARTED, dark = false)

    /** A tapped shuttle: the caption names it as a shuttle, tied to it, in the lane. */
    @Test
    fun aTappedShuttleSaysShuttle() {
        val c = TrackCaption()
        val t = footTarget(assertNotNull(state(PAST).track), 361f, woodstock = true)
        val mine = t.glyphs.single { it.primary }
        assertTrue(
            t.marks
                .single { it.id == mine.id }
                .title
                .endsWith("shuttle"),
        )
        c.show(mine.id)
        panel("track_tapped", PAST, dark = true, caption = c)
    }

    @Test
    fun theDepartedShuttleIsNeverYellow() {
        val t = footTarget(assertNotNull(state(DEPARTED).track), 361f, woodstock = true)
        val gone = t.glyphs.single { it.departed }
        assertEquals(FootLook.Dashed, gone.look)
        assertEquals(1, t.glyphs.count { it.look == FootLook.Solid })
        assertNull(t.label)
    }

    /** One yellow boat, later marks for later sailings, the missed one dashed, and no label: the shuttle has no boarding phase. */
    @Test
    fun oneYellowBoatAndNoLabel() {
        val t = footTarget(assertNotNull(state(PAST).track), 361f, woodstock = true)
        assertEquals(1, t.glyphs.count { it.look == FootLook.Solid })
        assertTrue(t.glyphs.any { it.look == FootLook.Later })
        assertTrue(t.glyphs.none { it.look == FootLook.Outline }, "Woodstock draws a later boat as its later mark")
        assertEquals(1, t.glyphs.count { it.look == FootLook.Dashed })
        assertNull(t.label)
    }

    /**
     * The switch at 4:54:00.001, 150 ms in: the 5:04 turning dashed, the
     * 5:26's later mark cross-fading into the yellow boat in place (600 ms).
     */
    @Test
    fun switchMidway() {
        var shown by mutableStateOf(state("2026-12-08T16:53:30-08:00"))
        compose.mainClock.autoAdvance = false
        compose.setContent {
            WhenBoatTheme(dark = true, highContrast = false) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .background(WB.colors.bg)
                        .padding(vertical = 16.dp)
                        .testTag(PANEL),
                ) {
                    AnswerPanel(shown, false, Space.gutter, reduceMotion = false, actions = MainActions(), quietWithoutService = true)
                }
            }
        }
        compose.mainClock.advanceTimeBy(FRAME)
        shown = state("2026-12-08T16:54:00.001-08:00")
        compose.mainClock.advanceTimeBy(SWITCH_MS)
        capture("track_switch_150ms")
    }

    private companion object {
        const val PANEL = "panel"
        const val PAST = "2026-12-08T16:54:01-08:00"
        const val DEPARTED = "2026-12-08T17:27:00-08:00"
        const val FRAME = 16L
        const val SWITCH_MS = 150L
    }
}
