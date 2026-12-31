// The row under the answer that opens on a tap: how full the boat is, parking.
// Rules: docs/design/components.md.
package dev.whenboat.app.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB

private const val CHEVRON_DOWN = 90f
private const val CHEVRON_UP = -90f

/**
 * A summary that opens on a tap, with a chevron, over a hairline. TalkBack
 * hears [heard] in the place of [summary] and can expand and collapse it. The
 * caller keeps whether it is [open], and puts what opens in [below], in its
 * own [Popping], which holds the last item while it closes.
 */
@Composable
internal fun OpeningRow(
    open: Boolean,
    onOpen: (Boolean) -> Unit,
    heard: String,
    gutter: Dp,
    modifier: Modifier = Modifier,
    summary: @Composable (Modifier) -> Unit,
    below: @Composable () -> Unit,
) {
    val turned = if (open) CHEVRON_UP else CHEVRON_DOWN
    val chevron by animateFloatAsState(turned, if (LocalMoves.current) springy() else snap(), label = "chevron")
    Column(modifier.padding(horizontal = gutter).padding(top = 12.dp)) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = Space.target)
                .clickable(role = Role.Button) { onOpen(!open) }
                .semantics {
                    contentDescription = heard
                    if (open) {
                        collapse {
                            onOpen(false)
                            true
                        }
                    } else {
                        expand {
                            onOpen(true)
                            true
                        }
                    }
                }.padding(vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            summary(Modifier.weight(1f).clearAndSetSemantics {})
            Icon(
                WhenBoatIcons.Chevron,
                contentDescription = null,
                tint = WB.colors.blue,
                modifier = Modifier.size(18.dp).rotate(chevron),
            )
        }
        below()
        HorizontalDivider(color = WB.colors.rule)
    }
}
