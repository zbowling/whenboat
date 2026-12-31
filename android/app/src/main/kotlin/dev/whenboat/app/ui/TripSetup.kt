// The commute model's setup (docs/domain/commute-model.md section 1): the
// first-run ask, `Finding your terminal…`, and the terminal list that stands
// in when location can't choose. The copy is the spec's, per product
// (strings.xml; Woodstock overrides its own).
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.welcomeText

/** A terminal the list offers: its id and the name as the product shows it. */
data class TerminalChoice(
    val id: String,
    val name: String,
)

data class SetupActions(
    val onUseLocation: () -> Unit = {},
    /** `Pick a terminal myself` while `Finding your terminal…` shows. */
    val onStopFinding: () -> Unit = {},
    val onTerminal: (String) -> Unit = {},
    val onOpenSettings: () -> Unit = {},
)

/** What stands in front of the main screen while [setup] isn't [SetupUi.None]. */
@Composable
fun TripSetupScreen(
    setup: SetupUi,
    terminals: List<TerminalChoice>,
    actions: SetupActions,
    /** The first launch's screens, this one the first; null leaves its place out. */
    count: Int? = null,
) {
    val lang = rememberEngineLanguage()
    val title =
        when (setup) {
            SetupUi.Ask -> stringResource(R.string.trip_ask_headline)
            SetupUi.Finding -> stringResource(R.string.trip_finding)
            is SetupUi.Pick -> stringResource(R.string.trip_pick_title)
            else -> ""
        }
    Column(
        Modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .semantics { if (title.isNotEmpty()) paneTitle = title },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (setup == SetupUi.Ask && count != null) WelcomeTop(1, count, onBack = null)
        Column(
            Modifier
                .widthIn(max = MAX_COLUMN)
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .arrives(setup::class, comesIn = true)
                .padding(horizontal = Space.gutter, vertical = 24.dp),
            verticalArrangement = if (setup is SetupUi.Pick) Arrangement.Top else Arrangement.Center,
        ) {
            when (setup) {
                SetupUi.Ask -> {
                    Ask()
                }

                SetupUi.Finding -> {
                    Finding(title)
                    // A slow fix never holds the rider here.
                    Spacer(Modifier.height(16.dp))
                    QuietPick(actions.onStopFinding)
                }

                is SetupUi.Pick -> {
                    Pick(setup.reason, terminals, actions)
                }

                else -> {}
            }
        }
        if (setup == SetupUi.Ask) {
            // `Continue` stays in reach however long the words above it run (the study's frame 4a).
            Column(
                Modifier
                    .widthIn(max = MAX_COLUMN)
                    .fillMaxWidth()
                    .padding(horizontal = Space.gutter)
                    .padding(bottom = 16.dp),
            ) {
                val next = if (Variant.current == Variant.Woodstock) "whereNext.dock" else "whereNext.terminal"
                Text(
                    welcomeText(lang, next),
                    Modifier.fillMaxWidth().padding(vertical = 12.dp),
                    style = WB.type.note,
                    color = WB.colors.ink2,
                )
                PrimaryButton(
                    welcomeText(lang, "continue"),
                    actions.onUseLocation,
                    clickLabel = stringResource(R.string.trip_ask_use_hint),
                )
            }
        }
    }
}

@Composable
private fun Ask() {
    Mark(Modifier.height(40.dp))
    Spacer(Modifier.height(24.dp))
    Text(stringResource(R.string.trip_ask_headline), Modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
    Text(stringResource(R.string.trip_ask_reason), Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink)
    Text(stringResource(R.string.trip_ask_promise), Modifier.padding(top = 12.dp), style = WB.type.note, color = WB.colors.ink2)
}

/** `Pick a terminal myself` / `I'll pick`: quiet, and never raises a prompt. */
@Composable
private fun QuietPick(onPick: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.Center) {
        TextLink(stringResource(R.string.trip_ask_pick), onPick)
    }
}

/** `Finding your terminal…` with the system's own progress indicator, so a 15 s wait doesn't look hung. */
@Composable
private fun Finding(title: String) {
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            title,
            Modifier.semantics {
                heading()
                liveRegion = LiveRegionMode.Polite
            },
            style = WB.type.title,
            color = WB.colors.ink,
        )
        Spacer(Modifier.height(24.dp))
        // Decoration for a screen reader: the words above are the status, said once.
        CircularProgressIndicator(Modifier.size(32.dp).clearAndSetSemantics {}, color = WB.colors.blue, strokeWidth = 3.dp)
    }
}

@Composable
private fun Pick(
    reason: PickReason,
    terminals: List<TerminalChoice>,
    actions: SetupActions,
) {
    Text(stringResource(R.string.trip_pick_title), Modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
    val line =
        when (reason) {
            PickReason.Approximate -> stringResource(R.string.trip_pick_approximate)
            PickReason.NoFix -> stringResource(R.string.trip_pick_no_fix)
            PickReason.Far -> stringResource(R.string.trip_pick_far)
            PickReason.Chosen, PickReason.Refused -> null
        }
    line?.let { Text(it, Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink) }
    if (reason == PickReason.Approximate) TextLink(stringResource(R.string.open_settings), actions.onOpenSettings)
    Spacer(Modifier.height(16.dp))
    terminals.forEach { t ->
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .clickable(role = Role.Button) { actions.onTerminal(t.id) },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(t.name, style = WB.type.stopName, color = WB.colors.ink)
        }
        Hairline()
    }
    Text(stringResource(R.string.trip_pick_footer), Modifier.padding(top = 16.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
}
