// `From where you are` (docs/domain/travel-time.md, "Opt-in and
// permissions"): one Settings section, shared by WhenBoat (after the timing
// sections, before Leave alerts) and Woodstock (after Your timing). Off by
// default. Its switch is the only thing that can raise the OS prompt; the
// main screen never nags. Status rows follow the notifications pattern: what
// is wrong in words, then the fix.
package dev.whenboat.app.ui

import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.R
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AccessMode
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.theme.WB

/** `/licenses#travel`: the OpenStreetMap travel-time table's licence, attribution and offer (ODbL). */
val TRAVEL_DATA_URL: String = "${BuildConfig.LICENSES_URL}#travel"

/**
 * The section. [onToggle] turns the switch on (asking for location if it
 * isn't granted) or off (dropping everything in memory); [onRefresh] reads
 * the grant again, whenever [resumed] changes (back from system settings).
 * [modeLabel] is `Getting there when browsing` (WhenBoat) or `Getting there`
 * (Woodstock).
 */
@Suppress("LongParameterList") // The section's state, its two actions and the product's own words.
@Composable
internal fun LocationSection(
    settings: AppSettings,
    location: LocationUi,
    update: ((AppSettings) -> AppSettings) -> Unit,
    onToggle: (Boolean) -> Unit,
    onRefresh: () -> Unit,
    resumed: Int,
    modeLabel: String,
) {
    val context = LocalContext.current
    val uri = LocalUriHandler.current
    LaunchedEffect(resumed) { onRefresh() }
    Section(stringResource(R.string.here_section))
    Toggle(stringResource(R.string.here_toggle), null, settings.estimateFromLocation, onToggle)
    if (settings.estimateFromLocation) {
        val appDetails = {
            context.startActivity(
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri()),
            )
        }
        when (location.access) {
            LocationAccess.Denied -> {
                StatusWithFix(stringResource(R.string.here_location_off), appDetails)
            }

            LocationAccess.DeviceOff -> {
                StatusWithFix(stringResource(R.string.here_location_off)) {
                    context.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
                }
            }

            LocationAccess.Approximate -> {
                StatusWithFix(stringResource(R.string.here_precise_off), appDetails)
            }

            LocationAccess.Precise -> {}
        }
        Subheader(modeLabel)
        Column(Modifier.selectableGroup()) {
            Choice(stringResource(R.string.mode_walk), settings.browse.mode != AccessMode.Drive) {
                update { it.copy(browse = it.browse.copy(mode = AccessMode.Walk)) }
            }
            Choice(stringResource(R.string.mode_drive), settings.browse.mode == AccessMode.Drive) {
                update { it.copy(browse = it.browse.copy(mode = AccessMode.Drive)) }
            }
        }
        // Stored as null until the rider sets it: until then the terminal's usual value applies.
        val parking = settings.browse.parkingMinutes ?: location.usualParking
        if (settings.browse.mode == AccessMode.Drive && parking != null) {
            Stepper(stringResource(R.string.parking_minutes), parking, "min", { v ->
                update { it.copy(browse = it.browse.copy(parkingMinutes = v)) }
            })
        }
    }
    Text(stringResource(R.string.here_footer), Modifier.padding(top = 8.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
    TextLink(stringResource(R.string.here_about_data), { runCatching { uri.openUri(TRAVEL_DATA_URL) } }, style = WB.type.zoneNote)
}

/** A status line and `Open Settings`, as the leave-alert rows do it. */
@Composable
private fun StatusWithFix(
    status: String,
    open: () -> Unit,
) {
    Text(status, Modifier.padding(vertical = 4.dp), style = WB.type.note, color = WB.colors.ink)
    SettingsRow(stringResource(R.string.open_settings), open)
}
