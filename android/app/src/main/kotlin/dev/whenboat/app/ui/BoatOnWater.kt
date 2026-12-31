package dev.whenboat.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.BoatFactsLabel
import dev.whenboat.core.engine.BoatFigure

/**
 * The boat, large, afloat on a still wave that runs edge to edge, over what is known of it.
 *
 * Rules: docs/design/components.md.
 */
@Composable
internal fun BoatOnWater(
    boat: String,
    facts: BoatFactsLabel,
    modifier: Modifier = Modifier,
) {
    val colors = WB.colors
    val words = WB.type.note.copy(textAlign = TextAlign.Center, lineBreak = LineBreak.Heading)
    Column(modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.fillMaxWidth().height(96.dp), contentAlignment = Alignment.BottomCenter) {
            Image(painterResource(portrait(boat)), contentDescription = null, modifier = Modifier.size(150.dp, 97.5.dp))
            // In front of the hull, so the boat sits in the water.
            Water(Modifier.fillMaxWidth().height(20.dp))
        }
        if (facts.figures.isNotEmpty()) Figures(facts.figures, Modifier.padding(start = 8.dp, top = 12.dp, end = 8.dp, bottom = 6.dp))
        facts.about?.let { Text(it, style = words, color = colors.ink, modifier = Modifier.padding(horizontal = 16.dp)) }
        facts.name?.let { Text(it, style = words, color = colors.ink2, modifier = Modifier.padding(16.dp, 2.dp)) }
    }
}

/** Water with a wave along its top, a crest every 36 dp. */
@Composable
private fun Water(modifier: Modifier) {
    val sea = WB.colors.sea.copy(alpha = 0.16f)
    Canvas(modifier) {
        val half = 18.dp.toPx()
        val rise = 7.dp.toPx()
        val level = 4.dp.toPx()
        val path = Path().apply { moveTo(0f, level) }
        var x = 0f
        var up = true
        while (x < size.width) {
            path.quadraticTo(x + half / 2, if (up) level - rise else level + rise, x + half, level)
            x += half
            up = !up
        }
        path.lineTo(x, size.height)
        path.lineTo(0f, size.height)
        path.close()
        drawPath(path, sea)
    }
}

/** `400 people | 50 bikes | 27 knots` in a row with a line between them, or one to a line when they don't fit. */
@Composable
private fun Figures(
    figures: List<BoatFigure>,
    modifier: Modifier,
) {
    val colors = WB.colors
    Layout(
        modifier = modifier,
        content = {
            for (f in figures) {
                val text =
                    buildAnnotatedString {
                        withStyle(SpanStyle(color = colors.ink, fontSize = WB.type.detail.fontSize, fontWeight = FontWeight.Bold)) {
                            append(f.value)
                        }
                        append(" " + f.unit)
                    }
                Text(text, style = WB.type.note.copy(textAlign = TextAlign.Center), color = colors.ink2)
            }
            repeat(figures.size - 1) { Box(Modifier.background(colors.ink2.copy(alpha = 0.35f))) }
        },
    ) { all, limits ->
        val gap = 16.dp.roundToPx()
        val line = 1.dp.roundToPx()
        val each = all.take(figures.size)
        val rowWidth = each.sumOf { it.maxIntrinsicWidth(Constraints.Infinity) } + (figures.size - 1) * (2 * gap + line)
        val texts = each.map { it.measure(Constraints(maxWidth = limits.maxWidth)) }
        if (rowWidth <= limits.maxWidth) {
            val height = texts.maxOf { it.height }
            val lines = all.drop(figures.size).map { it.measure(Constraints.fixed(line, height)) }
            layout(rowWidth, height) {
                var x = 0
                texts.forEachIndexed { i, t ->
                    t.place(x, (height - t.height) / 2)
                    x += t.width + gap
                    lines.getOrNull(i)?.place(x, 0)
                    x += line + gap
                }
            }
        } else {
            val width = texts.maxOf { it.width }
            layout(width, texts.sumOf { it.height }) {
                var y = 0
                for (t in texts) {
                    t.place((width - t.width) / 2, y)
                    y += t.height
                }
            }
        }
    }
}
