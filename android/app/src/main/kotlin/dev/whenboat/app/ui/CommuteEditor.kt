// "Set up my commute": operator, boarding terminal, reachable destination,
// days, morning/evening windows, per-direction access mode and minutes (with
// the drive parking question), optional walking estimate, "Time my walk",
// and boarding margin. This editor uses no location and no maps: the rider
// types or times everything.
package dev.whenboat.app.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.CommuteSettings
import dev.whenboat.app.settings.DEFAULT_PARKING_AND_WALK_MINUTES
import dev.whenboat.app.settings.WindowSettings
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.BRISK_KMH
import dev.whenboat.core.engine.COMFORTABLE_KMH
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.WalkEstimateKind
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.suggestedMinutes
import dev.whenboat.core.engine.walkEstimate
import dev.whenboat.core.engine.zonedInstant
import kotlinx.coroutines.delay
import java.time.LocalTime

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CommuteEditor(
    draft: CommuteSettings,
    snapshot: TimetableSnapshot,
    clock: ClockFormat,
    isNew: Boolean,
    isDefault: Boolean,
    onChange: (CommuteSettings) -> Unit,
    onSave: (makeDefault: Boolean) -> Unit,
    onDelete: () -> Unit,
    onBack: () -> Unit,
    /** Monotonic milliseconds for "Time my walk" (the graph's clock provider). */
    elapsedMillis: () -> Long = { 0L },
    /**
     * Each terminal's driver defaults (travel-time.md, "Driver defaults"): where a
     * drive's `Parking and walk to the gate` starts, and whether its busy boats
     * take a boarding-line allowance. Empty without a table: the editor's own 5.
     */
    driver: DriverDefaults = DriverDefaults.None,
) {
    var makeDefault by rememberSaveable { mutableStateOf(isDefault || isNew) }
    var confirmDelete by rememberSaveable { mutableStateOf(false) }
    val home = snapshot.terminal(draft.home)
    val reachable = snapshot.destinationsFrom(draft.home)
    val pane = stringResource(if (isNew) R.string.setup_commute else R.string.edit_commute)
    Column(
        Modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .imePadding()
            // TalkBack says the screen it opened, not just "Back".
            .semantics { paneTitle = pane },
    ) {
        Row(Modifier.fillMaxWidth().padding(start = Space.gutter - 12.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack, modifier = Modifier.size(Space.target)) {
                Icon(WhenBoatIcons.Back, contentDescription = stringResource(R.string.back), tint = WB.colors.blue)
            }
        }
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = Space.gutter).padding(bottom = 32.dp)) {
            Text(
                stringResource(if (isNew) R.string.setup_commute else R.string.edit_commute),
                Modifier.semantics { heading() },
                style = WB.type.title,
                color = WB.colors.ink,
            )
            if (!snapshot.hasData) {
                Text(
                    stringResource(R.string.no_data_body),
                    Modifier.padding(vertical = 16.dp),
                    style = WB.type.body,
                    color = WB.colors.ink2,
                )
                return@Column
            }
            Group(stringResource(R.string.boarding_terminal))
            Text(stringResource(R.string.boarding_terminal_explain), style = WB.type.footnote, color = WB.colors.ink2)
            Column(Modifier.selectableGroup()) {
                snapshot.boardingTerminals.forEach { t ->
                    Radio(t.name, t.id == draft.home) {
                        val work = if (draft.work in t.destinations) draft.work else t.destinations.first()
                        onChange(draft.copy(home = t.id, work = work))
                    }
                }
            }

            Group(stringResource(R.string.destination))
            Column(Modifier.selectableGroup()) {
                if (reachable.isEmpty()) Text(stringResource(R.string.no_destinations), style = WB.type.body, color = WB.colors.ink2)
                reachable.forEach { t -> Radio(t.name, t.id == draft.work) { onChange(draft.copy(work = t.id)) } }
            }

            Group(stringResource(R.string.days))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                // Monday first, ISO numbering (res/values/strings.xml `weekdays_short`).
                stringArrayResource(R.array.weekdays_short).forEachIndexed { i, name ->
                    val iso = i + 1
                    QuietChip(name, iso in draft.days) {
                        onChange(draft.copy(days = if (iso in draft.days) draft.days - iso else (draft.days + iso).sorted()))
                    }
                }
            }

            WindowEditor(
                title =
                    stringResource(
                        R.string.morning_title,
                        snapshot.terminal(draft.home)?.shortName.orEmpty(),
                        snapshot.terminal(draft.work)?.shortName.orEmpty(),
                    ),
                startLabel = stringResource(R.string.leave_home_window),
                spokenIn = R.string.in_morning,
                w = draft.morning,
                clock = clock,
                elapsedMillis = elapsedMillis,
                driving = DrivingDefaults.of(driver, draft.home),
                from = snapshot.terminal(draft.home)?.shortName.orEmpty(),
                onChange = { onChange(draft.copy(morning = it)) },
            )
            WindowEditor(
                title =
                    stringResource(
                        R.string.evening_title,
                        snapshot.terminal(draft.work)?.shortName.orEmpty(),
                        snapshot.terminal(draft.home)?.shortName.orEmpty(),
                    ),
                startLabel = stringResource(R.string.leave_work_window),
                spokenIn = R.string.in_evening,
                w = draft.evening,
                clock = clock,
                elapsedMillis = elapsedMillis,
                driving = DrivingDefaults.of(driver, draft.work),
                from = snapshot.terminal(draft.work)?.shortName.orEmpty(),
                onChange = { onChange(draft.copy(evening = it)) },
            )

            Group(stringResource(R.string.name))
            OutlinedTextField(
                value = draft.name,
                onValueChange = { onChange(draft.copy(name = it)) },
                placeholder = { Text("${home?.shortName.orEmpty()} ⇄ ${snapshot.terminal(draft.work)?.shortName.orEmpty()}") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                colors = fieldColors(),
            )
            Toggle(stringResource(R.string.make_default), null, makeDefault) { makeDefault = it }
            val problems = draft.problems(rememberEngineLanguage())
            // Always there, empty when valid: TalkBack announces a live region's changes, not its arrival.
            Problems(problems)
            PrimaryButton(
                stringResource(R.string.save),
                { onSave(makeDefault) },
                Modifier.padding(top = 16.dp),
                enabled = draft.home.isNotEmpty() && draft.work.isNotEmpty() && problems.isEmpty(),
            )
            // Destructive and far from Save: it asks first.
            if (!isNew) {
                TextLink(
                    stringResource(R.string.delete_commute),
                    { confirmDelete = true },
                    Modifier.padding(top = 32.dp),
                    color = WB.colors.ink2,
                )
            }
        }
    }
    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text(stringResource(R.string.delete_commute_title)) },
            text = { Text(stringResource(R.string.delete_commute_explain)) },
            confirmButton = {
                TextButton({
                    confirmDelete = false
                    onDelete()
                }) { Text(stringResource(R.string.delete), color = WB.colors.blue) }
            },
            dismissButton = { TextButton({ confirmDelete = false }) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
            containerColor = WB.colors.bg,
            titleContentColor = WB.colors.ink,
            textContentColor = WB.colors.ink2,
        )
    }
}

