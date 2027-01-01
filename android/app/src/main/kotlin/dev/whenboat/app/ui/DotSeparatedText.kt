// Text whose parts are joined by ` · ` (Apple's WhenBoatUI DotSeparatedText;
// docs/localization.md, "Line breaks: only at a dot"): on one line when it fits, otherwise
// broken only at a dot, which is then not drawn, with as much on each line as
// fits. Only a part wider than the line wraps inside it. `5:00 PM`, `8 min`,
// `8 分鐘` and `Gate G` never split. TalkBack reads one string however the lines
// fall: `spoken` (the engine's spoken footnote), else the text exactly. A part in
// `links` (the OpenStreetMap attribution) is a link, and TalkBack offers it
// by its spoken words.
package dev.whenboat.app.ui

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.IntrinsicMeasurable
import androidx.compose.ui.layout.IntrinsicMeasureScope
import androidx.compose.ui.layout.LayoutModifier
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints

internal const val DOT_SEPARATOR = " · "
private const val DOT = DOT_SEPARATOR

/** [dot] colors the dots that are drawn (the panel's detail); null: as the text. */
@Suppress("LongParameterList") // The text, how it looks, and what TalkBack has of it.
@Composable
fun DotSeparatedText(
    text: String,
    style: TextStyle,
    color: Color,
    modifier: Modifier = Modifier,
    spoken: String = text,
    links: List<FootnoteLink> = emptyList(),
    dot: Color? = null,
) {
    val measurer = rememberTextMeasurer()
    val uri = LocalUriHandler.current
    val lines = remember(text, style, links, dot, measurer) { DotLines(text, style, links, dot, measurer) }
    BoxWithConstraints(modifier.footnoteSemantics(spoken, links, uri).then(lines)) {
        Text(lines.shown(constraints.maxWidth), style = style, color = color)
    }
}

/**
 * One text's lines at a width. As a modifier it answers for the box's own size,
 * which a parent asks for (`height(IntrinsicSize.Min)`, the route's rail) before
 * there is a width to lay the lines out in, and which the box can't answer.
 */
private class DotLines(
    text: String,
    private val style: TextStyle,
    links: List<FootnoteLink>,
    private val dot: Color?,
    private val measurer: TextMeasurer,
) : LayoutModifier {
    private val parts = text.split(DOT).map(::glued)
    private val shownLinks = links.map { it.copy(text = glued(it.text)) }

    private fun width(line: String) = measurer.measure(line, style, softWrap = false, maxLines = 1).size.width

    /** The lines in [maxWidth] px (`Constraints.Infinity`: one line). */
    fun shown(maxWidth: Int): AnnotatedString {
        val lines = if (maxWidth == Constraints.Infinity) listOf(parts.joinToString(DOT)) else dotLines(parts, maxWidth, ::width)
        return buildAnnotatedString {
            lines.forEachIndexed { i, line ->
                if (i > 0) append("\n")
                append(footnoteText(line, shownLinks, dot))
            }
        }
    }

    private fun height(maxWidth: Int) = measurer.measure(shown(maxWidth), style, constraints = Constraints(maxWidth = maxWidth)).size.height

    override fun MeasureScope.measure(
        measurable: Measurable,
        constraints: Constraints,
    ) = measurable.measure(constraints).let { box -> layout(box.width, box.height) { box.place(0, 0) } }

    override fun IntrinsicMeasureScope.minIntrinsicWidth(
        measurable: IntrinsicMeasurable,
        height: Int,
    ) = parts.maxOf(::width)

    override fun IntrinsicMeasureScope.maxIntrinsicWidth(
        measurable: IntrinsicMeasurable,
        height: Int,
    ) = width(parts.joinToString(DOT))

    override fun IntrinsicMeasureScope.minIntrinsicHeight(
        measurable: IntrinsicMeasurable,
        width: Int,
    ) = height(width)

    override fun IntrinsicMeasureScope.maxIntrinsicHeight(
        measurable: IntrinsicMeasurable,
        width: Int,
    ) = height(width)
}

private val ARRIVES_AT = Regex("""\barrives (?=\d)""")

/**
 * What a part never splits, even one that has to wrap: `8 min`, `5:00 PM` and
 * `8 分鐘` ([keepNumbersWhole]), a gate's letter and its word ([keepLastLetter]),
 * and `arrives` and its time, as on Apple (`keepingTogether`).
 */
internal fun glued(part: String) = part.keepNumbersWhole().keepLastLetter().replace(ARRIVES_AT, "arrives\u00A0")

/**
 * [parts] on lines in order: each line takes the next part, with its dot,
 * while the line stays within [maxWidth] ([width] measures a line); a break
 * drops the dot.
 */
internal fun dotLines(
    parts: List<String>,
    maxWidth: Int,
    width: (String) -> Int,
): List<String> {
    val lines = mutableListOf<String>()
    var line: String? = null
    for (part in parts) {
        val current = line
        line =
            when {
                current == null -> {
                    part
                }

                width("$current$DOT$part") <= maxWidth -> {
                    "$current$DOT$part"
                }

                else -> {
                    lines += current
                    part
                }
            }
    }
    line?.let { lines += it }
    return lines
}
