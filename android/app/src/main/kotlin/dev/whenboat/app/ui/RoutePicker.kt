// The terminal picker (docs/flows/terminal-picker.md): a sheet with a map of
// the ferry terminals and the list of their names. A tap on a name picks it; a
// tap on a dot says what it is, with a button that picks it.
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.PickerArea
import dev.whenboat.core.engine.TerminalDot
import dev.whenboat.core.engine.TerminalMapUi
import dev.whenboat.core.engine.TravelAttribution
import dev.whenboat.core.engine.pickerGoes
import dev.whenboat.core.engine.pickerOpening
import dev.whenboat.core.engine.pickerSections
import dev.whenboat.core.engine.tr
import dev.whenboat.core.engine.welcomeText
import dev.whenboat.core.model.Terminal

/** From this width the map is beside the list. */
private val WIDE = 600.dp
private val WIDEST = 940.dp
private const val SHEET_SHARE = 0.94f
private const val MAP_SHARE = 0.46f
private const val WIDE_MAP_SHARE = 0.55f

/** Less height than this, counted in the rider's text size, and the names matter more than the map. */
private val TOO_LOW = 400.dp

/** The same with the map beside the list. */
private val TOO_LOW_WIDE = 240.dp

/** A card never takes more than half of the list's room. */
private val CARD_MOST = 260.dp

/** Where the terminals and the rider are, for the picker's map, and the map itself. */
class PickerMap(
    /** Each terminal's latitude and longitude. */
    val points: Map<String, Pair<Double, Double>>,
    val you: Pair<Double, Double>?,
    val draw: @Composable (TerminalMapUi, TerminalMapLook, TerminalMapEvents, Modifier) -> Unit,
)

