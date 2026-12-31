// How full a lot is, drawn (docs/design/components.md "Parking"): the bar and
// the hour chart. The gradient's color is the boats' too (BusyPeople.kt). Always beside the engine's words, so both are hidden from
// TalkBack or heard as those words.
package dev.whenboat.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.ParkingHour
import dev.whenboat.core.engine.tr

/** Empty to full (docs/design/tokens.md "Fill"): the one place with colors beside blue. */
@Suppress("MagicNumber") // The token's own values.
private val STOPS =
    arrayOf(
        0f to Color(0xFF6EAEFF),
        0.42f to Color(0xFF3484E2),
        0.58f to Color(0xFF68BAAA),
        0.74f to Color(0xFFF0B040),
        1f to Color(0xFFD64E26),
    )
private const val PERCENT = 100f

internal val FULL_COLOR = STOPS.last().second

/** The gradient's color at [percent]. */
internal fun fillColor(percent: Int): Color {
    val at = percent / PERCENT
    val i = STOPS.indexOfLast { it.first <= at }.coerceAtMost(STOPS.size - 2)
    val (from, a) = STOPS[i]
    val (to, b) = STOPS[i + 1]
    return lerp(a, b, (at - from) / (to - from))
}

/** The whole gradient is laid down and cut at the level, so a color always means the same level. */
@Suppress("SpreadOperator") // The platform's gradient takes varargs; five stops.
@Composable
internal fun FillBar(
    percent: Int,
    modifier: Modifier = Modifier,
    height: Dp = 12.dp,
) {
    val empty = WB.colors.rule
    Canvas(modifier.height(height)) {
        val round = CornerRadius(size.height / 2)
        val rtl = layoutDirection == LayoutDirection.Rtl
        val width = size.width * percent / PERCENT
        drawRoundRect(empty, cornerRadius = round)
        drawRoundRect(
            Brush.horizontalGradient(*STOPS, startX = if (rtl) size.width else 0f, endX = if (rtl) 0f else size.width),
            topLeft = Offset(if (rtl) size.width - width else 0f, 0f),
            size = Size(width, size.height),
            cornerRadius = round,
        )
    }
}

private val CHART_HEIGHT = 120.dp
private const val DASH = 8f

/** The usual day, one column an hour, the rider's hour outlined. The dashed line is a full lot. */
@Composable
internal fun HourChart(hours: List<ParkingHour>) {
    val full = WB.colors.ink2
    // At accessibility font sizes every label would touch the next: every other one is left out.
    val large = LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE
    val named = hours.filter { it.label != null }.filterIndexed { i, _ -> !large || i % 2 == 0 }
    val heard = hours.joinToString(tr(rememberEngineLanguage(), "punct.sentenceJoin")) { it.spoken }
    Column(Modifier.padding(vertical = 8.dp).clearAndSetSemantics { contentDescription = heard }) {
        Canvas(Modifier.fillMaxWidth().height(1.dp)) {
            drawLine(
                full,
                Offset.Zero,
                Offset(size.width, 0f),
                size.height,
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(DASH, DASH)),
            )
        }
        Row(
            Modifier.fillMaxWidth().height(CHART_HEIGHT),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            hours.forEach { hour ->
                val shape = RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp, bottomStart = 1.dp, bottomEnd = 1.dp)
                Box(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight(hour.percent.coerceAtLeast(2) / PERCENT)
                        .background(fillColor(hour.percent), shape)
                        .then(if (hour.here) Modifier.border(2.dp, WB.colors.ink, shape) else Modifier),
                )
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            hours.forEach { hour ->
                Box(Modifier.weight(1f)) {
                    hour.label?.takeIf { hour in named }?.let {
                        Text(
                            it,
                            Modifier.wrapContentWidth(Alignment.Start, unbounded = true),
                            style = WB.type.footnote,
                            color = WB.colors.ink2,
                            softWrap = false,
                        )
                    }
                }
            }
        }
    }
}
