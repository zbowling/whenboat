// Puts the first launch and the sheet after an update in front of the main
// screen when it is their turn (docs/flows/welcome.md).
package dev.whenboat.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.Variant
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.graph
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.settings.currentPairs
import dev.whenboat.app.variant.variantRoutes
import dev.whenboat.app.welcome.Welcome
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.WelcomeOffer
import dev.whenboat.core.engine.WelcomeStep
import dev.whenboat.core.engine.ferryGroups
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.offeredFerries
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.routeAlertChoices
import dev.whenboat.core.engine.routeAlertWords
import dev.whenboat.core.engine.welcomeText

/** What the welcome needs to know about the main screen. */
internal data class WelcomeInputs(
    val profile: Profile,
    val snapshot: TimetableSnapshot,
    val route: RouteContext?,
    val pins: List<RoutePair>,
    val memory: List<TripEntry>,
    val clock: ClockFormat,
    /** The rider's own terminal is known, so its routes are `Near you`. */
    val located: Boolean,
    val setUp: Boolean,
    val onTrip: Boolean,
    /** Another question is up, or was since the app was opened. */
    val asked: Boolean,
)

/** What to show in front of the main screen now. */
internal class WelcomeNow(
    val offer: WelcomeOffer,
    /** The first launch's screen, or null. */
    val step: WelcomeStep?,
    /** The sheet after an update, by its routes (none for Woodstock), or null. */
    val news: List<FerryRow>?,
    val ferries: FerriesUi,
    val actions: WelcomeActions,
)

/** Woodstock's one route. */
private val onlyPair = variantRoutes?.firstOrNull()?.let { RoutePair.of(it.from, it.to) }

@Composable
internal fun rememberWelcome(
    welcome: Welcome,
    inputs: WelcomeInputs,
): WelcomeNow {
    val context = LocalContext.current
    val state by welcome.state.collectAsStateWithLifecycle()
    val ordinary by welcome.ordinary.collectAsStateWithLifecycle()
    val asked by welcome.asked.collectAsStateWithLifecycle()
    val age by context.graph.age.group
        .collectAsStateWithLifecycle()
    val live = inputs.profile.kind == ProfileKind.Live
    val bells = rememberRouteBells(inputs.profile, inputs.snapshot)
    val offer =
        WelcomeOffer(
            oneRoute = onlyPair != null,
            alerts = bells != null,
            sharing = context.graph.sharingAvailable && age.allowsSharing && live,
            clips = Variant.current == Variant.WhenBoat,
        )
    val at = state?.at(offer)
    // Nothing is left to show, such as sharing for a rider the store says is under 18.
    LaunchedEffect(state?.step, at) { if (state?.step != null && at == null) welcome.go { it.next(offer) } }

    val lang = rememberEngineLanguage()
    val snapshot = inputs.snapshot
    val choices = remember(snapshot.days) { routeAlertChoices(snapshot.days.values) }
    val shown = inputs.route?.let { RoutePair.of(it.from.id, it.to.id) }
    val offered =
        remember(choices, inputs.pins, shown, inputs.memory) {
            if (onlyPair != null) emptyList() else offeredFerries(choices, snapshot.currentPairs(inputs.pins), shown, inputs.memory)
        }
    val nothingNew = if (onlyPair != null) bells?.isOn(onlyPair) != false else offered.isEmpty()
    val news =
        state?.hasNews(
            setUp = inputs.setUp && live,
            ordinary = ordinary,
            onTrip = inputs.onTrip,
            asked = inputs.asked || asked,
            nothingNew = nothingNew,
        ) == true

    fun done() = if (at != null) welcome.go { it.next(offer) } else welcome.newsDone()
    var silenced by rememberSaveable { mutableStateOf(false) }
    val follow =
        rememberFollowRoutes {
            silenced = !AndroidNotificationGate(context).notificationsAllowed()
            done()
        }
    if (silenced) SilencedNote { silenced = false }
    return WelcomeNow(
        offer,
        at.takeIf { inputs.setUp && ordinary && live },
        offered.map { snapshot.ferryRow(it, lang) }.takeIf { news },
        ferriesUi(inputs, choices, lang, alerts = bells != null),
        WelcomeActions(
            onFerries = { pairs, alerts ->
                welcome.pin(pairs)
                if (alerts) follow(pairs) else done()
            },
            onAlerts = { onlyPair?.let { follow(listOf(it)) } },
            onSkip = { done() },
            onBack = { welcome.go { it.back(offer) } },
        ),
    )
}

private const val EXAMPLE_TIME = "2026-12-07T17:20:00-08:00"

private fun ferriesUi(
    inputs: WelcomeInputs,
    choices: List<RoutePair>,
    lang: String,
    alerts: Boolean,
): FerriesUi {
    val snapshot = inputs.snapshot
    val from = inputs.route?.from
    val to = inputs.route?.to
    val order = snapshot.boardingTerminals.map { it.id }
    val groups = ferryGroups(choices, order, from?.id.orEmpty(), to?.id.orEmpty())
    val example =
        when {
            !alerts -> {
                null
            }

            onlyPair != null -> {
                welcomeText(lang, "alerts.example")
            }

            to == null -> {
                null
            }

            else -> {
                val time = fullTime(parseInstant(EXAMPLE_TIME), snapshot.timeZone, inputs.clock, lang)
                welcomeText(lang, "ferries.example", "time" to time, "terminal" to to.shortName.ifBlank { to.name })
            }
        }
    return FerriesUi(
        nearTitle = if (inputs.located) welcomeText(lang, "ferries.near") else from?.name.orEmpty(),
        near = groups.near.map { snapshot.ferryRow(it, lang) },
        more = groups.more.map { snapshot.ferryRow(it, lang) },
        alerts = alerts,
        example = example?.let { ExampleAlert(routeAlertWords(lang).title, it) },
    )
}
