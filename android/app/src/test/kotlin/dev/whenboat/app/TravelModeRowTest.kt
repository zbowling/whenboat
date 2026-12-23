package dev.whenboat.app

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.compose.ui.unit.width
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.gettingThereFrom
import dev.whenboat.app.settings.typedTime
import dev.whenboat.app.ui.DIRECTIONS_TAG
import dev.whenboat.app.ui.GettingThereRow
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.TerminalChoice
import dev.whenboat.app.ui.TimingSection
import dev.whenboat.app.ui.TravelModeRow
import dev.whenboat.app.ui.TripSettingsUi
import dev.whenboat.app.ui.choosingGettingThere
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.withTypedMinutes
import dev.whenboat.core.engine.GettingThere
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The main screen's `Getting there` row (docs/design/mode-picker.md): four
 * radio buttons named with the engine's labels in the app's language, in a
 * selectable group that is no TalkBack stop of its own, the whole 48 dp
 * segment the target; a tap writes what Settings
 * writes and the answer follows at once; `Custom time` asks
 * `Time to {FROM}` on every tap; an own-time FROM shows Bus and a tap on
 * Walk clears it. On the demo timetable, the demo's synthetic travel table
 * and an injected fix at 4:48 PM on Mon 2026-12-07.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], qualifiers = "w393dp-h1200dp-xxhdpi")
class TravelModeRowTest {
    @get:Rule val compose = createComposeRule()

