// A stop's name on the main screen's route, with the drop-down arrow that
// says the stop opens a picker (docs/design/components.md "Route"). The
// arrow is inline text content glued to the name's last word by a no-break
// space, so it wraps with that word and never starts a line alone. It is
// decoration: the route is one TalkBack element that says it is a button.
package dev.whenboat.app.ui

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.em
import dev.whenboat.app.ui.theme.WB

private const val ARROW = "stopArrow"

/** The arrow's stand-in in the text (never spoken: the route speaks for itself). */
private const val ARROW_TEXT = "\u25BE"

/** The arrow's box: a little larger than a letter, as Material's text-field arrow sits beside its text. */
private const val ARROW_EM = 1.1f

/** [name] in [style] and `ink`; with [arrow], followed by the drop-down arrow in `blue`. */
@Composable
internal fun StopName(
    name: String,
    modifier: Modifier,
    style: TextStyle,
    arrow: Boolean,
    /** A time that can't be met: the words are struck through, never the arrow. */
    struck: Boolean = false,
    onTextLayout: (TextLayoutResult) -> Unit = {},
) {
    if (!arrow) {
        Text(name, modifier, style = style, color = WB.colors.ink, onTextLayout = onTextLayout)
        return
    }
    Text(
        withArrow(name, struck),
        modifier,
        style = style,
        color = WB.colors.ink,
        inlineContent = mapOf(ARROW to arrowContent()),
        onTextLayout = onTextLayout,
    )
}

private fun withArrow(
    name: String,
    struck: Boolean,
): AnnotatedString =
    buildAnnotatedString {
        if (struck) withStyle(SpanStyle(textDecoration = TextDecoration.LineThrough)) { append(name) } else append(name)
        append('\u00A0')
        appendInlineContent(ARROW, ARROW_TEXT)
    }

private fun arrowContent() =
    InlineTextContent(Placeholder(ARROW_EM.em, ARROW_EM.em, PlaceholderVerticalAlign.TextCenter)) {
        Icon(WhenBoatIcons.DropDown, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.fillMaxSize())
    }
