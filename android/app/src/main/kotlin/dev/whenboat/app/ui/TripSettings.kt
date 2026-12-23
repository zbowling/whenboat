// `Your timing` with the commute model (docs/domain/commute-model.md section
// 6 and the setup study's set A): the pace, the buffer, how the rider gets
// there, their own time where there is no estimate, the location switch, and
// the trips the device remembers. The pace and getting-there words and the
// pace footer's numbers are the engine's (PaceSteps, GettingThere,
// paceEffect); the rest is the spec's copy in strings.xml.
package dev.whenboat.app.ui

import android.content.Intent
import android.content.res.Resources
import android.provider.Settings
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import dev.whenboat.app.R
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.gettingThereFrom
import dev.whenboat.app.settings.typedTime
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PaceEstimate
import dev.whenboat.core.engine.PaceSteps
import dev.whenboat.core.engine.PaceTuning
import dev.whenboat.core.engine.Pick
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.absoluteDate
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.modeWord
import dev.whenboat.core.engine.paceEffect
import dev.whenboat.core.engine.tr
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** One remembered trip as Settings lists it, under its day's heading, with the sentence TalkBack reads. */
data class TripRowUi(
    val title: String,
    val detail: String,
    /** `Today`, or `Friday, December 4`: rows of one day sit under one heading. */
    val day: String = "",
    /** `Alameda Seaplane to San Francisco, around 6:45 AM, …, you picked this.` (the arrow is read as `to`). */
    val spoken: String = "",
)

/** What `Your timing` shows besides the settings: the memory, the band the pace footer uses, the terminals to time. */
data class TripSettingsUi(
    val rows: List<TripRowUi> = emptyList(),
    /** The estimate from here now, for `From here now: 21 min → 17 min.`; null without one. */
    val effect: PaceEstimate? = null,
    /** Where `Time to …` applies: the terminal the trip on screen leaves from (Woodstock: each dock). */
    val terminals: List<TerminalChoice> = emptyList(),
)

private const val MINUTES_PER_DAY = 24 * 60

/** A minute of the day on [date] as the clock shows it (`6:45 AM`). */
private fun timeOfDay(
    date: String,
    minute: Int,
    timeZone: String,
    clock: ClockFormat,
    lang: String,
): String =
    fullTime(
        LocalDate
            .parse(date)
            .atStartOfDay(ZoneId.of(timeZone))
            // boatAt is rounded up to the quarter hour, so 1440 is the next midnight: 12:00 AM, never 11:59 PM.
            .plusMinutes(minute.coerceIn(0, MINUTES_PER_DAY).toLong())
            .toInstant(),
        timeZone,
        clock,
        lang,
    )

/**
 * `6:45 AM`, or `6:45 to 7:30 AM` when the looks span more than one quarter
 * hour (a shared AM or PM, the engine's `time.am` / `time.pm`, is said once
 * when it follows the time).
 */
private fun TripEntry.whenLooked(
    timeZone: String,
    clock: ClockFormat,
    res: Resources,
    lang: String,
): String {
    val first = timeOfDay(date, firstAt, timeZone, clock, lang)
    val last = timeOfDay(date, lastAt, timeZone, clock, lang)
    if (firstAt == lastAt) return first
    val period = listOf(tr(lang, "time.am"), tr(lang, "time.pm")).firstOrNull { last.endsWith(" $it") && first.endsWith(" $it") }
    return res.getString(R.string.trip_row_span, if (period != null) first.removeSuffix(" $period") else first, last)
}

/**
 * `Today`, `Yesterday`, else `Friday, December 4` (as on Apple and the web).
 * English, which every unsupported device language falls back to, keeps
 * US English names; other languages name the day from the engine catalog
 * (`absoluteDate`), never the platform's locale data, as the web board does.
 */
@Suppress("ReturnCount") // Today, yesterday, then the date.
internal fun dayHeading(
    date: String,
    today: LocalDate,
    res: Resources,
    lang: String = ENGLISH,
): String {
    val day = LocalDate.parse(date)
    if (day == today) return res.getString(R.string.trip_row_today)
    if (day == today.minusDays(1)) return res.getString(R.string.trip_row_yesterday)
    if (lang != ENGLISH) return absoluteDate(date, lang)
    return DateTimeFormatter.ofPattern("EEEE, MMMM d", Locale.US).format(day)
}

