// "Remind me to leave": boarding terminal, destination, sailing, access,
// margin and the resulting alert time. Shows the engine's confirmation only
// after the OS accepted the alarm; otherwise the real state, with a fix.
package dev.whenboat.app.ui

import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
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
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderResult
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.absoluteDate
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.planReminder
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReminderSheet(
    view: SheetView,
    onDismiss: () -> Unit,
    onEdit: ((SheetState) -> SheetState) -> Unit,
    onArm: () -> Unit,
    onRemove: (String) -> Unit,
    onPickAlternative: (String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = WB.colors.paper,
        contentColor = WB.colors.ink,
    ) {
        ReminderSheetContent(view, onEdit, onArm, onRemove, onPickAlternative)
    }
}

@Composable
fun ReminderSheetContent(
    view: SheetView,
    onEdit: ((SheetState) -> SheetState) -> Unit,
    onArm: () -> Unit,
    onRemove: (String) -> Unit,
    onPickAlternative: (String) -> Unit,
) {
    val context = LocalContext.current
    val st = view.state
    val board = view.board
    val tz = board.timeZone
    val sailing = board.sailings.firstOrNull { it.id == st.sailingId }
    val plan = planReminder(board, ReminderRequest(st.sailingId, Plan(st.accessMinutes, st.marginMinutes), st.sound), view.now, view.clock)
    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = Gutter)
            .navigationBarsPadding()
            .padding(bottom = 24.dp),
    ) {
        Text(
            stringResource(R.string.remind_title),
            Modifier.padding(bottom = 16.dp).semantics {
                heading()
            },
            style = WB.type.title,
            color = WB.colors.ink,
        )
        TopRule()
        Field(stringResource(R.string.boarding_at), board.from.name)
        Field(stringResource(R.string.going_to), board.to.name)
        sailing?.let {
            val dep = parseInstant(it.scheduledDeparture)
            Field(stringResource(R.string.ferry), "${fullTime(dep, tz, view.clock)} · ${absoluteDate(it.serviceDate)}")
        }
        Hairline()
        Stepper(
            stringResource(
                R.string.getting_there,
                st.mode?.wire ?: stringResource(R.string.travel),
            ),
            st.accessMinutes,
            "min",
            { v ->
                onEdit {
                    it.copy(accessMinutes = v)
                }
            },
        )
        Stepper(stringResource(R.string.boarding_margin), st.marginMinutes, "min", { v -> onEdit { it.copy(marginMinutes = v) } })
        Hairline()
        val alertLine =
            when (plan.result) {
                ReminderResult.Armed -> fullTime(plan.fireAt!!, tz, view.clock)
                else -> plan.text.message.orEmpty()
            }
        Field(stringResource(R.string.alert_at), alertLine)
        if (plan.result == ReminderResult.Armed) {
            Column(Modifier.selectableGroup()) {
                SoundOption(
                    stringResource(R.string.sound_horn),
                    st.sound == ReminderSound.Horn,
                ) { onEdit { it.copy(sound = ReminderSound.Horn) } }
                SoundOption(
                    stringResource(R.string.sound_quiet),
                    st.sound == ReminderSound.Quiet,
                ) { onEdit { it.copy(sound = ReminderSound.Quiet) } }
            }
            RuleButton(
                stringResource(if (view.existing != null) R.string.update_reminder else R.string.set_reminder),
                onArm,
                Modifier.padding(top = 12.dp),
                enabled = !st.busy,
            )
        }
        view.existing?.let { r ->
            if (st.outcome == null) {
                Text(
                    stringResource(R.string.reminder_set_for, fullTime(Instant.ofEpochMilli(r.fireAt), tz, view.clock)),
                    Modifier.padding(top = 12.dp),
                    style = WB.type.body,
                    color = WB.colors.ink,
                )
            }
            TextLink(stringResource(R.string.remove_reminder), { onRemove(r.key) })
        }
        Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
            OutcomeBlock(st.outcome, context)
        }
        if (view.alternatives.isNotEmpty() && plan.result != ReminderResult.Armed) {
            Text(stringResource(R.string.pick_another), Modifier.padding(top = 12.dp), style = WB.type.footnote, color = WB.colors.ink2)
            view.alternatives.forEach { (id, label) -> TextLink(label, { onPickAlternative(id) }) }
        }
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
                    outcome.channel == ChannelState.Silent -> stringResource(R.string.armed_but_silent, outcome.fireAtText)
                    else -> stringResource(R.string.armed_inexact, outcome.fireAtText)
                }
            Text(text, Modifier.padding(top = 12.dp), style = WB.type.detail, color = WB.colors.ink)
            if (outcome.channel == ChannelState.Silent) {
                TextLink(stringResource(R.string.open_channel_settings), {
                    context.startActivity(Channels.channelSettingsIntent(context, Channels.LEAVE_HORN))
                })
            }
            if (!outcome.exact && Build.VERSION.SDK_INT >= 31) {
                TextLink(stringResource(R.string.allow_exact), {
                    context.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, "package:${context.packageName}".toUri()))
                })
            }
        }

        ArmOutcome.NotificationsOff -> {
            Text(stringResource(R.string.notifications_off), Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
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
            Text(outcome.message, Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
        }

        is ArmOutcome.Unknown -> {
            Text(outcome.message, Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
        }

        ArmOutcome.ScheduleFailed -> {
            Text(stringResource(R.string.schedule_failed), Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
        }
    }
}

@Composable
private fun Field(
    label: String,
    value: String,
) {
    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp).semantics(mergeDescendants = true) {}) {
        Label(label)
        Text(value, style = WB.type.routeStop, color = WB.colors.ink)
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
            colors = RadioButtonDefaults.colors(selectedColor = WB.colors.accent, unselectedColor = WB.colors.ink2),
        )
        Text(label, Modifier.padding(start = 12.dp), style = WB.type.body, color = WB.colors.ink)
    }
}
