// "Remind me to leave": boarding terminal, destination, sailing, access,
// margin and the resulting alert time. Shows the engine's confirmation only
// after the OS accepted the alarm; otherwise the real state, with a fix.
package dev.whenboat.app.ui

import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import dev.whenboat.app.R
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.variant.variantNamedBoard
import dev.whenboat.app.variant.variantTravelLabel
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderResult
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.Voice
import dev.whenboat.core.engine.absoluteDate
import dev.whenboat.core.engine.alternativeLabel
import dev.whenboat.core.engine.alternativesAfter
import dev.whenboat.core.engine.footnoteLine
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.planReminder
import dev.whenboat.core.engine.unlistedSailing
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

/** The most minutes of boarding margin the sheet sets. A higher default shows as it is and can be stepped down. */
private const val MOST_MARGIN = 60

/** The boats to offer in the place of the sheet's, by id, with the engine's one wording: `Use the 6:05 PM ferry`. */
internal fun sheetAlternatives(
    st: SheetState,
    board: DepartureBoard,
    now: Instant,
    clock: ClockFormat,
    lang: String,
): List<Pair<String, String>> {
    val plan = Plan(st.accessMinutes, st.marginMinutes)
    val listed = board.sailings.any { it.id == st.sailingId }
    val offers = if (listed) alternativesAfter(board, now, plan, st.seen) else unlistedSailing(board, now, plan, st.seen, lang).alternatives
    return offers.map { it.sailing.id to alternativeLabel(it.scheduled, now, board.timeZone, clock, lang) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReminderSheet(
    view: SheetView,
    onDismiss: () -> Unit,
    onEdit: ((SheetState) -> SheetState) -> Unit,
    onArm: () -> Unit,
    onRemove: (String) -> Unit,
    onPickAlternative: (String) -> Unit,
    live: LiveSheetActions = LiveSheetActions(),
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = WB.colors.bg,
        contentColor = WB.colors.ink,
        // The handle is drawn without its own TalkBack node, so focus lands on the
        // title (and returns there after the permission dialog), not on "Drag handle".
        // Back and the scrim still dismiss.
        dragHandle = null,
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .padding(vertical = 22.dp)
                .clearAndSetSemantics {},
            contentAlignment = Alignment.Center,
        ) {
            // In `control`, a control's edge (3:1 on the sheet), not the `rule` hairline.
            Box(Modifier.size(width = 32.dp, height = 4.dp).background(WB.colors.control, WB.shapes.circle))
        }
        ReminderSheetContent(view, onEdit, onArm, onRemove, onPickAlternative, live)
    }
}

