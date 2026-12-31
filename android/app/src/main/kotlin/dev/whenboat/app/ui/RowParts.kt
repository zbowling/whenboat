// What a sailing row says and does for TalkBack, the bell beside a set
// reminder, and the row's words with its arrival.
// Rules: docs/design/components.md.
package dev.whenboat.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.withStyle
import dev.whenboat.app.ui.theme.WB

internal const val ROW_DOT = " · "
private const val ARRIVES = "arrives "
private const val ARRIVES_GLUED = "arrives\u00A0"

/**
 * One TalkBack node for a sailing row: its spoken summary, and a button only
 * when a tap shows its boat in the panel. A row that can't be tapped (its boat
 * can't be caught, or has left) is plain text, never a disabled button.
 */
fun Modifier.rowAction(
    enabled: Boolean,
    spoken: String,
    clickLabel: String,
    onClick: () -> Unit,
): Modifier =
    if (enabled) {
        clickable(role = Role.Button, onClickLabel = clickLabel, onClick = onClick).clearAndSetSemantics {
            contentDescription = spoken
            role = Role.Button
            onClick(clickLabel) {
                onClick()
                true
            }
        }
    } else {
        clearAndSetSemantics { contentDescription = spoken }
    }

/** The bell beside a set reminder: filled, or struck through when it can't sound on time (as Apple's `bell.slash`). Null without one. */
fun reminderIcon(
    set: Boolean,
    delivery: ReminderDelivery,
): ImageVector? =
    when {
        !set -> null
        delivery == ReminderDelivery.NotificationsOff || delivery == ReminderDelivery.Restricted -> WhenBoatIcons.BellSlash
        else -> WhenBoatIcons.BellFilled
    }

/**
 * A row's words, then its timetable arrival after ` · ` (commute-model.md
 * section 4: `leave 5:00 · arrives 5:45`, `departed · arrives 5:45`). The
 * status keeps its row style ([style], [color]: medium `ink` on the answer's
 * row); the arrival is always the quiet regular `ink2`. Both are the engine's
 * words verbatim. On one line when it fits; otherwise broken only at a dot,
 * which is then not drawn, with `arrives` kept beside its time. TalkBack
 * reads the row's own spoken line (its node clears these semantics).
 */
@Composable
fun RowWords(
    status: String,
    arrival: String?,
    style: TextStyle,
    color: Color,
    modifier: Modifier = Modifier,
) {
    if (arrival == null) {
        Text(status, modifier, style = style, color = color)
        return
    }
    val measurer = rememberTextMeasurer()
    val quiet = WB.type.rowLeave
    val parts =
        remember(status, arrival) {
            // A status may be empty (a row with nothing but its arrival): the arrival then stands alone, with no dot.
            status.split(ROW_DOT).filter { it.isNotEmpty() }.map { it.keepNumbersWhole() } +
                arrival.keepNumbersWhole().replaceFirst(ARRIVES, ARRIVES_GLUED)
        }
    BoxWithConstraints(modifier) {
        val lines =
            if (constraints.hasBoundedWidth) {
                dotLines(parts, constraints.maxWidth) { measurer.measure(it, style, softWrap = false, maxLines = 1).size.width }
            } else {
                listOf(parts.joinToString(ROW_DOT))
            }
        val last = parts.last()
        val shown =
            buildAnnotatedString {
                lines.forEachIndexed { i, line ->
                    if (i > 0) append("\n")
                    if (i < lines.lastIndex) {
                        append(line)
                    } else {
                        // The last line ends with the arrival, in the quiet style with its dot.
                        val head = line.removeSuffix(last)
                        append(head.removeSuffix(ROW_DOT))
                        withStyle(SpanStyle(color = WB.colors.ink2, fontWeight = quiet.fontWeight)) {
                            if (head.isNotEmpty()) append(ROW_DOT)
                            append(last)
                        }
                    }
                }
            }
        Text(shown, style = style, color = color)
    }
}
