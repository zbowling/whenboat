// `Trips WhenBoat remembers` (docs/domain/commute-model.md, "Trip memory"):
// the page Settings' row opens, in both products, as on iPhone. The rows are
// `pickRow` and `tripRows` (TripSettings.kt).
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB

/** Everything the memory holds, in words, each day under its heading, with `Forget my trips` ([onForget]). */
@Composable
fun TripMemoryScreen(
    rows: List<TripRowUi>,
    onForget: () -> Unit,
    onBack: () -> Unit,
) {
    var confirmForget by rememberSaveable { mutableStateOf(false) }
    val title = stringResource(R.string.trip_memory)
    Column(
        Modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            // TalkBack says the screen it opened, not just "Back".
            .semantics { paneTitle = title },
    ) {
        Row(Modifier.fillMaxWidth().padding(start = Space.gutter - 12.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack, modifier = Modifier.size(Space.target)) {
                Icon(WhenBoatIcons.Back, contentDescription = stringResource(R.string.back), tint = WB.colors.blue)
            }
        }
        Column(
            Modifier
                .verticalScroll(rememberScrollState())
                .widthIn(max = MAX_COLUMN)
                .padding(horizontal = Space.gutter)
                .padding(bottom = 32.dp),
        ) {
            Text(title, Modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
            if (rows.isEmpty()) {
                Text(
                    stringResource(R.string.trip_memory_empty),
                    Modifier.padding(vertical = 8.dp),
                    style = WB.type.body,
                    color = WB.colors.ink,
                )
            }
            TripRows(rows)
            Footer(stringResource(R.string.trip_memory_footer))
            if (rows.isNotEmpty()) {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable(role = Role.Button) { confirmForget = true },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(stringResource(R.string.trip_forget), style = WB.type.body, color = WB.colors.blue)
                }
            }
        }
    }
    if (confirmForget) {
        AlertDialog(
            onDismissRequest = { confirmForget = false },
            containerColor = WB.colors.bg,
            titleContentColor = WB.colors.ink,
            title = { Text(stringResource(R.string.trip_forget_title)) },
            confirmButton = {
                TextButton({
                    confirmForget = false
                    onForget()
                }) { Text(stringResource(R.string.trip_forget_confirm), color = WB.colors.blue) }
            },
            dismissButton = { TextButton({ confirmForget = false }) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
        )
    }
}

@Composable
private fun TripRows(rows: List<TripRowUi>) {
    rows.forEachIndexed { i, row ->
        if (row.day.isNotEmpty() && row.day != rows.getOrNull(i - 1)?.day) {
            Text(
                row.day,
                Modifier.padding(top = 12.dp).semantics { heading() },
                style = WB.type.body.copy(fontWeight = FontWeight.Medium),
                color = WB.colors.ink,
            )
        }
        Column(
            Modifier.fillMaxWidth().padding(vertical = 8.dp).clearAndSetSemantics {
                contentDescription = row.spoken.ifEmpty { "${row.title}, ${row.detail}" }
            },
        ) {
            Text(row.title, style = WB.type.body, color = WB.colors.ink)
            Text(row.detail.keepNumbersWhole(), style = WB.type.zoneNote, color = WB.colors.ink2)
        }
    }
}
