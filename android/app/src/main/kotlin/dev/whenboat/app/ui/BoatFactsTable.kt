package dev.whenboat.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.BoatFactRow

/** A boat's facts under its row in Live boats: each label beside its value. */
@Composable
internal fun BoatFactsTable(
    rows: List<BoatFactRow>,
    modifier: Modifier = Modifier,
) {
    val colors = WB.colors
    val style = WB.type.footnote
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        for (row in rows) {
            val spoken = Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}
            if (LocalDensity.current.fontScale >= LARGE_TEXT) {
                // At the largest text sizes the label goes over its value.
                Column(spoken) {
                    Text(row.label, style = style, color = colors.ink2)
                    Text(row.value, style = style, color = colors.ink)
                }
            } else {
                Row(spoken, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    val labels = with(LocalDensity.current) { 84.sp.toDp() }
                    Text(row.label, style = style, color = colors.ink2, modifier = Modifier.width(labels).alignByBaseline())
                    Text(row.value, style = style, color = colors.ink, modifier = Modifier.weight(1f).alignByBaseline())
                }
            }
        }
    }
}
