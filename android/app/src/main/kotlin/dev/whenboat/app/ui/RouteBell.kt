// The bell after TO's name (docs/domain/route-alerts.md "The bell"): route
// alerts for the route on screen, filled while they are on. Like the
// directions button, the glyph is drawn inside the route, which is one element
// for TalkBack, and the button is a separate 48 dp target laid over it.
package dev.whenboat.app.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.graph
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.settings.currentPairs
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.variant.variantStopLabel
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.routeBellWords
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/** The bell's test tag. */
const val ROUTE_BELL_TAG = "route-bell"

data class RouteBellUi(
    /** `Alerts for this route`. */
    val label: String,
    val on: Boolean,
    /** The route was just turned on, but this app's notifications are off: a dialog says so, until [onSeen]. */
    val silenced: Boolean = false,
    val onSeen: () -> Unit = {},
    val onTap: () -> Unit = {},
)

/**
 * Turns alerts on for exactly the routes it is given, asking for the
 * notification permission first, never before. It then calls [done]. Allowed or
 * not, the routes are followed: the rider asked for them.
 * Flow: docs/flows/route-alerts.md#tap-the-bell
 */
@Composable
internal fun rememberFollowRoutes(done: (List<RoutePair>) -> Unit): (List<RoutePair>) -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    // The ids, two by two, while the system asks: its dialog can outlive this screen.
    var asking by rememberSaveable { mutableStateOf(emptyList<String>()) }

    fun follow(pairs: List<RoutePair>) {
        scope.launch {
            context.graph.routeAlerts.follow(pairs)
            done(pairs)
        }
    }
    val ask =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
            follow(asking.chunked(2) { (a, b) -> RoutePair.of(a, b) })
            asking = emptyList()
        }
    return { pairs ->
        val needsAsk =
            Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        when {
            pairs.isEmpty() -> {}

            needsAsk -> {
                asking = pairs.flatMap { listOf(it.a, it.b) }
                ask.launch(Manifest.permission.POST_NOTIFICATIONS)
            }

            else -> {
                follow(pairs)
            }
        }
    }
}

/** The bells of a list of routes: which are on, and a tap on one. */
internal class RouteBells(
    val isOn: (RoutePair) -> Boolean,
    /** A route was just turned on, but this app's notifications are off: a dialog says so, until [onSeen]. */
    val silenced: Boolean = false,
    val onSeen: () -> Unit = {},
    val toggle: (RoutePair) -> Unit,
)

/**
 * The bells, or null when this build, phone, profile or age group has no route alerts.
 * Flow: docs/flows/route-alerts.md#tap-the-bell
 */
@Composable
internal fun rememberRouteBells(
    profile: Profile,
    snapshot: TimetableSnapshot,
): RouteBells? {
    val context = LocalContext.current
    val alerts = context.graph.routeAlerts
    val available = remember(profile) { profile.kind == ProfileKind.Live && alerts.available }
    val state by alerts.state.collectAsStateWithLifecycle()
    val age by context.graph.age.group
        .collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val lang = rememberEngineLanguage()

    fun say(text: String) = Toast.makeText(context, text, Toast.LENGTH_LONG).show()

    fun name(id: String): String {
        val t = snapshot.terminal(id) ?: return id
        return if (Variant.current == Variant.Woodstock) variantStopLabel(t.ref()) else t.shortName.ifBlank { t.name }
    }

    fun words(pair: RoutePair) = routeBellWords(name(pair.a), name(pair.b), lang)
    var silenced by rememberSaveable { mutableStateOf(false) }
    val follow =
        rememberFollowRoutes { pairs ->
            // A second tap may have turned it off again while this one was at work.
            val now = alerts.state.value
            when {
                !now.on || !snapshot.currentPairs(now.pairs).containsAll(snapshot.currentPairs(pairs)) -> {}

                AndroidNotificationGate(context).notificationsAllowed() -> {
                    say(words(pairs.first()).followed)
                }

                else -> {
                    silenced = true
                }
            }
        }
    if (!available || !age.allowsAlerts) return null
    val on = if (state.on) snapshot.currentPairs(state.pairs) else emptyList()
    return RouteBells(isOn = { it in on }, silenced, onSeen = { silenced = false }) { pair ->
        if (pair in on) {
            scope.launch {
                alerts.unfollow(pair)
                say(words(pair).unfollowed)
            }
        } else {
            follow(listOf(pair))
        }
    }
}

/**
 * The bell for [route], or null when this build, phone, profile or age group has no route alerts.
 * Flow: docs/flows/route-alerts.md#tap-the-bell
 */
@Composable
internal fun rememberRouteBell(
    profile: Profile,
    snapshot: TimetableSnapshot,
    route: RouteContext?,
): RouteBellUi? {
    val bells = rememberRouteBells(profile, snapshot)
    val label = routeBellWords("", "", rememberEngineLanguage()).label
    if (bells == null || route == null) return null
    val pair = RoutePair.of(route.from.id, route.to.id)
    return RouteBellUi(label, bells.isOn(pair), bells.silenced, bells.onSeen) { bells.toggle(pair) }
}

/** The glyph, filling [modifier]'s size. Decoration: the button over it carries the words. */
@Composable
internal fun BellGlyph(
    bell: RouteBellUi,
    spot: DirectionsSpot,
    modifier: Modifier = Modifier,
) = Icon(
    if (bell.on) WhenBoatIcons.BellFilled else WhenBoatIcons.Bell,
    contentDescription = null,
    tint = WB.colors.blue,
    modifier = modifier.onGloballyPositioned(spot.placed),
)

/** [content], the stops, with the bell's target laid over its glyph. */
@Composable
internal fun WithBell(
    bell: RouteBellUi?,
    spot: DirectionsSpot,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    if (bell?.silenced == true) SilencedNote(bell.onSeen)
    Box(modifier.onGloballyPositioned(spot.anchored)) {
        content()
        val centre: Offset? = spot.centre
        if (bell != null && centre != null) {
            val half = with(LocalDensity.current) { (Space.target / 2).toPx() }
            Box(
                Modifier
                    .align(AbsoluteAlignment.TopLeft)
                    .absoluteOffset { IntOffset((centre.x - half).roundToInt(), (centre.y - half).roundToInt()) }
                    .size(Space.target)
                    .clip(CircleShape)
                    .toggleable(bell.on, role = Role.Switch) { bell.onTap() }
                    .semantics { contentDescription = bell.label }
                    .testTag(ROUTE_BELL_TAG),
            )
        }
    }
}

/** Alerts are on for the route, but this app's notifications are off: the way to turn them on. */
@Composable
internal fun SilencedNote(onSeen: () -> Unit) {
    val context = LocalContext.current
    AlertDialog(
        onDismissRequest = onSeen,
        text = { Text(stringResource(R.string.status_notifications_off), style = WB.type.body, color = WB.colors.ink) },
        confirmButton = {
            TextButton({
                onSeen()
                context.startActivity(Channels.appNotificationSettingsIntent(context))
            }) { Text(stringResource(R.string.open_notification_settings), color = WB.colors.blue) }
        },
        dismissButton = { TextButton(onSeen) { Text(stringResource(R.string.dismiss), color = WB.colors.blue) } },
        containerColor = WB.colors.bg,
    )
}