/**
 * The remembered trips, newest first, in the spec's words (commute-model.md
 * "Trip memory"; every word is a string resource except the
 * engine's word for the way there, `TravelMode.word`):
 * `Alameda Seaplane Lagoon → San Francisco` / `around 6:45 AM · boat around
 * 7:15 AM · nearest Alameda Seaplane Lagoon · 12 min walk away · you picked
 * this` (`9 min bike ride away` by bike), each under its day's heading.
 * Terminal names and minutes only: there is nothing else in an entry. Not an
 * engine function (no fixture pins the list); Apple and the web use the same
 * words.
 */
fun tripRows(
    memory: List<TripEntry>,
    snapshot: TimetableSnapshot,
    clock: ClockFormat,
    res: Resources,
    today: LocalDate,
    lang: String = ENGLISH,
): List<TripRowUi> {
    // Full names, as the spec's example and the other platforms print them.
    fun name(id: String) = snapshot.terminal(id)?.name ?: id
    return memory.sortedWith(compareByDescending<TripEntry> { it.date }.thenByDescending { it.lastAt }).map { e ->
        // Exactly one, in the spec's order: you picked this, WhenBoat's guess, from your old commute.
        val source =
            when {
                e.picked -> res.getString(R.string.trip_row_picked)
                e.guessed -> res.getString(R.string.trip_guess)
                e.seeded -> res.getString(R.string.trip_row_seeded)
                else -> null
            }
        val looked = e.whenLooked(snapshot.timeZone, clock, res, lang)
        val common =
            listOfNotNull(
                // `around 6:45 AM`, or `6:45 to 7:30 AM` for a span.
                if (e.firstAt == e.lastAt) withTimeArticle(lang, res.getString(R.string.trip_row_around, looked), looked) else looked,
                e.boatAt?.let {
                    val boat = timeOfDay(e.date, it, snapshot.timeZone, clock, lang)
                    withTimeArticle(lang, res.getString(R.string.trip_row_boat, boat), boat)
                },
                e.near?.let { res.getString(R.string.trip_row_nearest, name(it)) },
            )
        // The way of getting there is the engine's word (`walk`, `drive`, `bike ride`), as on Apple and the web.
        val away = e.est?.let { res.getString(R.string.trip_row_away, it.hi, modeWord(it.mode, lang)) }
        val awaySpoken = e.est?.let { res.getQuantityString(R.plurals.trip_row_away_spoken, it.hi, it.hi, modeWord(it.mode, lang)) }
        TripRowUi(
            title = "${name(e.from)} → ${name(e.to)}",
            detail = (common + listOfNotNull(away, source)).joinToString(" · "),
            day = dayHeading(e.date, today, res, lang),
            spoken =
                (
                    listOf(
                        res.getString(R.string.trip_row_pair_spoken, name(e.from), name(e.to)),
                    ) + common + listOfNotNull(awaySpoken, source)
                ).joinToString(", ", postfix = "."),
        )
    }
}

/**
 * The stored pick, while there is one: device data like the memory, so the
 * list names it (commute-model.md, Pinned), in the web's words: `your choice
 * at 8:02 AM · picked near … · kept for 2 hours after you last look`, under
 * `Your choice now`.
 */
fun pickRow(
    pick: Pick?,
    snapshot: TimetableSnapshot,
    clock: ClockFormat,
    res: Resources,
    lang: String = ENGLISH,
): TripRowUi? {
    pick ?: return null

    fun name(id: String) = snapshot.terminal(id)?.name ?: id
    val at = fullTime(pick.setAt, snapshot.timeZone, clock, lang)
    val near = pick.at.takeIf { it.isNotEmpty() }?.joinToString(res.getString(R.string.trip_pick_or)) { name(it) }
    val parts =
        listOfNotNull(
            withTimeArticle(lang, res.getString(R.string.trip_pick_at, at), at),
            near?.let { res.getString(R.string.trip_pick_near, it) },
            res.getString(R.string.trip_pick_kept),
        )
    return TripRowUi(
        title = "${name(pick.from)} → ${name(pick.to)}",
        detail = parts.joinToString(" · "),
        day = res.getString(R.string.trip_pick_heading),
        spoken =
            (
                listOf(
                    res.getString(R.string.trip_row_pair_spoken, name(pick.from), name(pick.to)),
                ) + parts
            ).joinToString(", ", postfix = "."),
    )
}

