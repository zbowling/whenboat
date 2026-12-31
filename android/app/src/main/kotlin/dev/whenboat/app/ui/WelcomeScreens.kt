// The first launch's screens after `Where are you leaving from?`
// (docs/flows/welcome.md): the ferries to pin, Woodstock's alerts, sharing
// and the clips, one at a time from the end side. Every word is the engine's.
package dev.whenboat.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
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
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.WelcomeStep
import dev.whenboat.core.engine.routeAlertWords
import dev.whenboat.core.engine.tr
import dev.whenboat.core.engine.welcomeText

/** One route to pin, by its terminals' names. */
data class FerryRow(
    val pair: RoutePair,
    val label: String,
)

/** An alert as it would arrive, under `Which ferries do you ride?` and Woodstock's question. */
data class ExampleAlert(
    val title: String,
    val body: String,
)

data class FerriesUi(
    /** `Near you` with location, else the terminal the trip leaves from. */
    val nearTitle: String = "",
    val near: List<FerryRow> = emptyList(),
    val more: List<FerryRow> = emptyList(),
    /** False where the build, the phone or the rider's age group has no route alerts: the screen only pins. */
    val alerts: Boolean = false,
    val example: ExampleAlert? = null,
)

data class WelcomeActions(
    /** The routes picked, and whether to turn on their alerts. */
    val onFerries: (List<RoutePair>, alerts: Boolean) -> Unit = { _, _ -> },
    /** Woodstock's `Turn on alerts`. */
    val onAlerts: () -> Unit = {},
    val onSkip: () -> Unit = {},
    val onBack: () -> Unit = {},
)

/** The top of every screen: Back or the mark, and how far along it is. [at] counts from 1. */
@Composable
internal fun WelcomeTop(
    at: Int,
    count: Int,
    onBack: (() -> Unit)?,
) {
    val lang = rememberEngineLanguage()
    val place = welcomeText(lang, "step", "n" to at, "count" to count)
    Row(
        Modifier
            .widthIn(max = MAX_COLUMN)
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .padding(horizontal = Space.gutter),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        if (onBack != null) TextLink(stringResource(R.string.back), onBack) else Mark()
        Row(
            Modifier.clearAndSetSemantics { contentDescription = place },
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            repeat(count) { i ->
                Box(
                    Modifier
                        .size(22.dp, 4.dp)
                        .clip(CircleShape)
                        .background(if (i < at) WB.colors.blue else WB.colors.rule),
                )
            }
        }
    }
}

/** A page of the first launch: [content] scrolls, and [buttons] stay in reach until the text is very large. */
@Composable
internal fun WelcomePage(
    title: String,
    top: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    buttons: @Composable ColumnScope.() -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    val large = LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE
    Column(
        modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .semantics { paneTitle = title },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        top()
        Column(
            Modifier
                .widthIn(max = MAX_COLUMN)
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = Space.gutter)
                .padding(top = 8.dp, bottom = 16.dp),
        ) {
            Text(title, Modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
            content()
            if (large) {
                Spacer(Modifier.height(24.dp))
                buttons()
            }
        }
        if (!large) {
            Hairline()
            Column(
                Modifier
                    .widthIn(max = MAX_COLUMN)
                    .fillMaxWidth()
                    .padding(horizontal = Space.gutter)
                    .padding(top = 12.dp, bottom = 12.dp),
                content = buttons,
            )
        }
    }
}

/** [step] of the first launch, sliding in from the side it is on. [sharing] draws the sharing screen under this top. */
@Composable
internal fun WelcomeScreens(
    step: WelcomeStep,
    steps: List<WelcomeStep>,
    ferries: FerriesUi,
    actions: WelcomeActions,
    sharing: @Composable (top: @Composable (onBack: () -> Unit) -> Unit) -> Unit,
) {
    val page: @Composable (WelcomeStep) -> Unit = { shown ->
        val first = shown == steps.first()
        // The first screen is `Where are you leaving from?`, answered already.
        val top: @Composable (() -> Unit) -> Unit = { back ->
            WelcomeTop(steps.indexOf(shown) + 2, steps.size + 1, back.takeUnless { first })
        }
        BackHandler(enabled = !first && shown != WelcomeStep.Sharing, onBack = actions.onBack)
        when (shown) {
            WelcomeStep.Ferries -> FerriesScreen(ferries, actions) { top(actions.onBack) }
            WelcomeStep.Alerts -> ShuttleAlertsScreen(ferries.example, actions) { top(actions.onBack) }
            WelcomeStep.Sharing -> sharing(top)
            WelcomeStep.Clips -> ClipsScreen(actions.onSkip) { top(actions.onBack) }
        }
    }
    if (LocalMoves.current) {
        AnimatedContent(
            step,
            transitionSpec = { sideways(if (targetState >= initialState) 1 else -1) },
            label = "welcome",
        ) { page(it) }
    } else {
        page(step)
    }
}

