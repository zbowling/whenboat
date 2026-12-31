// How full the panel's boat usually is, under the answer
// (docs/flows/how-full.md): the day first, so it reads as history, then the
// level, ten people and the numbers, with the past trips on a tap. The words
// are `:core` busyText. It never changes the answer, a row's words or a leave alert.
package dev.whenboat.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.BusyText
import dev.whenboat.core.engine.sentences
import dev.whenboat.core.engine.tr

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
    OpeningRow(
        open,
        { open = it },
        heard,
        gutter,
        modifier,
        summary = { Summary(text, listOfNotNull(text.eyebrow, demo).joinToString(" · "), it) },
    ) {
        Popping(text.past.takeIf { open }) { BusyTrips(it) }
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