@Composable
private fun Footer(text: String) {
    Text(text, Modifier.padding(top = 4.dp, bottom = 4.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
}

/** A radio row with a second line (`I'm quick` / `I get going and don't hang about.`). */
@Composable
private fun ChoiceWithLine(
    label: String,
    line: String?,
    selected: Boolean,
    glyph: ImageVector? = null,
    onSelect: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).selectable(selected = selected, role = Role.RadioButton, onClick = onSelect),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RadioButton(
            selected = selected,
            onClick = null,
            colors = RadioButtonDefaults.colors(selectedColor = WB.colors.blue, unselectedColor = WB.colors.ink2),
        )
        // A quiet glyph beside the words (decorative: the label says it).
        glyph?.let { Icon(it, contentDescription = null, tint = WB.colors.ink2, modifier = Modifier.padding(start = 12.dp).size(20.dp)) }
        Column(Modifier.padding(start = 12.dp, top = 6.dp, bottom = 6.dp)) {
            Text(label, style = WB.type.body, color = WB.colors.ink)
            line?.let { Text(it, style = WB.type.zoneNote, color = WB.colors.ink2) }
        }
    }
}

/** Each `Getting there` choice's glyph, as Apple's `TimingSettingsSection.symbol` (a UI choice; the words are the engine's). */
internal fun gettingThereGlyph(
    g: GettingThere,
    bold: Boolean = false,
): ImageVector =
    when (g) {
        GettingThere.Walk -> if (bold) WhenBoatIcons.WalkBold else WhenBoatIcons.Walk
        GettingThere.Bike -> if (bold) WhenBoatIcons.BikeBold else WhenBoatIcons.Bike
        GettingThere.Drive -> if (bold) WhenBoatIcons.CarBold else WhenBoatIcons.Car
        GettingThere.Other -> if (bold) WhenBoatIcons.SlidersBold else WhenBoatIcons.Sliders
    }

/**
 * `Arrive early   −  0 min  +`, with the spec's button labels. The value is
 * the one element TalkBack reads for it (`Arrive early at the terminal`,
 * `None` at 0, `5 minutes`); the visible label isn't a second stop. At
 * accessibility text sizes the label sits on its own lines above the
 * stepper, so it never breaks letter by letter beside it.
 */
@Composable
private fun BufferStepper(
    value: Int,
    onChange: (Int) -> Unit,
) {
    val label = stringResource(R.string.trip_buffer)
    val name = stringResource(R.string.trip_buffer_spoken)
    val spoken = if (value == 0) stringResource(R.string.trip_buffer_none) else pluralStringResource(R.plurals.minutes_spoken, value, value)
    val stacked = LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE
    val controls: @Composable () -> Unit = {
        CircleButton(
            WhenBoatIcons.Minus,
            stringResource(R.string.trip_buffer_less),
            { onChange((value - 1).coerceAtLeast(PaceTuning.BUFFER_MIN_MINUTES)) },
            enabled = value > PaceTuning.BUFFER_MIN_MINUTES,
            filled = false,
            state = spoken,
        )
        Text(
            stringResource(R.string.minutes_short, value),
            Modifier.padding(horizontal = 10.dp).semantics {
                contentDescription = name
                stateDescription = spoken
            },
            style = WB.type.rowTime,
            color = WB.colors.ink,
            maxLines = 1,
        )
        CircleButton(
            WhenBoatIcons.Plus,
            stringResource(R.string.trip_buffer_more),
            { onChange(maxOf(value, (value + 1).coerceAtMost(PaceTuning.BUFFER_MAX_MINUTES))) },
            enabled = value < PaceTuning.BUFFER_MAX_MINUTES,
            filled = false,
            state = spoken,
        )
    }
    if (stacked) {
        Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
            Text(label, Modifier.clearAndSetSemantics {}, style = WB.type.body, color = WB.colors.ink)
            Row(Modifier.heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) { controls() }
        }
    } else {
        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.weight(1f).padding(end = 8.dp).clearAndSetSemantics {}, style = WB.type.body, color = WB.colors.ink)
            controls()
        }
    }
}

/**
 * `Time to San Francisco   10 min`: one row for a terminal, which opens the
 * short list of choices under it (commute-model.md "Settings": one number,
 * from a list, never a stepper).
 */
