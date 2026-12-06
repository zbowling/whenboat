// Calm v3 building blocks (docs/design/components.md): icons, the mark, the
// wave with the boat, the route rail, links, the flip button, the filled
// button, steppers and the fitted headline. Colours, type and geometry come
// only from ui/theme/WhenBoatTheme.kt.
package dev.whenboat.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.VectorGroup
import androidx.compose.ui.graphics.vector.VectorPath
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.group
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.capped

// ---- Icons (line icons on a 24-unit grid) -----------------------------------

private const val ICON_GRID = 24f

private fun lineIcon(
    name: String,
    vararg paths: String,
    width: Float = 1.6f,
): ImageVector =
    ImageVector
        .Builder(name, ICON_GRID.dp, ICON_GRID.dp, ICON_GRID, ICON_GRID)
        .apply {
            for (d in paths) {
                addPath(
                    pathData = addPathNodes(d),
                    fill = null,
                    stroke = SolidColor(Color.Black),
                    strokeLineWidth = width,
                    strokeLineCap = StrokeCap.Round,
                    strokeLineJoin = StrokeJoin.Round,
                )
            }
        }.build()

object WhenBoatIcons {
    val Settings =
        lineIcon(
            "settings",
            "M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0Z",
            "M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4",
            width = 1.4f,
        )

    /** ↓↑: switch direction. */
    val Swap = lineIcon("swap", "M8 4v15M4.5 15.5 8 19l3.5-3.5M16 20V5M12.5 8.5 16 5l3.5 3.5", width = 1.9f)
    val Back = lineIcon("back", "M15 5l-7 7 7 7", width = 1.8f)
    val Bell = lineIcon("bell", "M6.5 16v-5a5.5 5.5 0 0 1 11 0v5l1.5 2h-14Z", "M10 20.5a2 2 0 0 0 4 0", width = 1.7f)
    val BellFilled: ImageVector =
        ImageVector
            .Builder("bellFilled", ICON_GRID.dp, ICON_GRID.dp, ICON_GRID, ICON_GRID)
            .apply {
                addPath(addPathNodes("M6.5 16v-5a5.5 5.5 0 0 1 11 0v5l1.5 2h-14Z"), fill = SolidColor(Color.Black))
                addPath(addPathNodes("M10 20.5a2 2 0 0 0 4 0Z"), fill = SolidColor(Color.Black))
            }.build()

    /** ⓘ for notes and notices. */
    val Info = lineIcon("info", "M20.5 12a8.5 8.5 0 1 1-17 0a8.5 8.5 0 1 1 17 0Z", "M12 11v6", "M12 7.6v.1", width = 1.7f)
    val Minus = lineIcon("minus", "M6 12h12", width = 1.9f)
    val Plus = lineIcon("plus", "M6 12h12M12 6v12", width = 1.9f)
    val Close = lineIcon("close", "M6.5 6.5l11 11M17.5 6.5l-11 11", width = 1.7f)
}

// ---- The mark, the wave and the boat ------------------------------------------

/**
 * The owner's mark (res/drawable/whenboat_mark.xml, generated from web/brand),
 * recoloured at the use site: hull → `ink`, speed dash → `blue`, so it reads in
 * dark mode and increased contrast.
 */
@Composable
fun Mark(
    modifier: Modifier = Modifier,
    width: Dp = 40.dp,
) {
    val src = ImageVector.vectorResource(R.drawable.whenboat_mark)
    val ink = WB.colors.ink
    val blue = WB.colors.blue
    val recolored =
        remember(src, ink, blue) {
            // The generated mark uses navy for the hull and vermilion for the dash.
            fun map(c: Color) = if (c.red > c.blue) blue else ink
            ImageVector
                .Builder(src.name, src.defaultWidth, src.defaultHeight, src.viewportWidth, src.viewportHeight)
                .apply {
                    fun copy(g: VectorGroup) {
                        group(g.name, g.rotation, g.pivotX, g.pivotY, g.scaleX, g.scaleY, g.translationX, g.translationY, g.clipPathData) {
                            for (node in g) {
                                when (node) {
                                    is VectorGroup -> {
                                        copy(node)
                                    }

                                    is VectorPath -> {
                                        addPath(
                                            pathData = node.pathData,
                                            pathFillType = node.pathFillType,
                                            name = node.name,
                                            fill = (node.fill as? SolidColor)?.let { SolidColor(map(it.value)) },
                                            stroke = (node.stroke as? SolidColor)?.let { SolidColor(map(it.value)) },
                                            strokeLineWidth = node.strokeLineWidth,
                                        )
                                    }
                                }
                            }
                        }
                    }
                    copy(src.root)
                }.build()
        }
    Image(recolored, contentDescription = null, modifier = modifier.size(width, width / 2))
}

/** The wave's box: 390 × 34, stretched to the panel's width (tokens.md). */
private const val WAVE_W = 390f
private const val WAVE_H = 34f
private val WAVE_HEIGHT = 34.dp

/** The boat sits 52 dp from the trailing edge with its hull on the crest, 9 dp above the wave box. */
private val BOAT_END = 52.dp
private val BOAT_RISE = 9.dp

/** Below this width the boat is dropped and only the wave remains. */
private val BOAT_MIN_WIDTH = 120.dp
private const val WAVE_ALPHA = 0.7f

/**
 * The single wave line with the boat riding it: the panel's foot. Static, never
 * animated. Decorative, so it is hidden from screen readers.
 */
