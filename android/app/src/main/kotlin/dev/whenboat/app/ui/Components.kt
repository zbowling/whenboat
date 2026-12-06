package dev.whenboat.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.VectorGroup
import androidx.compose.ui.graphics.vector.VectorPath
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.group
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.WB

// ---- Icons (line icons from the Study A drawing, 24-unit grid) ---------------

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
            "M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1",
        )
    val Swap = lineIcon("swap", "M7 4v15M3.5 15.5 7 19l3.5-3.5M17 20V5M13.5 8.5 17 5l3.5 3.5", width = 1.8f)
    val Back = lineIcon("back", "M15 5l-7 7 7 7", width = 1.8f)
    val Bell = lineIcon("bell", "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z", "M10 20.5a2 2 0 0 0 4 0")
    val BellFilled: ImageVector =
        ImageVector
            .Builder("bellFilled", ICON_GRID.dp, ICON_GRID.dp, ICON_GRID, ICON_GRID)
            .apply {
                addPath(addPathNodes("M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"), fill = SolidColor(Color.Black))
                addPath(addPathNodes("M10 20.5a2 2 0 0 0 4 0"), fill = SolidColor(Color.Black))
            }.build()
    val Minus = lineIcon("minus", "M6 12h12", width = 1.8f)
    val Plus = lineIcon("plus", "M6 12h12M12 6v12", width = 1.8f)
    val Close = lineIcon("close", "M6 6l12 12M18 6 6 18", width = 1.8f)
}

/**
 * The owner's logo mark (res/drawable/whenboat_mark.xml, generated from
 * web/brand), recoloured at the use site: navy → ink, vermilion → accent, so
 * it reads in dark mode and high contrast.
 */
@Composable
fun Mark(modifier: Modifier = Modifier) {
    val src = ImageVector.vectorResource(R.drawable.whenboat_mark)
    val ink = WB.colors.ink
    val accent = WB.colors.accent
    val recolored =
        remember(src, ink, accent) {
            fun map(c: Color) = if (c.red > c.blue) accent else ink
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
    Image(recolored, contentDescription = null, modifier = modifier.size(40.dp, 20.dp))
}

@Composable
fun TopRule() = HorizontalDivider(thickness = WB.shapes.rule, color = WB.colors.ink)

@Composable
fun Hairline(modifier: Modifier = Modifier) = HorizontalDivider(modifier = modifier, thickness = WB.shapes.hairline, color = WB.colors.rule)

/** The single vermilion wake line between the answer and the upcoming rows. */
@Composable
fun WakeLine(modifier: Modifier = Modifier) {
    val accent = WB.colors.accent
    Canvas(modifier.fillMaxWidth().height(10.dp)) {
        val sx = size.width / 342f
        val sy = size.height / 10f
        val p =
            Path().apply {
                moveTo(0f, 6f * sy)
                cubicTo(60f * sx, 6f * sy, 90f * sx, 2f * sy, 150f * sx, 2f * sy)
                cubicTo(210f * sx, 2f * sy, 250f * sx, 7f * sy, 342f * sx, 6f * sy)
            }
        drawPath(p, accent, style = Stroke(width = 1.4.dp.toPx(), cap = StrokeCap.Round))
    }
}

@Composable
fun Label(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = WB.colors.ink2,
) {
    Text(text.uppercase(), modifier = modifier, style = WB.type.routeLabel, color = color)
}

/** A text link in the Study A style: semibold, underlined, 48 dp tall target. */
@Composable
fun TextLink(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: TextStyle = WB.type.link,
    color: Color = WB.colors.ink,
) {
    Box(
        modifier
            .heightIn(min = 48.dp)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.CenterStart,
    ) {
        Text(text, style = style.copy(textDecoration = TextDecoration.Underline), color = color)
    }
}

/** 44 dp outlined circle inside a 48 dp target. */
@Composable
fun CircleButton(
    icon: ImageVector,
    description: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier
            .sizeIn(minWidth = 48.dp, minHeight = 48.dp)
            .clip(WB.shapes.iconButton)
            .clickable(role = Role.Button, onClickLabel = description, onClick = onClick)
            .semantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(44.dp).border(WB.shapes.hairline, WB.colors.rule, WB.shapes.iconButton), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = WB.colors.ink, modifier = Modifier.size(20.dp))
        }
    }
}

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
        CircleButton(WhenBoatIcons.Minus, "Less: $label", { onChange((value - 1).coerceAtLeast(min)) })
        Text(
            "$value $unit",
            Modifier.padding(horizontal = 8.dp).semantics { contentDescription = "$label: $value minutes" },
            style = WB.type.tableTime,
            color = WB.colors.ink,
        )
        CircleButton(WhenBoatIcons.Plus, "More: $label", { onChange((value + 1).coerceAtMost(max)) })
    }
}

/**
 * The headline is the only large type. It wraps like prose and shrinks only
 * as far as needed for its longest word to fit the width (floor 40 sp), so
 * large text and narrow screens never clip or break words.
 */
@Composable
fun FittedHeadline(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = WB.colors.ink,
) {
    val style = WB.type.headline
    val measurer = rememberTextMeasurer()
    // Keep a number with its unit ("12 min") on one line, as in the design.
    val display = remember(text) { text.replace(Regex("(\\d) (min|hr)\\b"), "$1\u00A0$2") }
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val maxPx = constraints.maxWidth
        val longest = display.split(' ').maxByOrNull { measurer.measure(it, style, softWrap = false).size.width }.orEmpty()
        var size: TextUnit = style.fontSize
        val floor = WB.type.headlineMinSize
        while (size > floor) {
            val w = measurer.measure(longest, style.copy(fontSize = size), softWrap = false).size.width
            if (w <= maxPx) break
            size = (size.value - 2).sp
        }
        val scaled = size.value / style.fontSize.value
        Text(
            display,
            style = style.copy(fontSize = size, lineHeight = (style.lineHeight.value * scaled).sp),
            color = color,
        )
    }
}

/** Primary action: a ruled box, not a filled pill (design: "Don't use filled pills"). */
@Composable
fun RuleButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    Box(
        modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .clip(WB.shapes.box)
            .border(WB.shapes.rule, if (enabled) WB.colors.ink else WB.colors.rule, WB.shapes.box)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = WB.type.link, color = if (enabled) WB.colors.ink else WB.colors.ink2)
    }
}

val Gutter: Dp = 24.dp

/** Side gutter at widths ≤ [NARROW_WIDTH] (design: 16 at ≤ 360). */
val NarrowGutter: Dp = 16.dp
val NARROW_WIDTH: Dp = 360.dp
