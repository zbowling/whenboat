// The one-time note after the move from commutes: what was kept and what wasn't.
// Rules: docs/domain/commute-model.md.
package dev.whenboat.app.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.settings.CarryOver
import dev.whenboat.app.ui.theme.WB

/** [carried] in the words Apple and the web board use; [name] is a terminal's name by its id. */
@Composable
internal fun CarryOverNote(
    carried: CarryOver,
    name: (String) -> String,
    onSeen: () -> Unit,
) {
    val gone = carriedOverItems(carried.notes, carried.dropped, name)
    AlertDialog(
        onDismissRequest = onSeen,
        containerColor = WB.colors.bg,
        titleContentColor = WB.colors.ink,
        title = { Text(stringResource(R.string.trip_note_title)) },
        text = {
            Column {
                Text(stringResource(R.string.trip_note_body), style = WB.type.body, color = WB.colors.ink)
                if ("headsUpRetired" in carried.notes) {
                    Text(
                        stringResource(R.string.trip_note_heads_up),
                        Modifier.padding(top = 8.dp),
                        style = WB.type.body,
                        color = WB.colors.ink,
                    )
                }
                if (gone.isNotEmpty()) {
                    val words =
                        gone.map { item ->
                            when (item) {
                                is CarriedItem.Word -> stringResource(item.res)
                                is CarriedItem.Other -> stringResource(R.string.trip_note_other, item.from, item.to)
                            }
                        }
                    Text(
                        stringResource(R.string.trip_note_dropped, words.joinToString(", ")),
                        Modifier.padding(top = 8.dp),
                        style = WB.type.body,
                        color = WB.colors.ink,
                    )
                }
            }
        },
        confirmButton = { TextButton(onSeen) { Text(stringResource(R.string.trip_note_ok), color = WB.colors.blue) } },
    )
}

/** One item of the note's `Not carried over:` list. */
internal sealed interface CarriedItem {
    data class Word(
        @param:StringRes val res: Int,
    ) : CarriedItem

    /** Another commute, by its terminals' names. */
    data class Other(
        val from: String,
        val to: String,
    ) : CarriedItem
}

/**
 * What the move from commutes didn't carry over, in the order Apple and the
 * web board list it: commute windows and days and place names (any commute),
 * parking minutes, timed walks, then each other commute by name.
 */
internal fun carriedOverItems(
    notes: List<String>,
    dropped: List<String>,
    name: (String) -> String,
): List<CarriedItem> =
    buildList {
        if ("labels" in notes) {
            add(CarriedItem.Word(R.string.trip_note_windows))
            add(CarriedItem.Word(R.string.trip_note_days))
            add(CarriedItem.Word(R.string.trip_note_labels))
        }
        if ("parking" in notes) add(CarriedItem.Word(R.string.trip_note_parking))
        if ("walkTiming" in notes) add(CarriedItem.Word(R.string.trip_note_walks))
        for (d in dropped) {
            val ends = d.split(" ⇄ ")
            if (ends.size == 2) add(CarriedItem.Other(name(ends[0]), name(ends[1])))
        }
    }
