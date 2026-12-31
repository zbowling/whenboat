// The FROM and TO pickers (docs/domain/commute-model.md "The one-tap override").
package dev.whenboat.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.welcomeText
import dev.whenboat.core.model.Terminal

/**
 * Choose the trip's FROM (any terminal) or its TO (only destinations reachable from FROM): one tap on a row is
 * [onPick]. The current one has its radio filled.
 * On FROM (commute-model.md "The one-tap override"): `Closest to me`, then while location has placed the rider
 * `Near you` ([near]: the engine's `nearYou`, the closest terminals quickest first, at most 4, in its order), then
 * `All terminals` (every one, by name, the near ones included) on both stops. Rows are names only.
 * TalkBack hears "Selected" once on FROM: on `Closest to me` while [automatic] (no pick is live), else on the
 * FROM under `Near you` when it is listed there, else under `All terminals`. The radios stay filled on every row
 * of the current terminal.
 */
@Composable
internal fun RoutePicker(
    stop: RouteStop,
    snapshot: TimetableSnapshot,
    current: BrowseRoute?,
    onPick: (String) -> Unit,
    onDismiss: () -> Unit,
    onClosest: (() -> Unit)? = null,
    /** Under `Closest to me`: `Location is off` when it is. */
    closestValue: String? = null,
    near: List<Terminal> = emptyList(),
    /** No pick is live: `Closest to me` is the selected row. */
    automatic: Boolean = true,
    /** `Your ferries`, over everything else on FROM; null for Woodstock. */
    ferries: YourFerriesUi? = null,
) {
    val leaving = stop == RouteStop.From
    val at = if (leaving) current?.from else current?.to
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = WB.colors.bg,
        titleContentColor = WB.colors.ink,
        title = {
            val lang = rememberEngineLanguage()
            Text(
                when {
                    !leaving -> stringResource(R.string.pick_to)
                    ferries != null -> welcomeText(lang, "change")
                    else -> stringResource(R.string.pick_from)
                },
            )
        },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()).selectableGroup()) {
                val options = if (leaving) snapshot.boardingTerminals else snapshot.destinationsFrom(current?.from)
                val pickLabel = stringResource(R.string.pick_terminal)
                val selectedState = stringResource(R.string.state_selected)
                val notSelectedState = stringResource(R.string.state_not_selected)
                val closestSelected = leaving && onClosest != null && automatic
                val nearSelected = leaving && !closestSelected && near.any { it.id == at }
                if (leaving && ferries != null) {
                    YourFerriesSection(ferries)
                    Label(stringResource(R.string.pick_from), Modifier.padding(top = 16.dp, bottom = 4.dp).semantics { heading() })
                }
                if (leaving && onClosest != null) {
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .clickable(role = Role.Button, onClick = onClosest)
                            .semantics(mergeDescendants = true) { if (closestSelected) stateDescription = selectedState }
                            .padding(vertical = 6.dp),
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Text(stringResource(R.string.trip_closest), style = WB.type.body, color = WB.colors.blue)
                        closestValue?.let { Text(it, style = WB.type.zoneNote, color = WB.colors.ink2) }
                    }
                }
                // A tap on the current terminal keeps it, so every row stays an action for TalkBack. Compose
                // drops the click action from a node marked `selected`, so the state is said in words instead.
                // [spoken]: this row's section is the one where the current terminal is said to be selected.
                val row: @Composable (Terminal, Boolean) -> Unit = { t, spoken ->
                    val selected = t.id == at
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .clickable(role = Role.RadioButton, onClickLabel = pickLabel) { onPick(t.id) }
                            .semantics { stateDescription = if (selected && spoken) selectedState else notSelectedState },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(
                            selected = selected,
                            onClick = null,
                            colors = RadioButtonDefaults.colors(selectedColor = WB.colors.blue, unselectedColor = WB.colors.ink2),
                        )
                        Text(
                            t.name,
                            Modifier.padding(start = 12.dp, top = 10.dp, bottom = 10.dp),
                            style = WB.type.body,
                            color = WB.colors.ink,
                        )
                    }
                }
                // `Near you` only on FROM while location has placed the rider; `All terminals` always, on both stops.
                val nearShown = leaving && near.isNotEmpty()
                if (nearShown) {
                    Label(stringResource(R.string.trip_near_you), Modifier.padding(top = 12.dp, bottom = 4.dp).semantics { heading() })
                    near.forEach { row(it, nearSelected) }
                }
                Label(
                    stringResource(R.string.trip_all_terminals),
                    Modifier.padding(top = if (nearShown) 16.dp else 12.dp, bottom = 4.dp).semantics { heading() },
                )
                options.forEach { row(it, !closestSelected && !nearSelected) }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
    )
}