@Composable
fun WaveWithBoat(
    modifier: Modifier = Modifier,
    showBoat: Boolean = true,
) {
    val blue = WB.colors.blue
    BoxWithConstraints(modifier.fillMaxWidth().height(WAVE_HEIGHT + BOAT_RISE)) {
        Canvas(Modifier.fillMaxWidth().height(WAVE_HEIGHT).align(Alignment.BottomStart)) {
            val sx = size.width / WAVE_W
            val sy = size.height / WAVE_H
            fun x(v: Float) = v * sx

            fun y(v: Float) = v * sy
            // M0 22 C40 22 60 14 100 14 S160 22 200 22 S260 14 300 14 S360 22 390 22
            val p =
                Path().apply {
                    moveTo(x(0f), y(22f))
                    cubicTo(x(40f), y(22f), x(60f), y(14f), x(100f), y(14f))
                    cubicTo(x(140f), y(14f), x(160f), y(22f), x(200f), y(22f))
                    cubicTo(x(240f), y(22f), x(260f), y(14f), x(300f), y(14f))
                    cubicTo(x(340f), y(14f), x(360f), y(22f), x(390f), y(22f))
                }
            drawPath(p, blue.copy(alpha = WAVE_ALPHA), style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round))
        }
        if (showBoat && maxWidth >= BOAT_MIN_WIDTH) {
            Mark(Modifier.align(Alignment.TopEnd).padding(end = BOAT_END))
        }
    }
}

/** A 2 dp dashed line between a hollow FROM dot and a filled TO dot, in the transit-map style. */
@Composable
fun RouteRail(
    /** Distance from the top to the FROM dot's centre. */
    fromCenter: Dp,
    /** Distance from the bottom to the TO dot's centre. */
    toCenter: Dp,
    modifier: Modifier = Modifier,
) {
    val blue = WB.colors.blue
    Canvas(modifier.width(18.dp).fillMaxHeight()) {
        val cx = size.width / 2
        val r = 6.dp.toPx()
        val ring = 2.5.dp.toPx()
        val top = fromCenter.toPx()
        val bottom = size.height - toCenter.toPx()
        drawLine(
            color = blue.copy(alpha = 0.55f),
            start = Offset(cx, top + r + 3.dp.toPx()),
            end = Offset(cx, bottom - r - 3.dp.toPx()),
            strokeWidth = 2.dp.toPx(),
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 4.dp.toPx())),
        )
        drawCircle(blue, radius = r - ring / 2, center = Offset(cx, top), style = Stroke(width = ring))
        drawCircle(blue, radius = r, center = Offset(cx, bottom))
    }
}

// ---- Text --------------------------------------------------------------------

/** Uppercase `ink2` label (`EVENING · AUTOMATIC · FROM`, `TO`, section headers), capped near AX2. */
@Composable
fun Label(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = WB.colors.ink2,
) {
    Text(text.uppercase(), modifier = modifier, style = capped(WB.type.routeLabel, WB.type.routeLabelMax), color = color)
}

/** A quiet text action in `blue`, in a 48 dp target. */
@Composable
fun TextLink(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: TextStyle = WB.type.link,
    color: Color = WB.colors.blue,
    icon: ImageVector? = null,
) {
    Row(
        modifier
            .heightIn(min = Space.target)
            .clickable(role = Role.Button, onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = color, modifier = Modifier.padding(end = 10.dp).size(18.dp))
        }
        Text(text, style = style, color = color)
    }
}

/** A 44 dp `panel` circle with a `blue` icon, inside a 48 dp target (the flip button). */
@Composable
fun CircleButton(
    icon: ImageVector,
    description: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    Box(
        modifier
            .sizeIn(minWidth = Space.target, minHeight = Space.target)
            .clip(WB.shapes.circle)
            .clickable(enabled = enabled, role = Role.Button, onClickLabel = description, onClick = onClick)
            .semantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(Space.flip).background(WB.colors.panel, WB.shapes.circle), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = if (enabled) WB.colors.blue else WB.colors.ink2, modifier = Modifier.size(22.dp))
        }
    }
}

/** The one filled button: `blue` with `bg` text (white in light), radius 14, 50 tall. */
@Composable
fun PrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    Box(
        modifier
            .fillMaxWidth()
            .heightIn(min = 50.dp)
            .clip(WB.shapes.button)
            .background(if (enabled) WB.colors.blue else WB.colors.panel)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = WB.type.button, color = if (enabled) WB.colors.bg else WB.colors.ink2)
    }
}

@Composable
fun Hairline(modifier: Modifier = Modifier) = HorizontalDivider(modifier = modifier, thickness = WB.shapes.hairline, color = WB.colors.rule)

@Composable
fun Stepper(
    label: String,
    value: Int,
    unit: String,
    onChange: (Int) -> Unit,
    modifier: Modifier = Modifier,
    min: Int = 0,
    max: Int = 180,
) {
    Row(modifier.fillMaxWidth().heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f).padding(end = 8.dp), style = WB.type.body, color = WB.colors.ink)
        CircleButton(WhenBoatIcons.Minus, "Less: $label", { onChange((value - 1).coerceAtLeast(min)) }, enabled = value > min)
        Text(
            "$value $unit",
            Modifier.padding(horizontal = 6.dp).semantics { contentDescription = "$label: $value minutes" },
            style = WB.type.rowTime,
            color = WB.colors.ink,
        )
        CircleButton(WhenBoatIcons.Plus, "More: $label", { onChange((value + 1).coerceAtMost(max)) }, enabled = value < max)
    }
}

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

/** Gap between a number and its unit (`12` `min`). */
private val UNIT_GAP = 14.dp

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
            quantities.forEach { q ->
                Row {
                    Text(q.number, Modifier.alignByBaseline(), style = n, color = WB.colors.ink, softWrap = false)
                    Text(q.unit, Modifier.alignByBaseline().padding(start = UNIT_GAP), style = u, color = WB.colors.ink, softWrap = false)
                }
            }
        }
    }
}