@Composable
private fun TimeToRow(
    terminal: TerminalChoice,
    settings: AppSettings,
    update: ((AppSettings) -> AppSettings) -> Unit,
    estimateAction: Boolean = false,
    locationOff: Boolean = false,
) {
    var open by rememberSaveable(terminal.id) { mutableStateOf(false) }
    val current = settings.typedTime(terminal.id)
    // With location off, a time nobody set is no time: `Not set`, as the answer has none.
    val minutes = current?.typedMinutes ?: PaceTuning.DEFAULT_MINUTES.takeUnless { locationOff }
    val notSet = tr(rememberEngineLanguage(), "location.notSet")
    val title = stringResource(R.string.trip_time_to, terminal.name)
    val spoken = minutes?.let { pluralStringResource(R.plurals.minutes_spoken, it, it) } ?: notSet
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clickable(role = Role.Button) { open = !open }
            .semantics(mergeDescendants = true) {
                contentDescription = title
                stateDescription = spoken
            }.padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, Modifier.weight(1f).padding(end = 12.dp), style = WB.type.body, color = WB.colors.ink)
        Text(
            minutes?.let { stringResource(R.string.minutes_short, it) } ?: notSet,
            style = WB.type.rowTime,
            color = WB.colors.ink,
            maxLines = 1,
        )
    }
    if (open) {
        Column(Modifier.selectableGroup()) {
            (PaceTuning.TYPED_CHOICES + listOfNotNull(minutes)).distinct().sorted().forEach { m ->
                Choice(stringResource(R.string.minutes_short, m), m == minutes) {
                    update { it.copy(terminals = it.terminals + (terminal.id to (current ?: TerminalTime()).copy(typedMinutes = m))) }
                    open = false
                }
            }
        }
    }
    // A terminal reached the rider's own way has no estimate until they clear it.
    if (estimateAction && current?.ownTime == true) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(role = Role.Button) {
                update { it.copy(terminals = it.terminals + (terminal.id to current.copy(ownTime = false))) }
            },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(stringResource(R.string.trip_use_estimate), style = WB.type.body, color = WB.colors.blue)
        }
    }
}

/**
 * The commute model's `Your timing` and location sections, shared by both
 * products. [onToggle] is the location switch (it alone may raise the
 * permission prompt from Settings); [onForget] is `Forget my trips`.
 */
