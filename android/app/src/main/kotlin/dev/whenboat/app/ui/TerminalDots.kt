// The dots, names and ferry lines over the terminal picker's map, and the
// rider's own dot, which is only ever drawn here (docs/flows/terminal-picker.md).
package dev.whenboat.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.whenboat.app.ui.theme.Tokens
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.LabelSide
import dev.whenboat.core.engine.PickerArea
import dev.whenboat.core.engine.pickerLane
import dev.whenboat.core.engine.tr

/** From this zoom the rider's dot has its name. */
internal const val NAMED_RIDER_ZOOM = 12.0
private const val PAD_X = 7
private const val PAD_Y = 2
private const val NAME_OFF = 14
private const val LARGEST_NAMES = 1.3f
private const val HALO = 0.18f
private val DASH = 5.dp
private val DASH_GAP = 6.dp

/** Measures and draws the names. They grow with the rider's text size, up to a point: the list has them at any size. */
internal class DotNames(
    private val measurer: TextMeasurer,
    private val style: TextStyle,
    private val density: Density,
) {
    private val names = Density(density.density, minOf(density.fontScale, LARGEST_NAMES))

    fun of(text: String): TextLayoutResult = measurer.measure(text, style, maxLines = 1, softWrap = false, density = names)

    fun widthDp(text: String): Double = of(text).size.width / density.density.toDouble() + 2 * PAD_X

    val heightDp: Double = of("A").size.height / density.density.toDouble() + 2 * PAD_Y
}

@Composable
internal fun rememberDotNames(): DotNames {
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer(cacheSize = 64)
    val style = WB.type.zoneNote.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    return remember(measurer, density, style) { DotNames(measurer, style, density) }
}

@Composable
internal fun rememberMapWords(): TerminalMapWords {
    val lang = rememberEngineLanguage()
    return remember(lang) {
        TerminalMapWords(
            two = { a, b -> tr(lang, "list.and", "list" to a, "last" to b) },
            area = { if (it == PickerArea.Near) "" else tr(lang, "picker.area.${it.wire}") },
        )
    }
}

/** [dots] as laid out by [drawnDots]; [at] is where a place is, in px. */
@Composable
internal fun TerminalDots(
    ui: TerminalMapUi,
    dots: List<DrawnDot>,
    names: DotNames,
    namesRider: Boolean,
    at: (lat: Double, lon: Double) -> Offset,
    modifier: Modifier = Modifier,
) {
    val colors = WB.colors
    val you = tr(rememberEngineLanguage(), "picker.you")
    Canvas(modifier) {
        ferryLines(ui, colors.blue, at)
        // Names under the dots, and the picked terminal over both.
        val (on, others) = dots.partition { !it.many && ui.selected in it.ids }
        others.forEach { nameOf(it, names, colors, on = false) }
        others.forEach { dot(it, ui, names, colors) }
        ui.you?.let { (lat, lon) -> rider(at(lat, lon), names.of(you).takeIf { namesRider }, colors) }
        on.forEach {
            nameOf(it, names, colors, on = true)
            pickedDot(it.center(this), colors)
        }
    }
}

private fun DrawnDot.center(density: Density) = with(density) { Offset(x.toFloat().dp.toPx(), y.toFloat().dp.toPx()) }

/** Flow: docs/flows/terminal-picker.md#draw-the-ferries */
private fun DrawScope.ferryLines(
    ui: TerminalMapUi,
    color: Color,
    at: (Double, Double) -> Offset,
) {
    val by = ui.dots.associateBy { it.id }
    val stroke =
        Stroke(
            2.5.dp.toPx(),
            cap = StrokeCap.Round,
            join = StrokeJoin.Round,
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(DASH.toPx(), DASH_GAP.toPx())),
        )
    ui.lines.distinctBy { (a, b) -> setOf(a, b) }.forEach { (a, b) ->
        val from = by[a] ?: return@forEach
        val to = by[b] ?: return@forEach
        val way = listOf(from.lat to from.lon) + pickerLane(a, b) + (to.lat to to.lon)
        val path = Path()
        way.map { (lat, lon) -> at(lat, lon) }.forEachIndexed { i, p -> if (i == 0) path.moveTo(p.x, p.y) else path.lineTo(p.x, p.y) }
        drawPath(path, color, style = stroke)
    }
}

/** Each name carries its own ground: it stands over the map's own colors. */
private fun DrawScope.tag(
    text: TextLayoutResult,
    topLeft: Offset,
    ground: Color,
    ink: Color,
) {
    val pad = Offset(PAD_X.dp.toPx(), PAD_Y.dp.toPx())
    drawRoundRect(
        ground,
        topLeft,
        Size(text.size.width + 2 * pad.x, text.size.height + 2 * pad.y),
        CornerRadius(8.dp.toPx()),
    )
    drawText(text, ink, topLeft + pad)
}

private fun DrawScope.nameOf(
    d: DrawnDot,
    names: DotNames,
    colors: Tokens,
    on: Boolean,
) {
    val side = d.side ?: return
    val text = names.of(d.name)
    val w = text.size.width + 2 * PAD_X.dp.toPx()
    val h = text.size.height + 2 * PAD_Y.dp.toPx()
    val off = NAME_OFF.dp.toPx()
    val c = d.center(this)
    val topLeft =
        when (side) {
            LabelSide.Below -> Offset(c.x - w / 2, c.y + off)
            LabelSide.Right -> Offset(c.x + off, c.y - h / 2)
            LabelSide.Left -> Offset(c.x - off - w, c.y - h / 2)
            LabelSide.Above -> Offset(c.x - w / 2, c.y - off - h)
        }
    when {
        on -> tag(text, topLeft, colors.blue, colors.bg)
        d.open -> tag(text, topLeft, colors.bg, colors.ink)
        else -> tag(text, topLeft, colors.bg, colors.ink2)
    }
}

private fun DrawScope.ring(
    c: Offset,
    radius: Dp,
    width: Dp,
    colors: Tokens,
) {
    drawCircle(colors.blue, radius.toPx(), c)
    drawCircle(colors.bg, (radius - width).toPx(), c)
}

private fun DrawScope.dot(
    d: DrawnDot,
    ui: TerminalMapUi,
    names: DotNames,
    colors: Tokens,
) {
    val c = d.center(this)
    when {
        !d.open -> {
            drawCircle(colors.control, 5.dp.toPx(), c)
        }

        d.many -> {
            drawCircle(colors.blue, 14.dp.toPx(), c)
            val n = names.of(d.ids.size.toString())
            drawText(n, colors.bg, c - Offset(n.size.width / 2f, n.size.height / 2f))
        }

        ui.from in d.ids -> {
            ring(c, 10.dp, 5.dp, colors)
        }

        else -> {
            ring(c, 8.dp, 4.dp, colors)
        }
    }
}

private fun DrawScope.pickedDot(
    c: Offset,
    colors: Tokens,
) {
    ring(c, 14.dp, 2.dp, colors)
    drawCircle(colors.blue, 8.dp.toPx(), c)
}

private fun DrawScope.rider(
    c: Offset,
    name: TextLayoutResult?,
    colors: Tokens,
) {
    drawCircle(colors.ink, 16.dp.toPx(), c, alpha = HALO)
    drawCircle(colors.bg, 9.dp.toPx(), c)
    drawCircle(colors.ink, 6.dp.toPx(), c)
    name?.let { tag(it, Offset(c.x - it.size.width / 2f - PAD_X.dp.toPx(), c.y + 12.dp.toPx()), colors.ink, colors.bg) }
}