@Composable
fun ReminderSheetContent(
    view: SheetView,
    onEdit: ((SheetState) -> SheetState) -> Unit,
    onArm: () -> Unit,
    onRemove: (String) -> Unit,
    onPickAlternative: (String) -> Unit,
    live: LiveSheetActions = LiveSheetActions(),
) {
    val context = LocalContext.current
    val st = view.state
    val board = view.board
    val tz = board.timeZone
    val sailing = board.sailings.firstOrNull { it.id == st.sailingId }
    val lang = view.lang
    val timing = Plan(st.accessMinutes, st.marginMinutes)
    // Gone, or on a day whose timetable is missing.
    val unlisted = if (sailing == null) unlistedSailing(board, view.now, timing, st.seen, lang) else null
    // The alert card names the terminals as the From and To rows do (Woodstock's dock labels).
    val plan =
        planReminder(
            variantNamedBoard(board),
            ReminderRequest(st.sailingId, timing, st.sound),
            view.now,
            view.clock,
            lang,
        )
    val armed = plan.result == ReminderResult.Armed
    // "Boat horn set for …" describes an alarm that still exists: once it has fired, or the
    // sailing is cancelled or past its leave time, the sheet says that instead. So it does for a boat the board doesn't list.
    val outcome = st.outcome?.takeUnless { (it is ArmOutcome.Armed && !armed) || (it is ArmOutcome.Unknown && unlisted != null) }
    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = Space.gutter)
            .navigationBarsPadding()
            .padding(bottom = 24.dp),
    ) {
        Text(
            stringResource(R.string.remind_title),
            Modifier.padding(bottom = 4.dp).semantics { heading() },
            style = WB.type.title,
            color = WB.colors.ink,
        )
        Group(stringResource(R.string.route_and_ferry)) {
            Field(stringResource(R.string.from), view.fromLabel)
            Field(stringResource(R.string.to), view.toLabel)
            // Not in the timetable, it is still the ferry the rider chose.
            (sailing?.scheduledDeparture ?: st.scheduledDeparture)?.let {
                val dep = parseInstant(it)
                Field(
                    stringResource(R.string.ferry),
                    "${fullTime(dep, tz, view.clock, lang)} · ${absoluteDate(sailing?.serviceDate ?: st.date, lang)}".forWrapping(),
                    last = true,
                )
            }
        }
        Group(stringResource(R.string.your_timing)) {
            // iPhone's label, word for word, and like iPhone it never names the way:
            // `Travel to the terminal` (WhenBoat), `Time to Alameda Landing` (Woodstock, its dock).
            Stepper(
                variantTravelLabel(view.fromLabel),
                st.accessMinutes,
                { v -> onEdit { it.copy(accessMinutes = v) } },
            )
            // Only when location set the default: the band label, the attribution (a link) and any demo marker.
            if (st.caption.isNotEmpty()) {
                FootnoteText(
                    footnoteLine(st.caption, operator = null),
                    footnoteSpoken(st.caption, operator = null, lang),
                    footnoteLinks(st.caption),
                    style = WB.type.zoneNote,
                    color = WB.colors.ink2,
                    modifier = Modifier.padding(bottom = 10.dp),
                )
            }
            Hairline()
            Stepper(
                stringResource(R.string.boarding_margin),
                st.marginMinutes,
                { v -> onEdit { it.copy(marginMinutes = v) } },
                max = MOST_MARGIN,
            )
            if (armed) {
                Hairline()
                Text(stringResource(R.string.sound), Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink2)
                Column(Modifier.selectableGroup()) {
                    SoundOption(stringResource(R.string.sound_horn), st.sound == ReminderSound.Horn) {
                        onEdit { it.copy(sound = ReminderSound.Horn) }
                    }
                    SoundOption(stringResource(R.string.sound_quiet), st.sound == ReminderSound.Quiet) {
                        onEdit { it.copy(sound = ReminderSound.Quiet) }
                    }
                }
            }
        }
        // Past its leave time, a boat the main screen says can't be reached keeps saying so, never `Time to leave now`.
        val cannot = view.cannotLine?.takeIf { plan.result == ReminderResult.TooLate }
        AlertBlock(
            time = if (armed) fullTime(plan.fireAt!!, tz, view.clock, lang) else null,
            summary = if (armed) plan.text.summary else cannot ?: unlisted?.message ?: plan.text.message,
            // The rider's own minutes (a taxi) arm it; the explanation stays.
            note = view.cannotLine?.takeIf { armed },
            zoneNote = view.zoneNote?.takeIf { armed },
        )
        view.existing?.let { r ->
            if (outcome == null) ExistingReminder(fullTime(Instant.ofEpochMilli(r.fireAt), tz, view.clock, lang), view.delivery, context)
        }
        Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
            OutcomeBlock(outcome, context)
        }
        if (armed) {
            PrimaryButton(
                stringResource(if (view.existing != null) R.string.update_reminder else R.string.set_reminder),
                onArm,
                Modifier.padding(top = 20.dp),
                enabled = !st.busy,
            )
        }
        view.existing?.let { r -> TextLink(stringResource(R.string.remove_reminder), { onRemove(r.key) }, Modifier.padding(top = 4.dp)) }
        // The countdown on its own (no alert needed), and On my way: labels, not engine strings.
        // During a trip, only `Stop` (as on iOS).
        if (view.live?.onTrip == true) {
            TextLink(stringResource(R.string.stop), live.onStop)
        } else {
            view.live?.takeIf { armed }?.let { offer ->
                if (offer.showing) {
                    TextLink(stringResource(R.string.remove_from_lock_screen), live.onRemove)
                } else {
                    TextLink(stringResource(R.string.show_on_lock_screen), live.onShow)
                }
            }
            if (view.live?.onMyWay == true) TextLink(stringResource(R.string.on_my_way), live.onMyWay)
        }
        if (view.alternatives.isNotEmpty() && !armed) {
            Text(stringResource(R.string.pick_another), Modifier.padding(top = 16.dp), style = WB.type.footnote, color = WB.colors.ink2)
            view.alternatives.forEach { (id, label) -> TextLink(label.forWrapping(), { onPickAlternative(id) }) }
        }
    }
}

