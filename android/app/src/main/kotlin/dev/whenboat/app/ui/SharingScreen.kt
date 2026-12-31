// `Help improve WhenBoat?` (docs/flows/sharing.md): the full screen with the
// three choices, its page of switches, and the same choices in Settings.
package dev.whenboat.app.ui

import androidx.activity.compose.BackHandler
import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.SharedKind
import dev.whenboat.core.engine.SharingAction
import dev.whenboat.core.engine.SharingChoice

/** What this product can share: the distance is an On my way trip's, and the Horizon OS build has no crash reports. */
private val offeredKinds =
    SharedKind.entries.filter {
        when (it) {
            SharedKind.Crashes -> !BuildConfig.HORIZON_OS
            SharedKind.Features -> true
            SharedKind.Distance -> Variant.onMyWay
        }
    }

@get:StringRes
private val SharedKind.title
    get() =
        when (this) {
            SharedKind.Crashes -> R.string.sharing_crashes
            SharedKind.Features -> R.string.sharing_features
            SharedKind.Distance -> R.string.sharing_distance
        }

@get:StringRes
private val SharedKind.line
    get() =
        when (this) {
            SharedKind.Crashes -> R.string.sharing_crashes_line
            SharedKind.Features -> R.string.sharing_features_line
            SharedKind.Distance -> R.string.sharing_distance_line
        }

@get:StringRes
private val SharedKind.detail
    get() =
        when (this) {
            SharedKind.Crashes -> R.string.sharing_crashes_detail
            SharedKind.Features -> R.string.sharing_features_detail
            SharedKind.Distance -> R.string.sharing_distance_detail
        }

/** The full screen. [onLeave]: Back without a choice, which keeps sharing off. */
@Composable
fun SharingScreen(
    onChoose: (SharingAction) -> Unit,
    onLeave: () -> Unit,
    /** Over the page: the first launch's own top, given what its Back does here. */
    top: @Composable (onBack: () -> Unit) -> Unit = {},
) {
    var picking by rememberSaveable { mutableStateOf(false) }
    var kinds by rememberSaveable { mutableStateOf(emptyList<String>()) }
    val title = stringResource(if (picking) R.string.sharing_custom else R.string.sharing_title)
    val back = {
        if (picking) {
            // Nothing half-chosen waits behind the three choices.
            picking = false
            kinds = emptyList()
        } else {
            onLeave()
        }
    }
    BackHandler(onBack = back)
    // At accessibility text sizes the buttons end the scrolling column, so the words above them stay readable.
    val large = LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE
    val buttons: @Composable ColumnScope.() -> Unit = {
        if (picking) {
            PrimaryButton(stringResource(R.string.sharing_done), { onChoose(SharingAction.Custom(kinds)) })
        } else {
            // The same button twice: saying no is as easy as saying yes.
            PrimaryButton(stringResource(R.string.sharing_recommended), { onChoose(SharingAction.Recommended) })
            Spacer(Modifier.height(8.dp))
            PrimaryButton(stringResource(R.string.sharing_nothing), { onChoose(SharingAction.Nothing) })
            Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.Center) {
                TextLink(stringResource(R.string.sharing_custom), { picking = true })
            }
        }
    }
    // Each page opens at its top, however far the other was scrolled.
    val scroll = key(picking) { rememberScrollState() }
    Column(
        Modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .semantics { paneTitle = title },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        top(back)
        Column(
            Modifier
                .widthIn(max = MAX_COLUMN)
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(scroll)
                .padding(horizontal = Space.gutter, vertical = 24.dp),
            verticalArrangement = if (picking) Arrangement.Top else Arrangement.Center,
        ) {
            Text(title, Modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
            if (picking) KindSwitches(kinds) { kinds = it } else Offer()
            if (large) {
                Spacer(Modifier.height(24.dp))
                buttons()
            }
        }
        if (!large) {
            Column(
                Modifier
                    .widthIn(max = MAX_COLUMN)
                    .fillMaxWidth()
                    .padding(horizontal = Space.gutter)
                    .padding(bottom = 16.dp),
                content = buttons,
            )
        }
    }
}

@Composable
private fun Offer() {
    Text(stringResource(R.string.sharing_intro), Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
    offeredKinds.forEach { kind ->
        Column(Modifier.padding(top = 16.dp).semantics(mergeDescendants = true) {}) {
            Text(stringResource(kind.title), style = WB.type.stopName, color = WB.colors.ink)
            Text(stringResource(kind.line), style = WB.type.note, color = WB.colors.ink2)
        }
    }
    if (SharedKind.Crashes in
        offeredKinds
    ) {
        Text(stringResource(R.string.sharing_id), Modifier.padding(top = 20.dp), style = WB.type.note, color = WB.colors.ink)
    }
    val age = "${stringResource(R.string.sharing_age)} ${stringResource(R.string.sharing_change)}"
    Text(age, Modifier.padding(top = 12.dp), style = WB.type.note, color = WB.colors.ink2)
}

@Composable
private fun KindSwitches(
    kinds: List<String>,
    onChange: (List<String>) -> Unit,
) {
    offeredKinds.forEach { kind ->
        Toggle(stringResource(kind.title), stringResource(kind.detail), kind.wire in kinds) { on ->
            onChange(if (on) kinds + kind.wire else kinds - kind.wire)
        }
    }
}

/** Settings → `Help improve WhenBoat`. A rider who hasn't chosen shares nothing, and that is what it shows. */
@Composable
internal fun SharingSection(
    choice: SharingChoice,
    onChoose: (SharingAction) -> Unit,
) {
    Section(stringResource(R.string.sharing_section))
    val custom = choice.choice == SharingChoice.Choice.Custom
    val recommended = choice.choice == SharingChoice.Choice.Recommended
    Column(Modifier.selectableGroup()) {
        Choice(stringResource(R.string.sharing_recommended), recommended) { onChoose(SharingAction.Recommended) }
        Choice(stringResource(R.string.sharing_nothing), !custom && !recommended) { onChoose(SharingAction.Nothing) }
        Choice(stringResource(R.string.sharing_custom), custom) { if (!custom) onChoose(SharingAction.Custom(emptyList())) }
    }
    if (custom) {
        KindSwitches(choice.kinds) { onChoose(SharingAction.Custom(it)) }
    } else {
        if (SharedKind.Crashes in
            offeredKinds
        ) {
            Text(
                stringResource(R.string.sharing_id),
                Modifier.padding(vertical = 4.dp),
                style = WB.type.zoneNote,
                color = WB.colors.ink2,
            )
        }
    }
    Text(stringResource(R.string.sharing_age), Modifier.padding(vertical = 4.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
}
