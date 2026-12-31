// Woodstock's settings (docs/design/woodstock.md, "Settings"): a plain
// Material 3 list in `ink`, with WhenBoat's own rows, in this order:
// your timing (time to each dock, margin), from where you are (location),
// leave alerts, route alerts, display (only `Wave motion`, the motion spec's switch),
// privacy, about, reset.
// No commutes or Mac sections, and no clock choice: the 24-hour clock follows the system.
package dev.whenboat.app.woodstock

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.R
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.FALLBACK_ATTRIBUTION
import dev.whenboat.app.ui.LanguageSection
import dev.whenboat.app.ui.LeaveAlertsSection
import dev.whenboat.app.ui.LicensesDialog
import dev.whenboat.app.ui.LocationSection
import dev.whenboat.app.ui.LocationUi
import dev.whenboat.app.ui.MakerCard
import dev.whenboat.app.ui.MapLightChoice
import dev.whenboat.app.ui.ResetDialog
import dev.whenboat.app.ui.ReturnFocus
import dev.whenboat.app.ui.RouteAlertsSection
import dev.whenboat.app.ui.RouteCountsToggle
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.Section
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsRow
import dev.whenboat.app.ui.SharingSection
import dev.whenboat.app.ui.Stepper
import dev.whenboat.app.ui.TimetableAbout
import dev.whenboat.app.ui.TimingSection
import dev.whenboat.app.ui.Toggle
import dev.whenboat.app.ui.WaveMotionToggle
import dev.whenboat.app.ui.WhenBoatIcons
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.ClockFormat
import java.time.Instant

@Composable
fun WoodstockSettingsScreen(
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
    // Back from the remembered trips, focus returns to the row that opened them.
    val tripsOpener = remember { FocusRequester() }
    ReturnFocus(returnedFrom, onFocusReturned) { screen -> tripsOpener.takeIf { screen == Screen.TripMemory && settings.tripModel } }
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
                // The commute model: the pace, the buffer, each dock's own time, location and the way to the remembered trips.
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
                // 1. Your timing: the time to each dock (the footer's `8 min to the dock`) and the margin.
                Section(stringResource(R.string.your_timing))
                listOf(Docks.ALAMEDA, Docks.JACK_LONDON).forEach { dock ->
                    Stepper(
                        stringResource(R.string.time_to_dock, Docks.label(snapshot, dock)),
                        settings.minutesToTerminal[dock] ?: settings.browse.accessMinutes,
                        { v -> actions.update { it.copy(minutesToTerminal = it.minutesToTerminal + (dock to v)) } },
                    )
                }
                Stepper(stringResource(R.string.margin), settings.browse.marginMinutes, { v ->
                    actions.update { it.copy(browse = it.browse.copy(marginMinutes = v)) }
                })

                // 2. From where you are: WhenBoat's section, in Woodstock's words (`Getting there`, the dock).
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

            // 3. Leave alerts: WhenBoat's, without the commute heads-up.
            LeaveAlertsSection(settings, actions.update, resumed, actions.armed) { Docks.label(snapshot, it) }

            actions.routeAlerts?.let { RouteAlertsSection(it, resumed) }

            // 4. Display: the language (as WhenBoat's) and WhenBoat's `Wave motion` switch (the track's drift and bob).
            Section(stringResource(R.string.display))
            LanguageSection()
            if (actions.bay3d) MapLightChoice(settings, actions.update)
            WaveMotionToggle(settings, actions.update)

            // 5. Privacy: the route-count switch (only in a build with the counter, not v1) and the policy.
            Section(stringResource(R.string.privacy))
            RouteCountsToggle(settings, actions.update)
            SettingsRow(
                stringResource(R.string.privacy_policy),
                { uri.openUri(BuildConfig.PRIVACY_URL) },
                trailing = WhenBoatIcons.External,
            )

            actions.onSharing?.let { SharingSection(settings.sharing, it) }

            MakerCard()

            // 6. About: the name and version, the timetable, the one attribution wording with "not affiliated" right after it.
            Section(stringResource(R.string.about))
            Text(
                "${stringResource(R.string.woodstock_full_name)} ${BuildConfig.VERSION_NAME}",
                Modifier.padding(vertical = 4.dp),
                style = WB.type.body,
                color = WB.colors.ink,
            )
            TimetableAbout(shuttleTimetable(snapshot), syncing, now, clock, actions.onSyncNow)
            Text(
                "${attributionOf(snapshot)} ${stringResource(R.string.not_affiliated)}",
                Modifier.padding(vertical = 8.dp),
                style = WB.type.zoneNote,
                color = WB.colors.ink2,
            )
            SettingsRow(stringResource(R.string.terms), { uri.openUri(BuildConfig.TERMS_URL) }, trailing = WhenBoatIcons.External)
            // The license texts are in the app (ui/LicenseEntry.kt); the page is linked from there.
            SettingsRow(stringResource(R.string.licenses), { showLicenses = true })
            SettingsRow(stringResource(R.string.support), { uri.openUri(BuildConfig.SUPPORT_URL) }, trailing = WhenBoatIcons.External)

            // 7. Reset: also forgets the direction and both dock times.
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

/** [snapshot] with the dates of the shuttle's operator alone, though the timetable holds every operator's. */
internal fun shuttleTimetable(snapshot: TimetableSnapshot): TimetableSnapshot {
    val manifest = snapshot.manifest
    val id = manifest?.operators?.firstOrNull()?.id
    val own = manifest?.schedule?.operators?.firstOrNull { it.id == id } ?: return snapshot
    return snapshot.copy(manifest = manifest.copy(schedule = manifest.schedule.copy(coverage = own.coverage, operators = null)))
}

/**
 * The operator's attribution as the timetable states it, else the one wording
 * WhenBoat uses (`Timetable data from San Francisco Bay Ferry.`). The demo's
 * synthetic operator says it isn't real ferry times.
 */
internal fun attributionOf(snapshot: TimetableSnapshot): String =
    snapshot.manifest
        ?.operators
        ?.firstOrNull()
        ?.attribution ?: FALLBACK_ATTRIBUTION
