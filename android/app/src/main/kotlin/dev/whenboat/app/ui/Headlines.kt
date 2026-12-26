// The answer's large type: the huge number with its unit, and the one-line
// headline for every other state (docs/design/tokens.md, "Type").
package dev.whenboat.app.ui

import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.capped

/**
 * A headline that isn't a number plus a unit (`Leave now`, `No more boats
 * today`): 40 sp bold, capped at 64 dp, and shrunk only as far as needed for
 * its longest word to fit, so large text and narrow screens never clip or
 * break words.
 */
@Composable
fun FittedHeadline(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = WB.colors.ink,
) {
    val style = capped(WB.type.headline, WB.type.headlineMax)
    val measurer = rememberTextMeasurer()
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val maxPx = constraints.maxWidth
        val longest = text.split(' ').maxByOrNull { measurer.measure(it, style, softWrap = false).size.width }.orEmpty()
        var size: TextUnit = style.fontSize
        val floor = WB.type.headlineMin
        while (size > floor) {
            val w = measurer.measure(longest, style.copy(fontSize = size), softWrap = false).size.width
            if (w <= maxPx) break
            size = (size.value - 2).sp
        }
        val scaled = size.value / style.fontSize.value
        Text(text, style = style.copy(fontSize = size, lineHeight = (style.lineHeight.value * scaled).sp), color = color)
    }
}

/** Gap between a number and its unit (`12` `min`): 14 visually, once Arimo's side bearings are added. */
private val UNIT_GAP = 8.dp

/** Gap between two quantities (`1 hr` `15 min`). */
private val QUANTITY_GAP = 20.dp

/**
 * The huge number with its unit: `12` `min`, `1` `hr` `15` `min`. Starts at
 * 96 sp (84 at ≤ 360 dp), grows with the font scale up to 132 dp, and shrinks
 * together with its unit until the line fits; past [WhenBoatType.numberMin]
 * the quantities wrap, but a number never leaves its unit.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AnswerNumber(
    quantities: List<Quantity>,
    narrow: Boolean,
    modifier: Modifier = Modifier,
) {
    val type = WB.type
    val start = if (narrow) type.number.copy(fontSize = type.numberNarrow) else type.number
    val number = capped(start, type.numberMax)
    val unitRatio = type.unit.fontSize.value / type.number.fontSize.value
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    BoxWithConstraints(modifier.fillMaxWidth()) {
        fun styles(size: TextUnit): Pair<TextStyle, TextStyle> {
            val k = size.value / number.fontSize.value
            val n = number.copy(fontSize = size, lineHeight = (number.lineHeight.value * k).sp)
            val u =
                type.unit.copy(
                    fontSize = (size.value * unitRatio).sp,
                    lineHeight = (size.value * unitRatio * (type.unit.lineHeight.value / type.unit.fontSize.value)).sp,
                )
            return n to u
        }

        fun width(size: TextUnit): Int {
            val (n, u) = styles(size)
            val gaps = with(density) { (UNIT_GAP * quantities.size + QUANTITY_GAP * (quantities.size - 1)).roundToPx() }
            return quantities.sumOf {
                measurer.measure(it.number, n, softWrap = false).size.width + measurer.measure(it.unit, u, softWrap = false).size.width
            } + gaps
        }
        var size = number.fontSize
        while (size > type.numberMin && width(size) > constraints.maxWidth) size = (size.value - 2).sp
        val (n, u) = styles(size)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(QUANTITY_GAP)) {
            quantities.forEachIndexed { i, q ->
                Row {
                    val rolling = key(i, quantities.size) { Modifier.rolls(q.number, n, WB.colors.num) }
                    Text(q.number, Modifier.alignByBaseline().then(rolling), style = n, color = WB.colors.num, softWrap = false)
                    Text(q.unit, Modifier.alignByBaseline().padding(start = UNIT_GAP), style = u, color = WB.colors.num, softWrap = false)
                }
            }
        }
    }
}

/** How far the number moves as it rolls, in its own font size. */
private const val ROLL = 0.4f
private const val ROLL_MS = 360

/** The old number is gone this far into the roll. */
private const val OLD_GONE = 0.55f

/**
 * The countdown rolls: when [number] changes, the old one drops out as the
 * new one drops in. Both are only drawn that way: the layout and TalkBack
 * have the new number at once.
 */
@Composable
private fun Modifier.rolls(
    number: String,
    style: TextStyle,
    color: Color,
): Modifier {
    if (!LocalMoves.current) return this
    val measurer = rememberTextMeasurer()
    // The number now, and the one before it.
    val shown = remember { mutableStateOf(number to number) }
    if (shown.value.first != number) shown.value = number to shown.value.first
    val old = shown.value.second
    val left = changing(number, spec = tween(ROLL_MS, easing = Settle))
    return drawWithContent {
        val p = left.value
        if (p == 0f) return@drawWithContent drawContent()
        val far = style.fontSize.toPx() * ROLL
        drawIntoCanvas { canvas ->
            canvas.saveLayer(Rect(-far, -far, size.width + far, size.height + far), Paint().apply { alpha = 1f - p })
            canvas.translate(0f, -far * p)
            drawContent()
            canvas.restore()
        }
        val fade = ((p - (1f - OLD_GONE)) / OLD_GONE).coerceIn(0f, 1f)
        if (fade > 0f) {
            val line = measurer.measure(old, style, softWrap = false)
            drawText(line, color, Offset(0f, far * (1f - p)), alpha = fade)
        }
    }
}
