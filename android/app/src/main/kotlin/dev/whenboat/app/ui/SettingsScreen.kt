package dev.whenboat.app.ui

import android.app.AlarmManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.provider.Settings
import android.text.format.DateFormat
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.R
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.ClockPreference
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.widget.LeaveWidgetProvider
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.absoluteDate
import dev.whenboat.core.engine.addDays

@Composable
fun SettingsScreen(
    settings: AppSettings,
    snapshot: TimetableSnapshot,
    demoOn: Boolean,
    syncing: Boolean,
    actions: SettingsActions,
) {
    val context = LocalContext.current
    val uri = LocalUriHandler.current
    var confirmReset by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().background(WB.colors.bg).windowInsetsPadding(WindowInsets.safeDrawing)) {
        Row(Modifier.fillMaxWidth().padding(start = Space.gutter - 12.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = actions.onBack, modifier = Modifier.size(Space.target)) {
                Icon(WhenBoatIcons.Back, contentDescription = stringResource(R.string.back), tint = WB.colors.blue)
            }
        }
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = Space.gutter).padding(bottom = 32.dp)) {
            Text(stringResource(R.string.settings), Modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)

            // 1. Commutes (and the assumptions for routes you browse)
            Section(stringResource(R.string.commutes))
            settings.commutes.forEach { c ->
                val home = snapshot.terminal(c.home)?.shortName ?: c.home
                val work = snapshot.terminal(c.work)?.shortName ?: c.work
                val isDefault = c.id == settings.defaultCommute?.id
                Column(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .clickable(role = Role.Button) { actions.onEditCommute(c.id) }
                        .padding(vertical = 10.dp),
                ) {
                    Text(c.name.ifBlank { "$home ⇄ $work" }, style = WB.type.body, color = WB.colors.ink)
                    Text(
                        if (isDefault) stringResource(R.string.default_commute) else stringResource(R.string.not_default),
                        style = WB.type.zoneNote,
                        color = WB.colors.ink2,
                    )
                }
                if (!isDefault) TextLink(stringResource(R.string.make_default), { actions.onMakeDefault(c.id) })
                Hairline()
            }
            TextLink(
                stringResource(if (settings.commutes.isEmpty()) R.string.setup_commute else R.string.add_commute),
                { actions.onEditCommute(null) },
            )
            Text(
                stringResource(R.string.browsing_defaults),
                Modifier.padding(top = 16.dp),
                style = WB.type.body,
                color = WB.colors.ink,
            )
            Text(stringResource(R.string.browsing_explain), style = WB.type.zoneNote, color = WB.colors.ink2)
            Stepper(stringResource(R.string.to_the_terminal), settings.browse.accessMinutes, "min", { v ->
                actions.update { it.copy(browse = it.browse.copy(accessMinutes = v)) }
            })
            Stepper(stringResource(R.string.boarding_margin), settings.browse.marginMinutes, "min", { v ->
                actions.update { it.copy(browse = it.browse.copy(marginMinutes = v)) }
            })

            // 2. Leave alerts
            Section(stringResource(R.string.alerts))
            Column(Modifier.selectableGroup()) {
                Choice(stringResource(R.string.sound_horn), settings.reminderSound == ReminderSound.Horn) {
                    actions.update { it.copy(reminderSound = ReminderSound.Horn) }
                }
                Choice(stringResource(R.string.sound_quiet), settings.reminderSound == ReminderSound.Quiet) {
                    actions.update { it.copy(reminderSound = ReminderSound.Quiet) }
                }
            }
            HornPreview()
            val gate = remember { AndroidNotificationGate(context) }
            val status =
                buildList {
                    if (!gate.notificationsAllowed()) add(stringResource(R.string.status_notifications_off))
                    if (gate.channelState(ReminderSound.Horn) == ChannelState.Silent) add(stringResource(R.string.status_horn_silent))
                    if (Build.VERSION.SDK_INT >= 31 &&
                        !context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()
                    ) {
                        add(stringResource(R.string.status_inexact))
                    }
                }
            status.forEach { Text(it, Modifier.padding(vertical = 4.dp), style = WB.type.note, color = WB.colors.ink) }
            TextLink(stringResource(R.string.horn_channel_settings), {
                context.startActivity(Channels.channelSettingsIntent(context, Channels.LEAVE_HORN))
            })
            TextLink(stringResource(R.string.quiet_channel_settings), {
                context.startActivity(Channels.channelSettingsIntent(context, Channels.LEAVE_QUIET))
            })
            TextLink(stringResource(R.string.countdown_channel_settings), {
                context.startActivity(Channels.channelSettingsIntent(context, Channels.COUNTDOWN))
            })
            if (Build.VERSION.SDK_INT >= 31) {
                TextLink(stringResource(R.string.allow_exact), {
                    context.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, "package:${context.packageName}".toUri()))
                })
            }
            Toggle(stringResource(R.string.heads_up), stringResource(R.string.heads_up_explain), settings.headsUp) { on ->
                actions.update { it.copy(headsUp = on) }
            }

            // 3. Display: clock and the home-screen widget
            Section(stringResource(R.string.display))
            Text(stringResource(R.string.clock), Modifier.padding(top = 4.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
            val systemLabel = stringResource(if (DateFormat.is24HourFormat(context)) R.string.clock_system_24 else R.string.clock_system_12)
            Column(Modifier.selectableGroup()) {
                Choice(systemLabel, settings.clock == ClockPreference.System) { actions.update { it.copy(clock = ClockPreference.System) } }
                Choice(stringResource(R.string.clock_12), settings.clock == ClockPreference.H12) {
                    actions.update { it.copy(clock = ClockPreference.H12) }
                }
                Choice(stringResource(R.string.clock_24), settings.clock == ClockPreference.H24) {
                    actions.update { it.copy(clock = ClockPreference.H24) }
                }
            }
            val widgets = remember { AppWidgetManager.getInstance(context) }
            if (widgets.isRequestPinAppWidgetSupported) {
                TextLink(stringResource(R.string.add_widget), {
                    widgets.requestPinAppWidget(ComponentName(context, LeaveWidgetProvider::class.java), null, null)
                })
                Text(stringResource(R.string.widget_description), style = WB.type.zoneNote, color = WB.colors.ink2)
            }

            // 4. Privacy
            Section(stringResource(R.string.privacy))
            Toggle(stringResource(R.string.telemetry), stringResource(R.string.telemetry_explain), settings.telemetryEnabled) { on ->
                actions.update { it.copy(telemetryEnabled = on) }
            }

            // 5. About: the timetable, attribution and links
            Section(stringResource(R.string.about))
            Text(timetableSummary(snapshot), style = WB.type.note, color = WB.colors.ink)
            if (!snapshot.synthetic) TextLink(stringResource(if (syncing) R.string.updating else R.string.update_now), actions.onSyncNow)
            Text(attribution(snapshot), Modifier.padding(top = 8.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
            TextLink(stringResource(R.string.privacy_policy), { uri.openUri(BuildConfig.PRIVACY_URL) })
            TextLink(stringResource(R.string.terms), { uri.openUri(BuildConfig.TERMS_URL) })
            TextLink(stringResource(R.string.licenses), { uri.openUri(BuildConfig.LICENSES_URL) })
            TextLink(stringResource(R.string.support), { uri.openUri(BuildConfig.SUPPORT_URL) })
            Text(
                "${stringResource(R.string.app_name)} ${BuildConfig.VERSION_NAME}",
                Modifier.padding(top = 8.dp),
                style = WB.type.zoneNote,
                color = WB.colors.ink2,
            )

            // 6. Reset
            Section(stringResource(R.string.reset))
            TextLink(stringResource(R.string.reset_all), { confirmReset = true })

            if (BuildConfig.DEMO_ALLOWED) {
                Section(stringResource(R.string.debug))
                Toggle(stringResource(R.string.demo_marker), stringResource(R.string.demo_explain), demoOn, actions.onDemo)
            }
        }
    }
    if (confirmReset) {
        AlertDialog(
            onDismissRequest = { confirmReset = false },
            title = { Text(stringResource(R.string.reset_all)) },
            text = { Text(stringResource(R.string.reset_explain)) },
            confirmButton = {
                TextButton({
                    confirmReset = false
                    actions.onReset()
                }) { Text(stringResource(R.string.reset_confirm), color = WB.colors.blue) }
            },
            dismissButton = { TextButton({ confirmReset = false }) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
            containerColor = WB.colors.bg,
            titleContentColor = WB.colors.ink,
            textContentColor = WB.colors.ink2,
        )
    }
}

private fun timetableSummary(s: TimetableSnapshot): String {
    val m = s.manifest ?: return "No timetable downloaded yet."
    val cov = m.schedule.coverage
    val range = cov?.let { "${absoluteDate(it.start)} – ${absoluteDate(addDays(it.end, -1))}" } ?: "coverage unknown"
    val days = s.days.keys.sorted()
    val cached =
        if (days.isEmpty()) {
            "no days saved"
        } else {
            "${days.size} days saved offline (${absoluteDate(
                days.first(),
            )} – ${absoluteDate(days.last())})"
        }
    val name = if (s.synthetic) "Demo timetable (synthetic)" else (s.sourceName() ?: m.schedule.source.name)
    return "$name · version ${m.schedule.version} · verified $range · $cached"
}

