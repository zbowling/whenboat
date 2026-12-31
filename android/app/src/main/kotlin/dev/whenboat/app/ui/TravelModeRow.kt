// The `Getting there` row on the main screen (docs/design/mode-picker.md):
// four icon segments between the journey line and FROM (JourneyLead in
// JourneyRail.kt places them), one per choice in the engine's order,
// the current one in a quiet capsule. It writes the same stored setting as
// Settings' `Getting there`. With location off, walk, bike and drive are
// greyed and open the location sheet. `Custom time` asks for the time on every tap, with
// Settings' own `Time to {FROM}` list. Both flavors use it.
package dev.whenboat.app.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PaceTuning
import dev.whenboat.core.engine.tr

private val CAPSULE = RoundedCornerShape(percent = 50)

/** The selected capsule's inset from its segment's sides and from the target's top and bottom, and its ring. */
internal val CAPSULE_INSET = 2.dp
internal val CAPSULE_SLACK = 5.dp

/** A segment's widest. */
private val SEGMENT_WIDTH = 64.dp
private val RING = 1.5.dp

/** A segment with its label under the glyph, at least. */
private val LABELLED_HEIGHT = 84.dp
private val LABELLED_CORNER = 18.dp

/** The labels stop growing here, as the glyphs do not grow at all. */
private const val LABEL_FONT_SCALE = 1.15f

/** A shrunk label is a little under the fit, so rounding doesn't break its word. */
private const val FIT_SLACK = 0.97f

/**
 * The quiet `panel` capsule with its [ring] behind the chosen one of [count]
 * equal segments. On another choice it slides there from the one before.
 * [corner] rounds it less than a capsule, for words on two lines.
 */
@Composable
internal fun Modifier.slidingCapsule(
    chosen: Int?,
    count: Int,
    ring: Color,
    inset: PaddingValues = PaddingValues(),
    corner: Dp? = null,
): Modifier {
    val at = remember { Animatable((chosen ?: 0).toFloat()) }
    val was = remember { mutableStateOf(chosen) }
    val moves = LocalMoves.current
    LaunchedEffect(chosen) {
        // From no choice there is nowhere to slide from.
        if (chosen != null) {
            if (moves && was.value != null) at.animateTo(chosen.toFloat(), springy()) else at.snapTo(chosen.toFloat())
        }
        was.value = chosen
    }
    val panel = WB.colors.panel
    return drawBehind {
        if (chosen == null) return@drawBehind
        val place = if (moves && was.value != null) at.value else chosen.toFloat()
        val segment = size.width / count
        val left = (if (layoutDirection == LayoutDirection.Rtl) count - 1 - place else place) * segment
        val side = inset.calculateLeftPadding(layoutDirection).toPx()
        val top = inset.calculateTopPadding().toPx()
        val line = RING.toPx()
        val box = Size(segment - 2 * side, size.height - 2 * top)
        drawRoundRect(panel, Offset(left + side, top), box, CornerRadius(corner?.toPx() ?: (box.height / 2)))
        drawRoundRect(
            ring,
            Offset(left + side + line / 2, top + line / 2),
            Size(box.width - line, box.height - line),
            CornerRadius(corner?.let { it.toPx() - line / 2 } ?: ((box.height - line) / 2)),
            Stroke(line),
        )
    }
}

/**
 * The glyph, in dp, in the row's heavier line (WhenBoatIcons' `…Bold`): the
 * visual size and weight of Apple's 18 pt SF Symbols in its row. It does not
 * follow the font scale, so all four fit at 320 dp, inside 48 dp targets.
 */
private val GLYPH = 28.dp

/** A control that needs location while it is off: its glyph, or its label, at this strength. */
internal const val GREYED = 0.45f

/**
 * The four segments, [current] in a `panel` capsule with an accent ring and
 * glyph (WhenBoat's blue; Woodstock's `blue` role is its ink), the others
 * `ink2`. No labels on screen: each segment's TalkBack name is the engine's
 * label in the app's language (`Walk`, `Custom time`; `A pie`, …).
 * The row is a selectable group (a one-row collection of four) with no name
 * of its own: a named `Row` would be a fifth TalkBack stop that says only
 * `Getting there`, and Android has no group name that isn't one (as
 * Woodstock's direction switch). Every tap reaches [onChoose], the current
 * segment's too; the caller decides what that means. With [needsLocation]
 * the ways that need an estimate are greyed, but still act: TalkBack hears
 * `Needs your location`. With [labelled] each glyph stands over its label, and
 * the row fills the width.
 */
