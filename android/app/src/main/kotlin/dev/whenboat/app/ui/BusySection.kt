// How full the panel's boat usually is, under the answer
// (docs/flows/how-full.md): the day first, so it reads as history, then the
// level, ten people and the numbers, with the past trips on a tap. The words
// are `:core` busyText. It never changes the answer, a row's words or a leave alert.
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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.BusyText
import dev.whenboat.core.engine.sentences
import dev.whenboat.core.engine.tr

private const val CHEVRON_DOWN = 90f
private const val CHEVRON_UP = -90f

/**
 * Only a tap opens the past trips. They close when the panel moves to another
 * [ferry], and aren't saved, so every launch starts closed.
 *
 * Flow: docs/flows/how-full.md#show-it-under-the-answer
 */
@Composable
internal fun BusySection(
    text: BusyText,
    ferry: String,
    gutter: Dp,
    modifier: Modifier = Modifier,
) {
    var open by remember(ferry) { mutableStateOf(false) }
    val demo = stringResource(R.string.demo_marker_short).takeIf { text.demo }
    val lang = rememberEngineLanguage()
    val level = listOfNotNull(text.eyebrow, demo, text.title).joinToString(tr(lang, "punct.spokenSeparator"))
    val heard = sentences(lang, listOfNotNull(level, text.detail, text.bikes?.title, text.bikes?.detail))
    val turned = if (open) CHEVRON_UP else CHEVRON_DOWN
    val chevron by animateFloatAsState(turned, if (LocalMoves.current) springy() else snap(), label = "chevron")
    Column(modifier.padding(horizontal = gutter).padding(top = 12.dp)) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = Space.target)
                .clickable(role = Role.Button) { open = !open }
                .semantics {
                    contentDescription = heard
                    if (open) {
                        collapse {
                            open = false
                            true
                        }
                    } else {
                        expand {
                            open = true
                            true
                        }
                    }
                }.padding(vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Summary(text, listOfNotNull(text.eyebrow, demo).joinToString(" · "), Modifier.weight(1f).clearAndSetSemantics {})
            Icon(
                WhenBoatIcons.Chevron,
                contentDescription = null,
                tint = WB.colors.blue,
                modifier = Modifier.size(18.dp).rotate(chevron),
            )
        }
        Popping(text.past.takeIf { open }) { BusyTrips(it) }
        HorizontalDivider(color = WB.colors.rule)
    }
}

@Composable
private fun Summary(
    text: BusyText,
    eyebrow: String,
    modifier: Modifier,
) {
    val bold = WB.type.footnote.copy(fontWeight = FontWeight.Bold)
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(eyebrow, style = bold, color = WB.colors.ink2)
        Text(text.title, style = WB.type.note.copy(fontWeight = FontWeight.Bold), color = WB.colors.ink)
        Crowd(text.percent, text.icons, of = 10, DpSize(16.dp, 22.dp), gap = 9.dp, Modifier.padding(top = 5.dp, bottom = 3.dp))
        Text(text.detail.keepNumbersWhole(), style = WB.type.footnote, color = WB.colors.ink2)
        text.bikes?.let {
            Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                WarningSign(18.dp)
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(it.title, style = bold, color = WB.colors.ink)
                    Text(it.detail.keepNumbersWhole(), style = WB.type.footnote, color = WB.colors.ink2)
                }
            }
        }
    }
}
