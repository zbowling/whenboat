// `Turn on location` (docs/design/mode-picker.md, "With location off"): why a
// greyed control needs it, how to allow it in Android's settings, and a
// custom time without it. The words are the engine's (`location.*`). Both
// flavors use it.
package dev.whenboat.app.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.tr

/** What the rider tapped to get here: the sheet's reason is about that. */
enum class LocationReason { Distance, OnMyWay }

/** What the sheet can do about it, from the grant and whether Android would still ask. */
internal enum class LocationFix {
    /** `Use my location`: the switch, and Android's own question where the grant is missing. */
    Ask,

    /** Android won't ask again: the app's page in Settings, with the steps. */
    AppSettings,

    /** Location is off for the whole phone: Android's location settings. */
    PhoneSettings,
}

internal fun locationFix(
    access: LocationAccess,
    asksAgain: Boolean,
): LocationFix =
    when (access) {
        LocationAccess.DeviceOff -> LocationFix.PhoneSettings
        LocationAccess.Precise -> LocationFix.Ask
        LocationAccess.Denied, LocationAccess.Approximate -> if (asksAgain) LocationFix.Ask else LocationFix.AppSettings
    }

data class LocationSheetActions(
    val onUse: () -> Unit = {},
    val onAppSettings: () -> Unit = {},
    val onPhoneSettings: () -> Unit = {},
    val onCustomTime: () -> Unit = {},
    val onDismiss: () -> Unit = {},
)

/** Flow: docs/flows/time-to-terminal.md#invite-the-rider-to-turn-location-on */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LocationSheet(
    reason: LocationReason,
    access: LocationAccess,
    asksAgain: Boolean,
    accessTo: AccessTo,
    actions: LocationSheetActions,
) {
    ModalBottomSheet(
        onDismissRequest = actions.onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = WB.colors.bg,
        contentColor = WB.colors.ink,
    ) {
        LocationSheetContent(reason, access, asksAgain, accessTo, actions)
    }
}

@Composable
internal fun LocationSheetContent(
    reason: LocationReason,
    access: LocationAccess,
    asksAgain: Boolean,
    accessTo: AccessTo,
    actions: LocationSheetActions,
) {
    val lang = rememberEngineLanguage()
    val app = stringResource(R.string.app_name)
    val place = if (accessTo == AccessTo.Dock) "dock" else "terminal"
    val approximate = access == LocationAccess.Approximate
    val fix = locationFix(access, asksAgain)
    val why =
        when {
            approximate -> tr(lang, "location.preciseReason.$place", "app" to app)
            reason == LocationReason.OnMyWay -> tr(lang, "location.reason.onMyWay")
            else -> tr(lang, "location.reason.$place", "app" to app)
        }
    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = Space.gutter)
            .navigationBarsPadding()
            .padding(bottom = 24.dp),
    ) {
        Text(
            tr(lang, if (approximate) "location.preciseTitle" else "location.title"),
            Modifier.semantics { heading() },
            style = WB.type.title,
            color = WB.colors.ink,
        )
        Text(why, Modifier.padding(top = 8.dp), style = WB.type.body, color = WB.colors.ink)
        Text(tr(lang, "location.promise"), Modifier.padding(top = 8.dp), style = WB.type.note, color = WB.colors.ink2)
        when (fix) {
            LocationFix.Ask -> {}

            LocationFix.PhoneSettings -> {
                Text(tr(lang, "location.android.phoneOff"), Modifier.padding(top = 16.dp), style = WB.type.body, color = WB.colors.ink)
            }

            LocationFix.AppSettings -> {
                Steps(
                    listOfNotNull(
                        tr(lang, "location.android.permission"),
                        tr(lang, "location.android.whileUsing").takeUnless { approximate },
                        tr(lang, "location.android.precise"),
                    ),
                )
            }
        }
        Button(
            onClick =
                when (fix) {
                    LocationFix.Ask -> actions.onUse
                    LocationFix.AppSettings -> actions.onAppSettings
                    LocationFix.PhoneSettings -> actions.onPhoneSettings
                },
            modifier = Modifier.padding(top = 24.dp).fillMaxWidth().heightIn(min = 50.dp),
            shape = WB.shapes.button,
            colors = ButtonDefaults.buttonColors(containerColor = WB.colors.blue, contentColor = WB.colors.bg),
        ) {
            Text(
                tr(
                    lang,
                    if (fix ==
                        LocationFix.Ask
                    ) {
                        "location.use"
                    } else {
                        "location.openSettings"
                    },
                ),
                style = WB.type.link,
                color = WB.colors.bg,
            )
        }
        TextLink(tr(lang, "location.custom"), actions.onCustomTime, Modifier.padding(top = 8.dp))
        TextLink(tr(lang, "location.notNow"), actions.onDismiss, color = WB.colors.ink2)
    }
}

/** `1 Tap Permissions, then Location.`: what to do on the page the button opens. */
@Composable
private fun Steps(steps: List<String>) {
    Column(Modifier.padding(top = 16.dp)) {
        steps.forEachIndexed { i, step ->
            Row(Modifier.padding(top = if (i == 0) 0.dp else 8.dp).semantics(mergeDescendants = true) {}) {
                Text("${i + 1}", Modifier.widthIn(min = 24.dp), style = WB.type.body, color = WB.colors.ink2)
                Text(step, style = WB.type.body, color = WB.colors.ink)
            }
        }
    }
}
