package dev.whenboat.app.ui

import android.app.AlarmManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.content.res.Resources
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
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.compose.LifecycleResumeEffect
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.R
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.ClockPreference
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.widget.LeaveWidgetProvider
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.absoluteDate
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.operatorRanges
import java.time.Instant

/**
 * Settings as plain Material 3 list rows (components.md): ink titles with an
 * ink2 line under them, blue only as the tint of radios, switches and the odd
 * icon. Links that would only fix a real problem (exact alarms) show only
 * while there is one.
 */
@Composable
fun SettingsScreen(
    settings: AppSettings,
    snapshot: TimetableSnapshot,
    now: Instant,
    clock: ClockFormat,
    demoOn: Boolean,
    syncing: Boolean,
    actions: SettingsActions,
    returnedFrom: Screen? = null,
    onFocusReturned: () -> Unit = {},
    location: LocationUi = LocationUi(),
) {
    // Back from the commute editor, focus returns to the row that opened it: the commute's own
    // (none once it's deleted), or "Add a commute" (id null); back from the remembered trips, to their row.
    val rowIds: List<String?> = settings.commutes.map { it.id } + null
    val openers = remember(rowIds) { rowIds.associateWith { FocusRequester() } }
    val tripsOpener = remember { FocusRequester() }
    ReturnFocus(returnedFrom, onFocusReturned) { screen ->
        when (screen) {
            is Screen.EditCommute -> openers[screen.id]
            Screen.TripMemory -> tripsOpener.takeIf { settings.tripModel }
            else -> null
        }
    }
    val context = LocalContext.current
    val uri = LocalUriHandler.current
    var confirmReset by rememberSaveable { mutableStateOf(false) }
    var showLicenses by rememberSaveable { mutableStateOf(false) }
    // Permissions change in system settings: look again whenever the screen comes back.
    var resumed by remember { mutableIntStateOf(0) }
    LifecycleResumeEffect(Unit) {
        resumed++
        onPauseOrDispose {}
    }
    val pane = stringResource(R.string.settings)
    Column(
        Modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            // TalkBack says the screen it opened, not just "Back".
            .semantics { paneTitle = pane },
    ) {
        Column(
            Modifier
                .verticalScroll(rememberScrollState())
                .widthIn(max = MAX_COLUMN)
                .padding(horizontal = Space.gutter)
                .padding(top = 16.dp, bottom = 32.dp),
        ) {
            Text(stringResource(R.string.settings), Modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)

            if (settings.tripModel) {
                // The commute model: no commutes. `Your timing`, location and the way to the remembered trips.
                TimingSection(
                    settings,
                    location,
                    actions.update,
                    actions.onLocation,
                    actions.onRefreshLocation,
                    actions.onTrips,
                    resumed,
                    tripsOpener,
                    actions.onExact,
                )
            } else {
                // 1. Commutes (and the assumptions for routes you browse)
                Section(stringResource(R.string.commutes))
                settings.commutes.forEach { c ->
                    val home = snapshot.terminal(c.home)?.shortName ?: c.home
                    val work = snapshot.terminal(c.work)?.shortName ?: c.work
                    val isDefault = c.id == settings.defaultCommute?.id
                    SettingsRow(
                        c.name.ifBlank { "$home ⇄ $work" },
                        { actions.onEditCommute(c.id) },
                        supporting = stringResource(if (isDefault) R.string.default_commute else R.string.not_default),
                        modifier = Modifier.focusRequester(openers.getValue(c.id)),
                    )
                }
                SettingsRow(
                    stringResource(if (settings.commutes.isEmpty()) R.string.setup_commute else R.string.add_commute),
                    { actions.onEditCommute(null) },
                    trailing = WhenBoatIcons.Plus,
                    trailingTint = WB.colors.blue,
                    modifier = Modifier.focusRequester(openers.getValue(null)),
                )
                Subheader(stringResource(R.string.browsing_defaults), stringResource(R.string.browsing_explain))
                Stepper(stringResource(R.string.to_the_terminal), settings.browse.accessMinutes, { v ->
                    actions.update { it.copy(browse = it.browse.copy(accessMinutes = v)) }
                })
                Stepper(stringResource(R.string.boarding_margin), settings.browse.marginMinutes, { v ->
                    actions.update { it.copy(browse = it.browse.copy(marginMinutes = v)) }
                })

                // 2. From where you are: location, off by default, after the timing sections.
                LocationSection(
                    settings,
                    location,
                    actions.update,
                    actions.onLocation,
                    actions.onRefreshLocation,
                    resumed,
                    stringResource(R.string.here_mode),
                )
            }

            // 3. Leave alerts
            LeaveAlertsSection(settings, actions.update, resumed, actions.armed) { snapshot.terminal(it)?.shortName ?: it }
            // The routine heads-up is retired with the commute model.
            if (!settings.tripModel) {
                Toggle(stringResource(R.string.heads_up), stringResource(R.string.heads_up_explain), settings.headsUp) { on ->
                    actions.update { it.copy(headsUp = on) }
                }
            }

            actions.routeAlerts?.let { RouteAlertsSection(it, resumed) }

            // 4. Display: clock, language, Wave motion and the home-screen widget
            Section(stringResource(R.string.display))
            Subheader(stringResource(R.string.clock))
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
            LanguageSection()
            if (actions.bay3d) MapLightChoice(settings, actions.update)
            WaveMotionToggle(settings, actions.update)
            val widgets = remember { AppWidgetManager.getInstance(context) }
            if (widgets.isRequestPinAppWidgetSupported) {
                SettingsRow(
                    stringResource(R.string.add_widget),
                    { widgets.requestPinAppWidget(ComponentName(context, LeaveWidgetProvider::class.java), null, null) },
                    supporting = stringResource(R.string.widget_description),
                    trailing = WhenBoatIcons.Plus,
                    trailingTint = WB.colors.blue,
                )
            }

            // 5. Privacy: only the route-count switch, so only in a build with the counter (not v1).
            if (BuildConfig.TELEMETRY_AVAILABLE) {
                Section(stringResource(R.string.privacy))
                RouteCountsToggle(settings, actions.update)
            }

            actions.onSharing?.let { SharingSection(settings.sharing, it) }

            MakerCard()

            // 6. About: the timetable, attribution and links
            Section(stringResource(R.string.about))
            TimetableAbout(snapshot, syncing, now, clock, actions.onSyncNow)
            Text(
                attribution(snapshot, LocalContext.current.resources),
                Modifier.padding(vertical = 8.dp),
                style = WB.type.zoneNote,
                color = WB.colors.ink2,
            )
            SettingsRow(
                stringResource(R.string.privacy_policy),
                { uri.openUri(BuildConfig.PRIVACY_URL) },
                trailing = WhenBoatIcons.External,
            )
            SettingsRow(stringResource(R.string.terms), { uri.openUri(BuildConfig.TERMS_URL) }, trailing = WhenBoatIcons.External)
            // The license texts are in the app (ui/LicenseEntry.kt); the page is linked from there.
            SettingsRow(stringResource(R.string.licenses), { showLicenses = true })
            SettingsRow(stringResource(R.string.support), { uri.openUri(BuildConfig.SUPPORT_URL) }, trailing = WhenBoatIcons.External)
            Text(
                "${stringResource(R.string.app_name)} ${BuildConfig.VERSION_NAME}",
                Modifier.padding(top = 8.dp),
                style = WB.type.zoneNote,
                color = WB.colors.ink2,
            )

            // 7. Reset
            Section(stringResource(R.string.reset))
            SettingsRow(stringResource(R.string.reset_all), {
                confirmReset = true
            }, supporting = stringResource(R.string.reset_explain), trailing = null)

            if (BuildConfig.DEMO_ALLOWED) {
                Section(stringResource(R.string.debug))
                Toggle(stringResource(R.string.demo_marker), stringResource(R.string.demo_explain), demoOn, actions.onDemo)
            }
        }
    }
    if (showLicenses) LicensesDialog(onDismiss = { showLicenses = false })
    if (confirmReset) ResetDialog(onReset = actions.onReset, onDismiss = { confirmReset = false })
}

