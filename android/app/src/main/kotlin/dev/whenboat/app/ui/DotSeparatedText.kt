// Text whose parts are joined by ` · ` (Apple's WhenBoatUI DotSeparatedText;
// docs/design/woodstock.md, "Footer"): on one line when it fits, otherwise
// broken only at a dot, which is then not drawn, with as much on each line as
// fits. Only a part wider than the line wraps inside it. `5:00 PM` and
// `8 min` never split. TalkBack reads one string however the lines fall:
// `spoken` (the engine's spoken footnote), else the text exactly. A part in
// `links` (the OpenStreetMap attribution) is a link, and TalkBack offers it
// by its spoken words.
package dev.whenboat.app.ui

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer

internal const val DOT_SEPARATOR = " · "
private const val DOT = DOT_SEPARATOR
private const val NBSP = " "

/** A number and its unit or period, in the engine's languages (`5:00 PM`, `12 min`, `2 giờ`, `5:00 p. m.`). */
private val NUMBER_AND_UNIT = Regex("""(\d) (AM|PM|SA|CH|[ap]\. m\.|min|hr|h|oras|phút|giờ)(?!\w)""")

@Composable
fun DotSeparatedText(
    text: String,
    style: TextStyle,
    color: Color,
    modifier: Modifier = Modifier,
    spoken: String = text,
    links: List<FootnoteLink> = emptyList(),
) {
    val measurer = rememberTextMeasurer()
    val uri = LocalUriHandler.current
    val parts = remember(text) { text.split(DOT).map(::glued) }
    val shownLinks = remember(links) { links.map { it.copy(text = glued(it.text)) } }
    BoxWithConstraints(modifier.footnoteSemantics(spoken, links, uri)) {
        val lines =
            if (constraints.hasBoundedWidth) {
                dotLines(parts, constraints.maxWidth) { measurer.measure(it, style, softWrap = false, maxLines = 1).size.width }
            } else {
                listOf(parts.joinToString(DOT))
            }
        val shown =
            buildAnnotatedString {
                lines.forEachIndexed { i, line ->
                    if (i > 0) append("\n")
                    append(footnoteText(line, shownLinks, separator = DOT))
                }
            }
        Text(shown, style = style, color = color)
    }
}

/** `8 min` and `5:00 PM` with a no-break space, so they never split. */
internal fun glued(part: String) = part.replace(NUMBER_AND_UNIT) { "${it.groupValues[1]}$NBSP${it.groupValues[2].replace(" ", NBSP)}" }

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
