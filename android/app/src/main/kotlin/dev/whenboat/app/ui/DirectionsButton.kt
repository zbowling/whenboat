// The directions button on the main screen (docs/design/directions.md,
// "Where the button sits"; both flavors). The glyph is drawn inside the
// route, which is one element for TalkBack (its semantics are cleared and
// set), so the glyph itself is decoration. The button is a separate 48 dp
// target laid over the glyph (on the journey line, over the whole line), a
// sibling of the route: it is the one thing
// on the journey line focus lands on, and it never grows the line or the
// row. Calm: `ink2`, no label, no chip, no motion.
package dev.whenboat.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.capped
import kotlin.math.ceil
import kotlin.math.roundToInt

/** The button's test tag. */
const val DIRECTIONS_TAG = "directions"

/** Placement A: the glyph is 16 dp beside the You line's 13 sp, scaled (and capped) with it, in the flip button's column. */
private const val LINE_GLYPH_RATIO = 16f / 13f

/** Between the You line's words and the glyph's column. */
internal val LINE_TO_GLYPH = 8.dp

/** How far the whole line's target reaches below it (the mode row's targets start there), and its pressed shape. */
internal val LINE_REACH = 6.dp
private val LINE_SHAPE = RoundedCornerShape(10.dp)

/** Placement B: 20 dp beside the stop name's 17 sp, scaled with it, 8 dp after the name's first line. */
private const val NAME_GLYPH_RATIO = 20f / 17f
private val NAME_GAP = 8.dp

/**
 * Where the glyph is, relative to the box the button is laid in: the glyph
 * reports [placed], the box [anchored]. Relative, so scrolling changes
 * nothing; null until both are placed (no button yet).
 */
@Stable
class DirectionsSpot {
    private var anchor: LayoutCoordinates? = null
    private var glyph: LayoutCoordinates? = null

    private var line: LayoutCoordinates? = null

    var centre by mutableStateOf<Offset?>(null)
        private set

    /** The whole journey line, in the same box; null with no line on screen. */
    var lineBounds by mutableStateOf<Rect?>(null)
        private set

    val anchored: (LayoutCoordinates) -> Unit = {
        anchor = it
        update()
    }

    val lined: (LayoutCoordinates) -> Unit = {
        line = it
        update()
    }

    val placed: (LayoutCoordinates) -> Unit = {
        glyph = it
        update()
    }

    private fun update() {
        val a = anchor?.takeIf { it.isAttached } ?: return
        val g = glyph?.takeIf { it.isAttached } ?: return
        val c = a.localPositionOf(g, Offset(g.size.width / 2f, g.size.height / 2f))
        if (c != centre) centre = c
        val l = line?.takeIf { it.isAttached }
        val b = l?.let { Rect(a.localPositionOf(it, Offset.Zero), Size(it.size.width.toFloat(), it.size.height.toFloat())) }
        if (b != lineBounds) lineBounds = b
    }
}

/** The glyph, in `ink2`, filling [modifier]'s size. Decoration: the button over it carries the words. */
@Composable
fun DirectionsGlyph(
    spot: DirectionsSpot,
    modifier: Modifier = Modifier,
) {
    Icon(WhenBoatIcons.Directions, contentDescription = null, tint = WB.colors.ink2, modifier = modifier.onGloballyPositioned(spot.placed))
}

/** Placement A's glyph: centred in the flip button's column, level with the You line's first line. */
@Composable
fun LineGlyph(spot: DirectionsSpot) {
    val style = capped(WB.type.youLine, WB.type.youLineMax)
    val density = LocalDensity.current
    val size = with(density) { (style.fontSize * LINE_GLYPH_RATIO).toDp() }
    val line = with(density) { style.lineHeight.toDp() }
    Box(Modifier.width(Space.target).height(line), contentAlignment = Alignment.Center) {
        DirectionsGlyph(spot, Modifier.size(size))
    }
}

/**
 * Placement B: FROM's [name] in [style], then the glyph 8 dp after the
 * name's first line, centred on it; the name wraps (never truncates)
 * before the glyph, and the glyph follows its widest line, not the column's
 * edge. Without [spot], the name alone, exactly as before.
 */
