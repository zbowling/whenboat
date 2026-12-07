// Settings → Open-source licenses: the open-source components in the app, with
// the full text of each license read from the APK (assets/licenses/), so a
// rider can read them without a connection. The Apache License 2.0 (section
// 4a) and the SIL Open Font License 1.1 (condition 2) both ask that the
// license reach whoever gets the software; a link to a web page alone doesn't
// do that offline. The page (whenboat.com/licenses) stays one tap away for the
// data sources, the sound and the mark.
package dev.whenboat.app.ui

import android.content.res.AssetManager
import androidx.annotation.StringRes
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
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB

/** One license the app ships under: what it covers, and its full text in the APK. */
data class LicenseEntry(
    /** The license's name, as a heading. */
    @param:StringRes val title: Int,
    /** The components it covers, and their copyright line where the license asks for it. */
    @param:StringRes val covers: Int,
    /** The asset holding the full license text. */
    val asset: String,
) {
    fun text(assets: AssetManager): String =
        assets
            .open(asset)
            .bufferedReader()
            .use { it.readText() }
            .trim()
}

/**
 * Every third-party license in the Android app (both flavors), matching
 * THIRD_PARTY_NOTICES.md and whenboat.com/licenses "The Android apps".
 */
val LICENSES: List<LicenseEntry> =
    listOf(
        LicenseEntry(R.string.license_apache_title, R.string.license_apache_covers, "licenses/apache-2.0.txt"),
        LicenseEntry(R.string.license_ofl_title, R.string.license_ofl_covers, "licenses/arimo-OFL.txt"),
    )

/** The full-screen licenses reader, over Settings. Back, or the system back gesture, closes it. */
@Composable
fun LicensesDialog(onDismiss: () -> Unit) {
    val assets = LocalContext.current.assets
    val uri = LocalUriHandler.current
    val texts = remember(assets) { LICENSES.map { it to it.text(assets) } }
    val pane = stringResource(R.string.licenses)
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Column(
            Modifier
                .fillMaxSize()
                .background(WB.colors.bg)
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .semantics { paneTitle = pane },
        ) {
            Row(Modifier.fillMaxWidth().padding(start = Space.gutter - 12.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onDismiss, modifier = Modifier.size(Space.target)) {
                    Icon(WhenBoatIcons.Back, contentDescription = stringResource(R.string.back), tint = WB.colors.blue)
                }
            }
            Column(
                Modifier
                    .verticalScroll(rememberScrollState())
                    .widthIn(max = MAX_COLUMN)
                    .padding(horizontal = Space.gutter)
                    .padding(bottom = 32.dp),
            ) {
                Text(pane, Modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
                Text(
                    stringResource(R.string.licenses_intro, stringResource(R.string.app_name)),
                    Modifier.padding(top = 8.dp),
                    style = WB.type.note,
                    color = WB.colors.ink,
                )
                SettingsRow(
                    stringResource(R.string.licenses_more),
                    { uri.openUri(BuildConfig.LICENSES_URL) },
                    supporting = stringResource(R.string.licenses_more_explain),
                    trailing = WhenBoatIcons.External,
                )
                for ((license, text) in texts) {
                    Section(stringResource(license.title))
                    Text(stringResource(license.covers), Modifier.padding(vertical = 4.dp), style = WB.type.note, color = WB.colors.ink)
                    // The license's own words, unedited.
                    Text(
                        text,
                        Modifier.padding(top = 8.dp).testTag("license:${license.asset}"),
                        style = WB.type.zoneNote,
                        color = WB.colors.ink2,
                    )
                }
            }
        }
    }
}