/** A plain grouped-list section: an uppercase header, then its rows. */
@Composable
private fun Group(
    title: String,
    content: @Composable () -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(top = 20.dp)) {
        Label(title, Modifier.padding(bottom = 4.dp).semantics { heading() })
        content()
    }
}

/**
 * `ALERT AT`, `5:00 PM` and the engine's summary, on `panel`; [zoneNote] the
 * engine's `Times in Pacific Time` away from the timetable's zone; [note] is
 * the cannot line under an alert the rider armed anyway.
 */
@Composable
private fun AlertBlock(
    time: String?,
    summary: String?,
    note: String? = null,
    zoneNote: String? = null,
) {
    Column(
        Modifier
            .padding(top = 20.dp)
            .fillMaxWidth()
            .background(WB.colors.panel, WB.shapes.alertBlock)
            .padding(horizontal = 20.dp, vertical = 16.dp)
            // A stepper press changes the alert time: TalkBack says the new one.
            .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
    ) {
        if (time != null) {
            Label(stringResource(R.string.alert_at))
            Text(time, Modifier.padding(top = 2.dp), style = WB.type.alertTime, color = WB.colors.ink)
            summary?.let { Text(it.forWrapping(), Modifier.padding(top = 6.dp), style = WB.type.zoneNote, color = WB.colors.ink2) }
            // `Times in Pacific Time` under the summary when the device is elsewhere (as on Apple).
            zoneNote?.let { Text(it, Modifier.padding(top = 4.dp), style = WB.type.zoneNote, color = WB.colors.ink2) }
            note?.let { Text(it.forWrapping(), Modifier.padding(top = 6.dp), style = WB.type.zoneNote, color = WB.colors.ink) }
        } else {
            summary?.let { Text(it.forWrapping(), style = WB.type.detail, color = WB.colors.ink) }
        }
    }
}

/**
 * A filled bell and a sentence: shown only for a state the OS confirmed. Note
 * size, so it reads as the result of the alert block above it, not a second headline.
 */
@Composable
private fun BellLine(text: String) {
    val style = WB.type.note
    val size = maxOf(18.dp, with(LocalDensity.current) { style.fontSize.toDp() } * 1.15f)
    Row(Modifier.padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(WhenBoatIcons.BellFilled, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.size(size))
        Text(text.keepNumbersWhole(), Modifier.padding(start = 10.dp), style = style, color = WB.colors.ink)
    }
}

/**
 * The reminder already set for this sailing, as it will actually arrive: the
 * confirmed bell only for an on-time alert that can sound. An inexact one
 * says when it may come; one that can't be heard says so, with the fix.
 */
@Composable
private fun ExistingReminder(
    at: String,
    delivery: ReminderDelivery,
    context: android.content.Context,
) {
    when (delivery) {
        ReminderDelivery.OnTime -> {
            BellLine(timedString(R.string.reminder_set_for, at))
        }

        ReminderDelivery.About -> {
            Text(
                timedString(R.string.armed_inexact, at).keepNumbersWhole(),
                Modifier.padding(top = 14.dp),
                style = WB.type.note,
                color = WB.colors.ink,
            )
            AllowExactLink(context)
        }

        ReminderDelivery.Restricted -> {
            Text(
                timedString(R.string.armed_restricted, at).keepNumbersWhole(),
                Modifier.padding(top = 14.dp),
                style = WB.type.note,
                color = WB.colors.ink,
            )
            BatteryLink(context)
        }

        ReminderDelivery.NotificationsOff -> {
            Text(
                timedString(R.string.set_but_silenced, at).keepNumbersWhole(),
                Modifier.padding(top = 14.dp),
                style = WB.type.note,
                color = WB.colors.ink,
            )
            TextLink(
                stringResource(R.string.open_notification_settings),
                { context.startActivity(Channels.appNotificationSettingsIntent(context)) },
            )
        }
    }
}