@Composable
fun NameWithDirections(
    name: String,
    style: TextStyle,
    spot: DirectionsSpot?,
    modifier: Modifier = Modifier,
    textModifier: Modifier = Modifier,
    arrow: Boolean = false,
    onTextLayout: (TextLayoutResult) -> Unit = {},
) = NameWithGlyph(name, style, spot?.let { s -> { m -> DirectionsGlyph(s, m) } }, modifier, textModifier, arrow, onTextLayout)

/** A stop's [name], then [glyph] after its first line, as [NameWithDirections]. */
@Composable
internal fun NameWithGlyph(
    name: String,
    style: TextStyle,
    glyph: (@Composable (Modifier) -> Unit)?,
    modifier: Modifier = Modifier,
    textModifier: Modifier = Modifier,
    arrow: Boolean = false,
    onTextLayout: (TextLayoutResult) -> Unit = {},
) {
    if (glyph == null) {
        StopName(name, modifier.then(textModifier), style, arrow, onTextLayout = onTextLayout)
        return
    }
    val density = LocalDensity.current
    val size = with(density) { (style.fontSize * NAME_GLYPH_RATIO).toDp() }
    val line = with(density) { style.lineHeight.toDp() }
    val widest = remember { WidestLine() }
    Row(modifier) {
        StopName(name, textModifier.weight(1f, fill = false).then(widest.modifier), style, arrow) {
            widest.measured(it)
            onTextLayout(it)
        }
        glyph(Modifier.padding(start = NAME_GAP, top = ((line - size) / 2).coerceAtLeast(0.dp)).size(size))
    }
}

/**
 * A wrapped Text is as wide as its constraint; this reports it as wide as
 * its widest line instead, so what follows it sits after the words. The
 * Text calls [measured] while it measures, inside [modifier]'s measure.
 */
private class WidestLine {
    private var px = 0

    fun measured(layout: TextLayoutResult) {
        px = ceil((0 until layout.lineCount).maxOf { layout.getLineRight(it) }).toInt()
    }

    val modifier =
        Modifier.layout { measurable, constraints ->
            val p = measurable.measure(constraints)
            val width = px.takeIf { it in 1..p.width } ?: p.width
            layout(width, p.height) { p.place(0, 0) }
        }
}

/**
 * The route [content] with the directions button laid over its glyph. The
 * button comes before the route for TalkBack on the journey line ([first],
 * placement A) and right after it next to FROM's name (placement B).
 */
@Composable
fun WithDirections(
    directions: DirectionsUi?,
    spot: DirectionsSpot,
    first: Boolean,
    onOpen: (DirectionsUi) -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Box(
        modifier
            .fillMaxWidth()
            .onGloballyPositioned(spot.anchored)
            .semantics { isTraversalGroup = true },
    ) {
        content()
        val centre = spot.centre
        if (directions != null && centre != null) DirectionsTarget(directions, centre, spot.lineBounds.takeIf { first }, onOpen)
    }
}

@Composable
private fun DirectionsTarget(
    ui: DirectionsUi,
    centre: Offset,
    line: Rect?,
    onOpen: (DirectionsUi) -> Unit,
) {
    val place =
        with(LocalDensity.current) {
            if (line == null) {
                val half = (Space.target / 2).toPx()
                Modifier
                    .offset { IntOffset((centre.x - half).roundToInt(), (centre.y - half).roundToInt()) }
                    .size(Space.target)
                    .clip(CircleShape)
            } else {
                // The whole line, at least 48 dp tall: down to the mode row's targets, and up over the space above.
                val bottom = line.bottom + LINE_REACH.toPx()
                val height = maxOf(Space.target.toPx(), bottom - line.top)
                Modifier
                    .offset { IntOffset(line.left.roundToInt(), (bottom - height).roundToInt()) }
                    .size(line.width.toDp(), height.toDp())
                    .clip(LINE_SHAPE)
            }
        }
    Box(
        place
            .clickable(role = Role.Button, onClickLabel = ui.action) { onOpen(ui) }
            .semantics {
                contentDescription = ui.label
                traversalIndex = if (line != null) -1f else 1f
            }.testTag(DIRECTIONS_TAG),
    )
}