/** A day toggle: `panel` with a check when on, a `control` outline when off. Never a solid blue block. */
@Composable
private fun QuietChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        label = { Text(label, style = WB.type.body, color = WB.colors.ink) },
        leadingIcon =
            if (selected) {
                { Icon(WhenBoatIcons.Check, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.size(18.dp)) }
            } else {
                null
            },
        modifier = Modifier.heightIn(min = 48.dp),
        colors =
            FilterChipDefaults.filterChipColors(
                containerColor = WB.colors.bg,
                selectedContainerColor = WB.colors.panel,
                labelColor = WB.colors.ink,
                selectedLabelColor = WB.colors.ink,
            ),
        border =
            FilterChipDefaults.filterChipBorder(
                enabled = true,
                selected = selected,
                borderColor = WB.colors.control,
                selectedBorderColor = WB.colors.control,
            ),
    )
}

@Composable
private fun AccessMode.label(): String =
    stringResource(
        when (this) {
            AccessMode.Walk -> R.string.mode_walk
            AccessMode.Bike -> R.string.mode_bike
            AccessMode.Drive -> R.string.mode_drive
            AccessMode.Transit -> R.string.mode_transit
            AccessMode.Other -> R.string.mode_other
        },
    )

/** `06:30` (stored, operator time) shown in the rider's clock format: `6:30 AM` or `06:30`. */
fun windowTime(
    value: String,
    clock: ClockFormat,
    lang: String = ENGLISH,
): String {
    val t = LocalTime.parse(value)
    return fullTime(zonedInstant("2026-01-05", t.hour, t.minute, "UTC"), "UTC", clock, lang)
}

