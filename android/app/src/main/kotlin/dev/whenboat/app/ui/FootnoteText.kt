// The footnote with its links (docs/domain/travel-time.md, "The footnote",
// item 4, and "Text"): the engine's segments joined by ` · `, where a segment
// with a URL (the `© OpenStreetMap contributors` attribution, shown with any
// band label) is a link to it. Quiet: the footnote's own colour, underlined,
// no accent. TalkBack reads the engine's spoken forms (`21 to 49 minutes'
// walk from here`, `Copyright OpenStreetMap contributors`), as Apple does,
// never the en dash and `©` of the display text.
package dev.whenboat.app.ui

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import dev.whenboat.core.engine.FootnoteKind
import dev.whenboat.core.engine.FootnoteSegment
import dev.whenboat.core.engine.tr

private const val DOT = " · "

/** A no-break space keeps each dot with the part before it when the line wraps. */
private const val GLUED_DOT = "\u00A0· "

/** A footnote segment that is a link (the OpenStreetMap attribution): as shown, as heard, and the page it opens. */
data class FootnoteLink(
    val text: String,
    val spoken: String,
    val url: String,
)

/** The engine's link segments: `© OpenStreetMap contributors`, heard `Copyright OpenStreetMap contributors`, → its copyright page. */
fun footnoteLinks(segments: List<FootnoteSegment>): List<FootnoteLink> =
    segments.mapNotNull { s -> s.text?.let { t -> s.url?.let { FootnoteLink(t, s.spoken ?: t, it) } } }

/**
 * The footnote as TalkBack reads it: each segment's spoken form from the
 * engine, [operator] (the platform's own words, or null for none) in the
 * placeholder's place, joined as [lang]'s sentences: `Walk 15 minutes, plus 5
 * minutes' margin. Demo timetable`.
 */
fun footnoteSpoken(
    segments: List<FootnoteSegment>,
    operator: String?,
    lang: String,
): String =
    segments
        .mapNotNull { if (it.kind == FootnoteKind.Operator) operator else it.spoken }
        .joinToString(tr(lang, "punct.sentenceJoin"))

/**
 * [text] (`a · b · c`) with [links] as links, the dots glued to the part
 * before them, and each number kept with its unit (`keepNumbersWhole`). With
 * no links its words are exactly the footnote's; only spaces become
 * no-break ones.
 */
fun footnoteText(
    text: String,
    links: List<FootnoteLink>,
    separator: String = GLUED_DOT,
): AnnotatedString =
    buildAnnotatedString {
        text.split(DOT).forEachIndexed { i, part ->
            if (i > 0) append(separator)
            val url = links.firstOrNull { it.text == part }?.url
            if (url == null) {
                // `15 min`, `5:00 PM` and `15 分鐘` never split when the line wraps.
                append(part.keepNumbersWhole())
            } else {
                // `©` stays with the name when the line wraps.
                withLink(LinkAnnotation.Url(url, TextLinkStyles(SpanStyle(textDecoration = TextDecoration.Underline)))) {
                    append(part.replace("© ", "© "))
                }
            }
        }
    }

/** [spoken] with each link's spoken words a link to its page, so TalkBack lists it among the node's links. */
fun spokenFootnoteText(
    spoken: String,
    links: List<FootnoteLink>,
): AnnotatedString =
    buildAnnotatedString {
        append(spoken)
        links.forEach { l ->
            val at = spoken.indexOf(l.spoken)
            if (at >= 0) addLink(LinkAnnotation.Url(l.url), at, at + l.spoken.length)
        }
    }

/**
 * One node for TalkBack, however the footnote is drawn: the spoken form
 * ([spokenFootnoteText]), and each link as an action named by its spoken
 * words that opens its page.
 */
internal fun Modifier.footnoteSemantics(
    spoken: String,
    links: List<FootnoteLink>,
    uri: UriHandler,
): Modifier =
    clearAndSetSemantics {
        text = spokenFootnoteText(spoken, links)
        if (links.isNotEmpty()) {
            customActions = links.map { l -> CustomAccessibilityAction(l.spoken) { runCatching { uri.openUri(l.url) }.isSuccess } }
        }
    }

/** The main screen's footnote and the reminder sheet's caption: a link opens the browser; TalkBack reads [spoken]. */
@Composable
fun FootnoteText(
    text: String,
    spoken: String,
    links: List<FootnoteLink>,
    style: TextStyle,
    color: Color,
    modifier: Modifier = Modifier,
) {
    val uri = LocalUriHandler.current
    Text(footnoteText(text, links), modifier.footnoteSemantics(spoken, links, uri), style = style, color = color)
}