private fun attribution(s: TimetableSnapshot): String {
    val op = s.manifest?.operators?.firstOrNull()
    val credit = op?.attribution ?: "Timetable data from SF Bay Ferry (San Francisco Bay Area Water Emergency Transportation Authority)."
    return "$credit WhenBoat is an independent app and is not affiliated with or endorsed by the operator."
}

@Composable
private fun Section(title: String) {
    Label(title, Modifier.padding(top = 32.dp, bottom = 4.dp).semantics { heading() })
}

@Composable
private fun Choice(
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

@Composable
fun Toggle(
    label: String,
    explain: String?,
    checked: Boolean,
    onChange: (Boolean) -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(
                min = 56.dp,
            ).toggleable(value = checked, role = Role.Switch, onValueChange = onChange)
            .padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(label, style = WB.type.body, color = WB.colors.ink)
            explain?.let { Text(it, style = WB.type.zoneNote, color = WB.colors.ink2) }
        }
        Switch(
            checked = checked,
            onCheckedChange = null,
            colors =
                SwitchDefaults.colors(
                    checkedTrackColor = WB.colors.blue,
                    checkedThumbColor = WB.colors.bg,
                    checkedBorderColor = WB.colors.blue,
                    uncheckedTrackColor = WB.colors.panel,
                    uncheckedThumbColor = WB.colors.ink2,
                    uncheckedBorderColor = WB.colors.rule,
                ),
        )
    }
}

/** Plays the bundled horn. Only ever on an explicit tap. */
@Composable
private fun HornPreview() {
    val context = LocalContext.current
    var player by remember { mutableStateOf<MediaPlayer?>(null) }
    DisposableEffect(Unit) { onDispose { player?.release() } }
    TextLink(stringResource(R.string.preview_horn), {
        player?.release()
        player =
            MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes
                        .Builder()
                        .setUsage(
                            AudioAttributes.USAGE_NOTIFICATION,
                        ).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build(),
                )
                setDataSource(context, Channels.hornUri(context))
                setOnPreparedListener { it.start() }
                prepareAsync()
            }
    })
}