/** What the picker knows of where the rider is. */
data class PickerPlace(
    /** The second line of `Closest to me`. */
    val value: String? = null,
    /** The engine's `nearYou`, quickest first. */
    val near: List<Terminal> = emptyList(),
    /** The located terminal. */
    val closest: String? = null,
    val on: Boolean = true,
    /** No pick is live: `Closest to me` is the selected row. */
    val automatic: Boolean = true,
) {
    val close: List<String> get() = near.map { it.id }.ifEmpty { listOfNotNull(closest) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun RoutePicker(
    stop: RouteStop,
    snapshot: TimetableSnapshot,
    current: BrowseRoute?,
    onPick: (String) -> Unit,
    onDismiss: () -> Unit,
    onClosest: (() -> Unit)? = null,
    place: PickerPlace = PickerPlace(),
    /** `Your ferries`, over everything else on FROM; null for Woodstock. */
    ferries: YourFerriesUi? = null,
    map: PickerMap? = null,
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        sheetMaxWidth = WIDEST,
        // A finger on the map moves the map, never the sheet.
        sheetGesturesEnabled = false,
        containerColor = WB.colors.bg,
        contentColor = WB.colors.ink,
        dragHandle = null,
    ) {
        RoutePickerContent(
            PickerTrip(stop, snapshot, current, rememberEngineLanguage()),
            PickerActions(onPick, onDismiss, onClosest),
            place,
            ferries,
            map,
            Modifier.fillMaxHeight(SHEET_SHARE),
        )
    }
}

internal class PickerActions(
    val onPick: (String) -> Unit,
    val onDismiss: () -> Unit,
    val onClosest: (() -> Unit)?,
)

/** The terminals that [stop] can be, and what is said about them. */
internal class PickerTrip(
    val stop: RouteStop,
    val snapshot: TimetableSnapshot,
    val current: BrowseRoute?,
    val lang: String,
) {
    val leaving = stop == RouteStop.From
    val at = if (leaving) current?.from else current?.to
    val from = current?.from
    val all = snapshot.boardingTerminals
    val reached = if (leaving) all else snapshot.destinationsFrom(from)

    fun name(id: String?) = id?.let { snapshot.terminal(it)?.shortName ?: it }.orEmpty()

    /** `Ferries to San Francisco and Oakland`. */
    fun goes(id: String) = pickerGoes(lang, snapshot.destinationsFrom(id).map { it.shortName })
}

@Composable
internal fun RoutePickerContent(
    trip: PickerTrip,
    actions: PickerActions,
    place: PickerPlace,
    ferries: YourFerriesUi?,
    map: PickerMap?,
    modifier: Modifier = Modifier,
) {
    var tapped by remember(trip.stop) { mutableStateOf(emptyList<String>()) }
    var failed by remember { mutableStateOf(false) }
    val pane: @Composable (Modifier) -> Unit = { m ->
        if (map != null) MapPane(trip, place, map, tapped, onTap = { tapped = it }, onFail = { failed = true }, m)
    }
    val side: @Composable (Modifier) -> Unit = { m ->
        BoxWithConstraints(m) {
            val cardMost = minOf(CARD_MOST, maxHeight / 2)
            Column(Modifier.fillMaxWidth()) {
                // No basemap, or no travel table to say where the terminals are.
                if (map != null && (failed || map.points.isEmpty())) {
                    Text(
                        tr(trip.lang, "picker.mapOff"),
                        Modifier.fillMaxWidth().background(WB.colors.panel).padding(horizontal = Space.gutter, vertical = 12.dp),
                        style = WB.type.note,
                        color = WB.colors.ink2,
                    )
                }
                TappedCard(trip, tapped, cardMost, actions.onPick)
                PickerList(trip, place, ferries, actions)
            }
        }
    }
    Column(modifier.fillMaxWidth()) {
        PickerHead(
            when {
                !trip.leaving -> tr(trip.lang, "picker.to")
                ferries != null -> welcomeText(trip.lang, "change")
                else -> tr(trip.lang, "picker.from")
            },
            actions.onDismiss,
        )
        BoxWithConstraints(Modifier.weight(1f)) {
            val shows = map != null && map.points.isNotEmpty() && !failed
            when {
                shows && maxWidth >= WIDE && roomy(maxHeight, TOO_LOW_WIDE) -> {
                    Row(Modifier.fillMaxSize()) {
                        pane(Modifier.weight(WIDE_MAP_SHARE).fillMaxHeight())
                        side(Modifier.weight(1 - WIDE_MAP_SHARE).fillMaxHeight())
                    }
                }

                shows && maxWidth < WIDE && roomy(maxHeight, TOO_LOW) -> {
                    Column(Modifier.fillMaxSize()) {
                        pane(Modifier.weight(MAP_SHARE).fillMaxWidth())
                        side(Modifier.weight(1 - MAP_SHARE).fillMaxWidth())
                    }
                }

                else -> {
                    side(Modifier.fillMaxSize())
                }
            }
        }
    }
}

@Composable
private fun roomy(
    height: Dp,
    least: Dp,
) = height / LocalDensity.current.fontScale >= least

@Composable
private fun PickerHead(
    title: String,
    onDismiss: () -> Unit,
) = Row(
    Modifier.fillMaxWidth().padding(start = Space.gutter, end = 12.dp, top = 12.dp, bottom = 4.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    Text(title, Modifier.weight(1f).semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
    TextButton(onDismiss) { Text(stringResource(R.string.cancel), color = WB.colors.blue) }
}

/** What the map is on: the terminals near the rider, the trip, every terminal, or a dot of many. */
private enum class Shows { Near, Trip, All, Closer }

/** Flow: docs/flows/terminal-picker.md#open-the-map */
@Composable
private fun MapPane(
    trip: PickerTrip,
    place: PickerPlace,
    map: PickerMap,
    tapped: List<String>,
    onTap: (List<String>) -> Unit,
    onFail: () -> Unit,
    modifier: Modifier,
) {
    val all = trip.all.map { it.id }
    val near = place.close
    var shows by remember(trip.stop) {
        mutableStateOf(
            when {
                !trip.leaving && trip.from != null -> Shows.Trip
                near.isNotEmpty() -> Shows.Near
                else -> Shows.All
            },
        )
    }
    var closer by remember(trip.stop) { mutableStateOf(emptyList<String>()) }
    var turn by remember(trip.stop) { mutableIntStateOf(0) }
    val look =
        when (shows) {
            Shows.Near -> TerminalMapLook(near, you = true, turn)
            Shows.Trip -> TerminalMapLook(pickerOpening(emptyList(), trip.from, trip.reached.map { it.id }, all), turn = turn)
            Shows.All -> TerminalMapLook(all, turn = turn)
            Shows.Closer -> TerminalMapLook(closer, turn = turn)
        }
    val ui = remember(trip.stop, trip.snapshot, trip.current, tapped, map.points, map.you, near) { mapUi(trip, tapped, near, map) }
    // The list beside it has every terminal: TalkBack skips the map and its button.
    Box(modifier.clearAndSetSemantics {}) {
        map.draw(
            ui,
            look,
            TerminalMapEvents(
                onTap = onTap,
                onCloser = {
                    closer = it
                    shows = Shows.Closer
                    turn++
                },
                onFail = onFail,
            ),
            Modifier.fillMaxSize(),
        )
        if (shows != Shows.All || near.isNotEmpty()) {
            Box(
                Modifier
                    .align(Alignment.BottomStart)
                    .padding(12.dp)
                    .heightIn(min = Space.target)
                    .background(WB.colors.bg, WB.shapes.circle)
                    .focusProperties { canFocus = false }
                    .clickable { shows = if (shows == Shows.All) Shows.Near else Shows.All }
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    tr(trip.lang, if (shows == Shows.All) "picker.nearMe" else "picker.wholeBay"),
                    style = WB.type.note,
                    color = WB.colors.blue,
                )
            }
        }
        Text(
            TravelAttribution.TEXT,
            Modifier
                .align(Alignment.BottomEnd)
                .background(WB.colors.bg.copy(alpha = CREDIT_GROUND))
                .padding(horizontal = 6.dp, vertical = 2.dp),
            style = WB.type.footnote,
            color = WB.colors.ink2,
        )
    }
}

private const val CREDIT_GROUND = 0.7f

/** Where room runs out, the names that matter most are placed first. */
private fun rank(
    trip: PickerTrip,
    id: String,
    selected: String?,
    near: List<String>,
) = listOf(
    id == selected,
    !trip.leaving && id == trip.from,
    trip.reached.any { it.id == id } && id in near,
    trip.reached.any { it.id == id },
    true,
).indexOf(true)

private fun mapUi(
    trip: PickerTrip,
    tapped: List<String>,
    near: List<String>,
    map: PickerMap,
): TerminalMapUi {
    val reached = trip.reached.map { it.id }.toSet()
    // One no ferry goes to has a card, and the terminal in use is the selected one.
    val selected = tapped.firstOrNull { it in reached } ?: trip.at
    val ids = trip.snapshot::destinationsFrom
    val lines =
        when {
            trip.leaving -> selected?.let { s -> ids(s).map { s to it.id } }
            else -> trip.from?.let { f -> reached.map { f to it } }
        }
    return TerminalMapUi(
        dots =
            (trip.all + trip.reached)
                .distinctBy { it.id } // Ferries only arrive at some.
                .mapNotNull { t ->
                    map.points[t.id]?.let { (lat, lon) -> TerminalDot(t.id, lat, lon, t.shortName, t.id in reached) }
                }.sortedBy { rank(trip, it.id, selected, near) },
        selected = selected,
        from = trip.from.takeIf { !trip.leaving },
        lines = lines.orEmpty(),
        you = map.you,
    )
}

/** The terminals at a tapped dot, each with its button. Not for the one already picked. */
@Composable
private fun TappedCard(
    trip: PickerTrip,
    ids: List<String>,
    most: Dp,
    onPick: (String) -> Unit,
) {
    if (ids.isEmpty() || ids == listOf(trip.at)) return
    Column(
        Modifier
            .fillMaxWidth()
            .heightIn(max = most)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = Space.gutter, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        ids.mapNotNull { trip.snapshot.terminal(it) }.forEach { t ->
            val open = trip.reached.any { it.id == t.id }
            val sub =
                when {
                    trip.leaving -> trip.goes(t.id)
                    open || t.id == trip.from -> ""
                    else -> tr(trip.lang, "picker.noFerry", "name" to trip.name(trip.from))
                }
            Column {
                Text(t.name, Modifier.semantics { heading() }, style = WB.type.stopName, color = WB.colors.ink)
                if (sub.isNotEmpty()) Text(sub, style = WB.type.zoneNote, color = WB.colors.ink2)
            }
            if (open) PrimaryButton(tr(trip.lang, if (trip.leaving) "picker.leaveHere" else "picker.goHere"), { onPick(t.id) })
        }
    }
    Hairline()
}

/** Flow: docs/flows/terminal-picker.md#list-the-terminals */
@Composable
private fun PickerList(
    trip: PickerTrip,
    place: PickerPlace,
    ferries: YourFerriesUi?,
    actions: PickerActions,
) {
    val scroll = rememberScrollState()
    LaunchedEffect(trip.stop) { scroll.scrollTo(0) }
    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(scroll)
            .padding(horizontal = Space.gutter)
            .navigationBarsPadding()
            .padding(top = 4.dp, bottom = 24.dp)
            .selectableGroup(),
    ) {
        if (!trip.leaving) {
            PickerHeading(tr(trip.lang, "picker.fromHere", "name" to trip.name(trip.from)))
            pickerSections(trip.reached.map { it.id }, emptyList()).flatMap { it.ids }.forEach { id ->
                PickerRow(trip.snapshot.terminal(id)?.name ?: id, null, id == trip.at) { actions.onPick(id) }
            }
            return@Column
        }
        if (ferries != null) {
            YourFerriesSection(ferries)
            PickerHeading(tr(trip.lang, "picker.from"))
        }
        val closest = actions.onClosest != null && place.automatic && place.on
        actions.onClosest?.let { PickerRow(stringResource(R.string.trip_closest), place.value, closest, it) }
        pickerSections(trip.all.map { it.id }, place.near.map { it.id }).forEach { section ->
            PickerHeading(
                if (section.area == PickerArea.Near) {
                    stringResource(R.string.trip_near_you)
                } else {
                    tr(trip.lang, "picker.area.${section.area.wire}")
                },
            )
            section.ids.forEach { id ->
                PickerRow(trip.snapshot.terminal(id)?.name ?: id, trip.goes(id), id == trip.at && !closest) { actions.onPick(id) }
            }
        }
    }
}

@Composable
private fun PickerHeading(text: String) = Label(text, Modifier.padding(top = 18.dp, bottom = 4.dp).semantics { heading() })

/**
 * A tap on the current terminal keeps it, so every row stays an action for
 * TalkBack. Compose drops the click action from a node marked `selected`, so
 * the state is said in words instead.
 */
@Composable
private fun PickerRow(
    name: String,
    sub: String?,
    selected: Boolean,
    onPick: () -> Unit,
) {
    val state = stringResource(if (selected) R.string.state_selected else R.string.state_not_selected)
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .clickable(role = Role.RadioButton, onClickLabel = stringResource(R.string.pick_terminal), onClick = onPick)
            .semantics { stateDescription = state }
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RadioButton(
            selected = selected,
            onClick = null,
            colors = RadioButtonDefaults.colors(selectedColor = WB.colors.blue, unselectedColor = WB.colors.ink2),
        )
        Column(Modifier.padding(start = 12.dp)) {
            Text(name, style = WB.type.body, color = WB.colors.ink)
            if (!sub.isNullOrEmpty()) Text(sub, style = WB.type.zoneNote, color = WB.colors.ink2)
        }
    }
    Hairline()
}
