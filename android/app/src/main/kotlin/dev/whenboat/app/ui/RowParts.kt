// What a sailing row says and does for TalkBack, and the bell beside a set reminder.
package dev.whenboat.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role

/**
 * One TalkBack node for a sailing row: its spoken summary, and a button only
 * when it opens the reminder sheet. A row that can't be tapped (past leave
 * time, cancelled) is plain text, never a disabled button.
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