/** `Which ferries do you ride?`: nothing is picked for the rider. */
@Composable
private fun FerriesScreen(
    ui: FerriesUi,
    actions: WelcomeActions,
    top: @Composable () -> Unit,
) {
    val lang = rememberEngineLanguage()
    var ids by rememberSaveable { mutableStateOf(emptyList<String>()) }
    val all = ui.near + ui.more
    val picked = all.map { it.pair }.filter { it.key in ids }
    WelcomePage(
        welcomeText(lang, "ferries.title"),
        top,
        buttons = { PinButtons(picked, alerts = ui.alerts, actions.onFerries, actions.onSkip) },
    ) {
        Text(
            welcomeText(lang, if (ui.alerts) "ferries.body" else "ferries.bodyNoAlerts"),
            Modifier.padding(top = 8.dp),
            style = WB.type.body,
            color = WB.colors.ink,
        )
        ui.example?.let { AlertCard(it, Modifier.padding(top = 16.dp)) }
        FerryGroup(ui.nearTitle, ui.near, ids) { ids = it }
        FerryGroup(welcomeText(lang, "ferries.more"), ui.more, ids) { ids = it }
    }
}

private val RoutePair.key get() = "$a|$b"

@Composable
private fun FerryGroup(
    title: String,
    rows: List<FerryRow>,
    ids: List<String>,
    onChange: (List<String>) -> Unit,
) {
    if (rows.isEmpty()) return
    Label(title, Modifier.padding(top = 20.dp, bottom = 4.dp).semantics { heading() })
    PinRows(rows, ids, onChange)
}

/** Routes with a star each: a tap anywhere on the row fills it. */
@Composable
internal fun PinRows(
    rows: List<FerryRow>,
    ids: List<String>,
    onChange: (List<String>) -> Unit,
) {
    rows.forEach { row ->
        val on = row.pair.key in ids
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .toggleable(on, role = Role.Checkbox) { onChange(if (it) ids + row.pair.key else ids - row.pair.key) }
                .padding(vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(row.label, Modifier.weight(1f).padding(end = 12.dp), style = WB.type.stopName, color = WB.colors.ink)
            Icon(
                if (on) WhenBoatIcons.StarFilled else WhenBoatIcons.Star,
                contentDescription = null,
                Modifier.size(24.dp),
                tint = WB.colors.blue,
            )
        }
        Hairline()
    }
}

/** The routes [ids] name among [rows]. */
internal fun pickedPairs(
    rows: List<FerryRow>,
    ids: List<String>,
): List<RoutePair> = rows.map { it.pair }.filter { it.key in ids }

/** What to do with the picked routes. With none picked the only way on is `Not now`. */
@Composable
internal fun PinButtons(
    picked: List<RoutePair>,
    alerts: Boolean,
    onPin: (List<RoutePair>, Boolean) -> Unit,
    onSkip: () -> Unit,
) {
    val lang = rememberEngineLanguage()
    val some = picked.isNotEmpty()
    if (alerts && some) {
        Text(routeAlertWords(lang).google, Modifier.padding(bottom = 8.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
    }
    val label =
        when {
            !some -> "ferries.pick"
            alerts -> "ferries.pinAlerts"
            else -> "ferries.pin"
        }
    PrimaryButton(welcomeText(lang, label), { onPin(picked, alerts) }, enabled = some)
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.Center) {
        if (some && alerts) {
            TextLink(welcomeText(lang, "ferries.pinOnly"), { onPin(picked, false) })
        } else {
            NotNow(onSkip)
        }
    }
}

@Composable
internal fun NotNow(onSkip: () -> Unit) = TextLink(tr(rememberEngineLanguage(), "location.notNow"), onSkip)

/** Woodstock's one route: its alerts, yes or no. */
@Composable
private fun ShuttleAlertsScreen(
    example: ExampleAlert?,
    actions: WelcomeActions,
    top: @Composable () -> Unit,
) {
    val lang = rememberEngineLanguage()
    WelcomePage(
        welcomeText(lang, "alerts.title"),
        top,
        buttons = { ShuttleAlertButtons(actions.onAlerts, actions.onSkip) },
    ) {
        Text(welcomeText(lang, "alerts.body"), Modifier.padding(top = 8.dp), style = WB.type.body, color = WB.colors.ink)
        example?.let { AlertCard(it, Modifier.padding(top = 24.dp)) }
    }
}

@Composable
internal fun ShuttleAlertButtons(
    onAlerts: () -> Unit,
    onSkip: () -> Unit,
) {
    val lang = rememberEngineLanguage()
    Text(routeAlertWords(lang).google, Modifier.padding(bottom = 8.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
    PrimaryButton(welcomeText(lang, "alerts.on"), onAlerts)
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.Center) { NotNow(onSkip) }
}

/** An alert as the phone would show it. Its words say it is an example. */
@Composable
private fun AlertCard(
    alert: ExampleAlert,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(WB.shapes.panel)
            .background(WB.colors.panel)
            .padding(12.dp),
    ) {
        NotificationCard(alert.title, alert.body)
    }
}

/** A notification with the app's mark beside it. */
@Composable
internal fun NotificationCard(
    title: String,
    body: String,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier
            .fillMaxWidth()
            .clip(WB.shapes.button)
            .background(WB.colors.bg)
            .border(WB.shapes.hairline, WB.colors.rule, WB.shapes.button)
            .semantics(mergeDescendants = true) {}
            .padding(12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Mark(width = 34.dp)
        Column(Modifier.weight(1f)) {
            Text(title, style = WB.type.note.copy(fontWeight = FontWeight.SemiBold), color = WB.colors.ink)
            Text(body, style = WB.type.note, color = WB.colors.ink)
        }
    }
}
