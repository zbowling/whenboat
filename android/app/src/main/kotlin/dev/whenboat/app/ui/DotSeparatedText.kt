// Text whose parts are joined by ` · ` (Apple's WhenBoatUI DotSeparatedText;
// docs/design/woodstock.md, "Footer"): on one line when it fits, otherwise
// broken only at a dot, which is then not drawn, with as much on each line as
// fits. Only a part wider than the line wraps inside it. `5:00 PM` and
// `8 min` never split. TalkBack reads the given string exactly, however the
// lines fall.
package dev.whenboat.app.ui

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer

private const val DOT = " · "
private const val NBSP = " "
private val NUMBER_AND_UNIT = Regex("""(\d) (AM|PM|min|hr)\b""")

@Composable
fun DotSeparatedText(
    text: String,
    style: TextStyle,
    color: Color,
    modifier: Modifier = Modifier,
) {
    val measurer = rememberTextMeasurer()
    val parts = remember(text) { text.split(DOT).map { it.replace(NUMBER_AND_UNIT, "$1$NBSP$2") } }
    BoxWithConstraints(modifier.clearAndSetSemantics { this.text = AnnotatedString(text) }) {
        val lines =
            if (constraints.hasBoundedWidth) {
                dotLines(parts, constraints.maxWidth) { measurer.measure(it, style, softWrap = false, maxLines = 1).size.width }
            } else {
                listOf(parts.joinToString(DOT))
            }
        Text(lines.joinToString("\n"), style = style, color = color)
    }
}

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
