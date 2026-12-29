// The two sheets of docs/design/arrive-by.md "The sheets": `Leaving from`,
// where each tap counts at once, and `Arrive by`, a draft until `Done` with
// the answer in a box while the rider chooses.
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.trips.PlaceChoice
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.ToChoice
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.ArriveBy
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.arriveByLabel
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.computeArriving
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.tr
import java.time.Instant
import java.time.ZoneId

enum class EndsSheet { LeavingFrom, ArriveBy }

/** What a sheet reads: the main screen it opened over, and what is set. */
data class EndsSheetUi(
    val main: MainUiState,
    val set: EndsInputs,
    val pace: String,
    /** The time learned from the rider's trips from the TO terminal, for `Your usual time`. */
    val usual: Int?,
    val now: Instant,
    val clock: ClockFormat,
    val deviceZone: String,
    /** This device has location, so `Where you are now` can be offered. */
    val canLocate: Boolean = false,
    val online: Boolean = true,
) {
    val fromId: String get() =
        main.route
            ?.from
            ?.id
            .orEmpty()
    val toId: String get() =
        main.route
            ?.to
            ?.id
            .orEmpty()

    fun terminal(leg: PlaceLeg): String = if (leg == PlaceLeg.To) fromId else toId

    fun likely(
        place: SavedPlace,
        leg: PlaceLeg,
    ): GettingThere = likelyMode(place, terminal(leg), leg, set.tableAt(terminal(leg)), pace)

    override fun toString(): String = "EndsSheetUi(redacted)"
}

data class EndsSheetActions(
    val onHere: () -> Unit = {},
    val onLeave: (FromChoice) -> Unit = {},
    /** The way from where they are now. */
    val onWay: (GettingThere) -> Unit = {},
    val onOwnTime: (Int) -> Unit = {},
    val onSave: (SavedPlace) -> Unit = {},
    val onRemove: (String) -> Unit = {},
    val onArrive: (Instant, ToChoice) -> Unit = { _, _ -> },
    val onDismiss: () -> Unit = {},
)

/** The pin screen, over a sheet: the end it is for, what to do with the place, and how to leave it. */
typealias PinScreenSlot = @Composable (leg: PlaceLeg, onUse: (SavedPlace, GettingThere) -> Unit, onBack: () -> Unit) -> Unit

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EndsSheetHost(
    sheet: EndsSheet,
    ui: EndsSheetUi,
    actions: EndsSheetActions,
    pin: PinScreenSlot,
) {
    ModalBottomSheet(
        onDismissRequest = actions.onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = WB.colors.bg,
        contentColor = WB.colors.ink,
        // As in the reminder sheet: drawn without its own TalkBack node, so focus lands on the title.
        dragHandle = null,
    ) {
        Box(Modifier.fillMaxWidth().padding(top = 16.dp, bottom = 8.dp).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
            Box(Modifier.size(width = 32.dp, height = 4.dp).background(WB.colors.control, WB.shapes.circle))
        }
        when (sheet) {
            EndsSheet.LeavingFrom -> LeavingFromContent(ui, actions, pin)
            EndsSheet.ArriveBy -> ArriveByContent(ui, actions, pin)
        }
    }
}

