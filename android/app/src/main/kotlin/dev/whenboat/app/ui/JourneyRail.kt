// The route's rail as a journey (docs/design/components.md, "Route" and "The
// journey line"): a hollow FROM dot and a filled TO dot joined by the dashed
// ferry line in `sea`; with the engine's journey line, a dimmed You dot level
// with it and a short dotted leg into FROM (none when the line has no leg);
// and after TO, three small dots fading out, because the trip goes on past
// the ferry. Each mark sits level with the text it belongs to, measured from
// that text's own layout, so a wrapped name or the first-trip hint never
// moves a dot off its line. Decoration only: no semantics, no text, no
// motion (Remove animations changes nothing).
package dev.whenboat.app.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.capped
import dev.whenboat.core.engine.YouLine
import dev.whenboat.core.engine.tr

/** The rail's column: the stop dots' width, with the text 12 dp beyond it. */
val RAIL_WIDTH = 18.dp

/** The names' edge: where the route's text starts, right of the rail. */
internal val RAIL_TO_TEXT = RAIL_WIDTH + 12.dp

/** Between the You line and FROM with no mode row: room for the dotted leg (components.md, the journey line). */
private val YOU_TO_FROM = 13.dp

private val STOP_RADIUS = 6.dp
private val RING_WIDTH = 2.5.dp

/** Between a dot's edge and the line or leg that meets it. */
private val DOT_GAP = 3.dp
private val LINE_WIDTH = 2.dp
private val FERRY_DASH = 4.dp

/** The You dot: 8 dp, `ink2` at 60 %. Its leg: 2 dp round dots, 1 on and 4 off, at the same strength. */
private val YOU_RADIUS = 4.dp
private const val YOU_ALPHA = 0.6f
private val LEG_ON = 1.dp
private val LEG_OFF = 4.dp

/** After TO: three 3 dp `sea` dots, 6 dp apart, fading out. */
private val TAIL_RADIUS = 1.5.dp
private val TAIL_STEP = 6.dp
private const val TAIL_FIRST = 0.45f
private const val TAIL_SECOND = 0.25f
private const val TAIL_LAST = 0.10f
private val TAIL_ALPHAS = listOf(TAIL_FIRST, TAIL_SECOND, TAIL_LAST)

/** How far the fading dots reach below the TO dot's centre (its last dot's lower edge). */
val TAIL_BELOW_TO = STOP_RADIUS + DOT_GAP + TAIL_STEP * (TAIL_ALPHAS.size - 1) + TAIL_RADIUS * 2

/**
 * Where one line of text sits, in root pixels: the text's placed top plus
 * that line's centre. Give [placed] to the text's `onGloballyPositioned`
 * (after its padding) and [firstLine] or [lastLine] to its `onTextLayout`.
 */
@Stable
class RailMark {
    private var top by mutableFloatStateOf(Float.NaN)
    private var centre by mutableFloatStateOf(Float.NaN)

    /** NaN until the text is both laid out and placed. */
    val y: Float get() = top + centre

    val placed: (LayoutCoordinates) -> Unit = { top = it.positionInRoot().y }

    val firstLine: (TextLayoutResult) -> Unit = { centre = (it.getLineTop(0) + it.getLineBottom(0)) / 2f }

    val lastLine: (TextLayoutResult) -> Unit = {
        val n = it.lineCount - 1
        centre = (it.getLineTop(n) + it.getLineBottom(n)) / 2f
    }
}

/** The journey line's marks: FROM's line, TO's last line, and the You line when there is one. */
@Stable
class JourneyMarks {
    val you = RailMark()
    val from = RailMark()
    val to = RailMark()
}

/**
 * The engine's `You · 0.6 mi away · 15 min walk` in the You line's style,
 * `You` at weight 500, with the You dot level with its first line. It
 * breaks only after a ` · `, never inside a part, and the dot that ends a
 * wrapped line is not drawn (`You · 0.6 mi away` / `15 min walk`, as on
 * Apple and the web): the characters stay the engine's, so the layout never
 * changes when the dot goes. Its words are FROM's spoken value, so the line
 * itself is never read: it sits inside the route's one element.
 *
 * With [directions], the directions glyph ends the line (docs/design/directions.md,
 * placement A): an inline placeholder glued to the last part, so it wraps
 * with it and never sits alone on a line.
 */