/** The engine's `validateCommute` messages; saving stays blocked until there are none. */
@Composable
private fun Problems(problems: List<String>) {
    Column(
        Modifier
            .fillMaxWidth()
            .then(if (problems.isEmpty()) Modifier else Modifier.padding(top = 16.dp))
            .semantics { liveRegion = LiveRegionMode.Polite },
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        problems.forEach { p ->
            Row {
                Icon(
                    WhenBoatIcons.Info,
                    contentDescription = null,
                    tint = WB.colors.blue,
                    modifier = Modifier.padding(top = 2.dp).size(16.dp),
                )
                Text(p, Modifier.padding(start = 8.dp), style = WB.type.note, color = WB.colors.ink)
            }
        }
    }
}

@Composable
private fun fieldColors() =
    OutlinedTextFieldDefaults.colors(
        focusedBorderColor = WB.colors.blue,
        // A field's outline is its only edge: `control` (3:1), never the 1.2:1 hairline.
        unfocusedBorderColor = WB.colors.control,
        cursorColor = WB.colors.blue,
        focusedLabelColor = WB.colors.blue,
        unfocusedLabelColor = WB.colors.ink2,
        focusedTextColor = WB.colors.ink,
        unfocusedTextColor = WB.colors.ink,
    )

/** TalkBack's words for a text action, in place of its visible text. */
private fun Modifier.spoken(words: String): Modifier = semantics { contentDescription = words }

@Composable
private fun Group(title: String) {
    Label(title, Modifier.padding(top = 28.dp, bottom = 4.dp).semantics { heading() })
}

@Composable
private fun Radio(
    label: String,
    selected: Boolean,
    /** What TalkBack calls it, when [label] alone repeats a radio of the other window (`Drive, evening`). */
    spoken: String? = null,
    onSelect: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onSelect)
            .then(if (spoken == null) Modifier else Modifier.semantics { contentDescription = spoken }),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RadioButton(
            selected = selected,
            onClick = null,
            colors = RadioButtonDefaults.colors(selectedColor = WB.colors.blue, unselectedColor = WB.colors.ink2),
        )
        Text(label, Modifier.padding(start = 12.dp), style = WB.type.body, color = WB.colors.ink)
    }
}

/**
 * What a window's from-terminal gives a driver, where its driver defaults are
 * approved (all null elsewhere): where the parking stepper starts, the usual
 * parking the help line names, and its line allowance.
 */
internal data class DrivingDefaults(
    val startParking: Int? = null,
    val usualParking: Int? = null,
    val lineMinutes: Int? = null,
) {
    companion object {
        fun of(
            driver: DriverDefaults,
            terminal: String,
        ) = DrivingDefaults(
            driver.startParking(terminal, DEFAULT_PARKING_AND_WALK_MINUTES),
            driver.commuteUsual(terminal),
            driver.lineMinutes(terminal),
        )
    }
}

/**
 * The usual parking to name under [w]'s stepper: only for a drive with its
 * parking apart whose own number is under the terminal's usual one. A saved
 * number is never rewritten; one calm line says what WhenBoat would use.
 */
internal fun WindowSettings.usualAbove(driving: DrivingDefaults): Int? =
    driving.usualParking?.takeIf { usual -> parkingMinutes?.let { it < usual } == true }

