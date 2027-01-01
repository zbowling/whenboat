package dev.whenboat.app

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.compose.ui.unit.width
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.ui.DotSeparatedText
import dev.whenboat.app.ui.FootnoteLink
import dev.whenboat.app.ui.FootnoteText
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.mainUiState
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
import kotlin.test.assertTrue

/** [DotSeparatedText] on a screen: its height where it breaks, what TalkBack hears, and inside the route's rail. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h1700dp-xxhdpi")
class DotSeparatedTextTest {
    @get:Rule val compose = createComposeRule()

    private val detail = "Next: tomorrow 7:10 AM ferry · leave by 7:00 AM"

    private fun show(content: @Composable () -> Unit) =
        compose.setContent { WhenBoatTheme(dark = false, highContrast = false) { content() } }

    /** The height a parent reads with no width to lay it out in is the one it is drawn at, on one line or two. */
    @Test
    fun aParentCanAskForItsHeight() {
        val widths = listOf(1_000.dp, 220.dp, 90.dp)

        @Composable
        fun Asked(
            width: Dp,
            tag: String,
            parent: Modifier,
        ) = Box(
            Modifier.layout {
                m,
                c,
                ->
                m.measure(c.copy(maxWidth = width.roundToPx())).let { p -> layout(p.width, p.height) { p.place(0, 0) } }
            },
        ) {
            Box(parent.testTag(tag)) { DotSeparatedText(detail, WB.type.zoneNote, Color.Black) }
        }
        show {
            Column {
                widths.forEachIndexed { i, w ->
                    Asked(w, "asked$i", Modifier.height(IntrinsicSize.Min))
                    Asked(w, "drawn$i", Modifier)
                    Asked(w, "wide$i", Modifier.width(IntrinsicSize.Max))
                }
            }
        }
        val heights = widths.indices.map { compose.onNodeWithTag("drawn$it").getUnclippedBoundsInRoot().height }
        widths.indices.forEach { compose.onNodeWithTag("asked$it").assertHeightIsEqualTo(heights[it]) }
        assertTrue(heights[0] < heights[1] && heights[1] < heights[2], "one line, two, then a part that wraps: $heights")
        assertEquals(
            compose.onNodeWithTag("drawn0").getUnclippedBoundsInRoot().width,
            compose.onNodeWithTag("wide0").getUnclippedBoundsInRoot().width,
        )
        // Two lines or one, TalkBack hears the engine's string.
        assertEquals(
            widths.size * 3,
            compose
                .onAllNodes(
                    androidx.compose.ui.test
                        .hasText(detail),
                ).fetchSemanticsNodes()
                .size,
        )
    }

    /** A link in a line that breaks still opens, from TalkBack's list too. */
    @Test
    fun aLinkStillOpens() {
        val link = FootnoteLink("© OpenStreetMap contributors", "Copyright OpenStreetMap contributors", "https://example.org/")
        val opened = mutableListOf<String>()
        val uri =
            object : UriHandler {
                override fun openUri(uri: String) {
                    opened += uri
                }
            }
        show {
            CompositionLocalProvider(LocalUriHandler provides uri) {
                FootnoteText(
                    "15 min walk · ${link.text}",
                    "15 minutes' walk. ${link.spoken}",
                    listOf(link),
                    WB.type.footnote,
                    Color.Black,
                    Modifier.width(120.dp),
                )
            }
        }
        val node = compose.onNodeWithText("15 minutes' walk. ${link.spoken}").fetchSemanticsNode()
        val action = node.config[SemanticsActions.CustomActions].single()
        assertEquals(link.spoken, action.label)
        compose.runOnIdle { action.action() }
        assertEquals(listOf(link.url), opened)
    }

    /** The route's rail takes its height from the words beside it, the caption's and the ends' details included. */
    @Test
    @Config(fontScale = 2f, qualifiers = "w320dp-h2400dp-xxhdpi")
    fun theRouteLaysOutWithWrappingWords() {
        val at = parseInstant("2026-12-07T16:48:00-08:00")
        val plain = mainUiState(TripDemo.inputs(at, spot = TripDemo.downtown), null).copy(caption = "TOMORROW MORNING · YOUR USUAL TRIP")
        val ends = mainUiState(EndsDemo.inputs(EndsDemo.fromHome, settings = TripDemo.located, spot = TripDemo.downtown), null)
        assertNotNull(ends.ends)
        show {
            Column {
                Box(Modifier.height(1_100.dp)) { MainScreen(plain, syncing = false, reduceMotion = true, actions = MainActions()) }
                Box(Modifier.height(1_100.dp)) { MainScreen(ends, syncing = false, reduceMotion = true, actions = MainActions()) }
            }
        }
        assertEquals(2, compose.onAllNodes(hasContentDescription("From San Francisco", substring = true)).fetchSemanticsNodes().size)
    }
}
