// How full a boat usually is, drawn (docs/design/components.md "How full the
// boat usually is"): people, the bike warning and the past trips. Always
// beside the engine's words, so the drawings are hidden from TalkBack or heard
// as those words.
package dev.whenboat.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.BusyLimit
import dev.whenboat.core.engine.BusyPast
import dev.whenboat.core.engine.BusyRow
import dev.whenboat.core.engine.tr

/** A head over shoulders, 10 by 14. */
private const val PERSON = "M7.6 2.6a2.6 2.6 0 1 1-5.2 0a2.6 2.6 0 1 1 5.2 0ZM0 14V9.6C0 7.4 1.7 6.2 5 6.2s5 1.2 5 3.4V14Z"
private const val PERSON_WIDTH = 10f
private val person = PathParser().parsePathString(PERSON).toPath()

/** [filled] of [of] people, in the parking bar's color at [percent]. */
@Composable
internal fun Crowd(
    percent: Int,
    filled: Int,
    of: Int,
    size: DpSize,
    gap: Dp,
    modifier: Modifier = Modifier,
) {
    val none = WB.colors.rule
    val lit = fillColor(percent)
    Row(modifier.clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(gap)) {
        repeat(of) { i ->
            Canvas(Modifier.size(size)) {
                val k = this.size.width / PERSON_WIDTH
                scale(k, k, Offset.Zero) { drawPath(person, if (i < filled) lit else none) }
            }
        }
    }
}

/** The mark is dark in light and dark: the triangle is the same in both. */
@Suppress("MagicNumber") // The token's own value.
private val WARNING_MARK = Color(0xFF0B2545)
private const val WARNING_PERCENT = 74
private const val WARNING_SIZE = 20f
private const val MARK_WIDTH = 2f
private const val MARK_DOT = 1.2f
private val triangle = PathParser().parsePathString("M10 3L18 17H2Z").toPath()

/** The warning triangle, beside words that say the same. */
@Composable
internal fun WarningSign(
    size: Dp,
    modifier: Modifier = Modifier,
) {
    val fill = fillColor(WARNING_PERCENT)
    Canvas(modifier.size(size)) {
        val k = this.size.width / WARNING_SIZE
        scale(k, k, Offset.Zero) {
            drawPath(triangle, fill, style = Fill)
            drawPath(triangle, fill, style = Stroke(MARK_WIDTH, join = StrokeJoin.Round))
            drawLine(WARNING_MARK, Offset(10f, 7.5f), Offset(10f, 11.5f), MARK_WIDTH, StrokeCap.Round)
            drawCircle(WARNING_MARK, MARK_DOT, Offset(10f, 14.8f))
        }
    }
}

/** A row's five people, then its words, only where the boat is busier or its bike spots often fill. On one line where they fit. */
@Composable
internal fun BusyCell(row: BusyRow) {
    val scale = LocalDensity.current.fontScale
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Crowd(row.percent, row.icons, of = 5, DpSize(8.dp * scale, 11.dp * scale), gap = 2.dp, Modifier.padding(vertical = 3.dp))
        row.label?.let { Text(it, style = WB.type.zoneNote.copy(fontWeight = FontWeight.Bold), color = WB.colors.ink) }
        row.bikes?.let {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                WarningSign(13.dp * scale)
                Text(it, style = WB.type.footnote, color = WB.colors.ink2)
            }
        }
    }
}

/**
 * The past trips: a column a trip for people, then for bikes, with the boat's
 * size as a dashed line across them. At accessibility font sizes the columns
 * can't hold their numbers, so each trip is a line of words.
 */