    private val labels = listOf("Walk", "Bike", "Drive", "Custom time")
    private val radio = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton)

    // ── The control ──

    @Test
    fun fourRadioButtonsInASelectableGroup() {
        val chosen = mutableListOf<GettingThere>()
        compose.setContent { WhenBoatTheme(dark = false, highContrast = false) { TravelModeRow(GettingThere.Walk, { chosen += it }) } }
        val segments = compose.onAllNodes(radio).fetchSemanticsNodes()
        assertEquals(labels, segments.map { it.config.getOrNull(SemanticsProperties.ContentDescription)?.single() })
        assertTalkBackStopsAreTheFourSegments()
        segments.forEach { n ->
            val h = with(compose.density) { n.size.height.toDp() }
            val w = with(compose.density) { n.size.width.toDp() }
            assertTrue(h >= 48.dp && w >= 48.dp, "a 48 dp target: $w × $h")
        }
        compose.onNodeWithContentDescription("Walk").assertIsSelected()
        labels.drop(1).forEach { compose.onNodeWithContentDescription(it).assertIsNotSelected() }
        compose.onNodeWithContentDescription("Drive").performClick()
        assertEquals(listOf(GettingThere.Drive), chosen)
    }

    /**
     * TalkBack focuses a node that acts, or one with words and no acting
     * ancestor. The group has neither (no name, no action), so the four
     * segments are the row's only stops: no fifth that says `Getting there`.
     */
    private fun assertTalkBackStopsAreTheFourSegments() {
        val group = compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.SelectableGroup)).fetchSemanticsNode()
        assertTrue(group.children.size == labels.size, "the segments are the group's children")
        val words = listOf(SemanticsProperties.ContentDescription, SemanticsProperties.Text, SemanticsProperties.StateDescription)
        assertTrue(words.none { it in group.config }, "the group says nothing of its own: ${group.config}")
        assertFalse(SemanticsActions.OnClick in group.config, "the group doesn't act")
        val stops =
            compose
                .onAllNodes(
                    SemanticsMatcher("speaks or acts") { n -> words.any { it in n.config } || SemanticsActions.OnClick in n.config },
                ).fetchSemanticsNodes()
        assertEquals(labels.size, stops.size, "four stops: ${stops.map { it.config }}")
    }

    /** The names follow the app's language (the engine catalog's labels), Spanish… */
    @Test
    @Config(qualifiers = "es-w393dp-h1200dp-xxhdpi")
    fun theNamesAreSpanishInSpanish() {
        compose.setContent { WhenBoatTheme(dark = false, highContrast = false) { TravelModeRow(GettingThere.Walk, {}) } }
        val names =
            compose
                .onAllNodes(
                    radio,
                ).fetchSemanticsNodes()
                .map { it.config.getOrNull(SemanticsProperties.ContentDescription)?.single() }
        assertEquals(listOf("A pie", "En bici", "En auto", "Tiempo personalizado"), names)
        assertTalkBackStopsAreTheFourSegments()
    }

    /** …and Traditional Chinese, with the time list's `{n} 分鐘` and its title. */
    @Test
    @Config(qualifiers = "b+zh+Hant-w393dp-h1200dp-xxhdpi")
    fun theNamesAndTheTimeListAreTraditionalChinese() {
        val t = row(GettingThere.Walk, null)
        val names =
            compose
                .onAllNodes(
                    radio,
                ).fetchSemanticsNodes()
                .map { it.config.getOrNull(SemanticsProperties.ContentDescription)?.single() }
        assertEquals(listOf("步行", "騎車", "開車", "自訂時間"), names)
        compose.onNodeWithContentDescription("自訂時間").performClick()
        compose.onNodeWithText("到 San Francisco Ferry Building 的時間").assertExists()
        compose.onNode(hasText("10 分鐘") and isSelectable()).assertIsSelected()
        compose.onAllNodesWithText("min", substring = true).assertCountEquals(0)
        compose.onNodeWithText("20 分鐘").performClick()
        assertEquals(listOf(20), t.typed)
    }

    /** Four segments fit at 320 dp (and at 200 % text: the glyphs are in dp). */
    @Test
    @Config(qualifiers = "w320dp-h700dp-xxhdpi")
    fun fourFitAtTheNarrowestWidth() {
        compose.setContent { WhenBoatTheme(dark = false, highContrast = false) { TravelModeRow(GettingThere.Bike, {}) } }
        compose.onAllNodes(radio).fetchSemanticsNodes().forEach { n ->
            assertTrue(with(compose.density) { n.size.width.toDp() } >= 48.dp)
        }
    }

    // ── What a tap does ──

    private data class Taps(
        val chosen: MutableList<GettingThere> = mutableListOf(),
        val typed: MutableList<Int> = mutableListOf(),
    )

    private fun row(
        current: GettingThere,
        fromMinutes: Int?,
        fromName: String = "San Francisco Ferry Building",
    ): Taps {
        val t = Taps()
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                GettingThereRow(current, fromName, fromMinutes, { t.chosen += it }, { t.typed += it })
            }
        }
        return t
    }

    @Test
    fun tappingTheChosenSegmentDoesNothing() {
        val t = row(GettingThere.Walk, null)
        compose.onNodeWithContentDescription("Walk").performClick()
        assertEquals(emptyList(), t.chosen)
        compose.onAllNodes(isDialog()).assertCountEquals(0)
    }

    /** Bus with no typed time: the mode at once, then Settings' own `Time to` list; a choice writes the minutes. */
    @Test
    fun busWithoutATypedTimeAsksForOne() {
        val t = row(GettingThere.Walk, null)
        compose.onNodeWithContentDescription("Custom time").performClick()
        assertEquals(listOf(GettingThere.Other), t.chosen)
        compose.onNodeWithText("Time to San Francisco Ferry Building").assertExists()
        listOf(5, 10, 15, 20, 30, 45, 60).forEach { compose.onNode(hasText("$it min") and isSelectable()).assertExists() }
        // The default 10 until the rider says otherwise.
        compose.onNode(hasText("10 min") and isSelectable()).assertIsSelected()
        compose.onNodeWithText("20 min").performClick()
        assertEquals(listOf(20), t.typed)
        compose.onAllNodes(isDialog()).assertCountEquals(0)
    }

    /** Cancel keeps the mode (with the default 10) and writes no time. */
    @Test
    fun cancelKeepsTheMode() {
        val t = row(GettingThere.Walk, null)
        compose.onNodeWithContentDescription("Custom time").performClick()
        compose.onNodeWithText("Cancel").performClick()
        assertEquals(listOf(GettingThere.Other), t.chosen)
        assertEquals(emptyList(), t.typed)
    }

    @Test
    fun busWithATypedTimeAsksWithItChosen() {
        val t = row(GettingThere.Walk, 40)
        compose.onNodeWithContentDescription("Custom time").performClick()
        assertEquals(listOf(GettingThere.Other), t.chosen)
        compose.onNode(hasText("40 min") and isSelectable()).assertIsSelected()
    }

    /** The chosen Bus opens the list again to change the time, its own 40 among the choices, and writes nothing else. */
    @Test
    fun theChosenBusChangesTheTime() {
        val t = row(GettingThere.Other, 40)
        compose.onNodeWithContentDescription("Custom time").performClick()
        assertEquals(emptyList(), t.chosen)
        compose.onNode(hasText("40 min") and isSelectable()).assertIsSelected()
        compose.onNodeWithText("15 min").performClick()
        assertEquals(listOf(15), t.typed)
    }

    // ── In Settings ──

    /**
     * `Custom time` in Settings asks for the time at once, as the row does, and its `Time to …` row
     * sits right under it; the row opens the list again. Another way takes the row away.
     */
    @Test
    fun customTimeInSettingsAsksTheTimeAndShowsItUnderneath() {
        settings = TripDemo.located
        val ends = listOf(TerminalChoice(TripDemo.SF, "San Francisco"))
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    TimingSection(
                        settings,
                        LocationUi(LocationAccess.Precise, trips = TripSettingsUi(terminals = ends)),
                        { settings = it(settings) },
                        {},
                        {},
                        {},
                        0,
                    )
                }
            }
        }
        val row = hasContentDescription("Time to San Francisco") and hasClickAction()
        compose.onNode(row).assertDoesNotExist()
        compose.onNode(hasText("Custom time") and isSelectable()).performScrollTo().performClick()
        compose.onNode(hasText("10 min") and isSelectable()).assertIsSelected()
        compose.onNode(hasText("20 min") and isSelectable()).performClick()
        assertEquals(GettingThere.Other, settings.gettingThereFrom(TripDemo.SF))
        assertEquals(20, settings.typedTime(TripDemo.SF)?.typedMinutes)
        // The list closed; the row says the time, under the choice that needs it.
        compose.onNode(hasText("15 min") and isSelectable()).assertDoesNotExist()
        compose.onNode(row).assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, "20 minutes"))
        val choice = compose.onNode(hasText("Custom time") and isSelectable()).getUnclippedBoundsInRoot()
        assertEquals(
            choice.bottom.value,
            compose
                .onNode(row)
                .getUnclippedBoundsInRoot()
                .top.value,
            1f,
        )
        compose.onNode(row).performScrollTo().performClick()
        compose.onNode(hasText("45 min") and isSelectable()).performClick()
        assertEquals(45, settings.typedTime(TripDemo.SF)?.typedMinutes)
        compose.onNode(hasText("Walk") and isSelectable()).performScrollTo().performClick()
        compose.onNode(row).assertDoesNotExist()
    }

    // ── On the main screen, with the engine ──

    private var settings by mutableStateOf(TripDemo.located)

    private fun state() = mainUiState(TripDemo.inputs(Demo.now, settings = settings, spot = TripDemo.downtown), null)

    private var inSettings by mutableStateOf(false)

    /** The main screen recomputed from [settings], the row writing them as TripController does; or `Your timing`. */
    private fun screen(start: AppSettings = TripDemo.located) {
        settings = start
        compose.setContent {
            WhenBoatTheme(dark = false, highContrast = false) {
                if (inSettings) {
                    val ends = listOf(TerminalChoice(TripDemo.SF, "San Francisco"))
                    TimingSection(settings, LocationUi(LocationAccess.Precise, trips = TripSettingsUi(terminals = ends)), {}, {}, {}, {}, 0)
                    return@WhenBoatTheme
                }
                val m = state()
                MainScreen(
                    m,
                    syncing = false,
                    reduceMotion = true,
                    actions =
                        MainActions(
                            onGettingThere = { g -> settings = settings.choosingGettingThere(g, m.route?.from?.id) },
                            onTypedTime = { min -> settings = settings.withTypedMinutes(m.route!!.from.id, min) },
                        ),
                )
            }
        }
    }

    /**
     * Between the journey line and FROM, right of the dots, each segment at
     * most 64 dp wide. The whole journey line above it opens directions, and
     * its target stops at the segments.
     */
    @Test
    fun theRowSitsBetweenTheJourneyLineAndFrom() {
        screen()
        val line = compose.onNodeWithTag(DIRECTIONS_TAG).getUnclippedBoundsInRoot()
        val walk = compose.onNodeWithContentDescription("Walk").getUnclippedBoundsInRoot()
        val route = compose.onNode(hasContentDescription("From San Francisco Ferry Building", substring = true)).getUnclippedBoundsInRoot()
        assertTrue(walk.bottom <= route.top, "above FROM: $walk, $route")
        assertTrue(walk.width <= 64.5.dp, "$walk")
        assertTrue(line.height >= 47.5.dp && line.width > walk.width * 4, "the whole line: $line")
        assertTrue(line.bottom <= walk.top + 0.5.dp, "never over a segment: $line, $walk")
        assertTrue(walk.left > line.left + 18.dp, "right of the dots: $walk")
    }

    /** Walk by default; Drive moves the selection and the answer follows (`… drive from here`); Settings agrees. */
    @Test
    fun aTapChangesTheAnswer() {
        screen()
        compose.onNodeWithContentDescription("Walk").assertIsSelected()
        assertTrue("walk from here" in state().footnote, state().footnote)
        compose.onNodeWithContentDescription("Drive").performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Drive").assertIsSelected()
        compose.onNodeWithContentDescription("Walk").assertIsNotSelected()
        assertTrue("drive from here" in state().footnote, state().footnote)
        // For this trip's FROM only: the default stays Walk.
        assertEquals(GettingThere.Walk.wire, settings.gettingThere)
        assertEquals(GettingThere.Drive, settings.gettingThereFrom(state().route!!.from.id))
        assertTrue(settings.gettingThereAsked)
        // Settings shows the same choice next time it opens.
        inSettings = true
        compose.waitForIdle()
        compose.onNode(hasText("Drive") and isSelectable()).assertIsSelected()
        compose.onNode(hasText("Walk") and isSelectable()).assertIsNotSelected()
    }

    /** Bus with no typed time asks `Time to San Francisco Ferry Building`; 20 min is the answer's. */
    @Test
    fun busAsksTheTimeAndTheAnswerUsesIt() {
        screen()
        compose.onNodeWithContentDescription("Custom time").performClick()
        compose.onNodeWithText("Time to ${state().fromName}").assertExists()
        compose.onNodeWithText("20 min").performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Custom time").assertIsSelected()
        assertTrue(state().footnote.startsWith("20 min to the terminal"), state().footnote)
    }

    /** A FROM reached the rider's own way shows Bus; Walk clears it, and the estimate from here is back. */
    @Test
    fun walkAtAnOwnTimeFromClearsIt() {
        screen(TripDemo.located.copy(terminals = mapOf(TripDemo.SF to TerminalTime(typedMinutes = 12, ownTime = true))))
        compose.onNodeWithContentDescription("Custom time").assertIsSelected()
        assertTrue(state().footnote.startsWith("12 min to the terminal"), state().footnote)
        compose.onNodeWithContentDescription("Walk").performClick()
        compose.waitForIdle()
        assertFalse(settings.terminals.getValue(TripDemo.SF).ownTime)
        assertEquals(12, settings.terminals.getValue(TripDemo.SF).typedMinutes, "the typed minutes stay")
        compose.onNodeWithContentDescription("Walk").assertIsSelected()
        assertTrue("walk from here" in state().footnote, state().footnote)
    }

    /** No row on a device that has no location, and `Not walking?` is gone everywhere. */
    @Test
    fun noRowWithLocationOff() {
        screen(TripDemo.located.copy(useLocation = false))
        assertNull(state().gettingThere)
        compose.onAllNodes(radio).assertCountEquals(0)
        compose.onAllNodesWithText("Not walking?").assertCountEquals(0)
    }
}
