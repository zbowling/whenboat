// Settings → Route alerts (docs/domain/route-alerts.md "Opt-in"): the switch,
// off until the rider turns it on, and the routes it is about. WhenBoat's
// screen and Woodstock's share it; Woodstock has one route and only the switch.
package dev.whenboat.app.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.R
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.graph
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.settings.currentPair
import dev.whenboat.app.settings.currentPairs
import dev.whenboat.app.settings.currentTrips
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.variant.variantRoutes
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.routeAlertChoices
import dev.whenboat.core.engine.routeAlertPairLabel
import dev.whenboat.core.engine.routeAlertWords
import kotlinx.coroutines.launch

/** A route by its terminals' names. */
data class RouteAlertRow(
    val pair: RoutePair,
    val label: String,
)

data class RouteAlertsUi(
    val on: Boolean = false,
    val picked: List<RouteAlertRow> = emptyList(),
    /** The routes not picked yet. */
    val choices: List<RouteAlertRow> = emptyList(),
    /** On, but Google hasn't confirmed the routes. */
    val waiting: Boolean = false,
    /** WhenBoat lists its routes; Woodstock has one, so nothing to list. */
    val lists: Boolean = true,
    val onToggle: (Boolean) -> Unit = {},
    val onAdd: (RoutePair) -> Unit = {},
    val onRemove: (RoutePair) -> Unit = {},
)

/**
 * The live state, or null when this build, phone, profile or age group has no route alerts.
 * Flow: docs/flows/age.md#decide-what-to-offer
 */
@Composable
internal fun rememberRouteAlerts(
    profile: Profile,
    snapshot: TimetableSnapshot,
    /** The route on the main screen: what turning alerts on picks when no trip is remembered. */
    shown: RouteContext? = null,
): RouteAlertsUi? {
    val context = LocalContext.current
    val alerts = context.graph.routeAlerts
    val available = remember(profile) { profile.kind == ProfileKind.Live && alerts.available }
    val state by alerts.state.collectAsStateWithLifecycle()
    val age by context.graph.age.group
        .collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val turnOn: () -> Unit = {
        scope.launch {
            val memory = profile.trips.load().memory
            alerts.turnOn(snapshot.currentTrips(memory), shown?.let { RoutePair.of(it.from.id, it.to.id) })
        }
    }
    // Allowed or not, the switch does what the rider asked; the section then says when notifications are off.
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { turnOn() }
    if (!available || !age.allowsAlerts) return null
    val lang = rememberEngineLanguage()
    val label = { pair: RoutePair ->
        val (a, b) = snapshot.currentPair(pair.a, pair.b)
        routeAlertPairLabel(snapshot.terminal(a)?.shortName ?: a, snapshot.terminal(b)?.shortName ?: b, lang)
    }
    val all = remember(snapshot.days) { routeAlertChoices(snapshot.days.values) }
    return RouteAlertsUi(
        on = state.on,
        picked = state.pairs.map { RouteAlertRow(it, label(it)) },
        choices = (all - snapshot.currentPairs(state.pairs).toSet()).map { RouteAlertRow(it, label(it)) }.sortedBy { it.label },
        waiting = state.on && state.pairs.isNotEmpty() && state.syncedAt == null,
        lists = variantRoutes == null,
        onToggle = { on ->
            val needsAsk =
                Build.VERSION.SDK_INT >= 33 &&
                    ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            when {
                !on -> scope.launch { alerts.turnOff() }
                needsAsk -> ask.launch(Manifest.permission.POST_NOTIFICATIONS)
                else -> turnOn()
            }
        },
        onAdd = { pair -> scope.launch { alerts.add(pair) } },
        onRemove = { pair -> scope.launch { alerts.remove(pair) } },
    )
}

/**
 * `Route alerts`: the switch and what it sends, then, while it is on, the
 * rider's routes and anything that keeps alerts from arriving.
 * Flow: docs/flows/route-alerts.md#pick-routes
 */
@Composable
internal fun RouteAlertsSection(
    ui: RouteAlertsUi,
    resumed: Int,
) {
    val context = LocalContext.current
    val words = routeAlertWords(rememberEngineLanguage())
    var adding by rememberSaveable { mutableStateOf(false) }
    Section(words.title)
    Toggle(words.title, words.explain, ui.on, ui.onToggle)
    Text(words.google, Modifier.padding(vertical = 4.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
    if (!ui.on) return
    val notificationsOff = remember(resumed, ui.on) { !AndroidNotificationGate(context).notificationsAllowed() }
    if (notificationsOff) {
        Text(
            stringResource(R.string.status_notifications_off),
            Modifier.padding(vertical = 4.dp),
            style = WB.type.note,
            color = WB.colors.ink,
        )
        SettingsRow(
            stringResource(R.string.notification_settings),
            { context.startActivity(Channels.appNotificationSettingsIntent(context)) },
        )
    }
    if (ui.lists) {
        ui.picked.forEach { row ->
            Column(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                Text(row.label, style = WB.type.body, color = WB.colors.ink)
                TextLink(
                    words.remove,
                    { ui.onRemove(row.pair) },
                    Modifier.semantics { contentDescription = "${words.remove}, ${row.label}" },
                )
            }
        }
    }
    val note =
        when {
            ui.picked.isEmpty() -> words.none
            ui.waiting -> words.waiting
            else -> null
        }
    note?.let { Text(it, Modifier.padding(vertical = 4.dp), style = WB.type.note, color = WB.colors.ink) }
    if (ui.lists && ui.choices.isNotEmpty()) SettingsRow(words.add, { adding = true })
    if (adding) {
        AddRouteDialog(words.add, ui.choices, { adding = false }) { pair ->
            adding = false
            ui.onAdd(pair)
        }
    }
}

@Composable
private fun AddRouteDialog(
    title: String,
    choices: List<RouteAlertRow>,
    onDismiss: () -> Unit,
    onPick: (RoutePair) -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            LazyColumn {
                items(choices, key = { "${it.pair.a}|${it.pair.b}" }) { row ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = Space.target)
                            .clickable(role = Role.Button) { onPick(row.pair) }
                            .padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) { Text(row.label, style = WB.type.body, color = WB.colors.ink) }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
        containerColor = WB.colors.bg,
        titleContentColor = WB.colors.ink,
        textContentColor = WB.colors.ink2,
    )
}