@Composable
internal fun BusyTrips(past: BusyPast) {
    @Composable
    fun Line(text: String) = Text(text.keepNumbersWhole(), style = WB.type.footnote, color = WB.colors.ink2)
    Column(Modifier.padding(top = 8.dp, bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
        if (LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Line(past.people.limit)
                Line(past.bikes.limit)
                past.trips.forEach { Line(it.spoken) }
            }
        } else {
            // Each trip's words have its people and its bikes, so they are heard once, with the first chart.
            val days = past.trips.map { it.day }
            TripChart(past.people, past.trips.map { it.people }, days, heard = past.trips.map { it.spoken })
            TripChart(past.bikes, past.trips.map { it.bikes }, days, marksFull = true)
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Line(past.how)
            Line(past.source)
        }
    }
}

private val CHART_HEIGHT = 84.dp
private val LEAST_COLUMN = 2.dp
private val COLUMN_SHAPE = RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp, bottomStart = 1.dp, bottomEnd = 1.dp)
private const val DASH = 8f
private const val COLUMN_PERCENT = 42
private const val FULL_PERCENT = 80

/** [marksFull]: a trip at or over the limit is orange. */
@Composable
private fun TripChart(
    limit: BusyLimit,
    counts: List<Int>,
    days: List<String>,
    marksFull: Boolean = false,
    heard: List<String> = emptyList(),
) {
    val top = maxOf(limit.of, counts.maxOrNull() ?: 1, 1)

    fun tall(n: Int): Dp = CHART_HEIGHT * n / top
    val number =
        with(LocalDensity.current) {
            WB.type.footnote.lineHeight
                .toDp()
        }
    val line = WB.colors.ink2.copy(alpha = 0.6f)
    val said = (listOf(limit.title, limit.limit) + heard).joinToString(tr(rememberEngineLanguage(), "punct.sentenceJoin"))
    Column(Modifier.clearAndSetSemantics { contentDescription = said }) {
        FlowRow(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(limit.title, style = WB.type.footnote.copy(fontWeight = FontWeight.Bold), color = WB.colors.ink)
            Text(limit.limit, style = WB.type.footnote, color = WB.colors.ink2)
        }
        Box(Modifier.fillMaxWidth().height(CHART_HEIGHT + number)) {
            Columns {
                counts.forEach { n ->
                    val full = marksFull && limit.of > 0 && n >= limit.of
                    Box(
                        Modifier
                            .weight(1f)
                            .height(maxOf(LEAST_COLUMN, tall(n)))
                            .background(fillColor(if (full) FULL_PERCENT else COLUMN_PERCENT), COLUMN_SHAPE),
                    )
                }
            }
            Canvas(
                Modifier
                    .align(Alignment.BottomStart)
                    .offset(y = -tall(limit.of))
                    .fillMaxWidth()
                    .height(1.dp),
            ) {
                val dashes = PathEffect.dashPathEffect(floatArrayOf(DASH, DASH))
                drawLine(line, Offset.Zero, Offset(size.width, 0f), size.height, pathEffect = dashes)
            }
            // Over the dashed line, where the two meet.
            Columns {
                counts.forEach { n ->
                    Text(
                        "$n",
                        Modifier
                            .weight(1f)
                            .padding(bottom = maxOf(LEAST_COLUMN, tall(n)))
                            .wrapContentWidth(unbounded = true)
                            .background(WB.colors.bg)
                            .padding(horizontal = 1.dp),
                        style = WB.type.footnote,
                        color = WB.colors.ink2,
                        softWrap = false,
                    )
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 5.dp), horizontalArrangement = Arrangement.spacedBy(COLUMN_SPACE)) {
            // `Oct` over `14` where the two don't fit side by side.
            days.forEach { Text(it, Modifier.weight(1f), style = WB.type.footnote, color = WB.colors.ink2, textAlign = TextAlign.Center) }
        }
    }
}

private val COLUMN_SPACE = 6.dp

@Composable
private fun BoxScope.Columns(content: @Composable RowScope.() -> Unit) =
    Row(
        Modifier.align(Alignment.BottomStart).fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(COLUMN_SPACE),
        verticalAlignment = Alignment.Bottom,
        content = content,
    )