@Composable
internal fun LeavingFromContent(
    ui: EndsSheetUi,
    actions: EndsSheetActions,
    pin: PinScreenSlot = { _, _, _ -> },
) {
    val lang = rememberEngineLanguage()
    var pinning by rememberSaveable { mutableStateOf(false) }
    val from = ui.main.ends?.from ?: FromEnd.Unset
    val chosen = from as? FromEnd.Place

    fun choose(
        place: SavedPlace,
        mode: GettingThere = ui.likely(place, PlaceLeg.To),
        minutes: Int? = null,
    ) = actions.onLeave(FromChoice.Place(PlaceChoice(place.id, mode, minutes)))

    SheetFrame(tr(lang, "ends.from"), actions.onDismiss) {
        Card {
            val here = ui.canLocate
            PinRow(
                ui,
                divided =
                    here ||
                        ui.set.ends.places
                            .isNotEmpty(),
            ) { pinning = true }
            if (here) {
                ChoiceRow(
                    tr(lang, "ends.here"),
                    tr(lang, "ends.hereTurnsOn").takeIf { ui.main.locationOff },
                    WhenBoatIcons.Heading,
                    from == FromEnd.Here,
                    actions.onHere,
                    Modifier.testTag("ends-here"),
                )
                if (ui.set.ends.places
                        .isNotEmpty()
                ) {
                    RowRule()
                }
            }
            Places(ui, PlaceLeg.To, chosen?.place?.id, chosen?.let { it.minutes to it.mode }, actions.onRemove) { choose(it) }
        }
        Header(tr(lang, "ends.gettingThere"))
        Card {
            if (chosen != null) {
                TravelModeRow(chosen.mode, { choose(chosen.place, it) }, Modifier.padding(top = 8.dp))
                if (chosen.minutes == null) Question(tr(lang, "ends.howLongTo", "place" to chosen.place.label(lang)))
            } else if (!ui.main.locationOff && ui.main.gettingThere != null && from != FromEnd.Unset) {
                TravelModeRow(ui.main.gettingThere, actions.onWay, Modifier.padding(top = 8.dp))
            }
            val own =
                when {
                    from is FromEnd.Own -> from.minutes
                    chosen?.mode == GettingThere.Other -> chosen.minutes
                    else -> null
                }
            MinuteChips(own) { n -> if (chosen != null) choose(chosen.place, GettingThere.Other, n) else actions.onOwnTime(n) }
        }
    }
    if (pinning) {
        pin(
            PlaceLeg.To,
            { place, mode ->
                actions.onSave(place)
                choose(place, mode)
                pinning = false
            },
            { pinning = false },
        )
    }
}

/** The draft survives a rotation. */
@Suppress("MagicNumber") // The parts' places in the list, as `save` puts them.
private val ChoiceSaver =
    listSaver<ToChoice, Any?>(
        save = {
            when (it) {
                is ToChoice.Place -> listOf("place", it.choice.place, it.choice.mode.wire, it.choice.minutes)
                is ToChoice.Minutes -> listOf("minutes", it.minutes)
                ToChoice.Usual -> listOf("usual")
                ToChoice.Terminal -> listOf("terminal")
            }
        },
        restore = { parts ->
            when (parts[0]) {
                "place" -> {
                    val mode = GettingThere.entries.first { it.wire == parts[2] }
                    ToChoice.Place(PlaceChoice(parts[1] as String, mode, parts[3] as Int?))
                }

                "minutes" -> {
                    ToChoice.Minutes(parts[1] as Int)
                }

                "usual" -> {
                    ToChoice.Usual
                }

                else -> {
                    ToChoice.Terminal
                }
            }
        },
    )

@Composable
internal fun ArriveByContent(
    ui: EndsSheetUi,
    actions: EndsSheetActions,
    pin: PinScreenSlot = { _, _, _ -> },
) {
    val lang = rememberEngineLanguage()
    var pinning by rememberSaveable { mutableStateOf(false) }
    var draft by rememberSaveable(stateSaver = ChoiceSaver) { mutableStateOf(ui.set.ends.goingTo(ui.toId, ui.usual)) }
    // A place removed while it was the draft's leaves the terminal.
    val choice = draft.takeUnless { it is ToChoice.Place && ui.set.ends.place(it.choice.place) == null } ?: ToChoice.Terminal
    var atMillis by rememberSaveable {
        mutableLongStateOf(
            (
                ui.main.ends
                    ?.time
                    ?.at ?: TripEnds.firstTime(ui.now)
            ).toEpochMilli(),
        )
    }
    val at = Instant.ofEpochMilli(atMillis)
    val end = ui.set.toEnd(choice, ui.toId, ui.pace, ui.usual)
    val chosen = end as? ToEnd.Place

    fun choose(
        place: SavedPlace,
        mode: GettingThere = ui.likely(place, PlaceLeg.After),
        // Minutes picked in this draft count before the saved ones.
        minutes: Int? =
            (choice as? ToChoice.Place)?.choice?.takeIf { it.place == place.id }?.minutes
                ?: ui.set.ends.ownMinutes(place.id, ui.toId, PlaceLeg.After),
    ) {
        draft = ToChoice.Place(PlaceChoice(place.id, mode, minutes))
    }

    SheetFrame(
        tr(lang, "ends.by"),
        onDone = {
            actions.onArrive(at, choice)
            actions.onDismiss()
        },
        // A place with no minutes: there is no boat to find yet.
        canFinish = end.minutes != null,
        onCancel = actions.onDismiss,
    ) {
        Header(tr(lang, "ends.thereBy"))
        Card {
            BeThereBy(ui, at) { atMillis = it.toEpochMilli() }
            RowRule()
            Preview(ui, at, end.minutes) { atMillis = it.toEpochMilli() }
        }
        Header(tr(lang, "ends.goingTo"))
        Card {
            PinRow(ui, divided = true) { pinning = true }
            Places(ui, PlaceLeg.After, chosen?.place?.id, chosen?.let { it.found to it.mode }, actions.onRemove) { choose(it) }
            if (ui.set.ends.places
                    .isNotEmpty()
            ) {
                RowRule()
            }
            ui.usual?.let {
                ChoiceRow(tr(lang, "ends.usual"), tr(lang, "ends.usualFrom", "n" to it), WhenBoatIcons.Clock, choice == ToChoice.Usual, {
                    draft = ToChoice.Usual
                })
                RowRule()
            }
            ChoiceRow(
                tr(lang, "ends.terminal"),
                tr(lang, "ends.noTime"),
                WhenBoatIcons.Ferry,
                choice == ToChoice.Terminal,
                { draft = ToChoice.Terminal },
                Modifier.testTag("ends-terminal"),
            )
        }
        Header(tr(lang, "ends.afterFerry"))
        Card {
            if (chosen != null) {
                TravelModeRow(chosen.mode, { choose(chosen.place, it) }, Modifier.padding(top = 8.dp))
                if (chosen.found == null) Question(tr(lang, "ends.howLongAfter", "place" to chosen.place.label(lang)))
            }
            val own =
                when {
                    end is ToEnd.Own -> end.own
                    chosen?.mode == GettingThere.Other -> chosen.found
                    else -> null
                }
            MinuteChips(own) { n -> if (chosen != null) choose(chosen.place, GettingThere.Other, n) else draft = ToChoice.Minutes(n) }
        }
    }
    if (pinning) {
        pin(
            PlaceLeg.After,
            { place, mode ->
                actions.onSave(place)
                choose(place, mode, null)
                pinning = false
            },
            { pinning = false },
        )
    }
}

