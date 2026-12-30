// `Want more exact times?` (docs/domain/travel-time.md "More exact times"):
// asked once, under the answer, so the answer doesn't move. The words are the
// engine's.
package dev.whenboat.app.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.tr

/** What is sent and kept, as the question and Settings say it. */
@Composable
internal fun exactBody(): String {
    val place = if (Variant.current.accessTo == AccessTo.Dock) "dock" else "terminal"
    return tr(rememberEngineLanguage(), "exact.body.$place", "app" to stringResource(R.string.app_name))
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ExactAsk(
    gutter: Dp,
    onChoose: (Boolean) -> Unit,
) {
    val lang = rememberEngineLanguage()
    Column(
        Modifier
            .padding(horizontal = gutter)
            .padding(top = 16.dp)
            .fillMaxWidth()
            .border(1.dp, WB.colors.rule, RoundedCornerShape(14.dp))
            .padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 6.dp),
    ) {
        Text(tr(lang, "exact.title"), Modifier.semantics { heading() }, style = WB.type.stopName, color = WB.colors.ink)
        Text(exactBody(), Modifier.padding(top = 6.dp), style = WB.type.note, color = WB.colors.ink2)
        FlowRow(
            Modifier.padding(top = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(20.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            Button(
                onClick = { onChoose(true) },
                modifier = Modifier.heightIn(min = Space.target),
                shape = WB.shapes.button,
                colors = ButtonDefaults.buttonColors(containerColor = WB.colors.blue, contentColor = WB.colors.bg),
            ) { Text(tr(lang, "exact.yes"), style = WB.type.link) }
            TextLink(tr(lang, "exact.no"), { onChoose(false) })
        }
    }
}