@Composable
fun YouLineText(
    line: YouLine,
    marks: JourneyMarks,
    modifier: Modifier = Modifier,
    directions: DirectionsSpot? = null,
) {
    val joined = remember(line.text) { line.text.wholeParts() }
    var unseen by remember(joined) { mutableStateOf(emptyList<Int>()) }
    val style = capped(WB.type.youLine, WB.type.youLineMax)
    val glyph = directions != null
    val inline =
        if (directions == null) {
            emptyMap()
        } else {
            val placeholder = Placeholder(lineGlyphWidth(style), lineGlyphSize(style), PlaceholderVerticalAlign.TextCenter)
            mapOf(DIRECTIONS_INLINE to InlineTextContent(placeholder) { Box(Modifier.fillMaxSize()) { LineGlyph(directions) } })
        }
    Text(
        remember(joined, unseen, glyph) { youLineText(joined, unseen, glyph) },
        modifier.onGloballyPositioned(marks.you.placed),
        style = style,
        color = WB.colors.ink2,
        inlineContent = inline,
        onTextLayout = { layout ->
            marks.you.firstLine(layout)
            val ends = dotsEndingLines(layout, joined)
            if (ends != unseen) unseen = ends
        },
    )
}

/**
 * What leads into FROM, over [JourneyRail]: the You line when there is one,
 * and under it, right of the dots, the mode row ([modes], given its place;
 * null for none) with [modesToFrom] below it (docs/design/mode-picker.md). The
 * line is silent here: its words are FROM's spoken value. With location off,
 * `Turn on location` ([turnOn]) stands where the You line would.
 */
@Composable
fun JourneyLead(
    line: YouLine?,
    marks: JourneyMarks,
    directions: DirectionsSpot?,
    modesToFrom: Dp,
    modes: (@Composable (Modifier) -> Unit)?,
    turnOn: (() -> Unit)? = null,
) {
    if (line != null) {
        Box(Modifier.fillMaxWidth().then(directions?.let { Modifier.onGloballyPositioned(it.lined) } ?: Modifier)) {
            YouLineText(line, marks, Modifier.padding(start = RAIL_TO_TEXT).clearAndSetSemantics {}, directions)
        }
        Spacer(Modifier.height(if (modes == null) YOU_TO_FROM else LINE_REACH))
    }
    if (line == null && turnOn != null) {
        TextLink(tr(rememberEngineLanguage(), "location.title"), turnOn, Modifier.padding(start = RAIL_TO_TEXT), style = WB.type.remind)
    }
    modes?.invoke(Modifier.padding(start = RAIL_TO_TEXT - CAPSULE_INSET, bottom = modesToFrom))
}

/** The directions glyph's inline content id in the You line. */
private const val DIRECTIONS_INLINE = "directions"

/** Where a wrapped line ends in the ` · ` before a break: that dot's index in [text], one per line but the last. */
internal fun dotsEndingLines(
    layout: TextLayoutResult,
    text: String,
): List<Int> =
    (0 until layout.lineCount - 1).mapNotNull { i ->
        (layout.getLineEnd(i, visibleEnd = true) - 1).takeIf { it in text.indices && text[it] == DOT }
    }

/**
 * [text] with `You` (the engine's first part) at weight 500 and the dots at
 * [unseen] not drawn; with [directions], the glyph's placeholder last, right
 * after the last part and glued to it by a word joiner (the line breaker
 * otherwise may break before a placeholder, leaving the glyph alone on a
 * line at 320 dp).
 */
internal fun youLineText(
    text: String,
    unseen: List<Int>,
    directions: Boolean = false,
): AnnotatedString =
    buildAnnotatedString {
        append(text)
        if (text.startsWith(YOU)) addStyle(SpanStyle(fontWeight = FontWeight.Medium), 0, YOU.length)
        unseen.forEach { addStyle(SpanStyle(color = Color.Transparent), it, it + 1) }
        if (directions) {
            append(WORD_JOINER)
            appendInlineContent(DIRECTIONS_INLINE)
        }
    }

