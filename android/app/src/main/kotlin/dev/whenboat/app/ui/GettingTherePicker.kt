// `Not walking?` (docs/domain/commute-model.md, "Getting there"): the main
// screen's one text action after a long walk's footnote opens the `Getting
// there` choices, as on Apple and the web board. Any choice, `Walk`
// included, answers it for good; nothing is assumed, least of all a car.
package dev.whenboat.app.ui

import androidx.compose.foundation.clickable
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
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.GettingThere

/**
 * The `Getting there` choices in the engine's order and words (`Walk`,
 * `Bike`, `Walk or drive`, `Drive`, `Bus or another way`), [current] marked.
 * The labels alone, as Apple's `Not walking?` dialog: each choice's line and
 * glyph are in Settings, on both apps. Every row stays an action, the current one
 * included (a tap on it still answers the question), so its state is said
 * in words rather than with the `selected` semantic, as the route picker does.
 */
@Composable
internal fun GettingTherePicker(
    current: GettingThere,
    onChoose: (GettingThere) -> Unit,
    onDismiss: () -> Unit,
) {
    val selectedState = stringResource(R.string.state_selected)
    val notSelectedState = stringResource(R.string.state_not_selected)
    val lang = rememberEngineLanguage()
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = WB.colors.bg,
        titleContentColor = WB.colors.ink,
        title = { Text(stringResource(R.string.trip_getting_there)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()).selectableGroup()) {
                GettingThere.entries.forEach { g ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .clickable(role = Role.RadioButton) { onChoose(g) }
                            .semantics { stateDescription = if (g == current) selectedState else notSelectedState },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(
                            selected = g == current,
                            onClick = null,
                            colors = RadioButtonDefaults.colors(selectedColor = WB.colors.blue, unselectedColor = WB.colors.ink2),
                        )
                        Text(
                            g.label(lang),
                            Modifier.padding(start = 12.dp, top = 6.dp, bottom = 6.dp),
                            style = WB.type.body,
                            color = WB.colors.ink,
                        )
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
    )
}
