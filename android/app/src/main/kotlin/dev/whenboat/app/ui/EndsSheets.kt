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
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import dev.whenboat.core.engine.Arriving
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.arriveByLabel
import dev.whenboat.core.engine.computeArriving
import dev.whenboat.core.engine.firstTime
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.nextTimeOfDay
import dev.whenboat.core.engine.said
import dev.whenboat.core.engine.stepTime
import dev.whenboat.core.engine.tr
import dev.whenboat.core.engine.useInstead
import dev.whenboat.core.engine.useLabel
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant
import java.time.ZoneId

enum class EndsSheet {
    LeavingFrom,

    /** `Leaving from`, opened on `Custom time` with the minutes in view. */
    CustomTime,
    ArriveBy,
}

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
    /** This device has location, so `Current location` can be offered. */
    val canLocate: Boolean = false,
    val online: Boolean = true,
    /** The pin's map has the address field. */
    val searches: Boolean = false,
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

    /** The answer for a time to be there by; null with no timetable. */
    fun arriving(
        at: Instant,
        minutes: Int,
        lang: String = "en",
    ): Arriving? =
        trip { board, plan ->
            computeArriving(board, now, plan, ArriveBy(at, now, minutes), deviceZone, clock, here = main.here, lang = lang)
        }

    /** The time to offer when [at] can't be met. */
    fun instead(
        at: Instant,
        minutes: Int,
    ): Instant? = trip { board, plan -> useInstead(board, now, plan, ArriveBy(at, now, minutes), deviceZone, main.here) }

    /** The time the sheet starts at before the rider sets one. */
    fun startTime(minutes: Int?): Instant = trip { board, plan -> firstTime(board, now, plan, minutes ?: 0, deviceZone, main.here) } ?: now

    /** [answer] for the trip on screen; null with no timetable. */
    private fun <T> trip(answer: (DepartureBoard, Plan) -> T): T? {
        val board = main.board
        val plan = main.route?.plan
        return if (board != null && plan != null) answer(board, plan) else null
    }

    fun terminal(leg: PlaceLeg): String = if (leg == PlaceLeg.To) fromId else toId

    fun likely(
        place: SavedPlace,
        leg: PlaceLeg,
    ): GettingThere =
        likelyMode(place, terminal(leg), leg, set.tableAt(terminal(leg)), pace).takeUnless { it == GettingThere.Other } ?: GettingThere.Walk

    /**
     * The way a sheet opens with when no place, location or minutes are in
     * use: a walk where a saved place is a short one, else their likely way.
     */
    fun likely(leg: PlaceLeg): GettingThere? {
        val ways =
            set.ends.places
                .map { likelyMode(it, terminal(leg), leg, set.tableAt(terminal(leg)), pace) }
                .filter { it != GettingThere.Other }
        return ways.find { it == GettingThere.Walk } ?: ways.firstOrNull()
    }

    /** The way for a place the rider chooses: one they didn't pick themselves gives way where it has no time. */
    fun wayFor(
        place: SavedPlace,
        way: GettingThere,
        picked: Boolean,
        leg: PlaceLeg,
    ): GettingThere {
        if (picked || way == GettingThere.Other) return way
        return if (hasTime(place, way, leg)) way else likely(place, leg)
    }

    /** An estimate, not the rider's own minutes. */
    private fun hasTime(
        place: SavedPlace,
        way: GettingThere,
        leg: PlaceLeg,
    ): Boolean = placeTime(PlaceChoice(place.id, way), place, terminal(leg), leg, set.tableAt(terminal(leg)), pace).minutes != null

    /** The words for a place its [way] has no time for: `Too far to walk` where another way has one. */
    fun noTime(
        place: SavedPlace,
        way: GettingThere,
        leg: PlaceLeg,
    ): String {
        val tooFar = way == GettingThere.Walk && listOf(GettingThere.Bike, GettingThere.Drive).any { hasTime(place, it, leg) }
        return if (tooFar) "ends.tooFar" else "ends.setMinutes"
    }

    /** A place by the [way] at the top; under `Custom time`, by the rider's minutes for it, else its likely way. */
    fun by(
        way: GettingThere,
        place: SavedPlace,
        leg: PlaceLeg,
    ): PlaceChoice {
        val own = set.ends.ownMinutes(place.id, terminal(leg), leg)
        return when {
            way != GettingThere.Other -> PlaceChoice(place.id, way, own)
            own != null -> PlaceChoice(place.id, GettingThere.Other, own)
            else -> PlaceChoice(place.id, likely(place, leg))
        }
    }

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