private const val YOU = "You"
private const val DOT = '·'
private const val WORD_JOINER = "\u2060"

private val SPINNER_RADIUS = 5.dp
private val SPINNER_WIDTH = 1.5.dp
private const val SPINNER_SWEEP = 270f
private const val SPINNER_MILLIS = 900
private const val FULL_TURN = 360f

/** The spinner's angle; it stands still with animations off. */
@Composable
private fun findingSpin(finding: Boolean): State<Float> =
    if (finding && LocalMoves.current) {
        rememberInfiniteTransition(label = "finding").animateFloat(
            0f,
            FULL_TURN,
            infiniteRepeatable(tween(SPINNER_MILLIS, easing = LinearEasing)),
            label = "finding",
        )
    } else {
        remember { mutableFloatStateOf(0f) }
    }

/**
 * The rail beside the route's text: fill the block's height (it measures
 * at `IntrinsicSize.Min`). [line] is the engine's journey line: with it the
 * You dot, and the dotted leg only when it has a leg; null draws today's
 * route and the fading dots.
 */
@Composable
fun JourneyRail(
    marks: JourneyMarks,
    line: YouLine?,
    modifier: Modifier = Modifier,
) {
    val sea = WB.colors.sea
    val ferryAlpha = WB.colors.routeAlpha
    val you = WB.colors.ink2.copy(alpha = YOU_ALPHA)
    val spin = findingSpin(line?.finding == true)
    var top by remember { mutableFloatStateOf(Float.NaN) }
    Canvas(modifier.width(RAIL_WIDTH).fillMaxHeight().onGloballyPositioned { top = it.positionInRoot().y }) {
        val fromY = marks.from.y - top
        val toY = marks.to.y - top
        if (fromY.isNaN() || toY.isNaN()) return@Canvas
        val cx = size.width / 2
        val r = STOP_RADIUS.toPx()
        val gap = DOT_GAP.toPx()
        drawLine(
            color = sea.copy(alpha = ferryAlpha),
            start = Offset(cx, fromY + r + gap),
            end = Offset(cx, toY - r - gap),
            strokeWidth = LINE_WIDTH.toPx(),
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(FERRY_DASH.toPx(), FERRY_DASH.toPx())),
        )
        val ring = RING_WIDTH.toPx()
        drawCircle(sea, radius = r - ring / 2, center = Offset(cx, fromY), style = Stroke(width = ring))
        drawCircle(sea, radius = r, center = Offset(cx, toY))
        val youY = marks.you.y - top
        if (line != null && !youY.isNaN()) {
            val yr = YOU_RADIUS.toPx()
            if (line.finding) {
                // A small spinner in the dot's place while the first fix is on its way.
                val sr = SPINNER_RADIUS.toPx()
                drawArc(
                    color = you,
                    startAngle = spin.value,
                    sweepAngle = SPINNER_SWEEP,
                    useCenter = false,
                    topLeft = Offset(cx - sr, youY - sr),
                    size = Size(2 * sr, 2 * sr),
                    style = Stroke(width = SPINNER_WIDTH.toPx(), cap = StrokeCap.Round),
                )
            } else {
                drawCircle(you, radius = yr, center = Offset(cx, youY))
            }
            val legTop = youY + yr + gap
            val legBottom = fromY - r - gap
            if (line.leg != null && legBottom > legTop) {
                drawLine(
                    color = you,
                    start = Offset(cx, legTop),
                    end = Offset(cx, legBottom),
                    strokeWidth = LINE_WIDTH.toPx(),
                    cap = StrokeCap.Round,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(LEG_ON.toPx(), LEG_OFF.toPx())),
                )
            }
        }
        val tail = TAIL_RADIUS.toPx()
        TAIL_ALPHAS.forEachIndexed { i, alpha ->
            val y = toY + r + gap + tail + i * TAIL_STEP.toPx()
            drawCircle(sea.copy(alpha = alpha), radius = tail, center = Offset(cx, y))
        }
    }
}
