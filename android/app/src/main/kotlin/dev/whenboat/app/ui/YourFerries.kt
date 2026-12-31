// `Your ferries` (docs/flows/welcome.md): the routes the rider pinned, at the
// top of the FROM picker. A tap on a name switches to it, the bell is its
// alerts and the star unpins it.
package dev.whenboat.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.whenboat.app.Profile
import dev.whenboat.app.Variant
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.graph
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.routeAlertPairLabel
import dev.whenboat.core.engine.routeBellWords
import dev.whenboat.core.engine.welcomeText
import kotlinx.coroutines.launch

data class PinnedFerry(
    val pair: RoutePair,
    val label: String,
    /** Whether its alerts are on; null where there are none to turn on. */
    val bell: Boolean?,
    /** `Unpin {a} and {b}` */
    val unpin: String,
)

data class YourFerriesUi(
    val pinned: List<PinnedFerry> = emptyList(),
    /** The route on screen, when it isn't pinned. */
    val pinThis: FerryRow? = null,
    val onOpen: (RoutePair) -> Unit = {},
    val onBell: (RoutePair) -> Unit = {},
    val onUnpin: (RoutePair) -> Unit = {},
    val onPin: (RoutePair) -> Unit = {},
)

/** `{a} and {b}`, by the terminals' short names. */
internal fun TimetableSnapshot.ferryRow(
    pair: RoutePair,
    lang: String,
) = FerryRow(pair, routeAlertPairLabel(terminal(pair.a)?.shortName ?: pair.a, terminal(pair.b)?.shortName ?: pair.b, lang))

/** The live list, or null for Woodstock, which has one route and nothing to pin. */
@Composable
internal fun rememberYourFerries(
    profile: Profile,
    snapshot: TimetableSnapshot,
    pins: List<RoutePair>,
    route: RouteContext?,
    onOpen: (RoutePair) -> Unit,
    onPin: (RoutePair) -> Unit,
    onUnpin: (RoutePair) -> Unit,
): YourFerriesUi? {
    val alerts = LocalContext.current.graph.routeAlerts
    val scope = rememberCoroutineScope()
    val lang = rememberEngineLanguage()
    val bells = rememberRouteBells(profile, snapshot)
    if (Variant.current == Variant.Woodstock) return null
    if (bells?.silenced == true) SilencedNote(bells.onSeen)
    val shown = route?.let { RoutePair.of(it.from.id, it.to.id) }
    return YourFerriesUi(
        pinned =
            pins.map { pair ->
                val a = snapshot.terminal(pair.a)?.shortName ?: pair.a
                val b = snapshot.terminal(pair.b)?.shortName ?: pair.b
                PinnedFerry(
                    pair,
                    snapshot.ferryRow(pair, lang).label,
                    bells?.isOn(pair),
                    welcomeText(
                        lang,
                        "yours.unpin",
                        "a" to a,
                        "b" to b,
                    ),
                )
            },
        pinThis = shown?.takeIf { it !in pins }?.let { snapshot.ferryRow(it, lang) },
        onOpen = onOpen,
        onBell = { bells?.toggle(it) },
        onPin = onPin,
        // Its alerts stop first, or they would pin it again.
        // Flow: docs/flows/welcome.md#pin-a-route
        onUnpin = { pair ->
            scope.launch {
                if (bells?.isOn(pair) == true) alerts.unfollow(pair)
                onUnpin(pair)
            }
        },
    )
}

@Composable
internal fun YourFerriesSection(ui: YourFerriesUi) {
    val lang = rememberEngineLanguage()
    val bell = routeBellWords("", "", lang).label
    Label(welcomeText(lang, "yours"), Modifier.padding(bottom = 4.dp).semantics { heading() })
    ui.pinned.forEach { ferry ->
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.weight(1f).heightIn(min = Space.target).clickable(role = Role.Button) { ui.onOpen(ferry.pair) },
                contentAlignment = Alignment.CenterStart,
            ) {
                Text(ferry.label, Modifier.padding(vertical = 8.dp), style = WB.type.body, color = WB.colors.ink)
            }
            ferry.bell?.let { on ->
                val icon = if (on) WhenBoatIcons.BellFilled else WhenBoatIcons.Bell
                Switch(icon, "$bell, ${ferry.label}", on) { ui.onBell(ferry.pair) }
            }
            Box(
                Modifier
                    .size(Space.target)
                    .clip(CircleShape)
                    .clickable(role = Role.Button) { ui.onUnpin(ferry.pair) }
                    .semantics { contentDescription = ferry.unpin },
                contentAlignment = Alignment.Center,
            ) { Icon(WhenBoatIcons.StarFilled, contentDescription = null, Modifier.size(22.dp), tint = WB.colors.blue) }
        }
    }
    ui.pinThis?.let { row ->
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = Space.target)
                .clickable(role = Role.Button) { ui.onPin(row.pair) }
                .semantics(mergeDescendants = true) {}
                .padding(vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(welcomeText(lang, "yours.pinThis"), style = WB.type.body, color = WB.colors.blue)
                Text(row.label, style = WB.type.zoneNote, color = WB.colors.ink2)
            }
            Box(Modifier.size(Space.target), contentAlignment = Alignment.Center) {
                Icon(WhenBoatIcons.Star, contentDescription = null, Modifier.size(22.dp), tint = WB.colors.blue)
            }
        }
    }
    if (ui.pinned.isNotEmpty()) {
        val note = if (ui.pinned.any { it.bell != null }) "yours.explain" else "yours.explainNoAlerts"
        Text(welcomeText(lang, note), Modifier.padding(top = 4.dp, bottom = 8.dp), style = WB.type.zoneNote, color = WB.colors.ink2)
    }
}

@Composable
private fun Switch(
    icon: ImageVector,
    label: String,
    on: Boolean,
    onTap: () -> Unit,
) = Box(
    Modifier
        .size(Space.target)
        .clip(CircleShape)
        .toggleable(on, role = Role.Switch) { onTap() }
        .semantics { contentDescription = label },
    contentAlignment = Alignment.Center,
) { Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = WB.colors.blue) }