/**
 * The line allowance the engine adds to [w]'s busy boats, for the editor's
 * total and help line: only a drive with its parking apart (more than 0),
 * from a terminal with an allowance.
 */
internal fun WindowSettings.lineAdded(driving: DrivingDefaults): Int? =
    driving.lineMinutes?.takeIf { parkingMinutes?.let { p -> p > 0 } == true }

/**
 * [w] after the rider answered "No, add minutes for it". A window that
 * already had its parking apart keeps what it has (a saved number, or the 5
 * an unsaved one has always counted: never rewritten). A new answer starts at
 * the terminal's usual parking ([DrivingDefaults.startParking], never below
 * 5) and saves it, so the stepper, the plan and a location band all take the
 * number on screen. Without a table nothing is saved, as before.
 */
internal fun WindowSettings.parkingApart(driving: DrivingDefaults): WindowSettings =
    if (includesParkingAndWalk == false) {
        this
    } else {
        copy(includesParkingAndWalk = false, parkingAndWalkMinutes = parkingAndWalkMinutes ?: driving.startParking)
    }

@Suppress("LongParameterList") // The window, its labels, the clocks and the terminal's driver defaults.
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WindowEditor(
    title: String,
    startLabel: String,
    /**
     * `%1$s, morning`: what TalkBack hears for each of this window's controls, so
     * the morning's and the evening's never read alike (the screen shows them
     * under the window's heading, which a swipe doesn't announce).
     */
    @StringRes spokenIn: Int,
    w: WindowSettings,
    clock: ClockFormat,
    elapsedMillis: () -> Long,
    driving: DrivingDefaults,
    /** The short name of the terminal this window's boats leave from, for the driver help lines. */
    from: String,
    onChange: (WindowSettings) -> Unit,
) {
    val resources = LocalResources.current
    val spoken = { label: String -> resources.getString(spokenIn, label) }
    Group(title)
    FlowRow(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.Center) {
        Text(startLabel, Modifier.weight(1f).align(Alignment.CenterVertically), style = WB.type.body, color = WB.colors.ink)
        Row(verticalAlignment = Alignment.CenterVertically) {
            TimeButton(w.start, clock, stringResource(R.string.window_starts), spoken) { onChange(w.copy(start = it)) }
            // The dash is for the eye; each time says what it sets.
            Text("–", Modifier.padding(horizontal = 4.dp).clearAndSetSemantics {}, color = WB.colors.ink2)
            TimeButton(w.end, clock, stringResource(R.string.window_ends), spoken) { onChange(w.copy(end = it)) }
        }
    }
    Label(stringResource(R.string.getting_to_terminal), Modifier.padding(top = 12.dp))
    Column(Modifier.selectableGroup()) {
        AccessMode.entries.forEach { m ->
            val label = m.label()
            Radio(label, w.mode == m, spoken(label)) { onChange(w.copy(mode = m)) }
        }
    }
    val minutesBy = stringResource(R.string.minutes_by, w.mode.wire)
    Stepper(minutesBy, w.minutes, "min", { onChange(w.copy(minutes = it)) }, min = 0, spokenLabel = spoken(minutesBy))
    if (w.mode == AccessMode.Drive) {
        Text(stringResource(R.string.drive_question), Modifier.padding(top = 8.dp), style = WB.type.body, color = WB.colors.ink)
        Column(Modifier.selectableGroup()) {
            val yes = stringResource(R.string.yes)
            Radio(yes, w.includesParkingAndWalk == true, spoken(yes)) { onChange(w.copy(includesParkingAndWalk = true)) }
            val no = stringResource(R.string.no_add_minutes)
            Radio(no, w.includesParkingAndWalk == false, spoken(no)) {
                // Starts at the terminal's usual parking and saves it. Without a table no number is saved
                // until the stepper moves: the typed minutes count the 5 it shows, and a band the table's.
                onChange(w.parkingApart(driving))
            }
        }
        if (w.includesParkingAndWalk == false) {
            val parking = stringResource(R.string.parking_minutes)
            Stepper(
                parking,
                w.parkingAndWalkMinutes ?: DEFAULT_PARKING_AND_WALK_MINUTES,
                "min",
                { onChange(w.copy(parkingAndWalkMinutes = it)) },
                spokenLabel = spoken(parking),
            )
            w.usualAbove(driving)?.let { DriverHelp(stringResource(R.string.usual_parking_help, from, it)) }
        }
    }
    if (w.mode == AccessMode.Walk) {
        WalkEstimator(w, spoken, onChange)
        WalkTimer(w, elapsedMillis, spoken, onChange)
    }
    val margin = stringResource(R.string.boarding_margin)
    Stepper(margin, w.marginMinutes, "min", { onChange(w.copy(marginMinutes = it)) }, spokenLabel = spoken(margin))
    val total = w.totalAccessMinutes + w.marginMinutes
    // Only where the engine adds it. The total then names both plans, so it agrees with the main screen.
    val line = w.lineAdded(driving)
    Text(
        if (line == null) {
            stringResource(R.string.total_before_departure, total)
        } else {
            stringResource(R.string.total_before_departure_busy, total, total + line)
        },
        style = WB.type.footnote,
        color = WB.colors.ink2,
    )
    line?.let { DriverHelp(stringResource(R.string.line_help, from, it)) }
}