/** The pin screen, over a sheet: the end it is for, the way and place chosen there, what to do with its place, and how to leave it. */
typealias PinScreenSlot =
    @Composable (
        leg: PlaceLeg,
        way: GettingThere?,
        inUse: SavedPlace?,
        onUse: (SavedPlace, GettingThere) -> Unit,
        onBack: () -> Unit,
    ) -> Unit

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
            EndsSheet.LeavingFrom -> LeavingFromContent(ui, actions, pin = pin)
            EndsSheet.CustomTime -> LeavingFromContent(ui, actions, opensOn = GettingThere.Other, pin)
            EndsSheet.ArriveBy -> ArriveByContent(ui, actions, pin)
        }
    }
}

@Composable
internal fun LeavingFromContent(
    ui: EndsSheetUi,
    actions: EndsSheetActions,
    /** The way the rider has just asked for: shown at the top, and nothing chosen by it. */
    opensOn: GettingThere? = null,
    pin: PinScreenSlot = { _, _, _, _, _ -> },
) {
    val lang = rememberEngineLanguage()
    var pinning by rememberSaveable { mutableStateOf(false) }
    val from = ui.main.ends?.from ?: FromEnd.Unset
    val chosen = from as? FromEnd.Place
    val setting = ui.main.gettingThere.takeUnless { it == GettingThere.Other } ?: GettingThere.Walk
    // Null until they pick one: the way in use, else a likely one.
    var picked by rememberSaveable { mutableStateOf(opensOn) }
    val way =
        picked ?: when (from) {
            is FromEnd.Place -> from.mode
            is FromEnd.Own -> GettingThere.Other
            FromEnd.Here -> setting
            FromEnd.Unset, is FromEnd.Usual -> ui.likely(PlaceLeg.To) ?: setting
        }

    fun choose(
        place: SavedPlace,
        by: GettingThere,
        saved: EndsSheetUi = ui,
    ) {
        val choice = saved.by(by, place, PlaceLeg.To)
        // The minutes kept for a place are found again when its way has none.
        actions.onLeave(FromChoice.Place(if (choice.mode == GettingThere.Other) choice else choice.copy(minutes = null)))
    }

    fun chooseWay(to: GettingThere) {
        picked = to
        when {
            // Their own minutes take over once they pick some.
            to == GettingThere.Other -> Unit

            chosen != null -> choose(chosen.place, to)

            from != FromEnd.Unset && !ui.main.locationOff -> actions.onWay(to)
        }
    }

    SheetFrame(tr(lang, "ends.from"), actions.onDismiss) {
        Header(tr(lang, "ends.wayTo"))
        Card {
            TravelModeRow(way, ::chooseWay, labelled = true)
            // Their own minutes: asked for, in use, or the only ones there can be.
            val timesPlace = chosen != null && (chosen.mode == GettingThere.Other || chosen.minutes == null)
            if (way == GettingThere.Other || timesPlace) {
                val own =
                    when {
                        from is FromEnd.Own -> from.minutes
                        chosen?.mode == GettingThere.Other -> chosen.minutes
                        else -> null
                    }
                OwnMinutes(
                    chosen?.let { tr(lang, "ends.howLongTo", "place" to it.place.label(lang)) } ?: tr(lang, "ends.ownTo"),
                    own,
                ) { n ->
                    if (chosen != null) {
                        actions.onLeave(FromChoice.Place(PlaceChoice(chosen.place.id, GettingThere.Other, n)))
                    } else {
                        actions.onOwnTime(n)
                    }
                }
            }
        }
        Header(tr(lang, "ends.whereFrom"))
        Card {
            val places = ui.set.ends.places
            if (ui.canLocate) {
                ChoiceRow(
                    tr(lang, "ends.here"),
                    tr(lang, "ends.hereTurnsOn").takeIf { ui.main.locationOff },
                    from == FromEnd.Here,
                    {
                        if (way == GettingThere.Other) picked = null else actions.onWay(way)
                        actions.onHere()
                    },
                    Modifier.testTag("ends-here"),
                )
                if (places.isNotEmpty()) RowRule()
            }
            Places(ui, PlaceLeg.To, way, chosen?.place?.id, chosen?.let { it.minutes to it.mode }, actions.onRemove) {
                // Asked for or in use, their own minutes stay on top; another way follows the place.
                if (way == GettingThere.Other) picked = way
                choose(it, ui.wayFor(it, way, picked != null, PlaceLeg.To))
            }
            PinRow(ui, divided = ui.canLocate || places.isNotEmpty()) { pinning = true }
        }
    }
    if (pinning) {
        pin(
            PlaceLeg.To,
            way.takeUnless { it == GettingThere.Other },
            chosen?.place,
            { pinned, mode ->
                val place = ui.set.ends.stored(pinned)
                actions.onSave(place)
                picked = mode
                choose(place, mode, ui.copy(set = ui.set.saving(place)))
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
    pin: PinScreenSlot = { _, _, _, _, _ -> },
) {
    val lang = rememberEngineLanguage()
    // Another destination came on screen: the time and the place in the sheet were for the other one.
    val opened = rememberSaveable { ui.toId }
    LaunchedEffect(ui.toId) { if (ui.toId != opened) actions.onDismiss() }
    var pinning by rememberSaveable { mutableStateOf(false) }
    var draft by rememberSaveable(stateSaver = ChoiceSaver) { mutableStateOf(ui.set.goingTo(ui.toId, ui.pace, ui.usual)) }
    // A place removed while it was the draft's leaves the terminal.
    val choice = draft.takeUnless { it is ToChoice.Place && ui.set.ends.place(it.choice.place) == null } ?: ToChoice.Terminal
    val end = ui.set.toEnd(choice, ui.toId, ui.pace, ui.usual)
    val chosen = end as? ToEnd.Place
    val set =
        ui.main.ends
            ?.time
            ?.at
    // The time the sheet started with, until the rider sets one: it moves when no boat makes it.
    var started by rememberSaveable { mutableStateOf(set == null) }
    var atMillis by rememberSaveable { mutableLongStateOf((set ?: ui.startTime(end.minutes)).toEpochMilli()) }
    val at = Instant.ofEpochMilli(atMillis)

    fun setTime(to: Instant) {
        started = false
        atMillis = to.toEpochMilli()
    }
    LaunchedEffect(end.minutes) {
        val minutes = end.minutes ?: return@LaunchedEffect
        if (started && ui.arriving(at, minutes)?.arrive?.problem != null) atMillis = ui.startTime(minutes).toEpochMilli()
    }

    // Null until they pick one: the way in use, else a likely one.
    var picked by rememberSaveable { mutableStateOf<GettingThere?>(null) }
    val way =
        picked ?: when {
            chosen != null -> chosen.mode
            choice is ToChoice.Minutes -> GettingThere.Other
            else -> ui.likely(PlaceLeg.After) ?: GettingThere.Walk
        }

    fun choose(
        place: SavedPlace,
        by: GettingThere,
    ) {
        val next = ui.by(by, place, PlaceLeg.After)
        // Minutes picked in this draft count before the saved ones.
        val drafted = (choice as? ToChoice.Place)?.choice?.takeIf { it.place == place.id }?.minutes
        draft = ToChoice.Place(next.copy(minutes = drafted ?: next.minutes))
    }

    fun chooseWay(to: GettingThere) {
        picked = to
        when {
            // Their own minutes take over once they pick some.
            to == GettingThere.Other -> Unit

            chosen != null -> choose(chosen.place, to)

            // Without them the answer is for the usual time, or the terminal.
            choice is ToChoice.Minutes -> draft = if (ui.usual != null) ToChoice.Usual else ToChoice.Terminal
        }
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
        footer = { Card { Preview(ui, at, end.minutes, ::setTime) } },
    ) {
        Header(tr(lang, "ends.thereBy"))
        Card { BeThereBy(ui, at, ::setTime) }
        Header(tr(lang, "ends.wayAfter"))
        Card {
            TravelModeRow(way, ::chooseWay, labelled = true)
            // Their own minutes: asked for, in use, or the only ones there can be.
            val timesPlace = chosen != null && (chosen.mode == GettingThere.Other || chosen.found == null)
            if (way == GettingThere.Other || timesPlace) {
                val own =
                    when {
                        end is ToEnd.Own -> end.own
                        chosen?.mode == GettingThere.Other -> chosen.found
                        else -> null
                    }
                OwnMinutes(
                    chosen?.let { tr(lang, "ends.howLongAfter", "place" to it.place.label(lang)) } ?: tr(lang, "ends.ownAfter"),
                    own,
                ) { n ->
                    draft =
                        if (chosen != null) {
                            ToChoice.Place(PlaceChoice(chosen.place.id, GettingThere.Other, n))
                        } else {
                            ToChoice.Minutes(n)
                        }
                }
            }
        }
        Header(tr(lang, "ends.whereTo"))
        Card {
            Places(ui, PlaceLeg.After, way, chosen?.place?.id, chosen?.let { it.found to it.mode }, actions.onRemove) {
                // Asked for or in use, their own minutes stay on top; another way follows the place.
                if (way == GettingThere.Other) picked = way
                choose(it, ui.wayFor(it, way, picked != null, PlaceLeg.After))
            }
            if (ui.set.ends.places
                    .isNotEmpty()
            ) {
                RowRule()
            }
            ui.usual?.let {
                ChoiceRow(tr(lang, "ends.usual"), tr(lang, "ends.usualFrom", "n" to it), choice == ToChoice.Usual, {
                    draft = ToChoice.Usual
                })
                RowRule()
            }
            ChoiceRow(
                tr(lang, "ends.terminal"),
                tr(lang, "ends.noTime"),
                choice == ToChoice.Terminal,
                { draft = ToChoice.Terminal },
                Modifier.testTag("ends-terminal"),
            )
            PinRow(ui, divided = true) { pinning = true }
        }
    }
    if (pinning) {
        pin(
            PlaceLeg.After,
            way.takeUnless { it == GettingThere.Other },
            chosen?.place,
            { pinned, mode ->
                val place = ui.set.ends.stored(pinned)
                actions.onSave(place)
                picked = mode
                // Minutes picked in this draft were for where the place was.
                draft = ToChoice.Place(ui.copy(set = ui.set.saving(place)).by(mode, place, PlaceLeg.After))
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

    val earlier = stepTime(at, -STEP_MINUTES, ui.now, zone)
    val later = stepTime(at, STEP_MINUTES, ui.now, zone)
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        CircleButton(
            WhenBoatIcons.Minus,
            tr(lang, "ends.earlier"),
            { earlier?.let(onChange) },
            enabled = earlier != null,
            filled = false,
            state = time,
        )
        Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
            TextLink(
                time.keepNumbersWhole(),
                { picking = true },
                Modifier
                    .testTag("ends-time")
                    .semantics { contentDescription = said(lang, "${tr(lang, "ends.thereBy")} · $time") },
                style = WB.type.detail,
                inset = 12.dp,
            )
        }
        CircleButton(
            WhenBoatIcons.Plus,
            tr(lang, "ends.later"),
            { later?.let(onChange) },
            enabled = later != null,
            filled = false,
            state = time,
        )
    }
    val day = arriveByLabel(at, ui.now, zone, ui.clock, lang, always = true)
    Text(
        day.text.forWrapping(),
        Modifier
            .fillMaxWidth()
            .padding(bottom = 8.dp)
            .testTag("ends-day")
            .then(said(day.spoken)),
        style = WB.type.zoneNote,
        color = WB.colors.ink2,
        textAlign = TextAlign.Center,
    )
    if (picking) {
        val local = at.atZone(ZoneId.of(zone))
        val state = rememberTimePickerState(local.hour, local.minute, is24Hour = ui.clock == ClockFormat.H24)
        AlertDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton({
                    picking = false
                    onChange(nextTimeOfDay(state.hour, state.minute, ui.now, zone))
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
    if (board == null || ui.main.route == null) return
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
        val found = ui.arriving(at, minutes, lang) ?: return@Column
        val arrive = found.arrive
        val problem = arrive?.problem
        val there = arrive?.there
        if (problem != null) {
            Text(problem.title.text.forWrapping(), said(problem.title.spoken), style = WB.type.link, color = WB.colors.ink)
            problem.soonest?.let { Text(it.text.forWrapping(), said(it.spoken), style = WB.type.next, color = WB.colors.ink2) }
            ui.instead(at, minutes)?.let { other ->
                val use = useLabel(other, ui.now, board.timeZone, ui.clock, lang)
                TextLink(
                    use.text.keepNumbersWhole(),
                    { onUse(other) },
                    Modifier.testTag("ends-use-time").then(said(use.spoken)),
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

/** The title with its buttons, over the scrolling rest. [footer] stays in view under it; at the largest text it scrolls too. */
@Composable
private fun SheetFrame(
    title: String,
    onDone: () -> Unit,
    canFinish: Boolean = true,
    onCancel: (() -> Unit)? = null,
    footer: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val lang = rememberEngineLanguage()
    Column(Modifier.fillMaxWidth().padding(horizontal = Space.gutter)) {
        // Beside two buttons at the largest text the title has no room for a word.
        val stacked = onCancel != null && LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE
        val heading = @Composable { modifier: Modifier ->
            Text(title, modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
        }
        if (stacked) heading(Modifier)
        Row(Modifier.fillMaxWidth().padding(bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            if (stacked) Spacer(Modifier.weight(1f)) else heading(Modifier.weight(1f))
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
        val pinned = footer != null && LocalDensity.current.fontScale < ACCESSIBILITY_FONT_SCALE
        Column(
            Modifier
                .weight(1f, fill = false)
                .verticalScroll(rememberScrollState())
                .then(if (pinned) Modifier else Modifier.navigationBarsPadding())
                .padding(bottom = if (pinned) 12.dp else 24.dp),
        ) {
            content()
            if (footer != null && !pinned) Box(Modifier.padding(top = 20.dp)) { footer() }
        }
        if (footer != null && pinned) Box(Modifier.navigationBarsPadding().padding(bottom = 16.dp)) { footer() }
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

/** `Find an address or drop a pin`, or why it can't be done now. Nothing once every place is taken. */
@Composable
private fun PinRow(
    ui: EndsSheetUi,
    divided: Boolean,
    onPin: () -> Unit,
) {
    val lang = rememberEngineLanguage()
    if (ui.online && ui.set.ends.isFull) return
    if (divided) RowRule()
    when {
        !ui.online -> {
            Text(
                tr(lang, "ends.offline"),
                Modifier.padding(vertical = 14.dp).testTag("ends-offline"),
                style = WB.type.next,
                color = WB.colors.ink2,
            )
        }

        else -> {
            val label = tr(lang, if (ui.searches) "ends.findPlace" else "ends.dropPin")
            ChoiceRow(label, null, null, onPin, Modifier.testTag("ends-drop-pin"))
        }
    }
}

/** The saved places, each with the minutes in use for it, else the ones for the [way] at the top, and its remove button. */
@Composable
private fun Places(
    ui: EndsSheetUi,
    leg: PlaceLeg,
    way: GettingThere,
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
                    ui.by(way, place, leg),
                    place,
                    terminal,
                    leg,
                    ui.set.tableAt(terminal),
                    ui.pace,
                )
        Row(verticalAlignment = Alignment.CenterVertically) {
            ChoiceRow(
                name,
                time.minutes?.let { EndsText.minutes(it, time.mode, leg, lang) } ?: tr(lang, ui.noTime(place, time.mode, leg)),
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

/** One of the choices, with a radio mark. [selected] null: the pin row, an action in blue. */
@Composable
private fun ChoiceRow(
    title: String,
    detail: String?,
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
        if (selected == null) {
            Icon(WhenBoatIcons.Map, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.size(ROW_ICON))
        } else {
            // The row is the radio button.
            RadioButton(
                selected,
                onClick = null,
                Modifier.size(ROW_ICON),
                colors = RadioButtonDefaults.colors(selectedColor = WB.colors.blue, unselectedColor = WB.colors.ink2),
            )
        }
        Column(Modifier.weight(1f).padding(start = ICON_TO_TEXT), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = WB.type.body, color = if (selected == null) WB.colors.blue else WB.colors.ink)
            detail?.let {
                Text(
                    it.forWrapping(),
                    Modifier.semantics { contentDescription = EndsText.heard(it, lang) },
                    style = WB.type.zoneNote,
                    color = WB.colors.ink2,
                )
            }
        }
    }
}

/** The minutes the rider sets, under what they are for. */
@Composable
private fun OwnMinutes(
    title: String,
    selected: Int?,
    onChoose: (Int) -> Unit,
) {
    Text(title, Modifier.padding(top = 12.dp).semantics { heading() }, style = WB.type.link, color = WB.colors.ink)
    MinuteChips(selected, onChoose)
}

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