/** About's timetable: its version and dates, and `Update now` with how the last try went (none for a demo timetable). */
@Composable
internal fun TimetableAbout(
    snapshot: TimetableSnapshot,
    syncing: Boolean,
    now: Instant,
    clock: ClockFormat,
    onSyncNow: () -> Unit,
) {
    Text(
        timetableSummary(snapshot, LocalContext.current.resources, rememberEngineLanguage()),
        Modifier.padding(vertical = 4.dp),
        style = WB.type.note,
        color = WB.colors.ink,
    )
    if (!snapshot.synthetic) {
        SettingsRow(
            stringResource(R.string.update_now),
            onSyncNow,
            supporting = syncStatus(snapshot, syncing, now, clock),
            trailing = null,
            enabled = !syncing,
        )
    }
}

/** `Updating…`, `Updated Mon Dec 7, 4:52 PM`, or that the last try failed and the saved timetable is still used. */
@Composable
private fun syncStatus(
    s: TimetableSnapshot,
    syncing: Boolean,
    now: Instant,
    clock: ClockFormat,
): String? {
    val last = s.lastSyncAt
    val lang = rememberEngineLanguage()
    return when {
        syncing -> {
            stringResource(R.string.updating)
        }

        s.lastSyncError != null -> {
            stringResource(R.string.sync_failed)
        }

        last != null -> {
            val date = localDate(last, s.timeZone)
            val day = if (date == s.today(now)) stringResource(R.string.today) else absoluteDate(date, lang)
            stringResource(R.string.sync_updated, day, fullTime(last, s.timeZone, clock, lang)).keepNumbersWhole()
        }

        else -> {
            null
        }
    }
}