/** How far − and + move the time. */
private const val STEP_MINUTES = 15

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BeThereBy(
    ui: EndsSheetUi,
    at: Instant,
    onChange: (Instant) -> Unit,
) {
    val lang = rememberEngineLanguage()
    val zone = ui.main.board?.timeZone ?: return
    var picking by rememberSaveable { mutableStateOf(false) }
    val time = fullTime(at, zone, ui.clock, lang)

    fun step(minutes: Int) = onChange(TripEnds.step(at, minutes, ui.now, zone))
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        CircleButton(WhenBoatIcons.Minus, tr(lang, "ends.earlier"), { step(-STEP_MINUTES) }, filled = false, state = time)
        Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
            TextLink(
                time.keepNumbersWhole(),
                { picking = true },
                Modifier
                    .testTag("ends-time")
                    .semantics { contentDescription = "${tr(lang, "ends.thereBy")}, $time" },
                style = WB.type.detail,
                inset = 12.dp,
            )
        }
        CircleButton(WhenBoatIcons.Plus, tr(lang, "ends.later"), { step(STEP_MINUTES) }, filled = false, state = time)
    }
    // The day, when it isn't today.
    val day = at.atZone(ZoneId.of(zone)).toLocalDate()
    if (day != ui.now.atZone(ZoneId.of(zone)).toLocalDate()) {
        val by = arriveByLabel(at, ui.now, zone, ui.clock, lang)
        Text(
            by.text,
            Modifier.padding(bottom = 8.dp).semantics { contentDescription = by.spoken },
            style = WB.type.zoneNote,
            color = WB.colors.ink2,
        )
    }
    if (picking) {
        val local = at.atZone(ZoneId.of(zone))
        val state = rememberTimePickerState(local.hour, local.minute, is24Hour = ui.clock == ClockFormat.H24)
        AlertDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton({
                    picking = false
                    val picked = local.withHour(state.hour).withMinute(state.minute).toInstant()
                    onChange(TripEnds.step(picked, 0, ui.now, zone))
                }) { Text(stringResource(R.string.ok)) }
            },
            dismissButton = { TextButton({ picking = false }) { Text(stringResource(R.string.cancel)) } },
            title = { Text(tr(lang, "ends.thereBy")) },
            text = { TimePicker(state) },
            containerColor = WB.colors.bg,
        )
    }
}

