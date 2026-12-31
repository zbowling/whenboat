// Draws nothing where the Quest tabletop Bay's button would be, in a build without the tabletop.
// Rules: docs/design/studies/bay/README.md.
package dev.whenboat.app.bay

import androidx.compose.runtime.Composable
import androidx.compose.ui.focus.FocusRequester

@Suppress("UNUSED_PARAMETER")
@Composable
fun BayAction(
    picked: String?,
    requester: FocusRequester,
) = Unit