@Suppress("LongMethod", "LongParameterList") // One settings section, row after row.
@Composable
internal fun TimingSection(
    settings: AppSettings,
    location: LocationUi,
    update: ((AppSettings) -> AppSettings) -> Unit,
    onToggle: (Boolean) -> Unit,
    onRefresh: () -> Unit,
    onForget: () -> Unit,
    resumed: Int,
) {
    val context = LocalContext.current
    val uri = LocalUriHandler.current
    val trips = location.trips ?: TripSettingsUi()
    var confirmForget by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(resumed) { onRefresh() }
    // `Getting there` is the trip's FROM's: its own choice, else the default.
    val from = trips.terminals.firstOrNull()
    val getting = from?.let { settings.gettingThereFrom(it.id) } ?: GettingThere.of(settings.gettingThere)
    val located = settings.useLocation && location.access == LocationAccess.Precise
    val lang = rememberEngineLanguage()

    Section(stringResource(R.string.your_timing))
    // The rider's own time, only where there is no estimate: location off, their own way there, or a terminal
    // they reach their own way (a migrated bike or bus leg, with `Use WhenBoat's estimate`). First, so with
    // location off the rows read Time to the terminal, Arrive early, Use my location (commute-model.md, Settings).
    trips.terminals
        .filter { t -> !located || getting == GettingThere.Other || settings.typedTime(t.id)?.ownTime == true }
        .forEach { t -> TimeToRow(t, settings, update, estimateAction = located && getting != GettingThere.Other, location.unset) }

    // The pace scales an estimate: with location off there is nothing to scale, so it isn't shown.
    if (located) {
        Subheader(stringResource(R.string.trip_pace))
        Column(Modifier.selectableGroup()) {
            PaceSteps.inLanguage(lang).forEach { step ->
                ChoiceWithLine(
                    step.label,
                    step.line,
                    PaceSteps.percent(settings.pace) == step.percent && (settings.pace == step.id || step.isDefault),
                ) {
                    update { it.copy(pace = step.id) }
                }
            }
        }
        val effect = paceEffect(trips.effect, settings.pace, lang)?.text ?: stringResource(R.string.trip_pace_scales)
        Footer(stringResource(R.string.trip_pace_footer, effect))
    }

    // A stored buffer above the stepper's 30 (a migrated margin) shows as it is: it is what every leave-by uses.
    BufferStepper(settings.bufferMinutes.coerceAtLeast(PaceTuning.BUFFER_MIN_MINUTES)) { v ->
        update { it.copy(bufferMinutes = v) }
    }
    Footer(stringResource(R.string.trip_buffer_footer))

    // Which table to use: with location off there is none to choose.
    if (located) {
        Subheader(stringResource(R.string.trip_getting_there))
        Column(Modifier.selectableGroup()) {
            GettingThere.entries.forEach { g ->
                ChoiceWithLine(g.label(lang), g.line(lang), getting == g, gettingThereGlyph(g)) {
                    // Settings leaves "my own way" to `Use WhenBoat's estimate`.
                    update { it.choosingGettingThere(g, from?.id, clearOwnTime = false) }
                }
            }
        }
        // Remembered per terminal: which terminal the choice is for.
        from?.let { Footer(GettingThere.fromLabel(it.name, lang)) }
    }

    // The switch shows what's true: on only with the rider's wish AND the grant. A tap on it asks again.
    Toggle(stringResource(R.string.trip_ask_use), null, located, onToggle)
    if (settings.useLocation) {
        val appDetails = {
            context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri()))
        }
        when (location.access) {
            LocationAccess.Denied -> {
                StatusFix(stringResource(R.string.here_location_off), appDetails)
            }

            LocationAccess.DeviceOff -> {
                StatusFix(
                    stringResource(R.string.here_location_off),
                ) { context.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }
            }

            LocationAccess.Approximate -> {
                StatusFix(stringResource(R.string.here_precise_off), appDetails)
            }

            LocationAccess.Precise -> {}
        }
    }
    Footer(stringResource(R.string.trip_privacy_footer))
    Footer(stringResource(R.string.trip_privacy_data))
    TextLink(stringResource(R.string.here_about_data), { runCatching { uri.openUri(TRAVEL_DATA_URL) } }, style = WB.type.zoneNote)

    Section(stringResource(R.string.trip_memory))
    if (trips.rows.isEmpty()) {
        Text(stringResource(R.string.trip_memory_empty), Modifier.padding(vertical = 8.dp), style = WB.type.body, color = WB.colors.ink)
    }
    trips.rows.forEachIndexed { i, row ->
        if (row.day.isNotEmpty() && row.day != trips.rows.getOrNull(i - 1)?.day) {
            Text(
                row.day,
                Modifier.padding(top = 12.dp).semantics { heading() },
                style = WB.type.body.copy(fontWeight = FontWeight.Medium),
                color = WB.colors.ink,
            )
        }
        Column(
            Modifier.fillMaxWidth().padding(vertical = 8.dp).clearAndSetSemantics {
                contentDescription = row.spoken.ifEmpty { "${row.title}, ${row.detail}" }
            },
        ) {
            Text(row.title, style = WB.type.body, color = WB.colors.ink)
            Text(row.detail.keepNumbersWhole(), style = WB.type.zoneNote, color = WB.colors.ink2)
        }
    }
    Footer(stringResource(R.string.trip_memory_footer))
    if (trips.rows.isNotEmpty()) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable(role = Role.Button) { confirmForget = true },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(stringResource(R.string.trip_forget), style = WB.type.body, color = WB.colors.blue)
        }
    }
    if (confirmForget) {
        AlertDialog(
            onDismissRequest = { confirmForget = false },
            containerColor = WB.colors.bg,
            titleContentColor = WB.colors.ink,
            title = { Text(stringResource(R.string.trip_forget_title)) },
            confirmButton = {
                TextButton({
                    confirmForget = false
                    onForget()
                }) { Text(stringResource(R.string.trip_forget_confirm), color = WB.colors.blue) }
            },
            dismissButton = { TextButton({ confirmForget = false }) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
        )
    }
}

@Composable
private fun StatusFix(
    status: String,
    open: () -> Unit,
) {
    Text(status, Modifier.padding(vertical = 4.dp), style = WB.type.note, color = WB.colors.ink)
    SettingsRow(stringResource(R.string.open_settings), open)
}
