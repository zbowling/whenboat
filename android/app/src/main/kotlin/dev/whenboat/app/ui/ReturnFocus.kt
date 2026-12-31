// Puts keyboard focus back on the control that opened a screen, when the rider returns from it.
// Rules: docs/platforms/android.md.
package dev.whenboat.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.focus.FocusRequester

/**
 * Back on a screen from [returnedFrom] (Navigator.returnedFrom): focus goes to
 * the control that opened it ([opener]; null when that control is gone),
 * then [onReturned]. This serves keyboard and D-pad users. In touch mode
 * Compose keeps focus off buttons
 * (Focusability.SystemDefined), so nothing moves and nothing is highlighted;
 * TalkBack says the screen's pane title instead.
 */
@Composable
fun ReturnFocus(
    returnedFrom: Screen?,
    onReturned: () -> Unit,
    opener: (Screen) -> FocusRequester?,
) {
    LaunchedEffect(returnedFrom) {
        val screen = returnedFrom ?: return@LaunchedEffect
        opener(screen)?.requestFocus()
        onReturned()
    }
}