/** One calm help line about a terminal's driver defaults (the same words on every platform; draft copy). */
@Composable
private fun DriverHelp(text: String) {
    Text(text, Modifier.padding(top = 4.dp), style = WB.type.footnote, color = WB.colors.ink2)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TimeButton(
    value: String,
    clock: ClockFormat,
    /** `Window starts`: what this time sets, for TalkBack and the picker's title. */
    what: String,
    /** Names the window for TalkBack: `Window starts, morning`. */
    spoken: (String) -> String,
    onPick: (String) -> Unit,
) {
    var open by rememberSaveable { mutableStateOf(false) }
    val time = windowTime(value, clock, rememberEngineLanguage())
    TextLink(
        time.keepTimesTogether(),
        { open = true },
        Modifier.clearAndSetSemantics {
            contentDescription = "${spoken(what)}, $time"
            role = Role.Button
            onClick {
                open = true
                true
            }
        },
    )
    if (open) {
        val state = rememberTimePickerState(value.take(2).toInt(), value.takeLast(2).toInt(), is24Hour = clock == ClockFormat.H24)
        AlertDialog(
            onDismissRequest = { open = false },
            confirmButton = {
                TextButton({
                    open = false
                    onPick("%02d:%02d".format(state.hour, state.minute))
                }) { Text(stringResource(R.string.ok)) }
            },
            dismissButton = { TextButton({ open = false }) { Text(stringResource(R.string.cancel)) } },
            title = { Text(what) },
            text = { TimePicker(state) },
            containerColor = WB.colors.bg,
        )
    }
}

/** Optional: path distance + pace → minutes (rounded up). The rider confirms a number. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WalkEstimator(
    w: WindowSettings,
    spoken: (String) -> String,
    onChange: (WindowSettings) -> Unit,
) {
    var open by rememberSaveable { mutableStateOf(w.walkPathMeters != null) }
    if (!open) {
        val estimate = stringResource(R.string.estimate_walk)
        TextLink(estimate, { open = true }, Modifier.spoken(spoken(estimate)), style = WB.type.body)
        return
    }
    Label(stringResource(R.string.estimate_walk), Modifier.padding(top = 8.dp))
    var meters by rememberSaveable { mutableStateOf(w.walkPathMeters?.toString().orEmpty()) }
    OutlinedTextField(
        value = meters,
        onValueChange = { meters = it.filter(Char::isDigit).take(6) },
        label = { Text(stringResource(R.string.path_distance)) },
        supportingText = { Text(stringResource(R.string.path_distance_help)) },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
        colors = fieldColors(),
    )
    Column(Modifier.selectableGroup()) {
        listOf(null, COMFORTABLE_KMH.toDouble(), BRISK_KMH.toDouble()).forEach { pace ->
            val label = pace?.let { "${it.toInt()} km/h" } ?: stringResource(R.string.pace_unknown)
            Radio(label, w.walkPaceKmh == pace, spoken(label)) {
                onChange(w.copy(walkPaceKmh = pace))
            }
        }
    }
    val est = walkEstimate(meters.toDoubleOrNull(), w.walkPaceKmh, lang = rememberEngineLanguage())
    Text(est.text, Modifier.padding(vertical = 6.dp), style = WB.type.body, color = WB.colors.ink)
    if (est.kind != WalkEstimateKind.AskMinutes) {
        listOfNotNull(est.minMinutes, est.maxMinutes).distinct().forEach { m ->
            val use = stringResource(R.string.use_minutes, m)
            TextLink(use, {
                onChange(w.copy(minutes = m, walkPathMeters = meters.toIntOrNull()))
            }, Modifier.spoken(spoken(use)), style = WB.type.body)
        }
    }
}

/** Optional stopwatch: time the real walk, keep or discard each sample, accept the median. */
@Composable
private fun WalkTimer(
    w: WindowSettings,
    elapsedMillis: () -> Long,
    spoken: (String) -> String,
    onChange: (WindowSettings) -> Unit,
) {
    var startedAt by rememberSaveable { mutableStateOf<Long?>(null) }
    var pending by rememberSaveable { mutableStateOf<Long?>(null) }
    var elapsed by remember { mutableLongStateOf(0L) }
    LaunchedEffect(startedAt) {
        val start = startedAt ?: return@LaunchedEffect
        while (true) {
            elapsed = (elapsedMillis() - start) / 1000
            delay(1000)
        }
    }
    Label(stringResource(R.string.time_my_walk), Modifier.padding(top = 12.dp))

    val timerFormat = stringResource(R.string.walk_timer)

    fun fmt(s: Long) = timerFormat.format(s / 60, s % 60)
    when {
        startedAt != null -> {
            Text(fmt(elapsed), style = WB.type.detail, color = WB.colors.ink)
            val stop = stringResource(R.string.stop)
            TextLink(stop, {
                pending = (elapsedMillis() - startedAt!!) / 1000
                startedAt = null
            }, Modifier.spoken(spoken(stop)))
        }

        pending != null -> {
            Text(stringResource(R.string.sample_result, fmt(pending!!)), style = WB.type.body, color = WB.colors.ink)
            Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                val save = stringResource(R.string.save_sample)
                TextLink(save, {
                    onChange(w.copy(walkSamplesSeconds = w.walkSamplesSeconds + pending!!))
                    pending =
                        null
                }, Modifier.spoken(spoken(save)))
                val discard = stringResource(R.string.discard)
                TextLink(discard, { pending = null }, Modifier.spoken(spoken(discard)), color = WB.colors.ink2)
            }
        }

        else -> {
            val start = stringResource(R.string.start_timing)
            TextLink(start, {
                startedAt = elapsedMillis()
                elapsed = 0
            }, Modifier.spoken(spoken(start)), style = WB.type.body)
        }
    }
    w.walkSamplesSeconds.forEachIndexed { i, s ->
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(fmt(s), Modifier.weight(1f), style = WB.type.body, color = WB.colors.ink)
            val remove = stringResource(R.string.remove)
            TextLink(remove, {
                onChange(
                    w.copy(
                        walkSamplesSeconds =
                            w.walkSamplesSeconds.filterIndexed { j, _ ->
                                j !=
                                    i
                            },
                    ),
                )
            }, Modifier.spoken(spoken("$remove ${fmt(s)}")), style = WB.type.footnote, color = WB.colors.ink2)
        }
    }
    suggestedMinutes(w.walkSamplesSeconds)?.let { m ->
        Text(
            pluralStringResource(R.plurals.median_suggestion, w.walkSamplesSeconds.size, w.walkSamplesSeconds.size, m),
            style = WB.type.footnote,
            color = WB.colors.ink2,
        )
        if (m != w.minutes) {
            val use = stringResource(R.string.use_minutes, m)
            TextLink(use, { onChange(w.copy(minutes = m)) }, Modifier.spoken(spoken(use)), style = WB.type.body)
        }
    }
}
