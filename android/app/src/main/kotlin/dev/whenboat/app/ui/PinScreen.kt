// A pin on the Live boats 2D map (docs/design/arrive-by.md "The pin"): a tap,
// a drag or the arrow keys move it, and the card says how far it is from the
// ferry. The point stays on this device; the map service is asked only for
// the part of the map on screen.
@file:Suppress("MatchingDeclarationName") // PinUi is the screen's input; the screen is this file's.

package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.whenboat.app.R
import dev.whenboat.app.trips.PlaceChoice
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.DirectionsPoint
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.TravelAttribution
import dev.whenboat.core.engine.tr
import dev.whenboat.core.model.TravelTable

/** What the pin is timed against. */
data class PinUi(
    val leg: PlaceLeg,
    val terminal: String,
    val terminalName: String,
    /** The terminal's walk access point; null when the travel table lacks it. */
    val ferry: DirectionsPoint?,
    val table: TravelTable?,
    val pace: String,
)

/** What the pin screen's map calls. */
class PinMapEvents(
    val onMove: (DirectionsPoint) -> Unit,
    /** The map is drawn, so the rider sees where the pin is. */
    val onReady: () -> Unit,
    /** It can't load. */
    val onFail: () -> Unit,
)

/** The map in the pin screen, given the pin. Tests pass a plain one. */
typealias PinMapSlot = @Composable (modifier: Modifier, pin: DirectionsPoint, events: PinMapEvents) -> Unit

/** Where the pin starts when the table lacks the terminal: a little inland of the bay's middle. */
@Suppress("MagicNumber") // Latitude and longitude, in millionths.
private val BAY_MIDDLE = DirectionsPoint(37_800_000, -122_270_000)

/** An arrow key's step, about 50 m. */
private const val KEY_STEP = 450

/** The card's share of the height at most, so the map is never covered; it scrolls at large text. */
private const val CARD_SHARE = 0.62f

@Composable
fun PinDialog(
    ui: PinUi,
    onUse: (SavedPlace, GettingThere) -> Unit,
    onBack: () -> Unit,
    map: PinMapSlot,
) = Dialog(onBack, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
    PinScreen(ui, onUse, onBack, map = map)
}

/** Flow: docs/flows/arrive-by.md#time-a-place */
@Composable
internal fun PinScreen(
    ui: PinUi,
    onUse: (SavedPlace, GettingThere) -> Unit,
    onBack: () -> Unit,
    map: PinMapSlot,
) {
    val lang = rememberEngineLanguage()
    val start = ui.ferry ?: BAY_MIDDLE
    var latE6 by rememberSaveable { mutableIntStateOf(start.latE6) }
    var lonE6 by rememberSaveable { mutableIntStateOf(start.lonE6) }
    var picked by rememberSaveable { mutableStateOf<GettingThere?>(null) }
    var name by rememberSaveable { mutableStateOf("") }
    // No map, no pin: opening the screen again tries again.
    var failed by remember { mutableStateOf(false) }
    var ready by remember { mutableStateOf(false) }
    val pin = DirectionsPoint(latE6, lonE6)
    val move = { p: DirectionsPoint ->
        latE6 = p.latE6
        lonE6 = p.lonE6
    }
    // The trip changed under it: the map and the pin are the other terminal's.
    val opened = rememberSaveable { ui.terminal }
    LaunchedEffect(ui.terminal) { if (ui.terminal != opened) onBack() }
    val keys = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { keys.requestFocus() } }
    val height = LocalConfiguration.current.screenHeightDp.dp
    Column(Modifier.fillMaxSize().background(WB.colors.bg).windowInsetsPadding(WindowInsets.safeDrawing)) {
        Row(Modifier.fillMaxWidth().padding(end = Space.gutter), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onBack, Modifier.size(Space.target)) {
                Icon(WhenBoatIcons.Back, contentDescription = stringResource(R.string.back), tint = WB.colors.blue)
            }
            Text(
                tr(lang, if (ui.leg == PlaceLeg.To) "ends.whereFrom" else "ends.whereTo"),
                Modifier.weight(1f).padding(vertical = 8.dp).semantics { heading() },
                style = WB.type.stopName,
                color = WB.colors.ink,
            )
        }
        Box(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .focusRequester(keys)
                // The point as it is at the key press: two can come before the next frame.
                .onKeyEvent { e -> e.type == KeyEventType.KeyDown && nudged(DirectionsPoint(latE6, lonE6), e.key)?.let(move) != null }
                .focusable()
                .testTag("pin-map"),
        ) {
            if (failed) {
                Text(
                    tr(lang, "ends.offline"),
                    Modifier.align(Alignment.Center).padding(Space.gutter).testTag("pin-offline").semantics {
                        liveRegion =
                            LiveRegionMode.Polite
                    },
                    style = WB.type.next,
                    color = WB.colors.ink2,
                )
            } else {
                map(Modifier.fillMaxSize(), pin, PinMapEvents(move, { ready = true }, { failed = true }))
            }
        }
        val spot = SavedPlace("pin", name, latE6, lonE6)
        val mode = picked ?: likelyMode(spot, ui.terminal, ui.leg, ui.table, ui.pace)
        val found = placeTime(PlaceChoice(spot.id, mode), spot, ui.terminal, ui.leg, ui.table, ui.pace)
        Column(
            Modifier
                .fillMaxWidth()
                .heightIn(max = height * CARD_SHARE)
                .background(WB.colors.bg)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = Space.gutterNarrow, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(tr(lang, "ends.movePin"), style = WB.type.zoneNote, color = WB.colors.ink2)
            val line = found.minutes?.let { EndsText.minutes(it, mode, ui.leg, lang) } ?: tr(lang, "ends.noEstimate")
            Text(
                line,
                Modifier.testTag("pin-minutes").semantics {
                    contentDescription = EndsText.heard(line, lang)
                    liveRegion = LiveRegionMode.Polite
                },
                style = WB.type.stopName,
                color = WB.colors.ink,
            )
            TravelModeRow(mode, { picked = it })
            val focus = LocalFocusManager.current
            OutlinedTextField(
                value = name,
                onValueChange = { name = it.take(SavedPlace.NAME_LENGTH) },
                label = { Text(tr(lang, "ends.name")) },
                placeholder = { Text(tr(lang, "ends.nameHint")) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { focus.clearFocus() }),
                modifier = Modifier.fillMaxWidth().testTag("pin-name"),
                colors = fieldColors(),
            )
            PrimaryButton(
                tr(lang, "ends.usePin"),
                { onUse(SavedPlace.of(name, latE6, lonE6), mode) },
                Modifier.testTag("use-pin"),
                enabled = ready && !failed,
            )
            Text(
                TravelAttribution.TEXT,
                Modifier.semantics { contentDescription = TravelAttribution.SPOKEN },
                style = WB.type.footnote,
                color = WB.colors.ink2,
            )
        }
    }
}

/** The pin after an arrow key; null for any other. */
internal fun nudged(
    pin: DirectionsPoint,
    key: Key,
): DirectionsPoint? =
    when (key) {
        Key.DirectionUp -> pin.copy(latE6 = pin.latE6 + KEY_STEP)
        Key.DirectionDown -> pin.copy(latE6 = pin.latE6 - KEY_STEP)
        Key.DirectionLeft -> pin.copy(lonE6 = pin.lonE6 - KEY_STEP)
        Key.DirectionRight -> pin.copy(lonE6 = pin.lonE6 + KEY_STEP)
        else -> null
    }
