// Settings building blocks that WhenBoat's screen and Woodstock's share
// (docs/design/woodstock.md, "Settings": leave alerts and reset are worded
// as in WhenBoat).
package dev.whenboat.app.ui

import android.app.Activity
import android.app.AlarmManager
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.R
import dev.whenboat.app.graph
import dev.whenboat.app.locale.AppLanguage
import dev.whenboat.app.locale.AppLocales
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.bay.MapLight
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.reminderLine
import dev.whenboat.core.engine.tr
import dev.whenboat.core.engine.waveMotionWords
import java.time.Instant

/**
 * Leave alerts: the sound (`Boat horn` / `Quiet alert`), what's undermining
 * alerts right now in words with the fix, the horn preview, the notification
 * settings and, only while they're not allowed, on-time alerts. [resumed]
 * changes whenever the screen comes back from system settings.
 */
@Composable
internal fun LeaveAlertsSection(
    settings: AppSettings,
    update: ((AppSettings) -> AppSettings) -> Unit,
    resumed: Int,
    armed: ArmedList,
    stopName: (id: String) -> String,
) {
    val context = LocalContext.current
    Section(stringResource(R.string.alerts))
    val lang = rememberEngineLanguage()
    armed.reminders.forEach { r ->
        // The engine's line, as on iPhone: `San Francisco → Alameda Seaplane, 5:20 PM ferry · alert 5:00 PM`.
        val line =
            reminderLine(
                stopName(r.fromId),
                stopName(r.toId),
                parseInstant(r.scheduledDeparture),
                Instant.ofEpochMilli(r.fireAt),
                r.timeZone,
                armed.clock,
                lang,
            )
        Column(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
            Text(line.forWrapping(), style = WB.type.body, color = WB.colors.ink)
            TextLink(stringResource(R.string.remove_reminder), { armed.onRemove(r.key) })
        }
    }
    Column(Modifier.selectableGroup()) {
        Choice(stringResource(R.string.sound_horn), settings.reminderSound == ReminderSound.Horn) {
            update { it.copy(reminderSound = ReminderSound.Horn) }
        }
        Choice(stringResource(R.string.sound_quiet), settings.reminderSound == ReminderSound.Quiet) {
            update { it.copy(reminderSound = ReminderSound.Quiet) }
        }
    }
    val gate = remember { AndroidNotificationGate(context) }
    val exactAllowed =
        remember(resumed) {
            Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()
        }
    val notificationsOff = remember(resumed) { !gate.notificationsAllowed() }
    val hornSilent = remember(resumed) { gate.channelState(ReminderSound.Horn) != ChannelState.Enabled }
    val restricted = remember(resumed) { gate.backgroundRestricted() }
    val status =
        buildList {
            if (notificationsOff) add(stringResource(R.string.status_notifications_off))
            if (!notificationsOff && hornSilent) add(stringResource(R.string.status_horn_silent))
            if (restricted) add(stringResource(R.string.status_restricted))
            if (!exactAllowed) add(stringResource(R.string.status_inexact))
        }
    status.forEach { Text(it, Modifier.padding(vertical = 4.dp), style = WB.type.note, color = WB.colors.ink) }
    if (restricted) {
        SettingsRow(
            stringResource(R.string.open_battery_settings),
            {
                context.startActivity(
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri()),
                )
            },
        )
    }
    HornPreview()
    SettingsRow(
        stringResource(R.string.notification_settings),
        { context.startActivity(Channels.appNotificationSettingsIntent(context)) },
        supporting = stringResource(R.string.notification_settings_explain),
    )
    if (!exactAllowed && Build.VERSION.SDK_INT >= 31) {
        SettingsRow(
            stringResource(R.string.allow_exact_title),
            {
                context.startActivity(
                    Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, "package:${context.packageName}".toUri()),
                )
            },
            supporting = stringResource(R.string.allow_exact_explain),
        )
    }
}

