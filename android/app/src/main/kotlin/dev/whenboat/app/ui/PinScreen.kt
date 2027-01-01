// A pin on the Live boats 2D map (docs/design/arrive-by.md "The pin"): a tap,
// a drag or the arrow keys move it, and the card says how far it is from the
// ferry. Once the pin stays put its rounded point is asked about
// (data/PlaceRouter.kt), and the card says so; the map service is asked only
// for the part of the map on screen.
@file:Suppress("MatchingDeclarationName") // PinUi is the screen's input; the screen is this file's.

package dev.whenboat.app.ui

import androidx.activity.compose.BackHandler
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
import dev.whenboat.app.data.SearchReply
import dev.whenboat.app.trips.PlaceChoice
import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.app.trips.RouteQuestion
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.DirectionsPoint
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.TravelAttribution
import dev.whenboat.core.engine.tr
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** What the pin is timed against. */
data class PinUi(
    val leg: PlaceLeg,
    val terminal: String,
    val terminalName: String,
    /** The terminal's walk access point; null when the travel table lacks it. */
    val ferry: DirectionsPoint?,
    val table: PlaceTable,
    val pace: String,
    /** The router's answer for the pin; null where the pin isn't sent, and nothing says it is. */
    val ask: (suspend (RouteQuestion) -> PlaceRoutes?)? = null,
    /** The way picked in the sheet; null for the likely one. */
    val way: GettingThere? = null,
    /** The place chosen at this end, where the pin starts; null for the terminal. */
    val inUse: DirectionsPoint? = null,
    /** What a typed address could mean; null where nothing is asked, and with no connection: no field. */
    val search: (suspend (String) -> SearchReply)? = null,
    /** The rider's places: a found one is never named like another. */
    val ends: TripEnds = TripEnds(),
) {
    /** Where the pin starts; null when the table lacks the terminal too. */
    val start: DirectionsPoint? get() = inUse ?: ferry
}

/** A found place to show, once each time one is picked. */
class FoundSpot(
    val at: DirectionsPoint,
)

/** What the pin screen's map calls. */
class PinMapEvents(
    val onMove: (DirectionsPoint) -> Unit,
    /** The map is drawn, so the rider sees where the pin is. */
    val onReady: () -> Unit,
    /** It can't load. */
    val onFail: () -> Unit,
    /** Where the map goes, close in. */
    val show: FoundSpot? = null,
)

/** The map in the pin screen, given the pin. Tests pass a plain one. */
typealias PinMapSlot = @Composable (modifier: Modifier, pin: DirectionsPoint, events: PinMapEvents) -> Unit

/** Where the pin starts with nothing to start it at: a little inland of the bay's middle. */
@Suppress("MagicNumber") // Latitude and longitude, in millionths.
private val BAY_MIDDLE = DirectionsPoint(37_800_000, -122_270_000)

/** An arrow key's step, about 50 m. */
private const val KEY_STEP = 450

/** The card's share of the height at most, so the map is never covered; it scrolls at large text. */
private const val CARD_SHARE = 0.62f

/** The pin has to stay put this long before it is asked about, so a drag or a run of arrow keys is one question. */
private const val SETTLE_MS = 700L