/** The boat for the time while it is being chosen. */
@Composable
private fun Preview(
    ui: EndsSheetUi,
    at: Instant,
    minutes: Int?,
    onUse: (Instant) -> Unit,
) {
    val lang = rememberEngineLanguage()
    val board = ui.main.board
    val plan = ui.main.route?.plan
    if (board == null || plan == null) return
    Column(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 14.dp)
            .testTag("ends-preview")
            .semantics { liveRegion = LiveRegionMode.Polite },
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (minutes == null) {
            Text(tr(lang, "ends.pickMinutes"), style = WB.type.next, color = WB.colors.ink)
            return@Column
        }
        val by = ArriveBy(at, ui.now, minutes)
        val found = computeArriving(board, ui.now, plan, by, ui.deviceZone, ui.clock, here = ui.main.here, lang = lang)
        val arrive = found.arrive
        val problem = arrive?.problem
        val there = arrive?.there
        if (problem != null) {
            Text(problem.title.text.forWrapping(), said(problem.title.spoken), style = WB.type.link, color = WB.colors.ink)
            problem.soonest?.let { Text(it.text.forWrapping(), said(it.spoken), style = WB.type.next, color = WB.colors.ink2) }
            arrive.thereAt?.let { soonest ->
                val time = clockTime(soonest, board.timeZone, ui.clock)
                val heard = tr(lang, "ends.useTime", "time" to fullTime(soonest, board.timeZone, ui.clock, lang))
                TextLink(
                    tr(lang, "ends.useTime", "time" to time),
                    { onUse(soonest) },
                    Modifier.testTag("ends-use-time").then(said(heard)),
                    WB.type.remind,
                )
            }
        } else if (there != null) {
            Text(
                found.answer.text.detail
                    .forWrapping(),
                said(found.answer.spoken),
                style = WB.type.link,
                color = WB.colors.ink,
            )
            Text(there.text.forWrapping(), said(there.spoken), style = WB.type.next, color = WB.colors.ink2)
        }
    }
}

// Rows

private val CARD_SIDES = 16.dp
private val ROW_ICON = 24.dp
private val ICON_TO_TEXT = 12.dp