/** The app's system page, where "App battery usage" lifts the restriction (Android has no direct link to it). */
@Composable
private fun BatteryLink(context: android.content.Context) {
    TextLink(stringResource(R.string.open_battery_settings), {
        context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri()))
    })
}

/** "Allow on-time alerts (Alarms & reminders)", where Android has that setting (12+). */
@Composable
private fun AllowExactLink(context: android.content.Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        TextLink(stringResource(R.string.allow_exact), {
            context.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, "package:${context.packageName}".toUri()))
        })
    }
}

@Composable
private fun OutcomeBlock(
    outcome: ArmOutcome?,
    context: android.content.Context,
) {
    when (outcome) {
        null -> {}

        is ArmOutcome.Armed -> {
            val text =
                when {
                    outcome.confirmed -> outcome.confirmation
                    outcome.restricted -> timedString(R.string.armed_restricted, outcome.fireAtText)
                    outcome.channel == ChannelState.Silent -> timedString(R.string.armed_but_silent, outcome.fireAtText)
                    else -> timedString(R.string.armed_inexact, outcome.fireAtText)
                }
            if (outcome.confirmed) {
                BellLine(text)
            } else {
                Text(text.keepNumbersWhole(), Modifier.padding(top = 14.dp), style = WB.type.note, color = WB.colors.ink)
            }
            if (outcome.channel == ChannelState.Silent) {
                TextLink(stringResource(R.string.open_channel_settings), {
                    context.startActivity(Channels.channelSettingsIntent(context, Channels.LEAVE_HORN))
                })
            }
            if (outcome.restricted) BatteryLink(context)
            if (!outcome.exact) AllowExactLink(context)
        }

        ArmOutcome.NotificationsOff -> {
            val text = Voice.notificationsOff(stringResource(R.string.app_name), rememberEngineLanguage())
            Text(text, Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
            TextLink(
                stringResource(R.string.open_notification_settings),
                { context.startActivity(Channels.appNotificationSettingsIntent(context)) },
            )
        }

        is ArmOutcome.ChannelOff -> {
            Text(stringResource(R.string.channel_off), Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
            TextLink(stringResource(R.string.open_channel_settings), {
                context.startActivity(Channels.channelSettingsIntent(context, Channels.forSound(outcome.sound)))
            })
        }

        is ArmOutcome.TooLate -> {
            Text(outcome.message, Modifier.padding(top = 12.dp), style = WB.type.detail, color = WB.colors.ink)
        }

        is ArmOutcome.Cancelled -> {
            Text(outcome.message.keepNumbersWhole(), Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
        }

        is ArmOutcome.Unknown -> {
            Text(outcome.message, Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
        }

        ArmOutcome.ScheduleFailed -> {
            Text(stringResource(R.string.schedule_failed), Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
        }

        ArmOutcome.StorageFull -> {
            Text(stringResource(R.string.storage_full), Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
        }
    }
}

@Composable
private fun Field(
    label: String,
    value: String,
    last: Boolean = false,
) {
    Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
        Column(Modifier.padding(vertical = 10.dp)) {
            Text(label, style = WB.type.zoneNote, color = WB.colors.ink2)
            Text(value, style = WB.type.stopName, color = WB.colors.ink)
        }
        if (!last) Hairline()
    }
}

@Composable
private fun SoundOption(
    label: String,
    selected: Boolean,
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
        Text(label, Modifier.padding(start = 12.dp), style = WB.type.body, color = WB.colors.ink)
    }
}
