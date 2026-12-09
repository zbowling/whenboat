// The `Getting there` row on the main screen (docs/design/mode-picker.md):
// four icon segments under the route, one per choice in the engine's order,
// the current one in a quiet capsule. It writes the same stored setting as
// Settings' `Getting there` and is shown under the same rule (location in
// use, precise). `Bus or another way` without a typed time asks for one at
// once with Settings' own `Time to {FROM}` list. Both flavors use it.
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PaceTuning

private val CAPSULE = RoundedCornerShape(percent = 50)

/** The selected capsule's inset from its segment's sides, and its ring. */
private val CAPSULE_INSET = 2.dp
private val RING = 1.5.dp

/**
 * The glyph, in dp, in the row's heavier line (WhenBoatIcons' `…Bold`): the
 * visual size and weight of Apple's 20 pt SF Symbols in its row. It does not
 * follow the font scale, so all four (and a fifth later) fit at 320 dp, inside 48 dp targets.
 */
private val GLYPH = 31.dp

/**
 * The four segments, [current] in a `panel` capsule with an accent ring and
 * glyph (WhenBoat's blue; Woodstock's `blue` role is its ink), the others
 * `ink2`. No labels on screen: each segment's TalkBack name is the engine's
 * label in the app's language (`Walk`, `Bus or another way`; `A pie`, …).
 * The row is a selectable group (a one-row collection of four) with no name
 * of its own: a named `Row` would be a fifth TalkBack stop that says only
 * `Getting there`, and Android has no group name that isn't one (as
 * Woodstock's direction switch). Every tap reaches [onChoose], the current
 * segment's too; the caller decides what that means.
 */
@Composable
internal fun TravelModeRow(
    current: GettingThere,
    onChoose: (GettingThere) -> Unit,
    modifier: Modifier = Modifier,
) {
    val lang = rememberEngineLanguage()
    Row(modifier.fillMaxWidth().selectableGroup()) {
        GettingThere.entries.forEach { g ->
            val selected = g == current
            val label = g.label(lang)
            Box(
                Modifier
                    .weight(1f)
                    .heightIn(min = Space.target)
                    .clip(CAPSULE)
                    .selectable(selected = selected, role = Role.RadioButton, onClick = { onChoose(g) })
                    .semantics { contentDescription = label },
                contentAlignment = Alignment.Center,
            ) {
                if (selected) {
                    Box(
                        Modifier
                            .matchParentSize()
                            .padding(horizontal = CAPSULE_INSET)
                            .background(WB.colors.panel, CAPSULE)
                            .border(RING, WB.colors.blue, CAPSULE),
                    )
                }
                Icon(
                    gettingThereGlyph(g, bold = true),
                    contentDescription = null,
                    tint = if (selected) WB.colors.blue else WB.colors.ink2,
                    modifier = Modifier.size(GLYPH),
                )
            }
        }
    }
}

/**
 * Settings' `Time to {name}` list as a dialog: 5, 10, 15, 20, 30, 45, 60 min
 * (and [minutes] if it isn't one), [minutes] selected, and Cancel.
 */
@Composable
internal fun TypedTimeDialog(
    name: String,
    minutes: Int,
    onChoose: (Int) -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = WB.colors.bg,
        titleContentColor = WB.colors.ink,
        title = { Text(stringResource(R.string.trip_time_to, name)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()).selectableGroup()) {
                (PaceTuning.TYPED_CHOICES + minutes).distinct().sorted().forEach { m ->
                    Choice(stringResource(R.string.minutes_short, m), m == minutes) { onChoose(m) }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
    )
}

/**
 * The row as both main screens place it, [inset] from each side (the answer
 * panel's), with its time dialog. [current] is the choice as the answer uses
 * it (`Bus or another way` for a FROM reached the rider's own way);
 * [fromName] titles the dialog (Woodstock: the dock's label); [fromMinutes]
 * is FROM's typed time, null when it has none of its own.
 *
 * - Another segment: [onChoose]. For `Bus or another way` without a typed
 *   time, the dialog opens at once; Cancel keeps the mode with the default.
 * - The current segment: nothing, except `Bus or another way`, which opens
 *   the dialog again to change the time (and writes nothing else).
 */
@Composable
internal fun GettingThereRow(
    current: GettingThere,
    fromName: String,
    fromMinutes: Int?,
    onChoose: (GettingThere) -> Unit,
    onTypedTime: (Int) -> Unit,
    inset: Dp,
) {
    var asking by rememberSaveable { mutableStateOf(false) }
    TravelModeRow(
        current,
        { g ->
            if (g != current) onChoose(g)
            if (g == GettingThere.Other && (g == current || fromMinutes == null)) asking = true
        },
        Modifier.padding(horizontal = inset),
    )
    if (asking) {
        TypedTimeDialog(
            fromName,
            fromMinutes ?: PaceTuning.DEFAULT_MINUTES,
            onChoose = {
                onTypedTime(it)
                asking = false
            },
            onDismiss = { asking = false },
        )
    }
}