/** The title with its buttons, over the scrolling rest. */
@Composable
private fun SheetFrame(
    title: String,
    onDone: () -> Unit,
    canFinish: Boolean = true,
    onCancel: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val lang = rememberEngineLanguage()
    Column(Modifier.fillMaxWidth().padding(horizontal = Space.gutter)) {
        Row(Modifier.fillMaxWidth().padding(bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(title, Modifier.weight(1f).semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
            if (onCancel != null) TextLink(stringResource(R.string.cancel), onCancel, color = WB.colors.ink2, inset = 12.dp)
            Box(
                Modifier
                    .heightIn(min = Space.target)
                    .clickable(enabled = canFinish, role = Role.Button, onClick = onDone)
                    .padding(start = 12.dp)
                    .testTag("ends-done"),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    tr(lang, "ends.done"),
                    Modifier.alpha(if (canFinish) 1f else GREYED),
                    style = WB.type.link,
                    color = if (canFinish) WB.colors.blue else WB.colors.ink2,
                )
            }
        }
        Column(
            Modifier.verticalScroll(rememberScrollState()).navigationBarsPadding().padding(bottom = 24.dp),
            content = content,
        )
    }
}

@Composable
private fun Header(text: String) =
    Text(
        text,
        Modifier.padding(start = CARD_SIDES, top = 20.dp, bottom = 8.dp).semantics { heading() },
        style = WB.type.remind,
        color = WB.colors.ink2,
    )

@Composable
private fun Card(content: @Composable ColumnScope.() -> Unit) =
    Column(
        Modifier
            .fillMaxWidth()
            .clip(WB.shapes.panel)
            .background(WB.colors.panel)
            .padding(horizontal = CARD_SIDES, vertical = 4.dp),
        content = content,
    )

@Composable
private fun RowRule() = Hairline(Modifier.padding(start = ROW_ICON + ICON_TO_TEXT))

/** `Drop a pin on the map`, or why it can't be done now. Nothing once every place is taken. */
@Composable
private fun PinRow(
    ui: EndsSheetUi,
    divided: Boolean,
    onPin: () -> Unit,
) {
    val lang = rememberEngineLanguage()
    when {
        !ui.online -> {
            Text(
                tr(lang, "ends.offline"),
                Modifier.padding(vertical = 14.dp).testTag("ends-offline"),
                style = WB.type.next,
                color = WB.colors.ink2,
            )
        }

        ui.set.ends.isFull -> {
            return
        }

        else -> {
            ChoiceRow(tr(lang, "ends.dropPin"), null, WhenBoatIcons.Map, null, onPin, Modifier.testTag("ends-drop-pin"))
        }
    }
    if (divided) RowRule()
}

/** The saved places, each with the minutes in use for it, else the likely ones, and its remove button. */
@Composable
private fun Places(
    ui: EndsSheetUi,
    leg: PlaceLeg,
    chosen: String?,
    inUse: Pair<Int?, GettingThere>?,
    onRemove: (String) -> Unit,
    onChoose: (SavedPlace) -> Unit,
) {
    val lang = rememberEngineLanguage()
    val terminal = ui.terminal(leg)
    ui.set.ends.places.forEachIndexed { i, place ->
        if (i > 0) RowRule()
        val name = place.label(lang)
        val time =
            inUse?.takeIf { chosen == place.id && it.first != null }?.let { PlaceTime(it.second, it.first) }
                ?: placeTime(
                    PlaceChoice(place.id, ui.likely(place, leg), ui.set.ends.ownMinutes(place.id, terminal, leg)),
                    place,
                    terminal,
                    leg,
                    ui.set.tableAt(terminal),
                    ui.pace,
                )
        Row(verticalAlignment = Alignment.CenterVertically) {
            ChoiceRow(
                name,
                time.minutes?.let { EndsText.minutes(it, time.mode, leg, lang) } ?: tr(lang, "ends.setMinutes"),
                WhenBoatIcons.PinFilled,
                chosen == place.id,
                { onChoose(place) },
                Modifier.weight(1f).testTag("place-$name"),
            )
            IconButton({ onRemove(place.id) }, Modifier.size(Space.target)) {
                Icon(
                    WhenBoatIcons.Trash,
                    contentDescription = tr(lang, "ends.remove", "place" to name),
                    tint = WB.colors.ink2,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

/** [selected] null: a button, not one of the choices. */
@Composable
private fun ChoiceRow(
    title: String,
    detail: String?,
    icon: ImageVector,
    selected: Boolean?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val lang = rememberEngineLanguage()
    val act =
        if (selected == null) {
            Modifier.clickable(role = Role.Button, onClick = onClick)
        } else {
            Modifier.selectable(selected, role = Role.RadioButton, onClick = onClick)
        }
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .then(act)
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.size(ROW_ICON))
        Column(Modifier.weight(1f).padding(start = ICON_TO_TEXT), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = WB.type.body, color = WB.colors.ink)
            detail?.let {
                Text(
                    it.forWrapping(),
                    Modifier.semantics { contentDescription = EndsText.heard(it, lang) },
                    style = WB.type.zoneNote,
                    color = WB.colors.ink2,
                )
            }
        }
        if (selected == true) {
            Icon(WhenBoatIcons.Check, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.size(22.dp))
        } else {
            Spacer(Modifier.width(22.dp))
        }
    }
}

/** `How long from the ferry to Work?` */
@Composable
private fun Question(text: String) = Text(text, Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)

private const val CHIP_COLUMNS = 4
private const val CHIP_COLUMNS_LARGE = 2
private val CHIP_GAP = 8.dp
private val CHIP = RoundedCornerShape(percent = 50)

/** Typical minutes from 5 to 90, and the rider's own number when it is another. */
@Composable
private fun MinuteChips(
    selected: Int?,
    onChoose: (Int) -> Unit,
) {
    val lang = rememberEngineLanguage()
    val columns = if (LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE) CHIP_COLUMNS_LARGE else CHIP_COLUMNS
    val all = (TripEnds.MINUTE_CHOICES + listOfNotNull(selected)).distinct().sorted()
    Column(Modifier.padding(vertical = 12.dp).selectableGroup(), verticalArrangement = Arrangement.spacedBy(CHIP_GAP)) {
        all.chunked(columns).forEach { line ->
            Row(horizontalArrangement = Arrangement.spacedBy(CHIP_GAP)) {
                line.forEach { n ->
                    val on = n == selected
                    Box(
                        Modifier
                            .weight(1f)
                            .heightIn(min = Space.target)
                            .clip(CHIP)
                            .background(if (on) WB.colors.blue else WB.colors.bg)
                            .selectable(on, role = Role.RadioButton) { onChoose(n) }
                            .semantics { contentDescription = tr(lang, "arrive.spoken.min", "n" to n) }
                            .testTag("minutes-$n"),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            stringResource(R.string.minutes_short, n),
                            style = WB.type.note,
                            color = if (on) WB.colors.bg else WB.colors.ink,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
                repeat(columns - line.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

/** The words TalkBack reads: times with their day period. */
private fun said(spoken: String) = Modifier.semantics { contentDescription = spoken }