/** After this long the table's minutes show. The answer still replaces them when it comes. */
private const val WORKING_MS = 4_000L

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
    val start = ui.start ?: BAY_MIDDLE
    var latE6 by rememberSaveable { mutableIntStateOf(start.latE6) }
    var lonE6 by rememberSaveable { mutableIntStateOf(start.lonE6) }
    var picked by rememberSaveable { mutableStateOf(ui.way) }
    var name by rememberSaveable { mutableStateOf("") }
    // No map, no pin: opening the screen again tries again.
    var failed by remember { mutableStateOf(false) }
    var ready by remember { mutableStateOf(false) }
    val pin = DirectionsPoint(latE6, lonE6)
    // Where the pin starts isn't asked about.
    var moved by rememberSaveable { mutableStateOf(false) }
    val move = { p: DirectionsPoint ->
        latE6 = p.latE6
        lonE6 = p.lonE6
        moved = true
    }
    var spot by remember { mutableStateOf<FoundSpot?>(null) }
    // The pin is near the place, not on it.
    var rough by rememberSaveable { mutableStateOf(false) }
    var moves by remember { mutableIntStateOf(0) }
    val moveByRider = { p: DirectionsPoint ->
        moves++
        rough = false
        spot = null
        move(p)
    }
    // The name the field was given from a found place, which another one may replace: never the rider's own.
    var given by rememberSaveable { mutableStateOf("") }
    var typing by remember { mutableStateOf(false) }
    var offered by remember { mutableStateOf(true) }
    val search = ui.search.takeIf { offered && !failed }
    // Without the field nobody types in it: the connection can go meanwhile.
    val searching = typing && search != null
    val focus = LocalFocusManager.current
    BackHandler(searching) { focus.clearFocus() }
    val answer = routesFor(ui, pin.takeIf { moved })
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
                .onKeyEvent { e ->
                    e.type == KeyEventType.KeyDown &&
                        nudged(DirectionsPoint(latE6, lonE6), e.key)?.let(moveByRider) != null
                }.focusable()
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
                val moveByHand = { p: DirectionsPoint ->
                    focus.clearFocus()
                    moveByRider(p)
                }
                map(Modifier.fillMaxSize(), pin, PinMapEvents(moveByHand, { ready = true }, { failed = true }, spot))
            }
            if (search != null) {
                AddressField(
                    search,
                    moves,
                    onTyping = { typing = it },
                    onPick = { found ->
                        move(found.at)
                        spot = FoundSpot(found.at)
                        rough = found.rough
                        if (name == given) {
                            given =
                                found
                                    .placeName(SavedPlace.NAME_LENGTH)
                                    .takeUnless { ui.ends.hasElsewhere(it, found.at.latE6, found.at.lonE6) }
                                    .orEmpty()
                            name = given
                        }
                    },
                    onNone = { offered = false },
                    Modifier.align(Alignment.TopCenter).padding(horizontal = Space.gutterNarrow, vertical = 8.dp),
                )
            }
        }
        val routes = answer.routes?.let { mapOf(PlaceRoutes.key(ui.leg, ui.terminal) to it) }.orEmpty()
        // The keyboard leaves no room for the card, the map and the suggestions.
        if (searching) return@Column
        val place = SavedPlace("pin", name, latE6, lonE6, asks = ui.ask != null, routes = routes)
        val mode = picked ?: likelyMode(place, ui.terminal, ui.leg, ui.table, ui.pace)
        val found = placeTime(PlaceChoice(place.id, mode), place, ui.terminal, ui.leg, ui.table, ui.pace)
        Column(
            Modifier
                .fillMaxWidth()
                .heightIn(max = height * CARD_SHARE)
                .background(WB.colors.bg)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = Space.gutterNarrow, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                tr(lang, if (rough) "ends.checkPin" else "ends.movePin"),
                Modifier.testTag("pin-move"),
                style = WB.type.zoneNote,
                color = WB.colors.ink2,
            )
            val time = found.minutes?.let { EndsText.minutes(it, mode, ui.leg, lang) } ?: tr(lang, "ends.noEstimate")
            val line = if (answer.working) tr(lang, "ends.working") else time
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
            OutlinedTextField(
                value = name,
                onValueChange = { name = SavedPlace.cut(it) },
                label = { Text(tr(lang, "ends.name")) },
                placeholder = { Text(tr(lang, "ends.nameHint")) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { focus.clearFocus() }),
                modifier = Modifier.fillMaxWidth().testTag("pin-name"),
                colors = fieldColors(),
            )
            if (ui.ask != null) {
                Text(tr(lang, "ends.pinSent"), Modifier.testTag("pin-sent"), style = WB.type.zoneNote, color = WB.colors.ink2)
            }
            PrimaryButton(
                tr(lang, "ends.usePin"),
                { onUse(SavedPlace.of(name, latE6, lonE6).copy(asks = place.asks, routes = routes), mode) },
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

/** The router's answer for where the pin is, or that the card waits for it. */
private data class PinAnswer(
    val routes: PlaceRoutes? = null,
    val working: Boolean = false,
)

/** Flow: docs/flows/arrive-by.md#ask-the-router */
@Composable
private fun routesFor(
    ui: PinUi,
    pin: DirectionsPoint?,
): PinAnswer {
    val ask = ui.ask
    var answer by remember(pin) { mutableStateOf(PinAnswer(working = pin != null && ask != null)) }
    LaunchedEffect(pin) {
        if (pin == null || ask == null) return@LaunchedEffect
        delay(SETTLE_MS)
        val waiting =
            launch {
                delay(WORKING_MS)
                answer = PinAnswer()
            }
        val routes = ask(RouteQuestion(pin.latE6, pin.lonE6, ui.terminal, ui.leg))
        waiting.cancel()
        answer = PinAnswer(routes)
    }
    return answer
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