/**
 * `Share anonymous route counts`, opt-in (off until the rider turns it on).
 * Only a build with the route counter shows it (BuildConfig.TELEMETRY_AVAILABLE);
 * v1 has none, so there is no switch.
 */
@Composable
internal fun RouteCountsToggle(
    settings: AppSettings,
    update: ((AppSettings) -> AppSettings) -> Unit,
) {
    if (!BuildConfig.TELEMETRY_AVAILABLE) return
    Toggle(stringResource(R.string.telemetry), stringResource(R.string.telemetry_explain), settings.telemetryEnabled) { on ->
        update { it.copy(telemetryEnabled = on) }
    }
}

/**
 * `Wave motion` (Settings → Display; motion spec §7): on by default.
 * Off, the panel's wave drift and the boat's bob stop; the boats still step
 * with the timetable. The label and the footer (the one sentence that says
 * what the boat is) are the engine's.
 */
@Composable
internal fun WaveMotionToggle(
    settings: AppSettings,
    update: ((AppSettings) -> AppSettings) -> Unit,
) {
    val words = waveMotionWords(rememberEngineLanguage())
    Toggle(words.label, words.footer, settings.waveMotion) { on -> update { it.copy(waveMotion = on) } }
}

/** `Light on the 3D map` (Settings → Display): the hour's light, or one the rider picks. The words are the engine's. */
@Composable
internal fun MapLightChoice(
    settings: AppSettings,
    update: ((AppSettings) -> AppSettings) -> Unit,
) {
    val lang = rememberEngineLanguage()
    val chosen = MapLight.of(settings.mapLight)
    Subheader(tr(lang, "mapLight"))
    Column(Modifier.selectableGroup()) {
        MapLight.entries.forEach { light ->
            Choice(tr(lang, "mapLight.${light.id}"), light == chosen) { update { it.copy(mapLight = light.id) } }
        }
    }
}

/** What `Reset all data` removes; the route-count choice is named only in a build that offers it. */
@Composable
internal fun resetExplain(): String {
    val text = stringResource(R.string.reset_explain)
    return if (BuildConfig.TELEMETRY_AVAILABLE) "$text ${stringResource(R.string.reset_keeps_route_counts)}" else text
}

/** `Reset all data`, confirmed: everything but the route-count choice goes. */
@Composable
internal fun ResetDialog(
    onReset: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.reset_all)) },
        text = { Text(resetExplain()) },
        confirmButton = {
            TextButton({
                onDismiss()
                onReset()
            }) { Text(stringResource(R.string.reset_confirm), color = WB.colors.blue) }
        },
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
        containerColor = WB.colors.bg,
        titleContentColor = WB.colors.ink,
        textContentColor = WB.colors.ink2,
    )
}

/**
 * Settings → Display → `Language` (docs/localization.md): `Automatic`
 * (the phone's language) or one of the app's languages, each in its own
 * name. Android 13+ keeps the choice with the system (also under system
 * Settings → Apps → Language); Android 10–12 keep it on this device
 * (locale/AppLanguage.kt). Reset puts it back to the phone's language.
 */
@Composable
internal fun LanguageSection() {
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val chosen = remember(configuration) { AppLocales.chosen(context) }
    Subheader(stringResource(R.string.language))
    Column(Modifier.selectableGroup()) {
        AppLanguage.entries.forEach { language ->
            val label = language.nativeName ?: stringResource(R.string.language_automatic)
            Choice(label, language == chosen) {
                if (language != chosen) {
                    AppLocales.set(context, language, context.findActivity())
                    // Below Android 13 the resources switched just now: the widgets, the heads-up and the live
                    // notification follow at once. Android 13+ applies the pick later, and its configuration
                    // change does the same then (WhenBoatApplication.onConfigurationChanged).
                    context.graph.localesMaybeChanged()
                }
            }
        }
    }
}

private tailrec fun Context.findActivity(): Activity? =
    when (this) {
        is Activity -> this
        is ContextWrapper -> baseContext.findActivity()
        else -> null
    }