@Composable
internal fun TravelModeRow(
    current: GettingThere?,
    onChoose: (GettingThere) -> Unit,
    modifier: Modifier = Modifier,
    needsLocation: Boolean = false,
    labelled: Boolean = false,
) {
    val lang = rememberEngineLanguage()
    Row(
        modifier
            .then(if (labelled) Modifier else Modifier.widthIn(max = SEGMENT_WIDTH * GettingThere.entries.size))
            .fillMaxWidth()
            .slidingCapsule(
                current?.let { GettingThere.entries.indexOf(it) },
                GettingThere.entries.size,
                WB.colors.blue,
                PaddingValues(horizontal = CAPSULE_INSET, vertical = CAPSULE_SLACK),
                LABELLED_CORNER.takeIf { labelled },
            ).selectableGroup(),
    ) {
        GettingThere.entries.forEach { g ->
            val selected = g == current
            val label = g.label(lang)
            val greyed = needsLocation && g != GettingThere.Other
            Box(
                Modifier
                    .weight(1f)
                    .heightIn(min = if (labelled) LABELLED_HEIGHT else Space.target)
                    .clip(if (labelled) RoundedCornerShape(LABELLED_CORNER) else CAPSULE)
                    .selectable(selected = selected, role = Role.RadioButton, onClick = { onChoose(g) })
                    .semantics {
                        contentDescription = label
                        if (greyed) stateDescription = tr(lang, "location.needed")
                    },
                contentAlignment = Alignment.Center,
            ) {
                val color = if (selected) WB.colors.blue else WB.colors.ink2
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        gettingThereGlyph(g, bold = true),
                        contentDescription = null,
                        tint = color,
                        modifier = Modifier.size(GLYPH).alpha(if (greyed) GREYED else 1f),
                    )
                    if (labelled) {
                        WayLabel(label, color)
                    }
                }
            }
        }
    }
}

/** A way's name under its glyph, small enough that no word breaks. The segment's own name, already heard. */
@Composable
private fun WayLabel(
    text: String,
    color: Color,
) {
    val density = LocalDensity.current
    CompositionLocalProvider(LocalDensity provides Density(density.density, minOf(density.fontScale, LABEL_FONT_SCALE))) {
        val measurer = rememberTextMeasurer()
        val style = WB.type.zoneNote.copy(lineHeight = 1.2.em)
        BoxWithConstraints(Modifier.padding(horizontal = 5.dp).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
            val widest = text.split(' ').maxOf { measurer.measure(it, style, softWrap = false).size.width }
            val fit = (constraints.maxWidth.toFloat() / widest).coerceAtMost(1f)
            Text(
                text,
                style = if (fit < 1f) style.copy(fontSize = style.fontSize * (fit * FIT_SLACK)) else style,
                color = color,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/**
 * Settings' `Time to {name}` list as a dialog: 5, 10, 15, 20, 30, 45, 60 min
 * (and [minutes] if it isn't one), [minutes] selected (none when no time is
 * in use), and Cancel.
 */
@Composable
internal fun TypedTimeDialog(
    name: String,
    minutes: Int?,
    onChoose: (Int) -> Unit,
    onDismiss: () -> Unit,
) = MinutesDialog(stringResource(R.string.trip_time_to, name), minutes, onChoose, onDismiss)

/** The same list under a [title] of its own, of other [choices] for a saved place. */
@Composable
internal fun MinutesDialog(
    title: String,
    minutes: Int?,
    onChoose: (Int) -> Unit,
    onDismiss: () -> Unit,
    choices: List<Int> = PaceTuning.TYPED_CHOICES,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = WB.colors.bg,
        titleContentColor = WB.colors.ink,
        title = { Text(title) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()).selectableGroup()) {
                (choices + listOfNotNull(minutes)).distinct().sorted().forEach { m ->
                    Choice(stringResource(R.string.minutes_short, m), m == minutes) { onChoose(m) }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
    )
}

/** Location is off: what the greyed ways open, and the sheet's `Set a custom time` coming back to this row. */
internal class LocationInvite(
    val onTurnOn: () -> Unit,
    val customTimeAsked: Boolean = false,
    val onCustomTimeAsked: () -> Unit = {},
)

/** The row's [LocationInvite] on a main screen: null while location is on, or the device has none. */
internal fun MainUiState.locationInvite(actions: MainActions): LocationInvite? =
    if (locationOff) LocationInvite(actions.onTurnOnLocation, actions.customTimeAsked, actions.onCustomTimeAsked) else null

/**
 * The row as both main screens show it, with its time dialog. [current] is the choice as the answer uses
 * it (`Custom time` for a FROM reached the rider's own way);
 * [fromName] titles the dialog (Woodstock: the dock's label); [fromMinutes]
 * is FROM's typed time, null when it has none of its own.
 *
 * - Another segment: [onChoose]. For `Custom time` the dialog opens
 *   too; Cancel keeps the mode with the time as it was, or the default.
 * - The current segment: nothing, except `Custom time`, which opens
 *   the dialog again (and writes nothing else).
 * - With location off (a non-null [location]), `Custom time` opens the
 *   dialog and saves no way, and the others open the location sheet.
 *   Flow: docs/flows/time-to-terminal.md#invite-the-rider-to-turn-location-on
 */
@Composable
internal fun GettingThereRow(
    current: GettingThere?,
    fromName: String,
    fromMinutes: Int?,
    onChoose: (GettingThere) -> Unit,
    onTypedTime: (Int) -> Unit,
    modifier: Modifier = Modifier,
    location: LocationInvite? = null,
) {
    var asking by rememberSaveable { mutableStateOf(false) }
    TravelModeRow(
        current,
        { g ->
            when {
                location == null -> if (g != current) onChoose(g)
                g != GettingThere.Other -> location.onTurnOn()
            }
            if (g == GettingThere.Other) asking = true
        },
        modifier,
        needsLocation = location != null,
    )
    LaunchedEffect(location?.customTimeAsked) {
        if (location?.customTimeAsked == true) {
            asking = true
            location.onCustomTimeAsked()
        }
    }
    if (asking) {
        TypedTimeDialog(
            fromName,
            fromMinutes ?: PaceTuning.DEFAULT_MINUTES.takeIf { location == null },
            onChoose = {
                onTypedTime(it)
                asking = false
            },
            onDismiss = { asking = false },
        )
    }
}