/** Settings → About's timetable line, in [res]' language (English without it, for plain JVM tests). */
internal fun timetableSummary(
    s: TimetableSnapshot,
    res: Resources? = null,
    lang: String = ENGLISH,
): String {
    val m = s.manifest ?: return res.text(R.string.summary_none, "No timetable downloaded yet.")
    val cov = m.schedule.coverage
    val range =
        cov?.let { "${absoluteDate(it.start, lang)} – ${absoluteDate(addDays(it.end, -1), lang)}" }
            ?: res.text(R.string.summary_coverage_unknown, "coverage unknown")
    val days = s.days.keys.sorted()
    val cached =
        if (days.isEmpty()) {
            res.text(R.string.summary_no_days, "no days saved")
        } else {
            val first = absoluteDate(days.first(), lang)
            val last = absoluteDate(days.last(), lang)
            res?.getQuantityString(R.plurals.summary_days_saved, days.size, days.size, first, last)
                ?: "${days.size} days saved offline ($first – $last)"
        }
    // Each operator's own last date, in the engine's words: one can run out before another.
    val ranges = operatorRanges(m.schedule.operators, s.synthetic, lang)
    val name =
        if (s.synthetic) {
            res.text(R.string.summary_demo, "Demo timetable (synthetic)")
        } else {
            s.sourceName() ?: m.schedule.source.name
        }
    val version = m.schedule.version
    return if (ranges.isNotEmpty()) {
        val joined = ranges.joinToString(" · ")
        res?.getString(R.string.summary_ranges, joined, version, cached) ?: "$joined · version $version · $cached"
    } else {
        res?.getString(R.string.summary_verified, name, version, range, cached) ?: "$name · version $version · verified $range · $cached"
    }
}

/** [res]' words for [id], or the English ones without resources (plain JVM tests). */
private fun Resources?.text(
    id: Int,
    english: String,
): String = this?.getString(id) ?: english

/** The one attribution wording, as the service manifest gives it (service/src/regions/sfbay.ts) and the web shows it. */
internal const val FALLBACK_ATTRIBUTION = "Timetable data from San Francisco Bay Ferry."

/** Every operator's credit, as the manifest words it, then the one independence line. */
internal fun attribution(
    s: TimetableSnapshot,
    res: Resources? = null,
): String {
    val credits =
        s.manifest
            ?.operators
            .orEmpty()
            .map { it.attribution }
            .ifEmpty { listOf(FALLBACK_ATTRIBUTION) }
    val many = credits.size > 1
    val whom = if (many) "any ferry operator" else "the operator"
    val independent =
        res?.getString(if (many) R.string.independent_many else R.string.independent_one)
            ?: "WhenBoat is an independent app and is not affiliated with or endorsed by $whom. Always check official notices."
    // The operators' credits are the timetable's own words (never translated); the independence line is ours.
    return "${credits.joinToString(" ")} $independent"
}

@Composable
internal fun Section(title: String) {
    Label(title, Modifier.padding(top = 32.dp, bottom = 4.dp).semantics { heading() })
}

/** A title inside a section (`Routes you browse`, `Clock`), with an optional explanation under it. */
@Composable
internal fun Subheader(
    title: String,
    explain: String? = null,
) {
    Column(Modifier.padding(top = 12.dp, bottom = 4.dp)) {
        Text(title, style = WB.type.body.copy(fontWeight = FontWeight.Medium), color = WB.colors.ink)
        explain?.let { Text(it, style = WB.type.zoneNote, color = WB.colors.ink2) }
    }
}

/** One Material 3 list row: an ink title, an optional ink2 line, an optional trailing icon. */
@Composable
fun SettingsRow(
    title: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    trailing: ImageVector? = WhenBoatIcons.Chevron,
    trailingTint: Color = WB.colors.ink2,
    enabled: Boolean = true,
) {
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, style = WB.type.body, color = WB.colors.ink)
            supporting?.let { Text(it, style = WB.type.zoneNote, color = WB.colors.ink2) }
        }
        trailing?.let { Icon(it, contentDescription = null, tint = trailingTint, modifier = Modifier.size(20.dp)) }
    }
}

@Composable
internal fun Choice(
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
                    uncheckedBorderColor = WB.colors.control,
                ),
        )
    }
}

/** Plays the bundled horn. Only ever on an explicit tap. */
@Composable
internal fun HornPreview() {
    val context = LocalContext.current
    var player by remember { mutableStateOf<MediaPlayer?>(null) }
    DisposableEffect(Unit) { onDispose { player?.release() } }
    SettingsRow(stringResource(R.string.preview_horn), {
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
    }, trailing = WhenBoatIcons.Speaker, trailingTint = WB.colors.blue)
}
